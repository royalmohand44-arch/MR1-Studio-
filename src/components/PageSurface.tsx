import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  Copy,
  Edit3,
  Group,
  Layers,
  Lock,
  MessageSquare,
  RotateCw,
  Tag,
  Trash2,
  Ungroup,
  Unlock,
  X,
} from 'lucide-react';
import {
  AnnotationItem,
  InkBrushType,
  Language,
  PageDescriptor,
  PdfFormFieldWidget,
  PdfNativeTextSpan,
  Point2D,
  Rect2D,
  ShapeAnnotation,
  StickyNoteAnnotation,
  StrokeAnnotation,
  StrokePoint,
  StudioDocument,
  StudyCategory,
  TextAnnotation,
  TextMarkupAnnotation,
  ToolSettings,
  WorkspaceViewMode,
} from '../types/studio';
import { t } from '../i18n/translations';
import { STUDY_CATEGORY_META } from '../constants/defaults';
import { extractPageFormWidgets } from '../services/acroFormService';
import { containsArabicScript } from '../services/arabicTextUtils';
import { drawPaperBackgroundCanvas } from '../services/paperRenderer';
import {
  extractPageTextSpans,
  getOrientedPageDimensions,
  renderPdfPageToCanvas,
} from '../services/pdfEngine';
import {
  annotationIntersectsLasso,
  computeStrokeBounds,
  recognizeShapeFromStroke,
  renderStrokeOnCanvas,
  splitStrokeByEraserCircle,
} from '../services/inkEngine';
import {
  hitTestAnnotation,
  preloadAnnotationImage,
  renderAnnotationsLayer,
  renderShapeOnCanvas,
  resizeAnnotationToBox,
  translateAnnotation,
} from '../services/shapeAndAnnotationRenderer';

interface PageSurfaceProps {
  doc: StudioDocument;
  page: PageDescriptor;
  pageIndex: number;
  zoom: number;
  language: Language;
  viewMode: WorkspaceViewMode;
  toolSettings: ToolSettings;
  selectedIds: string[];
  onSelectIds: (pageId: string, ids: string[]) => void;
  searchHighlightRects: Rect2D[];
  onCommitPageAnnotations: (
    pageId: string,
    updater: (prev: AnnotationItem[]) => AnnotationItem[],
    recordHistory?: boolean
  ) => void;
  onRequestMathModal: (pageId: string, x: number, y: number, existing?: AnnotationItem) => void;
  onRequestImageAtPoint: (pageId: string, x: number, y: number) => void;
  onDuplicateSelected: () => void;
  onCopySelected: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onToggleLockSelected: () => void;
  onLayerOrderSelected: (dir: 'forward' | 'backward') => void;
  onDeleteSelected: () => void;
  onSetCategorySelected: (cat: StudyCategory) => void;
  onChangeFormField: (fieldName: string, value: string | boolean) => void;
  onPageBecomeVisible?: (pageIndex: number) => void;
}

type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface LaserTrailPoint {
  x: number;
  y: number;
  time: number;
}

