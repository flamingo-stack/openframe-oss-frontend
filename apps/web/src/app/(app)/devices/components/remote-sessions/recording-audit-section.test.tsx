/**
 * The recording page's Audit Log section: the session's list (`sessionAuditPlace`), titled, left out while it is empty;
 * a session older than the 92-day retention keeps it, with the line that says where its events went. Nothing where the
 * audit log is off or its gate is not read yet.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditListPlace } from '@/app/(app)/logs-page/audit/lib/audit-place';

const seen = vi.hoisted(() => ({ place: null as AuditListPlace | null }));
// The audit log's gate (a saas tenant, its flag, the grid), as the real hook answers it.
const audit = vi.hoisted(() => ({ gate: 'on' as 'loading' | 'on' | 'off' }));
vi.mock('@/app/hooks/use-audit-log-gate', () => ({ useAuditLogGate: () => audit.gate }));
vi.mock('@/app/(app)/logs-page/audit/components/audit-log-list', () => ({
  AuditLogList: ({ place, header }: { place: AuditListPlace; header: ReactNode }) => {
    seen.place = place;
    return <div>{header}</div>;
  },
}));

import { SESSION_PAST_RETENTION_NOTE } from '@/app/(app)/logs-page/audit/lib/audit-place';
import { RecordingAuditSection } from './recording-audit-section';

const NOW = Date.parse('2026-12-10T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
// The QA session the section was checked against (its recording 01M8VGJNP1P427G61Q1MX997X1).
const SESSION = '01M8VGH1AZNZJRFX5W4H3M7ZRQ';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  seen.place = null;
  audit.gate = 'on';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const renderSection = (startedAt: string) =>
  act(() => root.render(<RecordingAuditSection sessionId={SESSION} startedAt={startedAt} />));

describe('RecordingAuditSection', () => {
  it("lists the session's events under Audit Log, left out while there are none", () => {
    renderSection(new Date(NOW - 3 * DAY).toISOString());
    expect(container.querySelector('h2')?.textContent).toBe('Audit Log');
    expect(seen.place?.filter).toEqual({ targetTypes: ['REMOTE_SESSION'], targetIds: [SESSION] });
    expect(seen.place?.hideWhenEmpty).toBe(true);
    expect(container.textContent).not.toContain(SESSION_PAST_RETENTION_NOTE);
  });

  it('draws nothing, and reads nothing, where the audit log is off or while its gate is read', () => {
    for (const gate of ['off', 'loading'] as const) {
      audit.gate = gate;
      renderSection(new Date(NOW - 3 * DAY).toISOString());
      expect(container.innerHTML).toBe('');
      expect(seen.place).toBeNull();
    }
  });

  it('keeps the section for a session past the retention, with the line that says so', () => {
    renderSection(new Date(NOW - 120 * DAY).toISOString());
    expect(seen.place?.hideWhenEmpty).toBe(false);
    expect(container.textContent).toContain(SESSION_PAST_RETENTION_NOTE);
  });
});
