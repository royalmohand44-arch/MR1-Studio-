import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Copy,
  FilePlus2,
  FileUp,
  Layers,
  MessageSquare,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnnotationItem,
  Language,
  LeftSidebarTab,
  NotebookPaperStyle,
  PageDescriptor,
  SearchResultItem,
  StudioDocument,
  StudyCategory,
} from '../types/studio';
import { t, TranslationKey } from '../i18n/translations';
import { PAPER_TINTS, STUDY_CATEGORY_META } from '../constants/defaults';
import { renderCompositePageCanvas } from '../services/pdfExportService';
import { extractPageTextSpans } from '../services/pdfEngine';

interface LeftSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: LeftSidebarTab;
  onChangeTab: (tab: LeftSidebarTab) => void;
  doc: StudioDocument;
  language: Language;
  onJumpToPage: (pageIndex: number) => void;
  onReorderPage: (fromIndex: number, toIndex: number) => void;
  onDuplicatePage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onRotatePage: (pageIndex: number, clockwise: boolean) => void;
  onToggleBookmark: (pageIndex: number) => void;
  onUpdatePageMeta: (pageIndex: number, patch: Partial<PageDescriptor>) => void;
  onOpenInsertPageModal: () => void;
  onTriggerImportPdfPages: () => void;
  onSelectAnnotationFromList: (pageIndex: number, pageId: string, annotationId: string) => void;
  onHighlightSearchMatch: (pageIndex: number, rect?: { x: number; y: number; width: number; height: number }) => void;
}

