export interface ToolbarFlexConfig {
  display: 'flex';
  flexWrap: 'wrap' | 'nowrap';
  justifyContent: 'center' | 'flex-start' | 'flex-end' | 'space-between';
  alignItems: 'center' | 'flex-start' | 'flex-end' | 'stretch';
  alignContent: 'center' | 'flex-start' | 'space-between';
  gapPx: number;
  maxWidthPx: number;
  heightPx: number;
  compactIconButtons: boolean;
}

export interface ExtensionBlueprintConfig {
  extensionSlug: string;
  displayName: string;
  publisher: string;
  ffmpegMode: 'on-demand-fetch' | 'system-path';
  mkvPlayback: 'webcodecs' | 'ffmpeg';
  aiIntegration: 'vscode-lm-and-mcp' | 'vscode-lm-only';
  languages: {
    ass: boolean;
    lua: boolean;
    python: boolean;
  };
  supportedFormats: {
    ass: boolean;
    srt: boolean;
    vtt: boolean;
  };
  defaultRes: '1920x1080' | '1280x720';
  toolbarLayout?: ToolbarFlexConfig;
}

export interface GeneratedExtensionFile {
  path: string;
  language: 'json' | 'typescript' | 'html' | 'css' | 'javascript' | 'ignore';
  purpose: string;
  content: string;
}

export const DEFAULT_TOOLBAR_LAYOUT: ToolbarFlexConfig = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  alignItems: 'center',
  alignContent: 'center',
  gapPx: 8,
  maxWidthPx: 340,
  heightPx: 120,
  compactIconButtons: true,
};

export const DEFAULT_EXTENSION_CONFIG: ExtensionBlueprintConfig = {
  extensionSlug: 'ssa-karaoke-studio',
  displayName: '.ASS Karaoke Studio',
  publisher: 'sii-Mondev',
  ffmpegMode: 'on-demand-fetch',
  mkvPlayback: 'webcodecs',
  aiIntegration: 'vscode-lm-and-mcp',
  languages: {
    ass: true,
    lua: true,
    python: true,
  },
  supportedFormats: {
    ass: true,
    srt: true,
    vtt: true,
  },
  defaultRes: '1920x1080',
  toolbarLayout: DEFAULT_TOOLBAR_LAYOUT,
};

