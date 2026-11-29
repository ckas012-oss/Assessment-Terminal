/**
 * Robust MathML / XML Formula to LaTeX Converter
 * 
 * Converts MathML (<math>...</math>), Word equations (<m:oMath>...),
 * Moodle LaTeX filters ([tex]...[/tex], \(...\), \[...\], <tex>...</tex>),
 * and HTML math entities into standard clean LaTeX.
 */

// Greek letter dictionary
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
};

// Math operators & symbols dictionary
const OPERATOR_SYMBOLS: Record<string, string> = {
  '×': '\\times',
  '&times;': '\\times',
  '÷': '\\div',
  '&divide;': '\\div',
  '±': '\\pm',
  '&plusmn;': '\\pm',
  '∓': '\\mp',
  '&mp;': '\\mp',
  '·': '\\cdot',
  '&middot;': '\\cdot',
  '•': '\\bullet',
  '&bull;': '\\bullet',
  '∗': '*',
  '&ast;': '*',
  '∘': '\\circ',
  '°': '^\\circ',
  '&deg;': '^\\circ',
  '≤': '\\leq',
  '&le;': '\\leq',
  '&leq;': '\\leq',
  '≥': '\\geq',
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
  '∝': '\\propto',
  '&prop;': '\\propto',
  '∼': '\\sim',
  '&sim;': '\\sim',
  '→': '\\rightarrow',
  '&rarr;': '\\rightarrow',
  '←': '\\leftarrow',
  '&larr;': '\\leftarrow',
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
  '∉': '\\notin',
  '&notin;': '\\notin',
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
  '∀': '\\forall',
  '&forall;': '\\forall',
  '∃': '\\exists',
  '&exist;': '\\exists',
  '¬': '\\neg',
  '&not;': '\\neg',
};

// Common mathematical functions to be prefixed with backslash
const MATH_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp',
  'lim', 'min', 'max', 'inf', 'sup',
  'det', 'dim', 'gcd', 'hom', 'ker', 'deg'
]);

/**
 * Converts a MathML DOM node into a LaTeX string
 */
