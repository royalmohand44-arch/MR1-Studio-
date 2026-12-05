import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Cloud,
  FilePlus,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Hand,
  PenTool,
  Smartphone,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { ExamProject } from './types/exam';
import {
  AnnotationItem,
  HistorySnapshot,
  ImageAnnotation,
  Language,
  LeftSidebarTab,
  MathAnnotation,
  NotebookPaperStyle,
  PageDescriptor,
  PageLayoutMode,
  PrimaryToolId,
  Rect2D,
  StudioDocument,
  StudyCategory,
  TextAnnotation,
  ThemeMode,
  ToolbarDock,
  ToolSettings,
  WorkspaceViewMode,
} from './types/studio';
import { t } from './i18n/translations';
import {
  ANDROID_APK_DOWNLOAD_URL,
  DEFAULT_TOOL_ORDER,
  DEFAULT_TOOL_SETTINGS,
  isRunningInsideAndroidApk,
} from './constants/defaults';
import { generateSampleFillableFormPdf } from './services/acroFormService';
import { OcrPageResult } from './services/ocrService';
import {
  getCurrentUser,
  loadSharedDocumentByToken,
  saveSharedDocumentEdits,
  subscribeToAuthChanges,
} from './services/supabaseService';
import {
  generateSampleStudioPdf,
  getOrientedPageDimensions,
  parsePdfToPageDescriptors,
  releaseDocumentPdfCache,
  validatePdfBytes,
} from './services/pdfEngine';
import {
  preloadAnnotationImage,
  rotatePageAnnotations90,
  translateAnnotation,
} from './services/shapeAndAnnotationRenderer';
import {
  loadExamProjects,
  loadStudioWorkspace,
  parseProjectFile,
  saveExamProjects,
  saveStudioWorkspace,
  serializeProjectFile,
} from './services/storageService';
import {
  ExportMode,
  exportStudioPdf,
  printStudioDocument,
  triggerBlobDownload,
} from './services/pdfExportService';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { FloatingToolbar } from './components/FloatingToolbar';
import { PageSurface } from './components/PageSurface';
import {
  ExportModal,
  InsertPageModal,
  MathEquationModal,
  NewNotebookModal,
} from './components/Modals';
import {
  CloudSyncModal,
  OcrScannerModal,
  SignatureStampModal,
} from './components/AdvancedModals';
import { ExamDesignerWorkspace } from './components/exam/ExamDesignerWorkspace';

interface HistoryEntry {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

function cloneSnapshot(
  pages: PageDescriptor[],
  annotationsByPage: Record<string, AnnotationItem[]>
): HistorySnapshot {
  return {
    pages: structuredClone(pages),
    annotationsByPage: structuredClone(annotationsByPage),
  };
}

function computeResponsiveFitZoom(pageWidth = 595.28): number {
  if (typeof window === 'undefined') return 1;
  const vw = window.innerWidth;
  if (vw < 640) {
    return +Math.max(0.35, Math.min(1.1, (vw - 20) / pageWidth)).toFixed(2);
  }
  if (vw < 1024) {
    return +Math.max(0.5, Math.min(1.25, (vw - 48) / pageWidth)).toFixed(2);
  }
  return 1.08;
}

export const App: React.FC = () => {
  const [activeMainModule, setActiveMainModule] = useState<'pdf' | 'exam'>('pdf');
  const [examProjects, setExamProjects] = useState<ExamProject[]>([]);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);

