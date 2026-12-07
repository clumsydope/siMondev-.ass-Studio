'use client';

import React, { useState } from 'react';
import { X, Save, Type } from 'lucide-react';
import {
  AssStyle,
  assHexToRgba,
  rgbaToAssHex,
  serializeAssStyle,
} from '@/lib/ass-parser';

interface StyleEditorModalProps {
  initialStyle: AssStyle;
  modeTitle: string;
  onClose: () => void;
  onSave: (style: AssStyle) => void;
}

const ALIGNMENT_GRID: Array<{ value: number; label: string }> = [
  { value: 7, label: '7' },
  { value: 8, label: '8' },
  { value: 9, label: '9' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 6, label: '6' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
];

const ENCODING_OPTIONS = [
  { value: 1, label: '1 — Default' },
  { value: 0, label: '0 — ANSI' },
  { value: 128, label: '128 — Shift_JIS (Japanese)' },
  { value: 129, label: '129 — Hangul (Korean)' },
  { value: 134, label: '134 — GB2312 (Simplified Chinese)' },
  { value: 136, label: '136 — Big5 (Traditional Chinese)' },
  { value: 204, label: '204 — Russian (Cyrillic)' },
  { value: 238, label: '238 — East Europe' },
];

function AssColorControl({
  label,
  assColor,
  onChange,
}: {
  label: string;
  assColor: string;
  onChange: (nextAssHex: string) => void;
}) {
  const { hex, alpha } = assHexToRgba(assColor);

  return (
    <div className="p-2.5 bg-[#09090B] border border-[#27272A] flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#E4E4E7]">{label}</span>
        <input
          type="text"
          value={assColor}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} ASS hex`}
          className="w-24 bg-[#121216] border border-[#27272A] px-1.5 py-0.5 font-mono text-[11px] text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
        />
      </div>

      <div className="flex items-center gap-2.5">
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(rgbaToAssHex(e.target.value, alpha))}
          aria-label={`${label} color picker`}
          className="w-8 h-7 bg-transparent border border-[#27272A] cursor-pointer p-0 shrink-0"
        />

        <div className="flex-1 flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A] tabular-nums">
            <span>Alpha</span>
            <span>
              {alpha} ({Math.round((1 - alpha / 255) * 100)}% opaque)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={255}
            value={alpha}
            onChange={(e) => onChange(rgbaToAssHex(hex, Number(e.target.value)))}
            aria-label={`${label} alpha slider`}
            className="w-full accent-[#FAFAFA] h-1.5 bg-[#27272A] cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}

export function StyleEditorModal({
  initialStyle,
  modeTitle,
  onClose,
  onSave,
}: StyleEditorModalProps) {
  const [draft, setDraft] = useState<AssStyle>(() => ({ ...initialStyle }));
  const [sampleText, setSampleText] = useState('Midnight signal fades · 0123');
  const [previewBackdrop, setPreviewBackdrop] = useState<'dark' | 'checker'>('dark');

  const update = <K extends keyof AssStyle>(key: K, val: AssStyle[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: AssStyle = {
      ...draft,
      name: draft.name.trim() || 'New style',
    };
    cleaned.rawLine = serializeAssStyle(cleaned);
    onSave(cleaned);
  };

  const primaryRgba = assHexToRgba(draft.primaryColour).cssRgba;
  const outlineRgba = assHexToRgba(draft.outlineColour).cssRgba;
  const shadowRgba = assHexToRgba(draft.backColour).cssRgba;

  const alignHoriz =
    draft.alignment === 1 || draft.alignment === 4 || draft.alignment === 7
      ? 'items-start text-left'
      : draft.alignment === 3 || draft.alignment === 6 || draft.alignment === 9
      ? 'items-end text-right'
      : 'items-center text-center';

  const alignVert =
    draft.alignment >= 7
      ? 'justify-start'
      : draft.alignment >= 4
      ? 'justify-center'
      : 'justify-end';

  const outlinePx = Math.min(6, Math.max(0, draft.outline));
  const shadowPx = Math.min(8, Math.max(0, draft.shadow));
  const textShadow = [
    outlinePx > 0 ? `${outlinePx}px 0 0 ${outlineRgba}` : '',
    outlinePx > 0 ? `-${outlinePx}px 0 0 ${outlineRgba}` : '',
    outlinePx > 0 ? `0 ${outlinePx}px 0 ${outlineRgba}` : '',
    outlinePx > 0 ? `0 -${outlinePx}px 0 ${outlineRgba}` : '',
    shadowPx > 0 ? `${shadowPx}px ${shadowPx}px 2px ${shadowRgba}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={modeTitle}
    >
      <div className="w-full max-w-4xl bg-[#0D0D10] border border-[#27272A] flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#27272A] bg-[#121216]">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-[#FAFAFA]" />
            <h2 className="text-sm font-semibold text-[#FAFAFA]">{modeTitle}</h2>
            <span className="text-xs font-mono text-[#71717A]">· SubStation Alpha v4+ Style</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Style Editor"
            className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-auto p-4 flex flex-col gap-4">
          {/* Row 1: Style Name, Font, Size, B/I/U/S */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3 bg-[#121216] border border-[#27272A]">
            <label className="md:col-span-4 flex flex-col gap-1 text-xs">
              <span className="text-[#A1A1AA]">Style Name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => update('name', e.target.value)}
                required
                className="px-2.5 py-1.5 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              />
            </label>

            <label className="md:col-span-4 flex flex-col gap-1 text-xs">
              <span className="text-[#A1A1AA]">Font Typeface</span>
              <input
                type="text"
                list="ass-font-suggestions"
                value={draft.fontname}
                onChange={(e) => update('fontname', e.target.value)}
                className="px-2.5 py-1.5 bg-[#09090B] border border-[#27272A] text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              />
              <datalist id="ass-font-suggestions">
                <option value="Plus Jakarta Sans" />
                <option value="Public Sans" />
                <option value="JetBrains Mono" />
                <option value="Arial" />
                <option value="Verdana" />
                <option value="Trebuchet MS" />
                <option value="Noto Sans JP" />
              </datalist>
            </label>

            <label className="md:col-span-2 flex flex-col gap-1 text-xs">
              <span className="text-[#A1A1AA]">Font Size</span>
              <input
                type="number"
                min={6}
                max={300}
                value={draft.fontsize}
                onChange={(e) => update('fontsize', Number(e.target.value) || 48)}
                className="px-2.5 py-1.5 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
              />
            </label>

            <label className="md:col-span-2 flex flex-col gap-1 text-xs">
              <span className="text-[#A1A1AA]">Encoding</span>
              <select
                value={draft.encoding}
                onChange={(e) => update('encoding', Number(e.target.value))}
                className="px-2 py-1.5 bg-[#09090B] border border-[#27272A] text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              >
                {ENCODING_OPTIONS.map((enc) => (
                  <option key={enc.value} value={enc.value}>
                    {enc.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="md:col-span-12 flex flex-wrap items-center gap-5 pt-1 border-t border-[#27272A]">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.bold}
                  onChange={(e) => update('bold', e.target.checked)}
                  className="accent-[#FAFAFA]"
                />
                <span className="font-bold">Bold</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.italic}
                  onChange={(e) => update('italic', e.target.checked)}
                  className="accent-[#FAFAFA]"
                />
                <span className="italic">Italic</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.underline}
                  onChange={(e) => update('underline', e.target.checked)}
                  className="accent-[#FAFAFA]"
                />
                <span className="underline">Underline</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.strikeOut}
                  onChange={(e) => update('strikeOut', e.target.checked)}
                  className="accent-[#FAFAFA]"
                />
                <span className="line-through">Strikethrough</span>
              </label>
            </div>
          </div>

          {/* Row 2: Four ASS Colors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <AssColorControl
              label="Primary"
              assColor={draft.primaryColour}
              onChange={(v) => update('primaryColour', v)}
            />
            <AssColorControl
              label="Secondary"
              assColor={draft.secondaryColour}
              onChange={(v) => update('secondaryColour', v)}
            />
            <AssColorControl
              label="Outline"
              assColor={draft.outlineColour}
              onChange={(v) => update('outlineColour', v)}
            />
            <AssColorControl
              label="Shadow"
              assColor={draft.backColour}
              onChange={(v) => update('backColour', v)}
            />
          </div>

          {/* Row 3: Alignment 9-Grid + Margins + Outline/Shadow + Transform */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* 9 Alignment Radio Matrix */}
            <div className="md:col-span-3 p-3 bg-[#121216] border border-[#27272A] flex flex-col gap-2">
              <span className="text-xs font-medium text-[#A1A1AA]">
                Alignment (Numpad 1–9)
              </span>
              <div className="grid grid-cols-3 gap-1.5 flex-1">
                {ALIGNMENT_GRID.map((cell) => {
                  const selected = draft.alignment === cell.value;
                  return (
                    <label
                      key={cell.value}
                      className={`flex items-center justify-center gap-1.5 py-2 border font-mono text-xs cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#FAFAFA] text-[#09090B] border-[#FAFAFA] font-semibold'
                          : 'bg-[#09090B] text-[#D4D4D8] border-[#27272A] hover:bg-[#18181B]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="ass-alignment"
                        value={cell.value}
                        checked={selected}
                        onChange={() => update('alignment', cell.value)}
                        className="sr-only"
                      />
                      <span>{cell.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Margins & Border/Shadow */}
            <div className="md:col-span-4 p-3 bg-[#121216] border border-[#27272A] flex flex-col gap-3">
              <span className="text-xs font-medium text-[#A1A1AA]">
                Margins & Outline / Shadow (px)
              </span>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Left</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.marginL}
                    onChange={(e) => update('marginL', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Right</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.marginR}
                    onChange={(e) => update('marginR', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Bottom (V)</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.marginV}
                    onChange={(e) => update('marginV', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Outline (px)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    value={draft.outline}
                    onChange={(e) => update('outline', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Shadow (px)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    value={draft.shadow}
                    onChange={(e) => update('shadow', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Border</span>
                  <select
                    value={draft.borderStyle}
                    onChange={(e) => update('borderStyle', Number(e.target.value))}
                    className="px-1.5 py-1 bg-[#09090B] border border-[#27272A] text-xs text-[#FAFAFA]"
                  >
                    <option value={1}>1: Outline</option>
                    <option value={3}>3: Box</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Transform Group */}
            <div className="md:col-span-5 p-3 bg-[#121216] border border-[#27272A] flex flex-col gap-3">
              <span className="text-xs font-medium text-[#A1A1AA]">
                Transform Group
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">X Scaling (%)</span>
                  <input
                    type="number"
                    min={1}
                    value={draft.scaleX}
                    onChange={(e) => update('scaleX', Number(e.target.value) || 100)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Y Scaling (%)</span>
                  <input
                    type="number"
                    min={1}
                    value={draft.scaleY}
                    onChange={(e) => update('scaleY', Number(e.target.value) || 100)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Rotation (°)</span>
                  <input
                    type="number"
                    step={0.5}
                    value={draft.angle}
                    onChange={(e) => update('angle', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#71717A]">Spacing (px)</span>
                  <input
                    type="number"
                    step={0.5}
                    value={draft.spacing}
                    onChange={(e) => update('spacing', Number(e.target.value) || 0)}
                    className="px-2 py-1 bg-[#09090B] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Row 4: Live Style Preview */}
          <div className="border border-[#27272A] bg-[#09090B] flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#27272A] bg-[#121216]">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <span className="text-xs text-[#A1A1AA] whitespace-nowrap">Preview Text:</span>
                <input
                  type="text"
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  className="flex-1 bg-[#09090B] border border-[#27272A] px-2 py-1 text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
                />
              </div>
              <div className="flex items-center gap-1 bg-[#09090B] p-0.5 border border-[#27272A]">
                <button
                  type="button"
                  onClick={() => setPreviewBackdrop('dark')}
                  className={`px-2.5 py-1 text-[11px] ${
                    previewBackdrop === 'dark'
                      ? 'bg-[#FAFAFA] text-[#09090B] font-medium'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  Dark Broadcast
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewBackdrop('checker')}
                  className={`px-2.5 py-1 text-[11px] ${
                    previewBackdrop === 'checker'
                      ? 'bg-[#FAFAFA] text-[#09090B] font-medium'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  Checkerboard
                </button>
              </div>
            </div>

            <div
              className={`h-32 p-4 flex flex-col overflow-hidden ${alignVert} ${alignHoriz}`}
              style={
                previewBackdrop === 'checker'
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #18181b 25%, transparent 25%), linear-gradient(-45deg, #18181b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #18181b 75%), linear-gradient(-45deg, transparent 75%, #18181b 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                      backgroundColor: '#09090b',
                    }
                  : { backgroundColor: '#050507' }
              }
            >
              <div
                style={{
                  fontFamily: draft.fontname,
                  fontSize: `${Math.min(48, Math.max(14, Math.round(draft.fontsize * 0.55)))}px`,
                  fontWeight: draft.bold ? 700 : 400,
                  fontStyle: draft.italic ? 'italic' : 'normal',
                  textDecoration: [
                    draft.underline ? 'underline' : '',
                    draft.strikeOut ? 'line-through' : '',
                  ]
                    .filter(Boolean)
                    .join(' ') || 'none',
                  color: primaryRgba,
                  backgroundColor: draft.borderStyle === 3 ? outlineRgba : 'transparent',
                  padding: draft.borderStyle === 3 ? '2px 8px' : undefined,
                  textShadow: draft.borderStyle === 1 ? textShadow : undefined,
                  letterSpacing: `${draft.spacing}px`,
                  transform: `scale(${draft.scaleX / 100}, ${draft.scaleY / 100}) rotate(${-draft.angle}deg)`,
                  transformOrigin: 'center',
                }}
              >
                {sampleText || 'Sample Subtitle'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#27272A]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs text-[#D4D4D8] border border-[#27272A] hover:bg-[#18181B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7]"
            >
              <Save className="w-3.5 h-3.5" />
              Save Style
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
