/**
 * Arabic & Multilingual PDF Text Normalization, Visual-to-Logical Presentation-Form Repair,
 * and Post-OCR Linguistic Quality Utilities.
 */

// Exact codepoints of Initial forms in Arabic Presentation Forms-B (U+FE80..U+FEFC)
const INITIAL_PRESENTATION_FORMS = new Set<number>([
  0xfe8b, // Yeh with Hamza initial
  0xfe91, // Beh initial
  0xfe97, // Teh initial
  0xfe9b, // Theh initial
  0xfe9f, // Jeem initial
  0xfea3, // Hah initial
  0xfea7, // Khah initial
  0xfeb3, // Seen initial
  0xfeb7, // Sheen initial
  0xfebb, // Sad initial
  0xfebf, // Dad initial
  0xfec3, // Tah initial
  0xfec7, // Zah initial
  0xfecb, // Ain initial
  0xfecf, // Ghain initial
  0xfed3, // Feh initial
  0xfed7, // Qaf initial
  0xfedb, // Kaf initial
  0xfedf, // Lam initial
  0xfee3, // Meem initial
  0xfee7, // Noon initial
  0xfeeb, // Heh initial
  0xfef3, // Yeh initial
]);

// Exact codepoints of Final forms in Arabic Presentation Forms-B
const FINAL_PRESENTATION_FORMS = new Set<number>([
  0xfe82, 0xfe84, 0xfe88, 0xfe8a, 0xfe8e, 0xfe90, 0xfe94, 0xfe96, 0xfe9a,
  0xfe9e, 0xfea2, 0xfea6, 0xfeaa, 0xfeac, 0xfeae, 0xfeb0, 0xfeb2, 0xfeb6,
  0xfeba, 0xfebe, 0xfec2, 0xfec6, 0xfeca, 0xfece, 0xfed2, 0xfed6, 0xfeda,
  0xfede, 0xfee2, 0xfee6, 0xfeea, 0xfeee, 0xfef0, 0xfef2, 0xfef6, 0xfef8,
  0xfefa, 0xfefc,
]);

export function containsArabicScript(str: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(str);
}

/**
 * Detects whether an Arabic string encoded with Presentation Forms (U+FE70..U+FEFF)
 * was stored in reversed visual-LTR order (e.g. "ﺔﻴﺑﺮﻌﻟﺍ" instead of "ﺍﻟﻌﺮﺑﻴﺔ").
 */
function isVisualLtrPresentationOrder(str: string): boolean {
  let logicalPairs = 0;
  let reversedPairs = 0;

  const words = str.trim().split(/\s+/);
  for (const w of words) {
    if (w.length < 2) continue;
    let firstInit = -1;
    let lastInit = -1;
    let firstFinal = -1;
    let lastFinal = -1;

    for (let i = 0; i < w.length; i++) {
      const code = w.charCodeAt(i);
      if (INITIAL_PRESENTATION_FORMS.has(code)) {
        if (firstInit === -1) firstInit = i;
        lastInit = i;
      } else if (FINAL_PRESENTATION_FORMS.has(code)) {
        if (firstFinal === -1) firstFinal = i;
        lastFinal = i;
      }
    }

    if (firstInit !== -1 && lastFinal !== -1) {
      if (firstInit < lastFinal) logicalPairs++;
      if (firstFinal !== -1 && firstFinal < lastInit) reversedPairs++;
    } else if (firstFinal === 0 && w.length >= 3) {
      // A multi-letter Arabic word starting at index 0 with a Final glyph form is visually reversed
      reversedPairs++;
    } else if (lastInit === w.length - 1 && w.length >= 3) {
      // A multi-letter Arabic word ending with an Initial glyph form is visually reversed
      reversedPairs++;
    }
  }

  return reversedPairs > logicalPairs && reversedPairs >= 1;
}

/**
 * Reverses a visually-ordered LTR line into logical RTL reading order while keeping
 * embedded LTR numbers and Latin words in their forward order.
 */
