import { openDB, IDBPDatabase } from 'idb';
import {
  Language,
  PrimaryToolId,
  StudioDocument,
  ThemeMode,
  ToolbarDock,
  ToolSettings,
} from '../types/studio';

const DB_NAME = 'mr1-pdf-studio-v1';
const DB_VERSION = 1;

interface PersistedWorkspaceMeta {
  id: 'workspace-meta';
  activeDocId: string | null;
  docOrder: string[];
  theme: ThemeMode;
  language: Language;
  toolbarDock: ToolbarDock;
  toolbarFloatingPos: { x: number; y: number };
  toolOrder: PrimaryToolId[];
  toolSettings: ToolSettings;
  updatedAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('documents')) {
          db.createObjectStore('documents', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveStudioWorkspace(
  documents: StudioDocument[],
  meta: Omit<PersistedWorkspaceMeta, 'id' | 'updatedAt'>
): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(['documents', 'meta'], 'readwrite');
    const docStore = tx.objectStore('documents');
    const existingKeys = (await docStore.getAllKeys()) as string[];
    const activeIds = new Set(documents.map((d) => d.id));

    for (const oldKey of existingKeys) {
      if (!activeIds.has(oldKey)) {
        await docStore.delete(oldKey);
      }
    }

    for (const doc of documents) {
      await docStore.put(doc);
    }

    await tx.objectStore('meta').put({
      ...meta,
      id: 'workspace-meta',
      updatedAt: Date.now(),
    } satisfies PersistedWorkspaceMeta);

    await tx.done;
  } catch (err) {
    console.warn('IndexedDB autosave warning:', err);
  }
}

export async function loadStudioWorkspace(): Promise<{
  documents: StudioDocument[];
  meta: PersistedWorkspaceMeta | null;
}> {
  try {
    const db = await getDb();
    const meta = ((await db.get('meta', 'workspace-meta')) as PersistedWorkspaceMeta | undefined) ?? null;
    const allDocs = ((await db.getAll('documents')) as StudioDocument[]) ?? [];

    if (meta?.docOrder?.length) {
      const map = new Map(allDocs.map((d) => [d.id, d]));
      const ordered: StudioDocument[] = [];
      for (const id of meta.docOrder) {
        const found = map.get(id);
        if (found) {
          ordered.push(found);
          map.delete(id);
        }
      }
      for (const leftover of map.values()) {
        ordered.push(leftover);
      }
      return { documents: ordered, meta };
    }

    return { documents: allDocs, meta };
  } catch (err) {
    console.warn('IndexedDB recovery warning:', err);
    return { documents: [], meta: null };
  }
}

// --- Editable .mr1studio Project File Serialization ---

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface SerializedProjectBundle {
  magic: 'MR1_STUDIO_PROJECT_V1';
  exportedAt: number;
  name: string;
  isNotebook: boolean;
  originalPdfB64: string | null;
  importedPdfsB64: Record<string, string>;
  pages: StudioDocument['pages'];
  annotationsByPage: StudioDocument['annotationsByPage'];
  formValues?: StudioDocument['formValues'];
  ocrSpansByPage?: StudioDocument['ocrSpansByPage'];
  ocrTextByPage?: StudioDocument['ocrTextByPage'];
  zoom: number;
  layoutMode: StudioDocument['layoutMode'];
}

export function serializeProjectFile(doc: StudioDocument): Blob {
  const importedPdfsB64: Record<string, string> = {};
  for (const [k, v] of Object.entries(doc.importedPdfs)) {
    importedPdfsB64[k] = uint8ToBase64(v);
  }

  const bundle: SerializedProjectBundle = {
    magic: 'MR1_STUDIO_PROJECT_V1',
    exportedAt: Date.now(),
    name: doc.name,
    isNotebook: doc.isNotebook,
    originalPdfB64: doc.originalPdfBytes ? uint8ToBase64(doc.originalPdfBytes) : null,
    importedPdfsB64,
    pages: doc.pages,
    annotationsByPage: doc.annotationsByPage,
    formValues: doc.formValues,
    ocrSpansByPage: doc.ocrSpansByPage,
    ocrTextByPage: doc.ocrTextByPage,
    zoom: doc.zoom,
    layoutMode: doc.layoutMode,
  };

  return new Blob([JSON.stringify(bundle)], { type: 'application/json' });
}

export async function parseProjectFile(file: File): Promise<StudioDocument> {
  const text = await file.text();
  const parsed = JSON.parse(text) as SerializedProjectBundle;
  if (!parsed || parsed.magic !== 'MR1_STUDIO_PROJECT_V1' || !Array.isArray(parsed.pages)) {
    throw new Error('Invalid .mr1studio project file.');
  }

  const importedPdfs: Record<string, Uint8Array> = {};
  for (const [k, b64] of Object.entries(parsed.importedPdfsB64 || {})) {
    importedPdfs[k] = base64ToUint8(b64);
  }

  const now = Date.now();
  return {
    id: `doc-${crypto.randomUUID()}`,
    name: parsed.name || file.name.replace(/\.mr1studio$/i, ''),
    createdAt: now,
    updatedAt: now,
    isNotebook: Boolean(parsed.isNotebook),
    originalPdfBytes: parsed.originalPdfB64 ? base64ToUint8(parsed.originalPdfB64) : null,
    importedPdfs,
    pages: parsed.pages,
    annotationsByPage: parsed.annotationsByPage || {},
    formValues: parsed.formValues || {},
    ocrSpansByPage: parsed.ocrSpansByPage || {},
    ocrTextByPage: parsed.ocrTextByPage || {},
    zoom: parsed.zoom || 1,
    currentPageIndex: 0,
    layoutMode: parsed.layoutMode || 'continuous',
  };
}
