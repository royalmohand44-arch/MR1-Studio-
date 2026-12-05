import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Loader2,
  Minus,
  Move,
  PanelLeft,
  Plus,
  Printer,
  Redo2,
  Settings2,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EXAM_TEMPLATES,
  ExamBorderStyle,
  ExamHeaderConfig,
  ExamManualDecorElement,
  ExamOutputVersion,
  ExamProject,
  ExamQuestion,
  ExamQuestionType,
  ExamTemplateId,
  QUESTION_TYPES_META,
  computeExamGradingSummary,
  createBlankExamProject,
  formatExamNumber,
  getQuestionEffectiveMarks,
} from '../../types/exam';
import { Language, StudioDocument } from '../../types/studio';
import {
  A4_WIDTH_PX,
  paginateExamProject,
} from '../../services/examPaginationService';
import {
  convertExamToStudioDocument,
  generateExamPdfBytes,
} from '../../services/examPdfService';
import { triggerBlobDownload } from '../../services/pdfExportService';
import {
  parseExamProjectFile,
  serializeExamProjectFile,
} from '../../services/storageService';
import { ExamPageCanvas } from './ExamPageCanvas';
import { NewExamWizardModal } from './NewExamWizardModal';
import { QuestionEditorModal } from './QuestionEditorModal';
import { ReferencePdfPanel } from './ReferencePdfPanel';

interface ExamDesignerWorkspaceProps {
  language: Language;
  examProjects: ExamProject[];
  activeExamId: string | null;
  openStudioDocuments: StudioDocument[];
  onChangeExamProjects: (
    updater: (prev: ExamProject[]) => ExamProject[],
    nextActiveId?: string | null
  ) => void;
  onSelectActiveExam: (examId: string) => void;
  onOpenGeneratedExamInPdfEditor: (doc: StudioDocument) => void;
}

function computeInitialExamZoom(): number {
  if (typeof window === 'undefined') return 0.92;
  const vw = window.innerWidth;
  if (vw < 640) {
    return +Math.max(0.4, Math.min(0.95, (vw - 24) / A4_WIDTH_PX)).toFixed(2);
  }
  if (vw < 1024) {
    return +Math.max(0.55, Math.min(1.0, (vw - 64) / A4_WIDTH_PX)).toFixed(2);
  }
  return 0.92;
}

