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
      return 'text-[#FAFAFA] font-semibold';
    case 'keyword':
      return 'text-[#FAFAFA] font-medium';
    case 'tag-karaoke':
      return 'bg-[#27272A] text-[#FAFAFA] underline decoration-[#A1A1AA] underline-offset-2 px-0.5';
    case 'tag-override':
      return 'text-[#E4E4E7]';
    case 'tag-brace':
      return 'text-[#71717A]';
    case 'number':
      return 'text-[#D4D4D8]';
    case 'string':
      return 'text-[#D4D4D8] italic';
    case 'comment':
      return 'text-[#71717A]';
    case 'operator':
      return 'text-[#A1A1AA]';
    default:
      return 'text-[#D4D4D8]';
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
      className={`overflow-auto bg-[#09090B] border border-[#27272A] font-mono text-xs leading-5 ${maxHeightClass}`}
    >
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, idx) => {
            const tokens = tokenizeCodeLine(line, language);
            return (
              <tr key={idx} className="hover:bg-[#121216]">
                {showLineNumbers && (
                  <td className="w-11 select-none border-r border-[#18181B] px-2.5 py-0.5 text-right text-[#52525B] tabular-nums align-top">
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
