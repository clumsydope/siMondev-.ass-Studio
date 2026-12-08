import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

interface IncomingAssLine {
  lineNumber: number;
  layer: number;
  start: string;
  end: string;
  startMs: number;
  endMs: number;
  style: string;
  text: string;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets to run the AI subtitle assistant.',
        },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const body = await req.json();
    const {
      instruction,
      mode,
      sourceFormat,
      lines,
      selectedLineNumbers,
    }: {
      instruction: string;
      mode: 'batch_edit' | 'karaoke_sync' | 'lua_script' | 'python_script';
      sourceFormat?: 'ass' | 'srt' | 'vtt';
      lines: IncomingAssLine[];
      selectedLineNumbers?: number[];
    } = body;

    if (!instruction || !Array.isArray(lines)) {
      return NextResponse.json(
        { error: 'Missing required instruction or subtitle lines payload.' },
        { status: 400 }
      );
    }

    const systemInstruction = `You are an expert SubStation Alpha (.ass), SubRip (.srt), and WebVTT (.vtt) subtitle engineer, karaoke timer, and VS Code automation scripter.
Rules:
1. When mode is "batch_edit" or "karaoke_sync", return exact line patches in the "patches" array referencing the exact "lineNumber" values provided.
2. For karaoke synchronization, remember that 1 second = 100 centiseconds (cs). The sum of \\k / \\kf / \\ko durations in a line MUST closely match round((endMs - startMs) / 10). Preserve any leading \\fad(...) or \\pos(...) tags unless asked to change them.
3. Format patch timestamps strictly as H:MM:SS.cs (for example 0:00:04.25), which will be converted automatically when exporting to .srt or .vtt.
4. When mode is "lua_script" or "python_script", populate "scriptCode" with clean, runnable Aegisub Automation 4 Lua (using karaskel) or Python (using pysubs2) code, and leave "patches" empty unless line edits are also explicitly requested.
5. Keep "summary" concise (1-2 sentences).`;

    const promptPayload = JSON.stringify(
      {
        mode,
        sourceFormat: sourceFormat ?? 'ass',
        instruction,
        selectedLineNumbers: selectedLineNumbers ?? [],
        lines: lines.slice(0, 80),
      },
      null,
      2
    );

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Process this SubStation Alpha (.ass) editing request:\n${promptPayload}`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Concise summary of the batch changes or generated script.',
            },
            patches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  lineNumber: { type: Type.INTEGER },
                  layer: { type: Type.INTEGER },
                  start: { type: Type.STRING },
                  end: { type: Type.STRING },
                  text: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                },
                required: ['lineNumber', 'text', 'rationale'],
              },
            },
            scriptCode: {
              type: Type.STRING,
              description: 'Optional Lua or Python automation script.',
            },
          },
          required: ['summary', 'patches'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText);
    return NextResponse.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini API error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