export const PageSurface: React.FC<PageSurfaceProps> = ({
  doc,
  page,
  pageIndex,
  zoom,
  language,
  viewMode,
  toolSettings,
  selectedIds,
  onSelectIds,
  searchHighlightRects,
  onCommitPageAnnotations,
  onRequestMathModal,
  onRequestImageAtPoint,
  onDuplicateSelected,
  onCopySelected,
  onGroupSelected,
  onUngroupSelected,
  onToggleLockSelected,
  onLayerOrderSelected,
  onDeleteSelected,
  onSetCategorySelected,
  onChangeFormField,
  onPageBecomeVisible,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paperCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isNearViewport, setIsNearViewport] = useState(pageIndex < 3);
  const [nativeSpans, setNativeSpans] = useState<PdfNativeTextSpan[]>([]);
  const [formWidgets, setFormWidgets] = useState<PdfFormFieldWidget[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [imageReadyTick, setImageReadyTick] = useState(0);

  // Interactive gesture state refs (kept in refs for 120Hz zero-rerender responsiveness!)
  const activeTouchIdsRef = useRef<Set<number>>(new Set());
  const pointerDownTimeRef = useRef<number>(0);
  const activePointerIdRef = useRef<number | null>(null);

  const drawingPointsRef = useRef<StrokePoint[]>([]);
  const snappedShapePreviewRef = useRef<ShapeAnnotation | null>(null);
  const holdTimerRef = useRef<number | null>(null);

  const shapeDragRef = useRef<{
    start: Point2D;
    current: Point2D;
    freeformPts: Point2D[];
  } | null>(null);

  const markupDragRef = useRef<{ start: Point2D; current: Point2D } | null>(null);
  const lassoPointsRef = useRef<Point2D[]>([]);
  const marqueeRef = useRef<{ start: Point2D; current: Point2D } | null>(null);
  const eraserSnapshotBeforeRef = useRef<AnnotationItem[] | null>(null);
  const eraserMutatedRef = useRef<boolean>(false);

  const transformDragRef = useRef<{
    mode: 'move' | 'resize' | 'rotate';
    handle?: ResizeHandleId;
    startPt: Point2D;
    initialItems: Map<string, AnnotationItem>;
    initialGroupBox: Rect2D;
    centerPt: Point2D;
    startAngle: number;
    hasMoved: boolean;
  } | null>(null);

  const laserPointsRef = useRef<LaserTrailPoint[]>([]);
  const laserRafRef = useRef<number | null>(null);

  const { width: orientedW, height: orientedH } = useMemo(
    () => getOrientedPageDimensions(page),
    [page]
  );

  const cssWidth = orientedW * zoom;
  const cssHeight = orientedH * zoom;
  const annotations = useMemo(
    () => doc.annotationsByPage[page.id] ?? [],
    [doc.annotationsByPage, page.id]
  );

  // Preload any images on this page so canvas redraws once loaded
  useEffect(() => {
    let mounted = true;
    for (const item of annotations) {
      if (item.type === 'image' && item.dataUrl) {
        preloadAnnotationImage(item.dataUrl)
          .then(() => {
            if (mounted) setImageReadyTick((n) => n + 1);
          })
          .catch(() => {});
      }
    }
    return () => {
      mounted = false;
    };
  }, [annotations]);

  // Lazy-loading & visible page tracking via IntersectionObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const nearObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
          }
        }
      },
      { rootMargin: '1400px 0px' }
    );

    const currentObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            onPageBecomeVisible?.(pageIndex);
          }
        }
      },
      { threshold: [0.35, 0.65] }
    );

    nearObserver.observe(el);
    currentObserver.observe(el);
    return () => {
      nearObserver.disconnect();
      currentObserver.disconnect();
    };
  }, [pageIndex, onPageBecomeVisible]);

  const sourcePdfBytes = useMemo(() => {
    if (page.sourceType !== 'pdf') return null;
    if (page.sourcePdfId === 'primary') return doc.originalPdfBytes;
    return doc.importedPdfs[page.sourcePdfId] ?? null;
  }, [doc.originalPdfBytes, doc.importedPdfs, page.sourcePdfId, page.sourceType]);

  // Layer 1A: Render PDF Base Page
  useEffect(() => {
    if (!isNearViewport || page.sourceType !== 'pdf' || !sourcePdfBytes || !pdfCanvasRef.current) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    renderPdfPageToCanvas(
      doc.id,
      page.sourcePdfId,
      sourcePdfBytes,
      page.sourcePageIndex,
      page.rotation,
      zoom,
      pdfCanvasRef.current,
      dpr
    ).catch((err) => console.warn('PDF page render warning:', err));
  }, [
    isNearViewport,
    doc.id,
    page.sourceType,
    page.sourcePdfId,
    page.sourcePageIndex,
    page.rotation,
    sourcePdfBytes,
    zoom,
  ]);

  const combinedTextSpans = useMemo(
    () => [...nativeSpans, ...(doc.ocrSpansByPage?.[page.id] ?? [])],
    [nativeSpans, doc.ocrSpansByPage, page.id]
  );

  // Extract Interactive PDF AcroForm Widgets when near viewport
  useEffect(() => {
    if (!isNearViewport || page.sourceType !== 'pdf' || !sourcePdfBytes) {
      setFormWidgets([]);
      return;
    }
    let cancelled = false;
    extractPageFormWidgets(
      doc.id,
      page.sourcePdfId,
      sourcePdfBytes,
      page.sourcePageIndex,
      page.rotation
    )
      .then((widgets) => {
        if (!cancelled) setFormWidgets(widgets);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    isNearViewport,
    doc.id,
    page.sourceType,
    page.sourcePdfId,
    page.sourcePageIndex,
    page.rotation,
    sourcePdfBytes,
  ]);

  // Extract native PDF text spans when needed for Edit PDF Text or Text Markup
  useEffect(() => {
    if (
      !isNearViewport ||
      page.sourceType !== 'pdf' ||
      !sourcePdfBytes ||
      (toolSettings.activeTool !== 'editPdfText' && toolSettings.activeTool !== 'textMarkup')
    ) {
      return;
    }
    let cancelled = false;
    extractPageTextSpans(
      doc.id,
      page.sourcePdfId,
      sourcePdfBytes,
      page.sourcePageIndex,
      page.rotation
    )
      .then((spans) => {
        if (!cancelled) setNativeSpans(spans);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    isNearViewport,
    doc.id,
    page.sourceType,
    page.sourcePdfId,
    page.sourcePageIndex,
    page.rotation,
    sourcePdfBytes,
    toolSettings.activeTool,
  ]);

  // Layer 1B: Render Notebook Paper Background / Overlay
  useEffect(() => {
    const canvas = paperCanvasRef.current;
    if (!isNearViewport || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const fillBg = page.sourceType === 'blank';
    const effectiveStyle =
      page.sourceType === 'blank' && page.paperStyle === 'none' ? 'blank' : page.paperStyle;

    if (fillBg || effectiveStyle !== 'none') {
      drawPaperBackgroundCanvas(
        ctx,
        orientedW,
        orientedH,
        zoom * dpr,
        effectiveStyle,
        page.paperColor || '#ffffff',
        fillBg
      );
    }
  }, [
    isNearViewport,
    cssWidth,
    cssHeight,
    orientedW,
    orientedH,
    zoom,
    page.sourceType,
    page.paperStyle,
    page.paperColor,
  ]);

  // Layer 2: Render Committed Ink, Geometry, Markup & Images
  useEffect(() => {
    const canvas = committedCanvasRef.current;
    if (!isNearViewport || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (annotations.length > 0) {
      renderAnnotationsLayer(ctx, annotations, zoom * dpr, false);
    }
  }, [isNearViewport, cssWidth, cssHeight, zoom, annotations, imageReadyTick]);

  // Resize Layer 3 (Active real-time stroke/preview canvas)
  useEffect(() => {
    const canvas = activeCanvasRef.current;
    if (!isNearViewport || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
  }, [isNearViewport, cssWidth, cssHeight]);

  const clearActiveOverlay = useCallback(() => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  // Active brush helper from current ToolSettings
  const getActiveInkDescriptor = useCallback((): {
    brush: InkBrushType;
    color: string;
    thickness: number;
    opacity: number;
    nibAngle?: number;
  } | null => {
    const { activeTool } = toolSettings;
    if (activeTool === 'pencil') {
      return {
        brush: toolSettings.pencilVariant,
        color: toolSettings.pencilColor,
        thickness: toolSettings.pencilThickness,
        opacity: toolSettings.pencilOpacity,
      };
    }
    if (activeTool === 'pen') {
      return {
        brush: toolSettings.penVariant,
        color: toolSettings.penColor,
        thickness: toolSettings.penThickness,
        opacity: toolSettings.penOpacity,
        nibAngle: toolSettings.calligraphyAngle,
      };
    }
    if (activeTool === 'marker') {
      return {
        brush: toolSettings.markerVariant,
        color: toolSettings.markerColor,
        thickness: toolSettings.markerThickness,
        opacity: toolSettings.markerOpacity,
      };
    }
    if (activeTool === 'highlighter') {
      return {
        brush: toolSettings.highlighterVariant,
        color: toolSettings.highlighterColor,
        thickness: toolSettings.highlighterThickness,
        opacity: toolSettings.highlighterOpacity,
      };
    }
    return null;
  }, [toolSettings]);

  const buildPreviewShape = useCallback(
    (start: Point2D, current: Point2D, freeformPts: Point2D[], shiftKey: boolean): ShapeAnnotation => {
      let endX = current.x;
      let endY = current.y;
      const variant = toolSettings.shapeVariant;

      if (
        (variant === 'line' || variant === 'arrow' || variant === 'measurement') &&
        shiftKey
      ) {
        const dx = endX - start.x;
        const dy = endY - start.y;
        const dist = Math.hypot(dx, dy);
        const snapRad = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
        endX = start.x + dist * Math.cos(snapRad);
        endY = start.y + dist * Math.sin(snapRad);
      } else if (variant === 'circle' || (shiftKey && (variant === 'rectangle' || variant === 'ellipse' || variant === 'rounded-rectangle'))) {
        const dx = endX - start.x;
        const dy = endY - start.y;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        endX = start.x + Math.sign(dx || 1) * side;
        endY = start.y + Math.sign(dy || 1) * side;
      }

      const x = Math.min(start.x, endX);
      const y = Math.min(start.y, endY);
      const width = Math.max(4, Math.abs(endX - start.x));
      const height = Math.max(4, Math.abs(endY - start.y));
      const now = Date.now();

      let pts: Point2D[] | undefined;
      if (variant === 'line' || variant === 'arrow' || variant === 'measurement') {
        pts = [{ x: start.x, y: start.y }, { x: endX, y: endY }];
      } else if (variant === 'freeform') {
        const fxs = freeformPts.map((p) => p.x);
        const fys = freeformPts.map((p) => p.y);
        const minX = Math.min(...fxs);
        const minY = Math.min(...fys);
        const maxX = Math.max(...fxs);
        const maxY = Math.max(...fys);
        return {
          id: 'preview-shape',
          type: 'shape',
          shapeVariant: 'freeform',
          x: minX,
          y: minY,
          width: Math.max(4, maxX - minX),
          height: Math.max(4, maxY - minY),
          rotation: 0,
          opacity: toolSettings.shapeOpacity,
          locked: false,
          studyCategory: toolSettings.studyCategory,
          zIndex: annotations.length + 1,
          createdAt: now,
          updatedAt: now,
          strokeColor: toolSettings.shapeStrokeColor,
          fillColor: toolSettings.shapeFillColor,
          fillOpacity: toolSettings.shapeFillOpacity,
          strokeWidth: toolSettings.shapeStrokeWidth,
          dashed: toolSettings.shapeDashed,
          cornerRadius: toolSettings.shapeCornerRadius,
          polygonSides: toolSettings.polygonSides,
          points: freeformPts,
        };
      }

      return {
        id: 'preview-shape',
        type: 'shape',
        shapeVariant: variant,
        x,
        y,
        width,
        height,
        rotation: 0,
        opacity: toolSettings.shapeOpacity,
        locked: false,
        studyCategory: toolSettings.studyCategory,
        zIndex: annotations.length + 1,
        createdAt: now,
        updatedAt: now,
        strokeColor: toolSettings.shapeStrokeColor,
        fillColor: toolSettings.shapeFillColor,
        fillOpacity: toolSettings.shapeFillOpacity,
        strokeWidth: toolSettings.shapeStrokeWidth,
        dashed: toolSettings.shapeDashed,
        cornerRadius: toolSettings.shapeCornerRadius,
        polygonSides: toolSettings.polygonSides,
        doubleArrow: toolSettings.doubleArrow,
        measurementUnit: toolSettings.measurementUnit,
        measurementScale: toolSettings.measurementScale,
        points: pts,
      };
    },
    [toolSettings, annotations.length]
  );

  const redrawActiveInteractionCanvas = useCallback(
    (cursorPt?: Point2D, shiftKey = false) => {
      const canvas = activeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(zoom * dpr, zoom * dpr);

      // 1. Presentation Mode Laser Pointer Trail
      if (viewMode === 'presentation' && laserPointsRef.current.length > 0) {
        const now = performance.now();
        laserPointsRef.current = laserPointsRef.current.filter((p) => now - p.time < 520);
        const pts = laserPointsRef.current;
        for (let i = 1; i < pts.length; i++) {
          const age = (now - pts[i].time) / 520;
          const alpha = Math.max(0, 1 - age);
          ctx.save();
          ctx.strokeStyle = '#ef4444';
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 10;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 4 * (1 - age * 0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
          ctx.restore();
        }
        if (pts.length > 0) {
          const head = pts[pts.length - 1];
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        return;
      }

      // 2. Active Ink Stroke or Snapped Shape Preview
      if (snappedShapePreviewRef.current) {
        renderShapeOnCanvas(ctx, snappedShapePreviewRef.current);
      } else if (drawingPointsRef.current.length > 0) {
        const ink = getActiveInkDescriptor();
        if (ink) {
          const pts = drawingPointsRef.current;
          const renderPts =
            shiftKey && pts.length >= 2
              ? [pts[0], pts[pts.length - 1]]
              : pts;
          const bounds = computeStrokeBounds(renderPts, ink.thickness);
          const tempStroke: StrokeAnnotation = {
            id: 'active-stroke',
            type: 'stroke',
            brush: ink.brush,
            color: ink.color,
            thickness: ink.thickness,
            nibAngle: ink.nibAngle,
            points: renderPts,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
            rotation: 0,
            opacity: ink.opacity,
            locked: false,
            studyCategory: toolSettings.studyCategory,
            zIndex: 99999,
            createdAt: 0,
            updatedAt: 0,
          };
          renderStrokeOnCanvas(ctx, tempStroke);
        }
      }

      // 3. Active Shape Drag Preview
      if (shapeDragRef.current) {
        const preview = buildPreviewShape(
          shapeDragRef.current.start,
          shapeDragRef.current.current,
          shapeDragRef.current.freeformPts,
          shiftKey
        );
        renderShapeOnCanvas(ctx, preview);
      }

      // 4. Text Markup Drag Box Preview
      if (markupDragRef.current) {
        const { start, current } = markupDragRef.current;
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.abs(current.x - start.x);
        const rh = Math.abs(current.y - start.y);
        ctx.save();
        ctx.fillStyle = toolSettings.markupColor;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = toolSettings.markupColor;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.2 / zoom;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }

      // 5. Lasso Polygon Loop
      if (lassoPointsRef.current.length > 1) {
        const lpts = lassoPointsRef.current;
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.10)';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.6 / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.beginPath();
        ctx.moveTo(lpts[0].x, lpts[0].y);
        for (let i = 1; i < lpts.length; i++) {
          ctx.lineTo(lpts[i].x, lpts[i].y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 6. Rectangular Selection Marquee
      if (marqueeRef.current) {
        const { start, current } = marqueeRef.current;
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.abs(current.x - start.x);
        const rh = Math.abs(current.y - start.y);
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.09)';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.2 / zoom;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }

      // 7. Eraser Circle Cursor Indicator
      if (toolSettings.activeTool === 'eraser' && cursorPt && viewMode === 'normal') {
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
        ctx.lineWidth = 1.4 / zoom;
        ctx.beginPath();
        ctx.arc(cursorPt.x, cursorPt.y, toolSettings.eraserSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    },
    [
      zoom,
      viewMode,
      getActiveInkDescriptor,
      toolSettings,
      buildPreviewShape,
    ]
  );

  const getPageCoordsFromClient = useCallback(
    (clientX: number, clientY: number, pressure = 0.5, tiltX = 0, tiltY = 0): StrokePoint => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0, pressure };
      return {
        x: Math.max(0, Math.min(orientedW, (clientX - rect.left) / zoom)),
        y: Math.max(0, Math.min(orientedH, (clientY - rect.top) / zoom)),
        pressure,
        tiltX,
        tiltY,
      };
    },
    [orientedW, orientedH, zoom]
  );

  // Selected items & combined bounding box on this page
  const selectedItems = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const set = new Set(selectedIds);
    return annotations.filter((a) => set.has(a.id));
  }, [annotations, selectedIds]);

  const selectionBounds = useMemo<Rect2D | null>(() => {
    if (selectedItems.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of selectedItems) {
      const w = item.type === 'stickyNote' ? 28 : item.width;
      const h = item.type === 'stickyNote' ? 28 : item.height;
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + w);
      maxY = Math.max(maxY, item.y + h);
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(12, maxX - minX),
      height: Math.max(12, maxY - minY),
    };
  }, [selectedItems]);

  const applyEraserAtPoint = useCallback(
    (pt: Point2D) => {
      const radius = toolSettings.eraserSize;
      const variant = toolSettings.eraserVariant;

      onCommitPageAnnotations(
        page.id,
        (prev) => {
          if (variant === 'pixel') {
            let changed = false;
            const next: AnnotationItem[] = [];
            for (const item of prev) {
              if (item.type === 'stroke' && !item.locked) {
                const splitResult = splitStrokeByEraserCircle(item, pt.x, pt.y, radius);
                if (splitResult !== null) {
                  changed = true;
                  next.push(...splitResult);
                  continue;
                }
              }
              next.push(item);
            }
            if (changed) eraserMutatedRef.current = true;
            return changed ? next : prev;
          }

          if (variant === 'stroke') {
            const filtered = prev.filter((item) => {
              if (item.type !== 'stroke' || item.locked) return true;
              return !hitTestAnnotation(item, pt.x, pt.y, radius);
            });
            if (filtered.length !== prev.length) {
              eraserMutatedRef.current = true;
              return filtered;
            }
            return prev;
          }

          // 'object' eraser: erases any unlocked annotation touched
          const filtered = prev.filter((item) => {
            if (item.locked) return true;
            return !hitTestAnnotation(item, pt.x, pt.y, radius);
          });
          if (filtered.length !== prev.length) {
            eraserMutatedRef.current = true;
            return filtered;
          }
          return prev;
        },
        false
      );
    },
    [onCommitPageAnnotations, page.id, toolSettings.eraserSize, toolSettings.eraserVariant]
  );

  // Laser animation loop in presentation mode
  const startLaserLoop = useCallback(() => {
    if (laserRafRef.current !== null) return;
    const step = () => {
      redrawActiveInteractionCanvas();
      if (laserPointsRef.current.length > 0) {
        laserRafRef.current = requestAnimationFrame(step);
      } else {
        laserRafRef.current = null;
        clearActiveOverlay();
      }
    };
    laserRafRef.current = requestAnimationFrame(step);
  }, [redrawActiveInteractionCanvas, clearActiveOverlay]);

  useEffect(() => {
    return () => {
      if (laserRafRef.current !== null) cancelAnimationFrame(laserRafRef.current);
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Allow right-click context or non-primary mouse buttons to pass through
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Presentation mode: shine laser pointer!
    if (viewMode === 'presentation') {
      const pt = getPageCoordsFromClient(e.clientX, e.clientY);
      laserPointsRef.current.push({ x: pt.x, y: pt.y, time: performance.now() });
      startLaserLoop();
      return;
    }

    if (viewMode === 'reading' || toolSettings.activeTool === 'hand') {
      return;
    }

    // Track multi-touch so 2-finger pan/pinch never draws accidental ink
    if (e.pointerType === 'touch') {
      activeTouchIdsRef.current.add(e.pointerId);
      if (activeTouchIdsRef.current.size >= 2) {
        // Cancel any nascent single-finger stroke
        if (performance.now() - pointerDownTimeRef.current < 160 && drawingPointsRef.current.length < 6) {
          drawingPointsRef.current = [];
          snappedShapePreviewRef.current = null;
          shapeDragRef.current = null;
          lassoPointsRef.current = [];
          marqueeRef.current = null;
          activePointerIdRef.current = null;
          clearActiveOverlay();
        }
        return;
      }
    }

    // Close active inline text editor if clicking outside it
    if (editingTextId) {
      setEditingTextId(null);
    }
    setShowTagMenu(false);

    const pressure = e.pointerType === 'pen' ? Math.max(0.08, e.pressure || 0.5) : 0.5;
    const pt = getPageCoordsFromClient(e.clientX, e.clientY, pressure, e.tiltX, e.tiltY);
    const tool = toolSettings.activeTool;

    pointerDownTimeRef.current = performance.now();
    activePointerIdRef.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    // 1. INK DRAWING TOOLS
    if (tool === 'pencil' || tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      if (selectedIds.length > 0) onSelectIds(page.id, []);
      drawingPointsRef.current = [pt];
      snappedShapePreviewRef.current = null;
      redrawActiveInteractionCanvas(pt, e.shiftKey);
      return;
    }

    // 2. ERASER
    if (tool === 'eraser') {
      eraserSnapshotBeforeRef.current = annotations;
      eraserMutatedRef.current = false;
      applyEraserAtPoint(pt);
      redrawActiveInteractionCanvas(pt);
      return;
    }

    // 3. GEOMETRIC SHAPES & RULER
    if (tool === 'shapes') {
      if (selectedIds.length > 0) onSelectIds(page.id, []);
      shapeDragRef.current = {
        start: { x: pt.x, y: pt.y },
        current: { x: pt.x, y: pt.y },
        freeformPts: [{ x: pt.x, y: pt.y }],
      };
      redrawActiveInteractionCanvas(pt, e.shiftKey);
      return;
    }

    // 4. TEXT MARKUP
    if (tool === 'textMarkup') {
      markupDragRef.current = {
        start: { x: pt.x, y: pt.y },
        current: { x: pt.x, y: pt.y },
      };
      redrawActiveInteractionCanvas(pt);
      return;
    }

    // 5. LASSO SELECTION
    if (tool === 'lasso') {
      lassoPointsRef.current = [{ x: pt.x, y: pt.y }];
      redrawActiveInteractionCanvas(pt);
      return;
    }

    // 6. TEXT BOX PLACEMENT
    if (tool === 'text') {
      const maxZ = annotations.reduce((m, a) => Math.max(m, a.zIndex), 0);
      const now = Date.now();
      const newText: TextAnnotation = {
        id: `text-${crypto.randomUUID()}`,
        type: 'text',
        x: Math.min(pt.x, Math.max(8, orientedW - 220)),
        y: Math.min(pt.y, Math.max(8, orientedH - 54)),
        width: 210,
        height: 46,
        rotation: 0,
        opacity: 1,
        locked: false,
        studyCategory: toolSettings.studyCategory,
        zIndex: maxZ + 1,
        createdAt: now,
        updatedAt: now,
        text: language === 'ar' ? 'اكتب النص هنا...' : 'Type text here…',
        fontFamily: toolSettings.textFontFamily,
        fontSize: toolSettings.textFontSize,
        fontWeight: toolSettings.textFontWeight,
        fontStyle: toolSettings.textFontStyle,
        textDecoration: toolSettings.textDecoration,
        textAlign: toolSettings.textAlign,
        direction: 'auto',
        color: toolSettings.textColor,
        backgroundColor: toolSettings.textBgColor,
        backgroundOpacity: toolSettings.textBgOpacity,
        borderColor: toolSettings.textBorderColor,
        borderWidth: toolSettings.textBorderWidth,
        borderRadius: 6,
      };
      onCommitPageAnnotations(page.id, (prev) => [...prev, newText], true);
      onSelectIds(page.id, [newText.id]);
      setEditingTextId(newText.id);
      activePointerIdRef.current = null;
      return;
    }

    // 7. STICKY NOTE PLACEMENT
    if (tool === 'stickyNote') {
      const maxZ = annotations.reduce((m, a) => Math.max(m, a.zIndex), 0);
      const now = Date.now();
      const newSticky: StickyNoteAnnotation = {
        id: `note-${crypto.randomUUID()}`,
        type: 'stickyNote',
        x: Math.min(pt.x - 13, orientedW - 36),
        y: Math.min(pt.y - 13, orientedH - 36),
        width: 28,
        height: 28,
        rotation: 0,
        opacity: 1,
        locked: false,
        studyCategory: toolSettings.studyCategory,
        zIndex: maxZ + 1,
        createdAt: now,
        updatedAt: now,
        title: language === 'ar' ? 'ملاحظة دراسية' : 'Study Note',
        content: '',
        noteColor: toolSettings.stickyColor,
        author: 'MR1 Studio',
        expanded: true,
      };
      onCommitPageAnnotations(page.id, (prev) => [...prev, newSticky], true);
      onSelectIds(page.id, [newSticky.id]);
      activePointerIdRef.current = null;
      return;
    }

    // 8. MATH EQUATION PLACEMENT
    if (tool === 'math') {
      activePointerIdRef.current = null;
      onRequestMathModal(page.id, pt.x, pt.y);
      return;
    }

    // 9. IMAGE PLACEMENT
    if (tool === 'image') {
      activePointerIdRef.current = null;
      onRequestImageAtPoint(page.id, pt.x, pt.y);
      return;
    }

    // 10. SELECT TOOL: Hit-test topmost annotation -> select/move or start marquee!
    if (tool === 'select') {
      const sortedDesc = [...annotations].sort((a, b) => b.zIndex - a.zIndex);
      const hit = sortedDesc.find((item) => hitTestAnnotation(item, pt.x, pt.y, 8 / zoom));

      if (hit) {
        // Expand to entire group if grouped
        const groupMembers = hit.groupId
          ? annotations.filter((a) => a.groupId === hit.groupId).map((a) => a.id)
          : [hit.id];

        let nextIds: string[];
        if (e.shiftKey) {
          const exists = selectedIds.includes(hit.id);
          nextIds = exists
            ? selectedIds.filter((id) => !groupMembers.includes(id))
            : Array.from(new Set([...selectedIds, ...groupMembers]));
        } else if (selectedIds.includes(hit.id)) {
          nextIds = selectedIds;
        } else {
          nextIds = groupMembers;
        }

        onSelectIds(page.id, nextIds);

        // Prepare drag-move if unlocked
        const movingItems = annotations.filter((a) => nextIds.includes(a.id) && !a.locked);
        if (movingItems.length > 0) {
          const map = new Map<string, AnnotationItem>();
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const m of movingItems) {
            map.set(m.id, m);
            minX = Math.min(minX, m.x);
            minY = Math.min(minY, m.y);
            maxX = Math.max(maxX, m.x + m.width);
            maxY = Math.max(maxY, m.y + m.height);
          }
          transformDragRef.current = {
            mode: 'move',
            startPt: { x: pt.x, y: pt.y },
            initialItems: map,
            initialGroupBox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
            centerPt: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
            startAngle: 0,
            hasMoved: false,
          };
        }
      } else {
        if (!e.shiftKey) onSelectIds(page.id, []);
        marqueeRef.current = {
          start: { x: pt.x, y: pt.y },
          current: { x: pt.x, y: pt.y },
        };
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode === 'presentation') {
      if (e.buttons > 0 || e.pointerType === 'pen') {
        const pt = getPageCoordsFromClient(e.clientX, e.clientY);
        laserPointsRef.current.push({ x: pt.x, y: pt.y, time: performance.now() });
        startLaserLoop();
      }
      return;
    }

    const pressure = e.pointerType === 'pen' ? Math.max(0.08, e.pressure || 0.5) : 0.5;
    const currentPt = getPageCoordsFromClient(e.clientX, e.clientY, pressure, e.tiltX, e.tiltY);

    if (toolSettings.activeTool === 'eraser' && activePointerIdRef.current === null) {
      redrawActiveInteractionCanvas(currentPt);
      return;
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    const tool = toolSettings.activeTool;

    // 1. INK DRAWING + HOLD-TO-SNAP SHAPE RECOGNITION
    if (tool === 'pencil' || tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      const nativeEvt = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof nativeEvt.getCoalescedEvents === 'function'
          ? nativeEvt.getCoalescedEvents()
          : [nativeEvt];

      const prevPt = drawingPointsRef.current[drawingPointsRef.current.length - 1];
      for (const ce of coalesced) {
        const cp = ce.pointerType === 'pen' ? Math.max(0.08, ce.pressure || 0.5) : 0.5;
        const p = getPageCoordsFromClient(ce.clientX, ce.clientY, cp, ce.tiltX, ce.tiltY);
        const last = drawingPointsRef.current[drawingPointsRef.current.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.65) {
          drawingPointsRef.current.push(p);
        }
      }

      // If pointer moved noticeably after a hold-snap preview, allow continuing freehand unless highlighter-straight
      if (
        snappedShapePreviewRef.current &&
        prevPt &&
        Math.hypot(currentPt.x - prevPt.x, currentPt.y - prevPt.y) > 8
      ) {
        snappedShapePreviewRef.current = null;
      }

      // Reset hold-still timer (430ms pause snaps stroke to crisp geometry!)
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
      if (tool !== 'highlighter' || toolSettings.highlighterVariant !== 'highlighter-straight') {
        holdTimerRef.current = window.setTimeout(() => {
          const ink = getActiveInkDescriptor();
          if (!ink || drawingPointsRef.current.length < 6) return;
          const maxZ = annotations.reduce((m, a) => Math.max(m, a.zIndex), 0);
          const recognized = recognizeShapeFromStroke(
            drawingPointsRef.current,
            ink.color,
            ink.thickness,
            ink.opacity,
            maxZ + 1
          );
          if (recognized) {
            snappedShapePreviewRef.current = recognized;
            redrawActiveInteractionCanvas();
          }
        }, 430);
      }

      redrawActiveInteractionCanvas(currentPt, e.shiftKey);
      return;
    }

    // 2. ERASER DRAG
    if (tool === 'eraser') {
      applyEraserAtPoint(currentPt);
      redrawActiveInteractionCanvas(currentPt);
      return;
    }

    // 3. SHAPE DRAG
    if (tool === 'shapes' && shapeDragRef.current) {
      shapeDragRef.current.current = { x: currentPt.x, y: currentPt.y };
      if (toolSettings.shapeVariant === 'freeform') {
        const fpts = shapeDragRef.current.freeformPts;
        const last = fpts[fpts.length - 1];
        if (!last || Math.hypot(currentPt.x - last.x, currentPt.y - last.y) > 3) {
          fpts.push({ x: currentPt.x, y: currentPt.y });
        }
      }
      redrawActiveInteractionCanvas(currentPt, e.shiftKey);
      return;
    }

    // 4. TEXT MARKUP DRAG
    if (tool === 'textMarkup' && markupDragRef.current) {
      markupDragRef.current.current = { x: currentPt.x, y: currentPt.y };
      redrawActiveInteractionCanvas(currentPt);
      return;
    }

    // 5. LASSO DRAG
    if (tool === 'lasso' && lassoPointsRef.current.length > 0) {
      const last = lassoPointsRef.current[lassoPointsRef.current.length - 1];
      if (Math.hypot(currentPt.x - last.x, currentPt.y - last.y) >= 2.5) {
        lassoPointsRef.current.push({ x: currentPt.x, y: currentPt.y });
        redrawActiveInteractionCanvas(currentPt);
      }
      return;
    }

    // 6. TRANSFORM (MOVE / RESIZE / ROTATE) OR MARQUEE
    if (transformDragRef.current) {
      const drag = transformDragRef.current;
      const dx = currentPt.x - drag.startPt.x;
      const dy = currentPt.y - drag.startPt.y;
      if (!drag.hasMoved && Math.hypot(dx, dy) < 1.5) return;
      drag.hasMoved = true;

      if (drag.mode === 'move') {
        onCommitPageAnnotations(
          page.id,
          (prev) =>
            prev.map((item) => {
              const orig = drag.initialItems.get(item.id);
              if (!orig) return item;
              return translateAnnotation(orig, dx, dy);
            }),
          false
        );
      } else if (drag.mode === 'rotate') {
        const currAngle =
          (Math.atan2(currentPt.y - drag.centerPt.y, currentPt.x - drag.centerPt.x) * 180) /
          Math.PI;
        let deltaAngle = currAngle - drag.startAngle;
        if (e.shiftKey) {
          deltaAngle = Math.round(deltaAngle / 15) * 15;
        }
        onCommitPageAnnotations(
          page.id,
          (prev) =>
            prev.map((item) => {
              const orig = drag.initialItems.get(item.id);
              if (!orig) return item;
              return {
                ...orig,
                rotation: Math.round((((orig.rotation || 0) + deltaAngle) % 360 + 360) % 360),
                updatedAt: Date.now(),
              };
            }),
          false
        );
      } else if (drag.mode === 'resize' && drag.handle) {
        const box = drag.initialGroupBox;
        let nx = box.x;
        let ny = box.y;
        let nw = box.width;
        let nh = box.height;

        if (drag.handle.includes('e')) nw = Math.max(12, box.width + dx);
        if (drag.handle.includes('s')) nh = Math.max(12, box.height + dy);
        if (drag.handle.includes('w')) {
          const clampedDx = Math.min(dx, box.width - 12);
          nx = box.x + clampedDx;
          nw = box.width - clampedDx;
        }
        if (drag.handle.includes('n')) {
          const clampedDy = Math.min(dy, box.height - 12);
          ny = box.y + clampedDy;
          nh = box.height - clampedDy;
        }

        const scaleX = nw / Math.max(1, box.width);
        const scaleY = nh / Math.max(1, box.height);

        onCommitPageAnnotations(
          page.id,
          (prev) =>
            prev.map((item) => {
              const orig = drag.initialItems.get(item.id);
              if (!orig) return item;
              const itemNewX = nx + (orig.x - box.x) * scaleX;
              const itemNewY = ny + (orig.y - box.y) * scaleY;
              const itemNewW = orig.width * scaleX;
              const itemNewH = orig.height * scaleY;
              return resizeAnnotationToBox(orig, itemNewX, itemNewY, itemNewW, itemNewH);
            }),
          false
        );
      }
      return;
    }

    if (marqueeRef.current) {
      marqueeRef.current.current = { x: currentPt.x, y: currentPt.y };
      redrawActiveInteractionCanvas(currentPt);
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchIdsRef.current.delete(e.pointerId);
    }

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

    const tool = toolSettings.activeTool;
    const maxZ = annotations.reduce((m, a) => Math.max(m, a.zIndex), 0);

    // 1. COMMIT INK STROKE OR SNAPPED SHAPE
    if (tool === 'pencil' || tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      const pts = drawingPointsRef.current;
      const ink = getActiveInkDescriptor();
      drawingPointsRef.current = [];

      if (snappedShapePreviewRef.current) {
        const snapped = {
          ...snappedShapePreviewRef.current,
          studyCategory: toolSettings.studyCategory,
          zIndex: maxZ + 1,
        };
        snappedShapePreviewRef.current = null;
        clearActiveOverlay();
        onCommitPageAnnotations(page.id, (prev) => [...prev, snapped], true);
        return;
      }

      if (pts.length > 0 && ink) {
        // Check automatic Smart Shape Recognition if enabled
        if (
          toolSettings.smartShapeRecognition &&
          tool !== 'highlighter' &&
          pts.length >= 6
        ) {
          const recognized = recognizeShapeFromStroke(
            pts,
            ink.color,
            ink.thickness,
            ink.opacity,
            maxZ + 1
          );
          if (recognized) {
            recognized.studyCategory = toolSettings.studyCategory;
            clearActiveOverlay();
            onCommitPageAnnotations(page.id, (prev) => [...prev, recognized], true);
            return;
          }
        }

        const finalPts =
          (e.shiftKey || ink.brush === 'highlighter-straight') && pts.length >= 2
            ? [pts[0], pts[pts.length - 1]]
            : pts;
        const bounds = computeStrokeBounds(finalPts, ink.thickness);
        const now = Date.now();
        const newStroke: StrokeAnnotation = {
          id: `stroke-${crypto.randomUUID()}`,
          type: 'stroke',
          brush: ink.brush,
          color: ink.color,
          thickness: ink.thickness,
          nibAngle: ink.nibAngle,
          points: finalPts,
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          rotation: 0,
          opacity: ink.opacity,
          locked: false,
          studyCategory: toolSettings.studyCategory,
          zIndex: maxZ + 1,
          createdAt: now,
          updatedAt: now,
        };
        clearActiveOverlay();
        onCommitPageAnnotations(page.id, (prev) => [...prev, newStroke], true);
      } else {
        clearActiveOverlay();
      }
      return;
    }

    // 2. COMMIT ERASER HISTORY
    if (tool === 'eraser') {
      if (eraserMutatedRef.current && eraserSnapshotBeforeRef.current) {
        const finalState = annotations;
        const beforeState = eraserSnapshotBeforeRef.current;
        // Restore beforeState briefly then commit finalState so history captures exact before -> after!
        onCommitPageAnnotations(page.id, () => beforeState, false);
        onCommitPageAnnotations(page.id, () => finalState, true);
      }
      eraserSnapshotBeforeRef.current = null;
      eraserMutatedRef.current = false;
      clearActiveOverlay();
      return;
    }

    // 3. COMMIT GEOMETRIC SHAPE
    if (tool === 'shapes' && shapeDragRef.current) {
      const { start, current, freeformPts } = shapeDragRef.current;
      shapeDragRef.current = null;
      clearActiveOverlay();

      const dist = Math.hypot(current.x - start.x, current.y - start.y);
      if (dist >= 4 || freeformPts.length >= 4) {
        const built = buildPreviewShape(start, current, freeformPts, e.shiftKey);
        const committedShape: ShapeAnnotation = {
          ...built,
          id: `shape-${crypto.randomUUID()}`,
          zIndex: maxZ + 1,
        };
        onCommitPageAnnotations(page.id, (prev) => [...prev, committedShape], true);
        onSelectIds(page.id, [committedShape.id]);
      }
      return;
    }

    // 4. COMMIT TEXT MARKUP (Snaps to native PDF text spans if intersected, else free-box!)
    if (tool === 'textMarkup' && markupDragRef.current) {
      const { start, current } = markupDragRef.current;
      markupDragRef.current = null;
      clearActiveOverlay();

      const rx = Math.min(start.x, current.x);
      const ry = Math.min(start.y, current.y);
      const rw = Math.abs(current.x - start.x);
      const rh = Math.abs(current.y - start.y);

      if (rw < 4 && rh < 4) return;

      const hitSpans = combinedTextSpans.filter(
        (s) =>
          s.x < rx + rw &&
          s.x + s.width > rx &&
          s.y < ry + rh &&
          s.y + s.height > ry
      );

      const rects: Rect2D[] =
        hitSpans.length > 0
          ? hitSpans.map((s) => ({ x: s.x, y: s.y, width: s.width, height: s.height }))
          : [{ x: rx, y: ry, width: Math.max(12, rw), height: Math.max(10, rh) }];

      const snippet = hitSpans.map((s) => s.str).join(' ').slice(0, 140);
      let bx = Infinity;
      let by = Infinity;
      let bmaxX = -Infinity;
      let bmaxY = -Infinity;
      for (const r of rects) {
        bx = Math.min(bx, r.x);
        by = Math.min(by, r.y);
        bmaxX = Math.max(bmaxX, r.x + r.width);
        bmaxY = Math.max(bmaxY, r.y + r.height);
      }

      const now = Date.now();
      const newMarkup: TextMarkupAnnotation = {
        id: `markup-${crypto.randomUUID()}`,
        type: 'textMarkup',
        markupVariant: toolSettings.textMarkupVariant,
        rects,
        color: toolSettings.markupColor,
        snippetText: snippet || undefined,
        x: bx,
        y: by,
        width: bmaxX - bx,
        height: bmaxY - by,
        rotation: 0,
        opacity: toolSettings.markupOpacity,
        locked: false,
        studyCategory: toolSettings.studyCategory,
        zIndex: maxZ + 1,
        createdAt: now,
        updatedAt: now,
      };
      onCommitPageAnnotations(page.id, (prev) => [...prev, newMarkup], true);
      return;
    }

    // 5. COMPLETE LASSO SELECTION
    if (tool === 'lasso' && lassoPointsRef.current.length > 2) {
      const poly = lassoPointsRef.current;
      lassoPointsRef.current = [];
      clearActiveOverlay();

      const matched = annotations.filter((item) => annotationIntersectsLasso(item, poly));
      const matchedIds = new Set<string>();
      for (const m of matched) {
        matchedIds.add(m.id);
        if (m.groupId) {
          annotations
            .filter((a) => a.groupId === m.groupId)
            .forEach((g) => matchedIds.add(g.id));
        }
      }
      onSelectIds(page.id, Array.from(matchedIds));
      return;
    }
    lassoPointsRef.current = [];

    // 6. COMPLETE TRANSFORM DRAG (Record history snapshot!)
    if (transformDragRef.current) {
      const drag = transformDragRef.current;
      transformDragRef.current = null;
      if (drag.hasMoved) {
        const currentAfter = annotations;
        onCommitPageAnnotations(
          page.id,
          (prev) => prev.map((it) => drag.initialItems.get(it.id) ?? it),
          false
        );
        onCommitPageAnnotations(page.id, () => currentAfter, true);
      }
      return;
    }

    // 7. COMPLETE MARQUEE SELECTION
    if (marqueeRef.current) {
      const { start, current } = marqueeRef.current;
      marqueeRef.current = null;
      clearActiveOverlay();

      const rx = Math.min(start.x, current.x);
      const ry = Math.min(start.y, current.y);
      const rw = Math.abs(current.x - start.x);
      const rh = Math.abs(current.y - start.y);

      if (rw > 4 || rh > 4) {
        const matched = annotations.filter(
          (item) =>
            !item.locked &&
            item.x < rx + rw &&
            item.x + item.width > rx &&
            item.y < ry + rh &&
            item.y + item.height > ry
        );
        onSelectIds(
          page.id,
          matched.map((m) => m.id)
        );
      }
    }
  };

  // Start Resize or Rotate Handle Drag
  const startHandleTransform = (
    e: React.PointerEvent,
    mode: 'resize' | 'rotate',
    handle?: ResizeHandleId
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectionBounds || selectedItems.length === 0) return;

    const unlocked = selectedItems.filter((i) => !i.locked);
    if (unlocked.length === 0) return;

    const pt = getPageCoordsFromClient(e.clientX, e.clientY);
    const map = new Map<string, AnnotationItem>();
    unlocked.forEach((u) => map.set(u.id, u));
    const centerPt = {
      x: selectionBounds.x + selectionBounds.width / 2,
      y: selectionBounds.y + selectionBounds.height / 2,
    };
    const startAngle =
      (Math.atan2(pt.y - centerPt.y, pt.x - centerPt.x) * 180) / Math.PI;

    transformDragRef.current = {
      mode,
      handle,
      startPt: { x: pt.x, y: pt.y },
      initialItems: map,
      initialGroupBox: { ...selectionBounds },
      centerPt,
      startAngle,
      hasMoved: false,
    };

    activePointerIdRef.current = e.pointerId;
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  // Handle clicking a Native PDF Text Span in "Edit PDF Text" mode!
  const handleEditNativePdfSpan = (span: PdfNativeTextSpan, e: React.MouseEvent) => {
    e.stopPropagation();
    // Check if we already created a patch over this span
    const existingPatch = annotations.find(
      (a): a is TextAnnotation =>
        a.type === 'text' &&
        Boolean(a.isPdfTextPatch) &&
        Math.abs(a.x - (span.x - 2)) < 8 &&
        Math.abs(a.y - (span.y - 2)) < 8
    );
    if (existingPatch) {
      onSelectIds(page.id, [existingPatch.id]);
      setEditingTextId(existingPatch.id);
      return;
    }

    const maxZ = annotations.reduce((m, a) => Math.max(m, a.zIndex), 0);
    const now = Date.now();
    const isAr = containsArabicScript(span.str);
    const patch: TextAnnotation = {
      id: `pdfpatch-${crypto.randomUUID()}`,
      type: 'text',
      x: Math.max(0, span.x - 3),
      y: Math.max(0, span.y - 2),
      width: Math.max(54, span.width + 16),
      height: Math.max(20, span.height + 6),
      rotation: 0,
      opacity: 1,
      locked: false,
      studyCategory: 'none',
      zIndex: maxZ + 1,
      createdAt: now,
      updatedAt: now,
      text: span.str,
      fontFamily: isAr ? '"Cairo", "Amiri", sans-serif' : '"Inter", system-ui, sans-serif',
      fontSize: Math.max(9, Math.round(span.fontSize)),
      fontWeight: span.fontName.toLowerCase().includes('bold') ? 'bold' : 'normal',
      fontStyle: span.fontName.toLowerCase().includes('italic') ? 'italic' : 'normal',
      textDecoration: 'none',
      textAlign: isAr ? 'right' : 'left',
      direction: isAr ? 'rtl' : 'ltr',
      color: '#111827',
      backgroundColor: page.paperColor || '#ffffff',
      backgroundOpacity: 1, // Opaque mask cleanly covers original PDF text!
      borderColor: 'transparent',
      borderWidth: 0,
      borderRadius: 2,
      isPdfTextPatch: true,
      originalPdfText: span.str,
    };

    onCommitPageAnnotations(page.id, (prev) => [...prev, patch], true);
    onSelectIds(page.id, [patch.id]);
    setEditingTextId(patch.id);
  };

  const isPanMode =
    viewMode === 'reading' || toolSettings.activeTool === 'hand';

  const cursorClass = useMemo(() => {
    if (viewMode === 'presentation') return 'cursor-crosshair';
    if (isPanMode) return 'cursor-grab active:cursor-grabbing';
    switch (toolSettings.activeTool) {
      case 'select':
        return 'cursor-default';
      case 'eraser':
        return 'cursor-none';
      case 'text':
      case 'editPdfText':
      case 'textMarkup':
        return 'cursor-text';
      default:
        return 'cursor-crosshair';
    }
  }, [viewMode, isPanMode, toolSettings.activeTool]);

  const domOverlayItems = useMemo(
    () =>
      annotations
        .filter((a) => a.type === 'text' || a.type === 'math' || a.type === 'stickyNote')
        .sort((a, b) => a.zIndex - b.zIndex),
    [annotations]
  );

  const allLocked = selectedItems.length > 0 && selectedItems.every((i) => i.locked);
  const canGroup = selectedItems.length >= 2;
  const hasGroup = selectedItems.some((i) => Boolean(i.groupId));
  const singleSelected = selectedItems.length === 1 ? selectedItems[0] : null;

  return (
    <div
      ref={containerRef}
      dir="ltr"
      data-page-index={pageIndex}
      style={{ width: cssWidth, height: cssHeight }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onPointerLeave={() => {
        if (toolSettings.activeTool === 'eraser' && activePointerIdRef.current === null) {
          clearActiveOverlay();
        }
      }}
      className={`relative mx-auto rounded-[3px] shadow-page dark:shadow-page-dark transition-shadow bg-white ${cursorClass} ${
        isPanMode ? 'ink-surface-pan' : 'ink-surface-active'
      }`}
    >
      {!isNearViewport ? (
        <div
          style={{ backgroundColor: page.paperColor || '#ffffff' }}
          className="w-full h-full flex items-center justify-center text-xs text-studio-400"
        >
          {t(language, 'page')} {pageIndex + 1}
        </div>
      ) : (
        <>
          {/* Layer 1A: PDF Vector Raster Canvas */}
          {page.sourceType === 'pdf' && (
            <canvas
              ref={pdfCanvasRef}
              style={{ width: cssWidth, height: cssHeight }}
              className="absolute inset-0 pointer-events-none rounded-[3px]"
            />
          )}

          {/* Layer 1B: Digital Notebook Paper Background / Ruling Overlay */}
          <canvas
            ref={paperCanvasRef}
            style={{ width: cssWidth, height: cssHeight }}
            className="absolute inset-0 pointer-events-none rounded-[3px]"
          />

          {/* Search Match Highlights */}
          {searchHighlightRects.length > 0 && (
            <div className="absolute inset-0 pointer-events-none">
              {searchHighlightRects.map((r, i) => (
                <div
                  key={i}
                  style={{
                    left: r.x * zoom,
                    top: r.y * zoom,
                    width: r.width * zoom,
                    height: r.height * zoom,
                  }}
                  className="absolute bg-amber-400/50 ring-2 ring-amber-500 rounded-sm animate-pulse"
                />
              ))}
            </div>
          )}

          {/* Layer 2: Committed Ink, Geometry, Markup & Images */}
          <canvas
            ref={committedCanvasRef}
            style={{ width: cssWidth, height: cssHeight }}
            className="absolute inset-0 pointer-events-none"
          />

          {/* Layer 3: Real-time 120Hz Active Stroke / Shape / Lasso / Laser Canvas */}
          <canvas
            ref={activeCanvasRef}
            style={{ width: cssWidth, height: cssHeight }}
            className="absolute inset-0 pointer-events-none z-20"
          />

          {/* Interactive PDF AcroForms Layer (TextFields, Multiline, Checkboxes, Radio, Dropdowns) */}
          {formWidgets.length > 0 && viewMode === 'normal' && (
            <div
              className={`absolute inset-0 z-15 ${
                toolSettings.activeTool === 'select' || toolSettings.activeTool === 'hand'
                  ? 'pointer-events-auto'
                  : 'pointer-events-none'
              }`}
            >
              {formWidgets.map((w) => {
                const currentVal =
                  doc.formValues && w.fieldName in doc.formValues
                    ? doc.formValues[w.fieldName]
                    : w.defaultValue;

                const commonStyle: React.CSSProperties = {
                  left: w.x * zoom,
                  top: w.y * zoom,
                  width: w.width * zoom,
                  height: w.height * zoom,
                  fontSize: Math.max(9, Math.min(14, w.height * 0.56)) * zoom,
                };

                if (w.fieldType === 'checkbox') {
                  const isChecked = currentVal === true || currentVal === 'true';
                  return (
                    <label
                      key={w.id}
                      style={commonStyle}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={w.fieldName}
                      className="absolute flex items-center justify-center bg-blue-500/8 hover:bg-blue-500/16 border border-blue-500/40 rounded-[3px] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={w.readOnly}
                        checked={isChecked}
                        onChange={(e) => onChangeFormField(w.fieldName, e.target.checked)}
                        className="w-[82%] h-[82%] accent-blue-600 cursor-pointer"
                      />
                    </label>
                  );
                }

                if (w.fieldType === 'radio') {
                  const isSelected = String(currentVal ?? '') === String(w.buttonValue ?? '');
                  return (
                    <label
                      key={w.id}
                      style={commonStyle}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={w.fieldName}
                      className="absolute flex items-center justify-center bg-blue-500/8 hover:bg-blue-500/16 border border-blue-500/40 rounded-full cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={`${doc.id}-${w.fieldName}`}
                        disabled={w.readOnly}
                        checked={isSelected}
                        onChange={() => onChangeFormField(w.fieldName, w.buttonValue || 'Yes')}
                        className="w-[80%] h-[80%] accent-blue-600 cursor-pointer"
                      />
                    </label>
                  );
                }

                if (w.fieldType === 'select') {
                  return (
                    <select
                      key={w.id}
                      disabled={w.readOnly}
                      value={String(currentVal ?? '')}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => onChangeFormField(w.fieldName, e.target.value)}
                      style={commonStyle}
                      className="absolute bg-blue-50/85 hover:bg-blue-50 focus:bg-white text-slate-900 border border-blue-500/45 focus:border-blue-600 rounded-[3px] px-1.5 outline-none select-text"
                    >
                      <option value="">—</option>
                      {(w.options || []).map((opt, idx) => (
                        <option key={`${opt.exportValue}-${idx}`} value={opt.exportValue}>
                          {opt.displayValue || opt.exportValue}
                        </option>
                      ))}
                    </select>
                  );
                }

                if (w.multiLine) {
                  return (
                    <textarea
                      key={w.id}
                      dir="auto"
                      readOnly={w.readOnly}
                      value={String(currentVal ?? '')}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => onChangeFormField(w.fieldName, e.target.value)}
                      style={commonStyle}
                      className="absolute bg-blue-50/75 hover:bg-blue-50/90 focus:bg-white text-slate-900 border border-blue-500/40 focus:border-blue-600 rounded-[3px] p-1.5 resize-none outline-none leading-snug select-text"
                    />
                  );
                }

                return (
                  <input
                    key={w.id}
                    type="text"
                    dir="auto"
                    readOnly={w.readOnly}
                    value={String(currentVal ?? '')}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => onChangeFormField(w.fieldName, e.target.value)}
                    style={commonStyle}
                    className="absolute bg-blue-50/75 hover:bg-blue-50/90 focus:bg-white text-slate-900 border border-blue-500/40 focus:border-blue-600 rounded-[3px] px-1.5 outline-none select-text"
                  />
                );
              })}
            </div>
          )}

          {/* Native & OCR PDF Text Inspection Layer (Active when 'editPdfText' is selected) */}
          {toolSettings.activeTool === 'editPdfText' && viewMode === 'normal' && (
            <div className="absolute inset-0 z-25">
              {combinedTextSpans.map((span) => (
                <button
                  key={span.id}
                  type="button"
                  title={`${t(language, 'editText')}: "${span.str}"`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => handleEditNativePdfSpan(span, e)}
                  style={{
                    left: span.x * zoom,
                    top: span.y * zoom,
                    width: span.width * zoom,
                    height: span.height * zoom,
                  }}
                  className="absolute border border-dashed border-blue-500/45 bg-blue-500/5 hover:bg-blue-500/18 hover:border-blue-600 rounded-[2px] transition-colors text-left"
                />
              ))}
            </div>
          )}

          {/* Layer 4: Interactive DOM Annotations (Text Boxes, PDF Patches, KaTeX Math, Sticky Notes) */}
          <div className="absolute inset-0 z-10 pointer-events-none">
            {domOverlayItems.map((item) => {
              const isSelected = selectedIds.includes(item.id);
              const catMeta = STUDY_CATEGORY_META[item.studyCategory || 'none'];

              if (item.type === 'text') {
                const isEditing = editingTextId === item.id;
                return (
                  <div
                    key={item.id}
                    style={{
                      left: item.x * zoom,
                      top: item.y * zoom,
                      width: item.width * zoom,
                      minHeight: item.height * zoom,
                      transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                      opacity: item.opacity,
                      backgroundColor:
                        item.backgroundOpacity > 0
                          ? `color-mix(in srgb, ${item.backgroundColor} ${Math.round(
                              item.backgroundOpacity * 100
                            )}%, transparent)`
                          : 'transparent',
                      border:
                        item.borderWidth > 0
                          ? `${item.borderWidth * zoom}px solid ${item.borderColor}`
                          : undefined,
                      borderRadius: (item.borderRadius || 0) * zoom,
                      padding: (item.isPdfTextPatch ? 1.5 : 6) * zoom,
                    }}
                    onDoubleClick={(e) => {
                      if (item.locked || viewMode !== 'normal') return;
                      e.stopPropagation();
                      onSelectIds(page.id, [item.id]);
                      setEditingTextId(item.id);
                    }}
                    className={`absolute ${
                      isEditing || toolSettings.activeTool === 'select'
                        ? 'pointer-events-auto'
                        : 'pointer-events-none'
                    } ${isEditing ? 'ring-2 ring-blue-500 shadow-lg z-30' : ''}`}
                  >
                    {item.studyCategory !== 'none' && (
                      <span
                        style={{ backgroundColor: catMeta.color }}
                        className="absolute -top-1.5 -right-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-white"
                      />
                    )}
                    {isEditing ? (
                      <textarea
                        autoFocus
                        dir={item.direction}
                        value={item.text}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const val = e.target.value;
                          const lineCount = Math.max(1, val.split('\n').length);
                          const minH = Math.max(
                            item.height,
                            lineCount * item.fontSize * 1.35 + (item.isPdfTextPatch ? 4 : 14)
                          );
                          onCommitPageAnnotations(
                            page.id,
                            (prev) =>
                              prev.map((a) =>
                                a.id === item.id && a.type === 'text'
                                  ? { ...a, text: val, height: minH, updatedAt: Date.now() }
                                  : a
                              ),
                            true
                          );
                        }}
                        style={{
                          fontFamily: item.fontFamily,
                          fontSize: item.fontSize * zoom,
                          fontWeight: item.fontWeight,
                          fontStyle: item.fontStyle,
                          textDecoration: item.textDecoration,
                          textAlign: item.textAlign,
                          color: item.color,
                          lineHeight: 1.28,
                        }}
                        className="w-full h-full min-h-[1.4em] bg-transparent outline-none resize-none overflow-hidden select-text"
                      />
                    ) : (
                      <div
                        dir={item.direction}
                        style={{
                          fontFamily: item.fontFamily,
                          fontSize: item.fontSize * zoom,
                          fontWeight: item.fontWeight,
                          fontStyle: item.fontStyle,
                          textDecoration: item.textDecoration,
                          textAlign: item.textAlign,
                          color: item.color,
                          lineHeight: 1.28,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.text}
                      </div>
                    )}
                  </div>
                );
              }

              if (item.type === 'math') {
                const html = katex.renderToString(item.latex || 'x', {
                  throwOnError: false,
                  displayMode: true,
                });
                return (
                  <div
                    key={item.id}
                    style={{
                      left: item.x * zoom,
                      top: item.y * zoom,
                      width: item.width * zoom,
                      height: item.height * zoom,
                      transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                      opacity: item.opacity,
                      color: item.color,
                      fontSize: item.fontSize * zoom,
                      backgroundColor:
                        item.backgroundOpacity > 0
                          ? `color-mix(in srgb, ${item.backgroundColor} ${Math.round(
                              item.backgroundOpacity * 100
                            )}%, transparent)`
                          : 'transparent',
                    }}
                    onDoubleClick={(e) => {
                      if (item.locked || viewMode !== 'normal') return;
                      e.stopPropagation();
                      onRequestMathModal(page.id, item.x, item.y, item);
                    }}
                    className={`absolute flex items-center justify-center rounded-md px-2 overflow-visible ${
                      toolSettings.activeTool === 'select'
                        ? 'pointer-events-auto cursor-move'
                        : 'pointer-events-none'
                    }`}
                  >
                    <div
                      className="pointer-events-none"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  </div>
                );
              }

              if (item.type === 'stickyNote') {
                return (
                  <div
                    key={item.id}
                    style={{
                      left: item.x * zoom,
                      top: item.y * zoom,
                    }}
                    className="absolute pointer-events-auto z-20"
                  >
                    {/* Pin Button */}
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        if (toolSettings.activeTool === 'select') return;
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectIds(page.id, [item.id]);
                        onCommitPageAnnotations(
                          page.id,
                          (prev) =>
                            prev.map((a) =>
                              a.id === item.id && a.type === 'stickyNote'
                                ? { ...a, expanded: !a.expanded }
                                : a
                            ),
                          false
                        );
                      }}
                      style={{ backgroundColor: item.noteColor }}
                      className={`w-7 h-7 rounded-t-lg rounded-br-lg rounded-bl-xs shadow-md border border-black/15 flex items-center justify-center text-slate-900 hover:scale-105 transition-transform ${
                        isSelected ? 'ring-2 ring-blue-600' : ''
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>

                    {/* Expandable Sticky Note Card */}
                    {item.expanded && viewMode !== 'presentation' && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{ backgroundColor: item.noteColor }}
                        className="mt-1.5 w-60 rounded-xl shadow-floating border border-black/15 p-3 text-slate-900 select-text"
                      >
                        <div className="flex items-center justify-between gap-1 pb-1.5 mb-1.5 border-b border-black/10">
                          <input
                            type="text"
                            value={item.title}
                            placeholder={t(language, 'stickyTitlePlaceholder')}
                            onChange={(e) => {
                              const val = e.target.value;
                              onCommitPageAnnotations(
                                page.id,
                                (prev) =>
                                  prev.map((a) =>
                                    a.id === item.id && a.type === 'stickyNote'
                                      ? { ...a, title: val, updatedAt: Date.now() }
                                      : a
                                  ),
                                true
                              );
                            }}
                            className="bg-transparent font-semibold text-xs outline-none w-full placeholder:text-slate-600/60"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onCommitPageAnnotations(
                                page.id,
                                (prev) =>
                                  prev.map((a) =>
                                    a.id === item.id && a.type === 'stickyNote'
                                      ? { ...a, expanded: false }
                                      : a
                                  ),
                                false
                              )
                            }
                            className="p-0.5 rounded hover:bg-black/10 text-slate-700"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={item.content}
                          placeholder={t(language, 'stickyBodyPlaceholder')}
                          onChange={(e) => {
                            const val = e.target.value;
                            onCommitPageAnnotations(
                              page.id,
                              (prev) =>
                                prev.map((a) =>
                                  a.id === item.id && a.type === 'stickyNote'
                                    ? { ...a, content: val, updatedAt: Date.now() }
                                    : a
                                ),
                              true
                            );
                          }}
                          className="w-full bg-transparent text-xs leading-relaxed outline-none resize-none placeholder:text-slate-600/60"
                        />
                      </div>
                    )}
                  </div>
                );
              }

              return null;
            })}
          </div>

          {/* Smart Selection Bounding Box + 8 Resize Handles + Rotation Knob + Floating Action Bar */}
          {selectionBounds && viewMode === 'normal' && !editingTextId && (
            <div
              style={{
                left: selectionBounds.x * zoom,
                top: selectionBounds.y * zoom,
                width: selectionBounds.width * zoom,
                height: selectionBounds.height * zoom,
                transform:
                  singleSelected && singleSelected.rotation
                    ? `rotate(${singleSelected.rotation}deg)`
                    : undefined,
              }}
              className={`absolute z-30 pointer-events-none border-[1.5px] ${
                allLocked ? 'border-amber-500 border-dashed' : 'border-blue-500'
              }`}
            >
              {/* Rotation Knob */}
              {!allLocked && (
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-auto">
                  <button
                    type="button"
                    title="Rotate (Hold Shift to snap 15°)"
                    onPointerDown={(e) => startHandleTransform(e, 'rotate')}
                    className="w-5 h-5 rounded-full bg-white dark:bg-studio-800 border-2 border-blue-500 shadow flex items-center justify-center text-blue-600 cursor-grab active:cursor-grabbing"
                  >
                    <RotateCw className="w-2.5 h-2.5" />
                  </button>
                  <div className="w-[1.5px] h-2 bg-blue-500" />
                </div>
              )}

              {/* 8 Resize Handles */}
              {!allLocked &&
                (
                  [
                    { id: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { id: 'n', pos: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { id: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { id: 'e', pos: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                    { id: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    { id: 's', pos: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { id: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { id: 'w', pos: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                  ] as const
                ).map((h) => (
                  <div
                    key={h.id}
                    onPointerDown={(e) => startHandleTransform(e, 'resize', h.id)}
                    className={`absolute w-3 h-3 rounded-full bg-white border-2 border-blue-600 shadow-xs pointer-events-auto ${h.pos}`}
                  />
                ))}

              {/* Contextual Floating Selection Action Bar */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  transform:
                    singleSelected && singleSelected.rotation
                      ? `rotate(${-singleSelected.rotation}deg)`
                      : undefined,
                }}
                className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 ${
                  selectionBounds.y * zoom < 68 ? '-bottom-12' : '-top-14'
                } flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-studio-900/95 text-white shadow-floating border border-white/10 whitespace-nowrap`}
              >
                {singleSelected?.type === 'text' && !allLocked && (
                  <button
                    type="button"
                    onClick={() => setEditingTextId(singleSelected.id)}
                    className="px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                    <span>{t(language, 'editText')}</span>
                  </button>
                )}
                {singleSelected?.type === 'math' && !allLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestMathModal(page.id, singleSelected.x, singleSelected.y, singleSelected)
                    }
                    className="px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                    <span>{t(language, 'editEquation')}</span>
                  </button>
                )}

                <button
                  type="button"
                  title={t(language, 'duplicate')}
                  onClick={onDuplicateSelected}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title={t(language, 'copy')}
                  onClick={onCopySelected}
                  className="px-1.5 py-1 rounded-lg hover:bg-white/15 text-[10px] font-mono"
                >
                  ⌘C
                </button>

                {canGroup && (
                  <button
                    type="button"
                    title={t(language, 'group')}
                    onClick={onGroupSelected}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-blue-300"
                  >
                    <Group className="w-3.5 h-3.5" />
                  </button>
                )}
                {hasGroup && (
                  <button
                    type="button"
                    title={t(language, 'ungroup')}
                    onClick={onUngroupSelected}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-amber-300"
                  >
                    <Ungroup className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  title={t(language, 'bringForward')}
                  onClick={() => onLayerOrderSelected('forward')}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>

                {/* Study Category Tag Popover */}
                <div className="relative">
                  <button
                    type="button"
                    title={t(language, 'studyTag')}
                    onClick={() => setShowTagMenu((s) => !s)}
                    className="p-1.5 rounded-lg hover:bg-white/15"
                  >
                    <Tag className="w-3.5 h-3.5 text-emerald-400" />
                  </button>
                  {showTagMenu && (
                    <div className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 bg-studio-900 border border-white/15 rounded-xl p-1.5 shadow-floating flex flex-col gap-0.5 min-w-[132px] z-50">
                      {(Object.keys(STUDY_CATEGORY_META) as StudyCategory[]).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            onSetCategorySelected(cat);
                            setShowTagMenu(false);
                          }}
                          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white/10 text-[11px] text-left"
                        >
                          <span
                            style={{ backgroundColor: STUDY_CATEGORY_META[cat].color }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                          <span>{t(language, STUDY_CATEGORY_META[cat].labelKey)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  title={allLocked ? t(language, 'unlock') : t(language, 'lock')}
                  onClick={onToggleLockSelected}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  {allLocked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" />
                  )}
                </button>

                {!allLocked && (
                  <button
                    type="button"
                    title={t(language, 'delete')}
                    onClick={onDeleteSelected}
                    className="p-1.5 rounded-lg hover:bg-red-500/25 text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Subtle Page Footer Badge (Bookmark + Custom Label) */}
          {(page.bookmarked || page.label) && viewMode !== 'presentation' && (
            <div className="absolute top-2.5 right-3 pointer-events-none flex items-center gap-1.5 z-10">
              {page.label && (
                <span className="px-2 py-0.5 rounded-md bg-studio-900/75 text-white text-[10px] font-medium backdrop-blur-xs">
                  {page.label}
                </span>
              )}
              {page.bookmarked && (
                <span
                  style={{ backgroundColor: page.bookmarkColor || '#ef4444' }}
                  className="w-3 h-5 rounded-b-sm shadow-xs"
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
