import {
  ExamManualDecorElement,
  ExamOutputVersion,
  ExamProject,
  ExamQuestion,
  ExamSection,
  getQuestionEffectiveMarks,
} from '../types/exam';

export const A4_WIDTH_PX = 794;
export const A4_HEIGHT_PX = 1123;
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

export interface PaginatedQuestionItem {
  kind: 'question';
  question: ExamQuestion;
  globalIndex: number; // 0-based across entire exam
  sectionIndex: number;
  estimatedHeight: number;
  autoY: number;
}

export interface PaginatedSectionBanner {
  kind: 'section-banner';
  section: ExamSection;
  sectionMarks: number;
  estimatedHeight: number;
  autoY: number;
}

export interface PaginatedAnswerKeyRow {
  kind: 'answer-key-row';
  question: ExamQuestion;
  globalIndex: number;
  estimatedHeight: number;
}

export interface PaginatedAnswerSheetBlock {
  kind: 'answer-sheet-block';
  question: ExamQuestion;
  globalIndex: number;
  estimatedHeight: number;
}

export type PaginatedPageItem =
  | PaginatedQuestionItem
  | PaginatedSectionBanner
  | PaginatedAnswerKeyRow
  | PaginatedAnswerSheetBlock;

export interface PaginatedExamPage {
  pageIndex: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  items: PaginatedPageItem[];
  manualElements: ExamManualDecorElement[];
  contentTopY: number;
}

function estimateWrappedLines(text: string, charsPerLine = 68): number {
  if (!text || !text.trim()) return 0;
  const rawLines = text.split('\n');
  let total = 0;
  for (const line of rawLines) {
    total += Math.max(1, Math.ceil(line.trim().length / charsPerLine));
  }
  return total;
}

export function estimateHeaderHeightPx(
  project: ExamProject,
  isFirstPage: boolean,
  version: ExamOutputVersion
): number {
  const h = project.header;
  if (!isFirstPage) {
    return h.showHeaderOnAllPages ? 44 : 10;
  }

  let total = 112; // Core 3-column / banner header
  if (version === 'student' || version === 'answer-sheet') {
    const enabledFields = h.studentFields.filter((f) => f.enabled);
    if (enabledFields.length > 0) {
      total += Math.ceil(enabledFields.length / 3) * 34 + 14;
    }
  }
  if (h.showGradingMirror && version !== 'answer-key') {
    total += 58;
  }
  if (h.instructions && h.instructions.trim() && version !== 'answer-key') {
    total += estimateWrappedLines(h.instructions, 76) * 20 + 18;
  }
  return total;
}

export function estimateQuestionHeightPx(
  q: ExamQuestion,
  version: ExamOutputVersion
): number {
  if (version === 'answer-key') {
    let kh = 46;
    if (q.subQuestions.length > 0) {
      kh += q.subQuestions.length * 26;
    }
    if (q.modelAnswer?.trim()) {
      kh += estimateWrappedLines(q.modelAnswer, 72) * 20 + 8;
    }
    return kh;
  }

  if (version === 'answer-sheet') {
    let sh = 42;
    if (q.type === 'mcq' || q.type === 'true-false') {
      const count = Math.max(1, q.subQuestions.length);
      sh += count * 30;
    } else {
      const subLines = q.subQuestions.reduce((acc, s) => acc + (s.answerLines || 2), 0);
      const lines = Math.max(2, q.answerLines || subLines || 3);
      sh += lines * 26 + 14;
    }
    return sh;
  }

  // Student or Teacher full examination layout
  let height = 34; // Question prompt first line + padding
  height += Math.max(0, estimateWrappedLines(q.text, 64) - 1) * 22;

  for (const p of q.paragraphs || []) {
    if (p.trim()) {
      height += estimateWrappedLines(p, 66) * 21 + 6;
    }
  }

  if (q.passageText?.trim()) {
    height += estimateWrappedLines(q.passageText, 66) * 22 + 28;
  }

  if (q.latex?.trim()) {
    height += 48;
  }

  if (q.imageDataUrl) {
    const pct = Math.max(20, Math.min(100, q.imageWidthPct || 45));
    height += Math.round(pct * 2.3) + 18;
  }

  if (q.table && q.table.headers.length > 0) {
    height += (1 + q.table.rows.length) * 32 + 16;
  }

  if (q.matchingPairs && q.matchingPairs.length > 0) {
    height += (1 + q.matchingPairs.length) * 30 + 16;
  }

  if (q.options && q.options.length > 0) {
    const cols = q.formatting.mcqColumns || 4;
    const rows = Math.ceil(q.options.length / cols);
    height += rows * 28 + 8;
  }

  if (q.subQuestions && q.subQuestions.length > 0) {
    for (const sq of q.subQuestions) {
      height += Math.max(1, estimateWrappedLines(sq.text, 60)) * 23 + 8;
      if (sq.latex?.trim()) height += 38;
      if (sq.options && sq.options.length > 0) {
        const cols = q.formatting.mcqColumns || 4;
        height += Math.ceil(sq.options.length / cols) * 26 + 4;
      }
      if (sq.answerLines > 0 && q.answerSpaceStyle !== 'none') {
        height += sq.answerLines * 25 + 6;
      }
      if (version === 'teacher' && sq.modelAnswer?.trim()) {
        height += estimateWrappedLines(sq.modelAnswer, 64) * 20 + 12;
      }
    }
  }

  if (q.answerLines > 0 && q.answerSpaceStyle !== 'none') {
    height += q.answerLines * 26 + 10;
  }

  if (version === 'teacher' && q.modelAnswer?.trim()) {
    height += estimateWrappedLines(q.modelAnswer, 66) * 21 + 22;
  }

  if (q.formatting.boxed) {
    height += 16;
  }

  return height + 12; // Bottom spacing between questions
}

