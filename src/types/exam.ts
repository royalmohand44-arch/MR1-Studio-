export type ExamTemplateId =
  | 'egyptian-ministry'
  | 'professional-teacher'
  | 'monthly-assessment'
  | 'weekly-assessment'
  | 'final-exam'
  | 'mock-exam'
  | 'minimalist-bw'
  | 'custom-branded';

export type ExamLayoutMode = 'auto' | 'manual';

export type ExamOutputVersion =
  | 'student'
  | 'teacher'
  | 'answer-key'
  | 'answer-sheet';

export type ExamBorderStyle = 'double' | 'ornate' | 'single' | 'minimal' | 'none';

export type ExamQuestionType =
  | 'mcq'
  | 'true-false'
  | 'fill-blank'
  | 'explain-why'
  | 'what-happens'
  | 'compare'
  | 'give-reasons'
  | 'define'
  | 'short-answer'
  | 'essay'
  | 'comprehension'
  | 'translation'
  | 'math-problem'
  | 'science-question'
  | 'matching';

export type AnswerSpaceStyle = 'ruled' | 'dotted' | 'grid' | 'blank' | 'none';

export interface StudentInfoField {
  id: string;
  labelAr: string;
  labelEn: string;
  enabled: boolean;
  widthSpan?: 1 | 2;
}

export interface ExamHeaderConfig {
  examTitle: string;
  subject: string;
  grade: string;
  academicYear: string;
  examType: string;
  duration: string;
  examDate: string;
  totalMarks: number;
  directorateName: string;
  administrationName: string;
  institutionName: string;
  teacherName: string;
  logoDataUrl: string | null;
  showEmblemPlaceholder: boolean;
  showControlSecretBox: boolean;
  showGradingMirror: boolean;
  instructions: string;
  studentFields: StudentInfoField[];
  direction: 'rtl' | 'ltr';
  fontFamily: 'Amiri' | 'Cairo' | 'Tajawal' | 'Inter' | 'Merriweather';
  baseFontSizePt: number;
  accentColor: string;
  borderStyle: ExamBorderStyle;
  showPageNumbers: boolean;
  showHeaderOnAllPages: boolean;
  showFooter: boolean;
  footerText: string;
  endOfExamText: string;
  pageMarginMm: number;
}

export interface ExamSubQuestion {
  id: string;
  label: string;
  text: string;
  marks: number;
  options?: string[];
  latex?: string;
  answerLines: number;
  modelAnswer?: string;
}

export interface ExamTableData {
  headers: string[];
  rows: string[][];
}

export interface ExamMatchingPair {
  id: string;
  colA: string;
  colB: string;
  correctMatchLabel?: string;
}

export interface ExamQuestionFormatting {
  boldPrompt: boolean;
  fontSizePt?: number;
  textAlign?: 'right' | 'left' | 'center';
  boxed: boolean;
  keepTogether: boolean;
  mcqColumns?: 1 | 2 | 4;
}

export interface ManualElementGeometry {
  pageIndex: number;
  x: number; // Percentage 0..100 of printable page width or px in 794x1123 space
  y: number; // px in 1123 A4 height space
  width: number; // px in 794 A4 width space
  height?: number;
}

export interface ExamQuestion {
  id: string;
  sectionId: string;
  type: ExamQuestionType;
  customNumber: string;
  text: string;
  paragraphs: string[];
  marks: number;
  options: string[];
  correctOptionIndex?: number;
  requireCorrectionOnFalse?: boolean;
  passageText?: string;
  translationDirection?: 'ar-to-en' | 'en-to-ar';
  latex?: string;
  imageDataUrl?: string | null;
  imageWidthPct?: number;
  imageCaption?: string;
  table?: ExamTableData | null;
  matchingPairs?: ExamMatchingPair[];
  subQuestions: ExamSubQuestion[];
  answerSpaceStyle: AnswerSpaceStyle;
  answerLines: number;
  modelAnswer: string;
  formatting: ExamQuestionFormatting;
  manualGeometry?: ManualElementGeometry;
}

export interface ExamSection {
  id: string;
  title: string;
  instructions: string;
  showMarksSummary: boolean;
}

