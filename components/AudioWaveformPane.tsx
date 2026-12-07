'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AudioWaveform, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AssDialogueLine,
  formatMsToBroadcastTimecode,
  parseKaraokeTokens,
} from '@/lib/ass-parser';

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
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const [dragMode, setDragMode] = useState<'none' | 'scrub' | 'start' | 'end'>('none');

  const safeDuration = Math.max(1000, durationMs);
  const windowDuration = safeDuration / zoom;
  const windowStartMs =
    zoom === 1
      ? 0
      : Math.max(
          0,
          Math.min(safeDuration - windowDuration, currentTimeMs - windowDuration * 0.35)
        );
  const windowEndMs = windowStartMs + windowDuration;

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

    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);

    const msToX = (ms: number) => ((ms - windowStartMs) / windowDuration) * width;

    // 1-second broadcast time rulers
    ctx.strokeStyle = '#18181B';
    ctx.fillStyle = '#52525B';
    ctx.font = '10px monospace';
    const firstSec = Math.ceil(windowStartMs / 1000);
    const lastSec = Math.floor(windowEndMs / 1000);
    for (let s = firstSec; s <= lastSec; s++) {
      const x = msToX(s * 1000);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.fillText(`${s}s`, x + 4, 12);
    }

    // Center axis
    const midY = height / 2;
    ctx.strokeStyle = '#27272A';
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

      ctx.fillStyle = isSelected ? 'rgba(250, 250, 250, 0.10)' : 'rgba(161, 161, 170, 0.04)';
      ctx.fillRect(x1, 18, Math.max(2, x2 - x1), height - 24);

      if (isSelected) {
        ctx.strokeStyle = '#FAFAFA';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, 18);
        ctx.lineTo(x1, height - 6);
        ctx.moveTo(x2, 18);
        ctx.lineTo(x2, height - 6);
        ctx.stroke();

        // Draw karaoke syllable tick markers
        const kTokens = parseKaraokeTokens(line.text);
        ctx.strokeStyle = '#71717A';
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
        const amp = peaks[startIdx + i] ?? 0;
        const barH = Math.max(2, amp * (height * 0.72));
        const x = i * barStep;
        const barTime = windowStartMs + (i / visibleCount) * windowDuration;
        const isPast = barTime <= currentTimeMs;
        ctx.fillStyle = isPast ? '#FAFAFA' : '#52525B';
        ctx.fillRect(x, midY - barH / 2, Math.max(1, barStep - 0.8), barH);
      }
    }

    // Playhead cursor
    const playX = msToX(currentTimeMs);
    if (playX >= 0 && playX <= width) {
      ctx.strokeStyle = '#FAFAFA';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height);
      ctx.stroke();

      ctx.fillStyle = '#FAFAFA';
      ctx.fillRect(playX - 4, 0, 8, 6);
    }
  }, [peaks, lines, selectedLineId, currentTimeMs, safeDuration, windowStartMs, windowEndMs, windowDuration]);

  const xToMs = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return currentTimeMs;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(windowStartMs + ratio * windowDuration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ms = xToMs(e.clientX);
    const hitToleranceMs = windowDuration * 0.015;

    if (selectedLine) {
      if (Math.abs(ms - selectedLine.startMs) <= hitToleranceMs) {
        setDragMode('start');
        return;
      }
      if (Math.abs(ms - selectedLine.endMs) <= hitToleranceMs) {
        setDragMode('end');
        return;
      }
    }

    const clickedLine = lines.find((l) => ms >= l.startMs && ms <= l.endMs);
    if (clickedLine) {
      onSelectLine(clickedLine.id);
    }
    setDragMode('scrub');
    onSeek(ms);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragMode === 'none') return;
    const ms = xToMs(e.clientX);

    if (dragMode === 'scrub') {
      onSeek(ms);
    } else if (dragMode === 'start' && selectedLine) {
      const clampedStart = Math.max(0, Math.min(selectedLine.endMs - 100, ms));
      onAdjustLineTiming(selectedLine.id, clampedStart, selectedLine.endMs);
    } else if (dragMode === 'end' && selectedLine) {
      const clampedEnd = Math.min(safeDuration, Math.max(selectedLine.startMs + 100, ms));
      onAdjustLineTiming(selectedLine.id, selectedLine.startMs, clampedEnd);
    }
  };

  return (
    <div className="flex flex-col bg-[#0D0D10] border border-[#27272A] min-h-0">
      <div className="flex items-center justify-between gap-4 px-3 py-2 border-b border-[#27272A] bg-[#121216]">
        <div className="flex items-center gap-2 min-w-0">
          <AudioWaveform className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
          <span className="text-xs font-medium text-[#FAFAFA] whitespace-nowrap">
            Audio Waveform & Timing
          </span>
          <span className="text-xs text-[#71717A] whitespace-nowrap truncate">
            · Drag line edges or click to seek
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 4 ? 2 : 1))}
            disabled={zoom === 1}
            aria-label="Zoom out waveform"
            className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-40 border border-[#27272A]"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-xs text-[#D4D4D8] tabular-nums w-7 text-center">
            {zoom}x
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 1 ? 2 : 4))}
            disabled={zoom === 4}
            aria-label="Zoom in waveform"
            className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-40 border border-[#27272A]"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 min-h-[210px] bg-[#09090B]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDragMode('none')}
          onPointerLeave={() => setDragMode('none')}
          className="w-full h-full block cursor-crosshair touch-none"
        />
      </div>

      <div className="flex items-center justify-between gap-4 px-3 py-2 border-t border-[#27272A] bg-[#121216] text-xs">
        <div className="flex items-center gap-3 text-[#A1A1AA] font-mono tabular-nums">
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

        <span className="font-mono text-[#71717A] tabular-nums whitespace-nowrap">
          48kHz PCM Peaks · {peaks.length} buckets
        </span>
      </div>
    </div>
  );
}