export function generateExtensionFiles(cfg: ExtensionBlueprintConfig): GeneratedExtensionFile[] {
  const pkgDeps: Record<string, string> = {};
  const fixedSlug = 'ssa-karaoke-studio';
  const fixedDisplayName = '.ASS Karaoke Studio';
  const fixedPublisher = 'sii-Mondev';
  const tl: ToolbarFlexConfig = {
    ...DEFAULT_TOOLBAR_LAYOUT,
    ...(cfg.toolbarLayout ?? {}),
  };
  const safeGap = Math.max(0, Math.min(32, Math.round(Number(tl.gapPx) || 0)));
  const safeMaxWidth = Math.max(160, Math.min(1200, Math.round(Number(tl.maxWidthPx) || 340)));
  const safeHeight = Math.max(40, Math.min(360, Math.round(Number(tl.heightPx) || 120)));
  const compactIcons = tl.compactIconButtons !== false;

  const enabledExts: string[] = [];
  if (cfg.supportedFormats.ass) enabledExts.push('ass', 'ssa');
  if (cfg.supportedFormats.srt) enabledExts.push('srt');
  if (cfg.supportedFormats.vtt) enabledExts.push('vtt');
  if (enabledExts.length === 0) enabledExts.push('ass', 'ssa');

  const selectorPattern =
    enabledExts.length === 1 ? `*.${enabledExts[0]}` : `*.{${enabledExts.join(',')}}`;

  const contributedLanguages: Array<Record<string, unknown>> = [
    {
      id: 'ass',
      aliases: ['SubStation Alpha', 'ASS', 'SSA'],
      extensions: ['.ass', '.ssa'],
    },
  ];
  if (cfg.supportedFormats.srt) {
    contributedLanguages.push({
      id: 'srt',
      aliases: ['SubRip Subtitle', 'SRT'],
      extensions: ['.srt'],
    });
  }
  if (cfg.supportedFormats.vtt) {
    contributedLanguages.push({
      id: 'vtt',
      aliases: ['WebVTT', 'VTT'],
      extensions: ['.vtt'],
    });
  }

  const contributedGrammars: Array<Record<string, unknown>> = [];
  if (cfg.languages.ass) {
    contributedGrammars.push({
      language: 'ass',
      scopeName: 'source.ass',
      path: './syntaxes/ass.tmLanguage.json',
    });
  }
  if (cfg.supportedFormats.srt) {
    contributedGrammars.push({
      language: 'srt',
      scopeName: 'source.srt',
      path: './syntaxes/srt.tmLanguage.json',
    });
  }
  if (cfg.supportedFormats.vtt) {
    contributedGrammars.push({
      language: 'vtt',
      scopeName: 'source.vtt',
      path: './syntaxes/vtt.tmLanguage.json',
    });
  }

  const contextToolDecl = {
    name: 'subtitle_get_context',
    toolReferenceName: 'subtitleContext',
    displayName: 'Read Active Subtitle & Playhead Context',
    modelDescription:
      'Returns the active .ass/.srt/.vtt document URI, current video/waveform playhead timestamp (ms), selected line number, and surrounding parsed cues.',
    inputSchema: {
      type: 'object',
      properties: {
        windowLines: {
          type: 'number',
          description: 'Number of cues around the playhead or selection to include (default 12).',
        },
      },
    },
  };

  const batchEditToolDecl = {
    name: 'subtitle_batch_edit',
    toolReferenceName: 'subtitleEdit',
    displayName: 'Batch Edit ASS / SRT / VTT Subtitle Lines',
    modelDescription:
      'Apply structured layer, timecode, or override tag edits to parsed SubStation Alpha (.ass), SubRip (.srt), or WebVTT (.vtt) cues via WorkspaceEdit.',
    inputSchema: {
      type: 'object',
      properties: {
        uri: {
          type: 'string',
          description: 'Workspace URI of the target subtitle file (defaults to active custom editor).',
        },
        patches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              lineNumber: { type: 'number' },
              layer: { type: 'number' },
              start: { type: 'string' },
              end: { type: 'string' },
              text: { type: 'string' },
            },
            required: ['lineNumber'],
          },
        },
      },
      required: ['patches'],
    },
  };

  const karaokeSyncToolDecl = {
    name: 'ass_karaoke_sync',
    toolReferenceName: 'karaokeSync',
    displayName: 'Generate Karaoke \\k Syllable Tags',
    modelDescription:
      'Distribute \\k, \\kf, or \\ko karaoke timing tags across syllables for an .ass Dialogue line matching its exact centisecond duration.',
    inputSchema: {
      type: 'object',
      properties: {
        uri: {
          type: 'string',
          description: 'Workspace URI (defaults to active custom editor).',
        },
        lineNumber: {
          type: 'number',
          description: '1-based event line number (defaults to currently selected grid row).',
        },
        mode: { type: 'string', enum: ['k', 'kf', 'ko'] },
        syllables: {
          type: 'array',
          description: 'Optional explicit syllable tokens with optional centisecond durations.',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              cs: { type: 'number' },
            },
            required: ['text'],
          },
        },
      },
    },
  };

  const lmTools =
    cfg.aiIntegration === 'vscode-lm-and-mcp'
      ? [contextToolDecl, batchEditToolDecl, karaokeSyncToolDecl]
      : [contextToolDecl, batchEditToolDecl];

  const packageJson = JSON.stringify(
    {
      name: fixedSlug,
      displayName: fixedDisplayName,
      description:
        'Three-pane SubStation Alpha (.ass), SRT, and WebVTT subtitle and karaoke editor with bundled FFmpeg media tracking and agentic Copilot tooling.',
      version: '0.2.1',
      publisher: fixedPublisher,
      engines: { vscode: '^1.95.0' },
      categories: ['Formatters', 'Programming Languages', 'Other'],
      activationEvents: [
        'onCustomEditor:assStudio.editor',
        'onLanguage:ass',
        ...(cfg.supportedFormats.srt ? ['onLanguage:srt'] : []),
        ...(cfg.supportedFormats.vtt ? ['onLanguage:vtt'] : []),
      ],
      main: './dist/extension.js',
      contributes: {
        languages: contributedLanguages,
        grammars: contributedGrammars,
        configuration: {
          title: fixedDisplayName,
          properties: {
            'assStudio.mkvPlayback': {
              type: 'string',
              enum: ['webcodecs', 'ffmpeg'],
              enumDescriptions: [
                'Demux MKV in the webview with Mediabunny and decode video with WebCodecs.',
                'Use the existing FFmpeg remux and HTML video playback workflow.',
              ],
              default: cfg.mkvPlayback,
              description: 'Playback engine used for Matroska (.mkv) media.',
            },
          },
        },
        customEditors: [
          {
            viewType: 'assStudio.editor',
            displayName: 'Subtitle Three-Pane Broadcast Editor',
            selector: [{ filenamePattern: selectorPattern }],
            priority: 'default',
          },
        ],
        commands: [
          {
            command: 'assStudio.attachMedia',
            title: 'Subtitle Studio: Attach Video / Audio Media',
          },
          {
            command: 'assStudio.setupFfmpeg',
            title: 'Subtitle Studio: Check or Install FFmpeg Binaries',
          },
          {
            command: 'assStudio.openRawSplit',
            title: 'Subtitle Studio: Open Raw Text Side-by-Side for Inline Edit',
          },
          {
            command: 'assStudio.sendToCopilotChat',
            title: 'Subtitle Studio: Send Playhead & Cue to Copilot Chat',
          },
        ],
        languageModelTools: lmTools,
      },
      dependencies: pkgDeps,
      devDependencies: {
        '@types/vscode': '^1.95.0',
        '@types/node': '^20.0.0',
        esbuild: '^0.24.0',
        jassub: '^2.5.38',
        mediabunny: '^1.66.5',
        typescript: '^5.6.0',
      },
      scripts: {
        'vscode:prepublish': 'npm run build',
        build: 'node scripts/build.mjs',
        watch: 'node scripts/build.mjs --watch',
        package: 'npx @vscode/vsce package',
      },
    },
    null,
    2
  );

  const buildScript = `import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build, context } from 'esbuild';

const require = createRequire(import.meta.url);
const jassubDist = path.dirname(require.resolve('jassub'));

const extensionBuild = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  platform: 'node',
  external: ['vscode'],
  outfile: 'dist/extension.js',
};

const decoderBuild = {
  entryPoints: ['webview/videoDecoder.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'AssStudioVideoDecoder',
  target: ['chrome100'],
  outfile: 'webview/videoDecoder.js',
};

const jassubBuild = {
  entryPoints: ['src/jassubEntry.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['chrome100'],
  outfile: 'webview/jassub/jassub.js',
};

const jassubWorkerBuild = {
  entryPoints: [path.join(jassubDist, 'worker', 'worker.js')],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['chrome100'],
  outfile: 'webview/jassub/worker/worker.js',
};

const jassubAssets = [
  [path.resolve(jassubDist, '..', 'LICENSE'), 'webview/jassub/LICENSE'],
  [path.join(jassubDist, 'default.woff2'), 'webview/jassub/default.woff2'],
  [path.join(jassubDist, 'wasm', 'jassub-worker.js'), 'webview/jassub/wasm/jassub-worker.js'],
  [path.join(jassubDist, 'wasm', 'jassub-worker.wasm'), 'webview/jassub/wasm/jassub-worker.wasm'],
  [path.join(jassubDist, 'wasm', 'jassub-worker-modern.js'), 'webview/jassub/wasm/jassub-worker-modern.js'],
  [path.join(jassubDist, 'wasm', 'jassub-worker-modern.wasm'), 'webview/jassub/wasm/jassub-worker-modern.wasm'],
];

await Promise.all(jassubAssets.map(async ([source, destination]) => {
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
}));
await mkdir('webview/jassub/worker', { recursive: true });

if (process.argv.includes('--watch')) {
  const contexts = await Promise.all([
    context(extensionBuild),
    context(decoderBuild),
    context(jassubBuild),
    context(jassubWorkerBuild),
  ]);
  await Promise.all(contexts.map((buildContext) => buildContext.watch()));
  console.log('Watching extension host, video decoder, and JASSUB bundles.');
} else {
  await Promise.all([
    build(extensionBuild),
    build(decoderBuild),
    build(jassubBuild),
    build(jassubWorkerBuild),
  ]);
}
`;

  const editorContextStoreTs = `import * as vscode from 'vscode';

export type SubtitleFormat = 'ass' | 'srt' | 'vtt';

export interface ActiveEditorContext {
  uri: string;
  format: SubtitleFormat;
  playheadMs: number;
  durationMs: number;
  selectedLineNumber: number | null;
  selectedStartMs: number | null;
  selectedEndMs: number | null;
}

export class EditorContextStore {
  private activeContext: ActiveEditorContext | null = null;
  private activeDocument: vscode.TextDocument | null = null;

  public setActiveDocument(doc: vscode.TextDocument, format: SubtitleFormat): void {
    this.activeDocument = doc;
    if (!this.activeContext || this.activeContext.uri !== doc.uri.toString()) {
      this.activeContext = {
        uri: doc.uri.toString(),
        format,
        playheadMs: 0,
        durationMs: 0,
        selectedLineNumber: 1,
        selectedStartMs: null,
        selectedEndMs: null,
      };
    }
  }

  public updateWebviewState(
    uri: string,
    patch: Partial<Omit<ActiveEditorContext, 'uri'>>
  ): void {
    if (!this.activeContext || this.activeContext.uri !== uri) return;
    this.activeContext = { ...this.activeContext, ...patch };
  }

  public getContext(): ActiveEditorContext | null {
    return this.activeContext;
  }

  public async resolveDocument(uriString?: string): Promise<vscode.TextDocument | null> {
    if (uriString) {
      return vscode.workspace.openTextDocument(vscode.Uri.parse(uriString));
    }
    if (this.activeDocument && !this.activeDocument.isClosed) {
      return this.activeDocument;
    }
    if (this.activeContext) {
      return vscode.workspace.openTextDocument(vscode.Uri.parse(this.activeContext.uri));
    }
    return vscode.window.activeTextEditor?.document ?? null;
  }
}

export function detectSubtitleFormat(fileName: string): SubtitleFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.vtt')) return 'vtt';
  if (lower.endsWith('.srt')) return 'srt';
  return 'ass';
}

export function parseTimeToMs(timeStr: string, format: SubtitleFormat = 'ass'): number {
  const cleaned = timeStr.trim();
  const fullMatch = /^(\\d+):(\\d{1,2}):(\\d{1,2})[.:,](\\d{1,3})$/.exec(cleaned);
  if (fullMatch) {
    const fracRaw = fullMatch[4];
    const ms =
      format === 'ass'
        ? fracRaw.length === 3
          ? Number(fracRaw)
          : Number(fracRaw) * 10
        : Number(fracRaw.padEnd(3, '0').slice(0, 3));
    return (
      Number(fullMatch[1]) * 3600000 +
      Number(fullMatch[2]) * 60000 +
      Number(fullMatch[3]) * 1000 +
      ms
    );
  }
  const shortMatch = /^(\\d{1,2}):(\\d{1,2})[.,](\\d{1,3})$/.exec(cleaned);
  if (shortMatch) {
    const fracRaw = shortMatch[3];
    const ms =
      format === 'ass'
        ? fracRaw.length === 3
          ? Number(fracRaw)
          : Number(fracRaw) * 10
        : Number(fracRaw.padEnd(3, '0').slice(0, 3));
    return Number(shortMatch[1]) * 60000 + Number(shortMatch[2]) * 1000 + ms;
  }
  return 0;
}

export function formatMsToAssTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalCs = Math.round(clamped / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hrs = Math.floor(totalMin / 60);
  return \`\${hrs}:\${String(min).padStart(2, '0')}:\${String(sec).padStart(2, '0')}.\${String(cs).padStart(2, '0')}\`;
}
`;

  const extensionTs = `import * as vscode from 'vscode';
import { SubtitleCustomEditorProvider } from './assEditorProvider';
import { FfmpegMediaService } from './ffmpegService';
import { registerSubtitleLanguageTools } from './aiBatchTool';
import { EditorContextStore, formatMsToAssTime } from './editorContextStore';

const DEFAULT_MKV_PLAYBACK: 'webcodecs' | 'ffmpeg' = '${cfg.mkvPlayback}';

export function activate(context: vscode.ExtensionContext): void {
  const mediaService = new FfmpegMediaService(context);
  context.subscriptions.push(mediaService);
  const contextStore = new EditorContextStore();

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      'assStudio.editor',
      new SubtitleCustomEditorProvider(context, mediaService, contextStore),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('assStudio.attachMedia', async () => {
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: {
          Media: ['mkv', 'mp4', 'webm', 'mov', 'flac', 'mp3', 'wav', 'aac', 'opus'],
        },
      });
      if (picked?.[0]) {
        try {
          await mediaService.prepareMediaForWebview(picked[0].fsPath);
        } catch (err) {
          vscode.window.showErrorMessage(
            \`Media preparation failed: \${err instanceof Error ? err.message : String(err)}\`
          );
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('assStudio.setupFfmpeg', async () => {
      await mediaService.checkOrSetupFfmpeg();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('assStudio.openRawSplit', async () => {
      const doc = await contextStore.resolveDocument();
      if (!doc) return;
      const editor = await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preserveFocus: false,
      });
      const ctx = contextStore.getContext();
      if (ctx?.selectedLineNumber) {
        const lineIdx = findCueLineIndex(doc, ctx.selectedLineNumber);
        const pos = new vscode.Position(lineIdx, 0);
        editor.selection = new vscode.Selection(pos, pos);
        editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('assStudio.sendToCopilotChat', async () => {
      const ctx = contextStore.getContext();
      const timecode = ctx ? formatMsToAssTime(ctx.playheadMs) : '0:00:00.00';
      const lineHint = ctx?.selectedLineNumber ? \`line \${ctx.selectedLineNumber}\` : 'the active cue';
      await vscode.commands.executeCommand('workbench.action.chat.open', {
        query: \`#subtitleContext #karaokeSync Inspect \${lineHint} at \${timecode} and sync \\\\kf karaoke tags.\`,
      });
    })
  );

  registerSubtitleLanguageTools(context, contextStore);
}

function findCueLineIndex(doc: vscode.TextDocument, targetCueNum: number): number {
  let count = 0;
  for (let i = 0; i < doc.lineCount; i++) {
    const text = doc.lineAt(i).text;
    if (text.startsWith('Dialogue:') || text.includes('-->')) {
      count++;
      if (count === targetCueNum) return i;
    }
  }
  return 0;
}

export function deactivate(): void {}
`;

  const ffmpegServiceTs = `import * as vscode from 'vscode';
import * as path from 'path';
import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';

const CUSTOM_FFMPEG_KEY = 'assStudio.customFfmpegPath';
const CUSTOM_FFPROBE_KEY = 'assStudio.customFfprobePath';
const ALLOW_AUTO_FETCH = ${cfg.ffmpegMode === 'on-demand-fetch' ? 'true' : 'false'};

export class FfmpegCancelledError extends Error {
  constructor(message = 'Operation cancelled by user.') {
    super(message);
    this.name = 'FfmpegCancelledError';
  }
}

export class FfmpegMuxFallbackError extends Error {
  constructor(
    message: string,
    public readonly codecSummary: string
  ) {
    super(message);
    this.name = 'FfmpegMuxFallbackError';
  }
}

export interface FfmpegLogEntry {
  timestamp: string;
  stage: string;
  command?: string;
  detail: string;
  level: 'info' | 'warn' | 'error';
}

export interface MediaInspection {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  pixFmt: string;
  audioCodec: string;
  mode: 'copy' | 'transcode';
  playableUri: string;
  waveformPeaks: number[];
  logs: FfmpegLogEntry[];
}

export interface ResolvedFfmpegBinaries {
  ffmpeg: string;
  ffprobe: string;
  source: 'system' | 'cached' | 'custom';
}

export class FfmpegMediaService implements vscode.Disposable {
  private readonly cacheDir: string;
  private readonly binDir: string;
  private readonly outputChannel: vscode.OutputChannel;
  private streamServer: http.Server | null = null;
  private streamPort = 0;
  private readonly streamTokens = new Map<string, string>();
  private lastLogs: FfmpegLogEntry[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {
    this.cacheDir = path.join(context.globalStorageUri.fsPath, 'media-cache');
    this.binDir = path.join(context.globalStorageUri.fsPath, 'bin');
    this.outputChannel = vscode.window.createOutputChannel('.ASS Karaoke Studio — FFmpeg');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    fs.mkdirSync(this.binDir, { recursive: true });
  }

  public getLastLogs(): FfmpegLogEntry[] {
    return [...this.lastLogs];
  }

  private formatCli(cmd: string, args: string[]): string {
    const escaped = [cmd, ...args].map((a) => (/\\s|["']/.test(a) ? \`"\${a.replace(/"/g, '\\\\"')}"\` : a));
    return escaped.join(' ');
  }

  private pushLog(
    logs: FfmpegLogEntry[],
    stage: string,
    detail: string,
    command?: string,
    level: 'info' | 'warn' | 'error' = 'info'
  ): void {
    const entry: FfmpegLogEntry = {
      timestamp: new Date().toISOString().slice(11, 23),
      stage,
      detail,
      ...(command ? { command } : {}),
      level,
    };
    logs.push(entry);
    this.lastLogs = [...logs];
    const line = \`[\${entry.timestamp}] [FFmpeg][\${stage}] \${detail}\${command ? \` | CMD: \${command}\` : ''}\`;
    this.outputChannel.appendLine(line);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  private parseFrameRate(raw?: string): number {
    if (!raw) return 23.976;
    const trimmed = String(raw).trim();
    if (trimmed.includes('/')) {
      const [numStr, denStr] = trimmed.split('/');
      const num = Number(numStr);
      const den = Number(denStr);
      if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
        const val = num / den;
        if (val >= 1 && val <= 240) return Number(val.toFixed(3));
      }
      return 23.976;
    }
    const val = Number(trimmed);
    if (Number.isFinite(val) && val >= 1 && val <= 240) {
      return Number(val.toFixed(3));
    }
    return 23.976;
  }

  public dispose(): void {
    if (this.streamServer) {
      this.streamServer.close();
      this.streamServer = null;
    }
    this.streamTokens.clear();
    this.outputChannel.dispose();
  }

  private getMimeType(filePath: string): string {
    switch (path.extname(filePath).toLowerCase()) {
      case '.mp4':
      case '.m4v':
        return 'video/mp4';
      case '.mkv':
        return 'video/x-matroska';
      case '.webm':
        return 'video/webm';
      case '.mov':
        return 'video/quicktime';
      case '.mp3':
        return 'audio/mpeg';
      case '.flac':
        return 'audio/flac';
      case '.wav':
        return 'audio/wav';
      case '.aac':
        return 'audio/aac';
      case '.ogg':
      case '.opus':
        return 'audio/ogg';
      default:
        return 'application/octet-stream';
    }
  }

  private async ensureStreamServer(): Promise<number> {
    if (this.streamServer && this.streamPort > 0) {
      return this.streamPort;
    }
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Range');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const cleanPath = (req.url || '').split('?')[0];
        const match = /^\\/media\\/([a-f0-9]+)$/i.exec(cleanPath);
        const filePath = match ? this.streamTokens.get(match[1]) : undefined;
        if (!filePath || !fs.existsSync(filePath)) {
          res.writeHead(404);
          res.end('Media not found');
          return;
        }

        const stat = fs.statSync(filePath);
        const size = stat.size;
        const mime = this.getMimeType(filePath);
        const rangeHeader = req.headers.range;

        if (rangeHeader) {
          const rangeMatch = /^bytes=(\\d*)-(\\d*)$/i.exec(rangeHeader.trim());
          if (!rangeMatch) {
            res.writeHead(416, { 'Content-Range': \`bytes */\${size}\` });
            res.end();
            return;
          }
          const startStr = rangeMatch[1];
          const endStr = rangeMatch[2];
          let start = 0;
          let end = size - 1;
          if (startStr === '' && endStr !== '') {
            const suffix = Number(endStr);
            start = Math.max(0, size - suffix);
          } else {
            start = Number(startStr || 0);
            if (endStr !== '') {
              end = Math.min(size - 1, Number(endStr));
            }
          }

          if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start > end || end >= size) {
            res.writeHead(416, { 'Content-Range': \`bytes */\${size}\` });
            res.end();
            return;
          }

          res.writeHead(206, {
            'Content-Range': \`bytes \${start}-\${end}/\${size}\`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(end - start + 1),
            'Content-Type': mime,
            'Cache-Control': 'no-store',
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const stream = fs.createReadStream(filePath, { start, end });
          stream.on('error', () => res.destroy());
          stream.pipe(res);
          return;
        }

        res.writeHead(200, {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(size),
          'Content-Type': mime,
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => res.destroy());
        stream.pipe(res);
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local media stream server.'));
          return;
        }
        this.streamServer = server;
        this.streamPort = addr.port;
        resolve(this.streamPort);
      });
    });
  }

  public async getStreamUri(filePath: string): Promise<string> {
    const port = await this.ensureStreamServer();
    const token = crypto.randomBytes(16).toString('hex');
    this.streamTokens.set(token, filePath);
    const external = await vscode.env.asExternalUri(
      vscode.Uri.parse(\`http://127.0.0.1:\${port}/media/\${token}\`)
    );
    return external.toString();
  }

  private exeName(base: 'ffmpeg' | 'ffprobe'): string {
    return process.platform === 'win32' ? \`\${base}.exe\` : base;
  }

  private async binaryWorks(binPath: string): Promise<boolean> {
    if (!binPath) return false;
    return new Promise((resolve) => {
      cp.execFile(binPath, ['-version'], { timeout: 5000 }, (err) => {
        resolve(!err);
      });
    });
  }

  public async findExistingBinaries(): Promise<ResolvedFfmpegBinaries | null> {
    const customFfmpeg = this.context.globalState.get<string>(CUSTOM_FFMPEG_KEY);
    const customFfprobe = this.context.globalState.get<string>(CUSTOM_FFPROBE_KEY);
    if (customFfmpeg && customFfprobe && (await this.binaryWorks(customFfmpeg)) && (await this.binaryWorks(customFfprobe))) {
      return { ffmpeg: customFfmpeg, ffprobe: customFfprobe, source: 'custom' };
    }

    const cachedFfmpeg = path.join(this.binDir, this.exeName('ffmpeg'));
    const cachedFfprobe = path.join(this.binDir, this.exeName('ffprobe'));
    if (fs.existsSync(cachedFfmpeg) && fs.existsSync(cachedFfprobe)) {
      if ((await this.binaryWorks(cachedFfmpeg)) && (await this.binaryWorks(cachedFfprobe))) {
        return { ffmpeg: cachedFfmpeg, ffprobe: cachedFfprobe, source: 'cached' };
      }
    }

    const candidates: Array<{ ffmpeg: string; ffprobe: string }> = [
      { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' },
    ];
    if (process.platform === 'darwin' || process.platform === 'linux') {
      for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
        candidates.push({
          ffmpeg: path.join(dir, 'ffmpeg'),
          ffprobe: path.join(dir, 'ffprobe'),
        });
      }
    } else if (process.platform === 'win32') {
      const winDirs = [
        'C:\\\\ffmpeg\\\\bin',
        path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links'),
        path.join(process.env.USERPROFILE || '', 'scoop', 'shims'),
      ];
      for (const dir of winDirs) {
        if (dir) {
          candidates.push({
            ffmpeg: path.join(dir, 'ffmpeg.exe'),
            ffprobe: path.join(dir, 'ffprobe.exe'),
          });
        }
      }
    }

    for (const c of candidates) {
      if ((await this.binaryWorks(c.ffmpeg)) && (await this.binaryWorks(c.ffprobe))) {
        return { ffmpeg: c.ffmpeg, ffprobe: c.ffprobe, source: 'system' };
      }
    }
    return null;
  }

  public async checkOrSetupFfmpeg(): Promise<void> {
    const existing = await this.findExistingBinaries();
    if (existing) {
      vscode.window.showInformationMessage(
        \`FFmpeg & FFprobe ready (\${existing.source}): \${existing.ffmpeg}\`
      );
      return;
    }
    const resolved = await this.ensureBinaries(true);
    if (resolved) {
      vscode.window.showInformationMessage(
        \`FFmpeg & FFprobe installed to \${resolved.ffmpeg}\`
      );
    }
  }

  public async ensureBinaries(interactive = true): Promise<ResolvedFfmpegBinaries | null> {
    const existing = await this.findExistingBinaries();
    if (existing) return existing;
    if (!interactive) return null;

    if (!ALLOW_AUTO_FETCH) {
      const choice = await vscode.window.showWarningMessage(
        'FFmpeg and FFprobe were not detected on your system PATH. Locate existing binaries to load MKV media and waveforms.',
        'Locate FFmpeg Binary...',
        'Cancel'
      );
      if (choice === 'Locate FFmpeg Binary...') {
        return this.promptLocateBinaries();
      }
      return null;
    }

    const choice = await vscode.window.showWarningMessage(
      'FFmpeg & FFprobe were not found on your system. Download standalone binaries into VS Code storage on first use, or locate an existing install?',
      'Download & Install FFmpeg',
      'Locate Binary...',
      'Cancel'
    );

    if (choice === 'Download & Install FFmpeg') {
      await this.downloadAndInstallBinaries();
      return this.findExistingBinaries();
    }
    if (choice === 'Locate Binary...') {
      return this.promptLocateBinaries();
    }
    return null;
  }

  private async promptLocateBinaries(): Promise<ResolvedFfmpegBinaries | null> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      title: 'Select ffmpeg executable',
      filters: process.platform === 'win32' ? { Executable: ['exe'] } : undefined,
    });
    if (!picked?.[0]) return null;

    const ffmpegBin = picked[0].fsPath;
    const siblingProbe = path.join(path.dirname(ffmpegBin), this.exeName('ffprobe'));
    let ffprobeBin = (await this.binaryWorks(siblingProbe)) ? siblingProbe : 'ffprobe';
    if (!(await this.binaryWorks(ffprobeBin))) {
      const pickedProbe = await vscode.window.showOpenDialog({
        canSelectMany: false,
        title: 'Select ffprobe executable',
        filters: process.platform === 'win32' ? { Executable: ['exe'] } : undefined,
      });
      if (!pickedProbe?.[0]) return null;
      ffprobeBin = pickedProbe[0].fsPath;
    }

    if (!(await this.binaryWorks(ffmpegBin)) || !(await this.binaryWorks(ffprobeBin))) {
      vscode.window.showErrorMessage('Selected binaries could not be executed with -version.');
      return null;
    }

    await this.context.globalState.update(CUSTOM_FFMPEG_KEY, ffmpegBin);
    await this.context.globalState.update(CUSTOM_FFPROBE_KEY, ffprobeBin);
    return { ffmpeg: ffmpegBin, ffprobe: ffprobeBin, source: 'custom' };
  }

  private async downloadAndInstallBinaries(): Promise<void> {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Subtitle Studio: Downloading FFmpeg & FFprobe',
        cancellable: true,
      },
      async (progress, token) => {
        const tmpDir = path.join(this.binDir, \`tmp-\${Date.now()}\`);
        fs.mkdirSync(tmpDir, { recursive: true });
        try {
          if (process.platform === 'darwin') {
            progress.report({ message: 'Downloading macOS FFmpeg archive...', increment: 10 });
            const ffmpegZip = path.join(tmpDir, 'ffmpeg.zip');
            await this.downloadFile('https://evermeet.cx/ffmpeg/getrelease/zip', ffmpegZip, token, (pct) => {
              progress.report({ message: \`Downloading ffmpeg (\${pct}%)...\`, increment: 0 });
            });
            await this.extractArchive(ffmpegZip, this.binDir);

            progress.report({ message: 'Downloading macOS FFprobe archive...', increment: 40 });
            const ffprobeZip = path.join(tmpDir, 'ffprobe.zip');
            await this.downloadFile('https://evermeet.cx/ffmpeg/getrelease/ffprobe/zip', ffprobeZip, token, (pct) => {
              progress.report({ message: \`Downloading ffprobe (\${pct}%)...\`, increment: 0 });
            });
            await this.extractArchive(ffprobeZip, this.binDir);

            fs.chmodSync(path.join(this.binDir, 'ffmpeg'), 0o755);
            fs.chmodSync(path.join(this.binDir, 'ffprobe'), 0o755);
          } else {
            const isWin = process.platform === 'win32';
            const archTag = process.arch === 'arm64' ? 'linuxarm64' : 'linux64';
            const url = isWin
              ? 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'
              : \`https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-\${archTag}-gpl.tar.xz\`;
            const archivePath = path.join(tmpDir, isWin ? 'ffmpeg.zip' : 'ffmpeg.tar.xz');

            progress.report({ message: 'Connecting to FFmpeg release server...', increment: 5 });
            await this.downloadFile(url, archivePath, token, (pct) => {
              progress.report({ message: \`Downloading FFmpeg bundle (\${pct}%)...\`, increment: 0 });
            });

            if (token.isCancellationRequested) return;
            progress.report({ message: 'Extracting ffmpeg & ffprobe binaries...', increment: 70 });
            await this.extractArchive(archivePath, tmpDir);

            const ffmpegSrc = this.findFileRecursive(tmpDir, this.exeName('ffmpeg'));
            const ffprobeSrc = this.findFileRecursive(tmpDir, this.exeName('ffprobe'));
            if (!ffmpegSrc || !ffprobeSrc) {
              throw new Error('Downloaded archive did not contain ffmpeg and ffprobe binaries.');
            }

            const ffmpegDest = path.join(this.binDir, this.exeName('ffmpeg'));
            const ffprobeDest = path.join(this.binDir, this.exeName('ffprobe'));
            fs.copyFileSync(ffmpegSrc, ffmpegDest);
            fs.copyFileSync(ffprobeSrc, ffprobeDest);
            if (!isWin) {
              fs.chmodSync(ffmpegDest, 0o755);
              fs.chmodSync(ffprobeDest, 0o755);
            }
          }
          progress.report({ message: 'FFmpeg & FFprobe ready.', increment: 100 });
        } finally {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        }
      }
    );
  }

  private downloadFile(
    url: string,
    destPath: string,
    token: vscode.CancellationToken,
    onPercent: (pct: number) => void,
    redirectsLeft = 6
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (token.isCancellationRequested) {
        reject(new Error('Download cancelled by user.'));
        return;
      }
      const req = https.get(url, { headers: { 'User-Agent': 'vscode-ass-karaoke-studio' } }, (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          this.downloadFile(nextUrl, destPath, token, onPercent, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(\`HTTP \${status} while downloading FFmpeg.\`));
          return;
        }

        const total = Number(res.headers['content-length'] || 0);
        let received = 0;
        let lastPct = -1;
        const out = fs.createWriteStream(destPath);
        const cancelSub = token.onCancellationRequested(() => {
          req.destroy();
          out.close();
          reject(new Error('Download cancelled by user.'));
        });

        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (total > 0) {
            const pct = Math.min(100, Math.round((received / total) * 100));
            if (pct !== lastPct && pct % 5 === 0) {
              lastPct = pct;
              onPercent(pct);
            }
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          cancelSub.dispose();
          out.close(() => resolve());
        });
        out.on('error', (err) => {
          cancelSub.dispose();
          reject(err);
        });
      });
      req.on('error', reject);
    });
  }

  private async extractArchive(archivePath: string, destDir: string): Promise<void> {
    if (process.platform === 'darwin') {
      try {
        await this.execProcess('ditto', ['-xk', archivePath, destDir]);
      } catch {
        await this.execProcess('unzip', ['-o', archivePath, '-d', destDir]);
      }
      return;
    }
    if (process.platform === 'win32') {
      try {
        await this.execProcess('tar', ['-xf', archivePath, '-C', destDir]);
      } catch {
        await this.execProcess('powershell', [
          '-NoProfile',
          '-Command',
          \`Expand-Archive -Path '\${archivePath.replace(/'/g, "''")}' -DestinationPath '\${destDir.replace(/'/g, "''")}' -Force\`,
        ]);
      }
      return;
    }
    await this.execProcess('tar', ['-xJf', archivePath, '-C', destDir]);
  }

  private findFileRecursive(rootDir: string, targetName: string): string | null {
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(rootDir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) {
        return fullPath;
      }
      if (entry.isDirectory()) {
        const nested = this.findFileRecursive(fullPath, targetName);
        if (nested) return nested;
      }
    }
    return null;
  }

  private buildCacheKey(filePath: string, mode: 'copy' | 'transcode'): string {
    const resolved = path.resolve(filePath);
    const stat = fs.statSync(resolved);
    return crypto
      .createHash('sha256')
      .update(\`\${resolved}:\${stat.size}:\${stat.mtimeMs}:\${mode}\`)
      .digest('hex')
      .slice(0, 16);
  }

  public async prepareMediaForWebview(
    filePath: string,
    mode: 'copy' | 'transcode' = 'copy'
  ): Promise<MediaInspection | null> {
    const logs: FfmpegLogEntry[] = [];
    this.lastLogs = logs;
    const bins = await this.ensureBinaries(true);
    if (!bins) {
      this.pushLog(logs, 'binaries', 'FFmpeg/FFprobe binaries not available or cancelled.', undefined, 'warn');
      return null;
    }

    const { ffmpeg, ffprobe } = bins;
    this.pushLog(logs, 'binaries', \`Resolved FFmpeg (\${bins.source}): \${ffmpeg} | FFprobe: \${ffprobe}\`);
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: \`Subtitle Studio: Preparing \${path.basename(filePath)}\`,
        cancellable: true,
      },
      async (progress, token) => {
        if (token.isCancellationRequested) {
          throw new FfmpegCancelledError();
        }
        progress.report({ message: 'Probing media streams with ffprobe...' });
        const probeArgs = [
          '-v', 'error',
          '-print_format', 'json',
          '-show_format',
          '-show_streams',
          filePath,
        ];
        const probeCmd = this.formatCli(ffprobe, probeArgs);
        this.pushLog(logs, 'ffprobe', \`Probing \${path.basename(filePath)}\`, probeCmd);
        let probeJson = '';
        try {
          probeJson = await this.execProcess(ffprobe, probeArgs, token);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.pushLog(logs, 'ffprobe', \`Failed: \${msg}\`, probeCmd, 'error');
          throw err;
        }

        let metadata: {
          format?: { duration?: string; format_name?: string };
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            pix_fmt?: string;
            width?: number;
            height?: number;
            avg_frame_rate?: string;
            r_frame_rate?: string;
          }>;
        };
        try {
          metadata = JSON.parse(probeJson);
        } catch {
          this.pushLog(logs, 'ffprobe', 'FFprobe returned malformed stream metadata.', probeCmd, 'error');
          throw new Error('FFprobe returned malformed stream metadata.');
        }

        const streams = metadata.streams ?? [];
        const durationSec = Number(metadata.format?.duration || 0);
        const videoStream = streams.find((s) => s.codec_type === 'video');
        const audioStream = streams.find((s) => s.codec_type === 'audio');
        const detectedFps = this.parseFrameRate(videoStream?.avg_frame_rate || videoStream?.r_frame_rate);
        this.pushLog(
          logs,
          'ffprobe',
          \`Duration \${durationSec.toFixed(2)}s | Video: \${videoStream?.codec_name ?? 'none'} (\${videoStream?.pix_fmt ?? 'n/a'}) @ \${detectedFps}fps | Audio: \${audioStream?.codec_name ?? 'none'}\`
        );

        const ext = path.extname(filePath).toLowerCase();
        const needsRemux = mode === 'transcode' || ext === '.mkv' || ext === '.avi' || ext === '.ts';
        const videoCodec = videoStream?.codec_name ?? 'none';
        const pixFmt = videoStream?.pix_fmt ?? 'n/a';
        const audioCodec = audioStream?.codec_name ?? 'none';
        const codecSummary = \`Streams: \${videoCodec} (\${pixFmt}) / \${audioCodec}\`;
        let playablePath = filePath;

        if (needsRemux) {
          const hash = this.buildCacheKey(filePath, mode);
          const targetFile = path.join(this.cacheDir, \`\${hash}-\${mode}.mp4\`);
          const tmpFile = path.join(this.cacheDir, \`\${hash}-\${mode}.tmp.mp4\`);

          const hasValidCache = fs.existsSync(targetFile) && fs.statSync(targetFile).size > 0;
          if (hasValidCache) {
            this.pushLog(logs, 'remux', \`Using cached \${mode} MP4 artifact: \${targetFile}\`);
          } else {
            progress.report({
              message:
                mode === 'transcode'
                  ? 'Transcoding compatibility H.264 / AAC proxy...'
                  : 'Remuxing MKV container via untouched stream copy...',
            });
            const args: string[] = [
              '-y', '-nostats', '-loglevel', 'error',
              '-i', filePath,
              '-map', '0:v:0?',
              '-map', '0:a:0?',
              '-sn', '-dn',
            ];

            if (mode === 'copy') {
              if (videoStream) {
                args.push('-c:v', 'copy');
              } else {
                args.push('-vn');
              }
              if (audioStream) {
                args.push('-c:a', 'copy');
              } else {
                args.push('-an');
              }
              args.push('-movflags', '+faststart');
            } else {
              if (videoStream) {
                args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
              } else {
                args.push('-vn');
              }
              if (audioStream) {
                args.push('-c:a', 'aac', '-ac', '2', '-b:a', '192k');
              } else {
                args.push('-an');
              }
              args.push('-movflags', '+faststart');
            }

            args.push(tmpFile);
            const remuxCmd = this.formatCli(ffmpeg, args);
            this.pushLog(logs, 'remux', \`Preparing MP4 (\${mode})\`, remuxCmd);
            try {
              await this.execProcess(ffmpeg, args, token);
              if (!fs.existsSync(tmpFile) || fs.statSync(tmpFile).size === 0) {
                throw new Error('FFmpeg produced an empty output container.');
              }
              fs.renameSync(tmpFile, targetFile);
              this.pushLog(logs, 'remux', \`Output ready (\${fs.statSync(targetFile).size} bytes)\`);
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              this.pushLog(logs, 'remux', \`Failed: \${msg}\`, remuxCmd, 'error');
              try {
                if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
              } catch {
                // ignore cleanup failure
              }
              if (mode === 'copy') {
                throw new FfmpegMuxFallbackError(msg, codecSummary);
              }
              throw err;
            }
          }
          playablePath = targetFile;
        }

        progress.report({ message: 'Extracting 8 kHz mono PCM waveform...' });
        const pcmArgs = [
          '-nostats',
          '-loglevel', 'error',
          '-i', filePath,
          '-map', '0:a:0?',
          '-vn', '-sn', '-dn',
          '-ac', '1',
          '-ar', '8000',
          '-f', 's16le',
          'pipe:1',
        ];
        const pcmCmd = this.formatCli(ffmpeg, pcmArgs);
        this.pushLog(logs, 'waveform', audioStream ? 'Extracting 8 kHz mono PCM waveform' : 'No audio stream detected; zeroing waveform', audioStream ? pcmCmd : undefined);
        let waveformPeaks: number[] = [];
        try {
          waveformPeaks = await this.extractPcmPeaks(
            ffmpeg,
            filePath,
            Boolean(audioStream),
            600,
            token
          );
          this.pushLog(logs, 'waveform', \`Extracted \${waveformPeaks.length} waveform buckets\`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.pushLog(logs, 'waveform', \`Failed: \${msg}\`, pcmCmd, 'error');
          throw err;
        }

        return {
          durationSec,
          width: Number(videoStream?.width || ${cfg.defaultRes.split('x')[0]}),
          height: Number(videoStream?.height || ${cfg.defaultRes.split('x')[1]}),
          fps: detectedFps,
          videoCodec,
          pixFmt,
          audioCodec,
          mode,
          playableUri: playablePath,
          waveformPeaks,
          logs,
        };
      }
    );
  }

  private async extractPcmPeaks(
    ffmpeg: string,
    filePath: string,
    hasAudio: boolean,
    bucketCount: number,
    token?: vscode.CancellationToken
  ): Promise<number[]> {
    if (!hasAudio) {
      return new Array<number>(bucketCount).fill(0);
    }
    return new Promise((resolve, reject) => {
      if (token?.isCancellationRequested) {
        reject(new FfmpegCancelledError('Waveform extraction cancelled by user.'));
        return;
      }

      const proc = cp.spawn(ffmpeg, [
        '-nostats',
        '-loglevel', 'error',
        '-i', filePath,
        '-map', '0:a:0?',
        '-vn', '-sn', '-dn',
        '-ac', '1',
        '-ar', '8000',
        '-f', 's16le',
        'pipe:1',
      ]);
      const chunks: Buffer[] = [];
      const errChunks: Buffer[] = [];
      let cancelled = false;
      const cancelSub = token?.onCancellationRequested(() => {
        cancelled = true;
        proc.kill('SIGTERM');
      });

      proc.stdout.on('data', (d: Buffer) => chunks.push(d));
      proc.stderr.on('data', (d: Buffer) => errChunks.push(d));
      proc.on('error', (err) => {
        cancelSub?.dispose();
        reject(err);
      });
      proc.on('close', (code) => {
        cancelSub?.dispose();
        if (cancelled) {
          reject(new FfmpegCancelledError('Waveform extraction cancelled by user.'));
          return;
        }
        const msg = Buffer.concat(errChunks).toString('utf8').trim();
        if (code !== 0) {
          reject(new Error(msg || \`FFmpeg PCM extraction exited with code \${code}\`));
          return;
        }
        const pcm = Buffer.concat(chunks);
        const samples = Math.floor(pcm.length / 2);
        if (samples === 0) {
          resolve(new Array<number>(bucketCount).fill(0));
          return;
        }
        const step = Math.max(1, Math.floor(samples / bucketCount));
        const peaks: number[] = [];
        for (let i = 0; i < samples; i += step) {
          let maxVal = 0;
          for (let j = 0; j < step && i + j < samples; j++) {
            const val = Math.abs(pcm.readInt16LE((i + j) * 2)) / 32768;
            if (val > maxVal) maxVal = val;
          }
          peaks.push(Number(maxVal.toFixed(3)));
        }
        resolve(peaks);
      });
    });
  }

  private execProcess(
    cmd: string,
    args: string[],
    token?: vscode.CancellationToken
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (token?.isCancellationRequested) {
        reject(new FfmpegCancelledError());
        return;
      }
      const proc = cp.spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const outChunks: Buffer[] = [];
      const errChunks: Buffer[] = [];
      let totalOut = 0;
      const maxOutBytes = 1024 * 1024 * 16;
      let cancelled = false;
      const cancelSub = token?.onCancellationRequested(() => {
        cancelled = true;
        proc.kill('SIGTERM');
      });

      proc.stdout.on('data', (d: Buffer) => {
        totalOut += d.length;
        if (totalOut <= maxOutBytes) outChunks.push(d);
      });
      proc.stderr.on('data', (d: Buffer) => errChunks.push(d));
      proc.on('error', (err) => {
        cancelSub?.dispose();
        reject(err);
      });
      proc.on('close', (code) => {
        cancelSub?.dispose();
        if (cancelled) {
          reject(new FfmpegCancelledError());
          return;
        }
        const stderr = Buffer.concat(errChunks).toString('utf8').trim();
        if (code !== 0) {
          reject(new Error(stderr || \`\${path.basename(cmd)} exited with code \${code}\`));
          return;
        }
        resolve(Buffer.concat(outChunks).toString('utf8'));
      });
    });
  }
}
`;

  const editorProviderTs = `import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FfmpegCancelledError, FfmpegMediaService, FfmpegMuxFallbackError } from './ffmpegService';
import { EditorContextStore, detectSubtitleFormat } from './editorContextStore';

const PRESET_LIBRARY_KEY = 'assStudio.presetStyles';
const DEFAULT_PRESET_STYLES = [
  'Style: BroadcastKaraoke,Plus Jakarta Sans,64,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,1,2,48,48,72,1',
  'Style: TopCreditsMono,JetBrains Mono,34,&H00E4E4E7,&H003F3F46,&H0009090B,&H8009090B,0,0,0,0,100,100,1.5,0,1,2,0,8,48,48,40,1',
  'Style: DialogueClean,Public Sans,52,&H00FAFAFA,&H0071717A,&H0009090B,&H99000000,0,0,0,0,100,100,0,0,1,2.5,1.5,2,60,60,54,1',
];

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanStyleText(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[,\\r\\n]+/g, ' ').trim();
  return cleaned || fallback;
}

function cleanAssColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const upper = val.trim().toUpperCase();
  if (/^&H[0-9A-F]{6,8}&?$/.test(upper)) {
    const hex = upper.replace(/^&H/, '').replace(/&$/, '').padStart(8, '0').slice(-8);
    return \`&H\${hex}\`;
  }
  return fallback;
}

function normalizeStyleEntry(input: unknown): string | null {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const body = trimmed.replace(/^Style:\\s*/i, '');
    const p = body.split(',').map((s) => s.trim());
    if (!p[0]) return null;
    return 'Style: ' + [
      cleanStyleText(p[0], 'Default'),
      cleanStyleText(p[1], 'Plus Jakarta Sans'),
      clampNum(p[2], 48, 6, 300),
      cleanAssColor(p[3], '&H00FAFAFA'),
      cleanAssColor(p[4], '&H0052525B'),
      cleanAssColor(p[5], '&H0009090B'),
      cleanAssColor(p[6], '&H8009090B'),
      p[7] === '-1' || p[7] === '1' ? -1 : 0,
      p[8] === '-1' || p[8] === '1' ? -1 : 0,
      p[9] === '-1' || p[9] === '1' ? -1 : 0,
      p[10] === '-1' || p[10] === '1' ? -1 : 0,
      clampNum(p[11], 100, 1, 1000),
      clampNum(p[12], 100, 1, 1000),
      clampNum(p[13], 0, -50, 200),
      clampNum(p[14], 0, -360, 360),
      Math.round(clampNum(p[15], 1, 1, 3)) === 3 ? 3 : 1,
      clampNum(p[16], 2, 0, 50),
      clampNum(p[17], 0, 0, 50),
      Math.round(clampNum(p[18], 2, 1, 9)),
      Math.round(clampNum(p[19], 20, 0, 2000)),
      Math.round(clampNum(p[20], 20, 0, 2000)),
      Math.round(clampNum(p[21], 24, 0, 2000)),
      Math.round(clampNum(p[22], 1, 0, 255)),
    ].join(',');
  }
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const s = input as Record<string, unknown>;
    if (typeof s.name !== 'string' || !s.name.trim()) return null;
    return 'Style: ' + [
      cleanStyleText(s.name, 'Default'),
      cleanStyleText(s.fontname, 'Plus Jakarta Sans'),
      clampNum(s.fontsize, 48, 6, 300),
      cleanAssColor(s.primaryColour, '&H00FAFAFA'),
      cleanAssColor(s.secondaryColour, '&H0052525B'),
      cleanAssColor(s.outlineColour, '&H0009090B'),
      cleanAssColor(s.backColour, '&H8009090B'),
      s.bold ? -1 : 0,
      s.italic ? -1 : 0,
      s.underline ? -1 : 0,
      s.strikeOut ? -1 : 0,
      clampNum(s.scaleX, 100, 1, 1000),
      clampNum(s.scaleY, 100, 1, 1000),
      clampNum(s.spacing, 0, -50, 200),
      clampNum(s.angle, 0, -360, 360),
      Math.round(clampNum(s.borderStyle, 1, 1, 3)) === 3 ? 3 : 1,
      clampNum(s.outline, 2, 0, 50),
      clampNum(s.shadow, 0, 0, 50),
      Math.round(clampNum(s.alignment, 2, 1, 9)),
      Math.round(clampNum(s.marginL, 20, 0, 2000)),
      Math.round(clampNum(s.marginR, 20, 0, 2000)),
      Math.round(clampNum(s.marginV, 24, 0, 2000)),
      Math.round(clampNum(s.encoding, 1, 0, 255)),
    ].join(',');
  }
  return null;
}

function normalizeStyleList(raw: unknown, fallbackToDefaults = false): string[] {
  if (!Array.isArray(raw)) {
    return fallbackToDefaults ? [...DEFAULT_PRESET_STYLES] : [];
  }
  const normalized = raw
    .map(normalizeStyleEntry)
    .filter((entry): entry is string => entry !== null);
  if (normalized.length === 0 && fallbackToDefaults) {
    return [...DEFAULT_PRESET_STYLES];
  }
  return normalized;
}

export class SubtitleCustomEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly mediaService: FfmpegMediaService,
    private readonly contextStore: EditorContextStore
  ) {}

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'webview'),
        vscode.Uri.joinPath(this.context.globalStorageUri, 'media-cache'),
        ...(vscode.workspace.workspaceFolders?.map((f) => f.uri) ?? []),
      ],
    };

    const format = detectSubtitleFormat(document.fileName);
    this.contextStore.setActiveDocument(document, format);
    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

    const syncDocumentToWebview = () => {
      webviewPanel.webview.postMessage({
        type: 'syncSubtitleDocument',
        format,
        content: document.getText(),
      });
    };

    const syncLibraryToWebview = () => {
      const stored = this.context.globalState.get<unknown>(
        PRESET_LIBRARY_KEY,
        DEFAULT_PRESET_STYLES
      );
      const library = normalizeStyleList(stored, true);
      webviewPanel.webview.postMessage({
        type: 'styleLibraryLoaded',
        styles: library,
      });
    };

    const viewStateSub = webviewPanel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) {
        this.contextStore.setActiveDocument(document, format);
      }
    });

    const docSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) {
        syncDocumentToWebview();
      }
    });

    let lastMediaPath: string | null = null;

    const loadMediaIntoWebview = async (
      filePath: string,
      mode: 'copy' | 'transcode',
      useWebCodecs = false
    ) => {
      const mediaDirUri = vscode.Uri.file(path.dirname(filePath));
      const existingRoots = webviewPanel.webview.options.localResourceRoots ?? [];
      if (!existingRoots.some((r) => r.fsPath.toLowerCase() === mediaDirUri.fsPath.toLowerCase())) {
        webviewPanel.webview.options = {
          ...webviewPanel.webview.options,
          localResourceRoots: [...existingRoots, mediaDirUri],
        };
      }
      if (useWebCodecs) {
        const streamUri = await this.mediaService.getStreamUri(filePath);
        webviewPanel.webview.postMessage({
          type: 'mediaLoaded',
          mediaUri: streamUri,
          fileName: path.basename(filePath),
          durationSec: 0,
          fps: 24,
          videoCodec: 'unknown',
          pixFmt: 'n/a',
          audioCodec: 'unknown',
          mode: 'webcodecs',
          decoder: 'webcodecs',
        });
        return;
      }
      const info = await this.mediaService.prepareMediaForWebview(filePath, mode);
      if (!info) {
        webviewPanel.webview.postMessage({
          type: 'ffmpegLogs',
          entries: this.mediaService.getLastLogs(),
        });
        return;
      }
      const streamUri = await this.mediaService.getStreamUri(info.playableUri);
      webviewPanel.webview.postMessage({
        type: 'ffmpegLogs',
        entries: info.logs,
      });
      webviewPanel.webview.postMessage({
        type: 'mediaLoaded',
        mediaUri: streamUri,
        fileName: path.basename(filePath),
        waveformPeaks: info.waveformPeaks,
        durationSec: info.durationSec,
        fps: info.fps,
        videoCodec: info.videoCodec,
        pixFmt: info.pixFmt,
        audioCodec: info.audioCodec,
        mode: info.mode,
      });
    };

    webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      if (msg.type === 'ready') {
        syncDocumentToWebview();
        syncLibraryToWebview();
      } else if (msg.type === 'stateChanged') {
        this.contextStore.updateWebviewState(document.uri.toString(), {
          playheadMs: Number(msg.playheadMs ?? 0),
          durationMs: Number(msg.durationMs ?? 0),
          selectedLineNumber: msg.selectedLineNumber ?? null,
          selectedStartMs: msg.selectedStartMs ?? null,
          selectedEndMs: msg.selectedEndMs ?? null,
        });
      } else if (msg.type === 'saveStyleLibrary' && Array.isArray(msg.styles)) {
        const sanitized = normalizeStyleList(msg.styles, false);
        await this.context.globalState.update(PRESET_LIBRARY_KEY, sanitized);
      } else if (msg.type === 'exportStyleLibrary') {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file('ass-preset-styles.json'),
          filters: { JSON: ['json'] },
        });
        if (uri) {
          try {
            const stored = this.context.globalState.get<unknown>(
              PRESET_LIBRARY_KEY,
              DEFAULT_PRESET_STYLES
            );
            const library = normalizeStyleList(stored, true);
            fs.writeFileSync(uri.fsPath, JSON.stringify(library, null, 2), 'utf8');
          } catch (err) {
            vscode.window.showErrorMessage(
              \`Could not export style library: \${err instanceof Error ? err.message : String(err)}\`
            );
          }
        }
      } else if (msg.type === 'importStyleLibrary') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { JSON: ['json'] },
        });
        if (picked?.[0]) {
          try {
            const rawJson = fs.readFileSync(picked[0].fsPath, 'utf8');
            const parsed = JSON.parse(rawJson);
            if (!Array.isArray(parsed)) {
              vscode.window.showErrorMessage(
                'Invalid style library file: expected a JSON array of ASS style entries.'
              );
              return;
            }
            const validStyles = normalizeStyleList(parsed, false);
            if (validStyles.length === 0) {
              vscode.window.showErrorMessage(
                'No valid ASS styles found in the selected JSON file.'
              );
              return;
            }
            webviewPanel.webview.postMessage({
              type: 'mergeImportedStyles',
              styles: validStyles,
            });
            vscode.window.showInformationMessage(
              \`Imported \${validStyles.length} style(s) into Preset Style Library.\`
            );
          } catch (err) {
            vscode.window.showErrorMessage(
              \`Could not import style library JSON: \${err instanceof Error ? err.message : String(err)}\`
            );
          }
        }
      } else if (msg.type === 'openRawSplit') {
        await vscode.commands.executeCommand('assStudio.openRawSplit');
      } else if (msg.type === 'askCopilot') {
        await vscode.commands.executeCommand('assStudio.sendToCopilotChat');
      } else if (msg.type === 'openSubtitleFile') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { Subtitles: ['ass', 'ssa', 'srt', 'vtt'] },
        });
        if (picked?.[0]) {
          await vscode.commands.executeCommand('vscode.openWith', picked[0], 'assStudio.editor');
        }
      } else if (msg.type === 'saveSubtitleFile') {
        try {
          if (typeof msg.content === 'string' && msg.content !== document.getText()) {
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
              document.positionAt(0),
              document.positionAt(document.getText().length)
            );
            edit.replace(document.uri, fullRange, msg.content);
            await vscode.workspace.applyEdit(edit);
          }
          const saved = await document.save();
          if (saved) {
            vscode.window.showInformationMessage(\`Saved \${path.basename(document.fileName)}\`);
          }
        } catch (err) {
          vscode.window.showErrorMessage(
            \`Could not save subtitle file: \${err instanceof Error ? err.message : String(err)}\`
          );
        }
      } else if (msg.type === 'updateSubtitleContent' && typeof msg.content === 'string') {
        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(document.getText().length)
        );
        edit.replace(document.uri, fullRange, msg.content);
        await vscode.workspace.applyEdit(edit);
      } else if (msg.type === 'openMediaDialog') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { Media: ['mkv', 'mp4', 'webm', 'avi', 'ts', 'mov', 'flac', 'mp3', 'wav', 'aac', 'opus'] },
        });
        if (picked?.[0]) {
          lastMediaPath = picked[0].fsPath;
          try {
            const useWebCodecs =
              path.extname(lastMediaPath).toLowerCase() === '.mkv' &&
              vscode.workspace.getConfiguration('assStudio').get('mkvPlayback', DEFAULT_MKV_PLAYBACK) ===
                'webcodecs';
            await loadMediaIntoWebview(lastMediaPath, 'copy', useWebCodecs);
          } catch (err) {
            webviewPanel.webview.postMessage({
              type: 'ffmpegLogs',
              entries: this.mediaService.getLastLogs(),
            });
            if (err instanceof FfmpegCancelledError) {
              vscode.window.showInformationMessage('Media preparation cancelled.');
            } else if (err instanceof FfmpegMuxFallbackError) {
              webviewPanel.webview.postMessage({
                type: 'mediaError',
                title: 'Untouched stream copy could not mux into MP4',
                detail: \`\${err.codecSummary}. \${err.message}\`,
                canFallback: true,
              });
            } else {
              const msgText = err instanceof Error ? err.message : String(err);
              webviewPanel.webview.postMessage({
                type: 'mediaError',
                title: 'Media preparation failed',
                detail: msgText,
                canFallback: Boolean(lastMediaPath),
              });
              vscode.window.showErrorMessage(\`Could not load media: \${msgText}\`);
            }
          }
        }
      } else if (msg.type === 'requestTranscodeFallback' && lastMediaPath) {
        try {
          await loadMediaIntoWebview(lastMediaPath, 'transcode');
        } catch (err) {
          webviewPanel.webview.postMessage({
            type: 'ffmpegLogs',
            entries: this.mediaService.getLastLogs(),
          });
          if (err instanceof FfmpegCancelledError) {
            webviewPanel.webview.postMessage({
              type: 'mediaError',
              title: 'Transcode fallback cancelled',
              detail: 'Click Transcode Fallback to retry H.264 / AAC conversion.',
              canFallback: true,
            });
          } else {
            const msgText = err instanceof Error ? err.message : String(err);
            webviewPanel.webview.postMessage({
              type: 'mediaError',
              title: 'Transcode fallback failed',
              detail: msgText,
              canFallback: false,
            });
            vscode.window.showErrorMessage(\`Compatibility transcode failed: \${msgText}\`);
          }
        }
      }
    });

    webviewPanel.onDidDispose(() => {
      docSub.dispose();
      viewStateSub.dispose();
    });
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const htmlPath = path.join(this.context.extensionUri.fsPath, 'webview', 'index.html');
    const rawHtml = fs.readFileSync(htmlPath, 'utf8');
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'styles.css')
    );
    const modalsUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'modals.js')
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'main.js')
    );
    const videoDecoderUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'videoDecoder.js')
    );
    const jassubUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'jassub', 'jassub.js')
    );
    const jassubBaseUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'jassub')
    );
    const jassubFontUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'jassub', 'default.woff2')
    );
    const jassubBaseStr = jassubBaseUri.toString().endsWith('/')
      ? jassubBaseUri.toString()
      : jassubBaseUri.toString() + '/';
    return rawHtml
      .replace('{{STYLE_URI}}', styleUri.toString())
      .replace('{{JASSUB_URI}}', jassubUri.toString())
      .replace('{{JASSUB_BASE_URI}}', jassubBaseStr)
      .replace('{{JASSUB_FONT_URI}}', jassubFontUri.toString())
      .replaceAll('{{CSP_SOURCE}}', webview.cspSource)
      .replace('{{MODALS_URI}}', modalsUri.toString())
      .replace('{{VIDEO_DECODER_URI}}', videoDecoderUri.toString())
      .replace('{{SCRIPT_URI}}', scriptUri.toString());
  }
}
`;

  const aiBatchToolTs = `import * as vscode from 'vscode';
import {
  EditorContextStore,
  detectSubtitleFormat,
  formatMsToAssTime,
  parseTimeToMs,
} from './editorContextStore';

interface SubtitleLinePatch {
  lineNumber: number;
  layer?: number;
  start?: string;
  end?: string;
  text?: string;
}

interface ParsedCueSummary {
  lineNumber: number;
  layer: number;
  start: string;
  end: string;
  startMs: number;
  endMs: number;
  text: string;
}

function extractCueSummaries(raw: string, format: 'ass' | 'srt' | 'vtt'): ParsedCueSummary[] {
  const cues: ParsedCueSummary[] = [];
  if (format === 'ass') {
    let idx = 1;
    for (const line of raw.split(/\\r?\\n/)) {
      if (!line.startsWith('Dialogue:')) continue;
      const parts = line.slice(9).trimStart().split(',');
      const start = parts[1] || '0:00:00.00';
      const end = parts[2] || '0:00:02.00';
      cues.push({
        lineNumber: idx++,
        layer: Number(parts[0]) || 0,
        start,
        end,
        startMs: parseTimeToMs(start, 'ass'),
        endMs: parseTimeToMs(end, 'ass'),
        text: parts.slice(9).join(','),
      });
    }
    return cues;
  }

  const blocks = raw.replace(/^WEBVTT[^\\n]*\\n*/i, '').trim().split(/\\n{2,}/);
  let idx = 1;
  for (const block of blocks) {
    const lines = block.split(/\\r?\\n/);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const [startRaw, endPart] = lines[arrowIdx].split('-->').map((s) => s.trim());
    const endRaw = (endPart || '').split(/\\s+/)[0] || '';
    cues.push({
      lineNumber: idx++,
      layer: 0,
      start: startRaw,
      end: endRaw,
      startMs: parseTimeToMs(startRaw, format),
      endMs: parseTimeToMs(endRaw, format),
      text: lines.slice(arrowIdx + 1).join('\\\\N'),
    });
  }
  return cues;
}

function patchAssLines(raw: string, patches: SubtitleLinePatch[]): string {
  const lines = raw.split(/\\r?\\n/);
  let dialogueIndex = 0;
  return lines
    .map((rawLine) => {
      if (!rawLine.startsWith('Dialogue:') && !rawLine.startsWith('Comment:')) {
        return rawLine;
      }
      dialogueIndex++;
      const patch = patches.find((p) => p.lineNumber === dialogueIndex);
      if (!patch) return rawLine;

      const prefix = rawLine.startsWith('Comment:') ? 'Comment:' : 'Dialogue:';
      const parts = rawLine.slice(prefix.length).trimStart().split(',');
      if (patch.layer !== undefined) parts[0] = String(patch.layer);
      if (patch.start !== undefined) parts[1] = patch.start;
      if (patch.end !== undefined) parts[2] = patch.end;
      if (patch.text !== undefined) {
        const head = parts.slice(0, 9);
        return \`\${prefix} \${head.join(',')},\${patch.text}\`;
      }
      return \`\${prefix} \${parts.join(',')}\`;
    })
    .join('\\n');
}

function patchSrtOrVttCues(raw: string, patches: SubtitleLinePatch[], isVtt: boolean): string {
  const blocks = raw.replace(/\\r\\n/g, '\\n').trim().split(/\\n{2,}/);
  let cueIndex = 0;
  const updated = blocks.map((block) => {
    const lines = block.split('\\n');
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) return block;
    cueIndex++;
    const patch = patches.find((p) => p.lineNumber === cueIndex);
    if (!patch) return block;

    const [startRaw, endRaw] = lines[arrowIdx].split('-->').map((s) => s.trim());
    const nextStart = patch.start ? (isVtt ? patch.start.replace(',', '.') : patch.start.replace('.', ',')) : startRaw;
    const nextEnd = patch.end ? (isVtt ? patch.end.replace(',', '.') : patch.end.replace('.', ',')) : endRaw;
    const nextText = patch.text !== undefined ? patch.text.replace(/\\\\N/g, '\\n') : lines.slice(arrowIdx + 1).join('\\n');
    const header = lines.slice(0, arrowIdx);
    return [...header, \`\${nextStart} --> \${nextEnd}\`, nextText].join('\\n');
  });
  return updated.join('\\n\\n');
}

async function applyDocumentReplacement(doc: vscode.TextDocument, nextText: string): Promise<void> {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    doc.uri,
    new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)),
    nextText
  );
  await vscode.workspace.applyEdit(edit);
}

export function registerSubtitleLanguageTools(
  context: vscode.ExtensionContext,
  contextStore: EditorContextStore
): void {
  // 1. Read active video/waveform playhead & selected cue context
  context.subscriptions.push(
    vscode.lm.registerTool('subtitle_get_context', {
      async invoke(options) {
        const { windowLines = 12 } = (options.input || {}) as { windowLines?: number };
        const doc = await contextStore.resolveDocument();
        if (!doc) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart('No active subtitle document is open.'),
          ]);
        }

        const format = detectSubtitleFormat(doc.fileName);
        const cues = extractCueSummaries(doc.getText(), format);
        const state = contextStore.getContext();
        const anchorLine = state?.selectedLineNumber ?? 1;
        const startIdx = Math.max(0, anchorLine - Math.ceil(windowLines / 2));
        const nearbyCues = cues.slice(startIdx, startIdx + windowLines);

        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(
            JSON.stringify(
              {
                uri: doc.uri.toString(),
                format,
                playheadMs: state?.playheadMs ?? 0,
                playheadAssTime: formatMsToAssTime(state?.playheadMs ?? 0),
                selectedLineNumber: state?.selectedLineNumber ?? null,
                totalCues: cues.length,
                nearbyCues,
              },
              null,
              2
            )
          ),
        ]);
      },
    })
  );

  // 2. Batch edit ASS / SRT / VTT lines
  context.subscriptions.push(
    vscode.lm.registerTool('subtitle_batch_edit', {
      prepareInvocation(options) {
        const { patches } = options.input as { patches: SubtitleLinePatch[] };
        return {
          invocationMessage: \`Apply \${patches.length} subtitle line patch(es)?\`,
        };
      },
      async invoke(options) {
        const { uri, patches } = options.input as { uri?: string; patches: SubtitleLinePatch[] };
        const doc = await contextStore.resolveDocument(uri);
        if (!doc) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart('Could not locate target subtitle document.'),
          ]);
        }
        const format = detectSubtitleFormat(doc.fileName);
        const raw = doc.getText();
        const nextText =
          format === 'vtt'
            ? patchSrtOrVttCues(raw, patches, true)
            : format === 'srt'
            ? patchSrtOrVttCues(raw, patches, false)
            : patchAssLines(raw, patches);

        await applyDocumentReplacement(doc, nextText);
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(\`Applied \${patches.length} structured subtitle patches.\`),
        ]);
      },
    })
  );

  // 3. Synchronize ASS karaoke \\k / \\kf / \\ko tags to exact centisecond duration
  ${
    cfg.aiIntegration === 'vscode-lm-and-mcp'
      ? `context.subscriptions.push(
    vscode.lm.registerTool('ass_karaoke_sync', {
      prepareInvocation(options) {
        const { lineNumber, mode = 'kf' } = (options.input || {}) as {
          lineNumber?: number;
          mode?: string;
        };
        const target = lineNumber ?? contextStore.getContext()?.selectedLineNumber ?? 1;
        return {
          invocationMessage: \`Synchronize \\\\\${mode} karaoke tags on line \${target}?\`,
        };
      },
      async invoke(options) {
        const {
          uri,
          lineNumber,
          mode = 'kf',
          syllables,
        } = (options.input || {}) as {
          uri?: string;
          lineNumber?: number;
          mode?: 'k' | 'kf' | 'ko';
          syllables?: Array<{ text: string; cs?: number }>;
        };

        const doc = await contextStore.resolveDocument(uri);
        if (!doc) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart('No active .ass document found.'),
          ]);
        }

        const targetLine = lineNumber ?? contextStore.getContext()?.selectedLineNumber ?? 1;
        const cues = extractCueSummaries(doc.getText(), 'ass');
        const cue = cues.find((c) => c.lineNumber === targetLine);
        if (!cue) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(\`Dialogue line \${targetLine} not found.\`),
          ]);
        }

        const cueDurationMs = cue.endMs - cue.startMs;
        if (!Number.isFinite(cueDurationMs) || cueDurationMs <= 0) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(
              \`Dialogue line \${targetLine} has invalid or zero duration (\${cue.start} -> \${cue.end}).\`
            ),
          ]);
        }

        const safeMode: 'k' | 'kf' | 'ko' =
          mode === 'k' || mode === 'ko' || mode === 'kf' ? mode : 'kf';
        const totalCs = Math.max(1, Math.round(cueDurationMs / 10));
        const stripped = cue.text.replace(/\\{[^}]*\\}/g, '').trim();
        const words = syllables?.length
          ? syllables.map((s) => String(s?.text ?? '').trim()).filter(Boolean)
          : stripped.split(/\\s+/).filter(Boolean);

        if (words.length === 0) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart('Selected line contains no words to time.'),
          ]);
        }

        const rawInputs = words.map((_, idx) => {
          const val = syllables?.[idx]?.cs;
          if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
            return Math.min(totalCs, Math.max(1, Math.round(val)));
          }
          return null;
        });
        const specifiedSum = rawInputs.reduce<number>((acc, v) => acc + (v ?? 0), 0);
        const unspecifiedCount = rawInputs.filter((v) => v === null).length;
        const fallbackWeight =
          unspecifiedCount > 0
            ? Math.max(1, Math.round(Math.max(unspecifiedCount, totalCs - specifiedSum) / unspecifiedCount))
            : 1;
        const weights = rawInputs.map((v) => v ?? fallbackWeight);

        let durationsCs: number[];
        if (totalCs < words.length) {
          durationsCs = words.map((_, idx) => (idx < totalCs ? 1 : 0));
        } else {
          const weightSum = weights.reduce((a, b) => a + b, 0) || words.length;
          const remaining = totalCs - words.length;
          const exactExtras = weights.map((w) => (w / weightSum) * remaining);
          const floors = exactExtras.map((x) => Math.floor(x));
          let deficit = remaining - floors.reduce((a, b) => a + b, 0);
          const ranked = exactExtras
            .map((x, idx) => ({ idx, rem: x - floors[idx] }))
            .sort((a, b) => b.rem - a.rem);
          for (let r = 0; r < deficit; r++) {
            floors[ranked[r % ranked.length].idx] += 1;
          }
          durationsCs = floors.map((extra) => 1 + extra);
        }

        const tagged = words
          .map((w, idx) => \`{\\\\\${safeMode}\${durationsCs[idx]}}\${w}\`)
          .join(' ');

        const nextRaw = patchAssLines(doc.getText(), [{ lineNumber: targetLine, text: tagged }]);
        await applyDocumentReplacement(doc, nextRaw);

        const actualSumCs = durationsCs.reduce((a, b) => a + b, 0);
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(
            \`Synchronized line \${targetLine} (\${actualSumCs}cs exact total) with \\\\\${safeMode} tags: \${tagged}\`
          ),
        ]);
      },
    })
  );`
      : `// ass_karaoke_sync disabled under vscode-lm-only configuration`
  }
}
`;

  const tmLanguageJson = JSON.stringify(
    {
      $schema: 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json',
      name: 'SubStation Alpha',
      scopeName: 'source.ass',
      patterns: [
        { name: 'entity.name.section.ass', match: '^\\[(Script Info|V4\\+? Styles|Events|Fonts|Graphics)\\]$' },
        { name: 'comment.line.semicolon.ass', match: '^;.*$' },
        { name: 'keyword.control.ass', match: '^(Dialogue|Comment|Style|Format):' },
        {
          name: 'meta.override.ass',
          begin: '\\{',
          end: '\\}',
          patterns: [
            { name: 'keyword.operator.karaoke.ass', match: '\\\\(?:kf|ko|k|K)\\d+' },
            { name: 'support.function.tag.ass', match: '\\\\[a-zA-Z0-9]+(?:\\([^)]*\\))?' },
          ],
        },
      ],
    },
    null,
    2
  );

  const srtTmLanguageJson = JSON.stringify(
    {
      $schema: 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json',
      name: 'SubRip Subtitle',
      scopeName: 'source.srt',
      patterns: [
        { name: 'constant.numeric.cue-index.srt', match: '^\\d+$' },
        { name: 'keyword.operator.timing.srt', match: '-->' },
        { name: 'constant.numeric.timestamp.srt', match: '\\d{2}:\\d{2}:\\d{2},\\d{3}' },
        { name: 'markup.inline.tag.srt', match: '</?[biu]>' },
      ],
    },
    null,
    2
  );

  const vttTmLanguageJson = JSON.stringify(
    {
      $schema: 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json',
      name: 'WebVTT',
      scopeName: 'source.vtt',
      patterns: [
        { name: 'entity.name.section.vtt', match: '^WEBVTT.*$' },
        { name: 'comment.block.note.vtt', match: '^NOTE\\b.*$' },
        { name: 'keyword.operator.timing.vtt', match: '-->' },
        { name: 'constant.numeric.timestamp.vtt', match: '(?:\\d{2}:)?\\d{2}:\\d{2}\\.\\d{3}' },
        { name: 'markup.inline.tag.vtt', match: '</?[^>]+>' },
      ],
    },
    null,
    2
  );

  const webviewVideoDecoderTs = `import {
  AudioBufferSink,
  EncodedPacketSink,
  Input,
  MATROSKA,
  UrlSource,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny';

export interface WebCodecsPlayerCallbacks {
  onTime: (timeSeconds: number) => void;
  onMetadata: (metadata: {
    durationSeconds: number;
    width: number;
    height: number;
    codec: string;
    audioAvailable: boolean;
  }) => void;
  onWaveformPeaks?: (peaks: number[]) => void;
  onAudioError: (error: Error) => void;
  onError: (error: Error) => void;
  onEnded: () => void;
}

export class MatroskaWebCodecsPlayer {
  private readonly context: CanvasRenderingContext2D;
  private readonly packets: EncodedPacketSink;
  private readonly audioSink: AudioBufferSink | null;
  private readonly durationSeconds: number;
  private readonly width: number;
  private readonly height: number;
  private decoder: VideoDecoder | null = null;
  private frames: VideoFrame[] = [];
  private generation = 0;
  private pumpPromise: Promise<void> | null = null;
  private animationFrame = 0;
  private playing = false;
  private anchorMediaTime = 0;
  private anchorPerformanceTime = 0;
  private audioContext: AudioContext | null = null;
  private audioAnchorContextTime = 0;
  private audioGeneration = 0;
  private audioSources = new Set<AudioBufferSourceNode>();
  private waveformPeaks = new Array<number>(600).fill(0);
  private currentTimeSeconds = 0;
  private pendingSeek: {
    target: number;
    resolve: () => void;
    reject: (error: Error) => void;
  } | null = null;
  private closed = false;

  private constructor(
    private readonly input: Input,
    private readonly track: InputVideoTrack,
    private readonly decoderConfig: VideoDecoderConfig,
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: WebCodecsPlayerCallbacks,
    audioSink: AudioBufferSink | null,
    audioAvailable: boolean,
    durationSeconds: number,
    width: number,
    height: number
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('The browser could not create the video canvas context.');
    this.context = context;
    this.packets = new EncodedPacketSink(track);
    this.audioSink = audioSink;
    this.durationSeconds = durationSeconds;
    this.width = width;
    this.height = height;
    canvas.width = width;
    canvas.height = height;
    callbacks.onMetadata({
      durationSeconds,
      width,
      height,
      codec: decoderConfig.codec,
      audioAvailable,
    });
  }

  public static async open(
    url: string,
    canvas: HTMLCanvasElement,
    callbacks: WebCodecsPlayerCallbacks
  ): Promise<MatroskaWebCodecsPlayer> {
    if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') {
      throw new Error('This VS Code webview does not expose the WebCodecs VideoDecoder API.');
    }

    const input = new Input({ formats: [MATROSKA], source: new UrlSource(url) });
    try {
      if (!(await input.canRead())) {
        throw new Error('Mediabunny could not identify this file as Matroska.');
      }
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('The selected Matroska file has no video track.');
      const audioTrack: InputAudioTrack | null = await input.getPrimaryAudioTrack();
      let audioAvailable = false;
      let audioSink: AudioBufferSink | null = null;
      let audioSetupError: Error | null = null;
      if (audioTrack) {
        try {
          audioAvailable = await audioTrack.canDecode();
          if (audioAvailable) audioSink = new AudioBufferSink(audioTrack);
        } catch (error) {
          audioSetupError =
            error instanceof Error ? error : new Error('Could not initialize audio decoding.');
          audioAvailable = false;
          audioSink = null;
        }
      }
      const config = await track.getDecoderConfig();
      if (!config) throw new Error('Mediabunny could not create a WebCodecs decoder configuration.');
      const support = await VideoDecoder.isConfigSupported(config);
      if (!support.supported) {
        throw new Error(
          'WebCodecs cannot decode this video codec in the current VS Code/Electron runtime (' +
            config.codec +
            '). Choose FFmpeg playback or transcode the media.'
        );
      }

      const durationMetadata = await input.getDurationFromMetadata([track]);
      const duration =
        durationMetadata && durationMetadata > 0
          ? durationMetadata
          : await track.computeDuration();
      const width = await track.getDisplayWidth();
      const height = await track.getDisplayHeight();
      if (!(width > 0) || !(height > 0)) {
        throw new Error('Mediabunny could not determine the video dimensions.');
      }

      const player = new MatroskaWebCodecsPlayer(
        input,
        track,
        support.config ?? config,
        canvas,
        callbacks,
        audioSink,
        audioAvailable,
        duration,
        width,
        height
      );
      if (audioSetupError) callbacks.onAudioError(audioSetupError);
      return player;
    } catch (error) {
      input.dispose();
      throw error;
    }
  }

  public get currentTime(): number {
    if (this.playing) {
      if (this.audioContext && this.audioSink) {
        return Math.max(
          0,
          Math.min(
            this.durationSeconds,
            this.audioContext.currentTime - this.audioAnchorContextTime
          )
        );
      }
      return Math.min(
        this.durationSeconds,
        this.anchorMediaTime + (performance.now() - this.anchorPerformanceTime) / 1000
      );
    }
    return this.currentTimeSeconds;
  }

  public get isPlaying(): boolean {
    return this.playing;
  }

  public async seek(timeSeconds: number): Promise<void> {
    if (this.closed) return;
    const resumeAfterSeek = this.playing;
    this.pause();
    this.pendingSeek?.reject(new DOMException('Seek superseded by a newer request.', 'AbortError'));
    this.pendingSeek = null;
    const target = Math.max(0, Math.min(this.durationSeconds, timeSeconds));
    this.currentTimeSeconds = target;
    this.callbacks.onTime(target);
    this.releaseFrames();
    this.decoder?.close();
    this.decoder = null;
    const generation = ++this.generation;

    const keyPacket = await this.packets.getKeyPacket(target);
    if (!keyPacket) throw new Error('No keyframe was found before the requested timestamp.');

    let resolveSeek: (() => void) | undefined;
    let rejectSeek: ((error: Error) => void) | undefined;
    const frameReady = new Promise<void>((resolve, reject) => {
      resolveSeek = resolve;
      rejectSeek = reject;
    });
    this.pendingSeek = {
      target,
      resolve: () => resolveSeek?.(),
      reject: (error) => rejectSeek?.(error),
    };

    const decoder = new VideoDecoder({
      output: (frame) => this.handleFrame(frame, generation),
      error: (error) => this.handleDecoderError(error, generation),
    });
    decoder.configure(this.decoderConfig);
    this.decoder = decoder;
    this.pumpPromise = this.pumpPackets(keyPacket, generation);

    try {
      await frameReady;
    } catch (error) {
      if (this.generation !== generation) return;
      throw error;
    }
    if (this.generation !== generation) return;
    if (resumeAfterSeek && !this.closed) await this.play();
  }

  public async play(): Promise<void> {
    if (this.closed || this.playing) return;
    if (this.currentTimeSeconds >= this.durationSeconds) {
      await this.seek(0);
      return this.play();
    }
    if (this.audioSink && typeof AudioContext !== 'undefined') {
      try {
        this.audioContext ??= new AudioContext();
        await this.audioContext.resume();
      } catch (error) {
        this.callbacks.onAudioError(
          error instanceof Error ? error : new Error('Could not start Web Audio output.')
        );
      }
    }
    this.playing = true;
    this.anchorMediaTime = this.currentTimeSeconds;
    this.anchorPerformanceTime = performance.now();
    if (this.audioContext && this.audioSink) {
      this.audioAnchorContextTime = this.audioContext.currentTime + 0.04 - this.currentTimeSeconds;
      void this.pumpAudio(this.currentTimeSeconds, ++this.audioGeneration);
    }
    this.renderLoop();
  }

  public pause(): void {
    if (!this.playing) return;
    this.currentTimeSeconds = this.currentTime;
    this.playing = false;
    this.stopAudioSources();
    cancelAnimationFrame(this.animationFrame);
    this.callbacks.onTime(this.currentTimeSeconds);
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pause();
    this.generation++;
    this.pendingSeek?.reject(new Error('Video playback was closed.'));
    this.pendingSeek = null;
    this.decoder?.close();
    this.decoder = null;
    this.releaseFrames();
    this.input.dispose();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close();
    }
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private async pumpAudio(startTime: number, generation: number): Promise<void> {
    if (!this.audioSink || !this.audioContext) return;
    try {
      for await (const wrapped of this.audioSink.buffers(startTime)) {
        if (this.closed || !this.playing || generation !== this.audioGeneration) return;
        this.updateWaveform(wrapped.buffer, wrapped.timestamp, wrapped.duration);
        const source = this.audioContext.createBufferSource();
        source.buffer = wrapped.buffer;
        source.connect(this.audioContext.destination);
        const now = this.audioContext.currentTime;
        let when = this.audioAnchorContextTime + wrapped.timestamp;
        let offset = 0;
        if (when < now) {
          offset = now - when;
          when = now;
        }
        if (offset >= wrapped.duration) continue;
        this.audioSources.add(source);
        source.onended = () => this.audioSources.delete(source);
        source.start(when, offset);
      }
    } catch (error) {
      if (this.closed || generation !== this.audioGeneration) return;
      this.callbacks.onAudioError(
        error instanceof Error ? error : new Error('WebCodecs audio decoding failed.')
      );
    }
  }

  private stopAudioSources(): void {
    this.audioGeneration++;
    for (const source of this.audioSources) {
      try {
        source.stop();
      } catch (error) {
        this.callbacks.onAudioError(
          error instanceof Error ? error : new Error('Could not stop Web Audio playback.')
        );
      }
    }
    this.audioSources.clear();
  }

  private updateWaveform(buffer: AudioBuffer, timestamp: number, duration: number): void {
    const firstBucket = Math.max(
      0,
      Math.min(this.waveformPeaks.length - 1, Math.floor((timestamp / this.durationSeconds) * this.waveformPeaks.length))
    );
    const lastBucket = Math.max(
      firstBucket,
      Math.min(
        this.waveformPeaks.length - 1,
        Math.floor(((timestamp + duration) / this.durationSeconds) * this.waveformPeaks.length)
      )
    );
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let index = 0; index < samples.length; index++) {
        peak = Math.max(peak, Math.abs(samples[index]));
      }
    }
    for (let bucket = firstBucket; bucket <= lastBucket; bucket++) {
      this.waveformPeaks[bucket] = Math.max(this.waveformPeaks[bucket], Number(peak.toFixed(3)));
    }
    this.callbacks.onWaveformPeaks?.([...this.waveformPeaks]);
  }

  private async pumpPackets(
    startPacket: Awaited<ReturnType<EncodedPacketSink['getKeyPacket']>>,
    generation: number
  ): Promise<void> {
    if (!startPacket) return;
    try {
      for await (const packet of this.packets.packets(startPacket)) {
        if (this.closed || generation !== this.generation) return;
        const decoder = this.decoder;
        if (!decoder) return;
        while (
          !this.closed &&
          generation === this.generation &&
          (decoder.decodeQueueSize >= 10 || this.frames.length >= 20)
        ) {
          await new Promise((resolve) => setTimeout(resolve, 8));
        }
        if (this.closed || generation !== this.generation) return;
        decoder.decode(packet.toEncodedVideoChunk());
      }
      if (!this.closed && generation === this.generation) {
        await this.decoder?.flush();
      }
    } catch (error) {
      if (this.closed || generation !== this.generation) return;
      const normalized = error instanceof Error ? error : new Error(String(error));
      this.pendingSeek?.reject(normalized);
      this.callbacks.onError(normalized);
    }
  }

  private handleFrame(frame: VideoFrame, generation: number): void {
    if (this.closed || generation !== this.generation) {
      frame.close();
      return;
    }
    this.frames.push(frame);
    if (this.frames.length > 24) this.frames.shift()?.close();
    const target = this.pendingSeek?.target;
    if (target !== undefined) {
      this.drawFrameForTime(target);
      if (frame.timestamp / 1_000_000 >= target) {
        this.pendingSeek?.resolve();
        this.pendingSeek = null;
      }
    } else if (!this.playing) {
      this.drawFrameForTime(this.currentTimeSeconds);
    }
  }

  private handleDecoderError(error: DOMException, generation: number): void {
    if (this.closed || generation !== this.generation) return;
    const normalized = new Error('WebCodecs video decode failed: ' + error.message);
    this.pendingSeek?.reject(normalized);
    this.pendingSeek = null;
    this.callbacks.onError(normalized);
  }

  private renderLoop = (): void => {
    if (!this.playing || this.closed) return;
    const time = this.currentTime;
    this.currentTimeSeconds = time;
    this.drawFrameForTime(time);
    this.callbacks.onTime(time);
    if (time >= this.durationSeconds) {
      this.playing = false;
      this.stopAudioSources();
      this.callbacks.onEnded();
      return;
    }
    this.animationFrame = requestAnimationFrame(this.renderLoop);
  };

  private drawFrameForTime(timeSeconds: number): void {
    const targetUs = timeSeconds * 1_000_000;
    let selectedIndex = -1;
    for (let index = 0; index < this.frames.length; index++) {
      if (this.frames[index].timestamp <= targetUs) selectedIndex = index;
      else break;
    }
    if (selectedIndex < 0 && this.pendingSeek) selectedIndex = 0;
    if (selectedIndex < 0) return;
    const selected = this.frames[selectedIndex];
    this.context.drawImage(selected, 0, 0, this.width, this.height);
    for (let index = 0; index <= selectedIndex; index++) this.frames[index].close();
    this.frames.splice(0, selectedIndex + 1);
  }

  private releaseFrames(): void {
    for (const frame of this.frames) frame.close();
    this.frames = [];
  }
}
`;

  const webviewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src {{CSP_SOURCE}} data:; media-src {{CSP_SOURCE}} blob: data:; style-src {{CSP_SOURCE}} 'unsafe-inline'; script-src {{CSP_SOURCE}} 'wasm-unsafe-eval'; worker-src blob:; connect-src {{CSP_SOURCE}}; font-src {{CSP_SOURCE}} data:; object-src 'none'; base-uri 'none';" />
  <title>Subtitle Three-Pane Broadcast Editor</title>
  <link rel="stylesheet" href="{{STYLE_URI}}" />
</head>
<body>
  <div id="workbenchGrid" class="workbench">
    <section class="pane pane-video">
      <header class="pane-header">
        <span>Video Preview <span id="mediaStatus" class="mono"></span></span>
        <div class="header-actions">
          <button id="toggleFfmpegLogBtn" type="button" class="btn-secondary compact-btn" title="Toggle FFmpeg CLI execution log">FFmpeg Log (<span id="ffmpegLogCount">0</span>)</button>
          <button id="loadMediaBtn" type="button">Load Media</button>
        </div>
      </header>
      <div id="videoStage" class="video-stage" data-jassub-uri="{{JASSUB_URI}}" data-jassub-base="{{JASSUB_BASE_URI}}" data-jassub-font="{{JASSUB_FONT_URI}}">
        <video id="videoEl" playsinline></video>
        <canvas id="decodedVideoCanvas" class="decoded-video-canvas hidden" aria-label="Decoded video preview"></canvas>
        <canvas id="assCanvas" class="ass-canvas" aria-hidden="true"></canvas>
        <div id="subtitleOverlay" class="subtitle-overlay hidden"></div>
        <div id="mediaErrorOverlay" class="media-error-overlay hidden">
          <div class="media-error-card">
            <div class="media-error-head">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <div>
                <div id="mediaErrorTitle" class="media-error-title">Playback decode error</div>
                <div id="mediaErrorDetail" class="media-error-detail mono"></div>
              </div>
            </div>
            <div class="media-error-actions">
              <button id="transcodeFallbackBtn" type="button">Transcode Fallback (H.264 / AAC)</button>
              <button id="errorViewLogBtn" type="button" class="btn-secondary">View FFmpeg Log</button>
            </div>
          </div>
        </div>
      </div>
      <div id="ffmpegLogPanel" class="ffmpeg-log-panel hidden">
        <div class="ffmpeg-log-header">
          <span class="mono">FFmpeg CLI Trace</span>
          <div class="header-actions">
            <button id="clearFfmpegLogBtn" type="button" class="btn-secondary compact-btn">Clear</button>
            <button id="closeFfmpegLogBtn" type="button" class="btn-secondary compact-btn">Close</button>
          </div>
        </div>
        <div id="ffmpegLogEntries" class="ffmpeg-log-entries mono"></div>
      </div>
      <div class="transport">
        <div class="transport-seek-row">
          <input id="seeker" type="range" min="0" max="100" step="0.01" value="0" aria-label="Video timeline seekbar" />
        </div>
        <div class="transport-controls-row">
          <div class="transport-btn-group">
            <button id="prevLineBtn" type="button" class="btn-secondary icon-btn" title="Select previous subtitle line and jump to start" aria-label="Previous subtitle line">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 3 12 9 6"/><line x1="14" y1="6" x2="14" y2="18"/><line x1="19" y1="6" x2="19" y2="18"/></svg>
            </button>
            <button id="playCurrentLineBtn" type="button" class="btn-secondary icon-btn" title="Play selected subtitle line and pause at end" aria-label="Play current subtitle line">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5a9 9 0 0 0 0 14"/><path d="M17 5a9 9 0 0 1 0 14"/><polygon points="10 8 16 12 10 16 10 8" fill="currentColor"/></svg>
            </button>
            <button id="playBtn" type="button">Play</button>
            <button id="nextLineBtn" type="button" class="btn-secondary icon-btn" title="Select next subtitle line and jump to start" aria-label="Next subtitle line">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="6" x2="5" y2="18"/><line x1="10" y1="6" x2="10" y2="18"/><polyline points="15 6 21 12 15 18"/></svg>
            </button>
          </div>
          <div class="transport-meta-group">
            <label class="frame-jump-label mono" for="frameJumpInput">Frame <input id="frameJumpInput" type="number" min="0" step="1" value="0" aria-label="Jump to frame number" /></label>
            <span id="timecode" class="mono">00:00:00.00</span>
            <span id="fpsReadout" class="mono fps-badge">23.976fps</span>
          </div>
        </div>
      </div>
    </section>

    <div id="colResizer" class="resizer resizer-col" role="separator" aria-orientation="vertical" title="Drag to resize Video and Waveform width (double-click to reset)"></div>

    <section class="pane pane-audio">
      <header class="pane-header">
        <span>Audio Waveform & Timing</span>
        <div class="audio-header-meta">
          <div class="zoom-controls">
            <button id="zoomOutBtn" type="button" class="btn-secondary zoom-btn" title="Zoom out" aria-label="Zoom out waveform">-</button>
            <span id="zoomLevel" class="mono zoom-readout">1x</span>
            <button id="zoomInBtn" type="button" class="btn-secondary zoom-btn" title="Zoom in (up to 8x)" aria-label="Zoom in waveform">+</button>
          </div>
          <span id="audioDuration" class="mono">00:00:00.00</span>
        </div>
      </header>
      <canvas id="waveformCanvas"></canvas>
    </section>

    <div id="rowResizer" class="resizer resizer-row" role="separator" aria-orientation="horizontal" title="Drag to resize Top Media and Bottom Grid height (double-click to reset)"></div>

    <section class="pane pane-editor">
      <header class="pane-header">
        <span>Subtitle Line Grid (<span id="formatLabel" class="mono">ASS</span> · <span id="lineCount" class="mono">0 lines</span>)</span>
      </header>
      <div class="editor-toolbar-wrap">
        <div class="editor-toolbar-container" role="toolbar" aria-label="Subtitle Editor Controls">
          <button type="button" class="tab-btn btn-secondary active" data-tab="grid" title="Parsed Line Grid">Grid</button>
          <button type="button" class="tab-btn btn-secondary" data-tab="ass" title="ASS Tags Source">ASS</button>
          <button type="button" class="tab-btn btn-secondary" data-tab="srt" title="SRT Source">SRT</button>
          <button type="button" class="tab-btn btn-secondary" data-tab="vtt" title="WebVTT Source">VTT</button>
          <button type="button" class="tab-btn btn-secondary" data-tab="lua" title="Aegisub Lua Macro">Lua</button>
          <button type="button" class="tab-btn btn-secondary" data-tab="python" title="Python pysubs2 Script">Py</button>

          <input id="filterInput" class="toolbar-filter" type="text" placeholder="Filter lines or tags..." aria-label="Filter subtitle lines" />
          <select id="formatSelect" class="toolbar-format mono" aria-label="Active subtitle format">
            <option value="ass">.ASS</option>
            <option value="srt">.SRT</option>
            <option value="vtt">.VTT</option>
          </select>

          <button id="scriptPropsBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Script Properties" aria-label="Script Properties">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" y1="4" x2="14" y2="4"/><line x1="10" y1="4" x2="3" y2="4"/><line x1="21" y1="12" x2="12" y2="12"/><line x1="8" y1="12" x2="3" y2="12"/><line x1="21" y1="20" x2="16" y2="20"/><line x1="12" y1="20" x2="3" y2="20"/><line x1="14" y1="2" x2="14" y2="6"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="16" y1="18" x2="16" y2="22"/></svg>${compactIcons ? '' : '<span>Props</span>'}
          </button>
          <button id="presetStylesBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Preset Styles" aria-label="Preset Styles">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>${compactIcons ? '' : '<span>Styles</span>'}
          </button>
          <button id="openSubBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Open .ass/.srt/.vtt" aria-label="Open subtitle file">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>${compactIcons ? '' : '<span>Open</span>'}
          </button>
          <button id="saveSubBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Save subtitle file" aria-label="Save subtitle file">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>${compactIcons ? '' : '<span>Save</span>'}
          </button>
          <button id="addLineBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Add Line" aria-label="Add subtitle line">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>${compactIcons ? '' : '<span>Add</span>'}
          </button>
          <button id="splitRawBtn" type="button" class="btn-secondary ${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Split Raw Text" aria-label="Split Raw Text">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>${compactIcons ? '' : '<span>Split</span>'}
          </button>
          <button id="askCopilotBtn" type="button" class="${compactIcons ? 'icon-btn' : 'compact-btn'}" title="Ask Copilot" aria-label="Ask Copilot">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>${compactIcons ? '' : '<span>AI</span>'}
          </button>
        </div>
      </div>
      <div id="gridView" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Line #</th>
              <th>Layer</th>
              <th>Start</th>
              <th>End</th>
              <th>Dialog</th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody id="assRows"></tbody>
        </table>
      </div>
      <div id="codeView" class="code-view hidden">
        <div class="code-view-header">
          <span id="codeViewTitle" class="mono">Source</span>
          <button id="copyCodeBtn" type="button" class="btn-secondary">Copy</button>
        </div>
        <pre id="codeOutput" class="code-pre mono"></pre>
      </div>
    </section>
  </div>

  <!-- Script Properties Modal -->
  <div id="scriptPropsModal" class="modal-backdrop hidden" role="dialog" aria-modal="true">
    <div class="modal-panel modal-md">
      <header class="modal-header">
        <span>Script Properties · [Script Info]</span>
        <button type="button" class="btn-secondary" data-close="scriptPropsModal">Close</button>
      </header>
      <form id="scriptPropsForm" class="modal-body">
        <div class="form-grid-2">
          <label class="col-span-2">Title <input name="Title" type="text" /></label>
          <label>Original Script <input name="Original Script" type="text" /></label>
          <label>Original Translation <input name="Original Translation" type="text" /></label>
          <label>Original Editing <input name="Original Editing" type="text" /></label>
          <label>Original Timing <input name="Original Timing" type="text" /></label>
          <label>PlayResX <input name="PlayResX" type="number" value="1920" /></label>
          <label>PlayResY <input name="PlayResY" type="number" value="1080" /></label>
          <label>YCbCr Matrix
            <select name="YCbCr Matrix">
              <option value="TV.709">TV.709</option>
              <option value="PC.709">PC.709</option>
              <option value="TV.601">TV.601</option>
              <option value="PC.601">PC.601</option>
              <option value="None">None</option>
            </select>
          </label>
          <label>Wrap Style
            <select name="WrapStyle">
              <option value="0">0: Smart wrap</option>
              <option value="1">1: End-of-line</option>
              <option value="2">2: No wrap</option>
              <option value="3">3: Smart lower wider</option>
            </select>
          </label>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" data-close="scriptPropsModal">Cancel</button>
          <button type="submit">Save Properties</button>
        </div>
      </form>
    </div>
  </div>

  <!-- Dual-Pane Preset Style Manager Modal -->
  <div id="presetStylesModal" class="modal-backdrop hidden" role="dialog" aria-modal="true">
    <div class="modal-panel modal-lg">
      <header class="modal-header">
        <span>Preset Style Manager · Library & Current Script</span>
        <button type="button" class="btn-secondary" data-close="presetStylesModal">Done</button>
      </header>
      <div class="modal-body dual-style-grid">
        <div class="style-pane">
          <div class="pane-subheader">
            <span>Preset Style Library</span>
            <div class="header-actions">
              <button id="importLibBtn" type="button" class="btn-secondary">Import</button>
              <button id="exportLibBtn" type="button" class="btn-secondary">Export</button>
            </div>
          </div>
          <div class="style-list-row">
            <div id="libStyleList" class="style-list"></div>
            <div class="arrange-col" data-side="library">
              <button type="button" data-arrange="top" title="Move to Top">⤒</button>
              <button type="button" data-arrange="up" title="Move Up">↑</button>
              <button type="button" data-arrange="down" title="Move Down">↓</button>
              <button type="button" data-arrange="bottom" title="Move to Bottom">⤓</button>
              <button type="button" data-arrange="sort" title="Sort A-Z">A↓Z</button>
            </div>
          </div>
          <div class="style-actions" data-side="library">
            <button type="button" class="wide-btn" data-action="transfer">Copy to Current Script →</button>
            <div class="four-btns">
              <button type="button" class="btn-secondary" data-action="new">New</button>
              <button type="button" class="btn-secondary" data-action="edit">Edit</button>
              <button type="button" class="btn-secondary" data-action="copy">Copy</button>
              <button type="button" class="btn-secondary" data-action="delete">Delete</button>
            </div>
          </div>
        </div>

        <div class="style-pane">
          <div class="pane-subheader">
            <span>Current Script Styles</span>
            <span class="mono">[V4+ Styles]</span>
          </div>
          <div class="style-list-row">
            <div id="scriptStyleList" class="style-list"></div>
            <div class="arrange-col" data-side="script">
              <button type="button" data-arrange="top" title="Move to Top">⤒</button>
              <button type="button" data-arrange="up" title="Move Up">↑</button>
              <button type="button" data-arrange="down" title="Move Down">↓</button>
              <button type="button" data-arrange="bottom" title="Move to Bottom">⤓</button>
              <button type="button" data-arrange="sort" title="Sort A-Z">A↓Z</button>
            </div>
          </div>
          <div class="style-actions" data-side="script">
            <button type="button" class="wide-btn" data-action="transfer">← Copy to Storage</button>
            <div class="four-btns">
              <button type="button" class="btn-secondary" data-action="new">New</button>
              <button type="button" class="btn-secondary" data-action="edit">Edit</button>
              <button type="button" class="btn-secondary" data-action="copy">Copy</button>
              <button type="button" class="btn-secondary" data-action="delete">Delete</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Complete Style Editor Modal -->
  <div id="styleEditorModal" class="modal-backdrop hidden" role="dialog" aria-modal="true">
    <div class="modal-panel modal-lg">
      <header class="modal-header">
        <span id="styleEditorTitle">Edit Style</span>
        <button type="button" class="btn-secondary" data-close="styleEditorModal">Close</button>
      </header>
      <form id="styleEditorForm" class="modal-body">
        <div class="form-grid-4">
          <label>Style Name <input name="name" type="text" required /></label>
          <label>Font Typeface <input name="fontname" type="text" /></label>
          <label>Font Size <input name="fontsize" type="number" min="6" max="300" /></label>
          <label>Encoding
            <select name="encoding">
              <option value="1">1 - Default</option>
              <option value="0">0 - ANSI</option>
              <option value="128">128 - Shift_JIS</option>
              <option value="134">134 - GB2312</option>
              <option value="204">204 - Russian</option>
            </select>
          </label>
        </div>
        <div class="checkbox-row">
          <label><input name="bold" type="checkbox" /> Bold</label>
          <label><input name="italic" type="checkbox" /> Italic</label>
          <label><input name="underline" type="checkbox" /> Underline</label>
          <label><input name="strikeOut" type="checkbox" /> Strikethrough</label>
        </div>
        <div id="colorControlsContainer" class="form-grid-4"></div>
        <div class="form-grid-3">
          <div class="align-box">
            <span>Alignment (1–9)</span>
            <div id="alignmentGrid" class="align-grid"></div>
          </div>
          <div class="form-grid-2">
            <label>Margin L <input name="marginL" type="number" min="0" /></label>
            <label>Margin R <input name="marginR" type="number" min="0" /></label>
            <label>Margin V <input name="marginV" type="number" min="0" /></label>
            <label>Outline (px) <input name="outline" type="number" step="0.5" min="0" /></label>
            <label>Shadow (px) <input name="shadow" type="number" step="0.5" min="0" /></label>
            <label>Border Style
              <select name="borderStyle"><option value="1">1: Outline</option><option value="3">3: Box</option></select>
            </label>
          </div>
          <div class="form-grid-2">
            <label>Scale X (%) <input name="scaleX" type="number" min="1" /></label>
            <label>Scale Y (%) <input name="scaleY" type="number" min="1" /></label>
            <label>Rotation (°) <input name="angle" type="number" step="0.5" /></label>
            <label>Spacing (px) <input name="spacing" type="number" step="0.5" /></label>
          </div>
        </div>
        <div class="preview-box">
          <div class="pane-subheader">
            <input id="previewSampleInput" type="text" value="Midnight signal fades · 0123" />
            <button id="togglePreviewBgBtn" type="button" class="btn-secondary">Toggle Checkerboard</button>
          </div>
          <div id="stylePreviewStage" class="preview-stage">
            <span id="stylePreviewText">Midnight signal fades · 0123</span>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" data-close="styleEditorModal">Cancel</button>
          <button type="submit">Save Style</button>
        </div>
      </form>
    </div>
  </div>

  <script src="{{MODALS_URI}}"></script>
  <script src="{{VIDEO_DECODER_URI}}"></script>
  <script src="{{SCRIPT_URI}}"></script>
</body>
</html>`;

  const webviewCss = `:root {
  --btn-group-display: ${tl.display};
  --btn-group-wrap: ${tl.flexWrap};
  --btn-group-justify: ${tl.justifyContent};
  --btn-group-align: ${tl.alignItems};
  --btn-group-align-content: ${tl.alignContent};
  --btn-group-gap: ${safeGap}px;
  --btn-group-max-width: ${safeMaxWidth}px;
  --btn-group-height: ${safeHeight}px;
  --top-left-pct: 50%;
  --top-row-pct: 48%;
  --row-odd-bg: var(--vscode-editor-background, #09090b);
  --row-even-bg: color-mix(in srgb, var(--vscode-editor-foreground, #fafafa) 4%, var(--vscode-editor-background, #09090b));
  --row-hover-bg: var(--vscode-list-hoverBackground, color-mix(in srgb, var(--vscode-editor-foreground, #fafafa) 8%, var(--vscode-editor-background, #09090b)));
  --row-selected-bg: var(--vscode-list-activeSelectionBackground, color-mix(in srgb, var(--vscode-editor-foreground, #fafafa) 14%, var(--vscode-editor-background, #09090b)));
  --row-selected-fg: var(--vscode-list-activeSelectionForeground, var(--vscode-editor-foreground, #fafafa));
}
body.vscode-light {
  --row-odd-bg: var(--vscode-editor-background, #ffffff);
  --row-even-bg: color-mix(in srgb, var(--vscode-editor-foreground, #111215) 4.5%, var(--vscode-editor-background, #ffffff));
  --row-hover-bg: var(--vscode-list-hoverBackground, color-mix(in srgb, var(--vscode-editor-foreground, #111215) 8%, var(--vscode-editor-background, #ffffff)));
  --row-selected-bg: var(--vscode-list-activeSelectionBackground, #dce4f5);
  --row-selected-fg: var(--vscode-list-activeSelectionForeground, #111215);
}
body.vscode-high-contrast {
  --row-odd-bg: var(--vscode-editor-background, #000000);
  --row-even-bg: color-mix(in srgb, var(--vscode-editor-foreground, #ffffff) 7%, var(--vscode-editor-background, #000000));
}
body.vscode-high-contrast-light {
  --row-odd-bg: var(--vscode-editor-background, #ffffff);
  --row-even-bg: color-mix(in srgb, var(--vscode-editor-foreground, #000000) 6%, var(--vscode-editor-background, #ffffff));
}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--vscode-editor-background, #09090b); color: var(--vscode-editor-foreground, #fafafa); font-family: system-ui, sans-serif; height: 100vh; overflow: hidden; }
.workbench { display: grid; grid-template-columns: minmax(180px, var(--top-left-pct)) 5px minmax(180px, 1fr); grid-template-rows: minmax(150px, var(--top-row-pct)) 5px minmax(160px, 1fr); height: 100vh; background: var(--vscode-panel-border, #27272a); }
.pane { background: var(--vscode-sideBar-background, #0d0d10); display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.pane-editor { grid-column: 1 / -1; }
.resizer { background: var(--vscode-panel-border, #27272a); position: relative; touch-action: none; user-select: none; z-index: 5; transition: background 0.15s ease; }
.resizer:hover, .resizer.active { background: var(--vscode-sash-hoverBorder, #fafafa); }
.resizer-col { cursor: col-resize; }
.resizer-row { grid-column: 1 / -1; cursor: row-resize; }
.pane-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--vscode-panel-border, #27272a); font-size: 12px; color: var(--vscode-descriptionForeground, #a1a1aa); }
.header-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.editor-toolbar-wrap { border-bottom: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editorGroupHeader-tabsBackground, #121216); padding: 4px 8px; flex-shrink: 0; }
.editor-toolbar-container {
  display: var(--btn-group-display, flex);
  flex-wrap: var(--btn-group-wrap, wrap);
  justify-content: var(--btn-group-justify, center);
  align-items: var(--btn-group-align, center);
  align-content: var(--btn-group-align-content, center);
  gap: var(--btn-group-gap, 8px);
  width: 100%;
  max-width: var(--btn-group-max-width, 340px);
  height: var(--btn-group-height, 120px);
  margin: 0 auto;
  box-sizing: border-box;
  overflow-y: auto;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: 0 1 auto;
  white-space: nowrap;
  box-sizing: border-box;
  background: var(--vscode-button-background, #fafafa);
  color: var(--vscode-button-foreground, #09090b);
  border: 1px solid var(--vscode-button-border, transparent);
  padding: 4px 10px;
  font-size: 11px;
  line-height: 1.2;
  cursor: pointer;
}
button:hover { background: var(--vscode-button-hoverBackground, #e4e4e7); }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder, #fafafa); outline-offset: 1px; }
button.btn-secondary {
  background: var(--vscode-button-secondaryBackground, #18181b);
  color: var(--vscode-button-secondaryForeground, #fafafa);
  border: 1px solid var(--vscode-button-border, #27272a);
}
button.btn-secondary:hover { background: var(--vscode-button-secondaryHoverBackground, #27272a); }
button.btn-secondary.is-line-playing,
button.is-line-playing {
  background: var(--vscode-button-background, #fafafa);
  color: var(--vscode-button-foreground, #09090b);
  border-color: var(--vscode-button-background, #fafafa);
  font-weight: 600;
}
button.icon-btn {
  padding: 4px 6px;
  min-width: 28px;
  height: 26px;
  flex: 0 1 auto;
  white-space: nowrap;
}
button.compact-btn {
  padding: 4px 7px;
  height: 26px;
  flex: 0 1 auto;
  white-space: nowrap;
}
button.icon-btn svg, button.compact-btn svg, button.row-action-btn svg {
  width: 14px;
  height: 14px;
  display: block;
  flex-shrink: 0;
}
button.tab-btn {
  padding: 4px 7px;
  height: 24px;
  font-size: 11px;
  flex: 0 1 auto;
  white-space: nowrap;
}
button.tab-btn.active {
  background: var(--vscode-button-background, #fafafa);
  color: var(--vscode-button-foreground, #09090b);
  border-color: var(--vscode-button-background, #fafafa);
  font-weight: 600;
}
.toolbar-filter {
  flex: 0 1 160px;
  min-width: 110px;
  height: 26px;
  box-sizing: border-box;
  background: var(--vscode-input-background, #09090b);
  color: var(--vscode-input-foreground, #fafafa);
  border: 1px solid var(--vscode-input-border, #27272a);
  padding: 3px 7px;
  font-size: 11px;
}
.toolbar-format {
  flex: 0 1 auto;
  height: 26px;
  box-sizing: border-box;
  background: var(--vscode-dropdown-background, #09090b);
  color: var(--vscode-dropdown-foreground, #fafafa);
  border: 1px solid var(--vscode-dropdown-border, #27272a);
  padding: 2px 6px;
  font-size: 11px;
}
.video-stage { position: relative; flex: 1; background: #050507; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.video-stage video { width: 100%; height: 100%; object-fit: contain; display: block; }
.decoded-video-canvas { width: 100%; height: 100%; object-fit: contain; display: block; }
.decoded-video-canvas.hidden { display: none; }
.ass-canvas { position: absolute; pointer-events: none; z-index: 2; }
.ass-canvas.hidden, .subtitle-overlay.hidden { display: none; }
.media-error-overlay { position: absolute; inset: 0; background: rgba(9, 9, 11, 0.9); display: flex; align-items: center; justify-content: center; padding: 14px; z-index: 6; }
.media-error-card { max-width: 420px; width: 100%; background: var(--vscode-sideBar-background, #111216); color: var(--vscode-editor-foreground, #fafafa); border: 1px solid var(--vscode-panel-border, #27272a); padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.media-error-head { display: flex; align-items: flex-start; gap: 8px; }
.media-error-head svg { width: 16px; height: 16px; color: #e03131; flex-shrink: 0; margin-top: 2px; }
.media-error-title { font-size: 12px; font-weight: 600; }
.media-error-detail { font-size: 10px; color: var(--vscode-descriptionForeground, #a1a1aa); margin-top: 3px; word-break: break-word; }
.media-error-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.subtitle-overlay { position: absolute; bottom: 12%; width: 100%; text-align: center; font-size: 20px; font-weight: 600; text-shadow: 0 2px 4px #000; pointer-events: none; padding: 0 16px; z-index: 3; }
.k-done { color: #fafafa; }
.k-pending { color: #71717a; }
.transport { display: flex; flex-direction: column; gap: 6px; padding: 6px 10px; border-top: 1px solid var(--vscode-panel-border, #27272a); }
.transport-seek-row { display: flex; align-items: center; width: 100%; }
.transport-seek-row input[type="range"] { width: 100%; margin: 0; accent-color: var(--vscode-button-background, #fafafa); cursor: pointer; }
.transport-controls-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.transport-btn-group, .transport-meta-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.frame-jump-label { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--vscode-descriptionForeground, #a1a1aa); }
#frameJumpInput { width: 64px; height: 24px; padding: 2px 6px; font-size: 11px; text-align: right; background: var(--vscode-input-background, #09090b); color: var(--vscode-input-foreground, #fafafa); border: 1px solid var(--vscode-input-border, #27272a); font-variant-numeric: tabular-nums; }
.fps-badge { font-size: 10px; color: var(--vscode-descriptionForeground, #a1a1aa); border: 1px solid var(--vscode-panel-border, #27272a); padding: 2px 5px; }
.ffmpeg-log-panel { max-height: 150px; display: flex; flex-direction: column; border-top: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editor-background, #09090b); }
.ffmpeg-log-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 10px; border-bottom: 1px solid var(--vscode-panel-border, #27272a); font-size: 11px; color: var(--vscode-descriptionForeground, #a1a1aa); }
.ffmpeg-log-entries { overflow-y: auto; padding: 6px 10px; font-size: 10px; line-height: 1.45; display: flex; flex-direction: column; gap: 4px; }
.ffmpeg-log-item { border-left: 2px solid var(--vscode-panel-border, #3f3f46); padding-left: 6px; word-break: break-word; }
.ffmpeg-log-item.error { border-left-color: #f87171; color: #fca5a5; }
.ffmpeg-log-item.warn { border-left-color: #fbbf24; }
.ffmpeg-log-cmd { opacity: 0.8; margin-top: 2px; }
.mono { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
#waveformCanvas { width: 100%; height: 100%; display: block; cursor: crosshair; flex: 1; min-height: 0; }
#waveformCanvas.zoomed { cursor: grab; }
#waveformCanvas.zoomed:active { cursor: grabbing; }
.audio-header-meta { display: flex; align-items: center; gap: 10px; }
.zoom-controls { display: flex; align-items: center; gap: 4px; }
.zoom-btn { width: 22px; height: 22px; padding: 0; display: inline-flex; align-items: center; justify-content: center; font-weight: 600; }
.zoom-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.zoom-readout { min-width: 30px; text-align: center; font-size: 11px; color: #d4d4d8; }
.table-wrap { flex: 1; min-height: 0; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th, td { padding: 5px 8px; border-bottom: 1px solid var(--vscode-panel-border, #27272a); text-align: left; vertical-align: middle; }
th { position: sticky; top: 0; background: var(--vscode-editorGroupHeader-tabsBackground, #121216); color: var(--vscode-descriptionForeground, #a1a1aa); font-weight: 500; z-index: 2; }
th.col-actions, td.col-actions { text-align: right; white-space: nowrap; width: 68px; }
.row-actions { display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; }
button.row-action-btn { padding: 2px 6px; min-width: 24px; height: 22px; font-size: 10px; }
#assRows tr:nth-child(odd) { background: var(--row-odd-bg); }
#assRows tr:nth-child(even) { background: var(--row-even-bg); }
#assRows tr:hover { background: var(--row-hover-bg); }
#assRows tr.selected { background: var(--row-selected-bg); color: var(--row-selected-fg); }
td.mono { white-space: nowrap; }
.cell-input {
  box-sizing: border-box;
  background: var(--vscode-input-background, #09090b);
  color: var(--vscode-input-foreground, #fafafa);
  border: 1px solid var(--vscode-input-border, #27272a);
  padding: 3px 6px;
  font-size: 11px;
  line-height: 1.2;
  font-family: inherit;
  border-radius: 0;
}
.cell-input:focus {
  outline: none;
  border-color: var(--vscode-focusBorder, #fafafa);
}
.cell-layer { width: 50px; }
.cell-time { width: 92px; }
.cell-text { width: 100%; min-width: 160px; }
.cell-dialog-col { min-width: 200px; }
.dialog-preview { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 520px; }
.code-view { flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--vscode-editor-background, #09090b); }
.code-view-header { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editorGroupHeader-tabsBackground, #121216); font-size: 11px; color: var(--vscode-descriptionForeground, #a1a1aa); }
.code-pre { flex: 1; overflow: auto; padding: 10px 12px; font-size: 11px; line-height: 1.5; color: var(--vscode-editor-foreground, #e4e4e7); white-space: pre-wrap; word-break: break-word; }
.empty-cell { text-align: center; padding: 24px 12px; color: #71717a; font-size: 12px; }
.hidden { display: none !important; }
.modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.72); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 16px; }
.modal-panel { background: var(--vscode-editorWidget-background, #0d0d10); color: var(--vscode-editor-foreground, #fafafa); border: 1px solid var(--vscode-panel-border, #27272a); display: flex; flex-direction: column; max-height: 92vh; width: 100%; }
.modal-md { max-width: 640px; }
.modal-lg { max-width: 960px; }
.modal-header, .modal-footer { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--vscode-editorGroupHeader-tabsBackground, #121216); border-bottom: 1px solid var(--vscode-panel-border, #27272a); font-size: 12px; font-weight: 600; }
.modal-footer { border-bottom: none; border-top: 1px solid var(--vscode-panel-border, #27272a); justify-content: flex-end; gap: 8px; }
.modal-body { padding: 14px; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
.form-grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.form-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.form-grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.col-span-2 { grid-column: span 2; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--vscode-descriptionForeground, #a1a1aa); }
input[type="text"], input[type="number"], select { background: var(--vscode-input-background, #09090b); border: 1px solid var(--vscode-input-border, #27272a); color: var(--vscode-input-foreground, #fafafa); padding: 5px 8px; font-size: 11px; }
.checkbox-row { display: flex; gap: 16px; padding: 6px 0; border-bottom: 1px solid var(--vscode-panel-border, #18181b); }
.checkbox-row label { flex-direction: row; align-items: center; color: var(--vscode-editor-foreground, #fafafa); }
.dual-style-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.style-pane { border: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editor-background, #09090b); display: flex; flex-direction: column; }
.pane-subheader { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: var(--vscode-editorGroupHeader-tabsBackground, #121216); border-bottom: 1px solid var(--vscode-panel-border, #27272a); font-size: 11px; color: var(--vscode-editor-foreground, #fafafa); }
.style-list-row { display: flex; height: 220px; }
.style-list { flex: 1; overflow: auto; }
.style-item { width: 100%; text-align: left; background: var(--row-odd-bg, transparent); color: var(--vscode-editor-foreground, #fafafa); border-bottom: 1px solid var(--vscode-panel-border, #18181b); padding: 7px 10px; display: flex; align-items: center; gap: 8px; }
.style-item:nth-child(even) { background: var(--row-even-bg, rgba(255, 255, 255, 0.03)); }
.style-item:hover { background: var(--row-hover-bg, #18181b); }
.style-item.active { background: var(--row-selected-bg, #18181b); color: var(--row-selected-fg, inherit); }
.arrange-col { width: 38px; border-left: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editorGroupHeader-tabsBackground, #121216); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.arrange-col button { width: 26px; height: 26px; padding: 0; background: var(--vscode-button-secondaryBackground, #09090b); color: var(--vscode-button-secondaryForeground, #fafafa); border: 1px solid var(--vscode-panel-border, #27272a); }
.style-actions { padding: 8px; border-top: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editorGroupHeader-tabsBackground, #121216); display: flex; flex-direction: column; gap: 6px; }
.wide-btn { width: 100%; padding: 6px; font-weight: 600; }
.four-btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.align-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-top: 4px; }
.align-cell { border: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editor-background, #09090b); padding: 6px; text-align: center; cursor: pointer; font-family: monospace; color: var(--vscode-editor-foreground, #fafafa); }
.align-cell.active { background: var(--vscode-button-background, #fafafa); color: var(--vscode-button-foreground, #09090b); font-weight: 700; }
.color-card { border: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editor-background, #09090b); padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.preview-box { border: 1px solid var(--vscode-panel-border, #27272a); background: var(--vscode-editor-background, #09090b); }
.preview-stage { height: 96px; display: flex; align-items: center; justify-content: center; padding: 12px; background: #050507; overflow: hidden; }
.preview-stage.checker { background-image: linear-gradient(45deg, #18181b 25%, transparent 25%), linear-gradient(-45deg, #18181b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #18181b 75%), linear-gradient(-45deg, transparent 75%, #18181b 75%); background-size: 16px 16px; background-position: 0 0, 0 8px, 8px -8px, -8px 0; }`;

  const webviewModalsJs = `(function () {
  let rawDoc = '';
  let docFormat = 'ass';
  let libraryStyles = [];
  let scriptStyles = [];
  let selLibIdx = 0;
  let selScriptIdx = 0;
  let editorSession = null;
  let previewChecker = false;

  function num(val, fallback, min, max) {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (typeof min === 'number' && n < min) return min;
    if (typeof max === 'number' && n > max) return max;
    return n;
  }

  function cleanStr(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.replace(/[,\\r\\n]+/g, ' ').trim();
    return cleaned || fallback;
  }

  function cleanColor(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const upper = val.trim().toUpperCase();
    if (/^&H[0-9A-F]{6,8}&?$/.test(upper)) {
      const hex = upper.replace(/^&H/, '').replace(/&$/, '').padStart(8, '0').slice(-8);
      return '&H' + hex;
    }
    return fallback;
  }

  function normalizeStyleObj(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    if (typeof s.name !== 'string' || !s.name.trim()) return null;
    const borderRaw = Math.round(num(s.borderStyle, 1, 1, 3));
    return {
      name: cleanStr(s.name, 'Default'),
      fontname: cleanStr(s.fontname, 'Plus Jakarta Sans'),
      fontsize: num(s.fontsize, 48, 6, 300),
      primaryColour: cleanColor(s.primaryColour, '&H00FAFAFA'),
      secondaryColour: cleanColor(s.secondaryColour, '&H0052525B'),
      outlineColour: cleanColor(s.outlineColour, '&H0009090B'),
      backColour: cleanColor(s.backColour, '&H8009090B'),
      bold: Boolean(s.bold),
      italic: Boolean(s.italic),
      underline: Boolean(s.underline),
      strikeOut: Boolean(s.strikeOut),
      scaleX: num(s.scaleX, 100, 1, 1000),
      scaleY: num(s.scaleY, 100, 1, 1000),
      spacing: num(s.spacing, 0, -50, 200),
      angle: num(s.angle, 0, -360, 360),
      borderStyle: borderRaw === 3 ? 3 : 1,
      outline: num(s.outline, 2, 0, 50),
      shadow: num(s.shadow, 0, 0, 50),
      alignment: Math.round(num(s.alignment, 2, 1, 9)),
      marginL: Math.round(num(s.marginL, 20, 0, 2000)),
      marginR: Math.round(num(s.marginR, 20, 0, 2000)),
      marginV: Math.round(num(s.marginV, 24, 0, 2000)),
      encoding: Math.round(num(s.encoding, 1, 0, 255)),
    };
  }

  function parseStyleLine(rawLine) {
    if (typeof rawLine !== 'string') return null;
    const body = rawLine.replace(/^Style:\\s*/i, '').trim();
    if (!body) return null;
    const p = body.split(',').map((s) => s.trim());
    if (!p[0]) return null;
    const flag = (v) => v === '-1' || v === '1';
    return normalizeStyleObj({
      name: p[0],
      fontname: p[1] || 'Plus Jakarta Sans',
      fontsize: p[2] !== undefined && p[2] !== '' ? Number(p[2]) : 48,
      primaryColour: p[3] || '&H00FAFAFA',
      secondaryColour: p[4] || '&H0052525B',
      outlineColour: p[5] || '&H0009090B',
      backColour: p[6] || '&H8009090B',
      bold: flag(p[7]),
      italic: flag(p[8]),
      underline: flag(p[9]),
      strikeOut: flag(p[10]),
      scaleX: p[11] !== undefined && p[11] !== '' ? Number(p[11]) : 100,
      scaleY: p[12] !== undefined && p[12] !== '' ? Number(p[12]) : 100,
      spacing: p[13] !== undefined && p[13] !== '' ? Number(p[13]) : 0,
      angle: p[14] !== undefined && p[14] !== '' ? Number(p[14]) : 0,
      borderStyle: p[15] !== undefined && p[15] !== '' ? Number(p[15]) : 1,
      outline: p[16] !== undefined && p[16] !== '' ? Number(p[16]) : 2,
      shadow: p[17] !== undefined && p[17] !== '' ? Number(p[17]) : 0,
      alignment: p[18] !== undefined && p[18] !== '' ? Number(p[18]) : 2,
      marginL: p[19] !== undefined && p[19] !== '' ? Number(p[19]) : 20,
      marginR: p[20] !== undefined && p[20] !== '' ? Number(p[20]) : 20,
      marginV: p[21] !== undefined && p[21] !== '' ? Number(p[21]) : 24,
      encoding: p[22] !== undefined && p[22] !== '' ? Number(p[22]) : 1,
    });
  }

  function serializeStyle(raw) {
    const s = normalizeStyleObj(raw) || parseStyleLine('Style: Default,Plus Jakarta Sans,48,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,2,0,2,20,20,24,1');
    return 'Style: ' + [s.name, s.fontname, s.fontsize, s.primaryColour, s.secondaryColour, s.outlineColour, s.backColour,
      s.bold ? -1 : 0, s.italic ? -1 : 0, s.underline ? -1 : 0, s.strikeOut ? -1 : 0,
      s.scaleX, s.scaleY, s.spacing, s.angle, s.borderStyle, s.outline, s.shadow,
      s.alignment, s.marginL, s.marginR, s.marginV, s.encoding].join(',');
  }

  function uniqueName(desired, existing) {
    const base = cleanStr(desired, 'New style');
    const set = new Set(existing.map((n) => n.toLowerCase()));
    if (!set.has(base.toLowerCase())) return base;
    const stem = base.replace(/\\s*\\(\\d+\\)$/, '').trim();
    let i = 2;
    while (set.has((stem + ' (' + i + ')').toLowerCase())) i++;
    return stem + ' (' + i + ')';
  }

  function assToRgba(ass) {
    const c = cleanColor(ass, '&H00FFFFFF').replace(/^&H/i, '').padStart(8, '0').slice(-8);
    const aa = parseInt(c.slice(0, 2), 16) || 0;
    const bb = parseInt(c.slice(2, 4), 16) || 0;
    const gg = parseInt(c.slice(4, 6), 16) || 0;
    const rr = parseInt(c.slice(6, 8), 16) || 0;
    const hex = '#' + [rr, gg, bb].map((n) => n.toString(16).padStart(2, '0')).join('');
    return { hex, alpha: aa, rgba: 'rgba(' + rr + ',' + gg + ',' + bb + ',' + (1 - aa / 255).toFixed(2) + ')' };
  }

  function rgbaToAss(hex, alpha) {
    const h = String(hex || '#FFFFFF').replace('#', '').padEnd(6, 'F').slice(0, 6).toUpperCase();
    const safeAlpha = Math.round(num(alpha, 0, 0, 255));
    return '&H' + safeAlpha.toString(16).padStart(2, '0').toUpperCase() + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2);
  }

  function parseScriptInfoMap() {
    const map = {};
    const lines = rawDoc.split(/\\r?\\n/);
    let inInfo = false;
    for (const l of lines) {
      const t = l.trim();
      if (t.startsWith('[')) { inInfo = t.toLowerCase() === '[script info]'; continue; }
      if (inInfo && !t.startsWith(';') && t.includes(':')) {
        const idx = t.indexOf(':');
        map[t.slice(0, idx).trim()] = t.slice(idx + 1).trim();
      }
    }
    return map;
  }

  function writeSection(sectionName, replacementLines) {
    const lines = rawDoc.split(/\\r?\\n/);
    const out = [];
    let inTarget = false;
    let replaced = false;
    for (const l of lines) {
      const t = l.trim();
      if (t.startsWith('[')) {
        if (inTarget && !replaced) { out.push(...replacementLines); replaced = true; }
        inTarget = t.toLowerCase() === sectionName.toLowerCase();
        out.push(l);
        if (inTarget) { out.push(...replacementLines); replaced = true; }
        continue;
      }
      if (!inTarget) out.push(l);
    }
    if (!replaced) out.push('', sectionName, ...replacementLines);
    window.vscodeApi.postMessage({ type: 'updateSubtitleContent', content: out.join('\\n') });
  }

  function renderLists() {
    const renderSide = (elId, list, selIdx, onSelect) => {
      const el = document.getElementById(elId);
      const frag = document.createDocumentFragment();
      list.forEach((s, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'style-item' + (i === selIdx ? ' active' : '');
        const span = document.createElement('span');
        span.className = 'mono';
        span.textContent = s.name;
        btn.appendChild(span);
        btn.addEventListener('click', () => onSelect(i));
        frag.appendChild(btn);
      });
      el.replaceChildren(frag);
    };
    renderSide('libStyleList', libraryStyles, selLibIdx, (i) => { selLibIdx = i; renderLists(); });
    renderSide('scriptStyleList', scriptStyles, selScriptIdx, (i) => { selScriptIdx = i; renderLists(); });
  }

  function saveScriptStyles() {
    const header = 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding';
    writeSection('[V4+ Styles]', [header, ...scriptStyles.map(serializeStyle)]);
  }

  function saveLibrary() {
    window.vscodeApi.postMessage({ type: 'saveStyleLibrary', styles: libraryStyles.map(serializeStyle) });
  }

  function openStyleEditor(side, mode) {
    const list = side === 'library' ? libraryStyles : scriptStyles;
    const idx = side === 'library' ? selLibIdx : selScriptIdx;
    const base = mode === 'new'
      ? parseStyleLine('Style: New style,Plus Jakarta Sans,56,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,1,2,48,48,64,1')
      : Object.assign({}, list[idx]);
    if (!base || !base.name) return;
    if (mode === 'copy') base.name = base.name + ' Copy';
    editorSession = { side, mode, idx, draft: base };
    document.getElementById('styleEditorTitle').textContent = mode.toUpperCase() + ' Style (' + side + ')';
    const form = document.getElementById('styleEditorForm');
    ['name','fontname','fontsize','encoding','marginL','marginR','marginV','outline','shadow','borderStyle','scaleX','scaleY','angle','spacing'].forEach((k) => {
      if (form.elements[k]) form.elements[k].value = base[k];
    });
    ['bold','italic','underline','strikeOut'].forEach((k) => { form.elements[k].checked = Boolean(base[k]); });

    const cCont = document.getElementById('colorControlsContainer');
    const cFrag = document.createDocumentFragment();
    [['primaryColour','Primary'],['secondaryColour','Secondary'],['outlineColour','Outline'],['backColour','Shadow']].forEach(([key, label]) => {
      const info = assToRgba(base[key]);
      const card = document.createElement('div');
      card.className = 'color-card';

      const lbl = document.createElement('span');
      lbl.textContent = label;

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.value = info.hex;

      const alphaInput = document.createElement('input');
      alphaInput.type = 'range';
      alphaInput.min = '0';
      alphaInput.max = '255';
      alphaInput.value = String(info.alpha);

      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.className = 'mono';
      hexInput.value = base[key];

      const syncFromPickers = () => {
        editorSession.draft[key] = rgbaToAss(colorInput.value, Number(alphaInput.value));
        hexInput.value = editorSession.draft[key];
        updatePreview();
      };
      colorInput.addEventListener('input', syncFromPickers);
      alphaInput.addEventListener('input', syncFromPickers);
      hexInput.addEventListener('input', () => {
        editorSession.draft[key] = cleanColor(hexInput.value, editorSession.draft[key]);
        updatePreview();
      });

      card.append(lbl, colorInput, alphaInput, hexInput);
      cFrag.appendChild(card);
    });
    cCont.replaceChildren(cFrag);

    const aGrid = document.getElementById('alignmentGrid');
    const aFrag = document.createDocumentFragment();
    [7,8,9,4,5,6,1,2,3].forEach((n) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'align-cell' + (base.alignment === n ? ' active' : '');
      btn.textContent = String(n);
      btn.addEventListener('click', () => {
        editorSession.draft.alignment = n;
        aGrid.querySelectorAll('.align-cell').forEach((x) => x.classList.toggle('active', x === btn));
        updatePreview();
      });
      aFrag.appendChild(btn);
    });
    aGrid.replaceChildren(aFrag);

    updatePreview();
    document.getElementById('styleEditorModal').classList.remove('hidden');
  }

  function updatePreview() {
    if (!editorSession) return;
    const d = editorSession.draft;
    const txt = document.getElementById('stylePreviewText');
    txt.textContent = document.getElementById('previewSampleInput').value || 'Sample Subtitle';
    txt.style.fontFamily = d.fontname;
    txt.style.fontSize = Math.min(40, Math.max(14, Math.round(d.fontsize * 0.5))) + 'px';
    txt.style.fontWeight = d.bold ? '700' : '400';
    txt.style.fontStyle = d.italic ? 'italic' : 'normal';
    txt.style.textDecoration = [d.underline ? 'underline' : '', d.strikeOut ? 'line-through' : ''].filter(Boolean).join(' ') || 'none';
    txt.style.color = assToRgba(d.primaryColour).rgba;
    const outCol = assToRgba(d.outlineColour).rgba;
    const shdCol = assToRgba(d.backColour).rgba;
    const ow = Math.min(4, Math.max(0, Number(d.outline) || 0));
    const sw = Math.min(8, Math.max(0, Number(d.shadow) || 0));
    const shadows = ow > 0 ? ['-' + ow + 'px -' + ow + 'px 0 ' + outCol, ow + 'px -' + ow + 'px 0 ' + outCol, '-' + ow + 'px ' + ow + 'px 0 ' + outCol, ow + 'px ' + ow + 'px 0 ' + outCol] : [];
    if (sw > 0) shadows.push(sw + 'px ' + sw + 'px 2px ' + shdCol);
    txt.style.textShadow = shadows.length ? shadows.join(', ') : 'none';
    txt.style.letterSpacing = d.spacing + 'px';
    txt.style.transform = 'scale(' + (d.scaleX / 100) + ',' + (d.scaleY / 100) + ') rotate(' + (-d.angle) + 'deg)';
  }

  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById(b.getAttribute('data-close')).classList.add('hidden');
  }));

  document.getElementById('scriptPropsBtn').addEventListener('click', () => {
    const map = parseScriptInfoMap();
    const form = document.getElementById('scriptPropsForm');
    ['Title','Original Script','Original Translation','Original Editing','Original Timing','PlayResX','PlayResY','YCbCr Matrix','WrapStyle'].forEach((k) => {
      if (form.elements[k]) form.elements[k].value = map[k] || (k === 'PlayResX' ? '1920' : k === 'PlayResY' ? '1080' : '');
    });
    document.getElementById('scriptPropsModal').classList.remove('hidden');
  });

  document.getElementById('scriptPropsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const lines = ['ScriptType: v4.00+', 'ScaledBorderAndShadow: yes'];
    fd.forEach((v, k) => lines.push(k + ': ' + v));
    writeSection('[Script Info]', lines);
    document.getElementById('scriptPropsModal').classList.add('hidden');
  });

  document.getElementById('presetStylesBtn').addEventListener('click', () => {
    renderLists();
    document.getElementById('presetStylesModal').classList.remove('hidden');
  });

  document.querySelectorAll('.arrange-col button').forEach((btn) => btn.addEventListener('click', () => {
    const side = btn.closest('.arrange-col').getAttribute('data-side');
    const action = btn.getAttribute('data-arrange');
    const list = side === 'library' ? libraryStyles : scriptStyles;
    let idx = side === 'library' ? selLibIdx : selScriptIdx;
    if (list.length < 2) return;
    if (action === 'sort') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (action === 'up' && idx > 0) { [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]]; idx--; }
    else if (action === 'down' && idx < list.length - 1) { [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]]; idx++; }
    else if (action === 'top' && idx > 0) { list.unshift(list.splice(idx, 1)[0]); idx = 0; }
    else if (action === 'bottom' && idx < list.length - 1) { list.push(list.splice(idx, 1)[0]); idx = list.length - 1; }
    if (side === 'library') { selLibIdx = idx; saveLibrary(); } else { selScriptIdx = idx; saveScriptStyles(); }
    renderLists();
  }));

  document.querySelectorAll('.style-actions button').forEach((btn) => btn.addEventListener('click', () => {
    const side = btn.closest('.style-actions').getAttribute('data-side');
    const action = btn.getAttribute('data-action');
    if (action === 'new' || action === 'edit' || action === 'copy') return openStyleEditor(side, action);
    if (action === 'delete') {
      if (side === 'library') { libraryStyles.splice(selLibIdx, 1); selLibIdx = Math.max(0, selLibIdx - 1); saveLibrary(); }
      else { scriptStyles.splice(selScriptIdx, 1); selScriptIdx = Math.max(0, selScriptIdx - 1); saveScriptStyles(); }
      return renderLists();
    }
    if (action === 'transfer') {
      const src = side === 'library' ? libraryStyles[selLibIdx] : scriptStyles[selScriptIdx];
      if (!src) return;
      const target = side === 'library' ? scriptStyles : libraryStyles;
      const clone = Object.assign({}, src, { name: uniqueName(src.name, target.map((s) => s.name)) });
      target.push(clone);
      if (side === 'library') { selScriptIdx = target.length - 1; saveScriptStyles(); }
      else { selLibIdx = target.length - 1; saveLibrary(); }
      renderLists();
    }
  }));

  document.getElementById('styleEditorForm').addEventListener('input', () => {
    if (!editorSession) return;
    const form = document.getElementById('styleEditorForm');
    editorSession.draft.name = cleanStr(form.elements['name'].value, editorSession.draft.name);
    editorSession.draft.fontname = cleanStr(form.elements['fontname'].value, 'Plus Jakarta Sans');
    const bounds = {
      fontsize: [6, 300, 48], encoding: [0, 255, 1], marginL: [0, 2000, 20],
      marginR: [0, 2000, 20], marginV: [0, 2000, 24], outline: [0, 50, 2],
      shadow: [0, 50, 0], borderStyle: [1, 3, 1], scaleX: [1, 1000, 100],
      scaleY: [1, 1000, 100], angle: [-360, 360, 0], spacing: [-50, 200, 0],
    };
    Object.keys(bounds).forEach((k) => {
      const [minV, maxV, fb] = bounds[k];
      editorSession.draft[k] = num(form.elements[k].value, fb, minV, maxV);
    });
    ['bold','italic','underline','strikeOut'].forEach((k) => { editorSession.draft[k] = form.elements[k].checked; });
    updatePreview();
  });

  document.getElementById('styleEditorForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const list = editorSession.side === 'library' ? libraryStyles : scriptStyles;
    const others = editorSession.mode === 'edit' ? list.filter((_, i) => i !== editorSession.idx).map((s) => s.name) : list.map((s) => s.name);
    const normalized = normalizeStyleObj(editorSession.draft);
    if (!normalized) return;
    normalized.name = uniqueName(normalized.name, others);
    if (editorSession.mode === 'edit') list[editorSession.idx] = normalized;
    else list.push(normalized);
    if (editorSession.side === 'library') saveLibrary(); else saveScriptStyles();
    renderLists();
    document.getElementById('styleEditorModal').classList.add('hidden');
  });

  document.getElementById('previewSampleInput').addEventListener('input', updatePreview);
  document.getElementById('togglePreviewBgBtn').addEventListener('click', () => {
    previewChecker = !previewChecker;
    document.getElementById('stylePreviewStage').classList.toggle('checker', previewChecker);
  });
  document.getElementById('importLibBtn').addEventListener('click', () => window.vscodeApi.postMessage({ type: 'importStyleLibrary' }));
  document.getElementById('exportLibBtn').addEventListener('click', () => window.vscodeApi.postMessage({ type: 'exportStyleLibrary' }));

  window.assModals = {
    syncContent(content, format) {
      rawDoc = String(content || '');
      docFormat = format || 'ass';
      scriptStyles = rawDoc
        .split(/\\r?\\n/)
        .filter((l) => l.startsWith('Style:'))
        .map(parseStyleLine)
        .filter(Boolean);
      renderLists();
    },
    setLibrary(lines) {
      libraryStyles = (Array.isArray(lines) ? lines : [])
        .map((l) => (typeof l === 'string' ? parseStyleLine(l) : normalizeStyleObj(l)))
        .filter(Boolean);
      renderLists();
    },
    mergeLibrary(lines) {
      (Array.isArray(lines) ? lines : []).forEach((l) => {
        const s = typeof l === 'string' ? parseStyleLine(l) : normalizeStyleObj(l);
        if (!s) return;
        s.name = uniqueName(s.name, libraryStyles.map((x) => x.name));
        libraryStyles.push(s);
      });
      saveLibrary();
      renderLists();
    }
  };
})();`;

  const webviewJs = `const vscode = acquireVsCodeApi();
window.vscodeApi = vscode;
const videoStage = document.getElementById('videoStage');
const videoEl = document.getElementById('videoEl');
const decodedVideoCanvas = document.getElementById('decodedVideoCanvas');
const assCanvas = document.getElementById('assCanvas');
const playBtn = document.getElementById('playBtn');
const seeker = document.getElementById('seeker');
const timecode = document.getElementById('timecode');
const audioDuration = document.getElementById('audioDuration');
const overlay = document.getElementById('subtitleOverlay');
const assRows = document.getElementById('assRows');
const lineCount = document.getElementById('lineCount');
const formatLabel = document.getElementById('formatLabel');
const canvas = document.getElementById('waveformCanvas');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomLevelEl = document.getElementById('zoomLevel');
const filterInput = document.getElementById('filterInput');
const formatSelect = document.getElementById('formatSelect');
const gridView = document.getElementById('gridView');
const codeView = document.getElementById('codeView');
const codeViewTitle = document.getElementById('codeViewTitle');
const codeOutput = document.getElementById('codeOutput');
const copyCodeBtn = document.getElementById('copyCodeBtn');
const workbenchGrid = document.getElementById('workbenchGrid');
const colResizer = document.getElementById('colResizer');
const rowResizer = document.getElementById('rowResizer');
const prevLineBtn = document.getElementById('prevLineBtn');
const playCurrentLineBtn = document.getElementById('playCurrentLineBtn');
const nextLineBtn = document.getElementById('nextLineBtn');
const frameJumpInput = document.getElementById('frameJumpInput');
const fpsReadout = document.getElementById('fpsReadout');
const toggleFfmpegLogBtn = document.getElementById('toggleFfmpegLogBtn');
const ffmpegLogCount = document.getElementById('ffmpegLogCount');
const ffmpegLogPanel = document.getElementById('ffmpegLogPanel');
const ffmpegLogEntries = document.getElementById('ffmpegLogEntries');
const clearFfmpegLogBtn = document.getElementById('clearFfmpegLogBtn');
const closeFfmpegLogBtn = document.getElementById('closeFfmpegLogBtn');
const mediaErrorOverlay = document.getElementById('mediaErrorOverlay');
const mediaErrorTitle = document.getElementById('mediaErrorTitle');
const mediaErrorDetail = document.getElementById('mediaErrorDetail');
const transcodeFallbackBtn = document.getElementById('transcodeFallbackBtn');
const errorViewLogBtn = document.getElementById('errorViewLogBtn');

let docFormat = 'ass';
let rawDocumentText = '';
let activeTab = 'grid';
let searchQuery = '';
let parsedRows = [];
let waveformPeaks = [];
let durationMs = 16000;
let playheadMs = 0;
let videoFps = 23.976;
let selectedLineNumber = 1;
let lastMediaCodecs = null;
let lineStopAtMs = null;
let linePlayRafId = 0;
let linePlayLastTs = 0;
let ffmpegLogs = [];
let webCodecsPlayer = null;
let activeMediaEngine = 'html5';
let jassubInstance = null;
let jassubReady = false;
let jassubFallbackMode = false;
let lastJassubTrack = '';
let lastJassubTimeSync = 0;
let jassubLoadPromise = null;
let lastJassubSize = null;
let jassubWorkerBlobUrl = null;

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const ZOOM_BUTTON_STEPS = [1, 2, 4, 8];
let waveformZoom = 1;
let viewStartMs = 0;
let dragSession = null;

function createTrashSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p1 = document.createElementNS(ns, 'polyline');
  p1.setAttribute('points', '3 6 5 6 21 6');
  const p2 = document.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2');
  svg.append(p1, p2);
  return svg;
}

function getViewport() {
  const safeDur = Math.max(1000, durationMs);
  const windowMs = safeDur / waveformZoom;
  const maxStart = Math.max(0, safeDur - windowMs);
  const startMs = waveformZoom <= 1 ? 0 : Math.max(0, Math.min(maxStart, viewStartMs));
  viewStartMs = startMs;
  return { safeDur, windowMs, startMs, endMs: startMs + windowMs, maxStart };
}

function updateZoomControls() {
  if (zoomLevelEl) {
    zoomLevelEl.textContent = Number.isInteger(waveformZoom)
      ? waveformZoom + 'x'
      : waveformZoom.toFixed(1) + 'x';
  }
  if (zoomOutBtn) zoomOutBtn.disabled = waveformZoom <= MIN_ZOOM;
  if (zoomInBtn) zoomInBtn.disabled = waveformZoom >= MAX_ZOOM;
  if (canvas) canvas.classList.toggle('zoomed', waveformZoom > 1);
}

function applyZoomAnchored(nextZoomRaw, anchorRatio) {
  const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
  const clampedRatio = Math.max(0, Math.min(1, anchorRatio));
  const vp = getViewport();
  const anchorMs = vp.startMs + clampedRatio * vp.windowMs;
  waveformZoom = nextZoom;
  const nextWindow = vp.safeDur / waveformZoom;
  const nextMax = Math.max(0, vp.safeDur - nextWindow);
  viewStartMs =
    waveformZoom <= 1
      ? 0
      : Math.max(0, Math.min(nextMax, anchorMs - clampedRatio * nextWindow));
  updateZoomControls();
  drawPeaks();
}

function stepZoomButton(direction) {
  const target =
    direction === 'in'
      ? ZOOM_BUTTON_STEPS.find((z) => z > waveformZoom + 0.05) || MAX_ZOOM
      : [...ZOOM_BUTTON_STEPS].reverse().find((z) => z < waveformZoom - 0.05) || MIN_ZOOM;
  const vp = getViewport();
  const playheadInView = playheadMs >= vp.startMs && playheadMs <= vp.endMs;
  const ratio = playheadInView ? (playheadMs - vp.startMs) / Math.max(1, vp.windowMs) : 0.5;
  applyZoomAnchored(target, ratio);
}

if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => stepZoomButton('out'));
if (zoomInBtn) zoomInBtn.addEventListener('click', () => stepZoomButton('in'));
updateZoomControls();

function hideMediaError() {
  if (mediaErrorOverlay) mediaErrorOverlay.classList.add('hidden');
  if (transcodeFallbackBtn) {
    transcodeFallbackBtn.disabled = false;
    transcodeFallbackBtn.textContent = 'Transcode Fallback (H.264 / AAC)';
  }
}

function showMediaError(title, detail, canFallback) {
  if (mediaErrorTitle) mediaErrorTitle.textContent = title || 'Playback decode error';
  if (mediaErrorDetail) mediaErrorDetail.textContent = detail || '';
  if (transcodeFallbackBtn) {
    transcodeFallbackBtn.classList.toggle('hidden', canFallback === false);
    transcodeFallbackBtn.disabled = false;
    transcodeFallbackBtn.textContent = 'Transcode Fallback (H.264 / AAC)';
  }
  if (mediaErrorOverlay) mediaErrorOverlay.classList.remove('hidden');
}

document.getElementById('loadMediaBtn').addEventListener('click', () => {
  hideMediaError();
  vscode.postMessage({ type: 'openMediaDialog' });
});

if (transcodeFallbackBtn) {
  transcodeFallbackBtn.addEventListener('click', () => {
    transcodeFallbackBtn.disabled = true;
    transcodeFallbackBtn.textContent = 'Transcoding H.264 / AAC...';
    if (mediaStatus) mediaStatus.textContent = '· Transcoding fallback...';
    vscode.postMessage({ type: 'requestTranscodeFallback' });
  });
}

if (errorViewLogBtn && ffmpegLogPanel) {
  errorViewLogBtn.addEventListener('click', () => {
    ffmpegLogPanel.classList.remove('hidden');
  });
}

document.getElementById('splitRawBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'openRawSplit' });
});

document.getElementById('askCopilotBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'askCopilot' });
});

document.getElementById('openSubBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'openSubtitleFile' });
});

document.getElementById('saveSubBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'saveSubtitleFile', content: rawDocumentText });
});

document.getElementById('addLineBtn').addEventListener('click', () => {
  addSubtitleLine();
});

if (filterInput) {
  filterInput.addEventListener('input', () => {
    searchQuery = filterInput.value || '';
    renderGrid();
  });
}

if (formatSelect) {
  formatSelect.addEventListener('change', () => {
    const nextFmt = formatSelect.value;
    if (nextFmt === 'ass' || nextFmt === 'srt' || nextFmt === 'vtt') {
      docFormat = nextFmt;
      if (formatLabel) formatLabel.textContent = docFormat.toUpperCase();
      renderActiveView();
    }
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab') || 'grid';
    activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderActiveView();
  });
});

if (copyCodeBtn) {
  copyCodeBtn.addEventListener('click', async () => {
    const text = codeOutput ? codeOutput.textContent || '' : '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      copyCodeBtn.textContent = 'Copied';
      setTimeout(() => { copyCodeBtn.textContent = 'Copy'; }, 1400);
    } catch {}
  });
}

const mediaStatus = document.getElementById('mediaStatus');

function hasActiveMedia() {
  return Boolean(webCodecsPlayer || videoEl.src);
}

function isMediaPaused() {
  return webCodecsPlayer ? !webCodecsPlayer.isPlaying : videoEl.paused;
}

function getMediaTime() {
  return webCodecsPlayer ? webCodecsPlayer.currentTime : videoEl.currentTime;
}

function loadJassubRuntime() {
  if (typeof window.JASSUB === 'function') return Promise.resolve(window.JASSUB);
  if (jassubLoadPromise) return jassubLoadPromise;
  const moduleUri = videoStage && videoStage.getAttribute('data-jassub-uri');
  if (!moduleUri) return Promise.reject(new Error('JASSUB module URI is missing'));
  jassubLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-jassub="1"]');
    const script = existing || document.createElement('script');
    script.type = 'module';
    script.src = moduleUri;
    script.dataset.jassub = '1';
    script.onload = () => {
      if (typeof window.JASSUB === 'function') resolve(window.JASSUB);
      else {
        jassubLoadPromise = null;
        reject(new Error('JASSUB module loaded without exposing its constructor'));
      }
    };
    script.onerror = () => {
      jassubLoadPromise = null;
      reject(new Error('Failed to load the JASSUB webview module'));
    };
    if (!existing) document.head.appendChild(script);
  });
  return jassubLoadPromise;
}

function getJassubVideoSize() {
  if (webCodecsPlayer && decodedVideoCanvas.width > 0 && decodedVideoCanvas.height > 0) {
    return { width: decodedVideoCanvas.width, height: decodedVideoCanvas.height };
  }
  if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
    return { width: videoEl.videoWidth, height: videoEl.videoHeight };
  }
  return { width: 1920, height: 1080 };
}

function renderJassubAt(timeSeconds) {
  if (!jassubInstance || !jassubReady) return;
  const dimensions = getJassubVideoSize();
  jassubInstance.manualRender({
    expectedDisplayTime: performance.now(),
    width: dimensions.width,
    height: dimensions.height,
    mediaTime: Math.max(0, timeSeconds),
  }, true).catch((error) => {
    console.error('JASSUB render failed:', error);
    enableDomSubtitleFallback();
  });
}

function updateJassubTrack(assText) {
  if (!jassubInstance || !jassubReady) return;
  lastJassubTrack = assText;
  jassubInstance.renderer.setTrack(assText)
    .then(() => renderJassubAt(playheadMs / 1000))
    .catch((error) => {
      console.error('JASSUB track update failed:', error);
      enableDomSubtitleFallback();
    });
}

function seekMedia(timeSeconds) {
  if (webCodecsPlayer) {
    void webCodecsPlayer.seek(timeSeconds).catch((err) => {
      if (err && err.name === 'AbortError') return;
      showMediaError('WebCodecs seek failed', err && err.message ? err.message : String(err), true);
    });
  } else if (videoEl.src) {
    videoEl.currentTime = timeSeconds;
  }
}

function playMedia() {
  if (webCodecsPlayer) {
    const result = webCodecsPlayer.play();
    playBtn.textContent = 'Pause';
    renderJassubAt(webCodecsPlayer.currentTime);
    return result;
  }
  return videoEl.play();
}

function pauseMedia() {
  if (webCodecsPlayer) {
    webCodecsPlayer.pause();
    playBtn.textContent = 'Play';
    renderJassubAt(webCodecsPlayer.currentTime);
  } else videoEl.pause();
}

function setLinePlayIndicator(active) {
  if (playCurrentLineBtn) {
    playCurrentLineBtn.classList.toggle('is-line-playing', active);
  }
}

function stopLinePlaybackLoop() {
  if (linePlayRafId) {
    cancelAnimationFrame(linePlayRafId);
    linePlayRafId = 0;
  }
  linePlayLastTs = 0;
  lineStopAtMs = null;
  setLinePlayIndicator(false);
}

function finishLinePlaybackAt(targetMs) {
  stopLinePlaybackLoop();
  if (hasActiveMedia() && !isMediaPaused()) pauseMedia();
  playheadMs = Math.max(0, Math.min(durationMs, Math.round(targetMs)));
  seeker.value = String(playheadMs / 1000);
  seekMedia(playheadMs / 1000);
  renderSyncedViews();
  publishState();
}

function startLinePlaybackLoop() {
  if (linePlayRafId) cancelAnimationFrame(linePlayRafId);
  linePlayLastTs = performance.now();
  const tick = (now) => {
    if (lineStopAtMs === null) {
      linePlayRafId = 0;
      return;
    }
    if (hasActiveMedia()) {
      const currentVidMs = Math.round(getMediaTime() * 1000);
      playheadMs = currentVidMs;
      seeker.value = String(getMediaTime());
      renderSyncedViews();
      if (currentVidMs >= lineStopAtMs || (activeMediaEngine === 'html5' && videoEl.ended)) {
        finishLinePlaybackAt(lineStopAtMs);
        return;
      }
    } else {
      const dt = Math.max(0, now - linePlayLastTs);
      linePlayLastTs = now;
      playheadMs = Math.min(durationMs, Math.round(playheadMs + dt));
      seeker.value = String(playheadMs / 1000);
      renderSyncedViews();
      if (playheadMs >= lineStopAtMs) {
        finishLinePlaybackAt(lineStopAtMs);
        return;
      }
    }
    linePlayRafId = requestAnimationFrame(tick);
  };
  linePlayRafId = requestAnimationFrame(tick);
}

function stepToLine(delta) {
  if (!parsedRows.length) return;
  stopLinePlaybackLoop();
  if (hasActiveMedia() && !isMediaPaused()) pauseMedia();
  let curIdx = parsedRows.findIndex((r) => r.lineNumber === selectedLineNumber);
  if (curIdx === -1) {
    curIdx = parsedRows.findIndex((r) => playheadMs >= r.startMs && playheadMs <= r.endMs);
  }
  if (curIdx === -1) curIdx = 0;
  const nextIdx = Math.max(0, Math.min(parsedRows.length - 1, curIdx + delta));
  const target = parsedRows[nextIdx];
  if (!target) return;
  selectedLineNumber = target.lineNumber;
  seekFromMs(target.startMs);
}

function renderFfmpegLogs() {
  if (ffmpegLogCount) ffmpegLogCount.textContent = String(ffmpegLogs.length);
  if (!ffmpegLogEntries) return;
  const frag = document.createDocumentFragment();
  if (ffmpegLogs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ffmpeg-log-item';
    empty.textContent = 'No FFmpeg CLI steps recorded yet.';
    frag.appendChild(empty);
  } else {
    ffmpegLogs.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'ffmpeg-log-item' + (entry.level === 'error' ? ' error' : entry.level === 'warn' ? ' warn' : '');
      const head = document.createElement('div');
      head.textContent = '[' + (entry.timestamp || '') + '] [' + (entry.stage || 'ffmpeg') + '] ' + (entry.detail || '');
      item.appendChild(head);
      if (entry.command) {
        const cmdEl = document.createElement('div');
        cmdEl.className = 'ffmpeg-log-cmd';
        cmdEl.textContent = '$ ' + entry.command;
        item.appendChild(cmdEl);
      }
      frag.appendChild(item);
    });
  }
  ffmpegLogEntries.replaceChildren(frag);
}

function appendFfmpegLogs(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return;
  entries.forEach((entry) => {
    ffmpegLogs.push(entry);
    const msg = '[ASS Studio][FFmpeg][' + (entry.stage || 'cli') + '] ' + (entry.detail || '') + (entry.command ? ' | CMD: ' + entry.command : '');
    if (entry.level === 'error') {
      console.error(msg);
      if (ffmpegLogPanel) ffmpegLogPanel.classList.remove('hidden');
    } else if (entry.level === 'warn') {
      console.warn(msg);
    } else {
      console.log(msg);
    }
  });
  renderFfmpegLogs();
}

if (toggleFfmpegLogBtn && ffmpegLogPanel) {
  toggleFfmpegLogBtn.addEventListener('click', () => {
    ffmpegLogPanel.classList.toggle('hidden');
  });
}
if (closeFfmpegLogBtn && ffmpegLogPanel) {
  closeFfmpegLogBtn.addEventListener('click', () => {
    ffmpegLogPanel.classList.add('hidden');
  });
}
if (clearFfmpegLogBtn) {
  clearFfmpegLogBtn.addEventListener('click', () => {
    ffmpegLogs = [];
    renderFfmpegLogs();
  });
}
renderFfmpegLogs();

function commitFrameJump() {
  if (!frameJumpInput) return;
  const parsed = Number(frameJumpInput.value);
  if (Number.isFinite(parsed) && parsed >= 0) {
    const safeFps = videoFps > 0 ? videoFps : 23.976;
    seekFromMs(Math.round((parsed / safeFps) * 1000));
  } else {
    const safeFps = videoFps > 0 ? videoFps : 23.976;
    frameJumpInput.value = String(Math.round((playheadMs / 1000) * safeFps));
  }
}

if (frameJumpInput) {
  frameJumpInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFrameJump();
      frameJumpInput.blur();
    } else if (e.key === 'Escape') {
      const safeFps = videoFps > 0 ? videoFps : 23.976;
      frameJumpInput.value = String(Math.round((playheadMs / 1000) * safeFps));
      frameJumpInput.blur();
    }
  });
  frameJumpInput.addEventListener('blur', () => {
    commitFrameJump();
  });
}

if (prevLineBtn) prevLineBtn.addEventListener('click', () => stepToLine(-1));
if (nextLineBtn) nextLineBtn.addEventListener('click', () => stepToLine(1));

if (playCurrentLineBtn) {
  playCurrentLineBtn.addEventListener('click', () => {
    if (!parsedRows.length) return;
    let target = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
    if (!target) {
      target = parsedRows.find((r) => playheadMs >= r.startMs && playheadMs <= r.endMs) || parsedRows[0];
    }
    if (!target) return;
    selectedLineNumber = target.lineNumber;
    const stopTarget = Math.max(target.startMs + 50, target.endMs);
    stopLinePlaybackLoop();
    lineStopAtMs = stopTarget;
    setLinePlayIndicator(true);
    playheadMs = Math.max(0, Math.min(durationMs, Math.round(target.startMs)));
    seeker.value = String(playheadMs / 1000);
    if (hasActiveMedia()) {
      seekMedia(playheadMs / 1000);
      Promise.resolve(playMedia()).catch((err) => {
        stopLinePlaybackLoop();
        if (mediaStatus) {
          mediaStatus.textContent = '· Playback blocked (' + (err && err.name ? err.name : 'error') + ')';
        }
      });
    }
    renderSyncedViews();
    publishState();
    startLinePlaybackLoop();
  });
}

function wirePaneResizer(el, axis) {
  if (!el || !workbenchGrid) return;
  let dragging = false;
  el.addEventListener('pointerdown', (e) => {
    dragging = true;
    el.classList.add('active');
    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch {}
    }
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = workbenchGrid.getBoundingClientRect();
    if (axis === 'col' && rect.width > 0) {
      const pct = Math.max(25, Math.min(75, ((e.clientX - rect.left) / rect.width) * 100));
      document.documentElement.style.setProperty('--top-left-pct', pct.toFixed(2) + '%');
      drawPeaks();
    } else if (axis === 'row' && rect.height > 0) {
      const pct = Math.max(28, Math.min(74, ((e.clientY - rect.top) / rect.height) * 100));
      document.documentElement.style.setProperty('--top-row-pct', pct.toFixed(2) + '%');
      drawPeaks();
    }
  });
  const stopDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('active');
    if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) {
      try { el.releasePointerCapture(e.pointerId); } catch {}
    }
    drawPeaks();
  };
  el.addEventListener('pointerup', stopDrag);
  el.addEventListener('pointercancel', stopDrag);
  el.addEventListener('dblclick', () => {
    document.documentElement.style.setProperty(
      axis === 'col' ? '--top-left-pct' : '--top-row-pct',
      axis === 'col' ? '50%' : '48%'
    );
    drawPeaks();
  });
}

wirePaneResizer(colResizer, 'col');
wirePaneResizer(rowResizer, 'row');

function enableDomSubtitleFallback() {
  jassubReady = false;
  jassubFallbackMode = true;
  const workerBlobUrl = jassubWorkerBlobUrl;
  jassubWorkerBlobUrl = null;
  if (jassubInstance) {
    const instance = jassubInstance;
    jassubInstance = null;
    instance.destroy().catch((error) => {
      console.error('Could not destroy failed JASSUB instance:', error);
    }).finally(() => {
      if (workerBlobUrl) URL.revokeObjectURL(workerBlobUrl);
    });
  } else if (workerBlobUrl) {
    URL.revokeObjectURL(workerBlobUrl);
  }
  if (assCanvas) assCanvas.classList.add('hidden');
  if (overlay) overlay.classList.remove('hidden');
}

function syncAssCanvasBounds() {
  if (!videoStage || !assCanvas) return;
  const stageW = videoStage.clientWidth;
  const stageH = videoStage.clientHeight;
  if (stageW <= 0 || stageH <= 0) return;
  const dimensions = getJassubVideoSize();
  const ratio = dimensions.width / dimensions.height;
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
  assCanvas.style.left = left + 'px';
  assCanvas.style.top = top + 'px';
  assCanvas.style.width = drawW + 'px';
  assCanvas.style.height = drawH + 'px';

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pixelW = Math.max(2, Math.round(drawW * dpr));
  const pixelH = Math.max(2, Math.round(drawH * dpr));
  if (jassubInstance && jassubReady) {
    if (!lastJassubSize || lastJassubSize.width !== pixelW || lastJassubSize.height !== pixelH) {
      lastJassubSize = { width: pixelW, height: pixelH };
      jassubInstance.resize(true, pixelW, pixelH)
        .then(() => renderJassubAt(playheadMs / 1000))
        .catch((error) => {
          console.error('JASSUB resize failed:', error);
          enableDomSubtitleFallback();
        });
    } else {
      renderJassubAt(playheadMs / 1000);
    }
  }
}

async function initJassub() {
  if (!assCanvas || !videoStage) {
    enableDomSubtitleFallback();
    return;
  }
  const baseUri = videoStage.getAttribute('data-jassub-base') || '';
  const fontUri = videoStage.getAttribute('data-jassub-font') || '';
  if (!baseUri || !fontUri) {
    enableDomSubtitleFallback();
    return;
  }

  let instance = null;
  try {
    const JASSUB = await loadJassubRuntime();
    const workerUri = baseUri + 'worker/worker.js';
    const workerResponse = await fetch(workerUri);
    if (!workerResponse.ok) {
      throw new Error('Failed to fetch JASSUB worker: HTTP ' + workerResponse.status);
    }
    jassubWorkerBlobUrl = URL.createObjectURL(
      new Blob([await workerResponse.text()], { type: 'text/javascript' })
    );
    syncAssCanvasBounds();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    assCanvas.width = Math.max(320, Math.round((videoStage.clientWidth || 640) * dpr));
    assCanvas.height = Math.max(180, Math.round((videoStage.clientHeight || 360) * dpr));
    let assText = serializeAsTarget('ass');
    const fontsMap = {
        'liberation sans': fontUri,
        arial: fontUri,
        'plus jakarta sans': fontUri,
        'jetbrains mono': fontUri,
        'sans-serif': fontUri,
    };
    instance = new JASSUB({
      canvas: assCanvas,
      subContent: assText,
      availableFonts: fontsMap,
      defaultFont: 'liberation sans',
      workerUrl: jassubWorkerBlobUrl,
      wasmUrl: baseUri + 'wasm/jassub-worker.wasm',
      modernWasmUrl: baseUri + 'wasm/jassub-worker-modern.wasm',
      wasmWorkerUrl: baseUri + 'wasm/jassub-worker.js',
      modernWasmWorkerUrl: baseUri + 'wasm/jassub-worker-modern.js',
      queryFonts: false,
      prescaleFactor: 1.0,
    });
    jassubInstance = instance;
    await instance.ready;
    assText = serializeAsTarget('ass');
    await instance.renderer.setTrack(assText);
    jassubReady = true;
    jassubFallbackMode = false;
    lastJassubTrack = assText;
    assCanvas.classList.remove('hidden');
    if (overlay) overlay.classList.add('hidden');
    syncAssCanvasBounds();
    renderJassubAt(playheadMs / 1000);
  } catch (error) {
    console.error('Could not initialize JASSUB:', error);
    if (instance && !jassubInstance) jassubInstance = instance;
    enableDomSubtitleFallback();
  }
}

if (typeof ResizeObserver !== 'undefined') {
  if (canvas) new ResizeObserver(() => drawPeaks()).observe(canvas);
  if (videoStage) new ResizeObserver(() => syncAssCanvasBounds()).observe(videoStage);
} else {
  window.addEventListener('resize', () => {
    drawPeaks();
    syncAssCanvasBounds();
  });
}

playBtn.addEventListener('click', () => {
  if (!hasActiveMedia()) return;
  stopLinePlaybackLoop();
  if (isMediaPaused()) {
    Promise.resolve(playMedia()).catch((err) => {
      if (mediaStatus) {
        mediaStatus.textContent = '· Playback blocked (' + (err && err.name ? err.name : 'error') + ')';
      }
    });
  } else {
    pauseMedia();
  }
});

videoEl.addEventListener('loadedmetadata', () => {
  syncAssCanvasBounds();
});
videoEl.addEventListener('play', () => {
  if (activeMediaEngine !== 'html5') return;
  playBtn.textContent = 'Pause';
  renderJassubAt(videoEl.currentTime || 0);
});
videoEl.addEventListener('pause', () => {
  if (activeMediaEngine !== 'html5') return;
  playBtn.textContent = 'Play';
  renderJassubAt(videoEl.currentTime || 0);
  if (lineStopAtMs !== null && playheadMs < lineStopAtMs) {
    stopLinePlaybackLoop();
  }
});
videoEl.addEventListener('seeked', () => {
  if (activeMediaEngine !== 'html5') return;
  renderJassubAt(videoEl.currentTime || 0);
});
videoEl.addEventListener('ratechange', () => {
  if (activeMediaEngine !== 'html5') return;
  renderJassubAt(videoEl.currentTime || 0);
});
videoEl.addEventListener('error', () => {
  if (activeMediaEngine !== 'html5') return;
  stopLinePlaybackLoop();
  if (!videoEl.src) return;
  const err = videoEl.error;
  const codeMap = {
    1: 'MEDIA_ERR_ABORTED',
    2: 'MEDIA_ERR_NETWORK',
    3: 'MEDIA_ERR_DECODE (unsupported codec or 10-bit pixel format)',
    4: 'MEDIA_ERR_SRC_NOT_SUPPORTED (codec rejected by webview)',
  };
  const errDesc = err ? (codeMap[err.code] || ('MediaError #' + err.code)) : 'HTML5 video playback error';
  const codecPrefix = lastMediaCodecs
    ? ('Streams: ' + lastMediaCodecs.videoCodec + ' (' + lastMediaCodecs.pixFmt + ') / ' + lastMediaCodecs.audioCodec + '. ')
    : '';
  const fullDetail = codecPrefix + errDesc + (err && err.message ? ': ' + err.message : '');
  appendFfmpegLogs([{
    timestamp: new Date().toISOString().slice(11, 23),
    stage: 'decode-error',
    detail: fullDetail,
    level: 'error',
  }]);
  if (mediaStatus) mediaStatus.textContent = '· Decode error (fallback available)';
  showMediaError('Browser/webview cannot decode stream-copied video/audio', fullDetail, true);
});

seeker.addEventListener('input', () => {
  stopLinePlaybackLoop();
  playheadMs = Number(seeker.value) * 1000;
  seekMedia(Number(seeker.value));
  renderSyncedViews();
  publishState();
});

videoEl.addEventListener('timeupdate', () => {
  if (activeMediaEngine !== 'html5') return;
  playheadMs = Math.round(videoEl.currentTime * 1000);
  if (lineStopAtMs !== null && playheadMs >= lineStopAtMs) {
    finishLinePlaybackAt(lineStopAtMs);
    return;
  }
  seeker.value = String(videoEl.currentTime);
  renderSyncedViews();
  publishState();
});

function seekFromMs(ms) {
  stopLinePlaybackLoop();
  playheadMs = Math.max(0, Math.min(durationMs, Math.round(ms)));
  seeker.value = String(playheadMs / 1000);
  seekMedia(playheadMs / 1000);
  renderSyncedViews();
  publishState();
}

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const vp = getViewport();
    const isPan = e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0);
    if (isPan) {
      if (waveformZoom <= 1) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const shiftMs = (delta / Math.max(200, canvas.clientWidth)) * vp.windowMs * 0.85;
      viewStartMs = Math.max(0, Math.min(vp.maxStart, vp.startMs + shiftMs));
      drawPeaks();
      return;
    }
    if (e.deltaY === 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const factor = e.deltaY < 0 ? 1.25 : 1 / 1.25;
    const next = Number((waveformZoom * factor).toFixed(3));
    applyZoomAnchored(next < 1.04 ? 1 : next > 7.85 ? 8 : next, ratio);
  },
  { passive: false }
);

canvas.addEventListener('pointerdown', (e) => {
  if (canvas.setPointerCapture) {
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }
  const rect = canvas.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const ratio = Math.max(0, Math.min(1, clickX / Math.max(1, rect.width)));
  const vp = getViewport();
  const downMs = Math.round(vp.startMs + ratio * vp.windowMs);

  const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
  const hitTolerancePx = 9;

  if (sel && e.button === 0 && !e.shiftKey) {
    const xStart = ((sel.startMs - vp.startMs) / vp.windowMs) * rect.width;
    const xEnd = ((sel.endMs - vp.startMs) / vp.windowMs) * rect.width;
    if (Math.abs(clickX - xStart) <= hitTolerancePx) {
      dragSession = { mode: 'edge-start', lineNumber: sel.lineNumber };
      canvas.style.cursor = 'ew-resize';
      return;
    }
    if (Math.abs(clickX - xEnd) <= hitTolerancePx) {
      dragSession = { mode: 'edge-end', lineNumber: sel.lineNumber };
      canvas.style.cursor = 'ew-resize';
      return;
    }
  }

  if (waveformZoom > 1 || e.shiftKey || e.button === 1) {
    dragSession = {
      mode: 'pan-or-click',
      downX: e.clientX,
      downMs,
      downStartMs: vp.startMs,
      moved: false,
    };
    canvas.style.cursor = 'grabbing';
    return;
  }

  const clickedRow = parsedRows.find((r) => downMs >= r.startMs && downMs <= r.endMs);
  if (clickedRow && clickedRow.lineNumber !== selectedLineNumber) {
    selectedLineNumber = clickedRow.lineNumber;
    renderSyncedViews();
  }

  dragSession = { mode: 'scrub' };
  seekFromMs(downMs);
});

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const vp = getViewport();
  const ratio = Math.max(0, Math.min(1, clickX / Math.max(1, rect.width)));
  const curMs = Math.round(vp.startMs + ratio * vp.windowMs);

  if (!dragSession) {
    const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
    const hitTolerancePx = 9;
    if (sel) {
      const xStart = ((sel.startMs - vp.startMs) / vp.windowMs) * rect.width;
      const xEnd = ((sel.endMs - vp.startMs) / vp.windowMs) * rect.width;
      if (Math.abs(clickX - xStart) <= hitTolerancePx || Math.abs(clickX - xEnd) <= hitTolerancePx) {
        canvas.style.cursor = 'ew-resize';
        return;
      }
    }
    canvas.style.cursor = waveformZoom > 1 ? 'grab' : 'crosshair';
    return;
  }

  if (dragSession.mode === 'edge-start') {
    canvas.style.cursor = 'ew-resize';
    const row = parsedRows.find((r) => r.lineNumber === dragSession.lineNumber);
    if (!row) return;
    const clampedStart = Math.max(0, Math.min(row.endMs - 50, curMs));
    updateRowTiming(row.lineNumber, clampedStart, row.endMs);
    drawPeaks();
    return;
  }

  if (dragSession.mode === 'edge-end') {
    canvas.style.cursor = 'ew-resize';
    const row = parsedRows.find((r) => r.lineNumber === dragSession.lineNumber);
    if (!row) return;
    const clampedEnd = Math.min(durationMs, Math.max(row.startMs + 50, curMs));
    updateRowTiming(row.lineNumber, row.startMs, clampedEnd);
    drawPeaks();
    return;
  }

  if (dragSession.mode === 'pan-or-click') {
    const dx = e.clientX - dragSession.downX;
    if (!dragSession.moved && Math.abs(dx) <= 4) return;
    dragSession.moved = true;
    const deltaMs = -(dx / Math.max(1, rect.width)) * vp.windowMs;
    viewStartMs = Math.max(0, Math.min(vp.maxStart, dragSession.downStartMs + deltaMs));
    drawPeaks();
    return;
  }

  if (dragSession.mode === 'scrub') {
    seekFromMs(curMs);
  }
});

function endCanvasDrag(e) {
  if (!dragSession) return;
  const finished = dragSession;
  dragSession = null;
  if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
  canvas.style.cursor = waveformZoom > 1 ? 'grab' : 'crosshair';
  if (finished.mode === 'pan-or-click' && !finished.moved) {
    const clickedRow = parsedRows.find((r) => finished.downMs >= r.startMs && finished.downMs <= r.endMs);
    if (clickedRow && clickedRow.lineNumber !== selectedLineNumber) {
      selectedLineNumber = clickedRow.lineNumber;
      renderSyncedViews();
    }
    seekFromMs(finished.downMs);
  } else if (finished.mode === 'edge-start' || finished.mode === 'edge-end') {
    publishState();
  }
}

canvas.addEventListener('pointerup', endCanvasDrag);
canvas.addEventListener('pointercancel', endCanvasDrag);
canvas.addEventListener('pointerleave', () => {
  if (!dragSession) canvas.style.cursor = waveformZoom > 1 ? 'grab' : 'crosshair';
});

function toMs(t, format) {
  const fmtMode = format || docFormat || 'ass';
  const cleaned = (t || '').trim();
  const full = /^(\\d+):(\\d{1,2}):(\\d{1,2})[.:,](\\d{1,3})$/.exec(cleaned);
  if (full) {
    const frac = full[4];
    const ms =
      fmtMode === 'ass'
        ? frac.length === 3
          ? Number(frac)
          : Number(frac) * 10
        : Number(frac.padEnd(3, '0').slice(0, 3));
    return Number(full[1]) * 3600000 + Number(full[2]) * 60000 + Number(full[3]) * 1000 + ms;
  }
  const shortVtt = /^(\\d{1,2}):(\\d{1,2})[.,](\\d{1,3})$/.exec(cleaned);
  if (shortVtt) {
    const frac = shortVtt[3];
    const ms =
      fmtMode === 'ass'
        ? frac.length === 3
          ? Number(frac)
          : Number(frac) * 10
        : Number(frac.padEnd(3, '0').slice(0, 3));
    return Number(shortVtt[1]) * 60000 + Number(shortVtt[2]) * 1000 + ms;
  }
  return 0;
}

function fmt(ms) {
  const cs = Math.floor((ms % 1000) / 10);
  const s = Math.floor(ms / 1000) % 60;
  const min = Math.floor(ms / 60000) % 60;
  const hr = Math.floor(ms / 3600000);
  return [hr, min, s].map((n) => String(n).padStart(2, '0')).join(':') + '.' + String(cs).padStart(2, '0');
}

function fmtAssShort(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const totalCs = Math.round(clamped / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hr = Math.floor(totalMin / 60);
  return hr + ':' + String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

function fmtSrtOrVtt(ms, sep) {
  const clamped = Math.max(0, Math.round(ms));
  const msPart = clamped % 1000;
  const totalSec = Math.floor(clamped / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hr = Math.floor(totalMin / 60);
  return [hr, min, sec].map((n) => String(n).padStart(2, '0')).join(':') + sep + String(msPart).padStart(3, '0');
}

function parseRows(content, format) {
  const fmtMode = format || 'ass';
  if (fmtMode === 'srt' || fmtMode === 'vtt') {
    const blocks = String(content || '').replace(/^WEBVTT[^\\n]*\\n*/i, '').trim().split(/\\n{2,}/);
    const rows = [];
    for (const block of blocks) {
      const lines = block.split(/\\r?\\n/);
      const arrowIdx = lines.findIndex((l) => l.includes('-->'));
      if (arrowIdx === -1) continue;
      const [start, endPart] = lines[arrowIdx].split('-->').map((s) => s.trim());
      const end = (endPart || '').split(/\\s+/)[0];
      rows.push({
        lineNumber: rows.length + 1,
        layer: 0,
        start,
        end,
        startMs: toMs(start, fmtMode),
        endMs: toMs(end, fmtMode),
        style: 'Default',
        text: lines.slice(arrowIdx + 1).join(' '),
      });
    }
    return rows;
  }
  return String(content || '').split(/\\r?\\n/).filter((l) => l.startsWith('Dialogue:')).map((line, i) => {
    const parts = line.slice(9).trim().split(',');
    return {
      lineNumber: i + 1,
      layer: parts[0],
      start: parts[1],
      end: parts[2],
      startMs: toMs(parts[1], 'ass'),
      endMs: toMs(parts[2], 'ass'),
      style: parts[3] || 'Default',
      text: parts.slice(9).join(','),
    };
  });
}

function serializeAsTarget(targetFormat) {
  if (targetFormat === 'ass') {
    if (rawDocumentText && rawDocumentText.includes('[Events]')) {
      return rawDocumentText;
    }
    const header = [
      '[Script Info]',
      'ScriptType: v4.00+',
      'PlayResX: 1920',
      'PlayResY: 1080',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Default,Plus Jakarta Sans,52,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,0,0,0,0,100,100,0,0,1,2,0,2,24,24,48,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    const events = parsedRows.map((r) =>
      'Dialogue: ' + (r.layer || 0) + ',' + fmtAssShort(r.startMs) + ',' + fmtAssShort(r.endMs) + ',' + (r.style || 'Default') + ',,0,0,0,,' + (r.text || '')
    );
    return header.concat(events).join('\\n');
  }
  if (targetFormat === 'srt') {
    return parsedRows.map((r, i) =>
      (i + 1) + '\\n' + fmtSrtOrVtt(r.startMs, ',') + ' --> ' + fmtSrtOrVtt(r.endMs, ',') + '\\n' + String(r.text || '').replace(/\\{[^}]*\\}/g, '').replace(/\\\\N/g, '\\n')
    ).join('\\n\\n');
  }
  if (targetFormat === 'vtt') {
    const body = parsedRows.map((r) =>
      fmtSrtOrVtt(r.startMs, '.') + ' --> ' + fmtSrtOrVtt(r.endMs, '.') + '\\n' + String(r.text || '').replace(/\\{[^}]*\\}/g, '').replace(/\\\\N/g, '\\n')
    ).join('\\n\\n');
    return 'WEBVTT\\n\\n' + body;
  }
  if (targetFormat === 'lua') {
    return [
      '-- Aegisub Automation 4 Lua Macro',
      'script_name = "Subtitle Studio Batch Sync"',
      'script_description = "Syncs selected dialogue lines with \\\\kf karaoke tags"',
      'include("karaskel.lua")',
      '',
      'function process_lines(subs, sel)',
      '  for _, i in ipairs(sel) do',
      '    local line = subs[i]',
      '    if line.class == "dialogue" then',
      '      subs[i] = line',
      '    end',
      '  end',
      '  aegisub.set_undo_point(script_name)',
      'end',
      'aegisub.register_macro(script_name, script_description, process_lines)',
    ].join('\\n');
  }
  return [
    '# Python pysubs2 Multi-Format Subtitle Script',
    'import pysubs2',
    '',
    'def sync_karaoke(path: str) -> None:',
    '    subs = pysubs2.load(path)',
    '    for line in subs:',
    '        words = line.plaintext.split()',
    '        if words:',
    '            cs = max(1, (line.end - line.start) // 10 // len(words))',
    '            line.text = " ".join(f"{{\\\\kf{cs}}}{w}" for w in words)',
    '    subs.save(path)',
  ].join('\\n');
}

function updateRowField(lineNumber, field, value) {
  const row = parsedRows.find((r) => r.lineNumber === lineNumber);
  if (!row) return;

  if (field === 'layer') {
    row.layer = Math.max(0, Math.min(99, Number(value) || 0));
  } else if (field === 'start') {
    row.start = String(value).trim();
    row.startMs = toMs(row.start, docFormat);
  } else if (field === 'end') {
    row.end = String(value).trim();
    row.endMs = toMs(row.end, docFormat);
  } else if (field === 'text') {
    row.text = String(value);
  }

  if (docFormat === 'ass' || rawDocumentText.includes('Dialogue:')) {
    let idx = 0;
    const next = String(rawDocumentText || '').split(/\\r?\\n/).map((line) => {
      if (!line.startsWith('Dialogue:')) return line;
      idx++;
      if (idx !== lineNumber) return line;
      const parts = line.slice(9).trimStart().split(',');
      const layer = field === 'layer' ? String(row.layer) : parts[0];
      const start = field === 'start' ? row.start : parts[1];
      const end = field === 'end' ? row.end : parts[2];
      const style = parts[3] || 'Default';
      const actor = parts[4] || '';
      const marginL = parts[5] || '0';
      const marginR = parts[6] || '0';
      const marginV = parts[7] || '0';
      const effect = parts[8] || '';
      const text = field === 'text' ? row.text : parts.slice(9).join(',');
      return 'Dialogue: ' + [layer, start, end, style, actor, marginL, marginR, marginV, effect].join(',') + ',' + text;
    }).join('\\n');
    rawDocumentText = next;
    vscode.postMessage({ type: 'updateSubtitleContent', content: next });
  } else {
    vscode.postMessage({ type: 'updateSubtitleContent', content: serializeAsTarget(docFormat) });
  }

  if (jassubInstance && jassubReady) {
    const assText = serializeAsTarget('ass');
    updateJassubTrack(assText);
    renderJassubAt(playheadMs / 1000);
  }
  drawPeaks();
}

function updateRowTiming(lineNumber, startMs, endMs) {
  const row = parsedRows.find((r) => r.lineNumber === lineNumber);
  if (!row) return;
  row.startMs = Math.max(0, Math.round(startMs));
  row.endMs = Math.max(row.startMs + 50, Math.round(endMs));
  row.start = docFormat === 'srt' ? fmtSrtOrVtt(row.startMs, ',') : docFormat === 'vtt' ? fmtSrtOrVtt(row.startMs, '.') : fmtAssShort(row.startMs);
  row.end = docFormat === 'srt' ? fmtSrtOrVtt(row.endMs, ',') : docFormat === 'vtt' ? fmtSrtOrVtt(row.endMs, '.') : fmtAssShort(row.endMs);

  if (docFormat === 'ass' || rawDocumentText.includes('Dialogue:')) {
    let idx = 0;
    const next = String(rawDocumentText || '').split(/\\r?\\n/).map((line) => {
      if (!line.startsWith('Dialogue:')) return line;
      idx++;
      if (idx !== lineNumber) return line;
      const parts = line.slice(9).trimStart().split(',');
      parts[1] = row.start;
      parts[2] = row.end;
      return 'Dialogue: ' + parts.join(',');
    }).join('\\n');
    rawDocumentText = next;
    vscode.postMessage({ type: 'updateSubtitleContent', content: next });
  } else {
    vscode.postMessage({ type: 'updateSubtitleContent', content: serializeAsTarget(docFormat) });
  }

  const startInp = assRows.querySelector('tr[data-line="' + lineNumber + '"] input[data-field="start"]');
  if (startInp && document.activeElement !== startInp) startInp.value = row.start;
  const endInp = assRows.querySelector('tr[data-line="' + lineNumber + '"] input[data-field="end"]');
  if (endInp && document.activeElement !== endInp) endInp.value = row.end;

  if (jassubInstance && jassubReady) {
    const assText = serializeAsTarget('ass');
    updateJassubTrack(assText);
    renderJassubAt(playheadMs / 1000);
  }
  drawPeaks();
}

function splitRowKaraoke(row) {
  const plain = String(row.text || '').replace(/\\{[^}]*\\}/g, '').trim();
  const words = plain.split(/\\s+/).filter(Boolean);
  if (words.length === 0) return;
  const totalCs = Math.max(words.length, Math.round(Math.max(100, row.endMs - row.startMs) / 10));
  const perWord = Math.max(1, Math.floor(totalCs / words.length));
  const rem = totalCs - perWord * words.length;
  const tagged = words.map((w, i) => '{\\\\kf' + (perWord + (i === words.length - 1 ? rem : 0)) + '}' + w).join(' ');
  updateRowField(row.lineNumber, 'text', '{\\\\fad(120,120)}' + tagged);
  renderActiveView();
}

function deleteRow(lineNumber) {
  if (docFormat === 'ass' || rawDocumentText.includes('Dialogue:')) {
    let idx = 0;
    const next = String(rawDocumentText || '').split(/\\r?\\n/).filter((line) => {
      if (!line.startsWith('Dialogue:')) return true;
      idx++;
      return idx !== lineNumber;
    }).join('\\n');
    rawDocumentText = next;
    vscode.postMessage({ type: 'updateSubtitleContent', content: next });
    return;
  }
  parsedRows = parsedRows.filter((r) => r.lineNumber !== lineNumber);
  vscode.postMessage({ type: 'updateSubtitleContent', content: serializeAsTarget(docFormat) });
}

function addSubtitleLine() {
  const lastEnd = parsedRows.length > 0 ? parsedRows[parsedRows.length - 1].endMs : playheadMs;
  const startMs = Math.max(0, lastEnd);
  const endMs = startMs + 2500;
  if (docFormat === 'ass' || rawDocumentText.includes('[Events]')) {
    const newLine = 'Dialogue: 0,' + fmtAssShort(startMs) + ',' + fmtAssShort(endMs) + ',Default,,0,0,0,,New subtitle line';
    const next = (rawDocumentText || serializeAsTarget('ass')).trimEnd() + '\\n' + newLine + '\\n';
    rawDocumentText = next;
    vscode.postMessage({ type: 'updateSubtitleContent', content: next });
    return;
  }
  parsedRows.push({
    lineNumber: parsedRows.length + 1,
    layer: 0,
    start: fmtSrtOrVtt(startMs, docFormat === 'srt' ? ',' : '.'),
    end: fmtSrtOrVtt(endMs, docFormat === 'srt' ? ',' : '.'),
    startMs,
    endMs,
    style: 'Default',
    text: 'New subtitle line',
  });
  vscode.postMessage({ type: 'updateSubtitleContent', content: serializeAsTarget(docFormat) });
}

function publishState() {
  const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
  vscode.postMessage({
    type: 'stateChanged',
    playheadMs,
    durationMs,
    selectedLineNumber,
    selectedStartMs: sel ? sel.startMs : null,
    selectedEndMs: sel ? sel.endMs : null,
  });
}

function renderGrid() {
  lineCount.textContent = parsedRows.length + ' lines';
  const q = searchQuery.trim().toLowerCase();
  const visibleRows = q
    ? parsedRows.filter((r) =>
        String(r.text || '').toLowerCase().includes(q) ||
        String(r.style || '').toLowerCase().includes(q) ||
        String(r.lineNumber).includes(q)
      )
    : parsedRows;

  const activeEl = document.activeElement;
  let activeFocusInfo = null;
  if (activeEl && activeEl.classList && activeEl.classList.contains('cell-input')) {
    const parentTr = activeEl.closest('tr');
    if (parentTr && parentTr.dataset.line) {
      activeFocusInfo = {
        line: parentTr.dataset.line,
        field: activeEl.dataset.field,
        start: typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null,
        end: typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null,
      };
    }
  }

  const frag = document.createDocumentFragment();
  if (visibleRows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty-cell';
    td.textContent = q
      ? 'No subtitle lines match filter "' + q + '".'
      : 'No subtitle dialogue lines found.';
    tr.appendChild(td);
    frag.appendChild(tr);
    assRows.replaceChildren(frag);
    return;
  }

  visibleRows.forEach((row) => {
    const tr = document.createElement('tr');
    tr.dataset.line = String(row.lineNumber);
    const isSelected = row.lineNumber === selectedLineNumber;
    if (isSelected) tr.className = 'selected';

    const numTd = document.createElement('td');
    numTd.className = 'mono';
    numTd.textContent = String(row.lineNumber).padStart(2, '0');
    tr.appendChild(numTd);

    if (isSelected) {
      const layerTd = document.createElement('td');
      const layerInp = document.createElement('input');
      layerInp.type = 'number';
      layerInp.min = '0';
      layerInp.max = '99';
      layerInp.dataset.field = 'layer';
      layerInp.className = 'cell-input cell-layer mono';
      layerInp.value = String(row.layer ?? 0);
      layerInp.setAttribute('aria-label', 'Layer for line ' + row.lineNumber);
      layerInp.addEventListener('click', (e) => e.stopPropagation());
      layerInp.addEventListener('input', (e) => updateRowField(row.lineNumber, 'layer', e.target.value));
      layerInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') layerInp.blur(); });
      layerTd.appendChild(layerInp);
      tr.appendChild(layerTd);

      const startTd = document.createElement('td');
      const startInp = document.createElement('input');
      startInp.type = 'text';
      startInp.dataset.field = 'start';
      startInp.className = 'cell-input cell-time mono';
      startInp.value = String(row.start ?? '');
      startInp.setAttribute('aria-label', 'Start time for line ' + row.lineNumber);
      startInp.addEventListener('click', (e) => e.stopPropagation());
      startInp.addEventListener('change', (e) => updateRowField(row.lineNumber, 'start', e.target.value));
      startInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          updateRowField(row.lineNumber, 'start', startInp.value);
          startInp.blur();
        }
      });
      startTd.appendChild(startInp);
      tr.appendChild(startTd);

      const endTd = document.createElement('td');
      const endInp = document.createElement('input');
      endInp.type = 'text';
      endInp.dataset.field = 'end';
      endInp.className = 'cell-input cell-time mono';
      endInp.value = String(row.end ?? '');
      endInp.setAttribute('aria-label', 'End time for line ' + row.lineNumber);
      endInp.addEventListener('click', (e) => e.stopPropagation());
      endInp.addEventListener('change', (e) => updateRowField(row.lineNumber, 'end', e.target.value));
      endInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          updateRowField(row.lineNumber, 'end', endInp.value);
          endInp.blur();
        }
      });
      endTd.appendChild(endInp);
      tr.appendChild(endTd);

      const textTd = document.createElement('td');
      textTd.className = 'cell-dialog-col';
      const textInp = document.createElement('input');
      textInp.type = 'text';
      textInp.dataset.field = 'text';
      textInp.className = 'cell-input cell-text mono';
      textInp.value = String(row.text ?? '');
      textInp.setAttribute('aria-label', 'Dialog text for line ' + row.lineNumber);
      textInp.addEventListener('click', (e) => e.stopPropagation());
      textInp.addEventListener('input', (e) => updateRowField(row.lineNumber, 'text', e.target.value));
      textInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          updateRowField(row.lineNumber, 'text', textInp.value);
          textInp.blur();
        }
      });
      textTd.appendChild(textInp);
      tr.appendChild(textTd);
    } else {
      const layerTd = document.createElement('td');
      layerTd.className = 'mono';
      layerTd.textContent = String(row.layer ?? 0);
      tr.appendChild(layerTd);

      const startTd = document.createElement('td');
      startTd.className = 'mono';
      startTd.textContent = String(row.start ?? '');
      tr.appendChild(startTd);

      const endTd = document.createElement('td');
      endTd.className = 'mono';
      endTd.textContent = String(row.end ?? '');
      tr.appendChild(endTd);

      const textTd = document.createElement('td');
      textTd.className = 'cell-dialog-col';
      const textSpan = document.createElement('span');
      textSpan.className = 'dialog-preview mono';
      textSpan.textContent = String(row.text ?? '');
      textTd.appendChild(textSpan);
      tr.appendChild(textTd);
    }

    const actTd = document.createElement('td');
    actTd.className = 'col-actions';
    const actWrap = document.createElement('div');
    actWrap.className = 'row-actions';

    const kfBtn = document.createElement('button');
    kfBtn.type = 'button';
    kfBtn.className = 'btn-secondary row-action-btn mono';
    kfBtn.title = 'Split words into \\\\kf karaoke tags';
    kfBtn.textContent = '\\\\kf';
    kfBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      splitRowKaraoke(row);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-secondary row-action-btn';
    delBtn.title = 'Delete line ' + row.lineNumber;
    delBtn.setAttribute('aria-label', 'Delete line ' + row.lineNumber);
    delBtn.appendChild(createTrashSvg());
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteRow(row.lineNumber);
    });

    actWrap.append(kfBtn, delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);

    tr.addEventListener('click', () => {
      if (selectedLineNumber === row.lineNumber) return;
      selectedLineNumber = row.lineNumber;
      playheadMs = row.startMs;
      seeker.value = String(playheadMs / 1000);
      seekMedia(playheadMs / 1000);
      renderSyncedViews();
      publishState();
    });
    frag.appendChild(tr);
  });
  assRows.replaceChildren(frag);
  if (activeFocusInfo) {
    const targetInput = assRows.querySelector(
      'tr[data-line="' + activeFocusInfo.line + '"] input[data-field="' + activeFocusInfo.field + '"]'
    );
    if (targetInput) {
      targetInput.focus();
      if (activeFocusInfo.start !== null && activeFocusInfo.end !== null) {
        try {
          targetInput.setSelectionRange(activeFocusInfo.start, activeFocusInfo.end);
        } catch {}
      }
    }
  }
}

function renderActiveView() {
  if (!gridView || !codeView) return;
  if (activeTab === 'grid') {
    gridView.classList.remove('hidden');
    codeView.classList.add('hidden');
    renderGrid();
    return;
  }
  gridView.classList.add('hidden');
  codeView.classList.remove('hidden');
  const titles = {
    ass: 'Raw .ass Source',
    srt: 'SubRip (.srt) Export',
    vtt: 'WebVTT (.vtt) Export',
    lua: 'Aegisub Lua Automation 4 Macro',
    python: 'Python pysubs2 Batch Script',
  };
  if (codeViewTitle) codeViewTitle.textContent = titles[activeTab] || 'Source';
  if (codeOutput) codeOutput.textContent = serializeAsTarget(activeTab);
}

function renderSyncedViews() {
  timecode.textContent = fmt(playheadMs);
  const safeFps = videoFps > 0 ? videoFps : 23.976;
  if (fpsReadout) fpsReadout.textContent = safeFps + 'fps';
  if (frameJumpInput && document.activeElement !== frameJumpInput) {
    frameJumpInput.value = String(Math.max(0, Math.round((playheadMs / 1000) * safeFps)));
  }
  renderActiveView();
  if (jassubInstance && jassubReady) {
    const assText = serializeAsTarget('ass');
    if (assText !== lastJassubTrack) updateJassubTrack(assText);
    const nowPerf = performance.now();
    const isVidPlaying = hasActiveMedia() && !isMediaPaused();
    if (!isVidPlaying || nowPerf - lastJassubTimeSync >= 80) {
      lastJassubTimeSync = nowPerf;
      renderJassubAt(playheadMs / 1000);
    }
  } else if (jassubFallbackMode && overlay) {
    const active = parsedRows.find((r) => playheadMs >= r.startMs && playheadMs <= r.endMs);
    if (!active) {
      overlay.replaceChildren();
    } else {
      const elapsed = playheadMs - active.startMs;
      let offset = 0;
      const frag = document.createDocumentFragment();
      const blockRegex = /\\{([^}]*)\\}([^{]*)/g;
      let match;
      let matchedAny = false;
      while ((match = blockRegex.exec(active.text)) !== null) {
        matchedAny = true;
        const tags = match[1];
        const word = match[2];
        const k = /\\\\(?:kf|ko|k|K)(\\d+)/.exec(tags);
        const dur = k ? Number(k[1]) * 10 : 0;
        const done = dur === 0 || elapsed >= offset + dur / 2;
        offset += dur;
        if (word) {
          const span = document.createElement('span');
          span.className = done ? 'k-done' : 'k-pending';
          span.textContent = word;
          frag.appendChild(span);
        }
      }
      if (matchedAny) {
        overlay.replaceChildren(frag);
      } else {
        overlay.textContent = active.text.replace(/\\{[^}]*\\}/g, '');
      }
    }
  }
  drawPeaks();
}

function drawPeaks() {
  const ctx = canvas.getContext('2d');
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return;
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, w, h);

  const vp = getViewport();
  const msToX = (ms) => ((ms - vp.startMs) / vp.windowMs) * w;

  // Time grid lines
  const stepMs = waveformZoom >= 6 ? 250 : waveformZoom >= 3 ? 500 : 1000;
  const firstTick = Math.ceil(vp.startMs / stepMs) * stepMs;
  ctx.font = '10px monospace';
  ctx.fillStyle = '#52525b';
  for (let t = firstTick; t <= vp.endMs; t += stepMs) {
    const x = msToX(t);
    const whole = t % 1000 === 0;
    ctx.strokeStyle = whole ? '#1f1f24' : '#141418';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    if (whole || waveformZoom >= 4) {
      ctx.fillText(whole ? (t / 1000) + 's' : (t / 1000).toFixed(1) + 's', x + 3, 11);
    }
  }

  for (const line of parsedRows) {
    if (line.endMs < vp.startMs || line.startMs > vp.endMs) continue;
    const lx1 = Math.max(0, msToX(line.startMs));
    const lx2 = Math.min(w, msToX(line.endMs));
    const isSelected = line.lineNumber === selectedLineNumber;
    ctx.fillStyle = isSelected ? 'rgba(250, 250, 250, 0.10)' : 'rgba(161, 161, 170, 0.04)';
    ctx.fillRect(lx1, 14, Math.max(2, lx2 - lx1), h - 18);
  }

  const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
  if (sel && sel.endMs >= vp.startMs && sel.startMs <= vp.endMs) {
    const x1 = Math.max(0, msToX(sel.startMs));
    const x2 = Math.min(w, msToX(sel.endMs));

    let offset = 0;
    const kMatches = [...sel.text.matchAll(/\\\\(?:kf|ko|k|K)(\\d+)/g)];
    ctx.strokeStyle = '#71717a';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    for (const m of kMatches) {
      offset += Number(m[1]) * 10;
      const kx = msToX(sel.startMs + offset);
      if (kx > x1 && kx < x2) {
        ctx.beginPath();
        ctx.moveTo(kx, 16);
        ctx.lineTo(kx, h - 8);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Solid boundary lines for selected cue
    ctx.strokeStyle = '#fafafa';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, 0);
    ctx.lineTo(x1, h);
    ctx.moveTo(x2, 0);
    ctx.lineTo(x2, h);
    ctx.stroke();

    // Boundary handle grip tabs at top and bottom
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(x1 - 3, 0, 6, 8);
    ctx.fillRect(x1 - 3, h - 8, 6, 8);
    ctx.fillRect(x2 - 3, 0, 6, 8);
    ctx.fillRect(x2 - 3, h - 8, 6, 8);

    // Timecode badges
    ctx.font = '9px monospace';
    const badgeW = 54;
    if (x1 >= -10 && x1 <= w + 10) {
      const bx = Math.min(w - badgeW - 2, Math.max(2, x1 + 4));
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.fillRect(bx, 10, badgeW, 12);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, 10, badgeW, 12);
      ctx.fillStyle = '#fafafa';
      ctx.fillText(sel.start, bx + 3, 19);
    }
    if (x2 >= -10 && x2 <= w + 10) {
      const bx = Math.max(2, Math.min(w - badgeW - 2, x2 - badgeW - 4));
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.fillRect(bx, 10, badgeW, 12);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, 10, badgeW, 12);
      ctx.fillStyle = '#fafafa';
      ctx.fillText(sel.end, bx + 3, 19);
    }
  }

  if (waveformPeaks.length > 0) {
    const mid = h / 2;
    const startIdx = Math.floor((vp.startMs / vp.safeDur) * waveformPeaks.length);
    const endIdx = Math.min(waveformPeaks.length, Math.ceil((vp.endMs / vp.safeDur) * waveformPeaks.length));
    const visibleCount = Math.max(1, endIdx - startIdx);
    const barW = Math.max(1, w / visibleCount);
    for (let i = 0; i < visibleCount; i++) {
      const idx = startIdx + i;
      const p = waveformPeaks[idx] || 0;
      const barTime = (idx / waveformPeaks.length) * vp.safeDur;
      const bx = msToX(barTime);
      const bh = Math.max(2, p * h * 0.82);
      ctx.fillStyle = barTime <= playheadMs ? '#fafafa' : '#52525b';
      ctx.fillRect(bx, mid - bh / 2, Math.max(1, barW - 1), bh);
    }
  }

  const px = msToX(playheadMs);
  if (px >= 0 && px <= w) {
    ctx.strokeStyle = '#fafafa';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }

  if (waveformZoom > 1) {
    const thumbX = (vp.startMs / vp.safeDur) * w;
    const thumbW = Math.max(20, (vp.windowMs / vp.safeDur) * w);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, h - 4, w, 4);
    ctx.fillStyle = '#a1a1aa';
    ctx.fillRect(thumbX, h - 4, thumbW, 4);
  }
}

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg.type === 'syncSubtitleDocument') {
    docFormat = msg.format || 'ass';
    rawDocumentText = String(msg.content || '');
    if (formatLabel) formatLabel.textContent = docFormat.toUpperCase();
    if (formatSelect) formatSelect.value = docFormat;
    parsedRows = parseRows(rawDocumentText, docFormat);
    if (window.assModals) window.assModals.syncContent(rawDocumentText, docFormat);
    renderSyncedViews();
  } else if (msg.type === 'styleLibraryLoaded') {
    if (window.assModals) window.assModals.setLibrary(msg.styles);
  } else if (msg.type === 'mergeImportedStyles') {
    if (window.assModals) window.assModals.mergeLibrary(msg.styles);
  } else if (msg.type === 'ffmpegLogs') {
    appendFfmpegLogs(msg.entries || []);
  } else if (msg.type === 'mediaError') {
    showMediaError(msg.title, msg.detail, msg.canFallback !== false);
  } else if (msg.type === 'mediaLoaded') {
    hideMediaError();
    webCodecsPlayer?.close();
    webCodecsPlayer = null;
    activeMediaEngine = msg.decoder === 'webcodecs' ? 'webcodecs' : 'html5';
    lastMediaCodecs = {
      videoCodec: msg.videoCodec || 'unknown',
      pixFmt: msg.pixFmt || 'n/a',
      audioCodec: msg.audioCodec || 'unknown',
      mode: msg.mode || 'copy',
    };
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
    if (activeMediaEngine === 'webcodecs') {
      videoEl.classList.add('hidden');
      decodedVideoCanvas.classList.remove('hidden');
      if (mediaStatus) mediaStatus.textContent = '· Opening Matroska with WebCodecs...';
      durationMs = 0;
      seeker.max = '0';
      waveformPeaks = [];
      window.AssStudioVideoDecoder.MatroskaWebCodecsPlayer.open(
        msg.mediaUri,
        decodedVideoCanvas,
        {
          onTime: (timeSeconds) => {
            playheadMs = Math.round(timeSeconds * 1000);
            seeker.value = String(timeSeconds);
            renderSyncedViews();
            publishState();
          },
          onMetadata: (metadata) => {
            durationMs = Math.round(metadata.durationSeconds * 1000);
            seeker.max = String(metadata.durationSeconds);
            audioDuration.textContent = fmt(durationMs);
            if (mediaStatus) {
              mediaStatus.textContent =
                '· ' +
                (msg.fileName || 'Matroska') +
                ' (WebCodecs · ' +
                metadata.codec +
                (metadata.audioAvailable ? ' · audio ready)' : ' · no supported audio track)');
            }
            syncAssCanvasBounds();
            renderSyncedViews();
          },
          onWaveformPeaks: (peaks) => {
            waveformPeaks = peaks;
            drawPeaks();
          },
          onAudioError: (error) => {
            if (mediaStatus) mediaStatus.textContent = '· Audio unavailable: ' + error.message;
          },
          onError: (error) => {
            stopLinePlaybackLoop();
            playBtn.textContent = 'Play';
            showMediaError('WebCodecs video playback failed', error.message, true);
          },
          onEnded: () => {
            playBtn.textContent = 'Play';
            renderJassubAt(playheadMs / 1000);
            if (lineStopAtMs !== null && playheadMs < lineStopAtMs) {
              finishLinePlaybackAt(lineStopAtMs);
            }
          },
        }
      )
        .then(async (player) => {
          if (activeMediaEngine !== 'webcodecs') {
            player.close();
            return;
          }
          webCodecsPlayer = player;
          await player.seek(0);
          syncAssCanvasBounds();
          renderSyncedViews();
          publishState();
        })
        .catch((error) => {
          activeMediaEngine = 'html5';
          decodedVideoCanvas.classList.add('hidden');
          videoEl.classList.remove('hidden');
          showMediaError(
            'WebCodecs could not open this Matroska file',
            error instanceof Error ? error.message : String(error),
            true
          );
        });
    } else {
      decodedVideoCanvas.classList.add('hidden');
      videoEl.classList.remove('hidden');
      videoEl.src = msg.mediaUri;
      videoEl.load();
    }
    if (typeof msg.fps === 'number' && msg.fps > 0) {
      videoFps = msg.fps;
    }
    if (mediaStatus) {
      mediaStatus.textContent = msg.fileName
        ? '· ' + msg.fileName + ' (' + lastMediaCodecs.videoCodec + ' · ' + lastMediaCodecs.mode + ')'
        : '';
    }
    durationMs = Math.round((msg.durationSec || 16) * 1000);
    seeker.max = String(msg.durationSec || 100);
    audioDuration.textContent = fmt(durationMs);
    waveformPeaks = msg.waveformPeaks || [];
    waveformZoom = 1;
    viewStartMs = 0;
    updateZoomControls();
    renderSyncedViews();
    publishState();
  }
});

void initJassub();
vscode.postMessage({ type: 'ready' });`;

  const generated: GeneratedExtensionFile[] = [
    {
      path: 'package.json',
      language: 'json',
      purpose: 'VS Code Extension Manifest (.ass, .ssa, .srt, .vtt) & Copilot LM Tools',
      content: packageJson,
    },
    {
      path: 'src/extension.ts',
      language: 'typescript',
      purpose: 'Extension Host Activation, Raw Text Split & Copilot Chat Commands',
      content: extensionTs,
    },
    {
      path: 'src/editorContextStore.ts',
      language: 'typescript',
      purpose: 'Live Three-Pane Playhead, Selected Cue & Multi-Format Context Bridge',
      content: editorContextStoreTs,
    },
    {
      path: 'src/ffmpegService.ts',
      language: 'typescript',
      purpose: 'On-Demand FFmpeg/FFprobe Detection, Auto-Fetch Installer & MKV/Waveform Pipeline',
      content: ffmpegServiceTs,
    },
    {
      path: 'src/assEditorProvider.ts',
      language: 'typescript',
      purpose: 'Three-Pane CustomTextEditorProvider + globalState Preset Style Library',
      content: editorProviderTs,
    },
    {
      path: 'src/aiBatchTool.ts',
      language: 'typescript',
      purpose: 'vscode.lm Tools (#subtitleContext, #subtitleEdit, #karaokeSync)',
      content: aiBatchToolTs,
    },
    {
      path: 'scripts/build.mjs',
      language: 'javascript',
      purpose: 'Builds the VS Code host, WebCodecs player, and bundled JASSUB runtime assets',
      content: buildScript,
    },
    {
      path: 'src/jassubEntry.ts',
      language: 'typescript',
      purpose: 'Exposes the bundled JASSUB renderer to the extension webview',
      content: `import JASSUB from 'jassub';

const jassubWindow = window as Window & { JASSUB?: typeof JASSUB };
jassubWindow.JASSUB = JASSUB;
`,
    },
    {
      path: 'webview/videoDecoder.ts',
      language: 'typescript',
      purpose: 'Matroska demuxing and WebCodecs video decoding for fast in-webview playback',
      content: webviewVideoDecoderTs,
    },
    {
      path: 'syntaxes/ass.tmLanguage.json',
      language: 'json',
      purpose: 'SubStation Alpha (.ass) TextMate Grammar with \\k-Tag Highlighting',
      content: tmLanguageJson,
    },
  ];

  if (cfg.supportedFormats.srt) {
    generated.push({
      path: 'syntaxes/srt.tmLanguage.json',
      language: 'json',
      purpose: 'SubRip (.srt) TextMate Grammar for Cue Numbers & Timestamps',
      content: srtTmLanguageJson,
    });
  }

  if (cfg.supportedFormats.vtt) {
    generated.push({
      path: 'syntaxes/vtt.tmLanguage.json',
      language: 'json',
      purpose: 'WebVTT (.vtt) TextMate Grammar for Cues, Notes & Inline Tags',
      content: vttTmLanguageJson,
    });
  }

  const vscodeIgnore = `# Optimize VSIX size: ship only bundled dist/, webview/, grammars, and manifest
# FFmpeg & FFprobe are checked on system PATH or fetched on first use (never bundled in VSIX)
.vscode/**
.vscode-test/**
src/**
test/**
tests/**
scripts/**
**/*.ts
**/*.map
tsconfig.json
.eslintrc*
eslint.config.*
esbuild.*
.gitignore
.git/**
*.vsix
*.log
.DS_Store
node_modules/**
`;

  const launchJson = JSON.stringify(
    {
      version: '0.2.0',
      configurations: [
        {
          name: 'Run Extension',
          type: 'extensionHost',
          request: 'launch',
          args: ['--extensionDevelopmentPath=\${workspaceFolder}'],
          outFiles: ['\${workspaceFolder}/dist/**/*.js'],
          preLaunchTask: 'npm: watch',
        },
      ],
    },
    null,
    2
  );

  const tasksJson = JSON.stringify(
    {
      version: '2.0.0',
      tasks: [
        {
          type: 'npm',
          script: 'watch',
          isBackground: true,
          problemMatcher: '$esbuild-watch',
          group: { kind: 'build', isDefault: true },
        },
      ],
    },
    null,
    2
  );

  generated.push(
    {
      path: '.vscodeignore',
      language: 'ignore',
      purpose: 'VSIX Packaging Rules (Excludes node_modules, TypeScript Sources & Maps)',
      content: vscodeIgnore,
    },
    {
      path: '.vscode/launch.json',
      language: 'json',
      purpose: 'F5 Extension Development Host Launch Profile (Excluded from VSIX)',
      content: launchJson,
    },
    {
      path: '.vscode/tasks.json',
      language: 'json',
      purpose: 'Background esbuild Watch Task for F5 Live Testing (Excluded from VSIX)',
      content: tasksJson,
    },
    {
      path: 'webview/index.html',
      language: 'html',
      purpose: 'Three-Pane Webview + Script Properties, Preset Manager & Style Editor Modals',
      content: webviewHtml,
    },
    {
      path: 'webview/styles.css',
      language: 'css',
      purpose: 'High-Contrast Monochrome CSS for Three-Pane Grid & Style Modals',
      content: webviewCss,
    },
    {
      path: 'webview/modals.js',
      language: 'javascript',
      purpose: 'Script Properties, Dual-Pane Style Manager & ASS Style Editor Controller',
      content: webviewModalsJs,
    },
    {
      path: 'webview/main.js',
      language: 'javascript',
      purpose: 'Webview Host Bridge, Live Karaoke Overlay & Waveform Syllable Ticks',
      content: webviewJs,
    }
  );

  return generated;
}
