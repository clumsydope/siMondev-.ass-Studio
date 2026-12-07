import { AssDocument, stripAssTags } from './ass-parser';

export type HighlightLanguage = 'ass' | 'srt' | 'vtt' | 'lua' | 'python';

export interface HighlightToken {
  text: string;
  kind:
    | 'plain'
    | 'section'
    | 'keyword'
    | 'tag-brace'
    | 'tag-karaoke'
    | 'tag-override'
    | 'number'
    | 'string'
    | 'comment'
    | 'operator';
}

export function tokenizeCodeLine(line: string, lang: HighlightLanguage): HighlightToken[] {
  if (!line) return [{ text: '', kind: 'plain' }];

  if (lang === 'ass') {
    return tokenizeAssLine(line);
  }
  if (lang === 'srt' || lang === 'vtt') {
    return tokenizeSrtVttLine(line, lang);
  }
  if (lang === 'lua') {
    return tokenizeScriptLine(
      line,
      '--',
      new Set([
        'local',
        'function',
        'end',
        'if',
        'then',
        'else',
        'elseif',
        'for',
        'in',
        'do',
        'while',
        'return',
        'and',
        'or',
        'not',
        'true',
        'false',
        'nil',
      ]),
      new Set(['aegisub', 'karaskel', 'subs', 'sel', 'ipairs', 'pairs', 'table', 'string', 'math'])
    );
  }
  return tokenizeScriptLine(
    line,
    '#',
    new Set([
      'import',
      'from',
      'as',
      'def',
      'class',
      'return',
      'for',
      'in',
      'if',
      'elif',
      'else',
      'with',
      'try',
      'except',
      'True',
      'False',
      'None',
      'and',
      'or',
      'not',
    ]),
    new Set(['pysubs2', 'SSAFile', 'SSAEvent', 'ffmpeg', 're', 'json', 'len', 'int', 'round', 'print'])
  );
}

function tokenizeSrtVttLine(line: string, lang: 'srt' | 'vtt'): HighlightToken[] {
  const trimmed = line.trim();
  if (lang === 'vtt' && /^WEBVTT\b/i.test(trimmed)) {
    return [{ text: line, kind: 'section' }];
  }
  if (lang === 'vtt' && /^(NOTE|STYLE|REGION)\b/i.test(trimmed)) {
    return [{ text: line, kind: 'comment' }];
  }
  if (/^\d+$/.test(trimmed)) {
    return [{ text: line, kind: 'number' }];
  }
  if (line.includes('-->')) {
    const parts = line.split('-->');
    return [
      { text: parts[0], kind: 'number' },
      { text: '-->', kind: 'keyword' },
      { text: parts.slice(1).join('-->'), kind: 'number' },
    ];
  }

  const tokens: HighlightToken[] = [];
  const tagRegex = /(<\/?[^>]+>)|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(line)) !== null) {
    if (match[1]) tokens.push({ text: match[1], kind: 'tag-override' });
    else if (match[2]) tokens.push({ text: match[2], kind: 'plain' });
  }
  return tokens;
}

function tokenizeAssLine(line: string): HighlightToken[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return [{ text: line, kind: 'section' }];
  }
  if (trimmed.startsWith(';')) {
    return [{ text: line, kind: 'comment' }];
  }

  const tokens: HighlightToken[] = [];
  const prefixMatch = /^((?:Dialogue|Comment|Style|Format|Title|ScriptType|PlayResX|PlayResY|WrapStyle|ScaledBorderAndShadow)\s*:)(.*)$/.exec(
    line
  );

  let rest = line;
  if (prefixMatch) {
    tokens.push({ text: prefixMatch[1], kind: 'keyword' });
    rest = prefixMatch[2];
  }

  const segmentRegex = /(\{[^}]*\})|([^{]+)/g;
  let match: RegExpExecArray | null;
  while ((match = segmentRegex.exec(rest)) !== null) {
    if (match[1]) {
      tokens.push(...tokenizeAssOverrideBlock(match[1]));
    } else if (match[2]) {
      tokens.push({ text: match[2], kind: 'plain' });
    }
  }

  return tokens;
}

function tokenizeAssOverrideBlock(block: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  const inner = block.slice(1, -1);
  tokens.push({ text: '{', kind: 'tag-brace' });

  const tagRegex = /(\\(?:kf|ko|k|K)\d+)|(\\[a-zA-Z0-9]+(?:\([^)]*\))?)|([^\\]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(inner)) !== null) {
    if (m[1]) {
      tokens.push({ text: m[1], kind: 'tag-karaoke' });
    } else if (m[2]) {
      tokens.push({ text: m[2], kind: 'tag-override' });
    } else if (m[3]) {
      tokens.push({ text: m[3], kind: 'plain' });
    }
  }

  tokens.push({ text: '}', kind: 'tag-brace' });
  return tokens;
}

