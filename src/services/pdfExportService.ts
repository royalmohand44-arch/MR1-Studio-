import { degrees, PDFDocument } from 'pdf-lib';
import { AnnotationItem, PageDescriptor, StudioDocument } from '../types/studio';
import {
  extractPageFormWidgets,
  renderFormWidgetsOnCanvas,
  writeFormValuesToPdfLib,
} from './acroFormService';
import { drawPaperBackgroundCanvas, drawPaperBackgroundPdfLib } from './paperRenderer';
import { getOrientedPageDimensions, renderPdfPageToCanvas } from './pdfEngine';
import { preloadAnnotationImage, renderAnnotationsLayer } from './shapeAndAnnotationRenderer';

export type ExportMode = 'standard' | 'flattened';

export function parsePageRangeInput(rangeStr: string, totalPages: number): number[] {
  const cleaned = rangeStr.trim();
  if (!cleaned) return [];
  const selected = new Set<number>();
  const parts = cleaned.split(',');

  for (const part of parts) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [startRaw, endRaw] = token.split('-');
      const start = parseInt(startRaw, 10);
      const end = parseInt(endRaw, 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        const lo = Math.max(1, Math.min(start, end));
        const hi = Math.min(totalPages, Math.max(start, end));
        for (let p = lo; p <= hi; p++) {
          selected.add(p - 1);
        }
      }
    } else {
      const single = parseInt(token, 10);
      if (!Number.isNaN(single) && single >= 1 && single <= totalPages) {
        selected.add(single - 1);
      }
    }
  }

  return Array.from(selected).sort((a, b) => a - b);
}

async function preloadPageImages(annotations: AnnotationItem[]): Promise<void> {
  const imagePromises: Promise<unknown>[] = [];
  for (const item of annotations) {
    if (item.type === 'image' && item.dataUrl) {
      imagePromises.push(preloadAnnotationImage(item.dataUrl).catch(() => {}));
    }
  }
  if (imagePromises.length > 0) {
    await Promise.all(imagePromises);
  }
}

function canvasToUint8Png(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode annotation layer'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/png',
      1.0
    );
  });
}

function rotateCanvasCounterClockwise(
  srcCanvas: HTMLCanvasElement,
  cwDegrees: number
): HTMLCanvasElement {
  const rot = ((cwDegrees % 360) + 360) % 360;
  if (rot === 0) return srcCanvas;

  const out = document.createElement('canvas');
  if (rot === 90 || rot === 270) {
    out.width = srcCanvas.height;
    out.height = srcCanvas.width;
  } else {
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
  }

  const ctx = out.getContext('2d');
  if (!ctx) return srcCanvas;

  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((-rot * Math.PI) / 180);
  ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
  return out;
}

function getPdfBytesForPage(doc: StudioDocument, page: PageDescriptor): Uint8Array | null {
  if (page.sourcePdfId === 'primary') {
    return doc.originalPdfBytes;
  }
  return doc.importedPdfs[page.sourcePdfId] ?? null;
}

/**
 * Renders a complete composite canvas (PDF page + paper template + annotations) for a single page.
 * Used for Flattened PDF export, Print output, and Thumbnail snapshots.
 */