export const ExamDesignerWorkspace: React.FC<ExamDesignerWorkspaceProps> = ({
  language,
  examProjects,
  activeExamId,
  openStudioDocuments,
  onChangeExamProjects,
  onSelectActiveExam,
  onOpenGeneratedExamInPdfEditor,
}) => {
  const isAr = language === 'ar';

  const activeProject = useMemo(
    () => examProjects.find((p) => p.id === activeExamId) || examProjects[0] || null,
    [examProjects, activeExamId]
  );

  const [zoom, setZoom] = useState<number>(computeInitialExamZoom);
  const [leftDrawerOpen, setLeftDrawerOpen] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [leftTab, setLeftTab] = useState<'questions' | 'thumbnails'>('questions');
  const [rightInspectorOpen, setRightInspectorOpen] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [referencePdfOpen, setReferencePdfOpen] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [marksBreakdownOpen, setMarksBreakdownOpen] = useState(false);

  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<ExamQuestion | null>(null);
  const [newQuestionType, setNewQuestionType] = useState<ExamQuestionType>('mcq');
  const [prefilledRefData, setPrefilledRefData] = useState<{
    text?: string;
    imageDataUrl?: string | null;
  }>({});

  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportStatusText, setExportStatusText] = useState('');
  const [renamingProjId, setRenamingProjId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  // Per-project Undo / Redo History
  const [undoMap, setUndoMap] = useState<Record<string, ExamProject[]>>({});
  const [redoMap, setRedoMap] = useState<Record<string, ExamProject[]>>({});

  const importExamInputRef = useRef<HTMLInputElement>(null);
  const logoUploadRef = useRef<HTMLInputElement>(null);
  const manualImgInputRef = useRef<HTMLInputElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Responsive auto-fit on orientation change for phones/tablets
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setZoom(computeInitialExamZoom());
      }
    };
    window.addEventListener('orientationchange', onResize);
    return () => window.removeEventListener('orientationchange', onResize);
  }, []);

  // Ensure at least one starter exam project exists when workspace opens
  useEffect(() => {
    if (examProjects.length === 0) {
      const starter = createBlankExamProject({ withStarterQuestions: true });
      onChangeExamProjects(() => [starter], starter.id);
    }
  }, [examProjects.length, onChangeExamProjects]);

  const commitActiveProjectChange = useCallback(
    (mutator: (proj: ExamProject) => ExamProject, recordUndo = true) => {
      if (!activeProject) return;
      const targetId = activeProject.id;

      if (recordUndo) {
        const snapshot = structuredClone(activeProject);
        setUndoMap((prev) => ({
          ...prev,
          [targetId]: [...(prev[targetId] || []).slice(-35), snapshot],
        }));
        setRedoMap((prev) => ({ ...prev, [targetId]: [] }));
      }

      onChangeExamProjects((prev) =>
        prev.map((p) => {
          if (p.id !== targetId) return p;
          const updated = mutator(structuredClone(p));
          updated.updatedAt = Date.now();
          return updated;
        })
      );
    },
    [activeProject, onChangeExamProjects]
  );

  const handleUndo = useCallback(() => {
    if (!activeProject) return;
    const stack = undoMap[activeProject.id] || [];
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const currentClone = structuredClone(activeProject);

    setUndoMap((prev) => ({
      ...prev,
      [activeProject.id]: stack.slice(0, -1),
    }));
    setRedoMap((prev) => ({
      ...prev,
      [activeProject.id]: [...(prev[activeProject.id] || []), currentClone],
    }));

    onChangeExamProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? previous : p))
    );
  }, [activeProject, undoMap, onChangeExamProjects]);

  const handleRedo = useCallback(() => {
    if (!activeProject) return;
    const stack = redoMap[activeProject.id] || [];
    if (stack.length === 0) return;
    const nextState = stack[stack.length - 1];
    const currentClone = structuredClone(activeProject);

    setRedoMap((prev) => ({
      ...prev,
      [activeProject.id]: stack.slice(0, -1),
    }));
    setUndoMap((prev) => ({
      ...prev,
      [activeProject.id]: [...(prev[activeProject.id] || []), currentClone],
    }));

    onChangeExamProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? nextState : p))
    );
  }, [activeProject, redoMap, onChangeExamProjects]);

  // Keyboard shortcuts for Undo / Redo inside Exam Designer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const paginatedPages = useMemo(() => {
    if (!activeProject) return [];
    return paginateExamProject(activeProject, activeProject.activeVersion);
  }, [activeProject]);

  const gradingSummary = useMemo(() => {
    if (!activeProject) return null;
    return computeExamGradingSummary(activeProject);
  }, [activeProject]);

  if (!activeProject || !gradingSummary) return null;

  const h = activeProject.header;
  const canUndo = (undoMap[activeProject.id]?.length || 0) > 0;
  const canRedo = (redoMap[activeProject.id]?.length || 0) > 0;

  const updateHeader = (patch: Partial<ExamHeaderConfig>) => {
    commitActiveProjectChange((proj) => {
      proj.header = { ...proj.header, ...patch };
      if (patch.examTitle) {
        proj.name = `${patch.examTitle} — ${proj.header.subject}`;
      }
      return proj;
    });
  };

  const handleApplyTemplate = (tplId: ExamTemplateId) => {
    const tpl = EXAM_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    commitActiveProjectChange((proj) => {
      proj.templateId = tpl.id;
      proj.header.accentColor = tpl.accentColor;
      proj.header.borderStyle = tpl.borderStyle;
      if (proj.header.direction === 'rtl') {
        proj.header.fontFamily = tpl.fontFamily;
      }
      proj.header.showGradingMirror = tpl.showGradingMirror;
      proj.header.showControlSecretBox = tpl.showControlSecretBox;
      return proj;
    });
  };

  const handleOpenAddQuestion = (qType: ExamQuestionType) => {
    setEditingQuestion(null);
    setNewQuestionType(qType);
    setPrefilledRefData({});
    setQuestionModalOpen(true);
    if (window.innerWidth < 1024) setLeftDrawerOpen(false);
  };

  const handleSaveQuestion = (savedQ: ExamQuestion) => {
    commitActiveProjectChange((proj) => {
      const idx = proj.questions.findIndex((q) => q.id === savedQ.id);
      if (idx >= 0) {
        proj.questions[idx] = savedQ;
      } else {
        proj.questions.push(savedQ);
      }
      return proj;
    });
  };

  const handleDuplicateQuestion = (qId: string) => {
    commitActiveProjectChange((proj) => {
      const idx = proj.questions.findIndex((q) => q.id === qId);
      if (idx < 0) return proj;
      const copy = structuredClone(proj.questions[idx]);
      copy.id = `q-${crypto.randomUUID()}`;
      copy.customNumber = '';
      if (copy.manualGeometry) {
        copy.manualGeometry.y += 40;
      }
      proj.questions.splice(idx + 1, 0, copy);
      return proj;
    });
  };

  const handleDeleteQuestion = (qId: string) => {
    commitActiveProjectChange((proj) => {
      proj.questions = proj.questions.filter((q) => q.id !== qId);
      return proj;
    });
  };

  const handleMoveQuestionOrder = (qId: string, dir: 'up' | 'down') => {
    commitActiveProjectChange((proj) => {
      const idx = proj.questions.findIndex((q) => q.id === qId);
      if (idx < 0) return proj;
      const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= proj.questions.length) return proj;
      const [moved] = proj.questions.splice(idx, 1);
      proj.questions.splice(targetIdx, 0, moved);
      return proj;
    });
  };

  const handleAddSection = () => {
    commitActiveProjectChange((proj) => {
      const n = proj.sections.length + 1;
      proj.sections.push({
        id: `sec-${crypto.randomUUID()}`,
        title:
          proj.header.direction === 'rtl'
            ? `القسم ${formatExamNumber(n, 'rtl')}: أسئلة إضافية`
            : `Section ${n}: Additional Questions`,
        instructions: '',
        showMarksSummary: true,
      });
      return proj;
    });
  };

  const handleAddManualDecor = (kind: ExamManualDecorElement['kind'], imgUrl?: string) => {
    commitActiveProjectChange((proj) => {
      proj.layoutMode = 'manual';
      const el: ExamManualDecorElement = {
        id: `dec-${crypto.randomUUID()}`,
        kind,
        pageIndex: 0,
        x: 240,
        y: 320,
        width: kind === 'divider' ? 320 : kind === 'image' ? 160 : 260,
        height: kind === 'divider' ? 20 : kind === 'image' ? 120 : 54,
        text:
          kind === 'text-box'
            ? proj.header.direction === 'rtl'
              ? 'ملاحظة أو عنوان مخصص (اسحب للتحريك)'
              : 'Custom Label Box'
            : kind === 'badge'
              ? proj.header.direction === 'rtl'
                ? 'نموذج (أ)'
                : 'Form (A)'
              : undefined,
        imageDataUrl: imgUrl,
        color: proj.header.accentColor,
        backgroundColor: kind === 'badge' ? '#eff6ff' : 'transparent',
        borderStyle: kind === 'divider' ? 'solid' : 'solid',
        fontSizePt: 12,
        bold: true,
        align: 'center',
      };
      proj.manualElements = [...(proj.manualElements || []), el];
      return proj;
    });
  };

  const handleExportPdfVersion = async (version: ExamOutputVersion) => {
    setExportMenuOpen(false);
    setIsExportingPdf(true);
    setExportStatusText(
      isAr ? 'جاري تجهيز ملف PDF عالي الدقة للطباعة...' : 'Generating print-ready A4 PDF...'
    );
    try {
      const pdfBytes = await generateExamPdfBytes(activeProject, version, (cur, tot) => {
        setExportStatusText(
          isAr ? `جاري تصدير صفحة ${cur} من ${tot}...` : `Rendering page ${cur}/${tot}...`
        );
      });
      const suffixMap: Record<ExamOutputVersion, string> = {
        student: 'Student-Exam',
        teacher: 'Teacher-Model-Answer',
        'answer-key': 'Official-Answer-Key',
        'answer-sheet': 'Student-Answer-Sheet',
      };
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const safeTitle = (h.examTitle || 'MR1-Exam').replace(/[\\/:*?"<>|]+/g, '-');
      triggerBlobDownload(blob, `${safeTitle}-${suffixMap[version]}.pdf`);
    } catch (err) {
      console.error('Exam PDF Export error:', err);
    } finally {
      setIsExportingPdf(false);
      setExportStatusText('');
    }
  };

  const handleSendToRegularPdfEditor = async () => {
    setExportMenuOpen(false);
    setIsExportingPdf(true);
    setExportStatusText(
      isAr ? 'جاري فتح الامتحان في محرر الـ PDF...' : 'Opening exam in MR1 PDF Editor...'
    );
    try {
      const studioDoc = await convertExamToStudioDocument(
        activeProject,
        activeProject.activeVersion,
        window.innerWidth < 768 ? 0.65 : 1.05
      );
      onOpenGeneratedExamInPdfEditor(studioDoc);
    } catch (err) {
      console.error('Open exam in PDF editor error:', err);
    } finally {
      setIsExportingPdf(false);
      setExportStatusText('');
    }
  };

  const handleExportExamJson = (proj: ExamProject) => {
    const blob = serializeExamProjectFile(proj);
    const safeName = (proj.name || 'MR1-Exam').replace(/[\\/:*?"<>|]+/g, '-');
    triggerBlobDownload(blob, `${safeName}.mr1exam.json`);
  };

  const handleImportExamJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseExamProjectFile(file);
      onChangeExamProjects((prev) => [imported, ...prev], imported.id);
    } catch (err) {
      console.error('Import exam project error:', err);
    }
    e.target.value = '';
  };

  const handleUploadHeaderLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateHeader({ logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadManualImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleAddManualDecor('image', reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="flex-1 flex flex-col overflow-hidden bg-studio-100 dark:bg-studio-950 relative"
    >
      {/* --- 1. TOP EXAM DESIGNER CONTROL RIBBON --- */}
      <div className="no-print shrink-0 bg-white dark:bg-studio-900 border-b border-studio-200 dark:border-studio-800 px-2.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 z-20">
        {/* Left Group: Drawer Toggle + Projects + New Exam + Undo/Redo */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setLeftDrawerOpen((v) => !v)}
            className={`p-2 rounded-xl border text-xs flex items-center gap-1.5 ${
              leftDrawerOpen
                ? 'border-blue-600/40 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
            }`}
            title={isAr ? 'بنك الأسئلة والمصغرات' : 'Questions & Thumbnails'}
          >
            <PanelLeft className="w-4 h-4" />
            <span className="hidden md:inline font-semibold">
              {isAr ? 'الأسئلة والصفحات' : 'Questions'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{isAr ? 'إنشاء امتحان جديد' : 'New Exam'}</span>
          </button>

          <button
            type="button"
            onClick={() => setProjectsModalOpen(true)}
            className="px-2.5 py-2 rounded-xl border border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-semibold flex items-center gap-1.5"
            title={isAr ? 'إدارة مشاريع الامتحانات المحفوظة' : 'Manage Saved Exam Projects'}
          >
            <FolderKanban className="w-4 h-4 text-amber-500" />
            <span className="hidden sm:inline max-w-[140px] truncate">{activeProject.name}</span>
            <span className="px-1.5 py-0.5 rounded bg-studio-200 dark:bg-studio-800 text-[10px]">
              {examProjects.length}
            </span>
          </button>

          {/* Undo / Redo */}
          <div className="flex items-center bg-studio-100 dark:bg-studio-800 rounded-xl p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-studio-700 disabled:opacity-35"
              title={isAr ? 'تراجع (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-studio-700 disabled:opacity-35"
              title={isAr ? 'إعادة (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Group: Layout Mode (Auto vs Manual) + Output Version Switcher */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Mode A (Auto) vs Mode B (Manual) */}
          <div className="flex items-center bg-studio-100 dark:bg-studio-800 p-0.5 rounded-xl text-[11px]">
            <button
              type="button"
              onClick={() =>
                commitActiveProjectChange((p) => {
                  p.layoutMode = 'auto';
                  return p;
                })
              }
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition-colors ${
                activeProject.layoutMode === 'auto'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-studio-600 dark:text-studio-300'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'تخطيط تلقائي' : 'Auto Layout'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                commitActiveProjectChange((p) => {
                  p.layoutMode = 'manual';
                  return p;
                })
              }
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition-colors ${
                activeProject.layoutMode === 'manual'
                  ? 'bg-fuchsia-600 text-white shadow-xs'
                  : 'text-studio-600 dark:text-studio-300'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصميم يدوي حر' : 'Manual Design'}</span>
            </button>
          </div>

          {/* 4-Version Switcher (Student / Teacher / Answer Key / Answer Sheet) */}
          <div className="flex items-center bg-studio-100 dark:bg-studio-800 p-0.5 rounded-xl text-[11px] overflow-x-auto max-w-full">
            {(
              [
                { id: 'student', ar: 'نسخة الطالب', en: 'Student' },
                { id: 'teacher', ar: 'نسخة المعلم', en: 'Teacher' },
                { id: 'answer-key', ar: 'نموذج الإجابة', en: 'Answer Key' },
                { id: 'answer-sheet', ar: 'ورقة الإجابة', en: 'Answer Sheet' },
              ] as { id: ExamOutputVersion; ar: string; en: string }[]
            ).map((ver) => (
              <button
                key={ver.id}
                type="button"
                onClick={() =>
                  commitActiveProjectChange((p) => {
                    p.activeVersion = ver.id;
                    return p;
                  }, false)
                }
                className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                  activeProject.activeVersion === ver.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-studio-600 dark:text-studio-300 hover:text-studio-900 dark:hover:text-white'
                }`}
              >
                {isAr ? ver.ar : ver.en}
              </button>
            ))}
          </div>
        </div>

        {/* Right Group: Zoom + Reference PDF + Header Settings + Open in PDF Editor + Export */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="hidden sm:flex items-center bg-studio-100 dark:bg-studio-800 rounded-xl px-1 py-0.5 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => +Math.max(0.35, z - 0.1).toFixed(2))}
              className="p-1 hover:bg-white dark:hover:bg-studio-700 rounded"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(computeInitialExamZoom())}
              className="px-1.5 font-mono text-[11px]"
              title={isAr ? 'ملاءمة الشاشة' : 'Fit Screen'}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => +Math.min(1.75, z + 0.1).toFixed(2))}
              className="p-1 hover:bg-white dark:hover:bg-studio-700 rounded"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReferencePdfOpen((v) => !v)}
            className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1 ${
              referencePdfOpen
                ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
            }`}
            title={isAr ? 'فتح ملف PDF مرجعي بجانب الامتحان' : 'Reference PDF'}
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden xl:inline">{isAr ? 'PDF مرجعي' : 'Reference PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRightInspectorOpen((v) => !v)}
            className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1 ${
              rightInspectorOpen
                ? 'border-blue-600/40 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
            }`}
            title={isAr ? 'إعدادات القالب والترويسة والشعار' : 'Header & Template Settings'}
          >
            <Settings2 className="w-4 h-4" />
            <span className="hidden xl:inline">{isAr ? 'الترويسة والقالب' : 'Header & Style'}</span>
          </button>

          {/* 1-Click Open in Regular MR1 PDF Studio Editor */}
          <button
            type="button"
            disabled={isExportingPdf}
            onClick={handleSendToRegularPdfEditor}
            className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            title={
              isAr
                ? 'توليد الامتحان وفتحه مباشرة في محرر الـ PDF للرسم والأختام والتوقيع والمشاركة السحابية'
                : 'Open generated exam directly in MR1 PDF Editor'
            }
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isAr ? 'فتح في محرر الـ PDF' : 'Open in PDF Editor'}</span>
          </button>

          {/* Export PDF Dropdown */}
          <div className="relative">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isAr ? 'تصدير / طباعة' : 'Export PDF'}</span>
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setExportMenuOpen(false)}
                />
                <div className="absolute end-0 top-11 z-40 w-72 rounded-2xl bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 shadow-floating p-2 space-y-1 text-xs">
                  <div className="px-2.5 py-1 text-[10.5px] font-bold text-studio-400">
                    {isAr ? 'تصدير PDF جاهز للطباعة (A4 عالي الدقة)' : 'Print-Ready A4 PDF Export'}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportPdfVersion('student')}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center justify-between"
                  >
                    <span>{isAr ? '📄 نسخة الطالب (بدون إجابات)' : 'Student Copy PDF'}</span>
                    <span className="text-[10px] text-blue-500">PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPdfVersion('teacher')}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center justify-between"
                  >
                    <span>{isAr ? '✅ نسخة المعلم (بنموذج الإجابة)' : 'Teacher Copy PDF'}</span>
                    <span className="text-[10px] text-emerald-500">PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPdfVersion('answer-key')}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center justify-between"
                  >
                    <span>{isAr ? '🔑 نموذج الإجابة المستقل' : 'Separate Answer Key PDF'}</span>
                    <span className="text-[10px] text-purple-500">PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPdfVersion('answer-sheet')}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center justify-between"
                  >
                    <span>{isAr ? '📝 ورقة إجابة منفصلة / بابل شيت' : 'Separate Answer Sheet PDF'}</span>
                    <span className="text-[10px] text-amber-500">PDF</span>
                  </button>

                  <div className="border-t border-studio-200 dark:border-studio-800 my-1" />

                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      window.print();
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center gap-2"
                  >
                    <Printer className="w-3.5 h-3.5 text-studio-500" />
                    <span>{isAr ? 'طباعة مباشرة عبر الطابعة (A4)' : 'Direct System Print'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExportExamJson(activeProject);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-start font-semibold flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isAr ? 'حفظ مشروع قابل للتعديل (.mr1exam)' : 'Export Editable Project'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* --- 2. AUTOMATIC GRADING STATUS BAR & MANUAL DESIGN QUICK TOOLS --- */}
      <div className="no-print shrink-0 bg-studio-50 dark:bg-studio-900/70 border-b border-studio-200 dark:border-studio-800 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 font-semibold">
            <span className="text-studio-500">
              {isAr ? 'إجمالي الأسئلة:' : 'Questions:'}{' '}
              <strong className="text-studio-900 dark:text-white">
                {formatExamNumber(activeProject.questions.length, h.direction)}
              </strong>
            </span>
            <span className="text-studio-300 dark:text-studio-700">|</span>
            <span className="text-studio-500">
              {isAr ? 'الصفحات (A4):' : 'A4 Pages:'}{' '}
              <strong className="text-studio-900 dark:text-white">
                {formatExamNumber(paginatedPages.length, h.direction)}
              </strong>
            </span>
            <span className="text-studio-300 dark:text-studio-700">|</span>
            <span className="text-studio-500">
              {isAr ? 'مجموع الدرجات المحسوب:' : 'Calculated Marks:'}{' '}
              <strong
                className={
                  gradingSummary.isBalanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }
              >
                {formatExamNumber(gradingSummary.calculatedTotal, h.direction)} /{' '}
                {formatExamNumber(gradingSummary.targetTotal, h.direction)}
              </strong>
            </span>
          </div>

          {gradingSummary.isBalanced ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'توزيع الدرجات متطابق تماماً' : 'Marks Balanced'}</span>
            </span>
          ) : (
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAr
                  ? `تنبيه: فارق الدرجات (${gradingSummary.difference > 0 ? '+' : ''}${gradingSummary.difference})`
                  : `Marks mismatch (${gradingSummary.difference > 0 ? '+' : ''}${gradingSummary.difference})`}
              </span>
              <button
                type="button"
                onClick={() => updateHeader({ totalMarks: gradingSummary.calculatedTotal })}
                className="underline font-bold hover:text-amber-900 dark:hover:text-white"
              >
                {isAr ? 'مطابقة الدرجة الكلية تلقائياً' : 'Sync Total'}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMarksBreakdownOpen((v) => !v)}
            className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold hover:underline"
          >
            {marksBreakdownOpen
              ? isAr
                ? 'إخفاء ملخص الدرجات'
                : 'Hide Breakdown'
              : isAr
                ? 'عرض ملخص توزيع الدرجات'
                : 'Mark Distribution'}
          </button>
        </div>

        {/* Manual Design Mode Toolbar */}
        {activeProject.layoutMode === 'manual' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-fuchsia-600 dark:text-fuchsia-400">
              {isAr ? 'أدوات التصميم الحر (اسحب أي عنصر على الورقة):' : 'Manual Elements:'}
            </span>
            <button
              type="button"
              onClick={() => handleAddManualDecor('text-box')}
              className="px-2 py-1 rounded-lg bg-fuchsia-600/15 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-semibold flex items-center gap-1"
            >
              <Type className="w-3 h-3" />
              <span>{isAr ? '+ نص حر' : '+ Text Box'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddManualDecor('badge')}
              className="px-2 py-1 rounded-lg bg-fuchsia-600/15 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-semibold"
            >
              {isAr ? '+ شارة نموذج (أ/ب)' : '+ Form Badge'}
            </button>
            <button
              type="button"
              onClick={() => handleAddManualDecor('divider')}
              className="px-2 py-1 rounded-lg bg-fuchsia-600/15 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-semibold flex items-center gap-1"
            >
              <Minus className="w-3 h-3" />
              <span>{isAr ? '+ فاصل' : '+ Divider'}</span>
            </button>
            <button
              type="button"
              onClick={() => manualImgInputRef.current?.click()}
              className="px-2 py-1 rounded-lg bg-fuchsia-600/15 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-semibold flex items-center gap-1"
            >
              <ImagePlus className="w-3 h-3" />
              <span>{isAr ? '+ صورة' : '+ Image'}</span>
            </button>
            <input
              ref={manualImgInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadManualImage}
              className="hidden"
            />
          </div>
        )}
      </div>

      {/* Expandable Mark Distribution Summary Drawer */}
      {marksBreakdownOpen && (
        <div className="no-print shrink-0 bg-white dark:bg-studio-900 border-b border-studio-200 dark:border-studio-800 px-4 py-2.5 flex flex-wrap gap-2 text-xs">
          {gradingSummary.bySection.map((sec) => (
            <div
              key={sec.sectionId}
              className="px-3 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 flex items-center gap-2"
            >
              <span className="font-bold truncate max-w-[200px]">{sec.sectionTitle}</span>
              <span className="text-[11px] text-studio-500">({sec.questionCount} أسئلة)</span>
              <span className="px-2 py-0.5 rounded bg-blue-600/15 text-blue-600 dark:text-blue-400 font-bold">
                {sec.marks} {isAr ? 'درجات' : 'pts'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Export Progress Toast */}
      {exportStatusText && (
        <div className="no-print fixed bottom-5 start-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-studio-900 text-white text-xs font-bold shadow-floating flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>{exportStatusText}</span>
        </div>
      )}

      {/* --- 3. MAIN 3-PANE EXAM STUDIO BODY --- */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Mobile Backdrop for Left Question Bank Drawer */}
        {leftDrawerOpen && (
          <div
            onClick={() => setLeftDrawerOpen(false)}
            className="no-print lg:hidden fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px]"
          />
        )}

        {/* LEFT PANEL: 15 Question Types + Sections Outline + Page Thumbnails */}
        {leftDrawerOpen && (
          <aside className="no-print fixed lg:static inset-y-0 start-0 z-40 lg:z-10 w-[86vw] max-w-[320px] lg:w-80 shrink-0 bg-white dark:bg-studio-900 border-e border-studio-200 dark:border-studio-800 flex flex-col h-full shadow-2xl lg:shadow-none">
            <div className="p-2 border-b border-studio-200 dark:border-studio-800 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setLeftTab('questions')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                  leftTab === 'questions'
                    ? 'bg-blue-600 text-white'
                    : 'text-studio-500 hover:bg-studio-100 dark:hover:bg-studio-800'
                }`}
              >
                {isAr ? 'إضافة وتنظيم الأسئلة' : 'Question Builder'}
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('thumbnails')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                  leftTab === 'thumbnails'
                    ? 'bg-blue-600 text-white'
                    : 'text-studio-500 hover:bg-studio-100 dark:hover:bg-studio-800'
                }`}
              >
                {isAr ? `الصفحات (${paginatedPages.length})` : `Pages (${paginatedPages.length})`}
              </button>
              <button
                type="button"
                onClick={() => setLeftDrawerOpen(false)}
                className="lg:hidden p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {leftTab === 'questions' ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {/* 15 Specialized Question Types */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-studio-500 flex items-center justify-between">
                    <span>
                      {isAr ? 'أضف سؤالاً جديداً (١٥ نوعاً):' : 'Add Question (15 Types):'}
                    </span>
                    <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUESTION_TYPES_META.map((qt) => (
                      <button
                        key={qt.type}
                        type="button"
                        onClick={() => handleOpenAddQuestion(qt.type)}
                        className="p-2 rounded-xl border border-studio-200 dark:border-studio-700 hover:border-blue-500 hover:bg-blue-600/8 text-start text-[11px] font-semibold leading-snug transition-colors flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <span className="line-clamp-2">{isAr ? qt.labelAr : qt.labelEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sections & Questions Outline */}
                <div className="space-y-2.5 pt-2 border-t border-studio-200 dark:border-studio-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-studio-500">
                      {isAr ? 'هيكل الأقسام والأسئلة:' : 'Exam Sections & Questions:'}
                    </span>
                    <button
                      type="button"
                      onClick={handleAddSection}
                      className="text-[11px] text-blue-600 dark:text-blue-400 font-bold hover:underline"
                    >
                      + {isAr ? 'قسم جديد' : 'Add Section'}
                    </button>
                  </div>

                  {activeProject.sections.map((sec) => {
                    const secQs = activeProject.questions.filter((q) => q.sectionId === sec.id);
                    return (
                      <div
                        key={sec.id}
                        className="rounded-xl border border-studio-200 dark:border-studio-700 bg-studio-50/60 dark:bg-studio-800/40 p-2 space-y-1.5"
                      >
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) =>
                              commitActiveProjectChange((p) => {
                                const found = p.sections.find((s) => s.id === sec.id);
                                if (found) found.title = e.target.value;
                                return p;
                              })
                            }
                            className="flex-1 bg-transparent text-xs font-bold outline-none select-text"
                          />
                          {activeProject.sections.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                commitActiveProjectChange((p) => {
                                  const fallbackId = p.sections.find((s) => s.id !== sec.id)?.id;
                                  p.sections = p.sections.filter((s) => s.id !== sec.id);
                                  if (fallbackId) {
                                    p.questions.forEach((q) => {
                                      if (q.sectionId === sec.id) q.sectionId = fallbackId;
                                    });
                                  }
                                  return p;
                                })
                              }
                              className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-1">
                          {secQs.map((q) => (
                            <div
                              key={q.id}
                              onClick={() => {
                                setEditingQuestion(q);
                                setQuestionModalOpen(true);
                              }}
                              className="px-2 py-1.5 rounded-lg bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 hover:border-blue-500 cursor-pointer flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate font-medium">{q.text}</span>
                              <span className="px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 font-bold shrink-0">
                                {getQuestionEffectiveMarks(q)}
                              </span>
                            </div>
                          ))}
                          {secQs.length === 0 && (
                            <div className="text-[10.5px] text-studio-400 px-1 py-1">
                              {isAr ? 'لا توجد أسئلة في هذا القسم بعد' : 'No questions in section'}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Page Thumbnails List */
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {paginatedPages.map((pg) => (
                  <button
                    key={pg.pageIndex}
                    type="button"
                    onClick={() => {
                      pageRefs.current[pg.pageIndex]?.scrollIntoView({ behavior: 'smooth' });
                      if (window.innerWidth < 1024) setLeftDrawerOpen(false);
                    }}
                    className="w-full p-3 rounded-xl border border-studio-200 dark:border-studio-700 hover:border-blue-500 bg-studio-50 dark:bg-studio-800/60 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-12 rounded bg-white border border-studio-300 shadow-xs flex items-center justify-center text-[11px] font-bold text-slate-800">
                        {formatExamNumber(pg.pageIndex + 1, h.direction)}
                      </div>
                      <div className="text-start">
                        <div className="font-bold">
                          {isAr ? `صفحة ${pg.pageIndex + 1} (A4)` : `A4 Page ${pg.pageIndex + 1}`}
                        </div>
                        <div className="text-[10.5px] text-studio-500">
                          {pg.items.filter((i) => i.kind !== 'section-banner').length}{' '}
                          {isAr ? 'عناصر أسئلة' : 'question items'}
                        </div>
                      </div>
                    </div>
                    <Layers className="w-4 h-4 text-studio-400" />
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* CENTER STAGE: LIVE MULTI-PAGE A4 EXAMINATION CANVAS */}
        <main className="flex-1 overflow-auto px-2 sm:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8 bg-studio-200/80 dark:bg-studio-950 print-exam-stage">
          {paginatedPages.map((pg) => (
            <div
              key={pg.pageIndex}
              ref={(el) => {
                pageRefs.current[pg.pageIndex] = el;
              }}
            >
              <ExamPageCanvas
                project={activeProject}
                page={pg}
                totalPages={paginatedPages.length}
                zoom={zoom}
                version={activeProject.activeVersion}
                selectedId={selectedElementId}
                onSelectId={setSelectedElementId}
                onEditHeader={() => setRightInspectorOpen(true)}
                onEditQuestion={(q) => {
                  setEditingQuestion(q);
                  setQuestionModalOpen(true);
                }}
                onDuplicateQuestion={handleDuplicateQuestion}
                onDeleteQuestion={handleDeleteQuestion}
                onMoveQuestionOrder={handleMoveQuestionOrder}
                onUpdateQuestionGeometry={(qId, geom) =>
                  commitActiveProjectChange((proj) => {
                    const found = proj.questions.find((q) => q.id === qId);
                    if (found) found.manualGeometry = geom;
                    return proj;
                  }, false)
                }
                onUpdateManualElement={(elId, patch) =>
                  commitActiveProjectChange((proj) => {
                    proj.manualElements = (proj.manualElements || []).map((el) =>
                      el.id === elId ? { ...el, ...patch } : el
                    );
                    return proj;
                  }, false)
                }
                onDeleteManualElement={(elId) =>
                  commitActiveProjectChange((proj) => {
                    proj.manualElements = (proj.manualElements || []).filter(
                      (el) => el.id !== elId
                    );
                    return proj;
                  })
                }
              />
            </div>
          ))}

          {/* Quick Bottom Add Question CTA */}
          <div className="no-print max-w-xl mx-auto pb-12 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenAddQuestion('mcq')}
              className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'إضافة سؤال جديد للامتحان' : 'Add Question'}</span>
            </button>
            <button
              type="button"
              onClick={handleAddSection}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 text-xs font-bold shadow-xs"
            >
              + {isAr ? 'إضافة قسم رئيسي جديد' : 'Add New Section'}
            </button>
          </div>
        </main>

        {/* RIGHT INSPECTOR: TEMPLATES, HEADER, LOGO, BORDERS, TYPOGRAPHY */}
        {rightInspectorOpen && (
          <>
            <div
              onClick={() => setRightInspectorOpen(false)}
              className="no-print xl:hidden fixed inset-0 z-30 bg-black/50"
            />
            <aside className="no-print fixed xl:static inset-y-0 end-0 z-40 xl:z-10 w-[88vw] max-w-[340px] xl:w-80 shrink-0 bg-white dark:bg-studio-900 border-s border-studio-200 dark:border-studio-800 flex flex-col h-full shadow-2xl xl:shadow-none">
              <div className="p-3 border-b border-studio-200 dark:border-studio-800 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <LayoutTemplate className="w-4 h-4 text-blue-500" />
                  <span>{isAr ? 'تخصيص القالب والترويسة والطباعة' : 'Template & Header Inspector'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRightInspectorOpen(false)}
                  className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
                {/* Template Switcher */}
                <div className="space-y-1.5">
                  <label className="font-bold text-[11px] text-studio-500">
                    {isAr ? 'القالب العام (٨ قوالب جاهزة):' : 'Exam Template:'}
                  </label>
                  <select
                    value={activeProject.templateId}
                    onChange={(e) => handleApplyTemplate(e.target.value as ExamTemplateId)}
                    className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-2 text-xs font-bold"
                  >
                    {EXAM_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {isAr ? t.nameAr : t.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Custom School / Ministry Logo */}
                <div className="p-2.5 rounded-xl bg-studio-50 dark:bg-studio-800/60 border border-studio-200 dark:border-studio-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[11px]">
                      {isAr ? 'شعار المؤسسة / المدرسة:' : 'Custom Logo:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => logoUploadRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold"
                    >
                      {isAr ? 'رفع شعار' : 'Upload Logo'}
                    </button>
                    <input
                      ref={logoUploadRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadHeaderLogo}
                      className="hidden"
                    />
                  </div>
                  {h.logoDataUrl && (
                    <div className="flex items-center justify-between pt-1">
                      <img src={h.logoDataUrl} alt="Logo" className="h-10 w-10 object-contain" />
                      <button
                        type="button"
                        onClick={() => updateHeader({ logoDataUrl: null })}
                        className="text-[11px] text-rose-500 font-semibold"
                      >
                        {isAr ? 'إزالة الشعار' : 'Remove'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Editable Header Fields */}
                <div className="space-y-2">
                  <div className="font-bold text-[11px] text-studio-500">
                    {isAr ? 'بيانات الترويسة الرسمية:' : 'Header Information:'}
                  </div>
                  {(
                    [
                      { key: 'examTitle', ar: 'عنوان الامتحان', en: 'Exam Title' },
                      { key: 'subject', ar: 'المادة الدراسية', en: 'Subject' },
                      { key: 'grade', ar: 'الصف الدراسي', en: 'Grade' },
                      { key: 'academicYear', ar: 'العام الدراسي', en: 'Academic Year' },
                      { key: 'duration', ar: 'زمن الامتحان', en: 'Duration' },
                      { key: 'examDate', ar: 'التاريخ', en: 'Date' },
                      { key: 'directorateName', ar: 'المديرية / المحافظة', en: 'Directorate' },
                      { key: 'administrationName', ar: 'الإدارة التعليمية', en: 'Administration' },
                      { key: 'institutionName', ar: 'المدرسة / المؤسسة', en: 'Institution' },
                      { key: 'teacherName', ar: 'اسم المعلم', en: 'Teacher Name' },
                    ] as { key: keyof ExamHeaderConfig; ar: string; en: string }[]
                  ).map((fld) => (
                    <div key={fld.key}>
                      <label className="block text-[10.5px] text-studio-500 mb-0.5">
                        {isAr ? fld.ar : fld.en}
                      </label>
                      <input
                        type="text"
                        value={String(h[fld.key] || '')}
                        onChange={(e) => updateHeader({ [fld.key]: e.target.value })}
                        className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-1.5 text-xs select-text"
                      />
                    </div>
                  ))}

                  <div>
                    <label className="block text-[10.5px] text-studio-500 mb-0.5">
                      {isAr ? 'الدرجة الكلية المستهدفة' : 'Target Total Marks'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={h.totalMarks}
                      onChange={(e) => updateHeader({ totalMarks: Number(e.target.value) })}
                      className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-1.5 text-xs font-bold select-text"
                    />
                  </div>
                </div>

                {/* Typography, Direction, Border & Color */}
                <div className="space-y-2.5 pt-2 border-t border-studio-200 dark:border-studio-800">
                  <div className="font-bold text-[11px] text-studio-500">
                    {isAr ? 'الخطوط والإطار والهوية البصرية:' : 'Typography & Borders:'}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10.5px] text-studio-500 mb-0.5">
                        {isAr ? 'نوع الخط' : 'Font Family'}
                      </label>
                      <select
                        value={h.fontFamily}
                        onChange={(e) =>
                          updateHeader({
                            fontFamily: e.target.value as ExamHeaderConfig['fontFamily'],
                          })
                        }
                        className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1.5 text-xs"
                      >
                        <option value="Amiri">Amiri (أميري رسمي)</option>
                        <option value="Cairo">Cairo (القاهرة)</option>
                        <option value="Tajawal">Tajawal (تجوال)</option>
                        <option value="Inter">Inter</option>
                        <option value="Merriweather">Merriweather</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10.5px] text-studio-500 mb-0.5">
                        {isAr ? 'نمط إطار الصفحة' : 'Page Frame'}
                      </label>
                      <select
                        value={h.borderStyle}
                        onChange={(e) =>
                          updateHeader({ borderStyle: e.target.value as ExamBorderStyle })
                        }
                        className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1.5 text-xs"
                      >
                        <option value="double">{isAr ? 'إطار مزدوج رسمي' : 'Double Official'}</option>
                        <option value="ornate">{isAr ? 'إطار مزخرف بالأركان' : 'Ornate Corners'}</option>
                        <option value="single">{isAr ? 'إطار مفرد' : 'Single Border'}</option>
                        <option value="minimal">{isAr ? 'نحيف للطباعة' : 'Minimal Hairline'}</option>
                        <option value="none">{isAr ? 'بدون إطار' : 'No Border'}</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px]">{isAr ? 'لون الهوية الرئيسي:' : 'Accent Color:'}</span>
                    <input
                      type="color"
                      value={h.accentColor}
                      onChange={(e) => updateHeader({ accentColor: e.target.value })}
                      className="w-8 h-7 rounded cursor-pointer border-0"
                    />
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={h.showGradingMirror}
                        onChange={(e) => updateHeader({ showGradingMirror: e.target.checked })}
                        className="accent-blue-600"
                      />
                      <span>{isAr ? 'إظهار جدول مرآة الدرجات بأعلى الورقة' : 'Show Grading Mirror Table'}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={h.showControlSecretBox}
                        onChange={(e) => updateHeader({ showControlSecretBox: e.target.checked })}
                        className="accent-blue-600"
                      />
                      <span>{isAr ? 'إظهار خانة الرقم السري للكنترول' : 'Show Secret Control Box'}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={h.showPageNumbers}
                        onChange={(e) => updateHeader({ showPageNumbers: e.target.checked })}
                        className="accent-blue-600"
                      />
                      <span>{isAr ? 'ترقيم تلقائي للصفحات (صفحة ١ من ...)' : 'Show Page Numbers'}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={h.showFooter}
                        onChange={(e) => updateHeader({ showFooter: e.target.checked })}
                        className="accent-blue-600"
                      />
                      <span>{isAr ? 'إظهار شريط التذييل السفلي' : 'Show Page Footer'}</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-[10.5px] text-studio-500 mb-0.5">
                      {isAr ? 'عبارة التذييل السفلي' : 'Footer Text'}
                    </label>
                    <input
                      type="text"
                      value={h.footerText}
                      onChange={(e) => updateHeader({ footerText: e.target.value })}
                      className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-1.5 text-xs select-text"
                    />
                  </div>
                </div>
              </div>
            </aside>
          </>
        )}

        {/* INTEGRATED REFERENCE PDF PANEL */}
        <ReferencePdfPanel
          isOpen={referencePdfOpen}
          language={language}
          openStudioDocuments={openStudioDocuments}
          onClose={() => setReferencePdfOpen(false)}
          onCreateQuestionFromReference={(refData) => {
            setEditingQuestion(null);
            setNewQuestionType('short-answer');
            setPrefilledRefData(refData);
            setQuestionModalOpen(true);
          }}
        />
      </div>

      {/* --- MODALS --- */}
      <NewExamWizardModal
        isOpen={wizardOpen}
        language={language}
        onClose={() => setWizardOpen(false)}
        onCreateExam={(newExam) => {
          onChangeExamProjects((prev) => [newExam, ...prev], newExam.id);
        }}
      />

      <QuestionEditorModal
        isOpen={questionModalOpen}
        language={language}
        direction={h.direction}
        sections={activeProject.sections}
        defaultSectionId={activeProject.sections[0]?.id || 'default'}
        initialType={newQuestionType}
        existingQuestion={editingQuestion}
        prefilledText={prefilledRefData.text}
        prefilledImage={prefilledRefData.imageDataUrl}
        onClose={() => {
          setQuestionModalOpen(false);
          setEditingQuestion(null);
          setPrefilledRefData({});
        }}
        onSave={handleSaveQuestion}
      />

      {/* Saved Exam Projects Management Modal (Create, Duplicate, Rename, Delete, Export, Import) */}
      {projectsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-amber-500" />
                <h2 className="text-sm font-bold">
                  {isAr
                    ? 'إدارة مشاريع الامتحانات المحفوظة تلقائياً'
                    : 'Saved Examination Projects Manager'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setProjectsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setProjectsModalOpen(false);
                  setWizardOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>{isAr ? 'إنشاء امتحان جديد' : 'Create New Exam'}</span>
              </button>

              <button
                type="button"
                onClick={() => importExamInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl border border-studio-300 dark:border-studio-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4 text-emerald-500" />
                <span>{isAr ? 'استيراد ملف مشروع (.mr1exam)' : 'Import Project File'}</span>
              </button>
              <input
                ref={importExamInputRef}
                type="file"
                accept=".json,.mr1exam"
                onChange={handleImportExamJson}
                className="hidden"
              />
            </div>

            <div className="space-y-2">
              {examProjects.map((ep) => {
                const isActive = ep.id === activeProject.id;
                return (
                  <div
                    key={ep.id}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      isActive
                        ? 'border-blue-600 bg-blue-600/8'
                        : 'border-studio-200 dark:border-studio-700'
                    }`}
                  >
                    <div
                      onClick={() => {
                        onSelectActiveExam(ep.id);
                        setProjectsModalOpen(false);
                      }}
                      className="flex-1 cursor-pointer space-y-0.5"
                    >
                      {renamingProjId === ep.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={renameVal}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenameVal(e.target.value)}
                          onBlur={() => {
                            if (renameVal.trim()) {
                              onChangeExamProjects((prev) =>
                                prev.map((p) =>
                                  p.id === ep.id ? { ...p, name: renameVal.trim() } : p
                                )
                              );
                            }
                            setRenamingProjId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full rounded bg-studio-100 dark:bg-studio-800 px-2 py-1 text-xs font-bold select-text"
                        />
                      ) : (
                        <div className="text-xs font-bold">{ep.name}</div>
                      )}
                      <div className="text-[10.5px] text-studio-500">
                        {ep.header.subject} • {ep.header.grade} • {ep.questions.length}{' '}
                        {isAr ? 'أسئلة' : 'questions'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingProjId(ep.id);
                          setRenameVal(ep.name);
                        }}
                        className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
                        title={isAr ? 'إعادة تسمية' : 'Rename'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const dup = structuredClone(ep);
                          dup.id = `exam-${crypto.randomUUID()}`;
                          dup.name = `${ep.name} (${isAr ? 'نسخة' : 'Copy'})`;
                          dup.updatedAt = Date.now();
                          onChangeExamProjects((prev) => [dup, ...prev], dup.id);
                        }}
                        className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800 text-emerald-500"
                        title={isAr ? 'تكرار المشروع' : 'Duplicate'}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportExamJson(ep)}
                        className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800 text-blue-500"
                        title={isAr ? 'تصدير المشروع' : 'Export'}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {examProjects.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            onChangeExamProjects((prev) => {
                              const filtered = prev.filter((p) => p.id !== ep.id);
                              return filtered;
                            }, isActive ? examProjects.find((p) => p.id !== ep.id)?.id || null : activeProject.id);
                          }}
                          className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500"
                          title={isAr ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
