export interface ExtensionBlueprintConfig {
  extensionSlug: string;
  displayName: string;
  publisher: string;
  ffmpegMode: 'on-demand-fetch' | 'system-path';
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
}

export interface GeneratedExtensionFile {
  path: string;
  language: 'json' | 'typescript' | 'html' | 'css' | 'javascript' | 'ignore';
  purpose: string;
  content: string;
}

export const DEFAULT_EXTENSION_CONFIG: ExtensionBlueprintConfig = {
  extensionSlug: 'ass-karaoke-studio',
  displayName: 'SubStation Alpha & Subtitle Studio',
  publisher: 'broadcast-tools',
  ffmpegMode: 'on-demand-fetch',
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
};

export function generateExtensionFiles(cfg: ExtensionBlueprintConfig): GeneratedExtensionFile[] {
  const pkgDeps: Record<string, string> = {};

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
      name: cfg.extensionSlug,
      displayName: cfg.displayName,
      description:
        'Three-pane SubStation Alpha (.ass), SRT, and WebVTT subtitle and karaoke editor with bundled FFmpeg media tracking and agentic Copilot tooling.',
      version: '0.2.0',
      publisher: cfg.publisher,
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
        typescript: '^5.6.0',
      },
      scripts: {
        'vscode:prepublish': 'npm run build',
        build: 'esbuild src/extension.ts --bundle --platform=node --external:vscode --outfile=dist/extension.js',
        watch: 'npm run build -- --watch',
        package: 'npx @vscode/vsce package',
      },
    },
    null,
    2
  );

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

