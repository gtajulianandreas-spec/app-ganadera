import { isNativePlatform } from './apiConfig';

export interface SaveOrShareOptions {
  title?: string;
  text?: string;
  openInPopupOnWeb?: boolean;
  popupFeatures?: string;
}

/**
 * Strips path separators and illegal filename characters so exports are safe
 * on both Android FileProvider cache paths and desktop browsers.
 */
export function sanitizeExportFilename(filename: string): string {
  const base = String(filename || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\.\.+/g, '_')
    .trim();
  if (!base || base === '.' || base === '_') {
    return 'archivo_muumoria';
  }
  return base;
}

/**
 * Converts a Blob into a raw Base64 string (without the data:...;base64, prefix).
 */
export async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo para exportar.'));
      reader.readAsDataURL(blob);
    });
  }

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Saves and shares a generated file cleanly on both native Android (Capacitor
 * Cache + FileProvider + native Share sheet) and Web/PWA (Blob URL download).
 *
 * Uses Directory.Cache so Android 10+ requires zero storage permissions.
 */
export async function saveOrShareBlob(
  blob: Blob,
  filename: string,
  options?: SaveOrShareOptions
): Promise<void> {
  const safeName = sanitizeExportFilename(filename);

  if (isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }, base64] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
      blobToBase64(blob),
    ]);

    await Filesystem.writeFile({
      path: safeName,
      data: base64,
      directory: Directory.Cache,
    });

    const { uri } = await Filesystem.getUri({
      directory: Directory.Cache,
      path: safeName,
    });

    await Share.share({
      title: options?.title || safeName,
      text: options?.text,
      files: [uri],
      dialogTitle: options?.title || 'Compartir archivo',
    });
    return;
  }

  const url = URL.createObjectURL(blob);

  if (options?.openInPopupOnWeb && typeof window !== 'undefined') {
    const popup = window.open(
      url,
      '_blank',
      options.popupFeatures || 'noopener,noreferrer'
    );
    if (!popup) {
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }

  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
