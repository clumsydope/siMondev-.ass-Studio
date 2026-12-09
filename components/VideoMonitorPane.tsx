'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type JASSUB from 'jassub';
import {
  Play,
  Pause,
  CirclePlay,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Upload,
  RotateCcw,
  Film,
  TerminalSquare,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  AssDialogueLine,
  AssStyle,
  assHexToRgba,
  parseKaraokeTokens,
  stripAssTags,
  formatMsToBroadcastTimecode,
} from '@/lib/ass-parser';

type JassubWindow = Window & { JASSUB?: typeof JASSUB };

let jassubScriptPromise: Promise<typeof JASSUB> | null = null;

function loadJassubScript(): Promise<typeof JASSUB> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('JASSUB requires a browser environment'));
  }
  const win = window as JassubWindow;
  if (win.JASSUB) {
    return Promise.resolve(win.JASSUB);
  }
  if (!jassubScriptPromise) {
    jassubScriptPromise = new Promise<typeof JASSUB>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-jassub="1"]');
      const script = existing ?? document.createElement('script');
      script.type = 'module';
      script.src = '/jassub/jassub.js';
      script.dataset.jassub = '1';
      script.onload = () => {
        if (win.JASSUB) {
          resolve(win.JASSUB);
        } else {
          jassubScriptPromise = null;
          reject(new Error('JASSUB global not found after module load'));
        }
      };
      script.onerror = () => {
        jassubScriptPromise = null;
        reject(new Error('Failed to load /jassub/jassub.js'));
      };
      if (!existing) {
        document.head.appendChild(script);
      }
    });
  }
  return jassubScriptPromise;
}

