import React, { useMemo } from 'react';
import katex from 'katex';

interface MathRendererProps {
  text: string;
  className?: string;
  inline?: boolean;
}

interface TextSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

/**
 * Parses a string containing mixed text and LaTeX delimiters ($...$, $$...$$, \(...\), \[...\])
 * into structured text and math segments.
 */
function parseMathSegments(rawText: string): TextSegment[] {
  if (!rawText) return [];

  const segments: TextSegment[] = [];
  let remaining = rawText;

  // Regex matching display math ($$...$$ or \[...\]) and inline math ($...$ or \(...\))
  // Uses non-greedy matching while avoiding empty delimiters
  const mathRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?!\$)((?:\\.|[^$\\])+?)\$|\\\(([\s\S]+?)\\\))/g;
  
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mathRegex.exec(rawText)) !== null) {
    const matchIndex = match.index;
    const matchedStr = match[0];

    // Push preceding text if any
    if (matchIndex > lastIndex) {
      const textChunk = rawText.substring(lastIndex, matchIndex);
      if (textChunk) {
        segments.push({ type: 'text', content: textChunk });
      }
    }

    if (matchedStr.startsWith('$$') && matchedStr.endsWith('$$')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'display-math', content: mathContent });
    } else if (matchedStr.startsWith('\\[') && matchedStr.endsWith('\\]')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'display-math', content: mathContent });
    } else if (matchedStr.startsWith('\\(') && matchedStr.endsWith('\\)')) {
      const mathContent = matchedStr.slice(2, -2).trim();
      segments.push({ type: 'inline-math', content: mathContent });
    } else if (matchedStr.startsWith('$') && matchedStr.endsWith('$')) {
      const mathContent = matchedStr.slice(1, -1).trim();
      // Check if display mode is intended inside dollar signs (e.g. \displaystyle)
      const isDisplay = mathContent.includes('\\displaystyle') || mathContent.includes('\\begin{matrix}') || mathContent.includes('\\begin{align}');
      segments.push({ type: isDisplay ? 'display-math' : 'inline-math', content: mathContent });
    }

    lastIndex = matchIndex + matchedStr.length;
  }

  // Push remaining text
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
export const MathRenderer: React.FC<MathRendererProps> = ({ text, className = '', inline = false }) => {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  const hasMath = segments.some(s => s.type !== 'text');

  if (!hasMath) {
    return <span className={className}>{text}</span>;
  }

  const Tag = inline ? 'span' : 'div';

  return (
    <Tag className={`math-rendered-content ${className} ${inline ? 'inline' : ''}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.content}</span>;
        }

        const isDisplay = seg.type === 'display-math';
        let renderedHtml = '';
        let renderError = false;

        try {
          renderedHtml = katex.renderToString(seg.content, {
            displayMode: isDisplay,
            throwOnError: false,
            output: 'htmlAndMathml',
            strict: false,
            trust: true,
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
              ${seg.content}$
            </span>
          );
        }

        if (isDisplay) {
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
            className="inline-block mx-0.5 text-slate-900 align-middle"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        );
      })}
    </Tag>
  );
};
