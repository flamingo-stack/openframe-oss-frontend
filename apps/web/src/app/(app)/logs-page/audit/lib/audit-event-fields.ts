import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { mingoDialogLink, routes } from '@/lib/routes';
import { AUDIT_OUTCOME_LABELS, AUDIT_OUTCOME_TAG_VARIANT } from './audit-actor';

/** The warning triangle's words: on a list row and on a card in Mingo's answer. */
export const AUDIT_HAS_FAILURES_HINT =
  'Has failures: something this action started failed or was refused. Open to see which.';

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
  'organizationName',
  'deviceId',
  'deviceName',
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

/** Where there is no event to show (the event's page, its card in Mingo's answer): past the 92 days. */
export const AUDIT_EVENT_ARCHIVED = 'This event is older than 92 days and is in the archive.';
/** Where there is no event to show: an id the API does not know. */
export const AUDIT_EVENT_NOT_FOUND = 'This event was not found.';
/** Where the event's read failed. */
export const AUDIT_EVENT_LOAD_ERROR = "Couldn't load this audit event.";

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

const trimSlash = (path: string) => path.replace(/\/+$/, '') || '/';
const local = (href: string) => new URL(href, 'http://local');
const auditEventPath = trimSlash(local(routes.logs.auditEvent('id')).pathname);

/**
 * The pages an audit list is on, each by its path and the `?tab=` it needs (none: any). A page that renders
 * `AuditLogList` goes here, or an event opened from it leads back to Logs: the test lists the page of every
 * `*AuditPlace` builder and fails for a new one until its page is added.
 */
const AUDIT_LIST_PAGES: readonly { path: string; tab: string | null }[] = [
  // Logs › Audit log.
  local(routes.logs.root({ tab: 'audit' })),
  // A device's Activity.
  local(routes.devices.details('id', { tab: 'activity' })),
  // A recording's Audit Log section.
  local(routes.devices.remoteSessionRecording('id')),
  // An incident's Timeline.
  local(routes.incidents.details('id', { tab: 'timeline' })),
].map(url => ({ path: trimSlash(url.pathname), tab: url.searchParams.get('tab') }));

const isAuditListPage = (url: URL) => {
  const path = trimSlash(url.pathname);
  return AUDIT_LIST_PAGES.some(
    page => page.path === path && (page.tab === null || url.searchParams.get('tab') === page.tab),
  );
};

/**
 * How many history entries back the audit list is, so the event page's Back and its header's "Audit log" crumb return
 * to it with its filters and page (they live in its URL): the entries behind are walked while they are event pages
 * (one event opened from another's chain); the first other entry counts only when it is a page with an audit list
 * (Logs › Audit log, a device's Activity, a recording, an incident's Timeline). Null otherwise: they then open Logs ›
 * Audit log fresh.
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
    if (trimSlash(url.pathname) === auditEventPath) continue;
    return isAuditListPage(url) ? currentIndex - index : null;
  }
  return null;
}
