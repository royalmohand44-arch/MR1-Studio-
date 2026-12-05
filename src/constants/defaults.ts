import { PrimaryToolId, StudyCategory, ToolSettings } from '../types/studio';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/royalmohand44-arch/MR1-Studio-/releases/download/v2.1.0/MR1-PDF-Studio.apk';

export function isRunningInsideAndroidApk(): boolean {
  return typeof window !== 'undefined' && 'MR1AndroidBridge' in window;
}

export const DEFAULT_TOOL_ORDER: PrimaryToolId[] = [
  'select',
  'hand',
  'pencil',
  'pen',
  'marker',
  'highlighter',
  'eraser',
  'lasso',
  'shapes',
  'text',
  'editPdfText',
  'textMarkup',
  'stickyNote',
  'math',
  'signature',
  'image',
];

export const INK_COLOR_PALETTE = [
  '#111827', // Obsidian Ink
  '#1e3a8a', // Royal Fountain Blue
  '#2563eb', // Cobalt Blue
  '#0284c7', // Cerulean
  '#059669', // Emerald
  '#dc2626', // Crimson Red
  '#ea580c', // Amber Orange
  '#7c3aed', // Violet
  '#db2777', // Magenta
  '#ffffff', // Pure White (for dark paper)
];

export const HIGHLIGHTER_PALETTE = [
  '#fde047', // Classic Study Yellow
  '#86efac', // Mint Green
  '#7dd3fc', // Sky Blue
  '#f9a8d4', // Blossom Pink
  '#fdba74', // Peach Coral
  '#c4b5fd', // Soft Lavender
];

export const STICKY_NOTE_COLORS = [
  '#fef08a', // Canary
  '#fed7aa', // Apricot
  '#bbf7d0', // Mint
  '#bae6fd', // Ice Blue
  '#fbcfe8', // Rose
  '#ddd6fe', // Lavender
];

export const PAPER_TINTS = [
  { id: 'white', hex: '#ffffff', label: 'Pure White' },
  { id: 'ivory', hex: '#fbf8f1', label: 'Warm Ivory' },
  { id: 'sepia', hex: '#f4ecd8', label: 'Classic Sepia' },
  { id: 'slate', hex: '#181920', label: 'Night Slate' },
  { id: 'blueprint', hex: '#0f2537', label: 'Blueprint' },
];

export const FONT_FAMILIES = [
  { label: 'Inter (Clean Sans)', value: '"Inter", system-ui, sans-serif' },
  { label: 'Cairo (عربي / Modern)', value: '"Cairo", system-ui, sans-serif' },
  { label: 'Tajawal (عربي / Geometric)', value: '"Tajawal", system-ui, sans-serif' },
  { label: 'Amiri (عربي نسخي / Classical)', value: '"Amiri", Georgia, serif' },
  { label: 'Merriweather (Editorial Serif)', value: '"Merriweather", Georgia, serif' },
  { label: 'JetBrains Mono (Code)', value: '"JetBrains Mono", monospace' },
  { label: 'Georgia (Academic)', value: 'Georgia, serif' },
];

export const STUDY_CATEGORY_META: Record<
  StudyCategory,
  { color: string; badgeBg: string; labelKey: 'cat_none' | 'cat_important' | 'cat_definition' | 'cat_exam' | 'cat_question' | 'cat_summary' }
> = {
  none: { color: '#71717a', badgeBg: 'rgba(113,113,122,0.15)', labelKey: 'cat_none' },
  important: { color: '#ef4444', badgeBg: 'rgba(239,68,68,0.16)', labelKey: 'cat_important' },
  definition: { color: '#3b82f6', badgeBg: 'rgba(59,130,246,0.16)', labelKey: 'cat_definition' },
  exam: { color: '#f59e0b', badgeBg: 'rgba(245,158,11,0.18)', labelKey: 'cat_exam' },
  question: { color: '#a855f7', badgeBg: 'rgba(168,85,247,0.16)', labelKey: 'cat_question' },
  summary: { color: '#10b981', badgeBg: 'rgba(16,185,129,0.16)', labelKey: 'cat_summary' },
};

export const MATH_PRESETS = [
  { label: 'Quadratic Formula', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'Gaussian Integral', latex: '\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}' },
  { label: "Euler's Identity", latex: 'e^{i\\pi} + 1 = 0' },
  { label: 'Taylor Series', latex: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x-a)^n' },
  { label: 'Gradient & Divergence', latex: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}' },
  { label: 'Fundamental Calculus', latex: '\\frac{d}{dx} \\int_{a}^{x} f(t)\\,dt = f(x)' },
  { label: 'Standard Deviation', latex: '\\sigma = \\sqrt{\\frac{1}{N}\\sum_{i=1}^{N}(x_i - \\mu)^2}' },
  { label: 'Schrödinger Equation', latex: 'i\\hbar\\frac{\\partial}{\\partial t}\\Psi = \\hat{H}\\Psi' },
];

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  activeTool: 'pen',
  pencilVariant: 'realistic-pencil',
  penVariant: 'fountain-pen',
  markerVariant: 'colored-brush',
  highlighterVariant: 'highlighter-freehand',
  eraserVariant: 'pixel',
  shapeVariant: 'rectangle',
  textMarkupVariant: 'highlight',

  pencilColor: '#334155',
  pencilThickness: 3,
  pencilOpacity: 0.88,

  penColor: '#111827',
  penThickness: 3.2,
  penOpacity: 1,
  calligraphyAngle: 35,

  markerColor: '#2563eb',
  markerThickness: 8,
  markerOpacity: 0.9,

  highlighterColor: '#fde047',
  highlighterThickness: 18,
  highlighterOpacity: 0.42,

  eraserSize: 18,

  shapeStrokeColor: '#2563eb',
  shapeFillColor: '#3b82f6',
  shapeFillOpacity: 0,
  shapeStrokeWidth: 2.5,
  shapeOpacity: 1,
  shapeDashed: false,
  shapeCornerRadius: 12,
  polygonSides: 5,
  doubleArrow: false,
  measurementUnit: 'mm',
  measurementScale: 1,

  textFontFamily: '"Inter", system-ui, sans-serif',
  textFontSize: 15,
  textFontWeight: 'normal',
  textFontStyle: 'normal',
  textDecoration: 'none',
  textAlign: 'left',
  textColor: '#0f172a',
  textBgColor: '#ffffff',
  textBgOpacity: 0,
  textBorderColor: '#cbd5e1',
  textBorderWidth: 0,

  markupColor: '#fde047',
  markupOpacity: 0.45,

  stickyColor: '#fef08a',
  smartShapeRecognition: false,
  studyCategory: 'none',
  recentColors: ['#111827', '#2563eb', '#dc2626', '#059669', '#7c3aed', '#fde047'],
};
