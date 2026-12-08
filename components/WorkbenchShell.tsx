'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import JSZip from 'jszip';
import { Download } from 'lucide-react';
import {
  AssDialogueLine,
  AssDocument,
  DEMO_ASS_SCRIPT,
  SubtitleFormat,
  formatMsToAssTime,
  parseAssDocument,
  parseSubtitleDocument,
} from '@/lib/ass-parser';
import {
  DEFAULT_EXTENSION_CONFIG,
  ExtensionBlueprintConfig,
  generateExtensionFiles,
} from '@/lib/vscode-extension-generator';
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
  const [workspaceMode, setWorkspaceMode] = useState<'both' | 'scripter' | 'testbench'>('both');
  const [assDoc, setAssDoc] = useState<AssDocument>(() => parseAssDocument(DEMO_ASS_SCRIPT));
  const [selectedLineId, setSelectedLineId] = useState<string | null>('line-1');

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaName, setMediaName] = useState<string>('Built-in Demo Karaoke (16.0s)');
  const [durationMs, setDurationMs] = useState<number>(DEMO_DURATION_MS);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(850);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [uploadedPeaks, setUploadedPeaks] = useState<number[] | null>(null);

  const [extConfig, setExtConfig] = useState<ExtensionBlueprintConfig>(DEFAULT_EXTENSION_CONFIG);
  const [colSplitPct, setColSplitPct] = useState<number>(50);
  const [rowSplitPct, setRowSplitPct] = useState<number>(48);
  const [activeSplitter, setActiveSplitter] = useState<'col' | 'row' | null>(null);
  const [isPlayingLine, setIsPlayingLine] = useState<boolean>(false);

  const testbenchGridRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);
  const lastSynthBeatRef = useRef<number>(-1);
  const lastUploadedFileRef = useRef<File | null>(null);
  const webmFallbackTriedRef = useRef<boolean>(false);
  const playLineStopMsRef = useRef<number | null>(null);

  const peaks = useMemo(
    () => uploadedPeaks ?? generateDemoWaveformPeaks(assDoc),
    [uploadedPeaks, assDoc]
  );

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
  }, [isPlaying, mediaUrl, playbackRate, durationMs, triggerDemoPulse]);

  const seekPlayheadInternal = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      setCurrentTimeMs(clamped);
      lastSynthBeatRef.current = Math.floor(clamped / 500);
      if (mediaUrl && videoRef.current) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [durationMs, mediaUrl]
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
    (axis: 'col' | 'row', e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const grid = testbenchGridRef.current;
      if (!grid) return;
      const rect = grid.getBoundingClientRect();
      setActiveSplitter(axis);

      const onMove = (ev: PointerEvent) => {
        if (axis === 'col') {
          const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
          setColSplitPct(Number(Math.max(25, Math.min(75, pct)).toFixed(1)));
        } else {
          const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          setRowSplitPct(Number(Math.max(28, Math.min(74, pct)).toFixed(1)));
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

  const prepareViaServerFfmpeg = async (file: File, format: 'mp4' | 'webm') => {
    setMediaName(`Preparing ${file.name} via FFmpeg (${format.toUpperCase()})...`);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('format', format);
      const res = await fetch('/api/media/prepare', { method: 'POST', body: formData });
      const data = (await res.json()) as {
        mediaUrl?: string;
        durationSec?: number;
        waveformPeaks?: number[];
        videoCodec?: string;
        audioCodec?: string;
        container?: string;
        error?: string;
      };
      if (!res.ok || !data.mediaUrl) {
        throw new Error(data.error || 'FFmpeg remuxing failed');
      }
      setMediaUrl(data.mediaUrl);
      setDurationMs(Math.max(1000, Math.round((data.durationSec || 16) * 1000)));
      setUploadedPeaks(Array.isArray(data.waveformPeaks) ? data.waveformPeaks : null);
      setMediaName(
        `${file.name} · ${data.videoCodec ?? 'video'}→${data.container ?? format} · ${data.audioCodec ?? 'audio'}`
      );
    } catch (err) {
      setMediaName(
        `${file.name} · FFmpeg error: ${err instanceof Error ? err.message : 'failed'}`
      );
    }
  };

  const handleUploadMedia = async (file: File) => {
    if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
    lastUploadedFileRef.current = file;
    webmFallbackTriedRef.current = false;
    setIsPlaying(false);
    setCurrentTimeMs(0);

    const ext = file.name.toLowerCase();
    const needsFfmpegContainer =
      ext.endsWith('.mkv') ||
      ext.endsWith('.avi') ||
      ext.endsWith('.ts') ||
      ext.endsWith('.flv') ||
      ext.endsWith('.wmv');

    if (needsFfmpegContainer) {
      setMediaUrl(null);
      await prepareViaServerFfmpeg(file, 'mp4');
      return;
    }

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
      await prepareViaServerFfmpeg(file, 'mp4');
    }
  };

  const handleMediaError = () => {
    const file = lastUploadedFileRef.current;
    if (!file || webmFallbackTriedRef.current) return;
    webmFallbackTriedRef.current = true;
    void prepareViaServerFfmpeg(file, 'webm');
  };

  const handleResetDemoMedia = () => {
    if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
    lastUploadedFileRef.current = null;
    webmFallbackTriedRef.current = false;
    setIsPlaying(false);
    setMediaUrl(null);
    setMediaName('Built-in Demo Karaoke (16.0s)');
    setDurationMs(DEMO_DURATION_MS);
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
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ssa-karaoke-studio-vscode-ext.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#09090B] text-[#FAFAFA]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#27272A] bg-[#09090B]">
        <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base font-semibold tracking-tight text-[#FAFAFA] font-[family-name:var(--font-display)] whitespace-nowrap shrink-0"
          >
            ASS Studio
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[#A1A1AA]">
            <a
              href="#testbench"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Testbench
            </a>
            <a
              href="#architecture"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#scripter"
              onClick={() => setWorkspaceMode('both')}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Code Scripter
            </a>
            <a
              href="#workflow"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
          </nav>

          <button
            type="button"
            onClick={handleQuickExportZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Extension
          </button>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-8">
        {/* Focused Editorial Header + Workspace Mode Switcher */}
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#27272A] pb-6"
        >
          <div className="max-w-2xl">
            <div className="text-xs text-[#A1A1AA] font-mono mb-2">
              VS Code Extension Architect · ASS / SRT / WebVTT · Bundled FFmpeg
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA] font-[family-name:var(--font-display)] text-balance">
              Native VS Code Extension Scripter for SubStation Alpha, SRT, VTT & AI Karaoke
            </h1>
            <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">
              Design and export a three-pane VS Code Custom Editor supporting .ass, .srt, and .vtt files with bundled FFmpeg media tracking, columnar line editing, and agentic batch \k-tag synchronization.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#121216] border border-[#27272A] shrink-0 self-start lg:self-end">
            {(
              [
                { id: 'both', label: 'Full Workbench' },
                { id: 'scripter', label: 'Architecture & Scripter' },
                { id: 'testbench', label: '3-Pane Testbench' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setWorkspaceMode(mode.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === mode.id
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </motion.section>

        {/* Architecture & Code Scripter */}
        {(workspaceMode === 'both' || workspaceMode === 'scripter') && (
          <ExtensionArchitecturePanel
            config={extConfig}
            onChangeConfig={setExtConfig}
          />
        )}

        {/* Exact Three-Pane Broadcast Testbench: Top-Left Video, Top-Right Audio, Bottom Subtitle Editor */}
        {(workspaceMode === 'both' || workspaceMode === 'testbench') && (
          <section id="testbench" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#FAFAFA] font-[family-name:var(--font-display)]">
                Three-Pane Broadcast Editor Testbench
              </h2>
              <div className="text-xs text-[#A1A1AA] font-mono tabular-nums">
                Top-Left Video · Top-Right Waveform · Bottom Parsed ASS Grid ({assDoc.events.length} lines)
              </div>
            </div>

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
                currentTimeMs={currentTimeMs}
                durationMs={durationMs}
                isPlaying={isPlaying}
                playbackRate={playbackRate}
                mediaUrl={mediaUrl}
                mediaName={mediaName}
                hasLines={assDoc.events.length > 0}
                isPlayingLine={isPlayingLine}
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
                onUploadMedia={handleUploadMedia}
                onResetDemoMedia={handleResetDemoMedia}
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
                  activeSplitter === 'col' ? 'bg-[#FAFAFA]' : 'bg-[#09090B] hover:bg-[#3F3F46]'
                }`}
              >
                <div className="w-px h-8 bg-[#52525B]" />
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
                  activeSplitter === 'row' ? 'bg-[#FAFAFA]' : 'bg-[#09090B] hover:bg-[#3F3F46]'
                }`}
              >
                <div className="h-px w-10 bg-[#52525B]" />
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
        )}

        {/* Concise Agentic Workflow Reference */}
        <section
          id="workflow"
          className="border-t border-[#27272A] pt-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-[#A1A1AA]"
        >
          <div>
            <h3 className="text-sm font-medium text-[#FAFAFA]">
              01. On-Demand FFmpeg &amp; FFprobe Sidecar
            </h3>
            <p className="mt-1.5 leading-relaxed">
              On first media load, the exported VS Code extension checks system PATH and local storage for FFmpeg/FFprobe, prompting to download if missing—keeping the VSIX lean while remuxing MKV/AVI containers and extracting PCM waveform peaks.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-medium text-[#FAFAFA]">
              02. Columnar ASS + Lua/Python Syntax
            </h3>
            <p className="mt-1.5 leading-relaxed">
              Every Dialogue event maps cleanly to Line #, Layer, Start, End, and Dialog columns while TextMate grammars highlight \k, \kf, \ko, and override blocks alongside Lua karaskel and Python pysubs2 helpers.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-medium text-[#FAFAFA]">
              03. Agentic Karaoke Batch Synchronization
            </h3>
            <p className="mt-1.5 leading-relaxed">
              Instead of fragile GUI automation via an Aegisub MCP server, the extension exposes a structured vscode.lm tool so AI coding assistants edit timing, layers, and syllable \k tags directly through WorkspaceEdit diffs.
            </p>
          </div>
        </section>
      </main>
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
