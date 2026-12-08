export type SubtitleFormat = 'ass' | 'srt' | 'vtt';

export interface AssStyle {
  name: string;
  fontname: string;
  fontsize: number;
  primaryColour: string;
  secondaryColour: string;
  outlineColour: string;
  backColour: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeOut: boolean;
  scaleX: number;
  scaleY: number;
  spacing: number;
  angle: number;
  borderStyle: number;
  outline: number;
  shadow: number;
  alignment: number;
  marginL: number;
  marginR: number;
  marginV: number;
  encoding: number;
  rawLine: string;
}

export interface AssDialogueLine {
  id: string;
  lineNumber: number;
  isComment: boolean;
  layer: number;
  start: string;
  end: string;
  startMs: number;
  endMs: number;
  style: string;
  actor: string;
  marginL: number;
  marginR: number;
  marginV: number;
  effect: string;
  text: string;
}

export interface AssDocument {
  sourceFormat: SubtitleFormat;
  scriptInfo: Array<{ key: string; value: string }>;
  styles: AssStyle[];
  eventsFormat: string;
  events: AssDialogueLine[];
}

export interface KaraokeSyllable {
  index: number;
  tagType: 'k' | 'kf' | 'ko' | 'K' | 'plain';
  durationCs: number;
  durationMs: number;
  startOffsetMs: number;
  endOffsetMs: number;
  text: string;
  rawTags: string;
}

