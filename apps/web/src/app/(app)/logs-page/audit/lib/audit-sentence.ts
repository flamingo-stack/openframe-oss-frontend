import type { auditEventRecord_header$data } from '@/__generated__/auditEventRecord_header.graphql';
import type { auditRow_event$data } from '@/__generated__/auditRow_event.graphql';
import { presentationFor } from '@/lib/exhaustive-map';
import { type AuditActorFields, auditActorDisplay, AUDIT_OUTCOME_LABELS } from './audit-actor';
import { formatAuditUtcTime } from './audit-time';

/**
 * Fields of an event as both its readers select them: the list's row (`auditRow_event`, on `AuditEvent`) and the event
 * page's header (`auditEventRecord_header`, on `AuditEventDetails`). Two schema types, one shape for these fields: a
 * key either fragment stops selecting fails to compile here.
 */
type AuditEventFields<K extends keyof auditRow_event$data & keyof auditEventRecord_header$data> =
  Pick<auditRow_event$data, K> | Pick<auditEventRecord_header$data, K>;

/** What the row sentence reads from an event: the event page's header fields, its actor type known. */
export type AuditSentenceFields = AuditActorFields &
  Pick<
    auditEventRecord_header$data,
    | 'eventId'
    | 'occurredAt'
    | 'actionLabel'
    | 'outcome'
    | 'reason'
    | 'targetType'
    | 'targetTypeLabel'
    | 'targetId'
    | 'targetName'
    | 'organizationId'
    | 'organizationName'
    | 'organization'
    | 'deviceId'
    | 'deviceName'
    | 'device'
  >;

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

/**
 * The customer's name now; once it is deleted, its name at the time of the event (oss-lib #3358), else its stored id
 * (an event from before names were kept). Null for the tenant's own events.
 */
export function auditCustomerText(
  fields: AuditEventFields<'organization' | 'organizationName' | 'organizationId'>,
): string | null {
  return clean(fields.organization?.name) ?? clean(fields.organizationName) ?? clean(fields.organizationId);
}

/**
 * The device's name now; once it is deleted, its name at the time of the event (oss-lib #3358), else its stored id (an
 * event from before names were kept). Null when the event names no device.
 */
export function auditDeviceText(fields: AuditEventFields<'device' | 'deviceName' | 'deviceId'>): string | null {
  return (
    clean(fields.device?.displayName) ??
    clean(fields.device?.hostname) ??
    clean(fields.deviceName) ??
    clean(fields.deviceId)
  );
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