export function paginateExamProject(
  project: ExamProject,
  versionOverride?: ExamOutputVersion
): PaginatedExamPage[] {
  const version = versionOverride || project.activeVersion || 'student';
  const marginPx = Math.round((project.header.pageMarginMm || 12) * 3.78);
  const footerReservePx = project.header.showFooter || project.header.showPageNumbers ? 44 : 18;
  const maxContentBottomY = A4_HEIGHT_PX - marginPx - footerReservePx;

  // Ordered stream of items
  const stream: PaginatedPageItem[] = [];
  let globalQIdx = 0;

  if (version === 'answer-key') {
    project.questions.forEach((q) => {
      stream.push({
        kind: 'answer-key-row',
        question: q,
        globalIndex: globalQIdx++,
        estimatedHeight: estimateQuestionHeightPx(q, 'answer-key'),
      });
    });
  } else if (version === 'answer-sheet') {
    project.questions.forEach((q) => {
      stream.push({
        kind: 'answer-sheet-block',
        question: q,
        globalIndex: globalQIdx++,
        estimatedHeight: estimateQuestionHeightPx(q, 'answer-sheet'),
      });
    });
  } else {
    // Group questions by sections in order, then any ungrouped questions
    const placedIds = new Set<string>();
    project.sections.forEach((sec, sIdx) => {
      const secQuestions = project.questions.filter((q) => q.sectionId === sec.id);
      if (secQuestions.length === 0) return;

      const secMarks = secQuestions.reduce((acc, q) => acc + getQuestionEffectiveMarks(q), 0);
      stream.push({
        kind: 'section-banner',
        section: sec,
        sectionMarks: secMarks,
        estimatedHeight: sec.instructions?.trim() ? 58 : 38,
        autoY: 0,
      });

      secQuestions.forEach((q) => {
        placedIds.add(q.id);
        stream.push({
          kind: 'question',
          question: q,
          globalIndex: globalQIdx++,
          sectionIndex: sIdx,
          estimatedHeight: estimateQuestionHeightPx(q, version),
          autoY: 0,
        });
      });
    });

    project.questions.forEach((q) => {
      if (placedIds.has(q.id)) return;
      stream.push({
        kind: 'question',
        question: q,
        globalIndex: globalQIdx++,
        sectionIndex: 0,
        estimatedHeight: estimateQuestionHeightPx(q, version),
        autoY: 0,
      });
    });
  }

  // If Manual Layout Mode is active for student/teacher version and questions have explicit pageIndex
  if (
    project.layoutMode === 'manual' &&
    (version === 'student' || version === 'teacher')
  ) {
    let maxPageIdx = 0;
    for (const q of project.questions) {
      if (q.manualGeometry && q.manualGeometry.pageIndex > maxPageIdx) {
        maxPageIdx = q.manualGeometry.pageIndex;
      }
    }
    for (const dec of project.manualElements || []) {
      if (dec.pageIndex > maxPageIdx) {
        maxPageIdx = dec.pageIndex;
      }
    }

    // First compute auto layout as fallback positions for questions that haven't been manually dragged yet
    const autoPages = paginateStreamAutomatically(project, stream, version, marginPx, maxContentBottomY);
    maxPageIdx = Math.max(maxPageIdx, autoPages.length - 1);

    const autoLookup = new Map<string, { pageIndex: number; y: number }>();
    autoPages.forEach((ap) => {
      ap.items.forEach((it) => {
        if (it.kind === 'question') {
          autoLookup.set(it.question.id, { pageIndex: ap.pageIndex, y: it.autoY });
        }
      });
    });

    const manualPages: PaginatedExamPage[] = [];
    for (let p = 0; p <= maxPageIdx; p++) {
      const headerH = estimateHeaderHeightPx(project, p === 0, version);
      manualPages.push({
        pageIndex: p,
        isFirstPage: p === 0,
        isLastPage: p === maxPageIdx,
        items: [],
        manualElements: (project.manualElements || []).filter((el) => el.pageIndex === p),
        contentTopY: marginPx + headerH + 12,
      });
    }

    // Place section banners & questions on their assigned page
    let qCounter = 0;
    project.questions.forEach((q) => {
      const fallback = autoLookup.get(q.id) || {
        pageIndex: 0,
        y: manualPages[0].contentTopY + qCounter * 120,
      };
      const targetPage = q.manualGeometry ? q.manualGeometry.pageIndex : fallback.pageIndex;
      const safePage = Math.max(0, Math.min(manualPages.length - 1, targetPage));
      manualPages[safePage].items.push({
        kind: 'question',
        question: q,
        globalIndex: qCounter++,
        sectionIndex: 0,
        estimatedHeight: estimateQuestionHeightPx(q, version),
        autoY: q.manualGeometry ? q.manualGeometry.y : fallback.y,
      });
    });

    return manualPages;
  }

  return paginateStreamAutomatically(project, stream, version, marginPx, maxContentBottomY);
}

