import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Bold,
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  FileEdit,
  GripHorizontal,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Lasso,
  Minus,
  MousePointer2,
  Move,
  Pencil,
  PenTool,
  Redo2,
  Ruler,
  Settings2,
  Shapes,
  Sigma,
  Sparkles,
  Square,
  Stamp,
  StickyNote,
  Strikethrough,
  Triangle,
  Type,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  EraserVariant,
  HighlighterVariant,
  Language,
  MarkerVariant,
  MeasurementUnit,
  PencilVariant,
  PenVariant,
  PrimaryToolId,
  ShapeVariant,
  StudyCategory,
  TextMarkupVariant,
  ToolbarDock,
  ToolSettings,
} from '../types/studio';
import { t, TranslationKey } from '../i18n/translations';
import {
  DEFAULT_TOOL_ORDER,
  FONT_FAMILIES,
  HIGHLIGHTER_PALETTE,
  INK_COLOR_PALETTE,
  STICKY_NOTE_COLORS,
  STUDY_CATEGORY_META,
} from '../constants/defaults';

interface FloatingToolbarProps {
  language: Language;
  toolSettings: ToolSettings;
  onUpdateSettings: (patch: Partial<ToolSettings>) => void;
  onAddRecentColor: (color: string) => void;
  toolOrder: PrimaryToolId[];
  onChangeToolOrder: (order: PrimaryToolId[]) => void;
  dock: ToolbarDock;
  onChangeDock: (dock: ToolbarDock) => void;
  floatingPos: { x: number; y: number };
  onChangeFloatingPos: (pos: { x: number; y: number }) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTriggerImageUpload: () => void;
  onOpenSignatureModal: () => void;
}

