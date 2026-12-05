import { createWorker, OEM, PSM } from 'tesseract.js';
import { PageDescriptor, PdfNativeTextSpan, StudioDocument } from '../types/studio';
import { cleanExtractedPageText } from './arabicTextUtils';
import {
  extractStructuredNativePageText,
  getOrientedPageDimensions,
  renderPdfPageToCanvas,
} from './pdfEngine';
import { preloadAnnotationImage, renderAnnotationsLayer } from './shapeAndAnnotationRenderer';

export type OcrLanguageCode = 'ara' | 'eng' | 'ara+eng';
export type OcrExtractionMode = 'smart' | 'force-ocr';

export interface OcrPageResult {
  pageId: string;
  pageIndex: number;
  text: string;
  spans: PdfNativeTextSpan[];
  engineUsed: 'native-digital' | 'neural-ocr';
}

function getSourceBytesForPage(doc: StudioDocument, page: PageDescriptor): Uint8Array | null {
  if (page.sourcePdfId === 'primary') return doc.originalPdfBytes;
  return doc.importedPdfs[page.sourcePdfId] ?? null;
}

/**
 * Renders a clean 300-DPI grayscale, contrast-normalized, edge-sharpened canvas with a quiet
 * white margin specifically engineered for high-accuracy Arabic & English LSTM OCR.
 */
function preprocessCanvasForOcr(srcCanvas: HTMLCanvasElement, marginPx: number): HTMLCanvasElement {
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return srcCanvas;

  const srcImg = srcCtx.getImageData(0, 0, srcW, srcH);
  const sData = srcImg.data;
  const pixelCount = srcW * srcH;

  // Step 1: Perceptual Luminance + 256-bin Histogram for Adaptive Paper/Ink Normalization
  const lum = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < sData.length; i += 4, p++) {
    const a = sData[i + 3];
    const v =
      a < 16
        ? 255
        : Math.round(0.299 * sData[i] + 0.587 * sData[i + 1] + 0.114 * sData[i + 2]);
    lum[p] = v;
    hist[v]++;
  }

  // Find 1.5% ink black-point and 92% paper white-point so gray scan backgrounds become pure white
  const lowTarget = Math.floor(pixelCount * 0.015);
  const highTarget = Math.floor(pixelCount * 0.92);
  let cumulative = 0;
  let blackPoint = 25;
  let whitePoint = 235;

  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= lowTarget) {
      blackPoint = Math.min(95, v);
      break;
    }
  }
  cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= highTarget) {
      whitePoint = Math.max(blackPoint + 50, v);
      break;
    }
  }

  const range = Math.max(40, whitePoint - blackPoint);
  const stretched = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const norm = ((lum[p] - blackPoint) * 255) / range;
    // Slight gamma boost toward pure white for background paper cleanliness while keeping anti-aliased Arabic dots
    const clamped = norm <= 0 ? 0 : norm >= 244 ? 255 : Math.round(norm);
    stretched[p] = clamped;
  }

  // Step 2: Gentle 3x3 Unsharp Mask to crisp up Arabic dots (ن ب ت ث ي) & fine ligatures
  const sharpened = new Uint8Array(pixelCount);
  sharpened.set(stretched);

  for (let y = 1; y < srcH - 1; y++) {
    const rowOff = y * srcW;
    for (let x = 1; x < srcW - 1; x++) {
      const idx = rowOff + x;
      const center = stretched[idx];
      if (center === 255) continue;
      const blur =
        (stretched[idx - srcW] +
          stretched[idx + srcW] +
          stretched[idx - 1] +
          stretched[idx + 1]) *
        0.25;
      const val = Math.round(center + (center - blur) * 0.58);
      sharpened[idx] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }

  // Step 3: Write into clean padded output canvas (quiet white border boosts LSTM line accuracy)
  const outW = srcW + marginPx * 2;
  const outH = srcH + marginPx * 2;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  outCanvas.setAttribute('dir', 'ltr');

  const outCtx = outCanvas.getContext('2d')!;
  outCtx.direction = 'ltr';
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outW, outH);

  const outImg = outCtx.createImageData(srcW, srcH);
  const oData = outImg.data;
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    const v = sharpened[p];
    oData[i] = v;
    oData[i + 1] = v;
    oData[i + 2] = v;
    oData[i + 3] = 255;
  }
  outCtx.putImageData(outImg, marginPx, marginPx);

  return outCanvas;
}

