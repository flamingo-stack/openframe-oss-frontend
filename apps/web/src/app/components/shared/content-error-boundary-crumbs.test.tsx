/**
 * A page whose read throws (CU-17tkuw6egnj): the boundary's redrawn title hands the column's header the page only when
 * it comes with a Back (`listHref`, a page below a list), so the header keeps the section as a link. A section's main
 * page passes no list and hands nothing, as before: the header draws the section as the page.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from './column-crumbs.fixtures';
import { ContentErrorBoundary } from './content-error-boundary';

vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));

function Throws(): ReactNode {
  throw new Error('read failed');
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // React reports what a boundary caught; the failure is the case under test.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

describe('ContentErrorBoundary title and the header crumbs (CU-17tkuw6egnj)', () => {
  it('a page below a list: its title with a Back, so the header keeps the section and draws the title', () => {
    render(
      <ContentErrorBoundary title="Incident" message="Couldn't load this incident." listHref="/incidents">
        <Throws />
      </ContentErrorBoundary>,
    );
    expect(readCrumbs(container)).toEqual({ title: 'Incident', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this incident.");
  });

  it("a section's main page (no list): its title alone, handing the header nothing", () => {
    render(
      <ContentErrorBoundary title="Scripts" message="Couldn't load scripts.">
        <Throws />
      </ContentErrorBoundary>,
    );
    expect(readCrumbs(container)).toBeNull();
    expect(container.textContent).toContain("Couldn't load scripts.");
  });
});
