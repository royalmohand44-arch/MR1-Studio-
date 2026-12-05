# MR1 PDF Studio

**Professional PDF Editor & Digital Annotation Studio** — built with React, TypeScript, Vite, PDF.js (`pdfjs-dist`), `pdf-lib`, `perfect-freehand`, KaTeX, `tesseract.js` OCR, Supabase Cloud Sync, and IndexedDB.

## Key Capabilities

- **Cloud Sync, Accounts & Shareable Links (Supabase)**:
  - Email & Password authentication with cross-device cloud storage (`Supabase Storage & Database`) for PDF binaries, notebooks, annotations, filled forms, and OCR layers.
  - Generate live shareable links (`?share=<token>`) with View-Only or Collaborative Commenting & Editing modes.
- **Optical Character Recognition — OCR (Arabic & English)**:
  - Client-side `tesseract.js` OCR supporting Arabic (`ara`), English (`eng`), and Bilingual (`ara+eng`) scanned PDFs and camera pages.
  - Recognized lines are indexed automatically for Unified Search, Snap Highlighting, Copy, and 1-click insertion as editable text boxes.
- **Digital Signatures Vault & Official Bilingual Stamps**:
  - Draw pressure-sensitive signatures, type calligraphic Arabic/English signatures, or upload signature photos with automatic white-paper background removal — synced locally and to Supabase Cloud.
  - High-DPI Official Bilingual Stamps (`معتمد / APPROVED`, `سري للغاية / CONFIDENTIAL`, `تمت المراجعة / REVIEWED`, `عاجل / URGENT`, `مكتمل / COMPLETED`, `نسخة طبق الأصل / CERTIFIED`, `مسودة / DRAFT`) in Rectangular and Circular Seal styles with signer name & automatic date.
- **Interactive PDF AcroForms**:
  - Reads interactive PDF `AcroForm` widgets (`TextField`, `Multiline`, `CheckBox`, `RadioGroup`, `Dropdown`) directly on the page surface, supports both English & Arabic input, and writes values back into exported PDFs via `pdf-lib`.
- **Bilingual Studio Interface**: Full English (`LTR`) and Arabic (`RTL`) UI and typography support, with Dark & Light studio themes.
- **Multi-Tab PDF & Digital Notebook Workspace**:
  - Open any PDF via file picker or drag-and-drop.
  - Create custom **Digital Study Notebooks** (Ruled, Wide Ruled, Square Grid, Dot Matrix, Cornell Study Notes, Blank) with paper tints (Pure White, Warm Ivory, Classic Sepia, Night Slate, Engineering Blueprint).
  - Reorder pages via drag-and-drop or controls, duplicate/delete pages, rotate pages 90° CW/CCW (automatically transforming annotations with the page), insert blank styled pages, and import pages from external PDFs.
- **Precision Digital Handwriting & Brush Engine**:
  - **Pencils**: Realistic Textured Pencil, Mechanical 0.5mm Pencil, Soft Graphite Shading Pencil.
  - **Pens**: Technical Fine Liner, Ballpoint Pen, Expressive Fountain Pen, Angled Calligraphy Nib (`0°–90°`), Felt Marker.
  - **Highlighters**: Multiply-blended Freehand & Straight-Line Highlighters.
  - **Artistic Brushes**: Layered Watercolor Brush, Multi-Bristle Paintbrush, Whiteboard Marker, Luminous Neon Glow Pen.
  - **Erasers**: Stroke-Splitting Precision Pixel Eraser, Whole-Stroke Eraser, and Object Eraser.
  - **Smart Shape Recognition**: Pause briefly at the end of a stroke (or toggle auto-recognition) to snap hand-drawn lines, circles, ellipses, triangles, rectangles, and polygons into crisp editable vector geometry.
- **Shapes & Calibrated Measurement**:
  - Straight Lines, Single/Double Arrows, Rectangles, Rounded Rectangles, Circles, Ellipses, Triangles, N-Sided Polygons, Freeform Shapes, and **Calibrated Architectural Dimension Rulers** (`mm`, `cm`, `in`, `pt` at `1:1` to `1:100` scales).
- **Rich Text, Native PDF Text Editing, Sticky Notes & LaTeX Math**:
  - Place rich Text Boxes with Arabic & English fonts, alignment, underline, strikethrough, card backgrounds, and borders.
  - **Edit PDF Text** mode inspects native PDF text spans and lets you edit existing PDF lines directly in-place.
  - **Text Markup** snaps Highlight, Underline, and Strikethrough directly onto native PDF text spans.
  - **KaTeX Mathematical Expressions** with live preview and academic formula presets.
  - Expandable **Sticky Notes** and **Image Insertion**.
- **Smart Selection & Study Workflow**:
  - Select & Lasso tools, 8-handle resize, rotation knob, Copy/Paste (`Ctrl+C`/`Ctrl+V`), Duplicate (`Ctrl+D`), Group/Ungroup (`Ctrl+G`), Lock/Unlock, Z-Order, Color-Coded Study Tags, Unified Search across PDF text & annotations, Reading Mode, and Presentation Mode with live Laser Pointer.
- **Lossless PDF Export & Local Persistence**:
  - Automatic local recovery via IndexedDB.
  - Export **Vector-Preserving Edited PDF**, **Flattened PDF**, custom page ranges, untouched **Original PDF**, or editable **`.mr1studio`** project files.

## Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```
