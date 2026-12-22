/**
 * Which page `/settings/billing-usage` is, per shell: the phone gets the usage page alone (no billing page drawn, its
 * code not asked for), the web and the desktop app the billing page. The markup is made with no shell to ask, so the
 * render that hydrates it picks neither page, and the phone and the desktop app hydrate it without a mismatch.
 */

import { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShellKind } from '@/lib/platform';

const state = vi.hoisted(() => ({
  shell: 'web' as 'web' | 'mobile' | 'desktop',
  /** What each mounted page was: in order, so a page drawn for one render only is seen too. */
  drawn: [] as string[],
}));

vi.mock('@/lib/platform', () => ({
  shellKind: (): ShellKind => state.shell,
  isMobileShell: () => state.shell === 'mobile',
  isDesktopShell: () => state.shell === 'desktop',
}));
// The billing page is behind `next/dynamic`: a stand-in that says it was mounted, which is what asks for its code.
vi.mock('next/dynamic', () => ({
  default: () => () => {
    state.drawn.push('billing page');
    return <p>billing page</p>;
  },
}));
vi.mock('../usage/usage-view', () => ({
  UsageView: () => {
    state.drawn.push('usage page');
    return <p>usage page</p>;
  },
}));
vi.mock('./billing-sections', () => ({
  BillingSections: ({ readOnly }: { readOnly: boolean }) => (
    <p>{readOnly ? 'code pending, read-only' : 'code pending'}</p>
  ),
}));
vi.mock('./billing-page-frame', () => ({
  READ_ONLY_BILLING_ACTIONS: [],
  BillingPageFrame: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

import { BillingUsageView } from './billing-usage-view';

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  state.drawn = [];
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container.remove();
});

describe('a page opened inside the running app', () => {
  it.each([
    { shell: 'mobile', page: 'usage page' },
    { shell: 'desktop', page: 'billing page' },
    { shell: 'web', page: 'billing page' },
  ] as const)('draws the $page alone in the $shell shell, from the first render', ({ shell, page }) => {
    state.shell = shell;
    root = createRoot(container);
    act(() => root?.render(<BillingUsageView />));
    expect(container.textContent).toBe(page);
    expect(new Set(state.drawn)).toEqual(new Set([page]));
  });
});

describe('a page hydrated from its markup', () => {
  it.each([
    { shell: 'mobile', page: 'usage page' },
    { shell: 'desktop', page: 'billing page' },
    { shell: 'web', page: 'billing page' },
  ] as const)('takes over the markup in the $shell shell, then draws the $page', ({ shell, page }) => {
    state.shell = 'web';
    container.innerHTML = renderToString(<BillingUsageView />);
    expect(container.querySelector('main')?.textContent).toBe('code pending');
    state.drawn = [];

    state.shell = shell;
    const onRecoverableError = vi.fn();
    act(() => {
      root = hydrateRoot(container, <BillingUsageView />, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe(page);
    expect(new Set(state.drawn)).toEqual(new Set([page]));
  });
});
