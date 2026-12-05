import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { PdfFormFieldWidget } from '../types/studio';
import { getPdfProxy } from './pdfEngine';

interface RawPdfJsAnnotation {
  id?: string;
  subtype?: string;
  fieldName?: string;
  fieldType?: string;
  fieldValue?: string | string[] | boolean;
  rect?: [number, number, number, number];
  multiLine?: boolean;
  readOnly?: boolean;
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  buttonValue?: string;
  options?: { exportValue?: string; displayValue?: string }[];
}

export async function extractPageFormWidgets(
  docId: string,
  sourcePdfId: string,
  bytes: Uint8Array,
  sourcePageIndex: number,
  extraRotation: number
): Promise<PdfFormFieldWidget[]> {
  const cacheKey = `${docId}:${sourcePdfId}`;
  const pdf = await getPdfProxy(cacheKey, bytes);
  const page = await pdf.getPage(sourcePageIndex + 1);
  const intrinsicRotation = page.rotate || 0;
  const totalRotation = (intrinsicRotation + extraRotation) % 360;
  const viewport = page.getViewport({ scale: 1, rotation: totalRotation });

  const annotations = (await page.getAnnotations({ intent: 'display' })) as RawPdfJsAnnotation[];
  const widgets: PdfFormFieldWidget[] = [];

  annotations.forEach((ann, idx) => {
    if (ann.subtype !== 'Widget' || !ann.fieldName || !ann.rect || ann.pushButton) {
      return;
    }

    const vpRect = viewport.convertToViewportRectangle(ann.rect);
    const x = Math.min(vpRect[0], vpRect[2]);
    const y = Math.min(vpRect[1], vpRect[3]);
    const width = Math.max(10, Math.abs(vpRect[2] - vpRect[0]));
    const height = Math.max(10, Math.abs(vpRect[3] - vpRect[1]));

    if (ann.fieldType === 'Tx') {
      const defVal =
        typeof ann.fieldValue === 'string'
          ? ann.fieldValue
          : Array.isArray(ann.fieldValue)
          ? ann.fieldValue.join(', ')
          : '';
      widgets.push({
        id: ann.id || `widget-${sourcePageIndex}-${idx}`,
        fieldName: ann.fieldName,
        fieldType: 'text',
        x,
        y,
        width,
        height,
        multiLine: Boolean(ann.multiLine),
        readOnly: Boolean(ann.readOnly),
        defaultValue: defVal,
      });
    } else if (ann.fieldType === 'Btn') {
      if (ann.checkBox) {
        const checked =
          ann.fieldValue === true ||
          (typeof ann.fieldValue === 'string' &&
            ann.fieldValue !== 'Off' &&
            ann.fieldValue !== '');
        widgets.push({
          id: ann.id || `widget-${sourcePageIndex}-${idx}`,
          fieldName: ann.fieldName,
          fieldType: 'checkbox',
          x,
          y,
          width,
          height,
          readOnly: Boolean(ann.readOnly),
          defaultValue: checked,
        });
      } else if (ann.radioButton) {
        widgets.push({
          id: ann.id || `widget-${sourcePageIndex}-${idx}`,
          fieldName: ann.fieldName,
          fieldType: 'radio',
          x,
          y,
          width,
          height,
          readOnly: Boolean(ann.readOnly),
          buttonValue: ann.buttonValue || String(idx),
          defaultValue: typeof ann.fieldValue === 'string' ? ann.fieldValue : '',
        });
      }
    } else if (ann.fieldType === 'Ch') {
      const opts = (ann.options || []).map((o) => ({
        exportValue: o.exportValue ?? o.displayValue ?? '',
        displayValue: o.displayValue ?? o.exportValue ?? '',
      }));
      const defVal = Array.isArray(ann.fieldValue)
        ? ann.fieldValue[0] || ''
        : typeof ann.fieldValue === 'string'
        ? ann.fieldValue
        : '';
      widgets.push({
        id: ann.id || `widget-${sourcePageIndex}-${idx}`,
        fieldName: ann.fieldName,
        fieldType: 'select',
        x,
        y,
        width,
        height,
        readOnly: Boolean(ann.readOnly),
        options: opts,
        defaultValue: defVal,
      });
    }
  });

  return widgets;
}

function isWinAnsiSafe(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 255) return false;
  }
  return true;
}

/**
 * Writes AcroForm values into a pdf-lib PDFDocument.
 * Returns field names whose values contained non-WinAnsi scripts (e.g., Arabic) so the caller
 * can also render those values onto the high-DPI page overlay without losing Unicode glyphs!
 */
