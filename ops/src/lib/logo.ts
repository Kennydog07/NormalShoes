import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PdfLogo { data: Buffer; format: 'png' | 'jpg' }

/** PNG or JPEG, judged by the file's first bytes rather than its name. */
export function imageFormat(bytes: Uint8Array): 'png' | 'jpg' | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  return null;
}

/** The business logo from Settings, ready for a PDF. Null when there isn't one or it can't be read: PDFs then show the name only. */
export async function loadLogo(supabase: SupabaseClient, path: string | null | undefined): Promise<PdfLogo | null> {
  if (!path) return null;
  try {
    const { data } = await supabase.storage.from('documents').download(path);
    if (!data) return null;
    const bytes = new Uint8Array(await data.arrayBuffer());
    const format = imageFormat(bytes);
    return format ? { data: Buffer.from(bytes), format } : null;
  } catch {
    return null;
  }
}
