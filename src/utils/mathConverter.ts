/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

/**
 * Robust MathML / Moodle XML Formula & Symbol to LaTeX Converter
 *
 * Converts MathML (<math>...</math>), WIRIS/MathType <img> formulas,
 * Moodle TeX filter <img>/<script> formulas, Word equations (<m:oMath>...),
 * Moodle LaTeX filters ([tex]...[/tex], \(...\), \[...\], <tex>...</tex>, @@...@@),
 * and HTML math/Greek/numeric entities into clean KaTeX-compatible LaTeX.
 */

// Greek letter dictionary (both ASCII names and Unicode characters -> LaTeX)
const GREEK_LETTERS: Record<string, string> = {
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\epsilon',
  varepsilon: '\\varepsilon',
  zeta: '\\zeta',
  eta: '\\eta',
  theta: '\\theta',
  vartheta: '\\vartheta',
  iota: '\\iota',
  kappa: '\\kappa',
  lambda: '\\lambda',
  mu: '\\mu',
  nu: '\\nu',
  xi: '\\xi',
  pi: '\\pi',
  varpi: '\\varpi',
  rho: '\\rho',
  varrho: '\\varrho',
  sigma: '\\sigma',
  varsigma: '\\varsigma',
  tau: '\\tau',
  upsilon: '\\upsilon',
  phi: '\\phi',
  varphi: '\\varphi',
  chi: '\\chi',
  psi: '\\psi',
  omega: '\\omega',
  Gamma: '\\Gamma',
  Delta: '\\Delta',
  Theta: '\\Theta',
  Lambda: '\\Lambda',
  Xi: '\\Xi',
  Pi: '\\Pi',
  Sigma: '\\Sigma',
  Upsilon: '\\Upsilon',
  Phi: '\\Phi',
  Psi: '\\Psi',
  Omega: '\\Omega',
  // Unicode Greek characters
  'α': '\\alpha',
  'β': '\\beta',
  'γ': '\\gamma',
  'δ': '\\delta',
  'ε': '\\varepsilon',
  'ϵ': '\\epsilon',
  'ζ': '\\zeta',
  'η': '\\eta',
  'θ': '\\theta',
  'ϑ': '\\vartheta',
  'ι': '\\iota',
  'κ': '\\kappa',
  'λ': '\\lambda',
  'μ': '\\mu',
  'µ': '\\mu',
  'ν': '\\nu',
  'ξ': '\\xi',
  'π': '\\pi',
  'ϖ': '\\varpi',
  'ρ': '\\rho',
  'ϱ': '\\varrho',
  'σ': '\\sigma',
  'ς': '\\varsigma',
  'τ': '\\tau',
  'υ': '\\upsilon',
  'φ': '\\varphi',
  'ϕ': '\\phi',
  'χ': '\\chi',
  'ψ': '\\psi',
  'ω': '\\omega',
  'Γ': '\\Gamma',
  'Δ': '\\Delta',
  'Θ': '\\Theta',
  'Λ': '\\Lambda',
  'Ξ': '\\Xi',
  'Π': '\\Pi',
  'Σ': '\\Sigma',
  'Υ': '\\Upsilon',
  'Φ': '\\Phi',
  'Ψ': '\\Psi',
  'Ω': '\\Omega',
  'Ω': '\\Omega',
};

