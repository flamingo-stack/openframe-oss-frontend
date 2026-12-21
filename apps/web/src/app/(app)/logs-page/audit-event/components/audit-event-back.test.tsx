/**
 * The audit event page's way back (CU-17tkuw6e71m), as the header draws it ("Logs / Audit log / <action>") and as its
 * Back runs:
 * - "Audit log" opens the audit list behind the page (Logs › Audit log, a device's Activity, a recording; past events
 *   opened from a chain) as a new step, with its filters and page; otherwise the link opens Logs › Audit log
 * - a click that opens a new tab, or a browser without the Navigation API, is left to the link
 * - Back goes back in history to that list, else opens Logs › Audit log
 */

import {
  type ColumnCrumbs,
  useColumnCrumbs,
  useHandColumnBack,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageCrumbsOf, sectionOf } from '@/app/components/manhattan-shell/page-crumbs';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }) }));

import { AUDIT_LIST_HREF, auditListClick, useAuditEventBack } from './audit-event-back';

const ORIGIN = 'http://localhost:3000';
const at = (path: string) => ({ url: `${ORIGIN}${path}` });
const event = (id: string) => at(routes.logs.auditEvent(id));
const AUDIT_LIST = at(routes.logs.root({ tab: 'audit' }));
const ACTIVITY = at(routes.devices.details('m-1', { tab: 'activity' }));
const RECORDING = at(routes.devices.remoteSessionRecording('rec-1'));

/** The Navigation API's view of the history: these entries, the last one current. */
function historyOf(entries: { url: string | null }[]) {
  Object.defineProperty(window, 'navigation', {
    configurable: true,
    value: { currentEntry: { index: entries.length - 1 }, entries: () => entries },
  });
}

/** A click on a link, as React hands it: plain by default, or with what makes it open elsewhere. */
function click(init: Partial<Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>> = {}) {
  return {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...init,
    preventDefault: vi.fn(),
  } as unknown as MouseEvent<HTMLAnchorElement> & { preventDefault: ReturnType<typeof vi.fn> };
}

let go: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  push.mockReset();
  go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
});

afterEach(() => {
  Reflect.deleteProperty(window, 'navigation');
  vi.restoreAllMocks();
});

describe('the "Audit log" crumb', () => {
  it("opens Logs › Audit log right behind as the user left it, so the browser's Back returns to the event", () => {
    historyOf([at('/dashboard/'), at('/logs-page/?tab=audit&search=login'), event('a')]);
    const plain = click();
    auditListClick(push)(plain);
    expect(plain.preventDefault).toHaveBeenCalled();
    expect(push).toHaveBeenCalledExactlyOnceWith('/logs-page/?tab=audit&search=login');
    expect(go).not.toHaveBeenCalled();
  });

  it("opens a device's Activity behind events opened from a chain", () => {
    historyOf([ACTIVITY, event('a'), event('b'), event('c')]);
    auditListClick(push)(click());
    expect(push).toHaveBeenCalledWith(routes.devices.details('m-1', { tab: 'activity' }));
  });

  it("opens a recording's Audit Log section", () => {
    historyOf([RECORDING, event('a'), event('b')]);
    auditListClick(push)(click());
    expect(push).toHaveBeenCalledWith(routes.devices.remoteSessionRecording('rec-1'));
  });

  it('lets the link open Logs › Audit log when no audit list is behind', () => {
    historyOf([AUDIT_LIST, at('/devices/details/?id=m-1'), event('a')]);
    const plain = click();
    auditListClick(push)(plain);
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('leaves a click that opens a new tab to the link', () => {
    historyOf([AUDIT_LIST, event('a')]);
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const elsewhere = click(init);
      auditListClick(push)(elsewhere);
      expect(elsewhere.preventDefault).not.toHaveBeenCalled();
    }
    expect(push).not.toHaveBeenCalled();
  });

  it('lets the link open where the browser has no Navigation API', () => {
    const plain = click();
    auditListClick(push)(plain);
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

/** What the page made and what it gave its column's header, as the last render left them. */
const seen: { back: { label?: string; onClick: () => void } | null; crumbs: ColumnCrumbs | null } = {
  back: null,
  crumbs: null,
};

/** The page's side, as its `PageLayout` hands it: its title and the Back the hook makes. */
function EventPage() {
  const backButton = useAuditEventBack();
  useHandColumnBack(backButton, { title: 'Script run' });
  useEffect(() => {
    seen.back = backButton;
  });
  return null;
}

function HeaderProbe() {
  const crumbs = useColumnCrumbs();
  useEffect(() => {
    seen.crumbs = crumbs;
  });
  return null;
}

describe("the event page's header and Back", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    seen.back = null;
    seen.crumbs = null;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <InColumn>
          <HeaderProbe />
          <EventPage />
        </InColumn>,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('reads "Logs / Audit log / <action>" in the header', () => {
    expect(readCrumbs(container)).toEqual({
      title: 'Script run',
      titleLoading: false,
      parents: [{ label: 'Audit log', href: AUDIT_LIST_HREF }],
    });
    const crumbs = pageCrumbsOf(sectionOf(routes.logs.auditEvent('a')), seen.crumbs, push);
    expect(crumbs?.parents.map(({ label, href }) => ({ label, href }))).toEqual([
      { label: 'Logs', href: routes.logs.page },
      { label: 'Audit log', href: AUDIT_LIST_HREF },
    ]);
    expect(crumbs?.current).toBe('Script run');
  });

  it('clicks the header\'s "Audit log" by the page\'s rule: the list behind, else the link', () => {
    const auditLog = pageCrumbsOf(sectionOf(routes.logs.auditEvent('a')), seen.crumbs, push)?.parents[1];

    historyOf([AUDIT_LIST, event('a')]);
    const behind = click();
    auditLog?.onClick?.(behind);
    expect(behind.preventDefault).toHaveBeenCalled();
    expect(push).toHaveBeenCalledExactlyOnceWith(AUDIT_LIST_HREF);

    push.mockClear();
    historyOf([at('/dashboard/'), event('a')]);
    const fresh = click();
    auditLog?.onClick?.(fresh);
    expect(fresh.preventDefault).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('goes Back to the audit list behind', () => {
    historyOf([ACTIVITY, event('a'), event('b')]);
    act(() => seen.back?.onClick());
    expect(go).toHaveBeenCalledWith(-2);
    expect(push).not.toHaveBeenCalled();
  });

  it('opens Logs › Audit log on Back when no audit list is behind', () => {
    historyOf([at('/dashboard/'), event('a')]);
    act(() => seen.back?.onClick());
    expect(push).toHaveBeenCalledWith(AUDIT_LIST_HREF);
    expect(go).not.toHaveBeenCalled();
  });
});
