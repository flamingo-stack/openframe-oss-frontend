import { describe, expect, it } from 'vitest';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { mingoDialogLink, routes } from '@/lib/routes';
import {
  auditApprovedBy,
  auditChatLink,
  auditEventMissing,
  auditFullRecord,
  auditOutcomeAlert,
  stepsBackToAuditList,
} from './audit-event-fields';

describe('auditOutcomeAlert', () => {
  it('gives a failure the error tone, its reason, and says a retry may help', () => {
    expect(auditOutcomeAlert(AuditOutcome.FAILURE, ' No answer in 5 minutes ')).toEqual({
      variant: 'error',
      title: 'This action failed',
      lines: ['No answer in 5 minutes', 'Something broke along the way. The same action may succeed on a retry.'],
    });
  });

  it('gives a refusal the warning tone and says a retry will not change it', () => {
    const alert = auditOutcomeAlert(AuditOutcome.REFUSED, null);
    expect(alert?.variant).toBe('warning');
    expect(alert?.lines).toEqual(['Someone said no: OpenFrame or an integrated tool. A retry will not change that.']);
  });

  it('gives a success none', () => {
    expect(auditOutcomeAlert(AuditOutcome.SUCCESS, 'ignored')).toBeNull();
  });
});

describe('auditApprovedBy', () => {
  it('is the approver, with how they approved when the details say so', () => {
    expect(auditApprovedBy('Dana Moss', null)).toBe('Dana Moss');
    expect(auditApprovedBy('Dana Moss', { allowedBy: 'for this chat' })).toBe('Dana Moss, for this chat');
    expect(auditApprovedBy(null, { allowedBy: 'Memory rule “Always approve: restart spooler”' })).toBe(
      'Memory rule “Always approve: restart spooler”',
    );
  });

  it('is nothing without an approver or a text allowedBy', () => {
    expect(auditApprovedBy(null, { allowedBy: { kind: 'SESSION' } })).toBeNull();
    expect(auditApprovedBy('  ', ['allowedBy'])).toBeNull();
  });
});

describe('auditFullRecord', () => {
  it('keeps the stored fields in the backend order, null for those not given, nothing the API adds', () => {
    const record = auditFullRecord({
      eventId: 'ev-1',
      action: 'ticket.update',
      changes: { status: { before: 'A', after: 'B' } },
    });
    const keys = Object.keys(record);
    expect(keys).toHaveLength(32);
    // The names the record keeps, each after its id, as the backend orders them.
    expect(keys.slice(keys.indexOf('organizationId'), keys.indexOf('organizationId') + 4)).toEqual([
      'organizationId',
      'organizationName',
      'deviceId',
      'deviceName',
    ]);
    expect(keys.slice(0, 4)).toEqual(['eventId', 'schemaVersion', 'occurredAt', 'action']);
    expect(keys.at(-1)).toBe('changes');
    expect(record.eventId).toBe('ev-1');
    expect(record.reason).toBeNull();
    expect(keys).not.toContain('actionLabel');
    expect(keys).not.toContain('organization');
  });
});

describe('auditChatLink', () => {
  it('opens a technician’s Mingo chat', () => {
    expect(auditChatLink({ targetType: 'DIALOG', targetId: 'dlg-7', actorType: AuditActorType.USER })).toEqual({
      href: mingoDialogLink('dlg-7'),
      mingoDialogId: 'dlg-7',
    });
  });

  it('opens the ticket conversation of a chat with Fae', () => {
    expect(auditChatLink({ targetType: 'DIALOG', targetId: 'dlg-8', actorType: AuditActorType.END_USER })).toEqual({
      href: routes.tickets.dialog('dlg-8', { tab: 'chat' }),
      mingoDialogId: null,
    });
  });

  it('has no link for another target or a chat without an id', () => {
    expect(auditChatLink({ targetType: 'TICKET', targetId: 't-1', actorType: AuditActorType.USER })).toBeNull();
    expect(auditChatLink({ targetType: 'DIALOG', targetId: null, actorType: AuditActorType.USER })).toBeNull();
  });
});

