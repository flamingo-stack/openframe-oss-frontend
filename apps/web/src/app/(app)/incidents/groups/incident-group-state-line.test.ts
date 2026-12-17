/** The line that says where a grouped incident stands, when its status tag alone does not. */
import { describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '@/lib/format-date';
import { statusLine } from './incident-group-state-line';
import { incidentGroup } from './incident-group.fixtures';

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useLazyLoadQuery: vi.fn(),
}));

describe('the state line of a grouped incident', () => {
  it('says nothing for a new incident', () => {
    expect(statusLine(incidentGroup())).toBeNull();
  });

  it('a snoozed incident says until when', () => {
    const line = statusLine(incidentGroup({ status: 'SNOOZED', snoozedUntil: '2026-12-17T09:00:00Z' }));
    expect(line?.text).toBe(`Snoozed until ${formatDateTime('2026-12-17T09:00:00Z')}`);
  });

  it('an acknowledged incident says who, when, and when the acknowledgement runs out', () => {
    const line = statusLine(
      incidentGroup({
        status: 'ACKNOWLEDGED',
        acknowledgedByName: 'Dana',
        acknowledgedAt: '2026-12-16T10:00:00Z',
        acknowledgedUntil: '2026-12-16T14:00:00Z',
      }),
    );
    expect(line?.text).toBe(`Acknowledged by Dana at ${formatDateTime('2026-12-16T10:00:00Z')}`);
    expect(line?.detail).toContain(formatDateTime('2026-12-16T14:00:00Z'));
  });

  it('an acknowledgement with no end says it does not run out', () => {
    const line = statusLine(incidentGroup({ status: 'ACKNOWLEDGED' }));
    expect(line?.text).toBe('Acknowledged');
    expect(line?.detail).toMatch(/does not run out/);
  });

  it('an incident OpenFrame resolved itself says so, with when', () => {
    const line = statusLine(
      incidentGroup({ status: 'RESOLVED', resolvedBySystem: true, autoResolvedAt: '2026-12-15T12:55:16Z' }),
    );
    expect(line?.tone).toBe('success');
    expect(line?.text).toBe(`Resolved by OpenFrame · ${formatDateTime('2026-12-15T12:55:16Z')}`);
  });

  it('an incident a person resolved says nothing beyond its status', () => {
    expect(statusLine(incidentGroup({ status: 'RESOLVED' }))).toBeNull();
  });
});