const TOOL_ICON_MAP: Record<PrimaryToolId, React.ComponentType<{ className?: string }>> = {
  select: MousePointer2,
  hand: Hand,
  pencil: Pencil,
  pen: PenTool,
  marker: Brush,
  highlighter: Highlighter,
  eraser: Eraser,
  lasso: Lasso,
  shapes: Shapes,
  text: Type,
  editPdfText: FileEdit,
  textMarkup: Underline,
  stickyNote: StickyNote,
  math: Sigma,
  image: ImageIcon,
  signature: Stamp,
};

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  language,
  toolSettings,
  onUpdateSettings,
  onAddRecentColor,
  toolOrder,
  onChangeToolOrder,
  dock,
  onChangeDock,
  floatingPos,
  onChangeFloatingPos,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTriggerImageUpload,
  onOpenSignatureModal,
}) => {
  const [popoverOpen, setPopoverOpen] = useState<boolean>(false);
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const isVertical = dock === 'left' || dock === 'right';
  const activeTool = toolSettings.activeTool;

  const hasContextualSettings = [
    'pencil',
    'pen',
    'marker',
    'highlighter',
    'eraser',
    'shapes',
    'text',
    'textMarkup',
    'stickyNote',
  ].includes(activeTool);

  const handleSelectTool = (id: PrimaryToolId) => {
    if (id === 'image') {
      onUpdateSettings({ activeTool: 'image' });
      onTriggerImageUpload();
      setPopoverOpen(false);
      return;
    }

    if (id === 'signature') {
      onUpdateSettings({ activeTool: 'select' });
      onOpenSignatureModal();
      setPopoverOpen(false);
      return;
    }

    if (activeTool === id) {
      if (hasContextualSettings) {
        setPopoverOpen((prev) => !prev);
      }
    } else {
      onUpdateSettings({ activeTool: id });
      const needsPopover = [
        'pencil',
        'pen',
        'marker',
        'highlighter',
        'eraser',
        'shapes',
        'text',
        'textMarkup',
        'stickyNote',
      ].includes(id);
      setPopoverOpen(needsPopover);
    }
    setCustomizeOpen(false);
  };

  const handleDragGripDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    if (dock !== 'floating') {
      onChangeDock('floating');
    }
    dragOffsetRef.current = {
      dx: e.clientX - floatingPos.x,
      dy: e.clientY - floatingPos.y,
    };
  };

  const handleDragGripMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragOffsetRef.current) return;
    const nx = Math.max(12, Math.min(window.innerWidth - 120, e.clientX - dragOffsetRef.current.dx));
    const ny = Math.max(56, Math.min(window.innerHeight - 68, e.clientY - dragOffsetRef.current.dy));
    onChangeFloatingPos({ x: nx, y: ny });
  };

  const handleDragGripUp = () => {
    dragOffsetRef.current = null;
  };

  const moveToolInOrder = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= toolOrder.length) return;
    const copy = [...toolOrder];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    onChangeToolOrder(copy);
  };

  // Determine active color badge for tool button dot
  const getToolAccentDot = (id: PrimaryToolId): string | null => {
    switch (id) {
      case 'pencil':
        return toolSettings.pencilColor;
      case 'pen':
        return toolSettings.penColor;
      case 'marker':
        return toolSettings.markerColor;
      case 'highlighter':
        return toolSettings.highlighterColor;
      case 'shapes':
        return toolSettings.shapeStrokeColor;
      case 'text':
        return toolSettings.textColor;
      case 'textMarkup':
        return toolSettings.markupColor;
      case 'stickyNote':
        return toolSettings.stickyColor;
      default:
        return null;
    }
  };

  const dockContainerPosition = (() => {
    if (dock === 'bottom') return 'floating-dock-bottom left-1/2 -translate-x-1/2';
    if (dock === 'top') return 'top-3 left-1/2 -translate-x-1/2';
    if (dock === 'left') return 'left-2 sm:left-3 top-1/2 -translate-y-1/2';
    if (dock === 'right') return 'right-2 sm:right-3 top-1/2 -translate-y-1/2';
    return '';
  })();

  const popoverAnchorClasses = (() => {
    if (dock === 'bottom') return 'bottom-full mb-2.5 left-1/2 -translate-x-1/2';
    if (dock === 'top') return 'top-full mt-2.5 left-1/2 -translate-x-1/2';
    if (dock === 'left') return 'left-full ml-2.5 top-1/2 -translate-y-1/2';
    if (dock === 'right') return 'right-full mr-2.5 top-1/2 -translate-y-1/2';
    return floatingPos.y > window.innerHeight * 0.55
      ? 'bottom-full mb-2.5 left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0'
      : 'top-full mt-2.5 left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0';
  })();

  const renderColorSection = (
    currentColor: string,
    palette: string[],
    onPick: (c: string) => void
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-studio-500 dark:text-studio-400">
          {t(language, 'strokeColor')}
        </span>
        <label className="flex items-center gap-1.5 text-[11px] text-blue-600 dark:text-blue-400 cursor-pointer font-medium">
          <span>{t(language, 'customColor')}</span>
          <input
            type="color"
            value={currentColor === 'transparent' ? '#2563eb' : currentColor}
            onChange={(e) => {
              onPick(e.target.value);
              onAddRecentColor(e.target.value);
            }}
            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {palette.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              onPick(c);
              onAddRecentColor(c);
            }}
            style={{ backgroundColor: c }}
            className={`w-6 h-6 rounded-full border border-black/15 dark:border-white/20 transition-transform hover:scale-110 flex items-center justify-center ${
              currentColor.toLowerCase() === c.toLowerCase()
                ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-white dark:ring-offset-studio-900 scale-105'
                : ''
            }`}
          >
            {currentColor.toLowerCase() === c.toLowerCase() && (
              <Check
                className={`w-3 h-3 ${
                  c === '#ffffff' || c === '#fde047' || c === '#fef08a'
                    ? 'text-slate-900'
                    : 'text-white'
                }`}
              />
            )}
          </button>
        ))}
      </div>
      {toolSettings.recentColors.length > 0 && (
        <div className="flex items-center gap-1.5 pt-1">
          <span className="text-[10px] text-studio-400">{t(language, 'recentColors')}:</span>
          {toolSettings.recentColors.slice(0, 6).map((rc) => (
            <button
              key={rc}
              type="button"
              onClick={() => onPick(rc)}
              style={{ backgroundColor: rc }}
              className="w-4 h-4 rounded-full border border-black/20 hover:scale-110 transition-transform"
            />
          ))}
        </div>
      )}
    </div>
  );

  const renderSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    unitSuffix: string,
    onChange: (v: number) => void
  ) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-studio-500 dark:text-studio-400 font-medium">{label}</span>
        <span className="font-mono text-studio-700 dark:text-studio-200">
          {value}
          {unitSuffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-blue-600 h-1.5 bg-studio-200 dark:bg-studio-700 rounded-lg cursor-pointer"
      />
    </div>
  );

  const renderStudyCategoryRow = () => (
    <div className="pt-2 border-t border-studio-200/80 dark:border-studio-800 space-y-1.5">
      <span className="text-[10px] uppercase tracking-wider text-studio-400 font-semibold">
        {t(language, 'studyTag')}
      </span>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(STUDY_CATEGORY_META) as StudyCategory[]).map((cat) => {
          const active = toolSettings.studyCategory === cat;
          const meta = STUDY_CATEGORY_META[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onUpdateSettings({ studyCategory: cat })}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium flex items-center gap-1 border transition-colors ${
                active
                  ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-300'
                  : 'border-studio-200 dark:border-studio-700 text-studio-600 dark:text-studio-300 hover:bg-studio-100 dark:hover:bg-studio-800'
              }`}
            >
              <span
                style={{ backgroundColor: meta.color }}
                className="w-2 h-2 rounded-full"
              />
              <span>{t(language, meta.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      style={
        dock === 'floating'
          ? {
              left: Math.max(8, Math.min(floatingPos.x, window.innerWidth - 76)),
              top: Math.max(56, Math.min(floatingPos.y, window.innerHeight - 68)),
            }
          : undefined
      }
      className={`fixed z-40 ${dockContainerPosition} max-w-[calc(100vw-16px)]`}
    >
      {/* Contextual Tool Settings Popover */}
      {popoverOpen && hasContextualSettings && !customizeOpen && (
        <div
          className={`absolute ${popoverAnchorClasses} w-[min(320px,calc(100vw-20px))] max-h-[62dvh] sm:max-h-[72vh] overflow-y-auto studio-glass bg-white/95 dark:bg-studio-900/95 border border-studio-200/90 dark:border-studio-700/80 rounded-2xl shadow-floating dark:shadow-floating-dark p-3.5 sm:p-4 space-y-3 text-studio-900 dark:text-studio-100`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-studio-200/80 dark:border-studio-800">
            <span className="text-xs font-semibold tracking-tight">
              {t(language, `tool_${activeTool}` as TranslationKey)}
            </span>
            <button
              type="button"
              onClick={() => setPopoverOpen(false)}
              className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800 text-studio-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* PENCIL SETTINGS */}
          {activeTool === 'pencil' && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'realistic-pencil', label: 'realisticPencil' },
                    { id: 'mechanical-pencil', label: 'mechanicalPencil' },
                    { id: 'graphite-pencil', label: 'graphitePencil' },
                  ] as { id: PencilVariant; label: TranslationKey }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ pencilVariant: v.id })}
                    className={`px-2 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.pencilVariant === v.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, v.label)}
                  </button>
                ))}
              </div>
              {renderColorSection(toolSettings.pencilColor, INK_COLOR_PALETTE, (c) =>
                onUpdateSettings({ pencilColor: c })
              )}
              {renderSlider(
                t(language, 'thickness'),
                toolSettings.pencilThickness,
                1,
                18,
                0.5,
                ' pt',
                (v) => onUpdateSettings({ pencilThickness: v })
              )}
              {renderSlider(
                t(language, 'opacity'),
                Math.round(toolSettings.pencilOpacity * 100),
                10,
                100,
                5,
                '%',
                (v) => onUpdateSettings({ pencilOpacity: v / 100 })
              )}
              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t(language, 'smartShape')}</span>
                </div>
                <input
                  type="checkbox"
                  checked={toolSettings.smartShapeRecognition}
                  onChange={(e) =>
                    onUpdateSettings({ smartShapeRecognition: e.target.checked })
                  }
                  className="accent-blue-600 w-4 h-4 rounded"
                />
              </label>
              {renderStudyCategoryRow()}
            </>
          )}

          {/* PEN SETTINGS */}
          {activeTool === 'pen' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'fineliner', label: 'fineliner' },
                    { id: 'ballpoint', label: 'ballpoint' },
                    { id: 'fountain-pen', label: 'fountainPen' },
                    { id: 'calligraphy-pen', label: 'calligraphyPen' },
                    { id: 'marker-pen', label: 'markerPen' },
                  ] as { id: PenVariant; label: TranslationKey }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ penVariant: v.id })}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.penVariant === v.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, v.label)}
                  </button>
                ))}
              </div>

              {/* Live Stroke Curve Preview */}
              <div className="h-10 rounded-xl bg-studio-50 dark:bg-studio-950 border border-studio-200/70 dark:border-studio-800 flex items-center justify-center px-4">
                <svg viewBox="0 0 220 32" className="w-full h-7 overflow-visible">
                  <path
                    d="M 12 22 Q 65 4, 110 16 T 208 12"
                    fill="none"
                    stroke={toolSettings.penColor}
                    strokeWidth={Math.min(18, toolSettings.penThickness * 1.4)}
                    strokeOpacity={toolSettings.penOpacity}
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              {renderColorSection(toolSettings.penColor, INK_COLOR_PALETTE, (c) =>
                onUpdateSettings({ penColor: c })
              )}
              {renderSlider(
                t(language, 'thickness'),
                toolSettings.penThickness,
                0.8,
                24,
                0.4,
                ' pt',
                (v) => onUpdateSettings({ penThickness: v })
              )}
              {renderSlider(
                t(language, 'opacity'),
                Math.round(toolSettings.penOpacity * 100),
                10,
                100,
                5,
                '%',
                (v) => onUpdateSettings({ penOpacity: v / 100 })
              )}
              {toolSettings.penVariant === 'calligraphy-pen' &&
                renderSlider(
                  t(language, 'nibAngle'),
                  toolSettings.calligraphyAngle,
                  0,
                  90,
                  5,
                  '°',
                  (v) => onUpdateSettings({ calligraphyAngle: v })
                )}
              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t(language, 'smartShape')}</span>
                </div>
                <input
                  type="checkbox"
                  checked={toolSettings.smartShapeRecognition}
                  onChange={(e) =>
                    onUpdateSettings({ smartShapeRecognition: e.target.checked })
                  }
                  className="accent-blue-600 w-4 h-4 rounded"
                />
              </label>
              {renderStudyCategoryRow()}
            </>
          )}

          {/* MARKERS & ARTISTIC BRUSHES */}
          {activeTool === 'marker' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'colored-brush', label: 'coloredBrush' },
                    { id: 'paintbrush', label: 'paintbrush' },
                    { id: 'whiteboard-marker', label: 'whiteboardMarker' },
                    { id: 'neon-pen', label: 'neonPen' },
                  ] as { id: MarkerVariant; label: TranslationKey }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ markerVariant: v.id })}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.markerVariant === v.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, v.label)}
                  </button>
                ))}
              </div>
              {renderColorSection(toolSettings.markerColor, INK_COLOR_PALETTE, (c) =>
                onUpdateSettings({ markerColor: c })
              )}
              {renderSlider(
                t(language, 'thickness'),
                toolSettings.markerThickness,
                2,
                38,
                1,
                ' pt',
                (v) => onUpdateSettings({ markerThickness: v })
              )}
              {renderSlider(
                t(language, 'opacity'),
                Math.round(toolSettings.markerOpacity * 100),
                10,
                100,
                5,
                '%',
                (v) => onUpdateSettings({ markerOpacity: v / 100 })
              )}
              {renderStudyCategoryRow()}
            </>
          )}

          {/* HIGHLIGHTER */}
          {activeTool === 'highlighter' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'highlighter-freehand', label: 'freehandHighlighter' },
                    { id: 'highlighter-straight', label: 'straightHighlighter' },
                  ] as { id: HighlighterVariant; label: TranslationKey }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ highlighterVariant: v.id })}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.highlighterVariant === v.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, v.label)}
                  </button>
                ))}
              </div>
              {renderColorSection(toolSettings.highlighterColor, HIGHLIGHTER_PALETTE, (c) =>
                onUpdateSettings({ highlighterColor: c })
              )}
              {renderSlider(
                t(language, 'thickness'),
                toolSettings.highlighterThickness,
                6,
                44,
                1,
                ' pt',
                (v) => onUpdateSettings({ highlighterThickness: v })
              )}
              {renderSlider(
                t(language, 'opacity'),
                Math.round(toolSettings.highlighterOpacity * 100),
                15,
                85,
                5,
                '%',
                (v) => onUpdateSettings({ highlighterOpacity: v / 100 })
              )}
              {renderStudyCategoryRow()}
            </>
          )}

          {/* ERASER */}
          {activeTool === 'eraser' && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'pixel', label: 'pixelEraser' },
                    { id: 'stroke', label: 'strokeEraser' },
                    { id: 'object', label: 'objectEraser' },
                  ] as { id: EraserVariant; label: TranslationKey }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSettings({ eraserVariant: v.id })}
                    className={`px-2 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.eraserVariant === v.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, v.label)}
                  </button>
                ))}
              </div>
              {renderSlider(
                t(language, 'thickness'),
                toolSettings.eraserSize,
                4,
                60,
                2,
                ' pt',
                (v) => onUpdateSettings({ eraserSize: v })
              )}
            </>
          )}

          {/* SHAPES & CALIBRATED MEASUREMENT */}
          {activeTool === 'shapes' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'line', label: 'shape_line', icon: Minus },
                    { id: 'arrow', label: 'shape_arrow', icon: ArrowUpRight },
                    { id: 'rectangle', label: 'shape_rectangle', icon: Square },
                    { id: 'rounded-rectangle', label: 'shape_rounded', icon: Square },
                    { id: 'circle', label: 'shape_circle', icon: Circle },
                    { id: 'ellipse', label: 'shape_ellipse', icon: Circle },
                    { id: 'triangle', label: 'shape_triangle', icon: Triangle },
                    { id: 'polygon', label: 'shape_polygon', icon: Shapes },
                    { id: 'freeform', label: 'shape_freeform', icon: PenTool },
                    { id: 'measurement', label: 'shape_measurement', icon: Ruler },
                  ] as { id: ShapeVariant; label: TranslationKey; icon: React.ComponentType<{ className?: string }> }[]
                ).map((s) => {
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdateSettings({ shapeVariant: s.id })}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border flex items-center gap-1.5 transition-all ${
                        toolSettings.shapeVariant === s.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t(language, s.label)}</span>
                    </button>
                  );
                })}
              </div>

              {renderColorSection(toolSettings.shapeStrokeColor, INK_COLOR_PALETTE, (c) =>
                onUpdateSettings({ shapeStrokeColor: c })
              )}

              {!['line', 'arrow', 'measurement'].includes(toolSettings.shapeVariant) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-studio-500 dark:text-studio-400 font-medium">
                      {t(language, 'fillColor')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ shapeFillOpacity: 0 })}
                        className={`px-2 py-0.5 rounded text-[10px] border ${
                          toolSettings.shapeFillOpacity === 0
                            ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                            : 'border-studio-300 dark:border-studio-700'
                        }`}
                      >
                        {t(language, 'transparent')}
                      </button>
                      <input
                        type="color"
                        value={toolSettings.shapeFillColor}
                        onChange={(e) =>
                          onUpdateSettings({
                            shapeFillColor: e.target.value,
                            shapeFillOpacity: Math.max(0.2, toolSettings.shapeFillOpacity),
                          })
                        }
                        className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                    </div>
                  </div>
                  {renderSlider(
                    t(language, 'fillOpacity'),
                    Math.round(toolSettings.shapeFillOpacity * 100),
                    0,
                    100,
                    5,
                    '%',
                    (v) => onUpdateSettings({ shapeFillOpacity: v / 100 })
                  )}
                </div>
              )}

              {renderSlider(
                t(language, 'thickness'),
                toolSettings.shapeStrokeWidth,
                1,
                16,
                0.5,
                ' pt',
                (v) => onUpdateSettings({ shapeStrokeWidth: v })
              )}

              {toolSettings.shapeVariant === 'polygon' &&
                renderSlider(
                  t(language, 'polygonSides'),
                  toolSettings.polygonSides,
                  3,
                  10,
                  1,
                  '',
                  (v) => onUpdateSettings({ polygonSides: v })
                )}

              {toolSettings.shapeVariant === 'measurement' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-studio-400 mb-1">
                      {t(language, 'unit')}
                    </label>
                    <select
                      value={toolSettings.measurementUnit}
                      onChange={(e) =>
                        onUpdateSettings({
                          measurementUnit: e.target.value as MeasurementUnit,
                        })
                      }
                      className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1 text-xs"
                    >
                      <option value="mm">mm (Millimeters)</option>
                      <option value="cm">cm (Centimeters)</option>
                      <option value="in">in (Inches)</option>
                      <option value="pt">pt (PDF Points)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-studio-400 mb-1">
                      {t(language, 'scale')}
                    </label>
                    <select
                      value={toolSettings.measurementScale}
                      onChange={(e) =>
                        onUpdateSettings({ measurementScale: parseFloat(e.target.value) })
                      }
                      className="w-full rounded-lg bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2 py-1 text-xs"
                    >
                      <option value={1}>1 : 1 (Actual)</option>
                      <option value={10}>1 : 10</option>
                      <option value={50}>1 : 50</option>
                      <option value={100}>1 : 100</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={toolSettings.shapeDashed}
                    onChange={(e) => onUpdateSettings({ shapeDashed: e.target.checked })}
                    className="accent-blue-600"
                  />
                  <span>{t(language, 'dashedLine')}</span>
                </label>
                {toolSettings.shapeVariant === 'arrow' && (
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={toolSettings.doubleArrow}
                      onChange={(e) => onUpdateSettings({ doubleArrow: e.target.checked })}
                      className="accent-blue-600"
                    />
                    <span>{t(language, 'doubleArrow')}</span>
                  </label>
                )}
              </div>
              {renderStudyCategoryRow()}
            </>
          )}

          {/* TEXT BOX TYPOGRAPHY */}
          {activeTool === 'text' && (
            <>
              <div>
                <label className="block text-[11px] text-studio-500 dark:text-studio-400 mb-1 font-medium">
                  {t(language, 'fontFamily')}
                </label>
                <select
                  value={toolSettings.textFontFamily}
                  onChange={(e) => onUpdateSettings({ textFontFamily: e.target.value })}
                  className="w-full rounded-xl bg-studio-100 dark:bg-studio-800 border border-studio-200 dark:border-studio-700 px-2.5 py-1.5 text-xs"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              {renderSlider(
                t(language, 'fontSize'),
                toolSettings.textFontSize,
                9,
                64,
                1,
                ' pt',
                (v) => onUpdateSettings({ textFontSize: v })
              )}

              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        textFontWeight:
                          toolSettings.textFontWeight === 'bold' ? 'normal' : 'bold',
                      })
                    }
                    className={`p-1.5 rounded-lg ${
                      toolSettings.textFontWeight === 'bold'
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-studio-200 dark:hover:bg-studio-700'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        textFontStyle:
                          toolSettings.textFontStyle === 'italic' ? 'normal' : 'italic',
                      })
                    }
                    className={`p-1.5 rounded-lg ${
                      toolSettings.textFontStyle === 'italic'
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-studio-200 dark:hover:bg-studio-700'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        textDecoration:
                          toolSettings.textDecoration === 'underline' ? 'none' : 'underline',
                      })
                    }
                    className={`p-1.5 rounded-lg ${
                      toolSettings.textDecoration === 'underline'
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-studio-200 dark:hover:bg-studio-700'
                    }`}
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        textDecoration:
                          toolSettings.textDecoration === 'strikethrough'
                            ? 'none'
                            : 'strikethrough',
                      })
                    }
                    className={`p-1.5 rounded-lg ${
                      toolSettings.textDecoration === 'strikethrough'
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-studio-200 dark:hover:bg-studio-700'
                    }`}
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1 bg-studio-100 dark:bg-studio-800 p-1 rounded-xl">
                  {(
                    [
                      { id: 'left', icon: AlignLeft },
                      { id: 'center', icon: AlignCenter },
                      { id: 'right', icon: AlignRight },
                    ] as const
                  ).map((al) => {
                    const AlIcon = al.icon;
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => onUpdateSettings({ textAlign: al.id })}
                        className={`p-1.5 rounded-lg ${
                          toolSettings.textAlign === al.id
                            ? 'bg-blue-600 text-white'
                            : 'hover:bg-studio-200 dark:hover:bg-studio-700'
                        }`}
                      >
                        <AlIcon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {renderColorSection(toolSettings.textColor, INK_COLOR_PALETTE, (c) =>
                onUpdateSettings({ textColor: c })
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center justify-between text-[11px] bg-studio-100 dark:bg-studio-800 px-2.5 py-1.5 rounded-xl">
                  <span>Fill</span>
                  <input
                    type="color"
                    value={toolSettings.textBgColor}
                    onChange={(e) =>
                      onUpdateSettings({
                        textBgColor: e.target.value,
                        textBgOpacity: Math.max(0.85, toolSettings.textBgOpacity),
                      })
                    }
                    className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      textBgOpacity: toolSettings.textBgOpacity > 0 ? 0 : 0.92,
                      textBorderWidth: toolSettings.textBorderWidth > 0 ? 0 : 1,
                    })
                  }
                  className={`text-[11px] px-2.5 py-1.5 rounded-xl border ${
                    toolSettings.textBgOpacity > 0
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-500/10'
                      : 'border-studio-200 dark:border-studio-700'
                  }`}
                >
                  {toolSettings.textBgOpacity > 0 ? 'Card Box: ON' : 'Card Box: OFF'}
                </button>
              </div>
              {renderStudyCategoryRow()}
            </>
          )}

          {/* TEXT MARKUP (Highlight / Underline / Strikethrough) */}
          {activeTool === 'textMarkup' && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'highlight', label: 'markup_highlight' },
                    { id: 'underline', label: 'markup_underline' },
                    { id: 'strikethrough', label: 'markup_strikethrough' },
                  ] as { id: TextMarkupVariant; label: TranslationKey }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdateSettings({ textMarkupVariant: m.id })}
                    className={`px-2 py-1.5 rounded-xl text-[11px] font-medium border text-center transition-all ${
                      toolSettings.textMarkupVariant === m.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                    }`}
                  >
                    {t(language, m.label)}
                  </button>
                ))}
              </div>
              {renderColorSection(toolSettings.markupColor, HIGHLIGHTER_PALETTE, (c) =>
                onUpdateSettings({ markupColor: c })
              )}
              {renderSlider(
                t(language, 'opacity'),
                Math.round(toolSettings.markupOpacity * 100),
                20,
                100,
                5,
                '%',
                (v) => onUpdateSettings({ markupOpacity: v / 100 })
              )}
              {renderStudyCategoryRow()}
            </>
          )}

          {/* STICKY NOTE */}
          {activeTool === 'stickyNote' && (
            <>
              {renderColorSection(toolSettings.stickyColor, STICKY_NOTE_COLORS, (c) =>
                onUpdateSettings({ stickyColor: c })
              )}
              {renderStudyCategoryRow()}
            </>
          )}
        </div>
      )}

      {/* Customize Toolbar Position & Tool Order Popover */}
      {customizeOpen && (
        <div
          className={`absolute ${popoverAnchorClasses} w-[min(296px,calc(100vw-20px))] max-h-[62dvh] sm:max-h-[72vh] overflow-y-auto studio-glass bg-white/95 dark:bg-studio-900/95 border border-studio-200/90 dark:border-studio-700/80 rounded-2xl shadow-floating dark:shadow-floating-dark p-3.5 sm:p-4 space-y-3 text-studio-900 dark:text-studio-100`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-studio-200 dark:border-studio-800">
            <span className="text-xs font-semibold">{t(language, 'customizeToolbar')}</span>
            <button
              type="button"
              onClick={() => setCustomizeOpen(false)}
              className="p-1 rounded-lg hover:bg-studio-100 dark:hover:bg-studio-800 text-studio-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-studio-500 dark:text-studio-400">
              {t(language, 'dockPosition')}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'bottom', label: 'dock_bottom' },
                  { id: 'top', label: 'dock_top' },
                  { id: 'left', label: 'dock_left' },
                  { id: 'right', label: 'dock_right' },
                  { id: 'floating', label: 'dock_floating' },
                ] as { id: ToolbarDock; label: TranslationKey }[]
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onChangeDock(d.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border ${
                    dock === d.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-studio-200 dark:border-studio-700 hover:bg-studio-100 dark:hover:bg-studio-800'
                  }`}
                >
                  {t(language, d.label)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-studio-500 dark:text-studio-400">
                {t(language, 'toolOrder')}
              </span>
              <button
                type="button"
                onClick={() => onChangeToolOrder(DEFAULT_TOOL_ORDER)}
                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
              >
                Reset
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
              {toolOrder.map((tid, idx) => {
                const Icon = TOOL_ICON_MAP[tid];
                return (
                  <div
                    key={tid}
                    className="flex items-center justify-between px-2 py-1 rounded-lg bg-studio-100/70 dark:bg-studio-800/70 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Icon className="w-3.5 h-3.5 text-studio-500 shrink-0" />
                      <span className="truncate">
                        {t(language, `tool_${tid}` as TranslationKey)}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveToolInOrder(idx, -1)}
                        className="p-0.5 rounded hover:bg-studio-200 dark:hover:bg-studio-700 disabled:opacity-30"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === toolOrder.length - 1}
                        onClick={() => moveToolInOrder(idx, 1)}
                        className="p-0.5 rounded hover:bg-studio-200 dark:hover:bg-studio-700 disabled:opacity-30"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Floating Glassmorphic Dock */}
      <div
        className={`studio-glass bg-white/90 dark:bg-studio-900/90 border border-studio-200/90 dark:border-studio-700/80 shadow-floating dark:shadow-floating-dark rounded-2xl p-1.5 flex ${
          isVertical
            ? 'flex-col items-center max-h-[80vh] overflow-y-auto no-scrollbar'
            : 'flex-row items-center overflow-x-auto no-scrollbar'
        } gap-1`}
      >
        {/* Drag Handle for Free-Floating Positioning */}
        <button
          type="button"
          title="Drag to move floating toolbar"
          onPointerDown={handleDragGripDown}
          onPointerMove={handleDragGripMove}
          onPointerUp={handleDragGripUp}
          onPointerCancel={handleDragGripUp}
          className="p-1.5 rounded-xl text-studio-400 hover:text-studio-600 dark:hover:text-studio-200 cursor-grab active:cursor-grabbing shrink-0 touch-none"
        >
          {isVertical ? (
            <GripHorizontal className="w-4 h-4" />
          ) : (
            <Move className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Undo / Redo Quick Cluster */}
        <div
          className={`flex ${
            isVertical ? 'flex-col border-b pb-1' : 'flex-row border-e pe-1'
          } border-studio-200 dark:border-studio-800 gap-0.5 shrink-0`}
        >
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={`${t(language, 'undo')} (Ctrl+Z)`}
            className="p-2 rounded-xl text-studio-700 dark:text-studio-200 hover:bg-studio-100 dark:hover:bg-studio-800 disabled:opacity-30 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={`${t(language, 'redo')} (Ctrl+Shift+Z)`}
            className="p-2 rounded-xl text-studio-700 dark:text-studio-200 hover:bg-studio-100 dark:hover:bg-studio-800 disabled:opacity-30 transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        {/* Ordered Studio Tools */}
        {toolOrder.map((tid) => {
          const Icon = TOOL_ICON_MAP[tid];
          const isActive = activeTool === tid;
          const accentDot = getToolAccentDot(tid);

          return (
            <button
              key={tid}
              type="button"
              onClick={() => handleSelectTool(tid)}
              title={t(language, `tool_${tid}` as TranslationKey)}
              className={`relative p-2.5 rounded-xl transition-all shrink-0 flex items-center justify-center ${
                isActive
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25 scale-[1.04]'
                  : 'text-studio-700 dark:text-studio-300 hover:bg-studio-100 dark:hover:bg-studio-800'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              {accentDot && (
                <span
                  style={{ backgroundColor: accentDot }}
                  className={`absolute bottom-1 right-1 w-2 h-2 rounded-full border ${
                    isActive ? 'border-white' : 'border-black/25 dark:border-white/30'
                  }`}
                />
              )}
            </button>
          );
        })}

        {/* Toolbar Customization Trigger */}
        <div
          className={`flex ${
            isVertical ? 'flex-col border-t pt-1' : 'flex-row border-s ps-1'
          } border-studio-200 dark:border-studio-800 shrink-0`}
        >
          <button
            type="button"
            title={t(language, 'customizeToolbar')}
            onClick={() => {
              setCustomizeOpen((prev) => !prev);
              setPopoverOpen(false);
            }}
            className={`p-2 rounded-xl transition-colors ${
              customizeOpen
                ? 'bg-studio-200 dark:bg-studio-700 text-blue-600 dark:text-blue-400'
                : 'text-studio-500 hover:bg-studio-100 dark:hover:bg-studio-800'
            }`}
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
