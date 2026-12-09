'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import JSZip from 'jszip';
import { JASSUB_ASSET_PATHS } from '@/lib/jassub-assets';
import { Download, Sun, Moon, Rows2, TerminalSquare, X, Trash2 } from 'lucide-react';
import {
  AssDialogueLine,
  AssDocument,
  DEMO_ASS_SCRIPT,
  SubtitleFormat,
  formatMsToAssTime,
  parseAssDocument,
  parseSubtitleDocument,
  serializeAssDocument,
} from '@/lib/ass-parser';
import {
  DEFAULT_EXTENSION_CONFIG,
  ExtensionBlueprintConfig,
  generateExtensionFiles,
} from '@/lib/vscode-extension-generator';
import type { MatroskaWebCodecsPlayer } from '@/lib/matroska-webcodecs-player';
import { applyWorkbenchTheme, useWorkbenchTheme } from '@/lib/theme-store';
import { VideoMonitorPane } from './VideoMonitorPane';
import { AudioWaveformPane } from './AudioWaveformPane';
import { AiPatchItem, SubtitleEditorPane } from './SubtitleEditorPane';
import { ExtensionArchitecturePanel } from './ExtensionArchitecturePanel';

const DEMO_DURATION_MS = 16000;

function generateDemoWaveformPeaks(doc: AssDocument, count = 480): number[] {
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const ms = (i / count) * DEMO_DURATION_MS;
    const active = doc.events.some((ev) => ms >= ev.startMs && ms <= ev.endMs);
    const beat = Math.abs(Math.sin((ms / 500) * Math.PI));
    const harmonic = Math.abs(Math.cos((ms / 180) * Math.PI)) * 0.35;
    const amp = active ? 0.28 + beat * 0.48 + harmonic * 0.2 : 0.06 + harmonic * 0.08;
    peaks.push(Math.min(0.96, Number(amp.toFixed(3))));
  }
  return peaks;
}

