import { describe, expect, it } from 'vitest';
import { BRAND_ICONS } from './branding';

describe('BRAND_ICONS rules', () => {
  it("start with the rules every icon shares, then the icon's own", () => {
    expect(BRAND_ICONS.trayIconWindows.rules).toBe(
      'PNG, square, 32 × 32 px or larger, up to 5 MB. Shown in full color at a small size.',
    );
  });

  it.each([
    ['appIcon', 1024],
    ['menuBarIconMacos', 36],
  ] as const)('%s states its own smallest side, %i px', (key, min) => {
    expect(BRAND_ICONS[key].rules).toMatch(new RegExp(`^PNG, square, ${min} × ${min} px or larger, up to 5 MB\\. \\S`));
  });
});
