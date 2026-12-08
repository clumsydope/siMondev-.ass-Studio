'use client';

import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileCode2,
  Cpu,
  Layers,
  TerminalSquare,
  Check,
  SlidersHorizontal,
  Palette,
  FolderOpen,
  Save,
  Plus,
  Columns2,
  Sparkles,
} from 'lucide-react';
import JSZip from 'jszip';
import {
  DEFAULT_TOOLBAR_LAYOUT,
  ExtensionBlueprintConfig,
  ToolbarFlexConfig,
  generateExtensionFiles,
} from '@/lib/vscode-extension-generator';
import { SyntaxCodeBlock } from './SyntaxCodeBlock';

interface ExtensionArchitecturePanelProps {
  config: ExtensionBlueprintConfig;
  onChangeConfig: (next: ExtensionBlueprintConfig) => void;
}

export function ExtensionArchitecturePanel({
  config,
  onChangeConfig,
}: ExtensionArchitecturePanelProps) {
  const files = useMemo(() => generateExtensionFiles(config), [config]);
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path ?? 'package.json');
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const toolbarLayout: ToolbarFlexConfig = {
    ...DEFAULT_TOOLBAR_LAYOUT,
    ...(config.toolbarLayout ?? {}),
  };
  const updateToolbarLayout = (patch: Partial<ToolbarFlexConfig>) => {
    onChangeConfig({
      ...config,
      toolbarLayout: { ...toolbarLayout, ...patch },
    });
  };
  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopyFile = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleExportZip = async () => {
    setExporting(true);
    try {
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
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Architecture Blueprint Blocks */}
      <section
        id="architecture"
        className="bg-[#0D0D10] border border-[#27272A] p-4 sm:p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#27272A] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[#FAFAFA] font-[family-name:var(--font-display)]">
              VS Code Extension Architecture Blueprint
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Click any runtime module below to inspect its generated source code in the scripter.
            </p>
          </div>
          <div className="text-xs font-mono text-[#71717A] tabular-nums">
            CustomTextEditorProvider · On-Demand FFmpeg · vscode.lm Tooling
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px bg-[#27272A] border border-[#27272A]">
          <button
            type="button"
            onClick={() => setSelectedPath('src/extension.ts')}
            className={`text-left p-4 transition-colors ${
              selectedPath === 'src/extension.ts'
                ? 'bg-[#18181B]'
                : 'bg-[#09090B] hover:bg-[#121216]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-mono text-[#A1A1AA]">
              <span>01. Extension Host</span>
              <Cpu className="w-3.5 h-3.5" />
            </div>
            <div className="mt-2 text-sm font-medium text-[#FAFAFA]">
              Lifecycle & Command Bus
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
              Registers custom editor for .ass/.ssa files, media picker commands, and AI tools.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPath('src/ffmpegService.ts')}
            className={`text-left p-4 transition-colors ${
              selectedPath === 'src/ffmpegService.ts'
                ? 'bg-[#18181B]'
                : 'bg-[#09090B] hover:bg-[#121216]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-mono text-[#A1A1AA]">
              <span>02. Media Sidecar</span>
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div className="mt-2 text-sm font-medium text-[#FAFAFA]">
              On-Demand FFmpeg & FFprobe
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
              Detects existing FFmpeg on PATH or prompts to download binaries on first use — zero binary bloat in VSIX.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPath('webview/index.html')}
            className={`text-left p-4 transition-colors ${
              selectedPath.startsWith('webview/')
                ? 'bg-[#18181B]'
                : 'bg-[#09090B] hover:bg-[#121216]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-mono text-[#A1A1AA]">
              <span>03. Webview UI</span>
              <FileCode2 className="w-3.5 h-3.5" />
            </div>
            <div className="mt-2 text-sm font-medium text-[#FAFAFA]">
              Three-Pane Pure HTML/CSS
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
              Top-left video seeker, top-right audio waveform canvas, bottom parsed ASS grid.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPath('src/aiBatchTool.ts')}
            className={`text-left p-4 transition-colors ${
              selectedPath === 'src/aiBatchTool.ts'
                ? 'bg-[#18181B]'
                : 'bg-[#09090B] hover:bg-[#121216]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-mono text-[#A1A1AA]">
              <span>04. Agentic AI Bridge</span>
              <TerminalSquare className="w-3.5 h-3.5" />
            </div>
            <div className="mt-2 text-sm font-medium text-[#FAFAFA]">
              Copilot LM Context & Sync Tools
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
              Exposes #subtitleContext, #subtitleEdit, and #karaokeSync directly to Copilot Chat & Agent Mode.
            </p>
          </button>
        </div>
      </section>

      {/* Code Scripter & Parameters */}
      <section
        id="scripter"
        className="bg-[#0D0D10] border border-[#27272A] flex flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-[#27272A] bg-[#121216]">
          <div>
            <h2 className="text-base font-semibold text-[#FAFAFA] font-[family-name:var(--font-display)]">
              Extension Code Scripter & Manifest Generator
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Customize extension flags below to regenerate TypeScript, TextMate grammars, and Webview files live.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedPath('.vscodeignore')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#E4E4E7] border border-[#27272A] bg-[#09090B] hover:bg-[#18181B] transition-colors whitespace-nowrap shrink-0"
            >
              Inspect .vscodeignore
            </button>
            <button
              type="button"
              onClick={handleExportZip}
              disabled={exporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Packaging Archive...' : 'Download Extension .zip'}
            </button>
          </div>
        </div>

        {/* VSIX Packaging Helper Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[#27272A] bg-[#09090B] text-xs text-[#A1A1AA]">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <span className="text-[#71717A]">VSIX Build:</span>
            <span className="text-[#FAFAFA]">npm install &amp;&amp; npm run package</span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span>
              {config.ffmpegMode === 'on-demand-fetch'
                ? 'Excludes node_modules, src & maps · checks & fetches FFmpeg on first use'
                : 'Excludes node_modules, src & maps · expects system PATH FFmpeg'}
            </span>
          </div>
          <span className="font-mono text-[#71717A] tabular-nums">
            Prepublish hook: vscode:prepublish → npm run build
          </span>
        </div>

        {/* Config Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 p-4 border-b border-[#27272A] bg-[#09090B]">
          <div className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">Extension Name</span>
            <span className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] truncate">
              .ASS Karaoke Studio
            </span>
          </div>

          <div className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">Extension Slug</span>
            <span className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] truncate">
              ssa-karaoke-studio
            </span>
          </div>

          <div className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">Publisher ID</span>
            <span className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] truncate">
              sii-Mondev
            </span>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">FFmpeg Strategy</span>
            <select
              value={config.ffmpegMode}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  ffmpegMode: e.target.value as ExtensionBlueprintConfig['ffmpegMode'],
                })
              }
              className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
            >
              <option value="on-demand-fetch">On-Demand Check & Auto-Fetch (Lean VSIX)</option>
              <option value="system-path">System PATH Only (Manual)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">AI Tooling Mode</span>
            <select
              value={config.aiIntegration}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  aiIntegration: e.target.value as ExtensionBlueprintConfig['aiIntegration'],
                })
              }
              className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
            >
              <option value="vscode-lm-and-mcp">vscode.lm + Karaoke Sync Tool</option>
              <option value="vscode-lm-only">vscode.lm Batch Edit Only</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">Default PlayRes</span>
            <select
              value={config.defaultRes}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  defaultRes: e.target.value as ExtensionBlueprintConfig['defaultRes'],
                })
              }
              className="px-2.5 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
            >
              <option value="1920x1080">1920x1080 (FHD)</option>
              <option value="1280x720">1280x720 (HD)</option>
            </select>
          </label>

          <div className="flex flex-col gap-1 text-xs">
            <span className="text-[#A1A1AA]">Subtitle Formats</span>
            <div className="flex items-center gap-3 py-1.5 px-2.5 bg-[#121216] border border-[#27272A] font-mono">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.supportedFormats.ass}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      supportedFormats: { ...config.supportedFormats, ass: e.target.checked },
                    })
                  }
                  className="accent-[#FAFAFA]"
                />
                <span>.ass</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.supportedFormats.srt}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      supportedFormats: { ...config.supportedFormats, srt: e.target.checked },
                    })
                  }
                  className="accent-[#FAFAFA]"
                />
                <span>.srt</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.supportedFormats.vtt}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      supportedFormats: { ...config.supportedFormats, vtt: e.target.checked },
                    })
                  }
                  className="accent-[#FAFAFA]"
                />
                <span>.vtt</span>
              </label>
            </div>
          </div>
        </div>

        {/* Webview Button Flex & Alignment Config */}
        <div className="p-4 border-b border-[#27272A] bg-[#0D0D10] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#FAFAFA]">
                Bottom Pane Toolbar Flex &amp; Alignment Config (Pure CSS)
              </h3>
              <p className="text-[11px] text-[#71717A] mt-0.5">
                Controls <span className="font-mono text-[#A1A1AA]">.editor-toolbar-container</span> variables using native VS Code <span className="font-mono text-[#A1A1AA]">--vscode-button-*</span> tokens and compact icons.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateToolbarLayout(DEFAULT_TOOLBAR_LAYOUT)}
                className="px-2.5 py-1 text-[11px] text-[#A1A1AA] border border-[#27272A] bg-[#09090B] hover:text-[#FAFAFA] hover:bg-[#18181B] whitespace-nowrap shrink-0"
              >
                Reset Ideal Flex
              </button>
              <button
                type="button"
                onClick={() => setSelectedPath('webview/styles.css')}
                className="px-2.5 py-1 text-[11px] text-[#FAFAFA] border border-[#27272A] bg-[#121216] hover:bg-[#18181B] whitespace-nowrap shrink-0"
              >
                Inspect webview/styles.css
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">flex-wrap</span>
              <select
                value={toolbarLayout.flexWrap}
                onChange={(e) =>
                  updateToolbarLayout({
                    flexWrap: e.target.value as ToolbarFlexConfig['flexWrap'],
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              >
                <option value="wrap">wrap</option>
                <option value="nowrap">nowrap</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">justify-content</span>
              <select
                value={toolbarLayout.justifyContent}
                onChange={(e) =>
                  updateToolbarLayout({
                    justifyContent: e.target.value as ToolbarFlexConfig['justifyContent'],
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              >
                <option value="center">center</option>
                <option value="flex-start">flex-start</option>
                <option value="flex-end">flex-end</option>
                <option value="space-between">space-between</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">align-items</span>
              <select
                value={toolbarLayout.alignItems}
                onChange={(e) =>
                  updateToolbarLayout({
                    alignItems: e.target.value as ToolbarFlexConfig['alignItems'],
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              >
                <option value="center">center</option>
                <option value="flex-start">flex-start</option>
                <option value="flex-end">flex-end</option>
                <option value="stretch">stretch</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">align-content</span>
              <select
                value={toolbarLayout.alignContent}
                onChange={(e) =>
                  updateToolbarLayout({
                    alignContent: e.target.value as ToolbarFlexConfig['alignContent'],
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-[#FAFAFA]"
              >
                <option value="center">center</option>
                <option value="flex-start">flex-start</option>
                <option value="space-between">space-between</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">max-width (px)</span>
              <input
                type="number"
                min={160}
                max={1200}
                value={toolbarLayout.maxWidthPx}
                onChange={(e) =>
                  updateToolbarLayout({
                    maxWidthPx: Math.max(160, Math.min(1200, Number(e.target.value) || 340)),
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">height (px)</span>
              <input
                type="number"
                min={40}
                max={360}
                value={toolbarLayout.heightPx}
                onChange={(e) =>
                  updateToolbarLayout({
                    heightPx: Math.max(40, Math.min(360, Number(e.target.value) || 120)),
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">gap (px)</span>
              <input
                type="number"
                min={0}
                max={32}
                value={toolbarLayout.gapPx}
                onChange={(e) =>
                  updateToolbarLayout({
                    gapPx: Math.max(0, Math.min(32, Number(e.target.value) || 0)),
                  })
                }
                className="px-2 py-1.5 bg-[#121216] border border-[#27272A] font-mono text-xs text-[#FAFAFA] tabular-nums focus:outline-none focus:border-[#FAFAFA]"
              />
            </label>

            <div className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#A1A1AA]">Button Mode</span>
              <label className="inline-flex items-center gap-1.5 py-1.5 px-2 bg-[#121216] border border-[#27272A] cursor-pointer text-xs text-[#FAFAFA]">
                <input
                  type="checkbox"
                  checked={toolbarLayout.compactIconButtons}
                  onChange={(e) =>
                    updateToolbarLayout({ compactIconButtons: e.target.checked })
                  }
                  className="accent-[#FAFAFA]"
                />
                <span className="whitespace-nowrap">Compact Icons</span>
              </label>
            </div>
          </div>

          {/* Live Pure-Flex Container Preview */}
          <div className="bg-[#09090B] border border-[#27272A] px-3 py-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A] mb-1.5">
              <span>Live Exported Toolbar Preview</span>
              <span className="tabular-nums">
                display: {toolbarLayout.display} · max-width: {toolbarLayout.maxWidthPx}px · height: {toolbarLayout.heightPx}px · gap: {toolbarLayout.gapPx}px
              </span>
            </div>
            <div className="bg-[#121216] border border-[#18181B] px-2">
              <div
                style={{
                  display: toolbarLayout.display,
                  flexWrap: toolbarLayout.flexWrap,
                  justifyContent: toolbarLayout.justifyContent,
                  alignItems: toolbarLayout.alignItems,
                  alignContent: toolbarLayout.alignContent,
                  gap: `${toolbarLayout.gapPx}px`,
                  width: '100%',
                  maxWidth: `${toolbarLayout.maxWidthPx}px`,
                  height: `${toolbarLayout.heightPx}px`,
                  margin: '0 auto',
                  boxSizing: 'border-box',
                  overflowY: 'auto',
                }}
              >
                {(['Grid', 'ASS', 'SRT', 'VTT', 'Lua', 'Py'] as const).map((tab, idx) => (
                  <span
                    key={tab}
                    className={`inline-flex items-center justify-center px-2 h-6 text-[11px] whitespace-nowrap border ${
                      idx === 0
                        ? 'bg-[#FAFAFA] text-[#09090B] border-[#FAFAFA] font-semibold'
                        : 'bg-[#18181B] text-[#FAFAFA] border-[#27272A]'
                    }`}
                  >
                    {tab}
                  </span>
                ))}
                <span className="inline-flex items-center h-[26px] w-[150px] px-2 text-[11px] bg-[#09090B] border border-[#27272A] text-[#71717A] whitespace-nowrap">
                  Filter lines or tags...
                </span>
                <span className="inline-flex items-center h-[26px] px-2 font-mono text-[11px] bg-[#09090B] border border-[#27272A] text-[#FAFAFA] whitespace-nowrap">
                  .ASS
                </span>
                {[
                  { Icon: SlidersHorizontal, label: 'Props', primary: false },
                  { Icon: Palette, label: 'Styles', primary: false },
                  { Icon: FolderOpen, label: 'Open', primary: false },
                  { Icon: Save, label: 'Save', primary: false },
                  { Icon: Plus, label: 'Add', primary: false },
                  { Icon: Columns2, label: 'Split', primary: false },
                  { Icon: Sparkles, label: 'AI', primary: true },
                ].map(({ Icon, label, primary }) => (
                  <span
                    key={label}
                    title={label}
                    className={`inline-flex items-center justify-center gap-1 h-[26px] whitespace-nowrap border text-[11px] ${
                      toolbarLayout.compactIconButtons ? 'px-1.5 min-w-[28px]' : 'px-2'
                    } ${
                      primary
                        ? 'bg-[#FAFAFA] text-[#09090B] border-[#FAFAFA]'
                        : 'bg-[#18181B] text-[#FAFAFA] border-[#27272A]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {!toolbarLayout.compactIconButtons && <span>{label}</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* File Tree + Code Viewer */}
        <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[440px]">
          <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#27272A] bg-[#09090B] flex flex-col">
            <div className="px-3 py-2 border-b border-[#27272A] text-xs font-medium text-[#A1A1AA]">
              Generated Extension Files ({files.length})
            </div>
            <div className="flex flex-col divide-y divide-[#18181B]">
              {files.map((file) => {
                const active = file.path === activeFile?.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`px-3 py-2.5 text-left transition-colors ${
                      active ? 'bg-[#18181B]' : 'hover:bg-[#121216]'
                    }`}
                  >
                    <div className="font-mono text-xs text-[#FAFAFA] truncate">
                      {file.path}
                    </div>
                    <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                      {file.purpose}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="lg:col-span-9 flex flex-col bg-[#09090B]">
            <div className="flex items-center justify-between gap-4 px-4 py-2 border-b border-[#27272A] bg-[#121216]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-xs text-[#FAFAFA] truncate">
                  {activeFile?.path}
                </span>
                <span className="text-xs text-[#71717A] truncate hidden sm:inline">
                  · {activeFile?.purpose}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#FAFAFA] border border-[#27272A] hover:bg-[#18181B] shrink-0"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy File'}
              </button>
            </div>

            {activeFile && (
              <SyntaxCodeBlock
                code={activeFile.content}
                language={
                  activeFile.language === 'ignore'
                    ? 'python'
                    : activeFile.language === 'json' ||
                        activeFile.language === 'typescript' ||
                        activeFile.language === 'javascript'
                      ? 'lua'
                      : 'ass'
                }
                maxHeightClass="max-h-[420px]"
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
