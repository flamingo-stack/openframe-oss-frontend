/**
 * A device's row in a grouped incident (Mingo Live Analyzer, CU-17tkuw67mf9): its own state is read from its finding's
 * status and whether the check is clean on it, and what it was measured against from the finding's thresholds.
 */
import { describe, expect, it, vi } from 'vitest';
import type { insightGroupMemberFields_insight$key } from '@/__generated__/insightGroupMemberFields_insight.graphql';
import { InsightCheckScopeType, InsightStatus, InsightThresholdDirection } from '@/generated/schema-enums';
import { toGlobalId } from '@/lib/relay-id';
import { isOpenMember, thresholdOf, toIncidentGroupMember } from './insight-group-member-fields';

// The `graphql` tag needs the Relay transform; an @inline read hands back the record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

function member(overrides: Record<string, unknown> = {}): insightGroupMemberFields_insight$key {
  return {
    id: toGlobalId('Insight', 'd702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6'),
    status: InsightStatus.NEW,
    cleared: false,
    clearedAt: null,
    joinedAt: '2026-12-14T12:34:00Z',
    machineId: 'm-1',
    machine: { nickname: null, hostname: 'users-MacBook-Pro.local', displayName: null, type: 'DESKTOP' },
    thresholds: [],
    ...overrides,
  } as unknown as insightGroupMemberFields_insight$key;
}

describe("a device's state in an incident", () => {
  it.each([
    [InsightStatus.NEW, false, 'OPEN'],
    [InsightStatus.ACKNOWLEDGED, false, 'OPEN'],
    [InsightStatus.SNOOZED, false, 'OPEN'],
    [InsightStatus.NEW, true, 'CLEARED'],
    [InsightStatus.ACKNOWLEDGED, true, 'CLEARED'],
    [InsightStatus.RESOLVED, false, 'RESOLVED'],
    [InsightStatus.ARCHIVED, false, 'ARCHIVED'],
  ])('a %s finding (clean: %s) is %s', (status, cleared, state) => {
    expect(toIncidentGroupMember(member({ status, cleared })).state).toBe(state);
  });

  it('a status this build does not know has no state, and is not open', () => {
    const row = toIncidentGroupMember(member({ status: 'REOPENED' }));
    expect(row.state).toBeNull();
    expect(isOpenMember(row)).toBe(false);
  });

  it('an open or cleared device can still be resolved; a resolved or archived one cannot', () => {
    expect(isOpenMember({ state: 'OPEN' })).toBe(true);
    expect(isOpenMember({ state: 'CLEARED' })).toBe(true);
    expect(isOpenMember({ state: 'RESOLVED' })).toBe(false);
    expect(isOpenMember({ state: 'ARCHIVED' })).toBe(false);
  });

  it('keeps the opaque id for the resolve mutation and the stored one beside it', () => {
    const row = toIncidentGroupMember(member());
    expect(row.id).toBe(toGlobalId('Insight', 'd702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6'));
    expect(row.insightId).toBe('d702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6');
    expect(row.deviceName).toBe('users-MacBook-Pro.local');
    expect(row.hasDevice).toBe(true);
  });

  it('a retired device is named by its id and links nowhere', () => {
    const row = toIncidentGroupMember(member({ machine: null }));
    expect(row.hasDevice).toBe(false);
    expect(row.deviceName).toBe('m-1');
    expect(row.deviceType).toBeNull();
  });
});

describe('the threshold a device was measured against', () => {
  it('says nothing for a finding recorded before thresholds were kept', () => {
    expect(thresholdOf(null)).toEqual({ threshold: null, appliesTo: null });
  });

  it('an on/off check has no threshold to apply anywhere', () => {
    expect(thresholdOf([])).toEqual({ threshold: 'On / off', appliesTo: null });
  });

  it('names the value and where it was set', () => {
    expect(
      thresholdOf([
        {
          unit: 'PERCENT',
          firesWhen: InsightThresholdDirection.BELOW,
          value: 10,
          scopeType: InsightCheckScopeType.TAG,
          scopeName: 'kiosk',
        },
      ]),
    ).toEqual({ threshold: 'Below 10%', appliesTo: 'Tag · kiosk' });
  });

  it('joins several parameters, and lists each scope once', () => {
    expect(
      thresholdOf([
        {
          unit: 'PERCENT',
          firesWhen: InsightThresholdDirection.BELOW,
          value: 80,
          scopeType: InsightCheckScopeType.DEFAULT,
          scopeName: null,
        },
        {
          unit: null,
          firesWhen: InsightThresholdDirection.ABOVE,
          value: 1000,
          scopeType: InsightCheckScopeType.DEFAULT,
          scopeName: null,
        },
      ]),
    ).toEqual({ threshold: 'Below 80% or above 1000', appliesTo: 'Default · all devices' });
  });
});
