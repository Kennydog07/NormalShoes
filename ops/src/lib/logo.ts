import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_LOGO_PNG_BASE64 } from './default-logo';

export interface PdfLogo { data: Buffer; format: 'png' | 'jpg' }

/** PNG or JPEG, judged by the file's first bytes rather than its name. */
export function imageFormat(bytes: Uint8Array): 'png' | 'jpg' | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  return null;
}

export const defaultLogo = (): PdfLogo => ({ data: Buffer.from(DEFAULT_LOGO_PNG_BASE64, 'base64'), format: 'png' });

/** The logo uploaded in Settings, ready for a PDF; the built-in Normal Shoes logo when none is uploaded or it can't be read. */
export async function loadLogo(supabase: SupabaseClient, path: string | null | undefined): Promise<PdfLogo> {
  if (!path) return defaultLogo();
  try {
    const { data } = await supabase.storage.from('documents').download(path);
    if (!data) return defaultLogo();
    const bytes = new Uint8Array(await data.arrayBuffer());
    const format = imageFormat(bytes);
    return format ? { data: Buffer.from(bytes), format } : defaultLogo();
  } catch {
    return defaultLogo();
  }
}
