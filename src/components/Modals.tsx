import React, { useMemo, useState } from 'react';
import katex from 'katex';
import {
  BookPlus,
  Check,
  Download,
  FileArchive,
  FileCheck2,
  FileDown,
  FolderOpen,
  Layers,
  Loader2,
  Sigma,
  X,
} from 'lucide-react';
import {
  Language,
  MathAnnotation,
  NotebookPaperStyle,
  StudioDocument,
} from '../types/studio';
import { t, TranslationKey } from '../i18n/translations';
import { INK_COLOR_PALETTE, MATH_PRESETS, PAPER_TINTS } from '../constants/defaults';
import { ExportMode, parsePageRangeInput } from '../services/pdfExportService';

// --- 1. NEW DIGITAL NOTEBOOK MODAL ---

export const NewNotebookModal: React.FC<{
  isOpen: boolean;
  language: Language;
  onClose: () => void;
  onCreate: (opts: {
    name: string;
    paperStyle: NotebookPaperStyle;
    paperColor: string;
    landscape: boolean;
    pageCount: number;
  }) => void;
}> = ({ isOpen, language, onClose, onCreate }) => {
  const [name, setName] = useState(
    language === 'ar' ? 'دفتر محاضرات رقمي' : 'Engineering & Study Notebook'
  );
  const [paperStyle, setPaperStyle] = useState<NotebookPaperStyle>('ruled');
  const [paperColor, setPaperColor] = useState('#fbf8f1');
  const [landscape, setLandscape] = useState(false);
  const [pageCount, setPageCount] = useState(5);

  if (!isOpen) return null;

  const templates: { id: NotebookPaperStyle; label: TranslationKey }[] = [
    { id: 'ruled', label: 'paper_ruled' },
    { id: 'grid', label: 'paper_grid' },
    { id: 'dotted', label: 'paper_dotted' },
    { id: 'cornell', label: 'paper_cornell' },
    { id: 'wide-ruled', label: 'paper_wide' },
    { id: 'blank', label: 'paper_blank' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <BookPlus className="w-5 h-5 text-blue-500" />
            <h2 className="text-sm font-semibold">{t(language, 'notebookTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-studio-500 mb-1">
              {t(language, 'notebookName')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-studio-500 mb-1.5">
              {t(language, 'paperTemplate')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setPaperStyle(tpl.id)}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-center transition-all ${
                    paperStyle === tpl.id
                      ? 'border-blue-600 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                      : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                  }`}
                >
                  {t(language, tpl.label)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-studio-500 mb-1.5">
              {t(language, 'paperTint')}
            </label>
            <div className="flex items-center gap-2.5">
              {PAPER_TINTS.map((tint) => (
                <button
                  key={tint.id}
                  type="button"
                  title={tint.label}
                  onClick={() => setPaperColor(tint.hex)}
                  style={{ backgroundColor: tint.hex }}
                  className={`w-8 h-8 rounded-xl border border-black/20 flex items-center justify-center transition-transform hover:scale-105 ${
                    paperColor === tint.hex ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-studio-900' : ''
                  }`}
                >
                  {paperColor === tint.hex && (
                    <Check
                      className={`w-4 h-4 ${
                        tint.id === 'slate' || tint.id === 'blueprint'
                          ? 'text-white'
                          : 'text-slate-900'
                      }`}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-studio-500 mb-1">
                {t(language, 'orientation')}
              </label>
              <div className="grid grid-cols-2 gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setLandscape(false)}
                  className={`py-1 rounded-lg text-xs font-medium ${
                    !landscape ? 'bg-white dark:bg-studio-700 shadow-2xs' : 'text-studio-500'
                  }`}
                >
                  {t(language, 'portrait')}
                </button>
                <button
                  type="button"
                  onClick={() => setLandscape(true)}
                  className={`py-1 rounded-lg text-xs font-medium ${
                    landscape ? 'bg-white dark:bg-studio-700 shadow-2xs' : 'text-studio-500'
                  }`}
                >
                  {t(language, 'landscape')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-studio-500 mb-1">
                {t(language, 'initialPages')}: {pageCount}
              </label>
              <input
                type="range"
                min={1}
                max={30}
                value={pageCount}
                onChange={(e) => setPageCount(parseInt(e.target.value, 10))}
                className="w-full accent-blue-600 mt-2"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-studio-200 dark:border-studio-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            {t(language, 'cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onCreate({
                name: name.trim() || 'Digital Notebook',
                paperStyle,
                paperColor,
                landscape,
                pageCount,
              });
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            {t(language, 'create')}
          </button>
        </div>
      </div>
    </div>
  );
};

// --- 2. INSERT BLANK / NOTEBOOK PAGE MODAL ---

export const InsertPageModal: React.FC<{
  isOpen: boolean;
  language: Language;
  onClose: () => void;
  onInsert: (paperStyle: NotebookPaperStyle, paperColor: string) => void;
}> = ({ isOpen, language, onClose, onInsert }) => {
  const [style, setStyle] = useState<NotebookPaperStyle>('ruled');
  const [color, setColor] = useState('#ffffff');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <h2 className="text-sm font-semibold">{t(language, 'insertBlankPage')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'blank', label: 'paper_blank' },
              { id: 'ruled', label: 'paper_ruled' },
              { id: 'grid', label: 'paper_grid' },
              { id: 'dotted', label: 'paper_dotted' },
              { id: 'cornell', label: 'paper_cornell' },
              { id: 'wide-ruled', label: 'paper_wide' },
            ] as { id: NotebookPaperStyle; label: TranslationKey }[]
          ).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setStyle(tpl.id)}
              className={`p-2 rounded-xl border text-xs font-medium ${
                style === tpl.id
                  ? 'border-blue-600 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                  : 'border-studio-200 dark:border-studio-700'
              }`}
            >
              {t(language, tpl.label)}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-studio-500">{t(language, 'paperTint')}</span>
          <div className="flex items-center gap-1.5">
            {PAPER_TINTS.map((tint) => (
              <button
                key={tint.id}
                type="button"
                onClick={() => setColor(tint.hex)}
                style={{ backgroundColor: tint.hex }}
                className={`w-6 h-6 rounded-full border border-black/20 ${
                  color === tint.hex ? 'ring-2 ring-blue-500' : ''
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-xs hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            {t(language, 'cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onInsert(style, color);
              onClose();
            }}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            {t(language, 'insert')}
          </button>
        </div>
      </div>
    </div>
  );
};

// --- 3. MATHEMATICAL EXPRESSION (KaTeX) STUDIO MODAL ---

export const MathEquationModal: React.FC<{
  isOpen: boolean;
  language: Language;
  existingItem?: MathAnnotation | null;
  onClose: () => void;
  onSubmit: (data: { latex: string; color: string; fontSize: number }) => void;
}> = ({ isOpen, language, existingItem, onClose, onSubmit }) => {
  const [latex, setLatex] = useState(
    existingItem?.latex || '\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}'
  );
  const [color, setColor] = useState(existingItem?.color || '#111827');
  const [fontSize, setFontSize] = useState(existingItem?.fontSize || 18);

  React.useEffect(() => {
    if (isOpen) {
      setLatex(
        existingItem?.latex || '\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}'
      );
      setColor(existingItem?.color || '#111827');
      setFontSize(existingItem?.fontSize || 18);
    }
  }, [isOpen, existingItem]);

  const previewHtml = useMemo(() => {
    try {
      return katex.renderToString(latex || 'x', {
        throwOnError: false,
        displayMode: true,
      });
    } catch {
      return '';
    }
  }, [latex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <Sigma className="w-5 h-5 text-blue-500" />
            <h2 className="text-sm font-semibold">{t(language, 'mathTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Formula Presets */}
        <div>
          <span className="block text-[11px] font-medium text-studio-500 mb-1.5">
            {t(language, 'mathPresets')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {MATH_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setLatex(preset.latex)}
                className="px-2.5 py-1 rounded-lg bg-studio-100 dark:bg-studio-800 hover:bg-blue-600/15 hover:text-blue-600 dark:hover:text-blue-400 text-[11px] font-medium transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* LaTeX Code Input */}
        <div>
          <label className="block text-[11px] font-medium text-studio-500 mb-1">
            {t(language, 'mathInputLabel')}
          </label>
          <textarea
            rows={2}
            dir="ltr"
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500 select-text"
          />
        </div>

        {/* Live KaTeX Rendered Preview */}
        <div>
          <span className="block text-[11px] font-medium text-studio-500 mb-1">
            {t(language, 'livePreview')}
          </span>
          <div className="min-h-[78px] rounded-xl bg-white border border-studio-200 flex items-center justify-center p-3 overflow-x-auto">
            <div
              style={{ color, fontSize }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>

        {/* Color & Size */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {INK_COLOR_PALETTE.slice(0, 7).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border border-black/20 ${
                  color === c ? 'ring-2 ring-blue-500' : ''
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-studio-500">{t(language, 'fontSize')}:</span>
            <input
              type="range"
              min={12}
              max={38}
              value={fontSize}
              onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
              className="w-24 accent-blue-600"
            />
            <span className="font-mono w-8">{fontSize}pt</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-studio-200 dark:border-studio-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            {t(language, 'cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (latex.trim()) {
                onSubmit({ latex: latex.trim(), color, fontSize });
              }
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            {existingItem ? t(language, 'apply') : t(language, 'insert')}
          </button>
        </div>
      </div>
    </div>
  );
};

// --- 4. EXPORT & FILE MANAGEMENT MODAL ---

export const ExportModal: React.FC<{
  isOpen: boolean;
  doc: StudioDocument | null;
  language: Language;
  isExporting: boolean;
  exportProgress: { current: number; total: number } | null;
  onClose: () => void;
  onExportPdf: (mode: ExportMode, pageIndices: number[]) => void;
  onDownloadOriginalPdf: () => void;
  onSaveProjectFile: () => void;
  onTriggerOpenProjectFile: () => void;
}> = ({
  isOpen,
  doc,
  language,
  isExporting,
  exportProgress,
  onClose,
  onExportPdf,
  onDownloadOriginalPdf,
  onSaveProjectFile,
  onTriggerOpenProjectFile,
}) => {
  const [mode, setMode] = useState<ExportMode>('standard');
  const [scope, setScope] = useState<'all' | 'current' | 'custom'>('all');
  const [customRange, setCustomRange] = useState('1');

  if (!isOpen || !doc) return null;

  const handleRunExport = () => {
    let indices: number[] = [];
    if (scope === 'all') {
      indices = doc.pages.map((_, idx) => idx);
    } else if (scope === 'current') {
      indices = [doc.currentPageIndex];
    } else {
      indices = parsePageRangeInput(customRange, doc.pages.length);
      if (indices.length === 0) {
        indices = [doc.currentPageIndex];
      }
    }
    onExportPdf(mode, indices);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-blue-500" />
            <h2 className="text-sm font-semibold">{t(language, 'exportTitle')}</h2>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Export Mode Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setMode('standard')}
            className={`text-start p-3 rounded-xl border transition-all space-y-1 ${
              mode === 'standard'
                ? 'border-blue-600 bg-blue-600/10 ring-1 ring-blue-600'
                : 'border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <FileCheck2 className="w-4 h-4" />
              <span>{t(language, 'exportStandard')}</span>
            </div>
            <p className="text-[11px] text-studio-500 dark:text-studio-400 leading-relaxed">
              {t(language, 'exportStandardDesc')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('flattened')}
            className={`text-start p-3 rounded-xl border transition-all space-y-1 ${
              mode === 'flattened'
                ? 'border-blue-600 bg-blue-600/10 ring-1 ring-blue-600'
                : 'border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Layers className="w-4 h-4 text-violet-500" />
              <span>{t(language, 'exportFlattened')}</span>
            </div>
            <p className="text-[11px] text-studio-500 dark:text-studio-400 leading-relaxed">
              {t(language, 'exportFlattenedDesc')}
            </p>
          </button>
        </div>

        {/* Page Range Scope */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-studio-500">
            {t(language, 'pageRangeScope')} ({doc.pages.length} {t(language, 'pages')})
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'all', label: 'scopeAll' },
                { id: 'current', label: 'scopeCurrent' },
                { id: 'custom', label: 'scopeCustom' },
              ] as const
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScope(sc.id)}
                className={`py-2 px-2 rounded-xl border text-xs font-medium ${
                  scope === sc.id
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                }`}
              >
                {t(language, sc.label)}
              </button>
            ))}
          </div>

          {scope === 'custom' && (
            <input
              type="text"
              dir="ltr"
              value={customRange}
              onChange={(e) => setCustomRange(e.target.value)}
              placeholder={t(language, 'rangePlaceholder')}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500 select-text"
            />
          )}
        </div>

        {/* Export Progress Indicator */}
        {isExporting && (
          <div className="p-3 rounded-xl bg-blue-600/10 border border-blue-500/30 flex items-center justify-between text-xs text-blue-600 dark:text-blue-300">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t(language, 'exportingProgress')}</span>
            </div>
            {exportProgress && (
              <span className="font-mono">
                {exportProgress.current}/{exportProgress.total}
              </span>
            )}
          </div>
        )}

        {/* Primary Export Button */}
        <button
          type="button"
          disabled={isExporting}
          onClick={handleRunExport}
          className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>{t(language, 'downloadEditedPdf')}</span>
        </button>

        {/* Secondary File Management Actions: Original PDF & Editable .mr1studio Project */}
        <div className="pt-3 border-t border-studio-200 dark:border-studio-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {doc.originalPdfBytes && (
            <button
              type="button"
              onClick={onDownloadOriginalPdf}
              className="px-3 py-2 rounded-xl border border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-500" />
              <span className="truncate">{t(language, 'downloadOriginalPdf')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSaveProjectFile}
            className="px-3 py-2 rounded-xl border border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <FileArchive className="w-3.5 h-3.5 text-amber-500" />
            <span className="truncate">{t(language, 'saveProjectFile')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onTriggerOpenProjectFile();
            }}
            className="px-3 py-2 rounded-xl border border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center justify-center gap-1.5 sm:col-span-2"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
            <span>{t(language, 'openProjectFile')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
