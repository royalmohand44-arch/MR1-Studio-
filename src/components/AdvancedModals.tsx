import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { getStroke } from 'perfect-freehand';
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  PenTool,
  ScanText,
  Stamp,
  Trash2,
  Type,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CloudDocumentRecord,
  Language,
  SavedSignatureItem,
  StudioDocument,
} from '../types/studio';
import { t } from '../i18n/translations';
import {
  deleteCloudDocumentRecord,
  fetchCloudSignatures,
  hydrateCloudDocumentRecord,
  listMyCloudDocuments,
  removeSignatureFromCloud,
  signInEmailPassword,
  signOutCloud,
  signUpEmailPassword,
  syncDocumentToCloud,
  updateDocumentShareSettings,
  uploadSignatureToCloud,
} from '../services/supabaseService';
import {
  OcrExtractionMode,
  OcrLanguageCode,
  OcrPageResult,
  runOcrOnPages,
} from '../services/ocrService';
import {
  loadLocalSignatures,
  OFFICIAL_STAMP_PRESETS,
  OfficialStampPreset,
  processUploadedSignatureImage,
  renderOfficialStampToDataUrl,
  renderTypedSignatureToDataUrl,
  saveLocalSignatures,
} from '../services/signatureStampService';

// ============================================================================
// 1. CLOUD SYNC, AUTH & SHARE LINKS MODAL (Supabase)
// ============================================================================