function mathMlNodeToLaTeX(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent?.trim() || '';
    if (!txt) return '';
    if (OPERATOR_SYMBOLS[txt]) return ` ${OPERATOR_SYMBOLS[txt]} `;
    if (GREEK_LETTERS[txt]) return `${GREEK_LETTERS[txt]}`;
    return txt;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tagName = el.tagName.toLowerCase().replace(/^m:/, '');

  // 1. Check for embedded LaTeX annotation in <annotation encoding="application/x-tex"> or <annotation encoding="LaTeX">
  if (tagName === 'annotation' || tagName === 'annotation-xml') {
    const enc = (el.getAttribute('encoding') || '').toLowerCase();
    if (enc.includes('tex') || enc.includes('latex')) {
      return el.textContent?.trim() || '';
    }
    return '';
  }

  if (tagName === 'semantics') {
    // If semantics has a tex annotation, prefer that
    const texAnno = el.querySelector('annotation[encoding*="tex" i], annotation[encoding*="latex" i]');
    if (texAnno && texAnno.textContent?.trim()) {
      return texAnno.textContent.trim();
    }
    // Otherwise render children skipping non-tex annotations
    let result = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      const child = el.childNodes[i];
      if ((child as Element).tagName?.toLowerCase() === 'annotation') continue;
      result += mathMlNodeToLaTeX(child);
    }
    return result;
  }

  // Children helper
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
      // Check alttext attribute first if valid LaTeX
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
      return getAllChildrenLaTeX();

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

    case 'mover': {
      const base = getChildLaTeX(0);
      const over = getChildLaTeX(1).trim();
      if (over === '^' || over === '&#x2c6;') return `\\hat{${base}}`;
      if (over === '¯' || over === 'ˉ' || over === '-' || over === '&macr;') return `\\overline{${base}}`;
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
      
      const contents = childElements.map(c => mathMlNodeToLaTeX(c)).join(sep + ' ');
      
      const leftDelim = open === '{' ? '\\left\\{' : (open === '' ? '\\left.' : `\\left${open}`);
      const rightDelim = close === '}' ? '\\right\\}' : (close === '' ? '\\right.' : `\\right${close}`);
      return `${leftDelim} ${contents} ${rightDelim}`;
    }

    case 'mtable': {
      const rows = childElements.map(r => mathMlNodeToLaTeX(r)).join(' \\\\ \n');
      return `\\begin{matrix} ${rows} \\end{matrix}`;
    }

    case 'mtr': {
      return childElements.map(c => mathMlNodeToLaTeX(c)).join(' & ');
    }

    case 'mtd': {
      return getAllChildrenLaTeX();
    }

    case 'mi': {
      const text = el.textContent?.trim() || '';
      if (!text) return '';
      if (GREEK_LETTERS[text]) return `${GREEK_LETTERS[text]}`;
      if (MATH_FUNCTIONS.has(text)) return `\\${text}`;
      if (OPERATOR_SYMBOLS[text]) return ` ${OPERATOR_SYMBOLS[text]} `;
      return text;
    }

    case 'mo': {
      const text = el.textContent?.trim() || '';
      if (!text) return '';
      if (OPERATOR_SYMBOLS[text]) return ` ${OPERATOR_SYMBOLS[text]} `;
      if (GREEK_LETTERS[text]) return `${GREEK_LETTERS[text]}`;
      if (text === '&lt;' || text === '<') return ' < ';
      if (text === '&gt;' || text === '>') return ' > ';
      if (text === '&amp;' || text === '&') return ' \\& ';
      return ` ${text} `;
    }

    case 'mn': {
      return el.textContent?.trim() || '';
    }

    case 'mtext': {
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

    case 'f': { // Word Fraction
      const num = el.querySelector('m\\:num, num');
      const den = el.querySelector('m\\:den, den');
      const numTex = num ? mathMlNodeToLaTeX(num) : '1';
      const denTex = den ? mathMlNodeToLaTeX(den) : '1';
      return `\\frac{${numTex}}{${denTex}}`;
    }

    case 'rad': { // Word Radical
      const deg = el.querySelector('m\\:deg, deg');
      const base = el.querySelector('m\\:e, e');
      const baseTex = base ? mathMlNodeToLaTeX(base) : '';
      if (deg && deg.textContent?.trim()) {
        const degTex = mathMlNodeToLaTeX(deg);
        return `\\sqrt[${degTex}]{${baseTex}}`;
      }
      return `\\sqrt{${baseTex}}`;
    }

    case 'ssup': { // Word Sup
      const base = el.querySelector('m\\:e, e');
      const sup = el.querySelector('m\\:sup, sup');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}^{${sup ? mathMlNodeToLaTeX(sup) : ''}}`;
    }

    case 'ssub': { // Word Sub
      const base = el.querySelector('m\\:e, e');
      const sub = el.querySelector('m\\:sub, sub');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}_{${sub ? mathMlNodeToLaTeX(sub) : ''}}`;
    }

    case 'ssubsup': { // Word SubSup
      const base = el.querySelector('m\\:e, e');
      const sub = el.querySelector('m\\:sub, sub');
      const sup = el.querySelector('m\\:sup, sup');
      return `{${base ? mathMlNodeToLaTeX(base) : ''}}_{${sub ? mathMlNodeToLaTeX(sub) : ''}}^{${sup ? mathMlNodeToLaTeX(sup) : ''}}`;
    }

    case 'r': // Word Run
    case 't': // Word Text
      return el.textContent?.trim() || '';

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
  // Ensure unescaped tags
  cleanStr = cleanStr
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");

  // If already contains LaTeX annotation, extract directly
  const annoMatch = cleanStr.match(/<annotation[^>]*encoding=["'](?:application\/x-tex|LaTeX|TeX)["'][^>]*>([\s\S]*?)<\/annotation>/i);
  if (annoMatch && annoMatch[1].trim()) {
    return annoMatch[1].trim();
  }

  // Use DOMParser if available in browser
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      // Wrap if needed
      const doc = parser.parseFromString(cleanStr, 'text/html');
      const mathElement = doc.querySelector('math, [xmlns*="MathML"], omath');
      if (mathElement) {
        const latex = mathMlNodeToLaTeX(mathElement);
        return cleanLaTeXOutput(latex);
      }
    } catch (e) {
      console.warn('DOMParser MathML parsing failed, using regex fallback:', e);
    }
  }

  // Regex fallback for simple MathML tags
  let fallback = cleanStr
    .replace(/<annotation[\s\S]*?<\/annotation>/gi, '')
    .replace(/<mfrac[^>]*>([\s\S]*?)<\/mfrac>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>([\s\S]*?)<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      const num = cleanMathMLTags(parts[0] || '1');
      const den = cleanMathMLTags(parts[1] || '1');
      return `\\frac{${num}}{${den}}`;
    })
    .replace(/<msqrt[^>]*>([\s\S]*?)<\/msqrt>/gi, (_m, inner) => `\\sqrt{${cleanMathMLTags(inner)}}`)
    .replace(/<msup[^>]*><mrow>([\s\S]*?)<\/mrow><mrow>([\s\S]*?)<\/mrow><\/msup>/gi, '{$1}^{$2}')
    .replace(/<msup[^>]*>([\s\S]*?)<\/msup>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>([\s\S]*?)<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      return `{${cleanMathMLTags(parts[0] || '')}}^{${cleanMathMLTags(parts[1] || '')}}`;
    })
    .replace(/<msub[^>]*>([\s\S]*?)<\/msub>/gi, (_m, inner) => {
      const parts = inner.match(/<mrow[^>]*>([\s\S]*?)<\/mrow>|<m[a-z]+[^>]*>[\s\S]*?<\/m[a-z]+>/gi) || [];
      return `{${cleanMathMLTags(parts[0] || '')}}_{${cleanMathMLTags(parts[1] || '')}}`;
    });

  return cleanLaTeXOutput(cleanMathMLTags(fallback));
}

