import type { ClientView } from '../ai-settings/types/ai-settings';
import type { Branding, BrandIconKey } from './types/branding';

/** The start of a real PNG: its signature and the header chunk with its size, which is all the size rules read. */
export function pngFile(width: number, height = width, { bytes = 64, name = 'icon.png' } = {}): File {
  const data = new Uint8Array(Math.max(bytes, 24));
  data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(data.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([data], name, { type: 'image/png' });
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
