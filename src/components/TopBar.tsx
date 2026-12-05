import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cloud,
  CloudUpload,
  Columns2,
  Download,
  FilePlus,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Moon,
  MoreVertical,
  PanelLeft,
  Plus,
  Printer,
  RotateCw,
  Rows3,
  ScanText,
  Smartphone,
  Stamp,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  Language,
  PageLayoutMode,
  StudioDocument,
  ThemeMode,
  WorkspaceViewMode,
} from '../types/studio';
import { ANDROID_APK_DOWNLOAD_URL, isRunningInsideAndroidApk } from '../constants/defaults';
import { t } from '../i18n/translations';

interface TopBarProps {
  activeMainModule: 'pdf' | 'exam';
  onChangeMainModule: (mod: 'pdf' | 'exam') => void;
  onJumpToLinkedExam?: (examId: string) => void;
  documents: StudioDocument[];
  activeDoc: StudioDocument | null;
  language: Language;
  theme: ThemeMode;
  viewMode: WorkspaceViewMode;
  isFullscreen: boolean;
  isSaving: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onSelectDocTab: (docId: string) => void;
  onCloseDocTab: (docId: string) => void;
  onRenameDoc: (docId: string, newName: string) => void;
  onTriggerOpenPdf: () => void;
  onOpenNewNotebookModal: () => void;
  onJumpToPage: (pageIndex: number) => void;
  onChangeZoom: (zoom: number) => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onToggleLayoutMode: (mode: PageLayoutMode) => void;
  onRotateCurrentPage: () => void;
  onChangeViewMode: (mode: WorkspaceViewMode) => void;
  onToggleFullscreen: () => void;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onPrint: () => void;
  onOpenExportModal: () => void;
  cloudUserEmail: string | null;
  onOpenCloudModal: () => void;
  onOpenOcrModal: () => void;
  onOpenSignatureModal: () => void;
  onCreateSampleForm: () => void;
  onSaveSharedEdits: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeMainModule,
  onChangeMainModule,
  onJumpToLinkedExam,
  documents,
  activeDoc,
  language,
  theme,
  viewMode,
  isFullscreen,
  isSaving,
  sidebarOpen,
  onToggleSidebar,
  onSelectDocTab,
  onCloseDocTab,
  onRenameDoc,
  onTriggerOpenPdf,
  onOpenNewNotebookModal,
  onJumpToPage,
  onChangeZoom,
  onFitWidth,
  onFitPage,
  onToggleLayoutMode,
  onRotateCurrentPage,
  onChangeViewMode,
  onToggleFullscreen,
  onToggleTheme,
  onToggleLanguage,
  onPrint,
  onOpenExportModal,
  cloudUserEmail,
  onOpenCloudModal,
  onOpenOcrModal,
  onOpenSignatureModal,
  onCreateSampleForm,
  onSaveSharedEdits,
}) => {
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isNativeApk = isRunningInsideAndroidApk();

  // Minimal floating pill when in Reading or Presentation mode
  if (viewMode !== 'normal') {
    return (
      <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 studio-glass bg-studio-900/90 text-white border border-white/15 rounded-full px-4 py-1.5 shadow-floating flex items-center gap-3 text-xs">
        <span className="font-semibold text-blue-400">
          {viewMode === 'presentation'
            ? t(language, 'presentationMode')
            : t(language, 'readingMode')}
        </span>
        {activeDoc && (
          <div className="flex items-center gap-1.5 border-x border-white/15 px-3">
            <button
              type="button"
              disabled={activeDoc.currentPageIndex <= 0}
              onClick={() => onJumpToPage(activeDoc.currentPageIndex - 1)}
              className="p-1 rounded-full hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono">
              {activeDoc.currentPageIndex + 1} / {activeDoc.pages.length}
            </span>
            <button
              type="button"
              disabled={activeDoc.currentPageIndex >= activeDoc.pages.length - 1}
              onClick={() => onJumpToPage(activeDoc.currentPageIndex + 1)}
              className="p-1 rounded-full hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => onChangeViewMode('normal')}
          className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors"
        >
          {t(language, 'exitMode')}
        </button>
      </div>
    );
  }

  return (
    <header className="no-print shrink-0 safe-top bg-white/95 dark:bg-studio-900/95 border-b border-studio-200 dark:border-studio-800 z-30 select-none relative">
      {/* Row 1: Brand + Main Module Switcher + Document Tabs + Global Studio Controls */}
      <div className="h-10 px-2 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-2 border-b border-studio-200/70 dark:border-studio-800/80">
        {/* Brand Identity + Main Navigation + Document Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pe-1.5 sm:pe-2 border-e border-studio-200 dark:border-studio-800">
            <div className="w-6 h-6 rounded-lg bg-studio-950 dark:bg-white text-white dark:text-studio-950 font-bold text-[11px] tracking-tighter flex items-center justify-center shadow-xs">
              MR1
            </div>
            <span className="font-semibold text-xs tracking-tight hidden xl:inline">
              {t(language, 'productName')}
            </span>
          </div>

          {/* Main Application Workspace Navigation: PDF Studio vs تصميم الامتحانات */}
          <div className="flex items-center bg-studio-100 dark:bg-studio-800 p-0.5 rounded-xl shrink-0 border border-studio-200/70 dark:border-studio-700/70">
            <button
              type="button"
              onClick={() => onChangeMainModule('pdf')}
              className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                activeMainModule === 'pdf'
                  ? 'bg-white dark:bg-studio-950 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-studio-600 dark:text-studio-300 hover:text-studio-900 dark:hover:text-white'
              }`}
            >
              {t(language, 'pdfStudioNav')}
            </button>
            <button
              type="button"
              onClick={() => onChangeMainModule('exam')}
              className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors ${
                activeMainModule === 'exam'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-studio-600 dark:text-studio-300 hover:text-studio-900 dark:hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>تصميم الامتحانات</span>
            </button>
          </div>

          {/* Multi-Document Tabs (Visible in PDF Editor mode) */}
          {activeMainModule === 'pdf' && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {documents.map((d) => {
              const isActive = activeDoc?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => onSelectDocTab(d.id)}
                  onDoubleClick={() => {
                    setRenamingDocId(d.id);
                    setRenameValue(d.name);
                  }}
                  className={`group flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs cursor-pointer transition-colors max-w-[125px] sm:max-w-[200px] shrink-0 border ${
                    isActive
                      ? 'bg-studio-100 dark:bg-studio-800 border-studio-300 dark:border-studio-700 font-medium text-studio-900 dark:text-white'
                      : 'border-transparent text-studio-500 hover:bg-studio-100/60 dark:hover:bg-studio-800/50'
                  }`}
                >
                  {renamingDocId === d.id ? (
                    <input
                      autoFocus
                      type="text"
                      value={renameValue}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => {
                        if (renameValue.trim()) onRenameDoc(d.id, renameValue.trim());
                        setRenamingDocId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (renameValue.trim()) onRenameDoc(d.id, renameValue.trim());
                          setRenamingDocId(null);
                        }
                      }}
                      className="bg-transparent outline-none border-b border-blue-500 w-28 text-xs select-text"
                    />
                  ) : (
                    <span className="truncate">{d.name}</span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseDocTab(d.id);
                    }}
                    className="p-0.5 rounded hover:bg-studio-300/60 dark:hover:bg-studio-700 opacity-60 group-hover:opacity-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              title={t(language, 'openPdf')}
              onClick={onTriggerOpenPdf}
              className="p-1.5 rounded-lg text-studio-500 hover:bg-studio-100 dark:hover:bg-studio-800 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          )}
        </div>

        {/* Right Global Status & Preferences */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Autosave Indicator */}
          <div className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-studio-100 dark:bg-studio-800 text-[11px] text-studio-500 dark:text-studio-400">
            {isSaving ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                <span>{t(language, 'autosaving')}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                <span>{t(language, 'autosaveReady')}</span>
              </>
            )}
          </div>

          {/* Collaborative Shared Link Save Button */}
          {activeDoc?.sharedFromToken && activeDoc?.shareAllowEdit && (
            <button
              type="button"
              onClick={onSaveSharedEdits}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 transition-colors"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{t(language, 'saveSharedChanges')}</span>
            </button>
          )}

          {/* Direct Android APK Download Pill (Web browsers only) */}
          {!isNativeApk && (
            <a
              href={ANDROID_APK_DOWNLOAD_URL}
              download="MR1-PDF-Studio.apk"
              title={t(language, 'downloadAndroidApk')}
              className="hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white items-center gap-1 transition-colors"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">APK</span>
            </a>
          )}

          {/* Cloud Sync & Share Button */}
          <button
            type="button"
            onClick={onOpenCloudModal}
            className="relative px-2 py-1 rounded-lg text-[11px] font-semibold bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 flex items-center gap-1.5 transition-colors"
            title={t(language, 'cloudAccount')}
          >
            <Cloud className="w-3.5 h-3.5 text-blue-500" />
            <span className="hidden sm:inline">{t(language, 'cloudSync')}</span>
            {cloudUserEmail && (
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          {/* Language AR / EN Switch */}
          <button
            type="button"
            onClick={onToggleLanguage}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 flex items-center gap-1 transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-blue-500" />
            <span>{language === 'en' ? 'العربية' : 'EN'}</span>
          </button>

          {/* Theme Dark / Light Switch */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 transition-colors"
            title="Toggle Dark / Light Theme"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-studio-700" />
            )}
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? t(language, 'exitFullscreen') : t(language, 'fullscreen')}
            className="p-1.5 rounded-lg bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 hidden sm:flex"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Document Workspace Controls (Visible when in PDF Editor mode) */}
      {activeMainModule === 'pdf' && (
      <div className="h-11 px-3 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        {/* Left Cluster: Sidebar Toggle + Open PDF + New Notebook */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activeDoc?.linkedExamId && onJumpToLinkedExam && (
            <button
              type="button"
              onClick={() => onJumpToLinkedExam(activeDoc.linkedExamId!)}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t(language, 'editInExamDesigner')}</span>
            </button>
          )}
          {activeDoc && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className={`p-1.5 rounded-xl border transition-colors ${
                sidebarOpen
                  ? 'bg-blue-600/12 border-blue-500/40 text-blue-600 dark:text-blue-400'
                  : 'border-studio-200 dark:border-studio-800 text-studio-600 dark:text-studio-300 hover:bg-studio-100 dark:hover:bg-studio-800'
              }`}
              title={t(language, 'pages')}
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onTriggerOpenPdf}
            className="px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
            <span className="hidden sm:inline">{t(language, 'openPdf')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewNotebookModal}
            className="px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <FilePlus className="w-3.5 h-3.5 text-emerald-500" />
            <span className="hidden md:inline">{t(language, 'newNotebook')}</span>
          </button>

          <button
            type="button"
            onClick={onCreateSampleForm}
            title={t(language, 'sampleFormPdf')}
            className="hidden sm:flex px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 text-xs font-medium items-center gap-1.5 transition-colors"
          >
            <ClipboardList className="w-3.5 h-3.5 text-indigo-500" />
            <span className="hidden xl:inline">{t(language, 'sampleFormPdf')}</span>
          </button>
        </div>

        {/* Center Cluster: Page Navigation + View Layout + Zoom */}
        {activeDoc && (
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Page Stepper */}
            <div className="flex items-center gap-0.5 sm:gap-1 bg-studio-100 dark:bg-studio-800 rounded-xl px-1 sm:px-1.5 py-1">
              <button
                type="button"
                disabled={activeDoc.currentPageIndex <= 0}
                onClick={() => onJumpToPage(activeDoc.currentPageIndex - 1)}
                className="p-1 rounded-lg hover:bg-studio-200 dark:hover:bg-studio-700 disabled:opacity-30"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] sm:text-xs font-mono px-1 whitespace-nowrap">
                {activeDoc.currentPageIndex + 1}
                <span className="text-studio-400 mx-0.5">/</span>
                {activeDoc.pages.length}
              </span>
              <button
                type="button"
                disabled={activeDoc.currentPageIndex >= activeDoc.pages.length - 1}
                onClick={() => onJumpToPage(activeDoc.currentPageIndex + 1)}
                className="p-1 rounded-lg hover:bg-studio-200 dark:hover:bg-studio-700 disabled:opacity-30"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Continuous vs Single Page + Rotate */}
            <div className="hidden lg:flex items-center gap-0.5 bg-studio-100 dark:bg-studio-800 rounded-xl p-1">
              <button
                type="button"
                title={t(language, 'continuousScroll')}
                onClick={() => onToggleLayoutMode('continuous')}
                className={`p-1 rounded-lg ${
                  activeDoc.layoutMode === 'continuous'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title={t(language, 'singlePage')}
                onClick={() => onToggleLayoutMode('single')}
                className={`p-1 rounded-lg ${
                  activeDoc.layoutMode === 'single'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title={t(language, 'rotatePageCW')}
                onClick={onRotateCurrentPage}
                className="p-1 rounded-lg text-studio-600 dark:text-studio-300 hover:bg-studio-200 dark:hover:bg-studio-700"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Zoom Controls (Compact on phones, full on sm+) */}
            <div className="hidden sm:flex items-center gap-1 bg-studio-100 dark:bg-studio-800 rounded-xl px-1.5 py-1">
              <button
                type="button"
                title={t(language, 'zoomOut')}
                onClick={() => onChangeZoom(Math.max(0.25, +(activeDoc.zoom - 0.15).toFixed(2)))}
                className="p-1 rounded-lg hover:bg-studio-200 dark:hover:bg-studio-700"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <select
                value={
                  [0.5, 0.75, 1, 1.25, 1.5, 2, 3].includes(activeDoc.zoom)
                    ? String(activeDoc.zoom)
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'fit-width') onFitWidth();
                  else if (v === 'fit-page') onFitPage();
                  else if (v !== 'custom') onChangeZoom(parseFloat(v));
                }}
                className="bg-transparent text-xs font-mono outline-none cursor-pointer px-1"
              >
                <option value="custom" disabled>
                  {Math.round(activeDoc.zoom * 100)}%
                </option>
                <option value="0.5">50%</option>
                <option value="0.75">75%</option>
                <option value="1">100%</option>
                <option value="1.25">125%</option>
                <option value="1.5">150%</option>
                <option value="2">200%</option>
                <option value="3">300%</option>
                <option value="fit-width">{t(language, 'fitWidth')}</option>
                <option value="fit-page">{t(language, 'fitPage')}</option>
              </select>
              <button
                type="button"
                title={t(language, 'zoomIn')}
                onClick={() => onChangeZoom(Math.min(4, +(activeDoc.zoom + 0.15).toFixed(2)))}
                className="p-1 rounded-lg hover:bg-studio-200 dark:hover:bg-studio-700"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Right Cluster: OCR, Signatures, Reading Mode, Presentation Mode, Print, Export PDF */}
        {activeDoc && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenOcrModal}
              title={t(language, 'ocrTool')}
              className="px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 flex items-center gap-1.5 text-xs font-medium"
            >
              <ScanText className="w-3.5 h-3.5 text-emerald-500" />
              <span className="hidden lg:inline">{t(language, 'ocrTool')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSignatureModal}
              title={t(language, 'sigModalTitle')}
              className="px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 hidden sm:flex items-center gap-1.5 text-xs font-medium"
            >
              <Stamp className="w-3.5 h-3.5 text-blue-500" />
              <span className="hidden 2xl:inline">{t(language, 'tool_signature')}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeViewMode('reading')}
              title={t(language, 'readingMode')}
              className="p-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 hidden md:flex items-center gap-1 text-xs"
            >
              <BookOpen className="w-3.5 h-3.5 text-studio-600 dark:text-studio-300" />
            </button>

            <button
              type="button"
              onClick={() => onChangeViewMode('presentation')}
              title={t(language, 'presentationMode')}
              className="px-2.5 py-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 hidden md:flex items-center gap-1.5 text-xs font-medium"
            >
              <MonitorPlay className="w-3.5 h-3.5 text-violet-500" />
              <span className="hidden xl:inline">{t(language, 'presentationMode')}</span>
            </button>

            <button
              type="button"
              onClick={onPrint}
              title={t(language, 'printDoc')}
              className="p-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700 hidden sm:flex"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onOpenExportModal}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shadow-blue-600/20 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{t(language, 'exportPdf')}</span>
            </button>

            {/* Mobile & Tablet Quick-Overflow Menu (⋮) — All tools reachable on small screens! */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              title={t(language, 'moreTools')}
              className="lg:hidden p-1.5 rounded-xl bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 dark:hover:bg-studio-700"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
      )}

      {/* Responsive Mobile & Tablet Action Sheet Dropdown */}
      {activeMainModule === 'pdf' && mobileMenuOpen && activeDoc && (
        <>
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/35 lg:hidden"
          />
          <div className="absolute end-2 top-full mt-1.5 z-50 w-72 max-w-[calc(100vw-16px)] rounded-2xl bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 shadow-floating p-2.5 space-y-1.5 lg:hidden">
            <div className="grid grid-cols-3 gap-1.5 pb-2 border-b border-studio-200 dark:border-studio-800">
              <button
                type="button"
                onClick={() =>
                  onChangeZoom(Math.max(0.25, +(activeDoc.zoom - 0.15).toFixed(2)))
                }
                className="py-2 rounded-xl bg-studio-100 dark:bg-studio-800 text-xs font-semibold flex items-center justify-center gap-1"
              >
                <ZoomOut className="w-3.5 h-3.5" />
                <span>-</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onFitWidth();
                  setMobileMenuOpen(false);
                }}
                className="py-2 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 text-[11px] font-bold"
              >
                {Math.round(activeDoc.zoom * 100)}% • {t(language, 'fitWidth')}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeZoom(Math.min(4, +(activeDoc.zoom + 0.15).toFixed(2)))
                }
                className="py-2 rounded-xl bg-studio-100 dark:bg-studio-800 text-xs font-semibold flex items-center justify-center gap-1"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>+</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSignatureModal();
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center gap-2.5"
            >
              <Stamp className="w-4 h-4 text-blue-500" />
              <span>{t(language, 'sigModalTitle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenOcrModal();
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center gap-2.5"
            >
              <ScanText className="w-4 h-4 text-emerald-500" />
              <span>{t(language, 'ocrTitle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onCreateSampleForm();
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center gap-2.5"
            >
              <ClipboardList className="w-4 h-4 text-indigo-500" />
              <span>{t(language, 'sampleFormPdf')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onRotateCurrentPage();
                setMobileMenuOpen(false);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-medium flex items-center gap-2.5"
            >
              <RotateCw className="w-4 h-4 text-amber-500" />
              <span>{t(language, 'rotatePageCW')}</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onToggleLayoutMode(
                    activeDoc.layoutMode === 'continuous' ? 'single' : 'continuous'
                  );
                  setMobileMenuOpen(false);
                }}
                className="px-2.5 py-2 rounded-xl bg-studio-100 dark:bg-studio-800 text-[11px] font-medium flex items-center justify-center gap-1.5"
              >
                <Rows3 className="w-3.5 h-3.5 text-blue-500" />
                <span>
                  {activeDoc.layoutMode === 'continuous'
                    ? t(language, 'singlePage')
                    : t(language, 'continuousScroll')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onChangeViewMode('reading');
                }}
                className="px-2.5 py-2 rounded-xl bg-studio-100 dark:bg-studio-800 text-[11px] font-medium flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5 text-violet-500" />
                <span>{t(language, 'readingMode')}</span>
              </button>
            </div>

            {!isNativeApk && (
              <a
                href={ANDROID_APK_DOWNLOAD_URL}
                download="MR1-PDF-Studio.apk"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>{t(language, 'downloadAndroidApk')}</span>
              </a>
            )}
          </div>
        </>
      )}
    </header>
  );
};
