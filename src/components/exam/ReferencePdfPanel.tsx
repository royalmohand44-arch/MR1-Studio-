import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  ImagePlus,
  PlusCircle,
  X,
} from 'lucide-react';
import { Language, PageDescriptor, StudioDocument } from '../../types/studio';
import {
  extractStructuredNativePageText,
  parsePdfToPageDescriptors,
  renderPdfPageToCanvas,
} from '../../services/pdfEngine';

interface ReferencePdfPanelProps {
  isOpen: boolean;
  language: Language;
  openStudioDocuments: StudioDocument[];
  onClose: () => void;
  onCreateQuestionFromReference: (opts: { text?: string; imageDataUrl?: string }) => void;
}

export const ReferencePdfPanel: React.FC<ReferencePdfPanelProps> = ({
  isOpen,
  language,
  openStudioDocuments,
  onClose,
  onCreateQuestionFromReference,
}) => {
  const isAr = language === 'ar';
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [pdfName, setPdfName] = useState<string>('');
  const [pdfId, setPdfId] = useState<string>('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<PageDescriptor[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [extractedText, setExtractedText] = useState('');

  // Auto-load the first available PDF from open Studio tabs if none loaded yet
  useEffect(() => {
    if (!isOpen || pdfBytes) return;
    const candidate = openStudioDocuments.find((d) => d.originalPdfBytes);
    if (candidate && candidate.originalPdfBytes) {
      setPdfName(candidate.name);
      setPdfId(candidate.id);
      setPdfBytes(candidate.originalPdfBytes);
      setPages(candidate.pages.filter((p) => p.sourceType === 'pdf'));
      setPageIdx(0);
    }
  }, [isOpen, pdfBytes, openStudioDocuments]);

  // Render current reference page onto canvas + extract page text
  useEffect(() => {
    if (!isOpen || !pdfBytes || !pages[pageIdx] || !canvasRef.current) return;
    let cancelled = false;
    const targetPage = pages[pageIdx];

    (async () => {
      try {
        if (!canvasRef.current) return;
        await renderPdfPageToCanvas(
          `${pdfId}-ref`,
          targetPage.sourcePdfId || 'primary',
          pdfBytes,
          targetPage.sourcePageIndex,
          targetPage.rotation || 0,
          1.15,
          canvasRef.current,
          1.5
        );
        const { fullText } = await extractStructuredNativePageText(
          `${pdfId}-ref`,
          targetPage.sourcePdfId || 'primary',
          pdfBytes,
          targetPage.sourcePageIndex,
          targetPage.rotation || 0
        );
        if (!cancelled) {
          setExtractedText(fullText);
        }
      } catch (err) {
        console.warn('Reference PDF render warning:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, pdfBytes, pdfId, pages, pageIdx]);

  if (!isOpen) return null;

  const handleUploadReferencePdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const id = `ref-${crypto.randomUUID()}`;
    const parsedPages = await parsePdfToPageDescriptors(id, 'primary', buf);
    setPdfName(file.name);
    setPdfId(id);
    setPdfBytes(buf);
    setPages(parsedPages);
    setPageIdx(0);
    e.target.value = '';
  };

  const handleSelectStudioDoc = (docId: string) => {
    const found = openStudioDocuments.find((d) => d.id === docId);
    if (!found || !found.originalPdfBytes) return;
    setPdfName(found.name);
    setPdfId(found.id);
    setPdfBytes(found.originalPdfBytes);
    setPages(found.pages.filter((p) => p.sourceType === 'pdf'));
    setPageIdx(0);
  };

  const handleSnapshotToQuestion = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    onCreateQuestionFromReference({ imageDataUrl: dataUrl });
  };

  return (
    <aside
      dir={isAr ? 'rtl' : 'ltr'}
      className="w-full sm:w-80 lg:w-96 shrink-0 border-s border-studio-200 dark:border-studio-800 bg-white dark:bg-studio-900 flex flex-col h-full z-20"
    >
      <div className="p-3 border-b border-studio-200 dark:border-studio-800 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold">
            {isAr ? 'ملف PDF مرجعي (الكتاب المدرسي / المذكرة)' : 'Reference PDF Document'}
          </h3>
          <p className="text-[10.5px] text-studio-500 truncate max-w-[210px]">
            {pdfName || (isAr ? 'افتح كتاباً لاستخراج الأسئلة والرسوم' : 'Import a PDF reference')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Source Selector + Upload */}
      <div className="p-2.5 border-b border-studio-200 dark:border-studio-800 flex items-center gap-2">
        {openStudioDocuments.some((d) => d.originalPdfBytes) && (
          <select
            value={pdfId}
            onChange={(e) => handleSelectStudioDoc(e.target.value)}
            className="flex-1 rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1.5 text-[11px]"
          >
            {openStudioDocuments
              .filter((d) => d.originalPdfBytes)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
        >
          <FileUp className="w-3.5 h-3.5" />
          <span>{isAr ? 'استيراد PDF' : 'Import PDF'}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          onChange={handleUploadReferencePdf}
          className="hidden"
        />
      </div>

      {/* Rendered Reference Page + Controls */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {pdfBytes && pages.length > 0 ? (
          <>
            <div className="flex items-center justify-between bg-studio-100 dark:bg-studio-800 rounded-lg px-2 py-1 text-xs">
              <button
                type="button"
                disabled={pageIdx <= 0}
                onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                className="p-1 disabled:opacity-40"
              >
                {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
              <span className="font-semibold text-[11px]">
                {isAr
                  ? `صفحة ${pageIdx + 1} من ${pages.length}`
                  : `Page ${pageIdx + 1} / ${pages.length}`}
              </span>
              <button
                type="button"
                disabled={pageIdx >= pages.length - 1}
                onClick={() => setPageIdx((p) => Math.min(pages.length - 1, p + 1))}
                className="p-1 disabled:opacity-40"
              >
                {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-studio-200 dark:border-studio-700 bg-white flex justify-center">
              <canvas ref={canvasRef} dir="ltr" className="max-w-full h-auto" />
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={handleSnapshotToQuestion}
                className="w-full py-2 px-3 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إدراج الصفحة كرسم توضيحي في سؤال' : 'Insert Page Snapshot into Question'}</span>
              </button>

              {extractedText.trim() && (
                <div className="p-2.5 rounded-xl bg-studio-50 dark:bg-studio-800/70 border border-studio-200 dark:border-studio-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-studio-500">
                      {isAr ? 'النص المستخرج من الصفحة:' : 'Extracted Page Text:'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onCreateQuestionFromReference({ text: extractedText.slice(0, 400) })
                      }
                      className="text-[11px] text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1"
                    >
                      <PlusCircle className="w-3 h-3" />
                      <span>{isAr ? 'تحويل لسؤال' : 'Use in Question'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] max-h-32 overflow-y-auto leading-relaxed select-text text-studio-700 dark:text-studio-200">
                    {extractedText}
                  </p>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="text-center py-12 space-y-3 text-xs text-studio-500">
            <p>
              {isAr
                ? 'استورد كتاب المادة أو مذكرة PDF لتصفحها جنباً إلى جنب مع ورقة الامتحان واستخراج الأسئلة والرسوم.'
                : 'Import any reference PDF textbook to view side-by-side while designing your exam.'}
            </p>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold"
            >
              {isAr ? 'اختيار ملف PDF مرجعي' : 'Choose Reference PDF'}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
