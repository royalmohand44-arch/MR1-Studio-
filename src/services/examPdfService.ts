import { PDFDocument } from 'pdf-lib';
import {
  ExamOutputVersion,
  ExamProject,
  ExamQuestion,
  computeExamGradingSummary,
  formatExamNumber,
  getQuestionEffectiveMarks,
} from '../types/exam';
import { StudioDocument } from '../types/studio';
import {
  A4_HEIGHT_PT,
  A4_HEIGHT_PX,
  A4_WIDTH_PT,
  A4_WIDTH_PX,
  PaginatedExamPage,
  paginateExamProject,
} from './examPaginationService';
import { parsePdfToPageDescriptors } from './pdfEngine';

/**
 * Converts common LaTeX math & chemistry notation into clean, legible Unicode mathematical
 * typography for offline high-DPI canvas typesetting (while live DOM preview uses full KaTeX).
 */
export function formatLatexToReadableMath(latex: string): string {
  if (!latex) return '';
  let s = latex.trim();

  // Fractions: \frac{a}{b} -> (a) / (b)
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1) ÷ ($2)');
  }
  // Square roots: \sqrt{x} -> √(x)
  s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, '$1√($2)');
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');

  const replacements: [RegExp, string][] = [
    [/\\pm/g, '±'],
    [/\\mp/g, '∓'],
    [/\\times/g, '×'],
    [/\\cdot/g, '·'],
    [/\\div/g, '÷'],
    [/\\leq|\\le/g, '≤'],
    [/\\geq|\\ge/g, '≥'],
    [/\\neq|\\ne/g, '≠'],
    [/\\approx/g, '≈'],
    [/\\infty/g, '∞'],
    [/\\pi/g, 'π'],
    [/\\theta/g, 'θ'],
    [/\\alpha/g, 'α'],
    [/\\beta/g, 'β'],
    [/\\gamma/g, 'γ'],
    [/\\Delta/g, 'Δ'],
    [/\\delta/g, 'δ'],
    [/\\lambda/g, 'λ'],
    [/\\mu/g, 'μ'],
    [/\\Omega/g, 'Ω'],
    [/\\sum/g, '∑'],
    [/\\int/g, '∫'],
    [/\\rightarrow|\\to/g, ' → '],
    [/\\leftarrow/g, ' ← '],
    [/\\rightleftharpoons/g, ' ⇌ '],
    [/\\quad|\\qquad/g, '   '],
    [/\\,|\\;|\\!/g, ' '],
    [/\\vec\{([^{}]+)\}/g, '$1⃗'],
    [/\\text\{([^{}]+)\}/g, '$1'],
    [/\\mathrm\{([^{}]+)\}/g, '$1'],
  ];
  for (const [rgx, val] of replacements) {
    s = s.replace(rgx, val);
  }

  const supMap: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'x': 'ˣ',
  };
  const subMap: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  };

  s = s.replace(/\^\{([^{}]+)\}/g, (_, exp: string) =>
    exp.split('').map((c) => supMap[c] || c).join('')
  );
  s = s.replace(/\^([0-9+\-nx])/g, (_, c: string) => supMap[c] || `^${c}`);
  s = s.replace(/_\{([^{}]+)\}/g, (_, sub: string) =>
    sub.split('').map((c) => subMap[c] || c).join('')
  );
  s = s.replace(/_([0-9])/g, (_, c: string) => subMap[c] || `_${c}`);
  s = s.replace(/[{}]/g, '');

  return s.replace(/\s{2,}/g, ' ').trim();
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return [];
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawPageBorder(
  ctx: CanvasRenderingContext2D,
  project: ExamProject,
  margin: number
) {
  const style = project.header.borderStyle;
  if (style === 'none') return;

  const accent = project.templateId === 'minimalist-bw' ? '#000000' : project.header.accentColor || '#111827';
  const x = margin - 14;
  const y = margin - 14;
  const w = A4_WIDTH_PX - (margin - 14) * 2;
  const h = A4_HEIGHT_PX - (margin - 14) * 2;

  ctx.save();
  ctx.strokeStyle = accent;

  if (style === 'double') {
    ctx.lineWidth = 2.4;
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 0.9;
    ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
  } else if (style === 'ornate') {
    ctx.lineWidth = 2.2;
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 0.9;
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    // Corner squares
    const cs = 9;
    ctx.fillStyle = accent;
    ctx.fillRect(x - 1, y - 1, cs, cs);
    ctx.fillRect(x + w - cs + 1, y - 1, cs, cs);
    ctx.fillRect(x - 1, y + h - cs + 1, cs, cs);
    ctx.fillRect(x + w - cs + 1, y + h - cs + 1, cs, cs);
  } else if (style === 'single') {
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x, y, w, h);
  } else if (style === 'minimal') {
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

function drawAcademicShieldEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.stroke();

  // Open book icon inside emblem
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.quadraticCurveTo(cx - 8, cy - 8, cx - 12, cy - 3);
  ctx.lineTo(cx - 12, cy + 7);
  ctx.quadraticCurveTo(cx - 6, cy + 4, cx, cy + 8);
  ctx.quadraticCurveTo(cx + 6, cy + 4, cx + 12, cy + 7);
  ctx.lineTo(cx + 12, cy - 3);
  ctx.quadraticCurveTo(cx + 8, cy - 8, cx, cy - 5);
  ctx.stroke();
  ctx.restore();
}