async function renderCleanPageForOcr(
  doc: StudioDocument,
  page: PageDescriptor,
  ocrScale: number
): Promise<HTMLCanvasElement> {
  const { width: orientedW, height: orientedH } = getOrientedPageDimensions(page);

  if (page.sourceType === 'pdf') {
    const srcBytes = getSourceBytesForPage(doc, page);
    if (srcBytes) {
      const pdfCanvas = document.createElement('canvas');
      pdfCanvas.setAttribute('dir', 'ltr');
      await renderPdfPageToCanvas(
        doc.id,
        page.sourcePdfId,
        srcBytes,
        page.sourcePageIndex,
        page.rotation,
        ocrScale,
        pdfCanvas,
        1
      );
      return pdfCanvas;
    }
  }

  // Blank notebook page (e.g. contains imported scanned photo/image annotations)
  const blankCanvas = document.createElement('canvas');
  blankCanvas.width = Math.max(1, Math.round(orientedW * ocrScale));
  blankCanvas.height = Math.max(1, Math.round(orientedH * ocrScale));
  blankCanvas.setAttribute('dir', 'ltr');
  const ctx = blankCanvas.getContext('2d')!;
  ctx.direction = 'ltr';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, blankCanvas.width, blankCanvas.height);

  // Render only image/text annotations (skip highlighters/ink strokes that could obscure photographed text)
  const anns = (doc.annotationsByPage[page.id] ?? []).filter(
    (a) => a.type === 'image' || a.type === 'text'
  );
  for (const a of anns) {
    if (a.type === 'image') {
      try {
        await preloadAnnotationImage(a.dataUrl);
      } catch {
        // ignore
      }
    }
  }
  if (anns.length > 0) {
    renderAnnotationsLayer(ctx, anns, ocrScale, true);
  }
  return blankCanvas;
}

