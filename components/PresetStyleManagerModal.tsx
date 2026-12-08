'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  ArrowDownToLine,
  ArrowDownAZ,
  Download,
  Upload,
  Palette,
} from 'lucide-react';
import {
  AssDialogueLine,
  AssStyle,
  DEFAULT_PRESET_STYLES,
  assHexToRgba,
  createDefaultStyle,
  normalizeAssStyle,
  parseAssStyleLine,
  resolveUniqueStyleName,
  serializeAssStyle,
} from '@/lib/ass-parser';
import { StyleEditorModal } from './StyleEditorModal';

const STORAGE_KEY = 'assStudio.presetStyles.v1';

interface PresetStyleManagerModalProps {
  scriptStyles: AssStyle[];
  events: AssDialogueLine[];
  onClose: () => void;
  onUpdateScriptStyles: (nextStyles: AssStyle[]) => void;
}

type PaneSide = 'library' | 'script';
type EditorAction =
  | { side: PaneSide; mode: 'new'; style: AssStyle }
  | { side: PaneSide; mode: 'edit'; originalIndex: number; style: AssStyle }
  | { side: PaneSide; mode: 'copy'; style: AssStyle };

function sanitizeStyleEntry(item: unknown): AssStyle | null {
  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (!trimmed) return null;
    return parseAssStyleLine(trimmed);
  }
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) return null;
    return normalizeAssStyle(obj);
  }
  return null;
}

function loadInitialLibrary(): AssStyle[] {
  if (typeof window === 'undefined') return DEFAULT_PRESET_STYLES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PRESET_STYLES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const valid = parsed
        .map(sanitizeStyleEntry)
        .filter((s): s is AssStyle => s !== null);
      if (valid.length > 0) return valid;
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_PRESET_STYLES;
}

