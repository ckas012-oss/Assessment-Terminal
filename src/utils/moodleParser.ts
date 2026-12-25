/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { Question } from '../types';
import { convertXmlFormulasToLatex, decodeHtmlEntities } from './mathConverter';

/**
 * Unwraps a <text> body from Moodle XML:
 * - If wrapped in <![CDATA[...]]>, returns the raw CDATA payload directly.
 * - Otherwise decodes one layer of XML entity escaping (&lt;p&gt; -> <p>, &amp;lt; -> &lt;)
 *   so non-CDATA Moodle exports parse identically to CDATA exports.
 */
function unwrapMoodleXmlText(rawText: string): string {
  if (!rawText) return '';

  const hasCdata = /<!\[CDATA\[[\s\S]*?\]\]>/i.test(rawText);
  if (hasCdata) {
    return rawText.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  }

  // Decode a single XML transport layer so encoded HTML tags & entities become raw HTML
  return rawText
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Converts inline HTML <sup> and <sub> tags outside existing LaTeX delimiters
 * into clean \( ... \) LaTeX expressions (ignoring English ordinals like 1st, 2nd, 3rd, 4th).
 */
function convertHtmlScriptsToLatex(html: string): string {
  let out = html;

  // Handle chained subscript + superscript on a token (e.g. x<sub>1</sub><sup>2</sup>)
  out = out.replace(
    /([A-Za-z0-9\)\]])\s*<sub[^>]*>([^<]{1,20})<\/sub>\s*<sup[^>]*>([^<]{1,20})<\/sup>/gi,
    (_m, base, sub, sup) => `\\(${base}_{${sub.trim()}}^{${sup.trim()}}\\)`
  );

  // Handle superscripts (e.g. x<sup>2</sup>, 10<sup>-3</sup>, m/s<sup>2</sup>), excluding 1st/2nd/3rd/4th
  out = out.replace(
    /([A-Za-z0-9\)\]])\s*<sup[^>]*>([^<]{1,24})<\/sup>/gi,
    (full, base, sup) => {
      const cleanSup = decodeHtmlEntities(sup).trim();
      if (/^(?:st|nd|rd|th)$/i.test(cleanSup) && /\d$/.test(base)) {
        return `${base}${cleanSup}`;
      }
      if (!cleanSup) return base;
      return `\\(${base}^{${cleanSup}}\\)`;
    }
  );

  // Handle subscripts (e.g. H<sub>2</sub>O, v<sub>0</sub>, R<sub>eq</sub>)
  out = out.replace(
    /([A-Za-z0-9\)\]])\s*<sub[^>]*>([^<]{1,24})<\/sub>/gi,
    (_m, base, sub) => {
      const cleanSub = decodeHtmlEntities(sub).trim();
      if (!cleanSub) return base;
      return `\\(${base}_{${cleanSub}}\\)`;
    }
  );

  return out;
}

/**
 * Clean text by unwrapping XML/CDATA, converting MathML, WIRIS, TeX filter,
 * \( ... \), \[ ... \], $$ ... $$, and $ ... $ formulas to clean LaTeX,
 * converting HTML <sup>/<sub> notation, stripping HTML tags, and decoding all symbols/entities.
 */
function cleanMoodleText(rawText: string): string {
  if (!rawText) return '';

  // 1. Unwrap CDATA or decode outer XML layer
  let txt = unwrapMoodleXmlText(rawText);

  // 2. Convert all MathML, WIRIS, Word equations, [tex], [latex], \(...\), \[...\], <math>, $...$ to clean LaTeX
  txt = convertXmlFormulasToLatex(txt);

  // 3. Protect LaTeX formulas during HTML tag stripping
  const mathTokens: string[] = [];
  const protectMath = (input: string) =>
    input.replace(
      /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)((?:\\.|[^$\\])+?)\$(?!\d))/g,
      (match) => {
        mathTokens.push(match);
        return `___MATH_TOKEN_${mathTokens.length - 1}___`;
      }
    );

  let tokenized = protectMath(txt);

  // 4. Convert HTML <sup>/<sub> notation outside math blocks into \( ... \) and protect those too
  tokenized = convertHtmlScriptsToLatex(tokenized);
  tokenized = protectMath(tokenized);

  // 5. Strip remaining HTML markup while preserving natural spacing across block elements
  let cleaned = tokenized
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, ' ')
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>]*)?\/?>/g, '')
    .trim();

  // 6. Decode all named and numeric HTML symbols & entities (&deg;, &pi;, &theta;, &#176;, &#x221A;, etc.)
  cleaned = decodeHtmlEntities(cleaned)
    .replace(/\s+/g, ' ')
    .trim();

  // 7. Restore protected LaTeX formulas safely
  cleaned = cleaned.replace(/___MATH_TOKEN_(\d+)___/g, (_m, idx) => {
    return mathTokens[parseInt(idx, 10)] || '';
  });

  // Final tidy-up of spaces around punctuation/delimiters
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Extracts the inner text of a tag block. If it contains a <text> child, it extracts from that.
 */
