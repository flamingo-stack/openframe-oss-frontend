import type { MouseEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';
import { crumbClick, stepsBackToCrumb } from './crumb-click';

const BASE = 'https://tenant.example/';
const at = (...paths: string[]) => paths.map(path => ({ url: new URL(path, BASE).href }));

/** A header crumb finds its page behind this one only when this one was opened over it (CU-17tkuw6dnq7). */
describe('stepsBackToCrumb', () => {
  it('finds the list one entry back, whatever its filters', () => {
    const entries = at('/devices/?search=hp&page=2', '/devices/details/?id=1');
    expect(stepsBackToCrumb('/devices', entries, 1, BASE)).toBe(1);
  });

  it("skips the entries this page added for itself (a paged table's pages)", () => {
    const entries = at(
      '/devices/',
      '/devices/details/?id=1',
      '/devices/details/?id=1&page=2',
      '/devices/details/?id=1&page=3',
    );
    expect(stepsBackToCrumb('/devices', entries, 3, BASE)).toBe(3);
  });

  it('opens the link when the user came from elsewhere: ticket → device, "Devices"', () => {
    const entries = at('/devices/', '/tickets/dialog/?id=7', '/devices/details/?id=1');
    expect(stepsBackToCrumb('/devices', entries, 2, BASE)).toBeNull();
  });

  it('climbs on past a page this one led to: the list this page was opened from on its earlier visit', () => {
    const entries = at(
      '/customers/?search=acme',
      '/customers/details/?id=7',
      '/devices/details/?id=1',
      '/customers/details/?id=7',
    );
    expect(stepsBackToCrumb('/customers', entries, 3, BASE)).toBe(3);
    // The earlier visit came from elsewhere, so the list further back is not the one this page was opened from.
    const fromTicket = at(
      '/customers/?search=acme',
      '/tickets/dialog/?id=7',
      '/customers/details/?id=7',
      '/devices/details/?id=1',
      '/customers/details/?id=7',
    );
    expect(stepsBackToCrumb('/customers', fromTicket, 4, BASE)).toBeNull();
  });

  it("matches the crumb's own params: another tab is another page", () => {
    expect(
      stepsBackToCrumb('/monitoring?tab=policies', at('/monitoring/?tab=queries', '/monitoring/policy/?id=1'), 1, BASE),
    ).toBeNull();
    expect(
      stepsBackToCrumb(
        '/monitoring?tab=policies',
        at('/monitoring/?tab=policies&search=disk', '/monitoring/policy/?id=1'),
        1,
        BASE,
      ),
    ).toBe(1);
  });

  it('finds a middle level: the device behind its remote shell', () => {
    const entries = at('/devices/', '/devices/details/?id=1&tab=hardware', '/devices/details/remote-shell/?id=1');
    expect(stepsBackToCrumb('/devices/details?id=1', entries, 2, BASE)).toBe(1);
    // Another device behind is not this crumb's.
    expect(stepsBackToCrumb('/devices/details?id=2', entries, 2, BASE)).toBeNull();
  });

  it('opens the link with nothing behind, or an entry it cannot read', () => {
    expect(stepsBackToCrumb('/devices', at('/devices/details/?id=1'), 0, BASE)).toBeNull();
    expect(stepsBackToCrumb('/devices', [{ url: null }, ...at('/devices/details/?id=1')], 1, BASE)).toBeNull();
    expect(
      stepsBackToCrumb(
        '/devices',
        [{ url: 'https://elsewhere.example/devices' }, ...at('/devices/details/?id=1')],
        1,
        BASE,
      ),
    ).toBeNull();
  });
});

/** What a plain click does: the crumb's page is a new entry, so the browser's Back returns here (CU-17tkuw6gtya). */
describe('crumbClick', () => {
  const push = vi.fn();
  let go: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    push.mockReset();
    go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
  });

  afterEach(() => {
    noHistory();
    vi.restoreAllMocks();
  });

  function click(href: string, onLeave?: () => void): { prevented: boolean } {
    const event = { preventDefault: vi.fn() };
    crumbClick(href, push, onLeave)(event as unknown as MouseEvent<HTMLAnchorElement>);
    return { prevented: event.preventDefault.mock.calls.length > 0 };
  }

  it('opens the list as the user left it, as a new entry', () => {
    historyOf('/devices/?search=hp&page=2', '/devices/details/?id=1');
    expect(click('/devices').prevented).toBe(true);
    expect(push).toHaveBeenCalledExactlyOnceWith('/devices/?search=hp&page=2');
    expect(go).not.toHaveBeenCalled();
  });

  it('leaves the click to the link when the user came from elsewhere, or the browser does not list its history', () => {
    historyOf('/devices/?search=hp', '/tickets/dialog/?id=7', '/devices/details/?id=1');
    expect(click('/devices').prevented).toBe(false);
    noHistory();
    expect(click('/devices').prevented).toBe(false);
    expect(push).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it.each([
    ['Remote Shell', routes.devices.remoteShell('1')],
    ['Remote Desktop', routes.devices.remoteDesktop('1')],
    ['File Manager', routes.devices.fileManager('1')],
  ])("goes back in history from %s, so the browser's Back does not connect to the device again", (_name, page) => {
    historyOf('/devices/', '/devices/details/?id=1', page);
    expect(click(routes.devices.details('1')).prevented).toBe(true);
    expect(go).toHaveBeenCalledExactlyOnceWith(-1);
    expect(push).not.toHaveBeenCalled();
  });

  it("runs the page's onLeave before it navigates", () => {
    historyOf('/devices/', '/devices/details/?id=1');
    const onLeave = vi.fn(() => expect(push).not.toHaveBeenCalled());
    click('/devices', onLeave);
    expect(onLeave).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledOnce();
  });
});
