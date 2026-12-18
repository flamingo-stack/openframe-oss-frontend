/**
 * Create Ticket on a grouped incident: the ticket is filed from the finding that opened it and linked to the whole
 * incident, so the new-ticket form also adds the incident's other devices.
 */
import { describe, expect, it } from 'vitest';
import { groupTicketPrefill } from './group-ticket-prefill';
import { incidentGroup } from './incident-group.fixtures';
import type { IncidentGroupMember } from './insight-group-member-fields';

const LEAD_MEMBER: IncidentGroupMember = {
  id: 'SW5zaWdodDpkNzAyZDZlYS1mYzc4LTNhYWYtYTEyNy0xYWEyY2YyYTdlYTY',
  insightId: 'd702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6',
  status: 'NEW',
  state: 'OPEN',
  clearedAt: null,
  joinedAt: '2026-12-14T12:34:00Z',
  machineId: 'm-1',
  hasDevice: true,
  deviceName: 'users-MacBook-Pro.local',
  deviceType: 'DESKTOP',
  threshold: 'On / off',
  appliesTo: null,
};

describe('Create Ticket on a grouped incident', () => {
  it('links the ticket to the incident and files it from the finding that opened it', () => {
    const prefill = groupTicketPrefill(incidentGroup(), {
      member: LEAD_MEMBER,
      description: 'This Mac accepts remote SSH logins.',
      interval: 3600,
    });
    expect(prefill).toEqual({
      title: 'SSH is turned on',
      description: 'This Mac accepts remote SSH logins.',
      organizationId: 'org-1',
      organizationName: 'Default',
      deviceId: 'm-1',
      deviceName: 'users-MacBook-Pro.local',
      assigneeId: undefined,
      assigneeName: undefined,
      insightId: 'd702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6',
      insightTitle: 'SSH is turned on',
      insightGroupId: '6b1fc6211686c86ba8d02bbb',
    });
  });

  it("starts with the incident's owner, but not a deleted one the ticket picker cannot offer", () => {
    const owner = groupTicketPrefill(incidentGroup({ assignee: { id: 'u-1', name: 'Dana', deleted: false } }), null);
    expect(owner).toMatchObject({ assigneeId: 'u-1', assigneeName: 'Dana' });
    const gone = groupTicketPrefill(incidentGroup({ assignee: { id: 'u-2', name: 'Deleted', deleted: true } }), null);
    expect(gone.assigneeId).toBeUndefined();
  });

  it('an incident whose findings are all gone still links the ticket to the incident', () => {
    const prefill = groupTicketPrefill(incidentGroup(), null);
    expect(prefill.insightGroupId).toBe('6b1fc6211686c86ba8d02bbb');
    expect(prefill.insightId).toBeUndefined();
    expect(prefill.deviceId).toBeUndefined();
  });

  it('cuts a long description to what the form takes', () => {
    const prefill = groupTicketPrefill(incidentGroup(), {
      member: LEAD_MEMBER,
      description: 'x'.repeat(5000),
      interval: null,
    });
    expect(prefill.description).toHaveLength(1000);
  });
});
