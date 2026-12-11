import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface PackFile { label: string; bytes: Uint8Array; contentType: string }

/**
 * Append copies of certificates to the summary: PDFs page by page, photos
 * (JPEG/PNG) scaled onto an A4 page under a heading. Returns the merged PDF and
 * which files could not be attached (e.g. HEIC photos, damaged PDFs).
 */
export async function assemblePack(summary: Uint8Array, files: PackFile[]): Promise<{ pdf: Uint8Array; failed: { label: string; reason: string }[] }> {
  const out = await PDFDocument.load(summary);
  const font = await out.embedFont(StandardFonts.HelveticaBold);
  const failed: { label: string; reason: string }[] = [];
  for (const f of files) {
    try {
      const type = f.contentType.toLowerCase();
      if (type === 'application/pdf' || isPdf(f.bytes)) {
        const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      } else if (type === 'image/jpeg' || type === 'image/png' || isJpeg(f.bytes) || isPng(f.bytes)) {
        const img = isPng(f.bytes) ? await out.embedPng(f.bytes) : await out.embedJpg(f.bytes);
        const page = out.addPage([595.28, 841.89]);
        const margin = 40;
        const top = 60;
        page.drawText(f.label.replace(/[^\x20-\x7E£–’]/g, ''), { x: margin, y: 841.89 - 40, size: 12, font, color: rgb(0.09, 0.4, 0.36) });
        const maxW = 595.28 - margin * 2;
        const maxH = 841.89 - top - margin;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = img.width * scale;
        const h = img.height * scale;
        page.drawImage(img, { x: (595.28 - w) / 2, y: 841.89 - top - h, width: w, height: h });
      } else {
        failed.push({ label: f.label, reason: 'this file type can’t be added to a PDF; send it separately' });
      }
    } catch {
      failed.push({ label: f.label, reason: 'the file couldn’t be read' });
    }
  }
  return { pdf: await out.save(), failed };
}

const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;
