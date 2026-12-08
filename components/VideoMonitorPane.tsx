'use client';

import React, { useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Upload,
  RotateCcw,
  Film,
} from 'lucide-react';
import {
  AssDialogueLine,
  AssStyle,
  assHexToRgba,
  formatMsToBroadcastTimecode,
  parseKaraokeTokens,
  stripAssTags,
} from '@/lib/ass-parser';

interface VideoMonitorPaneProps {
  lines: AssDialogueLine[];
  styles: AssStyle[];
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  playbackRate: number;
  mediaUrl: string | null;
  mediaName: string;
  hasLines?: boolean;
  isPlayingLine?: boolean;
  onTogglePlay: () => void;
  onPlayCurrentLine?: () => void;
  onPrevLine?: () => void;
  onNextLine?: () => void;
  onSeek: (ms: number) => void;
  onRateChange: (rate: number) => void;
  onUploadMedia: (file: File) => void;
  onResetDemoMedia: () => void;
  onMediaError?: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export function VideoMonitorPane({
  lines,
  styles,
  currentTimeMs,
  durationMs,
  isPlaying,
  playbackRate,
  mediaUrl,
  mediaName,
  hasLines = lines.length > 0,
  isPlayingLine = false,
  onTogglePlay,
  onPlayCurrentLine,
  onPrevLine,
  onNextLine,
  onSeek,
  onRateChange,
  onUploadMedia,
  onResetDemoMedia,
  onMediaError,
  videoRef,
}: VideoMonitorPaneProps) {
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeLines = lines.filter(
    (l) => !l.isComment && currentTimeMs >= l.startMs && currentTimeMs <= l.endMs
  );

  // Render monochrome broadcast reference test pattern when using built-in demo clip
  useEffect(() => {
    if (mediaUrl) return;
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
  }, [currentTimeMs, durationMs, mediaUrl]);

  const frameStepMs = 1000 / 24;

  return (
    <div className="flex flex-col h-full bg-[#0D0D10] border border-[#27272A] min-h-0">
      <div className="flex items-center justify-between gap-4 px-3 py-2 border-b border-[#27272A] bg-[#121216]">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
          <span className="text-xs font-medium text-[#FAFAFA] whitespace-nowrap">
            Video Preview
          </span>
          <span className="text-xs text-[#71717A] truncate">· {mediaName}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*,.mkv,.avi,.ts,.flac,.opus"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadMedia(file);
              e.target.value = '';
            }}
          />
          {mediaUrl && (
            <button
              type="button"
              onClick={onResetDemoMedia}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#D4D4D8] border border-[#27272A] hover:bg-[#18181B] transition-colors whitespace-nowrap shrink-0"
              title="Switch back to built-in demo clip"
            >
              <RotateCcw className="w-3 h-3" />
              Demo Clip
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3" />
            Load Media
          </button>
        </div>
      </div>

      {/* Stage */}
      <div className="relative flex-1 min-h-[210px] bg-[#050507] flex items-center justify-center overflow-hidden">
        {mediaUrl ? (
          <video
            ref={videoRef}
            src={mediaUrl}
            playsInline
            onError={() => onMediaError?.()}
            className="w-full h-full max-h-full object-contain"
          />
        ) : (
          <canvas
            ref={demoCanvasRef}
            width={640}
            height={320}
            className="w-full h-full max-h-full object-contain"
          />
        )}

        {/* Live ASS + Karaoke Syllable Wipe Overlay */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
          {/* Top-aligned lines (Layer 1 / RomajiTop / \pos top) */}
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

          {/* Bottom-aligned Karaoke Lead Lines */}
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
      </div>

      {/* Transport & Time Seeker */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-t border-[#27272A] bg-[#121216]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTimeMs - frameStepMs))}
            aria-label="Step backward one frame"
            className="p-1.5 text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] border border-[#27272A] transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(durationMs, currentTimeMs + frameStepMs))}
            aria-label="Step forward one frame"
            className="p-1.5 text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] border border-[#27272A] transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevLine}
            disabled={!hasLines}
            title="Select previous subtitle line and seek to its start"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#D4D4D8] border border-[#27272A] hover:bg-[#18181B] hover:text-[#FAFAFA] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev line
          </button>
          <button
            type="button"
            onClick={onPlayCurrentLine}
            disabled={!hasLines}
            title="Play selected subtitle line and pause at its end"
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
              isPlayingLine
                ? 'bg-[#FAFAFA] text-[#09090B] border-[#FAFAFA]'
                : 'text-[#FAFAFA] border-[#27272A] bg-[#09090B] hover:bg-[#18181B]'
            }`}
          >
            <Play className="w-3 h-3" />
            Play current line
          </button>
          <button
            type="button"
            onClick={onNextLine}
            disabled={!hasLines}
            title="Select next subtitle line and seek to its start"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#D4D4D8] border border-[#27272A] hover:bg-[#18181B] hover:text-[#FAFAFA] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            Next line
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(100, durationMs)}
          step={10}
          value={Math.min(durationMs, currentTimeMs)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Video time seeker"
          className="flex-1 min-w-[120px] accent-[#FAFAFA] cursor-pointer h-1.5 bg-[#27272A]"
        />

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={playbackRate}
            onChange={(e) => onRateChange(Number(e.target.value))}
            aria-label="Playback speed"
            className="bg-[#09090B] border border-[#27272A] px-1.5 py-1 text-xs font-mono text-[#D4D4D8] tabular-nums"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={1.5}>1.5x</option>
          </select>

          <span className="font-mono text-xs text-[#FAFAFA] tabular-nums whitespace-nowrap">
            {formatMsToBroadcastTimecode(currentTimeMs)} /{' '}
            <span className="text-[#71717A]">{formatMsToBroadcastTimecode(durationMs)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
