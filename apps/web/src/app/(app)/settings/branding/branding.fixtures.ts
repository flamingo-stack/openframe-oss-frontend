import { crc32 } from 'node:zlib';
import type { ClientView } from '../ai-settings/types/ai-settings';
import type { Branding, BrandIconKey } from './types/branding';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/** Any chunks after a PNG's signature. */
export function pngOf(chunks: Uint8Array[], name = 'icon.png'): File {
  return new File([new Uint8Array(SIGNATURE), ...chunks.map(chunk => new Uint8Array(chunk))], name, {
    type: 'image/png',
  });
}

/** Around the picture's data: the signature (8), the header chunk (25), the data chunk's own fields (12), `IEND` (12). */
const EMPTY_PNG_BYTES = 57;

/**
 * A whole PNG of `bytes` bytes: the header with its size, the picture's data (blank, no test decodes it) and the end.
 */
export function pngFile(width: number, height = width, { bytes = 64, name = 'icon.png' } = {}): File {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  const blank = new Uint8Array(bytes - EMPTY_PNG_BYTES);
  return pngOf([pngChunk('IHDR', header), pngChunk('IDAT', blank), pngChunk('IEND', new Uint8Array())], name);
}

type Rgba = [number, number, number, number];
export const CLEAR: Rgba = [0, 0, 0, 0];
export const TEAL: Rgba = [43, 179, 163, 255];
export const WHITE: Rgba = [255, 255, 255, 255];

/** A square picture, one color per pixel. */
export function picture(size: number, colorAt: (x: number, y: number) => Rgba) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) data.set(colorAt(i % size, Math.floor(i / size)), i * 4);
  return { data, width: size };
}

export function brandingOf(
  hashes: Partial<Record<BrandIconKey, string>> = {},
  productName: string | null = null,
): Branding {
  const icon = (key: BrandIconKey) => {
    const hash = hashes[key];
    return hash ? { imageUrl: `/chat/images/${key}`, hash } : null;
  };
  return {
    productName,
    icons: {
      appIcon: icon('appIcon'),
      trayIconWindows: icon('trayIconWindows'),
      menuBarIconMacos: icon('menuBarIconMacos'),
    },
    revision: 'r1',
  };
}

export function clientViewOf(accentColor: string): ClientView {
  return {
    id: 'view-1',
    organizationId: null,
    assistantName: 'Bree',
    assistantAvatar: null,
    accentColor,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: null,
  };
}
