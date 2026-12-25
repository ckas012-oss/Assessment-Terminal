/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { normalizeLatexForKatex } from '../utils/mathConverter';

interface MathRendererProps {
  text?: string;
  content?: string;
  className?: string;
  inline?: boolean;
}

interface TextSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

const KATEX_MACROS: Record<string, string> = {
  '\\degree': '^\\circ',
  '\\celsius': '^\\circ\\text{C}',
  '\\ohm': '\\Omega',
  '\\angstrom': '\\text{\\AA}',
  '\\arcsec': '\\operatorname{arcsec}',
  '\\arccsc': '\\operatorname{arccsc}',
  '\\arccot': '\\operatorname{arccot}',
  '\\sgn': '\\operatorname{sgn}',
  '\\sen': '\\sin',
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',
  '\\dx': '\\,dx',
  '\\dy': '\\,dy',
  '\\dt': '\\,dt',
};

/**
 * Parses a string containing mixed text and LaTeX delimiters:
 * \( ... \), \[ ... \], $$ ... $$, $ ... $, and Moodle [tex]...[/tex]
 * into structured text and math segments.
 */
function parseMathSegments(rawText: string): TextSegment[] {
  if (!rawText) return [];

  const segments: TextSegment[] = [];

  // Match display math ($$...$$, \[...\], \\[...\\]) and inline math (\(...\), \\(...\\), [tex]...[/tex], $...$)
  // Uses negative lookahead (?!\d) after closing $ so currency like "$50 and $100" is not treated as math.
  const mathRegex =
    /(\$\$[\s\S]+?\$\$|\\\\\[[\s\S]+?\\\\\]|\\\[[\s\S]+?\\\]|\\\\\([\s\S]+?\\\\\)|\\\([\s\S]+?\\\)|\[(?:tex|latex)\][\s\S]+?\[\/(?:tex|latex)\]|(?<!\\)\$(?!\$)((?:\\.|[^$\\])+?)\$(?!\d))/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mathRegex.exec(rawText)) !== null) {
    const matchIndex = match.index;
    const matchedStr = match[0];

    if (matchIndex > lastIndex) {
      const textChunk = rawText.substring(lastIndex, matchIndex);
      if (textChunk) {
        segments.push({ type: 'text', content: textChunk });
      }
    }

    if (matchedStr.startsWith('$$') && matchedStr.endsWith('$$')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'display-math', content: mathContent });
    } else if (matchedStr.startsWith('\\\\[') && matchedStr.endsWith('\\\\]')) {
      const mathContent = matchedStr.slice(3, -3).trim();
      segments.push({ type: 'display-math', content: mathContent });
    } else if (matchedStr.startsWith('\\[') && matchedStr.endsWith('\\]')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'display-math', content: mathContent });
    } else if (matchedStr.startsWith('\\\\(') && matchedStr.endsWith('\\\\)')) {
      const mathContent = matchedStr.slice(3, -3).trim();
      segments.push({ type: 'inline-math', content: mathContent });
    } else if (matchedStr.startsWith('\\(') && matchedStr.endsWith('\\)')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'inline-math', content: mathContent });
    } else if (/^\[(?:tex|latex)\]/i.test(matchedStr)) {
      const mathContent = matchedStr.replace(/^\[(?:tex|latex)\]|\[\/(?:tex|latex)\]$/gi, '').trim();
      segments.push({ type: 'inline-math', content: mathContent });
    } else if (matchedStr.startsWith('$') && matchedStr.endsWith('$')) {
      const mathContent = matchedStr.slice(1, -1).trim();
      const isDisplay =
        mathContent.includes('\\displaystyle') ||
        mathContent.includes('\\begin{matrix}') ||
        mathContent.includes('\\begin{align}') ||
        mathContent.includes('\\begin{aligned}');
      segments.push({ type: isDisplay ? 'display-math' : 'inline-math', content: mathContent });
    }

    lastIndex = matchIndex + matchedStr.length;
  }

  if (lastIndex < rawText.length) {
    const trailing = rawText.substring(lastIndex);
    if (trailing) {
      segments.push({ type: 'text', content: trailing });
    }
  }

  return segments.length > 0 ? segments : [{ type: 'text', content: rawText }];
}

/**
 * MathRenderer component that renders mixed text and LaTeX equations using KaTeX.
 */
export const MathRenderer: React.FC<MathRendererProps> = ({
  text,
  content,
  className = '',
  inline = false,
}) => {
  const sourceText = text ?? content ?? '';
  const segments = useMemo(() => parseMathSegments(sourceText), [sourceText]);

  const hasMath = segments.some((s) => s.type !== 'text');

  if (!hasMath) {
    return <span className={className}>{sourceText}</span>;
  }

  const Tag = inline ? 'span' : 'div';

  return (
    <Tag className={`math-rendered-content ${className} ${inline ? 'inline' : ''}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.content}</span>;
        }

        const isDisplay = seg.type === 'display-math';
        const cleanedLatex = normalizeLatexForKatex(seg.content);
        let renderedHtml = '';
        let renderError = false;

        try {
          renderedHtml = katex.renderToString(cleanedLatex, {
            displayMode: isDisplay && !inline,
            throwOnError: false,
            output: 'htmlAndMathml',
            strict: false,
            trust: true,
            macros: KATEX_MACROS,
          });
        } catch (err) {
          console.warn('KaTeX rendering fallback for:', seg.content, err);
          renderError = true;
        }

        if (renderError || !renderedHtml) {
          return (
            <span
              key={idx}
              className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-mono text-[11px]"
              title="LaTeX Formula"
            >
              \({seg.content}\)
            </span>
          );
        }

        if (isDisplay && !inline) {
          return (
            <div
              key={idx}
              className="my-3 py-2 px-3 overflow-x-auto text-center bg-slate-50/60 rounded border border-slate-200/60 text-slate-900"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          );
        }

        return (
          <span
            key={idx}
            className="inline-block mx-0.5 text-slate-900 align-baseline"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        );
      })}
    </Tag>
  );
};