function extractTagText(block: string, tagName: string): string {
  const tagRegex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(tagRegex);
  if (!match) return '';

  let inner = match[1];

  const textMatch = inner.match(/<text\b[^>]*>([\s\S]*?)<\/text>/i);
  if (textMatch) {
    inner = textMatch[1];
  }

  return cleanMoodleText(inner);
}

/**
 * Parses a Moodle XML file robustly using regex to avoid strict DOMParser errors
 * caused by invalid HTML entities, unescaped tags, or irregular CDATA formats.
 */
export function parseMoodleXML(xmlString: string): Question[] {
  if (!xmlString || !xmlString.trim()) {
    return [];
  }

  const parsedQuestions: Question[] = [];

  // Bloom's taxonomy keyword matching
  const bloomKeywords: Record<string, 'remembering' | 'understanding' | 'applying' | 'analyzing' | 'evaluating' | 'creating'> = {
    'remember': 'remembering', 'define': 'remembering', 'list': 'remembering', 'recall': 'remembering', 'state': 'remembering', 'identify': 'remembering', 'match': 'remembering',
    'understand': 'understanding', 'classify': 'understanding', 'describe': 'understanding', 'discuss': 'understanding', 'explain': 'understanding', 'locate': 'understanding', 'recognize': 'understanding', 'paraphrase': 'understanding',
    'apply': 'applying', 'execute': 'applying', 'implement': 'applying', 'solve': 'applying', 'use': 'applying', 'demonstrate': 'applying', 'interpret': 'applying', 'operate': 'applying', 'calculate': 'applying', 'compute': 'applying',
    'analyze': 'analyzing', 'differentiate': 'analyzing', 'organize': 'analyzing', 'relate': 'analyzing', 'compare': 'analyzing', 'contrast': 'analyzing', 'distinguish': 'analyzing', 'examine': 'analyzing', 'test': 'analyzing', 'derive': 'analyzing',
    'evaluate': 'evaluating', 'appraise': 'evaluating', 'argue': 'evaluating', 'defend': 'evaluating', 'judge': 'evaluating', 'support': 'evaluating', 'critique': 'evaluating', 'weigh': 'evaluating',
    'create': 'creating', 'design': 'creating', 'assemble': 'creating', 'construct': 'creating', 'develop': 'creating', 'formulate': 'creating', 'author': 'creating', 'investigate': 'creating'
  };

  const determineBloomLevel = (stem: string, tagsBlock: string): 'remembering' | 'understanding' | 'applying' | 'analyzing' | 'evaluating' | 'creating' => {
    const tagsMatches = tagsBlock.match(/<tag\b[^>]*>([\s\S]*?)<\/tag>/gi);
    if (tagsMatches) {
      for (const t of tagsMatches) {
        const text = extractTagText(t, 'text').toLowerCase();
        for (const key of Object.keys(bloomKeywords)) {
          if (text.includes(key)) {
            return bloomKeywords[key];
          }
        }
      }
    }

    const normalizedStem = stem.toLowerCase().replace(/[^a-z\s]/g, '');
    const words = normalizedStem.split(/\s+/);
    for (let i = 0; i < Math.min(6, words.length); i++) {
      const w = words[i];
      if (bloomKeywords[w]) {
        return bloomKeywords[w];
      }
    }

    return 'understanding';
  };

  // Match each <question type="...">...</question> block
  const questionRegex = /<question\b[^>]*type=["']([^"']+)["'][^>]*>([\s\S]*?)<\/question>/gi;
  let qMatch;
  let i = 0;

  while ((qMatch = questionRegex.exec(xmlString)) !== null) {
    const rawType = qMatch[1];
    const qContent = qMatch[2];
    const type = rawType.toLowerCase().trim();

    if (!type || type === 'category' || type === 'description') {
      continue;
    }

    const name = extractTagText(qContent, 'name') || `Question ${i + 1}`;
    let stem = extractTagText(qContent, 'questiontext');
    if (!stem) {
      stem = name || 'Untitled Question Item';
    }

    let explanation = extractTagText(qContent, 'generalfeedback');
    if (!explanation) {
      explanation = extractTagText(qContent, 'correctfeedback');
    }

    const tagsBlockMatch = qContent.match(/<tags\b[^>]*>([\s\S]*?)<\/tags>/i);
    const tagsBlock = tagsBlockMatch ? tagsBlockMatch[1] : '';
    const inferredBloomLevel = determineBloomLevel(stem, tagsBlock);

    // Extract optional <defaultgrade>
    const gradeMatch = qContent.match(/<defaultgrade\b[^>]*>([\s\S]*?)<\/defaultgrade>/i);
    const parsedGrade = gradeMatch ? Math.round(parseFloat(gradeMatch[1].trim())) : NaN;

    // Extract optional unit for numerical/calculated questions
    const unitMatch = qContent.match(/<unit_name\b[^>]*>([\s\S]*?)<\/unit_name>/i);
    const unitName = unitMatch ? cleanMoodleText(unitMatch[1]) : '';

    // Process answers (supporting <answer> with or without fraction attribute)
    const ansRegex = /<answer\b([^>]*)>([\s\S]*?)<\/answer>/gi;
    const answers: { fraction: number; text: string; feedback: string }[] = [];
    let aMatch;

    while ((aMatch = ansRegex.exec(qContent)) !== null) {
      const attrs = aMatch[1] || '';
      const fractionMatch = attrs.match(/fraction=["']?([0-9.-]+)["']?/i);
      const fraction = fractionMatch ? parseFloat(fractionMatch[1]) || 0 : 0;
      const inner = aMatch[2];

      let feedback = '';
      const fbMatch = inner.match(/<feedback\b[^>]*>([\s\S]*?)<\/feedback>/i);
      if (fbMatch) {
        let fbInner = fbMatch[1];
        const fbTextMatch = fbInner.match(/<text\b[^>]*>([\s\S]*?)<\/text>/i);
        if (fbTextMatch) fbInner = fbTextMatch[1];
        feedback = cleanMoodleText(fbInner);
      }

      // Strip <feedback> before extracting the answer's own <text>
      const innerWithoutFeedback = inner.replace(/<feedback\b[^>]*>[\s\S]*?<\/feedback>/gi, '');
      let rawAnsText = innerWithoutFeedback;
      const textMatch = innerWithoutFeedback.match(/<text\b[^>]*>([\s\S]*?)<\/text>/i);
      if (textMatch) rawAnsText = textMatch[1];
      const text = cleanMoodleText(rawAnsText);

      if (text) {
        answers.push({ fraction, text, feedback });
      }
    }

    if (!explanation) {
      const allFeedbacks = answers.map((a) => a.feedback).filter(Boolean);
      if (allFeedbacks.length > 0) {
        explanation = Array.from(new Set(allFeedbacks)).join('; ');
      }
    }

    if (!explanation) {
      explanation = 'Explanation derived from imported Moodle XML item bank.';
    }

    const id = `moodle_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`;
    let format: 'mcq' | 'identification' | 'essay' = 'essay';
    let options: string[] = [];
    let correctAnswer = '';
    let sampleAnswer = '';
    const rubrics = ['Relevance', 'Clarity', 'Accuracy'];
    const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

    if (type === 'multichoice' || type === 'truefalse' || type === 'calculatedmulti') {
      format = 'mcq';
      let maxFraction = -999;
      let maxFractionIdx = 0;

      answers.forEach((ans) => {
        options.push(ans.text);
        if (ans.fraction > maxFraction) {
          maxFraction = ans.fraction;
          maxFractionIdx = options.length - 1;
          correctAnswer = optionLetters[options.length - 1] || `Option ${options.length}`;
        }
      });

      if (type === 'truefalse' && options.length === 0) {
        options = ['True', 'False'];
        correctAnswer = 'A';
      }

      while (options.length < 2) {
        options.push(`Option ${options.length + 1}`);
      }

      if (!correctAnswer) {
        correctAnswer = optionLetters[maxFractionIdx] || 'A';
      }
    } else if (
      type === 'shortanswer' ||
      type === 'numerical' ||
      type === 'calculated' ||
      type === 'calculatedsimple' ||
      type === 'matching'
    ) {
      format = 'identification';
      let maxFraction = -999;

      answers.forEach((ans) => {
        if (ans.fraction > maxFraction || !correctAnswer) {
          maxFraction = ans.fraction;
          correctAnswer = ans.text;
        }
      });

      if (unitName && correctAnswer && !correctAnswer.includes(unitName)) {
        correctAnswer = `${correctAnswer} ${unitName}`;
      }

      if (!correctAnswer) {
        correctAnswer = 'Correct Answer';
      }
    } else {
      format = 'essay';
      const graderInfo = extractTagText(qContent, 'graderinfo');
      sampleAnswer = graderInfo || 'Moodle essay prompt. Refer to standard evaluation rubrics.';
    }

    const defaultPoints = format === 'essay' ? 5 : 2;
    const points = !isNaN(parsedGrade) && parsedGrade > 0 ? parsedGrade : defaultPoints;

    parsedQuestions.push({
      id,
      bloomLevel: inferredBloomLevel,
      format,
      stem,
      options: format === 'mcq' ? options : undefined,
      correctAnswer: format !== 'essay' ? correctAnswer : undefined,
      explanation,
      rubrics: format === 'essay' ? rubrics : undefined,
      sampleAnswer: format === 'essay' ? sampleAnswer : undefined,
      points
    });

    i++;
  }

  return parsedQuestions;
}

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportQuestionsToMoodleXML(questionBank: Record<string, Question[]>): string {
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<quiz>'];

  Object.entries(questionBank).forEach(([topic, questions]) => {
    lines.push(`  <question type="category">`);
    lines.push(`    <category><text>$course$/top/${escapeXml(topic)}</text></category>`);
    lines.push(`  </question>`);

    questions.forEach((q, idx) => {
      const qType =
        q.format === 'mcq'
          ? 'multichoice'
          : q.format === 'identification'
          ? 'shortanswer'
          : 'essay';

      lines.push(`  <question type="${qType}">`);
      lines.push(`    <name><text>${escapeXml(topic)} - Item ${idx + 1}</text></name>`);
      lines.push(`    <questiontext format="html"><text><![CDATA[${q.stem}]]></text></questiontext>`);
      if (q.explanation) {
        lines.push(`    <generalfeedback format="html"><text><![CDATA[${q.explanation}]]></text></generalfeedback>`);
      }
      lines.push(`    <defaultgrade>${q.points || 2}</defaultgrade>`);
      if (q.bloomLevel) {
        lines.push(`    <tags><tag><text>bloom:${escapeXml(q.bloomLevel)}</text></tag></tags>`);
      }

      if (q.format === 'mcq' && q.options) {
        lines.push(`    <single>true</single>`);
        lines.push(`    <shuffleanswers>false</shuffleanswers>`);
        q.options.forEach((opt, oIdx) => {
          const letter = String.fromCharCode(65 + oIdx);
          const isCorrect = (q.correctAnswer || 'A').trim().toUpperCase() === letter;
          const fraction = isCorrect ? '100' : '0';
          lines.push(`    <answer fraction="${fraction}" format="html">`);
          lines.push(`      <text><![CDATA[${opt}]]></text>`);
          lines.push(`    </answer>`);
        });
      } else if (q.format === 'identification') {
        lines.push(`    <usecase>0</usecase>`);
        lines.push(`    <answer fraction="100" format="moodle_auto_format">`);
        lines.push(`      <text><![CDATA[${q.correctAnswer || ''}]]></text>`);
        lines.push(`    </answer>`);
      } else if (q.format === 'essay') {
        lines.push(`    <graderinfo format="html"><text><![CDATA[${q.sampleAnswer || ''}]]></text></graderinfo>`);
      }

      lines.push(`  </question>`);
    });
  });

  lines.push('</quiz>');
  return lines.join('\n');
}
