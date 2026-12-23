import { getContrastRatio, parseHexColor } from '@flamingo-stack/openframe-frontend-core/utils';

/**
 * How the brand color reads in the Fae window. The measure is a link's: the color drawn straight on the page, the way
 * Fae draws it. A button needs no check of its own: its label is picked to be readable on any color
 * (`getReadableTextColor`, 3.9:1 at worst).
 */

/** WCAG 2.1, 1.4.11: what a control needs against its background. */
export const MIN_CONTRAST = 3;

/** Fae's two themes, in the order the previews show them. */
export const FAE_THEMES = ['dark', 'light'] as const;

export type FaeTheme = (typeof FAE_THEMES)[number];

/**
 * Fae's two pages (the lib's `--color-bg`) and how much black its accent text gets on each (the lib's `--text-shade`,
 * `ods-colors.css`): the light theme darkens links, so a color is judged there as it is drawn, not as it was picked.
 */
const FAE_PAGES: Record<FaeTheme, { background: [number, number, number]; textShade: number }> = {
  dark: { background: [22, 22, 22], textShade: 0 },
  light: { background: [250, 250, 250], textShade: 0.4 },
};

/** The contrast of text in `color` on Fae's page, 1 to 21. `null` for something that is not a hex color. */
export function brandContrast(color: string, theme: FaeTheme): number | null {
  const rgb = parseHexColor(color);
  if (!rgb) return null;
  const { background, textShade } = FAE_PAGES[theme];
  const [r, g, b] = rgb.map(channel => channel * (1 - textShade));
  return getContrastRatio([r, g, b], background);
}

/** The themes where the color is too close to the page, with the ratio it gets. */
export function lowContrastThemes(color: string): { theme: FaeTheme; ratio: number }[] {
  return FAE_THEMES.flatMap(theme => {
    const ratio = brandContrast(color, theme);
    return ratio !== null && ratio < MIN_CONTRAST ? [{ theme, ratio }] : [];
  });
}
