import { describe, expect, it } from 'vitest';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { asInstant } from '@/lib/graphql-scalars';
import { type AuditSentenceFields, auditEventCopyText, auditSentence } from './audit-sentence';
import { formatAuditChainTime, formatAuditUtcTime } from './audit-time';

const AT = '2026-10-29T09:32:41.123456789Z';

const event = (fields: Partial<AuditSentenceFields> = {}): AuditSentenceFields => ({
  eventId: 'ev-1',
  occurredAt: asInstant(AT),
  actionLabel: 'AI chat message sent',
  outcome: AuditOutcome.SUCCESS,
  reason: null,
  actorType: AuditActorType.MINGO,
  onBehalfOfName: 'Kai Novak',
  targetType: null,
  targetTypeLabel: null,
  targetId: null,
  targetName: null,
  organizationId: null,
  organizationName: null,
  organization: null,
  deviceId: null,
  deviceName: null,
  device: null,
  ...fields,
});

describe('formatAuditUtcTime', () => {
  it('writes the instant in UTC, with seconds, and says so', () => {
    const text = formatAuditUtcTime(AT);
    expect(text).toMatch(/ UTC$/);
    expect(text).toContain('2026');
    expect(text).toMatch(/9:32:41/);
  });

  it('draws the empty mark for no time', () => {
    expect(formatAuditUtcTime(null)).toBe('—');
  });
});

describe('formatAuditChainTime', () => {
  it('shows the clock on the open event’s UTC day, and the day too on another one', () => {
    expect(formatAuditChainTime('2026-10-29T09:33:07Z', AT)).toMatch(/^0?9:33:07/);
    expect(formatAuditChainTime('2026-10-30T00:00:05Z', AT)).toContain('30');
  });
});

describe('auditSentence', () => {
  it('reads the whole event when everything is stored', () => {
    expect(
      auditSentence(
        event({
          targetType: 'DIALOG',
          targetTypeLabel: 'AI chat',
          targetName: 'Spooler fix',
          organizationId: 'org-1',
          organization: { name: 'Brightline Manufacturing' },
          deviceId: 'm-1',
          device: { displayName: null, hostname: 'NW-LT-0455' },
        }),
      ),
    ).toBe(
      `On ${formatAuditUtcTime(AT)}, Kai Novak via Mingo AI chat message sent AI chat Spooler fix of Brightline Manufacturing on NW-LT-0455: Success`,
    );
  });

  it('leaves out every part the event does not have', () => {
    expect(auditSentence(event({ actorType: AuditActorType.SYSTEM, onBehalfOfName: null }))).toBe(
      `On ${formatAuditUtcTime(AT)}, AI chat message sent: Success`,
    );
  });

  it('adds the reason after the outcome', () => {
    expect(
      auditSentence(
        event({ actionLabel: 'API key authentication failed', outcome: AuditOutcome.REFUSED, reason: 'Key revoked' }),
      ),
    ).toBe(`On ${formatAuditUtcTime(AT)}, Kai Novak via Mingo API key authentication failed: Refused, Key revoked`);
  });

  it('names a deleted customer and device by their names at the time of the event', () => {
    expect(
      auditSentence(
        event({
          organizationId: 'org-gone',
          organizationName: 'Acme Freight',
          organization: null,
          deviceId: 'm-gone',
          deviceName: 'NW-LT-0455',
          device: null,
        }),
      ),
    ).toBe(
      `On ${formatAuditUtcTime(AT)}, Kai Novak via Mingo AI chat message sent of Acme Freight on NW-LT-0455: Success`,
    );
  });

  it('names a deleted customer and device with no stored names by their ids, and a target by its id', () => {
    expect(
      auditSentence(
        event({
          targetTypeLabel: 'Ticket',
          targetId: 'tk-9',
          organizationId: 'org-gone',
          organization: null,
          deviceId: 'm-gone',
          device: null,
        }),
      ),
    ).toBe(
      `On ${formatAuditUtcTime(AT)}, Kai Novak via Mingo AI chat message sent Ticket tk-9 of org-gone on m-gone: Success`,
    );
  });

  it('falls back to the target type code when this version has no label for it', () => {
    expect(auditSentence(event({ targetType: 'KB_FOLDER', targetName: 'Runbooks' }))).toContain(
      'AI chat message sent KB_FOLDER Runbooks',
    );
  });

  it('writes staff as "name · OpenFrame staff"', () => {
    expect(
      auditSentence(event({ actorType: AuditActorType.STAFF, actorName: 'Noor A.', onBehalfOfName: null })),
    ).toContain(', Noor A. · OpenFrame staff AI chat message sent');
  });
});

describe('auditEventCopyText', () => {
  it('is the sentence, then the event id on its own line', () => {
    const copied = auditEventCopyText(event({ eventId: '0193f1c2-7a' }));
    expect(copied.split('\n')).toEqual([auditSentence(event()), 'Event ID: 0193f1c2-7a']);
  });
});