// Math operators & symbols dictionary (Unicode & entities -> LaTeX)
const OPERATOR_SYMBOLS: Record<string, string> = {
  '−': '-',
  '&minus;': '-',
  '×': '\\times',
  '&times;': '\\times',
  '÷': '\\div',
  '&divide;': '\\div',
  '±': '\\pm',
  '&plusmn;': '\\pm',
  '∓': '\\mp',
  '&mp;': '\\mp',
  '·': '\\cdot',
  '⋅': '\\cdot',
  '&middot;': '\\cdot',
  '&sdot;': '\\cdot',
  '•': '\\bullet',
  '&bull;': '\\bullet',
  '∗': '*',
  '&ast;': '*',
  '∘': '\\circ',
  '°': '^\\circ',
  '&deg;': '^\\circ',
  '′': "'",
  '&prime;': "'",
  '″': "''",
  '&Prime;': "''",
  '≤': '\\leq',
  '⩽': '\\leqslant',
  '&le;': '\\leq',
  '&leq;': '\\leq',
  '≥': '\\geq',
  '⩾': '\\geqslant',
  '&ge;': '\\geq',
  '&geq;': '\\geq',
  '≠': '\\neq',
  '&ne;': '\\neq',
  '&neq;': '\\neq',
  '≈': '\\approx',
  '&asymp;': '\\approx',
  '&approx;': '\\approx',
  '≡': '\\equiv',
  '&equiv;': '\\equiv',
  '≅': '\\cong',
  '&cong;': '\\cong',
  '∝': '\\propto',
  '&prop;': '\\propto',
  '∼': '\\sim',
  '&sim;': '\\sim',
  '→': '\\rightarrow',
  '&rarr;': '\\rightarrow',
  '←': '\\leftarrow',
  '&larr;': '\\leftarrow',
  '↑': '\\uparrow',
  '&uarr;': '\\uparrow',
  '↓': '\\downarrow',
  '&darr;': '\\downarrow',
  '↔': '\\leftrightarrow',
  '&harr;': '\\leftrightarrow',
  '⇒': '\\Rightarrow',
  '&rArr;': '\\Rightarrow',
  '⇐': '\\Leftarrow',
  '&lArr;': '\\Leftarrow',
  '⇔': '\\Leftrightarrow',
  '&hArr;': '\\Leftrightarrow',
  '∈': '\\in',
  '&in;': '\\in',
  '&isin;': '\\in',
  '∉': '\\notin',
  '&notin;': '\\notin',
  '∋': '\\ni',
  '&ni;': '\\ni',
  '⊂': '\\subset',
  '&sub;': '\\subset',
  '⊆': '\\subseteq',
  '&sube;': '\\subseteq',
  '⊃': '\\supset',
  '&sup;': '\\supset',
  '⊇': '\\supseteq',
  '&supe;': '\\supseteq',
  '∪': '\\cup',
  '&cup;': '\\cup',
  '∩': '\\cap',
  '&cap;': '\\cap',
  '∅': '\\emptyset',
  '&empty;': '\\emptyset',
  '∞': '\\infty',
  '&infin;': '\\infty',
  '∂': '\\partial',
  '&part;': '\\partial',
  '∇': '\\nabla',
  '&nabla;': '\\nabla',
  '∫': '\\int',
  '&int;': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '∑': '\\sum',
  '&sum;': '\\sum',
  '∏': '\\prod',
  '&prod;': '\\prod',
  '√': '\\sqrt',
  '&radic;': '\\sqrt',
  '∠': '\\angle',
  '&ang;': '\\angle',
  '⊥': '\\perp',
  '&perp;': '\\perp',
  '∥': '\\parallel',
  '&parallel;': '\\parallel',
  '∀': '\\forall',
  '&forall;': '\\forall',
  '∃': '\\exists',
  '&exist;': '\\exists',
  '¬': '\\neg',
  '&not;': '\\neg',
  '∧': '\\wedge',
  '&and;': '\\wedge',
  '∨': '\\vee',
  '&or;': '\\vee',
  '⊕': '\\oplus',
  '&oplus;': '\\oplus',
  '⊗': '\\otimes',
  '&otimes;': '\\otimes',
  '∴': '\\therefore',
  '&there4;': '\\therefore',
  '∵': '\\because',
  '&because;': '\\because',
  'ℏ': '\\hbar',
  'ℓ': '\\ell',
  'Å': '\\text{\\AA}',
};

// Comprehensive named HTML entities for text and math decoding
const HTML_NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  hairsp: ' ',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  amp: '&',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  sdot: '⋅',
  plusmn: '±',
  mp: '∓',
  times: '×',
  divide: '÷',
  minus: '−',
  deg: '°',
  prime: '′',
  Prime: '″',
  micro: 'μ',
  ohm: 'Ω',
  permil: '‰',
  sup1: '¹',
  sup2: '²',
  sup3: '³',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  radic: '√',
  infin: '∞',
  int: '∫',
  sum: '∑',
  prod: '∏',
  part: '∂',
  nabla: '∇',
  ang: '∠',
  perp: '⊥',
  parallel: '∥',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  asymp: '≈',
  approx: '≈',
  equiv: '≡',
  cong: '≅',
  sim: '∼',
  prop: '∝',
  forall: '∀',
  exist: '∃',
  empty: '∅',
  isin: '∈',
  in: '∈',
  notin: '∉',
  ni: '∋',
  cap: '∩',
  cup: '∪',
  sub: '⊂',
  sup: '⊃',
  sube: '⊆',
  supe: '⊇',
  and: '∧',
  or: '∨',
  not: '¬',
  oplus: '⊕',
  otimes: '⊗',
  there4: '∴',
  because: '∵',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  lArr: '⇐',
  rArr: '⇒',
  uArr: '⇑',
  dArr: '⇓',
  hArr: '⇔',
  // Greek lowercase
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  thetasym: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  omicron: 'ο',
  pi: 'π',
  piv: 'ϖ',
  rho: 'ρ',
  sigma: 'σ',
  sigmaf: 'ς',
  tau: 'τ',
  upsilon: 'υ',
  upsih: 'ϒ',
  phi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  // Greek uppercase
  Alpha: 'Α',
  Beta: 'Β',
  Gamma: 'Γ',
  Delta: 'Δ',
  Epsilon: 'Ε',
  Zeta: 'Ζ',
  Eta: 'Η',
  Theta: 'Θ',
  Iota: 'Ι',
  Kappa: 'Κ',
  Lambda: 'Λ',
  Mu: 'Μ',
  Nu: 'Ν',
  Xi: 'Ξ',
  Omicron: 'Ο',
  Pi: 'Π',
  Rho: 'Ρ',
  Sigma: 'Σ',
  Tau: 'Τ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Chi: 'Χ',
  Psi: 'Ψ',
  Omega: 'Ω',
};

