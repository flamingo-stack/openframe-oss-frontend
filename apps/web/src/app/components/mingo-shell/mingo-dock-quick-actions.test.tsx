/**
 * Mingo's quick actions over the docked composer: the quick-action set, with no caption. A
 * chip's click hands the action's instructions to the dock (`onSend`), which sends them at once; with no actions the
 * row still holds its line, unseen, as the chat's row over the composer does, so the dock keeps one height
 * (CU-17tkuw6fzqn).
 */

import { LoadingRegion } from '@flamingo-stack/openframe-frontend-core/components';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiQuickAction } from '@/app/(app)/settings/ai-settings/types/ai-settings';
import { ManhattanDockContext } from '../manhattan-shell/manhattan-dock-context';
import { MingoDockQuickActions } from './mingo-dock-quick-actions';

const { quickActions, viewport, composer } = vi.hoisted(() => ({
  quickActions: { value: [] as AiQuickAction[], loading: false },
  viewport: { mdUp: true as boolean | undefined },
  /** The slot the composer hangs in (`useManhattanComposerPlace`). */
  composer: { place: 'page' as 'page' | 'column' | null },
}));
vi.mock('../manhattan-shell/manhattan-composer-host', () => ({
  useManhattanComposerPlace: () => composer.place,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useMdUp: () => viewport.mdUp,
}));
vi.mock('@/app/(app)/mingo/hooks/use-mingo-quick-actions', () => ({
  useMingoQuickActions: () => ({ actions: quickActions.value, loading: quickActions.loading }),
}));

// The row measures how many chips fit; jsdom has no ResizeObserver (and no layout: all fit).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// The wall's marquee asks for reduced motion; jsdom has no matchMedia.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

const onSend = vi.fn<(text: string) => void>();
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  viewport.mdUp = true;
  onSend.mockClear();
  quickActions.value = [];
  quickActions.loading = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render() {
  act(() => root.render(<MingoDockQuickActions onSend={onSend} />));
}

function chip(label: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes(label));
  if (!match) throw new Error(`no chip "${label}"`);
  return match;
}

describe('MingoDockQuickActions', () => {
  it('hands a clicked quick action to the dock, which sends it', () => {
    quickActions.value = [
      { id: 'qa-1', name: 'Machines online', instructions: 'List every online machine with its customer' },
    ];
    render();
    act(() => chip('Machines online').click());
    expect(onSend).toHaveBeenCalledExactlyOnceWith('List every online machine with its customer');
  });

  // Figma `chat/dock` (node 4368:14042): OpenFrame's quick-action glyphs, "All" among them, are grey.
  it("draws the actions' icons and the All glyph in the shell's grey", () => {
    quickActions.value = [
      { id: 'qa-1', name: 'Machines online', instructions: 'List every online machine', iconName: 'search' },
      { id: 'qa-2', name: 'Run a script', instructions: 'Run a script', iconName: 'code' },
    ];
    render();
    expect(chip('Machines online').querySelector('.text-ods-text-panel-secondary')).not.toBeNull();
    const all = container.querySelector('[data-testid="quick-action-row-all-glyph"]');
    expect(all?.classList.contains('text-ods-text-panel-secondary')).toBe(true);
  });

  // The row takes the composer's inset (the dock's `composerInset`), so the two line up at every width: in the v2 chat
  // column from md none below 720px of content (`px-0 content-md:px-…`), the column pads it; under a page, on a phone
  // and outside v2, always spacing-system-m, so it never touches the sidebars beside a narrow centre (CU-17tkuw68taa).
  const WIDE = ['px-0', 'content-md:px-[var(--spacing-system-m)]'];
  const ALWAYS = ['px-[var(--spacing-system-m)]'];
  it.each([
    ['v2 chat column from md', true, true, 'column', WIDE, 'px-[var(--spacing-system-m)]'],
    ['v2 under a page from md', true, true, 'page', ALWAYS, 'px-0'],
    ['v2 on a phone', true, false, 'page', ALWAYS, 'px-0'],
    ['outside v2', false, true, null, ALWAYS, 'px-0'],
  ] as const)('is inset like the composer under it (%s)', (_name, manhattan, mdUp, place, expected, absent) => {
    viewport.mdUp = mdUp;
    composer.place = place;
    quickActions.value = [{ id: 'qa-1', name: 'Machines online', instructions: 'List every online machine' }];
    act(() =>
      root.render(
        <ManhattanDockContext.Provider value={manhattan}>
          <MingoDockQuickActions onSend={onSend} />
        </ManhattanDockContext.Provider>,
      ),
    );
    const classes = (container.firstElementChild as HTMLElement).className.split(' ');
    expect(classes).toEqual(expect.arrayContaining([...expected]));
    expect(classes).not.toContain(absent);
  });

  it('draws the wall with no caption and no "What to ask Mingo?"', () => {
    quickActions.value = [{ id: 'qa-1', name: 'Machines online', instructions: 'List every online machine' }];
    render();
    expect(container.querySelector('h2')).toBeNull();
    expect(container.textContent).not.toContain('Quick actions');
    expect(container.textContent).not.toContain('What to ask Mingo?');
  });

  // CU-17tkuw6fzqn: the chat's own row over the composer keeps its line with no action (lib `reserve`); the dock's
  // loading form must too, or a failed read (429) or an empty list drops the dock 183 → 147 → 183 px when the chat lands.
  it('holds its line, unseen and out of reach, with no actions', () => {
    render();
    const row = container.querySelector('[data-mingo-dock-quick-actions]');
    expect(row?.classList.contains('mb-[var(--spacing-system-xs)]')).toBe(true);
    const placeholder = row?.querySelector('[aria-hidden="true"].invisible');
    expect(placeholder).not.toBeNull();
    expect(placeholder?.hasAttribute('inert')).toBe(true);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('holds the same line when its read settles empty after its loading form', () => {
    quickActions.loading = true;
    render();
    expect(container.querySelector('[data-mingo-dock-quick-actions]')).not.toBeNull();
    quickActions.loading = false;
    render();
    expect(container.querySelector('[data-mingo-dock-quick-actions] [aria-hidden="true"].invisible')).not.toBeNull();
  });

  it("holds the wall's place while the actions are read, with no chip to press", () => {
    quickActions.loading = true;
    render();
    expect(container.innerHTML).toContain('data-loading-item');
    expect(container.querySelectorAll('button[aria-label]')).toHaveLength(0);
  });

  it("draws its loading form in a loading scope: the dock's first frame, before its chat has loaded", () => {
    quickActions.value = [{ id: 'qa-1', name: 'Machines online', instructions: 'List every online machine' }];
    act(() =>
      root.render(
        <LoadingRegion label="Loading Mingo">
          <MingoDockQuickActions onSend={onSend} />
        </LoadingRegion>,
      ),
    );
    // Inset like the composer under it, at the row's distance from it: the loaded dock's box.
    expect(container.innerHTML).toContain('mb-[var(--spacing-system-xs)]');
    expect(container.innerHTML).toContain('data-loading-item');
  });
});
