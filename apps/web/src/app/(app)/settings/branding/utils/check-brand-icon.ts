import { formatFileSize } from '@flamingo-stack/openframe-frontend-core/utils';
import { BRAND_ICONS, type BrandIconKey, MAX_ICON_BYTES, MAX_ICON_MB, MAX_ICON_SIZE } from '../types/branding';
import { hasTransparency, isMostlySolid, losesDetails } from './icon-pixels';
import { isWholePng } from './whole-png';

/** `warnings`: the icon is accepted, and this is what the person should know before saving it. */
export type BrandIconCheck = { ok: true; warnings: string[] } | { ok: false; reason: string };

interface IconPixels {
  data: Uint8ClampedArray;
  width: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Signature (8), then the first chunk: length (4), `IHDR` (4), width (4), height (4). */
const PNG_HEADER_BYTES = 24;
/** Also what a damaged file is refused with. */
export const UNREADABLE = 'This file could not be read as a PNG image';

/**
 * Checks an icon before it is staged, by the rules the API refuses an upload for (saas-lib `BrandingIconValidator`) and
 * Fae's own size limit. The type is the file's first bytes, not its name, and the size is the header's, so a huge
 * picture is refused before it is decoded. A damaged file is found in the file itself (`isWholePng`). `readPixels` is
 * the decode, a parameter for the tests (jsdom has no canvas).
 */
export async function checkBrandIcon(
  key: BrandIconKey,
  file: File,
  readPixels: (file: File) => Promise<IconPixels> = decodePixels,
): Promise<BrandIconCheck> {
  const refuse = (reason: string): BrandIconCheck => ({ ok: false, reason });

  const header = await readBytes(file, PNG_HEADER_BYTES);
  if (!header) return refuse(UNREADABLE);
  if (!PNG_SIGNATURE.every((byte, i) => header[i] === byte)) {
    return refuse('Use a PNG image. JPEG and other formats have no transparency.');
  }
  if (file.size > MAX_ICON_BYTES) {
    return refuse(`This file is ${formatFileSize(file.size)}. The limit is ${MAX_ICON_MB} MB.`);
  }
  if (header.length < PNG_HEADER_BYTES) return refuse(UNREADABLE);

  const view = new DataView(header.buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const { minSize } = BRAND_ICONS[key];
  if (width !== height) return refuse(`Use a square image. This one is ${width} × ${height} px.`);
  if (width < minSize) return refuse(`Use at least ${minSize} × ${minSize} px. This image is ${width} × ${height} px.`);
  if (width > MAX_ICON_SIZE) {
    return refuse(`Use at most ${MAX_ICON_SIZE} × ${MAX_ICON_SIZE} px. This image is ${width} × ${height} px.`);
  }

  const bytes = await readBytes(file);
  if (!bytes || !isWholePng(bytes)) return refuse(UNREADABLE);
  let pixels: IconPixels;
  try {
    pixels = await readPixels(file);
  } catch {
    return refuse(UNREADABLE);
  }
  if (key !== 'menuBarIconMacos') return { ok: true, warnings: [] };

  if (!hasTransparency(pixels.data)) {
    return refuse('This image has no transparent background, so macOS would draw a solid square.');
  }
  const warnings: string[] = [];
  if (isMostlySolid(pixels.data, pixels.width)) {
    warnings.push('This shape is almost solid, so it will look like a plain block in the menu bar.');
  }
  if (losesDetails(pixels.data)) {
    warnings.push('Details drawn in another color will disappear: macOS fills the whole shape with one color.');
  }
  return { ok: true, warnings };
}

/** `null` when the file cannot be read: moved or deleted after it was picked, or a cloud file that is not downloaded. */
async function readBytes(file: File, end = file.size): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await file.slice(0, end).arrayBuffer());
  } catch {
    return null;
  }
}

async function decodePixels(file: File): Promise<IconPixels> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas to read the image with');
    context.drawImage(bitmap, 0, 0);
    return { data: context.getImageData(0, 0, bitmap.width, bitmap.height).data, width: bitmap.width };
  } finally {
    bitmap.close();
  }
}
