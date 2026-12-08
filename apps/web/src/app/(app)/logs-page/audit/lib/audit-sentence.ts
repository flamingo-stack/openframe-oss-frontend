import { presentationFor } from '@/lib/exhaustive-map';
import { type AuditActorFields, auditActorDisplay, AUDIT_OUTCOME_LABELS } from './audit-actor';
import { formatAuditUtcTime } from './audit-time';

/** What the row sentence reads from an event (the list's row and the event page both carry these fields). */
export interface AuditSentenceFields extends AuditActorFields {
  eventId: string;
  occurredAt: string;
  actionLabel: string;
  /** The outcome's code as the wire sends it. */
  outcome: string;
  reason?: string | null;
  targetType?: string | null;
  targetTypeLabel?: string | null;
  targetId?: string | null;
  targetName?: string | null;
  organizationId?: string | null;
  /** The customer as it is now; null when it no longer exists. */
  organization?: { name?: string | null } | null;
  deviceId?: string | null;
}

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** The actor as one line of text: "Kai Novak via Mingo", "Noor A. · OpenFrame staff"; null when nobody is stored. */
export function auditActorText(fields: AuditActorFields): string | null {
  const { primary, secondary } = auditActorDisplay(fields);
  if (!primary) return null;
  return secondary ? `${primary} ${secondary}` : primary;
}

/** The customer's name now, else its stored id (a deleted customer); null for the tenant's own events. */
export function auditCustomerText(fields: Pick<AuditSentenceFields, 'organization' | 'organizationId'>): string | null {
  return clean(fields.organization?.name) ?? clean(fields.organizationId);
}

/** The device's name now, else its stored id (a deleted device); null when the event names no device. */
export function auditDeviceText(fields: Pick<AuditSentenceFields, 'device' | 'deviceId'>): string | null {
  return clean(fields.device?.displayName) ?? clean(fields.device?.hostname) ?? clean(fields.deviceId);
}

/**
 * The row sentence (field sheet, "What to Log"), each part left out when the event has nothing for it:
 * "On 29 Oct 2026, 09:32:41 UTC, Kai Novak via Mingo AI chat message sent AI chat Spooler fix of Brightline on
 * NW-LT-0455: Success" — and ", <reason>" after the outcome when one is stored.
 */
export function auditSentence(fields: AuditSentenceFields): string {
  const target = [
    clean(fields.targetTypeLabel) ?? clean(fields.targetType),
    clean(fields.targetName) ?? clean(fields.targetId),
  ].filter(Boolean);
  const customer = auditCustomerText(fields);
  const device = auditDeviceText(fields);
  const subject = [
    auditActorText(fields),
    clean(fields.actionLabel),
    ...target,
    customer ? `of ${customer}` : null,
    device ? `on ${device}` : null,
  ].filter(Boolean);
  const outcome = [
    presentationFor(AUDIT_OUTCOME_LABELS, fields.outcome) ?? fields.outcome,
    clean(fields.reason),
  ].filter(Boolean);
  return `On ${formatAuditUtcTime(fields.occurredAt)}, ${subject.join(' ')}: ${outcome.join(', ')}`;
}

/** What Copy Event Details puts on the clipboard: the row sentence, then the event's id on its own line. */
export function auditEventCopyText(fields: AuditSentenceFields): string {
  return `${auditSentence(fields)}\nEvent ID: ${fields.eventId}`;
}
