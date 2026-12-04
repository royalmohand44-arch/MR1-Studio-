import { getStroke } from 'perfect-freehand';
import {
  AnnotationItem,
  InkBrushType,
  Point2D,
  Rect2D,
  ShapeAnnotation,
  StrokeAnnotation,
  StrokePoint,
} from '../types/studio';

const grainPatternCache = new Map<string, CanvasPattern | null>();

function getGraphitePattern(
  ctx: CanvasRenderingContext2D,
  color: string,
  density: number
): CanvasPattern | null {
  const key = `${color}:${density.toFixed(2)}`;
  if (grainPatternCache.has(key)) {
    return grainPatternCache.get(key) ?? null;
  }

  const size = 48;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  // Deterministic pseudo-random stipple so strokes don't shimmer when redrawing!
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  octx.fillStyle = color;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = rand();
      if (n < density) {
        octx.globalAlpha = 0.35 + rand() * 0.65;
        octx.fillRect(x, y, 1.15, 1.15);
      }
    }
  }

  const pattern = ctx.createPattern(off, 'repeat');
  grainPatternCache.set(key, pattern);
  return pattern;
}

function getSvgPathFromStroke(points: number[][], closed = true): Path2D {
  const path = new Path2D();
  if (points.length === 0) return path;

  if (points.length < 3) {
    path.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      path.lineTo(points[i][0], points[i][1]);
    }
    if (closed) path.closePath();
    return path;
  }

  const max = points.length - 1;
  path.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < max; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0[0] + p1[0]) / 2;
    const midY = (p0[1] + p1[1]) / 2;
    path.quadraticCurveTo(p0[0], p0[1], midX, midY);
  }
  if (closed) {
    path.closePath();
  }
  return path;
}

export function computeStrokeBounds(points: StrokePoint[], thickness: number): Rect2D {
  if (points.length === 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(4, thickness * 0.85);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(4, maxX - minX + pad * 2),
    height: Math.max(4, maxY - minY + pad * 2),
  };
}

/**
 * Renders a single StrokeAnnotation onto a 2D Canvas context (already scaled to page units).
 */
