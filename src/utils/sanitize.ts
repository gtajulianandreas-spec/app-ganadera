export const ALLOWED_ATTACHMENT_MIMES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

export function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeAttachmentMime(mime: string | null | undefined): boolean {
  if (!mime || typeof mime !== 'string') return false;
  return ALLOWED_ATTACHMENT_MIMES.has(mime.toLowerCase().trim());
}

export function isSafeDataUrl(dataUrl: string | null | undefined): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,/);
  if (!match) return false;
  return isSafeAttachmentMime(match[1]);
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!isSafeDataUrl(dataUrl)) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([a-zA-Z0-9.+/-]+);base64$/);
  if (!mimeMatch) return null;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeMatch[1].toLowerCase() });
  } catch {
    return null;
  }
}