export function writeFormValuesToPdfLib(
  pdfDoc: PDFDocument,
  formValues: Record<string, string | boolean>,
  flatten = false
): Set<string> {
  const unicodeRenderedFields = new Set<string>();
  if (!formValues || Object.keys(formValues).length === 0) return unicodeRenderedFields;

  try {
    const form = pdfDoc.getForm();
    const fields = form.getFields();

    for (const field of fields) {
      const name = field.getName();
      if (!(name in formValues)) continue;
      const val = formValues[name];

      try {
        if (field instanceof PDFTextField) {
          const textVal = String(val ?? '');
          if (isWinAnsiSafe(textVal)) {
            field.setText(textVal);
          } else {
            // Clear native WinAnsi text so our crisp Unicode overlay draws Arabic cleanly!
            field.setText('');
            unicodeRenderedFields.add(name);
          }
        } else if (field instanceof PDFCheckBox) {
          if (val === true || val === 'true') field.check();
          else field.uncheck();
        } else if (field instanceof PDFDropdown) {
          const sVal = String(val ?? '');
          if (sVal && isWinAnsiSafe(sVal)) field.select(sVal);
        } else if (field instanceof PDFOptionList) {
          const sVal = String(val ?? '');
          if (sVal && isWinAnsiSafe(sVal)) field.select(sVal);
        } else if (field instanceof PDFRadioGroup) {
          const sVal = String(val ?? '');
          if (sVal) field.select(sVal);
        }
      } catch {
        unicodeRenderedFields.add(name);
      }
    }

    if (flatten) {
      try {
        form.flatten();
      } catch {
        // ignore flatten warning on non-standard appearances
      }
    }
  } catch {
    // Document has no AcroForm dictionary
  }

  return unicodeRenderedFields;
}

/**
 * Renders interactive form widget values onto a 2D Canvas (used for Flattened export, Print,
 * Thumbnails, and non-WinAnsi Unicode fields like Arabic!).
 */
export function renderFormWidgetsOnCanvas(
  ctx: CanvasRenderingContext2D,
  widgets: PdfFormFieldWidget[],
  formValues: Record<string, string | boolean>,
  scale: number,
  onlyFields?: Set<string>
): void {
  if (widgets.length === 0) return;
  ctx.save();
  ctx.scale(scale, scale);

  for (const w of widgets) {
    if (onlyFields && !onlyFields.has(w.fieldName)) continue;
    const rawVal = w.fieldName in formValues ? formValues[w.fieldName] : w.defaultValue;
    if (rawVal === undefined || rawVal === null || rawVal === '') continue;

    if (w.fieldType === 'checkbox') {
      if (rawVal === true || rawVal === 'true') {
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(w.x + w.width * 0.2, w.y + w.height * 0.52);
        ctx.lineTo(w.x + w.width * 0.44, w.y + w.height * 0.76);
        ctx.lineTo(w.x + w.width * 0.82, w.y + w.height * 0.24);
        ctx.stroke();
      }
    } else if (w.fieldType === 'text' || w.fieldType === 'select') {
      const str = String(rawVal);
      const isAr = /[\u0600-\u06FF]/.test(str);
      const fSize = Math.min(13, Math.max(9, w.height * (w.multiLine ? 0.22 : 0.58)));
      ctx.font = `500 ${fSize}px "Cairo", "Inter", sans-serif`;
      ctx.fillStyle = '#0f172a';
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.textBaseline = w.multiLine ? 'top' : 'middle';

      const tx = isAr ? w.x + w.width - 5 : w.x + 5;
      const ty = w.multiLine ? w.y + 5 : w.y + w.height / 2;
      const lines = str.split('\n');
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, tx, ty + (w.multiLine ? idx * (fSize * 1.3) : 0), Math.max(12, w.width - 10));
      });
    }
  }

  ctx.restore();
}

/**
 * Generates a real, fillable Official Registration & Agreement AcroForm PDF via pdf-lib
 * so users can test interactive AcroForm inputs, checkboxes, dropdowns, and Digital Signatures/Stamps!
 */
