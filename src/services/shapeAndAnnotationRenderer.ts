import {
  AnnotationItem,
  ImageAnnotation,
  MathAnnotation,
  MeasurementUnit,
  Point2D,
  ShapeAnnotation,
  StickyNoteAnnotation,
  TextAnnotation,
  TextMarkupAnnotation,
} from '../types/studio';
import { distancePointToSegment, hitTestStroke, renderStrokeOnCanvas } from './inkEngine';

const imageElementCache = new Map<string, HTMLImageElement>();

export function preloadAnnotationImage(dataUrl: string): Promise<HTMLImageElement> {
  const cached = imageElementCache.get(dataUrl);
  if (cached && cached.complete) return Promise.resolve(cached);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      imageElementCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

export function formatMeasurementDistance(
  ptDistance: number,
  unit: MeasurementUnit = 'mm',
  scale = 1
): string {
  // 1 PDF point = 1/72 inch = 0.352777778 mm
  const scaledPt = ptDistance * (scale || 1);
  switch (unit) {
    case 'mm':
      return `${(scaledPt * 0.3527778).toFixed(1)} mm`;
    case 'cm':
      return `${(scaledPt * 0.03527778).toFixed(2)} cm`;
    case 'in':
      return `${(scaledPt / 72).toFixed(2)} in`;
    case 'pt':
    default:
      return `${scaledPt.toFixed(1)} pt`;
  }
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  headLength: number
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLength * Math.cos(angle - Math.PI / 6.5),
    toY - headLength * Math.sin(angle - Math.PI / 6.5)
  );
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLength * Math.cos(angle + Math.PI / 6.5),
    toY - headLength * Math.sin(angle + Math.PI / 6.5)
  );
  ctx.stroke();
}