// Unicode superscript/subscript digits & signs for math normalization
const UNICODE_SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-',
  '⁼': '=',
  '⁽': '(',
  '⁾': ')',
  'ⁿ': 'n',
  'ⁱ': 'i',
};

const UNICODE_SUBSCRIPTS: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  '₊': '+',
  '₋': '-',
  '₌': '=',
  '₍': '(',
  '₎': ')',
};

// Common mathematical functions to be prefixed with backslash
const MATH_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'arccot', 'arcsec', 'arccsc',
  'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp',
  'lim', 'min', 'max', 'inf', 'sup',
  'det', 'dim', 'gcd', 'hom', 'ker', 'deg', 'arg', 'mod'
]);

/**
 * Decodes named HTML entities as well as decimal (&#176;) and hex (&#x03B8;) numeric entities.
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      if (isNaN(code) || code <= 0 || code > 0x10ffff) return _m;
      if (code === 0xa0) return ' ';
      try {
        return String.fromCodePoint(code);
      } catch {
        return _m;
      }
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      if (isNaN(code) || code <= 0 || code > 0x10ffff) return _m;
      if (code === 0xa0) return ' ';
      try {
        return String.fromCodePoint(code);
      } catch {
        return _m;
      }
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (full, name) => {
      if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, name)) {
        return HTML_NAMED_ENTITIES[name];
      }
      return full;
    })
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B\uFEFF]/g, '');
}

/**
 * Replaces Unicode math symbols, Greek letters, and superscript/subscript characters
 * with KaTeX-compatible LaTeX commands, while leaving \text{...}/\textrm{...}/\mbox{...} untouched.
 */
function convertUnicodeMathToLatex(latex: string): string {
  // Protect \text{...}, \textrm{...}, \textbf{...}, \textit{...}, \mbox{...}
  const textTokens: string[] = [];
  const protectedStr = latex.replace(
    /\\(?:text|textrm|textbf|textit|textsf|texttt|mbox)\{[^{}]*\}/g,
    (match) => {
      textTokens.push(match);
      return `___TEXT_SEG_${textTokens.length - 1}___`;
    }
  );

  let out = protectedStr;

  // Convert contiguous Unicode superscript runs (e.g. x² -> x^{2}, 10⁻³ -> 10^{-3})
  out = out.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+/g, (run) => {
    const mapped = Array.from(run).map((ch) => UNICODE_SUPERSCRIPTS[ch] || ch).join('');
    return `^{${mapped}}`;
  });

  // Convert contiguous Unicode subscript runs (e.g. v₀ -> v_{0})
  out = out.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎]+/g, (run) => {
    const mapped = Array.from(run).map((ch) => UNICODE_SUBSCRIPTS[ch] || ch).join('');
    return `_{${mapped}}`;
  });

  // Convert Unicode square root followed by a single token or parenthesized group (√2 -> \sqrt{2}, √(x+1) -> \sqrt{x+1})
  out = out.replace(/√\s*\(([^()]+)\)/g, '\\sqrt{$1}');
  out = out.replace(/√\s*([A-Za-z0-9]+)/g, '\\sqrt{$1}');

  // Convert remaining single Unicode math/Greek characters
  let result = '';
  for (const ch of out) {
    if (OPERATOR_SYMBOLS[ch]) {
      const cmd = OPERATOR_SYMBOLS[ch];
      result += cmd.startsWith('\\') ? `${cmd} ` : cmd;
    } else if (GREEK_LETTERS[ch]) {
      result += `${GREEK_LETTERS[ch]} `;
    } else {
      result += ch;
    }
  }

  // Restore protected text segments
  return result.replace(/___TEXT_SEG_(\d+)___/g, (_m, idx) => textTokens[parseInt(idx, 10)] || '');
}

