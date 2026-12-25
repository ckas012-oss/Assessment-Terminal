/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { API_BASE } from '../services/api';

export interface DocumentParseResult {
  success: boolean;
  text: string;
  fileName: string;
  charCount: number;
  wordCount: number;
  error?: string;
}

/**
 * Converts a browser File object to a Base64 string
 */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      // Strip data:mime/type;base64, prefix
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = (error) => reject(error);
  });
}

/**
 * Parses text from an uploaded document (.pdf, .docx, .txt, .md, .csv, etc.)
 * Uses server-side high-fidelity extractor with fallback
 */
export async function parseDocumentFile(file: File): Promise<DocumentParseResult> {
  const fileName = file.name;
  const extension = (fileName.split('.').pop() || '').toLowerCase();

  // For pure text formats, extract directly in browser first
  if (['txt', 'md', 'csv', 'json', 'rtf', 'tsv', 'log'].includes(extension)) {
    try {
      const text = await file.text();
      if (text && text.trim().length > 0) {
        const cleanText = text.trim();
        const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
        return {
          success: true,
          text: cleanText,
          fileName,
          charCount: cleanText.length,
          wordCount
        };
      }
    } catch (err) {
      console.warn('Browser direct text read failed, falling back to server parser:', err);
    }
  }

  // For PDF, DOCX, or binary documents, use the server document parsing engine
  try {
    const fileBase64 = await fileToBase64(file);
    const mimeType = file.type || (extension === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    const res = await fetch(`${API_BASE}/parse-document`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fileName,
        fileBase64,
        mimeType
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      if (errData && errData.text) {
        return {
          success: true,
          text: errData.text,
          fileName,
          charCount: errData.charCount || errData.text.length,
          wordCount: errData.wordCount || errData.text.split(/\s+/).filter(Boolean).length
        };
      }
      throw new Error(errData?.error || `Server returned status ${res.status}`);
    }

    const data = await res.json();
    if (data.text) {
      return {
        success: true,
        text: data.text,
        fileName,
        charCount: data.charCount || data.text.length,
        wordCount: data.wordCount || data.text.split(/\s+/).filter(Boolean).length
      };
    } else {
      throw new Error(data.error || 'Failed to extract text from document');
    }
  } catch (serverErr: any) {
    console.warn('Server document parser fallback:', serverErr);

    // Fallback: try raw text reading or clean heuristic representation
    try {
      const rawText = await file.text();
      const sanitized = rawText.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, ' ').replace(/\s+/g, ' ').trim();
      if (sanitized.length > 50 && !sanitized.startsWith('%PDF')) {
        return {
          success: true,
          text: sanitized,
          fileName,
          charCount: sanitized.length,
          wordCount: sanitized.split(/\s+/).filter(Boolean).length
        };
      }
    } catch {
      // ignore
    }

    const cleanTitle = fileName.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
    const fallbackText = `[Reference Material: ${fileName}]\nSubject / Topic: ${cleanTitle}\nFile Details: ${extension.toUpperCase()} document attached for automated assessment synthesis.`;

    return {
      success: true,
      text: fallbackText,
      fileName,
      charCount: fallbackText.length,
      wordCount: fallbackText.split(/\s+/).filter(Boolean).length
    };
  }
}