export function renderShapeOnCanvas(
  ctx: CanvasRenderingContext2D,
  shape: ShapeAnnotation
): void {
  ctx.save();
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  if (shape.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((shape.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (shape.dashed) {
    ctx.setLineDash([Math.max(4, shape.strokeWidth * 2.5), Math.max(3, shape.strokeWidth * 1.8)]);
  }

  const applyFillAndStroke = () => {
    if (shape.fillOpacity > 0 && shape.fillColor !== 'transparent') {
      ctx.save();
      ctx.globalAlpha = shape.opacity * shape.fillOpacity;
      ctx.fillStyle = shape.fillColor;
      ctx.fill();
      ctx.restore();
    }
    if (shape.strokeWidth > 0) {
      ctx.save();
      ctx.globalAlpha = shape.opacity;
      ctx.strokeStyle = shape.strokeColor;
      ctx.lineWidth = shape.strokeWidth;
      ctx.stroke();
      ctx.restore();
    }
  };

  const { x, y, width, height, shapeVariant } = shape;

  if (
    shapeVariant === 'line' ||
    shapeVariant === 'arrow' ||
    shapeVariant === 'measurement'
  ) {
    const p0 = shape.points?.[0] ?? { x, y };
    const p1 = shape.points?.[1] ?? { x: x + width, y: y + height };

    ctx.globalAlpha = shape.opacity;
    ctx.strokeStyle = shape.strokeColor;
    ctx.lineWidth = shape.strokeWidth;

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    ctx.setLineDash([]);
    const headLen = Math.max(8, shape.strokeWidth * 3.6);

    if (shapeVariant === 'arrow') {
      drawArrowhead(ctx, p0.x, p0.y, p1.x, p1.y, headLen);
      if (shape.doubleArrow) {
        drawArrowhead(ctx, p1.x, p1.y, p0.x, p0.y, headLen);
      }
    } else if (shapeVariant === 'measurement') {
      // Architectural dimension callout: end ticks + double arrows + pill badge
      drawArrowhead(ctx, p0.x, p0.y, p1.x, p1.y, Math.max(7, shape.strokeWidth * 3));
      drawArrowhead(ctx, p1.x, p1.y, p0.x, p0.y, Math.max(7, shape.strokeWidth * 3));

      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist = Math.hypot(dx, dy);
      const nx = dist > 0.001 ? -dy / dist : 0;
      const ny = dist > 0.001 ? dx / dist : 1;
      const tickHalf = Math.max(6, shape.strokeWidth * 2.8);

      ctx.beginPath();
      ctx.moveTo(p0.x - nx * tickHalf, p0.y - ny * tickHalf);
      ctx.lineTo(p0.x + nx * tickHalf, p0.y + ny * tickHalf);
      ctx.moveTo(p1.x - nx * tickHalf, p1.y - ny * tickHalf);
      ctx.lineTo(p1.x + nx * tickHalf, p1.y + ny * tickHalf);
      ctx.stroke();

      const label = formatMeasurementDistance(
        dist,
        shape.measurementUnit || 'mm',
        shape.measurementScale || 1
      );
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      let textAngle = Math.atan2(dy, dx);
      if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) {
        textAngle += Math.PI;
      }

      ctx.save();
      ctx.translate(midX, midY);
      ctx.rotate(textAngle);
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      const metrics = ctx.measureText(label);
      const padX = 6;
      const pillW = metrics.width + padX * 2;
      const pillH = 17;

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-pillW / 2, -pillH / 2 - 10, pillW, pillH, 4);
      ctx.fill();

      ctx.strokeStyle = shape.strokeColor;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -10);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (shapeVariant === 'rectangle') {
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    applyFillAndStroke();
  } else if (shapeVariant === 'rounded-rectangle') {
    const r = Math.min(shape.cornerRadius || 12, width / 2, height / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    applyFillAndStroke();
  } else if (shapeVariant === 'circle' || shapeVariant === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + height / 2, Math.max(1, width / 2), Math.max(1, height / 2), 0, 0, Math.PI * 2);
    applyFillAndStroke();
  } else if (shapeVariant === 'triangle') {
    ctx.beginPath();
    if (shape.points && shape.points.length === 3) {
      ctx.moveTo(shape.points[0].x, shape.points[0].y);
      ctx.lineTo(shape.points[1].x, shape.points[1].y);
      ctx.lineTo(shape.points[2].x, shape.points[2].y);
    } else {
      ctx.moveTo(x + width / 2, y);
      ctx.lineTo(x + width, y + height);
      ctx.lineTo(x, y + height);
    }
    ctx.closePath();
    applyFillAndStroke();
  } else if (shapeVariant === 'polygon') {
    const sides = Math.max(3, Math.min(12, shape.polygonSides || 5));
    const rx = width / 2;
    const ry = height / 2;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const theta = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
      const px = cx + rx * Math.cos(theta);
      const py = cy + ry * Math.sin(theta);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    applyFillAndStroke();
  } else if (shapeVariant === 'freeform') {
    const pts = shape.points ?? [];
    if (pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      applyFillAndStroke();
    }
  }

  ctx.restore();
}

export function renderTextMarkupOnCanvas(
  ctx: CanvasRenderingContext2D,
  markup: TextMarkupAnnotation
): void {
  ctx.save();
  for (const r of markup.rects) {
    if (markup.markupVariant === 'highlight') {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = markup.opacity;
      ctx.fillStyle = markup.color;
      ctx.fillRect(r.x, r.y, r.width, r.height);
      ctx.restore();
    } else if (markup.markupVariant === 'underline') {
      ctx.globalAlpha = markup.opacity;
      ctx.strokeStyle = markup.color;
      ctx.lineWidth = Math.max(1.5, r.height * 0.09);
      ctx.beginPath();
      ctx.moveTo(r.x, r.y + r.height - 1);
      ctx.lineTo(r.x + r.width, r.y + r.height - 1);
      ctx.stroke();
    } else if (markup.markupVariant === 'strikethrough') {
      ctx.globalAlpha = markup.opacity;
      ctx.strokeStyle = markup.color;
      ctx.lineWidth = Math.max(1.5, r.height * 0.09);
      const midY = r.y + r.height * 0.54;
      ctx.beginPath();
      ctx.moveTo(r.x, midY);
      ctx.lineTo(r.x + r.width, midY);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let currentLine = words[0] ?? '';
    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }
  return lines;
}

function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

export function renderTextAnnotationOnCanvas(
  ctx: CanvasRenderingContext2D,
  item: TextAnnotation
): void {
  ctx.save();
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  if (item.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  ctx.globalAlpha = item.opacity;

  // Background fill (note: PDF text patches use opaque white/paper mask to cover underlying PDF glyphs)
  if (item.backgroundOpacity > 0 && item.backgroundColor !== 'transparent') {
    ctx.save();
    ctx.globalAlpha = item.opacity * item.backgroundOpacity;
    ctx.fillStyle = item.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(item.x, item.y, item.width, item.height, item.borderRadius || 0);
    ctx.fill();
    ctx.restore();
  }

  if (item.borderWidth > 0 && item.borderColor !== 'transparent') {
    ctx.save();
    ctx.strokeStyle = item.borderColor;
    ctx.lineWidth = item.borderWidth;
    ctx.beginPath();
    ctx.roundRect(item.x, item.y, item.width, item.height, item.borderRadius || 0);
    ctx.stroke();
    ctx.restore();
  }

  const pad = item.isPdfTextPatch ? 1.5 : 6;
  const fontStr = `${item.fontStyle === 'italic' ? 'italic ' : ''}${item.fontWeight} ${item.fontSize}px ${item.fontFamily}`;
  ctx.font = fontStr;
  ctx.fillStyle = item.color;
  ctx.textBaseline = 'top';

  const isRtl =
    item.direction === 'rtl' || (item.direction === 'auto' && containsArabic(item.text));
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  const effectiveAlign =
    item.textAlign === 'center'
      ? 'center'
      : item.textAlign === 'right'
      ? 'right'
      : isRtl
      ? 'right'
      : 'left';
  ctx.textAlign = effectiveAlign;

  const availW = Math.max(16, item.width - pad * 2);
  const lines = wrapTextLines(ctx, item.text, availW);
  const lineHeight = item.fontSize * 1.28;

  lines.forEach((line, idx) => {
    const lineY = item.y + pad + idx * lineHeight;
    let lineX = item.x + pad;
    if (effectiveAlign === 'center') lineX = item.x + item.width / 2;
    else if (effectiveAlign === 'right') lineX = item.x + item.width - pad;

    ctx.fillText(line, lineX, lineY);

    if (item.textDecoration !== 'none' && line.trim()) {
      const m = ctx.measureText(line);
      let startX = lineX;
      if (effectiveAlign === 'center') startX = lineX - m.width / 2;
      else if (effectiveAlign === 'right') startX = lineX - m.width;

      const decY =
        item.textDecoration === 'underline'
          ? lineY + item.fontSize * 1.08
          : lineY + item.fontSize * 0.56;
      ctx.beginPath();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(1, item.fontSize * 0.075);
      ctx.moveTo(startX, decY);
      ctx.lineTo(startX + m.width, decY);
      ctx.stroke();
    }
  });

  ctx.restore();
}

const LATEX_SYMBOL_MAP: Record<string, string> = {
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\Delta': 'Δ',
  '\\epsilon': 'ε',
  '\\theta': 'θ',
  '\\Theta': 'Θ',
  '\\lambda': 'λ',
  '\\Lambda': 'Λ',
  '\\mu': 'μ',
  '\\pi': 'π',
  '\\Pi': '∏',
  '\\sigma': 'σ',
  '\\Sigma': '∑',
  '\\phi': 'φ',
  '\\Phi': 'Φ',
  '\\omega': 'ω',
  '\\Omega': 'Ω',
  '\\infty': '∞',
  '\\int': '∫',
  '\\iint': '∬',
  '\\oint': '∮',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\pm': '±',
  '\\mp': '∓',
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\leq': '≤',
  '\\le': '≤',
  '\\geq': '≥',
  '\\ge': '≥',
  '\\neq': '≠',
  '\\ne': '≠',
  '\\approx': '≈',
  '\\equiv': '≡',
  '\\rightarrow': '→',
  '\\to': '→',
  '\\Rightarrow': '⇒',
  '\\leftrightarrow': '↔',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\mathbb{R}': 'ℝ',
  '\\mathbb{N}': 'ℕ',
  '\\mathbb{Z}': 'ℤ',
  '\\mathbb{C}': 'ℂ',
};

function formatLatexForCanvasExport(latex: string): { top?: string; bottom?: string; plain: string } {
  let s = latex.trim();

  // Check if top-level \frac{num}{den}
  const fracMatch = s.match(/^\\frac\{([^{}]+)\}\{([^{}]+)\}(.*)$/);
  const replaceSymbols = (input: string): string => {
    let out = input;
    out = out.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    for (const [cmd, sym] of Object.entries(LATEX_SYMBOL_MAP)) {
      out = out.split(cmd).join(sym);
    }
    const supMap: Record<string, string> = {
      '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
      '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
      '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'i': 'ⁱ', 'x': 'ˣ',
    };
    const subMap: Record<string, string> = {
      '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
      '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
      'i': 'ᵢ', 'j': 'ⱼ', 'n': 'ₙ', 'x': 'ₓ', 'a': 'ₐ',
    };
    out = out.replace(/\^\{([^{}]+)\}/g, (_, exp: string) =>
      exp.split('').map((c) => supMap[c] ?? `^${c}`).join('')
    );
    out = out.replace(/\^([0-9nix+-])/g, (_, c: string) => supMap[c] ?? `^${c}`);
    out = out.replace(/_\{([^{}]+)\}/g, (_, sub: string) =>
      sub.split('').map((c) => subMap[c] ?? `_${c}`).join('')
    );
    out = out.replace(/_([0-9ijnxa])/g, (_, c: string) => subMap[c] ?? `_${c}`);
    out = out.replace(/\\left|\\right|\\,|\\;|\\quad/g, ' ');
    out = out.replace(/[{}]/g, '');
    return out.trim();
  };

  if (fracMatch) {
    return {
      top: replaceSymbols(fracMatch[1]),
      bottom: replaceSymbols(fracMatch[2]),
      plain: replaceSymbols(fracMatch[3] || ''),
    };
  }

  return { plain: replaceSymbols(s) };
}

/**
 * Self-contained taint-free Canvas 2D mathematical renderer used for PDF Export & Thumbnails.
 * (Live workspace renders full interactive KaTeX DOM!)
 */
export function renderMathAnnotationOnCanvas(
  ctx: CanvasRenderingContext2D,
  math: MathAnnotation
): void {
  ctx.save();
  const cx = math.x + math.width / 2;
  const cy = math.y + math.height / 2;
  if (math.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((math.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  if (math.backgroundOpacity > 0 && math.backgroundColor !== 'transparent') {
    ctx.save();
    ctx.globalAlpha = math.opacity * math.backgroundOpacity;
    ctx.fillStyle = math.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(math.x, math.y, math.width, math.height, 6);
    ctx.fill();
    ctx.restore();
  }

  ctx.globalAlpha = math.opacity;
  ctx.fillStyle = math.color;
  ctx.strokeStyle = math.color;
  const parsed = formatLatexForCanvasExport(math.latex);

  if (parsed.top && parsed.bottom) {
    const subSize = Math.max(10, math.fontSize * 0.78);
    ctx.font = `italic ${subSize}px "Merriweather", "Times New Roman", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const topW = ctx.measureText(parsed.top).width;
    const botW = ctx.measureText(parsed.bottom).width;
    const barW = Math.max(topW, botW) + 10;
    const fracX = parsed.plain ? math.x + barW / 2 + 10 : cx;

    ctx.fillText(parsed.top, fracX, cy - subSize * 0.68);
    ctx.lineWidth = Math.max(1, math.fontSize * 0.065);
    ctx.beginPath();
    ctx.moveTo(fracX - barW / 2, cy);
    ctx.lineTo(fracX + barW / 2, cy);
    ctx.stroke();
    ctx.fillText(parsed.bottom, fracX, cy + subSize * 0.72);

    if (parsed.plain) {
      ctx.font = `italic ${math.fontSize}px "Merriweather", "Times New Roman", Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.fillText(parsed.plain, fracX + barW / 2 + 6, cy);
    }
  } else {
    ctx.font = `italic ${math.fontSize}px "Merriweather", "Times New Roman", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(parsed.plain, cx, cy, Math.max(24, math.width - 10));
  }

  ctx.restore();
}

export function renderImageAnnotationOnCanvas(
  ctx: CanvasRenderingContext2D,
  item: ImageAnnotation
): void {
  const img = imageElementCache.get(item.dataUrl);
  if (!img || !img.complete) {
    preloadAnnotationImage(item.dataUrl).catch(() => {});
    return;
  }
  ctx.save();
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  if (item.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  ctx.globalAlpha = item.opacity;
  ctx.drawImage(img, item.x, item.y, item.width, item.height);
  ctx.restore();
}

export function renderStickyNoteOnCanvas(
  ctx: CanvasRenderingContext2D,
  note: StickyNoteAnnotation,
  includeExpandedCard = false
): void {
  ctx.save();
  ctx.globalAlpha = note.opacity;

  // Compact icon pin
  const pinSize = 26;
  ctx.fillStyle = note.noteColor || '#facc15';
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.roundRect(note.x, note.y, pinSize, pinSize, [7, 7, 7, 2]);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Lines inside pin icon
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(note.x + 6, note.y + 9);
  ctx.lineTo(note.x + 20, note.y + 9);
  ctx.moveTo(note.x + 6, note.y + 14);
  ctx.lineTo(note.x + 18, note.y + 14);
  ctx.moveTo(note.x + 6, note.y + 19);
  ctx.lineTo(note.x + 14, note.y + 19);
  ctx.stroke();

  if (includeExpandedCard && (note.title || note.content)) {
    const cardX = note.x + pinSize + 6;
    const cardY = note.y;
    const cardW = 175;
    const cardH = 88;
    ctx.fillStyle = note.noteColor || '#fef08a';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 9.5px "Inter", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText((note.title || 'Note').slice(0, 28), cardX + 8, cardY + 7, cardW - 16);

    ctx.font = '9px "Inter", sans-serif';
    const lines = wrapTextLines(ctx, note.content, cardW - 16).slice(0, 4);
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, cardX + 8, cardY + 23 + idx * 13);
    });
  }

  ctx.restore();
}

/**
 * Renders an array of AnnotationItems sorted by zIndex onto a 2D Canvas.
 * `includeDomItems`: when true (for PDF export & thumbnails), also renders Text, Math, and StickyNotes onto canvas!
 * On the live interactive page, Text, Math, and StickyNotes are rendered as crisp interactive DOM overlays while
 * Strokes, Shapes, Markups, and Images render on the hardware-accelerated canvas!
 */
export function renderAnnotationsLayer(
  ctx: CanvasRenderingContext2D,
  annotations: AnnotationItem[],
  scale: number,
  includeDomItems: boolean
): void {
  ctx.save();
  ctx.scale(scale, scale);

  const sorted = [...annotations].sort((a, b) => a.zIndex - b.zIndex);

  for (const item of sorted) {
    if (item.type === 'stroke') {
      renderStrokeOnCanvas(ctx, item);
    } else if (item.type === 'shape') {
      renderShapeOnCanvas(ctx, item);
    } else if (item.type === 'textMarkup') {
      renderTextMarkupOnCanvas(ctx, item);
    } else if (item.type === 'image') {
      renderImageAnnotationOnCanvas(ctx, item);
    } else if (includeDomItems) {
      if (item.type === 'text') {
        renderTextAnnotationOnCanvas(ctx, item);
      } else if (item.type === 'math') {
        renderMathAnnotationOnCanvas(ctx, item);
      } else if (item.type === 'stickyNote') {
        renderStickyNoteOnCanvas(ctx, item, true);
      }
    }
  }

  ctx.restore();
}

export function hitTestAnnotation(
  item: AnnotationItem,
  px: number,
  py: number,
  tolerance = 7
): boolean {
  // Inverse-rotate test point around item center if rotated
  let tx = px;
  let ty = py;
  if (item.rotation) {
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    const rad = (-item.rotation * Math.PI) / 180;
    const dx = px - cx;
    const dy = py - cy;
    tx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
    ty = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
  }

  if (item.type === 'stroke') {
    return hitTestStroke(item, tx, ty, tolerance);
  }

  if (
    item.type === 'shape' &&
    (item.shapeVariant === 'line' ||
      item.shapeVariant === 'arrow' ||
      item.shapeVariant === 'measurement')
  ) {
    const p0 = item.points?.[0] ?? { x: item.x, y: item.y };
    const p1 = item.points?.[1] ?? { x: item.x + item.width, y: item.y + item.height };
    return (
      distancePointToSegment(tx, ty, p0.x, p0.y, p1.x, p1.y) <=
      Math.max(tolerance, item.strokeWidth + 4)
    );
  }

  if (item.type === 'stickyNote') {
    return (
      tx >= item.x - 4 &&
      tx <= item.x + 32 &&
      ty >= item.y - 4 &&
      ty <= item.y + 32
    );
  }

  return (
    tx >= item.x - tolerance &&
    tx <= item.x + item.width + tolerance &&
    ty >= item.y - tolerance &&
    ty <= item.y + item.height + tolerance
  );
}

/**
 * Translates an AnnotationItem (including internal stroke/shape/markup coordinates!) by (dx, dy).
 */
export function translateAnnotation(item: AnnotationItem, dx: number, dy: number): AnnotationItem {
  const now = Date.now();
  if (item.type === 'stroke') {
    return {
      ...item,
      x: item.x + dx,
      y: item.y + dy,
      points: item.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
      updatedAt: now,
    };
  }
  if (item.type === 'shape' && item.points) {
    return {
      ...item,
      x: item.x + dx,
      y: item.y + dy,
      points: item.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      updatedAt: now,
    };
  }
  if (item.type === 'textMarkup') {
    return {
      ...item,
      x: item.x + dx,
      y: item.y + dy,
      rects: item.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })),
      updatedAt: now,
    };
  }
  return {
    ...item,
    x: item.x + dx,
    y: item.y + dy,
    updatedAt: now,
  };
}

/**
 * Scales an AnnotationItem into a new bounding box (newX, newY, newW, newH).
 */
export function resizeAnnotationToBox(
  item: AnnotationItem,
  newX: number,
  newY: number,
  newW: number,
  newH: number
): AnnotationItem {
  const safeW = Math.max(8, newW);
  const safeH = Math.max(8, newH);
  const oldW = Math.max(1, item.width);
  const oldH = Math.max(1, item.height);
  const sx = safeW / oldW;
  const sy = safeH / oldH;
  const now = Date.now();

  if (item.type === 'stroke') {
    return {
      ...item,
      x: newX,
      y: newY,
      width: safeW,
      height: safeH,
      points: item.points.map((p) => ({
        ...p,
        x: newX + (p.x - item.x) * sx,
        y: newY + (p.y - item.y) * sy,
      })),
      updatedAt: now,
    };
  }

  if (item.type === 'shape' && item.points) {
    const mappedPoints: Point2D[] = item.points.map((p) => ({
      x: newX + (p.x - item.x) * sx,
      y: newY + (p.y - item.y) * sy,
    }));
    return {
      ...item,
      x: newX,
      y: newY,
      width: safeW,
      height: safeH,
      points: mappedPoints,
      updatedAt: now,
    };
  }

  if (item.type === 'textMarkup') {
    return {
      ...item,
      x: newX,
      y: newY,
      width: safeW,
      height: safeH,
      rects: item.rects.map((r) => ({
        x: newX + (r.x - item.x) * sx,
        y: newY + (r.y - item.y) * sy,
        width: r.width * sx,
        height: r.height * sy,
      })),
      updatedAt: now,
    };
  }

  return {
    ...item,
    x: newX,
    y: newY,
    width: safeW,
    height: safeH,
    updatedAt: now,
  };
}

/**
 * Rotates all annotations on a page 90° CW or CCW when the user rotates the PDF page itself,
 * so every stroke, note, shape, and highlight stays pinned to the exact spot on the rotated page!
 */
export function rotatePageAnnotations90(
  items: AnnotationItem[],
  oldPageWidth: number,
  oldPageHeight: number,
  clockwise: boolean
): AnnotationItem[] {
  const transformPt = (x: number, y: number): Point2D =>
    clockwise
      ? { x: oldPageHeight - y, y: x }
      : { x: y, y: oldPageWidth - x };

  return items.map((item) => {
    const c1 = transformPt(item.x, item.y);
    const c2 = transformPt(item.x + item.width, item.y + item.height);
    const nx = Math.min(c1.x, c2.x);
    const ny = Math.min(c1.y, c2.y);
    const nw = Math.abs(c2.x - c1.x);
    const nh = Math.abs(c2.y - c1.y);

    if (item.type === 'stroke') {
      return {
        ...item,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
        points: item.points.map((p) => {
          const tp = transformPt(p.x, p.y);
          return { ...p, x: tp.x, y: tp.y };
        }),
      };
    }
    if (item.type === 'shape' && item.points) {
      return {
        ...item,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
        points: item.points.map((p) => transformPt(p.x, p.y)),
      };
    }
    if (item.type === 'textMarkup') {
      return {
        ...item,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
        rects: item.rects.map((r) => {
          const r1 = transformPt(r.x, r.y);
          const r2 = transformPt(r.x + r.width, r.y + r.height);
          return {
            x: Math.min(r1.x, r2.x),
            y: Math.min(r1.y, r2.y),
            width: Math.abs(r2.x - r1.x),
            height: Math.abs(r2.y - r1.y),
          };
        }),
      };
    }
    return {
      ...item,
      x: nx,
      y: ny,
      width: nw,
      height: nh,
      rotation: ((item.rotation + (clockwise ? 90 : 270)) % 360),
    };
  });
}