interface VideoMonitorPaneProps {
  lines: AssDialogueLine[];
  styles: AssStyle[];
  assContent: string;
  currentTimeMs: number;
  durationMs: number;
  fps?: number;
  isPlaying: boolean;
  playbackRate: number;
  mediaUrl: string | null;
  playbackEngine: 'ffmpeg' | 'mediabunny';
  mediabunnyFile: File | null;
  decodedVideoCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  decodedVideoDimensions: { width: number; height: number } | null;
  mediaName: string;
  hasLines?: boolean;
  isPlayingLine?: boolean;
  ffmpegLogCount?: number;
  showFfmpegLogs?: boolean;
  mediaError?: { title: string; detail: string; canFallback: boolean } | null;
  isTranscoding?: boolean;
  onToggleFfmpegLogs?: () => void;
  onTogglePlay: () => void;
  onPlayCurrentLine?: () => void;
  onPrevLine?: () => void;
  onNextLine?: () => void;
  onSeek: (ms: number) => void;
  onRateChange: (rate: number) => void;
  onPlaybackEngineChange: (engine: 'ffmpeg' | 'mediabunny') => void;
  onUploadMedia: (file: File) => void;
  onResetDemoMedia: () => void;
  onTranscodeFallback?: () => void;
  onMediaError?: (err: { code?: number; message: string }) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export function VideoMonitorPane({
  lines,
  styles,
  assContent,
  currentTimeMs,
  durationMs,
  fps = 24,
  isPlaying,
  playbackRate,
  mediaUrl,
  playbackEngine,
  mediabunnyFile,
  decodedVideoCanvasRef,
  decodedVideoDimensions,
  mediaName,
  hasLines = lines.length > 0,
  isPlayingLine = false,
  ffmpegLogCount = 0,
  showFfmpegLogs = false,
  mediaError = null,
  isTranscoding = false,
  onToggleFfmpegLogs,
  onTogglePlay,
  onPlayCurrentLine,
  onPrevLine,
  onNextLine,
  onSeek,
  onRateChange,
  onPlaybackEngineChange,
  onUploadMedia,
  onResetDemoMedia,
  onTranscodeFallback,
  onMediaError,
  videoRef,
}: VideoMonitorPaneProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const assCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const jassubRef = useRef<JASSUB | null>(null);
  const jassubReadyRef = useRef(false);
  const jassubTrackRef = useRef<string | null>(null);
  const jassubSizeRef = useRef<{ width: number; height: number } | null>(null);
  const sourceDimensionsRef = useRef({ width: 1920, height: 1080 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasMediabunnyMedia = playbackEngine === 'mediabunny' && Boolean(mediabunnyFile);
  const hasMedia = Boolean(mediaUrl || hasMediabunnyMedia);

  const currentTimeMsRef = useRef(currentTimeMs);
  const assContentRef = useRef(assContent);
  const lastJassubTimeSyncRef = useRef<number>(0);

  useEffect(() => {
    currentTimeMsRef.current = currentTimeMs;
    assContentRef.current = assContent;
  }, [currentTimeMs, assContent]);

  const [editingFrame, setEditingFrame] = useState(false);
  const [frameDraft, setFrameDraft] = useState('');
  const [jassubMode, setJassubMode] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [overlayBox, setOverlayBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>({ left: 0, top: 0, width: 640, height: 360 });

  const safeFps = fps > 0 ? fps : 24;
  const currentFrame = Math.max(0, Math.round((currentTimeMs / 1000) * safeFps));
  const maxFrame = Math.max(0, Math.round((durationMs / 1000) * safeFps));

  const commitFrameJump = (rawValue: string) => {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      const clampedFrame = Math.min(maxFrame, Math.max(0, parsed));
      const targetMs = Math.min(durationMs, Math.max(0, Math.round((clampedFrame / safeFps) * 1000)));
      onSeek(targetMs);
    }
    setEditingFrame(false);
  };

  const activeLines = lines.filter(
    (l) => !l.isComment && currentTimeMs >= l.startMs && currentTimeMs <= l.endMs
  );

  const renderJassubAt = useCallback((timeMs: number) => {
    const instance = jassubRef.current;
    if (!instance || !jassubReadyRef.current) return;
    const { width, height } = sourceDimensionsRef.current;
    void instance
      .manualRender({
        expectedDisplayTime: performance.now(),
        width,
        height,
        mediaTime: Math.max(0, timeMs) / 1000,
      }, true)
      .catch((err: unknown) => {
        console.error('JASSUB render failed:', err);
        jassubReadyRef.current = false;
        setJassubMode('fallback');
      });
  }, []);

  // Compute the letterboxed frame rectangle used by JASSUB's transparent canvas.
  const syncOverlayBounds = useCallback(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const stageW = stageEl.clientWidth;
    const stageH = stageEl.clientHeight;
    if (stageW <= 0 || stageH <= 0) return;

    const videoEl = videoRef.current;
    let sourceWidth = 1920;
    let sourceHeight = 1080;
    if (playbackEngine === 'mediabunny' && decodedVideoDimensions) {
      sourceWidth = decodedVideoDimensions.width;
      sourceHeight = decodedVideoDimensions.height;
    } else if (mediaUrl && videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
      sourceWidth = videoEl.videoWidth;
      sourceHeight = videoEl.videoHeight;
    }
    sourceDimensionsRef.current = { width: sourceWidth, height: sourceHeight };
    const ratio = sourceWidth / sourceHeight;

    const stageRatio = stageW / stageH;
    let drawW = stageW;
    let drawH = stageH;
    if (stageRatio > ratio) {
      drawW = Math.max(2, Math.floor(stageH * ratio));
    } else {
      drawH = Math.max(2, Math.floor(stageW / ratio));
    }
    const left = Math.floor((stageW - drawW) / 2);
    const top = Math.floor((stageH - drawH) / 2);

    setOverlayBox((prev) =>
      prev.left === left && prev.top === top && prev.width === drawW && prev.height === drawH
        ? prev
        : { left, top, width: drawW, height: drawH }
    );

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelW = Math.max(2, Math.round(drawW * dpr));
    const pixelH = Math.max(2, Math.round(drawH * dpr));
    const instance = jassubRef.current;
    if (instance && jassubReadyRef.current) {
      const previousSize = jassubSizeRef.current;
      if (previousSize?.width !== pixelW || previousSize.height !== pixelH) {
        jassubSizeRef.current = { width: pixelW, height: pixelH };
        void instance
          .resize(true, pixelW, pixelH)
          .then(() => renderJassubAt(currentTimeMsRef.current))
          .catch((err: unknown) => {
            console.error('JASSUB resize failed:', err);
            jassubReadyRef.current = false;
            setJassubMode('fallback');
          });
      } else {
        renderJassubAt(currentTimeMsRef.current);
      }
    }
  }, [decodedVideoDimensions, mediaUrl, playbackEngine, renderJassubAt, videoRef]);

  const syncOverlayBoundsRef = useRef(syncOverlayBounds);
  useEffect(() => {
    syncOverlayBoundsRef.current = syncOverlayBounds;
  }, [syncOverlayBounds]);

  useEffect(() => {
    syncOverlayBounds();
    const stageEl = stageRef.current;
    if (!stageEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncOverlayBounds());
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [syncOverlayBounds]);

  // Keep the worker-backed JASSUB renderer attached to the dedicated overlay canvas.
  useEffect(() => {
    let cancelled = false;
    const assCanvas = assCanvasRef.current;
    if (!assCanvas) return;

    const stageEl = stageRef.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const initW = Math.max(320, Math.round((stageEl?.clientWidth || 640) * dpr));
    const initH = Math.max(180, Math.round((stageEl?.clientHeight || 360) * dpr));
    assCanvas.width = initW;
    assCanvas.height = initH;

    loadJassubScript()
      .then(async (JassubConstructor) => {
        if (cancelled || !assCanvasRef.current) return;
        const instance = new JassubConstructor({
          canvas: assCanvasRef.current,
          subContent: assContentRef.current,
          availableFonts: {
            'liberation sans': '/jassub/default.woff2',
            arial: '/jassub/default.woff2',
            'plus jakarta sans': '/jassub/default.woff2',
            'jetbrains mono': '/jassub/default.woff2',
            'sans-serif': '/jassub/default.woff2',
          },
          defaultFont: 'liberation sans',
          workerUrl: '/jassub/worker/worker.js',
          wasmUrl: '/jassub/wasm/jassub-worker.wasm',
          modernWasmUrl: '/jassub/wasm/jassub-worker-modern.wasm',
          wasmWorkerUrl: '/jassub/wasm/jassub-worker.js',
          modernWasmWorkerUrl: '/jassub/wasm/jassub-worker-modern.js',
          queryFonts: false,
          prescaleFactor: 1.0,
        });
        jassubRef.current = instance;
        await instance.ready;
        if (cancelled) return;
        const initialTrack = assContentRef.current;
        await instance.renderer.setTrack(initialTrack);
        const latestTrack = assContentRef.current;
        if (latestTrack !== initialTrack) {
          await instance.renderer.setTrack(latestTrack);
        }
        jassubReadyRef.current = true;
        jassubTrackRef.current = latestTrack;
        setJassubMode('ready');
        syncOverlayBoundsRef.current();
        renderJassubAt(currentTimeMsRef.current);
      })
      .catch((err) => {
        console.error('Could not initialize JASSUB:', err);
        if (!cancelled) {
          jassubReadyRef.current = false;
          setJassubMode('fallback');
        }
        const instance = jassubRef.current;
        jassubRef.current = null;
        if (instance) {
          void instance.destroy().catch((destroyError: unknown) => {
            console.error('Could not destroy failed JASSUB instance:', destroyError);
          });
        }
      });

    return () => {
      cancelled = true;
      jassubReadyRef.current = false;
      const instance = jassubRef.current;
      jassubRef.current = null;
      if (instance) {
        void instance.destroy().catch((err: unknown) => {
          console.error('Could not destroy JASSUB:', err);
        });
      }
    };
  }, [renderJassubAt]);

  // Push live ASS script, style, and karaoke changes into JASSUB.
  useEffect(() => {
    const instance = jassubRef.current;
    if (!instance || !jassubReadyRef.current || jassubTrackRef.current === assContent) return;
    jassubTrackRef.current = assContent;
    void instance.renderer
      .setTrack(assContent)
      .then(() => renderJassubAt(currentTimeMsRef.current))
      .catch((err: unknown) => {
        console.error('JASSUB track update failed:', err);
        jassubReadyRef.current = false;
        setJassubMode('fallback');
      });
  }, [assContent, renderJassubAt]);

  // Sync scrub and frame-step changes while avoiding unnecessary in-flight renders.
  useEffect(() => {
    const now = performance.now();
    if (!isPlaying || now - lastJassubTimeSyncRef.current >= 90) {
      lastJassubTimeSyncRef.current = now;
      renderJassubAt(currentTimeMs);
    }
  }, [currentTimeMs, isPlaying, playbackRate, renderJassubAt]);

  // Render monochrome broadcast reference test pattern when using built-in demo clip
  useEffect(() => {
    if (hasMedia) return;
    const canvas = demoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, w, h);

    // Subtle broadcast calibration grid
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Safe title / action broadcast guides
    ctx.strokeStyle = '#27272A';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
    ctx.setLineDash([]);

    // Moving rhythmic scan bar synced to 120 BPM (500ms per beat)
    const beatPhase = (currentTimeMs % 500) / 500;
    const barX = (currentTimeMs / Math.max(1, durationMs)) * w;
    ctx.fillStyle = '#27272A';
    ctx.fillRect(barX - 1, 0, 2, h);

    // Center timecode & pulse ring
    const radius = 26 + Math.sin(beatPhase * Math.PI * 2) * 5;
    ctx.strokeStyle = '#3F3F46';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 12, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#52525B';
    ctx.font = '500 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DEMO BROADCAST MONITOR · 24.00 FPS', w / 2, h / 2 + 34);
  }, [currentTimeMs, durationMs, hasMedia]);

  const frameStepMs = 1000 / safeFps;

  return (
    <div className="flex flex-col h-full bg-[var(--bg-panel)] border border-[var(--border-hairline)] min-h-0">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" />
          <span className="text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap">
            Video Preview
          </span>
          <span className="text-xs text-[var(--ink-muted)] truncate" title={mediaName}>
            · {mediaName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleFfmpegLogs && (
            <button
              type="button"
              onClick={onToggleFfmpegLogs}
              aria-pressed={showFfmpegLogs}
              title="Toggle FFmpeg CLI execution console log panel"
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono border transition-colors whitespace-nowrap shrink-0 ${
                showFfmpegLogs
                  ? 'bg-[var(--accent-action)] text-[var(--accent-action-fg)] border-[var(--border-strong)]'
                  : 'text-[var(--ink-secondary)] border-[var(--border-hairline)] bg-[var(--bg-editor)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <TerminalSquare className="w-3 h-3" />
              <span>FFmpeg Log{ffmpegLogCount > 0 ? ` (${ffmpegLogCount})` : ''}</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*,.mkv,.avi,.ts,.flv,.wmv,.flac,.opus"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadMedia(file);
              e.target.value = '';
            }}
          />
          {hasMedia && (
            <button
              type="button"
              onClick={onResetDemoMedia}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[var(--ink-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap shrink-0"
              title="Switch back to built-in demo clip"
            >
              <RotateCcw className="w-3 h-3" />
              Demo Clip
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3" />
            Load Media
          </button>
        </div>
      </div>

      {/* Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[210px] bg-[#050507] flex items-center justify-center overflow-hidden"
      >
        {hasMediabunnyMedia ? (
          <canvas
            ref={decodedVideoCanvasRef}
            aria-label="Mediabunny decoded video preview"
            className="w-full h-full max-h-full object-contain"
          />
        ) : mediaUrl ? (
          <video
            ref={videoRef}
            src={mediaUrl}
            playsInline
            onLoadedMetadata={() => syncOverlayBounds()}
            onError={(e) => {
              const mediaErr = e.currentTarget.error;
              const codeMap: Record<number, string> = {
                1: 'MEDIA_ERR_ABORTED',
                2: 'MEDIA_ERR_NETWORK',
                3: 'MEDIA_ERR_DECODE (unsupported codec or pixel format)',
                4: 'MEDIA_ERR_SRC_NOT_SUPPORTED (container/codec rejected by browser)',
              };
              const desc = mediaErr
                ? codeMap[mediaErr.code] || `MediaError #${mediaErr.code}`
                : 'HTML5 video playback error';
              onMediaError?.({
                code: mediaErr?.code,
                message: mediaErr?.message ? `${desc}: ${mediaErr.message}` : desc,
              });
            }}
            className="w-full h-full max-h-full object-contain"
          />
        ) : (
          <canvas
            ref={demoCanvasRef}
            width={640}
            height={360}
            className="w-full h-full max-h-full object-contain"
          />
        )}

        {/* JASSUB (libass WASM) transparent rendering canvas */}
        <canvas
          ref={assCanvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute z-[2] ${jassubMode === 'fallback' ? 'hidden' : ''}`}
          style={{
            left: `${overlayBox.left}px`,
            top: `${overlayBox.top}px`,
            width: `${overlayBox.width}px`,
            height: `${overlayBox.height}px`,
          }}
        />

        {(mediaError || isTranscoding) && (
          <div className="absolute inset-0 bg-[#09090B]/90 backdrop-blur-[2px] flex items-center justify-center p-4 z-10">
            <div className="max-w-md w-full border border-[#27272A] bg-[#111216] p-4 space-y-3 text-[#FAFAFA]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#E03131] shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold tracking-tight">
                    {isTranscoding ? 'Transcoding compatibility proxy...' : mediaError?.title}
                  </div>
                  <p className="text-[11px] font-mono text-[#A1A1AA] break-words">
                    {isTranscoding
                      ? 'Converting stream to browser-safe H.264 (yuv420p) + AAC via FFmpeg...'
                      : mediaError?.detail}
                  </p>
                </div>
              </div>
              {!isTranscoding && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {mediaError?.canFallback && onTranscodeFallback && (
                    <button
                      type="button"
                      onClick={onTranscodeFallback}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Transcode Fallback (H.264 / AAC)
                    </button>
                  )}
                  {onToggleFfmpegLogs && !showFfmpegLogs && (
                    <button
                      type="button"
                      onClick={onToggleFfmpegLogs}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[#27272A] bg-[#18181B] text-[#E4E4E7] hover:bg-[#27272A] transition-colors whitespace-nowrap"
                    >
                      <TerminalSquare className="w-3.5 h-3.5" />
                      View FFmpeg Log
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Fallback DOM subtitle overlay only if JASSUB fails to initialize */}
        {jassubMode === 'fallback' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 z-[3]">
            <div className="flex flex-col items-center gap-1 min-h-[28px]">
              {activeLines
                .filter((l) => l.layer > 0 || l.text.includes('\\pos('))
                .map((line) => (
                  <div
                    key={line.id}
                    className="px-2.5 py-0.5 bg-[#09090B]/80 border border-[#27272A]/80 font-mono text-xs tracking-wider text-[#E4E4E7]"
                  >
                    {stripAssTags(line.text)}
                  </div>
                ))}
            </div>

            <div className="flex flex-col items-center gap-1.5 pb-2">
              {activeLines
                .filter((l) => l.layer === 0 && !l.text.includes('\\pos('))
                .map((line) => {
                  const tokens = parseKaraokeTokens(line.text);
                  const elapsedInLine = Math.max(0, currentTimeMs - line.startMs);
                  const matchedStyle = styles.find((s) => s.name === line.style) ?? styles[0];
                  const primaryCss = matchedStyle
                    ? assHexToRgba(matchedStyle.primaryColour).cssRgba
                    : '#FAFAFA';
                  const secondaryCss = matchedStyle
                    ? assHexToRgba(matchedStyle.secondaryColour).cssRgba
                    : '#52525B';
                  const outlineCss = matchedStyle
                    ? assHexToRgba(matchedStyle.outlineColour).cssRgba
                    : '#09090B';

                  return (
                    <div
                      key={line.id}
                      className="px-3 py-1 bg-[#09090B]/85 text-center leading-snug"
                      style={{
                        fontFamily: matchedStyle?.fontname,
                        fontSize: matchedStyle
                          ? `${Math.min(28, Math.max(14, Math.round(matchedStyle.fontsize * 0.34)))}px`
                          : '18px',
                        fontWeight: matchedStyle?.bold === false ? 400 : 600,
                        fontStyle: matchedStyle?.italic ? 'italic' : 'normal',
                        textShadow: `0 1px 2px ${outlineCss}`,
                      }}
                    >
                      {tokens.length > 0 ? (
                        tokens.map((tok) => {
                          let fillPct = 0;
                          if (tok.durationMs <= 0) {
                            fillPct = 100;
                          } else if (elapsedInLine >= tok.endOffsetMs) {
                            fillPct = 100;
                          } else if (elapsedInLine > tok.startOffsetMs) {
                            fillPct =
                              ((elapsedInLine - tok.startOffsetMs) / tok.durationMs) * 100;
                          }

                          const isActiveNow =
                            tok.durationMs > 0 &&
                            elapsedInLine >= tok.startOffsetMs &&
                            elapsedInLine < tok.endOffsetMs;

                          return (
                            <span
                              key={tok.index}
                              className={`relative inline-block whitespace-pre ${
                                isActiveNow && tok.tagType === 'ko'
                                  ? 'underline decoration-[#FAFAFA] decoration-2 underline-offset-4'
                                  : ''
                              }`}
                            >
                              <span style={{ color: secondaryCss }}>{tok.text}</span>
                              <span
                                className="absolute left-0 top-0 overflow-hidden whitespace-pre"
                                style={{
                                  width: `${Math.min(100, Math.max(0, fillPct))}%`,
                                  color: primaryCss,
                                }}
                              >
                                {tok.text}
                              </span>
                            </span>
                          );
                        })
                      ) : (
                        <span style={{ color: primaryCss }}>{stripAssTags(line.text)}</span>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Transport: Dedicated Top Seekbar Row + Controls Below */}
      <div className="flex flex-col gap-2 px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        {/* Row 1: Dedicated Full-Width Video Seekbar */}
        <div className="flex items-center gap-2 w-full">
          <input
            type="range"
            min={0}
            max={Math.max(100, durationMs)}
            step={10}
            value={Math.min(durationMs, currentTimeMs)}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Video time seeker"
            className="w-full accent-[var(--accent-action)] cursor-pointer h-1.5 bg-[var(--border-hairline)]"
          />
        </div>

        {/* Row 2: Transport Buttons, Frame Jump Input & Timecode */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSeek(Math.max(0, currentTimeMs - frameStepMs))}
                aria-label="Step backward one frame"
                title="Step backward one frame"
                className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.min(durationMs, currentTimeMs + frameStepMs))}
                aria-label="Step forward one frame"
                title="Step forward one frame"
                className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevLine}
                disabled={!hasLines}
                aria-label="Previous subtitle line"
                title="Select previous subtitle line and seek to its start"
                className="inline-flex items-center justify-center px-1.5 h-7 text-[var(--ink-secondary)] border border-[var(--border-hairline)] bg-[var(--bg-editor)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40 transition-colors shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5 -mr-1" />
                <Pause className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onPlayCurrentLine}
                disabled={!hasLines}
                aria-label="Play current subtitle line"
                title="Play selected subtitle line and pause at its end"
                className={`inline-flex items-center justify-center px-2 h-7 border transition-colors shrink-0 disabled:opacity-40 ${
                  isPlayingLine
                    ? 'bg-[var(--accent-action)] text-[var(--accent-action-fg)] border-[var(--border-strong)]'
                    : 'text-[var(--ink-primary)] border-[var(--border-hairline)] bg-[var(--bg-editor)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <CirclePlay className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onNextLine}
                disabled={!hasLines}
                aria-label="Next subtitle line"
                title="Select next subtitle line and seek to its start"
                className="inline-flex items-center justify-center px-1.5 h-7 text-[var(--ink-secondary)] border border-[var(--border-hairline)] bg-[var(--bg-editor)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40 transition-colors shrink-0"
              >
                <Pause className="w-3 h-3" />
                <ChevronRight className="w-3.5 h-3.5 -ml-1" />
              </button>
            </div>

            <label className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ink-secondary)]">
              <span>Frame</span>
              <input
                type="number"
                min={0}
                max={maxFrame}
                value={editingFrame ? frameDraft : String(currentFrame)}
                onFocus={() => {
                  setEditingFrame(true);
                  setFrameDraft(String(currentFrame));
                }}
                onChange={(e) => setFrameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitFrameJump(frameDraft);
                    (e.currentTarget as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    setEditingFrame(false);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                onBlur={() => {
                  if (editingFrame) commitFrameJump(frameDraft);
                }}
                aria-label="Jump to frame number"
                title={`Jump to frame number (${safeFps} fps)`}
                className="w-20 h-7 px-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--ink-primary)] tabular-nums focus:outline-none focus:border-[var(--accent-focus)]"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <select
              value={playbackRate}
              onChange={(e) => onRateChange(Number(e.target.value))}
              aria-label="Playback speed"
              className="bg-[var(--bg-editor)] border border-[var(--border-hairline)] px-1.5 py-1 text-xs font-mono text-[var(--ink-primary)] tabular-nums"
            >
              <option value={0.5}>0.5x</option>
              <option value={1}>1.0x</option>
              <option value={1.5}>1.5x</option>
            </select>

            <span className="font-mono text-xs text-[var(--ink-primary)] tabular-nums whitespace-nowrap">
              {formatMsToBroadcastTimecode(currentTimeMs)} /{' '}
              <span className="text-[var(--ink-muted)]">{formatMsToBroadcastTimecode(durationMs)}</span>
              <span className="text-[var(--ink-muted)] ml-1.5">· {safeFps}fps</span>
            </span>
            <label>
              <span className="sr-only">MKV playback engine</span>
              <select
                value={playbackEngine}
                onChange={(e) => {
                  const engine = e.target.value;
                  if (engine === 'ffmpeg' || engine === 'mediabunny') {
                    onPlaybackEngineChange(engine);
                  }
                }}
                aria-label="MKV playback engine"
                className="bg-[var(--bg-editor)] border border-[var(--border-hairline)] px-1.5 py-1 text-xs text-[var(--ink-primary)]"
              >
                <option value="ffmpeg">FFmpeg + HTML video</option>
                <option value="mediabunny">Mediabunny + WebCodecs</option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
