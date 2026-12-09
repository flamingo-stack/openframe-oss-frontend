import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { mingoDialogLink, routes } from '@/lib/routes';
import { AUDIT_OUTCOME_LABELS, AUDIT_OUTCOME_TAG_VARIANT } from './audit-actor';

/** An outcome's tag: its name and colour, or its code in grey for a value this build does not know. */
export function auditOutcomeTag(outcome: string): {
  label: string;
  variant: (typeof AUDIT_OUTCOME_TAG_VARIANT)[AuditOutcome] | 'grey';
} {
  return {
    label: presentationFor(AUDIT_OUTCOME_LABELS, outcome) ?? outcome,
    variant: presentationFor(AUDIT_OUTCOME_TAG_VARIANT, outcome) ?? 'grey',
  };
}

/** The alert of a failed or refused event (brief 5.3, "Why it failed"). */
export interface AuditOutcomeAlert {
  variant: 'error' | 'warning';
  title: string;
  /** The stored reason, when there is one, then what the outcome means for a retry. */
  lines: string[];
}

/**
 * FAILURE (something broke: a retry may succeed) and REFUSED (someone said no: a retry will not change it) get an
 * alert with the reason; SUCCESS none.
 */
export function auditOutcomeAlert(outcome: string, reason: string | null | undefined): AuditOutcomeAlert | null {
  const stored = reason?.trim() ? [reason.trim()] : [];
  if (outcome === AuditOutcome.FAILURE) {
    return {
      variant: 'error',
      title: 'This action failed',
      lines: [...stored, 'Something broke along the way. The same action may succeed on a retry.'],
    };
  }
  if (outcome === AuditOutcome.REFUSED) {
    return {
      variant: 'warning',
      title: 'This action was refused',
      lines: [...stored, 'Someone said no: OpenFrame or an integrated tool. A retry will not change that.'],
    };
  }
  return null;
}

/**
 * "Approved by": the approver stored on the event; `details.allowedBy`, when the backend writes it as text, says how
 * the approval was given ("for this chat", a memory rule) and follows the name. Null when neither is stored.
 */
export function auditApprovedBy(approverName: string | null | undefined, details: unknown): string | null {
  const name = approverName?.trim() || null;
  const allowedBy =
    typeof details === 'object' && details !== null && !Array.isArray(details)
      ? (details as Record<string, unknown>).allowedBy
      : undefined;
  const how = typeof allowedBy === 'string' && allowedBy.trim() ? allowedBy.trim() : null;
  if (name && how) return `${name}, ${how}`;
  return name ?? how;
}

/** The fields of the stored record, in the backend's order (`AuditEvent`), named as the API names them. */
const AUDIT_RECORD_KEYS = [
  'eventId',
  'schemaVersion',
  'occurredAt',
  'action',
  'outcome',
  'reason',
  'actorType',
  'actorId',
  'actorName',
  'actorEmail',
  'actorRoles',
  'onBehalfOfId',
  'onBehalfOfName',
  'approverId',
  'approverName',
  'originTool',
  'sourceIp',
  'userAgent',
  'sessionId',
  'correlationId',
  'parentEventId',
  'rootEventId',
  'tenantId',
  'organizationId',
  'deviceId',
  'targetType',
  'targetId',
  'targetName',
  'details',
  'changes',
] as const;

type AuditRecordKey = (typeof AUDIT_RECORD_KEYS)[number];

/**
 * The Full record panel: the event's stored fields as the API returns them, without what the API adds around the
 * record (the Relay id, the labels, the counts, the customer and device as they are now).
 */
export function auditFullRecord(event: Partial<Record<AuditRecordKey, unknown>>): Record<AuditRecordKey, unknown> {
  return Object.fromEntries(AUDIT_RECORD_KEYS.map(key => [key, event[key] ?? null])) as Record<AuditRecordKey, unknown>;
}

/** Why the API has no event for an id: past the 92 days (in the archive), or never there. */
export type AuditEventMissing = 'archived' | 'not-found';

/**
 * Why `auditEvent(id)` answered no event, from its errors' `extensions.code` (oss-lib #3358): `AUDIT_EVENT_ARCHIVED`
 * for an id older than 92 days, `NOT_FOUND` for an unknown one. Null for any other error: a failed read, not a missing
 * event.
 */
export function auditEventMissing(codes: readonly string[]): AuditEventMissing | null {
  if (codes.includes('AUDIT_EVENT_ARCHIVED')) return 'archived';
  if (codes.includes('NOT_FOUND')) return 'not-found';
  return null;
}

/** The action of an AI chat message: its event gets the Message block. */
export const AUDIT_CHAT_MESSAGE_ACTION = 'ai.message.create';
/** The target type of an AI chat (`AuditTargetType.DIALOG`). */
const DIALOG_TARGET_TYPE = 'DIALOG';

/** Where "Open chat" leads, and the Mingo dialog to open over the page when it is a Mingo chat. */
export interface AuditChatLink {
  href: string;
  mingoDialogId: string | null;
}

/**
 * The chat an AI chat event is about (its target; the message text is not stored, BE 7 Dec). A person at a customer's
 * device talks to Fae, whose chat is a ticket's conversation; everyone else's chat is a Mingo chat. Null when the
 * target is not a chat or has no id: there is nothing to open.
 */
export function auditChatLink(event: {
  targetType?: string | null;
  targetId?: string | null;
  actorType: AuditActorType;
}): AuditChatLink | null {
  const dialogId = event.targetId?.trim();
  if (event.targetType !== DIALOG_TARGET_TYPE || !dialogId) return null;
  if (event.actorType === AuditActorType.END_USER || event.actorType === AuditActorType.FAE) {
    return { href: routes.tickets.dialog(dialogId, { tab: 'chat' }), mingoDialogId: null };
  }
  return { href: mingoDialogLink(dialogId), mingoDialogId: dialogId };
}

/** A history entry as the Navigation API lists it. */
export interface AuditHistoryEntry {
  url: string | null;
}

const auditListUrl = new URL(routes.logs.root({ tab: 'audit' }), 'http://local');
const auditEventPath = new URL(routes.logs.auditEvent('id'), 'http://local').pathname;
const trimSlash = (path: string) => path.replace(/\/+$/, '') || '/';

/**
 * How many history entries back the audit log list is, so the breadcrumb's "Audit log" returns to it with its
 * filters and page (they live in its URL): the entries behind are walked while they are event pages (one event opened
 * from another's chain); the first other entry counts only when it is the Audit log tab. Null otherwise: the
 * breadcrumb then opens the list fresh.
 */
export function stepsBackToAuditList(entries: readonly AuditHistoryEntry[], currentIndex: number): number | null {
  for (let index = currentIndex - 1; index >= 0; index--) {
    const raw = entries[index]?.url;
    if (!raw) return null;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    const path = trimSlash(url.pathname);
    if (path === trimSlash(auditEventPath)) continue;
    const isList =
      path === trimSlash(auditListUrl.pathname) && url.searchParams.get('tab') === auditListUrl.searchParams.get('tab');
    return isList ? currentIndex - index : null;
  }
  return null;
}
