import { createWorker } from 'tesseract.js';
import { PageDescriptor, PdfNativeTextSpan, StudioDocument } from '../types/studio';
import { renderCompositePageCanvas } from './pdfExportService';

export type OcrLanguageCode = 'ara+eng' | 'ara' | 'eng';

export interface OcrPageResult {
  pageId: string;
  pageIndex: number;
  text: string;
  spans: PdfNativeTextSpan[];
}

export async function runOcrOnPages(
  doc: StudioDocument,
  pageIndices: number[],
  lang: OcrLanguageCode,
  onProgress?: (info: { pageNumber: number; totalPages: number; status: string; progress: number }) => void
): Promise<OcrPageResult[]> {
  const renderScale = 2.0;
  let currentPageNum = 1;
  const totalPages = pageIndices.length;

  const langsArray = lang === 'ara+eng' ? ['ara', 'eng'] : [lang];
  const worker = await createWorker(langsArray, 1, {
    logger: (msg) => {
      onProgress?.({
        pageNumber: currentPageNum,
        totalPages,
        status: msg.status || 'recognizing',
        progress: typeof msg.progress === 'number' ? msg.progress : 0,
      });
    },
  });

  const results: OcrPageResult[] = [];

  try {
    for (let i = 0; i < pageIndices.length; i++) {
      currentPageNum = i + 1;
      const pageIdx = pageIndices[i];
      const page: PageDescriptor | undefined = doc.pages[pageIdx];
      if (!page) continue;

      onProgress?.({
        pageNumber: currentPageNum,
        totalPages,
        status: 'rendering page',
        progress: 0.05,
      });

      const canvas = await renderCompositePageCanvas(doc, page, renderScale);
      const { data } = await worker.recognize(canvas, {}, { blocks: true });

      const spans: PdfNativeTextSpan[] = [];
      let spanCounter = 0;

      if (data.blocks) {
        for (const block of data.blocks) {
          for (const para of block.paragraphs || []) {
            for (const line of para.lines || []) {
              const cleaned = (line.text || '').trim();
              if (!cleaned) continue;
              const { x0, y0, x1, y1 } = line.bbox;
              const x = x0 / renderScale;
              const y = y0 / renderScale;
              const width = Math.max(12, (x1 - x0) / renderScale);
              const height = Math.max(10, (y1 - y0) / renderScale);
              spans.push({
                id: `ocr-${page.id}-${spanCounter++}`,
                str: cleaned,
                x,
                y,
                width,
                height,
                fontSize: Math.max(9, Math.round(height * 0.82)),
                fontName: 'ocr-detected',
              });
            }
          }
        }
      }

      results.push({
        pageId: page.id,
        pageIndex: pageIdx,
        text: (data.text || '').trim(),
        spans,
      });
    }
  } finally {
    await worker.terminate();
  }

  return results;
}
