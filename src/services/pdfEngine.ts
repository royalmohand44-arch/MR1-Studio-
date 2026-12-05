import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PageDescriptor, PdfNativeTextSpan } from '../types/studio';
import {
  containsArabicScript,
  isHighQualityDigitalText,
  normalizePdfTextRun,
} from './arabicTextUtils';
import { drawPaperBackgroundPdfLib } from './paperRenderer';

// Configure local bundled PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Custom CanvasFactory that forces `direction = 'ltr'` on every temporary/offscreen
 * canvas created internally by PDF.js (Type3 fonts, patterns, soft masks, etc.)
 * so RTL UI mode can NEVER scramble, shift, or flip PDF glyphs!
 */
class StrictlyLTRCanvasFactory {
  create(width: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
    canvas.setAttribute('dir', 'ltr');
    canvas.style.direction = 'ltr';
    const context = canvas.getContext('2d');
    if (context) {
      context.direction = 'ltr';
    }
    return { canvas, context };
  }

  reset(
    canvasAndContext: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D | null },
    width: number,
    height: number
  ) {
    canvasAndContext.canvas.width = Math.max(1, Math.ceil(width));
    canvasAndContext.canvas.height = Math.max(1, Math.ceil(height));
    canvasAndContext.canvas.setAttribute('dir', 'ltr');
    if (canvasAndContext.context) {
      canvasAndContext.context.direction = 'ltr';
    }
  }

  destroy(canvasAndContext: { canvas: HTMLCanvasElement | null; context: CanvasRenderingContext2D | null }) {
    if (canvasAndContext.canvas) {
      canvasAndContext.canvas.width = 0;
      canvasAndContext.canvas.height = 0;
    }
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

const pdfProxyCache = new Map<string, Promise<pdfjsLib.PDFDocumentProxy>>();
const activeRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();

export function getOrientedPageDimensions(page: PageDescriptor): { width: number; height: number } {
  const rot = ((page.rotation % 360) + 360) % 360;
  if (rot === 90 || rot === 270) {
    return { width: page.height, height: page.width };
  }
  return { width: page.width, height: page.height };
}

export async function getPdfProxy(
  cacheKey: string,
  bytes: Uint8Array
): Promise<pdfjsLib.PDFDocumentProxy> {
  const existing = pdfProxyCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const baseAssetUrl =
    isBrowser && window.location?.origin ? `${window.location.origin}/pdfjs/` : undefined;

  // Always pass a copy (.slice()) so PDF.js worker transfer never detaches our original Uint8Array!
  const docParams: Record<string, unknown> = {
    data: bytes.slice(),
    enableXfa: true,
    cMapPacked: true,
    useSystemFonts: true,
    isEvalSupported: false,
  };

  if (baseAssetUrl) {
    docParams.cMapUrl = `${baseAssetUrl}cmaps/`;
    docParams.standardFontDataUrl = `${baseAssetUrl}standard_fonts/`;
  }
  if (isBrowser) {
    docParams.canvasFactory = new StrictlyLTRCanvasFactory();
  }

  const loadingTask = pdfjsLib.getDocument(
    docParams as Parameters<typeof pdfjsLib.getDocument>[0]
  );
  const promise = loadingTask.promise.catch((err) => {
    pdfProxyCache.delete(cacheKey);
    throw err;
  });
  pdfProxyCache.set(cacheKey, promise);
  return promise;
}

export function releaseDocumentPdfCache(docId: string): void {
  for (const [key, promise] of pdfProxyCache.entries()) {
    if (key.startsWith(`${docId}:`)) {
      promise.then((doc) => doc.destroy()).catch(() => {});
      pdfProxyCache.delete(key);
    }
  }
}

export function validatePdfBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.byteLength < 8) return false;
  // Check for %PDF- header within first 1024 bytes (some PDFs have leading whitespace/BOM)
  const limit = Math.min(bytes.byteLength - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export async function parsePdfToPageDescriptors(
  docId: string,
  sourcePdfId: string,
  bytes: Uint8Array
): Promise<PageDescriptor[]> {
  if (!validatePdfBytes(bytes)) {
    throw new Error('Invalid or corrupted PDF file.');
  }
  const cacheKey = `${docId}:${sourcePdfId}`;
  const pdf = await getPdfProxy(cacheKey, bytes);
  const descriptors: PageDescriptor[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    // Get viewport with PDF's intrinsic rotation applied at scale 1.0
    const viewport = page.getViewport({ scale: 1 });
    descriptors.push({
      id: `page-${crypto.randomUUID()}`,
      sourceType: 'pdf',
      sourcePdfId,
      sourcePageIndex: i - 1,
      width: viewport.width,
      height: viewport.height,
      rotation: 0,
      paperStyle: 'none',
      paperColor: '#ffffff',
      label: '',
      bookmarked: false,
      bookmarkTitle: '',
      bookmarkColor: '#3b82f6',
    });
  }
  return descriptors;
}

export async function renderPdfPageToCanvas(
  docId: string,
  sourcePdfId: string,
  bytes: Uint8Array,
  sourcePageIndex: number,
  extraRotation: number,
  scale: number,
  canvas: HTMLCanvasElement,
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2.5)
): Promise<void> {
  // Cancel any in-flight render task on this canvas
  const prevTask = activeRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore
    }
    activeRenderTasks.delete(canvas);
  }

  const cacheKey = `${docId}:${sourcePdfId}`;
  const pdf = await getPdfProxy(cacheKey, bytes);
  const page = await pdf.getPage(sourcePageIndex + 1);

  const intrinsicRotation = page.rotate || 0;
  const totalRotation = (intrinsicRotation + extraRotation) % 360;
  const viewport = page.getViewport({
    scale: scale * pixelRatio,
    rotation: totalRotation,
  });

  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  canvas.setAttribute('dir', 'ltr');
  canvas.style.direction = 'ltr';

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  // CRITICAL: Keep 2D context strictly LTR so PDF.js glyph positions & Arabic runs never flip or shift!
  ctx.direction = 'ltr';
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
  });
  activeRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
      return;
    }
    throw err;
  } finally {
    if (activeRenderTasks.get(canvas) === renderTask) {
      activeRenderTasks.delete(canvas);
    }
  }
}