export async function renderCompositePageCanvas(
  doc: StudioDocument,
  page: PageDescriptor,
  renderScale = 2.0
): Promise<HTMLCanvasElement> {
  const { width: orientedW, height: orientedH } = getOrientedPageDimensions(page);
  const annotations = doc.annotationsByPage[page.id] ?? [];
  await preloadPageImages(annotations);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(1, Math.round(orientedW * renderScale));
  outCanvas.height = Math.max(1, Math.round(orientedH * renderScale));
  outCanvas.setAttribute('dir', 'ltr');
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return outCanvas;
  ctx.direction = 'ltr';

  if (page.sourceType === 'pdf') {
    const srcBytes = getPdfBytesForPage(doc, page);
    if (srcBytes) {
      const pdfCanvas = document.createElement('canvas');
      await renderPdfPageToCanvas(
        doc.id,
        page.sourcePdfId,
        srcBytes,
        page.sourcePageIndex,
        page.rotation,
        renderScale,
        pdfCanvas,
        1
      );
      ctx.drawImage(pdfCanvas, 0, 0, outCanvas.width, outCanvas.height);

      if (doc.formValues && Object.keys(doc.formValues).length > 0) {
        try {
          const widgets = await extractPageFormWidgets(
            doc.id,
            page.sourcePdfId,
            srcBytes,
            page.sourcePageIndex,
            page.rotation
          );
          renderFormWidgetsOnCanvas(ctx, widgets, doc.formValues, renderScale);
        } catch {
          // ignore
        }
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    }
    if (page.paperStyle !== 'none') {
      drawPaperBackgroundCanvas(
        ctx,
        orientedW,
        orientedH,
        renderScale,
        page.paperStyle,
        page.paperColor,
        false
      );
    }
  } else {
    drawPaperBackgroundCanvas(
      ctx,
      orientedW,
      orientedH,
      renderScale,
      page.paperStyle === 'none' ? 'blank' : page.paperStyle,
      page.paperColor || '#ffffff',
      true
    );
  }

  if (annotations.length > 0) {
    renderAnnotationsLayer(ctx, annotations, renderScale, true);
  }

  return outCanvas;
}

/**
 * Exports a StudioDocument (or subset of pages) to a real PDF binary Uint8Array.
 */
export async function exportStudioPdf(
  doc: StudioDocument,
  options: {
    mode: ExportMode;
    pageIndices: number[];
    onProgress?: (current: number, total: number) => void;
  }
): Promise<Uint8Array> {
  const indices =
    options.pageIndices.length > 0
      ? options.pageIndices
      : doc.pages.map((_, idx) => idx);

  const outPdf = await PDFDocument.create();
  outPdf.setTitle(doc.name);
  outPdf.setProducer('MR1 PDF Studio');
  outPdf.setCreator('MR1 PDF Studio');

  // Cache loaded source PDFDocuments & Unicode form fields for standard vector-preserving mode
  const loadedSourceDocs = new Map<string, { pdfDoc: PDFDocument; unicodeFields: Set<string> }>();

  const loadSrcPdfDoc = async (
    sourceId: string,
    bytes: Uint8Array
  ): Promise<{ pdfDoc: PDFDocument; unicodeFields: Set<string> }> => {
    const cached = loadedSourceDocs.get(sourceId);
    if (cached) return cached;
    const loaded = await PDFDocument.load(bytes.slice(), { ignoreEncryption: true });
    const unicodeFields = writeFormValuesToPdfLib(loaded, doc.formValues ?? {}, false);
    const entry = { pdfDoc: loaded, unicodeFields };
    loadedSourceDocs.set(sourceId, entry);
    return entry;
  };

  for (let i = 0; i < indices.length; i++) {
    const pageIdx = indices[i];
    const page = doc.pages[pageIdx];
    if (!page) continue;

    options.onProgress?.(i + 1, indices.length);

    if (options.mode === 'flattened') {
      const { width: orientedW, height: orientedH } = getOrientedPageDimensions(page);
      const compositeCanvas = await renderCompositePageCanvas(doc, page, 2.25);
      const pngBytes = await canvasToUint8Png(compositeCanvas);
      const embeddedImg = await outPdf.embedPng(pngBytes);
      const pdfPage = outPdf.addPage([orientedW, orientedH]);
      pdfPage.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: orientedW,
        height: orientedH,
      });
      continue;
    }

    // STANDARD VECTOR-PRESERVING MODE
    const { width: orientedW, height: orientedH } = getOrientedPageDimensions(page);
    const annotations = doc.annotationsByPage[page.id] ?? [];
    await preloadPageImages(annotations);

    if (page.sourceType === 'pdf') {
      const srcBytes = getPdfBytesForPage(doc, page);
      if (srcBytes) {
        const { pdfDoc: srcDoc, unicodeFields } = await loadSrcPdfDoc(page.sourcePdfId, srcBytes);
        const [copiedPage] = await outPdf.copyPages(srcDoc, [page.sourcePageIndex]);
        const intrinsicAngle = copiedPage.getRotation().angle || 0;
        const totalAngle = ((intrinsicAngle + page.rotation) % 360 + 360) % 360;
        copiedPage.setRotation(degrees(totalAngle));
        outPdf.addPage(copiedPage);

        const pageWidgets =
          unicodeFields.size > 0
            ? await extractPageFormWidgets(
                doc.id,
                page.sourcePdfId,
                srcBytes,
                page.sourcePageIndex,
                page.rotation
              ).catch(() => [])
            : [];

        // Draw optional study paper ruling + Unicode form values + annotations overlay if present
        if (annotations.length > 0 || page.paperStyle !== 'none' || pageWidgets.length > 0) {
          const exportScale = 2.4;
          const overlayCanvas = document.createElement('canvas');
          overlayCanvas.width = Math.max(1, Math.round(orientedW * exportScale));
          overlayCanvas.height = Math.max(1, Math.round(orientedH * exportScale));
          const octx = overlayCanvas.getContext('2d');

          if (octx) {
            if (page.paperStyle !== 'none') {
              drawPaperBackgroundCanvas(
                octx,
                orientedW,
                orientedH,
                exportScale,
                page.paperStyle,
                page.paperColor,
                false
              );
            }
            if (pageWidgets.length > 0 && doc.formValues) {
              renderFormWidgetsOnCanvas(
                octx,
                pageWidgets,
                doc.formValues,
                exportScale,
                unicodeFields
              );
            }
            if (annotations.length > 0) {
              renderAnnotationsLayer(octx, annotations, exportScale, true);
            }

            // Counter-rotate overlay into copiedPage's unrotated MediaBox space so alignment is exact at any rotation
            const alignedCanvas = rotateCanvasCounterClockwise(overlayCanvas, totalAngle);
            const pngBytes = await canvasToUint8Png(alignedCanvas);
            const embeddedOverlay = await outPdf.embedPng(pngBytes);
            const mediaBox = copiedPage.getMediaBox();
            copiedPage.drawImage(embeddedOverlay, {
              x: mediaBox.x,
              y: mediaBox.y,
              width: mediaBox.width,
              height: mediaBox.height,
            });
          }
        }
        continue;
      }
    }

    // Blank / Digital Notebook Page: draw crisp vector paper background + high-res annotations!
    const blankPdfPage = outPdf.addPage([orientedW, orientedH]);
    drawPaperBackgroundPdfLib(
      blankPdfPage,
      orientedW,
      orientedH,
      page.paperStyle === 'none' ? 'blank' : page.paperStyle,
      page.paperColor || '#ffffff',
      true
    );

    if (annotations.length > 0) {
      const exportScale = 2.4;
      const overlayCanvas = document.createElement('canvas');
      overlayCanvas.width = Math.max(1, Math.round(orientedW * exportScale));
      overlayCanvas.height = Math.max(1, Math.round(orientedH * exportScale));
      const octx = overlayCanvas.getContext('2d');
      if (octx) {
        renderAnnotationsLayer(octx, annotations, exportScale, true);
        const pngBytes = await canvasToUint8Png(overlayCanvas);
        const embeddedOverlay = await outPdf.embedPng(pngBytes);
        blankPdfPage.drawImage(embeddedOverlay, {
          x: 0,
          y: 0,
          width: orientedW,
          height: orientedH,
        });
      }
    }
  }

  return outPdf.save();
}

interface MR1AndroidNativeBridge {
  saveBase64File?: (base64Data: string, fileName: string, mimeType: string) => void;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const bridge = (window as unknown as { MR1AndroidBridge?: MR1AndroidNativeBridge })
    .MR1AndroidBridge;

  if (bridge && typeof bridge.saveBase64File === 'function') {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      const b64 = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
      bridge.saveBase64File?.(b64, filename, blob.type || 'application/octet-stream');
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function printStudioDocument(doc: StudioDocument): Promise<void> {
  let container = document.getElementById('mr1-print-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'mr1-print-container';
    document.body.appendChild(container);
  }
  container.innerHTML = '';

  for (const page of doc.pages) {
    const canvas = await renderCompositePageCanvas(doc, page, 1.8);
    const dataUrl = canvas.toDataURL('image/png');
    const img = document.createElement('img');
    img.src = dataUrl;
    img.style.width = '100%';
    img.style.maxWidth = '100%';
    img.style.pageBreakAfter = 'always';
    img.style.display = 'block';
    container.appendChild(img);
  }

  await new Promise((r) => setTimeout(r, 180));
  window.print();
  setTimeout(() => {
    if (container) container.innerHTML = '';
  }, 1500);
}