const PageThumbnailPreview: React.FC<{
  doc: StudioDocument;
  page: PageDescriptor;
  annotationCount: number;
  updatedAt: number;
}> = ({ doc, page, annotationCount, updatedAt }) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderCompositePageCanvas(doc, page, 0.28)
        .then((canvas) => {
          if (!cancelled) {
            setSrc(canvas.toDataURL('image/png'));
          }
        })
        .catch(() => {});
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    doc.id,
    page.id,
    page.rotation,
    page.paperStyle,
    page.paperColor,
    annotationCount,
    updatedAt,
  ]);

  return (
    <div className="w-full aspect-[1/1.38] bg-white rounded-lg overflow-hidden border border-studio-200 dark:border-studio-700 shadow-xs flex items-center justify-center relative">
      {src ? (
        <img
          ref={imgRef}
          src={src}
          alt=""
          className="w-full h-full object-contain pointer-events-none"
        />
      ) : (
        <div className="w-5 h-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
      )}
      {annotationCount > 0 && (
        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-studio-900/80 text-white text-[9px] font-mono">
          {annotationCount}
        </span>
      )}
    </div>
  );
};

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  isOpen,
  onClose,
  activeTab,
  onChangeTab,
  doc,
  language,
  onJumpToPage,
  onReorderPage,
  onDuplicatePage,
  onDeletePage,
  onRotatePage,
  onToggleBookmark,
  onUpdatePageMeta,
  onOpenInsertPageModal,
  onTriggerImportPdfPages,
  onSelectAnnotationFromList,
  onHighlightSearchMatch,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<StudyCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [draggedPageIdx, setDraggedPageIdx] = useState<number | null>(null);

  const currentPage = doc.pages[doc.currentPageIndex];

  // Flatten all annotations across pages for the Annotations & Study Tag tab
  const allAnnotationRows = useMemo(() => {
    const rows: { pageIndex: number; page: PageDescriptor; item: AnnotationItem }[] = [];
    doc.pages.forEach((p, idx) => {
      const list = doc.annotationsByPage[p.id] ?? [];
      for (const item of list) {
        if (categoryFilter !== 'all' && item.studyCategory !== categoryFilter) continue;
        rows.push({ pageIndex: idx, page: p, item });
      }
    });
    return rows;
  }, [doc.pages, doc.annotationsByPage, categoryFilter]);

  const bookmarkedPages = useMemo(
    () =>
      doc.pages
        .map((page, index) => ({ page, index }))
        .filter((entry) => entry.page.bookmarked),
    [doc.pages]
  );

  // Unified Search across Native PDF Text + Annotations + Bookmarks
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchResults([]);
      onHighlightSearchMatch(-1);
      return;
    }

    let cancelled = false;
    setIsSearching(true);

    const timer = window.setTimeout(async () => {
      const found: SearchResultItem[] = [];

      // 1. Bookmarks & Page Labels
      doc.pages.forEach((p, idx) => {
        const labelHit = p.label && p.label.toLowerCase().includes(q);
        const bmHit = p.bookmarked && p.bookmarkTitle.toLowerCase().includes(q);
        if (labelHit || bmHit) {
          found.push({
            id: `bm-${p.id}`,
            kind: 'bookmark',
            pageIndex: idx,
            pageId: p.id,
            snippet: p.bookmarkTitle || p.label,
          });
        }
      });

      // 2. User Annotations (Text, Sticky Notes, Math LaTeX, Markup snippets)
      doc.pages.forEach((p, idx) => {
        const list = doc.annotationsByPage[p.id] ?? [];
        for (const item of list) {
          let text = '';
          if (item.type === 'text') text = item.text;
          else if (item.type === 'stickyNote') text = `${item.title} ${item.content}`;
          else if (item.type === 'math') text = item.latex;
          else if (item.type === 'textMarkup' && item.snippetText) text = item.snippetText;

          if (text && text.toLowerCase().includes(q)) {
            found.push({
              id: `ann-${item.id}`,
              kind: 'annotation',
              pageIndex: idx,
              pageId: p.id,
              snippet: text.slice(0, 110),
              annotationId: item.id,
            });
          }
        }
      });

      // 3. Native PDF Text across all PDF pages
      for (let idx = 0; idx < doc.pages.length; idx++) {
        if (cancelled) return;
        const p = doc.pages[idx];
        if (p.sourceType !== 'pdf') continue;
        const bytes =
          p.sourcePdfId === 'primary'
            ? doc.originalPdfBytes
            : doc.importedPdfs[p.sourcePdfId];
        if (!bytes) continue;

        try {
          const spans = await extractPageTextSpans(
            doc.id,
            p.sourcePdfId,
            bytes,
            p.sourcePageIndex,
            p.rotation
          );
          for (const sp of spans) {
            if (sp.str.toLowerCase().includes(q)) {
              found.push({
                id: `pdf-${idx}-${sp.id}`,
                kind: 'pdf-text',
                pageIndex: idx,
                pageId: p.id,
                snippet: sp.str,
                rect: { x: sp.x, y: sp.y, width: sp.width, height: sp.height },
              });
            }
          }
        } catch {
          // ignore
        }
      }

      // 4. OCR Recognized Text Spans on Scanned Pages
      if (doc.ocrSpansByPage || doc.ocrTextByPage) {
        doc.pages.forEach((p, idx) => {
          const ocrSpans = doc.ocrSpansByPage?.[p.id] ?? [];
          if (ocrSpans.length > 0) {
            for (const sp of ocrSpans) {
              if (sp.str.toLowerCase().includes(q)) {
                found.push({
                  id: `ocr-${idx}-${sp.id}`,
                  kind: 'ocr-text',
                  pageIndex: idx,
                  pageId: p.id,
                  snippet: sp.str,
                  rect: { x: sp.x, y: sp.y, width: sp.width, height: sp.height },
                });
              }
            }
          } else {
            const rawText = doc.ocrTextByPage?.[p.id] ?? '';
            if (rawText && rawText.toLowerCase().includes(q)) {
              found.push({
                id: `ocr-txt-${idx}`,
                kind: 'ocr-text',
                pageIndex: idx,
                pageId: p.id,
                snippet: rawText.slice(0, 120),
              });
            }
          }
        });
      }

      if (!cancelled) {
        setSearchResults(found);
        setIsSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, doc]);

  if (!isOpen) return null;

  const getAnnotationLabel = (item: AnnotationItem): { title: string; color: string } => {
    switch (item.type) {
      case 'text':
        return {
          title: item.text.slice(0, 56) || t(language, 'tool_text'),
          color: item.color,
        };
      case 'stickyNote':
        return {
          title: `${item.title}: ${item.content}`.slice(0, 56),
          color: item.noteColor,
        };
      case 'math':
        return { title: `∑ ${item.latex.slice(0, 46)}`, color: item.color };
      case 'textMarkup':
        return {
          title: item.snippetText || t(language, `markup_${item.markupVariant}` as TranslationKey),
          color: item.color,
        };
      case 'shape':
        return {
          title: t(
            language,
            (item.shapeVariant === 'rounded-rectangle'
              ? 'shape_rounded'
              : `shape_${item.shapeVariant}`) as TranslationKey
          ),
          color: item.strokeColor,
        };
      case 'stroke':
        return { title: item.brush.replace('-', ' '), color: item.color };
      case 'image':
        return { title: t(language, 'tool_image'), color: '#3b82f6' };
    }
  };

  const handleJumpAndAutoCloseMobile = (pageIndex: number) => {
    onJumpToPage(pageIndex);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile / Portrait-Tablet Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/45 backdrop-blur-xs lg:hidden"
      />

      <aside className="fixed lg:static inset-y-0 start-0 z-40 w-[84vw] max-w-[310px] lg:w-72 shrink-0 h-full bg-white/98 dark:bg-studio-900/98 border-e border-studio-200 dark:border-studio-800 flex flex-col shadow-floating lg:shadow-none select-none safe-top safe-bottom">
        {/* Mobile Drawer Header */}
        <div className="flex lg:hidden items-center justify-between px-3 py-2 border-b border-studio-200 dark:border-studio-800">
          <span className="text-xs font-semibold truncate">{doc.name}</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sidebar Mode Switcher */}
      <div className="grid grid-cols-4 gap-1 p-2 border-b border-studio-200 dark:border-studio-800">
        {(
          [
            { id: 'thumbnails', icon: Layers, label: 'pages' },
            { id: 'bookmarks', icon: Bookmark, label: 'bookmarks' },
            { id: 'annotations', icon: MessageSquare, label: 'annotations' },
            { id: 'search', icon: Search, label: 'search' },
          ] as { id: LeftSidebarTab; icon: React.ComponentType<{ className?: string }>; label: TranslationKey }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              title={t(language, tab.label)}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                  : 'text-studio-500 hover:bg-studio-100 dark:hover:bg-studio-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{t(language, tab.label)}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PAGE THUMBNAILS & MANAGEMENT */}
      {activeTab === 'thumbnails' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Quick Page Insertion & PDF Page Import */}
          <div className="p-2.5 grid grid-cols-2 gap-1.5 border-b border-studio-200/80 dark:border-studio-800">
            <button
              type="button"
              onClick={onOpenInsertPageModal}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium transition-colors shadow-xs"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="truncate">{t(language, 'insertBlankPage')}</span>
            </button>
            <button
              type="button"
              onClick={onTriggerImportPdfPages}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 text-studio-800 dark:text-studio-200 text-[11px] font-medium transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span className="truncate">{t(language, 'importPages')}</span>
            </button>
          </div>

          {/* Current Page Paper Ruling & Tint Bar */}
          {currentPage && (
            <div className="px-3 py-2 border-b border-studio-200/70 dark:border-studio-800 bg-studio-50/70 dark:bg-studio-950/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-studio-400">
                  {t(language, 'paperTemplate')} (#{doc.currentPageIndex + 1})
                </span>
                <div className="flex items-center gap-1">
                  {PAPER_TINTS.map((tint) => (
                    <button
                      key={tint.id}
                      type="button"
                      title={tint.label}
                      onClick={() =>
                        onUpdatePageMeta(doc.currentPageIndex, { paperColor: tint.hex })
                      }
                      style={{ backgroundColor: tint.hex }}
                      className={`w-3.5 h-3.5 rounded-full border border-black/20 ${
                        currentPage.paperColor === tint.hex ? 'ring-2 ring-blue-500' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
              <select
                value={currentPage.paperStyle}
                onChange={(e) =>
                  onUpdatePageMeta(doc.currentPageIndex, {
                    paperStyle: e.target.value as NotebookPaperStyle,
                  })
                }
                className="w-full rounded-lg bg-white dark:bg-studio-850 border border-studio-200 dark:border-studio-700 px-2 py-1 text-xs"
              >
                <option value="none">{t(language, 'paper_none')}</option>
                <option value="blank">{t(language, 'paper_blank')}</option>
                <option value="ruled">{t(language, 'paper_ruled')}</option>
                <option value="wide-ruled">{t(language, 'paper_wide')}</option>
                <option value="grid">{t(language, 'paper_grid')}</option>
                <option value="dotted">{t(language, 'paper_dotted')}</option>
                <option value="cornell">{t(language, 'paper_cornell')}</option>
              </select>
            </div>
          )}

          {/* Scrollable Thumbnail Cards */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {doc.pages.map((p, idx) => {
              const isCurrent = idx === doc.currentPageIndex;
              const pageAnns = doc.annotationsByPage[p.id] ?? [];
              const lastAnnTime = pageAnns.reduce((m, a) => Math.max(m, a.updatedAt), 0);

              return (
                <div
                  key={p.id}
                  draggable
                  onDragStart={() => setDraggedPageIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedPageIdx !== null && draggedPageIdx !== idx) {
                      onReorderPage(draggedPageIdx, idx);
                    }
                    setDraggedPageIdx(null);
                  }}
                  onClick={() => handleJumpAndAutoCloseMobile(idx)}
                  className={`group rounded-xl p-2 border transition-all cursor-pointer ${
                    isCurrent
                      ? 'border-blue-500 bg-blue-500/8 dark:bg-blue-500/12 shadow-xs'
                      : 'border-studio-200/80 dark:border-studio-800 hover:border-studio-300 dark:hover:border-studio-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className={`text-[11px] font-semibold ${
                        isCurrent ? 'text-blue-600 dark:text-blue-400' : 'text-studio-500'
                      }`}
                    >
                      {t(language, 'page')} {idx + 1}
                    </span>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-0.5 opacity-85 group-hover:opacity-100"
                    >
                      <button
                        type="button"
                        title={t(language, 'bookmarkPage')}
                        onClick={() => onToggleBookmark(idx)}
                        className={`p-1 rounded hover:bg-studio-200/70 dark:hover:bg-studio-700 ${
                          p.bookmarked ? 'text-amber-500' : 'text-studio-400'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        title={t(language, 'rotatePageCW')}
                        onClick={() => onRotatePage(idx, true)}
                        className="p-1 rounded hover:bg-studio-200/70 dark:hover:bg-studio-700 text-studio-500"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        title={t(language, 'moveUp')}
                        onClick={() => onReorderPage(idx, idx - 1)}
                        className="p-1 rounded hover:bg-studio-200/70 dark:hover:bg-studio-700 text-studio-500 disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === doc.pages.length - 1}
                        title={t(language, 'moveDown')}
                        onClick={() => onReorderPage(idx, idx + 1)}
                        className="p-1 rounded hover:bg-studio-200/70 dark:hover:bg-studio-700 text-studio-500 disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={t(language, 'duplicatePage')}
                        onClick={() => onDuplicatePage(idx)}
                        className="p-1 rounded hover:bg-studio-200/70 dark:hover:bg-studio-700 text-studio-500"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {doc.pages.length > 1 && (
                        <button
                          type="button"
                          title={t(language, 'deletePage')}
                          onClick={() => onDeletePage(idx)}
                          className="p-1 rounded hover:bg-red-500/15 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <PageThumbnailPreview
                    doc={doc}
                    page={p}
                    annotationCount={pageAnns.length}
                    updatedAt={lastAnnTime}
                  />

                  {/* Editable Page Study Label */}
                  <input
                    type="text"
                    value={p.label}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onUpdatePageMeta(idx, { label: e.target.value })}
                    placeholder={t(language, 'pageLabelPlaceholder')}
                    className="mt-1.5 w-full bg-transparent text-[11px] text-studio-600 dark:text-studio-300 placeholder:text-studio-400/70 outline-none border-b border-transparent focus:border-blue-500 py-0.5"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: STUDY BOOKMARKS */}
      {activeTab === 'bookmarks' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <button
            type="button"
            onClick={() => onToggleBookmark(doc.currentPageIndex)}
            className="w-full py-2 px-3 rounded-xl bg-blue-600/12 text-blue-600 dark:text-blue-400 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-600/20 transition-colors"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>
              {t(language, 'bookmarkPage')} ({t(language, 'page')} {doc.currentPageIndex + 1})
            </span>
          </button>

          {bookmarkedPages.length === 0 ? (
            <div className="text-center py-12 text-xs text-studio-400">
              <Bookmark className="w-7 h-7 mx-auto mb-2 opacity-40" />
              <p>{t(language, 'bookmarks')} — 0</p>
            </div>
          ) : (
            bookmarkedPages.map(({ page, index }) => (
              <div
                key={page.id}
                onClick={() => handleJumpAndAutoCloseMobile(index)}
                className="p-2.5 rounded-xl border border-studio-200 dark:border-studio-800 hover:border-blue-500 cursor-pointer space-y-1.5 bg-studio-50/50 dark:bg-studio-850/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    {t(language, 'page')} {index + 1}
                  </span>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1"
                  >
                    {['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7'].map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => onUpdatePageMeta(index, { bookmarkColor: col })}
                        style={{ backgroundColor: col }}
                        className={`w-3 h-3 rounded-full ${
                          page.bookmarkColor === col ? 'ring-2 ring-offset-1 ring-blue-500' : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={page.bookmarkTitle}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onUpdatePageMeta(index, { bookmarkTitle: e.target.value })}
                  placeholder={`${t(language, 'page')} ${index + 1}`}
                  className="w-full bg-transparent text-xs font-medium outline-none border-b border-transparent focus:border-blue-500"
                />
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: ANNOTATIONS & COLOR-CODED STUDY FILTER */}
      {activeTab === 'annotations' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b border-studio-200 dark:border-studio-800 flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                categoryFilter === 'all'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'border-studio-200 dark:border-studio-700 text-studio-500'
              }`}
            >
              {t(language, 'allCategories')}
            </button>
            {(Object.keys(STUDY_CATEGORY_META) as StudyCategory[])
              .filter((c) => c !== 'none')
              .map((cat) => {
                const meta = STUDY_CATEGORY_META[cat];
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1 ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-studio-200 dark:border-studio-700 text-studio-600 dark:text-studio-300'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: meta.color }}
                      className="w-2 h-2 rounded-full"
                    />
                    <span>{t(language, meta.labelKey)}</span>
                  </button>
                );
              })}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {allAnnotationRows.length === 0 ? (
              <div className="text-center py-12 text-xs text-studio-400">
                <Sparkles className="w-7 h-7 mx-auto mb-2 opacity-40" />
                <p>0 {t(language, 'annotations')}</p>
              </div>
            ) : (
              allAnnotationRows.map(({ pageIndex, page, item }) => {
                const info = getAnnotationLabel(item);
                const catMeta = STUDY_CATEGORY_META[item.studyCategory || 'none'];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectAnnotationFromList(pageIndex, page.id, item.id)}
                    className="w-full text-start p-2 rounded-xl border border-studio-200/80 dark:border-studio-800 hover:border-blue-500 bg-studio-50/50 dark:bg-studio-850/40 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{ backgroundColor: info.color }}
                          className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                        />
                        <span className="text-[10px] font-semibold text-studio-400">
                          {t(language, 'page')} {pageIndex + 1}
                        </span>
                      </div>
                      {item.studyCategory !== 'none' && (
                        <span
                          style={{
                            backgroundColor: catMeta.badgeBg,
                            color: catMeta.color,
                          }}
                          className="px-1.5 py-0.2 rounded text-[9px] font-semibold"
                        >
                          {t(language, catMeta.labelKey)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-studio-700 dark:text-studio-200 truncate">
                      {info.title}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: UNIFIED PDF TEXT + ANNOTATION SEARCH */}
      {activeTab === 'search' && (
        <div className="flex-1 flex flex-col min-h-0 p-2.5 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-studio-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(language, 'searchPlaceholder')}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 ps-8 pe-3 py-1.5 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {isSearching && (
              <div className="text-xs text-studio-400 py-4 text-center">Searching…</div>
            )}
            {!isSearching && searchQuery.trim() && searchResults.length === 0 && (
              <div className="text-xs text-studio-400 py-8 text-center">
                {t(language, 'noSearchResults')}
              </div>
            )}
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => {
                  if (res.kind === 'annotation' && res.annotationId) {
                    onSelectAnnotationFromList(res.pageIndex, res.pageId, res.annotationId);
                    if (window.innerWidth < 1024) onClose();
                  } else {
                    handleJumpAndAutoCloseMobile(res.pageIndex);
                    onHighlightSearchMatch(res.pageIndex, res.rect);
                  }
                }}
                className="w-full text-start p-2.5 rounded-xl border border-studio-200/80 dark:border-studio-800 hover:border-blue-500 bg-studio-50/50 dark:bg-studio-850/40 space-y-1"
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {t(language, 'page')} {res.pageIndex + 1}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-studio-200/70 dark:bg-studio-800 text-studio-600 dark:text-studio-300">
                    {res.kind === 'pdf-text'
                      ? t(language, 'pdfTextMatch')
                      : res.kind === 'ocr-text'
                      ? t(language, 'ocrMatchBadge')
                      : res.kind === 'annotation'
                      ? t(language, 'annotationMatch')
                      : t(language, 'bookmarkMatch')}
                  </span>
                </div>
                <p className="text-xs text-studio-700 dark:text-studio-200 line-clamp-2">
                  {res.snippet}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
    </>
  );
};