interface RawPositionedFragment {
  rawStr: string;
  x: number;
  y: number;
  right: number;
  width: number;
  height: number;
  baselineY: number;
  fontSize: number;
  fontName: string;
  dir: string;
}

/**
 * Extracts clean, baseline-merged, BiDi-accurate native text lines & full structured text
 * from a selectable PDF page. Preserves 100% of Arabic & English spelling without OCR errors!
 */
export async function extractStructuredNativePageText(
  docId: string,
  sourcePdfId: string,
  bytes: Uint8Array,
  sourcePageIndex: number,
  extraRotation: number
): Promise<{
  spans: PdfNativeTextSpan[];
  fullText: string;
  hasReliableDigitalText: boolean;
}> {
  const cacheKey = `${docId}:${sourcePdfId}`;
  const pdf = await getPdfProxy(cacheKey, bytes);
  const page = await pdf.getPage(sourcePageIndex + 1);
  const intrinsicRotation = page.rotate || 0;
  const totalRotation = (intrinsicRotation + extraRotation) % 360;
  const viewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const textContent = await page.getTextContent();

  const fragments: RawPositionedFragment[] = [];

  for (const item of textContent.items) {
    if (!('str' in item) || !item.str || !item.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
    const width = Math.max(
      2,
      Math.abs(item.width * viewport.scale) || item.str.length * fontHeight * 0.48
    );
    // In PDF.js viewport space, tx[4] is the left edge of the text box regardless of item.dir
    const x = tx[4];
    const baselineY = tx[5];
    const y = baselineY - fontHeight * 0.86;
    const height = Math.max(10, fontHeight * 1.18);

    fragments.push({
      rawStr: item.str,
      x,
      y,
      right: x + width,
      width,
      height,
      baselineY,
      fontSize: Math.round(fontHeight * 10) / 10,
      fontName: item.fontName || 'sans-serif',
      dir: item.dir || 'ltr',
    });
  }

  if (fragments.length === 0) {
    return { spans: [], fullText: '', hasReliableDigitalText: false };
  }

  // Group fragments into horizontal visual lines by baselineY proximity
  const sortedByY = [...fragments].sort((a, b) => a.baselineY - b.baselineY);
  const lineBuckets: RawPositionedFragment[][] = [];

  for (const frag of sortedByY) {
    const matchingBucket = lineBuckets.find((bucket) => {
      const ref = bucket[0];
      const tol = Math.max(ref.fontSize, frag.fontSize) * 0.52;
      return Math.abs(ref.baselineY - frag.baselineY) <= tol;
    });
    if (matchingBucket) {
      matchingBucket.push(frag);
    } else {
      lineBuckets.push([frag]);
    }
  }

  // Sort visual lines strictly top-to-bottom
  lineBuckets.sort((a, b) => a[0].baselineY - b[0].baselineY);

  const spans: PdfNativeTextSpan[] = [];
  const outputLines: string[] = [];

  lineBuckets.forEach((bucket, lineIdx) => {
    const hasArabic = bucket.some(
      (f) => f.dir === 'rtl' || containsArabicScript(f.rawStr)
    );

    // Reading order: RTL lines read Right-to-Left (descending right edge), LTR lines read Left-to-Right (ascending x)
    const ordered = [...bucket].sort((a, b) =>
      hasArabic ? b.right - a.right : a.x - b.x
    );

    let lineStr = '';
    let minX = Infinity;
    let minY = Infinity;
    let maxRight = -Infinity;
    let maxBottom = -Infinity;
    let maxFontSize = 10;

    ordered.forEach((frag, idx) => {
      const normalizedPiece = normalizePdfTextRun(frag.rawStr);
      if (idx === 0) {
        lineStr = normalizedPiece;
      } else {
        const prev = ordered[idx - 1];
        // Horizontal gap between adjacent runs in reading direction
        const visualGap = hasArabic
          ? prev.x - frag.right
          : frag.x - prev.right;
        const spaceThreshold = Math.min(prev.fontSize, frag.fontSize) * 0.18;

        if (visualGap > spaceThreshold && !lineStr.endsWith(' ') && !normalizedPiece.startsWith(' ')) {
          lineStr += ' ';
        }
        lineStr += normalizedPiece;
      }

      minX = Math.min(minX, frag.x);
      minY = Math.min(minY, frag.y);
      maxRight = Math.max(maxRight, frag.right);
      maxBottom = Math.max(maxBottom, frag.y + frag.height);
      maxFontSize = Math.max(maxFontSize, frag.fontSize);
    });

    const cleanedLine = lineStr.replace(/[ \t]{2,}/g, ' ').trim();
    if (!cleanedLine) return;

    // Insert paragraph break when vertical distance from previous line is large
    if (outputLines.length > 0 && lineIdx > 0) {
      const prevBucket = lineBuckets[lineIdx - 1];
      const vDist = bucket[0].baselineY - prevBucket[0].baselineY;
      if (vDist > maxFontSize * 1.85) {
        outputLines.push('');
      }
    }
    outputLines.push(cleanedLine);

    spans.push({
      id: `span-${sourcePageIndex}-${lineIdx}`,
      str: cleanedLine,
      x: minX,
      y: minY,
      width: Math.max(12, maxRight - minX),
      height: Math.max(10, maxBottom - minY),
      fontSize: maxFontSize,
      fontName: ordered[0].fontName,
    });
  });

  const fullText = outputLines.join('\n').trim();
  return {
    spans,
    fullText,
    hasReliableDigitalText: isHighQualityDigitalText(fullText),
  };
}

export async function extractPageTextSpans(
  docId: string,
  sourcePdfId: string,
  bytes: Uint8Array,
  sourcePageIndex: number,
  extraRotation: number
): Promise<PdfNativeTextSpan[]> {
  const { spans } = await extractStructuredNativePageText(
    docId,
    sourcePdfId,
    bytes,
    sourcePageIndex,
    extraRotation
  );
  return spans;
}

/**
 * Generates a rich, genuine vector 3-page Interactive Studio Guide & Engineering Workbook PDF
 * using pdf-lib so users immediately experience real PDF text editing, highlighting, measurement,
 * handwriting, math equations, and lossless export out-of-the-box!
 */
export async function generateSampleStudioPdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('MR1 PDF Studio — Interactive Architecture & Study Workbook');
  pdfDoc.setAuthor('MR1 Studio');
  pdfDoc.setCreator('MR1 PDF Studio');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const W = 595.28; // A4 width in PDF points (210mm)
  const H = 841.89; // A4 height in PDF points (297mm)

  // --- PAGE 1: Executive Overview & Interactive Playground ---
  const p1 = pdfDoc.addPage([W, H]);
  // Dark header banner
  p1.drawRectangle({ x: 36, y: H - 122, width: W - 72, height: 86, color: rgb(0.08, 0.09, 0.12) });
  p1.drawRectangle({ x: 36, y: H - 125, width: 140, height: 3, color: rgb(0.23, 0.51, 0.96) });
  p1.drawText('MR1 PDF STUDIO', {
    x: 54,
    y: H - 72,
    size: 20,
    font: fontBold,
    color: rgb(0.98, 0.98, 0.99),
  });
  p1.drawText('Professional PDF Editing, Pressure Handwriting & Digital Study Workspace', {
    x: 54,
    y: H - 94,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.68, 0.72, 0.78),
  });
  p1.drawText('REV 2026.1  |  A4 CALIBRATED', {
    x: W - 195,
    y: H - 70,
    size: 8.5,
    font: fontMono,
    color: rgb(0.38, 0.65, 0.98),
  });

  // Section 1: Editable & Highlightable Native PDF Text
  p1.drawText('1. Native PDF Text Inspection, Markup & Direct Editing', {
    x: 42,
    y: H - 162,
    size: 13,
    font: fontBold,
    color: rgb(0.1, 0.12, 0.16),
  });

  const bodyLines = [
    'Welcome to MR1 PDF Studio. Every line on this page is genuine vector PDF typography.',
    'Select the Highlighter or Text Markup tool to highlight, underline, or strike through concepts.',
    'Activate "Edit PDF Text" in the toolbar and click any sentence here to modify it directly in place.',
    'Use the Search panel on the left sidebar to instantaneously locate terms across pages and notes.',
  ];
  bodyLines.forEach((line, i) => {
    p1.drawText(line, {
      x: 42,
      y: H - 186 - i * 18,
      size: 10.2,
      font: fontRegular,
      color: rgb(0.22, 0.25, 0.3),
    });
  });

  // Section 2: Calibrated Geometry & Measurement Reference Box
  p1.drawRectangle({
    x: 42,
    y: H - 392,
    width: W - 84,
    height: 118,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.84, 0.87, 0.91),
    borderWidth: 1,
  });
  p1.drawText('2. Calibrated Geometry & Architectural Dimension Scale (1:1)', {
    x: 56,
    y: H - 296,
    size: 11.5,
    font: fontBold,
    color: rgb(0.12, 0.15, 0.22),
  });
  p1.drawText('Use Shapes -> Dimension / Ruler tool between the two endpoints below to verify 100.0 mm accuracy:', {
    x: 56,
    y: H - 314,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.35, 0.39, 0.46),
  });

  // 100 mm = 283.465 PDF points!
  const barX = 80;
  const barLen = 283.465;
  const barY = H - 352;
  p1.drawLine({
    start: { x: barX, y: barY },
    end: { x: barX + barLen, y: barY },
    thickness: 2,
    color: rgb(0.15, 0.39, 0.92),
  });
  p1.drawLine({
    start: { x: barX, y: barY - 8 },
    end: { x: barX, y: barY + 8 },
    thickness: 2,
    color: rgb(0.15, 0.39, 0.92),
  });
  p1.drawLine({
    start: { x: barX + barLen, y: barY - 8 },
    end: { x: barX + barLen, y: barY + 8 },
    thickness: 2,
    color: rgb(0.15, 0.39, 0.92),
  });
  p1.drawText('0 mm', { x: barX - 10, y: barY - 22, size: 8.5, font: fontMono, color: rgb(0.25, 0.3, 0.38) });
  p1.drawText('100.0 mm (283.5 pt)', {
    x: barX + barLen - 40,
    y: barY - 22,
    size: 8.5,
    font: fontMono,
    color: rgb(0.15, 0.39, 0.92),
  });

  // Section 3: Handwriting, Calligraphy & Smart Shape Pad
  p1.drawText('3. Digital Ink, Stylus Pressure & Smart Shape Recognition Canvas', {
    x: 42,
    y: H - 424,
    size: 13,
    font: fontBold,
    color: rgb(0.1, 0.12, 0.16),
  });
  p1.drawText(
    'Sketch freely below with Realistic Pencil, Fountain Pen, Calligraphy Nib, or Neon Pen. Pause briefly at the end of a circle, triangle, or rectangle to snap to crisp geometry!',
    {
      x: 42,
      y: H - 442,
      size: 9.2,
      font: fontRegular,
      color: rgb(0.34, 0.38, 0.45),
      maxWidth: W - 84,
    }
  );

  p1.drawRectangle({
    x: 42,
    y: 72,
    width: W - 84,
    height: H - 532,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.82, 0.85, 0.9),
    borderWidth: 1,
  });

  // Subtle dot grid inside the sketch box
  for (let gx = 60; gx < W - 54; gx += 20) {
    for (let gy = 90; gy < H - 472; gy += 20) {
      p1.drawCircle({ x: gx, y: gy, size: 0.75, color: rgb(0.75, 0.79, 0.85) });
    }
  }

  p1.drawText('MR1 PDF Studio  •  Page 1 of 3', {
    x: 42,
    y: 38,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.5, 0.54, 0.6),
  });

  // --- PAGE 2: Scientific & Mathematical Study Worksheet ---
  const p2 = pdfDoc.addPage([W, H]);
  drawPaperBackgroundPdfLib(p2, W, H, 'grid', '#fbf8f1', true);

  p2.drawRectangle({ x: 36, y: H - 84, width: W - 72, height: 48, color: rgb(0.12, 0.16, 0.24) });
  p2.drawText('CALCULUS & VECTOR ANALYSIS — STUDY WORKSHEET', {
    x: 52,
    y: H - 64,
    size: 13,
    font: fontBold,
    color: rgb(0.98, 0.98, 1),
  });

  p2.drawText('Problem 2.1: Fundamental Gaussian Integral & Fourier Transform', {
    x: 44,
    y: H - 118,
    size: 12,
    font: fontBold,
    color: rgb(0.12, 0.14, 0.2),
  });
  p2.drawText(
    'Use the Math Equation (LaTeX) tool in the toolbar to place formatted derivations, or annotate steps by hand:',
    {
      x: 44,
      y: H - 136,
      size: 9.8,
      font: fontRegular,
      color: rgb(0.28, 0.32, 0.38),
    }
  );

  // Coordinate system diagram
  const originX = 155;
  const originY = H - 305;
  p2.drawLine({
    start: { x: 60, y: originY },
    end: { x: 280, y: originY },
    thickness: 1.4,
    color: rgb(0.2, 0.24, 0.32),
  });
  p2.drawLine({
    start: { x: originX, y: originY - 85 },
    end: { x: originX, y: originY + 115 },
    thickness: 1.4,
    color: rgb(0.2, 0.24, 0.32),
  });
  // Bell curve approximation segments
  let prevX = -90;
  for (let dx = -86; dx <= 90; dx += 4) {
    const yPrev = 85 * Math.exp(-(prevX * prevX) / 1800);
    const yCurr = 85 * Math.exp(-(dx * dx) / 1800);
    p2.drawLine({
      start: { x: originX + prevX, y: originY + yPrev },
      end: { x: originX + dx, y: originY + yCurr },
      thickness: 2,
      color: rgb(0.15, 0.39, 0.92),
    });
    prevX = dx;
  }
  p2.drawText('f(x) = exp(-x^2)', {
    x: originX + 26,
    y: originY + 72,
    size: 9.5,
    font: fontMono,
    color: rgb(0.15, 0.39, 0.92),
  });

  p2.drawText('Key Study Notes & Derivations:', {
    x: 315,
    y: H - 196,
    size: 11,
    font: fontBold,
    color: rgb(0.15, 0.18, 0.24),
  });
  p2.drawText('• Tag important steps using Color-Coded Study Tags.', {
    x: 315,
    y: H - 216,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.26, 0.3, 0.36),
  });
  p2.drawText('• Add Sticky Notes for exam review reminders.', {
    x: 315,
    y: H - 234,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.26, 0.3, 0.36),
  });
  p2.drawText('• Bookmark this page in the left sidebar.', {
    x: 315,
    y: H - 252,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.26, 0.3, 0.36),
  });

  p2.drawText('MR1 PDF Studio  •  Page 2 of 3', {
    x: 44,
    y: 38,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.45, 0.48, 0.54),
  });

  // --- PAGE 3: Cornell Structured Lecture Notes ---
  const p3 = pdfDoc.addPage([W, H]);
  drawPaperBackgroundPdfLib(p3, W, H, 'cornell', '#ffffff', true);

  p3.drawText('CORNELL LECTURE NOTES — TOPIC / CHAPTER:', {
    x: 32,
    y: H - 48,
    size: 11,
    font: fontBold,
    color: rgb(0.18, 0.22, 0.3),
  });
  p3.drawText('CUES & QUESTIONS', {
    x: 32,
    y: H - 92,
    size: 8.5,
    font: fontBold,
    color: rgb(0.38, 0.44, 0.54),
  });
  p3.drawText('LECTURE NOTES & DIAGRAMS', {
    x: 180,
    y: H - 92,
    size: 8.5,
    font: fontBold,
    color: rgb(0.38, 0.44, 0.54),
  });
  p3.drawText('SUMMARY & ACTION ITEMS', {
    x: 32,
    y: 108,
    size: 8.5,
    font: fontBold,
    color: rgb(0.38, 0.44, 0.54),
  });

  return pdfDoc.save();
}
