/**
 * A page whose record failed to load (CU-17tkuw6egnj): its title, not a bare error card, so the column's header gets
 * the page (the section then a link) and the page's crumb.
 */

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from './column-crumbs.fixtures';
import { PageLoadFailure } from './page-load-failure';

const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[], back: vi.fn() }));

vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return safeBack.back;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  safeBack.fallbacks = [];
  safeBack.back.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

function EditPageFailure() {
  // An edit page names its own crumb; its record's level is left out, it could not be read.
  useColumnParents([], { current: 'Edit' });
  return (
    <PageLoadFailure title="Edit Policy" listHref="/monitoring?tab=policies">
      <p>Policy not found</p>
    </PageLoadFailure>
  );
}

describe('PageLoadFailure (CU-17tkuw6egnj)', () => {
  it('hands the header its title, so the section stays a link before it', () => {
    render(
      <PageLoadFailure title="Script Execution Details" listHref="/scripts">
        <p>Execution not found</p>
      </PageLoadFailure>,
    );
    expect(readCrumbs(container)).toEqual({ title: 'Script Execution Details', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Execution not found');
  });

  it('keeps the crumb an edit page names itself ("Edit"), with no level for the record it couldn\'t read', () => {
    render(<EditPageFailure />);
    expect(readCrumbs(container)).toEqual({ title: 'Edit', titleLoading: false, parents: [] });
  });

  it("goes Back as the page's own Back does, with the list as the way out when nothing is behind", () => {
    render(
      <PageLoadFailure title="Policy" listHref="/monitoring?tab=policies">
        <p>Policy not found</p>
      </PageLoadFailure>,
    );
    expect(safeBack.fallbacks.at(-1)).toBe('/monitoring?tab=policies');
  });
});
