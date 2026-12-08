import { NextRequest, NextResponse } from 'next/server';
import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export const runtime = 'nodejs';

const CACHE_DIR = path.join(os.tmpdir(), 'ass-studio-media-cache');
const UPLOAD_DIR = path.join(CACHE_DIR, 'uploads');
let activeFfmpegProc: cp.ChildProcess | null = null;

function ensureCacheDirs() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function pruneStaleCache(maxAgeMs = 15 * 60 * 1000) {
  try {
    ensureCacheDirs();
    const now = Date.now();
    for (const entry of fs.readdirSync(CACHE_DIR, { withFileTypes: true })) {
      const fullPath = path.join(CACHE_DIR, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > maxAgeMs) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // ignore stat/unlink race
      }
    }
  } catch {
    // ignore cleanup failures
  }
}

export interface FfmpegLogEntry {
  timestamp: string;
  stage: string;
  command?: string;
  detail: string;
  level: 'info' | 'warn' | 'error';
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
}

function formatCmd(cmd: string, args: string[]): string {
  const quoted = args.map((a) => (/[\s"'()\\]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a));
  return `${cmd} ${quoted.join(' ')}`;
}

function pushLog(
  logs: FfmpegLogEntry[],
  stage: string,
  detail: string,
  level: FfmpegLogEntry['level'] = 'info',
  command?: string
) {
  const entry: FfmpegLogEntry = {
    timestamp: new Date().toISOString(),
    stage,
    ...(command ? { command } : {}),
    detail,
    level,
  };
  logs.push(entry);
  const prefix = `[FFmpeg][${stage}]`;
  if (level === 'error') {
    console.error(prefix, command ? `${command} -> ${detail}` : detail);
  } else if (level === 'warn') {
    console.warn(prefix, command ? `${command} -> ${detail}` : detail);
  } else {
    console.log(prefix, command ? `${command} -> ${detail}` : detail);
  }
}

function parseFrameRate(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0/0') return null;
  if (trimmed.includes('/')) {
    const [numStr, denStr] = trimmed.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      const val = num / den;
      if (val >= 1 && val <= 240) return Number(val.toFixed(3));
    }
    return null;
  }
  const direct = Number(trimmed);
  if (Number.isFinite(direct) && direct >= 1 && direct <= 240) {
    return Number(direct.toFixed(3));
  }
  return null;
}

function execFileAsync(
  cmd: string,
  args: string[],
  logs: FfmpegLogEntry[],
  stage: string,
  timeoutMs = 120_000
): Promise<{ stdout: string; stderr: string }> {
  const commandStr = formatCmd(cmd, args);
  pushLog(logs, stage, 'Executing command', 'info', commandStr);
  const started = Date.now();
  return new Promise((resolve, reject) => {
    if (cmd === 'ffmpeg' && activeFfmpegProc && !activeFfmpegProc.killed) {
      try {
        activeFfmpegProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      activeFfmpegProc = null;
    }
    const child = cp.execFile(
      cmd,
      args,
      { maxBuffer: 1024 * 1024 * 16, timeout: timeoutMs },
      (err, stdout, stderr) => {
        if (activeFfmpegProc === child) {
          activeFfmpegProc = null;
        }
        const elapsedMs = Date.now() - started;
        if (err) {
          const errMsg = stderr?.trim() || err.message;
          pushLog(logs, stage, `Failed in ${elapsedMs}ms: ${errMsg}`, 'error', commandStr);
          reject(new Error(errMsg));
        } else {
          pushLog(
            logs,
            stage,
            `Completed in ${elapsedMs}ms${stderr?.trim() ? ` (${stderr.trim()})` : ''}`,
            'info'
          );
          resolve({ stdout, stderr });
        }
      }
    );
    if (cmd === 'ffmpeg') {
      activeFfmpegProc = child;
    }
  });
}

function extractPcmPeaks(
  inputPath: string,
  hasAudio: boolean,
  logs: FfmpegLogEntry[],
  bucketCount = 520
): Promise<number[]> {
  if (!hasAudio) {
    pushLog(logs, 'waveform', 'No audio stream detected; returning silent waveform array', 'warn');
    return Promise.resolve(new Array<number>(bucketCount).fill(0));
  }
  const args = [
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
  ];
  const commandStr = formatCmd('ffmpeg', args);
  pushLog(logs, 'waveform', 'Extracting 8 kHz mono PCM waveform peaks', 'info', commandStr);
  const started = Date.now();

  return new Promise((resolve, reject) => {
    const proc = cp.spawn('ffmpeg', args);

    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr.on('data', (d: Buffer) => errChunks.push(d));
    proc.on('error', (err) => {
      pushLog(logs, 'waveform', `Spawn error: ${err.message}`, 'error', commandStr);
      reject(err);
    });
    proc.on('close', (code) => {
      const elapsedMs = Date.now() - started;
      const pcm = Buffer.concat(chunks);
      if (code !== 0) {
        const msg = Buffer.concat(errChunks).toString('utf8').trim();
        pushLog(
          logs,
          'waveform',
          `Exited with code ${code} in ${elapsedMs}ms: ${msg || 'unknown error'}`,
          'error',
          commandStr
        );
        reject(new Error(msg || `FFmpeg PCM extraction exited with code ${code}`));
        return;
      }
      const samples = Math.floor(pcm.length / 2);
      if (samples === 0) {
        pushLog(logs, 'waveform', `0 PCM samples extracted in ${elapsedMs}ms`, 'warn');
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
      pushLog(
        logs,
        'waveform',
        `Extracted ${peaks.length} waveform buckets from ${samples} PCM samples in ${elapsedMs}ms`,
        'info'
      );
      resolve(peaks);
    });
  });
}

function hashFileSync(filePath: string): string {
  const hasher = crypto.createHash('md5');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hasher.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hasher.digest('hex').slice(0, 12);
}

async function processPreparedFile(
  inputPath: string,
  fileName: string,
  targetFormat: 'mp4' | 'webm',
  mode: 'copy' | 'transcode',
  logs: FfmpegLogEntry[]
) {
  const hash = hashFileSync(inputPath);
  const ext = path.extname(fileName).toLowerCase() || '.mkv';
  const cachedSrc = path.join(CACHE_DIR, `${hash}-src${ext}`);
  if (inputPath !== cachedSrc) {
    if (!fs.existsSync(cachedSrc)) {
      fs.renameSync(inputPath, cachedSrc);
    } else {
      fs.rmSync(inputPath, { force: true });
    }
  }

  return await processCachedSource(cachedSrc, hash, fileName, targetFormat, mode, logs);
}

async function processCachedSource(
  cachedSrc: string,
  hash: string,
  fileName: string,
  targetFormat: 'mp4' | 'webm',
  mode: 'copy' | 'transcode',
  logs: FfmpegLogEntry[]
) {
  const probeArgs = [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    cachedSrc,
  ];
  const { stdout: probeRaw } = await execFileAsync('ffprobe', probeArgs, logs, 'ffprobe');
  let metadata: {
    format?: { duration?: string };
    streams?: ProbeStream[];
  };
  try {
    metadata = JSON.parse(probeRaw);
  } catch {
    pushLog(logs, 'ffprobe', 'FFprobe returned malformed JSON metadata', 'error');
    return NextResponse.json(
      { error: 'FFprobe returned malformed stream metadata.', logs },
      { status: 500 }
    );
  }

  const streams = metadata.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number(metadata.format?.duration || 0);
  const detectedFps =
    parseFrameRate(videoStream?.avg_frame_rate) ??
    parseFrameRate(videoStream?.r_frame_rate) ??
    23.976;

  pushLog(
    logs,
    'ffprobe',
    `Streams: video=${videoStream?.codec_name ?? 'none'} (${videoStream?.pix_fmt ?? 'n/a'}, ${videoStream?.width ?? 0}x${videoStream?.height ?? 0}, r_fps=${videoStream?.r_frame_rate ?? 'n/a'}, avg_fps=${videoStream?.avg_frame_rate ?? 'n/a'} -> ${detectedFps}fps), audio=${audioStream?.codec_name ?? 'none'}, duration=${durationSec.toFixed(2)}s`,
    'info'
  );

  const outId = `${hash}-${mode}.${targetFormat}`;
  const outPath = path.join(CACHE_DIR, outId);
  const tmpOut = path.join(CACHE_DIR, `${hash}-${mode}.tmp.${targetFormat}`);

  const hasValidCache = fs.existsSync(outPath) && fs.statSync(outPath).size > 0;
  if (hasValidCache) {
    pushLog(logs, 'ffmpeg', `Cache hit: reusing ${outId}`, 'info');
  } else {
    const args: string[] = [
      '-y',
      '-nostats',
      '-loglevel',
      'error',
      '-i',
      cachedSrc,
      '-map',
      '0:v:0?',
      '-map',
      '0:a:0?',
      '-sn',
      '-dn',
    ];

    if (mode === 'copy' && targetFormat === 'mp4') {
      if (videoStream) {
        args.push('-c:v', 'copy');
      } else {
        args.push('-vn');
      }
      if (audioStream) {
        args.push('-c:a', 'copy');
      } else {
        args.push('-an');
      }
      args.push('-movflags', '+faststart');
    } else if (targetFormat === 'webm') {
      if (videoStream) {
        args.push(
          '-c:v', 'libvpx',
          '-crf', '26',
          '-b:v', '1500k',
          '-deadline', 'realtime',
          '-cpu-used', '4',
          '-threads', '1',
          '-vf', "scale='min(1280,iw)':-2"
        );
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
        args.push(
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '26',
          '-pix_fmt', 'yuv420p',
          '-threads', '1',
          '-vf', "scale='min(1280,iw)':-2"
        );
      } else {
        args.push('-vn');
      }
      if (audioStream) {
        args.push('-c:a', 'aac', '-ac', '2', '-b:a', '128k');
      } else {
        args.push('-an');
      }
      args.push('-movflags', '+faststart');
    }

    args.push(tmpOut);
    try {
      await execFileAsync('ffmpeg', args, logs, 'ffmpeg', mode === 'copy' ? 45_000 : 120_000);
      fs.renameSync(tmpOut, outPath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpOut)) fs.rmSync(tmpOut, { force: true });
      } catch {
        // ignore
      }
      const errMsg = err instanceof Error ? err.message : 'FFmpeg remux failed.';
      if (mode === 'copy') {
        const waveformPeaks = await extractPcmPeaks(cachedSrc, Boolean(audioStream), logs, 520).catch(
          () => new Array<number>(520).fill(0)
        );
        return NextResponse.json(
          {
            error: `Stream-copy MP4 remux failed for ${fileName}: ${errMsg}`,
            canFallback: true,
            hash,
            durationSec,
            fps: detectedFps,
            waveformPeaks,
            videoCodec: videoStream?.codec_name ?? 'none',
            pixFmt: videoStream?.pix_fmt ?? 'none',
            audioCodec: audioStream?.codec_name ?? 'none',
            logs,
          },
          { status: 422 }
        );
      }
      throw err;
    }
  }

  const waveformSource = fs.existsSync(cachedSrc) ? cachedSrc : outPath;
  const waveformPeaks = await extractPcmPeaks(waveformSource, Boolean(audioStream), logs, 520);

  // Clean up raw source only after transcode fallback finishes (keep during copy mode so 1-click fallback doesn't need re-upload)
  if (mode === 'transcode' && fs.existsSync(outPath) && cachedSrc !== outPath) {
    try {
      fs.rmSync(cachedSrc, { force: true });
      pushLog(logs, 'cleanup', `Removed temporary raw source ${path.basename(cachedSrc)} to free cache RAM`, 'info');
    } catch {
      // ignore cleanup error
    }
  }

  return NextResponse.json({
    mediaUrl: `/api/media/prepare?id=${encodeURIComponent(outId)}`,
    hash,
    mode,
    durationSec,
    fps: detectedFps,
    waveformPeaks,
    videoCodec: videoStream?.codec_name ?? 'none',
    pixFmt: videoStream?.pix_fmt ?? 'none',
    audioCodec: audioStream?.codec_name ?? 'none',
    container: targetFormat,
    logs,
  });
}

export async function POST(req: NextRequest) {
  ensureCacheDirs();
  const logs: FfmpegLogEntry[] = [];
  const action = req.nextUrl.searchParams.get('action') || 'single';

  try {
    if (action === 'finalize' || action === 'single') {
      pruneStaleCache();
    }
    // 1. Chunked binary upload step: ?action=chunk&uploadId=...&index=0
    if (action === 'chunk') {
      const uploadId = req.nextUrl.searchParams.get('uploadId') || '';
      const index = Number(req.nextUrl.searchParams.get('index') || '-1');
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId) || !Number.isInteger(index) || index < 0) {
        return NextResponse.json(
          { error: 'Invalid uploadId or chunk index.', logs },
          { status: 400 }
        );
      }
      const chunkBuf = Buffer.from(await req.arrayBuffer());
      const sessionDir = path.join(UPLOAD_DIR, uploadId);
      fs.mkdirSync(sessionDir, { recursive: true });
      const partPath = path.join(sessionDir, `part-${String(index).padStart(6, '0')}`);
      fs.writeFileSync(partPath, chunkBuf);
      pushLog(
        logs,
        'upload-chunk',
        `Stored chunk #${index} (${(chunkBuf.length / (1024 * 1024)).toFixed(2)} MB) for session ${uploadId}`,
        'info'
      );
      return NextResponse.json({ ok: true, index, bytes: chunkBuf.length, logs });
    }

    // 2. Finalize chunked upload & run FFprobe/FFmpeg: ?action=finalize
    if (action === 'finalize') {
      const body = (await req.json()) as {
        uploadId?: string;
        fileName?: string;
        totalChunks?: number;
        format?: string;
        mode?: string;
      };
      const uploadId = body.uploadId || '';
      const fileName = body.fileName || 'media.mkv';
      const totalChunks = Number(body.totalChunks || 0);
      const targetFormat = body.format === 'webm' ? 'webm' : 'mp4';
      const mode = body.mode === 'transcode' ? 'transcode' : 'copy';

      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId) || totalChunks <= 0) {
        return NextResponse.json(
          { error: 'Invalid finalize payload for chunked upload.', logs },
          { status: 400 }
        );
      }

      const sessionDir = path.join(UPLOAD_DIR, uploadId);
      if (!fs.existsSync(sessionDir)) {
        return NextResponse.json(
          { error: `Upload session ${uploadId} was not found or expired.`, logs },
          { status: 404 }
        );
      }

      const ext = path.extname(fileName).toLowerCase() || '.mkv';
      const assembledPath = path.join(UPLOAD_DIR, `${uploadId}-assembled${ext}`);
      const writeFd = fs.openSync(assembledPath, 'w');
      let totalBytes = 0;
      try {
        for (let i = 0; i < totalChunks; i++) {
          const partPath = path.join(sessionDir, `part-${String(i).padStart(6, '0')}`);
          if (!fs.existsSync(partPath)) {
            throw new Error(`Missing chunk #${i} of ${totalChunks} during assembly.`);
          }
          const partBuf = fs.readFileSync(partPath);
          fs.writeSync(writeFd, partBuf);
          totalBytes += partBuf.length;
        }
      } finally {
        fs.closeSync(writeFd);
        fs.rmSync(sessionDir, { recursive: true, force: true });
      }

      pushLog(
        logs,
        'upload-assemble',
        `Assembled ${totalChunks} chunks (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) for ${fileName}`,
        'info'
      );

      return await processPreparedFile(assembledPath, fileName, targetFormat, mode, logs);
    }

    // 2b. On-demand transcode fallback from cached source: ?action=transcode
    if (action === 'transcode') {
      const body = (await req.json()) as {
        hash?: string;
        fileName?: string;
        format?: string;
      };
      const hash = body.hash || '';
      const fileName = body.fileName || 'media.mkv';
      const targetFormat = body.format === 'webm' ? 'webm' : 'mp4';

      if (!/^[a-f0-9]{12}$/i.test(hash)) {
        return NextResponse.json({ error: 'Invalid cache hash for transcode.', logs }, { status: 400 });
      }

      const cachedMatch = fs
        .readdirSync(CACHE_DIR)
        .find((name) => name.startsWith(`${hash}-src`));
      if (!cachedMatch) {
        return NextResponse.json(
          { error: 'Cached source file expired. Re-uploading to transcode...', needsReupload: true, logs },
          { status: 404 }
        );
      }

      const cachedSrc = path.join(CACHE_DIR, cachedMatch);
      pushLog(
        logs,
        'transcode-fallback',
        `Starting compatibility H.264/AAC transcode from cached source ${cachedMatch}`,
        'info'
      );
      return await processCachedSource(cachedSrc, hash, fileName, targetFormat, 'transcode', logs);
    }

    // 3. Direct small-file multipart fallback
    const formData = await req.formData();
    const file = formData.get('file');
    const targetFormat = formData.get('format') === 'webm' ? 'webm' : 'mp4';
    const mode = formData.get('mode') === 'transcode' ? 'transcode' : 'copy';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing media file.', logs }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const hash = crypto.createHash('md5').update(buf).digest('hex').slice(0, 12);
    const ext = path.extname(file.name).toLowerCase() || '.mkv';
    const tmpInput = path.join(CACHE_DIR, `${hash}-src${ext}`);
    if (!fs.existsSync(tmpInput)) {
      fs.writeFileSync(tmpInput, buf);
    }
    pushLog(
      logs,
      'upload-direct',
      `Received ${file.name} (${(buf.length / (1024 * 1024)).toFixed(2)} MB) directly`,
      'info'
    );

    return await processPreparedFile(tmpInput, file.name, targetFormat, mode, logs);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'FFmpeg processing failed.';
    pushLog(logs, 'error', message, 'error');
    return NextResponse.json({ error: message, logs }, { status: 500 });
  }
}

function nodeStreamToWeb(nodeStream: fs.ReadStream): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on('data', (chunk: Buffer | string) => {
        const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        controller.enqueue(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      });
      nodeStream.on('end', () => controller.close());
      nodeStream.on('error', (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

export async function GET(req: NextRequest) {
  ensureCacheDirs();
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^[a-f0-9]{12}(?:-(?:copy|transcode))?\.(mp4|webm)$/i.test(id)) {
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
      const stream = nodeStreamToWeb(fs.createReadStream(filePath, { start, end }));
      return new NextResponse(stream, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(length),
          'Content-Type': contentType,
        },
      });
    }
  }

  const stream = nodeStreamToWeb(fs.createReadStream(filePath));
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(stat.size),
      'Content-Type': contentType,
    },
  });
}
