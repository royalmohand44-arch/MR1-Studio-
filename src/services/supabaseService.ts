import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import {
  CloudDocumentRecord,
  SavedSignatureItem,
  StudioDocument,
} from '../types/studio';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabase);
}

export async function getCurrentUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export function subscribeToAuthChanges(callback: (user: User | null) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}

export async function signUpEmailPassword(email: string, password: string): Promise<User> {
  if (!supabase) throw new Error('Cloud service not configured.');
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.user) throw new Error('Could not create user account.');
  return data.user;
}

export async function signInEmailPassword(email: string, password: string): Promise<User> {
  if (!supabase) throw new Error('Cloud service not configured.');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.user) throw new Error('Authentication failed.');
  return data.user;
}

export async function signOutCloud(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function syncDocumentToCloud(
  doc: StudioDocument,
  userId: string
): Promise<CloudDocumentRecord> {
  if (!supabase) throw new Error('Cloud service not configured.');

  let pdfStoragePath: string | null = null;
  if (doc.originalPdfBytes && doc.originalPdfBytes.byteLength > 0) {
    pdfStoragePath = `${userId}/${doc.id}/primary.pdf`;
    const pdfBlob = new Blob([doc.originalPdfBytes.slice().buffer as ArrayBuffer], {
      type: 'application/pdf',
    });
    const { error: uploadErr } = await supabase.storage
      .from('studio-pdfs')
      .upload(pdfStoragePath, pdfBlob, {
        upsert: true,
        contentType: 'application/pdf',
      });
    if (uploadErr) throw uploadErr;
  }

  const payload = {
    local_doc_id: doc.id,
    owner_id: userId,
    name: doc.name,
    is_notebook: doc.isNotebook,
    pages: doc.pages,
    annotations_by_page: doc.annotationsByPage,
    form_values: doc.formValues ?? {},
    ocr_text_by_page: doc.ocrTextByPage ?? {},
    pdf_storage_path: pdfStoragePath,
    share_token: doc.shareToken ?? null,
    share_allow_edit: Boolean(doc.shareAllowEdit),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('studio_documents')
    .upsert(payload, { onConflict: 'owner_id,local_doc_id' })
    .select('*')
    .single();

  if (error) throw error;
  return data as CloudDocumentRecord;
}

export async function listMyCloudDocuments(): Promise<CloudDocumentRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('studio_documents')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data as CloudDocumentRecord[]) ?? [];
}

async function downloadPdfFromStorage(storagePath: string): Promise<Uint8Array | null> {
  if (!supabase || !storagePath) return null;
  const { data, error } = await supabase.storage
    .from('studio-pdfs')
    .download(storagePath);
  if (error || !data) return null;
  const buf = await data.arrayBuffer();
  return new Uint8Array(buf);
}

export async function hydrateCloudDocumentRecord(
  record: CloudDocumentRecord,
  isSharedGuest = false
): Promise<StudioDocument> {
  const pdfBytes = record.pdf_storage_path
    ? await downloadPdfFromStorage(record.pdf_storage_path)
    : null;

  return {
    id: isSharedGuest ? `shared-${record.id}` : record.local_doc_id,
    name: record.name,
    createdAt: new Date(record.created_at).getTime(),
    updatedAt: new Date(record.updated_at).getTime(),
    isNotebook: record.is_notebook,
    originalPdfBytes: pdfBytes,
    importedPdfs: {},
    pages: record.pages ?? [],
    annotationsByPage: record.annotations_by_page ?? {},
    formValues: record.form_values ?? {},
    ocrTextByPage: record.ocr_text_by_page ?? {},
    cloudId: record.id,
    shareToken: record.share_token,
    shareAllowEdit: record.share_allow_edit,
    sharedFromToken: isSharedGuest ? record.share_token : null,
    zoom: window.innerWidth < 768 ? 0.65 : 1.05,
    currentPageIndex: 0,
    layoutMode: 'continuous',
  };
}

export async function deleteCloudDocumentRecord(record: CloudDocumentRecord): Promise<void> {
  if (!supabase) return;
  if (record.pdf_storage_path) {
    await supabase.storage.from('studio-pdfs').remove([record.pdf_storage_path]);
  }
  const { error } = await supabase
    .from('studio_documents')
    .delete()
    .eq('id', record.id);
  if (error) throw error;
}

function generateShareToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function updateDocumentShareSettings(
  cloudId: string,
  enable: boolean,
  allowEdit: boolean,
  existingToken?: string | null
): Promise<{ shareToken: string | null; shareAllowEdit: boolean }> {
  if (!supabase) throw new Error('Cloud service not configured.');
  const nextToken = enable ? existingToken || generateShareToken() : null;

  const { data, error } = await supabase
    .from('studio_documents')
    .update({
      share_token: nextToken,
      share_allow_edit: enable ? allowEdit : false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', cloudId)
    .select('share_token, share_allow_edit')
    .single();

  if (error) throw error;
  return {
    shareToken: data.share_token,
    shareAllowEdit: data.share_allow_edit,
  };
}

export async function loadSharedDocumentByToken(
  shareToken: string
): Promise<StudioDocument | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_shared_studio_document', {
    p_share_token: shareToken,
  });
  if (error || !data || !Array.isArray(data) || data.length === 0) {
    return null;
  }
  const record = data[0] as CloudDocumentRecord;
  return hydrateCloudDocumentRecord(record, true);
}

export async function saveSharedDocumentEdits(doc: StudioDocument): Promise<boolean> {
  if (!supabase || !doc.sharedFromToken) return false;
  const { data, error } = await supabase.rpc('update_shared_studio_document', {
    p_share_token: doc.sharedFromToken,
    p_pages: doc.pages,
    p_annotations_by_page: doc.annotationsByPage,
    p_form_values: doc.formValues ?? {},
  });
  if (error) throw error;
  return Boolean(data);
}

// --- Cloud Signatures Vault ---

export async function fetchCloudSignatures(): Promise<SavedSignatureItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('user_signatures')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data.map((row: { id: string; label: string; data_url: string; created_at: string }) => ({
    id: `sig-${row.id}`,
    cloudId: row.id,
    label: row.label,
    dataUrl: row.data_url,
    createdAt: new Date(row.created_at).getTime(),
  }));
}

export async function uploadSignatureToCloud(
  userId: string,
  label: string,
  dataUrl: string
): Promise<SavedSignatureItem | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('user_signatures')
    .insert({ owner_id: userId, label, data_url: dataUrl })
    .select('*')
    .single();
  if (error || !data) return null;
  return {
    id: `sig-${data.id}`,
    cloudId: data.id,
    label: data.label,
    dataUrl: data.data_url,
    createdAt: new Date(data.created_at).getTime(),
  };
}

export async function removeSignatureFromCloud(cloudId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('user_signatures').delete().eq('id', cloudId);
}