function tokenizeScriptLine(
  line: string,
  commentPrefix: string,
  keywords: Set<string>,
  builtins: Set<string>
): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  let i = 0;

  while (i < line.length) {
    if (line.startsWith(commentPrefix, i)) {
      tokens.push({ text: line.slice(i), kind: 'comment' });
      break;
    }

    const ch = line[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length && line[j] !== quote) {
        if (line[j] === '\\') j++;
        j++;
      }
      j = Math.min(line.length, j + 1);
      tokens.push({ text: line.slice(i, j), kind: 'string' });
      i = j;
      continue;
    }

    if (/\d/.test(ch)) {
      let j = i;
      while (j < line.length && /[\d.]/.test(line[j])) j++;
      tokens.push({ text: line.slice(i, j), kind: 'number' });
      i = j;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (keywords.has(word)) {
        tokens.push({ text: word, kind: 'keyword' });
      } else if (builtins.has(word)) {
        tokens.push({ text: word, kind: 'tag-override' });
      } else {
        tokens.push({ text: word, kind: 'plain' });
      }
      i = j;
      continue;
    }

    if (/[=+\-*/<>(){}[\],.:]/.test(ch)) {
      tokens.push({ text: ch, kind: 'operator' });
      i++;
      continue;
    }

    let j = i;
    while (j < line.length && !/["'\dA-Za-z_=+\-*/<>(){}[\],.:]/.test(line[j])) {
      if (line.startsWith(commentPrefix, j)) break;
      j++;
    }
    tokens.push({ text: line.slice(i, j), kind: 'plain' });
    i = j;
  }

  return tokens;
}

export function generateLuaAutomationScript(doc: AssDocument): string {
  const sampleLine = doc.events[0];
  const sampleText = sampleLine ? stripAssTags(sampleLine.text) : 'Midnight signal fades';
  return `-- Aegisub Automation 4 / VS Code ASS Karaoke Template
local tr = aegisub.gettext
script_name = "Monochrome Broadcast KaraokeFX"
script_description = "Generates layered \\kf syllable wipes and fade transitions"
script_version = "1.0.0"

include("karaskel.lua")

function apply_karaoke_template(subs, sel)
  local meta, styles = karaskel.collect_head(subs, false)
  for _, i in ipairs(sel) do
    local line = subs[i]
    karaskel.preproc_line(subs, meta, styles, line)
    -- Target dialogue: "${sampleText}"
    for s_idx, syl in ipairs(line.kara) do
      local l = table.copy(line)
      local start_cs = math.floor(syl.start_time / 10)
      local end_cs = math.floor(syl.end_time / 10)
      l.layer = line.layer + 1
      l.text = string.format("{\\\\pos(%d,%d)\\\\t(%d,%d,\\\\fscx108\\\\fscy108)}%s",
        math.floor(line.center), math.floor(line.middle),
        start_cs * 10, end_cs * 10, syl.text_stripped)
      subs.append(l)
    end
    aegisub.set_undo_point(script_name)
  end
end

aegisub.register_macro(script_name, script_description, apply_karaoke_template)`;
}

export function generatePythonKaraokeScript(doc: AssDocument): string {
  const count = doc.events.length;
  return `# Python pysubs2 + FFmpeg Multi-Format (.ass/.srt/.vtt) Synchronizer
import re
import pysubs2

def split_karaoke_syllables(text: str, total_cs: int) -> str:
    words = [w for w in re.sub(r"\\{[^}]*\\}", "", text).split(" ") if w]
    if not words:
        return text
    per_word = max(10, total_cs // len(words))
    remainder = total_cs - per_word * len(words)
    chunks = []
    for idx, word in enumerate(words):
        dur = per_word + (remainder if idx == len(words) - 1 else 0)
        chunks.append(f"{{\\\\kf{dur}}}{word}")
    return " ".join(chunks)

def process_subtitle_file(input_path: str, output_path: str) -> None:
    # pysubs2 automatically detects .ass, .ssa, .srt, and .vtt
    subs = pysubs2.load(input_path, encoding="utf-8")
    # Processing ${count} parsed dialogue events
    for event in subs:
        if event.is_comment:
            continue
        duration_cs = max(10, int(round((event.end - event.start) / 10)))
        if "\\\\k" not in event.text:
            event.text = split_karaoke_syllables(event.text, duration_cs)
    subs.save(output_path)

if __name__ == "__main__":
    process_subtitle_file("input.srt", "output_karaoke.ass")`;
}
