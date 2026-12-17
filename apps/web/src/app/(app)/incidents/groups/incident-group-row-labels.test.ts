/** The line under a grouped incident's status tag on the Incidents list. */
import { describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '@/lib/format-date';
import { formatTimeLeft, groupStatusTime } from './incident-group-row-labels';
import { incidentGroup } from './incident-group.fixtures';

vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

const NOW = new Date('2026-12-16T12:00:00Z');

describe('time left until a moment', () => {
  it.each([
    ['2026-12-16T12:00:30Z', '1m left'],
    ['2026-12-16T12:45:00Z', '45m left'],
    ['2026-12-16T13:00:00Z', '1h left'],
    ['2026-12-16T15:10:00Z', '4h left'],
    ['2026-12-17T11:00:00Z', '23h left'],
    ['2026-12-17T12:00:00Z', '1d left'],
    ['2026-12-19T13:00:00Z', '4d left'],
  ])('until %s reads %s', (until, text) => {
    expect(formatTimeLeft(until, NOW)).toBe(text);
  });

  it('a moment that has passed is due now', () => {
    expect(formatTimeLeft('2026-12-16T11:00:00Z', NOW)).toBe('Due now');
  });

  it('a value that is not an instant reads nothing', () => {
    expect(formatTimeLeft('soon', NOW)).toBe('');
  });
});

describe('the status line of a grouped incident row', () => {
  it('a new incident has none: the Detected column says when', () => {
    expect(groupStatusTime(incidentGroup(), NOW)).toBe('');
  });

  it('an acknowledged incident counts down to New', () => {
    const row = incidentGroup({ status: 'ACKNOWLEDGED', acknowledgedUntil: '2026-12-16T15:00:00Z' });
    expect(groupStatusTime(row, NOW)).toBe('3h left');
  });

  it('an acknowledgement that does not run out has none', () => {
    expect(groupStatusTime(incidentGroup({ status: 'ACKNOWLEDGED' }), NOW)).toBe('');
  });

  it('a snoozed incident says until when', () => {
    const row = incidentGroup({ status: 'SNOOZED', snoozedUntil: '2026-12-17T09:00:00Z' });
    expect(groupStatusTime(row, NOW)).toBe(`Until ${formatDateTime('2026-12-17T09:00:00Z')}`);
  });

  it('an incident OpenFrame resolved says so; one a technician resolved has none', () => {
    expect(groupStatusTime(incidentGroup({ status: 'RESOLVED', resolvedBySystem: true }), NOW)).toBe('By OpenFrame');
    expect(groupStatusTime(incidentGroup({ status: 'RESOLVED' }), NOW)).toBe('');
  });
});
