import { isNativePlatform } from './apiConfig';

/**
 * Opens the native Android Camera/Gallery picker via @capacitor/camera
 * and returns a compressed JPEG data URL ready for display and feature extraction.
 * Returns null if running on Web or if the user cancels the picker.
 */
export async function captureNativePhotoDataUrl(): Promise<string | null> {
  if (!isNativePlatform()) return null;

  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({
      quality: 80,
      width: 1280,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Prompt,
      promptLabelHeader: 'Fotografía del animal',
      promptLabelPhoto: 'Elegir de la galería',
      promptLabelPicture: 'Tomar foto con cámara',
      promptLabelCancel: 'Cancelar',
    });
    return photo.dataUrl || null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err || '');
    if (/cancel|dismiss|no image/i.test(message)) {
      return null;
    }
    console.warn('[NATIVE CAMERA]', message);
    return null;
  }
}
