/**
 * Create Ticket on Incident Details (CU-17tkuw6fcge): the new-ticket form gets the incident's group, so the ticket is
 * linked to the whole incident; an incident without a group starts the form exactly as before.
 */

import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import type { Incident } from './incident-transform';
import { ticketPrefillFor } from './ticket-prefill';

const INCIDENT: Incident = {
  id: 'SW5zaWdodDppLTE=',
  insightId: 'i-1',
  insightGroupId: '6b1fbcc61686c86ba8d02b27',
  title: "Antivirus isn't working",
  type: 'SECURITY',
  severity: 'HIGH',
  status: 'NEW',
  snoozedUntil: null,
  detectedAt: '2026-12-14T08:00:00Z',
  machineId: 'm-1',
  hasDevice: true,
  deviceName: 'WIN-3A3KP1QG4VP',
  deviceType: null,
  organizationId: 'org-1',
  organizationName: 'Default',
  assignee: { id: 'u-1', name: 'Dana', deleted: false },
  description: 'Antivirus is off or out of date.',
  interval: 300,
  queryResult: null,
};

/** The query the Create Ticket link opens the form with. */
const linkParams = (incident: Incident) =>
  new URL(routes.tickets.new(ticketPrefillFor(incident)), 'http://localhost').searchParams;

describe('ticketPrefillFor', () => {
  it("hands the form the incident's group beside the finding, device and the rest", () => {
    const params = linkParams(INCIDENT);

    expect(params.get('insightGroupId')).toBe('6b1fbcc61686c86ba8d02b27');
    expect(Object.fromEntries(params)).toMatchObject({
      title: "Antivirus isn't working",
      insightId: 'i-1',
      insightTitle: "Antivirus isn't working",
      deviceId: 'm-1',
      deviceName: 'WIN-3A3KP1QG4VP',
      organizationId: 'org-1',
      organizationName: 'Default',
      assigneeId: 'u-1',
      assigneeName: 'Dana',
    });
  });

  it('leaves the group out for an incident without one', () => {
    const params = linkParams({ ...INCIDENT, insightGroupId: null });

    expect(params.has('insightGroupId')).toBe(false);
    expect(params.get('insightId')).toBe('i-1');
  });

  it('starts unassigned when the assignee is deleted, and carries the head of a long description', () => {
    const prefill = ticketPrefillFor({
      ...INCIDENT,
      assignee: { id: 'u-2', name: 'Gone', deleted: true },
      description: 'd'.repeat(1_500),
    });

    expect(prefill.assigneeId).toBeUndefined();
    expect(prefill.assigneeName).toBeUndefined();
    expect(prefill.description).toHaveLength(1_000);
  });
});