export interface ExamManualDecorElement {
  id: string;
  kind: 'text-box' | 'divider' | 'badge' | 'image';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  imageDataUrl?: string;
  color?: string;
  backgroundColor?: string;
  borderStyle?: 'solid' | 'dashed' | 'double' | 'none';
  fontSizePt?: number;
  bold?: boolean;
  align?: 'right' | 'center' | 'left';
}

export interface ExamProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  templateId: ExamTemplateId;
  layoutMode: ExamLayoutMode;
  activeVersion: ExamOutputVersion;
  header: ExamHeaderConfig;
  sections: ExamSection[];
  questions: ExamQuestion[];
  manualElements: ExamManualDecorElement[];
  headerManualOffset?: { x: number; y: number };
  linkedStudioDocId?: string;
}

export interface ExamGradingSummary {
  calculatedTotal: number;
  targetTotal: number;
  isBalanced: boolean;
  difference: number;
  bySection: {
    sectionId: string;
    sectionTitle: string;
    questionCount: number;
    marks: number;
  }[];
  byQuestion: {
    questionId: string;
    numberLabel: string;
    marks: number;
  }[];
}

export interface ExamTemplateMeta {
  id: ExamTemplateId;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  badgeAr: string;
  accentColor: string;
  borderStyle: ExamBorderStyle;
  fontFamily: ExamHeaderConfig['fontFamily'];
  showGradingMirror: boolean;
  showControlSecretBox: boolean;
}

export const EXAM_TEMPLATES: ExamTemplateMeta[] = [
  {
    id: 'egyptian-ministry',
    nameAr: 'نموذج امتحانات الوزارة المصري',
    nameEn: 'Egyptian Ministry-Style Examination',
    descriptionAr: 'ترويسة رسمية ثلاثية الأعمدة، إطار مزدوج كلاسيكي، مرآة درجات، وخانة الرقم السري.',
    descriptionEn: 'Classic 3-column formal header, double frame, grading mirror & control box.',
    badgeAr: 'رسمي معتمد',
    accentColor: '#111827',
    borderStyle: 'double',
    fontFamily: 'Amiri',
    showGradingMirror: true,
    showControlSecretBox: true,
  },
  {
    id: 'professional-teacher',
    nameAr: 'نموذج المعلم المحترف',
    nameEn: 'Professional Teacher Examination',
    descriptionAr: 'تصميم أكاديمي عصري للمعلمين والمراكز التعليمية مع شريط هوية وتوزيع درجات أنيق.',
    descriptionEn: 'Modern academic layout with teacher branding bar and clean mark badges.',
    badgeAr: 'الأكثر استخداماً',
    accentColor: '#1d4ed8',
    borderStyle: 'ornate',
    fontFamily: 'Cairo',
    showGradingMirror: true,
    showControlSecretBox: false,
  },
  {
    id: 'monthly-assessment',
    nameAr: 'التقييم الشهري',
    nameEn: 'Monthly Assessment',
    descriptionAr: 'اختبار شهري منظم بترويسة مدمجة وبيانات طالب سريعة وجدول رصد الدرجة.',
    descriptionEn: 'Structured monthly test layout with compact student header and score box.',
    badgeAr: 'شهري',
    accentColor: '#0f766e',
    borderStyle: 'single',
    fontFamily: 'Tajawal',
    showGradingMirror: true,
    showControlSecretBox: false,
  },
  {
    id: 'weekly-assessment',
    nameAr: 'التقييم الأسبوعي',
    nameEn: 'Weekly Assessment',
    descriptionAr: 'نموذج تقييم أسبوعي سريع ومختصر يوفر المساحة مع وضوح كامل للأسئلة والدرجات.',
    descriptionEn: 'Space-saving weekly quiz sheet for rapid classroom assessments.',
    badgeAr: 'أسبوعي سريع',
    accentColor: '#4338ca',
    borderStyle: 'single',
    fontFamily: 'Tajawal',
    showGradingMirror: false,
    showControlSecretBox: false,
  },
  {
    id: 'final-exam',
    nameAr: 'امتحان نهاية الفصل / العام',
    nameEn: 'Final Examination',
    descriptionAr: 'ورقة امتحان نهائي رسمية شاملة مع تعليمات الامتحان ومرآة الدرجات التفصيلية.',
    descriptionEn: 'Comprehensive final semester exam with formal instructions & mark table.',
    badgeAr: 'نهائي',
    accentColor: '#1e293b',
    borderStyle: 'double',
    fontFamily: 'Amiri',
    showGradingMirror: true,
    showControlSecretBox: true,
  },
  {
    id: 'mock-exam',
    nameAr: 'الامتحان التجريبي (نظام البوكليت)',
    nameEn: 'Mock Examination (Booklet Style)',
    descriptionAr: 'مصمم على غرار بوكليت الثانوية والشهادات مع مساحات إجابة مسطرة تحت كل سؤال.',
    descriptionEn: 'Booklet-style mock assessment with dedicated answer spaces under each item.',
    badgeAr: 'بوكليت',
    accentColor: '#0369a1',
    borderStyle: 'double',
    fontFamily: 'Cairo',
    showGradingMirror: true,
    showControlSecretBox: false,
  },
  {
    id: 'minimalist-bw',
    nameAr: 'نموذج أبيض وأسود اقتصادي للطباعة',
    nameEn: 'Minimalist Black & White Print',
    descriptionAr: 'مُحسّن بالكامل لماكينات التصوير والطباعة الليزرية بدون أي خلفيات رمادية تستهلك الحبر.',
    descriptionEn: 'Pure crisp black-and-white lines engineered for zero-toner-waste photocopying.',
    badgeAr: 'توفير الحبر',
    accentColor: '#000000',
    borderStyle: 'minimal',
    fontFamily: 'Amiri',
    showGradingMirror: false,
    showControlSecretBox: false,
  },
  {
    id: 'custom-branded',
    nameAr: 'نموذج مخصص بشعار وهوية المؤسسة',
    nameEn: 'Custom Branded Examination',
    descriptionAr: 'تحكم كامل في الشعار، الألوان، الإطارات، الخطوط، وحقول بيانات الطالب والمدرسة.',
    descriptionEn: 'Fully customizable institutional colors, custom logo, borders, and typography.',
    badgeAr: 'مخصص بالكامل',
    accentColor: '#7c3aed',
    borderStyle: 'ornate',
    fontFamily: 'Cairo',
    showGradingMirror: true,
    showControlSecretBox: false,
  },
];