export function parseTimeToMs(timeStr: string): number {
  const m = /^(\\d+):(\\d{1,2}):(\\d{1,2})[.:,](\\d{1,3})$/.exec(timeStr.trim());
  if (!m) return 0;
  const ms = m[4].length === 3 ? Number(m[4]) : Number(m[4].padEnd(2, '0')) * 10;
  return Number(m[1]) * 3600000 + Number(m[2]) * 60000 + Number(m[3]) * 1000 + ms;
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

export function activate(context: vscode.ExtensionContext): void {
  const mediaService = new FfmpegMediaService(context);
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
import * as fs from 'fs';
import * as https from 'https';

const CUSTOM_FFMPEG_KEY = 'assStudio.customFfmpegPath';
const CUSTOM_FFPROBE_KEY = 'assStudio.customFfprobePath';
const ALLOW_AUTO_FETCH = ${cfg.ffmpegMode === 'on-demand-fetch' ? 'true' : 'false'};

export interface MediaInspection {
  durationSec: number;
  width: number;
  height: number;
  playableUri: string;
  waveformPeaks: number[];
}

export interface ResolvedFfmpegBinaries {
  ffmpeg: string;
  ffprobe: string;
  source: 'system' | 'cached' | 'custom';
}

export class FfmpegMediaService {
  private readonly cacheDir: string;
  private readonly binDir: string;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.cacheDir = path.join(context.globalStorageUri.fsPath, 'media-cache');
    this.binDir = path.join(context.globalStorageUri.fsPath, 'bin');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    fs.mkdirSync(this.binDir, { recursive: true });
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

  public async prepareMediaForWebview(filePath: string): Promise<MediaInspection | null> {
    const bins = await this.ensureBinaries(true);
    if (!bins) return null;

    const { ffmpeg, ffprobe } = bins;
    const probeJson = await this.execProcess(ffprobe, [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ]);
    const metadata = JSON.parse(probeJson);
    const durationSec = Number(metadata.format?.duration || 0);
    const videoStream = metadata.streams?.find((s: { codec_type: string }) => s.codec_type === 'video');

    const ext = path.extname(filePath).toLowerCase();
    let playablePath = filePath;
    if (ext === '.mkv' || ext === '.avi' || ext === '.ts') {
      const targetMp4 = path.join(this.cacheDir, \`\${path.basename(filePath, ext)}.mp4\`);
      if (!fs.existsSync(targetMp4)) {
        await this.execProcess(ffmpeg, [
          '-y', '-i', filePath,
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-movflags', '+faststart',
          targetMp4,
        ]);
      }
      playablePath = targetMp4;
    }

    const waveformPeaks = await this.extractPcmPeaks(ffmpeg, filePath, 600);
    return {
      durationSec,
      width: Number(videoStream?.width || ${cfg.defaultRes.split('x')[0]}),
      height: Number(videoStream?.height || ${cfg.defaultRes.split('x')[1]}),
      playableUri: playablePath,
      waveformPeaks,
    };
  }

  private async extractPcmPeaks(ffmpeg: string, filePath: string, bucketCount: number): Promise<number[]> {
    return new Promise((resolve, reject) => {
      const proc = cp.spawn(ffmpeg, [
        '-i', filePath,
        '-ac', '1',
        '-ar', '8000',
        '-f', 's16le',
        'pipe:1',
      ]);
      const chunks: Buffer[] = [];
      proc.stdout.on('data', (d: Buffer) => chunks.push(d));
      proc.on('error', reject);
      proc.on('close', () => {
        const pcm = Buffer.concat(chunks);
        const samples = Math.floor(pcm.length / 2);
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

  private execProcess(cmd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      cp.execFile(cmd, args, { maxBuffer: 1024 * 1024 * 16 }, (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout);
      });
    });
  }
}
`;

  const editorProviderTs = `import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FfmpegMediaService } from './ffmpegService';
import { EditorContextStore, detectSubtitleFormat } from './editorContextStore';

const PRESET_LIBRARY_KEY = 'assStudio.presetStyles';
const DEFAULT_PRESET_STYLES = [
  'Style: BroadcastKaraoke,Plus Jakarta Sans,64,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,1,2,48,48,72,1',
  'Style: TopCreditsMono,JetBrains Mono,34,&H00E4E4E7,&H003F3F46,&H0009090B,&H8009090B,0,0,0,0,100,100,1.5,0,1,2,0,8,48,48,40,1',
  'Style: DialogueClean,Public Sans,52,&H00FAFAFA,&H0071717A,&H0009090B,&H99000000,0,0,0,0,100,100,0,0,1,2.5,1.5,2,60,60,54,1',
];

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
      const library = this.context.globalState.get<string[]>(
        PRESET_LIBRARY_KEY,
        DEFAULT_PRESET_STYLES
      );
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
        await this.context.globalState.update(PRESET_LIBRARY_KEY, msg.styles);
      } else if (msg.type === 'exportStyleLibrary') {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file('ass-preset-styles.json'),
          filters: { JSON: ['json'] },
        });
        if (uri) {
          const library = this.context.globalState.get<string[]>(
            PRESET_LIBRARY_KEY,
            DEFAULT_PRESET_STYLES
          );
          fs.writeFileSync(uri.fsPath, JSON.stringify(library, null, 2), 'utf8');
        }
      } else if (msg.type === 'importStyleLibrary') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { JSON: ['json'] },
        });
        if (picked?.[0]) {
          const imported = JSON.parse(fs.readFileSync(picked[0].fsPath, 'utf8'));
          if (Array.isArray(imported)) {
            webviewPanel.webview.postMessage({
              type: 'mergeImportedStyles',
              styles: imported,
            });
          }
        }
      } else if (msg.type === 'openRawSplit') {
        await vscode.commands.executeCommand('assStudio.openRawSplit');
      } else if (msg.type === 'askCopilot') {
        await vscode.commands.executeCommand('assStudio.sendToCopilotChat');
      } else if (msg.type === 'updateSubtitleContent') {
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
          filters: { Media: ['mkv', 'mp4', 'webm', 'flac', 'mp3', 'wav', 'aac'] },
        });
        if (picked?.[0]) {
          try {
            const info = await this.mediaService.prepareMediaForWebview(picked[0].fsPath);
            if (!info) return;
            webviewPanel.webview.postMessage({
              type: 'mediaLoaded',
              mediaUri: webviewPanel.webview.asWebviewUri(vscode.Uri.file(info.playableUri)).toString(),
              waveformPeaks: info.waveformPeaks,
              durationSec: info.durationSec,
            });
          } catch (err) {
            vscode.window.showErrorMessage(
              \`Could not load media: \${err instanceof Error ? err.message : String(err)}\`
            );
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
    return rawHtml
      .replace('{{STYLE_URI}}', styleUri.toString())
      .replace('{{MODALS_URI}}', modalsUri.toString())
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
        startMs: parseTimeToMs(start),
        endMs: parseTimeToMs(end),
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
      startMs: parseTimeToMs(startRaw),
      endMs: parseTimeToMs(endRaw),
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

        const totalCs = Math.max(10, Math.round((cue.endMs - cue.startMs) / 10));
        const stripped = cue.text.replace(/\\{[^}]*\\}/g, '').trim();
        const words = syllables?.length
          ? syllables.map((s) => s.text)
          : stripped.split(/\\s+/).filter(Boolean);

        if (words.length === 0) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart('Selected line contains no words to time.'),
          ]);
        }

        const perWord = Math.max(10, Math.floor(totalCs / words.length));
        const remainder = totalCs - perWord * words.length;
        const tagged = words
          .map((w, idx) => {
            const cs = syllables?.[idx]?.cs ?? perWord + (idx === words.length - 1 ? remainder : 0);
            return \`{\\\\\${mode}\${cs}}\${w}\`;
          })
          .join(' ');

        const nextRaw = patchAssLines(doc.getText(), [{ lineNumber: targetLine, text: tagged }]);
        await applyDocumentReplacement(doc, nextRaw);

        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(
            \`Synchronized line \${targetLine} (\${totalCs}cs total) with \\\\\${mode} tags: \${tagged}\`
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

  const webviewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Subtitle Three-Pane Broadcast Editor</title>
  <link rel="stylesheet" href="{{STYLE_URI}}" />
</head>
<body>
  <div class="workbench">
    <section class="pane pane-video">
      <header class="pane-header">
        <span>Video Preview</span>
        <button id="loadMediaBtn" type="button">Load Media</button>
      </header>
      <div class="video-stage">
        <video id="videoEl" playsinline></video>
        <div id="subtitleOverlay" class="subtitle-overlay"></div>
      </div>
      <div class="transport">
        <button id="playBtn" type="button">Play</button>
        <input id="seeker" type="range" min="0" max="100" step="0.01" value="0" />
        <span id="timecode" class="mono">00:00:00.00</span>
      </div>
    </section>

    <section class="pane pane-audio">
      <header class="pane-header">
        <span>Audio Waveform & Timing</span>
        <span id="audioDuration" class="mono">00:00:00.00</span>
      </header>
      <canvas id="waveformCanvas"></canvas>
    </section>

    <section class="pane pane-editor">
      <header class="pane-header">
        <span>Subtitle Line Grid (<span id="formatLabel" class="mono">ASS</span> · <span id="lineCount" class="mono">0 lines</span>)</span>
        <div class="header-actions">
          <button id="scriptPropsBtn" type="button" class="btn-secondary">Script Properties</button>
          <button id="presetStylesBtn" type="button" class="btn-secondary">Preset Styles</button>
          <button id="splitRawBtn" type="button" class="btn-secondary">Split Raw Text</button>
          <button id="askCopilotBtn" type="button">Ask Copilot</button>
        </div>
      </header>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Line #</th>
              <th>Layer</th>
              <th>Start</th>
              <th>End</th>
              <th>Dialog</th>
            </tr>
          </thead>
          <tbody id="assRows"></tbody>
        </table>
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
  <script src="{{SCRIPT_URI}}"></script>
</body>
</html>`;

  const webviewCss = `*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #09090b; color: #fafafa; font-family: system-ui, sans-serif; height: 100vh; overflow: hidden; }
.workbench { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 48% 52%; height: 100vh; gap: 1px; background: #27272a; }
.pane { background: #0d0d10; display: flex; flex-direction: column; min-height: 0; }
.pane-editor { grid-column: 1 / -1; }
.pane-header { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-bottom: 1px solid #27272a; font-size: 12px; color: #a1a1aa; }
.header-actions { display: flex; gap: 6px; flex-wrap: wrap; }
button { background: #fafafa; color: #09090b; border: none; padding: 4px 10px; font-size: 11px; cursor: pointer; }
button.btn-secondary { background: #18181b; color: #fafafa; border: 1px solid #27272a; }
.video-stage { position: relative; flex: 1; background: #000; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.video-stage video { width: 100%; height: 100%; object-fit: contain; }
.subtitle-overlay { position: absolute; bottom: 12%; width: 100%; text-align: center; font-size: 20px; font-weight: 600; text-shadow: 0 2px 4px #000; pointer-events: none; padding: 0 16px; }
.k-done { color: #fafafa; }
.k-pending { color: #71717a; }
.transport { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid #27272a; }
.transport input[type="range"] { flex: 1; accent-color: #fafafa; }
.mono { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
#waveformCanvas { width: 100%; height: 100%; display: block; cursor: crosshair; }
.table-wrap { flex: 1; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th, td { padding: 6px 10px; border-bottom: 1px solid #18181b; text-align: left; }
th { position: sticky; top: 0; background: #121216; color: #a1a1aa; font-weight: 500; }
tr.selected { background: #18181b; }
td.mono { white-space: nowrap; }
.hidden { display: none !important; }
.modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.82); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 16px; }
.modal-panel { background: #0d0d10; border: 1px solid #27272a; display: flex; flex-direction: column; max-height: 92vh; width: 100%; }
.modal-md { max-width: 640px; }
.modal-lg { max-width: 960px; }
.modal-header, .modal-footer { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #121216; border-bottom: 1px solid #27272a; font-size: 12px; font-weight: 600; }
.modal-footer { border-bottom: none; border-top: 1px solid #27272a; justify-content: flex-end; gap: 8px; }
.modal-body { padding: 14px; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
.form-grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.form-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.form-grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.col-span-2 { grid-column: span 2; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: #a1a1aa; }
input[type="text"], input[type="number"], select { background: #09090b; border: 1px solid #27272a; color: #fafafa; padding: 5px 8px; font-size: 11px; }
.checkbox-row { display: flex; gap: 16px; padding: 6px 0; border-bottom: 1px solid #18181b; }
.checkbox-row label { flex-direction: row; align-items: center; color: #fafafa; }
.dual-style-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.style-pane { border: 1px solid #27272a; background: #09090b; display: flex; flex-direction: column; }
.pane-subheader { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: #121216; border-bottom: 1px solid #27272a; font-size: 11px; }
.style-list-row { display: flex; height: 220px; }
.style-list { flex: 1; overflow: auto; }
.style-item { width: 100%; text-align: left; background: transparent; color: #fafafa; border-bottom: 1px solid #18181b; padding: 7px 10px; display: flex; align-items: center; gap: 8px; }
.style-item.active { background: #18181b; }
.arrange-col { width: 38px; border-left: 1px solid #27272a; background: #121216; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.arrange-col button { width: 26px; height: 26px; padding: 0; background: #09090b; color: #fafafa; border: 1px solid #27272a; }
.style-actions { padding: 8px; border-top: 1px solid #27272a; background: #121216; display: flex; flex-direction: column; gap: 6px; }
.wide-btn { width: 100%; padding: 6px; font-weight: 600; }
.four-btns { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.align-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-top: 4px; }
.align-cell { border: 1px solid #27272a; background: #09090b; padding: 6px; text-align: center; cursor: pointer; font-family: monospace; color: #fafafa; }
.align-cell.active { background: #fafafa; color: #09090b; font-weight: 700; }
.color-card { border: 1px solid #27272a; background: #09090b; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.preview-box { border: 1px solid #27272a; background: #09090b; }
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

  function parseStyleLine(rawLine) {
    const p = rawLine.replace(/^Style:\\s*/i, '').split(',').map((s) => s.trim());
    return {
      name: p[0] || 'Default', fontname: p[1] || 'Plus Jakarta Sans', fontsize: Number(p[2]) || 48,
      primaryColour: p[3] || '&H00FAFAFA', secondaryColour: p[4] || '&H0052525B',
      outlineColour: p[5] || '&H0009090B', backColour: p[6] || '&H8009090B',
      bold: p[7] === '-1', italic: p[8] === '-1', underline: p[9] === '-1', strikeOut: p[10] === '-1',
      scaleX: Number(p[11] || 100), scaleY: Number(p[12] || 100), spacing: Number(p[13] || 0),
      angle: Number(p[14] || 0), borderStyle: Number(p[15] || 1), outline: Number(p[16] || 2),
      shadow: Number(p[17] || 0), alignment: Number(p[18] || 2), marginL: Number(p[19] || 20),
      marginR: Number(p[20] || 20), marginV: Number(p[21] || 24), encoding: Number(p[22] || 1),
    };
  }

  function serializeStyle(s) {
    return 'Style: ' + [s.name, s.fontname, s.fontsize, s.primaryColour, s.secondaryColour, s.outlineColour, s.backColour,
      s.bold ? -1 : 0, s.italic ? -1 : 0, s.underline ? -1 : 0, s.strikeOut ? -1 : 0,
      s.scaleX, s.scaleY, s.spacing, s.angle, s.borderStyle, s.outline, s.shadow,
      s.alignment, s.marginL, s.marginR, s.marginV, s.encoding].join(',');
  }

  function uniqueName(desired, existing) {
    const base = (desired || 'New style').trim();
    const set = new Set(existing.map((n) => n.toLowerCase()));
    if (!set.has(base.toLowerCase())) return base;
    const stem = base.replace(/\\s*\\(\\d+\\)$/, '').trim();
    let i = 2;
    while (set.has((stem + ' (' + i + ')').toLowerCase())) i++;
    return stem + ' (' + i + ')';
  }

  function assToRgba(ass) {
    const c = (ass || '&H00FFFFFF').replace(/^&H/i, '').padStart(8, '0').slice(-8);
    const aa = parseInt(c.slice(0, 2), 16) || 0;
    const bb = parseInt(c.slice(2, 4), 16) || 0;
    const gg = parseInt(c.slice(4, 6), 16) || 0;
    const rr = parseInt(c.slice(6, 8), 16) || 0;
    const hex = '#' + [rr, gg, bb].map((n) => n.toString(16).padStart(2, '0')).join('');
    return { hex, alpha: aa, rgba: 'rgba(' + rr + ',' + gg + ',' + bb + ',' + (1 - aa / 255).toFixed(2) + ')' };
  }

  function rgbaToAss(hex, alpha) {
    const h = hex.replace('#', '').padEnd(6, 'F').toUpperCase();
    return '&H' + Math.max(0, Math.min(255, alpha)).toString(16).padStart(2, '0').toUpperCase() + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2);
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
      el.innerHTML = list.map((s, i) => '<button type="button" class="style-item ' + (i === selIdx ? 'active' : '') + '" data-i="' + i + '"><span class="mono">' + s.name + '</span></button>').join('');
      el.querySelectorAll('.style-item').forEach((b) => b.addEventListener('click', () => onSelect(Number(b.getAttribute('data-i')))));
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
    if (!base) return;
    if (mode === 'copy') base.name = base.name + ' Copy';
    editorSession = { side, mode, idx, draft: base };
    document.getElementById('styleEditorTitle').textContent = mode.toUpperCase() + ' Style (' + side + ')';
    const form = document.getElementById('styleEditorForm');
    ['name','fontname','fontsize','encoding','marginL','marginR','marginV','outline','shadow','borderStyle','scaleX','scaleY','angle','spacing'].forEach((k) => {
      if (form.elements[k]) form.elements[k].value = base[k];
    });
    ['bold','italic','underline','strikeOut'].forEach((k) => { form.elements[k].checked = Boolean(base[k]); });

    const cCont = document.getElementById('colorControlsContainer');
    cCont.innerHTML = [['primaryColour','Primary'],['secondaryColour','Secondary'],['outlineColour','Outline'],['backColour','Shadow']].map(([key, label]) => {
      const info = assToRgba(base[key]);
      return '<div class="color-card"><span>' + label + '</span><input type="color" data-ckey="' + key + '" value="' + info.hex + '" /><input type="range" min="0" max="255" data-akey="' + key + '" value="' + info.alpha + '" /><input type="text" data-hkey="' + key + '" value="' + base[key] + '" class="mono" /></div>';
    }).join('');
    cCont.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
      const k = inp.getAttribute('data-ckey') || inp.getAttribute('data-akey') || inp.getAttribute('data-hkey');
      if (inp.hasAttribute('data-hkey')) editorSession.draft[k] = inp.value;
      else {
        const hex = cCont.querySelector('[data-ckey="' + k + '"]').value;
        const alpha = Number(cCont.querySelector('[data-akey="' + k + '"]').value);
        editorSession.draft[k] = rgbaToAss(hex, alpha);
        cCont.querySelector('[data-hkey="' + k + '"]').value = editorSession.draft[k];
      }
      updatePreview();
    }));

    const aGrid = document.getElementById('alignmentGrid');
    aGrid.innerHTML = [7,8,9,4,5,6,1,2,3].map((n) => '<button type="button" class="align-cell ' + (base.alignment === n ? 'active' : '') + '" data-align="' + n + '">' + n + '</button>').join('');
    aGrid.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => {
      editorSession.draft.alignment = Number(b.getAttribute('data-align'));
      aGrid.querySelectorAll('[data-align]').forEach((x) => x.classList.toggle('active', x === b));
      updatePreview();
    }));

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
    ['name','fontname'].forEach((k) => { editorSession.draft[k] = form.elements[k].value; });
    ['fontsize','encoding','marginL','marginR','marginV','outline','shadow','borderStyle','scaleX','scaleY','angle','spacing'].forEach((k) => {
      editorSession.draft[k] = Number(form.elements[k].value || 0);
    });
    ['bold','italic','underline','strikeOut'].forEach((k) => { editorSession.draft[k] = form.elements[k].checked; });
    updatePreview();
  });

  document.getElementById('styleEditorForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const list = editorSession.side === 'library' ? libraryStyles : scriptStyles;
    const others = editorSession.mode === 'edit' ? list.filter((_, i) => i !== editorSession.idx).map((s) => s.name) : list.map((s) => s.name);
    editorSession.draft.name = uniqueName(editorSession.draft.name, others);
    if (editorSession.mode === 'edit') list[editorSession.idx] = editorSession.draft;
    else list.push(editorSession.draft);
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
      rawDoc = content;
      docFormat = format;
      scriptStyles = content.split(/\\r?\\n/).filter((l) => l.startsWith('Style:')).map(parseStyleLine);
      renderLists();
    },
    setLibrary(lines) {
      libraryStyles = (lines || []).map((l) => typeof l === 'string' ? parseStyleLine(l) : l);
      renderLists();
    },
    mergeLibrary(lines) {
      (lines || []).forEach((l) => {
        const s = typeof l === 'string' ? parseStyleLine(l) : l;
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
const videoEl = document.getElementById('videoEl');
const playBtn = document.getElementById('playBtn');
const seeker = document.getElementById('seeker');
const timecode = document.getElementById('timecode');
const audioDuration = document.getElementById('audioDuration');
const overlay = document.getElementById('subtitleOverlay');
const assRows = document.getElementById('assRows');
const lineCount = document.getElementById('lineCount');
const formatLabel = document.getElementById('formatLabel');
const canvas = document.getElementById('waveformCanvas');

let parsedRows = [];
let waveformPeaks = [];
let durationMs = 16000;
let playheadMs = 0;
let selectedLineNumber = 1;

document.getElementById('loadMediaBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'openMediaDialog' });
});

document.getElementById('splitRawBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'openRawSplit' });
});

document.getElementById('askCopilotBtn').addEventListener('click', () => {
  vscode.postMessage({ type: 'askCopilot' });
});

playBtn.addEventListener('click', () => {
  if (videoEl.paused) { videoEl.play(); playBtn.textContent = 'Pause'; }
  else { videoEl.pause(); playBtn.textContent = 'Play'; }
});

seeker.addEventListener('input', () => {
  playheadMs = Number(seeker.value) * 1000;
  if (videoEl.src) videoEl.currentTime = Number(seeker.value);
  renderSyncedViews();
  publishState();
});

videoEl.addEventListener('timeupdate', () => {
  playheadMs = Math.round(videoEl.currentTime * 1000);
  seeker.value = String(videoEl.currentTime);
  renderSyncedViews();
  publishState();
});

canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  playheadMs = Math.round(ratio * durationMs);
  seeker.value = String(playheadMs / 1000);
  if (videoEl.src) videoEl.currentTime = playheadMs / 1000;
  renderSyncedViews();
  publishState();
});

function toMs(t) {
  const m = /^(\\d+):(\\d{1,2}):(\\d{1,2})[.:,](\\d{1,3})$/.exec((t || '').trim());
  if (!m) return 0;
  const ms = m[4].length === 3 ? Number(m[4]) : Number(m[4].padEnd(2, '0')) * 10;
  return Number(m[1]) * 3600000 + Number(m[2]) * 60000 + Number(m[3]) * 1000 + ms;
}

function fmt(ms) {
  const cs = Math.floor((ms % 1000) / 10);
  const s = Math.floor(ms / 1000) % 60;
  const min = Math.floor(ms / 60000) % 60;
  const hr = Math.floor(ms / 3600000);
  return [hr, min, s].map((n) => String(n).padStart(2, '0')).join(':') + '.' + String(cs).padStart(2, '0');
}

function parseRows(content, format) {
  if (format === 'srt' || format === 'vtt') {
    const blocks = content.replace(/^WEBVTT[^\\n]*\\n*/i, '').trim().split(/\\n{2,}/);
    const rows = [];
    for (const block of blocks) {
      const lines = block.split(/\\r?\\n/);
      const arrowIdx = lines.findIndex((l) => l.includes('-->'));
      if (arrowIdx === -1) continue;
      const [start, endPart] = lines[arrowIdx].split('-->').map((s) => s.trim());
      const end = (endPart || '').split(/\\s+/)[0];
      rows.push({ lineNumber: rows.length + 1, layer: 0, start, end, startMs: toMs(start), endMs: toMs(end), text: lines.slice(arrowIdx + 1).join(' ') });
    }
    return rows;
  }
  return content.split(/\\r?\\n/).filter((l) => l.startsWith('Dialogue:')).map((line, i) => {
    const parts = line.slice(9).trim().split(',');
    return { lineNumber: i + 1, layer: parts[0], start: parts[1], end: parts[2], startMs: toMs(parts[1]), endMs: toMs(parts[2]), text: parts.slice(9).join(',') };
  });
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
  assRows.innerHTML = parsedRows.map((row) =>
    \`<tr data-line="\${row.lineNumber}" class="\${row.lineNumber === selectedLineNumber ? 'selected' : ''}"><td class="mono">\${row.lineNumber}</td><td class="mono">\${row.layer}</td><td class="mono">\${row.start}</td><td class="mono">\${row.end}</td><td class="mono">\${row.text}</td></tr>\`
  ).join('');
  assRows.querySelectorAll('tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      selectedLineNumber = Number(tr.getAttribute('data-line'));
      const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
      if (sel) {
        playheadMs = sel.startMs;
        seeker.value = String(playheadMs / 1000);
        if (videoEl.src) videoEl.currentTime = playheadMs / 1000;
      }
      renderSyncedViews();
      publishState();
    });
  });
}

function renderSyncedViews() {
  timecode.textContent = fmt(playheadMs);
  renderGrid();
  const active = parsedRows.find((r) => playheadMs >= r.startMs && playheadMs <= r.endMs);
  if (!active) {
    overlay.innerHTML = '';
  } else {
    const elapsed = playheadMs - active.startMs;
    let offset = 0;
    const html = active.text.replace(/\\{([^}]*)\\}([^{]*)/g, (_, tags, word) => {
      const k = /\\\\(?:kf|ko|k|K)(\\d+)/.exec(tags);
      const dur = k ? Number(k[1]) * 10 : 0;
      const done = dur === 0 || elapsed >= offset + dur / 2;
      offset += dur;
      return \`<span class="\${done ? 'k-done' : 'k-pending'}">\${word}</span>\`;
    });
    overlay.innerHTML = html === active.text ? active.text.replace(/\\{[^}]*\\}/g, '') : html;
  }
  drawPeaks();
}

function drawPeaks() {
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sel = parsedRows.find((r) => r.lineNumber === selectedLineNumber);
  if (sel && durationMs > 0) {
    const x1 = (sel.startMs / durationMs) * canvas.width;
    const x2 = (sel.endMs / durationMs) * canvas.width;
    ctx.fillStyle = 'rgba(250, 250, 250, 0.08)';
    ctx.fillRect(x1, 0, Math.max(2, x2 - x1), canvas.height);
    let offset = 0;
    const kMatches = [...sel.text.matchAll(/\\\\(?:kf|ko|k|K)(\\d+)/g)];
    ctx.strokeStyle = '#71717a';
    for (const m of kMatches) {
      offset += Number(m[1]) * 10;
      const kx = ((sel.startMs + offset) / durationMs) * canvas.width;
      ctx.beginPath();
      ctx.moveTo(kx, 8);
      ctx.lineTo(kx, canvas.height - 8);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#e4e4e7';
  const mid = canvas.height / 2;
  const barW = Math.max(1, canvas.width / Math.max(1, waveformPeaks.length));
  waveformPeaks.forEach((p, i) => {
    const h = Math.max(2, p * canvas.height * 0.85);
    ctx.fillRect(i * barW, mid - h / 2, Math.max(1, barW - 1), h);
  });

  if (durationMs > 0) {
    const px = (playheadMs / durationMs) * canvas.width;
    ctx.strokeStyle = '#fafafa';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, canvas.height);
    ctx.stroke();
  }
}

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg.type === 'syncSubtitleDocument') {
    formatLabel.textContent = (msg.format || 'ass').toUpperCase();
    parsedRows = parseRows(msg.content, msg.format || 'ass');
    if (window.assModals) window.assModals.syncContent(msg.content, msg.format || 'ass');
    renderSyncedViews();
  } else if (msg.type === 'styleLibraryLoaded') {
    if (window.assModals) window.assModals.setLibrary(msg.styles);
  } else if (msg.type === 'mergeImportedStyles') {
    if (window.assModals) window.assModals.mergeLibrary(msg.styles);
  } else if (msg.type === 'mediaLoaded') {
    videoEl.src = msg.mediaUri;
    durationMs = Math.round((msg.durationSec || 16) * 1000);
    seeker.max = String(msg.durationSec || 100);
    audioDuration.textContent = fmt(durationMs);
    waveformPeaks = msg.waveformPeaks || [];
    renderSyncedViews();
    publishState();
  }
});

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

  generated.push(
    {
      path: '.vscodeignore',
      language: 'ignore',
      purpose: 'VSIX Packaging Rules (Excludes node_modules, TypeScript Sources & Maps)',
      content: vscodeIgnore,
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
