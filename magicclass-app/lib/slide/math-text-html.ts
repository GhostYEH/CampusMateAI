import katex from 'katex';

/**
 * Playback-side math fallback for slide text.
 *
 * Generated text elements sometimes carry mathematical notation as plain text:
 * Unicode sub/superscripts (`x₀`, `x²`) that depend on a well-covered CJK font,
 * or raw LaTeX fragments (`lim_{h→0}`) that TextElement cannot typeset. The
 * editor deliberately keeps math in a separate LatexElement, but already
 * persisted lessons — and the occasional model that ignores the prompt — must
 * still read correctly. This module upgrades the HTML at render time only; the
 * stored content is never rewritten, so editing and export keep the author's
 * text.
 *
 * Two tiers:
 * - A paragraph whose visible text is purely mathematical is rendered with
 *   KaTeX, giving a real fraction/limit layout.
 * - Mixed prose keeps its markup and gets Unicode sub/superscripts and raw
 *   `_`/`^` groups converted to <sub>/<sup>, which render reliably in any font.
 */

const BLOCK_TAG_RE = /<(p|li|h[1-6])(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
const TAG_RE = /(<[^>]+>)/;
const CJK_RE = /[\u2E80-\u2FFF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/;
const MATH_SIGNAL_RE = /[=<>≤≥≠≈→⇒⇔_^]|\\[a-zA-Z]+|[A-Za-z]\s*\(/;
const WORD_RE = /[A-Za-z]{3,}/g;

const SUBSCRIPT_TO_ASCII: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')',
  'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h',
  'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p',
  'ₛ': 's', 'ₜ': 't',
};

const SUPERSCRIPT_TO_ASCII: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')',
  'ⁿ': 'n', 'ⁱ': 'i',
};

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/Δ/g, '\\Delta '],
  [/δ/g, '\\delta '],
  [/π/g, '\\pi '],
  [/θ/g, '\\theta '],
  [/α/g, '\\alpha '],
  [/β/g, '\\beta '],
  [/γ/g, '\\gamma '],
  [/μ/g, '\\mu '],
  [/σ/g, '\\sigma '],
  [/φ/g, '\\phi '],
  [/ω/g, '\\omega '],
  [/∞/g, '\\infty '],
  [/→/g, '\\to '],
  [/⇒/g, '\\Rightarrow '],
  [/⇔/g, '\\Leftrightarrow '],
  [/≤/g, '\\le '],
  [/≥/g, '\\ge '],
  [/≠/g, '\\ne '],
  [/≈/g, '\\approx '],
  [/±/g, '\\pm '],
  [/×/g, '\\times '],
  [/·/g, '\\cdot '],
  [/÷/g, '\\div '],
  [/−/g, '-'],
  [/′/g, "'"],
];

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFullWidth(text: string): string {
  return text
    .replace(/[\uFF08]/g, '(')
    .replace(/[\uFF09]/g, ')')
    .replace(/[\uFF0C]/g, ',')
    .replace(/[\uFF1A]/g, ':')
    .replace(/[\uFF1B]/g, ';')
    .replace(/[\uFF01]/g, '!')
    .replace(/[\uFF1F]/g, '?')
    .replace(/[\uFF0B]/g, '+')
    .replace(/[\uFF0D]/g, '-')
    .replace(/[\uFF0F]/g, '/')
    .replace(/[\uFF1D]/g, '=')
    .replace(/[\uFF3B]/g, '[')
    .replace(/[\uFF3D]/g, ']');
}

function toLatex(text: string): string {
  let latex = normalizeFullWidth(text);

  // Unicode sub/superscript runs become explicit LaTeX groups so KaTeX keeps
  // the vertical position the author intended.
  latex = latex.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜ]+/g, (run) => {
    const body = [...run].map((char) => SUBSCRIPT_TO_ASCII[char] ?? char).join('');
    return `_{${body}}`;
  });
  latex = latex.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+/g, (run) => {
    const body = [...run].map((char) => SUPERSCRIPT_TO_ASCII[char] ?? char).join('');
    return `^{${body}}`;
  });

  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    latex = latex.replace(pattern, replacement);
  }

  // `f '(x)` and spaced primes read as a derivative, not an apostrophe.
  latex = latex.replace(/\b([A-Za-z])\s*'\s*(?=\()/g, "$1'");

  // Plain `lim`, `sin`, `log` in generated text are function names, not the
  // product of their letters; KaTeX only sets them upright with a backslash.
  latex = latex.replace(
    /(?<![\\A-Za-z])(lim|sin|cos|tan|cot|sec|csc|log|ln|exp|max|min|sup|inf)(?![A-Za-z])/g,
    '\\$1',
  );

  return latex.trim();
}

