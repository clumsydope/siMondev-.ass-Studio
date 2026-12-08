'use client';

import React from 'react';
import { HighlightLanguage, HighlightToken, tokenizeCodeLine } from '@/lib/syntax-highlighter';

interface SyntaxCodeBlockProps {
  code: string;
  language: HighlightLanguage;
  showLineNumbers?: boolean;
  maxHeightClass?: string;
}

function tokenClassName(kind: HighlightToken['kind']): string {
  switch (kind) {
    case 'section':
      return 'text-[var(--ink-primary)] font-semibold';
    case 'keyword':
      return 'text-[var(--ink-primary)] font-medium';
    case 'tag-karaoke':
      return 'bg-[var(--bg-hover)] text-[var(--ink-primary)] underline decoration-[var(--ink-secondary)] underline-offset-2 px-0.5';
    case 'tag-override':
      return 'text-[var(--ink-primary)]';
    case 'tag-brace':
      return 'text-[var(--ink-muted)]';
    case 'number':
      return 'text-[var(--ink-secondary)]';
    case 'string':
      return 'text-[var(--ink-secondary)] italic';
    case 'comment':
      return 'text-[var(--ink-muted)]';
    case 'operator':
      return 'text-[var(--ink-secondary)]';
    default:
      return 'text-[var(--ink-primary)]';
  }
}

export function SyntaxCodeBlock({
  code,
  language,
  showLineNumbers = true,
  maxHeightClass = 'max-h-[420px]',
}: SyntaxCodeBlockProps) {
  const lines = code.split('\n');

  return (
    <div
      className={`overflow-auto bg-[var(--bg-editor)] border border-[var(--border-hairline)] font-mono text-xs leading-5 ${maxHeightClass}`}
    >
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, idx) => {
            const tokens = tokenizeCodeLine(line, language);
            return (
              <tr key={idx} className="hover:bg-[var(--bg-hover)]">
                {showLineNumbers && (
                  <td className="w-11 select-none border-r border-[var(--border-subtle)] px-2.5 py-0.5 text-right text-[var(--ink-muted)] tabular-nums align-top">
                    {idx + 1}
                  </td>
                )}
                <td className="px-3 py-0.5 whitespace-pre">
                  {tokens.map((tok, tIdx) => (
                    <span key={tIdx} className={tokenClassName(tok.kind)}>
                      {tok.text}
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function InlineAssText({ text }: { text: string }) {
  const tokens = tokenizeCodeLine(text, 'ass');
  return (
    <span className="font-mono text-xs">
      {tokens.map((tok, idx) => (
        <span key={idx} className={tokenClassName(tok.kind)}>
          {tok.text}
        </span>
      ))}
    </span>
  );
}
