import { ColumnBackSlot, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';
import { OssPageCrumbs } from './oss-page-crumbs';

const nav = vi.hoisted(() => ({ pathname: '/', push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  noHistory();
});

const BACK = { label: 'Back', onClick: vi.fn() };

/** A schedule's run, under its schedule: the level between Schedules and the page. */
function RunDetails({ title = 'Script Schedule Execution Details' }: { title?: string }) {
  useColumnParents([{ label: 'Nightly cleanup', href: routes.scripts.schedules.details('7') }]);
  return (
    <PageLayout title={title} backButton={BACK}>
      <p>page</p>
    </PageLayout>
  );
}

/** The OSS shell as `AppLayout` lays it out: the slot on (`ManhattanCentre` `crumbRow`), the row above the page. */
function renderInShell(page: ReactNode) {
  act(() =>
    root.render(
      <ColumnBackSlot enabled>
        <OssPageCrumbs />
        {page}
      </ColumnBackSlot>,
    ),
  );
}

const row = () => container.querySelector('[data-oss-page-crumbs]');
const rowLinks = () => [...(row()?.querySelectorAll('a') ?? [])];
const backButtons = () => [...container.querySelectorAll('button')].filter(b => /back/i.test(b.textContent ?? ''));

/** The OSS shell's crumb row in place of the page's Back (CU-17tkuw6e71m). */
describe('OssPageCrumbs', () => {
  it('draws the module as the classic sidebar names it, the levels, each a link, then the page itself; no Back', () => {
    nav.pathname = '/scripts/schedules/run/';
    renderInShell(<RunDetails />);
    expect(rowLinks().map(link => link.textContent)).toEqual(['Schedules', 'Nightly cleanup']);
    expect(rowLinks()[1]?.getAttribute('href')).toBe(routes.scripts.schedules.details('7'));
    // The page itself ends the row, as Manhattan v2's header ends it on a phone: not a link.
    expect(row()?.querySelector('[aria-current="page"]')?.textContent).toBe('Script Schedule Execution Details');
    expect(backButtons()).toHaveLength(0);
  });

  it("opens a crumb's page as the user left it, as a new step (CU-17tkuw6gtya)", () => {
    nav.pathname = '/scripts/schedules/run/';
    historyOf(`${routes.scripts.schedules.details('7')}&tab=history`, '/scripts/schedules/run/?id=1');
    renderInShell(<RunDetails />);
    act(() => rowLinks()[1]?.click());
    expect(nav.push).toHaveBeenCalledExactlyOnceWith(`${routes.scripts.schedules.details('7')}&tab=history`);
  });

  it('draws the module alone for a page with a Back and no title', () => {
    nav.pathname = '/scripts/schedules/run/';
    renderInShell(<RunDetails title="" />);
    expect(rowLinks().map(link => link.textContent)).toEqual(['Schedules']);
    expect(row()?.querySelector('[aria-current="page"]')).toBeNull();
    expect(backButtons()).toHaveLength(0);
  });

  it("draws nothing on a module's main page (no Back)", () => {
    nav.pathname = '/scripts/schedules/';
    renderInShell(
      <PageLayout title="Schedules">
        <p>page</p>
      </PageLayout>,
    );
    expect(row()).toBeNull();
  });
});
