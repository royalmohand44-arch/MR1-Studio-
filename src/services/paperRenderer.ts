import { PDFPage, rgb } from 'pdf-lib';
import { NotebookPaperStyle } from '../types/studio';

function hexToRgbNormalized(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 1, g: 1, b: 1 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function isDarkColor(hex: string): boolean {
  const { r, g, b } = hexToRgbNormalized(hex);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 0.45;
}

/**
 * Renders notebook paper background & ruling lines onto a 2D canvas.
 * `width` and `height` are in PDF points (72 DPI), scaled by `scale`.
 */
export function drawPaperBackgroundCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  style: NotebookPaperStyle,
  paperColor: string,
  fillBackground: boolean
): void {
  ctx.save();
  ctx.scale(scale, scale);

  if (fillBackground) {
    ctx.fillStyle = paperColor || '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  if (style === 'none' || style === 'blank') {
    ctx.restore();
    return;
  }

  const dark = isDarkColor(paperColor || '#ffffff');
  const lineColor = dark ? 'rgba(148, 163, 184, 0.20)' : 'rgba(59, 130, 246, 0.20)';
  const majorLineColor = dark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(59, 130, 246, 0.34)';
  const marginColor = dark ? 'rgba(248, 113, 113, 0.35)' : 'rgba(239, 68, 68, 0.32)';
  const dotColor = dark ? 'rgba(148, 163, 184, 0.38)' : 'rgba(100, 116, 139, 0.36)';

  if (style === 'ruled' || style === 'wide-ruled') {
    const spacing = style === 'wide-ruled' ? 30 : 22;
    const topMargin = 64;
    const bottomMargin = 36;

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let y = topMargin; y <= height - bottomMargin; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Vertical margin line
    ctx.strokeStyle = marginColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(62, 0);
    ctx.lineTo(62, height);
    ctx.stroke();
  } else if (style === 'grid') {
    const step = 18;
    ctx.lineWidth = 0.6;
    for (let x = step; x < width; x += step) {
      const isMajor = Math.round(x / step) % 5 === 0;
      ctx.strokeStyle = isMajor ? majorLineColor : lineColor;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      const isMajor = Math.round(y / step) % 5 === 0;
      ctx.strokeStyle = isMajor ? majorLineColor : lineColor;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (style === 'dotted') {
    const step = 18;
    const margin = 24;
    ctx.fillStyle = dotColor;
    for (let y = margin; y <= height - margin; y += step) {
      for (let x = margin; x <= width - margin; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === 'cornell') {
    const headerY = 72;
    const summaryY = height - 125;
    const cueX = Math.min(168, width * 0.28);
    const spacing = 22;

    // Ruled note lines in main notes section
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let y = headerY + spacing; y < summaryY - 8; y += spacing) {
      ctx.moveTo(cueX, y);
      ctx.lineTo(width - 24, y);
    }
    ctx.stroke();

    // Structural dividers
    ctx.strokeStyle = majorLineColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    // Header divider
    ctx.moveTo(24, headerY);
    ctx.lineTo(width - 24, headerY);
    // Summary divider
    ctx.moveTo(24, summaryY);
    ctx.lineTo(width - 24, summaryY);
    // Cue column vertical divider
    ctx.moveTo(cueX, headerY);
    ctx.lineTo(cueX, summaryY);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws crisp vector paper background directly onto a pdf-lib PDFPage for lossless blank/notebook page export!
 */
export function drawPaperBackgroundPdfLib(
  pdfPage: PDFPage,
  width: number,
  height: number,
  style: NotebookPaperStyle,
  paperColor: string,
  fillBackground: boolean
): void {
  const bg = hexToRgbNormalized(paperColor || '#ffffff');
  if (fillBackground) {
    pdfPage.drawRectangle({
      x: 0,
      y: 0,
      width,
      height,
      color: rgb(bg.r, bg.g, bg.b),
    });
  }

  if (style === 'none' || style === 'blank') return;

  const dark = isDarkColor(paperColor || '#ffffff');
  const lineCol = dark ? rgb(0.58, 0.64, 0.72) : rgb(0.23, 0.51, 0.96);
  const marginCol = dark ? rgb(0.97, 0.44, 0.44) : rgb(0.93, 0.27, 0.27);
  const dotCol = dark ? rgb(0.58, 0.64, 0.72) : rgb(0.39, 0.45, 0.55);

  if (style === 'ruled' || style === 'wide-ruled') {
    const spacing = style === 'wide-ruled' ? 30 : 22;
    const topMargin = 64;
    const bottomMargin = 36;
    for (let yTop = topMargin; yTop <= height - bottomMargin; yTop += spacing) {
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: 0, y: pdfY },
        end: { x: width, y: pdfY },
        thickness: 0.65,
        color: lineCol,
        opacity: 0.24,
      });
    }
    pdfPage.drawLine({
      start: { x: 62, y: 0 },
      end: { x: 62, y: height },
      thickness: 0.85,
      color: marginCol,
      opacity: 0.34,
    });
  } else if (style === 'grid') {
    const step = 18;
    for (let x = step; x < width; x += step) {
      const isMajor = Math.round(x / step) % 5 === 0;
      pdfPage.drawLine({
        start: { x, y: 0 },
        end: { x, y: height },
        thickness: isMajor ? 0.7 : 0.5,
        color: lineCol,
        opacity: isMajor ? 0.34 : 0.18,
      });
    }
    for (let yTop = step; yTop < height; yTop += step) {
      const isMajor = Math.round(yTop / step) % 5 === 0;
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: 0, y: pdfY },
        end: { x: width, y: pdfY },
        thickness: isMajor ? 0.7 : 0.5,
        color: lineCol,
        opacity: isMajor ? 0.34 : 0.18,
      });
    }
  } else if (style === 'dotted') {
    const step = 18;
    const margin = 24;
    for (let yTop = margin; yTop <= height - margin; yTop += step) {
      const pdfY = height - yTop;
      for (let x = margin; x <= width - margin; x += step) {
        pdfPage.drawCircle({
          x,
          y: pdfY,
          size: 0.95,
          color: dotCol,
          opacity: 0.38,
        });
      }
    }
  } else if (style === 'cornell') {
    const headerY = 72;
    const summaryY = height - 125;
    const cueX = Math.min(168, width * 0.28);
    const spacing = 22;

    for (let yTop = headerY + spacing; yTop < summaryY - 8; yTop += spacing) {
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: cueX, y: pdfY },
        end: { x: width - 24, y: pdfY },
        thickness: 0.65,
        color: lineCol,
        opacity: 0.22,
      });
    }

    pdfPage.drawLine({
      start: { x: 24, y: height - headerY },
      end: { x: width - 24, y: height - headerY },
      thickness: 1.2,
      color: lineCol,
      opacity: 0.42,
    });
    pdfPage.drawLine({
      start: { x: 24, y: height - summaryY },
      end: { x: width - 24, y: height - summaryY },
      thickness: 1.2,
      color: lineCol,
      opacity: 0.42,
    });
    pdfPage.drawLine({
      start: { x: cueX, y: height - summaryY },
      end: { x: cueX, y: height - headerY },
      thickness: 1.2,
      color: lineCol,
      opacity: 0.42,
    });
  }
}