describe('stepsBackToAuditList', () => {
  const at = (path: string) => ({ url: `https://tenant.example${path}` });
  const list = at('/logs-page/?tab=audit&auditSearch=kai&auditCursor=c-2');
  const event = (id: string) => at(`/logs-page/audit-event/?id=${id}`);

  it('is one step when the list is right behind', () => {
    expect(stepsBackToAuditList([at('/dashboard/'), list, event('a')], 2)).toBe(1);
  });

  it('walks back over events opened from a chain to the list', () => {
    expect(stepsBackToAuditList([list, event('a'), event('b'), event('c')], 3)).toBe(3);
  });

  it("goes back to a device's Activity and to a recording, with their ticks and page", () => {
    const activity = at('/devices/details/?id=m-1&tab=activity&auditActor=MINGO&auditCursor=c-2');
    const recording = at('/devices/details/remote-session/?id=rec-1&auditOutcome=FAILURE');
    expect(stepsBackToAuditList([at('/devices/'), activity, event('a')], 2)).toBe(1);
    expect(stepsBackToAuditList([recording, event('a'), event('b')], 2)).toBe(2);
  });

  it("goes back to an incident's Timeline, not to its other tabs", () => {
    const timeline = at('/incidents/details/?id=g-1&tab=timeline');
    expect(stepsBackToAuditList([at('/incidents/'), timeline, event('a')], 2)).toBe(1);
    expect(stepsBackToAuditList([timeline, event('a'), event('b')], 2)).toBe(2);
    expect(stepsBackToAuditList([at('/incidents/details/?id=g-1'), event('a')], 1)).toBeNull();
    expect(stepsBackToAuditList([at('/incidents/details/?id=g-1&tab=affected'), event('a')], 1)).toBeNull();
  });

  // The page each `*AuditPlace` builder's list is shown on. A new builder fails the first check until its page is
  // here and in `AUDIT_LIST_PAGES`: without it, an event opened from that list leads back to Logs.
  const PLACE_PAGES: Record<string, string> = {
    deviceAuditPlace: routes.devices.details('m-1', { tab: 'activity' }),
    incidentAuditPlace: routes.incidents.details('g-1', { tab: 'timeline' }),
    sessionAuditPlace: routes.devices.remoteSessionRecording('rec-1'),
  };

  it('knows the page of every place an audit list is shown on', async () => {
    const builders = Object.keys(await import('./audit-place')).filter(name => name.endsWith('AuditPlace'));
    expect(builders.sort()).toEqual(Object.keys(PLACE_PAGES).sort());
    for (const [builder, page] of Object.entries(PLACE_PAGES)) {
      expect(stepsBackToAuditList([at(page), event('a')], 1), builder).toBe(1);
    }
  });

  it('is nothing when the page behind has no audit list', () => {
    expect(stepsBackToAuditList([at('/logs-page/'), event('a')], 1)).toBeNull();
    expect(stepsBackToAuditList([list, at('/devices/details/?id=m-1'), event('a')], 2)).toBeNull();
    expect(stepsBackToAuditList([list, at('/devices/details/?id=m-1&tab=remote-sessions'), event('a')], 2)).toBeNull();
    expect(stepsBackToAuditList([event('a')], 0)).toBeNull();
    expect(stepsBackToAuditList([{ url: null }, event('a')], 1)).toBeNull();
  });
});

describe('auditEventMissing', () => {
  it('reads an archived id and an unknown one from the error codes', () => {
    expect(auditEventMissing(['AUDIT_EVENT_ARCHIVED'])).toBe('archived');
    expect(auditEventMissing(['NOT_FOUND'])).toBe('not-found');
  });

  it('prefers the archive when both are there', () => {
    expect(auditEventMissing(['NOT_FOUND', 'AUDIT_EVENT_ARCHIVED'])).toBe('archived');
  });

  it('is null for any other error, or none', () => {
    expect(auditEventMissing(['INTERNAL_ERROR'])).toBeNull();
    expect(auditEventMissing(['PINOT_QUERY_ERROR', 'DEVICE_NOT_FOUND'])).toBeNull();
    expect(auditEventMissing([])).toBeNull();
  });
});
