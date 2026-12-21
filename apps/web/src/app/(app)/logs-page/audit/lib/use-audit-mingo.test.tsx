/**
 * The audit pages' dock prompts: the Audit log tab's three, and an event page's, which follow the event the page read
 * (published with `useShowAuditEventToMingo`), only where the composer draws them and the audit log is on.
 */

import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditOutcome } from '@/generated/schema-enums';
import type { AuditEventMingoFacts } from './audit-mingo';
import { type AuditEventOnScreen, useAuditQuickActions, useShowAuditEventToMingo } from './use-audit-mingo';

const { nav, gate } = vi.hoisted(() => ({
  nav: { pathname: '/logs-page', search: 'tab=audit' },
  gate: { value: 'on' as 'loading' | 'on' | 'off' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock('@/app/hooks/use-audit-log-gate', () => ({
  useAuditLogGate: () => gate.value,
}));

const FAILED: AuditEventMingoFacts = {
  eventId: 'evt-1',
  actionLabel: 'Script run',
  outcome: AuditOutcome.FAILURE,
  hasFailures: true,
};

let container: HTMLDivElement;
let root: Root;
/** What the dock's hook returned last. */
const result = { current: { actions: undefined, loading: false } as ReturnType<typeof useAuditQuickActions> };

function Dock({ shown = true }: { shown?: boolean }) {
  const actions = useAuditQuickActions(shown);
  useEffect(() => {
    result.current = actions;
  });
  return null;
}

function EventPage({ onScreen }: { onScreen: AuditEventOnScreen | null }) {
  useShowAuditEventToMingo(onScreen);
  return null;
}

const render = (node: ReactNode) => act(() => root.render(node));
const labels = () => result.current.actions?.map(a => a.label);

beforeEach(() => {
  nav.pathname = '/logs-page';
  nav.search = 'tab=audit';
  gate.value = 'on';
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useAuditQuickActions', () => {
  it("offers the Audit log tab's prompts there", () => {
    render(<Dock />);
    expect(labels()).toEqual(['Who changed this?', 'What failed today?', 'What did Mingo do?']);
    expect(result.current.loading).toBe(false);
  });

  it('offers nothing on the Logs tab, elsewhere, or where the composer draws no quick actions', () => {
    nav.search = 'tab=logs';
    render(<Dock />);
    expect(result.current.actions).toBeUndefined();
    nav.pathname = '/devices';
    nav.search = 'tab=audit';
    render(<Dock />);
    expect(result.current.actions).toBeUndefined();
    nav.pathname = '/logs-page';
    render(<Dock shown={false} />);
    expect(result.current).toEqual({ actions: undefined, loading: false });
  });

  it('waits for the audit log gate, and offers nothing while the audit log is off', () => {
    gate.value = 'loading';
    render(<Dock />);
    expect(result.current).toEqual({ actions: undefined, loading: true });
    gate.value = 'off';
    render(<Dock />);
    expect(result.current).toEqual({ actions: undefined, loading: false });
  });

  it("follows the event page's event: Explain while it is read, then what its outcome calls for", () => {
    nav.pathname = '/logs-page/audit-event';
    nav.search = 'id=evt-1';
    render(
      <>
        <EventPage onScreen={null} />
        <Dock />
      </>,
    );
    expect(labels()).toEqual(['Explain this event']);
    expect(result.current.actions?.[0].prompt).toContain('[this event](record://audit_event/evt-1)');

    render(
      <>
        <EventPage onScreen={{ eventId: 'evt-1', event: FAILED }} />
        <Dock />
      </>,
    );
    expect(labels()).toEqual(['Explain this event', 'Why did it fail?', 'Retry on failed devices']);
    expect(result.current.actions?.[0].prompt).toContain('[Script run](record://audit_event/evt-1)');
  });

  it('offers nothing for an event the page did not find', () => {
    nav.pathname = '/logs-page/audit-event';
    nav.search = 'id=evt-gone';
    render(
      <>
        <EventPage onScreen={{ eventId: 'evt-gone', event: null }} />
        <Dock />
      </>,
    );
    expect(result.current.actions).toBeUndefined();
  });

  it("never offers another event's prompts, and forgets an event once its page leaves", () => {
    nav.pathname = '/logs-page/audit-event';
    nav.search = 'id=evt-2';
    render(
      <>
        <EventPage onScreen={{ eventId: 'evt-1', event: FAILED }} />
        <Dock />
      </>,
    );
    // The store still holds evt-1, but the address names evt-2: Explain evt-2 while its page reads it.
    expect(labels()).toEqual(['Explain this event']);
    expect(result.current.actions?.[0].prompt).toContain('record://audit_event/evt-2');

    nav.search = 'id=evt-1';
    render(<Dock />);
    expect(labels()).toEqual(['Explain this event']);
    expect(result.current.actions?.[0].prompt).toContain('[this event](record://audit_event/evt-1)');
  });

  it('offers nothing on an event page with no id', () => {
    nav.pathname = '/logs-page/audit-event';
    nav.search = '';
    render(<Dock />);
    expect(result.current.actions).toBeUndefined();
  });
});
