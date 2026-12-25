/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

export function getPublicUrl(path: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const cleanOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : '/' + path;
  return cleanOrigin ? `${cleanOrigin}${normalizedPath}` : normalizedPath;
}

export function normalizeAccessCodeInput(raw: string): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .trim();
}

export function compactIdentifier(raw: string): string {
  return normalizeAccessCodeInput(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function matchesTestIdentifier(
  test: { id?: string; accessCode?: string } | null | undefined,
  queryInput: string
): boolean {
  if (!test) return false;
  const clean = normalizeAccessCodeInput(queryInput);
  if (!clean) return false;

  const cleanLower = clean.toLowerCase();
  const cleanUpper = clean.toUpperCase();
  const compactQuery = compactIdentifier(clean);

  if (test.id) {
    const testIdClean = normalizeAccessCodeInput(test.id);
    if (testIdClean.toLowerCase() === cleanLower) return true;
  }

  if (test.accessCode) {
    const codeClean = normalizeAccessCodeInput(test.accessCode);
    const codeUpper = codeClean.toUpperCase();
    if (codeUpper === cleanUpper) return true;

    const compactCode = compactIdentifier(codeClean);
    if (compactQuery && compactCode === compactQuery) return true;

    // Allow matching numeric suffix (e.g. "4522" matches "CADET-4522")
    if (/^\d{4,}$/.test(clean) && codeUpper.endsWith(`-${clean}`)) {
      return true;
    }
  }

  return false;
}

export function buildAssessmentPath(test: { id: string; accessCode: string }): string {
  const codeSegment = encodeURIComponent(test.accessCode || test.id);
  return `/assessment/${codeSegment}?page=assessment&locked=true&testId=${encodeURIComponent(test.id)}&code=${encodeURIComponent(test.accessCode)}`;
}
