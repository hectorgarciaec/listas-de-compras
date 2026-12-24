import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';

export interface CompressedImage {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  extension: string;
}

const MAX_DIMENSION = 1024;
const QUALITY = 0.8;

/**
 * Compresses an image file/dataURL on the client to max 1024px WebP (or JPEG fallback) ~80%.
 */
export async function compressImageFromUrl(srcUrl: string): Promise<CompressedImage> {
  const img = await loadImage(srcUrl);
  let { width, height } = img;

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    if (width >= height) {
      height = Math.round((height * MAX_DIMENSION) / width);
      width = MAX_DIMENSION;
    } else {
      width = Math.round((width * MAX_DIMENSION) / height);
      height = MAX_DIMENSION;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el canvas para comprimir la imagen.');
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer WebP if supported, otherwise JPEG
  let mimeType = 'image/webp';
  let extension = 'webp';
  let blob = await canvasToBlob(canvas, mimeType, QUALITY);
  if (!blob || blob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    extension = 'jpg';
    blob = await canvasToBlob(canvas, mimeType, QUALITY);
  }
  if (!blob) throw new Error('No se pudo comprimir la imagen.');

  const dataUrl = await blobToDataUrl(blob);
  return { blob, dataUrl, mimeType, extension };
}

export async function compressImageFile(file: File): Promise<CompressedImage> {
  const url = await blobToDataUrl(file);
  return compressImageFromUrl(url);
}

/**
 * Uses Capacitor Camera on native platforms; returns null on web so caller can trigger <input type="file">.
 */
export async function pickNativePhoto(source: 'camera' | 'gallery'): Promise<CompressedImage | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const photo = await Camera.getPhoto({
    quality: 85,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
  });
  if (!photo.dataUrl) return null;
  return compressImageFromUrl(photo.dataUrl);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Error leyendo la imagen.'));
    reader.readAsDataURL(blob);
  });
}
