/**
 * The audit event page's way back (CU-17tkuw6e71m), as the header draws it ("Logs / Audit log / <action>") and as its
 * Back runs:
 * - "Audit log" goes back to the audit list behind the page (Logs › Audit log, a device's Activity, a recording; past
 *   events opened from a chain), so the list keeps its filters and page; otherwise the link opens Logs › Audit log
 * - a click that opens a new tab, or a browser without the Navigation API, is left to the link
 * - Back goes back to that list the same way, else opens Logs › Audit log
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

import { AUDIT_LIST_HREF, backToAuditListClick, useAuditEventBack } from './audit-event-back';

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
  it('goes back to Logs › Audit log right behind', () => {
    historyOf([at('/dashboard/'), AUDIT_LIST, event('a')]);
    const plain = click();
    backToAuditListClick(plain);
    expect(plain.preventDefault).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith(-1);
  });

  it("goes back past events opened from a chain to a device's Activity", () => {
    historyOf([ACTIVITY, event('a'), event('b'), event('c')]);
    backToAuditListClick(click());
    expect(go).toHaveBeenCalledWith(-3);
  });

  it("goes back to a recording's Audit Log section", () => {
    historyOf([RECORDING, event('a'), event('b')]);
    backToAuditListClick(click());
    expect(go).toHaveBeenCalledWith(-2);
  });

  it('lets the link open Logs › Audit log when no audit list is behind', () => {
    historyOf([AUDIT_LIST, at('/devices/details/?id=m-1'), event('a')]);
    const plain = click();
    backToAuditListClick(plain);
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it('leaves a click that opens a new tab to the link', () => {
    historyOf([AUDIT_LIST, event('a')]);
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const elsewhere = click(init);
      backToAuditListClick(elsewhere);
      expect(elsewhere.preventDefault).not.toHaveBeenCalled();
    }
    expect(go).not.toHaveBeenCalled();
  });

  it('lets the link open where the browser has no Navigation API', () => {
    const plain = click();
    backToAuditListClick(plain);
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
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
    const crumbs = pageCrumbsOf(sectionOf(routes.logs.auditEvent('a')), seen.crumbs);
    expect(crumbs?.parents.map(({ label, href }) => ({ label, href }))).toEqual([
      { label: 'Logs', href: routes.logs.page },
      { label: 'Audit log', href: AUDIT_LIST_HREF },
    ]);
    expect(crumbs?.current).toBe('Script run');
  });

  it('clicks the header\'s "Audit log" by the page\'s rule: back to the list behind, else the link', () => {
    const auditLog = pageCrumbsOf(sectionOf(routes.logs.auditEvent('a')), seen.crumbs)?.parents[1];

    historyOf([AUDIT_LIST, event('a')]);
    const behind = click();
    auditLog?.onClick?.(behind);
    expect(behind.preventDefault).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith(-1);

    go.mockClear();
    historyOf([at('/dashboard/'), event('a')]);
    const fresh = click();
    auditLog?.onClick?.(fresh);
    expect(fresh.preventDefault).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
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
