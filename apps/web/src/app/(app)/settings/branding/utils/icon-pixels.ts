import { luminanceContrast, relativeLuminance } from '@flamingo-stack/openframe-frontend-core/utils';

/**
 * What macOS makes of a menu bar icon: a template image, of which it draws the opaque pixels in one color of its own.
 * These read that off the pixels (RGBA, as `getImageData` returns them).
 */

/** From here on a pixel counts as part of the shape macOS draws. */
const SHAPE_ALPHA = 128;
/** Over this share of its own box, a shape is a tile rather than a logo: a rounded app tile is about 95%, a circle 79%. */
const SOLID_SHARE = 0.85;
/** A part of the shape this large in a clearly different color is a detail the one-color drawing loses. */
const DETAIL_SHARE = 0.05;
const DETAIL_CONTRAST = 3;
/** The color steps the shape's main color is looked for in: 8 per channel. */
const COLOR_STEP = 32;

/** The API's own transparency rule: at least one pixel that is not fully opaque. */
export function hasTransparency(pixels: Uint8ClampedArray): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 255) return true;
  }
  return false;
}

/** The shape fills nearly all of the box around it, so macOS draws one solid block. */
export function isMostlySolid(pixels: Uint8ClampedArray, width: number): boolean {
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  let filled = 0;
  for (let i = 0; i < pixels.length / 4; i++) {
    if (pixels[i * 4 + 3] < SHAPE_ALPHA) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (top < 0) top = y;
    bottom = y;
    left = Math.min(left, x);
    right = Math.max(right, x);
    filled++;
  }
  if (filled === 0) return false;
  return filled / ((right - left + 1) * (bottom - top + 1)) > SOLID_SHARE;
}

/** Part of the shape stands out from its main color (a white letter on a teal badge): macOS fills both the same. */
export function losesDetails(pixels: Uint8ClampedArray): boolean {
  // Counted per color step, so a 4096 px icon costs one pass and at most 512 luminances.
  const counts = new Uint32Array(512);
  let shape = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < SHAPE_ALPHA) continue;
    shape++;
    counts[stepOf(pixels[i]) * 64 + stepOf(pixels[i + 1]) * 8 + stepOf(pixels[i + 2])]++;
  }
  if (shape === 0) return false;

  const steps = Array.from(counts, (count, key) => ({ count, luminance: stepLuminance(key) })).filter(s => s.count > 0);
  const main = steps.reduce((a, b) => (b.count > a.count ? b : a));
  const different = steps
    .filter(step => luminanceContrast(step.luminance, main.luminance) >= DETAIL_CONTRAST)
    .reduce((sum, step) => sum + step.count, 0);
  return different / shape >= DETAIL_SHARE;
}

function stepOf(channel: number): number {
  return Math.floor(channel / COLOR_STEP);
}

/** The luminance of a color step, taken at its middle. */
function stepLuminance(key: number): number {
  const middle = (step: number) => step * COLOR_STEP + COLOR_STEP / 2;
  return relativeLuminance(middle(Math.floor(key / 64)), middle(Math.floor(key / 8) % 8), middle(key % 8));
}
