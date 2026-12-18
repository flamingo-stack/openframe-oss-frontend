import { describe, expect, it } from 'vitest';
import { AuditActorType } from '@/generated/schema-enums';
import { NO_AUDIT_SELECTIONS } from './audit-filters';
import {
  auditListColumns,
  deviceAuditNote,
  deviceAuditPlace,
  incidentAuditPlace,
  placeListFilter,
  placeSelections,
  sessionAuditPlace,
  sessionPastRetention,
} from './audit-place';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-10T12:00:00.000Z');

describe('the places of the audit list', () => {
  it("fixes a grouped incident's Timeline to its events by target, the system's and people's, with no toolbar", () => {
    const place = incidentAuditPlace('6b1fc6211686c86ba8d02bbb');
    expect(place.filter).toEqual({ targetTypes: ['INSIGHT_GROUP'], targetIds: ['6b1fc6211686c86ba8d02bbb'] });
    expect(place.columns).toEqual(['actor', 'action', 'outcome']);
    expect(place.toolbar).toBe(false);
    expect(place.hideWhenEmpty).toBe(false);
  });

  it("fixes a device's list to its events, with every funnel but Customer and the toolbar", () => {
    const place = deviceAuditPlace('m-1');
    expect(place.filter).toEqual({ deviceIds: ['m-1'] });
    expect(place.columns).toEqual(['actor', 'action', 'target', 'outcome']);
    expect(place.toolbar).toBe(true);
    expect(place.searchPlaceholder).not.toMatch(/device/i);
    expect(place.hideWhenEmpty).toBe(false);
  });

  it("fixes a session's list to its events by target, with Actor, Action and Outcome and no toolbar", () => {
    const place = sessionAuditPlace('s-1', { keepWhenEmpty: false });
    expect(place.filter).toEqual({ targetTypes: ['REMOTE_SESSION'], targetIds: ['s-1'] });
    expect(place.columns).toEqual(['actor', 'action', 'outcome']);
    expect(place.toolbar).toBe(false);
    expect(place.hideWhenEmpty).toBe(true);
    expect(sessionAuditPlace('s-1', { keepWhenEmpty: true }).hideWhenEmpty).toBe(false);
  });

  it('names the device in the line above its Activity', () => {
    expect(deviceAuditNote('DESKTOP-7Q2')).toMatch(/^Everything done to DESKTOP-7Q2 or from it: /);
  });

  it('tells a session past the 92-day retention, and nothing for an unreadable date', () => {
    expect(sessionPastRetention(new Date(NOW - 93 * DAY).toISOString(), NOW)).toBe(true);
    expect(sessionPastRetention(new Date(NOW - 91 * DAY).toISOString(), NOW)).toBe(false);
    expect(sessionPastRetention('not a date', NOW)).toBe(false);
  });
});

describe('a list on a place', () => {
  const ticks = {
    ...NO_AUDIT_SELECTIONS,
    actor: [AuditActorType.MINGO],
    target: ['TICKET'],
    customer: ['org-1'],
  };

  it("reads only the ticks of the place's funnels", () => {
    expect(placeSelections(ticks, sessionAuditPlace('s-1', { keepWhenEmpty: false }))).toEqual({
      ...NO_AUDIT_SELECTIONS,
      actor: [AuditActorType.MINGO],
    });
    expect(placeSelections(ticks, deviceAuditPlace('m-1'))).toEqual({ ...ticks, customer: [] });
    expect(placeSelections(ticks, undefined)).toBe(ticks);
  });

  it("adds the place's filter and drops topLevelOnly; without a place the filter is the list's", () => {
    const listFilter = { occurredFrom: '2026-09-09T12:00:00.000Z' as never, topLevelOnly: true };
    expect(placeListFilter(listFilter, deviceAuditPlace('m-1'))).toEqual({
      occurredFrom: listFilter.occurredFrom,
      deviceIds: ['m-1'],
    });
    expect(placeListFilter(listFilter, undefined)).toBe(listFilter);
  });

  it("shows the place's funnel columns, else every one", () => {
    expect(auditListColumns(deviceAuditPlace('m-1'))).not.toContain('customer');
    expect(auditListColumns(undefined)).toEqual(['actor', 'action', 'target', 'customer', 'outcome']);
  });
});
