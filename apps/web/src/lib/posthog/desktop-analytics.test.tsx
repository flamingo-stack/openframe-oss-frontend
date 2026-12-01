/**
 * What counts as a new page in the desktop app: a new path, or a new entity on a detail page. A tab,
 * a filter or a search is the same page.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/devices/', search: '' }));
const analytics = vi.hoisted(() => ({ start: vi.fn(), pageview: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/lib/posthog/desktop-posthog', () => ({
  startDesktopPostHog: analytics.start,
  captureDesktopPageview: analytics.pageview,
}));

import { DesktopAnalytics } from './desktop-analytics';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  Object.assign(nav, { pathname: '/devices/', search: '' });
});

function navigate(pathname: string, search = '') {
  Object.assign(nav, { pathname, search });
  act(() => root.render(<DesktopAnalytics />));
}

describe('DesktopAnalytics', () => {
  it('starts the client once and counts the first page', () => {
    navigate('/devices/');
    navigate('/devices/');
    expect(analytics.start).toHaveBeenCalledTimes(1);
    expect(analytics.pageview).toHaveBeenCalledTimes(1);
  });

  it('counts a new path', () => {
    navigate('/devices/');
    navigate('/logs-page/');
    expect(analytics.pageview).toHaveBeenCalledTimes(2);
  });

  it('counts a new entity on the same detail page', () => {
    navigate('/devices/details/', 'id=m-1');
    navigate('/devices/details/', 'id=m-2');
    navigate('/help-center/releases/detail/', 'slug=a');
    navigate('/help-center/releases/detail/', 'slug=b');
    expect(analytics.pageview).toHaveBeenCalledTimes(4);
  });

  it('does not count a tab, a filter, a search or a page of a list', () => {
    navigate('/devices/details/', 'id=m-1');
    navigate('/devices/details/', 'id=m-1&tab=hardware');
    navigate('/devices/', 'statuses=ONLINE');
    navigate('/devices/', 'statuses=ONLINE&search=mac&page=2');
    expect(analytics.pageview).toHaveBeenCalledTimes(2);
  });
});
