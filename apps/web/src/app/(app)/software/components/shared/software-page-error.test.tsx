/**
 * A Software page whose read throws (CU-17tkuw6egnj): a detail page's error state keeps its Back (`listHref`), so the
 * column's header keeps the section as a link; a section's main page hands the header nothing, as before.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { softwarePageErrorFallback } from './software-page-error';

vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderFallback(fallback: ReturnType<typeof softwarePageErrorFallback>) {
  act(() => root.render(<InColumn>{fallback(() => {}, { isOffline: false })}</InColumn>));
}

describe('softwarePageErrorFallback (CU-17tkuw6egnj)', () => {
  it('a detail page: its title with a Back, so the header keeps the section and draws the title', () => {
    renderFallback(softwarePageErrorFallback('Software Details', "Couldn't load this software.", '/software'));
    expect(readCrumbs(container)).toEqual({ title: 'Software Details', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this software.");
  });

  it("a section's main page (no list): its title alone, handing the header nothing", () => {
    renderFallback(softwarePageErrorFallback('Software', "Couldn't load software."));
    expect(readCrumbs(container)).toBeNull();
  });
});