export async function runOcrOnPages(
  doc: StudioDocument,
  pageIndices: number[],
  lang: OcrLanguageCode,
  onProgress?: (info: {
    pageNumber: number;
    totalPages: number;
    status: string;
    progress: number;
  }) => void,
  mode: OcrExtractionMode = 'smart'
): Promise<OcrPageResult[]> {
  // ~240–300 DPI optimal scale for Arabic & English LSTM recognition
  const ocrScale = 3.25;
  const marginPx = 28;
  const totalPages = pageIndices.length;
  const results: OcrPageResult[] = [];

  // Track which pages actually require Neural Image OCR vs Lossless Digital PDF Extraction
  const pagesNeedingNeuralOcr: { loopIndex: number; pageIdx: number; page: PageDescriptor }[] = [];

  for (let i = 0; i < pageIndices.length; i++) {
    const pageIdx = pageIndices[i];
    const page = doc.pages[pageIdx];
    if (!page) continue;

    if (mode === 'smart' && page.sourceType === 'pdf') {
      const srcBytes = getSourceBytesForPage(doc, page);
      if (srcBytes) {
        onProgress?.({
          pageNumber: i + 1,
          totalPages,
          status: 'extracting lossless digital text',
          progress: 0.35,
        });

        try {
          const digital = await extractStructuredNativePageText(
            doc.id,
            page.sourcePdfId,
            srcBytes,
            page.sourcePageIndex,
            page.rotation
          );

          if (digital.hasReliableDigitalText && digital.fullText.length > 0) {
            results.push({
              pageId: page.id,
              pageIndex: pageIdx,
              text: cleanExtractedPageText(digital.fullText, lang),
              spans: digital.spans,
              engineUsed: 'native-digital',
            });
            onProgress?.({
              pageNumber: i + 1,
              totalPages,
              status: 'digital text extracted (100% exact)',
              progress: 1,
            });
            continue;
          }
        } catch {
          // Fall through to Neural OCR if PDF text stream cannot be parsed
        }
      }
    }

    pagesNeedingNeuralOcr.push({ loopIndex: i, pageIdx, page });
  }

  // Run Full-Precision Neural LSTM OCR on any scanned/image pages!
  if (pagesNeedingNeuralOcr.length > 0) {
    let activePageDisplayNum = pagesNeedingNeuralOcr[0].loopIndex + 1;
    const langsArray = lang === 'ara+eng' ? ['ara', 'eng'] : [lang];

    // Use standard full-precision 4.0.0 traineddata (instead of quantized fast models) for top Arabic accuracy
    const worker = await createWorker(langsArray, OEM.LSTM_ONLY, {
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
      logger: (msg) => {
        onProgress?.({
          pageNumber: activePageDisplayNum,
          totalPages,
          status: msg.status || 'recognizing',
          progress: typeof msg.progress === 'number' ? msg.progress : 0,
        });
      },
    });

    try {
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: '1',
      });

      for (const entry of pagesNeedingNeuralOcr) {
        activePageDisplayNum = entry.loopIndex + 1;
        const { pageIdx, page } = entry;

        onProgress?.({
          pageNumber: activePageDisplayNum,
          totalPages,
          status: 'enhancing scan & sharpening ink (300 DPI)',
          progress: 0.08,
        });

        const rawPageCanvas = await renderCleanPageForOcr(doc, page, ocrScale);
        const preprocessedCanvas = preprocessCanvasForOcr(rawPageCanvas, marginPx);

        const { data } = await worker.recognize(preprocessedCanvas, {}, { blocks: true });

        const spans: PdfNativeTextSpan[] = [];
        const confidentLines: string[] = [];
        let spanCounter = 0;

        if (data.blocks) {
          for (const block of data.blocks) {
            const paraTexts: string[] = [];
            for (const para of block.paragraphs || []) {
              const pLines: string[] = [];
              for (const line of para.lines || []) {
                const rawLine = (line.text || '').trim();
                if (!rawLine) continue;
                // Filter out low-confidence scanner border speckle
                if (typeof line.confidence === 'number' && line.confidence < 28 && rawLine.length <= 2) {
                  continue;
                }

                const cleanedLine = cleanExtractedPageText(rawLine, lang);
                if (!cleanedLine) continue;

                pLines.push(cleanedLine);

                // Subtract white marginPx before scaling back to 72-DPI page coordinates
                const { x0, y0, x1, y1 } = line.bbox;
                const x = Math.max(0, (x0 - marginPx) / ocrScale);
                const y = Math.max(0, (y0 - marginPx) / ocrScale);
                const width = Math.max(12, (x1 - x0) / ocrScale);
                const height = Math.max(10, (y1 - y0) / ocrScale);

                spans.push({
                  id: `ocr-${page.id}-${spanCounter++}`,
                  str: cleanedLine,
                  x,
                  y,
                  width,
                  height,
                  fontSize: Math.max(9, Math.round(height * 0.82)),
                  fontName: 'ocr-detected',
                });
              }
              if (pLines.length > 0) {
                paraTexts.push(pLines.join('\n'));
              }
            }
            if (paraTexts.length > 0) {
              confidentLines.push(paraTexts.join('\n\n'));
            }
          }
        }

        const rawCombined =
          confidentLines.length > 0 ? confidentLines.join('\n\n') : data.text || '';

        results.push({
          pageId: page.id,
          pageIndex: pageIdx,
          text: cleanExtractedPageText(rawCombined, lang),
          spans,
          engineUsed: 'neural-ocr',
        });
      }
    } finally {
      await worker.terminate();
    }
  }

  // Sort results back into ascending pageIndex order
  results.sort((a, b) => a.pageIndex - b.pageIndex);
  return results;
}