export interface QuestionTypeMeta {
  type: ExamQuestionType;
  labelAr: string;
  labelEn: string;
  defaultPromptPrefixAr: string;
  defaultPromptPrefixEn: string;
  defaultLines: number;
  defaultMarks: number;
}

export const QUESTION_TYPES_META: QuestionTypeMeta[] = [
  {
    type: 'mcq',
    labelAr: 'اختر الإجابة الصحيحة (اختيار من متعدد)',
    labelEn: 'Multiple Choice (MCQ)',
    defaultPromptPrefixAr: 'اختر الإجابة الصحيحة مما بين القوسين:',
    defaultPromptPrefixEn: 'Choose the correct answer:',
    defaultLines: 0,
    defaultMarks: 2,
  },
  {
    type: 'true-false',
    labelAr: 'صواب أم خطأ (✓ أو ✗)',
    labelEn: 'True or False',
    defaultPromptPrefixAr: 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة غير الصحيحة:',
    defaultPromptPrefixEn: 'Mark True (✓) or False (✗):',
    defaultLines: 1,
    defaultMarks: 1,
  },
  {
    type: 'fill-blank',
    labelAr: 'أكمل العبارات الآتية',
    labelEn: 'Complete the Following',
    defaultPromptPrefixAr: 'أكمل العبارات الآتية بما يناسبها علمياً:',
    defaultPromptPrefixEn: 'Complete the following statements:',
    defaultLines: 1,
    defaultMarks: 2,
  },
  {
    type: 'explain-why',
    labelAr: 'بم تفسر',
    labelEn: 'Explain Why',
    defaultPromptPrefixAr: 'بم تفسر:',
    defaultPromptPrefixEn: 'Explain why:',
    defaultLines: 3,
    defaultMarks: 3,
  },
  {
    type: 'what-happens',
    labelAr: 'ماذا يحدث إذا',
    labelEn: 'What Happens If',
    defaultPromptPrefixAr: 'ماذا يحدث إذا:',
    defaultPromptPrefixEn: 'What happens if:',
    defaultLines: 3,
    defaultMarks: 3,
  },
  {
    type: 'compare',
    labelAr: 'قارن بين',
    labelEn: 'Compare Between',
    defaultPromptPrefixAr: 'قارن بين كلٍّ مما يأتي من حيث أوجه المقارنة المطلوبة:',
    defaultPromptPrefixEn: 'Compare between the following:',
    defaultLines: 0,
    defaultMarks: 4,
  },
  {
    type: 'give-reasons',
    labelAr: 'علل لما يأتي',
    labelEn: 'Give Reasons',
    defaultPromptPrefixAr: 'علل لما يأتي تعليلاً علمياً سليماً:',
    defaultPromptPrefixEn: 'Give scientific reasons for the following:',
    defaultLines: 3,
    defaultMarks: 3,
  },
  {
    type: 'define',
    labelAr: 'ما المقصود بـ / عرّف',
    labelEn: 'Define / What is meant by',
    defaultPromptPrefixAr: 'ما المقصود بكلٍّ من المصطلحات الآتية:',
    defaultPromptPrefixEn: 'Define the following terms:',
    defaultLines: 2,
    defaultMarks: 2,
  },
  {
    type: 'short-answer',
    labelAr: 'أجب عن السؤال القصير',
    labelEn: 'Short-Answer Question',
    defaultPromptPrefixAr: 'أجب باختصار عما يأتي:',
    defaultPromptPrefixEn: 'Answer briefly:',
    defaultLines: 3,
    defaultMarks: 3,
  },
  {
    type: 'essay',
    labelAr: 'سؤال مقالي / تعبير',
    labelEn: 'Essay Question',
    defaultPromptPrefixAr: 'اكتب بالتفصيل في الموضوع الآتي:',
    defaultPromptPrefixEn: 'Write a well-organized essay on:',
    defaultLines: 8,
    defaultMarks: 6,
  },
  {
    type: 'comprehension',
    labelAr: 'قطعة فهم مقروء / نص متحرر',
    labelEn: 'Reading Comprehension',
    defaultPromptPrefixAr: 'اقرأ الفقرة الآتية قراءة متأنية ثم أجب عن الأسئلة التي تليها:',
    defaultPromptPrefixEn: 'Read the following passage carefully, then answer the questions:',
    defaultLines: 2,
    defaultMarks: 6,
  },
  {
    type: 'translation',
    labelAr: 'ترجمة (عربي ⇄ إنجليزي)',
    labelEn: 'Translation',
    defaultPromptPrefixAr: 'ترجم النص الآتي ترجمة دقيقة:',
    defaultPromptPrefixEn: 'Translate the following accurately:',
    defaultLines: 3,
    defaultMarks: 4,
  },
  {
    type: 'math-problem',
    labelAr: 'مسألة رياضية ومعادلات',
    labelEn: 'Mathematics Problem',
    defaultPromptPrefixAr: 'أوجد ناتج حل المسألة الرياضية الآتية مع توضيح خطوات الحل:',
    defaultPromptPrefixEn: 'Solve the following mathematical problem showing full steps:',
    defaultLines: 5,
    defaultMarks: 4,
  },
  {
    type: 'science-question',
    labelAr: 'سؤال علمي / معادلات كيميائية وفيزيائية',
    labelEn: 'Scientific Question & Equations',
    defaultPromptPrefixAr: 'وضح بالمعادلات العلمية الموزونة والتفسير العلمي:',
    defaultPromptPrefixEn: 'Answer with balanced scientific equations and explanation:',
    defaultLines: 4,
    defaultMarks: 4,
  },
  {
    type: 'matching',
    labelAr: 'صِل من العمود (أ) ما يناسبه من العمود (ب)',
    labelEn: 'Matching Columns (A & B)',
    defaultPromptPrefixAr: 'اختر من العمود (أ) ما يناسبه من العمود (ب) واكتب الرقم المناسب:',
    defaultPromptPrefixEn: 'Match each item in Column (A) with the corresponding item in Column (B):',
    defaultLines: 0,
    defaultMarks: 4,
  },
];

