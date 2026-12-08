/**
 * An audit event as one row of the list: what each cell shows, and the names the rows teach the chips.
 */

import { describe, expect, it, vi } from 'vitest';
import type { auditRow_event$data, auditRow_event$key } from '@/__generated__/auditRow_event.graphql';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { asInstant } from '@/lib/graphql-scalars';

// `readInlineData` hands the node back: the fixtures are the fragment's fields.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import { NO_ROW_LABELS, originToolLabel, rememberRowLabels, toAuditRow } from './audit-row';

type AuditRowFields = Omit<auditRow_event$data, ' $fragmentType'>;

const event = (fields: Partial<AuditRowFields> = {}): auditRow_event$key => {
  const data: AuditRowFields = {
    id: 'AuditEvent:1',
    eventId: 'evt-1',
    occurredAt: asInstant('2026-12-08T09:32:41Z'),
    action: 'ticket.update',
    actionLabel: 'Ticket edited',
    outcome: 'SUCCESS',
    actorType: 'USER',
    actorName: 'Kai Novak',
    actorEmail: 'kai@acme.test',
    onBehalfOfName: null,
    sourceIp: null,
    originTool: null,
    correlationId: null,
    parentEventId: null,
    hasFailures: false,
    organizationId: 'org-1',
    organization: { name: 'Acme Logistics' },
    deviceId: null,
    device: null,
    targetType: 'TICKET',
    targetTypeLabel: 'Ticket',
    targetId: 'tkt-9',
    targetName: 'Printer offline',
    ...fields,
  };
  return data as unknown as auditRow_event$key;
};

describe('toAuditRow', () => {
  it('carries what the shown columns draw', () => {
    const row = toAuditRow(event(), 'Acme MSP');
    expect(row).toMatchObject({
      id: 'AuditEvent:1',
      eventId: 'evt-1',
      actionLabel: 'Ticket edited',
      outcome: AuditOutcome.SUCCESS,
      actorType: AuditActorType.USER,
      actor: { primary: 'Kai Novak' },
      target: 'Printer offline',
      customer: 'Acme Logistics',
      isChild: false,
      hasFailures: false,
    });
  });

  it("names the tenant's own organization for an event of no customer, and a gone customer by its id", () => {
    expect(toAuditRow(event({ organizationId: null, organization: null }), 'Acme MSP').customer).toBe('Acme MSP');
    expect(toAuditRow(event({ organization: null }), 'Acme MSP').customer).toBe('org-1');
  });

  it('marks an event another one started, and shows the code of an action the backend has no name for', () => {
    const row = toAuditRow(event({ parentEventId: 'evt-0', actionLabel: ' ' }), null);
    expect(row.isChild).toBe(true);
    expect(row.actionLabel).toBe('ticket.update');
  });

  it('keeps an outcome and an actor type this build does not know, and reads such an actor as a person', () => {
    // A value this build does not know: what Relay types as "%future added value".
    const row = toAuditRow(
      event({ outcome: 'PARTIAL' as AuditRowFields['outcome'], actorType: 'ROBOT' as AuditRowFields['actorType'] }),
      null,
    );
    expect(row.outcome).toBeNull();
    expect(row.outcomeCode).toBe('PARTIAL');
    expect(row.actorType).toBeNull();
    expect(row.actorTypeCode).toBe('ROBOT');
    expect(row.actor?.primary).toBe('Kai Novak');
  });

  it('falls back to the target id, and to the device id when the device is gone', () => {
    const row = toAuditRow(event({ targetName: null, deviceId: 'm-1', device: null }), null);
    expect(row.target).toBe('tkt-9');
    expect(row.device).toBe('m-1');
  });

  it('names the integrated tools as people call them', () => {
    expect(originToolLabel('MESHCENTRAL')).toBe('MeshCentral');
    expect(originToolLabel('M365')).toBe('Microsoft 365');
    expect(originToolLabel('NEWTOOL')).toBe('NEWTOOL');
    expect(originToolLabel(' ')).toBeNull();
  });
});

describe('rememberRowLabels', () => {
  it('learns the names of the actions, target types and customers the rows carry', () => {
    const known = rememberRowLabels(NO_ROW_LABELS, [event()]);
    expect(known).toEqual({
      action: { 'ticket.update': 'Ticket edited' },
      target: { TICKET: 'Ticket' },
      customer: { 'org-1': 'Acme Logistics' },
    });
  });

  it('keeps the first name seen for a value when two rows name it differently', () => {
    const known = rememberRowLabels(NO_ROW_LABELS, [event(), event({ actionLabel: 'Ticket changed' })]);
    expect(known.action['ticket.update']).toBe('Ticket edited');
    expect(rememberRowLabels(known, [event(), event({ actionLabel: 'Ticket changed' })])).toBe(known);
  });

  it('returns what it knew, the same object, when the rows teach it nothing new', () => {
    const known = rememberRowLabels(NO_ROW_LABELS, [event()]);
    expect(rememberRowLabels(known, [event()])).toBe(known);
  });
});