function isFormulaParagraph(text: string): boolean {
  const normalized = normalizeFullWidth(text).trim();
  if (normalized.length < 3 || normalized.length > 240) return false;
  if (CJK_RE.test(normalized)) return false;
  if (!MATH_SIGNAL_RE.test(normalized)) return false;

  // Require a real operator or a LaTeX command; a sentence in English that
  // happens to contain an apostrophe is not a formula.
  if (!/=|[<>≤≥≠≈→⇒⇔_]|\\[a-zA-Z]+/.test(normalized)) return false;

  const proseWords = normalized.match(WORD_RE) ?? [];
  return proseWords.length <= 2;
}

function renderLatex(text: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(toLatex(text), {
      displayMode,
      output: 'html',
      strict: false,
      throwOnError: true,
    });
  } catch {
    return null;
  }
}

function mapTextNodes(html: string, transform: (text: string) => string): string {
  return html
    .split(TAG_RE)
    .map((part) => (part.startsWith('<') ? part : transform(part)))
    .join('');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Convert Unicode/raw notation inside prose while preserving the publisher's
 * inline markup. Consecutive sub/superscript characters share one tag.
 */
function upgradeMixedText(text: string): string {
  let html = text
    .replace(/([_^])\{([^{}]+)\}/g, (_match, kind: string, body: string) =>
      kind === '_' ? `<sub>${body}</sub>` : `<sup>${body}</sup>`,
    )
    .replace(/([_^])([A-Za-z0-9+\-])/g, (_match, kind: string, body: string) =>
      kind === '_' ? `<sub>${body}</sub>` : `<sup>${body}</sup>`,
    );

  html = html.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜ]+/g, (run) => {
    const body = [...run].map((char) => SUBSCRIPT_TO_ASCII[char] ?? char).join('');
    return `<sub>${escapeHtml(body)}</sub>`;
  });
  html = html.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+/g, (run) => {
    const body = [...run].map((char) => SUPERSCRIPT_TO_ASCII[char] ?? char).join('');
    return `<sup>${escapeHtml(body)}</sup>`;
  });

  // A spaced apostrophe after a single-letter function name is a prime.
  html = html.replace(/\b([A-Za-z])\s+'\s*(?=\()/g, "$1′");
  return html;
}

function upgradeParagraph(inner: string): string {
  const text = plainText(inner);
  if (!text) return inner;

  // The author (or the model) already used real sub/sup tags; re-rendering the
  // flattened text would lose that structure, so only upgrade the rest.
  if (/<su[bp]\b/i.test(inner)) return mapTextNodes(inner, upgradeMixedText);

  if (isFormulaParagraph(text)) {
    const rendered = renderLatex(text, false);
    if (rendered) return rendered;
  }

  return mapTextNodes(inner, upgradeMixedText);
}

/**
 * Return slide text HTML with mathematical notation upgraded for playback.
 * Idempotent enough for React: KaTeX HTML contains no `<p>` blocks, so a
 * second pass leaves it untouched.
 */
export function renderMathTextHtml(html: string): string {
  if (!html || !/[₀-₉⁰-⁹=→_^\\]|lim/.test(html)) return html;

  let matchedBlock = false;
  const upgraded = html.replace(
    BLOCK_TAG_RE,
    (_match, tag: string, attrs: string | undefined, inner: string) => {
      matchedBlock = true;
      return `<${tag}${attrs ?? ''}>${upgradeParagraph(inner)}</${tag}>`;
    },
  );

  if (matchedBlock) return upgraded;
  return upgradeParagraph(html);
}