export function createDefaultStudentFields(): StudentInfoField[] {
  return [
    { id: 'sf-name', labelAr: 'اسم الطالب', labelEn: 'Student Name', enabled: true, widthSpan: 2 },
    { id: 'sf-seat', labelAr: 'رقم الجلوس', labelEn: 'Seat Number', enabled: true, widthSpan: 1 },
    { id: 'sf-class', labelAr: 'الفصل', labelEn: 'Class / Section', enabled: true, widthSpan: 1 },
    { id: 'sf-school', labelAr: 'المدرسة', labelEn: 'School', enabled: false, widthSpan: 1 },
    { id: 'sf-code', labelAr: 'كود الطالب', labelEn: 'Student ID', enabled: false, widthSpan: 1 },
  ];
}

export function getQuestionEffectiveMarks(q: ExamQuestion): number {
  if (q.subQuestions && q.subQuestions.length > 0) {
    const subSum = q.subQuestions.reduce((acc, sq) => acc + (Number(sq.marks) || 0), 0);
    if (subSum > 0) return subSum;
  }
  return Number(q.marks) || 0;
}

export function toArabicDigits(input: string | number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(input).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

export function formatExamNumber(n: number | string, direction: 'rtl' | 'ltr'): string {
  return direction === 'rtl' ? toArabicDigits(n) : String(n);
}

export const ARABIC_ORDINAL_QUESTIONS = [
  'السؤال الأول',
  'السؤال الثاني',
  'السؤال الثالث',
  'السؤال الرابع',
  'السؤال الخامس',
  'السؤال السادس',
  'السؤال السابع',
  'السؤال الثامن',
  'السؤال التاسع',
  'السؤال العاشر',
];

export function computeExamGradingSummary(project: ExamProject): ExamGradingSummary {
  const bySection = project.sections.map((sec) => {
    const qs = project.questions.filter((q) => q.sectionId === sec.id);
    const marks = qs.reduce((sum, q) => sum + getQuestionEffectiveMarks(q), 0);
    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      questionCount: qs.length,
      marks,
    };
  });

  // Include any orphan questions whose sectionId wasn't matched
  const knownSecIds = new Set(project.sections.map((s) => s.id));
  const orphanQs = project.questions.filter((q) => !knownSecIds.has(q.sectionId));
  if (orphanQs.length > 0) {
    bySection.push({
      sectionId: 'general',
      sectionTitle: project.header.direction === 'rtl' ? 'أسئلة عامة' : 'General Questions',
      questionCount: orphanQs.length,
      marks: orphanQs.reduce((sum, q) => sum + getQuestionEffectiveMarks(q), 0),
    });
  }

  const byQuestion = project.questions.map((q, idx) => ({
    questionId: q.id,
    numberLabel:
      q.customNumber.trim() ||
      (project.header.direction === 'rtl' ? `س${toArabicDigits(idx + 1)}` : `Q${idx + 1}`),
    marks: getQuestionEffectiveMarks(q),
  }));

  const calculatedTotal = byQuestion.reduce((sum, item) => sum + item.marks, 0);
  const targetTotal = Number(project.header.totalMarks) || 0;
  const difference = +(calculatedTotal - targetTotal).toFixed(2);

  return {
    calculatedTotal: +calculatedTotal.toFixed(2),
    targetTotal,
    isBalanced: Math.abs(difference) < 0.001,
    difference,
    bySection,
    byQuestion,
  };
}

