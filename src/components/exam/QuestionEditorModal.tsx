import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  Check,
  ImagePlus,
  Plus,
  Sigma,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnswerSpaceStyle,
  ExamMatchingPair,
  ExamQuestion,
  ExamQuestionType,
  ExamSection,
  ExamSubQuestion,
  ExamTableData,
  QUESTION_TYPES_META,
  getQuestionEffectiveMarks,
} from '../../types/exam';
import { Language } from '../../types/studio';

interface QuestionEditorModalProps {
  isOpen: boolean;
  language: Language;
  direction: 'rtl' | 'ltr';
  sections: ExamSection[];
  defaultSectionId: string;
  initialType?: ExamQuestionType;
  existingQuestion?: ExamQuestion | null;
  prefilledText?: string;
  prefilledImage?: string | null;
  onClose: () => void;
  onSave: (question: ExamQuestion) => void;
}

const MATH_AND_SCIENCE_PRESETS = [
  { label: 'القانون العام', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'تكامل محدد', latex: '\\int_{0}^{\\pi} \\sin(x)\\,dx = 2' },
  { label: 'قانون أوم', latex: 'V = I \\times R \\quad , \\quad P = I^2 \\cdot R' },
  { label: 'قانون نيوتن', latex: '\\sum \\vec{F} = m \\cdot \\vec{a}' },
  { label: 'تفاعل تعادل كيميائي', latex: 'H_2SO_4 + 2NaOH \\rightarrow Na_2SO_4 + 2H_2O' },
  { label: 'البناء الضوئي', latex: '6CO_2 + 6H_2O \\xrightarrow{\\text{Light}} C_6H_{12}O_6 + 6O_2 \\uparrow' },
  { label: 'فيثاغورس', latex: 'c = \\sqrt{a^2 + b^2}' },
];

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  isOpen,
  language,
  direction,
  sections,
  defaultSectionId,
  initialType = 'mcq',
  existingQuestion,
  prefilledText,
  prefilledImage,
  onClose,
  onSave,
}) => {
  const isAr = language === 'ar';
  const imgInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<ExamQuestionType>(initialType);
  const [sectionId, setSectionId] = useState(defaultSectionId);
  const [customNumber, setCustomNumber] = useState('');
  const [text, setText] = useState('');
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [marks, setMarks] = useState<number>(2);
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctOptionIndex, setCorrectOptionIndex] = useState<number | undefined>(0);
  const [passageText, setPassageText] = useState('');
  const [latex, setLatex] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageWidthPct, setImageWidthPct] = useState<number>(45);
  const [imageCaption, setImageCaption] = useState('');
  const [table, setTable] = useState<ExamTableData | null>(null);
  const [matchingPairs, setMatchingPairs] = useState<ExamMatchingPair[]>([]);
  const [subQuestions, setSubQuestions] = useState<ExamSubQuestion[]>([]);
  const [answerSpaceStyle, setAnswerSpaceStyle] = useState<AnswerSpaceStyle>('dotted');
  const [answerLines, setAnswerLines] = useState<number>(2);
  const [modelAnswer, setModelAnswer] = useState('');
  const [boldPrompt, setBoldPrompt] = useState(true);
  const [boxed, setBoxed] = useState(false);
  const [fontSizePt, setFontSizePt] = useState<number | undefined>(undefined);
  const [mcqColumns, setMcqColumns] = useState<1 | 2 | 4>(4);

  useEffect(() => {
    if (!isOpen) return;

    if (existingQuestion) {
      setType(existingQuestion.type);
      setSectionId(existingQuestion.sectionId || defaultSectionId);
      setCustomNumber(existingQuestion.customNumber || '');
      setText(existingQuestion.text);
      setParagraphs(existingQuestion.paragraphs || []);
      setMarks(existingQuestion.marks);
      setOptions(
        existingQuestion.options?.length ? [...existingQuestion.options] : ['', '', '', '']
      );
      setCorrectOptionIndex(existingQuestion.correctOptionIndex);
      setPassageText(existingQuestion.passageText || '');
      setLatex(existingQuestion.latex || '');
      setImageDataUrl(existingQuestion.imageDataUrl || null);
      setImageWidthPct(existingQuestion.imageWidthPct || 45);
      setImageCaption(existingQuestion.imageCaption || '');
      setTable(existingQuestion.table ? structuredClone(existingQuestion.table) : null);
      setMatchingPairs(
        existingQuestion.matchingPairs ? structuredClone(existingQuestion.matchingPairs) : []
      );
      setSubQuestions(
        existingQuestion.subQuestions ? structuredClone(existingQuestion.subQuestions) : []
      );
      setAnswerSpaceStyle(existingQuestion.answerSpaceStyle || 'dotted');
      setAnswerLines(existingQuestion.answerLines ?? 2);
      setModelAnswer(existingQuestion.modelAnswer || '');
      setBoldPrompt(existingQuestion.formatting?.boldPrompt !== false);
      setBoxed(Boolean(existingQuestion.formatting?.boxed));
      setFontSizePt(existingQuestion.formatting?.fontSizePt);
      setMcqColumns(existingQuestion.formatting?.mcqColumns || 4);
    } else {
      const meta = QUESTION_TYPES_META.find((m) => m.type === initialType) || QUESTION_TYPES_META[0];
      setType(initialType);
      setSectionId(defaultSectionId);
      setCustomNumber('');
      setText(
        prefilledText ||
          (direction === 'rtl' ? meta.defaultPromptPrefixAr : meta.defaultPromptPrefixEn)
      );
      setParagraphs([]);
      setMarks(meta.defaultMarks);
      setOptions(initialType === 'mcq' ? ['الاختيار الأول', 'الاختيار الثاني', 'الاختيار الثالث', 'الاختيار الرابع'] : []);
      setCorrectOptionIndex(initialType === 'mcq' ? 0 : undefined);
      setPassageText('');
      setLatex(
        initialType === 'math-problem'
          ? 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'
          : initialType === 'science-question'
            ? '2H_2 + O_2 \\rightarrow 2H_2O'
            : ''
      );
      setImageDataUrl(prefilledImage || null);
      setImageWidthPct(45);
      setImageCaption('');
      setTable(
        initialType === 'compare'
          ? {
              headers:
                direction === 'rtl'
                  ? ['وجه المقارنة', 'العنصر الأول', 'العنصر الثاني']
                  : ['Aspect', 'Item A', 'Item B'],
              rows: [
                ['', '', ''],
                ['', '', ''],
              ],
            }
          : null
      );
      setMatchingPairs(
        initialType === 'matching'
          ? [
              { id: `mp-${crypto.randomUUID()}`, colA: '١- ', colB: '(أ) ', correctMatchLabel: '' },
              { id: `mp-${crypto.randomUUID()}`, colA: '٢- ', colB: '(ب) ', correctMatchLabel: '' },
              { id: `mp-${crypto.randomUUID()}`, colA: '٣- ', colB: '(ج) ', correctMatchLabel: '' },
            ]
          : []
      );
      setSubQuestions([]);
      setAnswerSpaceStyle(meta.defaultLines > 0 ? 'dotted' : 'none');
      setAnswerLines(meta.defaultLines);
      setModelAnswer('');
      setBoldPrompt(true);
      setBoxed(false);
      setFontSizePt(undefined);
      setMcqColumns(4);
    }
  }, [
    isOpen,
    existingQuestion,
    initialType,
    defaultSectionId,
    direction,
    prefilledText,
    prefilledImage,
  ]);

  const katexPreview = useMemo(() => {
    if (!latex.trim()) return '';
    try {
      return katex.renderToString(latex, { throwOnError: false });
    } catch {
      return '';
    }
  }, [latex]);

  if (!isOpen) return null;

  const handleChangeType = (nextType: ExamQuestionType) => {
    setType(nextType);
    const meta = QUESTION_TYPES_META.find((m) => m.type === nextType);
    if (meta && !existingQuestion) {
      setText(direction === 'rtl' ? meta.defaultPromptPrefixAr : meta.defaultPromptPrefixEn);
      setMarks(meta.defaultMarks);
      setAnswerLines(meta.defaultLines);
      setAnswerSpaceStyle(meta.defaultLines > 0 ? 'dotted' : 'none');
    }
    if (nextType === 'mcq' && options.length === 0) {
      setOptions(['', '', '', '']);
      setCorrectOptionIndex(0);
    }
    if (nextType === 'compare' && !table) {
      setTable({
        headers:
          direction === 'rtl'
            ? ['وجه المقارنة', 'العنصر الأول', 'العنصر الثاني']
            : ['Aspect', 'Item A', 'Item B'],
        rows: [
          ['', '', ''],
          ['', '', ''],
        ],
      });
    }
    if (nextType === 'matching' && matchingPairs.length === 0) {
      setMatchingPairs([
        { id: `mp-${crypto.randomUUID()}`, colA: '١- ', colB: '(أ) ' },
        { id: `mp-${crypto.randomUUID()}`, colA: '٢- ', colB: '(ب) ' },
        { id: `mp-${crypto.randomUUID()}`, colA: '٣- ', colB: '(ج) ' },
      ]);
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddSubQuestion = () => {
    const arLabels = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];
    const idx = subQuestions.length;
    setSubQuestions((prev) => [
      ...prev,
      {
        id: `sq-${crypto.randomUUID()}`,
        label: direction === 'rtl' ? arLabels[idx] || String(idx + 1) : String.fromCharCode(97 + idx),
        text: '',
        marks: 1,
        options: type === 'mcq' ? ['', '', '', ''] : undefined,
        answerLines: type === 'mcq' ? 0 : 1,
        modelAnswer: '',
      },
    ]);
  };

  const handleSubmit = () => {
    const cleanOptions =
      type === 'mcq'
        ? options.filter((o) => o.trim().length > 0)
        : options.filter((o) => o.trim().length > 0);

    const built: ExamQuestion = {
      id: existingQuestion?.id || `q-${crypto.randomUUID()}`,
      sectionId: sectionId || defaultSectionId,
      type,
      customNumber: customNumber.trim(),
      text: text.trim() || (direction === 'rtl' ? 'سؤال جديد' : 'New Question'),
      paragraphs: paragraphs.filter((p) => p.trim().length > 0),
      marks: Number(marks) || 1,
      options: cleanOptions,
      correctOptionIndex: cleanOptions.length > 0 ? correctOptionIndex : undefined,
      passageText: passageText.trim() || undefined,
      latex: latex.trim() || undefined,
      imageDataUrl,
      imageWidthPct,
      imageCaption: imageCaption.trim() || undefined,
      table,
      matchingPairs: matchingPairs.length > 0 ? matchingPairs : undefined,
      subQuestions,
      answerSpaceStyle,
      answerLines: Number(answerLines) || 0,
      modelAnswer: modelAnswer.trim(),
      formatting: {
        boldPrompt,
        boxed,
        fontSizePt,
        keepTogether: true,
        mcqColumns,
      },
      manualGeometry: existingQuestion?.manualGeometry,
    };

    built.marks = getQuestionEffectiveMarks(built);
    onSave(built);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold">
              {existingQuestion
                ? isAr
                  ? 'تعديل السؤال وتوزيع درجاته'
                  : 'Edit Exam Question'
                : isAr
                  ? 'إضافة سؤال جديد إلى ورقة الامتحان'
                  : 'Add New Question to Exam'}
            </h2>
            <p className="text-[11px] text-studio-500">
              {isAr
                ? 'يدعم ١٥ نوعاً من الأسئلة، الفقرات المتعددة، الجداول، الصور، المعادلات، والنقاط الفرعية'
                : 'Supports 15 question types, tables, diagrams, KaTeX equations, subquestions & model answers'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Row 1: Question Type, Section, Custom Number, Marks */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-studio-500 mb-1">
              {isAr ? 'نوع السؤال (١٥ نوعاً تعليمياً):' : 'Question Type (15 Types):'}
            </label>
            <select
              value={type}
              onChange={(e) => handleChangeType(e.target.value as ExamQuestionType)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
            >
              {QUESTION_TYPES_META.map((m) => (
                <option key={m.type} value={m.type}>
                  {isAr ? m.labelAr : m.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-studio-500 mb-1">
              {isAr ? 'القسم التابع له:' : 'Exam Section:'}
            </label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-studio-500 mb-1">
                {isAr ? 'ترقيم مخصص' : 'Number'}
              </label>
              <input
                type="text"
                value={customNumber}
                onChange={(e) => setCustomNumber(e.target.value)}
                placeholder={isAr ? 'تلقائي' : 'Auto'}
                className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-2 text-xs outline-none select-text"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-studio-500 mb-1">
                {isAr ? 'الدرجة' : 'Marks'}
              </label>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={marks}
                onChange={(e) => setMarks(Number(e.target.value))}
                disabled={subQuestions.length > 0}
                className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-2 text-xs font-bold outline-none select-text disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* Main Question Text + Extra Paragraphs */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold">
              {isAr ? 'نص رأس السؤال:' : 'Question Prompt:'}
            </label>
            <button
              type="button"
              onClick={() => setParagraphs((prev) => [...prev, ''])}
              className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              {isAr ? '+ إضافة فقرة نصية إضافية' : '+ Add Extra Paragraph'}
            </button>
          </div>
          <textarea
            rows={2}
            dir={direction}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
          />

          {paragraphs.map((p, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <textarea
                rows={2}
                dir={direction}
                value={p}
                onChange={(e) =>
                  setParagraphs((prev) => prev.map((val, i) => (i === idx ? e.target.value : val)))
                }
                placeholder={isAr ? `فقرة إضافية ${idx + 1}...` : `Paragraph ${idx + 1}...`}
                className="flex-1 rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-1.5 text-xs outline-none select-text"
              />
              <button
                type="button"
                onClick={() => setParagraphs((prev) => prev.filter((_, i) => i !== idx))}
                className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Reading Comprehension Passage (shown automatically for comprehension or if populated) */}
        {(type === 'comprehension' || passageText) && (
          <div>
            <label className="block text-xs font-bold text-amber-600 dark:text-amber-400 mb-1">
              {isAr ? 'نص القطعة / الفهم المقروء (يظهر داخل إطار مخصص):' : 'Reading Passage Text:'}
            </label>
            <textarea
              rows={4}
              dir={direction}
              value={passageText}
              onChange={(e) => setPassageText(e.target.value)}
              placeholder={
                isAr
                  ? 'اكتب أو الصق قطعة القراءة المتحررة أو النص الأدبي هنا...'
                  : 'Enter reading comprehension passage here...'
              }
              className="w-full rounded-xl bg-amber-50/40 dark:bg-studio-800 border border-amber-300 dark:border-studio-700 px-3 py-2 text-xs outline-none select-text"
            />
          </div>
        )}

        {/* Multiple-Choice Options Editor */}
        {type === 'mcq' && subQuestions.length === 0 && (
          <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">
                {isAr
                  ? 'الاختيارات (حدد الدائرة الخضراء بجانب الإجابة الصحيحة لنسخة المعلم):'
                  : 'Choices (mark the correct answer for Teacher Copy):'}
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <span>{isAr ? 'الأعمدة:' : 'Columns:'}</span>
                {([1, 2, 4] as const).map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setMcqColumns(col)}
                    className={`px-2 py-0.5 rounded border ${
                      mcqColumns === col
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-studio-300 dark:border-studio-700'
                    }`}
                  >
                    {col}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setOptions((prev) => [...prev, ''])}
                  className="text-blue-600 dark:text-blue-400 font-bold"
                >
                  + {isAr ? 'خيار' : 'Option'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCorrectOptionIndex(idx)}
                    title={isAr ? 'تعيين كإجابة صحيحة' : 'Mark as correct'}
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                      correctOptionIndex === idx
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-studio-400 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="text"
                    dir={direction}
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={isAr ? `الاختيار ${idx + 1}` : `Option ${idx + 1}`}
                    className="flex-1 rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1.5 text-xs outline-none select-text"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Matching Columns Editor */}
        {(type === 'matching' || matchingPairs.length > 0) && (
          <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">
                {isAr ? 'عناصر التوصيل — العمود (أ) والعمود (ب):' : 'Matching Columns (A & B):'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setMatchingPairs((prev) => [
                    ...prev,
                    { id: `mp-${crypto.randomUUID()}`, colA: '', colB: '' },
                  ])
                }
                className="text-xs text-blue-600 dark:text-blue-400 font-bold"
              >
                + {isAr ? 'إضافة صف توصيل' : 'Add Pair'}
              </button>
            </div>
            <div className="space-y-1.5">
              {matchingPairs.map((mp, idx) => (
                <div key={mp.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={mp.colA}
                    onChange={(e) =>
                      setMatchingPairs((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, colA: e.target.value } : item))
                      )
                    }
                    placeholder={isAr ? `العمود (أ) - ${idx + 1}` : `Column A - ${idx + 1}`}
                    className="col-span-5 rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1.5 text-xs select-text"
                  />
                  <input
                    type="text"
                    value={mp.colB}
                    onChange={(e) =>
                      setMatchingPairs((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, colB: e.target.value } : item))
                      )
                    }
                    placeholder={isAr ? `العمود (ب) - ${idx + 1}` : `Column B - ${idx + 1}`}
                    className="col-span-6 rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1.5 text-xs select-text"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setMatchingPairs((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 p-1 text-rose-500 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rich Add-Ons Toolbar: Table, Math/Science LaTeX, Image, Subquestions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setTable(
                table
                  ? null
                  : {
                      headers:
                        direction === 'rtl'
                          ? ['وجه المقارنة', 'العنصر الأول', 'العنصر الثاني']
                          : ['Column 1', 'Column 2', 'Column 3'],
                      rows: [
                        ['', '', ''],
                        ['', '', ''],
                      ],
                    }
              )
            }
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
              table
                ? 'border-blue-600 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                : 'border-studio-300 dark:border-studio-700'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>{table ? (isAr ? 'إزالة الجدول' : 'Remove Table') : isAr ? '+ جدول / مقارنة' : '+ Table'}</span>
          </button>

          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl border border-studio-300 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-semibold flex items-center gap-1.5"
          >
            <ImagePlus className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isAr ? '+ صورة / رسم توضيحي' : '+ Image / Diagram'}</span>
          </button>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadImage}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleAddSubQuestion}
            className="px-3 py-1.5 rounded-xl border border-studio-300 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-purple-500" />
            <span>{isAr ? '+ إضافة سؤال فرعي (أ، ب، ج)' : '+ Add Subquestion'}</span>
          </button>
        </div>

        {/* Interactive Table Editor */}
        {table && (
          <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 space-y-2 overflow-x-auto">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{isAr ? 'جدول البيانات / المقارنة:' : 'Question Table:'}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTable({
                      headers: [...table.headers, isAr ? 'عمود جديد' : 'Column'],
                      rows: table.rows.map((r) => [...r, '']),
                    })
                  }
                  className="text-blue-600 dark:text-blue-400 text-[11px]"
                >
                  + {isAr ? 'عمود' : 'Column'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTable({
                      ...table,
                      rows: [...table.rows, Array(table.headers.length).fill('')],
                    })
                  }
                  className="text-emerald-600 dark:text-emerald-400 text-[11px]"
                >
                  + {isAr ? 'صف' : 'Row'}
                </button>
              </div>
            </div>

            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  {table.headers.map((hdr, ci) => (
                    <th key={ci} className="border border-studio-300 dark:border-studio-700 p-1">
                      <input
                        type="text"
                        value={hdr}
                        onChange={(e) => {
                          const nextH = [...table.headers];
                          nextH[ci] = e.target.value;
                          setTable({ ...table, headers: nextH });
                        }}
                        className="w-full bg-transparent font-bold text-center outline-none select-text"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border border-studio-300 dark:border-studio-700 p-1">
                        <input
                          type="text"
                          value={cell}
                          placeholder={isAr ? '(يُترك فارغاً للطالب أو يُملأ)' : 'Cell text...'}
                          onChange={(e) => {
                            const nextRows = table.rows.map((r) => [...r]);
                            nextRows[ri][ci] = e.target.value;
                            setTable({ ...table, rows: nextRows });
                          }}
                          className="w-full bg-transparent text-center outline-none select-text"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Mathematical & Scientific Equations (KaTeX) */}
        <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 space-y-2">
          <div className="flex items-center justify-between flex-wrap gap-1">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <Sigma className="w-4 h-4 text-blue-500" />
              <span>
                {isAr
                  ? 'معادلة رياضية أو علمية (اختياري — LaTeX / KaTeX):'
                  : 'Mathematical / Scientific Formula (Optional LaTeX):'}
              </span>
            </span>
            <div className="flex flex-wrap gap-1">
              {MATH_AND_SCIENCE_PRESETS.map((pr) => (
                <button
                  key={pr.label}
                  type="button"
                  onClick={() => setLatex(pr.latex)}
                  className="px-2 py-0.5 rounded bg-studio-200/70 dark:bg-studio-700 hover:bg-blue-600 hover:text-white text-[10px] font-medium transition-colors"
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            dir="ltr"
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            placeholder="e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}  or  2H_2 + O_2 \rightarrow 2H_2O"
            className="w-full rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-3 py-1.5 font-mono text-xs outline-none select-text"
          />
          {katexPreview && (
            <div
              dir="ltr"
              className="p-2 rounded-lg bg-white text-slate-900 border border-studio-200 text-center overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: katexPreview }}
            />
          )}
        </div>

        {/* Uploaded Image Preview & Width Control */}
        {imageDataUrl && (
          <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 flex flex-col sm:flex-row items-center gap-4">
            <img
              src={imageDataUrl}
              alt="Preview"
              className="h-24 w-auto object-contain rounded border border-studio-300 bg-white"
            />
            <div className="flex-1 space-y-2 w-full">
              <div className="flex items-center gap-2 text-xs">
                <span>{isAr ? 'حجم الشكل في الصفحة:' : 'Image Width:'}</span>
                <input
                  type="range"
                  min={20}
                  max={90}
                  value={imageWidthPct}
                  onChange={(e) => setImageWidthPct(Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
                <span className="font-mono">{imageWidthPct}%</span>
              </div>
              <input
                type="text"
                value={imageCaption}
                onChange={(e) => setImageCaption(e.target.value)}
                placeholder={isAr ? 'تسمية توضيحية أسفل الشكل (اختياري)...' : 'Figure caption (optional)...'}
                className="w-full rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1 text-xs select-text"
              />
            </div>
            <button
              type="button"
              onClick={() => setImageDataUrl(null)}
              className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Subquestions List */}
        {subQuestions.length > 0 && (
          <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/25 space-y-2.5">
            <div className="text-xs font-bold text-purple-600 dark:text-purple-400">
              {isAr
                ? 'النقاط الفرعية للسؤال (يُحسب مجموع درجات السؤال تلقائياً من النقاط الفرعية):'
                : 'Subquestions (total question marks auto-summed from subquestions):'}
            </div>
            {subQuestions.map((sq, idx) => (
              <div
                key={sq.id}
                className="p-2.5 rounded-xl bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 space-y-2"
              >
                <div className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={sq.label}
                    onChange={(e) =>
                      setSubQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                      )
                    }
                    className="col-span-2 sm:col-span-1 rounded-lg bg-studio-100 dark:bg-studio-800 px-2 py-1 text-xs font-bold text-center select-text"
                  />
                  <input
                    type="text"
                    dir={direction}
                    value={sq.text}
                    onChange={(e) =>
                      setSubQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                      )
                    }
                    placeholder={isAr ? 'نص النقطة الفرعية...' : 'Subquestion text...'}
                    className="col-span-7 sm:col-span-8 rounded-lg bg-studio-100 dark:bg-studio-800 px-2.5 py-1 text-xs select-text"
                  />
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={sq.marks}
                    onChange={(e) =>
                      setSubQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, marks: Number(e.target.value) } : item
                        )
                      )
                    }
                    title={isAr ? 'الدرجة' : 'Marks'}
                    className="col-span-2 rounded-lg bg-studio-100 dark:bg-studio-800 px-2 py-1 text-xs font-bold text-center select-text"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSubQuestions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 p-1 text-rose-500 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Subquestion MCQ Options if MCQ */}
                {sq.options && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 ps-4">
                    {sq.options.map((opt, oi) => (
                      <input
                        key={oi}
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setSubQuestions((prev) =>
                            prev.map((item, i) => {
                              if (i !== idx || !item.options) return item;
                              const nextOpts = [...item.options];
                              nextOpts[oi] = e.target.value;
                              return { ...item, options: nextOpts };
                            })
                          )
                        }
                        placeholder={isAr ? `اختيار ${oi + 1}` : `Choice ${oi + 1}`}
                        className="rounded bg-studio-50 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1 text-[11px] select-text"
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 ps-4">
                  <input
                    type="text"
                    value={sq.modelAnswer || ''}
                    onChange={(e) =>
                      setSubQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, modelAnswer: e.target.value } : item
                        )
                      )
                    }
                    placeholder={isAr ? 'نموذج إجابة النقطة الفرعية (للمعلم)...' : 'Subquestion model answer...'}
                    className="sm:col-span-2 rounded bg-emerald-50/50 dark:bg-studio-800 border border-emerald-300/60 dark:border-studio-700 px-2.5 py-1 text-[11px] select-text"
                  />
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-studio-500">{isAr ? 'أسطر الإجابة:' : 'Lines:'}</span>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      value={sq.answerLines}
                      onChange={(e) =>
                        setSubQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, answerLines: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-14 rounded bg-studio-100 dark:bg-studio-800 px-2 py-1 text-center select-text"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Answer Space & Formatting Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-studio-50 dark:bg-studio-800/40 border border-studio-200 dark:border-studio-700">
          <div>
            <label className="block text-[11px] font-bold text-studio-500 mb-1">
              {isAr ? 'نمط مساحة إجابة الطالب:' : 'Answer Space Style:'}
            </label>
            <select
              value={answerSpaceStyle}
              onChange={(e) => setAnswerSpaceStyle(e.target.value as AnswerSpaceStyle)}
              className="w-full rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1.5 text-xs"
            >
              <option value="dotted">{isAr ? 'أسطر منقطة للكتابة' : 'Dotted Answer Lines'}</option>
              <option value="ruled">{isAr ? 'أسطر متصلة كلاسيكية' : 'Solid Ruled Lines'}</option>
              <option value="grid">{isAr ? 'شبكة تربيعية (رياضيات ورسم)' : 'Math Graph Grid'}</option>
              <option value="blank">{isAr ? 'مربع إجابة فارغ' : 'Blank Box'}</option>
              <option value="none">{isAr ? 'بدون أسطر إجابة' : 'No Answer Space'}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-studio-500 mb-1">
              {isAr ? 'عدد أسطر الإجابة تحت السؤال:' : 'Answer Lines Count:'}
            </label>
            <input
              type="number"
              min={0}
              max={22}
              value={answerLines}
              onChange={(e) => setAnswerLines(Number(e.target.value))}
              className="w-full rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 px-2.5 py-1.5 text-xs select-text"
            />
          </div>

          <div className="flex flex-col justify-center gap-1.5 pt-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={boldPrompt}
                onChange={(e) => setBoldPrompt(e.target.checked)}
                className="accent-blue-600"
              />
              <span>{isAr ? 'خط عريض لنص السؤال' : 'Bold Question Text'}</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={boxed}
                onChange={(e) => setBoxed(e.target.checked)}
                className="accent-blue-600"
              />
              <span>{isAr ? 'وضع السؤال داخل إطار مستقل' : 'Enclose Question in Box'}</span>
            </label>
          </div>
        </div>

        {/* Teacher Model Answer (Hidden in Student Copy!) */}
        <div>
          <label className="block text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-1">
            {isAr
              ? 'نموذج الإجابة الرسمي (يُخفى تلقائياً في نسخة الطالب ويظهر في نسخة المعلم ونموذج الإجابة):'
              : 'Model Answer (Hidden in Student Version — Shown in Teacher Copy & Answer Key):'}
          </label>
          <textarea
            rows={2}
            dir={direction}
            value={modelAnswer}
            onChange={(e) => setModelAnswer(e.target.value)}
            placeholder={
              isAr
                ? 'اكتب الإجابة النموذجية وتوزيع الدرجات الجزئية هنا...'
                : 'Enter model answer & grading notes here...'
            }
            className="w-full rounded-xl bg-emerald-50/40 dark:bg-studio-800 border border-emerald-400/60 dark:border-studio-700 px-3 py-2 text-xs outline-none select-text"
          />
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-studio-200 dark:border-studio-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
          >
            {existingQuestion
              ? isAr
                ? 'حفظ تعديلات السؤال'
                : 'Save Changes'
              : isAr
                ? 'إدراج السؤال في الورقة'
                : 'Insert Question'}
          </button>
        </div>
      </div>
    </div>
  );
};
