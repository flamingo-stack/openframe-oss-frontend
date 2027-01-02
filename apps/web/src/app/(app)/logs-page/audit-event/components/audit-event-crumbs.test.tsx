/**
 * The audit event page's levels (CU-17tkuw6e71m), as the header draws them ("Logs / Audit log / <action>"):
 * - "Audit log" opens the audit list behind the page (Logs › Audit log, a device's Activity, a recording; past events
 *   opened from a chain) as a new step, with its filters and page; otherwise the link opens Logs › Audit log
 * - in a browser without the Navigation API the click is left to the link
 */

import {
  type ColumnCrumbs,
  useColumnCrumbs,
  useHandPageTrail,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageCrumbsOf, sectionOf } from '@/app/components/manhattan-shell/page-crumbs';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const push = vi.fn();

import { AUDIT_EVENT_LEVELS, AUDIT_LIST_HREF } from './audit-event-crumbs';

const ORIGIN = 'http://localhost:3000';
const at = (path: string) => ({ url: `${ORIGIN}${path}` });
const event = (id: string) => at(routes.logs.auditEvent(id));
const AUDIT_LIST = at(routes.logs.root({ tab: 'audit' }));
const ACTIVITY = at(routes.devices.details('m-1', { tab: 'activity' }));
const TIMELINE = at(routes.incidents.details('g-1', { tab: 'timeline' }));
const RECORDING = at(routes.devices.remoteSessionRecording('rec-1'));

/** The Navigation API's view of the history: these entries, the last one current. */
function historyOf(entries: { url: string | null }[]) {
  Object.defineProperty(window, 'navigation', {
    configurable: true,
    value: { currentEntry: { index: entries.length - 1 }, entries: () => entries },
  });
}

/** A plain click on a link. */
const click = () =>
  ({ button: 0, preventDefault: vi.fn() }) as unknown as MouseEvent<HTMLAnchorElement> & {
    preventDefault: ReturnType<typeof vi.fn>;
  };

let go: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  push.mockReset();
  go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
});

afterEach(() => {
  Reflect.deleteProperty(window, 'navigation');
  vi.restoreAllMocks();
});

/** What the page gave its column's header, as the last render left it. */
const seen: { crumbs: ColumnCrumbs | null } = { crumbs: null };

/** The page's side, as its `PageLayout` hands it: its title and its levels. */
function EventPage() {
  useHandPageTrail(AUDIT_EVENT_LEVELS, { title: 'Script run' });
  return null;
}

function HeaderProbe() {
  const crumbs = useColumnCrumbs();
  useEffect(() => {
    seen.crumbs = crumbs;
  });
  return null;
}

describe("the event page's header", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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

  /** A click on the header's "Audit log", with these pages behind. */
  function clickAuditLog(entries?: { url: string | null }[]) {
    if (entries) historyOf(entries);
    const plain = click();
    pageCrumbsOf(sectionOf(routes.logs.auditEvent('a')), seen.crumbs, push)?.parents[1]?.onClick?.(plain);
    return plain;
  }

  it.each([
    ['Logs › Audit log as the user left it', at('/logs-page/?tab=audit&search=login'), [event('a')]],
    ["a device's Activity, behind events opened from a chain", ACTIVITY, [event('a'), event('b'), event('c')]],
    ["a recording's Audit Log section", RECORDING, [event('a'), event('b')]],
    ["an incident's Timeline", TIMELINE, [event('a')]],
  ])('"Audit log" opens %s, as a new step: the browser\'s Back returns to the event', (_name, list, events) => {
    expect(clickAuditLog([at('/dashboard/'), list, ...events]).preventDefault).toHaveBeenCalled();
    expect(push).toHaveBeenCalledExactlyOnceWith(list.url.slice(ORIGIN.length));
    expect(go).not.toHaveBeenCalled();
  });

  it.each([
    ['no audit list is right behind', [AUDIT_LIST, at('/devices/details/?id=m-1'), event('a')]],
    ['the browser does not list its history', undefined],
  ])('leaves the click to the link (Logs › Audit log) when %s', (_name, entries) => {
    expect(clickAuditLog(entries).preventDefault).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