export const CloudSyncModal: React.FC<{
  isOpen: boolean;
  language: Language;
  user: User | null;
  activeDoc: StudioDocument | null;
  onClose: () => void;
  onOpenHydratedDoc: (doc: StudioDocument) => void;
  onUpdateActiveDocCloudMeta: (patch: Partial<StudioDocument>) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}> = ({
  isOpen,
  language,
  user,
  activeDoc,
  onClose,
  onOpenHydratedDoc,
  onUpdateActiveDocCloudMeta,
  onNotify,
}) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busyAuth, setBusyAuth] = useState(false);

  const [cloudDocs, setCloudDocs] = useState<CloudDocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [syncingDoc, setSyncingDoc] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const refreshCloudList = async () => {
    if (!user) return;
    setLoadingDocs(true);
    try {
      const list = await listMyCloudDocuments();
      setCloudDocs(list);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Cloud fetch error', 'error');
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      refreshCloudList();
    }
  }, [isOpen, user?.id]);

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) return;
    setBusyAuth(true);
    try {
      if (authMode === 'signup') {
        await signUpEmailPassword(email.trim(), password);
        onNotify(language === 'ar' ? 'تم إنشاء الحساب وتسجيل الدخول بنجاح!' : 'Account created & signed in!');
      } else {
        await signInEmailPassword(email.trim(), password);
        onNotify(language === 'ar' ? 'تم تسجيل الدخول بنجاح!' : 'Signed in!');
      }
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Authentication failed', 'error');
    } finally {
      setBusyAuth(false);
    }
  };

  const handleSyncActiveDocument = async () => {
    if (!user || !activeDoc) return;
    setSyncingDoc(true);
    try {
      const record = await syncDocumentToCloud(activeDoc, user.id);
      onUpdateActiveDocCloudMeta({
        cloudId: record.id,
        shareToken: record.share_token,
        shareAllowEdit: record.share_allow_edit,
      });
      await refreshCloudList();
      onNotify(language === 'ar' ? 'تمت مزامنة الملف مع السحابة بنجاح!' : 'Document synced to Supabase Cloud!');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Cloud sync failed', 'error');
    } finally {
      setSyncingDoc(false);
    }
  };

  const handleToggleShare = async (enable: boolean, allowEdit: boolean) => {
    if (!user || !activeDoc) return;
    setSyncingDoc(true);
    try {
      let cloudId = activeDoc.cloudId;
      if (!cloudId) {
        const synced = await syncDocumentToCloud(activeDoc, user.id);
        cloudId = synced.id;
      }
      const updated = await updateDocumentShareSettings(
        cloudId,
        enable,
        allowEdit,
        activeDoc.shareToken
      );
      onUpdateActiveDocCloudMeta({
        cloudId,
        shareToken: updated.shareToken,
        shareAllowEdit: updated.shareAllowEdit,
      });
      await refreshCloudList();
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Share update failed', 'error');
    } finally {
      setSyncingDoc(false);
    }
  };

  const shareUrl = activeDoc?.shareToken
    ? `${window.location.origin}/?share=${activeDoc.shareToken}`
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[86vh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-blue-500" />
            <h2 className="text-sm font-semibold">{t(language, 'cloudAccount')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!user ? (
          /* Sign In / Sign Up Form */
          <form onSubmit={handleAuthSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'signin'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                {t(language, 'signIn')}
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'signup'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                {t(language, 'signUp')}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-studio-500 mb-1">
                {t(language, 'emailLabel')}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-studio-500 mb-1">
                {t(language, 'passwordLabel')}
              </label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
              />
            </div>

            <button
              type="submit"
              disabled={busyAuth}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm"
            >
              {busyAuth && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{authMode === 'signup' ? t(language, 'signUp') : t(language, 'signIn')}</span>
            </button>
          </form>
        ) : (
          /* Signed-In Cloud Dashboard */
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-xl bg-studio-100/80 dark:bg-studio-800/80 border border-studio-200 dark:border-studio-700">
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-xs font-medium truncate" dir="ltr">
                  {user.email}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await signOutCloud();
                  onNotify(language === 'ar' ? 'تم تسجيل الخروج.' : 'Signed out.');
                }}
                className="px-2.5 py-1 rounded-lg bg-studio-200 dark:bg-studio-700 hover:bg-red-500/20 hover:text-red-500 text-[11px] font-medium flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(language, 'signOut')}</span>
              </button>
            </div>

            {/* Active Document Sync & Share Controls */}
            {activeDoc && (
              <div className="p-3.5 rounded-xl border border-blue-500/30 bg-blue-500/5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{activeDoc.name}</span>
                  <button
                    type="button"
                    disabled={syncingDoc}
                    onClick={handleSyncActiveDocument}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    {syncingDoc ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {syncingDoc ? t(language, 'syncingNow') : t(language, 'syncCurrentDoc')}
                    </span>
                  </button>
                </div>

                {/* Share Link Toggle */}
                <div className="pt-2 border-t border-studio-200/70 dark:border-studio-800 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Link2 className="w-3.5 h-3.5 text-blue-500" />
                      {t(language, 'enablePublicShare')}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(activeDoc.shareToken)}
                      onChange={(e) =>
                        handleToggleShare(e.target.checked, Boolean(activeDoc.shareAllowEdit))
                      }
                      className="accent-blue-600 w-4 h-4"
                    />
                  </label>

                  {activeDoc.shareToken && (
                    <>
                      <label className="flex items-center justify-between cursor-pointer text-[11px] text-studio-600 dark:text-studio-300">
                        <span>{t(language, 'allowCollaborativeEdit')}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(activeDoc.shareAllowEdit)}
                          onChange={(e) => handleToggleShare(true, e.target.checked)}
                          className="accent-blue-600 w-3.5 h-3.5"
                        />
                      </label>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          dir="ltr"
                          value={shareUrl}
                          className="flex-1 rounded-lg bg-white dark:bg-studio-850 border border-studio-200 dark:border-studio-700 px-2.5 py-1.5 text-[11px] font-mono outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(shareUrl);
                            setCopiedLink(true);
                            onNotify(t(language, 'linkCopied'));
                            setTimeout(() => setCopiedLink(false), 2000);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-studio-900 dark:bg-white text-white dark:text-studio-950 text-[11px] font-semibold flex items-center gap-1 shrink-0"
                        >
                          {copiedLink ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{t(language, 'copyShareLink')}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Cloud Documents Library */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-studio-500">
                {t(language, 'myCloudDocs')}
              </span>

              {loadingDocs ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                </div>
              ) : cloudDocs.length === 0 ? (
                <div className="py-6 text-center text-xs text-studio-400">
                  {t(language, 'noCloudDocs')}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {cloudDocs.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-studio-200 dark:border-studio-800 bg-studio-50/60 dark:bg-studio-850/40"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{rec.name}</p>
                        <p className="text-[10px] text-studio-400">
                          {rec.pages?.length ?? 0} {t(language, 'pages')} •{' '}
                          {new Date(rec.updated_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setLoadingDocs(true);
                              const doc = await hydrateCloudDocumentRecord(rec, false);
                              onOpenHydratedDoc(doc);
                              onClose();
                            } catch {
                              onNotify('Failed to download cloud document', 'error');
                            } finally {
                              setLoadingDocs(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium flex items-center gap-1"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>{t(language, 'openFromCloud')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCloudDocumentRecord(rec);
                            await refreshCloudList();
                          }}
                          className="p-1.5 rounded-lg hover:bg-red-500/15 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 2. OPTICAL CHARACTER RECOGNITION (OCR) MODAL (Arabic + English)
// ============================================================================

export const OcrScannerModal: React.FC<{
  isOpen: boolean;
  doc: StudioDocument | null;
  language: Language;
  onClose: () => void;
  onApplyOcrResults: (results: OcrPageResult[]) => void;
  onInsertTextOnCurrentPage: (text: string) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}> = ({
  isOpen,
  doc,
  language,
  onClose,
  onApplyOcrResults,
  onInsertTextOnCurrentPage,
  onNotify,
}) => {
  const [ocrLang, setOcrLang] = useState<OcrLanguageCode>(() =>
    language === 'ar' ? 'ara' : 'ara+eng'
  );
  const [extractionMode, setExtractionMode] = useState<OcrExtractionMode>('smart');
  const [scope, setScope] = useState<'current' | 'all'>('current');
  const [running, setRunning] = useState(false);
  const [lastEngineUsed, setLastEngineUsed] = useState<'native-digital' | 'neural-ocr' | null>(
    null
  );
  const [progressInfo, setProgressInfo] = useState<{
    pageNumber: number;
    totalPages: number;
    status: string;
    progress: number;
  } | null>(null);
  const [extractedText, setExtractedText] = useState('');

  useEffect(() => {
    if (isOpen && doc) {
      const currentPage = doc.pages[doc.currentPageIndex];
      const existing = currentPage ? doc.ocrTextByPage?.[currentPage.id] ?? '' : '';
      setExtractedText(existing);
      setLastEngineUsed(null);
    }
  }, [isOpen, doc?.id, doc?.currentPageIndex]);

  if (!isOpen || !doc) return null;

  const handleStartOcr = async () => {
    setRunning(true);
    setProgressInfo({ pageNumber: 1, totalPages: 1, status: 'initializing', progress: 0 });
    try {
      const indices =
        scope === 'current'
          ? [doc.currentPageIndex]
          : doc.pages.map((_, idx) => idx);

      const results = await runOcrOnPages(
        doc,
        indices,
        ocrLang,
        (info) => setProgressInfo(info),
        extractionMode
      );
      onApplyOcrResults(results);
      const combined = results.map((r) => r.text).filter(Boolean).join('\n\n---\n\n');
      setExtractedText(combined);
      if (results.length > 0) {
        setLastEngineUsed(
          results.some((r) => r.engineUsed === 'neural-ocr') ? 'neural-ocr' : 'native-digital'
        );
      }
      onNotify(
        language === 'ar'
          ? `تم استخراج النص بدقة عالية (${results.length} صفحة)!`
          : `High-precision text extraction completed (${results.length} page(s))!`
      );
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'OCR recognition failed',
        'error'
      );
    } finally {
      setRunning(false);
      setProgressInfo(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <ScanText className="w-5 h-5 text-emerald-500" />
            <div>
              <h2 className="text-sm font-semibold">{t(language, 'ocrTitle')}</h2>
              <p className="text-[11px] text-studio-400">{t(language, 'ocrSubtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-studio-500 mb-1">
              {t(language, 'ocrLanguage')}
            </label>
            <select
              value={ocrLang}
              onChange={(e) => setOcrLang(e.target.value as OcrLanguageCode)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs"
            >
              <option value="ara">{t(language, 'ocrLangAr')}</option>
              <option value="ara+eng">{t(language, 'ocrLangArEn')}</option>
              <option value="eng">{t(language, 'ocrLangEn')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-studio-500 mb-1">
              {t(language, 'pages')}
            </label>
            <div className="grid grid-cols-2 gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setScope('current')}
                className={`py-1.5 rounded-lg text-xs font-medium ${
                  scope === 'current'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                {t(language, 'ocrScopeCurrent')}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`py-1.5 rounded-lg text-xs font-medium ${
                  scope === 'all'
                    ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                    : 'text-studio-500'
                }`}
              >
                {t(language, 'ocrScopeAll')}
              </button>
            </div>
          </div>
        </div>

        {/* Smart Hybrid Mode vs Force 300-DPI Visual OCR */}
        <div>
          <label className="block text-xs font-medium text-studio-500 mb-1">
            {language === 'ar' ? 'محرك الاستخراج والتعرف الضوئي' : 'Extraction & Recognition Engine'}
          </label>
          <select
            value={extractionMode}
            onChange={(e) => setExtractionMode(e.target.value as OcrExtractionMode)}
            className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs"
          >
            <option value="smart">
              {language === 'ar'
                ? 'تلقائي ذكي فائق الدقة (رقمي مباشر ١٠٠٪ للملفات النصية + مسح ضوئي 300 DPI للممسوحة)'
                : 'Smart Lossless Hybrid (100% Exact Native PDF Stream + 300-DPI Neural OCR for Scans)'}
            </option>
            <option value="force-ocr">
              {language === 'ar'
                ? 'مسح ضوئي بصري للصورة فقط (300 DPI مع تحسين التباين والحواف)'
                : 'Force 300-DPI Visual Image OCR Only (For Scanned Photos / Corrupted Fonts)'}
            </option>
          </select>
        </div>

        {lastEngineUsed && !running && (
          <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lastEngineUsed === 'native-digital'
                ? language === 'ar'
                  ? 'تم استخراج النص الرقمي الأصلي من ملف PDF مباشرة بدقة ١٠٠٪ بدون أي أخطاء لغوية.'
                  : 'Extracted 100% lossless native digital Unicode text directly from PDF stream.'
                : language === 'ar'
                ? 'تم المسح الضوئي البصري بدقة 300 DPI مع تنقية الحواف والنقاط العربية.'
                : 'Recognized via 300-DPI contrast-enhanced full-precision LSTM OCR.'}
            </span>
          </div>
        )}

        {running && progressInfo && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
            <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300">
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {t(language, 'ocrRunning')} ({progressInfo.pageNumber}/{progressInfo.totalPages})
              </span>
              <span className="font-mono">{Math.round(progressInfo.progress * 100)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-emerald-500/20 overflow-hidden">
              <div
                style={{ width: `${Math.max(4, Math.round(progressInfo.progress * 100))}%` }}
                className="h-full bg-emerald-500 transition-all"
              />
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={running}
          onClick={handleStartOcr}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm"
        >
          <ScanText className="w-4 h-4" />
          <span>{t(language, 'ocrStart')}</span>
        </button>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-studio-500">
              {t(language, 'ocrResultLabel')}
            </span>
            {extractedText.trim() && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(extractedText);
                    onNotify(language === 'ar' ? 'تم نسخ النص!' : 'Copied!');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-studio-100 dark:bg-studio-800 hover:bg-studio-200 text-[11px] font-medium flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>{t(language, 'ocrCopyText')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onInsertTextOnCurrentPage(extractedText);
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-medium flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" />
                  <span>{t(language, 'ocrInsertAsBox')}</span>
                </button>
              </div>
            )}
          </div>
          <textarea
            rows={6}
            dir="auto"
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            placeholder={
              language === 'ar'
                ? 'سيظهر النص المستخرج من الصورة أو الصفحة هنا…'
                : 'Recognized text from scanned PDF page will appear here…'
            }
            className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 p-3 text-xs leading-relaxed outline-none focus:border-blue-500 select-text"
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. DIGITAL SIGNATURES VAULT & OFFICIAL STAMPS MODAL
// ============================================================================

export const SignatureStampModal: React.FC<{
  isOpen: boolean;
  language: Language;
  user: User | null;
  onClose: () => void;
  onPlaceImageOverlay: (dataUrl: string, width: number, height: number) => void;
}> = ({ isOpen, language, user, onClose, onPlaceImageOverlay }) => {
  const [activeTab, setActiveTab] = useState<'vault' | 'stamps'>('vault');
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [sigColor, setSigColor] = useState('#1e3a8a');
  const [typedName, setTypedName] = useState('');
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignatureItem[]>([]);

  // Draw Pad State
  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<number[][][]>([]);
  const currentStrokeRef = useRef<number[][]>([]);
  const isDrawingRef = useRef(false);

  // Stamps State
  const [selectedPreset, setSelectedPreset] = useState<OfficialStampPreset>(
    OFFICIAL_STAMP_PRESETS[0]
  );
  const [stampShape, setStampShape] = useState<'rect' | 'round'>('rect');
  const [signerName, setSignerName] = useState('MR1 Studio');
  const [includeDate, setIncludeDate] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const local = loadLocalSignatures();
    setSavedSignatures(local);
    if (user) {
      fetchCloudSignatures().then((cloudSigs) => {
        if (cloudSigs.length > 0) {
          const mergedMap = new Map<string, SavedSignatureItem>();
          for (const c of cloudSigs) mergedMap.set(c.dataUrl, c);
          for (const l of local) {
            if (!mergedMap.has(l.dataUrl)) mergedMap.set(l.dataUrl, l);
          }
          setSavedSignatures(Array.from(mergedMap.values()));
        }
      });
    }
  }, [isOpen, user?.id]);

  const redrawPad = () => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const all = [...strokesRef.current];
    if (currentStrokeRef.current.length > 0) all.push(currentStrokeRef.current);

    ctx.fillStyle = sigColor;
    for (const pts of all) {
      const outline = getStroke(pts, {
        size: 5.5,
        thinning: 0.65,
        smoothing: 0.7,
        streamline: 0.6,
      });
      if (outline.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(outline[0][0], outline[0][1]);
      for (let i = 1; i < outline.length; i++) {
        ctx.lineTo(outline[i][0], outline[i][1]);
      }
      ctx.closePath();
      ctx.fill();
    }
  };

  useEffect(() => {
    redrawPad();
  }, [sigColor, sigMode, isOpen]);

  const liveStampPreview = useMemo(() => {
    if (!isOpen) return null;
    return renderOfficialStampToDataUrl({
      preset: selectedPreset,
      shape: stampShape,
      signerName,
      includeDate,
    });
  }, [isOpen, selectedPreset, stampShape, signerName, includeDate]);

  if (!isOpen) return null;

  const persistAndPlaceSignature = async (
    label: string,
    dataUrl: string,
    w: number,
    h: number
  ) => {
    const item: SavedSignatureItem = {
      id: `sig-${crypto.randomUUID()}`,
      label,
      dataUrl,
      createdAt: Date.now(),
    };
    const next = [item, ...savedSignatures].slice(0, 12);
    setSavedSignatures(next);
    saveLocalSignatures(next);

    if (user) {
      uploadSignatureToCloud(user.id, label, dataUrl).catch(() => {});
    }

    onPlaceImageOverlay(dataUrl, Math.min(200, w), Math.min(90, (h / w) * Math.min(200, w)));
    onClose();
  };

  const handleSaveDrawnSignature = () => {
    const canvas = padCanvasRef.current;
    if (!canvas || strokesRef.current.length === 0) return;
    const dataUrl = canvas.toDataURL('image/png');
    persistAndPlaceSignature('Handwritten Signature', dataUrl, 190, 75);
  };

  const handleSaveTypedSignature = () => {
    if (!typedName.trim()) return;
    const rendered = renderTypedSignatureToDataUrl(typedName, sigColor);
    persistAndPlaceSignature(typedName.trim(), rendered.dataUrl, 190, 62);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div className="flex items-center gap-2">
            <Stamp className="w-5 h-5 text-blue-500" />
            <h2 className="text-sm font-semibold">{t(language, 'sigModalTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Switch between Personal Signatures Vault & Official Stamps */}
        <div className="grid grid-cols-2 gap-1.5 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              activeTab === 'vault'
                ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                : 'text-studio-500'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>{t(language, 'sigTabVault')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stamps')}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              activeTab === 'stamps'
                ? 'bg-white dark:bg-studio-700 shadow-2xs text-blue-600 dark:text-blue-400'
                : 'text-studio-500'
            }`}
          >
            <Stamp className="w-3.5 h-3.5" />
            <span>{t(language, 'sigTabStamps')}</span>
          </button>
        </div>

        {activeTab === 'vault' ? (
          <div className="space-y-4">
            {/* Sub-mode: Draw / Type / Upload */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
                {(
                  [
                    { id: 'draw', label: 'sigDrawMode', icon: PenTool },
                    { id: 'type', label: 'sigTypeMode', icon: Type },
                    { id: 'upload', label: 'sigUploadMode', icon: Upload },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSigMode(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 ${
                        sigMode === m.id
                          ? 'bg-blue-600 text-white'
                          : 'text-studio-600 dark:text-studio-300'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{t(language, m.label)}</span>
                    </button>
                  );
                })}
              </div>

              {/* Ink Color Swatches */}
              <div className="flex items-center gap-1.5">
                {['#111827', '#1e3a8a', '#2563eb', '#dc2626'].map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setSigColor(col)}
                    style={{ backgroundColor: col }}
                    className={`w-5 h-5 rounded-full border border-black/20 ${
                      sigColor === col ? 'ring-2 ring-blue-500' : ''
                    }`}
                  />
                ))}
              </div>
            </div>

            {sigMode === 'draw' && (
              <div className="space-y-2">
                <div className="relative rounded-xl bg-white border-2 border-dashed border-studio-300 overflow-hidden">
                  <canvas
                    ref={padCanvasRef}
                    width={520}
                    height={170}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      isDrawingRef.current = true;
                      const r = e.currentTarget.getBoundingClientRect();
                      const sx = 520 / r.width;
                      const sy = 170 / r.height;
                      currentStrokeRef.current = [
                        [
                          (e.clientX - r.left) * sx,
                          (e.clientY - r.top) * sy,
                          e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5,
                        ],
                      ];
                      redrawPad();
                    }}
                    onPointerMove={(e) => {
                      if (!isDrawingRef.current) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      const sx = 520 / r.width;
                      const sy = 170 / r.height;
                      currentStrokeRef.current.push([
                        (e.clientX - r.left) * sx,
                        (e.clientY - r.top) * sy,
                        e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5,
                      ]);
                      redrawPad();
                    }}
                    onPointerUp={() => {
                      if (!isDrawingRef.current) return;
                      isDrawingRef.current = false;
                      if (currentStrokeRef.current.length > 0) {
                        strokesRef.current.push(currentStrokeRef.current);
                        currentStrokeRef.current = [];
                      }
                      redrawPad();
                    }}
                    className="w-full h-40 touch-none cursor-crosshair"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      strokesRef.current = [];
                      currentStrokeRef.current = [];
                      redrawPad();
                    }}
                    className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-studio-900/80 text-white text-[10px] hover:bg-studio-900"
                  >
                    {t(language, 'sigClearPad')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveDrawnSignature}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {t(language, 'sigSaveToVault')}
                </button>
              </div>
            )}

            {sigMode === 'type' && (
              <div className="space-y-3">
                <input
                  type="text"
                  dir="auto"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder={t(language, 'sigTypePlaceholder')}
                  className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2.5 text-sm outline-none focus:border-blue-500 select-text"
                />
                <div
                  style={{ color: sigColor }}
                  className="h-24 rounded-xl bg-white border border-studio-200 flex items-center justify-center font-serif italic font-bold text-3xl px-4"
                >
                  {typedName || 'MR1 Signature'}
                </div>
                <button
                  type="button"
                  disabled={!typedName.trim()}
                  onClick={handleSaveTypedSignature}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  {t(language, 'sigSaveToVault')}
                </button>
              </div>
            )}

            {sigMode === 'upload' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeWhiteBg}
                    onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>{t(language, 'sigRemoveWhiteBg')}</span>
                </label>

                <label className="block p-6 rounded-xl border-2 border-dashed border-studio-300 dark:border-studio-700 hover:border-blue-500 text-center cursor-pointer transition-colors">
                  <Upload className="w-6 h-6 mx-auto mb-1.5 text-blue-500" />
                  <span className="text-xs font-medium">{t(language, 'sigUploadMode')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await processUploadedSignatureImage(f, removeWhiteBg);
                      await persistAndPlaceSignature(f.name, res.dataUrl, res.width, res.height);
                    }}
                  />
                </label>
              </div>
            )}

            {/* Saved Signatures Vault Grid */}
            {savedSignatures.length > 0 && (
              <div className="pt-2 border-t border-studio-200 dark:border-studio-800 space-y-2">
                <span className="block text-xs font-semibold text-studio-500">
                  {t(language, 'sigSavedVault')}
                </span>
                <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                  {savedSignatures.map((sig) => (
                    <div
                      key={sig.id}
                      className="group relative rounded-xl bg-white border border-studio-200 p-2 flex items-center justify-center h-16 cursor-pointer hover:border-blue-500"
                      onClick={() => {
                        onPlaceImageOverlay(sig.dataUrl, 175, 68);
                        onClose();
                      }}
                    >
                      <img
                        src={sig.dataUrl}
                        alt={sig.label}
                        className="max-h-full max-w-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const filtered = savedSignatures.filter((s) => s.id !== sig.id);
                          setSavedSignatures(filtered);
                          saveLocalSignatures(filtered);
                          if (sig.cloudId) removeSignatureFromCloud(sig.cloudId).catch(() => {});
                        }}
                        className="absolute top-1 right-1 p-1 rounded bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* OFFICIAL BILINGUAL STAMPS LIBRARY */
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {OFFICIAL_STAMP_PRESETS.map((preset) => {
                const active = selectedPreset.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedPreset(preset)}
                    style={{
                      borderColor: active ? preset.color : undefined,
                      color: preset.color,
                    }}
                    className={`p-2 rounded-xl border text-center transition-all ${
                      active
                        ? 'ring-2 ring-blue-500/40 bg-studio-50 dark:bg-studio-800 font-bold'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/50'
                    }`}
                  >
                    <div className="text-xs font-bold">{preset.arText}</div>
                    <div className="text-[10px] tracking-wider">{preset.enText}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStampShape('rect')}
                className={`py-1.5 rounded-xl border text-xs font-medium ${
                  stampShape === 'rect'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-studio-200 dark:border-studio-700'
                }`}
              >
                {t(language, 'stampShapeRect')}
              </button>
              <button
                type="button"
                onClick={() => setStampShape('round')}
                className={`py-1.5 rounded-xl border text-xs font-medium ${
                  stampShape === 'round'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-studio-200 dark:border-studio-700'
                }`}
              >
                {t(language, 'stampShapeRound')}
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="block text-[11px] text-studio-500 mb-1">
                  {t(language, 'stampSignerLabel')}
                </label>
                <input
                  type="text"
                  dir="auto"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-1.5 text-xs outline-none select-text"
                />
              </div>
              <label className="flex items-center gap-1.5 text-xs pt-4 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={includeDate}
                  onChange={(e) => setIncludeDate(e.target.checked)}
                  className="accent-blue-600"
                />
                <span>{t(language, 'stampIncludeDate')}</span>
              </label>
            </div>

            {/* Live High-DPI Stamp Preview */}
            {liveStampPreview && (
              <div className="p-4 rounded-xl bg-white border border-studio-200 flex items-center justify-center">
                <img
                  src={liveStampPreview.dataUrl}
                  alt="Official Stamp Preview"
                  className="max-h-28 object-contain"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (!liveStampPreview) return;
                onPlaceImageOverlay(
                  liveStampPreview.dataUrl,
                  stampShape === 'round' ? 130 : 190,
                  stampShape === 'round' ? 130 : 76
                );
                onClose();
              }}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {t(language, 'placeStamp')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
