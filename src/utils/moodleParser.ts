import { Question } from '../types';
import { convertXmlFormulasToLatex } from './mathConverter';

/**
 * Clean text by converting MathML & XML formulas to LaTeX,
 * then safely stripping HTML tags and preserving mathematical notation.
 */
function cleanMoodleText(rawText: string): string {
  if (!rawText) return '';
  
  let txt = rawText;
  
  // Extract content from CDATA if present
  const cdataRegex = /<!\[CDATA\[([\s\S]*?)\]\]>/gi;
  txt = txt.replace(cdataRegex, '$1');

  // 1. Convert all MathML, Word equations, [tex], [latex], \(...\), \[...\], <math> to LaTeX
  txt = convertXmlFormulasToLatex(txt);

  // 2. Protect LaTeX formulas during HTML tag stripping
  const mathTokens: string[] = [];
  const tokenized = txt.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?!\$)((?:\\.|[^$\\])+?)\$|\\\([\s\S]+?\\\))/g, (match) => {
    mathTokens.push(match);
    return `___MATH_TOKEN_${mathTokens.length - 1}___`;
  });

  // 3. Strip HTML markup and clean whitespace
  let cleaned = tokenized
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]*>?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

  // 4. Restore LaTeX formulas safely
  cleaned = cleaned.replace(/___MATH_TOKEN_(\d+)___/g, (_m, idx) => {
    return mathTokens[parseInt(idx, 10)] || '';
  });

  return cleaned.trim();
}

/**
 * Extracts the inner text of a tag block. If it contains a <text> child, it extracts from that.
 */
function extractTagText(block: string, tagName: string): string {
  const tagRegex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(tagRegex);
  if (!match) return '';
  
  let inner = match[1];
  
  const textMatch = inner.match(/<text[^>]*>([\s\S]*?)<\/text>/i);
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
    'apply': 'applying', 'execute': 'applying', 'implement': 'applying', 'solve': 'applying', 'use': 'applying', 'demonstrate': 'applying', 'interpret': 'applying', 'operate': 'applying',
    'analyze': 'analyzing', 'differentiate': 'analyzing', 'organize': 'analyzing', 'relate': 'analyzing', 'compare': 'analyzing', 'contrast': 'analyzing', 'distinguish': 'analyzing', 'examine': 'analyzing', 'test': 'analyzing',
    'evaluate': 'evaluating', 'appraise': 'evaluating', 'argue': 'evaluating', 'defend': 'evaluating', 'judge': 'evaluating', 'support': 'evaluating', 'critique': 'evaluating', 'weigh': 'evaluating',
    'create': 'creating', 'design': 'creating', 'assemble': 'creating', 'construct': 'creating', 'develop': 'creating', 'formulate': 'creating', 'author': 'creating', 'investigate': 'creating'
  };

  const determineBloomLevel = (stem: string, tagsBlock: string): 'remembering' | 'understanding' | 'applying' | 'analyzing' | 'evaluating' | 'creating' => {
    // 1. Check for explicit tags (e.g. <tag><text>bloom: applying</text></tag>)
    const tagsMatches = tagsBlock.match(/<tag[^>]*>([\s\S]*?)<\/tag>/gi);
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
    
    // 2. Inference based on question stem verbs (mostly starts of sentences)
    const normalizedStem = stem.toLowerCase().replace(/[^a-z\s]/g, '');
    const words = normalizedStem.split(/\s+/);
    for (let i = 0; i < Math.min(5, words.length); i++) { // Check first few words for a verb
      const w = words[i];
      if (bloomKeywords[w]) {
        return bloomKeywords[w];
      }
    }
    
    return 'understanding'; // default
  };

  // Match each <question type="...">...</question> block
  const questionRegex = /<question[^>]*type=["']([^"']+)["'][^>]*>([\s\S]*?)<\/question>/gi;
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
      stem = name || "Untitled Question Item";
    }

    let explanation = extractTagText(qContent, 'generalfeedback');
    if (!explanation) {
      explanation = extractTagText(qContent, 'correctfeedback');
    }

    const tagsBlockMatch = qContent.match(/<tags[^>]*>([\s\S]*?)<\/tags>/i);
    const tagsBlock = tagsBlockMatch ? tagsBlockMatch[1] : '';
    const inferredBloomLevel = determineBloomLevel(stem, tagsBlock);

    // Process answers
    const ansRegex = /<answer[^>]*fraction=["']?([0-9.-]+)["']?[^>]*>([\s\S]*?)<\/answer>/gi;
    const answers: { fraction: number; text: string; feedback: string }[] = [];
    let aMatch;
    
    while ((aMatch = ansRegex.exec(qContent)) !== null) {
      const fraction = parseFloat(aMatch[1]) || 0;
      let inner = aMatch[2];
      
      let text = inner;
      const textMatch = inner.match(/<text[^>]*>([\s\S]*?)<\/text>/i);
      if (textMatch) text = textMatch[1];
      text = cleanMoodleText(text);

      let feedback = '';
      const fbMatch = inner.match(/<feedback[^>]*>([\s\S]*?)<\/feedback>/i);
      if (fbMatch) {
        let fbInner = fbMatch[1];
        const fbTextMatch = fbInner.match(/<text[^>]*>([\s\S]*?)<\/text>/i);
        if (fbTextMatch) fbInner = fbTextMatch[1];
        feedback = cleanMoodleText(fbInner);
      }

      if (text) {
        answers.push({ fraction, text, feedback });
      }
    }

    if (!explanation) {
      const allFeedbacks = answers.map(a => a.feedback).filter(Boolean);
      if (allFeedbacks.length > 0) {
        // Filter unique feedbacks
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

    if (type === "multichoice" || type === "truefalse") {
      format = 'mcq';
      let maxFraction = -999;
      let maxFractionIdx = 0;

      answers.forEach((ans, idx) => {
        options.push(ans.text);
        if (ans.fraction > maxFraction) {
          maxFraction = ans.fraction;
          maxFractionIdx = options.length - 1;
          correctAnswer = optionLetters[options.length - 1] || `Option ${options.length}`;
        }
      });

      if (type === "truefalse" && options.length === 0) {
        options = ['True', 'False'];
        correctAnswer = 'A';
      }

      while (options.length < 2) {
        options.push(`Option ${options.length + 1}`);
      }

      if (!correctAnswer) {
        correctAnswer = optionLetters[maxFractionIdx] || 'A';
      }

    } else if (type === "shortanswer" || type === "numerical" || type === "matching") {
      format = 'identification';
      let maxFraction = -999;

      answers.forEach((ans) => {
        if (ans.fraction > maxFraction || !correctAnswer) {
          maxFraction = ans.fraction;
          correctAnswer = ans.text;
        }
      });

      if (!correctAnswer) {
        correctAnswer = 'Correct Answer';
      }
      
    } else {
      format = 'essay';
      const graderInfo = extractTagText(qContent, 'graderinfo');
      sampleAnswer = graderInfo || 'Moodle essay prompt. Refer to standard evaluation rubrics.';
    }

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
      points: format === 'essay' ? 5 : 2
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
