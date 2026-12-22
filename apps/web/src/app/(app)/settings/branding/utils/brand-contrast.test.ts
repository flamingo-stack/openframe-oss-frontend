import { describe, expect, it } from 'vitest';
import { OPENFRAME_BRAND_COLOR } from '../types/branding';
import { brandContrast, lowContrastThemes } from './brand-contrast';

const themesOf = (color: string) => lowContrastThemes(color).map(({ theme }) => theme);

describe('lowContrastThemes', () => {
  it('names the theme a color is hard to see on', () => {
    expect(themesOf('#1B2A4A')).toEqual(['dark']);
    expect(themesOf('#FFF9C4')).toEqual(['light']);
  });

  it('is quiet for the OpenFrame pink and a bright teal', () => {
    expect(themesOf(OPENFRAME_BRAND_COLOR)).toEqual([]);
    expect(themesOf('#2BB3A3')).toEqual([]);
  });

  it('judges the light theme by the darker shade Fae draws there', () => {
    // As picked the pink is 2.9:1 on the light page; drawn 40% darker it is well over 3:1.
    expect(brandContrast(OPENFRAME_BRAND_COLOR, 'light')).toBeGreaterThan(6);
  });

  it('has nothing to say about a half-typed color', () => {
    expect(brandContrast('#12', 'dark')).toBeNull();
    expect(themesOf('#12')).toEqual([]);
  });
});
