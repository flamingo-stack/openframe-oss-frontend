/**
 * The compact top bar: shown by the stylesheet in the compact band until the window is read,
 * from md up once the shell knows the form is compact.
 */

import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ManhattanCompactBar } from './manhattan-compact-bar';
import type { CompactDrawer } from './use-compact-drawers';
import { COMPACT_BAND_FLEX } from './use-manhattan-squeeze';

interface BarOptions {
  openDrawer?: CompactDrawer | null;
  bandOnly?: boolean;
  noMingo?: boolean;
}

/** The bar's server markup. */
function bar({ openDrawer = null, ...options }: BarOptions = {}): HTMLDivElement {
  const container = document.createElement('div');
  container.innerHTML = renderToString(
    <ManhattanCompactBar openDrawer={openDrawer} onToggleChats={() => {}} onToggleNavigation={() => {}} {...options} />,
  );
  return container;
}

const barClasses = (bandOnly: boolean): string[] =>
  (bar({ bandOnly }).firstElementChild?.getAttribute('class') ?? '').split(/\s+/);

/** Each button as a screen reader has it: its name, and whether its panel is out. */
const buttons = (options?: BarOptions) =>
  [...bar(options).querySelectorAll('button')].map(button => ({
    name: button.getAttribute('aria-label'),
    expanded: button.getAttribute('aria-expanded'),
    pressed: button.getAttribute('aria-pressed'),
  }));

describe('ManhattanCompactBar', () => {
  it('is in the server markup shown only in the compact band before the window is read', () => {
    const classes = barClasses(true);
    expect(classes).toContain('hidden');
    expect(classes).toContain(COMPACT_BAND_FLEX);
    expect(classes).not.toContain('md:flex');
  });

  it('shows from md up once the window is read as compact', () => {
    const classes = barClasses(false);
    expect(classes).toContain('md:flex');
    expect(classes).not.toContain(COMPACT_BAND_FLEX);
  });

  it('has only the logo and the menu for a person without Mingo', () => {
    expect(buttons().map(button => button.name)).toEqual(['Mingo AI', 'Open navigation']);
    expect(buttons({ noMingo: true }).map(button => button.name)).toEqual(['Open navigation']);
  });

  it('says which drawer is out: the menu button offers to close it, the chats button keeps its name', () => {
    expect(buttons()).toEqual([
      { name: 'Mingo AI', expanded: 'false', pressed: null },
      { name: 'Open navigation', expanded: 'false', pressed: null },
    ]);
    expect(buttons({ openDrawer: 'navigation' })).toEqual([
      { name: 'Mingo AI', expanded: 'false', pressed: null },
      { name: 'Close navigation', expanded: 'true', pressed: null },
    ]);
    expect(buttons({ openDrawer: 'chats' })).toEqual([
      { name: 'Mingo AI', expanded: 'true', pressed: null },
      { name: 'Open navigation', expanded: 'false', pressed: null },
    ]);
  });
});
