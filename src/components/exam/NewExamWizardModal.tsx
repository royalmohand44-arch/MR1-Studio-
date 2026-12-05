import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  School,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  EXAM_TEMPLATES,
  ExamProject,
  ExamTemplateId,
  StudentInfoField,
  createBlankExamProject,
  createDefaultStudentFields,
} from '../../types/exam';
import { Language } from '../../types/studio';

interface NewExamWizardModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
  onCreateExam: (project: ExamProject) => void;
}

export const NewExamWizardModal: React.FC<NewExamWizardModalProps> = ({
  isOpen,
  language,
  onClose,
  onCreateExam,
}) => {
  const isAr = language === 'ar';
  const [templateId, setTemplateId] = useState<ExamTemplateId>('egyptian-ministry');
  const [direction, setDirection] = useState<'rtl' | 'ltr'>('rtl');
  const [examTitle, setExamTitle] = useState('امتحان الفصل الدراسي الأول');
  const [subject, setSubject] = useState('العلوم المتكاملة');
  const [grade, setGrade] = useState('الصف الثالث الإعدادي');
  const [academicYear, setAcademicYear] = useState('2026 / 2027');
  const [examType, setExamType] = useState('امتحان رسمي');
  const [duration, setDuration] = useState('ساعتان');
  const [examDate, setExamDate] = useState('2026-12-04');
  const [totalMarks, setTotalMarks] = useState<number>(30);
  const [directorateName, setDirectorateName] = useState('مديرية التربية والتعليم');
  const [administrationName, setAdministrationName] = useState('إدارة شرق التعليمية');
  const [institutionName, setInstitutionName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [withStarterQuestions, setWithStarterQuestions] = useState(true);
  const [studentFields, setStudentFields] = useState<StudentInfoField[]>(
    createDefaultStudentFields()
  );
  const [customFieldName, setCustomFieldName] = useState('');

  if (!isOpen) return null;

  const handleToggleStudentField = (id: string) => {
    setStudentFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f))
    );
  };

  const handleAddCustomStudentField = () => {
    const trimmed = customFieldName.trim();
    if (!trimmed) return;
    setStudentFields((prev) => [
      ...prev,
      {
        id: `sf-${crypto.randomUUID()}`,
        labelAr: trimmed,
        labelEn: trimmed,
        enabled: true,
        widthSpan: 1,
      },
    ]);
    setCustomFieldName('');
  };

  const handleSubmit = (startEmpty = false) => {
    const built = createBlankExamProject({
      templateId,
      direction,
      examTitle: examTitle.trim() || (direction === 'rtl' ? 'ورقة امتحان' : 'Examination Paper'),
      subject: subject.trim() || (direction === 'rtl' ? 'المادة الدراسية' : 'Subject'),
      grade: grade.trim(),
      academicYear: academicYear.trim(),
      examType: examType.trim(),
      duration: duration.trim(),
      examDate: examDate.trim(),
      totalMarks: Number(totalMarks) || 20,
      directorateName: directorateName.trim(),
      administrationName: administrationName.trim(),
      institutionName: institutionName.trim(),
      teacherName: teacherName.trim(),
      withStarterQuestions: startEmpty ? false : withStarterQuestions,
    });
    built.header.studentFields = studentFields;
    onCreateExam(built);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-white dark:bg-studio-900 border border-studio-200 dark:border-studio-700 rounded-2xl shadow-floating p-4 sm:p-6 space-y-5"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-studio-200 dark:border-studio-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {isAr ? 'إنشاء امتحان جديد — إعداد ورقة الامتحان' : 'Create New Examination Paper'}
              </h2>
              <p className="text-[11px] text-studio-500">
                {isAr
                  ? 'اختر القالب الرسمي وأدخل البيانات الأساسية (يمكنك تخطي أي حقل اختياري وتعديله لاحقاً)'
                  : 'Select an exam template and configure metadata (all optional fields can be edited anytime)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Template Picker (All 8 Official & Academic Templates) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-studio-700 dark:text-studio-200">
              {isAr ? '١. اختر قالب تصميم الامتحان (٨ قوالب احترافية):' : '1. Choose Exam Layout Template:'}
            </label>
            <div className="flex items-center gap-1 bg-studio-100 dark:bg-studio-800 p-0.5 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => setDirection('rtl')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  direction === 'rtl' ? 'bg-blue-600 text-white' : 'text-studio-500'
                }`}
              >
                عربي (RTL)
              </button>
              <button
                type="button"
                onClick={() => setDirection('ltr')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  direction === 'ltr' ? 'bg-blue-600 text-white' : 'text-studio-500'
                }`}
              >
                English (LTR)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {EXAM_TEMPLATES.map((tpl) => {
              const active = templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplateId(tpl.id)}
                  className={`text-start p-2.5 rounded-xl border transition-all flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'border-blue-600 bg-blue-600/10 ring-1 ring-blue-600'
                      : 'border-studio-200 dark:border-studio-700 hover:bg-studio-50 dark:hover:bg-studio-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      style={{ backgroundColor: tpl.accentColor }}
                      className="w-3 h-3 rounded-full shrink-0"
                    />
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-studio-200/70 dark:bg-studio-800 font-semibold">
                      {tpl.badgeAr}
                    </span>
                  </div>
                  <div className="text-xs font-bold leading-snug">
                    {isAr ? tpl.nameAr : tpl.nameEn}
                  </div>
                  <div className="text-[10.5px] text-studio-500 line-clamp-2 leading-relaxed">
                    {isAr ? tpl.descriptionAr : tpl.descriptionEn}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Core Examination Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <Award className="w-3.5 h-3.5 text-blue-500" />
              <span>{isAr ? 'عنوان الامتحان' : 'Exam Title'}</span>
            </label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder={isAr ? 'مثال: امتحان نصف العام' : 'Midterm Examination'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
              <span>{isAr ? 'المادة الدراسية' : 'Subject'}</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={isAr ? 'مثال: اللغة العربية / الفيزياء' : 'Physics / Mathematics'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <GraduationCap className="w-3.5 h-3.5 text-purple-500" />
              <span>{isAr ? 'الصف الدراسي' : 'Educational Grade'}</span>
            </label>
            <input
              type="text"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              placeholder={isAr ? 'مثال: الصف الأول الثانوي' : 'Grade 10'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-studio-500 mb-1">
              {isAr ? 'العام الدراسي' : 'Academic Year'}
            </label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2026 / 2027"
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-studio-500 mb-1">
              {isAr ? 'نوع الامتحان' : 'Exam Type'}
            </label>
            <select
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500"
            >
              <option value="امتحان رسمي">{isAr ? 'امتحان رسمي / وزاري' : 'Official Exam'}</option>
              <option value="تقييم شهري">{isAr ? 'تقييم شهري' : 'Monthly Assessment'}</option>
              <option value="تقييم أسبوعي">{isAr ? 'تقييم أسبوعي' : 'Weekly Quiz'}</option>
              <option value="امتحان تجريبي">{isAr ? 'امتحان تجريبي (بوكليت)' : 'Mock Exam'}</option>
              <option value="امتحان عملي / تطبيقي">{isAr ? 'امتحان عملي / تطبيقي' : 'Practical Exam'}</option>
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>{isAr ? 'زمن الامتحان' : 'Duration'}</span>
            </label>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder={isAr ? 'ساعتان / ٤٥ دقيقة' : '2 Hours'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <Calendar className="w-3.5 h-3.5 text-cyan-500" />
              <span>{isAr ? 'تاريخ الامتحان (اختياري)' : 'Exam Date (Optional)'}</span>
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-studio-500 mb-1">
              {isAr ? 'الدرجة الكلية المستهدفة' : 'Total Marks'}
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <School className="w-3.5 h-3.5 text-indigo-500" />
              <span>{isAr ? 'المدرسة / المؤسسة (اختياري)' : 'School / Institution (Optional)'}</span>
            </label>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder={isAr ? 'اسم المدرسة أو الأكاديمية' : 'School or Academy Name'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-studio-500 mb-1">
              {isAr ? 'المديرية / المحافظة (اختياري)' : 'Directorate (Optional)'}
            </label>
            <input
              type="text"
              value={directorateName}
              onChange={(e) => setDirectorateName(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-studio-500 mb-1">
              {isAr ? 'الإدارة التعليمية (اختياري)' : 'Educational Admin (Optional)'}
            </label>
            <input
              type="text"
              value={administrationName}
              onChange={(e) => setAdministrationName(e.target.value)}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-studio-500 mb-1">
              <User className="w-3.5 h-3.5 text-teal-500" />
              <span>{isAr ? 'اسم المعلم / واضع الامتحان (اختياري)' : 'Teacher Name (Optional)'}</span>
            </label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder={isAr ? 'أ / محمد ...' : 'Mr. / Dr. ...'}
              className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-3 py-2 text-xs outline-none focus:border-blue-500 select-text"
            />
          </div>
        </div>

        {/* 3. Student Information Fields Selector */}
        <div className="p-3 rounded-xl bg-studio-50 dark:bg-studio-800/50 border border-studio-200 dark:border-studio-700 space-y-2.5">
          <div className="text-xs font-bold">
            {isAr ? 'حقول بيانات الطالب في أعلى الورقة:' : 'Student Information Fields:'}
          </div>
          <div className="flex flex-wrap gap-2">
            {studentFields.map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => handleToggleStudentField(sf.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  sf.enabled
                    ? 'bg-blue-600/15 border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-studio-300 dark:border-studio-700 text-studio-500'
                }`}
              >
                {sf.enabled && <Check className="w-3 h-3" />}
                <span>{isAr ? sf.labelAr : sf.labelEn}</span>
              </button>
            ))}

            <div className="flex items-center gap-1">
              <input
                type="text"
                value={customFieldName}
                onChange={(e) => setCustomFieldName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddCustomStudentField()}
                placeholder={isAr ? '+ حقل طالب إضافي...' : '+ Custom field...'}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-studio-900 border border-studio-300 dark:border-studio-700 text-xs w-36 outline-none select-text"
              />
              <button
                type="button"
                onClick={handleAddCustomStudentField}
                className="px-2.5 py-1 rounded-lg bg-studio-200 dark:bg-studio-700 text-xs font-semibold"
              >
                +
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={withStarterQuestions}
              onChange={(e) => setWithStarterQuestions(e.target.checked)}
              className="accent-blue-600 rounded"
            />
            <span className="text-studio-600 dark:text-studio-300">
              {isAr
                ? 'إدراج نماذج أسئلة استرشادية جاهزة للتعديل السريع (أو إلغاء التحديد للبدء بورقة فارغة تماماً)'
                : 'Pre-fill editable sample questions (uncheck to start with an empty exam sheet)'}
            </span>
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-studio-200 dark:border-studio-800">
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="px-3.5 py-2 rounded-xl border border-studio-300 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800 text-xs font-semibold"
          >
            {isAr ? 'تخطي والبدء بورقة فارغة فوراً' : 'Skip & Start Blank Exam'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs hover:bg-studio-100 dark:hover:bg-studio-800"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isAr ? 'إنشاء وفتح ورقة الامتحان' : 'Create Examination'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