async function renderSingleExamPageCanvas(
  project: ExamProject,
  page: PaginatedExamPage,
  totalPages: number,
  version: ExamOutputVersion,
  scale = 2.75
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_WIDTH_PX * scale);
  canvas.height = Math.round(A4_HEIGHT_PX * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const h = project.header;
  const isRtl = h.direction === 'rtl';
  const fontStack = `'${h.fontFamily}', 'Cairo', 'Amiri', 'Tajawal', sans-serif`;
  const accent = project.templateId === 'minimalist-bw' ? '#000000' : h.accentColor || '#111827';
  const margin = Math.round((h.pageMarginMm || 12) * 3.78);
  const innerWidth = A4_WIDTH_PX - margin * 2;
  const startEdgeX = isRtl ? A4_WIDTH_PX - margin : margin;
  const endEdgeX = isRtl ? margin : A4_WIDTH_PX - margin;

  ctx.scale(scale, scale);

  // Pure white A4 paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);

  // Page frame border
  drawPageBorder(ctx, project, margin);

  // Preload logo if any
  const logoImg = h.logoDataUrl ? await loadImageElement(h.logoDataUrl) : null;

  let curY = margin;

  // --- HEADER RENDERING ---
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  if (page.isFirstPage) {
    // Version Ribbon Badge if Teacher / Answer Key / Answer Sheet
    let versionTitleSuffix = '';
    if (version === 'teacher') {
      versionTitleSuffix = isRtl ? ' — (نسخة المعلم ونموذج الإجابة)' : ' — (Teacher Model Answer Copy)';
    } else if (version === 'answer-key') {
      versionTitleSuffix = isRtl ? ' — (نموذج الإجابة الرسمي وتوزيع الدرجات)' : ' — (Official Answer Key)';
    } else if (version === 'answer-sheet') {
      versionTitleSuffix = isRtl ? ' — (ورقة إجابة الطالب)' : ' — (Student Answer Sheet)';
    }

    // 3-Column Official Examination Header
    const headerBoxH = 98;
    ctx.save();
    if (project.templateId !== 'minimalist-bw') {
      ctx.fillStyle = `${accent}08`;
      ctx.fillRect(margin, curY, innerWidth, headerBoxH);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.3;
    ctx.strokeRect(margin, curY, innerWidth, headerBoxH);

    // Right / Start Column: Ministry / Governorate / School / Teacher
    ctx.fillStyle = '#111827';
    ctx.textAlign = alignStart;
    ctx.font = `700 12px ${fontStack}`;
    const padX = isRtl ? startEdgeX - 10 : startEdgeX + 10;
    let rightColY = curY + 20;
    if (h.directorateName) {
      ctx.fillText(h.directorateName, padX, rightColY);
      rightColY += 19;
    }
    if (h.administrationName) {
      ctx.font = `600 11.5px ${fontStack}`;
      ctx.fillText(h.administrationName, padX, rightColY);
      rightColY += 19;
    }
    if (h.institutionName) {
      ctx.font = `700 12px ${fontStack}`;
      ctx.fillText(h.institutionName, padX, rightColY);
      rightColY += 19;
    }
    if (h.teacherName) {
      ctx.font = `500 11px ${fontStack}`;
      ctx.fillStyle = '#374151';
      ctx.fillText(h.teacherName, padX, rightColY);
    }

    // Center Column: Logo/Emblem + Exam Title + Grade & Academic Year
    const centerX = A4_WIDTH_PX / 2;
    if (logoImg) {
      const lw = 38;
      const lh = 38;
      ctx.drawImage(logoImg, centerX - lw / 2, curY + 6, lw, lh);
    } else if (h.showEmblemPlaceholder) {
      drawAcademicShieldEmblem(ctx, centerX, curY + 24, 17, accent);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `700 15px ${fontStack}`;
    ctx.fillText(`${h.examTitle}${versionTitleSuffix}`, centerX, curY + 62);

    ctx.fillStyle = '#1f2937';
    ctx.font = `600 11.5px ${fontStack}`;
    const subBanner = [h.grade, h.academicYear ? `(${h.academicYear})` : '']
      .filter(Boolean)
      .join(' — ');
    ctx.fillText(subBanner, centerX, curY + 83);

    // Left / End Column: Subject, Duration, Date, Total Marks (+ Secret Control Box if enabled)
    const endPadX = isRtl ? endEdgeX + (h.showControlSecretBox ? 78 : 10) : endEdgeX - (h.showControlSecretBox ? 78 : 10);
    ctx.textAlign = alignEnd;
    ctx.fillStyle = '#111827';
    ctx.font = `700 11.5px ${fontStack}`;
    let leftColY = curY + 20;
    ctx.fillText(
      isRtl ? `المادة: ${h.subject}` : `Subject: ${h.subject}`,
      endPadX,
      leftColY
    );
    leftColY += 19;
    ctx.font = `600 11px ${fontStack}`;
    if (h.duration) {
      ctx.fillText(
        isRtl ? `الزمن: ${h.duration}` : `Time: ${h.duration}`,
        endPadX,
        leftColY
      );
      leftColY += 18;
    }
    if (h.examDate) {
      ctx.fillText(
        isRtl ? `التاريخ: ${formatExamNumber(h.examDate, h.direction)}` : `Date: ${h.examDate}`,
        endPadX,
        leftColY
      );
      leftColY += 18;
    }
    ctx.font = `700 11.5px ${fontStack}`;
    ctx.fillStyle = accent;
    ctx.fillText(
      isRtl
        ? `الدرجة الكلية: ${formatExamNumber(h.totalMarks, h.direction)} درجة`
        : `Total Marks: ${h.totalMarks}`,
      endPadX,
      leftColY
    );

    // Optional Secret Number Control Box (الرقم السري)
    if (h.showControlSecretBox && (version === 'student' || version === 'answer-sheet')) {
      const boxW = 64;
      const boxX = isRtl ? margin + 6 : A4_WIDTH_PX - margin - boxW - 6;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(boxX, curY + 8, boxW, headerBoxH - 16);
      ctx.beginPath();
      ctx.moveTo(boxX, curY + 30);
      ctx.lineTo(boxX + boxW, curY + 30);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `700 10px ${fontStack}`;
      ctx.fillStyle = '#111827';
      ctx.fillText(isRtl ? 'الرقم السري' : 'Secret No.', boxX + boxW / 2, curY + 23);
    }

    ctx.restore();
    curY += headerBoxH + 8;

    // Student Information Strip (Student & Answer Sheet copies)
    if (version === 'student' || version === 'answer-sheet') {
      const enabledFields = h.studentFields.filter((f) => f.enabled);
      if (enabledFields.length > 0) {
        const rowsCount = Math.ceil(enabledFields.length / 3);
        const stripH = rowsCount * 30 + 8;
        ctx.save();
        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 1;
        ctx.strokeRect(margin, curY, innerWidth, stripH);

        const cols = Math.min(3, enabledFields.length);
        const cellW = innerWidth / cols;
        enabledFields.forEach((field, idx) => {
          const r = Math.floor(idx / 3);
          const c = idx % 3;
          const cellRight = isRtl ? A4_WIDTH_PX - margin - c * cellW : margin + c * cellW;
          const yText = curY + r * 30 + 21;
          ctx.font = `700 11.5px ${fontStack}`;
          ctx.fillStyle = '#111827';
          ctx.textAlign = alignStart;
          const label = isRtl ? `${field.labelAr}: ` : `${field.labelEn}: `;
          const textX = isRtl ? cellRight - 8 : cellRight + 8;
          ctx.fillText(label, textX, yText);

          // Dotted line for student handwriting
          const labelW = ctx.measureText(label).width;
          ctx.strokeStyle = '#6b7280';
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          if (isRtl) {
            ctx.moveTo(textX - labelW - 4, yText + 2);
            ctx.lineTo(cellRight - cellW + 10, yText + 2);
          } else {
            ctx.moveTo(textX + labelW + 4, yText + 2);
            ctx.lineTo(cellRight + cellW - 10, yText + 2);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        });

        ctx.restore();
        curY += stripH + 8;
      }
    }

    // Optional Grading Mirror Table (مرآة الدرجات)
    if (h.showGradingMirror && version !== 'answer-key' && project.questions.length > 0) {
      const summary = computeExamGradingSummary(project);
      const cols = summary.byQuestion.slice(0, 8);
      const totalCols = cols.length + 2; // Label col + Q1..Qn + Total col
      const mirrorH = 44;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(margin, curY, innerWidth, mirrorH);
      ctx.beginPath();
      ctx.moveTo(margin, curY + mirrorH / 2);
      ctx.lineTo(margin + innerWidth, curY + mirrorH / 2);
      ctx.stroke();

      const colW = innerWidth / totalCols;
      const headers = [
        isRtl ? 'السؤال' : 'Question',
        ...cols.map((c) => c.numberLabel),
        isRtl ? 'المجموع' : 'Total',
      ];
      const maxVals = [
        isRtl ? 'الدرجة' : 'Score',
        ...cols.map((c) => `  / ${formatExamNumber(c.marks, h.direction)}`),
        `  / ${formatExamNumber(h.totalMarks, h.direction)}`,
      ];

      headers.forEach((hdr, i) => {
        const cx = isRtl
          ? A4_WIDTH_PX - margin - i * colW - colW / 2
          : margin + i * colW + colW / 2;
        if (i > 0) {
          const lineX = isRtl ? A4_WIDTH_PX - margin - i * colW : margin + i * colW;
          ctx.beginPath();
          ctx.moveTo(lineX, curY);
          ctx.lineTo(lineX, curY + mirrorH);
          ctx.stroke();
        }
        ctx.textAlign = 'center';
        ctx.font = `700 10.5px ${fontStack}`;
        ctx.fillStyle = accent;
        ctx.fillText(hdr, cx, curY + 15);

        ctx.font = `600 10.5px ${fontStack}`;
        ctx.fillStyle = '#374151';
        ctx.fillText(maxVals[i], cx, curY + 37);
      });
      ctx.restore();
      curY += mirrorH + 8;
    }

    // Instructions Banner
    if (h.instructions?.trim() && version !== 'answer-key') {
      ctx.save();
      ctx.font = `600 11px ${fontStack}`;
      const instLines = wrapCanvasText(ctx, h.instructions, innerWidth - 20);
      const instH = instLines.length * 18 + 10;
      if (project.templateId !== 'minimalist-bw') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(margin, curY, innerWidth, instH);
      }
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(margin, curY, innerWidth, instH);
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = alignStart;
      instLines.forEach((ln, idx) => {
        ctx.fillText(ln, isRtl ? startEdgeX - 10 : startEdgeX + 10, curY + 16 + idx * 18);
      });
      ctx.restore();
      curY += instH + 10;
    }
  } else if (h.showHeaderOnAllPages) {
    // Running compact header on pages 2..N
    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(margin, curY + 26);
    ctx.lineTo(margin + innerWidth, curY + 26);
    ctx.stroke();

    ctx.font = `700 11px ${fontStack}`;
    ctx.fillStyle = '#334155';
    ctx.textAlign = alignStart;
    ctx.fillText(`${h.examTitle} — ${h.subject}`, startEdgeX, curY + 18);

    ctx.textAlign = alignEnd;
    ctx.fillText(
      isRtl
        ? `تابع الأسئلة — ${h.grade}`
        : `Continued — ${h.grade}`,
      endEdgeX,
      curY + 18
    );
    ctx.restore();
    curY += 38;
  }

  // --- BODY ITEMS RENDERING ---
  const baseFontPx = Math.round((h.baseFontSizePt || 11.5) * 1.333);

  for (const item of page.items) {
    if (project.layoutMode === 'manual' && item.kind === 'question' && item.question.manualGeometry) {
      curY = item.question.manualGeometry.y;
    }

    if (item.kind === 'section-banner') {
      const sec = item.section;
      const bannerH = sec.instructions?.trim() ? 48 : 30;
      ctx.save();
      if (project.templateId !== 'minimalist-bw') {
        ctx.fillStyle = `${accent}14`;
        ctx.fillRect(margin, curY, innerWidth, bannerH);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(margin, curY, innerWidth, bannerH);

      ctx.font = `700 ${baseFontPx + 1}px ${fontStack}`;
      ctx.fillStyle = accent;
      ctx.textAlign = alignStart;
      ctx.fillText(sec.title, isRtl ? startEdgeX - 10 : startEdgeX + 10, curY + 20);

      if (sec.showMarksSummary) {
        ctx.textAlign = alignEnd;
        ctx.font = `700 11px ${fontStack}`;
        const mLabel = isRtl
          ? `(${formatExamNumber(item.sectionMarks, h.direction)} درجات)`
          : `(${item.sectionMarks} Marks)`;
        ctx.fillText(mLabel, isRtl ? endEdgeX + 10 : endEdgeX - 10, curY + 20);
      }

      if (sec.instructions?.trim()) {
        ctx.textAlign = alignStart;
        ctx.font = `500 11px ${fontStack}`;
        ctx.fillStyle = '#475569';
        ctx.fillText(sec.instructions, isRtl ? startEdgeX - 10 : startEdgeX + 10, curY + 40);
      }
      ctx.restore();
      curY += bannerH + 10;
    } else if (item.kind === 'question') {
      curY = await drawExamQuestionOnCanvas(
        ctx,
        project,
        item.question,
        item.globalIndex,
        curY,
        margin,
        innerWidth,
        version,
        fontStack,
        baseFontPx,
        accent
      );
    } else if (item.kind === 'answer-key-row') {
      curY = drawAnswerKeyRowOnCanvas(
        ctx,
        project,
        item.question,
        item.globalIndex,
        curY,
        margin,
        innerWidth,
        fontStack,
        accent
      );
    } else if (item.kind === 'answer-sheet-block') {
      curY = drawAnswerSheetBlockOnCanvas(
        ctx,
        project,
        item.question,
        item.globalIndex,
        curY,
        margin,
        innerWidth,
        fontStack,
        accent
      );
    }
  }

  // --- MANUAL DECORATIVE ELEMENTS ---
  for (const el of page.manualElements || []) {
    ctx.save();
    if (el.kind === 'divider') {
      ctx.strokeStyle = el.color || accent;
      ctx.lineWidth = 1.5;
      if (el.borderStyle === 'dashed') ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(el.x, el.y + el.height / 2);
      ctx.lineTo(el.x + el.width, el.y + el.height / 2);
      ctx.stroke();
    } else if (el.kind === 'text-box' || el.kind === 'badge') {
      if (el.backgroundColor && el.backgroundColor !== 'transparent') {
        ctx.fillStyle = el.backgroundColor;
        ctx.fillRect(el.x, el.y, el.width, el.height);
      }
      if (el.borderStyle && el.borderStyle !== 'none') {
        ctx.strokeStyle = el.color || accent;
        ctx.lineWidth = 1.2;
        if (el.borderStyle === 'dashed') ctx.setLineDash([5, 3]);
        ctx.strokeRect(el.x, el.y, el.width, el.height);
      }
      ctx.setLineDash([]);
      ctx.fillStyle = el.color || '#111827';
      const fpx = Math.round((el.fontSizePt || 12) * 1.333);
      ctx.font = `${el.bold ? '700' : '500'} ${fpx}px ${fontStack}`;
      ctx.textAlign = el.align || (isRtl ? 'right' : 'left');
      const tx =
        ctx.textAlign === 'center'
          ? el.x + el.width / 2
          : ctx.textAlign === 'right'
            ? el.x + el.width - 8
            : el.x + 8;
      const lines = wrapCanvasText(ctx, el.text || '', el.width - 16);
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, tx, el.y + fpx + 6 + idx * (fpx + 5));
      });
    } else if (el.kind === 'image' && el.imageDataUrl) {
      const mImg = await loadImageElement(el.imageDataUrl);
      if (mImg) {
        ctx.drawImage(mImg, el.x, el.y, el.width, el.height);
      }
    }
    ctx.restore();
  }

  // --- END OF EXAM BANNER ON LAST PAGE ---
  if (page.isLastPage && h.endOfExamText?.trim() && version !== 'answer-sheet') {
    const endY = Math.min(curY + 18, A4_HEIGHT_PX - margin - 42);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `700 12.5px ${fontStack}`;
    ctx.fillStyle = accent;
    ctx.fillText(h.endOfExamText, A4_WIDTH_PX / 2, endY);
    ctx.restore();
  }

  // --- FOOTER & PAGE NUMBERS ---
  if (h.showFooter || h.showPageNumbers) {
    const footerY = A4_HEIGHT_PX - margin - 6;
    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(margin, footerY - 16);
    ctx.lineTo(margin + innerWidth, footerY - 16);
    ctx.stroke();

    ctx.font = `600 10.5px ${fontStack}`;
    ctx.fillStyle = '#475569';
    if (h.showFooter && h.footerText) {
      ctx.textAlign = alignStart;
      ctx.fillText(h.footerText, startEdgeX, footerY);
    }
    if (h.showPageNumbers) {
      ctx.textAlign = h.showFooter && h.footerText ? alignEnd : 'center';
      const pNumStr = isRtl
        ? `صفحة ${formatExamNumber(page.pageIndex + 1, 'rtl')} من ${formatExamNumber(totalPages, 'rtl')}`
        : `Page ${page.pageIndex + 1} of ${totalPages}`;
      ctx.fillText(
        pNumStr,
        h.showFooter && h.footerText ? endEdgeX : A4_WIDTH_PX / 2,
        footerY
      );
    }
    ctx.restore();
  }

  return canvas;
}