function paginateStreamAutomatically(
  project: ExamProject,
  stream: PaginatedPageItem[],
  version: ExamOutputVersion,
  marginPx: number,
  maxContentBottomY: number
): PaginatedExamPage[] {
  const pages: PaginatedExamPage[] = [];

  const openNewPage = (pageIndex: number): PaginatedExamPage => {
    const headerH = estimateHeaderHeightPx(project, pageIndex === 0, version);
    return {
      pageIndex,
      isFirstPage: pageIndex === 0,
      isLastPage: false,
      items: [],
      manualElements: (project.manualElements || []).filter((el) => el.pageIndex === pageIndex),
      contentTopY: marginPx + headerH + 10,
    };
  };

  let currentPage = openNewPage(0);
  let cursorY = currentPage.contentTopY;

  for (let i = 0; i < stream.length; i++) {
    const item = stream[i];
    const itemH = item.estimatedHeight;

    // Prevent widowed section banner at the very bottom of a page:
    // if this is a section banner, ensure there is room for BOTH the banner AND the next question!
    const nextItemH =
      item.kind === 'section-banner' && i + 1 < stream.length
        ? stream[i + 1].estimatedHeight
        : 0;

    const neededH = itemH + (nextItemH > 0 ? Math.min(nextItemH, 160) : 0);

    if (currentPage.items.length > 0 && cursorY + neededH > maxContentBottomY) {
      pages.push(currentPage);
      currentPage = openNewPage(pages.length);
      cursorY = currentPage.contentTopY;
    }

    if (item.kind === 'question' || item.kind === 'section-banner') {
      item.autoY = cursorY;
    }

    currentPage.items.push(item);
    cursorY += itemH;
  }

  pages.push(currentPage);

  // Include any extra pages that hold manual decorative elements
  let maxDecorPage = pages.length - 1;
  for (const el of project.manualElements || []) {
    if (el.pageIndex > maxDecorPage) maxDecorPage = el.pageIndex;
  }
  while (pages.length <= maxDecorPage) {
    pages.push(openNewPage(pages.length));
  }

  pages.forEach((p, idx) => {
    p.isLastPage = idx === pages.length - 1;
  });

  return pages;
}
