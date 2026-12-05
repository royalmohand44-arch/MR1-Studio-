import React, { useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  GripVertical,
  Move,
  Trash2,
} from 'lucide-react';
import {
  ExamManualDecorElement,
  ExamOutputVersion,
  ExamProject,
  ExamQuestion,
  computeExamGradingSummary,
  formatExamNumber,
  getQuestionEffectiveMarks,
} from '../../types/exam';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  PaginatedExamPage,
} from '../../services/examPaginationService';

interface ExamPageCanvasProps {
  project: ExamProject;
  page: PaginatedExamPage;
  totalPages: number;
  zoom: number;
  version: ExamOutputVersion;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onEditHeader: () => void;
  onEditQuestion: (question: ExamQuestion) => void;
  onDuplicateQuestion: (questionId: string) => void;
  onDeleteQuestion: (questionId: string) => void;
  onMoveQuestionOrder: (questionId: string, dir: 'up' | 'down') => void;
  onUpdateQuestionGeometry: (
    questionId: string,
    geom: { pageIndex: number; x: number; y: number; width: number }
  ) => void;
  onUpdateManualElement: (
    elId: string,
    patch: Partial<ExamManualDecorElement>
  ) => void;
  onDeleteManualElement: (elId: string) => void;
}

function renderKatexHtml(latex: string): string {
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      displayMode: false,
    });
  } catch {
    return latex;
  }
}

