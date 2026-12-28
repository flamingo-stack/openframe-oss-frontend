import { describe, expect, it, vi } from 'vitest';
import { CLEAR, picture, pngFile, TEAL, WHITE } from '../branding.fixtures';
import type { BrandIconKey } from '../types/branding';
import { checkBrandIcon } from './check-brand-icon';

const SIZE = 64;
const inCircle = (x: number, y: number, radius: number) => (x - 31.5) ** 2 + (y - 31.5) ** 2 <= radius ** 2;
/** A ring: a logo with its middle cut out. */
const CUT_OUT_LOGO = picture(SIZE, (x, y) => (inCircle(x, y, 28) && !inCircle(x, y, 14) ? TEAL : CLEAR));

const check = (key: BrandIconKey, file: File, pixels = CUT_OUT_LOGO) => checkBrandIcon(key, file, async () => pixels);
const reasonOf = async (...args: Parameters<typeof check>) => {
  const result = await check(...args);
  return result.ok ? null : result.reason;
};

describe('checkBrandIcon refuses what the API or Fae would not take', () => {
  it('a JPEG, whatever its name and type say', async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], 'logo.png', { type: 'image/png' });
    expect(await reasonOf('appIcon', jpeg)).toContain('Use a PNG image');
  });

  it('a picture that is not square, with its size', async () => {
    expect(await reasonOf('trayIconWindows', pngFile(96, 32))).toBe('Use a square image. This one is 96 × 32 px.');
  });

  it.each([
    ['appIcon', 1024],
    ['trayIconWindows', 32],
    ['menuBarIconMacos', 36],
  ] as const)('%s under %i px', async (key, min) => {
    expect(await reasonOf(key, pngFile(min - 1))).toContain(`at least ${min} × ${min} px`);
    expect(await reasonOf(key, pngFile(min))).toBeNull();
  });

  it('over 4096 px, which Fae cannot draw, before the picture is decoded', async () => {
    const readPixels = vi.fn(async () => CUT_OUT_LOGO);
    const result = await checkBrandIcon('appIcon', pngFile(4097), readPixels);
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('at most 4096 × 4096 px') });
    expect(readPixels).not.toHaveBeenCalled();
    expect(await reasonOf('appIcon', pngFile(4096))).toBeNull();
  });

  it('over 5 MB', async () => {
    const limit = 5 * 1024 * 1024;
    expect(await reasonOf('appIcon', pngFile(1024, 1024, { bytes: limit + 1 }))).toContain('The limit is 5 MB');
    expect(await reasonOf('appIcon', pngFile(1024, 1024, { bytes: Math.round(6.3 * 1024 * 1024) }))).toBe(
      'This file is 6.3 MB. The limit is 5 MB.',
    );
    expect(await reasonOf('appIcon', pngFile(1024, 1024, { bytes: limit }))).toBeNull();
  });

  it('a PNG that does not decode', async () => {
    const broken = checkBrandIcon('appIcon', pngFile(1024), () => Promise.reject(new Error('bad data')));
    expect(await broken).toEqual({ ok: false, reason: 'This file could not be read as a PNG image' });
  });

  // The decode is a success here, as it is in Firefox.
  it.each(['appIcon', 'trayIconWindows', 'menuBarIconMacos'] as const)('a PNG cut in half, for %s', async key => {
    const whole = pngFile(1024, 1024, { bytes: 4000 });
    expect(await reasonOf(key, whole)).toBeNull();
    const half = new File([whole.slice(0, 2000)], 'half.png', { type: 'image/png' });
    expect(await reasonOf(key, half)).toBe('This file could not be read as a PNG image');
  });

  it('a file that is gone by the time it is read', async () => {
    const gone = pngFile(1024);
    gone.slice = () => {
      throw new DOMException('The file could not be found', 'NotFoundError');
    };
    expect(await reasonOf('appIcon', gone)).toBe('This file could not be read as a PNG image');
  });

  it('a menu bar icon with no transparent pixel; the other two icons may be opaque', async () => {
    const opaque = picture(SIZE, () => TEAL);
    expect(await reasonOf('menuBarIconMacos', pngFile(64), opaque)).toContain('no transparent background');
    expect(await reasonOf('trayIconWindows', pngFile(64), opaque)).toBeNull();
  });
});

describe('checkBrandIcon warns about a menu bar icon that macOS draws as a blob', () => {
  const warningsOf = async (pixels: typeof CUT_OUT_LOGO) => {
    const result = await check('menuBarIconMacos', pngFile(64), pixels);
    return result.ok ? result.warnings.join(' ') : 'refused';
  };

  it('a tile with rounded corners: almost solid', async () => {
    const cornerCut = (x: number, y: number) => Math.min(x, 63 - x) + Math.min(y, 63 - y) < 8;
    expect(await warningsOf(picture(SIZE, (x, y) => (cornerCut(x, y) ? CLEAR : TEAL)))).toContain('almost solid');
  });

  it('a badge with a white letter: the letter disappears', async () => {
    const letter = (x: number, y: number) => x >= 26 && x < 38 && y >= 18 && y < 46;
    const badge = picture(SIZE, (x, y) => (letter(x, y) ? WHITE : inCircle(x, y, 28) ? [10, 60, 70, 255] : CLEAR));
    const warnings = await warningsOf(badge);
    expect(warnings).toContain('will disappear');
    expect(warnings).not.toContain('almost solid');
  });

  it('not a logo with its details cut out', async () => {
    expect(await warningsOf(CUT_OUT_LOGO)).toBe('');
  });
});