export function WorkbenchShell() {
  const theme = useWorkbenchTheme();
  const [workspaceMode, setWorkspaceMode] = useState<'both' | 'scripter' | 'split' | 'testbench'>('both');
  const [assDoc, setAssDoc] = useState<AssDocument>(() => parseAssDocument(DEMO_ASS_SCRIPT));
  const [selectedLineId, setSelectedLineId] = useState<string | null>('line-1');

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [playbackEngine, setPlaybackEngine] = useState<'ffmpeg' | 'mediabunny'>('ffmpeg');
  const [mediabunnyFile, setMediabunnyFile] = useState<File | null>(null);
  const [decodedVideoDimensions, setDecodedVideoDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [webCodecsPlayerReady, setWebCodecsPlayerReady] = useState(false);
  const [mediaName, setMediaName] = useState<string>('Built-in Demo Karaoke (16.0s)');
  const [durationMs, setDurationMs] = useState<number>(DEMO_DURATION_MS);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(850);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [uploadedPeaks, setUploadedPeaks] = useState<number[] | null>(null);

  const [extConfig, setExtConfig] = useState<ExtensionBlueprintConfig>(DEFAULT_EXTENSION_CONFIG);
  const [colSplitPct, setColSplitPct] = useState<number>(50);
  const [rowSplitPct, setRowSplitPct] = useState<number>(48);
  const [splitViewPct, setSplitViewPct] = useState<number>(46);
  const [activeSplitter, setActiveSplitter] = useState<'col' | 'row' | 'split' | null>(null);
  const [isPlayingLine, setIsPlayingLine] = useState<boolean>(false);
  const [videoFps, setVideoFps] = useState<number>(24);
  const [ffmpegLogs, setFfmpegLogs] = useState<
    Array<{
      timestamp: string;
      stage: string;
      command?: string;
      detail: string;
      level: 'info' | 'warn' | 'error';
    }>
  >([]);
  const [showFfmpegLogs, setShowFfmpegLogs] = useState<boolean>(false);
  const [mediaError, setMediaError] = useState<{
    title: string;
    detail: string;
    canFallback: boolean;
  } | null>(null);
  const [isTranscoding, setIsTranscoding] = useState<boolean>(false);

  const testbenchGridRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const decodedVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webCodecsPlayerRef = useRef<MatroskaWebCodecsPlayer | null>(null);
  const currentTimeMsRef = useRef(currentTimeMs);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);
  const lastSynthBeatRef = useRef<number>(-1);
  const lastUploadedFileRef = useRef<File | null>(null);
  const lastPreparedMetaRef = useRef<{
    hash?: string;
    videoCodec?: string;
    pixFmt?: string;
    audioCodec?: string;
  } | null>(null);
  const playLineStopMsRef = useRef<number | null>(null);

  const peaks = useMemo(
    () => uploadedPeaks ?? generateDemoWaveformPeaks(assDoc),
    [uploadedPeaks, assDoc]
  );

  const serializedAssText = useMemo(() => serializeAssDocument(assDoc), [assDoc]);

  // Play soft harmonic pulse via Web Audio API when playing built-in demo clip
  const triggerDemoPulse = useCallback((ms: number) => {
    const beatIndex = Math.floor(ms / 500);
    if (beatIndex === lastSynthBeatRef.current) return;
    lastSynthBeatRef.current = beatIndex;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const notes = [220, 261.63, 293.66, 329.63, 392, 329.63, 293.66, 261.63];
      osc.type = 'sine';
      osc.frequency.value = notes[beatIndex % notes.length];

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.04, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    } catch {
      // Ignore browser autoplay audio restriction if blocked before gesture
    }
  }, []);

  // Playback loop for both Demo Clip and uploaded HTML5 Media
  useEffect(() => {
    currentTimeMsRef.current = currentTimeMs;
  }, [currentTimeMs]);

  useEffect(() => {
    if (playbackEngine === 'mediabunny') {
      lastFrameTsRef.current = null;
      return;
    }
    if (!isPlaying) {
      lastFrameTsRef.current = null;
      return;
    }

    const videoEl = videoRef.current;

    if (mediaUrl && videoEl) {
      videoEl.playbackRate = playbackRate;
      void videoEl.play();
    }

    let rafId = 0;
    const step = (ts: number) => {
      if (mediaUrl && videoEl) {
        const vidMs = Math.round(videoEl.currentTime * 1000);
        const stopTarget = playLineStopMsRef.current;
        if (stopTarget !== null && vidMs >= stopTarget) {
          videoEl.pause();
          videoEl.currentTime = stopTarget / 1000;
          playLineStopMsRef.current = null;
          setIsPlayingLine(false);
          setCurrentTimeMs(stopTarget);
          setIsPlaying(false);
          return;
        }
        setCurrentTimeMs(vidMs);
        if (videoEl.ended) {
          playLineStopMsRef.current = null;
          setIsPlayingLine(false);
          setIsPlaying(false);
          return;
        }
      } else {
        if (lastFrameTsRef.current !== null) {
          const delta = (ts - lastFrameTsRef.current) * playbackRate;
          setCurrentTimeMs((prev) => {
            const next = prev + delta;
            const stopTarget = playLineStopMsRef.current;
            if (stopTarget !== null && next >= stopTarget) {
              playLineStopMsRef.current = null;
              setIsPlayingLine(false);
              setIsPlaying(false);
              return stopTarget;
            }
            if (next >= durationMs) {
              playLineStopMsRef.current = null;
              setIsPlayingLine(false);
              setIsPlaying(false);
              return durationMs;
            }
            triggerDemoPulse(next);
            return next;
          });
        }
        lastFrameTsRef.current = ts;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      if (mediaUrl && videoEl && !videoEl.paused) {
        videoEl.pause();
      }
    };
  }, [isPlaying, mediaUrl, playbackEngine, playbackRate, durationMs, triggerDemoPulse]);

  useEffect(() => {
    if (playbackEngine !== 'mediabunny' || !mediabunnyFile) {
      webCodecsPlayerRef.current?.close();
      webCodecsPlayerRef.current = null;
      return;
    }
    const canvas = decodedVideoCanvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let openedPlayer: MatroskaWebCodecsPlayer | null = null;
    void import('@/lib/matroska-webcodecs-player')
      .then(({ MatroskaWebCodecsPlayer }) =>
        cancelled
          ? null
          : MatroskaWebCodecsPlayer.open(mediabunnyFile, canvas, {
      onTime: (timeSeconds) => {
        const timeMs = Math.round(timeSeconds * 1000);
        const stopTarget = playLineStopMsRef.current;
        if (stopTarget !== null && timeMs >= stopTarget) {
          playLineStopMsRef.current = null;
          webCodecsPlayerRef.current?.pause();
          setCurrentTimeMs(stopTarget);
          setIsPlayingLine(false);
          setIsPlaying(false);
          return;
        }
        setCurrentTimeMs(timeMs);
      },
      onMetadata: (metadata) => {
        setDurationMs(Math.round(metadata.durationSeconds * 1000));
        setDecodedVideoDimensions({ width: metadata.width, height: metadata.height });
        setMediaName(
          `${mediabunnyFile.name} · WebCodecs (${metadata.codec})` +
            (metadata.audioAvailable ? '' : ' · no supported audio')
        );
      },
      onWaveformPeaks: setUploadedPeaks,
      onAudioError: (error) => {
        console.warn('Mediabunny audio playback:', error);
        setMediaName((name) =>
          name.includes('audio unavailable') ? name : `${name} · audio unavailable`
        );
      },
      onError: (error) => {
        setIsPlaying(false);
        setIsPlayingLine(false);
        setMediaError({
          title: 'Mediabunny WebCodecs playback failed',
          detail: error.message,
          canFallback: Boolean(lastUploadedFileRef.current),
        });
      },
      onEnded: () => {
        playLineStopMsRef.current = null;
        setIsPlayingLine(false);
        setIsPlaying(false);
      },
        })
      )
      .then(async (player) => {
        if (!player) return;
        if (cancelled) {
          player.close();
          return;
        }
        openedPlayer = player;
        webCodecsPlayerRef.current = player;
        await player.seek(currentTimeMsRef.current / 1000);
        if (!cancelled) setWebCodecsPlayerReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        openedPlayer?.close();
        if (webCodecsPlayerRef.current === openedPlayer) {
          webCodecsPlayerRef.current = null;
        }
        setWebCodecsPlayerReady(false);
        setIsPlaying(false);
        setMediaError({
          title: 'Could not open MKV with Mediabunny + WebCodecs',
          detail: error instanceof Error ? error.message : String(error),
          canFallback: Boolean(lastUploadedFileRef.current),
        });
      });

    return () => {
      cancelled = true;
      openedPlayer?.close();
      if (webCodecsPlayerRef.current === openedPlayer) {
        webCodecsPlayerRef.current = null;
      }
    };
  }, [mediabunnyFile, playbackEngine]);

  useEffect(() => {
    if (playbackEngine !== 'mediabunny' || !webCodecsPlayerReady) return;
    const player = webCodecsPlayerRef.current;
    if (!player) return;
    if (isPlaying) {
      void player.play().catch((error: unknown) => {
        setIsPlaying(false);
        setMediaError({
          title: 'Mediabunny playback could not start',
          detail: error instanceof Error ? error.message : String(error),
          canFallback: true,
        });
      });
    } else {
      player.pause();
    }
  }, [isPlaying, playbackEngine, webCodecsPlayerReady]);

  useEffect(() => {
    if (playbackEngine === 'mediabunny' && webCodecsPlayerReady) {
      webCodecsPlayerRef.current?.setPlaybackRate(playbackRate);
    }
  }, [playbackEngine, playbackRate, webCodecsPlayerReady]);

  const seekPlayheadInternal = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      setCurrentTimeMs(clamped);
      lastSynthBeatRef.current = Math.floor(clamped / 500);
      if (playbackEngine === 'mediabunny' && webCodecsPlayerRef.current) {
        void webCodecsPlayerRef.current.seek(clamped / 1000).catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          setMediaError({
            title: 'Mediabunny seek failed',
            detail: error instanceof Error ? error.message : String(error),
            canFallback: true,
          });
        });
      } else if (mediaUrl && videoRef.current) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [durationMs, mediaUrl, playbackEngine]
  );

  const handleSeek = useCallback(
    (ms: number) => {
      playLineStopMsRef.current = null;
      setIsPlayingLine(false);
      seekPlayheadInternal(ms);
    },
    [seekPlayheadInternal]
  );

  const handleStepLine = useCallback(
    (delta: -1 | 1) => {
      if (assDoc.events.length === 0) return;
      const curIdx = assDoc.events.findIndex((ev) => ev.id === selectedLineId);
      const nextIdx =
        curIdx === -1
          ? 0
          : Math.max(0, Math.min(assDoc.events.length - 1, curIdx + delta));
      const target = assDoc.events[nextIdx];
      if (!target) return;
      playLineStopMsRef.current = null;
      setIsPlayingLine(false);
      setSelectedLineId(target.id);
      seekPlayheadInternal(target.startMs);
    },
    [assDoc.events, selectedLineId, seekPlayheadInternal]
  );

  const handlePlayCurrentLine = useCallback(() => {
    if (assDoc.events.length === 0) return;
    const target =
      assDoc.events.find((ev) => ev.id === selectedLineId) ??
      assDoc.events.find((ev) => currentTimeMs >= ev.startMs && currentTimeMs <= ev.endMs) ??
      assDoc.events[0];
    if (!target) return;
    const startMs = Math.max(0, Math.min(durationMs, target.startMs));
    const endMs = Math.max(startMs + 50, Math.min(durationMs, target.endMs));
    setSelectedLineId(target.id);
    playLineStopMsRef.current = endMs;
    setIsPlayingLine(true);
    seekPlayheadInternal(startMs);
    setIsPlaying(true);
  }, [assDoc.events, selectedLineId, currentTimeMs, durationMs, seekPlayheadInternal]);

  const startSplitterDrag = useCallback(
    (axis: 'col' | 'row' | 'split', e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const targetEl = axis === 'split' ? splitContainerRef.current : testbenchGridRef.current;
      if (!targetEl) return;
      const rect = targetEl.getBoundingClientRect();
      setActiveSplitter(axis);

      const onMove = (ev: PointerEvent) => {
        if (axis === 'col') {
          const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
          setColSplitPct(Number(Math.max(25, Math.min(75, pct)).toFixed(1)));
        } else if (axis === 'row') {
          const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          setRowSplitPct(Number(Math.max(28, Math.min(74, pct)).toFixed(1)));
        } else {
          const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          setSplitViewPct(Number(Math.max(25, Math.min(75, pct)).toFixed(1)));
        }
      };

      const onUp = () => {
        setActiveSplitter(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    []
  );

  const appendFfmpegLogs = useCallback(
    (
      entries: Array<{
        timestamp?: string;
        stage: string;
        command?: string;
        detail: string;
        level?: 'info' | 'warn' | 'error';
      }>
    ) => {
      if (!entries.length) return;
      const normalized = entries.map((e) => ({
        timestamp: e.timestamp || new Date().toISOString(),
        stage: e.stage,
        ...(e.command ? { command: e.command } : {}),
        detail: e.detail,
        level: (e.level ?? 'info') as 'info' | 'warn' | 'error',
      }));
      for (const item of normalized) {
        const msg = `[FFmpeg][${item.stage}] ${item.command ? `${item.command} -> ` : ''}${item.detail}`;
        if (item.level === 'error') {
          console.error(msg);
        } else if (item.level === 'warn') {
          console.warn(msg);
        } else {
          console.log(msg);
        }
      }
      setFfmpegLogs((prev) => [...prev, ...normalized].slice(-120));
    },
    []
  );

  const parseApiJsonSafe = async <T extends Record<string, unknown>>(res: Response): Promise<T> => {
    const contentType = res.headers.get('content-type') || '';
    const rawText = await res.text();
    if (!contentType.includes('application/json')) {
      const trimmed = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      throw new Error(
        `HTTP ${res.status} (${contentType || 'non-JSON'}): ${trimmed.slice(0, 180) || 'Empty response body'}`
      );
    }
    try {
      return JSON.parse(rawText) as T;
    } catch {
      throw new Error(`HTTP ${res.status} invalid JSON response: ${rawText.slice(0, 140)}`);
    }
  };

  type MediaPrepResponse = {
    mediaUrl?: string;
    hash?: string;
    mode?: string;
    durationSec?: number;
    fps?: number;
    waveformPeaks?: number[];
    videoCodec?: string;
    pixFmt?: string;
    audioCodec?: string;
    container?: string;
    canFallback?: boolean;
    needsReupload?: boolean;
    error?: string;
    logs?: Array<{
      timestamp: string;
      stage: string;
      command?: string;
      detail: string;
      level: 'info' | 'warn' | 'error';
    }>;
  };

  const applyMediaPrepSuccess = (
    fileName: string,
    format: 'mp4' | 'webm',
    mode: 'copy' | 'transcode',
    data: MediaPrepResponse
  ) => {
    setMediaError(null);
    setWebCodecsPlayerReady(false);
    setMediabunnyFile(null);
    setDecodedVideoDimensions(null);
    lastPreparedMetaRef.current = {
      hash: data.hash,
      videoCodec: data.videoCodec,
      pixFmt: data.pixFmt,
      audioCodec: data.audioCodec,
    };
    setMediaUrl(data.mediaUrl || null);
    setDurationMs(Math.max(1000, Math.round((data.durationSec || 16) * 1000)));
    if (typeof data.fps === 'number' && Number.isFinite(data.fps) && data.fps > 0) {
      setVideoFps(data.fps);
    }
    setUploadedPeaks(Array.isArray(data.waveformPeaks) ? data.waveformPeaks : null);
    setMediaName(
      `${fileName} · ${data.videoCodec ?? 'video'} (${mode})→${data.container ?? format} · ${data.audioCodec ?? 'audio'}`
    );
    appendFfmpegLogs([
      {
        stage: 'client-ready',
        detail: `Loaded ${mode} stream ${data.mediaUrl} (${data.videoCodec ?? '?'}/${data.pixFmt ?? '?'} + ${data.audioCodec ?? '?'}, ${data.fps ?? 24} fps, ${data.durationSec?.toFixed(2) ?? '?'}s)`,
        level: 'info',
      },
    ]);
  };

  const prepareViaServerFfmpeg = async (
    file: File,
    format: 'mp4' | 'webm',
    mode: 'copy' | 'transcode' = 'copy'
  ) => {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    appendFfmpegLogs([
      {
        stage: 'client-start',
        detail: `Preparing "${file.name}" (${sizeMb} MB, target=${format}, mode=${mode})`,
        level: 'info',
      },
    ]);
    setMediaError(null);
    setMediaName(
      mode === 'copy'
        ? `Remuxing ${file.name} via stream copy...`
        : `Transcoding ${file.name} via FFmpeg (${format.toUpperCase()})...`
    );

    try {
      const CHUNK_THRESHOLD_BYTES = 4 * 1024 * 1024;
      const CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
      let res: Response;
      let data: MediaPrepResponse;

      if (file.size > CHUNK_THRESHOLD_BYTES) {
        const uploadId = `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);
        appendFfmpegLogs([
          {
            stage: 'client-chunk',
            detail: `Using chunked upload (${totalChunks} chunks @ 6 MB, session=${uploadId})`,
            level: 'info',
          },
        ]);

        for (let i = 0; i < totalChunks; i++) {
          const start = i * CHUNK_SIZE_BYTES;
          const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
          const slice = file.slice(start, end);
          const pct = Math.round(((i + 1) / totalChunks) * 100);
          setMediaName(`Uploading ${file.name} (${pct}% · chunk ${i + 1}/${totalChunks})...`);

          const chunkRes = await fetch(
            `/api/media/prepare?action=chunk&uploadId=${encodeURIComponent(uploadId)}&index=${i}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: slice,
            }
          );
          const chunkJson = await parseApiJsonSafe<MediaPrepResponse>(chunkRes);
          if (Array.isArray(chunkJson.logs)) appendFfmpegLogs(chunkJson.logs);
          if (!chunkRes.ok) {
            throw new Error(chunkJson.error || `Chunk #${i + 1} failed (HTTP ${chunkRes.status})`);
          }
        }

        setMediaName(
          mode === 'copy'
            ? `Running FFprobe & stream-copy remux on ${file.name}...`
            : `Transcoding ${file.name} to H.264/AAC...`
        );
        res = await fetch('/api/media/prepare?action=finalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadId,
            fileName: file.name,
            totalChunks,
            format,
            mode,
          }),
        });
        data = await parseApiJsonSafe<MediaPrepResponse>(res);
      } else {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('format', format);
        formData.append('mode', mode);
        res = await fetch('/api/media/prepare', { method: 'POST', body: formData });
        data = await parseApiJsonSafe<MediaPrepResponse>(res);
      }

      if (Array.isArray(data.logs)) appendFfmpegLogs(data.logs);

      if (res.status === 422 && data.canFallback) {
        lastPreparedMetaRef.current = {
          hash: data.hash,
          videoCodec: data.videoCodec,
          pixFmt: data.pixFmt,
          audioCodec: data.audioCodec,
        };
        if (typeof data.durationSec === 'number' && data.durationSec > 0) {
          setDurationMs(Math.round(data.durationSec * 1000));
        }
        if (typeof data.fps === 'number' && Number.isFinite(data.fps) && data.fps > 0) {
          setVideoFps(data.fps);
        }
        if (Array.isArray(data.waveformPeaks)) {
          setUploadedPeaks(data.waveformPeaks);
        }
        setMediaUrl(null);
        setMediaName(`${file.name} · Stream copy requires fallback`);
        setMediaError({
          title: 'Untouched stream copy could not mux into MP4',
          detail: `Streams: ${data.videoCodec ?? 'unknown'} (${data.pixFmt ?? 'n/a'}) / ${data.audioCodec ?? 'unknown'}. ${data.error || ''}`,
          canFallback: true,
        });
        return;
      }

      if (!res.ok || !data.mediaUrl) {
        throw new Error(data.error || 'FFmpeg remuxing failed');
      }

      applyMediaPrepSuccess(file.name, format, mode, data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'failed';
      appendFfmpegLogs([
        {
          stage: 'client-error',
          detail: msg,
          level: 'error',
        },
      ]);
      setShowFfmpegLogs(true);
      setMediaName(`${file.name} · FFmpeg error: ${msg}`);
      setMediaError({
        title: 'Media preparation failed',
        detail: msg,
        canFallback: mode === 'copy' && Boolean(lastUploadedFileRef.current),
      });
    }
  };

  const handleTranscodeFallback = async () => {
    const file = lastUploadedFileRef.current;
    if (!file || isTranscoding) return;
    setPlaybackEngine('ffmpeg');
    setWebCodecsPlayerReady(false);
    setMediabunnyFile(null);
    setDecodedVideoDimensions(null);
    setIsTranscoding(true);
    setMediaError(null);
    setIsPlaying(false);

    try {
      const cachedHash = lastPreparedMetaRef.current?.hash;
      if (cachedHash) {
        appendFfmpegLogs([
          {
            stage: 'client-fallback',
            detail: `Requesting H.264/AAC compatibility transcode from cached source (${cachedHash})`,
            level: 'info',
          },
        ]);
        setMediaName(`Transcoding ${file.name} (H.264 / AAC fallback)...`);
        const res = await fetch('/api/media/prepare?action=transcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hash: cachedHash,
            fileName: file.name,
            format: 'mp4',
          }),
        });
        const data = await parseApiJsonSafe<MediaPrepResponse>(res);
        if (Array.isArray(data.logs)) appendFfmpegLogs(data.logs);
        if (res.ok && data.mediaUrl) {
          applyMediaPrepSuccess(file.name, 'mp4', 'transcode', data);
          return;
        }
        if (res.status !== 404 && !data.needsReupload) {
          throw new Error(data.error || 'Compatibility transcode failed');
        }
      }

      await prepareViaServerFfmpeg(file, 'mp4', 'transcode');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Compatibility transcode failed';
      appendFfmpegLogs([
        {
          stage: 'client-fallback-error',
          detail: msg,
          level: 'error',
        },
      ]);
      setShowFfmpegLogs(true);
      setMediaError({
        title: 'Transcode fallback failed',
        detail: msg,
        canFallback: false,
      });
    } finally {
      setIsTranscoding(false);
    }
  };

  const loadMediaWithEngine = async (
    file: File,
    engine: 'ffmpeg' | 'mediabunny'
  ) => {
    if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
    lastUploadedFileRef.current = file;
    lastPreparedMetaRef.current = null;
    setMediaError(null);
    setIsTranscoding(false);
    setIsPlaying(false);
    setCurrentTimeMs(0);
    setVideoFps(24);
    setUploadedPeaks(null);
    setMediaUrl(null);
    setMediabunnyFile(null);
    setWebCodecsPlayerReady(false);
    setDecodedVideoDimensions(null);

    const ext = file.name.toLowerCase();
    if (engine === 'mediabunny') {
      if (!ext.endsWith('.mkv')) {
        setMediaName(`${file.name} · Mediabunny requires an MKV file`);
        setMediaError({
          title: 'Mediabunny mode currently supports Matroska (.mkv) files',
          detail: 'Switch to the FFmpeg/browser path to load this file type.',
          canFallback: false,
        });
        return;
      }
      appendFfmpegLogs([
        {
          stage: 'client-mediabunny',
          detail: `Loading "${file.name}" with Mediabunny range-based Matroska demuxing and WebCodecs`,
          level: 'info',
        },
      ]);
      setMediaName(`${file.name} · Opening with Mediabunny + WebCodecs...`);
      setUploadedPeaks(new Array(520).fill(0));
      setMediabunnyFile(file);
      return;
    }

    const needsFfmpegContainer =
      ext.endsWith('.mkv') ||
      ext.endsWith('.avi') ||
      ext.endsWith('.ts') ||
      ext.endsWith('.flv') ||
      ext.endsWith('.wmv');

    if (needsFfmpegContainer) {
      setMediaUrl(null);
      await prepareViaServerFfmpeg(file, 'mp4', 'copy');
      return;
    }

    appendFfmpegLogs([
      {
        stage: 'client-direct',
        detail: `Loading native browser media "${file.name}" via Blob URL`,
        level: 'info',
      },
    ]);
    const objectUrl = URL.createObjectURL(file);
    setMediaUrl(objectUrl);
    setMediaName(file.name);

    const tempEl = document.createElement('video');
    tempEl.preload = 'metadata';
    tempEl.src = objectUrl;
    tempEl.onloadedmetadata = () => {
      if (Number.isFinite(tempEl.duration) && tempEl.duration > 0) {
        setDurationMs(Math.round(tempEl.duration * 1000));
      }
    };

    try {
      const buf = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buf);
      const channel = decoded.getChannelData(0);
      const bucketCount = 520;
      const step = Math.max(1, Math.floor(channel.length / bucketCount));
      const extracted: number[] = [];
      for (let i = 0; i < channel.length; i += step) {
        let maxPeak = 0;
        for (let j = 0; j < step && i + j < channel.length; j++) {
          const val = Math.abs(channel[i + j]);
          if (val > maxPeak) maxPeak = val;
        }
        extracted.push(Number(maxPeak.toFixed(3)));
      }
      setUploadedPeaks(extracted);
      setDurationMs(Math.round(decoded.duration * 1000));
      await ctx.close();
    } catch {
      await prepareViaServerFfmpeg(file, 'mp4', 'copy');
    }
  };

  const handleUploadMedia = (file: File) => loadMediaWithEngine(file, playbackEngine);

  const handlePlaybackEngineChange = (engine: 'ffmpeg' | 'mediabunny') => {
    if (engine === playbackEngine) return;
    setPlaybackEngine(engine);
    setWebCodecsPlayerReady(false);
    const file = lastUploadedFileRef.current;
    if (file) void loadMediaWithEngine(file, engine);
  };

  const handleMediaError = (err: { code?: number; message: string }) => {
    const file = lastUploadedFileRef.current;
    const meta = lastPreparedMetaRef.current;
    const codecHint = meta
      ? `Codecs: ${meta.videoCodec ?? 'unknown'} (${meta.pixFmt ?? 'n/a'}) / ${meta.audioCodec ?? 'unknown'}. `
      : '';
    const detail = `${codecHint}${err.message}`;
    setIsPlaying(false);
    appendFfmpegLogs([
      {
        stage: 'client-decode-error',
        detail: `HTML5 video decode failed${file ? ` for "${file.name}"` : ''}: ${detail}`,
        level: 'error',
      },
    ]);
    setMediaError({
      title: 'Browser cannot decode stream-copied video/audio',
      detail,
      canFallback: Boolean(file),
    });
  };

  const handleResetDemoMedia = () => {
    if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
    lastUploadedFileRef.current = null;
    lastPreparedMetaRef.current = null;
    setMediaError(null);
    setIsTranscoding(false);
    setIsPlaying(false);
    setMediaUrl(null);
    setMediabunnyFile(null);
    setWebCodecsPlayerReady(false);
    setDecodedVideoDimensions(null);
    setMediaName('Built-in Demo Karaoke (16.0s)');
    setDurationMs(DEMO_DURATION_MS);
    setVideoFps(24);
    setUploadedPeaks(null);
    setCurrentTimeMs(850);
  };

  const handleUpdateLine = (id: string, updates: Partial<AssDialogueLine>) => {
    setAssDoc((prev) => ({
      ...prev,
      events: prev.events.map((ev) => (ev.id === id ? { ...ev, ...updates } : ev)),
    }));
  };

  const handleAdjustLineTiming = (id: string, startMs: number, endMs: number) => {
    handleUpdateLine(id, {
      startMs,
      endMs,
      start: formatMsToAssTime(startMs),
      end: formatMsToAssTime(endMs),
    });
  };

  const handleAddLine = () => {
    setAssDoc((prev) => {
      const nextNum = prev.events.length + 1;
      const startMs = Math.min(durationMs - 1000, Math.max(0, Math.round(currentTimeMs)));
      const endMs = Math.min(durationMs, startMs + 2500);
      const newLine: AssDialogueLine = {
        id: `line-${Date.now()}`,
        lineNumber: nextNum,
        isComment: false,
        layer: 0,
        start: formatMsToAssTime(startMs),
        end: formatMsToAssTime(endMs),
        startMs,
        endMs,
        style: prev.styles[0]?.name ?? 'KaraokeLead',
        actor: 'Vocal',
        marginL: 0,
        marginR: 0,
        marginV: 0,
        effect: 'karaoke',
        text: '{\\kf60}New {\\kf80}karaoke {\\kf110}line',
      };
      setSelectedLineId(newLine.id);
      return { ...prev, events: [...prev.events, newLine] };
    });
  };

  const handleDeleteLine = (id: string) => {
    setAssDoc((prev) => {
      const filtered = prev.events
        .filter((ev) => ev.id !== id)
        .map((ev, idx) => ({ ...ev, lineNumber: idx + 1 }));
      return { ...prev, events: filtered };
    });
  };

  const handleApplyAiPatches = (patches: AiPatchItem[]) => {
    setAssDoc((prev) => ({
      ...prev,
      events: prev.events.map((ev) => {
        const patch = patches.find((p) => p.lineNumber === ev.lineNumber);
        if (!patch) return ev;
        const start = patch.start ?? ev.start;
        const end = patch.end ?? ev.end;
        return {
          ...ev,
          layer: patch.layer ?? ev.layer,
          start,
          end,
          text: patch.text ?? ev.text,
        };
      }),
    }));
    // Re-parse timecodes cleanly
    setAssDoc((prev) => {
      const cloned = { ...prev };
      cloned.events = prev.events.map((ev) => ({
        ...ev,
        startMs: parseAssTimeToMsHelper(ev.start, ev.startMs),
        endMs: parseAssTimeToMsHelper(ev.end, ev.endMs),
      }));
      return cloned;
    });
  };

  const handleQuickExportZip = async () => {
    const files = generateExtensionFiles(extConfig);
    const zip = new JSZip();
    for (const f of files) {
      zip.file(f.path, f.content);
    }
    await Promise.all(
      JASSUB_ASSET_PATHS.map(async (assetName) => {
        const res = await fetch(`/jassub/${assetName}`);
        if (!res.ok) {
          throw new Error(`Failed to load JASSUB asset ${assetName}: ${res.status}`);
        }
        zip.file(`webview/jassub/${assetName}`, await res.arrayBuffer());
      })
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ssa-karaoke-studio-vscode-ext.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const testbenchSection = (
    <section id="testbench" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-[var(--ink-primary)] font-[family-name:var(--font-display)]">
            Three-Pane Broadcast Editor Testbench
          </h2>
          <span className="px-2 py-0.5 text-[11px] font-mono border border-[#D97706] bg-[var(--bg-panel)] text-[#B45309] dark:text-[#FCD34D]">
            inside vscode editor the size would be smaller make sure button would have easy access
          </span>
        </div>
        <div className="text-xs text-[var(--ink-secondary)] font-mono tabular-nums">
          Top-Left Video · Top-Right Waveform · Bottom Parsed ASS Grid ({assDoc.events.length} lines)
        </div>
      </div>

      {showFfmpegLogs && (
        <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--ink-primary)]">
              <TerminalSquare className="w-3.5 h-3.5" />
              <span>FFmpeg CLI Execution Console ({ffmpegLogs.length})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFfmpegLogs([])}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] bg-[var(--bg-editor)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
              <button
                type="button"
                onClick={() => setShowFfmpegLogs(false)}
                aria-label="Close FFmpeg log panel"
                className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-40 overflow-auto p-2.5 bg-[var(--bg-editor)] font-mono text-[11px] leading-relaxed flex flex-col gap-1">
            {ffmpegLogs.length === 0 ? (
              <div className="text-[var(--ink-muted)]">
                No FFmpeg steps logged yet. Load an .mkv, .avi, .ts, or video file to trace every FFprobe and FFmpeg command line.
              </div>
            ) : (
              ffmpegLogs.map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className={`border-b border-[var(--border-subtle)] pb-1 last:border-b-0 ${
                    entry.level === 'error'
                      ? 'text-[var(--accent-signal)]'
                      : entry.level === 'warn'
                        ? 'text-[#B45309] dark:text-[#FCD34D]'
                        : 'text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="text-[var(--ink-muted)] mr-2 tabular-nums">
                    [{entry.timestamp.slice(11, 23)}]
                  </span>
                  <span className="text-[var(--ink-secondary)] mr-2">[{entry.stage}]</span>
                  {entry.command && (
                    <span className="text-[var(--ink-primary)] font-semibold mr-2 break-all">
                      $ {entry.command}
                    </span>
                  )}
                  <span className="text-[var(--ink-secondary)] break-all">{entry.detail}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div
        ref={testbenchGridRef}
        className="grid grid-cols-1 gap-3 lg:gap-0 testbench-split-grid lg:min-h-[760px]"
        style={
          {
            '--wb-col-pct': `${colSplitPct}%`,
            '--wb-row-pct': `${rowSplitPct}%`,
          } as React.CSSProperties
        }
      >
        <VideoMonitorPane
          lines={assDoc.events}
          styles={assDoc.styles}
          assContent={serializedAssText}
          currentTimeMs={currentTimeMs}
          durationMs={durationMs}
          fps={videoFps}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
          mediaUrl={mediaUrl}
          playbackEngine={playbackEngine}
          mediabunnyFile={mediabunnyFile}
          decodedVideoCanvasRef={decodedVideoCanvasRef}
          decodedVideoDimensions={decodedVideoDimensions}
          mediaName={mediaName}
          hasLines={assDoc.events.length > 0}
          isPlayingLine={isPlayingLine}
          ffmpegLogCount={ffmpegLogs.length}
          showFfmpegLogs={showFfmpegLogs}
          mediaError={mediaError}
          isTranscoding={isTranscoding}
          onToggleFfmpegLogs={() => setShowFfmpegLogs((v) => !v)}
          onTogglePlay={() => {
            playLineStopMsRef.current = null;
            setIsPlayingLine(false);
            setIsPlaying((p) => !p);
          }}
          onPlayCurrentLine={handlePlayCurrentLine}
          onPrevLine={() => handleStepLine(-1)}
          onNextLine={() => handleStepLine(1)}
          onSeek={handleSeek}
          onRateChange={setPlaybackRate}
          onPlaybackEngineChange={handlePlaybackEngineChange}
          onUploadMedia={handleUploadMedia}
          onResetDemoMedia={handleResetDemoMedia}
          onTranscodeFallback={handleTranscodeFallback}
          onMediaError={handleMediaError}
          videoRef={videoRef}
        />

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize video preview and waveform panes"
          tabIndex={0}
          onPointerDown={(e) => startSplitterDrag('col', e)}
          onDoubleClick={() => setColSplitPct(50)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setColSplitPct((p) => Math.max(25, p - 2));
            if (e.key === 'ArrowRight') setColSplitPct((p) => Math.min(75, p + 2));
          }}
          title="Drag to resize Video and Waveform width (double-click to reset)"
          className={`hidden lg:flex items-center justify-center cursor-col-resize select-none touch-none transition-colors ${
            activeSplitter === 'col'
              ? 'bg-[var(--accent-action)]'
              : 'bg-[var(--bg-workbench)] hover:bg-[var(--border-hairline)]'
          }`}
        >
          <div className="w-px h-8 bg-[var(--ink-muted)]" />
        </div>

        <AudioWaveformPane
          peaks={peaks}
          lines={assDoc.events}
          selectedLineId={selectedLineId}
          currentTimeMs={currentTimeMs}
          durationMs={durationMs}
          onSeek={handleSeek}
          onSelectLine={(id) => setSelectedLineId(id)}
          onAdjustLineTiming={handleAdjustLineTiming}
        />

        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize media row and subtitle grid height"
          tabIndex={0}
          onPointerDown={(e) => startSplitterDrag('row', e)}
          onDoubleClick={() => setRowSplitPct(48)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') setRowSplitPct((p) => Math.max(28, p - 2));
            if (e.key === 'ArrowDown') setRowSplitPct((p) => Math.min(74, p + 2));
          }}
          title="Drag to resize Top Media and Bottom Grid height (double-click to reset)"
          className={`hidden lg:flex lg:col-span-3 items-center justify-center cursor-row-resize select-none touch-none transition-colors ${
            activeSplitter === 'row'
              ? 'bg-[var(--accent-action)]'
              : 'bg-[var(--bg-workbench)] hover:bg-[var(--border-hairline)]'
          }`}
        >
          <div className="h-px w-10 bg-[var(--ink-muted)]" />
        </div>

        <div className="lg:col-span-3 min-h-0">
          <SubtitleEditorPane
            doc={assDoc}
            selectedLineId={selectedLineId}
            currentTimeMs={currentTimeMs}
            toolbarLayout={extConfig.toolbarLayout}
            onSelectLine={(line) => {
              setSelectedLineId(line.id);
              handleSeek(line.startMs);
            }}
            onUpdateLine={handleUpdateLine}
            onAddLine={handleAddLine}
            onDeleteLine={handleDeleteLine}
            onReplaceRawSubtitle={(raw, fileName) =>
              setAssDoc(parseSubtitleDocument(raw, fileName))
            }
            onChangeFormat={(sourceFormat: SubtitleFormat) =>
              setAssDoc((prev) => ({ ...prev, sourceFormat }))
            }
            onUpdateScriptInfo={(scriptInfo) =>
              setAssDoc((prev) => ({ ...prev, scriptInfo }))
            }
            onUpdateStyles={(styles) =>
              setAssDoc((prev) => ({ ...prev, styles }))
            }
            onApplyAiPatches={handleApplyAiPatches}
          />
        </div>
      </div>
    </section>
  );

  const modeSwitcherBar = (
    <div className="flex items-center gap-1 p-1 bg-[var(--bg-panel)] border border-[var(--border-hairline)] shrink-0">
      {(
        [
          { id: 'both', label: 'Full Workbench' },
          { id: 'scripter', label: 'Architecture & Scripter' },
          { id: 'split', label: 'Split View' },
          { id: 'testbench', label: '3-Pane Testbench' },
        ] as const
      ).map((mode) => (
        <button
          key={mode.id}
          type="button"
          onClick={() => setWorkspaceMode(mode.id)}
          className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            workspaceMode === mode.id
              ? 'bg-[var(--accent-action)] text-[var(--accent-action-fg)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-workbench)] text-[var(--ink-primary)]">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="#top"
              className="text-base font-semibold tracking-tight text-[var(--ink-primary)] font-[family-name:var(--font-display)] whitespace-nowrap shrink-0"
            >
              ASS Studio
            </a>
            <button
              type="button"
              onClick={() => applyWorkbenchTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[var(--ink-secondary)]">
            <a
              href="#testbench"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Testbench
            </a>
            <a
              href="#architecture"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#scripter"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Code Scripter
            </a>
            <a
              href="#workflow"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <button
              type="button"
              onClick={() => setWorkspaceMode((m) => (m === 'split' ? 'both' : 'split'))}
              aria-pressed={workspaceMode === 'split'}
              title="Toggle Split View (Top: Architecture & Scripter, Bottom: 3-Pane Testbench)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                workspaceMode === 'split'
                  ? 'bg-[var(--accent-action)] text-[var(--accent-action-fg)] border-[var(--border-strong)]'
                  : 'bg-[var(--bg-editor)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Rows2 className="w-3.5 h-3.5" />
              Split View
            </button>
          </nav>

          <button
            type="button"
            onClick={handleQuickExportZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Extension
          </button>
        </div>
      </header>

      {workspaceMode === 'split' ? (
        <main
          id="top"
          className="h-[calc(100vh-55px)] max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-3 flex flex-col gap-2 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)] shrink-0">
            <div className="text-xs font-mono text-[var(--ink-secondary)]">
              Split View · Top: Architecture &amp; Scripter ({splitViewPct}%) · Bottom: 3-Pane Testbench ({(100 - splitViewPct).toFixed(1)}%)
            </div>
            {modeSwitcherBar}
          </div>

          <div ref={splitContainerRef} className="flex-1 min-h-0 flex flex-col">
            <div
              style={{ height: `${splitViewPct}%` }}
              className="min-h-[140px] overflow-auto border border-[var(--border-hairline)] bg-[var(--bg-workbench)] p-3"
            >
              <ExtensionArchitecturePanel
                config={extConfig}
                onChangeConfig={setExtConfig}
              />
            </div>

            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Architecture top row and Testbench bottom row"
              tabIndex={0}
              onPointerDown={(e) => startSplitterDrag('split', e)}
              onDoubleClick={() => setSplitViewPct(46)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') setSplitViewPct((p) => Math.max(25, p - 2));
                if (e.key === 'ArrowDown') setSplitViewPct((p) => Math.min(75, p + 2));
              }}
              title="Drag to resize Top Architecture and Bottom Testbench rows (double-click to reset)"
              className={`h-2 shrink-0 flex items-center justify-center cursor-row-resize select-none touch-none transition-colors ${
                activeSplitter === 'split'
                  ? 'bg-[var(--accent-action)]'
                  : 'bg-[var(--bg-workbench)] hover:bg-[var(--border-hairline)]'
              }`}
            >
              <div className="h-px w-12 bg-[var(--ink-muted)]" />
            </div>

            <div className="flex-1 min-h-[180px] overflow-auto border border-[var(--border-hairline)] bg-[var(--bg-workbench)] p-3">
              {testbenchSection}
            </div>
          </div>
        </main>
      ) : (
        <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-8">
          {/* Focused Editorial Header + Workspace Mode Switcher */}
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[var(--border-hairline)] pb-6"
          >
            <div className="max-w-2xl">
              <div className="text-xs text-[var(--ink-secondary)] font-mono mb-2">
                VS Code Extension Architect · ASS / SRT / WebVTT · Bundled FFmpeg
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] font-[family-name:var(--font-display)] text-balance">
                Native VS Code Extension Scripter for SubStation Alpha, SRT, VTT &amp; AI Karaoke
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)] leading-relaxed">
                Design and export a three-pane VS Code Custom Editor supporting .ass, .srt, and .vtt files with bundled FFmpeg media tracking, columnar line editing, and agentic batch \k-tag synchronization.
              </p>
            </div>

            <div className="self-start lg:self-end">{modeSwitcherBar}</div>
          </motion.section>

          {/* Architecture & Code Scripter */}
          {(workspaceMode === 'both' || workspaceMode === 'scripter') && (
            <ExtensionArchitecturePanel
              config={extConfig}
              onChangeConfig={setExtConfig}
            />
          )}

          {/* Exact Three-Pane Broadcast Testbench: Top-Left Video, Top-Right Audio, Bottom Subtitle Editor */}
          {(workspaceMode === 'both' || workspaceMode === 'testbench') && testbenchSection}

          {/* Concise Agentic Workflow Reference */}
          <section
            id="workflow"
            className="border-t border-[var(--border-hairline)] pt-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-[var(--ink-secondary)]"
          >
            <div>
              <h3 className="text-sm font-medium text-[var(--ink-primary)]">
                01. On-Demand FFmpeg &amp; FFprobe Sidecar
              </h3>
              <p className="mt-1.5 leading-relaxed">
                On first media load, the exported VS Code extension checks system PATH and local storage for FFmpeg/FFprobe, prompting to download if missing—keeping the VSIX lean while remuxing MKV/AVI containers and extracting PCM waveform peaks.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-[var(--ink-primary)]">
                02. Columnar ASS + Lua/Python Syntax
              </h3>
              <p className="mt-1.5 leading-relaxed">
                Every Dialogue event maps cleanly to Line #, Layer, Start, End, and Dialog columns while TextMate grammars highlight \k, \kf, \ko, and override blocks alongside Lua karaskel and Python pysubs2 helpers.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-[var(--ink-primary)]">
                03. Agentic Karaoke Batch Synchronization
              </h3>
              <p className="mt-1.5 leading-relaxed">
                Instead of fragile GUI automation via an Aegisub MCP server, the extension exposes a structured vscode.lm tool so AI coding assistants edit timing, layers, and syllable \k tags directly through WorkspaceEdit diffs.
              </p>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}

function parseAssTimeToMsHelper(timeStr: string, fallback: number): number {
  const match = /^(\d+):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/.exec(timeStr.trim());
  if (!match) return fallback;
  const ms =
    match[4].length === 3 ? Number(match[4]) : Number(match[4].padEnd(2, '0')) * 10;
  return (
    Number(match[1]) * 3600000 +
    Number(match[2]) * 60000 +
    Number(match[3]) * 1000 +
    ms
  );
}