function cleanMathMLTags(str: string): string {
  return str
    .replace(/<mi[^>]*>([\s\S]*?)<\/mi>/gi, (_m, v) => GREEK_LETTERS[v.trim()] || (MATH_FUNCTIONS.has(v.trim()) ? `\\${v.trim()}` : v.trim()))
    .replace(/<mo[^>]*>([\s\S]*?)<\/mo>/gi, (_m, o) => OPERATOR_SYMBOLS[o.trim()] || ` ${o.trim()} `)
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
 * or raw question content into standard LaTeX delimiters ($...$ for inline, $$...$$ for display).
 */
export function convertXmlFormulasToLatex(text: string): string {
  if (!text) return '';

  let result = text;

  // 1. Unescape HTML entities that might wrap math tags (e.g. &lt;math&gt;...&lt;/math&gt;)
  result = result.replace(/&lt;math([\s\S]*?)&lt;\/math&gt;/gi, '<math$1</math>');
  result = result.replace(/&lt;m:oMath([\s\S]*?)&lt;\/m:oMath&gt;/gi, '<m:oMath$1</m:oMath>');

  // 2. Convert <math ...> ... </math> tags
  result = result.replace(/<math[^>]*>([\s\S]*?)<\/math>/gi, (fullMatch, _inner) => {
    const isDisplay = /display=["']block["']/i.test(fullMatch);
    const latex = convertMathMLToLaTeX(fullMatch);
    if (!latex) return '';
    return isDisplay ? ` $$ ${latex} $$ ` : ` $${latex}$ `;
  });

  // 3. Convert Word equations <m:oMath> ... </m:oMath>
  result = result.replace(/<m:oMath[^>]*>([\s\S]*?)<\/m:oMath>/gi, (fullMatch) => {
    const latex = convertMathMLToLaTeX(fullMatch);
    if (!latex) return '';
    return ` $${latex}$ `;
  });

  // 4. Convert Moodle / BB [tex]...[/tex] and [latex]...[/latex] tags
  result = result.replace(/\[tex\]([\s\S]*?)\[\/tex\]/gi, ' $$ $1 $$ ');
  result = result.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, ' $$ $1 $$ ');
  result = result.replace(/<tex>([\s\S]*?)<\/tex>/gi, ' $$ $1 $$ ');
  result = result.replace(/<latex>([\s\S]*?)<\/latex>/gi, ' $$ $1 $$ ');

  // 5. Convert Moodle MathJax filter spans <span class="nolink">\(...\)</span>
  result = result.replace(/<span[^>]*class=["'][^"']*nolink[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi, '$1');
  result = result.replace(/<span[^>]*class=["'][^"']*filter_mathjaxloader[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi, '$1');

  // 6. Convert \( ... \) to $ ... $ (if not already inside math delimiters)
  result = result.replace(/\\\(([\s\S]*?)\\\)/g, ' $$1$ ');

  // 7. Convert \[ ... \] to $$ ... $$
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, ' $$ $1 $$ ');

  // 8. Convert AsciiMath @@...@@ if present
  result = result.replace(/@@([\s\S]*?)@@/g, ' $$1$ ');

  // 9. Format common standalone HTML entities in math context (e.g. &plusmn;, &radic;, &infin;, &pi;, &deg;)
  result = result.replace(/&plusmn;/g, '±')
    .replace(/&times;/g, '×')
    .replace(/&divide;/g, '÷')
    .replace(/&radic;/g, '√')
    .replace(/&infin;/g, '∞')
    .replace(/&deg;/g, '°')
    .replace(/&le;/g, '≤')
    .replace(/&ge;/g, '≥')
    .replace(/&ne;/g, '≠')
    .replace(/&asymp;/g, '≈')
    .replace(/&pi;/g, 'π')
    .replace(/&theta;/g, 'θ')
    .replace(/&alpha;/g, 'α')
    .replace(/&beta;/g, 'β')
    .replace(/&gamma;/g, 'γ')
    .replace(/&Delta;/g, 'Δ')
    .replace(/&omega;/g, 'ω')
    .replace(/&Omega;/g, 'Ω')
    .replace(/&mu;/g, 'μ')
    .replace(/&lambda;/g, 'λ')
    .replace(/&sigma;/g, 'σ');

  return result;
}