/**
 * Cleans HTML fragments, entities, and Moodle editor artifacts inside a LaTeX math expression
 * without damaging valid mathematical `<` or `>` inequalities or `&` alignment markers.
 */
export function normalizeLatexForKatex(rawLatex: string): string {
  if (!rawLatex) return '';

  let s = rawLatex;

  // Convert HTML <sup> and <sub> that editors sometimes inject inside \( ... \)
  s = s.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, '^{$1}');
  s = s.replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, '_{$1}');

  // Strip genuine HTML formatting tags (leaving mathematical inequalities like `x < y` intact!)
  s = s.replace(
    /<\/?(?:span|p|div|br|b|i|em|strong|u|s|font|small|big|code|pre|mark|a|o:p|wbr|mstyle|mrow)\b[^>]*\/?>/gi,
    ' '
  );

  // Decode HTML/XML entities (handles &lt;, &gt;, &amp;, &nbsp;, &deg;, &theta;, &#176;, &#x03C0;, etc.)
  s = decodeHtmlEntities(s);

  // If double-encoded entities remained (e.g. &amp;lt; -> &lt;), decode once more
  if (/&(?:lt|gt|amp|nbsp|quot|apos|#[0-9]+|#x[0-9a-fA-F]+|[a-zA-Z]+);/.test(s)) {
    s = decodeHtmlEntities(s);
  }

  // Normalize legacy LaTeX environments unsupported by KaTeX
  s = s
    .replace(/\\begin\{eqnarray\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{eqnarray\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{displaymath\}/g, '')
    .replace(/\\end\{displaymath\}/g, '');

  // Convert raw Unicode symbols & Greek letters inside math mode to crisp LaTeX commands
  s = convertUnicodeMathToLatex(s);

  return cleanLaTeXOutput(s);
}

/**
 * Decodes WIRIS / MathType safeXml encoding used in data-mathml attributes.
 */
function decodeWirisMathML(encoded: string): string {
  return encoded
    .replace(/«/g, '<')
    .replace(/»/g, '>')
    .replace(/¨/g, '"')
    .replace(/§/g, '&')
    .replace(/´/g, "'")
    .replace(/`/g, "'");
}

/**
 * Converts a MathML DOM node into a LaTeX string
 */
function mathMlNodeToLaTeX(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent?.trim() || '';
    if (!txt) return '';
    if (OPERATOR_SYMBOLS[txt]) return ` ${OPERATOR_SYMBOLS[txt]} `;
    if (GREEK_LETTERS[txt]) return `${GREEK_LETTERS[txt]} `;
    return convertUnicodeMathToLatex(txt);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tagName = el.tagName.toLowerCase().replace(/^(?:m|mml):/, '');

  // 1. Check for embedded LaTeX annotation in <annotation encoding="application/x-tex"> or <annotation encoding="LaTeX">
  if (tagName === 'annotation' || tagName === 'annotation-xml') {
    const enc = (el.getAttribute('encoding') || '').toLowerCase();
    if (enc.includes('tex') || enc.includes('latex')) {
      return el.textContent?.trim() || '';
    }
    return '';
  }

  if (tagName === 'semantics') {
    const texAnno = el.querySelector('annotation[encoding*="tex" i], annotation[encoding*="latex" i]');
    if (texAnno && texAnno.textContent?.trim()) {
      return texAnno.textContent.trim();
    }
    let result = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      const child = el.childNodes[i];
      const childTag = (child as Element).tagName?.toLowerCase().replace(/^(?:m|mml):/, '');
      if (childTag === 'annotation' || childTag === 'annotation-xml') continue;
      result += mathMlNodeToLaTeX(child);
    }
    return result;
  }

  const childElements = Array.from(el.children);
  const getChildLaTeX = (index: number) => {
    return childElements[index] ? mathMlNodeToLaTeX(childElements[index]) : '';
  };
  const getAllChildrenLaTeX = () => {
    let out = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      out += mathMlNodeToLaTeX(el.childNodes[i]);
    }
    return out;
  };

  switch (tagName) {
    case 'math': {
      const altText = el.getAttribute('alttext');
      if (altText && altText.trim() && (altText.includes('\\') || altText.includes('^') || altText.includes('_'))) {
        return altText.trim();
      }
      return getAllChildrenLaTeX();
    }

    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'mphantom':
    case 'merror':
    case 'maction':
      return getAllChildrenLaTeX();

    case 'menclose': {
      const notation = (el.getAttribute('notation') || '').toLowerCase();
      const inner = getAllChildrenLaTeX();
      if (notation.includes('radical')) return `\\sqrt{${inner}}`;
      if (notation.includes('box') || notation.includes('roundedbox')) return `\\boxed{${inner}}`;
      if (notation.includes('strike')) return `\\cancel{${inner}}`;
      if (notation.includes('top')) return `\\overline{${inner}}`;
      if (notation.includes('bottom')) return `\\underline{${inner}}`;
      return inner;
    }

    case 'mfrac': {
      const num = getChildLaTeX(0) || '1';
      const den = getChildLaTeX(1) || '1';
      return `\\frac{${num}}{${den}}`;
    }

    case 'msqrt': {
      const inner = getAllChildrenLaTeX();
      return `\\sqrt{${inner}}`;
    }

    case 'mroot': {
      const base = getChildLaTeX(0);
      const index = getChildLaTeX(1);
      return `\\sqrt[${index}]{${base}}`;
    }

    case 'msup': {
      const base = getChildLaTeX(0);
      const sup = getChildLaTeX(1);
      return `{${base}}^{${sup}}`;
    }

    case 'msub': {
      const base = getChildLaTeX(0);
      const sub = getChildLaTeX(1);
      return `{${base}}_{${sub}}`;
    }

    case 'msubsup': {
      const base = getChildLaTeX(0);
      const sub = getChildLaTeX(1);
      const sup = getChildLaTeX(2);
      return `{${base}}_{${sub}}^{${sup}}`;
    }

    case 'mmultiscripts': {
      const base = getChildLaTeX(0);
      const sub = getChildLaTeX(1);
      const sup = getChildLaTeX(2);
      if (sub && sup) return `{${base}}_{${sub}}^{${sup}}`;
      if (sub) return `{${base}}_{${sub}}`;
      if (sup) return `{${base}}^{${sup}}`;
      return base;
    }

    case 'mover': {
      const base = getChildLaTeX(0);
      const over = getChildLaTeX(1).trim();
      if (over === '^' || over === 'ˆ' || over === '&#x2c6;') return `\\hat{${base}}`;
      if (over === '¯' || over === 'ˉ' || over === '-' || over === '−' || over === '&macr;') return `\\overline{${base}}`;
      if (over === '→' || over === '\\rightarrow' || over === '&rarr;') return `\\vec{${base}}`;
      if (over === '.' || over === '˙') return `\\dot{${base}}`;
      if (over === '..' || over === '¨') return `\\ddot{${base}}`;
      if (over === '~' || over === '˜') return `\\tilde{${base}}`;
      return `\\overset{${over}}{${base}}`;
    }

    case 'munder': {
      const base = getChildLaTeX(0);
      const under = getChildLaTeX(1).trim();
      if (under === '_' || under === '-') return `\\underline{${base}}`;
      return `\\underset{${under}}{${base}}`;
    }

    case 'munderover': {
      const base = getChildLaTeX(0);
      const under = getChildLaTeX(1);
      const over = getChildLaTeX(2);
      return `{${base}}_{${under}}^{${over}}`;
    }

    case 'mfenced': {
      const open = el.getAttribute('open') ?? '(';
      const close = el.getAttribute('close') ?? ')';
      const sep = el.getAttribute('separators') ?? ',';

      const contents = childElements.map((c) => mathMlNodeToLaTeX(c)).join(sep + ' ');

      const leftDelim = open === '{' ? '\\left\\{' : open === '' ? '\\left.' : `\\left${open}`;
      const rightDelim = close === '}' ? '\\right\\}' : close === '' ? '\\right.' : `\\right${close}`;
      return `${leftDelim} ${contents} ${rightDelim}`;
    }

    case 'mtable': {
      const rows = childElements.map((r) => mathMlNodeToLaTeX(r)).join(' \\\\ \n');
      return `\\begin{matrix} ${rows} \\end{matrix}`;
    }

    case 'mtr': {
      return childElements.map((c) => mathMlNodeToLaTeX(c)).join(' & ');
    }

    case 'mtd': {
      return getAllChildrenLaTeX();
    }

    case 'mi': {
      const text = el.textContent?.trim() || '';
      if (!text) return '';
      if (GREEK_LETTERS[text]) return `${GREEK_LETTERS[text]} `;
      if (MATH_FUNCTIONS.has(text)) return `\\${text} `;
      if (OPERATOR_SYMBOLS[text]) return ` ${OPERATOR_SYMBOLS[text]} `;
      return convertUnicodeMathToLatex(text);
    }

    case 'mo': {
      const text = el.textContent?.trim() || '';
      if (!text) return '';
      if (OPERATOR_SYMBOLS[text]) return ` ${OPERATOR_SYMBOLS[text]} `;
      if (GREEK_LETTERS[text]) return `${GREEK_LETTERS[text]} `;
      if (text === '&lt;' || text === '<') return ' < ';
      if (text === '&gt;' || text === '>') return ' > ';
      if (text === '&amp;' || text === '&') return ' \\& ';
      return ` ${text} `;
    }

    case 'mn': {
      return el.textContent?.trim() || '';
    }

    case 'mtext':
    case 'ms': {
      const text = el.textContent || '';
      return `\\text{${text}}`;
    }

    case 'mspace': {
      return '\\ ';
    }

    // Word equations (Office Open XML <m:oMath>, <m:f>, <m:rad>, <m:sSup>, etc.)
    case 'omath':
    case 'omathpara':
      return getAllChildrenLaTeX();

    case 'f': {
      const num = el.querySelector('m\\:num, num');
      const den = el.querySelector('m\\:den, den');
      const numTex = num ? mathMlNodeToLaTeX(num) : '1';
      const denTex = den ? mathMlNodeToLaTeX(den) : '1';
      return `\\frac{${numTex}}{${denTex}}`;
    }

    case 'rad': {
      const deg = el.querySelector('m\\:deg, deg');
      const base = el.querySelector('m\\:e, e');
      const baseTex = base ? mathMlNodeToLaTeX(base) : '';
      if (deg && deg.textContent?.trim()) {
        const degTex = mathMlNodeToLaTeX(deg);
        return `\\sqrt[${degTex}]{${baseTex}}`;
      }
      return `\\sqrt{${baseTex}}`;
    }

    case 'ssup': {
      const base = el.querySelector('m\\:e, e');
      const sup = el.querySelector('m\\:sup, sup');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}^{${sup ? mathMlNodeToLaTeX(sup) : ''}}`;
    }

    case 'ssub': {
      const base = el.querySelector('m\\:e, e');
      const sub = el.querySelector('m\\:sub, sub');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}_{${sub ? mathMlNodeToLaTeX(sub) : ''}}`;
    }

    case 'ssubsup': {
      const base = el.querySelector('m\\:e, e');
      const sub = el.querySelector('m\\:sub, sub');
      const sup = el.querySelector('m\\:sup, sup');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}_{${sub ? mathMlNodeToLaTeX(sub) : ''}}^{${sup ? mathMlNodeToLaTeX(sup) : ''}}`;
    }

    case 'r':
    case 't':
      return convertUnicodeMathToLatex(el.textContent?.trim() || '');

    default:
      return getAllChildrenLaTeX();
  }
}

