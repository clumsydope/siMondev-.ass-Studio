'use client';

import React, { useState } from 'react';
import { X, Save, FileSliders } from 'lucide-react';
import { SubtitleFormat } from '@/lib/ass-parser';

interface ScriptPropertiesModalProps {
  scriptInfo: Array<{ key: string; value: string }>;
  sourceFormat: SubtitleFormat;
  onClose: () => void;
  onSave: (nextScriptInfo: Array<{ key: string; value: string }>) => void;
}

const KNOWN_KEYS = [
  'Title',
  'Original Script',
  'Original Translation',
  'Original Editing',
  'Original Timing',
  'Script Updated By',
  'PlayResX',
  'PlayResY',
  'YCbCr Matrix',
  'WrapStyle',
  'ScaledBorderAndShadow',
] as const;

export function ScriptPropertiesModal({
  scriptInfo,
  sourceFormat,
  onClose,
  onSave,
}: ScriptPropertiesModalProps) {
  const getVal = (key: string, fallback = '') =>
    scriptInfo.find((item) => item.key.toLowerCase() === key.toLowerCase())?.value ?? fallback;

  const [title, setTitle] = useState(() => getVal('Title'));
  const [originalScript, setOriginalScript] = useState(() => getVal('Original Script'));
  const [originalTranslation, setOriginalTranslation] = useState(() =>
    getVal('Original Translation')
  );
  const [originalEditing, setOriginalEditing] = useState(() => getVal('Original Editing'));
  const [originalTiming, setOriginalTiming] = useState(() => getVal('Original Timing'));
  const [updatedBy, setUpdatedBy] = useState(() => getVal('Script Updated By'));
  const [playResX, setPlayResX] = useState(() => getVal('PlayResX', '1920'));
  const [playResY, setPlayResY] = useState(() => getVal('PlayResY', '1080'));
  const [ycbcrMatrix, setYcbcrMatrix] = useState(() => getVal('YCbCr Matrix', 'TV.709'));
  const [wrapStyle, setWrapStyle] = useState(() => getVal('WrapStyle', '0'));
  const [scaledBorder, setScaledBorder] = useState(() =>
    getVal('ScaledBorderAndShadow', 'yes')
  );

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const knownSet = new Set(KNOWN_KEYS.map((k) => k.toLowerCase()));
    const preserved = scriptInfo.filter((item) => !knownSet.has(item.key.toLowerCase()));

    const updated: Array<{ key: string; value: string }> = [
      ...preserved,
      { key: 'Title', value: title.trim() },
      { key: 'Original Script', value: originalScript.trim() },
      { key: 'Original Translation', value: originalTranslation.trim() },
      { key: 'Original Editing', value: originalEditing.trim() },
      { key: 'Original Timing', value: originalTiming.trim() },
      ...(updatedBy.trim() ? [{ key: 'Script Updated By', value: updatedBy.trim() }] : []),
      { key: 'WrapStyle', value: wrapStyle },
      { key: 'ScaledBorderAndShadow', value: scaledBorder },
      { key: 'YCbCr Matrix', value: ycbcrMatrix },
      { key: 'PlayResX', value: playResX.trim() || '1920' },
      { key: 'PlayResY', value: playResY.trim() || '1080' },
    ];

    onSave(updated);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Script Properties"
    >
      <div className="w-full max-w-2xl bg-[var(--bg-panel)] border border-[var(--border-hairline)] flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          <div className="flex items-center gap-2">
            <FileSliders className="w-4 h-4 text-[var(--ink-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">Script Properties</h2>
            <span className="text-xs font-mono text-[var(--ink-muted)]">· [Script Info]</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Script Properties"
            className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="overflow-auto p-4 flex flex-col gap-5">
          {sourceFormat !== 'ass' && (
            <div className="p-2.5 border border-[#D97706] bg-[var(--bg-elevated)] text-xs text-[#B45309] dark:text-[#FCD34D]">
              Currently viewing .{sourceFormat.toUpperCase()}. Changes here update the internal [Script Info] header and will be included when exporting as .ASS.
            </div>
          )}

          {/* Credits & Metadata */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs font-medium text-[var(--ink-secondary)] border-b border-[var(--border-subtle)] pb-1.5">
              Script Credits & Title
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs sm:col-span-2">
                <span className="text-[var(--ink-secondary)]">Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">Original Script</span>
                <input
                  type="text"
                  value={originalScript}
                  onChange={(e) => setOriginalScript(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">Original Translation</span>
                <input
                  type="text"
                  value={originalTranslation}
                  onChange={(e) => setOriginalTranslation(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">Original Editing</span>
                <input
                  type="text"
                  value={originalEditing}
                  onChange={(e) => setOriginalEditing(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">Original Timing</span>
                <input
                  type="text"
                  value={originalTiming}
                  onChange={(e) => setOriginalTiming(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs sm:col-span-2">
                <span className="text-[var(--ink-secondary)]">Script Updated By</span>
                <input
                  type="text"
                  value={updatedBy}
                  onChange={(e) => setUpdatedBy(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>
            </div>
          </div>

          {/* Video & Rendering Matrix */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
              <h3 className="text-xs font-medium text-[var(--ink-secondary)]">
                Resolution, YCbCr Matrix & Wrapping
              </h3>
              <div className="flex items-center gap-1.5">
                {[
                  { label: '720p', x: '1280', y: '720' },
                  { label: '1080p', x: '1920', y: '1080' },
                  { label: '4K', x: '3840', y: '2160' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPlayResX(preset.x);
                      setPlayResY(preset.y);
                    }}
                    className="px-2 py-0.5 text-[11px] font-mono border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">PlayResX (Width)</span>
                <input
                  type="number"
                  min={1}
                  value={playResX}
                  onChange={(e) => setPlayResX(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--ink-primary)] tabular-nums focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">PlayResY (Height)</span>
                <input
                  type="number"
                  min={1}
                  value={playResY}
                  onChange={(e) => setPlayResY(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--ink-primary)] tabular-nums focus:outline-none focus:border-[var(--accent-focus)]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">YCbCr Matrix</span>
                <select
                  value={ycbcrMatrix}
                  onChange={(e) => setYcbcrMatrix(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                >
                  <option value="TV.709">TV.709 (HD Standard)</option>
                  <option value="PC.709">PC.709</option>
                  <option value="TV.601">TV.601 (SD Standard)</option>
                  <option value="PC.601">PC.601</option>
                  <option value="None">None</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--ink-secondary)]">Wrap Style</span>
                <select
                  value={wrapStyle}
                  onChange={(e) => setWrapStyle(e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-editor)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-focus)]"
                >
                  <option value="0">0: Smart wrapping (even lines, top wider)</option>
                  <option value="1">1: End-of-line word wrap (only \N breaks)</option>
                  <option value="2">2: No word wrapping (\n and \N only)</option>
                  <option value="3">3: Smart wrapping (lower line wider)</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs sm:col-span-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scaledBorder.toLowerCase() === 'yes'}
                  onChange={(e) => setScaledBorder(e.target.checked ? 'yes' : 'no')}
                  className="accent-[var(--accent-action)]"
                />
                <span className="text-[var(--ink-secondary)]">
                  ScaledBorderAndShadow (scale outline & shadow relative to PlayRes)
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs text-[var(--ink-secondary)] border border-[var(--border-hairline)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90"
            >
              <Save className="w-3.5 h-3.5" />
              Save Properties
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