async function drawExamQuestionOnCanvas(
  ctx: CanvasRenderingContext2D,
  project: ExamProject,
  q: ExamQuestion,
  globalIdx: number,
  startY: number,
  margin: number,
  innerWidth: number,
  version: ExamOutputVersion,
  fontStack: string,
  baseFontPx: number,
  accent: string
): Promise<number> {
  const h = project.header;
  const isRtl = h.direction === 'rtl';
  const boxX = q.manualGeometry ? q.manualGeometry.x : margin;
  const boxW = q.manualGeometry ? q.manualGeometry.width : innerWidth;
  const startEdge = isRtl ? boxX + boxW : boxX;
  const endEdge = isRtl ? boxX : boxX + boxW;
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  let y = startY;
  const padIn = q.formatting.boxed ? 10 : 2;
  if (q.formatting.boxed) {
    y += 8;
  }

  const textStartX = isRtl ? startEdge - padIn : startEdge + padIn;
  const markBadgeW = 68;
  const promptMaxW = boxW - padIn * 2 - markBadgeW - 8;

  const numPrefix =
    q.customNumber.trim() ||
    formatExamNumber(globalIdx + 1, h.direction);
  const fullPrompt = `${numPrefix}- ${q.text}`;

  const qFontPx = q.formatting.fontSizePt
    ? Math.round(q.formatting.fontSizePt * 1.333)
    : baseFontPx;

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.font = `${q.formatting.boldPrompt !== false ? '700' : '500'} ${qFontPx}px ${fontStack}`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = alignStart;

  const promptLines = wrapCanvasText(ctx, fullPrompt, promptMaxW);
  promptLines.forEach((ln, idx) => {
    ctx.fillText(ln, textStartX, y + qFontPx + idx * (qFontPx + 6));
  });

  // Mark Allocation Pill on opposite edge
  const qMarks = getQuestionEffectiveMarks(q);
  const markStr = isRtl
    ? `[ ${formatExamNumber(qMarks, 'rtl')} ${qMarks === 1 ? 'درجة' : qMarks === 2 ? 'درجتان' : 'درجات'} ]`
    : `[ ${qMarks} ${qMarks === 1 ? 'Mark' : 'Marks'} ]`;
  ctx.font = `700 11px ${fontStack}`;
  ctx.fillStyle = accent;
  ctx.textAlign = alignEnd;
  ctx.fillText(markStr, isRtl ? endEdge + padIn : endEdge - padIn, y + qFontPx);

  y += Math.max(1, promptLines.length) * (qFontPx + 6) + 6;

  // Additional paragraphs
  if (q.paragraphs && q.paragraphs.length > 0) {
    ctx.font = `500 ${qFontPx - 1}px ${fontStack}`;
    ctx.fillStyle = '#1e293b';
    ctx.textAlign = alignStart;
    for (const para of q.paragraphs) {
      if (!para.trim()) continue;
      const pLines = wrapCanvasText(ctx, para, boxW - padIn * 2 - 12);
      pLines.forEach((ln) => {
        ctx.fillText(ln, isRtl ? textStartX - 10 : textStartX + 10, y + qFontPx);
        y += qFontPx + 5;
      });
      y += 3;
    }
  }

  // Reading Comprehension Passage Box
  if (q.passageText?.trim()) {
    ctx.font = `500 ${qFontPx - 0.5}px ${fontStack}`;
    const passLines = wrapCanvasText(ctx, q.passageText, boxW - padIn * 2 - 28);
    const passBoxH = passLines.length * (qFontPx + 6) + 16;
    const px = boxX + padIn + 6;
    const pw = boxW - padIn * 2 - 12;
    if (project.templateId !== 'minimalist-bw') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px, y, pw, passBoxH);
    }
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(px, y, pw, passBoxH);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = alignStart;
    passLines.forEach((ln, idx) => {
      ctx.fillText(
        ln,
        isRtl ? px + pw - 10 : px + 10,
        y + qFontPx + 6 + idx * (qFontPx + 6)
      );
    });
    y += passBoxH + 8;
  }

  // Mathematical / Scientific LaTeX Expression Block
  if (q.latex?.trim()) {
    const mathText = formatLatexToReadableMath(q.latex);
    const mathH = 34;
    const mx = boxX + padIn + 14;
    const mw = boxW - padIn * 2 - 28;
    if (project.templateId !== 'minimalist-bw') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(mx, y, mw, mathH);
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(mx, y, mw, mathH);
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.font = `600 ${qFontPx + 1}px 'Cambria Math', 'Times New Roman', serif`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(mathText, mx + mw / 2, y + 22);
    ctx.restore();
    y += mathH + 8;
  }

  // Embedded Question Image / Diagram
  if (q.imageDataUrl) {
    const qImg = await loadImageElement(q.imageDataUrl);
    if (qImg) {
      const pct = Math.max(15, Math.min(95, q.imageWidthPct || 45));
      const targetW = ((boxW - padIn * 2) * pct) / 100;
      const ratio = qImg.naturalHeight / Math.max(1, qImg.naturalWidth);
      const targetH = Math.min(240, targetW * ratio);
      const ix = boxX + (boxW - targetW) / 2;
      ctx.drawImage(qImg, ix, y, targetW, targetH);
      y += targetH + 8;
    }
  }

  // Structured Table (Compare / Scientific / Custom Table)
  if (q.table && q.table.headers.length > 0) {
    const colCount = q.table.headers.length;
    const tw = boxW - padIn * 2 - 12;
    const tx = boxX + padIn + 6;
    const colW = tw / colCount;
    const rowH = 28;

    // Header Row
    if (project.templateId !== 'minimalist-bw') {
      ctx.fillStyle = `${accent}14`;
      ctx.fillRect(tx, y, tw, rowH);
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, y, tw, rowH);

    ctx.font = `700 ${qFontPx - 1}px ${fontStack}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    q.table.headers.forEach((hdr, ci) => {
      const cellCenter = isRtl ? tx + tw - ci * colW - colW / 2 : tx + ci * colW + colW / 2;
      if (ci > 0) {
        const vx = isRtl ? tx + tw - ci * colW : tx + ci * colW;
        ctx.beginPath();
        ctx.moveTo(vx, y);
        ctx.lineTo(vx, y + rowH);
        ctx.stroke();
      }
      ctx.fillText(hdr, cellCenter, y + 19);
    });
    y += rowH;

    // Body Rows
    ctx.font = `500 ${qFontPx - 1.5}px ${fontStack}`;
    for (const row of q.table.rows) {
      ctx.strokeRect(tx, y, tw, rowH);
      row.forEach((cell, ci) => {
        const cellCenter = isRtl ? tx + tw - ci * colW - colW / 2 : tx + ci * colW + colW / 2;
        if (ci > 0) {
          const vx = isRtl ? tx + tw - ci * colW : tx + ci * colW;
          ctx.beginPath();
          ctx.moveTo(vx, y);
          ctx.lineTo(vx, y + rowH);
          ctx.stroke();
        }
        ctx.fillText(cell || '', cellCenter, y + 19);
      });
      y += rowH;
    }
    y += 8;
  }

  // Two-Column Matching Table (العمود أ / العمود ب)
  if (q.matchingPairs && q.matchingPairs.length > 0) {
    const tw = boxW - padIn * 2 - 12;
    const tx = boxX + padIn + 6;
    const colW = tw / 2;
    const rowH = 27;

    if (project.templateId !== 'minimalist-bw') {
      ctx.fillStyle = `${accent}12`;
      ctx.fillRect(tx, y, tw, rowH);
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, y, tw, rowH);
    ctx.beginPath();
    ctx.moveTo(tx + colW, y);
    ctx.lineTo(tx + colW, y + rowH);
    ctx.stroke();

    ctx.font = `700 ${qFontPx - 1}px ${fontStack}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    const colAX = isRtl ? tx + colW * 1.5 : tx + colW * 0.5;
    const colBX = isRtl ? tx + colW * 0.5 : tx + colW * 1.5;
    ctx.fillText(isRtl ? 'العمود (أ)' : 'Column (A)', colAX, y + 18);
    ctx.fillText(isRtl ? 'العمود (ب)' : 'Column (B)', colBX, y + 18);
    y += rowH;

    ctx.font = `500 ${qFontPx - 1.5}px ${fontStack}`;
    ctx.textAlign = alignStart;
    for (const pair of q.matchingPairs) {
      ctx.strokeRect(tx, y, tw, rowH);
      ctx.beginPath();
      ctx.moveTo(tx + colW, y);
      ctx.lineTo(tx + colW, y + rowH);
      ctx.stroke();

      if (isRtl) {
        ctx.fillText(pair.colA, tx + tw - 8, y + 18);
        ctx.fillText(pair.colB, tx + colW - 8, y + 18);
      } else {
        ctx.fillText(pair.colA, tx + 8, y + 18);
        ctx.fillText(pair.colB, tx + colW + 8, y + 18);
      }
      y += rowH;
    }
    y += 8;
  }

  // Top-level MCQ Options
  if (q.options && q.options.length > 0) {
    y = drawMcqOptionsGrid(
      ctx,
      q.options,
      version === 'teacher' ? q.correctOptionIndex : undefined,
      boxX + padIn + 12,
      y,
      boxW - padIn * 2 - 24,
      q.formatting.mcqColumns || 4,
      isRtl,
      fontStack,
      qFontPx - 1
    );
  }

  // Top-level True/False Brackets
  if (q.type === 'true-false' && (!q.subQuestions || q.subQuestions.length === 0)) {
    ctx.font = `700 ${qFontPx}px ${fontStack}`;
    ctx.textAlign = alignEnd;
    ctx.fillStyle = '#111827';
    ctx.fillText('(       )', isRtl ? endEdge + padIn + 14 : endEdge - padIn - 14, y - 8);
  }

  // Subquestions
  if (q.subQuestions && q.subQuestions.length > 0) {
    const subIndent = 16;
    const subStartX = isRtl ? textStartX - subIndent : textStartX + subIndent;
    for (const sq of q.subQuestions) {
      ctx.font = `600 ${qFontPx - 0.5}px ${fontStack}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = alignStart;
      const sqLine = `(${sq.label}) ${sq.text}`;
      const sqWrapped = wrapCanvasText(ctx, sqLine, boxW - padIn * 2 - subIndent - 75);
      sqWrapped.forEach((ln, li) => {
        ctx.fillText(ln, subStartX, y + qFontPx + li * (qFontPx + 5));
      });

      // Subquestion mark or True/False parentheses
      ctx.textAlign = alignEnd;
      ctx.font = `600 10.5px ${fontStack}`;
      ctx.fillStyle = '#475569';
      const rightTag =
        q.type === 'true-false'
          ? `(     )  [${formatExamNumber(sq.marks, h.direction)}]`
          : `[${formatExamNumber(sq.marks, h.direction)}]`;
      ctx.fillText(rightTag, isRtl ? endEdge + padIn + 6 : endEdge - padIn - 6, y + qFontPx);

      y += Math.max(1, sqWrapped.length) * (qFontPx + 5) + 4;

      if (sq.latex?.trim()) {
        ctx.save();
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = `600 ${qFontPx}px 'Cambria Math', serif`;
        ctx.fillText(formatLatexToReadableMath(sq.latex), boxX + boxW / 2, y + 18);
        ctx.restore();
        y += 26;
      }

      if (sq.options && sq.options.length > 0) {
        y = drawMcqOptionsGrid(
          ctx,
          sq.options,
          undefined,
          boxX + padIn + 20,
          y,
          boxW - padIn * 2 - 36,
          q.formatting.mcqColumns || 4,
          isRtl,
          fontStack,
          qFontPx - 1.5
        );
      }

      if (sq.answerLines > 0 && q.answerSpaceStyle !== 'none' && version === 'student') {
        y = drawAnswerSpaceLines(
          ctx,
          boxX + padIn + 18,
          y,
          boxW - padIn * 2 - 32,
          sq.answerLines,
          q.answerSpaceStyle
        );
      }

      if (version === 'teacher' && sq.modelAnswer?.trim()) {
        y = drawTeacherAnswerBox(
          ctx,
          sq.modelAnswer,
          boxX + padIn + 18,
          y,
          boxW - padIn * 2 - 32,
          isRtl,
          fontStack,
          qFontPx - 1.5
        );
      }
    }
  }

  // Question-level Answer Space (Student copy)
  if (q.answerLines > 0 && q.answerSpaceStyle !== 'none' && version === 'student') {
    y = drawAnswerSpaceLines(
      ctx,
      boxX + padIn + 10,
      y + 2,
      boxW - padIn * 2 - 20,
      q.answerLines,
      q.answerSpaceStyle
    );
  }

  // Question-level Model Answer (Teacher copy)
  if (version === 'teacher' && q.modelAnswer?.trim()) {
    y = drawTeacherAnswerBox(
      ctx,
      q.modelAnswer,
      boxX + padIn + 10,
      y + 2,
      boxW - padIn * 2 - 20,
      isRtl,
      fontStack,
      qFontPx - 1
    );
  }

  if (q.formatting.boxed) {
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, startY, boxW, y - startY + 6);
    y += 10;
  }

  ctx.restore();
  return y + 8;
}

function drawMcqOptionsGrid(
  ctx: CanvasRenderingContext2D,
  options: string[],
  correctIdx: number | undefined,
  x: number,
  y: number,
  width: number,
  cols: number,
  isRtl: boolean,
  fontStack: string,
  fontPx: number
): number {
  const arLetters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const enLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const safeCols = Math.max(1, Math.min(cols, options.length));
  const colW = width / safeCols;
  const rows = Math.ceil(options.length / safeCols);

  ctx.save();
  ctx.font = `500 ${fontPx}px ${fontStack}`;
  ctx.textAlign = isRtl ? 'right' : 'left';

  options.forEach((opt, idx) => {
    const r = Math.floor(idx / safeCols);
    const c = idx % safeCols;
    const isCorrect = correctIdx === idx;
    const letter = isRtl ? arLetters[idx] || String(idx + 1) : enLetters[idx] || String(idx + 1);
    const label = `(${letter}) ${opt}${isCorrect ? ' ✓' : ''}`;
    const cellX = isRtl ? x + width - c * colW - 6 : x + c * colW + 6;
    const cellY = y + r * 24 + fontPx + 2;

    if (isCorrect) {
      ctx.fillStyle = '#047857';
      ctx.font = `700 ${fontPx}px ${fontStack}`;
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.font = `500 ${fontPx}px ${fontStack}`;
    }
    ctx.fillText(label, cellX, cellY);
  });

  ctx.restore();
  return y + rows * 24 + 6;
}

function drawAnswerSpaceLines(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  lines: number,
  style: ExamQuestion['answerSpaceStyle']
): number {
  const step = 24;
  const totalH = lines * step;
  ctx.save();

  if (style === 'blank') {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(x, y, width, totalH);
    ctx.restore();
    return y + totalH + 6;
  }

  if (style === 'grid') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.6;
    const gridSz = 18;
    for (let gx = x; gx <= x + width; gx += gridSz) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + totalH);
      ctx.stroke();
    }
    for (let gy = y; gy <= y + totalH; gy += gridSz) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + width, gy);
      ctx.stroke();
    }
    ctx.strokeRect(x, y, width, totalH);
    ctx.restore();
    return y + totalH + 6;
  }

  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.85;
  if (style === 'dotted') {
    ctx.setLineDash([2, 3.5]);
  }
  for (let i = 1; i <= lines; i++) {
    const ly = y + i * step - 4;
    ctx.beginPath();
    ctx.moveTo(x, ly);
    ctx.lineTo(x + width, ly);
    ctx.stroke();
  }
  ctx.restore();
  return y + totalH + 4;
}

function drawTeacherAnswerBox(
  ctx: CanvasRenderingContext2D,
  answerText: string,
  x: number,
  y: number,
  width: number,
  isRtl: boolean,
  fontStack: string,
  fontPx: number
): number {
  ctx.save();
  ctx.font = `600 ${fontPx}px ${fontStack}`;
  const prefix = isRtl ? 'نموذج الإجابة: ' : 'Model Answer: ';
  const lines = wrapCanvasText(ctx, `${prefix}${answerText}`, width - 20);
  const boxH = lines.length * (fontPx + 6) + 12;

  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(x, y, width, boxH);
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, boxH);

  ctx.fillStyle = '#065f46';
  ctx.textAlign = isRtl ? 'right' : 'left';
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, isRtl ? x + width - 10 : x + 10, y + fontPx + 4 + idx * (fontPx + 6));
  });
  ctx.restore();
  return y + boxH + 6;
}

function drawAnswerKeyRowOnCanvas(
  ctx: CanvasRenderingContext2D,
  project: ExamProject,
  q: ExamQuestion,
  globalIdx: number,
  y: number,
  margin: number,
  innerWidth: number,
  fontStack: string,
  accent: string
): number {
  const isRtl = project.header.direction === 'rtl';
  const num = q.customNumber.trim() || formatExamNumber(globalIdx + 1, project.header.direction);
  const marks = getQuestionEffectiveMarks(q);

  const answerParts: string[] = [];
  if (q.modelAnswer?.trim()) answerParts.push(q.modelAnswer.trim());
  if (q.options?.length && q.correctOptionIndex !== undefined && q.options[q.correctOptionIndex]) {
    answerParts.push(q.options[q.correctOptionIndex]);
  }
  for (const sq of q.subQuestions || []) {
    if (sq.modelAnswer?.trim()) {
      answerParts.push(`(${sq.label}): ${sq.modelAnswer.trim()} [${sq.marks}]`);
    }
  }
  const combinedAnswer =
    answerParts.join('  |  ') || (isRtl ? 'تُقدّر الإجابة العلمية الصحيحة بمعرفة المصحح.' : 'Graded per rubric.');

  ctx.save();
  ctx.font = `600 12px ${fontStack}`;
  const wrapped = wrapCanvasText(ctx, combinedAnswer, innerWidth - 150);
  const rowH = Math.max(36, wrapped.length * 20 + 16);

  ctx.fillStyle = globalIdx % 2 === 0 ? '#f8fafc' : '#ffffff';
  ctx.fillRect(margin, y, innerWidth, rowH);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(margin, y, innerWidth, rowH);

  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.font = `700 12px ${fontStack}`;
  ctx.fillStyle = accent;
  const qBadge = isRtl ? `إجابة س${num}:` : `Q${num}:`;
  ctx.fillText(qBadge, isRtl ? margin + innerWidth - 10 : margin + 10, y + 22);

  ctx.fillStyle = '#0f172a';
  ctx.font = `600 11.5px ${fontStack}`;
  wrapped.forEach((ln, i) => {
    ctx.fillText(ln, isRtl ? margin + innerWidth - 78 : margin + 62, y + 22 + i * 20);
  });

  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillStyle = '#047857';
  ctx.font = `700 11.5px ${fontStack}`;
  const mBadge = isRtl
    ? `${formatExamNumber(marks, 'rtl')} درجات`
    : `${marks} Marks`;
  ctx.fillText(mBadge, isRtl ? margin + 10 : margin + innerWidth - 10, y + 22);

  ctx.restore();
  return y + rowH + 4;
}

function drawAnswerSheetBlockOnCanvas(
  ctx: CanvasRenderingContext2D,
  project: ExamProject,
  q: ExamQuestion,
  globalIdx: number,
  y: number,
  margin: number,
  innerWidth: number,
  fontStack: string,
  accent: string
): number {
  const isRtl = project.header.direction === 'rtl';
  const num = q.customNumber.trim() || formatExamNumber(globalIdx + 1, project.header.direction);
  const marks = getQuestionEffectiveMarks(q);

  ctx.save();
  ctx.font = `700 12px ${fontStack}`;
  ctx.fillStyle = accent;
  ctx.textAlign = isRtl ? 'right' : 'left';
  const headerStr = isRtl
    ? `إجابة السؤال (${num}) — [${formatExamNumber(marks, 'rtl')} درجات]`
    : `Question (${num}) Response — [${marks} Marks]`;
  ctx.fillText(headerStr, isRtl ? margin + innerWidth - 6 : margin + 6, y + 18);
  y += 26;

  if (q.type === 'mcq' || q.type === 'true-false') {
    const items = q.subQuestions.length > 0 ? q.subQuestions : [{ label: num }];
    const choices =
      q.type === 'true-false'
        ? isRtl ? ['✓', '✗'] : ['T', 'F']
        : isRtl ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'];

    for (const sub of items) {
      ctx.font = `700 11.5px ${fontStack}`;
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = isRtl ? 'right' : 'left';
      const sx = isRtl ? margin + innerWidth - 20 : margin + 20;
      ctx.fillText(`(${sub.label})`, sx, y + 16);

      choices.forEach((ch, ci) => {
        const bx = isRtl ? sx - 65 - ci * 54 : sx + 65 + ci * 54;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, y + 12, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = `700 10.5px ${fontStack}`;
        ctx.fillText(ch, bx, y + 16);
      });
      y += 28;
    }
  } else {
    const subLines = q.subQuestions.reduce((acc, s) => acc + (s.answerLines || 2), 0);
    const lines = Math.max(2, q.answerLines || subLines || 3);
    y = drawAnswerSpaceLines(ctx, margin + 8, y, innerWidth - 16, lines, 'dotted');
  }

  ctx.restore();
  return y + 8;
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error('Failed to encode exam page canvas'));
        const ab = await blob.arrayBuffer();
        resolve(new Uint8Array(ab));
      },
      'image/png',
      1.0
    );
  });
}

/**
 * Generates high-resolution, print-ready A4 PDF bytes for any of the 4 Exam Output Versions:
 * - 'student' (Student Examination Paper without answers)
 * - 'teacher' (Teacher Copy with highlighted answers & model rubrics)
 * - 'answer-key' (Concise standalone Answer Key & Grading Rubric)
 * - 'answer-sheet' (Standalone Student Bubble & Written Response Sheet)
 */
export async function generateExamPdfBytes(
  project: ExamProject,
  versionOverride?: ExamOutputVersion,
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  const version = versionOverride || project.activeVersion || 'student';
  const pages = paginateExamProject(project, version);
  const outPdf = await PDFDocument.create();

  outPdf.setTitle(`${project.header.examTitle} — ${project.header.subject}`);
  outPdf.setAuthor(project.header.teacherName || 'MR1 PDF Studio');
  outPdf.setCreator('MR1 PDF Studio — Professional Exam Designer');

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const canvas = await renderSingleExamPageCanvas(project, pages[i], pages.length, version, 2.75);
    const pngBytes = await canvasToPngBytes(canvas);
    const embeddedPng = await outPdf.embedPng(pngBytes);
    const pdfPage = outPdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    pdfPage.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: A4_WIDTH_PT,
      height: A4_HEIGHT_PT,
    });
  }

  return await outPdf.save();
}

/**
 * Converts an ExamProject directly into a native MR1 StudioDocument so the user can open it
 * seamlessly in the regular PDF Editor for digital ink, stamps, signatures, OCR, or Cloud Sharing!
 */
export async function convertExamToStudioDocument(
  project: ExamProject,
  version: ExamOutputVersion,
  initialZoom = 1.0
): Promise<StudioDocument> {
  const pdfBytes = await generateExamPdfBytes(project, version);
  const docId = `doc-${crypto.randomUUID()}`;
  const pages = await parsePdfToPageDescriptors(docId, 'primary', pdfBytes);

  const versionTagAr: Record<ExamOutputVersion, string> = {
    student: 'نسخة الطالب',
    teacher: 'نسخة المعلم',
    'answer-key': 'نموذج الإجابة',
    'answer-sheet': 'ورقة الإجابة',
  };
  const versionTagEn: Record<ExamOutputVersion, string> = {
    student: 'Student Copy',
    teacher: 'Teacher Copy',
    'answer-key': 'Answer Key',
    'answer-sheet': 'Answer Sheet',
  };

  const isRtl = project.header.direction === 'rtl';
  const tag = isRtl ? versionTagAr[version] : versionTagEn[version];
  const now = Date.now();

  return {
    id: docId,
    name: `${project.header.examTitle} (${tag}).pdf`,
    createdAt: now,
    updatedAt: now,
    isNotebook: false,
    originalPdfBytes: pdfBytes,
    importedPdfs: {},
    pages,
    annotationsByPage: {},
    formValues: {},
    linkedExamId: project.id,
    zoom: initialZoom,
    currentPageIndex: 0,
    layoutMode: 'continuous',
  };
}