/**
 * Converts a raw MathML string into LaTeX
 */
export function convertMathMLToLaTeX(mathMlStr: string): string {
  if (!mathMlStr || !mathMlStr.trim()) return '';

  let cleanStr = mathMlStr.trim();
  if (cleanStr.includes('«') && cleanStr.includes('»')) {
    cleanStr = decodeWirisMathML(cleanStr);
  }

  // Ensure unescaped tags for MathML structure
  cleanStr = cleanStr
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");

  // If already contains LaTeX annotation, extract directly
  const annoMatch = cleanStr.match(
    /<(?:m:|mml:)?annotation[^>]*encoding=["'](?:application\/x-tex|LaTeX|TeX)["'][^>]*>([\s\S]*?)<\/(?:m:|mml:)?annotation>/i
  );
  if (annoMatch && annoMatch[1].trim()) {
    return normalizeLatexForKatex(annoMatch[1].trim());
  }

  // Strip mml: / m: prefixes on standard MathML tags so DOMParser matches cleanly
  const normalizedXml = cleanStr.replace(/<(\/?)(?:mml|m):/gi, '<$1');

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(normalizedXml, 'text/html');
      const mathElement = doc.querySelector('math, [xmlns*="MathML"], omath, omathpara');
      if (mathElement) {
        const latex = mathMlNodeToLaTeX(mathElement);
        return normalizeLatexForKatex(latex);
      }
    } catch (e) {
      console.warn('DOMParser MathML parsing failed, using regex fallback:', e);
    }
  }

  // Regex fallback for simple MathML tags
  let fallback = normalizedXml
    .replace(/<annotation[\s\S]*?<\/annotation>/gi, '')
    .replace(/<mfrac[^>]*>([\s\S]*?)<\/mfrac>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>[\s\S]*?<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      const num = cleanMathMLTags(parts[0] || '1');
      const den = cleanMathMLTags(parts[1] || '1');
      return `\\frac{${num}}{${den}}`;
    })
    .replace(/<msqrt[^>]*>([\s\S]*?)<\/msqrt>/gi, (_m, inner) => `\\sqrt{${cleanMathMLTags(inner)}}`)
    .replace(/<mroot[^>]*>([\s\S]*?)<\/mroot>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>[\s\S]*?<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      return `\\sqrt[${cleanMathMLTags(parts[1] || '')}]{${cleanMathMLTags(parts[0] || '')}}`;
    })
    .replace(/<msup[^>]*><mrow>([\s\S]*?)<\/mrow><mrow>([\s\S]*?)<\/mrow><\/msup>/gi, '{$1}^{$2}')
    .replace(/<msup[^>]*>([\s\S]*?)<\/msup>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>[\s\S]*?<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      return `{${cleanMathMLTags(parts[0] || '')}}^{${cleanMathMLTags(parts[1] || '')}}`;
    })
    .replace(/<msub[^>]*>([\s\S]*?)<\/msub>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>[\s\S]*?<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      return `{${cleanMathMLTags(parts[0] || '')}}_{${cleanMathMLTags(parts[1] || '')}}`;
    });

  return normalizeLatexForKatex(cleanMathMLTags(fallback));
}

