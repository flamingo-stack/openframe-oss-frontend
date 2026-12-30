import { ColumnBackSlot } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactNode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composerRouteOf } from '@/app/components/mingo-shell/mingo-dock-route';
import { routes } from '@/lib/routes';
import { ManhattanPageHeader } from './manhattan-page-header';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

/**
 * The page header in the server's HTML. A page hands its trail over from an effect, so that HTML is drawn without it:
 * on a phone the whole row came after the first paint and moved the page 56px down.
 */

const HIDDEN_ON_A_PHONE = 'max-[911px]:hidden';
const noop = () => {};

/** The page column as the shell lays it out on one column: the header, then the page. */
function column(pathname: string, page: ReactNode, { locked = false, noMingo = false, twoColumns = false } = {}) {
  return (
    <ColumnBackSlot enabled>
      <ManhattanPageHeader
        route={composerRouteOf(pathname)}
        pathname={pathname}
        search=""
        twoColumns={twoColumns}
        mode="page"
        openDialogId={null}
        chat={locked ? 'locked' : noMingo ? 'none' : 'on'}
        onFullScreen={noop}
        onRestoreSplit={noop}
        onShowChat={noop}
      />
      {page}
    </ColumnBackSlot>
  );
}

const STATUSES = (
  <PageLayout title="Ticket Statuses" backButton={{ onClick: noop }}>
    <p>page</p>
  </PageLayout>
);

let container: HTMLDivElement;
let root: Root | undefined;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
});

const header = () => container.querySelector('[data-column-header]');
const links = () =>
  [...(header()?.querySelectorAll('a') ?? [])].map(link => [link.textContent, link.getAttribute('href')]);

describe('ManhattanPageHeader in the server HTML', () => {
  it('has the row of a page under its section, its section already the link it stays', async () => {
    const page = column(routes.tickets.statuses, STATUSES);
    container.innerHTML = renderToString(page);
    expect(header()?.className).not.toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([['Tickets', routes.tickets.list]]);
    expect(header()?.querySelector('[aria-current="page"]')).toBeNull();

    const reported: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container, page, { onRecoverableError: error => reported.push(error) });
      await Promise.resolve();
    });
    expect(reported).toEqual([]);
    expect(header()?.className).not.toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([['Tickets', routes.tickets.list]]);
    expect(header()?.querySelector('[aria-current="page"]')?.textContent).toBe('Ticket Statuses');
  });

  it("keeps a section's main page without one on a phone, its name alone on a wide window", () => {
    container.innerHTML = renderToString(
      column(
        routes.tickets.list,
        <PageLayout title="Tickets">
          <p>page</p>
        </PageLayout>,
      ),
    );
    expect(header()?.className).toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([]);
    expect(header()?.textContent).toBe('Tickets');
  });

  it('has no row over the lock screen, which stands in the place of the page', () => {
    container.innerHTML = renderToString(column(routes.tickets.statuses, <p>Subscription ended</p>, { locked: true }));
    expect(header()?.className).toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([]);
  });

  it('has the row for a person without Mingo too, whose page stands alone with no button to the chat or away', () => {
    const page = column(routes.tickets.statuses, STATUSES, { noMingo: true, twoColumns: true });
    container.innerHTML = renderToString(page);
    expect(header()?.className).not.toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([['Tickets', routes.tickets.list]]);
    expect(header()?.querySelectorAll('button')).toHaveLength(0);

    container.innerHTML = renderToString(column(routes.tickets.statuses, STATUSES, { twoColumns: true }));
    expect([...(header()?.querySelectorAll('button') ?? [])].map(node => node.getAttribute('aria-label'))).toEqual([
      'Show the chat beside the page',
      'Close page',
    ]);
  });

  it('keeps the row, a way back to the section, when the page turns out to have nothing to show', async () => {
    const pathname = routes.devices.trash();
    container.innerHTML = renderToString(column(pathname, STATUSES));
    await act(async () => {
      root = hydrateRoot(container, column(pathname, STATUSES));
      await Promise.resolve();
    });
    act(() => root?.render(column(pathname, <p>Page Not Found</p>)));
    expect(header()?.className).not.toContain(HIDDEN_ON_A_PHONE);
    expect(links()).toEqual([['Devices', routes.devices.list]]);
  });
});