export async function generateSampleFillableFormPdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('MR1 Official Registration & Approval Form (AcroForm)');
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const W = 595.28;
  const H = 841.89;
  const page = pdfDoc.addPage([W, H]);
  const form = pdfDoc.getForm();

  // Header Banner
  page.drawRectangle({ x: 36, y: H - 108, width: W - 72, height: 72, color: rgb(0.08, 0.1, 0.16) });
  page.drawText('MR1 STUDIO — OFFICIAL INTERACTIVE ACROFORM', {
    x: 52,
    y: H - 68,
    size: 16,
    font: fontBold,
    color: rgb(0.98, 0.98, 1),
  });
  page.drawText('Fill fields directly on screen (Arabic or English), apply Official Stamp & Signature, then Export!', {
    x: 52,
    y: H - 88,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.7, 0.76, 0.86),
  });

  const drawFieldLabel = (label: string, x: number, y: number) => {
    page.drawText(label, {
      x,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.16, 0.2, 0.28),
    });
  };

  // Row 1: Full Name & ID / Reference Number
  drawFieldLabel('1. Applicant / Engineer Full Name:', 44, H - 142);
  const nameField = form.createTextField('applicant_full_name');
  nameField.setText('');
  nameField.addToPage(page, {
    x: 44,
    y: H - 176,
    width: 280,
    height: 26,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.75, 0.82),
  });

  drawFieldLabel('2. Reference / Student ID:', 344, H - 142);
  const idField = form.createTextField('reference_id');
  idField.setText('MR1-2026-001');
  idField.addToPage(page, {
    x: 344,
    y: H - 176,
    width: 207,
    height: 26,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.75, 0.82),
  });

  // Row 2: Department Dropdown & Email
  drawFieldLabel('3. Department / Specialization:', 44, H - 208);
  const deptDropdown = form.createDropdown('department');
  deptDropdown.addOptions([
    'Software & Systems Engineering',
    'Architecture & Civil Design',
    'Medical & Academic Research',
    'Legal & Executive Management',
  ]);
  deptDropdown.select('Software & Systems Engineering');
  deptDropdown.addToPage(page, {
    x: 44,
    y: H - 242,
    width: 280,
    height: 26,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.75, 0.82),
  });

  drawFieldLabel('4. Official Email Address:', 344, H - 208);
  const emailField = form.createTextField('official_email');
  emailField.addToPage(page, {
    x: 344,
    y: H - 242,
    width: 207,
    height: 26,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.75, 0.82),
  });

  // Row 3: Multiline Project / Study Scope
  drawFieldLabel('5. Project Summary / Academic Notes (Supports Arabic & English):', 44, H - 276);
  const notesField = form.createTextField('project_summary');
  notesField.enableMultiline();
  notesField.addToPage(page, {
    x: 44,
    y: H - 378,
    width: W - 88,
    height: 92,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.75, 0.82),
  });

  // Row 4: Checkboxes
  drawFieldLabel('6. Verification & Compliance Checklists:', 44, H - 408);

  const cb1 = form.createCheckBox('verified_documents');
  cb1.check();
  cb1.addToPage(page, { x: 44, y: H - 438, width: 16, height: 16, borderWidth: 1 });
  page.drawText('All attached engineering/study documents have been reviewed.', {
    x: 68,
    y: H - 434,
    size: 10,
    font: fontRegular,
    color: rgb(0.2, 0.24, 0.3),
  });

  const cb2 = form.createCheckBox('urgent_priority');
  cb2.addToPage(page, { x: 44, y: H - 466, width: 16, height: 16, borderWidth: 1 });
  page.drawText('Request priority review and cloud archive synchronization.', {
    x: 68,
    y: H - 462,
    size: 10,
    font: fontRegular,
    color: rgb(0.2, 0.24, 0.3),
  });

  const cb3 = form.createCheckBox('terms_accepted');
  cb3.check();
  cb3.addToPage(page, { x: 44, y: H - 494, width: 16, height: 16, borderWidth: 1 });
  page.drawText('I confirm the accuracy of the submitted form fields.', {
    x: 68,
    y: H - 490,
    size: 10,
    font: fontRegular,
    color: rgb(0.2, 0.24, 0.3),
  });

  // Row 5: Signature & Official Stamp Boxes
  page.drawRectangle({
    x: 44,
    y: 120,
    width: 242,
    height: 155,
    color: rgb(0.98, 0.99, 1),
    borderColor: rgb(0.76, 0.8, 0.88),
    borderWidth: 1,
  });
  page.drawText('APPLICANT DIGITAL SIGNATURE', {
    x: 58,
    y: 254,
    size: 9.5,
    font: fontBold,
    color: rgb(0.3, 0.35, 0.45),
  });
  page.drawText('(Use "Signatures & Stamps" tool to sign here)', {
    x: 58,
    y: 134,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.5, 0.55, 0.65),
  });

  page.drawRectangle({
    x: 309,
    y: 120,
    width: 242,
    height: 155,
    color: rgb(0.98, 0.99, 1),
    borderColor: rgb(0.76, 0.8, 0.88),
    borderWidth: 1,
  });
  page.drawText('OFFICIAL APPROVAL STAMP', {
    x: 323,
    y: 254,
    size: 9.5,
    font: fontBold,
    color: rgb(0.3, 0.35, 0.45),
  });
  page.drawText('(Place Approved / Reviewed Stamp here)', {
    x: 323,
    y: 134,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.5, 0.55, 0.65),
  });

  return pdfDoc.save();
}
