'use client';

import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Sparkles,
  Trash2,
  Check,
  X,
  Save,
  Copy,
  FolderOpen,
  Wand2,
  FileSliders,
  Palette,
} from 'lucide-react';
import {
  AssDialogueLine,
  AssDocument,
  AssStyle,
  SubtitleFormat,
  formatMsToAssTime,
  parseAssTimeToMs,
  serializeSubtitleDocument,
  stripAssTags,
} from '@/lib/ass-parser';
import {
  DEFAULT_TOOLBAR_LAYOUT,
  ToolbarFlexConfig,
} from '@/lib/vscode-extension-generator';
import {
  generateLuaAutomationScript,
  generatePythonKaraokeScript,
} from '@/lib/syntax-highlighter';
import { InlineAssText, SyntaxCodeBlock } from './SyntaxCodeBlock';
import { ScriptPropertiesModal } from './ScriptPropertiesModal';
import { PresetStyleManagerModal } from './PresetStyleManagerModal';

export interface AiPatchItem {
  lineNumber: number;
  layer?: number;
  start?: string;
  end?: string;
  text: string;
  rationale: string;
}

interface SubtitleEditorPaneProps {
  doc: AssDocument;
  selectedLineId: string | null;
  currentTimeMs: number;
  toolbarLayout?: ToolbarFlexConfig;
  onSelectLine: (line: AssDialogueLine) => void;
  onUpdateLine: (id: string, updates: Partial<AssDialogueLine>) => void;
  onAddLine: () => void;
  onDeleteLine: (id: string) => void;
  onReplaceRawSubtitle: (rawText: string, fileName?: string) => void;
  onChangeFormat: (format: SubtitleFormat) => void;
  onUpdateScriptInfo: (scriptInfo: Array<{ key: string; value: string }>) => void;
  onUpdateStyles: (styles: AssStyle[]) => void;
  onApplyAiPatches: (patches: AiPatchItem[]) => void;
}

type EditorTab = 'grid' | 'ass' | 'srt' | 'vtt' | 'lua' | 'python';
type AiMode = 'batch_edit' | 'karaoke_sync' | 'lua_script' | 'python_script';

