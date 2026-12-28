/**
 * A Cloud Tenant Management (or Users) page whose read throws (CU-17tkuw6egnj): a page below a list keeps its Back
 * (`listHref`), so the column's header keeps the section as a link; a main page or a tab hands the header nothing.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { tenantPageErrorFallback } from './tenant-page-error';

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

function renderFallback(fallback: ReturnType<typeof tenantPageErrorFallback>) {
  act(() => root.render(<InColumn>{fallback(() => {}, { isOffline: false })}</InColumn>));
}

describe('tenantPageErrorFallback (CU-17tkuw6egnj)', () => {
  it('a page below a list: its title with a Back, so the header keeps the section and draws the title', () => {
    renderFallback(
      tenantPageErrorFallback('Tenant Details', "Couldn't load this tenant.", undefined, '/cloud-tenant-management'),
    );
    expect(readCrumbs(container)).toEqual({ title: 'Tenant Details', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this tenant.");
  });

  it('a main page (no list): its title alone, handing the header nothing', () => {
    renderFallback(tenantPageErrorFallback('Cloud Tenant Management', "Couldn't load the tenants."));
    expect(readCrumbs(container)).toBeNull();
  });
});