export function createBlankExamProject(opts?: {
  templateId?: ExamTemplateId;
  examTitle?: string;
  subject?: string;
  grade?: string;
  academicYear?: string;
  examType?: string;
  duration?: string;
  examDate?: string;
  totalMarks?: number;
  directorateName?: string;
  administrationName?: string;
  institutionName?: string;
  teacherName?: string;
  direction?: 'rtl' | 'ltr';
  withStarterQuestions?: boolean;
}): ExamProject {
  const tplId = opts?.templateId || 'egyptian-ministry';
  const tpl = EXAM_TEMPLATES.find((t) => t.id === tplId) || EXAM_TEMPLATES[0];
  const dir = opts?.direction || 'rtl';
  const now = Date.now();

  const sec1Id = `sec-${crypto.randomUUID()}`;
  const sec2Id = `sec-${crypto.randomUUID()}`;
  const sec3Id = `sec-${crypto.randomUUID()}`;

  const sections: ExamSection[] =
    dir === 'rtl'
      ? [
          {
            id: sec1Id,
            title: 'السؤال الأول: الأسئلة الموضوعية والاختيار من متعدد',
            instructions: 'أجب عن جميع النقاط الآتية بعناية:',
            showMarksSummary: true,
          },
          {
            id: sec2Id,
            title: 'السؤال الثاني: الأسئلة المقالية والمقارنات والتفسير العلمي',
            instructions: 'وضح إجابتك بخطوات منظمة وأمثلة علمية كلما أمكن:',
            showMarksSummary: true,
          },
          {
            id: sec3Id,
            title: 'السؤال الثالث: التطبيقات الرياضية والمعادلات والتوصيل',
            instructions: 'اكتب القوانين والمعادلات المستخدمة في الحل:',
            showMarksSummary: true,
          },
        ]
      : [
          {
            id: sec1Id,
            title: 'Section A: Objective & Multiple-Choice Questions',
            instructions: 'Answer all of the following items carefully:',
            showMarksSummary: true,
          },
          {
            id: sec2Id,
            title: 'Section B: Analytical & Structured Questions',
            instructions: 'Write clear, well-structured answers in the spaces provided:',
            showMarksSummary: true,
          },
        ];

  const starterQuestions: ExamQuestion[] =
    opts?.withStarterQuestions === false
      ? []
      : dir === 'rtl'
        ? [
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec1Id,
              type: 'mcq',
              customNumber: '١',
              text: 'اختر الإجابة الصحيحة مما بين القوسين فيما يأتي:',
              paragraphs: [],
              marks: 6,
              options: [],
              answerSpaceStyle: 'none',
              answerLines: 0,
              modelAnswer: '',
              subQuestions: [
                {
                  id: `sq-${crypto.randomUUID()}`,
                  label: 'أ',
                  text: 'وحدة قياس القوة في النظام الدولي للوحدات (SI) هي:',
                  marks: 2,
                  options: ['الجول (J)', 'النيوتن (N)', 'الواط (W)', 'الباسكال (Pa)'],
                  answerLines: 0,
                  modelAnswer: 'النيوتن (N)',
                },
                {
                  id: `sq-${crypto.randomUUID()}`,
                  label: 'ب',
                  text: 'إذا كانت سرعة جسم متحرك تتزايد بانتظام بمرور الزمن فإن العجلة تكون:',
                  marks: 2,
                  options: ['موجبة تزايدية', 'سالبة تناقصية', 'صفراً', 'غير منتظمة'],
                  answerLines: 0,
                  modelAnswer: 'موجبة تزايدية',
                },
                {
                  id: `sq-${crypto.randomUUID()}`,
                  label: 'ج',
                  text: 'أي الغازات الآتية يعكّر ماء الجير الرائق عند إمراره فيه؟',
                  marks: 2,
                  options: ['الأكسجين O₂', 'الهيدروجين H₂', 'ثاني أكسيد الكربون CO₂', 'النيتروجين N₂'],
                  answerLines: 0,
                  modelAnswer: 'ثاني أكسيد الكربون CO₂',
                },
              ],
              formatting: {
                boldPrompt: true,
                boxed: false,
                keepTogether: true,
                mcqColumns: 4,
              },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec1Id,
              type: 'true-false',
              customNumber: '٢',
              text: 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخطأ مع تصويب الخطأ:',
              paragraphs: [],
              marks: 4,
              options: [],
              requireCorrectionOnFalse: true,
              answerSpaceStyle: 'dotted',
              answerLines: 1,
              modelAnswer: '',
              subQuestions: [
                {
                  id: `sq-${crypto.randomUUID()}`,
                  label: '١',
                  text: 'تتناسب شدة التيار الكهربي المار في موصل تناسباً طردياً مع فرق الجهد بين طرفيه عند ثبوت درجة الحرارة.',
                  marks: 2,
                  answerLines: 1,
                  modelAnswer: '(✓) عبارة صحيحة — نص قانون أوم.',
                },
                {
                  id: `sq-${crypto.randomUUID()}`,
                  label: '٢',
                  text: 'تُقاس المقاومة الكهربية بجهاز الفولتميتر وتُقدّر بوحدة الأمبير.',
                  marks: 2,
                  answerLines: 1,
                  modelAnswer: '(✗) تُقاس بجهاز الأوميتر وتُقدّر بوحدة الأوم (Ω).',
                },
              ],
              formatting: {
                boldPrompt: true,
                boxed: false,
                keepTogether: true,
              },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec2Id,
              type: 'compare',
              customNumber: '٣',
              text: 'قارن بين كلٍّ من المركبات التساهمية والمركبات الأيونية من حيث أوجه المقارنة الموضحة بالجدول:',
              paragraphs: [],
              marks: 6,
              options: [],
              table: {
                headers: ['وجه المقارنة', 'المركبات الأيونية', 'المركبات التساهمية'],
                rows: [
                  ['الذوبان في الماء', '', ''],
                  ['درجة الانصهار والغليان', '', ''],
                  ['التوصيل الكهربي', '', ''],
                ],
              },
              answerSpaceStyle: 'none',
              answerLines: 0,
              modelAnswer:
                'الأيونية: يذوب معظمها في الماء، درجات انصهارها مرتفعة، توصل محاليلها التيار الكهربي. التساهمية: معظمها لا يذوب في الماء، درجات انصهارها منخفضة، لا توصل التيار غالباً.',
              subQuestions: [],
              formatting: {
                boldPrompt: true,
                boxed: false,
                keepTogether: true,
              },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec2Id,
              type: 'explain-why',
              customNumber: '٤',
              text: 'بم تفسر / علل لما يأتي تعليلاً علمياً دقيقاً: يفضّل توصيل المصابيح والأجهزة الكهربية في المنازل على التوازي وليس على التوالي؟',
              paragraphs: [],
              marks: 4,
              options: [],
              answerSpaceStyle: 'dotted',
              answerLines: 3,
              modelAnswer:
                'حتى يعمل كل جهاز بشكل مستقل على فرق جهد المصدر الكامل، وإذا تلف أو أُطفئ أحد المصابيح لا ينقطع التيار عن باقي الأجهزة، كما تقل المقاومة الكلية للدائرة.',
              subQuestions: [],
              formatting: {
                boldPrompt: true,
                boxed: false,
                keepTogether: true,
              },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec3Id,
              type: 'math-problem',
              customNumber: '٥',
              text: 'أوجد مجموعة حل المعادلة التربيعية الآتية باستخدام القانون العام مقرباً الناتج لأقرب رقمين عشريين:',
              paragraphs: [],
              marks: 6,
              options: [],
              latex: '2x^2 - 5x + 1 = 0 \\quad , \\quad x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
              answerSpaceStyle: 'ruled',
              answerLines: 4,
              modelAnswer:
                'a = 2, b = -5, c = 1 ⇒ Δ = 25 - 8 = 17 ⇒ x₁ = (5 + √17)/4 ≈ 2.28 ، x₂ = (5 - √17)/4 ≈ 0.22',
              subQuestions: [],
              formatting: {
                boldPrompt: true,
                boxed: true,
                keepTogether: true,
              },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec3Id,
              type: 'matching',
              customNumber: '٦',
              text: 'اختر من العمود (أ) ما يناسبه من العمود (ب) واكتب الإجابة الصحيحة:',
              paragraphs: [],
              marks: 4,
              options: [],
              matchingPairs: [
                { id: 'm1', colA: '١- قانون بقاء الطاقة', colB: '(أ) فرق الجهد ÷ شدة التيار', correctMatchLabel: '١ ← (ج)' },
                { id: 'm2', colA: '٢- المقاومة الكهربية (R)', colB: '(ب) معدل التغير في الإزاحة بالنسبة للزمن', correctMatchLabel: '٢ ← (أ)' },
                { id: 'm3', colA: '٣- السرعة المتجهة (v)', colB: '(ج) الطاقة لا تفنى ولا تستحدث من العدم', correctMatchLabel: '٣ ← (ب)' },
                { id: 'm4', colA: '٤- الشغل المبذول (W)', colB: '(د) القوة × الإزاحة في اتجاه خط عملها', correctMatchLabel: '٤ ← (د)' },
              ],
              answerSpaceStyle: 'none',
              answerLines: 0,
              modelAnswer: '١ ← (ج) ، ٢ ← (أ) ، ٣ ← (ب) ، ٤ ← (د)',
              subQuestions: [],
              formatting: {
                boldPrompt: true,
                boxed: false,
                keepTogether: true,
              },
            },
          ]
        : [
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec1Id,
              type: 'mcq',
              customNumber: '1',
              text: 'Which of the following represents the quadratic formula for solving ax² + bx + c = 0?',
              paragraphs: [],
              marks: 5,
              options: [
                'x = (-b ± √(b² - 4ac)) / 2a',
                'x = (b ± √(b² + 4ac)) / 2a',
                'x = -b / 2a',
                'x = c / a',
              ],
              correctOptionIndex: 0,
              answerSpaceStyle: 'none',
              answerLines: 0,
              modelAnswer: 'A) x = (-b ± √(b² - 4ac)) / 2a',
              subQuestions: [],
              formatting: { boldPrompt: true, boxed: false, keepTogether: true, mcqColumns: 2 },
            },
            {
              id: `q-${crypto.randomUUID()}`,
              sectionId: sec2Id,
              type: 'short-answer',
              customNumber: '2',
              text: 'State Newton’s Second Law of Motion and write its mathematical relation.',
              paragraphs: [],
              marks: 5,
              options: [],
              latex: '\\sum \\vec{F} = m \\cdot \\vec{a}',
              answerSpaceStyle: 'ruled',
              answerLines: 4,
              modelAnswer: 'The net force acting on an object equals its mass multiplied by acceleration (F = ma).',
              subQuestions: [],
              formatting: { boldPrompt: true, boxed: false, keepTogether: true },
            },
          ];

  const defaultTotal =
    opts?.totalMarks !== undefined
      ? opts.totalMarks
      : starterQuestions.length > 0
        ? starterQuestions.reduce((s, q) => s + getQuestionEffectiveMarks(q), 0)
        : 30;

  return {
    id: `exam-${crypto.randomUUID()}`,
    name:
      opts?.examTitle?.trim() ||
      (dir === 'rtl' ? 'امتحان الفصل الدراسي الأول — العلوم والرياضيات' : 'Midterm Examination Paper'),
    createdAt: now,
    updatedAt: now,
    templateId: tpl.id,
    layoutMode: 'auto',
    activeVersion: 'student',
    header: {
      examTitle:
        opts?.examTitle ??
        (dir === 'rtl' ? 'امتحان الفصل الدراسي الأول' : 'First Semester Examination'),
      subject: opts?.subject ?? (dir === 'rtl' ? 'العلوم المتكاملة' : 'Mathematics & Physics'),
      grade: opts?.grade ?? (dir === 'rtl' ? 'الصف الثالث الإعدادي' : 'Grade 10'),
      academicYear: opts?.academicYear ?? '2026 / 2027',
      examType: opts?.examType ?? (dir === 'rtl' ? 'امتحان رسمي' : 'Official Assessment'),
      duration: opts?.duration ?? (dir === 'rtl' ? 'ساعتان' : '2 Hours'),
      examDate: opts?.examDate ?? '2026-12-04',
      totalMarks: defaultTotal,
      directorateName: opts?.directorateName ?? (dir === 'rtl' ? 'مديرية التربية والتعليم' : 'Directorate of Education'),
      administrationName: opts?.administrationName ?? (dir === 'rtl' ? 'إدارة شرق التعليمية' : 'Academic Administration'),
      institutionName: opts?.institutionName ?? (dir === 'rtl' ? 'مدرسة المتفوقين الرسمية' : 'MR1 Modern Academy'),
      teacherName: opts?.teacherName ?? (dir === 'rtl' ? 'أ / واضع الامتحان' : 'Prof. Examiner'),
      logoDataUrl: null,
      showEmblemPlaceholder: true,
      showControlSecretBox: tpl.showControlSecretBox,
      showGradingMirror: tpl.showGradingMirror,
      instructions:
        dir === 'rtl'
          ? 'ملحوظة هامة: أجب عن جميع الأسئلة الآتية في المكان المخصص، وعدد صفحات الامتحان محسوبة تلقائياً.'
          : 'Important: Answer all questions clearly in the spaces provided.',
      studentFields: createDefaultStudentFields(),
      direction: dir,
      fontFamily: dir === 'rtl' ? tpl.fontFamily : 'Inter',
      baseFontSizePt: 11.5,
      accentColor: tpl.accentColor,
      borderStyle: tpl.borderStyle,
      showPageNumbers: true,
      showHeaderOnAllPages: true,
      showFooter: true,
      footerText:
        dir === 'rtl'
          ? 'مع أطيب التمنيات بالنجاح والتفوق — MR1 PDF Studio'
          : 'Best wishes for success — MR1 PDF Studio',
      endOfExamText:
        dir === 'rtl'
          ? '﴿ انتهت الأسئلة مع أطيب التمنيات بالنجاح والتوفيق ﴾'
          : '— End of Examination Questions —',
      pageMarginMm: 12,
    },
    sections,
    questions: starterQuestions,
    manualElements: [],
  };
}