export const ExamPageCanvas: React.FC<ExamPageCanvasProps> = ({
  project,
  page,
  totalPages,
  zoom,
  version,
  selectedId,
  onSelectId,
  onEditHeader,
  onEditQuestion,
  onDuplicateQuestion,
  onDeleteQuestion,
  onMoveQuestionOrder,
  onUpdateQuestionGeometry,
  onUpdateManualElement,
  onDeleteManualElement,
}) => {
  const h = project.header;
  const isRtl = h.direction === 'rtl';
  const isManual =
    project.layoutMode === 'manual' &&
    (version === 'student' || version === 'teacher');
  const marginPx = Math.round((h.pageMarginMm || 12) * 3.78);
  const innerWidth = A4_WIDTH_PX - marginPx * 2;
  const accent =
    project.templateId === 'minimalist-bw' ? '#000000' : h.accentColor || '#111827';

  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  const dragStateRef = useRef<{
    kind: 'question' | 'decor' | 'resize-question' | 'resize-decor';
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const gradingSummary = useMemo(() => computeExamGradingSummary(project), [project]);

  const handleStartDragQuestion = (
    e: React.PointerEvent,
    q: ExamQuestion,
    fallbackY: number,
    mode: 'question' | 'resize-question'
  ) => {
    if (!isManual) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelectId(q.id);
    const curX = q.manualGeometry ? q.manualGeometry.x : marginPx;
    const curY = q.manualGeometry ? q.manualGeometry.y : fallbackY;
    const curW = q.manualGeometry ? q.manualGeometry.width : innerWidth;

    dragStateRef.current = {
      kind: mode,
      id: q.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: curX,
      origY: curY,
      origW: curW,
      origH: 100,
    };
  };

  const handleStartDragDecor = (
    e: React.PointerEvent,
    el: ExamManualDecorElement,
    mode: 'decor' | 'resize-decor'
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelectId(el.id);
    dragStateRef.current = {
      kind: mode,
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
    };
  };

  const handlePointerMoveSheet = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;

    const dx = (e.clientX - st.startClientX) / zoom;
    const dy = (e.clientY - st.startClientY) / zoom;

    let guideX: number | null = null;
    let guideY: number | null = null;

    if (st.kind === 'question') {
      let nx = Math.max(20, Math.min(A4_WIDTH_PX - st.origW - 20, st.origX + dx));
      const ny = Math.max(40, Math.min(A4_HEIGHT_PX - 90, st.origY + dy));

      // Alignment snapping: left margin, right margin, horizontal center
      if (Math.abs(nx - marginPx) < 7) {
        nx = marginPx;
        guideX = marginPx;
      } else if (Math.abs(nx + st.origW / 2 - A4_WIDTH_PX / 2) < 7) {
        nx = A4_WIDTH_PX / 2 - st.origW / 2;
        guideX = A4_WIDTH_PX / 2;
      } else if (Math.abs(nx + st.origW - (A4_WIDTH_PX - marginPx)) < 7) {
        nx = A4_WIDTH_PX - marginPx - st.origW;
        guideX = A4_WIDTH_PX - marginPx;
      }

      setSnapGuideX(guideX);
      setSnapGuideY(guideY);
      onUpdateQuestionGeometry(st.id, {
        pageIndex: page.pageIndex,
        x: Math.round(nx),
        y: Math.round(ny),
        width: Math.round(st.origW),
      });
    } else if (st.kind === 'resize-question') {
      const nw = Math.max(220, Math.min(A4_WIDTH_PX - st.origX - 20, st.origW + dx));
      onUpdateQuestionGeometry(st.id, {
        pageIndex: page.pageIndex,
        x: Math.round(st.origX),
        y: Math.round(st.origY),
        width: Math.round(nw),
      });
    } else if (st.kind === 'decor') {
      let nx = Math.max(12, Math.min(A4_WIDTH_PX - st.origW - 12, st.origX + dx));
      let ny = Math.max(12, Math.min(A4_HEIGHT_PX - st.origH - 12, st.origY + dy));

      if (Math.abs(nx + st.origW / 2 - A4_WIDTH_PX / 2) < 7) {
        nx = A4_WIDTH_PX / 2 - st.origW / 2;
        guideX = A4_WIDTH_PX / 2;
      } else if (Math.abs(nx - marginPx) < 7) {
        nx = marginPx;
        guideX = marginPx;
      }
      if (Math.abs(ny - page.contentTopY) < 7) {
        ny = page.contentTopY;
        guideY = page.contentTopY;
      }

      setSnapGuideX(guideX);
      setSnapGuideY(guideY);
      onUpdateManualElement(st.id, {
        x: Math.round(nx),
        y: Math.round(ny),
      });
    } else if (st.kind === 'resize-decor') {
      const nw = Math.max(80, Math.min(A4_WIDTH_PX - st.origX - 12, st.origW + dx));
      const nh = Math.max(24, Math.min(A4_HEIGHT_PX - st.origY - 12, st.origH + dy));
      onUpdateManualElement(st.id, {
        width: Math.round(nw),
        height: Math.round(nh),
      });
    }
  };

  const handlePointerUpSheet = () => {
    dragStateRef.current = null;
    setSnapGuideX(null);
    setSnapGuideY(null);
  };

  const fontFamilyCss = `'${h.fontFamily}', 'Cairo', 'Amiri', 'Tajawal', sans-serif`;
  const arLetters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const enLetters = ['A', 'B', 'C', 'D', 'E', 'F'];

  let versionRibbon = '';
  if (version === 'teacher') {
    versionRibbon = isRtl ? 'نسخة المعلم ونموذج الإجابة' : 'Teacher Copy (With Answers)';
  } else if (version === 'answer-key') {
    versionRibbon = isRtl ? 'نموذج الإجابة الرسمي وتوزيع الدرجات' : 'Official Answer Key';
  } else if (version === 'answer-sheet') {
    versionRibbon = isRtl ? 'ورقة إجابة الطالب المنفصلة' : 'Separate Student Answer Sheet';
  }

  return (
    <div
      style={{
        width: Math.round(A4_WIDTH_PX * zoom),
        height: Math.round(A4_HEIGHT_PX * zoom),
      }}
      className="relative mx-auto select-none print-exam-page-wrapper"
    >
      <div
        dir={h.direction}
        onClick={() => onSelectId(null)}
        onPointerMove={handlePointerMoveSheet}
        onPointerUp={handlePointerUpSheet}
        style={{
          width: A4_WIDTH_PX,
          height: A4_HEIGHT_PX,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          fontFamily: fontFamilyCss,
          fontSize: `${h.baseFontSizePt || 11.5}pt`,
          padding: `${marginPx}px`,
        }}
        className="bg-white text-slate-950 shadow-2xl relative overflow-hidden flex flex-col justify-between print-exam-a4-sheet"
      >
        {/* Outer & Inner Decorative Exam Frame */}
        {h.borderStyle !== 'none' && (
          <div
            style={{
              inset: `${Math.max(8, marginPx - 14)}px`,
              borderColor: accent,
              borderWidth:
                h.borderStyle === 'minimal' ? '1px' : h.borderStyle === 'single' ? '1.8px' : '2.4px',
              borderStyle: 'solid',
            }}
            className="absolute pointer-events-none"
          >
            {(h.borderStyle === 'double' || h.borderStyle === 'ornate') && (
              <div
                style={{
                  inset: '4px',
                  borderColor: accent,
                  borderWidth: '1px',
                  borderStyle: 'solid',
                }}
                className="absolute"
              />
            )}
            {h.borderStyle === 'ornate' && (
              <>
                <span style={{ background: accent }} className="w-2.5 h-2.5 absolute -top-1 -left-1" />
                <span style={{ background: accent }} className="w-2.5 h-2.5 absolute -top-1 -right-1" />
                <span style={{ background: accent }} className="w-2.5 h-2.5 absolute -bottom-1 -left-1" />
                <span style={{ background: accent }} className="w-2.5 h-2.5 absolute -bottom-1 -right-1" />
              </>
            )}
          </div>
        )}

        {/* Live Alignment Snap Guides in Manual Design Mode */}
        {snapGuideX !== null && (
          <div
            style={{ left: snapGuideX }}
            className="absolute top-0 bottom-0 w-[1.5px] bg-fuchsia-500 z-40 pointer-events-none"
          />
        )}
        {snapGuideY !== null && (
          <div
            style={{ top: snapGuideY }}
            className="absolute left-0 right-0 h-[1.5px] bg-fuchsia-500 z-40 pointer-events-none"
          />
        )}

        {/* TOP + BODY SECTION */}
        <div className="relative z-10 flex-1 flex flex-col">
          {/* --- EXAM HEADER --- */}
          {page.isFirstPage ? (
            <div
              onClick={(e) => {
                e.stopPropagation();
                onEditHeader();
              }}
              title={isRtl ? 'انقر لتعديل ترويسة وبيانات الامتحان' : 'Click to customize exam header'}
              className="group cursor-pointer rounded-sm transition-shadow hover:ring-2 hover:ring-blue-500/60 mb-2.5"
            >
              {/* Main 3-Column Official Examination Header */}
              <div
                style={{
                  borderColor: accent,
                  backgroundColor:
                    project.templateId === 'minimalist-bw' ? 'transparent' : `${accent}08`,
                }}
                className="border p-2.5 grid grid-cols-12 items-center gap-2 relative"
              >
                {/* Column 1: Directorate / Administration / Institution / Teacher */}
                <div className="col-span-4 space-y-0.5 text-[11.5px] leading-snug font-bold text-slate-900">
                  {h.directorateName && <div>{h.directorateName}</div>}
                  {h.administrationName && (
                    <div className="font-semibold text-[11px]">{h.administrationName}</div>
                  )}
                  {h.institutionName && <div>{h.institutionName}</div>}
                  {h.teacherName && (
                    <div className="text-[10.5px] font-medium text-slate-700">{h.teacherName}</div>
                  )}
                </div>

                {/* Column 2: Center Emblem / Logo + Title + Grade & Year */}
                <div className="col-span-4 text-center flex flex-col items-center justify-center space-y-0.5">
                  {h.logoDataUrl ? (
                    <img
                      src={h.logoDataUrl}
                      alt="Logo"
                      className="h-10 w-10 object-contain mb-0.5"
                    />
                  ) : h.showEmblemPlaceholder ? (
                    <div
                      style={{ borderColor: accent, color: accent }}
                      className="w-9 h-9 rounded-full border-2 flex items-center justify-center text-[10px] font-bold mb-0.5"
                    >
                      MR1
                    </div>
                  ) : null}

                  <div style={{ color: accent }} className="text-[15px] font-extrabold leading-tight">
                    {h.examTitle}
                  </div>
                  {versionRibbon && (
                    <div className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                      {versionRibbon}
                    </div>
                  )}
                  <div className="text-[11px] font-semibold text-slate-800">
                    {[h.grade, h.academicYear ? `(${h.academicYear})` : ''].filter(Boolean).join(' — ')}
                  </div>
                </div>

                {/* Column 3: Subject / Duration / Date / Total Marks (+ Secret Control Box) */}
                <div className="col-span-4 flex items-center justify-end gap-2">
                  <div className="space-y-0.5 text-[11px] leading-snug font-semibold text-end">
                    <div className="font-bold text-slate-900">
                      {isRtl ? `المادة: ${h.subject}` : `Subject: ${h.subject}`}
                    </div>
                    {h.duration && (
                      <div>{isRtl ? `الزمن: ${h.duration}` : `Duration: ${h.duration}`}</div>
                    )}
                    {h.examDate && (
                      <div>
                        {isRtl
                          ? `التاريخ: ${formatExamNumber(h.examDate, 'rtl')}`
                          : `Date: ${h.examDate}`}
                      </div>
                    )}
                    <div style={{ color: accent }} className="font-extrabold">
                      {isRtl
                        ? `الدرجة الكلية: ${formatExamNumber(h.totalMarks, 'rtl')} درجة`
                        : `Total Marks: ${h.totalMarks}`}
                    </div>
                  </div>

                  {h.showControlSecretBox && (version === 'student' || version === 'answer-sheet') && (
                    <div className="w-16 h-[76px] border border-slate-900 flex flex-col shrink-0 bg-white">
                      <div className="text-[9.5px] font-bold text-center border-b border-slate-900 py-0.5">
                        {isRtl ? 'الرقم السري' : 'Secret No.'}
                      </div>
                      <div className="flex-1" />
                    </div>
                  )}
                </div>
              </div>

              {/* Student Information Fields Strip */}
              {(version === 'student' || version === 'answer-sheet') &&
                h.studentFields.some((f) => f.enabled) && (
                  <div className="mt-1.5 border border-slate-700 px-2.5 py-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-[11px] font-bold">
                    {h.studentFields
                      .filter((f) => f.enabled)
                      .map((f) => (
                        <div key={f.id} className="flex items-end gap-1.5">
                          <span className="shrink-0">
                            {isRtl ? `${f.labelAr}:` : `${f.labelEn}:`}
                          </span>
                          <span className="flex-1 border-b border-dotted border-slate-500 h-4" />
                        </div>
                      ))}
                  </div>
                )}

              {/* Grading Mirror Table (مرآة الدرجات) */}
              {h.showGradingMirror && version !== 'answer-key' && project.questions.length > 0 && (
                <table
                  style={{ borderColor: accent }}
                  className="mt-1.5 w-full border-collapse border text-[10.5px] text-center"
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor:
                          project.templateId === 'minimalist-bw' ? 'transparent' : `${accent}10`,
                      }}
                    >
                      <th style={{ borderColor: accent }} className="border py-0.5 px-1 font-bold">
                        {isRtl ? 'السؤال' : 'Question'}
                      </th>
                      {gradingSummary.byQuestion.slice(0, 8).map((qCol) => (
                        <th
                          key={qCol.questionId}
                          style={{ borderColor: accent }}
                          className="border py-0.5 px-1 font-bold"
                        >
                          {qCol.numberLabel}
                        </th>
                      ))}
                      <th style={{ borderColor: accent }} className="border py-0.5 px-1.5 font-extrabold">
                        {isRtl ? 'المجموع الكلي' : 'Total'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ borderColor: accent }} className="border py-1 px-1 font-semibold">
                        {isRtl ? 'الدرجة' : 'Score'}
                      </td>
                      {gradingSummary.byQuestion.slice(0, 8).map((qCol) => (
                        <td
                          key={qCol.questionId}
                          style={{ borderColor: accent }}
                          className="border py-1 px-1 text-slate-600"
                        >
                          &nbsp;&nbsp; / {formatExamNumber(qCol.marks, h.direction)}
                        </td>
                      ))}
                      <td
                        style={{ borderColor: accent }}
                        className="border py-1 px-1.5 font-bold text-slate-800"
                      >
                        &nbsp;&nbsp; / {formatExamNumber(h.totalMarks, h.direction)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              {/* General Exam Instructions */}
              {h.instructions?.trim() && version !== 'answer-key' && (
                <div className="mt-1.5 px-2.5 py-1 border border-slate-300 bg-slate-50/70 text-[11px] font-semibold text-slate-800">
                  {h.instructions}
                </div>
              )}
            </div>
          ) : h.showHeaderOnAllPages ? (
            <div className="pb-1.5 mb-2.5 border-b border-slate-400 flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>
                {h.examTitle} — {h.subject}
              </span>
              <span>{isRtl ? `تابع الأسئلة — ${h.grade}` : `Continued — ${h.grade}`}</span>
            </div>
          ) : null}

          {/* --- EXAM BODY CONTENT --- */}
          <div className={`flex-1 ${isManual ? 'relative' : 'space-y-2.5'}`}>
            {page.items.map((item) => {
              if (item.kind === 'section-banner') {
                return (
                  <div
                    key={item.section.id}
                    style={{
                      borderColor: accent,
                      backgroundColor:
                        project.templateId === 'minimalist-bw' ? 'transparent' : `${accent}12`,
                    }}
                    className="border px-3 py-1.5 rounded-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: accent }} className="font-extrabold text-[13px]">
                        {item.section.title}
                      </span>
                      {item.section.showMarksSummary && (
                        <span style={{ color: accent }} className="text-[11px] font-bold shrink-0">
                          {isRtl
                            ? `(${formatExamNumber(item.sectionMarks, 'rtl')} درجات)`
                            : `(${item.sectionMarks} Marks)`}
                        </span>
                      )}
                    </div>
                    {item.section.instructions?.trim() && (
                      <div className="text-[10.5px] text-slate-600 mt-0.5">
                        {item.section.instructions}
                      </div>
                    )}
                  </div>
                );
              }

              if (item.kind === 'answer-key-row') {
                const q = item.question;
                const num =
                  q.customNumber.trim() || formatExamNumber(item.globalIndex + 1, h.direction);
                const marks = getQuestionEffectiveMarks(q);
                return (
                  <div
                    key={q.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditQuestion(q);
                    }}
                    className="border border-slate-300 bg-slate-50/60 hover:border-blue-500 px-3 py-2 rounded-xs cursor-pointer flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1">
                      <div className="font-bold text-[12px]" style={{ color: accent }}>
                        {isRtl ? `إجابة السؤال (${num}): ` : `Question (${num}) Key: `}
                        <span className="text-slate-600 font-normal">{q.text}</span>
                      </div>
                      {q.modelAnswer?.trim() && (
                        <div className="text-[11.5px] font-semibold text-emerald-800">
                          ✓ {q.modelAnswer}
                        </div>
                      )}
                      {q.options?.length > 0 &&
                        q.correctOptionIndex !== undefined &&
                        q.options[q.correctOptionIndex] && (
                          <div className="text-[11.5px] font-semibold text-emerald-800">
                            ✓ {q.options[q.correctOptionIndex]}
                          </div>
                        )}
                      {q.subQuestions.map((sq) => (
                        <div key={sq.id} className="text-[11px] text-slate-800 ps-3">
                          <span className="font-bold">({sq.label})</span>:{' '}
                          <span className="text-emerald-800 font-semibold">
                            {sq.modelAnswer || '—'}
                          </span>{' '}
                          <span className="text-slate-500">
                            [{formatExamNumber(sq.marks, h.direction)}]
                          </span>
                        </div>
                      ))}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-[11px] shrink-0">
                      {isRtl
                        ? `${formatExamNumber(marks, 'rtl')} درجات`
                        : `${marks} Marks`}
                    </span>
                  </div>
                );
              }

              if (item.kind === 'answer-sheet-block') {
                const q = item.question;
                const num =
                  q.customNumber.trim() || formatExamNumber(item.globalIndex + 1, h.direction);
                const marks = getQuestionEffectiveMarks(q);
                const choices =
                  q.type === 'true-false'
                    ? isRtl
                      ? ['✓', '✗']
                      : ['T', 'F']
                    : isRtl
                      ? ['أ', 'ب', 'ج', 'د']
                      : ['A', 'B', 'C', 'D'];
                const subItems = q.subQuestions.length > 0 ? q.subQuestions : [{ id: q.id, label: num }];

                return (
                  <div key={q.id} className="border border-slate-300 px-3 py-2 rounded-xs space-y-1.5">
                    <div className="flex items-center justify-between text-[11.5px] font-bold">
                      <span style={{ color: accent }}>
                        {isRtl ? `إجابة السؤال (${num})` : `Question (${num}) Response`}
                      </span>
                      <span className="text-slate-600">
                        [{formatExamNumber(marks, h.direction)}]
                      </span>
                    </div>

                    {q.type === 'mcq' || q.type === 'true-false' ? (
                      <div className="flex flex-wrap gap-4 pt-1">
                        {subItems.map((si) => (
                          <div key={si.id} className="flex items-center gap-2">
                            <span className="font-bold text-[11px]">({si.label})</span>
                            {choices.map((ch) => (
                              <span
                                key={ch}
                                className="w-6 h-6 rounded-full border border-slate-700 flex items-center justify-center text-[10px] font-bold"
                              >
                                {ch}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-4 pt-2">
                        {Array.from({
                          length: Math.max(
                            2,
                            q.answerLines ||
                              q.subQuestions.reduce((a, s) => a + (s.answerLines || 2), 0) ||
                              3
                          ),
                        }).map((_, li) => (
                          <div key={li} className="border-b border-dotted border-slate-400 h-4" />
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              // Standard Student / Teacher Question Rendering
              const q = item.question;
              const isSelected = selectedId === q.id;
              const numLabel =
                q.customNumber.trim() || formatExamNumber(item.globalIndex + 1, h.direction);
              const qMarks = getQuestionEffectiveMarks(q);
              const manualStyle: React.CSSProperties | undefined = isManual
                ? {
                    position: 'absolute',
                    left: (q.manualGeometry?.x ?? marginPx) - marginPx,
                    top:
                      (q.manualGeometry?.y ?? item.autoY) -
                      page.contentTopY,
                    width: q.manualGeometry?.width ?? innerWidth,
                  }
                : undefined;

              return (
                <div
                  key={q.id}
                  style={manualStyle}
                  onPointerDown={(e) => handleStartDragQuestion(e, q, item.autoY, 'question')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectId(q.id);
                  }}
                  className={`group relative transition-all rounded-xs ${
                    q.formatting.boxed ? 'border border-slate-500 p-2.5' : 'py-1 px-1'
                  } ${
                    isSelected
                      ? 'ring-2 ring-blue-600 bg-blue-50/25'
                      : 'hover:ring-1 hover:ring-blue-400/70'
                  } ${isManual ? 'cursor-move' : ''}`}
                >
                  {/* Floating Action Controls on Hover / Selection (Hidden on Print) */}
                  <div
                    className={`no-print absolute -top-3.5 ${
                      isRtl ? 'left-2' : 'right-2'
                    } z-20 flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-900 text-white shadow-md text-[10px] ${
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    } transition-opacity`}
                  >
                    {isManual && <Move className="w-3 h-3 text-fuchsia-400 me-1" />}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditQuestion(q);
                      }}
                      className="px-1.5 py-0.5 hover:bg-white/15 rounded flex items-center gap-1"
                      title={isRtl ? 'تعديل السؤال' : 'Edit Question'}
                    >
                      <Edit3 className="w-3 h-3 text-blue-400" />
                      <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                    </button>
                    {!isManual && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveQuestionOrder(q.id, 'up');
                          }}
                          className="p-0.5 hover:bg-white/15 rounded"
                          title={isRtl ? 'لأعلى' : 'Move Up'}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveQuestionOrder(q.id, 'down');
                          }}
                          className="p-0.5 hover:bg-white/15 rounded"
                          title={isRtl ? 'لأسفل' : 'Move Down'}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateQuestion(q.id);
                      }}
                      className="p-0.5 hover:bg-white/15 rounded"
                      title={isRtl ? 'تكرار' : 'Duplicate'}
                    >
                      <Copy className="w-3 h-3 text-emerald-400" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteQuestion(q.id);
                      }}
                      className="p-0.5 hover:bg-white/15 rounded text-rose-400"
                      title={isRtl ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Resize Handle in Manual Layout Mode */}
                  {isManual && isSelected && (
                    <div
                      onPointerDown={(e) =>
                        handleStartDragQuestion(e, q, item.autoY, 'resize-question')
                      }
                      className="no-print absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white cursor-ew-resize z-30"
                      title={isRtl ? 'تغيير عرض السؤال' : 'Resize Width'}
                    />
                  )}

                  {/* Question Header Prompt + Marks Badge */}
                  <div className="flex items-start justify-between gap-3">
                    <div
                      style={{
                        fontSize: q.formatting.fontSizePt ? `${q.formatting.fontSizePt}pt` : undefined,
                        textAlign: q.formatting.textAlign,
                      }}
                      className={`flex-1 leading-relaxed ${
                        q.formatting.boldPrompt !== false ? 'font-bold' : 'font-medium'
                      }`}
                    >
                      <span>{numLabel}- </span>
                      <span>{q.text}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {q.type === 'true-false' && q.subQuestions.length === 0 && (
                        <span className="font-bold text-[12px]">( &nbsp;&nbsp;&nbsp;&nbsp; )</span>
                      )}
                      <span
                        style={{ color: accent, borderColor: `${accent}55` }}
                        className="px-1.5 py-0.5 border rounded-xs text-[10.5px] font-bold whitespace-nowrap"
                      >
                        {isRtl
                          ? `${formatExamNumber(qMarks, 'rtl')} ${
                              qMarks === 1 ? 'درجة' : qMarks === 2 ? 'درجتان' : 'درجات'
                            }`
                          : `${qMarks} ${qMarks === 1 ? 'Mark' : 'Marks'}`}
                      </span>
                    </div>
                  </div>

                  {/* Extra Paragraphs */}
                  {q.paragraphs?.map((para, pi) =>
                    para.trim() ? (
                      <p key={pi} className="mt-1 ps-3 text-[11px] leading-relaxed text-slate-800">
                        {para}
                      </p>
                    ) : null
                  )}

                  {/* Reading Comprehension Passage */}
                  {q.passageText?.trim() && (
                    <div className="mt-1.5 mx-2 p-2.5 border border-slate-400 bg-slate-50/70 rounded-xs text-[11px] leading-relaxed whitespace-pre-wrap">
                      {q.passageText}
                    </div>
                  )}

                  {/* Mathematical / Scientific LaTeX Formula */}
                  {q.latex?.trim() && (
                    <div
                      dir="ltr"
                      className="my-1.5 mx-4 py-1.5 px-3 border border-slate-200 bg-slate-50/60 rounded text-center overflow-x-auto"
                      dangerouslySetInnerHTML={{ __html: renderKatexHtml(q.latex) }}
                    />
                  )}

                  {/* Question Image / Diagram */}
                  {q.imageDataUrl && (
                    <div className="my-2 flex flex-col items-center">
                      <img
                        src={q.imageDataUrl}
                        alt={q.imageCaption || 'Question Diagram'}
                        style={{ width: `${Math.max(15, Math.min(95, q.imageWidthPct || 45))}%` }}
                        className="max-h-56 object-contain border border-slate-200 rounded-xs"
                      />
                      {q.imageCaption && (
                        <span className="text-[10px] text-slate-600 mt-0.5">{q.imageCaption}</span>
                      )}
                    </div>
                  )}

                  {/* Structured Table (Compare / Custom Table) */}
                  {q.table && q.table.headers.length > 0 && (
                    <table className="my-2 w-full border-collapse border border-slate-700 text-[11px]">
                      <thead>
                        <tr
                          style={{
                            backgroundColor:
                              project.templateId === 'minimalist-bw' ? 'transparent' : `${accent}12`,
                          }}
                        >
                          {q.table.headers.map((hdr, hi) => (
                            <th
                              key={hi}
                              className="border border-slate-700 px-2 py-1 font-bold text-center"
                            >
                              {hdr}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {q.table.rows.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className="border border-slate-700 px-2 py-1.5 text-center min-h-[26px]"
                              >
                                {cell || '\u00A0'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {/* Two-Column Matching Table (العمود أ / العمود ب) */}
                  {q.matchingPairs && q.matchingPairs.length > 0 && (
                    <table className="my-2 w-full border-collapse border border-slate-700 text-[11px]">
                      <thead>
                        <tr
                          style={{
                            backgroundColor:
                              project.templateId === 'minimalist-bw' ? 'transparent' : `${accent}12`,
                          }}
                        >
                          <th className="border border-slate-700 px-2 py-1 font-bold w-1/2">
                            {isRtl ? 'العمود (أ)' : 'Column (A)'}
                          </th>
                          <th className="border border-slate-700 px-2 py-1 font-bold w-1/2">
                            {isRtl ? 'العمود (ب)' : 'Column (B)'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {q.matchingPairs.map((pair) => (
                          <tr key={pair.id}>
                            <td className="border border-slate-700 px-2.5 py-1">{pair.colA}</td>
                            <td className="border border-slate-700 px-2.5 py-1">{pair.colB}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {/* Top-Level MCQ Options */}
                  {q.options && q.options.length > 0 && (
                    <div
                      style={{
                        gridTemplateColumns: `repeat(${q.formatting.mcqColumns || 4}, minmax(0, 1fr))`,
                      }}
                      className="grid gap-x-3 gap-y-1 mt-1.5 ps-4 text-[11px]"
                    >
                      {q.options.map((opt, oi) => {
                        const isCorrect = version === 'teacher' && q.correctOptionIndex === oi;
                        const letter = isRtl ? arLetters[oi] || oi + 1 : enLetters[oi] || oi + 1;
                        return (
                          <div
                            key={oi}
                            className={`flex items-center gap-1 ${
                              isCorrect ? 'font-bold text-emerald-700 underline' : ''
                            }`}
                          >
                            <span className="font-bold">({letter})</span>
                            <span>{opt}</span>
                            {isCorrect && <span>✓</span>}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Subquestions */}
                  {q.subQuestions && q.subQuestions.length > 0 && (
                    <div className="mt-1.5 ps-4 space-y-2">
                      {q.subQuestions.map((sq) => (
                        <div key={sq.id} className="space-y-1">
                          <div className="flex items-start justify-between gap-2 text-[11.5px]">
                            <div className="font-semibold">
                              <span className="font-bold">({sq.label}) </span>
                              <span>{sq.text}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-[10.5px] text-slate-600">
                              {q.type === 'true-false' && (
                                <span className="font-bold text-slate-900">( &nbsp;&nbsp;&nbsp;&nbsp; )</span>
                              )}
                              <span>[{formatExamNumber(sq.marks, h.direction)}]</span>
                            </div>
                          </div>

                          {sq.latex?.trim() && (
                            <div
                              dir="ltr"
                              className="py-1 text-center"
                              dangerouslySetInnerHTML={{ __html: renderKatexHtml(sq.latex) }}
                            />
                          )}

                          {sq.options && sq.options.length > 0 && (
                            <div
                              style={{
                                gridTemplateColumns: `repeat(${q.formatting.mcqColumns || 4}, minmax(0, 1fr))`,
                              }}
                              className="grid gap-2 ps-3 text-[11px]"
                            >
                              {sq.options.map((opt, oi) => {
                                const letter = isRtl
                                  ? arLetters[oi] || oi + 1
                                  : enLetters[oi] || oi + 1;
                                return (
                                  <div key={oi}>
                                    <span className="font-bold">({letter})</span> {opt}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {version === 'student' &&
                            sq.answerLines > 0 &&
                            q.answerSpaceStyle !== 'none' && (
                              <AnswerSpacePreview
                                lines={sq.answerLines}
                                style={q.answerSpaceStyle}
                              />
                            )}

                          {version === 'teacher' && sq.modelAnswer?.trim() && (
                            <div className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-400 text-emerald-900 text-[10.5px] font-semibold">
                              ✓ {isRtl ? 'الإجابة: ' : 'Answer: '}
                              {sq.modelAnswer}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Question-Level Answer Space (Student Version) */}
                  {version === 'student' &&
                    q.answerLines > 0 &&
                    q.answerSpaceStyle !== 'none' && (
                      <div className="mt-1.5 px-2">
                        <AnswerSpacePreview lines={q.answerLines} style={q.answerSpaceStyle} />
                      </div>
                    )}

                  {/* Question-Level Model Answer (Teacher Version) */}
                  {version === 'teacher' && q.modelAnswer?.trim() && (
                    <div className="mt-2 mx-2 px-3 py-1.5 rounded bg-emerald-50 border border-emerald-500 text-emerald-900 text-[11px] font-semibold">
                      <span className="font-bold">
                        {isRtl ? '✓ نموذج الإجابة: ' : '✓ Model Answer: '}
                      </span>
                      {q.modelAnswer}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Manual Decorative Freeform Elements on Page */}
            {(page.manualElements || []).map((el) => {
              const isSelected = selectedId === el.id;
              return (
                <div
                  key={el.id}
                  onPointerDown={(e) => handleStartDragDecor(e, el, 'decor')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectId(el.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: el.x - marginPx,
                    top: el.y - page.contentTopY,
                    width: el.width,
                    height: el.height,
                    color: el.color || '#111827',
                    backgroundColor: el.backgroundColor || 'transparent',
                    borderStyle:
                      el.kind === 'divider'
                        ? 'none'
                        : el.borderStyle && el.borderStyle !== 'none'
                          ? el.borderStyle
                          : 'none',
                    borderWidth:
                      el.borderStyle && el.borderStyle !== 'none' && el.kind !== 'divider'
                        ? '1.5px'
                        : 0,
                    borderColor: el.color || accent,
                    fontSize: `${el.fontSizePt || 12}pt`,
                    fontWeight: el.bold ? 700 : 500,
                    textAlign: el.align || (isRtl ? 'right' : 'left'),
                  }}
                  className={`z-20 p-1.5 flex items-center cursor-move ${
                    isSelected ? 'ring-2 ring-fuchsia-500' : 'hover:ring-1 hover:ring-fuchsia-400'
                  }`}
                >
                  {el.kind === 'divider' ? (
                    <div
                      style={{
                        borderTopWidth: '2px',
                        borderTopStyle: el.borderStyle === 'dashed' ? 'dashed' : 'solid',
                        borderColor: el.color || accent,
                      }}
                      className="w-full"
                    />
                  ) : el.kind === 'image' && el.imageDataUrl ? (
                    <img
                      src={el.imageDataUrl}
                      alt="Element"
                      className="w-full h-full object-contain pointer-events-none"
                    />
                  ) : (
                    <div className="w-full whitespace-pre-wrap">{el.text}</div>
                  )}

                  {isSelected && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteManualElement(el.id);
                        }}
                        className="no-print absolute -top-3 -left-2 p-1 rounded bg-rose-600 text-white shadow"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <div
                        onPointerDown={(e) => handleStartDragDecor(e, el, 'resize-decor')}
                        className="no-print absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-fuchsia-600 border-2 border-white cursor-nwse-resize"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* End-of-Questions Ornament on Final Page */}
          {page.isLastPage && h.endOfExamText?.trim() && version !== 'answer-sheet' && (
            <div
              style={{ color: accent }}
              className="pt-3 pb-1 text-center font-extrabold text-[12px]"
            >
              {h.endOfExamText}
            </div>
          )}
        </div>

        {/* --- PAGE FOOTER & PAGE NUMBERING --- */}
        {(h.showFooter || h.showPageNumbers) && (
          <div className="relative z-10 pt-1.5 mt-1 border-t border-slate-300 flex items-center justify-between text-[10.5px] font-semibold text-slate-600">
            {h.showFooter && h.footerText ? <span>{h.footerText}</span> : <span />}
            {h.showPageNumbers && (
              <span>
                {isRtl
                  ? `صفحة ${formatExamNumber(page.pageIndex + 1, 'rtl')} من ${formatExamNumber(
                      totalPages,
                      'rtl'
                    )}`
                  : `Page ${page.pageIndex + 1} of ${totalPages}`}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const AnswerSpacePreview: React.FC<{
  lines: number;
  style: ExamQuestion['answerSpaceStyle'];
}> = ({ lines, style }) => {
  if (style === 'none' || lines <= 0) return null;

  if (style === 'blank') {
    return (
      <div
        style={{ height: lines * 24 }}
        className="w-full border border-slate-400 rounded-xs bg-white"
      />
    );
  }

  if (style === 'grid') {
    return (
      <div
        style={{
          height: lines * 24,
          backgroundImage:
            'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
        className="w-full border border-slate-400 rounded-xs"
      />
    );
  }

  return (
    <div className="space-y-4 pt-1">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`h-4 border-b border-slate-400 ${
            style === 'dotted' ? 'border-dotted' : 'border-solid'
          }`}
        />
      ))}
    </div>
  );
};

export { GripVertical };
