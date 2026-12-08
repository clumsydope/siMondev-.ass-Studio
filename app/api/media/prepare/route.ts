import { NextRequest, NextResponse } from 'next/server';
import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export const runtime = 'nodejs';

const CACHE_DIR = path.join(os.tmpdir(), 'ass-studio-media-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
}

function execFileAsync(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    cp.execFile(cmd, args, { maxBuffer: 1024 * 1024 * 16 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

function extractPcmPeaks(inputPath: string, hasAudio: boolean, bucketCount = 520): Promise<number[]> {
  if (!hasAudio) {
    return Promise.resolve(new Array<number>(bucketCount).fill(0));
  }
  return new Promise((resolve, reject) => {
    const proc = cp.spawn('ffmpeg', [
      '-nostats',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-map',
      '0:a:0?',
      '-vn',
      '-sn',
      '-dn',
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      's16le',
      'pipe:1',
    ]);

    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr.on('data', (d: Buffer) => errChunks.push(d));
    proc.on('error', reject);
    proc.on('close', (code) => {
      const pcm = Buffer.concat(chunks);
      if (code !== 0) {
        const msg = Buffer.concat(errChunks).toString('utf8').trim();
        reject(new Error(msg || `FFmpeg PCM extraction exited with code ${code}`));
        return;
      }
      const samples = Math.floor(pcm.length / 2);
      if (samples === 0) {
        resolve(new Array<number>(bucketCount).fill(0));
        return;
      }
      const step = Math.max(1, Math.floor(samples / bucketCount));
      const peaks: number[] = [];
      for (let i = 0; i < samples; i += step) {
        let maxVal = 0;
        for (let j = 0; j < step && i + j < samples; j++) {
          const val = Math.abs(pcm.readInt16LE((i + j) * 2)) / 32768;
          if (val > maxVal) maxVal = val;
        }
        peaks.push(Number(maxVal.toFixed(3)));
      }
      resolve(peaks);
    });
  });
}

export async function POST(req: NextRequest) {
  let tmpInput = '';
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const targetFormat = formData.get('format') === 'webm' ? 'webm' : 'mp4';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing media file.' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const hash = crypto.createHash('md5').update(buf).digest('hex').slice(0, 12);
    const ext = path.extname(file.name).toLowerCase() || '.mkv';
    tmpInput = path.join(CACHE_DIR, `${hash}-src${ext}`);
    if (!fs.existsSync(tmpInput)) {
      fs.writeFileSync(tmpInput, buf);
    }

    const { stdout: probeRaw } = await execFileAsync('ffprobe', [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      tmpInput,
    ]);
    let metadata: {
      format?: { duration?: string };
      streams?: ProbeStream[];
    };
    try {
      metadata = JSON.parse(probeRaw);
    } catch {
      return NextResponse.json(
        { error: 'FFprobe returned malformed stream metadata.' },
        { status: 500 }
      );
    }

    const streams = metadata.streams ?? [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const durationSec = Number(metadata.format?.duration || 0);

    const outId = `${hash}.${targetFormat}`;
    const outPath = path.join(CACHE_DIR, outId);
    const tmpOut = path.join(CACHE_DIR, `${hash}.tmp.${targetFormat}`);

    const hasValidCache = fs.existsSync(outPath) && fs.statSync(outPath).size > 0;
    if (!hasValidCache) {
      const args: string[] = [
        '-y',
        '-nostats',
        '-loglevel',
        'error',
        '-i',
        tmpInput,
        '-map',
        '0:v:0?',
        '-map',
        '0:a:0?',
        '-sn',
        '-dn',
      ];

      if (targetFormat === 'webm') {
        if (videoStream) {
          args.push('-c:v', 'libvpx', '-crf', '24', '-b:v', '2M', '-deadline', 'realtime');
        } else {
          args.push('-vn');
        }
        if (audioStream) {
          args.push('-c:a', 'libvorbis', '-ac', '2', '-q:a', '4');
        } else {
          args.push('-an');
        }
      } else {
        if (videoStream) {
          const canCopyH264 =
            videoStream.codec_name === 'h264' &&
            (videoStream.pix_fmt === 'yuv420p' || videoStream.pix_fmt === 'yuvj420p');
          if (canCopyH264) {
            args.push('-c:v', 'copy');
          } else {
            args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
          }
        } else {
          args.push('-vn');
        }
        if (audioStream) {
          args.push('-c:a', 'aac', '-ac', '2', '-b:a', '192k');
        } else {
          args.push('-an');
        }
        args.push('-movflags', '+faststart');
      }

      args.push(tmpOut);
      await execFileAsync('ffmpeg', args);
      fs.renameSync(tmpOut, outPath);
    }

    const waveformPeaks = await extractPcmPeaks(tmpInput, Boolean(audioStream), 520);

    return NextResponse.json({
      mediaUrl: `/api/media/prepare?id=${encodeURIComponent(outId)}`,
      durationSec,
      waveformPeaks,
      videoCodec: videoStream?.codec_name ?? 'none',
      pixFmt: videoStream?.pix_fmt ?? 'none',
      audioCodec: audioStream?.codec_name ?? 'none',
      container: targetFormat,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'FFmpeg processing failed.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^[a-f0-9]{12}\.(mp4|webm)$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid media id.' }, { status: 400 });
  }
  const filePath = path.join(CACHE_DIR, id);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Media cache entry not found.' }, { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const contentType = id.endsWith('.webm') ? 'video/webm' : 'video/mp4';
  const range = req.headers.get('range');

  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
      if (start >= stat.size || start > end) {
        return new NextResponse(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${stat.size}` },
        });
      }
      const length = end - start + 1;
      const chunk = Buffer.allocUnsafe(length);
      const fd = fs.openSync(filePath, 'r');
      try {
        fs.readSync(fd, chunk, 0, length, start);
      } finally {
        fs.closeSync(fd);
      }
      return new NextResponse(chunk, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunk.length),
          'Content-Type': contentType,
        },
      });
    }
  }

  const full = fs.readFileSync(filePath);
  return new NextResponse(full, {
    status: 200,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(stat.size),
      'Content-Type': contentType,
    },
  });
}
