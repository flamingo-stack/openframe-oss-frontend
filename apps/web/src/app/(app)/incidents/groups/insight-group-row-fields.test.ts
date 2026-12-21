/** What a grouped incident affects, as its list row reads it (CU-17tkuw6ggcx). */
import { describe, expect, it, vi } from 'vitest';
import type { insightGroupRowFields_affected$key } from '@/__generated__/insightGroupRowFields_affected.graphql';
import type { insightGroupRowFields_insightGroup$key } from '@/__generated__/insightGroupRowFields_insightGroup.graphql';
import { type IncidentAffected, moreAffectedCount, toIncidentGroupRow } from './insight-group-row-fields';

// The `graphql` tag needs the Relay transform; an @inline read hands back the record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

const GROUP = {
  id: 'g',
  insightGroupId: 'g-1',
  title: 'Disk space low',
  check: null,
  type: 'IT',
  severity: 'HIGH',
  status: 'NEW',
  snoozedUntil: null,
  acknowledgedUntil: null,
  resolvedBySystem: false,
  detectedAt: '2026-12-14T12:34:00Z',
  lastDetectedAt: null,
  deviceCount: 3,
  organizationId: 'org-1',
  organization: { id: 'o', name: 'Acme' },
  assigneeId: null,
  assignee: null,
} as unknown as insightGroupRowFields_insightGroup$key;

/** The row's `affected`, which these reads always ask for. */
function affectedOf(row: { affected?: IncidentAffected }): IncidentAffected {
  if (!row.affected) throw new Error('the row has no affected');
  return row.affected;
}

function affected(count: number, first: Record<string, unknown> | null): insightGroupRowFields_affected$key {
  return { affectedCount: count, firstAffected: first } as unknown as insightGroupRowFields_affected$key;
}

describe('what a grouped incident affects', () => {
  it('is absent where the list did not ask for it', () => {
    expect(toIncidentGroupRow(GROUP).affected).toBeUndefined();
  });

  it('names the first entity and counts the others beside it', () => {
    const row = toIncidentGroupRow(GROUP, affected(7, { type: 'DEVICE', entityId: 'm-1', name: 'Front desk' }));
    expect(row.affected).toEqual({ first: { type: 'DEVICE', entityId: 'm-1', name: 'Front desk' }, count: 7 });
    expect(moreAffectedCount(affectedOf(row))).toBe(6);
  });

  it('counts no others for one entity', () => {
    const row = toIncidentGroupRow(GROUP, affected(1, { type: 'DEVICE', entityId: 'm-1', name: null }));
    expect(row.affected?.first?.name).toBeNull();
    expect(moreAffectedCount(affectedOf(row))).toBe(0);
  });

  it('has no first entity for an incident with no findings, and nothing to count beside it', () => {
    const row = toIncidentGroupRow(GROUP, affected(0, null));
    expect(row.affected).toEqual({ first: null, count: 0 });
    expect(moreAffectedCount(affectedOf(row))).toBe(0);
  });
});