export function SubtitleEditorPane({
  doc,
  selectedLineId,
  currentTimeMs,
  toolbarLayout,
  onSelectLine,
  onUpdateLine,
  onAddLine,
  onDeleteLine,
  onReplaceRawSubtitle,
  onChangeFormat,
  onUpdateScriptInfo,
  onUpdateStyles,
  onApplyAiPatches,
}: SubtitleEditorPaneProps) {
  const tl: ToolbarFlexConfig = {
    ...DEFAULT_TOOLBAR_LAYOUT,
    ...(toolbarLayout ?? {}),
  };
  const compactIcons = tl.compactIconButtons !== false;
  const safeGap = Math.max(0, Math.min(32, Math.round(Number(tl.gapPx) || 0)));
  const safeMaxWidth = Math.max(160, Math.min(1200, Math.round(Number(tl.maxWidthPx) || 340)));
  const safeHeight = Math.max(40, Math.min(360, Math.round(Number(tl.heightPx) || 120)));
  const [activeTab, setActiveTab] = useState<EditorTab>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkedLineNums, setCheckedLineNums] = useState<number[]>([]);
  const [showAiDrawer, setShowAiDrawer] = useState(true);
  const [showScriptProps, setShowScriptProps] = useState(false);
  const [showStyleManager, setShowStyleManager] = useState(false);

  const [aiMode, setAiMode] = useState<AiMode>('karaoke_sync');
  const [aiPrompt, setAiPrompt] = useState(
    'Split selected lines into crisp \\kf karaoke syllables totaling each line duration and keep \\fad(120,120).'
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [pendingPatches, setPendingPatches] = useState<AiPatchItem[]>([]);
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const rawAssText = useMemo(() => serializeSubtitleDocument(doc, 'ass'), [doc]);
  const rawSrtText = useMemo(() => serializeSubtitleDocument(doc, 'srt'), [doc]);
  const rawVttText = useMemo(() => serializeSubtitleDocument(doc, 'vtt'), [doc]);
  const luaScriptText = useMemo(
    () => (generatedScript && aiMode === 'lua_script' ? generatedScript : generateLuaAutomationScript(doc)),
    [doc, generatedScript, aiMode]
  );
  const pythonScriptText = useMemo(
    () =>
      generatedScript && aiMode === 'python_script'
        ? generatedScript
        : generatePythonKaraokeScript(doc),
    [doc, generatedScript, aiMode]
  );

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return doc.events;
    return doc.events.filter(
      (ev) =>
        ev.text.toLowerCase().includes(q) ||
        ev.style.toLowerCase().includes(q) ||
        String(ev.lineNumber).includes(q)
    );
  }, [doc.events, searchQuery]);

  const toggleCheckLine = (lineNumber: number) => {
    setCheckedLineNums((prev) =>
      prev.includes(lineNumber) ? prev.filter((n) => n !== lineNumber) : [...prev, lineNumber]
    );
  };

  const quickSplitKaraoke = (line: AssDialogueLine) => {
    const plain = stripAssTags(line.text).trim();
    const words = plain.split(/\s+/).filter(Boolean);
    if (words.length === 0) return;
    const totalCs = Math.max(10, Math.round((line.endMs - line.startMs) / 10));
    const perWord = Math.max(10, Math.floor(totalCs / words.length));
    const rem = totalCs - perWord * words.length;
    const tagged = words
      .map((w, i) => `{\\kf${perWord + (i === words.length - 1 ? rem : 0)}}${w}`)
      .join(' ');
    onUpdateLine(line.id, { text: `{\\fad(120,120)}${tagged}` });
  };

  const runAiAssistant = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiSummary(null);
    setPendingPatches([]);

    try {
      const targetLineNums =
        checkedLineNums.length > 0
          ? checkedLineNums
          : selectedLineId
          ? [doc.events.find((e) => e.id === selectedLineId)?.lineNumber ?? 1]
          : doc.events.map((e) => e.lineNumber);

      const res = await fetch('/api/ai/subtitle-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: aiPrompt,
          mode: aiMode,
          sourceFormat: doc.sourceFormat,
          selectedLineNumbers: targetLineNums,
          lines: doc.events.map((e) => ({
            lineNumber: e.lineNumber,
            layer: e.layer,
            start: e.start,
            end: e.end,
            startMs: e.startMs,
            endMs: e.endMs,
            style: e.style,
            text: e.text,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI subtitle request failed.');
      }

      setAiSummary(data.summary || 'Generated proposed edits.');
      if (Array.isArray(data.patches)) {
        setPendingPatches(data.patches);
      }
      if (data.scriptCode) {
        setGeneratedScript(data.scriptCode);
        if (aiMode === 'lua_script') setActiveTab('lua');
        if (aiMode === 'python_script') setActiveTab('python');
      }
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI subtitle endpoint.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleDownloadSubtitle = (targetFormat: SubtitleFormat) => {
    const content = serializeSubtitleDocument(doc, targetFormat);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subtitles.${targetFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubtitleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onReplaceRawSubtitle(reader.result, file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleCopyCurrentCode = async () => {
    const payload =
      activeTab === 'ass'
        ? rawAssText
        : activeTab === 'srt'
        ? rawSrtText
        : activeTab === 'vtt'
        ? rawVttText
        : activeTab === 'lua'
        ? luaScriptText
        : pythonScriptText;
    await navigator.clipboard.writeText(payload);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  return (
    <div className="flex flex-col h-full bg-[#0D0D10] border border-[#27272A] min-h-0">
      {/* Live-Configurable Bottom Pane Toolbar */}
      <div className="px-2 py-1 border-b border-[#27272A] bg-[#121216] shrink-0">
        <div
          role="toolbar"
          aria-label="Subtitle Editor Controls"
          className="w-full mx-auto box-border overflow-y-auto"
          style={{
            display: tl.display,
            flexWrap: tl.flexWrap,
            justifyContent: tl.justifyContent,
            alignItems: tl.alignItems,
            alignContent: tl.alignContent,
            gap: `${safeGap}px`,
            maxWidth: `${safeMaxWidth}px`,
            height: `${safeHeight}px`,
          }}
        >
          {(
            [
              { id: 'grid', label: 'Grid', title: 'Parsed Line Grid' },
              { id: 'ass', label: 'ASS', title: 'ASS Tags Source' },
              { id: 'srt', label: 'SRT', title: 'SRT Source' },
              { id: 'vtt', label: 'VTT', title: 'WebVTT Source' },
              { id: 'lua', label: 'Lua', title: 'Aegisub Lua Macro' },
              { id: 'python', label: 'Py', title: 'Python pysubs2 Script' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              title={tab.title}
              onClick={() => setActiveTab(tab.id)}
              className={`px-2 py-1 h-6 text-[11px] font-medium border transition-colors whitespace-nowrap shrink ${
                activeTab === tab.id
                  ? 'bg-[#FAFAFA] text-[#09090B] border-[#FAFAFA]'
                  : 'bg-[#18181B] text-[#A1A1AA] border-[#27272A] hover:text-[#FAFAFA]'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <div className="relative flex items-center flex-[0_1_150px] min-w-[110px]">
            <Search className="w-3 h-3 text-[#71717A] absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter lines or tags..."
              aria-label="Filter subtitle lines"
              className="w-full h-[26px] pl-6 pr-2 text-[11px] bg-[#09090B] border border-[#27272A] text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-[#FAFAFA]"
            />
          </div>

          <select
            value={doc.sourceFormat}
            onChange={(e) => onChangeFormat(e.target.value as SubtitleFormat)}
            aria-label="Active subtitle format"
            className="h-[26px] bg-[#09090B] border border-[#27272A] px-1.5 font-mono text-[11px] text-[#FAFAFA] shrink"
          >
            <option value="ass">.ASS</option>
            <option value="srt">.SRT</option>
            <option value="vtt">.VTT</option>
          </select>

          <button
            type="button"
            onClick={() => setShowScriptProps(true)}
            title="Script Properties"
            aria-label="Script Properties"
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] text-[#FAFAFA] border border-[#27272A] bg-[#18181B] hover:bg-[#27272A] whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            }`}
          >
            <FileSliders className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>Props</span>}
          </button>

          <button
            type="button"
            onClick={() => setShowStyleManager(true)}
            title="Preset Styles"
            aria-label="Preset Styles"
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] text-[#FAFAFA] border border-[#27272A] bg-[#18181B] hover:bg-[#27272A] whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>Styles</span>}
          </button>

          <label
            title="Open .ass/.srt/.vtt"
            aria-label="Open subtitle file"
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] text-[#D4D4D8] border border-[#27272A] bg-[#18181B] hover:bg-[#27272A] cursor-pointer whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>Open</span>}
            <input
              type="file"
              accept=".ass,.ssa,.srt,.vtt,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSubtitleUpload(file);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => handleDownloadSubtitle(doc.sourceFormat)}
            title={`Save .${doc.sourceFormat}`}
            aria-label={`Save .${doc.sourceFormat}`}
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] text-[#D4D4D8] border border-[#27272A] bg-[#18181B] hover:bg-[#27272A] whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            }`}
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>Save</span>}
          </button>

          <button
            type="button"
            onClick={onAddLine}
            title="Add Line"
            aria-label="Add subtitle line"
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] text-[#D4D4D8] border border-[#27272A] bg-[#18181B] hover:bg-[#27272A] whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>Add</span>}
          </button>

          <button
            type="button"
            onClick={() => setShowAiDrawer((v) => !v)}
            title="AI Karaoke & Batch Agent"
            aria-label="AI Karaoke & Batch Agent"
            className={`inline-flex items-center justify-center gap-1 h-[26px] text-[11px] font-medium transition-colors whitespace-nowrap shrink ${
              compactIcons ? 'px-1.5 min-w-[28px]' : 'px-2'
            } ${
              showAiDrawer
                ? 'bg-[#FAFAFA] text-[#09090B]'
                : 'border border-[#FAFAFA] text-[#FAFAFA] hover:bg-[#18181B]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            {!compactIcons && <span>AI</span>}
          </button>
        </div>
      </div>

      {/* Main Content Split: Editor Left + AI Agent Drawer Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-[300px]">
        <div className={`${showAiDrawer ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col min-h-0`}>
          {activeTab === 'grid' && (
            <div className="overflow-auto flex-1 min-h-[260px] max-h-[520px]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-[#121216] border-b border-[#27272A] text-xs font-medium text-[#A1A1AA]">
                    <th className="w-9 px-2.5 py-2 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all lines for batch AI edit"
                        checked={
                          doc.events.length > 0 && checkedLineNums.length === doc.events.length
                        }
                        onChange={(e) =>
                          setCheckedLineNums(
                            e.target.checked ? doc.events.map((ev) => ev.lineNumber) : []
                          )
                        }
                        className="accent-[#FAFAFA]"
                      />
                    </th>
                    <th className="w-16 px-2.5 py-2 font-mono">Line #</th>
                    <th className="w-16 px-2.5 py-2 font-mono">Layer</th>
                    <th className="w-28 px-2.5 py-2 font-mono">Start Time</th>
                    <th className="w-28 px-2.5 py-2 font-mono">End Time</th>
                    <th className="px-3 py-2">Dialog Line</th>
                    <th className="w-28 px-2.5 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181B]">
                  {filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#71717A]">
                        No subtitle lines match your filter. Clear the filter or add a new dialogue line.
                      </td>
                    </tr>
                  ) : (
                    filteredEvents.map((line) => {
                      const isSelected = line.id === selectedLineId;
                      const isAtPlayhead =
                        currentTimeMs >= line.startMs && currentTimeMs <= line.endMs;
                      const isChecked = checkedLineNums.includes(line.lineNumber);

                      return (
                        <tr
                          key={line.id}
                          onClick={() => onSelectLine(line)}
                          className={`h-10 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#18181B]'
                              : isAtPlayhead
                              ? 'bg-[#121216]'
                              : 'hover:bg-[#121216]'
                          }`}
                        >
                          <td
                            className="px-2.5 py-1.5 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleCheckLine(line.lineNumber)}
                              aria-label={`Select line ${line.lineNumber}`}
                              className="accent-[#FAFAFA]"
                            />
                          </td>

                          <td className="px-2.5 py-1.5 font-mono text-xs text-[#A1A1AA] tabular-nums">
                            {String(line.lineNumber).padStart(2, '0')}
                          </td>

                          <td className="px-2.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="number"
                              min={0}
                              max={99}
                              value={line.layer}
                              onChange={(e) =>
                                onUpdateLine(line.id, { layer: Number(e.target.value) || 0 })
                              }
                              aria-label={`Layer for line ${line.lineNumber}`}
                              className="w-12 bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
                            />
                          </td>

                          <td className="px-2.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={line.start}
                              onChange={(e) => {
                                const val = e.target.value;
                                onUpdateLine(line.id, {
                                  start: val,
                                  startMs: parseAssTimeToMs(val),
                                });
                              }}
                              aria-label={`Start time for line ${line.lineNumber}`}
                              className="w-24 bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
                            />
                          </td>

                          <td className="px-2.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={line.end}
                              onChange={(e) => {
                                const val = e.target.value;
                                onUpdateLine(line.id, {
                                  end: val,
                                  endMs: parseAssTimeToMs(val),
                                });
                              }}
                              aria-label={`End time for line ${line.lineNumber}`}
                              className="w-24 bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
                            />
                          </td>

                          <td className="px-3 py-1.5 min-w-[260px]" onClick={(e) => e.stopPropagation()}>
                            {isSelected ? (
                              <input
                                type="text"
                                value={line.text}
                                onChange={(e) => onUpdateLine(line.id, { text: e.target.value })}
                                aria-label={`Dialog text for line ${line.lineNumber}`}
                                className="w-full bg-[#09090B] border border-[#FAFAFA] px-2 py-0.5 font-mono text-xs text-[#FAFAFA] focus:outline-none"
                              />
                            ) : (
                              <div className="truncate max-w-[540px]">
                                <InlineAssText text={line.text} />
                              </div>
                            )}
                          </td>

                          <td
                            className="px-2.5 py-1.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => quickSplitKaraoke(line)}
                                title="Auto-split words into \kf karaoke tags"
                                className="px-2 py-0.5 text-[11px] font-mono text-[#D4D4D8] border border-[#27272A] hover:bg-[#27272A]"
                              >
                                \kf
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteLine(line.id)}
                                aria-label={`Delete line ${line.lineNumber}`}
                                className="p-1 text-[#71717A] hover:text-[#DC2626] transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {(activeTab === 'ass' || activeTab === 'srt' || activeTab === 'vtt') && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-px bg-[#27272A] flex-1">
              <div className="bg-[#09090B] flex flex-col">
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#27272A] text-xs text-[#A1A1AA]">
                  <span>Raw .{activeTab} Source (Editable)</span>
                  <button
                    type="button"
                    onClick={handleCopyCurrentCode}
                    className="inline-flex items-center gap-1 text-xs text-[#FAFAFA] hover:underline"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  value={
                    activeTab === 'ass'
                      ? rawAssText
                      : activeTab === 'srt'
                      ? rawSrtText
                      : rawVttText
                  }
                  onChange={(e) =>
                    onReplaceRawSubtitle(e.target.value, `edited.${activeTab}`)
                  }
                  spellCheck={false}
                  className="flex-1 min-h-[320px] p-3 bg-[#09090B] font-mono text-xs text-[#E4E4E7] leading-5 resize-none focus:outline-none"
                />
              </div>
              <div className="bg-[#09090B] flex flex-col">
                <div className="px-3 py-1.5 border-b border-[#27272A] text-xs text-[#A1A1AA]">
                  {activeTab.toUpperCase()} Syntax Highlight Preview
                </div>
                <SyntaxCodeBlock
                  code={
                    activeTab === 'ass'
                      ? rawAssText
                      : activeTab === 'srt'
                      ? rawSrtText
                      : rawVttText
                  }
                  language={activeTab}
                  maxHeightClass="max-h-[340px]"
                />
              </div>
            </div>
          )}

          {(activeTab === 'lua' || activeTab === 'python') && (
            <div className="flex flex-col flex-1 bg-[#09090B]">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#27272A] text-xs text-[#A1A1AA]">
                <span>
                  {activeTab === 'lua'
                    ? 'Aegisub Automation 4 Lua Macro (karaskel)'
                    : 'Python pysubs2 Multi-Format (.ass/.srt/.vtt) Batch Script'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCurrentCode}
                  className="inline-flex items-center gap-1 text-xs text-[#FAFAFA] hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  {copiedCode ? 'Copied' : 'Copy Script'}
                </button>
              </div>
              <SyntaxCodeBlock
                code={activeTab === 'lua' ? luaScriptText : pythonScriptText}
                language={activeTab}
                maxHeightClass="max-h-[350px]"
              />
            </div>
          )}
        </div>

        {/* Agentic AI Batch & Karaoke Timing Drawer */}
        {showAiDrawer && (
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#27272A] bg-[#09090B] flex flex-col p-3 gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wand2 className="w-3.5 h-3.5 text-[#FAFAFA]" />
                <span className="text-xs font-semibold text-[#FAFAFA]">
                  AI Batch & Karaoke Assistant
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
                {checkedLineNums.length > 0
                  ? `${checkedLineNums.length} checked`
                  : `${doc.events.length} lines`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 bg-[#121216] p-0.5 border border-[#27272A]">
              {(
                [
                  { id: 'karaoke_sync', label: 'Karaoke \\k Sync' },
                  { id: 'batch_edit', label: 'Batch Edit' },
                  { id: 'lua_script', label: 'Lua Macro' },
                  { id: 'python_script', label: 'Python Script' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAiMode(m.id)}
                  className={`py-1 px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    aiMode === m.id
                      ? 'bg-[#FAFAFA] text-[#09090B]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <textarea
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              rows={3}
              placeholder="Describe batch subtitle edits or karaoke syllable timing..."
              className="w-full p-2.5 bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-[#FAFAFA] resize-none"
            />

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAiMode('karaoke_sync');
                  setAiPrompt(
                    'Retarget syllable \\kf durations so every line totals exact duration in centiseconds.'
                  );
                }}
                className="px-2 py-1 text-[11px] text-[#A1A1AA] border border-[#27272A] hover:text-[#FAFAFA] hover:bg-[#121216]"
              >
                Sync \kf totals
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiMode('batch_edit');
                  setAiPrompt(
                    'Shift all selected lines +120ms forward and normalize punctuation.'
                  );
                }}
                className="px-2 py-1 text-[11px] text-[#A1A1AA] border border-[#27272A] hover:text-[#FAFAFA] hover:bg-[#121216]"
              >
                +120ms shift
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiMode('lua_script');
                  setAiPrompt(
                    'Write an Aegisub Lua karaskel macro that duplicates syllables onto Layer 2 with scale pulse.'
                  );
                }}
                className="px-2 py-1 text-[11px] text-[#A1A1AA] border border-[#27272A] hover:text-[#FAFAFA] hover:bg-[#121216]"
              >
                Lua pulse macro
              </button>
            </div>

            <button
              type="button"
              onClick={runAiAssistant}
              disabled={aiLoading}
              className="w-full py-2 px-4 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors"
            >
              {aiLoading ? 'Analyzing Subtitle Lines...' : 'Generate Proposed Edits'}
            </button>

            {aiError && (
              <div className="p-2.5 border border-[#DC2626] bg-[#18181B] text-xs text-[#FCA5A5]">
                Error: {aiError}
              </div>
            )}

            {aiSummary && (
              <div className="p-2.5 border border-[#27272A] bg-[#121216] text-xs text-[#D4D4D8]">
                {aiSummary}
              </div>
            )}

            {pendingPatches.length > 0 && (
              <div className="flex flex-col gap-2 overflow-auto max-h-[160px] border border-[#27272A] p-2 bg-[#121216]">
                <div className="flex items-center justify-between pb-1 border-b border-[#27272A]">
                  <span className="text-[11px] font-medium text-[#FAFAFA]">
                    Diff Preview ({pendingPatches.length} lines)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyAiPatches(pendingPatches);
                        setPendingPatches([]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-[#16A34A] text-[#FAFAFA]"
                    >
                      <Check className="w-3 h-3" />
                      Apply All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPatches([])}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-[#A1A1AA] border border-[#27272A]"
                    >
                      <X className="w-3 h-3" />
                      Discard
                    </button>
                  </div>
                </div>

                {pendingPatches.map((patch) => {
                  const orig = doc.events.find((e) => e.lineNumber === patch.lineNumber);
                  return (
                    <div
                      key={patch.lineNumber}
                      className="text-[11px] font-mono border-b border-[#18181B] pb-1.5 last:border-b-0"
                    >
                      <div className="flex items-center justify-between text-[#A1A1AA]">
                        <span>
                          Line {patch.lineNumber} · {patch.rationale}
                        </span>
                        {patch.start && patch.end && (
                          <span className="tabular-nums">
                            {patch.start}→{patch.end}
                          </span>
                        )}
                      </div>
                      {orig && (
                        <div className="text-[#71717A] line-through truncate">
                          - {orig.text}
                        </div>
                      )}
                      <div className="text-[#FAFAFA] truncate">+ {patch.text}</div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-auto text-[11px] text-[#71717A] flex items-center justify-between pt-1 border-t border-[#18181B]">
              <span>Active: .{doc.sourceFormat} · {formatMsToAssTime(currentTimeMs)}</span>
              <span>Target: {doc.events.length} events</span>
            </div>
          </div>
        )}
      </div>

      {showScriptProps && (
        <ScriptPropertiesModal
          scriptInfo={doc.scriptInfo}
          sourceFormat={doc.sourceFormat}
          onClose={() => setShowScriptProps(false)}
          onSave={onUpdateScriptInfo}
        />
      )}

      {showStyleManager && (
        <PresetStyleManagerModal
          scriptStyles={doc.styles}
          events={doc.events}
          onClose={() => setShowStyleManager(false)}
          onUpdateScriptStyles={onUpdateStyles}
        />
      )}
    </div>
  );
}
