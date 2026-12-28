// Pins what the page slot draws between the shell's hold and the page (CU-17tkuw69uzq): on a landing route the
// landing skeleton while held, while the page's chunk is still loading (the page suspends) and while a self-hosted
// tenant's device status gate above the page waits; on the setup wizard its first screen (CU-17tkuw6gbbk). On any other
// route a self-hosted tenant gets the shell's loader in those last two waits (CU-17tkuw6e5x4), and SaaS, where nothing
// waits above the page, never draws it (CU-17tkuw6g5tv).

import { act, type ReactNode, use } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePageFallback } from './page-fallback-context';
import { PageSlot } from './page-slot';

const { mode } = vi.hoisted(() => ({ mode: { saas: true } }));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => mode.saas,
}));
vi.mock('@/app/(app)/mingo/home/manhattan-start-work', () => ({
  ManhattanStartWork: ({ live }: { live?: boolean }) => <p data-skeleton="start-work">{`live=${String(live)}`}</p>,
}));
vi.mock('@/app/(app)/mingo/home/mingo-new-chat', () => ({
  MingoNewChat: ({ live }: { live?: boolean }) => <p data-skeleton="new-chat">{`live=${String(live)}`}</p>,
}));
vi.mock('@/app/(app)/mingo/home/mingo-dashboard', () => ({
  MingoDashboard: () => <p data-skeleton="dashboard" />,
}));
vi.mock('@/app/(app)/dashboard/components/dashboard-content', () => ({
  DashboardOverviews: () => <p data-skeleton="oss-dashboard" />,
}));
vi.mock('@/app/(app)/setup/components/setup-loading-frame', () => ({
  SetupLoadingFrame: () => <p data-skeleton="setup" />,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mode.saas = true;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

function render(pathname: string, held: boolean, page: ReactNode, manhattan = true) {
  act(() =>
    root.render(
      <PageSlot pathname={pathname} manhattan={manhattan} held={held}>
        {page}
      </PageSlot>,
    ),
  );
}

/** Shown, not merely in the DOM: a suspended boundary keeps its old content, hidden with `display: none`. */
function shown(element: Element): boolean {
  for (let node: Element | null = element; node && node !== container; node = node.parentElement)
    if (node instanceof HTMLElement && node.style.display === 'none') return false;
  return true;
}

const skeleton = () => [...container.querySelectorAll('[data-skeleton]')].find(shown) ?? null;

/** A page whose chunk never arrives within the test: it suspends for good. */
const pending = new Promise<never>(() => {});
function LoadingPage(): ReactNode {
  return use(pending);
}

/** The device status gate's shape: the shell's stand-in while it waits. */
function WaitingGate() {
  return <>{usePageFallback()}</>;
}

describe('PageSlot', () => {
  it('draws Start Work in its loading form while the shell holds Mingo’s home', () => {
    render('/mingo', true, <p data-page="" />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('start-work');
    expect(skeleton()?.textContent).toBe('live=false');
    expect(container.querySelector('[data-page]')).toBeNull();
  });

  it('keeps the Start Work skeleton when the hold lets go while the page is still loading', () => {
    render('/mingo', true, <LoadingPage />);
    render('/mingo', false, <LoadingPage />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('start-work');
  });

  it('gives the gate above the page the Start Work skeleton to draw while it waits', () => {
    render('/mingo/', false, <WaitingGate />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('start-work');
  });

  it('draws the page once it can', () => {
    render('/mingo', false, <p data-page="" />);
    expect(container.querySelector('[data-page]')).not.toBeNull();
    expect(skeleton()).toBeNull();
  });

  it('draws the new chat outside Manhattan v2', () => {
    render('/mingo', false, <LoadingPage />, false);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('new-chat');
    expect(skeleton()?.textContent).toBe('live=false');
  });

  it('draws the SaaS dashboard skeleton on the dashboard', () => {
    render('/dashboard', false, <LoadingPage />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('dashboard');
  });

  it('draws the OSS dashboard skeleton on an OSS tenant', () => {
    mode.saas = false;
    render('/dashboard', false, <WaitingGate />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('oss-dashboard');
  });

  /** The shell's loader, shown: a busy region announcing "Loading the page". */
  const loader = () =>
    [...container.querySelectorAll('[aria-busy="true"]')].find(
      element => shown(element) && element.textContent?.includes('Loading the page'),
    ) ?? null;

  it('draws a self-hosted tenant the shell’s loader while another route’s page is still loading (CU-17tkuw6e5x4)', () => {
    mode.saas = false;
    render('/devices', false, <LoadingPage />);
    expect(skeleton()).toBeNull();
    expect(loader()).not.toBeNull();
  });

  it('gives a self-hosted tenant’s gate above another route’s page the shell’s loader to draw (CU-17tkuw6e5x4)', () => {
    mode.saas = false;
    render('/devices', false, <WaitingGate />);
    expect(loader()).not.toBeNull();
    expect(skeleton()).toBeNull();
  });

  it.each(['/devices', '/worktime/', '/customers', '/mingo/chat'])(
    'never draws the shell’s loader on SaaS ahead of the page’s own skeleton: %s (CU-17tkuw6g5tv)',
    pathname => {
      render(pathname, false, <LoadingPage />);
      expect(loader()).toBeNull();
      render(pathname, false, <WaitingGate />);
      expect(container.textContent).toBe('');
    },
  );

  it('gives the gate above the setup wizard its first screen to draw, not the shell’s loader (CU-17tkuw6gbbk)', () => {
    render('/setup/', false, <WaitingGate />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('setup');
    expect(loader()).toBeNull();
  });

  it('draws the setup wizard’s first screen while its page is still loading (CU-17tkuw6gbbk)', () => {
    render('/setup', false, <LoadingPage />);
    expect(skeleton()?.getAttribute('data-skeleton')).toBe('setup');
  });

  it('draws another route’s page, and no loader, once it can', () => {
    render('/devices', false, <p data-page="" />);
    expect(container.querySelector('[data-page]')).not.toBeNull();
    expect(loader()).toBeNull();
  });
});