export function assHexToRgba(assHex: string): {
  hex: string;
  alpha: number;
  cssRgba: string;
} {
  const cleaned = assHex.trim().replace(/^&H/i, '').replace(/&$/, '').toUpperCase();
  const padded = cleaned.padStart(8, '0').slice(-8);
  const aa = parseInt(padded.slice(0, 2), 16);
  const bb = parseInt(padded.slice(2, 4), 16);
  const gg = parseInt(padded.slice(4, 6), 16);
  const rr = parseInt(padded.slice(6, 8), 16);

  const alpha = Number.isFinite(aa) ? aa : 0;
  const r = Number.isFinite(rr) ? rr : 255;
  const g = Number.isFinite(gg) ? gg : 255;
  const b = Number.isFinite(bb) ? bb : 255;

  const hex = `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const opacity = Number((1 - alpha / 255).toFixed(3));
  return {
    hex,
    alpha,
    cssRgba: `rgba(${r}, ${g}, ${b}, ${opacity})`,
  };
}

export function rgbaToAssHex(hex: string, alpha: number): string {
  const cleanHex = hex.replace('#', '').padEnd(6, 'F').slice(0, 6);
  const rr = cleanHex.slice(0, 2).toUpperCase();
  const gg = cleanHex.slice(2, 4).toUpperCase();
  const bb = cleanHex.slice(4, 6).toUpperCase();
  const clampedAlpha = Math.max(0, Math.min(255, Math.round(alpha)));
  const aa = clampedAlpha.toString(16).padStart(2, '0').toUpperCase();
  return `&H${aa}${bb}${gg}${rr}`;
}

export function resolveUniqueStyleName(desiredName: string, existingNames: string[]): string {
  const base = desiredName.trim() || 'New style';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;

  const strippedBase = base.replace(/\s*\(\d+\)$/, '').trim();
  let counter = 2;
  while (taken.has(`${strippedBase} (${counter})`.toLowerCase())) {
    counter++;
  }
  return `${strippedBase} (${counter})`;
}

function sanitizeAssField(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[,\r\n]+/g, ' ').trim();
  return cleaned || fallback;
}

function sanitizeFiniteNumber(
  value: unknown,
  fallback: number,
  min = -10000,
  max = 10000
): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeAssColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toUpperCase();
  if (/^&H[0-9A-F]{6,8}&?$/.test(trimmed)) {
    const hex = trimmed.replace(/^&H/, '').replace(/&$/, '').padStart(8, '0').slice(-8);
    return `&H${hex}`;
  }
  return fallback;
}

export function normalizeAssStyle(input: Partial<AssStyle> & Record<string, unknown>): AssStyle {
  const alignmentRaw = Math.round(sanitizeFiniteNumber(input.alignment, 2, 1, 9));
  const borderRaw = Math.round(sanitizeFiniteNumber(input.borderStyle, 1, 1, 3)) === 3 ? 3 : 1;
  const style: AssStyle = {
    name: sanitizeAssField(input.name, 'Default'),
    fontname: sanitizeAssField(input.fontname, 'Plus Jakarta Sans'),
    fontsize: sanitizeFiniteNumber(input.fontsize, 48, 6, 300),
    primaryColour: sanitizeAssColor(input.primaryColour, '&H00FAFAFA'),
    secondaryColour: sanitizeAssColor(input.secondaryColour, '&H0052525B'),
    outlineColour: sanitizeAssColor(input.outlineColour, '&H0009090B'),
    backColour: sanitizeAssColor(input.backColour, '&H8009090B'),
    bold: Boolean(input.bold),
    italic: Boolean(input.italic),
    underline: Boolean(input.underline),
    strikeOut: Boolean(input.strikeOut),
    scaleX: sanitizeFiniteNumber(input.scaleX, 100, 1, 1000),
    scaleY: sanitizeFiniteNumber(input.scaleY, 100, 1, 1000),
    spacing: sanitizeFiniteNumber(input.spacing, 0, -50, 200),
    angle: sanitizeFiniteNumber(input.angle, 0, -360, 360),
    borderStyle: borderRaw,
    outline: sanitizeFiniteNumber(input.outline, 2, 0, 50),
    shadow: sanitizeFiniteNumber(input.shadow, 0, 0, 50),
    alignment: alignmentRaw >= 1 && alignmentRaw <= 9 ? alignmentRaw : 2,
    marginL: Math.round(sanitizeFiniteNumber(input.marginL, 20, 0, 2000)),
    marginR: Math.round(sanitizeFiniteNumber(input.marginR, 20, 0, 2000)),
    marginV: Math.round(sanitizeFiniteNumber(input.marginV, 24, 0, 2000)),
    encoding: Math.round(sanitizeFiniteNumber(input.encoding, 1, 0, 255)),
    rawLine: '',
  };
  style.rawLine = serializeAssStyle(style);
  return style;
}

export function serializeAssStyle(style: AssStyle): string {
  const safeName = sanitizeAssField(style.name, 'Default');
  const safeFont = sanitizeAssField(style.fontname, 'Plus Jakarta Sans');
  return (
    `Style: ${safeName},${safeFont},${sanitizeFiniteNumber(style.fontsize, 48, 6, 300)},` +
    `${sanitizeAssColor(style.primaryColour, '&H00FAFAFA')},${sanitizeAssColor(style.secondaryColour, '&H0052525B')},${sanitizeAssColor(style.outlineColour, '&H0009090B')},${sanitizeAssColor(style.backColour, '&H8009090B')},` +
    `${style.bold ? -1 : 0},${style.italic ? -1 : 0},${style.underline ? -1 : 0},${style.strikeOut ? -1 : 0},` +
    `${sanitizeFiniteNumber(style.scaleX, 100, 1, 1000)},${sanitizeFiniteNumber(style.scaleY, 100, 1, 1000)},${sanitizeFiniteNumber(style.spacing, 0, -50, 200)},${sanitizeFiniteNumber(style.angle, 0, -360, 360)},` +
    `${style.borderStyle === 3 ? 3 : 1},${sanitizeFiniteNumber(style.outline, 2, 0, 50)},${sanitizeFiniteNumber(style.shadow, 0, 0, 50)},${Math.round(sanitizeFiniteNumber(style.alignment, 2, 1, 9))},` +
    `${Math.round(sanitizeFiniteNumber(style.marginL, 20, 0, 2000))},${Math.round(sanitizeFiniteNumber(style.marginR, 20, 0, 2000))},${Math.round(sanitizeFiniteNumber(style.marginV, 24, 0, 2000))},${Math.round(sanitizeFiniteNumber(style.encoding, 1, 0, 255))}`
  );
}

export function createDefaultStyle(name = 'New style'): AssStyle {
  const style: AssStyle = {
    name,
    fontname: 'Plus Jakarta Sans',
    fontsize: 56,
    primaryColour: '&H00FAFAFA',
    secondaryColour: '&H0052525B',
    outlineColour: '&H0009090B',
    backColour: '&H8009090B',
    bold: true,
    italic: false,
    underline: false,
    strikeOut: false,
    scaleX: 100,
    scaleY: 100,
    spacing: 0,
    angle: 0,
    borderStyle: 1,
    outline: 3,
    shadow: 1,
    alignment: 2,
    marginL: 48,
    marginR: 48,
    marginV: 64,
    encoding: 1,
    rawLine: '',
  };
  style.rawLine = serializeAssStyle(style);
  return style;
}

export function parseAssStyleLine(rawLine: string): AssStyle {
  const body = rawLine.trim().replace(/^Style:\s*/i, '');
  const parts = body.split(',').map((s) => s.trim());
  const parseFlag = (v: string | undefined) => v === '-1' || v === '1';
  return normalizeAssStyle({
    name: parts[0] || 'Default',
    fontname: parts[1] || 'Plus Jakarta Sans',
    fontsize: parts[2] !== undefined && parts[2] !== '' ? Number(parts[2]) : 48,
    primaryColour: parts[3] || '&H00FAFAFA',
    secondaryColour: parts[4] || '&H0052525B',
    outlineColour: parts[5] || '&H0009090B',
    backColour: parts[6] || '&H8009090B',
    bold: parseFlag(parts[7]),
    italic: parseFlag(parts[8]),
    underline: parseFlag(parts[9]),
    strikeOut: parseFlag(parts[10]),
    scaleX: parts[11] !== undefined && parts[11] !== '' ? Number(parts[11]) : 100,
    scaleY: parts[12] !== undefined && parts[12] !== '' ? Number(parts[12]) : 100,
    spacing: parts[13] !== undefined && parts[13] !== '' ? Number(parts[13]) : 0,
    angle: parts[14] !== undefined && parts[14] !== '' ? Number(parts[14]) : 0,
    borderStyle: parts[15] !== undefined && parts[15] !== '' ? Number(parts[15]) : 1,
    outline: parts[16] !== undefined && parts[16] !== '' ? Number(parts[16]) : 2,
    shadow: parts[17] !== undefined && parts[17] !== '' ? Number(parts[17]) : 0,
    alignment: parts[18] !== undefined && parts[18] !== '' ? Number(parts[18]) : 2,
    marginL: parts[19] !== undefined && parts[19] !== '' ? Number(parts[19]) : 20,
    marginR: parts[20] !== undefined && parts[20] !== '' ? Number(parts[20]) : 20,
    marginV: parts[21] !== undefined && parts[21] !== '' ? Number(parts[21]) : 24,
    encoding: parts[22] !== undefined && parts[22] !== '' ? Number(parts[22]) : 1,
  });
}

export const DEFAULT_PRESET_STYLES: AssStyle[] = [
  parseAssStyleLine(
    'Style: BroadcastKaraoke,Plus Jakarta Sans,64,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,1,2,48,48,72,1'
  ),
  parseAssStyleLine(
    'Style: TopCreditsMono,JetBrains Mono,34,&H00E4E4E7,&H003F3F46,&H0009090B,&H8009090B,0,0,0,0,100,100,1.5,0,1,2,0,8,48,48,40,1'
  ),
  parseAssStyleLine(
    'Style: DialogueClean,Public Sans,52,&H00FAFAFA,&H0071717A,&H0009090B,&H99000000,0,0,0,0,100,100,0,0,1,2.5,1.5,2,60,60,54,1'
  ),
];

export function parseAssTimeToMs(timeStr: string, format: SubtitleFormat = 'ass'): number {
  const cleaned = timeStr.trim();
  const assMatch = /^(\d+):(\d{1,2}):(\d{1,2})[.:,](\d{1,3})$/.exec(cleaned);
  if (assMatch) {
    const hours = Number(assMatch[1]);
    const minutes = Number(assMatch[2]);
    const seconds = Number(assMatch[3]);
    const fracRaw = assMatch[4];
    const ms =
      format === 'ass'
        ? fracRaw.length === 3
          ? Number(fracRaw)
          : Number(fracRaw) * 10
        : Number(fracRaw.padEnd(3, '0').slice(0, 3));
    return hours * 3600000 + minutes * 60000 + seconds * 1000 + ms;
  }
  const shortVttMatch = /^(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(cleaned);
  if (shortVttMatch) {
    const minutes = Number(shortVttMatch[1]);
    const seconds = Number(shortVttMatch[2]);
    const fracRaw = shortVttMatch[3];
    const ms =
      format === 'ass'
        ? fracRaw.length === 3
          ? Number(fracRaw)
          : Number(fracRaw) * 10
        : Number(fracRaw.padEnd(3, '0').slice(0, 3));
    return minutes * 60000 + seconds * 1000 + ms;
  }
  return 0;
}

export function formatMsToAssTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalCs = Math.round(clamped / 10);
  const cs = totalCs % 100;
  const totalSeconds = Math.floor(totalCs / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatMsToSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const millis = clamped % 1000;
  const totalSeconds = Math.floor(clamped / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function formatMsToVttTime(ms: number): string {
  return formatMsToSrtTime(ms).replace(',', '.');
}

export function formatMsToBroadcastTimecode(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const cs = Math.floor((clamped % 1000) / 10);
  const totalSeconds = Math.floor(clamped / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function stripAssTags(text: string): string {
  return text
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\N/g, ' ')
    .replace(/\\n/g, ' ');
}

export function parseKaraokeTokens(text: string): KaraokeSyllable[] {
  const tokens: KaraokeSyllable[] = [];
  const blockRegex = /(\{[^}]*\})|([^{]+)/g;
  let match: RegExpExecArray | null;
  let currentOffsetMs = 0;
  let pendingTagType: KaraokeSyllable['tagType'] = 'plain';
  let pendingDurationCs = 0;
  let pendingRawTags = '';
  let index = 0;

  while ((match = blockRegex.exec(text)) !== null) {
    if (match[1]) {
      const block = match[1];
      pendingRawTags += block;
      const kMatch = /\\(kf|ko|k|K)(\d+)/.exec(block);
      if (kMatch) {
        pendingTagType = kMatch[1] as KaraokeSyllable['tagType'];
        pendingDurationCs = Number(kMatch[2]);
      }
    } else if (match[2]) {
      const chunk = match[2];
      const durationMs = pendingDurationCs * 10;
      tokens.push({
        index: index++,
        tagType: pendingTagType,
        durationCs: pendingDurationCs,
        durationMs,
        startOffsetMs: currentOffsetMs,
        endOffsetMs: currentOffsetMs + durationMs,
        text: chunk,
        rawTags: pendingRawTags,
      });
      currentOffsetMs += durationMs;
      pendingTagType = 'plain';
      pendingDurationCs = 0;
      pendingRawTags = '';
    }
  }

  return tokens;
}

const DEFAULT_SCRIPT_INFO = [
  { key: ';', value: 'SubStation Alpha Broadcast Document' },
  { key: 'Title', value: 'Monochrome Broadcast Karaoke Reference' },
  { key: 'Original Script', value: 'Broadcast Studio' },
  { key: 'Original Translation', value: '' },
  { key: 'Original Editing', value: '' },
  { key: 'Original Timing', value: '' },
  { key: 'ScriptType', value: 'v4.00+' },
  { key: 'WrapStyle', value: '0' },
  { key: 'ScaledBorderAndShadow', value: 'yes' },
  { key: 'YCbCr Matrix', value: 'TV.709' },
  { key: 'PlayResX', value: '1920' },
  { key: 'PlayResY', value: '1080' },
];

const DEFAULT_STYLE: AssStyle = parseAssStyleLine(
  'Style: Default,Plus Jakarta Sans,64,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,0,2,48,48,72,1'
);

export function detectSubtitleFormat(raw: string, fileName?: string): SubtitleFormat {
  const lower = fileName?.toLowerCase() ?? '';
  if (lower.endsWith('.vtt')) return 'vtt';
  if (lower.endsWith('.srt')) return 'srt';
  if (lower.endsWith('.ass') || lower.endsWith('.ssa')) return 'ass';

  const trimmed = raw.replace(/^\uFEFF/, '').trimStart();
  if (/^WEBVTT/i.test(trimmed)) return 'vtt';
  if (/^\[(Script Info|V4\+? Styles|Events)\]/im.test(trimmed)) return 'ass';
  if (/-->/.test(trimmed)) return 'srt';
  return 'ass';
}

export function parseSubtitleDocument(raw: string, fileName?: string): AssDocument {
  const format = detectSubtitleFormat(raw, fileName);
  if (format === 'vtt') return parseVttDocument(raw);
  if (format === 'srt') return parseSrtDocument(raw);
  return parseAssDocument(raw);
}

export function parseSrtDocument(raw: string): AssDocument {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  const blocks = normalized ? normalized.split(/\n{2,}/) : [];
  const events: AssDialogueLine[] = [];
  let lineNumber = 1;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const timingLine = lines[arrowIdx];
    const [rawStart, rawEndPart] = timingLine.split('-->').map((s) => s.trim());
    const rawEnd = (rawEndPart || '').split(/\s+/)[0] || '00:00:02,000';
    const startMs = parseAssTimeToMs(rawStart, 'srt');
    const endMs = parseAssTimeToMs(rawEnd, 'srt');
    const textLines = lines.slice(arrowIdx + 1).join('\\N');

    events.push({
      id: `line-${lineNumber}`,
      lineNumber: lineNumber++,
      isComment: false,
      layer: 0,
      start: formatMsToAssTime(startMs),
      end: formatMsToAssTime(endMs),
      startMs,
      endMs,
      style: 'Default',
      actor: '',
      marginL: 0,
      marginR: 0,
      marginV: 0,
      effect: '',
      text: textLines,
    });
  }

  return {
    sourceFormat: 'srt',
    scriptInfo: DEFAULT_SCRIPT_INFO,
    styles: [DEFAULT_STYLE],
    eventsFormat:
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    events,
  };
}

export function parseVttDocument(raw: string): AssDocument {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  const withoutHeader = normalized.replace(/^WEBVTT[^\n]*\n*/i, '');
  const blocks = withoutHeader ? withoutHeader.split(/\n{2,}/) : [];
  const events: AssDialogueLine[] = [];
  let lineNumber = 1;

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed || /^(NOTE|STYLE|REGION)\b/i.test(trimmed)) continue;

    const lines = trimmed.split('\n');
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const timingLine = lines[arrowIdx];
    const [rawStart, rawEndAndSettings] = timingLine.split('-->').map((s) => s.trim());
    const endTokens = (rawEndAndSettings || '').split(/\s+/);
    const rawEnd = endTokens[0] || '00:00:02.000';
    const cueSettings = endTokens.slice(1).join(' ');
    const startMs = parseAssTimeToMs(rawStart, 'vtt');
    const endMs = parseAssTimeToMs(rawEnd, 'vtt');
    const textLines = lines.slice(arrowIdx + 1).join('\\N');

    events.push({
      id: `line-${lineNumber}`,
      lineNumber: lineNumber++,
      isComment: false,
      layer: 0,
      start: formatMsToAssTime(startMs),
      end: formatMsToAssTime(endMs),
      startMs,
      endMs,
      style: 'Default',
      actor: arrowIdx > 0 ? lines[0].trim() : '',
      marginL: 0,
      marginR: 0,
      marginV: 0,
      effect: cueSettings,
      text: textLines,
    });
  }

  return {
    sourceFormat: 'vtt',
    scriptInfo: DEFAULT_SCRIPT_INFO,
    styles: [DEFAULT_STYLE],
    eventsFormat:
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    events,
  };
}

export function parseAssDocument(raw: string): AssDocument {
  const lines = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  let section: 'none' | 'info' | 'styles' | 'events' = 'none';

  const scriptInfo: Array<{ key: string; value: string }> = [];
  const styles: AssStyle[] = [];
  let eventsFormat =
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';
  const events: AssDialogueLine[] = [];
  let eventIndex = 1;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const header = trimmed.toLowerCase();
      if (header === '[script info]') section = 'info';
      else if (header === '[v4+ styles]' || header === '[v4 styles]') section = 'styles';
      else if (header === '[events]') section = 'events';
      else section = 'none';
      continue;
    }

    if (section === 'info') {
      if (trimmed.startsWith(';')) {
        scriptInfo.push({ key: ';', value: trimmed.slice(1).trim() });
      } else {
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          scriptInfo.push({
            key: trimmed.slice(0, colonIdx).trim(),
            value: trimmed.slice(colonIdx + 1).trim(),
          });
        }
      }
    } else if (section === 'styles') {
      if (trimmed.startsWith('Style:')) {
        styles.push(parseAssStyleLine(trimmed));
      }
    } else if (section === 'events') {
      if (trimmed.startsWith('Format:')) {
        eventsFormat = trimmed;
        continue;
      }
      const isDialogue = trimmed.startsWith('Dialogue:');
      const isComment = trimmed.startsWith('Comment:');
      if (!isDialogue && !isComment) continue;

      const body = trimmed.slice(isDialogue ? 9 : 8).trimStart();
      const parts: string[] = [];
      let cursor = 0;
      for (let i = 0; i < 9; i++) {
        const commaIdx = body.indexOf(',', cursor);
        if (commaIdx === -1) break;
        parts.push(body.slice(cursor, commaIdx).trim());
        cursor = commaIdx + 1;
      }
      parts.push(body.slice(cursor));

      const start = parts[1] || '0:00:00.00';
      const end = parts[2] || '0:00:02.00';
      events.push({
        id: `line-${eventIndex}`,
        lineNumber: eventIndex++,
        isComment,
        layer: Number(parts[0]) || 0,
        start,
        end,
        startMs: parseAssTimeToMs(start, 'ass'),
        endMs: parseAssTimeToMs(end, 'ass'),
        style: parts[3] || 'Default',
        actor: parts[4] || '',
        marginL: Number(parts[5]) || 0,
        marginR: Number(parts[6]) || 0,
        marginV: Number(parts[7]) || 0,
        effect: parts[8] || '',
        text: parts[9] ?? '',
      });
    }
  }

  return {
    sourceFormat: 'ass',
    scriptInfo: scriptInfo.length > 0 ? scriptInfo : DEFAULT_SCRIPT_INFO,
    styles: styles.length > 0 ? styles : [DEFAULT_STYLE],
    eventsFormat,
    events,
  };
}

export function serializeAssDocument(doc: AssDocument): string {
  const out: string[] = [];
  out.push('[Script Info]');
  for (const item of doc.scriptInfo) {
    if (item.key === ';') out.push(`; ${item.value}`);
    else out.push(`${item.key}: ${item.value}`);
  }
  out.push('');
  out.push('[V4+ Styles]');
  out.push(
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding'
  );
  for (const style of doc.styles) {
    out.push(serializeAssStyle(style));
  }
  out.push('');
  out.push('[Events]');
  out.push(doc.eventsFormat);
  for (const ev of doc.events) {
    const prefix = ev.isComment ? 'Comment' : 'Dialogue';
    const startStr = formatMsToAssTime(ev.startMs);
    const endStr = formatMsToAssTime(ev.endMs);
    out.push(
      `${prefix}: ${ev.layer},${startStr},${endStr},${ev.style},${ev.actor},${ev.marginL},${ev.marginR},${ev.marginV},${ev.effect},${ev.text}`
    );
  }
  return out.join('\n');
}

export function serializeSrtDocument(doc: AssDocument): string {
  const active = doc.events.filter((ev) => !ev.isComment);
  return active
    .map((ev, idx) => {
      const start = formatMsToSrtTime(ev.startMs);
      const end = formatMsToSrtTime(ev.endMs);
      const cleanText = ev.text
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n');
      return `${idx + 1}\n${start} --> ${end}\n${cleanText}`;
    })
    .join('\n\n');
}

export function serializeVttDocument(doc: AssDocument): string {
  const active = doc.events.filter((ev) => !ev.isComment);
  const cues = active
    .map((ev) => {
      const start = formatMsToVttTime(ev.startMs);
      const end = formatMsToVttTime(ev.endMs);
      const settings =
        ev.effect && ev.effect !== 'karaoke' ? ` ${ev.effect}` : '';
      const cleanText = ev.text
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n');
      const header = ev.actor ? `${ev.actor}\n` : '';
      return `${header}${start} --> ${end}${settings}\n${cleanText}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${cues}`;
}

export function serializeSubtitleDocument(
  doc: AssDocument,
  targetFormat?: SubtitleFormat
): string {
  const fmt = targetFormat ?? doc.sourceFormat;
  if (fmt === 'srt') return serializeSrtDocument(doc);
  if (fmt === 'vtt') return serializeVttDocument(doc);
  return serializeAssDocument(doc);
}

export const DEMO_ASS_SCRIPT = `[Script Info]
; SubStation Alpha Karaoke Broadcast Demo
Title: Monochrome Broadcast Karaoke Reference
Original Script: Broadcast Studio
Original Translation:
Original Editing:
Original Timing:
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: KaraokeLead,Plus Jakarta Sans,64,&H00FAFAFA,&H0052525B,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,3,0,2,48,48,72,1
Style: RomajiTop,JetBrains Mono,36,&H00E4E4E7,&H003F3F46,&H0009090B,&H8009090B,0,0,0,0,100,100,1,0,1,2,0,8,48,48,44,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:03.70,KaraokeLead,Vocal,0,0,0,karaoke,{\\fad(120,120)}{\\kf60}Mid{\\kf50}night {\\kf70}sig{\\kf60}nal {\\kf80}fades
Dialogue: 1,0:00:00.50,0:00:03.70,RomajiTop,Harmony,0,0,0,,{\\pos(960,96)}{\\fad(150,150)}CH 01 · SYNC REFERENCE
Dialogue: 0,0:00:04.00,0:00:07.40,KaraokeLead,Vocal,0,0,0,karaoke,{\\fad(100,120)}{\\kf55}Pulse {\\kf65}locks {\\kf55}on {\\kf75}the {\\kf90}grid
Dialogue: 1,0:00:04.00,0:00:07.40,RomajiTop,Harmony,0,0,0,,{\\pos(960,96)}{\\fad(120,120)}CH 02 · WAVEFORM TRACKING
Dialogue: 0,0:00:07.80,0:00:11.40,KaraokeLead,Vocal,0,0,0,karaoke,{\\fad(120,120)}{\\k50}Frame {\\k60}by {\\k70}frame {\\kf90}pre{\\kf90}cise
Dialogue: 0,0:00:11.80,0:00:15.40,KaraokeLead,Vocal,0,0,0,karaoke,{\\fad(120,180)}{\\ko60}Sing {\\ko60}along {\\kf80}with {\\kf160}time
`;