function cleanMathMLTags(str: string): string {
  return str
    .replace(/<mi[^>]*>([\s\S]*?)<\/mi>/gi, (_m, v) => {
      const t = decodeHtmlEntities(v).trim();
      return GREEK_LETTERS[t] || (MATH_FUNCTIONS.has(t) ? `\\${t}` : t);
    })
    .replace(/<mo[^>]*>([\s\S]*?)<\/mo>/gi, (_m, o) => {
      const t = decodeHtmlEntities(o).trim();
      return OPERATOR_SYMBOLS[t] || ` ${t} `;
    })
    .replace(/<mn[^>]*>([\s\S]*?)<\/mn>/gi, '$1')
    .replace(/<mtext[^>]*>([\s\S]*?)<\/mtext>/gi, '\\text{$1}')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLaTeXOutput(latex: string): string {
  return latex
    .replace(/\s+/g, ' ')
    .replace(/\{\s+/g, '{')
    .replace(/\s+\}/g, '}')
    .replace(/\s+\^/g, '^')
    .replace(/\s+_/g, '_')
    .trim();
}

/**
 * Converts all mathematical expressions and formulas from an XML string, Moodle text,
 * or raw question content into clean LaTeX delimiters (\( ... \) for inline, \[ ... \] for display).
 *
 * Uses callback replacers throughout to avoid JavaScript's `$$` replacement-string escaping bug.
 */
export function convertXmlFormulasToLatex(text: string): string {
  if (!text) return '';

  let result = text;

  // 1. Unescape HTML entities that might wrap math tags (e.g. &lt;math&gt;...&lt;/math&gt;)
  result = result.replace(/&lt;((?:m:|mml:)?math\b[\s\S]*?)&lt;\/(?:m:|mml:)?math&gt;/gi, (_m, body) => `<${body}</math>`);
  result = result.replace(/&lt;(m:oMath(?:Para)?\b[\s\S]*?)&lt;\/m:oMath(?:Para)?&gt;/gi, (_m, body) => `<${body}</m:oMath>`);

  // 2. Convert WIRIS / MathType <img ... data-mathml="..." ...> tags
  result = result.replace(/<img\b[^>]*data-mathml=["']([^"']+)["'][^>]*\/?>/gi, (fullTag, rawMathMl) => {
    const decoded = decodeWirisMathML(decodeHtmlEntities(rawMathMl));
    const latex = convertMathMLToLaTeX(decoded);
    if (!latex) return '';
    const isDisplay = /display=["']block["']/i.test(decoded) || /display=["']block["']/i.test(fullTag);
    return isDisplay ? ` \\[${latex}\\] ` : ` \\(${latex}\\) `;
  });

  // 3. Convert Moodle TeX filter <img ... class="...texrender..." alt="..." ...> tags
  result = result.replace(/<img\b[^>]*class=["'][^"']*texrender[^"']*["'][^>]*\/?>/gi, (fullTag) => {
    const altMatch = fullTag.match(/alt=["']([^"']+)["']/i);
    if (!altMatch || !altMatch[1].trim()) return '';
    const latex = normalizeLatexForKatex(altMatch[1]);
    return latex ? ` \\(${latex}\\) ` : '';
  });

  // 4. Convert MathJax <script type="math/tex"> and <script type="math/mml"> tags
  result = result.replace(/<script\b[^>]*type=["']math\/tex([^"']*)["'][^>]*>([\s\S]*?)<\/script>/gi, (_m, typeRest, body) => {
    const latex = normalizeLatexForKatex(body);
    if (!latex) return '';
    const isDisplay = /mode\s*=\s*display/i.test(typeRest);
    return isDisplay ? ` \\[${latex}\\] ` : ` \\(${latex}\\) `;
  });
  result = result.replace(/<script\b[^>]*type=["']math\/mml["'][^>]*>([\s\S]*?)<\/script>/gi, (_m, body) => {
    const latex = convertMathMLToLaTeX(body);
    if (!latex) return '';
    const isDisplay = /display=["']block["']/i.test(body);
    return isDisplay ? ` \\[${latex}\\] ` : ` \\(${latex}\\) `;
  });

  // 5. Convert <math ...> ... </math> (including <mml:math> and <m:math>)
  result = result.replace(/<(?:m:|mml:)?math\b[^>]*>([\s\S]*?)<\/(?:m:|mml:)?math>/gi, (fullMatch) => {
    const isDisplay = /display=["']block["']/i.test(fullMatch);
    const latex = convertMathMLToLaTeX(fullMatch);
    if (!latex) return '';
    return isDisplay ? ` \\[${latex}\\] ` : ` \\(${latex}\\) `;
  });

  // 6. Convert Word equations <m:oMathPara> and <m:oMath>
  result = result.replace(/<m:oMathPara\b[^>]*>([\s\S]*?)<\/m:oMathPara>/gi, (fullMatch) => {
    const latex = convertMathMLToLaTeX(fullMatch);
    return latex ? ` \\[${latex}\\] ` : '';
  });
  result = result.replace(/<m:oMath\b[^>]*>([\s\S]*?)<\/m:oMath>/gi, (fullMatch) => {
    const latex = convertMathMLToLaTeX(fullMatch);
    return latex ? ` \\(${latex}\\) ` : '';
  });

  // 7. Convert Moodle / BB [tex]...[/tex], [latex]...[/latex], <tex>...</tex>, <latex>...</latex>
  result = result.replace(/\[(?:tex|latex)\]([\s\S]*?)\[\/(?:tex|latex)\]/gi, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? ` \\(${latex}\\) ` : '';
  });
  result = result.replace(/<(?:tex|latex)\b[^>]*>([\s\S]*?)<\/(?:tex|latex)>/gi, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? ` \\(${latex}\\) ` : '';
  });

  // 8. Unwrap Moodle MathJax filter spans (<span class="nolink">\(...\)</span>, filter_mathjaxloader, math-tex)
  result = result.replace(
    /<span\b[^>]*class=["'][^"']*(?:nolink|filter_mathjaxloader|math-tex)[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
    (_m, inner) => inner
  );

  // 9. Handle double-escaped Moodle delimiters \\( ... \\) and \\[ ... \\]
  result = result.replace(/\\\\\(([\s\S]*?)\\\\\)/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\(${latex}\\)` : '';
  });
  result = result.replace(/\\\\\[([\s\S]*?)\\\\\]/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\[${latex}\\]` : '';
  });

  // 10. Clean & preserve standard Moodle/MathJax \( ... \) and \[ ... \] delimiters
  result = result.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\(${latex}\\)` : '';
  });
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\[${latex}\\]` : '';
  });

  // 11. Clean & preserve $$ ... $$ display math and $ ... $ inline math (avoiding currency like $50 and $100)
  result = result.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\[${latex}\\]` : '';
  });
  result = result.replace(/(?<!\\)\$(?!\$)((?:\\.|[^$\\])+?)\$(?!\d)/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\(${latex}\\)` : '';
  });

  // 12. Convert AsciiMath @@...@@ if present
  result = result.replace(/@@([\s\S]*?)@@/g, (_m, inner) => {
    const latex = normalizeLatexForKatex(inner);
    return latex ? `\\(${latex}\\)` : '';
  });

  return result;
}