export function PresetStyleManagerModal({
  scriptStyles,
  events,
  onClose,
  onUpdateScriptStyles,
}: PresetStyleManagerModalProps) {
  const [libraryStyles, setLibraryStyles] = useState<AssStyle[]>(loadInitialLibrary);
  const [selectedLibraryIdx, setSelectedLibraryIdx] = useState<number>(0);
  const [selectedScriptIdx, setSelectedScriptIdx] = useState<number>(0);
  const [editorSession, setEditorSession] = useState<EditorAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(libraryStyles));
    } catch {
      // ignore storage quota errors
    }
  }, [libraryStyles]);

  const arrangeList = (
    side: PaneSide,
    action: 'up' | 'down' | 'top' | 'bottom' | 'sort'
  ) => {
    const list = side === 'library' ? [...libraryStyles] : [...scriptStyles];
    const idx = side === 'library' ? selectedLibraryIdx : selectedScriptIdx;
    if (list.length <= 1) return;

    let nextIdx = idx;
    if (action === 'sort') {
      const selectedName = list[idx]?.name;
      list.sort((a, b) => a.name.localeCompare(b.name));
      nextIdx = Math.max(0, list.findIndex((s) => s.name === selectedName));
    } else if (idx >= 0 && idx < list.length) {
      if (action === 'up' && idx > 0) {
        [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
        nextIdx = idx - 1;
      } else if (action === 'down' && idx < list.length - 1) {
        [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
        nextIdx = idx + 1;
      } else if (action === 'top' && idx > 0) {
        const [item] = list.splice(idx, 1);
        list.unshift(item);
        nextIdx = 0;
      } else if (action === 'bottom' && idx < list.length - 1) {
        const [item] = list.splice(idx, 1);
        list.push(item);
        nextIdx = list.length - 1;
      }
    }

    if (side === 'library') {
      setLibraryStyles(list);
      setSelectedLibraryIdx(nextIdx);
    } else {
      onUpdateScriptStyles(list);
      setSelectedScriptIdx(nextIdx);
    }
  };

  const handleTransfer = (from: PaneSide) => {
    if (from === 'library') {
      const src = libraryStyles[selectedLibraryIdx];
      if (!src) return;
      const safeName = resolveUniqueStyleName(
        src.name,
        scriptStyles.map((s) => s.name)
      );
      const clone: AssStyle = { ...src, name: safeName };
      clone.rawLine = serializeAssStyle(clone);
      const next = [...scriptStyles, clone];
      onUpdateScriptStyles(next);
      setSelectedScriptIdx(next.length - 1);
      setNotice(`Copied "${clone.name}" to current script.`);
    } else {
      const src = scriptStyles[selectedScriptIdx];
      if (!src) return;
      const safeName = resolveUniqueStyleName(
        src.name,
        libraryStyles.map((s) => s.name)
      );
      const clone: AssStyle = { ...src, name: safeName };
      clone.rawLine = serializeAssStyle(clone);
      const next = [...libraryStyles, clone];
      setLibraryStyles(next);
      setSelectedLibraryIdx(next.length - 1);
      setNotice(`Saved "${clone.name}" to preset library.`);
    }
  };

  const openNewStyle = (side: PaneSide) => {
    setEditorSession({
      side,
      mode: 'new',
      style: createDefaultStyle('New style'),
    });
  };

  const openEditStyle = (side: PaneSide) => {
    const list = side === 'library' ? libraryStyles : scriptStyles;
    const idx = side === 'library' ? selectedLibraryIdx : selectedScriptIdx;
    const target = list[idx];
    if (!target) return;
    setEditorSession({
      side,
      mode: 'edit',
      originalIndex: idx,
      style: { ...target },
    });
  };

  const openCopyStyle = (side: PaneSide) => {
    const list = side === 'library' ? libraryStyles : scriptStyles;
    const idx = side === 'library' ? selectedLibraryIdx : selectedScriptIdx;
    const target = list[idx];
    if (!target) return;
    const copyStyle: AssStyle = {
      ...target,
      name: `${target.name} Copy`,
    };
    copyStyle.rawLine = serializeAssStyle(copyStyle);
    setEditorSession({
      side,
      mode: 'copy',
      style: copyStyle,
    });
  };

  const handleDeleteStyle = (side: PaneSide) => {
    if (side === 'library') {
      if (libraryStyles.length === 0) return;
      const next = libraryStyles.filter((_, i) => i !== selectedLibraryIdx);
      setLibraryStyles(next);
      setSelectedLibraryIdx(Math.max(0, Math.min(selectedLibraryIdx, next.length - 1)));
    } else {
      if (scriptStyles.length === 0) return;
      const next = scriptStyles.filter((_, i) => i !== selectedScriptIdx);
      onUpdateScriptStyles(next);
      setSelectedScriptIdx(Math.max(0, Math.min(selectedScriptIdx, next.length - 1)));
    }
  };

  const handleSaveEditorStyle = (edited: AssStyle) => {
    if (!editorSession) return;
    const isLib = editorSession.side === 'library';
    const currentList = isLib ? [...libraryStyles] : [...scriptStyles];

    if (editorSession.mode === 'edit') {
      const otherNames = currentList
        .filter((_, i) => i !== editorSession.originalIndex)
        .map((s) => s.name);
      const uniqueName = resolveUniqueStyleName(edited.name, otherNames);
      const finalStyle: AssStyle = { ...edited, name: uniqueName };
      finalStyle.rawLine = serializeAssStyle(finalStyle);
      currentList[editorSession.originalIndex] = finalStyle;

      if (isLib) setLibraryStyles(currentList);
      else onUpdateScriptStyles(currentList);
    } else {
      const existingNames = currentList.map((s) => s.name);
      const uniqueName = resolveUniqueStyleName(edited.name, existingNames);
      const finalStyle: AssStyle = { ...edited, name: uniqueName };
      finalStyle.rawLine = serializeAssStyle(finalStyle);
      currentList.push(finalStyle);

      if (isLib) {
        setLibraryStyles(currentList);
        setSelectedLibraryIdx(currentList.length - 1);
      } else {
        onUpdateScriptStyles(currentList);
        setSelectedScriptIdx(currentList.length - 1);
      }
    }

    setEditorSession(null);
  };

  const handleExportLibraryJson = () => {
    const blob = new Blob([JSON.stringify(libraryStyles, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ass-preset-styles.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLibraryJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        if (!Array.isArray(parsed)) throw new Error('Invalid JSON style array');
        const next = [...libraryStyles];
        let added = 0;
        let skipped = 0;
        for (const item of parsed) {
          const parsedStyle = sanitizeStyleEntry(item);
          if (!parsedStyle) {
            skipped++;
            continue;
          }
          const uniqueName = resolveUniqueStyleName(
            parsedStyle.name,
            next.map((s) => s.name)
          );
          const finalStyle = { ...parsedStyle, name: uniqueName };
          finalStyle.rawLine = serializeAssStyle(finalStyle);
          next.push(finalStyle);
          added++;
        }
        if (added === 0) {
          setNotice('No valid ASS style entries found in JSON file.');
          return;
        }
        setLibraryStyles(next);
        setNotice(
          skipped > 0
            ? `Imported ${added} style(s) (${skipped} invalid skipped) without overwriting.`
            : `Imported ${added} style(s) into library without overwriting.`
        );
      } catch {
        setNotice('Could not parse JSON style library file.');
      }
    };
    reader.readAsText(file);
  };

  const renderPane = (side: PaneSide) => {
    const isLib = side === 'library';
    const list = isLib ? libraryStyles : scriptStyles;
    const selectedIdx = isLib ? selectedLibraryIdx : selectedScriptIdx;
    const setSelectedIdx = isLib ? setSelectedLibraryIdx : setSelectedScriptIdx;

    return (
      <div className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-editor)] min-h-0">
        {/* Pane Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap">
              {isLib ? 'Preset Style Library' : 'Current Script Styles'}
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
              · {list.length}
            </span>
          </div>

          {isLib ? (
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] cursor-pointer">
                <Upload className="w-3 h-3" />
                Import
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportLibraryJson(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={handleExportLibraryJson}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Download className="w-3 h-3" />
                Export
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">[V4+ Styles]</span>
          )}
        </div>

        {/* List + 5 Symbol Arrange Buttons */}
        <div className="flex flex-1 min-h-[240px] max-h-[280px]">
          <div className="flex-1 overflow-auto divide-y divide-[var(--border-subtle)]">
            {list.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                No styles in this list. Click New or copy a style across.
              </div>
            ) : (
              list.map((style, idx) => {
                const selected = idx === selectedIdx;
                const primary = assHexToRgba(style.primaryColour).cssRgba;
                const outline = assHexToRgba(style.outlineColour).cssRgba;
                const usageCount = isLib
                  ? null
                  : events.filter((ev) => ev.style === style.name).length;

                return (
                  <button
                    key={`${style.name}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    onDoubleClick={() => openEditStyle(side)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? 'bg-[var(--bg-row-selected)]'
                        : `${idx % 2 === 0 ? 'bg-[var(--bg-row-odd)]' : 'bg-[var(--bg-row-even)]'} hover:bg-[var(--bg-hover)]`
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 border shrink-0"
                        style={{ backgroundColor: primary, borderColor: outline }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-[var(--ink-primary)] truncate">
                          {style.name}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] truncate">
                          {style.fontname} · {style.fontsize}px · Align {style.alignment}
                        </div>
                      </div>
                    </div>

                    {usageCount !== null && (
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0">
                        {usageCount} lines
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* 5 Arrange Symbol Buttons */}
          <div className="w-10 border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-col items-center justify-center gap-1.5 p-1.5">
            <button
              type="button"
              onClick={() => arrangeList(side, 'top')}
              title="Move to Top"
              aria-label={`Move ${side} style to top`}
              className="w-7 h-7 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-editor)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowUpToLine className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => arrangeList(side, 'up')}
              title="Move Up"
              aria-label={`Move ${side} style up`}
              className="w-7 h-7 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-editor)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => arrangeList(side, 'down')}
              title="Move Down"
              aria-label={`Move ${side} style down`}
              className="w-7 h-7 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-editor)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => arrangeList(side, 'bottom')}
              title="Move to Bottom"
              aria-label={`Move ${side} style to bottom`}
              className="w-7 h-7 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-editor)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => arrangeList(side, 'sort')}
              title="Sort Alphabetically"
              aria-label={`Sort ${side} styles alphabetically`}
              className="w-7 h-7 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-editor)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowDownAZ className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 5 Action Buttons Arranged in 2 Lines */}
        <div className="p-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-col gap-2">
          {/* Line 1: Wide Transfer Button */}
          <button
            type="button"
            disabled={list.length === 0}
            onClick={() => handleTransfer(side)}
            className="w-full py-1.5 px-3 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            {isLib ? 'Copy to Current Script →' : '← Copy to Storage'}
          </button>

          {/* Line 2: New / Edit / Copy / Delete */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => openNewStyle(side)}
              className="py-1.5 px-2 text-xs text-[var(--ink-primary)] bg-[var(--bg-editor)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
            >
              New
            </button>
            <button
              type="button"
              disabled={list.length === 0}
              onClick={() => openEditStyle(side)}
              className="py-1.5 px-2 text-xs text-[var(--ink-primary)] bg-[var(--bg-editor)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={list.length === 0}
              onClick={() => openCopyStyle(side)}
              className="py-1.5 px-2 text-xs text-[var(--ink-primary)] bg-[var(--bg-editor)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              Copy
            </button>
            <button
              type="button"
              disabled={list.length === 0}
              onClick={() => handleDeleteStyle(side)}
              className="py-1.5 px-2 text-xs text-[var(--accent-signal)] bg-[var(--bg-editor)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Preset Style Editor"
      >
        <div className="w-full max-w-5xl bg-[var(--bg-panel)] border border-[var(--border-hairline)] flex flex-col max-h-[92vh]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-[var(--ink-primary)]" />
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Preset Style Manager
              </h2>
              <span className="text-xs font-mono text-[var(--ink-muted)]">
                · Library & Active .ASS Styles
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Preset Style Manager"
              className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 overflow-auto flex flex-col gap-3">
            {notice && (
              <div className="px-3 py-1.5 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--ink-primary)] flex items-center justify-between">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] text-xs"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderPane('library')}
              {renderPane('script')}
            </div>
          </div>

          <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs text-[var(--ink-muted)]">
            <span>
              Duplicate style names are automatically incremented to prevent overwriting.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {editorSession && (
        <StyleEditorModal
          initialStyle={editorSession.style}
          modeTitle={
            editorSession.mode === 'new'
              ? `New Style (${editorSession.side === 'library' ? 'Library' : 'Script'})`
              : editorSession.mode === 'copy'
              ? `Copy Style (${editorSession.side === 'library' ? 'Library' : 'Script'})`
              : `Edit Style (${editorSession.side === 'library' ? 'Library' : 'Script'})`
          }
          onClose={() => setEditorSession(null)}
          onSave={handleSaveEditorStyle}
        />
      )}
    </>
  );
}