function reverseVisualLinePreservingLtrTokens(str: string): string {
  const chars = Array.from(str).reverse().join('');
  // Re-flip contiguous ASCII digits/words so "2026" doesn't become "6202"
  return chars.replace(/[A-Za-z0-9]+(?:[./:-][A-Za-z0-9]+)*/g, (match) =>
    Array.from(match).reverse().join('')
  );
}

/**
 * Normalizes a raw PDF text run into clean, standard logical Unicode (converting Arabic
 * Presentation Forms like ﻻ / ﺔ / ﻴ into standard ا + ل / ة / ي via NFKC).
 */
export function normalizePdfTextRun(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\u0000/g, '');
  if (isVisualLtrPresentationOrder(text)) {
    text = reverseVisualLinePreservingLtrTokens(text);
  }
  // NFKC converts Presentation Forms-A/B into canonical standard Arabic letters cleanly
  text = text.normalize('NFKC');
  return text;
}

/**
 * Verifies that extracted digital PDF text is genuine readable Unicode rather than
 * unmapped font glyphs (PUA U+E000..U+F8FF, U+FFFD, or symbol mojibake).
 */
export function isHighQualityDigitalText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 3) return false;

  let totalNonSpace = 0;
  let validChars = 0;
  let realLettersOrDigits = 0;
  let brokenGlyphs = 0;

  for (const ch of trimmed) {
    if (/\s/.test(ch)) continue;
    totalNonSpace++;
    const cp = ch.codePointAt(0) || 0;

    if (cp === 0xfffd || (cp >= 0xe000 && cp <= 0xf8ff) || cp < 0x20) {
      brokenGlyphs++;
      continue;
    }

    if (/[\p{L}\p{N}]/u.test(ch)) {
      realLettersOrDigits++;
      validChars++;
    } else if (/[\p{M}\p{P}\p{S}]/u.test(ch)) {
      validChars++;
    }
  }

  if (totalNonSpace < 3 || realLettersOrDigits < 2) return false;
  if (brokenGlyphs / totalNonSpace > 0.02) return false;
  if (realLettersOrDigits / totalNonSpace < 0.45) return false;
  return validChars / totalNonSpace >= 0.9;
}

/**
 * Post-processes OCR or hybrid extracted text to eliminate scan border speckle,
 * normalize ligatures, and clean Arabic/English spacing and punctuation.
 */
export function cleanExtractedPageText(
  rawText: string,
  lang: 'ara' | 'eng' | 'ara+eng'
): string {
  if (!rawText) return '';

  let text = rawText
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r\n/g, '\n');

  const cleanedLines = text
    .split('\n')
    .map((line) => {
      let ln = line.trim();
      if (!ln) return '';

      // Strip common scanner margin/border speckle at extreme line edges
      ln = ln
        .replace(/^[|_~¦•·»«—–-]{1,2}\s+(?=[\p{L}\p{N}])/u, '')
        .replace(/(?<=[\p{L}\p{N}])\s+[|_~¦•·]{1,2}$/u, '');

      // Collapse repeated horizontal whitespace
      ln = ln.replace(/[ \t]{2,}/g, ' ');

      if (lang === 'ara' || containsArabicScript(ln)) {
        // Fix spacing before Arabic & shared punctuation
        ln = ln
          .replace(/\s+([،؛؟.!,:])/g, '$1')
          .replace(/([«(])\s+/g, '$1')
          .replace(/\s+([»)])/g, '$1');

        // In pure Arabic mode, remove isolated single-char Latin border noise surrounded by spaces
        if (lang === 'ara') {
          ln = ln.replace(/(?<=[\u0600-\u06FF]\s)[Il|!]{1}(?=\s[\u0600-\u06FF])/g, 'ا');
        }
      }

      return ln.trim();
    });

  // Collapse 3+ blank lines to clean paragraph breaks
  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
