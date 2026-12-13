import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** Upload a file from a form to the private "documents" bucket under the user's folder. */
export async function uploadDocument(
  supabase: SupabaseClient, userId: string, folder: string, file: FormDataEntryValue | null,
): Promise<string | null> {
  if (!file || typeof file === 'string' || file.size === 0) return null;
  if (file.size > MAX_BYTES) throw new Error('File is larger than 10 MB.');
  if (file.type && !ALLOWED.includes(file.type)) throw new Error('Upload a PDF or a photo (JPEG/PNG/HEIC).');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80) || 'document';
  const path = `${userId}/${folder}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from('documents').upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}
