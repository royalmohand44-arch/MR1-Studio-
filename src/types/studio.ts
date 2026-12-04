export type Language = 'en' | 'ar';
export type ThemeMode = 'dark' | 'light';
export type WorkspaceViewMode = 'normal' | 'reading' | 'presentation';
export type PageLayoutMode = 'continuous' | 'single';
export type ToolbarDock = 'bottom' | 'top' | 'left' | 'right' | 'floating';

export type PrimaryToolId =
  | 'select'
  | 'hand'
  | 'pencil'
  | 'pen'
  | 'marker'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'shapes'
  | 'text'
  | 'editPdfText'
  | 'textMarkup'
  | 'stickyNote'
  | 'math'
  | 'image';

export type PencilVariant = 'realistic-pencil' | 'mechanical-pencil' | 'graphite-pencil';
export type PenVariant = 'fineliner' | 'ballpoint' | 'fountain-pen' | 'calligraphy-pen' | 'marker-pen';
export type MarkerVariant = 'colored-brush' | 'paintbrush' | 'whiteboard-marker' | 'neon-pen';
export type HighlighterVariant = 'highlighter-freehand' | 'highlighter-straight';
export type InkBrushType = PencilVariant | PenVariant | MarkerVariant | HighlighterVariant;

export type EraserVariant = 'pixel' | 'stroke' | 'object';

export type ShapeVariant =
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'rounded-rectangle'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'freeform'
  | 'measurement';

export type TextMarkupVariant = 'highlight' | 'underline' | 'strikethrough';

export type NotebookPaperStyle =
  | 'none'
  | 'blank'
  | 'ruled'
  | 'wide-ruled'
  | 'grid'
  | 'dotted'
  | 'cornell';

export type MeasurementUnit = 'mm' | 'cm' | 'in' | 'pt';

export type StudyCategory =
  | 'none'
  | 'important'
  | 'definition'
  | 'exam'
  | 'question'
  | 'summary';

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  tiltX?: number;
  tiltY?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BaseAnnotation {
  id: string;
  type: 'stroke' | 'shape' | 'text' | 'stickyNote' | 'textMarkup' | 'math' | 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  groupId?: string;
  studyCategory: StudyCategory;
  zIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface StrokeAnnotation extends BaseAnnotation {
  type: 'stroke';
  brush: InkBrushType;
  color: string;
  thickness: number;
  nibAngle?: number;
  points: StrokePoint[];
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'shape';
  shapeVariant: ShapeVariant;
  strokeColor: string;
  fillColor: string;
  fillOpacity: number;
  strokeWidth: number;
  dashed: boolean;
  cornerRadius: number;
  polygonSides: number;
  doubleArrow?: boolean;
  points?: Point2D[];
  measurementUnit?: MeasurementUnit;
  measurementScale?: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | '500' | 'bold';
  fontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline' | 'strikethrough';
  textAlign: 'left' | 'center' | 'right';
  direction: 'auto' | 'ltr' | 'rtl';
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  isPdfTextPatch?: boolean;
  originalPdfText?: string;
}

export interface StickyNoteAnnotation extends BaseAnnotation {
  type: 'stickyNote';
  title: string;
  content: string;
  noteColor: string;
  author: string;
  expanded: boolean;
}

export interface TextMarkupAnnotation extends BaseAnnotation {
  type: 'textMarkup';
  markupVariant: TextMarkupVariant;
  rects: Rect2D[];
  color: string;
  snippetText?: string;
}

export interface MathAnnotation extends BaseAnnotation {
  type: 'math';
  latex: string;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  fontSize: number;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image';
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

export type AnnotationItem =
  | StrokeAnnotation
  | ShapeAnnotation
  | TextAnnotation
  | StickyNoteAnnotation
  | TextMarkupAnnotation
  | MathAnnotation
  | ImageAnnotation;

export interface PageDescriptor {
  id: string;
  sourceType: 'pdf' | 'blank';
  sourcePdfId: string;
  sourcePageIndex: number;
  width: number; // Intrinsic unrotated PDF width in pts (72 DPI)
  height: number; // Intrinsic unrotated PDF height in pts (72 DPI)
  rotation: 0 | 90 | 180 | 270;
  paperStyle: NotebookPaperStyle;
  paperColor: string;
  label: string;
  bookmarked: boolean;
  bookmarkTitle: string;
  bookmarkColor: string;
}

export interface HistorySnapshot {
  pages: PageDescriptor[];
  annotationsByPage: Record<string, AnnotationItem[]>;
  description?: string;
}

export interface StudioDocument {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  isNotebook: boolean;
  originalPdfBytes: Uint8Array | null;
  importedPdfs: Record<string, Uint8Array>;
  pages: PageDescriptor[];
  annotationsByPage: Record<string, AnnotationItem[]>;
  zoom: number;
  currentPageIndex: number;
  layoutMode: PageLayoutMode;
}

export interface ToolSettings {
  activeTool: PrimaryToolId;
  pencilVariant: PencilVariant;
  penVariant: PenVariant;
  markerVariant: MarkerVariant;
  highlighterVariant: HighlighterVariant;
  eraserVariant: EraserVariant;
  shapeVariant: ShapeVariant;
  textMarkupVariant: TextMarkupVariant;

  pencilColor: string;
  pencilThickness: number;
  pencilOpacity: number;

  penColor: string;
  penThickness: number;
  penOpacity: number;
  calligraphyAngle: number;

  markerColor: string;
  markerThickness: number;
  markerOpacity: number;

  highlighterColor: string;
  highlighterThickness: number;
  highlighterOpacity: number;

  eraserSize: number;

  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeFillOpacity: number;
  shapeStrokeWidth: number;
  shapeOpacity: number;
  shapeDashed: boolean;
  shapeCornerRadius: number;
  polygonSides: number;
  doubleArrow: boolean;
  measurementUnit: MeasurementUnit;
  measurementScale: number;

  textFontFamily: string;
  textFontSize: number;
  textFontWeight: 'normal' | '500' | 'bold';
  textFontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline' | 'strikethrough';
  textAlign: 'left' | 'center' | 'right';
  textColor: string;
  textBgColor: string;
  textBgOpacity: number;
  textBorderColor: string;
  textBorderWidth: number;

  markupColor: string;
  markupOpacity: number;

  stickyColor: string;
  smartShapeRecognition: boolean;
  studyCategory: StudyCategory;
  recentColors: string[];
}

export interface PdfNativeTextSpan {
  id: string;
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
}

export interface SearchResultItem {
  id: string;
  kind: 'pdf-text' | 'annotation' | 'bookmark';
  pageIndex: number;
  pageId: string;
  snippet: string;
  rect?: Rect2D;
  annotationId?: string;
}

export type LeftSidebarTab = 'thumbnails' | 'bookmarks' | 'annotations' | 'search';