  const [documents, setDocuments] = useState<StudioDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [language, setLanguage] = useState<Language>('en');
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('normal');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => window.innerWidth >= 1024);
  const [sidebarTab, setSidebarTab] = useState<LeftSidebarTab>('thumbnails');

  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [toolOrder, setToolOrder] = useState<PrimaryToolId[]>(DEFAULT_TOOL_ORDER);
  const [toolbarDock, setToolbarDock] = useState<ToolbarDock>('bottom');
  const [toolbarFloatingPos, setToolbarFloatingPos] = useState<{ x: number; y: number }>({
    x: 180,
    y: 84,
  });

  // Selection & Clipboard
  const [selectedState, setSelectedState] = useState<{ pageId: string; ids: string[] }>({
    pageId: '',
    ids: [],
  });
  const clipboardRef = useRef<AnnotationItem[]>([]);

  // Per-document Undo/Redo stacks
  const historyRef = useRef<Map<string, HistoryEntry>>(new Map());
  const [, bumpHistoryTick] = useState(0);

  // Modals & Drag-Drop states
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [isSignatureModalOpen, setIsSignatureModalOpen] = useState(false);
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [isInsertPageModalOpen, setIsInsertPageModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number } | null>(
    null
  );

  const [mathModalTarget, setMathModalTarget] = useState<{
    pageId: string;
    x: number;
    y: number;
    existing?: MathAnnotation;
  } | null>(null);

  const [pendingImagePoint, setPendingImagePoint] = useState<{
    pageId: string;
    x: number;
    y: number;
  } | null>(null);

  const [searchMatchHighlight, setSearchMatchHighlight] = useState<{
    pageIndex: number;
    rects: Rect2D[];
  } | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);

  // Hidden file inputs
  const openPdfInputRef = useRef<HTMLInputElement | null>(null);
  const importPagesInputRef = useRef<HTMLInputElement | null>(null);
  const openProjectInputRef = useRef<HTMLInputElement | null>(null);
  const insertImageInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceScrollRef = useRef<HTMLDivElement | null>(null);
  const pinchDistRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const tId = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(tId);
  }, [toast]);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0] ?? null,
    [documents, activeDocId]
  );

  // Sync HTML theme & keep <html dir="ltr"> so offscreen HTML5 canvases inside PDF.js
  // NEVER inherit RTL direction and scramble/flip PDF glyphs! RTL is applied to the UI shell div.
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.dir = 'ltr';
    root.lang = language;
  }, [theme, language]);

  // Track Fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Open Sample Interactive Studio PDF helper
  const loadSampleGuideDocument = useCallback(async () => {
    const sampleBytes = await generateSampleStudioPdf();
    const docId = `doc-${crypto.randomUUID()}`;
    const pages = await parsePdfToPageDescriptors(docId, 'primary', sampleBytes);
    pages[0].label = 'Overview & Scale';
    pages[0].bookmarked = true;
    pages[0].bookmarkTitle = 'Interactive Calibration & Overview';
    pages[1].label = 'Calculus Worksheet';
    pages[2].label = 'Cornell Notes';

    const now = Date.now();
    const sampleDoc: StudioDocument = {
      id: docId,
      name: 'MR1 Studio Guide & Workbook.pdf',
      createdAt: now,
      updatedAt: now,
      isNotebook: false,
      originalPdfBytes: sampleBytes,
      importedPdfs: {},
      pages,
      annotationsByPage: {},
      zoom: computeResponsiveFitZoom(pages[0]?.width || 595.28),
      currentPageIndex: 0,
      layoutMode: 'continuous',
    };
    setDocuments((prev) => [...prev, sampleDoc]);
    setActiveDocId(sampleDoc.id);
  }, []);

  // Automatically adapt PDF zoom & sidebar when phone/tablet screen rotates or resizes
  useEffect(() => {
    let lastWidth = window.innerWidth;
    const handleViewportAdapt = () => {
      const vw = window.innerWidth;
      if (Math.abs(vw - lastWidth) < 24) return;
      lastWidth = vw;
      if (vw < 1024) {
        setSidebarOpen(false);
        setDocuments((prev) =>
          prev.map((d) => {
            const p = d.pages[d.currentPageIndex] ?? d.pages[0];
            if (!p) return d;
            const { width: pw } = getOrientedPageDimensions(p);
            return { ...d, zoom: computeResponsiveFitZoom(pw) };
          })
        );
      }
    };

    window.addEventListener('resize', handleViewportAdapt);
    window.addEventListener('orientationchange', handleViewportAdapt);
    return () => {
      window.removeEventListener('resize', handleViewportAdapt);
      window.removeEventListener('orientationchange', handleViewportAdapt);
    };
  }, []);

  // Hydrate Workspace from IndexedDB on initial mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [{ documents: savedDocs, meta }, savedExams] = await Promise.all([
        loadStudioWorkspace(),
        loadExamProjects(),
      ]);
      if (!mounted) return;

      if (savedExams.length > 0) {
        setExamProjects(savedExams);
        setActiveExamId(meta?.activeExamId ?? savedExams[0].id);
      }

      if (meta) {
        setTheme(meta.theme || 'dark');
        setLanguage(meta.language || 'en');
        if (meta.activeMainModule) setActiveMainModule(meta.activeMainModule);
        if (meta.toolbarDock) setToolbarDock(meta.toolbarDock);
        if (meta.toolbarFloatingPos) setToolbarFloatingPos(meta.toolbarFloatingPos);
        if (meta.toolOrder?.length) {
          // Ensure newly added v2 tools (like 'signature') appear in existing toolOrders
          const mergedOrder = [...meta.toolOrder];
          for (const defId of DEFAULT_TOOL_ORDER) {
            if (!mergedOrder.includes(defId)) mergedOrder.push(defId);
          }
          setToolOrder(mergedOrder);
        }
        if (meta.toolSettings) {
          setToolSettings({ ...DEFAULT_TOOL_SETTINGS, ...meta.toolSettings });
        }
      }

      if (savedDocs.length > 0) {
        setDocuments(savedDocs);
        setActiveDocId(meta?.activeDocId ?? savedDocs[0].id);
      } else {
        await loadSampleGuideDocument();
      }
      setIsHydrated(true);

      // Check URL for ?share=<token> shared cloud link!
      const params = new URLSearchParams(window.location.search);
      const shareTok = params.get('share');
      if (shareTok) {
        loadSharedDocumentByToken(shareTok)
          .then((sharedDoc) => {
            if (!mounted || !sharedDoc) return;
            setDocuments((prev) => [...prev, sharedDoc]);
            setActiveDocId(sharedDoc.id);
          })
          .catch(() => {});
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadSampleGuideDocument]);

  // Subscribe to Supabase Cloud Auth state
  useEffect(() => {
    getCurrentUser().then((u) => setCloudUser(u));
    const unsubscribe = subscribeToAuthChanges((u) => setCloudUser(u));
    return unsubscribe;
  }, []);

  // Toggle print helper class so window.print() knows whether Exam Designer or PDF Editor is active
  useEffect(() => {
    document.body.classList.toggle('exam-print-active', activeMainModule === 'exam');
  }, [activeMainModule]);

  // Debounced Autosave to IndexedDB
  useEffect(() => {
    if (!isHydrated) return;
    setIsSaving(true);
    const timer = window.setTimeout(async () => {
      await Promise.all([
        saveStudioWorkspace(documents, {
          activeDocId: activeDoc?.id ?? null,
          docOrder: documents.map((d) => d.id),
          theme,
          language,
          toolbarDock,
          toolbarFloatingPos,
          toolOrder,
          toolSettings,
          activeExamId,
          activeMainModule,
        }),
        saveExamProjects(examProjects),
      ]);
      setIsSaving(false);
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    isHydrated,
    documents,
    activeDoc?.id,
    theme,
    language,
    toolbarDock,
    toolbarFloatingPos,
    toolOrder,
    toolSettings,
    examProjects,
    activeExamId,
    activeMainModule,
  ]);

  // Record Undo History Snapshot for a document
  const pushHistory = useCallback((doc: StudioDocument) => {
    const map = historyRef.current;
    const entry = map.get(doc.id) ?? { past: [], future: [] };
    entry.past.push(cloneSnapshot(doc.pages, doc.annotationsByPage));
    if (entry.past.length > 60) entry.past.shift();
    entry.future = [];
    map.set(doc.id, entry);
    bumpHistoryTick((n) => n + 1);
  }, []);

  const handleUndo = useCallback(() => {
    if (!activeDoc) return;
    const entry = historyRef.current.get(activeDoc.id);
    if (!entry || entry.past.length === 0) return;

    const previous = entry.past.pop()!;
    entry.future.push(cloneSnapshot(activeDoc.pages, activeDoc.annotationsByPage));

    setDocuments((prev) =>
      prev.map((d) =>
        d.id === activeDoc.id
          ? {
              ...d,
              pages: previous.pages,
              annotationsByPage: previous.annotationsByPage,
              currentPageIndex: Math.min(d.currentPageIndex, previous.pages.length - 1),
              updatedAt: Date.now(),
            }
          : d
      )
    );
    setSelectedState({ pageId: '', ids: [] });
    bumpHistoryTick((n) => n + 1);
  }, [activeDoc]);

  const handleRedo = useCallback(() => {
    if (!activeDoc) return;
    const entry = historyRef.current.get(activeDoc.id);
    if (!entry || entry.future.length === 0) return;

    const next = entry.future.pop()!;
    entry.past.push(cloneSnapshot(activeDoc.pages, activeDoc.annotationsByPage));

    setDocuments((prev) =>
      prev.map((d) =>
        d.id === activeDoc.id
          ? {
              ...d,
              pages: next.pages,
              annotationsByPage: next.annotationsByPage,
              currentPageIndex: Math.min(d.currentPageIndex, next.pages.length - 1),
              updatedAt: Date.now(),
            }
          : d
      )
    );
    setSelectedState({ pageId: '', ids: [] });
    bumpHistoryTick((n) => n + 1);
  }, [activeDoc]);

  const canUndo = activeDoc
    ? (historyRef.current.get(activeDoc.id)?.past.length ?? 0) > 0
    : false;
  const canRedo = activeDoc
    ? (historyRef.current.get(activeDoc.id)?.future.length ?? 0) > 0
    : false;

  // Update annotations on a page
  const commitPageAnnotations = useCallback(
    (
      pageId: string,
      updater: (prev: AnnotationItem[]) => AnnotationItem[],
      recordHistory = true
    ) => {
      setDocuments((prevDocs) =>
        prevDocs.map((d) => {
          if (d.id !== activeDoc?.id) return d;
          const prevList = d.annotationsByPage[pageId] ?? [];
          const nextList = updater(prevList);
          if (nextList === prevList) return d;
          if (recordHistory) {
            pushHistory(d);
          }
          return {
            ...d,
            annotationsByPage: {
              ...d.annotationsByPage,
              [pageId]: nextList,
            },
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc?.id, pushHistory]
  );

  // Update tool settings + apply live style updates if unlocked objects are selected!
  const handleUpdateToolSettings = useCallback(
    (patch: Partial<ToolSettings>) => {
      setToolSettings((prev) => ({ ...prev, ...patch }));

      if (selectedState.ids.length > 0 && selectedState.pageId && activeDoc) {
        const idSet = new Set(selectedState.ids);
        const hasStylePatch =
          patch.shapeStrokeColor !== undefined ||
          patch.shapeFillColor !== undefined ||
          patch.shapeFillOpacity !== undefined ||
          patch.shapeStrokeWidth !== undefined ||
          patch.textColor !== undefined ||
          patch.textFontFamily !== undefined ||
          patch.textFontSize !== undefined ||
          patch.textFontWeight !== undefined ||
          patch.textFontStyle !== undefined ||
          patch.textDecoration !== undefined ||
          patch.textAlign !== undefined ||
          patch.penColor !== undefined;

        if (hasStylePatch) {
          commitPageAnnotations(
            selectedState.pageId,
            (prev) =>
              prev.map((item) => {
                if (!idSet.has(item.id) || item.locked) return item;
                if (item.type === 'shape') {
                  return {
                    ...item,
                    strokeColor: patch.shapeStrokeColor ?? item.strokeColor,
                    fillColor: patch.shapeFillColor ?? item.fillColor,
                    fillOpacity: patch.shapeFillOpacity ?? item.fillOpacity,
                    strokeWidth: patch.shapeStrokeWidth ?? item.strokeWidth,
                    updatedAt: Date.now(),
                  };
                }
                if (item.type === 'text') {
                  return {
                    ...item,
                    color: patch.textColor ?? item.color,
                    fontFamily: patch.textFontFamily ?? item.fontFamily,
                    fontSize: patch.textFontSize ?? item.fontSize,
                    fontWeight: patch.textFontWeight ?? item.fontWeight,
                    fontStyle: patch.textFontStyle ?? item.fontStyle,
                    textDecoration: patch.textDecoration ?? item.textDecoration,
                    textAlign: patch.textAlign ?? item.textAlign,
                    updatedAt: Date.now(),
                  };
                }
                if (item.type === 'stroke' && patch.penColor) {
                  return {
                    ...item,
                    color: patch.penColor,
                    updatedAt: Date.now(),
                  };
                }
                return item;
              }),
            true
          );
        }
      }
    },
    [selectedState, activeDoc, commitPageAnnotations]
  );

  const handleAddRecentColor = useCallback((color: string) => {
    setToolSettings((prev) => {
      const filtered = prev.recentColors.filter(
        (c) => c.toLowerCase() !== color.toLowerCase()
      );
      return {
        ...prev,
        recentColors: [color, ...filtered].slice(0, 8),
      };
    });
  }, []);

  // Open a PDF File into a new Studio Tab
  const openPdfFile = useCallback(
    async (file: File) => {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (!validatePdfBytes(bytes)) {
          showToast('Invalid or unsupported PDF file.', 'error');
          return;
        }
        const docId = `doc-${crypto.randomUUID()}`;
        const pages = await parsePdfToPageDescriptors(docId, 'primary', bytes);
        const now = Date.now();
        const newDoc: StudioDocument = {
          id: docId,
          name: file.name,
          createdAt: now,
          updatedAt: now,
          isNotebook: false,
          originalPdfBytes: bytes,
          importedPdfs: {},
          pages,
          annotationsByPage: {},
          zoom: computeResponsiveFitZoom(pages[0]?.width || 595.28),
          currentPageIndex: 0,
          layoutMode: 'continuous',
        };
        setDocuments((prev) => [...prev, newDoc]);
        setActiveDocId(newDoc.id);
        setSelectedState({ pageId: '', ids: [] });
        showToast(`${file.name} (${pages.length} pages) loaded.`);
      } catch (err) {
        console.error(err);
        showToast('Failed to parse PDF document.', 'error');
      }
    },
    [showToast]
  );

  // Import Pages from another PDF into active document
  const importPdfPagesIntoActive = useCallback(
    async (file: File) => {
      if (!activeDoc) {
        await openPdfFile(file);
        return;
      }
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (!validatePdfBytes(bytes)) {
          showToast('Invalid PDF selected for page import.', 'error');
          return;
        }
        const extId = `ext-${crypto.randomUUID()}`;
        const importedPages = await parsePdfToPageDescriptors(activeDoc.id, extId, bytes);

        pushHistory(activeDoc);
        const insertAfter = activeDoc.currentPageIndex + 1;
        setDocuments((prev) =>
          prev.map((d) => {
            if (d.id !== activeDoc.id) return d;
            const nextPages = [...d.pages];
            nextPages.splice(insertAfter, 0, ...importedPages);
            return {
              ...d,
              importedPdfs: { ...d.importedPdfs, [extId]: bytes },
              pages: nextPages,
              currentPageIndex: insertAfter,
              updatedAt: Date.now(),
            };
          })
        );
        showToast(`Imported ${importedPages.length} page(s) from ${file.name}.`);
      } catch (err) {
        console.error(err);
        showToast('Could not import pages from selected PDF.', 'error');
      }
    },
    [activeDoc, openPdfFile, pushHistory, showToast]
  );

  // Create Digital Study Notebook
  const createDigitalNotebook = useCallback(
    (opts: {
      name: string;
      paperStyle: NotebookPaperStyle;
      paperColor: string;
      landscape: boolean;
      pageCount: number;
    }) => {
      const W = opts.landscape ? 841.89 : 595.28;
      const H = opts.landscape ? 595.28 : 841.89;
      const pages: PageDescriptor[] = Array.from({ length: opts.pageCount }, (_, idx) => ({
        id: `page-${crypto.randomUUID()}`,
        sourceType: 'blank',
        sourcePdfId: 'blank',
        sourcePageIndex: idx,
        width: W,
        height: H,
        rotation: 0,
        paperStyle: opts.paperStyle,
        paperColor: opts.paperColor,
        label: idx === 0 ? 'Page 1' : '',
        bookmarked: false,
        bookmarkTitle: '',
        bookmarkColor: '#3b82f6',
      }));

      const now = Date.now();
      const doc: StudioDocument = {
        id: `doc-${crypto.randomUUID()}`,
        name: opts.name.endsWith('.pdf') ? opts.name : `${opts.name}`,
        createdAt: now,
        updatedAt: now,
        isNotebook: true,
        originalPdfBytes: null,
        importedPdfs: {},
        pages,
        annotationsByPage: {},
        zoom: window.innerWidth < 768 ? 0.65 : 1.08,
        currentPageIndex: 0,
        layoutMode: 'continuous',
      };
      setDocuments((prev) => [...prev, doc]);
      setActiveDocId(doc.id);
      setSelectedState({ pageId: '', ids: [] });
      showToast(`Created "${doc.name}" (${opts.pageCount} pages).`);
    },
    [showToast]
  );

  // Insert Blank / Ruled Page after current page
  const handleInsertBlankPage = useCallback(
    (paperStyle: NotebookPaperStyle, paperColor: string) => {
      if (!activeDoc) return;
      pushHistory(activeDoc);
      const refPage = activeDoc.pages[activeDoc.currentPageIndex];
      const { width, height } = refPage
        ? getOrientedPageDimensions(refPage)
        : { width: 595.28, height: 841.89 };

      const newPage: PageDescriptor = {
        id: `page-${crypto.randomUUID()}`,
        sourceType: 'blank',
        sourcePdfId: 'blank',
        sourcePageIndex: 0,
        width,
        height,
        rotation: 0,
        paperStyle,
        paperColor,
        label: '',
        bookmarked: false,
        bookmarkTitle: '',
        bookmarkColor: '#3b82f6',
      };

      const insertIdx = activeDoc.currentPageIndex + 1;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextPages = [...d.pages];
          nextPages.splice(insertIdx, 0, newPage);
          return {
            ...d,
            pages: nextPages,
            currentPageIndex: insertIdx,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc, pushHistory]
  );

  // Page structural operations: Reorder, Duplicate, Delete, Rotate, Bookmark, Meta
  const handleJumpToPage = useCallback(
    (pageIndex: number) => {
      if (!activeDoc) return;
      const clamped = Math.max(0, Math.min(activeDoc.pages.length - 1, pageIndex));
      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, currentPageIndex: clamped } : d))
      );

      if (activeDoc.layoutMode === 'continuous' && viewMode !== 'presentation') {
        requestAnimationFrame(() => {
          const el = workspaceScrollRef.current?.querySelector(
            `[data-page-index="${clamped}"]`
          );
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    },
    [activeDoc, viewMode]
  );

  const handleReorderPage = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (!activeDoc || toIdx < 0 || toIdx >= activeDoc.pages.length || fromIdx === toIdx) {
        return;
      }
      pushHistory(activeDoc);
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextPages = [...d.pages];
          const [moved] = nextPages.splice(fromIdx, 1);
          nextPages.splice(toIdx, 0, moved);
          return {
            ...d,
            pages: nextPages,
            currentPageIndex: toIdx,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc, pushHistory]
  );

  const handleDuplicatePage = useCallback(
    (pageIndex: number) => {
      if (!activeDoc) return;
      const srcPage = activeDoc.pages[pageIndex];
      if (!srcPage) return;
      pushHistory(activeDoc);

      const newPageId = `page-${crypto.randomUUID()}`;
      const clonedPage: PageDescriptor = {
        ...structuredClone(srcPage),
        id: newPageId,
        label: srcPage.label ? `${srcPage.label} (Copy)` : '',
      };

      const clonedAnns = structuredClone(activeDoc.annotationsByPage[srcPage.id] ?? []).map(
        (ann) => ({
          ...ann,
          id: `${ann.type}-${crypto.randomUUID()}`,
        })
      );

      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextPages = [...d.pages];
          nextPages.splice(pageIndex + 1, 0, clonedPage);
          return {
            ...d,
            pages: nextPages,
            annotationsByPage: {
              ...d.annotationsByPage,
              [newPageId]: clonedAnns,
            },
            currentPageIndex: pageIndex + 1,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc, pushHistory]
  );

  const handleDeletePage = useCallback(
    (pageIndex: number) => {
      if (!activeDoc || activeDoc.pages.length <= 1) return;
      const removed = activeDoc.pages[pageIndex];
      if (!removed) return;
      pushHistory(activeDoc);

      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextPages = d.pages.filter((_, i) => i !== pageIndex);
          const nextAnns = { ...d.annotationsByPage };
          delete nextAnns[removed.id];
          return {
            ...d,
            pages: nextPages,
            annotationsByPage: nextAnns,
            currentPageIndex: Math.min(d.currentPageIndex, nextPages.length - 1),
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc, pushHistory]
  );

  const handleRotatePage = useCallback(
    (pageIndex: number, clockwise: boolean) => {
      if (!activeDoc) return;
      const target = activeDoc.pages[pageIndex];
      if (!target) return;
      pushHistory(activeDoc);

      const { width: oldW, height: oldH } = getOrientedPageDimensions(target);
      const nextRot = (((target.rotation + (clockwise ? 90 : 270)) % 360) as
        | 0
        | 90
        | 180
        | 270);
      const oldAnns = activeDoc.annotationsByPage[target.id] ?? [];
      const rotatedAnns = rotatePageAnnotations90(oldAnns, oldW, oldH, clockwise);

      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextPages = d.pages.map((p, idx) =>
            idx === pageIndex ? { ...p, rotation: nextRot } : p
          );
          return {
            ...d,
            pages: nextPages,
            annotationsByPage: {
              ...d.annotationsByPage,
              [target.id]: rotatedAnns,
            },
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc, pushHistory]
  );

  const handleToggleBookmark = useCallback(
    (pageIndex: number) => {
      if (!activeDoc) return;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          return {
            ...d,
            pages: d.pages.map((p, idx) =>
              idx === pageIndex
                ? {
                    ...p,
                    bookmarked: !p.bookmarked,
                    bookmarkTitle: p.bookmarkTitle || p.label || `Page ${idx + 1}`,
                  }
                : p
            ),
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc]
  );

  const handleUpdatePageMeta = useCallback(
    (pageIndex: number, patch: Partial<PageDescriptor>) => {
      if (!activeDoc) return;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          return {
            ...d,
            pages: d.pages.map((p, idx) => (idx === pageIndex ? { ...p, ...patch } : p)),
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc]
  );

  // Zoom & Fit helpers
  const handleChangeZoom = useCallback(
    (zoom: number) => {
      if (!activeDoc) return;
      const clamped = Math.max(0.25, Math.min(4.0, +zoom.toFixed(2)));
      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, zoom: clamped } : d))
      );
    },
    [activeDoc]
  );

  const handleFitWidth = useCallback(() => {
    if (!activeDoc || !workspaceScrollRef.current) return;
    const page = activeDoc.pages[activeDoc.currentPageIndex];
    if (!page) return;
    const { width } = getOrientedPageDimensions(page);
    const availW = workspaceScrollRef.current.clientWidth - 48;
    handleChangeZoom(availW / width);
  }, [activeDoc, handleChangeZoom]);

  const handleFitPage = useCallback(() => {
    if (!activeDoc || !workspaceScrollRef.current) return;
    const page = activeDoc.pages[activeDoc.currentPageIndex];
    if (!page) return;
    const { width, height } = getOrientedPageDimensions(page);
    const availW = workspaceScrollRef.current.clientWidth - 48;
    const availH = workspaceScrollRef.current.clientHeight - 48;
    handleChangeZoom(Math.min(availW / width, availH / height));
  }, [activeDoc, handleChangeZoom]);

  // Selection Object Manipulation Actions (Duplicate, Copy, Paste, Group, Ungroup, Lock, Z-Order, Delete, Category)
  const handleDuplicateSelected = useCallback(() => {
    if (!selectedState.pageId || selectedState.ids.length === 0) return;
    const idSet = new Set(selectedState.ids);
    const newIds: string[] = [];
    const newGroupId =
      selectedState.ids.length > 1 ? `group-${crypto.randomUUID()}` : undefined;

    commitPageAnnotations(
      selectedState.pageId,
      (prev) => {
        const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
        const clones: AnnotationItem[] = [];
        prev.forEach((item, idx) => {
          if (idSet.has(item.id)) {
            const shifted = translateAnnotation(structuredClone(item), 18, 18);
            const cid = `${item.type}-${crypto.randomUUID()}`;
            newIds.push(cid);
            clones.push({
              ...shifted,
              id: cid,
              groupId: item.groupId ? newGroupId : undefined,
              zIndex: maxZ + idx + 1,
            });
          }
        });
        return [...prev, ...clones];
      },
      true
    );
    setSelectedState({ pageId: selectedState.pageId, ids: newIds });
  }, [selectedState, commitPageAnnotations]);

  const handleCopySelected = useCallback(() => {
    if (!activeDoc || !selectedState.pageId || selectedState.ids.length === 0) return;
    const list = activeDoc.annotationsByPage[selectedState.pageId] ?? [];
    const set = new Set(selectedState.ids);
    clipboardRef.current = structuredClone(list.filter((i) => set.has(i.id)));
    showToast(`${clipboardRef.current.length} ${t(language, 'selectedItems')} copied.`);
  }, [activeDoc, selectedState, language, showToast]);

  const handlePasteClipboard = useCallback(() => {
    if (!activeDoc || clipboardRef.current.length === 0) return;
    const targetPage = activeDoc.pages[activeDoc.currentPageIndex];
    if (!targetPage) return;

    const newIds: string[] = [];
    commitPageAnnotations(
      targetPage.id,
      (prev) => {
        const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
        const pasted = clipboardRef.current.map((src, i) => {
          const shifted = translateAnnotation(structuredClone(src), 20, 20);
          const id = `${src.type}-${crypto.randomUUID()}`;
          newIds.push(id);
          return {
            ...shifted,
            id,
            locked: false,
            zIndex: maxZ + i + 1,
          };
        });
        return [...prev, ...pasted];
      },
      true
    );
    setSelectedState({ pageId: targetPage.id, ids: newIds });
    setToolSettings((s) => ({ ...s, activeTool: 'select' }));
  }, [activeDoc, commitPageAnnotations]);

  const handleGroupSelected = useCallback(() => {
    if (!selectedState.pageId || selectedState.ids.length < 2) return;
    const gid = `group-${crypto.randomUUID()}`;
    const set = new Set(selectedState.ids);
    commitPageAnnotations(
      selectedState.pageId,
      (prev) =>
        prev.map((a) => (set.has(a.id) ? { ...a, groupId: gid, updatedAt: Date.now() } : a)),
      true
    );
  }, [selectedState, commitPageAnnotations]);

  const handleUngroupSelected = useCallback(() => {
    if (!selectedState.pageId || selectedState.ids.length === 0) return;
    const set = new Set(selectedState.ids);
    commitPageAnnotations(
      selectedState.pageId,
      (prev) =>
        prev.map((a) =>
          set.has(a.id) ? { ...a, groupId: undefined, updatedAt: Date.now() } : a
        ),
      true
    );
  }, [selectedState, commitPageAnnotations]);

  const handleToggleLockSelected = useCallback(() => {
    if (!activeDoc || !selectedState.pageId || selectedState.ids.length === 0) return;
    const set = new Set(selectedState.ids);
    const list = activeDoc.annotationsByPage[selectedState.pageId] ?? [];
    const allLocked = list.filter((a) => set.has(a.id)).every((a) => a.locked);
    commitPageAnnotations(
      selectedState.pageId,
      (prev) =>
        prev.map((a) =>
          set.has(a.id) ? { ...a, locked: !allLocked, updatedAt: Date.now() } : a
        ),
      true
    );
  }, [activeDoc, selectedState, commitPageAnnotations]);

  const handleLayerOrderSelected = useCallback(
    (dir: 'forward' | 'backward') => {
      if (!selectedState.pageId || selectedState.ids.length === 0) return;
      const set = new Set(selectedState.ids);
      commitPageAnnotations(
        selectedState.pageId,
        (prev) => {
          const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
          const minZ = prev.reduce((m, a) => Math.min(m, a.zIndex), 0);
          return prev.map((a) =>
            set.has(a.id)
              ? {
                  ...a,
                  zIndex: dir === 'forward' ? maxZ + 1 : minZ - 1,
                  updatedAt: Date.now(),
                }
              : a
          );
        },
        true
      );
    },
    [selectedState, commitPageAnnotations]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedState.pageId || selectedState.ids.length === 0) return;
    const set = new Set(selectedState.ids);
    commitPageAnnotations(
      selectedState.pageId,
      (prev) => prev.filter((a) => !set.has(a.id) || a.locked),
      true
    );
    setSelectedState({ pageId: '', ids: [] });
  }, [selectedState, commitPageAnnotations]);

  const handleSetCategorySelected = useCallback(
    (cat: StudyCategory) => {
      if (!selectedState.pageId || selectedState.ids.length === 0) return;
      const set = new Set(selectedState.ids);
      commitPageAnnotations(
        selectedState.pageId,
        (prev) =>
          prev.map((a) =>
            set.has(a.id) ? { ...a, studyCategory: cat, updatedAt: Date.now() } : a
          ),
        true
      );
    },
    [selectedState, commitPageAnnotations]
  );

  // Insert / Edit Mathematical Equation
  const handleMathModalSubmit = useCallback(
    (data: { latex: string; color: string; fontSize: number }) => {
      if (!mathModalTarget) return;
      const { pageId, x, y, existing } = mathModalTarget;

      if (existing) {
        commitPageAnnotations(
          pageId,
          (prev) =>
            prev.map((a) =>
              a.id === existing.id && a.type === 'math'
                ? {
                    ...a,
                    latex: data.latex,
                    color: data.color,
                    fontSize: data.fontSize,
                    width: Math.max(120, data.latex.length * data.fontSize * 0.45),
                    height: Math.max(48, data.fontSize * 3),
                    updatedAt: Date.now(),
                  }
                : a
            ),
          true
        );
      } else {
        const now = Date.now();
        const estW = Math.max(150, Math.min(340, data.latex.length * data.fontSize * 0.45));
        const estH = Math.max(54, data.fontSize * 3.1);
        commitPageAnnotations(
          pageId,
          (prev) => {
            const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
            const newMath: MathAnnotation = {
              id: `math-${crypto.randomUUID()}`,
              type: 'math',
              x: Math.max(8, x - estW / 2),
              y: Math.max(8, y - estH / 2),
              width: estW,
              height: estH,
              rotation: 0,
              opacity: 1,
              locked: false,
              studyCategory: toolSettings.studyCategory,
              zIndex: maxZ + 1,
              createdAt: now,
              updatedAt: now,
              latex: data.latex,
              color: data.color,
              backgroundColor: '#ffffff',
              backgroundOpacity: 0,
              fontSize: data.fontSize,
            };
            return [...prev, newMath];
          },
          true
        );
      }
      setToolSettings((s) => ({ ...s, activeTool: 'select' }));
    },
    [mathModalTarget, commitPageAnnotations, toolSettings.studyCategory]
  );

  // Insert Image onto Page
  const insertImageFile = useCallback(
    async (file: File, targetPageId?: string, px?: number, py?: number) => {
      if (!activeDoc) return;
      const page =
        activeDoc.pages.find((p) => p.id === targetPageId) ??
        activeDoc.pages[activeDoc.currentPageIndex];
      if (!page) return;

      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = reader.result as string;
        try {
          const img = await preloadAnnotationImage(dataUrl);
          const { width: pageW, height: pageH } = getOrientedPageDimensions(page);
          const maxInitW = Math.min(260, pageW * 0.55);
          const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
          const w = maxInitW;
          const h = Math.max(24, w * ratio);
          const x = px !== undefined ? Math.min(px, pageW - w - 8) : (pageW - w) / 2;
          const y = py !== undefined ? Math.min(py, pageH - h - 8) : (pageH - h) / 2;
          const now = Date.now();
          const newId = `img-${crypto.randomUUID()}`;

          commitPageAnnotations(
            page.id,
            (prev) => {
              const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
              const imgAnn: ImageAnnotation = {
                id: newId,
                type: 'image',
                x: Math.max(8, x),
                y: Math.max(8, y),
                width: w,
                height: h,
                rotation: 0,
                opacity: 1,
                locked: false,
                studyCategory: toolSettings.studyCategory,
                zIndex: maxZ + 1,
                createdAt: now,
                updatedAt: now,
                dataUrl,
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight,
              };
              return [...prev, imgAnn];
            },
            true
          );
          setSelectedState({ pageId: page.id, ids: [newId] });
          setToolSettings((s) => ({ ...s, activeTool: 'select' }));
        } catch {
          showToast('Unsupported image file.', 'error');
        }
      };
      reader.readAsDataURL(file);
    },
    [activeDoc, commitPageAnnotations, toolSettings.studyCategory, showToast]
  );

  // Create Sample Interactive AcroForm PDF Document
  const handleCreateSampleFillableForm = useCallback(async () => {
    try {
      const formBytes = await generateSampleFillableFormPdf();
      const docId = `doc-${crypto.randomUUID()}`;
      const pages = await parsePdfToPageDescriptors(docId, 'primary', formBytes);
      pages[0].label = 'Official AcroForm';
      pages[0].bookmarked = true;
      pages[0].bookmarkTitle = 'Registration & Signature Form';

      const now = Date.now();
      const formDoc: StudioDocument = {
        id: docId,
        name: 'MR1 Official Registration Form.pdf',
        createdAt: now,
        updatedAt: now,
        isNotebook: false,
        originalPdfBytes: formBytes,
        importedPdfs: {},
        pages,
        annotationsByPage: {},
        formValues: {},
        zoom: computeResponsiveFitZoom(pages[0]?.width || 595.28),
        currentPageIndex: 0,
        layoutMode: 'continuous',
      };
      setDocuments((prev) => [...prev, formDoc]);
      setActiveDocId(formDoc.id);
      setToolSettings((s) => ({ ...s, activeTool: 'select' }));
      showToast(
        language === 'ar'
          ? 'تم فتح نموذج PDF التفاعلي! املأ الحقول مباشرة أو أضف توقيعك وختمك الرسمي.'
          : 'Interactive AcroForm opened! Click any field to type, check boxes, or stamp & sign.'
      );
    } catch {
      showToast('Could not generate sample form.', 'error');
    }
  }, [language, showToast]);

  // Update Interactive AcroForm Field Value
  const handleChangeFormField = useCallback(
    (fieldName: string, value: string | boolean) => {
      if (!activeDoc) return;
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                formValues: { ...(d.formValues || {}), [fieldName]: value },
                updatedAt: Date.now(),
              }
            : d
        )
      );
    },
    [activeDoc]
  );

  // Place Signature or Official Stamp Image onto Current Page
  const handlePlaceSignatureOrStamp = useCallback(
    async (dataUrl: string, width: number, height: number) => {
      if (!activeDoc) return;
      const page = activeDoc.pages[activeDoc.currentPageIndex];
      if (!page) return;
      try {
        const img = await preloadAnnotationImage(dataUrl);
        const { width: pageW, height: pageH } = getOrientedPageDimensions(page);
        const x = Math.max(24, pageW - width - 64);
        const y = Math.max(24, pageH - height - 110);
        const now = Date.now();
        const newId = `sigimg-${crypto.randomUUID()}`;

        commitPageAnnotations(
          page.id,
          (prev) => {
            const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
            const sigAnn: ImageAnnotation = {
              id: newId,
              type: 'image',
              x,
              y,
              width,
              height,
              rotation: 0,
              opacity: 1,
              locked: false,
              studyCategory: 'none',
              zIndex: maxZ + 1,
              createdAt: now,
              updatedAt: now,
              dataUrl,
              naturalWidth: img.naturalWidth,
              naturalHeight: img.naturalHeight,
            };
            return [...prev, sigAnn];
          },
          true
        );
        setSelectedState({ pageId: page.id, ids: [newId] });
        setToolSettings((s) => ({ ...s, activeTool: 'select' }));
      } catch {
        showToast('Failed to place signature/stamp.', 'error');
      }
    },
    [activeDoc, commitPageAnnotations, showToast]
  );

  // Store OCR Recognized Spans & Text into Document State
  const handleApplyOcrResults = useCallback(
    (results: OcrPageResult[]) => {
      if (!activeDoc || results.length === 0) return;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const nextSpans = { ...(d.ocrSpansByPage || {}) };
          const nextTexts = { ...(d.ocrTextByPage || {}) };
          for (const res of results) {
            nextSpans[res.pageId] = res.spans;
            nextTexts[res.pageId] = res.text;
          }
          return {
            ...d,
            ocrSpansByPage: nextSpans,
            ocrTextByPage: nextTexts,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeDoc]
  );

  // Insert OCR Recognized Text onto Current Page as an Editable Text Box
  const handleInsertOcrTextBox = useCallback(
    (text: string) => {
      if (!activeDoc || !text.trim()) return;
      const page = activeDoc.pages[activeDoc.currentPageIndex];
      if (!page) return;
      const { width: pageW } = getOrientedPageDimensions(page);
      const isAr = /[\u0600-\u06FF]/.test(text);
      const now = Date.now();
      const newId = `ocrbox-${crypto.randomUUID()}`;

      commitPageAnnotations(
        page.id,
        (prev) => {
          const maxZ = prev.reduce((m, a) => Math.max(m, a.zIndex), 0);
          const box: TextAnnotation = {
            id: newId,
            type: 'text',
            x: 36,
            y: 48,
            width: Math.min(440, pageW - 72),
            height: 160,
            rotation: 0,
            opacity: 1,
            locked: false,
            studyCategory: 'important',
            zIndex: maxZ + 1,
            createdAt: now,
            updatedAt: now,
            text: text.trim(),
            fontFamily: isAr ? '"Cairo", sans-serif' : '"Inter", sans-serif',
            fontSize: 13,
            fontWeight: 'normal',
            fontStyle: 'normal',
            textDecoration: 'none',
            textAlign: isAr ? 'right' : 'left',
            direction: isAr ? 'rtl' : 'ltr',
            color: '#0f172a',
            backgroundColor: '#fefce8',
            backgroundOpacity: 0.94,
            borderColor: '#eab308',
            borderWidth: 1,
            borderRadius: 8,
          };
          return [...prev, box];
        },
        true
      );
      setSelectedState({ pageId: page.id, ids: [newId] });
      setToolSettings((s) => ({ ...s, activeTool: 'select' }));
    },
    [activeDoc, commitPageAnnotations]
  );

  // Save Collaborative Edits on a Shared Link Document
  const handleSaveSharedEdits = useCallback(async () => {
    if (!activeDoc?.sharedFromToken) return;
    try {
      const ok = await saveSharedDocumentEdits(activeDoc);
      if (ok) {
        showToast(
          language === 'ar'
            ? 'تم حفظ التعديلات المشتركة في السحابة بنجاح!'
            : 'Collaborative changes saved to shared cloud document!'
        );
      } else {
        showToast('Collaborative editing is disabled on this link.', 'error');
      }
    } catch {
      showToast('Failed to save shared edits.', 'error');
    }
  }, [activeDoc, language, showToast]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    if (activeMainModule === 'exam') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (viewMode !== 'normal') {
          setViewMode('normal');
          return;
        }
        setSelectedState({ pageId: '', ids: [] });
        return;
      }

      if (isTyping) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePasteClipboard();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedState.ids.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (
        activeDoc &&
        (viewMode === 'presentation' || activeDoc.layoutMode === 'single')
      ) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          handleJumpToPage(activeDoc.currentPageIndex + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          handleJumpToPage(activeDoc.currentPageIndex - 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    viewMode,
    activeDoc,
    selectedState.ids.length,
    handleUndo,
    handleRedo,
    handleCopySelected,
    handlePasteClipboard,
    handleDuplicateSelected,
    handleGroupSelected,
    handleUngroupSelected,
    handleDeleteSelected,
    handleJumpToPage,
    activeMainModule,
  ]);

  // Ctrl/Cmd + Wheel Smooth Zoom & Two-Finger Touch Pinch Zoom
  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && activeDoc) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      handleChangeZoom(activeDoc.zoom + delta);
    }
  };

  const handleTouchMovePinch = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && activeDoc) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchDistRef.current !== null) {
        const ratio = dist / pinchDistRef.current;
        if (Math.abs(ratio - 1) > 0.02) {
          handleChangeZoom(activeDoc.zoom * ratio);
          pinchDistRef.current = dist;
        }
      } else {
        pinchDistRef.current = dist;
      }
    }
  };

  const handleTouchEndPinch = () => {
    pinchDistRef.current = null;
  };

  // Drag & Drop File Handler
  const handleDropFiles = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (file.name.toLowerCase().endsWith('.mr1studio')) {
      try {
        const loadedDoc = await parseProjectFile(file);
        setDocuments((prev) => [...prev, loadedDoc]);
        setActiveDocId(loadedDoc.id);
        showToast(`Opened project "${loadedDoc.name}".`);
      } catch {
        showToast('Invalid .mr1studio file.', 'error');
      }
      return;
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      await openPdfFile(file);
      return;
    }

    if (file.type.startsWith('image/')) {
      await insertImageFile(file);
    }
  };

  // Export & Project Save Handlers
  const handleExportPdf = async (mode: ExportMode, pageIndices: number[]) => {
    if (!activeDoc) return;
    setIsExporting(true);
    setExportProgress({ current: 0, total: pageIndices.length });
    try {
      const pdfBytes = await exportStudioPdf(activeDoc, {
        mode,
        pageIndices,
        onProgress: (current, total) => setExportProgress({ current, total }),
      });
      const baseName = activeDoc.name.replace(/\.pdf$/i, '');
      const suffix = mode === 'flattened' ? '-flattened.pdf' : '-edited.pdf';
      triggerBlobDownload(
        new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `${baseName}${suffix}`
      );
      setIsExportModalOpen(false);
      showToast('PDF exported cleanly.');
    } catch (err) {
      console.error(err);
      showToast('Failed to export PDF.', 'error');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadOriginalPdf = () => {
    if (!activeDoc?.originalPdfBytes) return;
    const baseName = activeDoc.name.endsWith('.pdf')
      ? activeDoc.name
      : `${activeDoc.name}.pdf`;
    triggerBlobDownload(
      new Blob([activeDoc.originalPdfBytes.slice().buffer as ArrayBuffer], {
        type: 'application/pdf',
      }),
      `Original-${baseName}`
    );
  };

  const handleSaveProjectFile = () => {
    if (!activeDoc) return;
    const blob = serializeProjectFile(activeDoc);
    const baseName = activeDoc.name.replace(/\.pdf$/i, '');
    triggerBlobDownload(blob, `${baseName}.mr1studio`);
    showToast('Saved editable .mr1studio project.');
  };

  const handleCloseDocTab = (docId: string) => {
    releaseDocumentPdfCache(docId);
    historyRef.current.delete(docId);
    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.id !== docId);
      if (activeDoc?.id === docId) {
        setActiveDocId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const pagesToRender = useMemo(() => {
    if (!activeDoc) return [];
    if (viewMode === 'presentation' || activeDoc.layoutMode === 'single') {
      const p = activeDoc.pages[activeDoc.currentPageIndex];
      return p ? [{ page: p, index: activeDoc.currentPageIndex }] : [];
    }
    return activeDoc.pages.map((page, index) => ({ page, index }));
  }, [activeDoc, viewMode]);

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingFile) setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDropFiles}
      className="h-[100dvh] w-screen flex flex-col bg-studio-100 dark:bg-studio-950 text-studio-900 dark:text-studio-100 overflow-hidden relative"
    >
      {/* Hidden File Inputs */}
      <input
        ref={openPdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openPdfFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={importPagesInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importPdfPagesIntoActive(f);
          e.target.value = '';
        }}
      />
      <input
        ref={openProjectInputRef}
        type="file"
        accept=".mr1studio,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            try {
              const doc = await parseProjectFile(f);
              setDocuments((prev) => [...prev, doc]);
              setActiveDocId(doc.id);
              showToast(`Opened project "${doc.name}".`);
            } catch {
              showToast('Could not open .mr1studio file.', 'error');
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={insertImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            insertImageFile(
              f,
              pendingImagePoint?.pageId,
              pendingImagePoint?.x,
              pendingImagePoint?.y
            );
          }
          setPendingImagePoint(null);
          e.target.value = '';
        }}
      />

      {/* Drag & Drop Fullscreen Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-blue-600/20 backdrop-blur-sm border-4 border-dashed border-blue-500 m-3 rounded-3xl flex flex-col items-center justify-center pointer-events-none">
          <div className="bg-studio-900/95 text-white px-8 py-6 rounded-2xl shadow-floating flex flex-col items-center gap-2">
            <UploadCloud className="w-10 h-10 text-blue-400 animate-bounce" />
            <p className="text-base font-semibold">{t(language, 'dropPdfHere')}</p>
            <p className="text-xs text-studio-300">{t(language, 'dropSubtitle')}</p>
          </div>
        </div>
      )}

      {/* Toast Feedback Pill */}
      {toast && (
        <div
          className={`fixed top-14 right-4 z-50 px-3.5 py-2 rounded-xl shadow-floating border text-xs font-medium flex items-center gap-2 transition-all ${
            toast.kind === 'error'
              ? 'bg-red-950/95 border-red-500/40 text-red-200'
              : 'bg-studio-900/95 border-white/15 text-white'
          }`}
        >
          {toast.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Studio Top Bar & Document Tabs */}
      <TopBar
        activeMainModule={activeMainModule}
        onChangeMainModule={setActiveMainModule}
        onJumpToLinkedExam={(examId) => {
          setActiveExamId(examId);
          setActiveMainModule('exam');
        }}
        documents={documents}
        activeDoc={activeDoc}
        language={language}
        theme={theme}
        viewMode={viewMode}
        isFullscreen={isFullscreen}
        isSaving={isSaving}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onSelectDocTab={(id) => {
          setActiveDocId(id);
          setSelectedState({ pageId: '', ids: [] });
        }}
        onCloseDocTab={handleCloseDocTab}
        onRenameDoc={(id, newName) =>
          setDocuments((prev) =>
            prev.map((d) => (d.id === id ? { ...d, name: newName, updatedAt: Date.now() } : d))
          )
        }
        onTriggerOpenPdf={() => openPdfInputRef.current?.click()}
        onOpenNewNotebookModal={() => setIsNotebookModalOpen(true)}
        onJumpToPage={handleJumpToPage}
        onChangeZoom={handleChangeZoom}
        onFitWidth={handleFitWidth}
        onFitPage={handleFitPage}
        onToggleLayoutMode={(mode: PageLayoutMode) => {
          if (!activeDoc) return;
          setDocuments((prev) =>
            prev.map((d) => (d.id === activeDoc.id ? { ...d, layoutMode: mode } : d))
          );
        }}
        onRotateCurrentPage={() => {
          if (activeDoc) handleRotatePage(activeDoc.currentPageIndex, true);
        }}
        onChangeViewMode={(mode) => {
          setViewMode(mode);
          if (mode === 'presentation') {
            setSelectedState({ pageId: '', ids: [] });
          }
        }}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onToggleLanguage={() => setLanguage((prev) => (prev === 'en' ? 'ar' : 'en'))}
        onPrint={() => {
          if (activeDoc) printStudioDocument(activeDoc);
        }}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        cloudUserEmail={cloudUser?.email ?? null}
        onOpenCloudModal={() => setIsCloudModalOpen(true)}
        onOpenOcrModal={() => setIsOcrModalOpen(true)}
        onOpenSignatureModal={() => setIsSignatureModalOpen(true)}
        onCreateSampleForm={handleCreateSampleFillableForm}
        onSaveSharedEdits={handleSaveSharedEdits}
      />

      {activeMainModule === 'exam' ? (
        <ExamDesignerWorkspace
          language={language}
          examProjects={examProjects}
          activeExamId={activeExamId}
          openStudioDocuments={documents}
          onChangeExamProjects={(updater, nextActiveId) => {
            setExamProjects((prev) => {
              const updated = updater(prev);
              if (nextActiveId !== undefined) {
                setActiveExamId(nextActiveId);
              }
              return updated;
            });
          }}
          onSelectActiveExam={(examId) => setActiveExamId(examId)}
          onOpenGeneratedExamInPdfEditor={(generatedDoc) => {
            setDocuments((prev) => [...prev, generatedDoc]);
            setActiveDocId(generatedDoc.id);
            setActiveMainModule('pdf');
            showToast(
              language === 'ar'
                ? 'تم فتح الامتحان في محرر الـ PDF — يمكنك الآن الرسم والتوقيع وإضافة الأختام!'
                : 'Opened exam in MR1 PDF Editor!'
            );
          }}
        />
      ) : (
      <>
      {/* Shared Cloud Banner */}
      {activeDoc?.sharedFromToken && viewMode === 'normal' && (
        <div className="bg-emerald-700 text-white text-xs py-1.5 px-4 text-center font-medium shrink-0">
          {language === 'ar'
            ? 'أنت تستعرض ملفاً مشتركاً عبر السحابة — يمكنك إضافة تعليقاتك وحفظها إذا كان التحرير المشترك مفعّلاً.'
            : 'Viewing shared cloud document — add comments or save collaborative edits when enabled.'}
        </div>
      )}

      {/* Contextual Mode Banner (Edit PDF Text or Presentation Hint) */}
      {activeDoc && viewMode === 'normal' && toolSettings.activeTool === 'editPdfText' && (
        <div className="bg-blue-600 text-white text-xs py-1.5 px-4 text-center font-medium shrink-0">
          {t(language, 'editPdfTextBanner')}
        </div>
      )}
      {activeDoc && viewMode === 'presentation' && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 px-4 py-1 rounded-full bg-black/70 text-white/80 text-[11px] pointer-events-none">
          {t(language, 'laserPointerHint')}
        </div>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Studio Navigator Sidebar */}
        {activeDoc && viewMode === 'normal' && (
          <LeftSidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            activeTab={sidebarTab}
            onChangeTab={setSidebarTab}
            doc={activeDoc}
            language={language}
            onJumpToPage={handleJumpToPage}
            onReorderPage={handleReorderPage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onRotatePage={handleRotatePage}
            onToggleBookmark={handleToggleBookmark}
            onUpdatePageMeta={handleUpdatePageMeta}
            onOpenInsertPageModal={() => setIsInsertPageModalOpen(true)}
            onTriggerImportPdfPages={() => importPagesInputRef.current?.click()}
            onSelectAnnotationFromList={(pageIndex, pageId, annId) => {
              handleJumpToPage(pageIndex);
              setSelectedState({ pageId, ids: [annId] });
              setToolSettings((s) => ({ ...s, activeTool: 'select' }));
            }}
            onHighlightSearchMatch={(pageIndex, rect) => {
              if (pageIndex < 0 || !rect) {
                setSearchMatchHighlight(null);
              } else {
                setSearchMatchHighlight({ pageIndex, rects: [rect] });
              }
            }}
          />
        )}

        {/* Central PDF & Digital Ink Canvas Stage */}
        <main
          ref={workspaceScrollRef}
          onWheel={handleWheelZoom}
          onTouchMove={handleTouchMovePinch}
          onTouchEnd={handleTouchEndPinch}
          className={`flex-1 overflow-auto relative ${
            viewMode === 'presentation'
              ? 'bg-black flex items-center justify-center p-2 sm:p-4'
              : 'bg-studio-200/75 dark:bg-studio-950 px-2 sm:px-8 py-4 sm:py-8 pb-24 sm:pb-28'
          }`}
        >
          {!activeDoc ? (
            /* Empty Launchpad State when all tabs are closed */
            <div className="max-w-xl mx-auto mt-4 sm:mt-14 p-5 sm:p-8 rounded-3xl bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-800 shadow-floating text-center space-y-5 sm:space-y-6">
              <div className="w-14 h-14 rounded-2xl bg-studio-950 dark:bg-white text-white dark:text-studio-950 font-bold text-xl flex items-center justify-center mx-auto shadow-md">
                MR1
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-bold tracking-tight">
                  {t(language, 'welcomeHeading')}
                </h1>
                <p className="text-xs text-studio-500 dark:text-studio-400 leading-relaxed max-w-md mx-auto">
                  {t(language, 'welcomeSub')}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openPdfInputRef.current?.click()}
                  className="p-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-all"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>{t(language, 'openPdf')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsNotebookModalOpen(true)}
                  className="p-4 rounded-2xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all"
                >
                  <FilePlus className="w-4 h-4 text-emerald-500" />
                  <span>{t(language, 'newNotebook')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMainModule('exam')}
                  className="sm:col-span-2 p-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 transition-all"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>تصميم الامتحانات — إنشاء أوراق امتحانات رسمية واحترافية</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateSampleFillableForm}
                  className="p-3.5 rounded-2xl border border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60 font-medium text-xs flex items-center justify-center gap-2"
                >
                  <ClipboardList className="w-4 h-4 text-indigo-500" />
                  <span>{t(language, 'sampleFormPdf')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCloudModalOpen(true)}
                  className="p-3.5 rounded-2xl border border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60 font-medium text-xs flex items-center justify-center gap-2"
                >
                  <Cloud className="w-4 h-4 text-blue-500" />
                  <span>{t(language, 'cloudAccount')}</span>
                </button>
                <button
                  type="button"
                  onClick={loadSampleGuideDocument}
                  className="p-3.5 rounded-2xl border border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60 font-medium text-xs flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>{t(language, 'sampleGuide')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openProjectInputRef.current?.click()}
                  className="p-3.5 rounded-2xl border border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60 font-medium text-xs flex items-center justify-center gap-2"
                >
                  <BookOpen className="w-4 h-4 text-blue-500" />
                  <span>{t(language, 'openProjectFile')}</span>
                </button>
              </div>

              {!isRunningInsideAndroidApk() && (
                <a
                  href={ANDROID_APK_DOWNLOAD_URL}
                  download="MR1-PDF-Studio.apk"
                  className="w-full p-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{t(language, 'downloadAndroidApk')}</span>
                </a>
              )}

              <div className="pt-3 border-t border-studio-200 dark:border-studio-800 flex items-center justify-center gap-2 text-[11px] text-studio-400">
                <FileText className="w-3.5 h-3.5" />
                <span>{t(language, 'dropPdfHere')}</span>
              </div>
            </div>
          ) : (
            <div
              className={
                viewMode === 'presentation'
                  ? 'flex items-center justify-center'
                  : 'flex flex-col items-center gap-7'
              }
            >
              {pagesToRender.map(({ page, index }) => (
                <PageSurface
                  key={page.id}
                  doc={activeDoc}
                  page={page}
                  pageIndex={index}
                  zoom={activeDoc.zoom}
                  language={language}
                  viewMode={viewMode}
                  toolSettings={toolSettings}
                  selectedIds={
                    selectedState.pageId === page.id ? selectedState.ids : []
                  }
                  onSelectIds={(pid, ids) => setSelectedState({ pageId: pid, ids })}
                  searchHighlightRects={
                    searchMatchHighlight?.pageIndex === index
                      ? searchMatchHighlight.rects
                      : []
                  }
                  onCommitPageAnnotations={commitPageAnnotations}
                  onRequestMathModal={(pageId, x, y, existing) =>
                    setMathModalTarget({
                      pageId,
                      x,
                      y,
                      existing: existing?.type === 'math' ? existing : undefined,
                    })
                  }
                  onRequestImageAtPoint={(pageId, x, y) => {
                    setPendingImagePoint({ pageId, x, y });
                    insertImageInputRef.current?.click();
                  }}
                  onDuplicateSelected={handleDuplicateSelected}
                  onCopySelected={handleCopySelected}
                  onGroupSelected={handleGroupSelected}
                  onUngroupSelected={handleUngroupSelected}
                  onToggleLockSelected={handleToggleLockSelected}
                  onLayerOrderSelected={handleLayerOrderSelected}
                  onDeleteSelected={handleDeleteSelected}
                  onSetCategorySelected={handleSetCategorySelected}
                  onChangeFormField={handleChangeFormField}
                  onPageBecomeVisible={(visibleIdx) => {
                    if (
                      activeDoc.layoutMode === 'continuous' &&
                      visibleIdx !== activeDoc.currentPageIndex
                    ) {
                      setDocuments((prev) =>
                        prev.map((d) =>
                          d.id === activeDoc.id
                            ? { ...d, currentPageIndex: visibleIdx }
                            : d
                        )
                      );
                    }
                  }}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Quick Touch Scroll / Draw Pill (1-thumb PDF scrolling on phones!) */}
      {activeDoc && viewMode === 'normal' && (
        <button
          type="button"
          onClick={() =>
            handleUpdateToolSettings({
              activeTool: toolSettings.activeTool === 'hand' ? 'pen' : 'hand',
            })
          }
          className={`sm:hidden fixed end-3 z-30 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+4.1rem)] px-3 py-2 rounded-full shadow-floating border text-xs font-semibold flex items-center gap-1.5 transition-all ${
            toolSettings.activeTool === 'hand'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-studio-900/90 text-white border-white/15'
          }`}
        >
          {toolSettings.activeTool === 'hand' ? (
            <>
              <Hand className="w-3.5 h-3.5" />
              <span>{t(language, 'touchScrollMode')}</span>
            </>
          ) : (
            <>
              <PenTool className="w-3.5 h-3.5 text-blue-400" />
              <span>{t(language, 'touchDrawMode')}</span>
            </>
          )}
        </button>
      )}

      {/* Customizable Floating Drawing & Annotation Toolbar */}
      {activeDoc && viewMode === 'normal' && (
        <FloatingToolbar
          language={language}
          toolSettings={toolSettings}
          onUpdateSettings={handleUpdateToolSettings}
          onAddRecentColor={handleAddRecentColor}
          toolOrder={toolOrder}
          onChangeToolOrder={setToolOrder}
          dock={toolbarDock}
          onChangeDock={setToolbarDock}
          floatingPos={toolbarFloatingPos}
          onChangeFloatingPos={setToolbarFloatingPos}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onTriggerImageUpload={() => {
            setPendingImagePoint(null);
            insertImageInputRef.current?.click();
          }}
          onOpenSignatureModal={() => setIsSignatureModalOpen(true)}
        />
      )}
      </>
      )}

      {/* Advanced v2 Modals: Supabase Cloud Sync, Tesseract OCR, Signatures & Stamps */}
      <CloudSyncModal
        isOpen={isCloudModalOpen}
        language={language}
        user={cloudUser}
        activeDoc={activeDoc}
        onClose={() => setIsCloudModalOpen(false)}
        onOpenHydratedDoc={(cloudDoc) => {
          setDocuments((prev) => {
            const exists = prev.some((d) => d.id === cloudDoc.id);
            return exists
              ? prev.map((d) => (d.id === cloudDoc.id ? cloudDoc : d))
              : [...prev, cloudDoc];
          });
          setActiveDocId(cloudDoc.id);
        }}
        onUpdateActiveDocCloudMeta={(patch) => {
          if (!activeDoc) return;
          setDocuments((prev) =>
            prev.map((d) => (d.id === activeDoc.id ? { ...d, ...patch } : d))
          );
        }}
        onNotify={showToast}
      />

      <OcrScannerModal
        isOpen={isOcrModalOpen}
        doc={activeDoc}
        language={language}
        onClose={() => setIsOcrModalOpen(false)}
        onApplyOcrResults={handleApplyOcrResults}
        onInsertTextOnCurrentPage={handleInsertOcrTextBox}
        onNotify={showToast}
      />

      <SignatureStampModal
        isOpen={isSignatureModalOpen}
        language={language}
        user={cloudUser}
        onClose={() => setIsSignatureModalOpen(false)}
        onPlaceImageOverlay={handlePlaceSignatureOrStamp}
      />

      {/* Studio Modals */}
      <NewNotebookModal
        isOpen={isNotebookModalOpen}
        language={language}
        onClose={() => setIsNotebookModalOpen(false)}
        onCreate={createDigitalNotebook}
      />

      <InsertPageModal
        isOpen={isInsertPageModalOpen}
        language={language}
        onClose={() => setIsInsertPageModalOpen(false)}
        onInsert={handleInsertBlankPage}
      />

      <MathEquationModal
        isOpen={Boolean(mathModalTarget)}
        language={language}
        existingItem={mathModalTarget?.existing ?? null}
        onClose={() => setMathModalTarget(null)}
        onSubmit={handleMathModalSubmit}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        doc={activeDoc}
        language={language}
        isExporting={isExporting}
        exportProgress={exportProgress}
        onClose={() => setIsExportModalOpen(false)}
        onExportPdf={handleExportPdf}
        onDownloadOriginalPdf={handleDownloadOriginalPdf}
        onSaveProjectFile={handleSaveProjectFile}
        onTriggerOpenProjectFile={() => openProjectInputRef.current?.click()}
      />
    </div>
  );
};

export default App;