export function renderStrokeOnCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeAnnotation
): void {
  const { points, brush, color, thickness, opacity, rotation } = stroke;
  if (!points || points.length === 0) return;

  ctx.save();

  if (rotation) {
    const cx = stroke.x + stroke.width / 2;
    const cy = stroke.y + stroke.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  // Single-dot tap handling
  if (points.length === 1) {
    const p = points[0];
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, thickness / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const hasHardwarePressure = points.some((p) => p.pressure !== 0.5 && p.pressure > 0);
  const pfInput = points.map((p) => [p.x, p.y, p.pressure || 0.5]);

  if (
    brush === 'highlighter-freehand' ||
    brush === 'highlighter-straight'
  ) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (brush === 'highlighter-straight') {
      const first = points[0];
      const last = points[points.length - 1];
      ctx.moveTo(first.x, first.y);
      ctx.lineTo(last.x, last.y);
    } else {
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length - 1; i++) {
        const midX = (points[i].x + points[i + 1].x) / 2;
        const midY = (points[i].y + points[i + 1].y) / 2;
        ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === 'calligraphy-pen') {
    const angleRad = ((stroke.nibAngle ?? 35) * Math.PI) / 180;
    const dx = Math.cos(angleRad) * (thickness * 0.65);
    const dy = -Math.sin(angleRad) * (thickness * 0.65);

    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.6, thickness * 0.12);
    ctx.lineJoin = 'round';

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const pScale0 = 0.7 + (p0.pressure || 0.5) * 0.5;
      const pScale1 = 0.7 + (p1.pressure || 0.5) * 0.5;

      ctx.beginPath();
      ctx.moveTo(p0.x - dx * pScale0, p0.y - dy * pScale0);
      ctx.lineTo(p0.x + dx * pScale0, p0.y + dy * pScale0);
      ctx.lineTo(p1.x + dx * pScale1, p1.y + dy * pScale1);
      ctx.lineTo(p1.x - dx * pScale1, p1.y - dy * pScale1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (brush === 'neon-pen') {
    const outline = getStroke(pfInput, {
      size: thickness,
      thinning: 0.25,
      smoothing: 0.65,
      streamline: 0.55,
      simulatePressure: !hasHardwarePressure,
    });
    const path = getSvgPathFromStroke(outline);

    // Outer luminous bloom
    ctx.save();
    ctx.globalAlpha = opacity * 0.85;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(10, thickness * 2.4);
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.fill(path);
    ctx.restore();

    // Inner bright core
    const innerOutline = getStroke(pfInput, {
      size: Math.max(1.2, thickness * 0.42),
      thinning: 0.2,
      smoothing: 0.65,
      streamline: 0.55,
      simulatePressure: !hasHardwarePressure,
    });
    ctx.globalAlpha = Math.min(1, opacity * 1.1);
    ctx.fillStyle = '#ffffff';
    ctx.fill(getSvgPathFromStroke(innerOutline));
    ctx.restore();
    return;
  }

  if (brush === 'paintbrush') {
    // Multi-bristle artistic paintbrush
    const bristles = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;

    for (let b = 0; b < bristles; b++) {
      const offsetRatio = (b - (bristles - 1) / 2) / bristles;
      const offsetDist = offsetRatio * thickness * 0.72;
      ctx.globalAlpha = opacity * (b === 2 ? 0.85 : 0.48);
      ctx.lineWidth = Math.max(0.8, (thickness / bristles) * 1.65);

      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(points.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const ty = next.y - prev.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const px = points[i].x + nx * offsetDist;
        const py = points[i].y + ny * offsetDist;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (brush === 'colored-brush') {
    // Watercolor layered soft wash + pigment core
    const outer = getStroke(pfInput, {
      size: thickness * 1.35,
      thinning: 0.45,
      smoothing: 0.75,
      streamline: 0.6,
      simulatePressure: !hasHardwarePressure,
    });
    const inner = getStroke(pfInput, {
      size: thickness * 0.82,
      thinning: 0.45,
      smoothing: 0.75,
      streamline: 0.6,
      simulatePressure: !hasHardwarePressure,
    });
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity * 0.34;
    ctx.fill(getSvgPathFromStroke(outer));
    ctx.globalAlpha = opacity * 0.66;
    ctx.fill(getSvgPathFromStroke(inner));
    ctx.restore();
    return;
  }

  if (
    brush === 'realistic-pencil' ||
    brush === 'mechanical-pencil' ||
    brush === 'graphite-pencil'
  ) {
    const avgPressure =
      points.reduce((acc, p) => acc + (p.pressure || 0.5), 0) / points.length;
    const isMechanical = brush === 'mechanical-pencil';
    const isGraphite = brush === 'graphite-pencil';

    const outline = getStroke(pfInput, {
      size: isGraphite ? thickness * 1.45 : isMechanical ? Math.max(1, thickness * 0.75) : thickness,
      thinning: isMechanical ? 0.1 : isGraphite ? 0.6 : 0.38,
      smoothing: 0.52,
      streamline: 0.45,
      simulatePressure: !hasHardwarePressure,
    });

    const density = isMechanical ? 0.86 : isGraphite ? 0.48 + avgPressure * 0.35 : 0.66;
    const pattern = getGraphitePattern(ctx, color, density);

    ctx.globalAlpha = opacity * (isGraphite ? 0.55 + avgPressure * 0.4 : 0.88);
    ctx.fillStyle = pattern || color;
    ctx.fill(getSvgPathFromStroke(outline));
    ctx.restore();
    return;
  }

  // Standard precision pens: fineliner, ballpoint, fountain-pen, marker-pen, whiteboard-marker
  let thinning = 0.35;
  let smoothing = 0.62;
  let streamline = 0.52;
  let taperStart = 0;
  let taperEnd = 0;

  if (brush === 'fineliner') {
    thinning = 0.06;
    smoothing = 0.68;
    streamline = 0.58;
  } else if (brush === 'ballpoint') {
    thinning = 0.28;
    smoothing = 0.6;
  } else if (brush === 'fountain-pen') {
    thinning = 0.72;
    smoothing = 0.72;
    streamline = 0.58;
    taperStart = thickness * 0.8;
    taperEnd = thickness * 1.2;
  } else if (brush === 'marker-pen' || brush === 'whiteboard-marker') {
    thinning = 0.14;
    smoothing = 0.65;
  }

  const outline = getStroke(pfInput, {
    size: thickness,
    thinning,
    smoothing,
    streamline,
    simulatePressure: !hasHardwarePressure,
    start: taperStart ? { taper: taperStart, cap: true } : { cap: true },
    end: taperEnd ? { taper: taperEnd, cap: true } : { cap: true },
  });

  ctx.globalAlpha = opacity;
  ctx.fillStyle = color;
  ctx.fill(getSvgPathFromStroke(outline));
  ctx.restore();
}

/**
 * Splits a StrokeAnnotation wherever an eraser circle (cx, cy, radius) intersects its path.
 * Returns `null` if untouched, `[]` if completely erased, or 1+ split StrokeAnnotation fragments!
 */
export function splitStrokeByEraserCircle(
  stroke: StrokeAnnotation,
  cx: number,
  cy: number,
  radius: number
): StrokeAnnotation[] | null {
  if (stroke.locked) return null;

  // Quick bounding-box reject
  const effectiveR = radius + stroke.thickness * 0.5;
  if (
    cx + effectiveR < stroke.x ||
    cx - effectiveR > stroke.x + stroke.width ||
    cy + effectiveR < stroke.y ||
    cy - effectiveR > stroke.y + stroke.height
  ) {
    return null;
  }

  // Densify long segments slightly so erasing middle of a long straight stroke works cleanly
  const dense: StrokePoint[] = [];
  const stepMax = Math.max(3, radius * 0.45);
  for (let i = 0; i < stroke.points.length; i++) {
    const curr = stroke.points[i];
    dense.push(curr);
    if (i < stroke.points.length - 1) {
      const next = stroke.points[i + 1];
      const dist = Math.hypot(next.x - curr.x, next.y - curr.y);
      if (dist > stepMax) {
        const steps = Math.min(40, Math.ceil(dist / stepMax));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          dense.push({
            x: curr.x + (next.x - curr.x) * t,
            y: curr.y + (next.y - curr.y) * t,
            pressure: curr.pressure + (next.pressure - curr.pressure) * t,
          });
        }
      }
    }
  }

  let anyErased = false;
  const rSq = effectiveR * effectiveR;
  const chunks: StrokePoint[][] = [];
  let currentChunk: StrokePoint[] = [];

  for (const pt of dense) {
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    if (dx * dx + dy * dy <= rSq) {
      anyErased = true;
      if (currentChunk.length >= 2) {
        chunks.push(currentChunk);
      }
      currentChunk = [];
    } else {
      currentChunk.push(pt);
    }
  }
  if (currentChunk.length >= 2) {
    chunks.push(currentChunk);
  } else if (currentChunk.length === 1 && dense.length === 1 && !anyErased) {
    chunks.push(currentChunk);
  }

  if (!anyErased) return null;

  const now = Date.now();
  return chunks.map((pts, idx) => {
    const bounds = computeStrokeBounds(pts, stroke.thickness);
    return {
      ...stroke,
      id: idx === 0 ? stroke.id : `stroke-${crypto.randomUUID()}`,
      points: pts,
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      updatedAt: now,
    };
  });
}

export function distancePointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestStroke(
  stroke: StrokeAnnotation,
  px: number,
  py: number,
  tolerance = 6
): boolean {
  const hitR = Math.max(tolerance, stroke.thickness * 0.65);
  if (
    px + hitR < stroke.x ||
    px - hitR > stroke.x + stroke.width ||
    py + hitR < stroke.y ||
    py - hitR > stroke.y + stroke.height
  ) {
    return false;
  }

  if (stroke.points.length === 1) {
    return Math.hypot(px - stroke.points[0].x, py - stroke.points[0].y) <= hitR;
  }

  for (let i = 0; i < stroke.points.length - 1; i++) {
    const p0 = stroke.points[i];
    const p1 = stroke.points[i + 1];
    if (distancePointToSegment(px, py, p0.x, p0.y, p1.x, p1.y) <= hitR) {
      return true;
    }
  }
  return false;
}

export function pointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function annotationIntersectsLasso(item: AnnotationItem, lasso: Point2D[]): boolean {
  if (lasso.length < 3 || item.locked) return false;
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  if (pointInPolygon({ x: cx, y: cy }, lasso)) return true;

  if (item.type === 'stroke') {
    const step = Math.max(1, Math.floor(item.points.length / 12));
    for (let i = 0; i < item.points.length; i += step) {
      if (pointInPolygon(item.points[i], lasso)) return true;
    }
    return false;
  }

  const corners: Point2D[] = [
    { x: item.x, y: item.y },
    { x: item.x + item.width, y: item.y },
    { x: item.x + item.width, y: item.y + item.height },
    { x: item.x, y: item.y + item.height },
  ];
  return corners.some((c) => pointInPolygon(c, lasso));
}

/**
 * Ramer-Douglas-Peucker polyline simplification for Smart Shape Recognition
 */
function simplifyPolyline(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let index = 0;
  const start = pts[0];
  const end = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const d = distancePointToSegment(pts[i].x, pts[i].y, start.x, start.y, end.x, end.y);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPolyline(pts.slice(0, index + 1), epsilon);
    const right = simplifyPolyline(pts.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

/**
 * Smart Shape Recognition:
 * Converts a hand-drawn StrokePoint[] into a clean geometric ShapeAnnotation when recognizable!
 */
export function recognizeShapeFromStroke(
  points: StrokePoint[],
  strokeColor: string,
  strokeWidth: number,
  opacity: number,
  zIndex: number
): ShapeAnnotation | null {
  if (points.length < 6) return null;

  let pathLen = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  if (pathLen < 28) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const directDist = Math.hypot(last.x - first.x, last.y - first.y);
  const bboxW = Math.max(8, maxX - minX);
  const bboxH = Math.max(8, maxY - minY);
  const diag = Math.hypot(bboxW, bboxH);
  const now = Date.now();

  // 1. Check Straight Line: pathLen close to directDist & low perpendicular deviation
  if (directDist / pathLen > 0.93) {
    let maxDev = 0;
    for (const p of points) {
      const dev = distancePointToSegment(p.x, p.y, first.x, first.y, last.x, last.y);
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev < Math.max(8, directDist * 0.055)) {
      let x2 = last.x;
      let y2 = last.y;
      // Subtle snap to horizontal / vertical if within 4.5 degrees
      const angleDeg = (Math.atan2(y2 - first.y, x2 - first.x) * 180) / Math.PI;
      if (Math.abs(angleDeg) < 4.5 || Math.abs(Math.abs(angleDeg) - 180) < 4.5) {
        y2 = first.y;
      } else if (Math.abs(Math.abs(angleDeg) - 90) < 4.5) {
        x2 = first.x;
      }

      const lx = Math.min(first.x, x2);
      const ly = Math.min(first.y, y2);
      const lw = Math.max(4, Math.abs(x2 - first.x));
      const lh = Math.max(4, Math.abs(y2 - first.y));

      return {
        id: `shape-${crypto.randomUUID()}`,
        type: 'shape',
        shapeVariant: 'line',
        x: lx,
        y: ly,
        width: lw,
        height: lh,
        rotation: 0,
        opacity,
        locked: false,
        studyCategory: 'none',
        zIndex,
        createdAt: now,
        updatedAt: now,
        strokeColor,
        fillColor: '#3b82f6',
        fillOpacity: 0,
        strokeWidth,
        dashed: false,
        cornerRadius: 0,
        polygonSides: 5,
        points: [
          { x: first.x, y: first.y },
          { x: x2, y: y2 },
        ],
      };
    }
  }

  // 2. Check Closed Shapes (Circle, Ellipse, Triangle, Rectangle, Polygon)
  const isClosed = directDist < Math.max(32, pathLen * 0.22);
  if (!isClosed || bboxW < 18 || bboxH < 18) return null;

  // Test Polygon / Triangle / Rectangle corners first via RDP simplification
  const simplified = simplifyPolyline(points, diag * 0.065);
  // Merge final point if close to first
  const vertices =
    simplified.length > 2 &&
    Math.hypot(
      simplified[simplified.length - 1].x - simplified[0].x,
      simplified[simplified.length - 1].y - simplified[0].y
    ) <
      diag * 0.22
      ? simplified.slice(0, -1)
      : simplified;

  // Check Ellipse / Circle fit: normalized radial variance around bounding-box center
  const cx = minX + bboxW / 2;
  const cy = minY + bboxH / 2;
  const rx = bboxW / 2;
  const ry = bboxH / 2;
  let radialErrorSum = 0;
  for (const p of points) {
    const normDist = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    radialErrorSum += Math.abs(normDist - 1);
  }
  const meanRadialError = radialErrorSum / points.length;

  // Triangle (3 crisp corners)
  if (vertices.length === 3 && meanRadialError > 0.11) {
    return {
      id: `shape-${crypto.randomUUID()}`,
      type: 'shape',
      shapeVariant: 'triangle',
      x: minX,
      y: minY,
      width: bboxW,
      height: bboxH,
      rotation: 0,
      opacity,
      locked: false,
      studyCategory: 'none',
      zIndex,
      createdAt: now,
      updatedAt: now,
      strokeColor,
      fillColor: strokeColor,
      fillOpacity: 0,
      strokeWidth,
      dashed: false,
      cornerRadius: 0,
      polygonSides: 3,
      points: vertices.map((v) => ({ x: v.x, y: v.y })),
    };
  }

  // Rectangle (4 crisp corners)
  if (vertices.length === 4 && meanRadialError > 0.105) {
    return {
      id: `shape-${crypto.randomUUID()}`,
      type: 'shape',
      shapeVariant: 'rectangle',
      x: minX,
      y: minY,
      width: bboxW,
      height: bboxH,
      rotation: 0,
      opacity,
      locked: false,
      studyCategory: 'none',
      zIndex,
      createdAt: now,
      updatedAt: now,
      strokeColor,
      fillColor: strokeColor,
      fillOpacity: 0,
      strokeWidth,
      dashed: false,
      cornerRadius: 0,
      polygonSides: 4,
    };
  }

  // Circle or Ellipse
  if (meanRadialError < 0.16) {
    const aspect = bboxW / bboxH;
    if (aspect > 0.82 && aspect < 1.22) {
      const size = (bboxW + bboxH) / 2;
      return {
        id: `shape-${crypto.randomUUID()}`,
        type: 'shape',
        shapeVariant: 'circle',
        x: cx - size / 2,
        y: cy - size / 2,
        width: size,
        height: size,
        rotation: 0,
        opacity,
        locked: false,
        studyCategory: 'none',
        zIndex,
        createdAt: now,
        updatedAt: now,
        strokeColor,
        fillColor: strokeColor,
        fillOpacity: 0,
        strokeWidth,
        dashed: false,
        cornerRadius: 0,
        polygonSides: 6,
      };
    }
    return {
      id: `shape-${crypto.randomUUID()}`,
      type: 'shape',
      shapeVariant: 'ellipse',
      x: minX,
      y: minY,
      width: bboxW,
      height: bboxH,
      rotation: 0,
      opacity,
      locked: false,
      studyCategory: 'none',
      zIndex,
      createdAt: now,
      updatedAt: now,
      strokeColor,
      fillColor: strokeColor,
      fillOpacity: 0,
      strokeWidth,
      dashed: false,
      cornerRadius: 0,
      polygonSides: 6,
    };
  }

  // Multi-sided Polygon (5-7 vertices)
  if (vertices.length >= 5 && vertices.length <= 7) {
    return {
      id: `shape-${crypto.randomUUID()}`,
      type: 'shape',
      shapeVariant: 'freeform',
      x: minX,
      y: minY,
      width: bboxW,
      height: bboxH,
      rotation: 0,
      opacity,
      locked: false,
      studyCategory: 'none',
      zIndex,
      createdAt: now,
      updatedAt: now,
      strokeColor,
      fillColor: strokeColor,
      fillOpacity: 0,
      strokeWidth,
      dashed: false,
      cornerRadius: 0,
      polygonSides: vertices.length,
      points: vertices.map((v) => ({ x: v.x, y: v.y })),
    };
  }

  return null;
}
