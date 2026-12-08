'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioWaveform, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AssDialogueLine,
  formatMsToBroadcastTimecode,
  parseKaraokeTokens,
} from '@/lib/ass-parser';
import { useWorkbenchTheme } from '@/lib/theme-store';

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const BUTTON_ZOOM_STEPS = [1, 2, 4, 8];

interface AudioWaveformPaneProps {
  peaks: number[];
  lines: AssDialogueLine[];
  selectedLineId: string | null;
  currentTimeMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
  onSelectLine: (id: string) => void;
  onAdjustLineTiming: (id: string, startMs: number, endMs: number) => void;
}

type DragSession =
  | { mode: 'none' }
  | { mode: 'start' | 'end' | 'scrub' }
  | {
      mode: 'pan-or-click';
      downX: number;
      downMs: number;
      downViewStartMs: number;
      moved: boolean;
    };

export function AudioWaveformPane({
  peaks,
  lines,
  selectedLineId,
  currentTimeMs,
  durationMs,
  onSeek,
  onSelectLine,
  onAdjustLineTiming,
}: AudioWaveformPaneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<DragSession>({ mode: 'none' });
  const theme = useWorkbenchTheme();
  const isLight = theme === 'light';

  const [zoom, setZoom] = useState<number>(1);
  const [viewStartMs, setViewStartMs] = useState<number>(0);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      setViewportSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const safeDuration = Math.max(1000, durationMs);
  const windowDuration = safeDuration / zoom;
  const maxStartMs = Math.max(0, safeDuration - windowDuration);
  const windowStartMs = zoom <= 1 ? 0 : Math.max(0, Math.min(maxStartMs, viewStartMs));
  const windowEndMs = windowStartMs + windowDuration;

  const viewportRef = useRef({
    zoom,
    windowStartMs,
    windowDuration,
    safeDuration,
    currentTimeMs,
  });

  useEffect(() => {
    viewportRef.current = {
      zoom,
      windowStartMs,
      windowDuration,
      safeDuration,
      currentTimeMs,
    };
  }, [zoom, windowStartMs, windowDuration, safeDuration, currentTimeMs]);

  const applyZoomAnchored = useCallback((nextZoomRaw: number, anchorRatio: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
    const clampedRatio = Math.max(0, Math.min(1, anchorRatio));
    const {
      windowStartMs: prevStart,
      windowDuration: prevDur,
      safeDuration: dur,
    } = viewportRef.current;

    const anchorMs = prevStart + clampedRatio * prevDur;
    const nextDur = dur / nextZoom;
    const nextMaxStart = Math.max(0, dur - nextDur);
    const nextStart =
      nextZoom <= 1 ? 0 : Math.max(0, Math.min(nextMaxStart, anchorMs - clampedRatio * nextDur));

    setZoom(nextZoom);
    setViewStartMs(nextStart);
  }, []);

  const stepZoomButton = useCallback(
    (direction: 'in' | 'out') => {
      const { zoom: curZoom, windowStartMs: curStart, windowDuration: curDur, currentTimeMs: playhead } =
        viewportRef.current;

      const targetZoom =
        direction === 'in'
          ? BUTTON_ZOOM_STEPS.find((z) => z > curZoom + 0.05) ?? MAX_ZOOM
          : [...BUTTON_ZOOM_STEPS].reverse().find((z) => z < curZoom - 0.05) ?? MIN_ZOOM;

      const playheadInView = playhead >= curStart && playhead <= curStart + curDur;
      const anchorRatio = playheadInView ? (playhead - curStart) / Math.max(1, curDur) : 0.5;
      applyZoomAnchored(targetZoom, anchorRatio);
    },
    [applyZoomAnchored]
  );

  // Non-passive native wheel listener: Scroll zooms at cursor; Shift+scroll or trackpad deltaX pans
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const {
        zoom: curZoom,
        windowStartMs: curStart,
        windowDuration: curDur,
        safeDuration: dur,
      } = viewportRef.current;

      const isHorizontalPan =
        e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0);

      if (isHorizontalPan) {
        if (curZoom <= 1) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const panShiftMs = (delta / Math.max(200, container.clientWidth)) * curDur * 0.85;
        const nextMax = Math.max(0, dur - curDur);
        setViewStartMs(Math.max(0, Math.min(nextMax, curStart + panShiftMs)));
        return;
      }

      if (e.deltaY === 0) return;
      const rect = container.getBoundingClientRect();
      const cursorRatio = Math.max(
        0,
        Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
      );
      const factor = e.deltaY < 0 ? 1.25 : 1 / 1.25;
      const nextZoom = Number((curZoom * factor).toFixed(3));
      applyZoomAnchored(nextZoom < 1.04 ? 1 : nextZoom > 7.85 ? 8 : nextZoom, cursorRatio);
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [applyZoomAnchored]);

  const selectedLine = lines.find((l) => l.id === selectedLineId) ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const canvasBg = isLight ? '#FFFFFF' : '#09090B';
    const wholeTickColor = isLight ? '#E0E2E7' : '#1F1F24';
    const subTickColor = isLight ? '#EFF1F5' : '#141418';
    const rulerLabelColor = isLight ? '#4B505C' : '#52525B';
    const centerAxisColor = isLight ? '#D4D7DE' : '#27272A';
    const selFillColor = isLight ? 'rgba(0, 85, 255, 0.08)' : 'rgba(250, 250, 250, 0.10)';
    const unselFillColor = isLight ? 'rgba(75, 80, 92, 0.05)' : 'rgba(161, 161, 170, 0.04)';
    const selBorderColor = isLight ? '#111215' : '#FAFAFA';
    const syllableDashColor = isLight ? '#7C8290' : '#71717A';
    const barPastColor = isLight ? '#111215' : '#FAFAFA';
    const barFutureColor = isLight ? '#B8BECB' : '#52525B';
    const playheadColor = isLight ? '#E03131' : '#FAFAFA';
    const panTrackBg = isLight ? '#E8E9EC' : '#18181B';
    const panThumbBg = isLight ? '#4B505C' : '#A1A1AA';

    ctx.fillStyle = canvasBg;
    ctx.fillRect(0, 0, width, height);

    const msToX = (ms: number) => ((ms - windowStartMs) / windowDuration) * width;

    // Broadcast time rulers (sub-second ticks at higher zoom levels)
    const tickStepMs = zoom >= 6 ? 250 : zoom >= 3 ? 500 : 1000;
    ctx.fillStyle = rulerLabelColor;
    ctx.font = '10px monospace';
    const firstTick = Math.ceil(windowStartMs / tickStepMs) * tickStepMs;
    for (let t = firstTick; t <= windowEndMs; t += tickStepMs) {
      const x = msToX(t);
      const isWholeSec = t % 1000 === 0;
      ctx.strokeStyle = isWholeSec ? wholeTickColor : subTickColor;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      if (isWholeSec || zoom >= 4) {
        const label = isWholeSec ? `${t / 1000}s` : `${(t / 1000).toFixed(1)}s`;
        ctx.fillText(label, x + 4, 12);
      }
    }

    // Center axis
    const midY = height / 2;
    ctx.strokeStyle = centerAxisColor;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // Active subtitle line intervals
    for (const line of lines) {
      if (line.endMs < windowStartMs || line.startMs > windowEndMs) continue;
      const x1 = Math.max(0, msToX(line.startMs));
      const x2 = Math.min(width, msToX(line.endMs));
      const isSelected = line.id === selectedLineId;

      ctx.fillStyle = isSelected ? selFillColor : unselFillColor;
      ctx.fillRect(x1, 18, Math.max(2, x2 - x1), height - 24);

      if (isSelected) {
        ctx.strokeStyle = selBorderColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, 18);
        ctx.lineTo(x1, height - 6);
        ctx.moveTo(x2, 18);
        ctx.lineTo(x2, height - 6);
        ctx.stroke();

        // Draw karaoke syllable tick markers
        const kTokens = parseKaraokeTokens(line.text);
        ctx.strokeStyle = syllableDashColor;
        ctx.lineWidth = 1;
        for (const tok of kTokens) {
          if (tok.durationMs <= 0) continue;
          const kx = msToX(line.startMs + tok.endOffsetMs);
          if (kx > x1 && kx < x2) {
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(kx, 22);
            ctx.lineTo(kx, height - 10);
            ctx.stroke();
          }
        }
        ctx.setLineDash([]);
      }
    }

    // Waveform amplitude bars
    if (peaks.length > 0) {
      const startRatio = windowStartMs / safeDuration;
      const endRatio = windowEndMs / safeDuration;
      const startIdx = Math.floor(startRatio * peaks.length);
      const endIdx = Math.min(peaks.length, Math.ceil(endRatio * peaks.length));
      const visibleCount = Math.max(1, endIdx - startIdx);
      const barStep = width / visibleCount;

      for (let i = 0; i < visibleCount; i++) {
        const idx = startIdx + i;
        const amp = peaks[idx] ?? 0;
        const barH = Math.max(2, amp * (height * 0.72));
        const barTime = (idx / peaks.length) * safeDuration;
        const x = msToX(barTime);
        const isPast = barTime <= currentTimeMs;
        ctx.fillStyle = isPast ? barPastColor : barFutureColor;
        ctx.fillRect(x, midY - barH / 2, Math.max(1, barStep - 0.8), barH);
      }
    }

    // Playhead cursor
    const playX = msToX(currentTimeMs);
    if (playX >= 0 && playX <= width) {
      ctx.strokeStyle = playheadColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height);
      ctx.stroke();

      ctx.fillStyle = playheadColor;
      ctx.fillRect(playX - 4, 0, 8, 6);
    }

    // Viewport pan scrollbar indicator when zoomed > 1x
    if (zoom > 1) {
      const thumbRatio = windowDuration / safeDuration;
      const thumbX = (windowStartMs / safeDuration) * width;
      const thumbW = Math.max(20, thumbRatio * width);
      ctx.fillStyle = panTrackBg;
      ctx.fillRect(0, height - 4, width, 4);
      ctx.fillStyle = panThumbBg;
      ctx.fillRect(thumbX, height - 4, thumbW, 4);
    }
  }, [
    peaks,
    lines,
    selectedLineId,
    currentTimeMs,
    safeDuration,
    windowStartMs,
    windowEndMs,
    windowDuration,
    zoom,
    viewportSize.width,
    viewportSize.height,
    isLight,
  ]);

  const xToMs = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return currentTimeMs;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(windowStartMs + ratio * windowDuration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture failure
      }
    }

    const ms = xToMs(e.clientX);
    const hitToleranceMs = windowDuration * 0.015;

    if (selectedLine && !e.shiftKey && e.button === 0) {
      if (Math.abs(ms - selectedLine.startMs) <= hitToleranceMs) {
        dragSessionRef.current = { mode: 'start' };
        return;
      }
      if (Math.abs(ms - selectedLine.endMs) <= hitToleranceMs) {
        dragSessionRef.current = { mode: 'end' };
        return;
      }
    }

    if (zoom > 1 || e.shiftKey || e.button === 1) {
      dragSessionRef.current = {
        mode: 'pan-or-click',
        downX: e.clientX,
        downMs: ms,
        downViewStartMs: windowStartMs,
        moved: false,
      };
      return;
    }

    const clickedLine = lines.find((l) => ms >= l.startMs && ms <= l.endMs);
    if (clickedLine) {
      onSelectLine(clickedLine.id);
    }
    dragSessionRef.current = { mode: 'scrub' };
    onSeek(ms);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const session = dragSessionRef.current;
    if (session.mode === 'none') return;

    if (session.mode === 'pan-or-click') {
      const dx = e.clientX - session.downX;
      if (!session.moved && Math.abs(dx) <= 4) return;
      session.moved = true;
      const canvas = canvasRef.current;
      const width = Math.max(1, canvas?.clientWidth || 1);
      const deltaMs = -(dx / width) * windowDuration;
      setViewStartMs(Math.max(0, Math.min(maxStartMs, session.downViewStartMs + deltaMs)));
      return;
    }

    const ms = xToMs(e.clientX);
    if (session.mode === 'scrub') {
      onSeek(ms);
    } else if (session.mode === 'start' && selectedLine) {
      const clampedStart = Math.max(0, Math.min(selectedLine.endMs - 100, ms));
      onAdjustLineTiming(selectedLine.id, clampedStart, selectedLine.endMs);
    } else if (session.mode === 'end' && selectedLine) {
      const clampedEnd = Math.min(safeDuration, Math.max(selectedLine.startMs + 100, ms));
      onAdjustLineTiming(selectedLine.id, selectedLine.startMs, clampedEnd);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const session = dragSessionRef.current;
    dragSessionRef.current = { mode: 'none' };

    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore release failure
      }
    }

    if (session.mode === 'pan-or-click' && !session.moved) {
      const clickedLine = lines.find(
        (l) => session.downMs >= l.startMs && session.downMs <= l.endMs
      );
      if (clickedLine) {
        onSelectLine(clickedLine.id);
      }
      onSeek(session.downMs);
    }
  };

  const formattedZoom = Number.isInteger(zoom) ? `${zoom}x` : `${zoom.toFixed(1)}x`;

  return (
    <div className="flex flex-col h-full bg-[var(--bg-panel)] border border-[var(--border-hairline)] min-h-0">
      <div className="flex items-center justify-between gap-4 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <AudioWaveform className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" />
          <span className="text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap">
            Audio Waveform & Timing
          </span>
          <span className="text-xs text-[var(--ink-muted)] whitespace-nowrap truncate">
            · Scroll to zoom · {zoom > 1 ? 'Drag to pan · ' : ''}Drag edges to time
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => stepZoomButton('out')}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out waveform"
            title="Zoom out"
            className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 border border-[var(--border-hairline)] whitespace-nowrap shrink-0"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-xs text-[var(--ink-primary)] tabular-nums w-9 text-center whitespace-nowrap shrink-0">
            {formattedZoom}
          </span>
          <button
            type="button"
            onClick={() => stepZoomButton('in')}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in waveform"
            title="Zoom in (up to 8x)"
            className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 border border-[var(--border-hairline)] whitespace-nowrap shrink-0"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 min-h-[210px] bg-[var(--bg-editor)]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`w-full h-full block touch-none ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
        />
      </div>

      <div className="flex items-center justify-between gap-4 px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs">
        <div className="flex items-center gap-3 text-[var(--ink-secondary)] font-mono tabular-nums">
          {selectedLine ? (
            <>
              <span>Line {selectedLine.lineNumber}</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatMsToBroadcastTimecode(selectedLine.startMs)} →{' '}
                {formatMsToBroadcastTimecode(selectedLine.endMs)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{Math.round((selectedLine.endMs - selectedLine.startMs) / 10)}cs</span>
            </>
          ) : (
            <span>Select a line to inspect karaoke syllable ticks</span>
          )}
        </div>

        <span className="font-mono text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
          48kHz PCM Peaks · {peaks.length} buckets
        </span>
      </div>
    </div>
  );
}
