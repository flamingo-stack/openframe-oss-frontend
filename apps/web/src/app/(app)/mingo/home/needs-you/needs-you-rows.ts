import { getApprovalMeta, type Notification } from '@flamingo-stack/openframe-frontend-core';
import { incidentSeverityVariant } from '@/app/(app)/incidents/components/incident-tags';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import type { IncidentRow } from '@/app/(app)/incidents/utils/incident-transform';
import type { Dialog } from '@/app/(app)/tickets/types/dialog.types';
import { getTicketDeviceName } from '@/app/(app)/tickets/utils/ticket-device-name';
import { formatTicketRef } from '@/app/(app)/tickets/utils/ticket-ref';
import { isTechnicianApproval, untitledRequestName } from '@/app/components/approvals/approval-inbox';
import { resolveNotificationRoute } from '@/app/components/notifications/notification-navigation';
import { isApprovalResolved } from '@/graphql/notifications/notification-attributes';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';

/**
 * "Needs you" on Mingo's home and the dashboard: a queue of what waits for a person, composed
 * on the client from three existing contracts — pending approvals, NEW incidents and
 * tickets the end user escalated; there is no combined feed — over one quick action per category. This module is the block's logic as plain data:
 * what each row says and when it started needing someone, the queue's order, the counts, and
 * when the block loads, hides or reports a failure.
 */

/** The sources, one read each. */
export const NEEDS_YOU_SOURCES = ['approvals', 'incidents', 'tickets'] as const;
export type NeedsYouSource = (typeof NEEDS_YOU_SOURCES)[number];

/** The quick actions under the queue, in the order they are drawn. */
export const NEEDS_YOU_CATEGORIES = ['incidents', 'approvals', 'tickets'] as const;
export type NeedsYouCategory = (typeof NEEDS_YOU_CATEGORIES)[number];

/** The category a source's rows and count belong to. */
export const NEEDS_YOU_SOURCE_CATEGORY = {
  approvals: 'approvals',
  incidents: 'incidents',
  tickets: 'tickets',
} as const satisfies Record<NeedsYouSource, NeedsYouCategory>;

/** The rows the queue shows, loading or loaded: the block is this many rows high, whatever it holds. */
export const NEEDS_YOU_ROWS = 3;

/**
 * How many candidates each source reads: enough to fill the queue on its own after the rows the
 * user dismissed and the ones another source already lists.
 */
export const NEEDS_YOU_CANDIDATES = 5;

/** What a row is about — it picks the row's icon. */
export type NeedsYouEntity = 'approval' | 'incident' | 'ticket';

/**
 * The status tag's look: `warning` the attention tint (approvals, tickets); an incident's is its
 * severity's, as the incidents list draws it (`critical` red filled, `error`, `grey`).
 */
export type NeedsYouTone = 'critical' | 'error' | 'warning' | 'grey';

export interface NeedsYouRow {
  /** Unique on the card. */
  key: string;
  entity: NeedsYouEntity;
  name: string;
  /** What else the row knows about the item (customer, device…): told to Mingo, not drawn. */
  detail: string;
  /** The status tag: why it needs a person. */
  reason: string;
  tone: NeedsYouTone;
  /** Where the open button goes: the entity's page. */
  href: string;
  /** The page the Mingo prompt names, when it is not `href` (an approval's Mingo chat). */
  promptHref?: string;
  /**
   * When the item started needing a person, in epoch ms (0 when unknown): the queue is newest
   * first, and a dismissal hides the item only up to this time.
   */
  at: number;
  /**
   * The things this row stands for (`ticket:<id>`, `insight:<id>`). A thing already in the
   * queue is not listed twice: the older row naming it is skipped.
   */
  subjects: readonly string[];
}

/** What a source has said so far. */
export type SourceReport =
  | { status: 'loading' }
  | {
      status: 'ready';
      /** The candidates the source read. */
      rows: readonly NeedsYouRow[];
      /** The category's count; the rows read when the source has no count of its own. */
      count?: number;
    }
  | { status: 'error'; isOffline: boolean; retry: () => void };

export type NeedsYouGates = Record<NeedsYouSource, FeatureFlagGate>;
export type NeedsYouReports = Partial<Record<NeedsYouSource, SourceReport>>;
export type ReportSource = (source: NeedsYouSource, report: SourceReport) => void;

export interface NeedsYouFailure {
  source: NeedsYouSource;
  isOffline: boolean;
  retry: () => void;
}

/** A quick action: the category's count, or its failure. */
export interface NeedsYouCategoryCount {
  category: NeedsYouCategory;
  /** `null` when the category's source failed. */
  count: number | null;
  /** The category's failed sources (empty when it loaded). */
  failures: NeedsYouFailure[];
}

/** Rows the user dismissed: the row's key and when, in epoch ms. */
export type NeedsYouDismissed = Readonly<Record<string, number>>;

export type NeedsYouView =
  | { status: 'loading' }
  /** No source is open (every gate is off): the block has nothing to say. */
  | { status: 'hidden' }
  | {
      status: 'ready';
      /** Every row still needing the user, newest first; the block shows the first `NEEDS_YOU_ROWS`. */
      queue: NeedsYouRow[];
      /** One per category that has an open source, in `NEEDS_YOU_CATEGORIES` order. */
      categories: NeedsYouCategoryCount[];
      failures: NeedsYouFailure[];
    };

/**
 * Whether acting on a row (opening it, asking Mingo) takes it out of the queue. An incident's is
 * its status: it stays while it is NEW, and its source drops it once someone acknowledges or
 * resolves it, so a look at it does not hide an incident nobody has handled.
 */
export function canDismiss(row: NeedsYouRow): boolean {
  return row.entity !== 'incident';
}

/**
 * Whether the user dismissed this row after it last started needing them. Never an incident
 * (`canDismiss`), even one this device stored as dismissed before that rule.
 */
export function isDismissed(row: NeedsYouRow, dismissed: NeedsYouDismissed): boolean {
  if (!canDismiss(row)) return false;
  const at = dismissed[row.key];
  return at !== undefined && row.at <= at;
}

/**
 * The block from what the sources said.
 *
 * - **Loading** while any gate is unanswered, any source behind an open gate has not
 *   answered, or `pending` (a count still being read) holds. Early rows are not shown ahead of
 *   the rest: a newer row landing later would push them down.
 * - **Ready** once everything answered: every row, newest first, without the ones the user
 *   dismissed and without an older row about a thing a newer one already lists; and one count
 *   per category with an open source. A source that FAILED is a failure, and its category's
 *   count is `null`.
 * - **Hidden** only when every gate is off.
 * - A source behind a gate that is off contributes nothing and is not waited for.
 */
export function resolveNeedsYou(
  gates: NeedsYouGates,
  reports: NeedsYouReports,
  { pending = false, dismissed = {} }: { pending?: boolean; dismissed?: NeedsYouDismissed } = {},
): NeedsYouView {
  let loading = pending;
  const candidates: NeedsYouRow[] = [];
  const failures: NeedsYouFailure[] = [];
  const counts = new Map<NeedsYouCategory, NeedsYouCategoryCount>();

  for (const source of NEEDS_YOU_SOURCES) {
    const gate = gates[source];
    if (gate === 'off') continue;
    const category = NEEDS_YOU_SOURCE_CATEGORY[source];
    const entry = counts.get(category) ?? { category, count: 0, failures: [] };
    counts.set(category, entry);
    const report = reports[source];
    if (gate === 'loading' || !report || report.status === 'loading') {
      loading = true;
      continue;
    }
    if (report.status === 'error') {
      const failure = { source, isOffline: report.isOffline, retry: report.retry };
      failures.push(failure);
      entry.failures.push(failure);
      entry.count = null;
      continue;
    }
    if (entry.count !== null) entry.count += report.count ?? report.rows.length;
    candidates.push(...report.rows);
  }

  if (loading) return { status: 'loading' };
  if (counts.size === 0) return { status: 'hidden' };

  // Newest first; a tie keeps the sources' order (the sort is stable).
  candidates.sort((a, b) => b.at - a.at);
  const queue: NeedsYouRow[] = [];
  const listed = new Set<string>();
  for (const row of candidates) {
    if (row.subjects.some(subject => listed.has(subject))) continue;
    for (const subject of row.subjects) listed.add(subject);
    if (!isDismissed(row, dismissed)) queue.push(row);
  }

  const categories = NEEDS_YOU_CATEGORIES.flatMap(category => {
    const entry = counts.get(category);
    return entry ? [entry] : [];
  });
  return { status: 'ready', queue, categories, failures };
}

function sameRow(a: NeedsYouRow, b: NeedsYouRow): boolean {
  return (
    a.key === b.key &&
    a.entity === b.entity &&
    a.name === b.name &&
    a.detail === b.detail &&
    a.reason === b.reason &&
    a.tone === b.tone &&
    a.href === b.href &&
    a.promptHref === b.promptHref &&
    a.at === b.at &&
    a.subjects.length === b.subjects.length &&
    a.subjects.every((subject, index) => subject === b.subjects[index])
  );
}

/**
 * Whether a report says nothing new. The card keeps the previous one then, so a source
 * re-reporting the same rows (a refetch that changed nothing) does not re-render it.
 */
export function sameReport(previous: SourceReport | undefined, next: SourceReport): boolean {
  if (!previous || previous.status !== next.status) return false;
  if (previous.status === 'loading') return true;
  if (previous.status === 'error') {
    return next.status === 'error' && previous.isOffline === next.isOffline && previous.retry === next.retry;
  }
  if (next.status !== 'ready') return false;
  return (
    previous.count === next.count &&
    previous.rows.length === next.rows.length &&
    previous.rows.every((row, index) => sameRow(row, next.rows[index]))
  );
}

/**
 * Where a quick action leads: its category's page, narrowed to what its count counts where the
 * page reads such a filter from its URL. The tickets list has no escalation filter, so Tickets
 * opens the Tech Required lanes, where the escalated tickets are.
 */
export function categoryHref(
  category: NeedsYouCategory,
  { techRequiredStatusIds }: { techRequiredStatusIds: readonly string[] },
): string {
  const href: Record<NeedsYouCategory, string> = {
    incidents: routes.incidents.filtered({ status: ['NEW'] }),
    approvals: routes.approvals,
    tickets:
      techRequiredStatusIds.length > 0
        ? routes.tickets.filtered({ status: techRequiredStatusIds })
        : routes.tickets.list,
  };
  return href[category];
}

/** An `Instant` / ISO string, or epoch ms, as epoch ms; 0 when missing or unreadable. */
export function epochOf(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

const joinDetail = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * A pending approval request — a `TICKET_` / `MINGO_APPROVAL_REQUEST` notification still
 * waiting for a technician's decision, the set the Needs approval page lists (a `CLIENT`
 * approval is the end user's to answer, and the page leaves it out too).
 *
 * Opens where the request is decided without Mingo: its ticket, else the Needs approval page.
 * Not its Mingo chat, which the drawer opens: on this row that would make the open button a
 * second "Fix with Mingo". The chat is still where the request lives, so the Mingo prompt names it.
 */
export function approvalRow(
  notification: Notification,
  chatTitles: Readonly<Record<string, string>> = {},
): NeedsYouRow | null {
  const approval = getApprovalMeta(notification);
  if (!approval || isApprovalResolved(approval.resolution) || !isTechnicianApproval(approval.approvalType)) {
    return null;
  }
  // The drawer's route: the ticket when there is one, else the Mingo chat (or none).
  const route = resolveNotificationRoute(notification);
  const ticketRoute = approval.ticketId ? route : null;
  const chatRoute = approval.ticketId ? null : route;

  const tools = approval.toolCalls.map(call => call.toolTitle || call.toolName).filter(Boolean);
  return {
    key: `approval:${approval.approvalRequestId}`,
    entity: 'approval',
    name: untitledRequestName(notification, chatTitles) || textOf(notification.title) || 'Approval required',
    detail: textOf(notification.description) || tools.join(' · '),
    reason: 'Needs approval',
    tone: 'warning',
    href: ticketRoute ?? routes.approvals,
    ...(chatRoute ? { promptHref: chatRoute } : {}),
    at: epochOf(notification.createdAt),
    subjects: approval.ticketId
      ? [`approval:${approval.approvalRequestId}`, `ticket:${approval.ticketId}`]
      : [`approval:${approval.approvalRequestId}`],
  };
}

/** An incident's tone: its severity's tag variant, the incidents list's own (`incident-tags.tsx`). */
function severityTone(severity: string): NeedsYouTone {
  const variant = incidentSeverityVariant(severity);
  return variant === 'critical' || variant === 'error' || variant === 'warning' ? variant : 'grey';
}

/** A NEW incident, of any severity: its tag is the severity, drawn as the incidents list draws it. */
export function newIncidentRow(incident: IncidentRow): NeedsYouRow {
  return {
    key: `incident:${incident.id}`,
    entity: 'incident',
    name: incident.title,
    detail: joinDetail(incident.deviceName, incident.organizationName),
    reason: labelOf(INCIDENT_SEVERITY_LABELS, incident.severity),
    tone: severityTone(incident.severity),
    href: routes.incidents.details(incident.id),
    at: epochOf(incident.detectedAt),
    subjects: [`insight:${incident.id}`],
  };
}

/** A Tech Required ticket the end user escalated to a person. */
export function escalatedTicketRow(ticket: Dialog): NeedsYouRow {
  return {
    key: `ticket:${ticket.id}`,
    entity: 'ticket',
    name: formatTicketRef(ticket, ticket.id),
    detail: joinDetail(ticket.organizationName, getTicketDeviceName(ticket)),
    reason: 'Escalated by user',
    tone: 'warning',
    href: routes.tickets.dialog(ticket.id),
    // When it was opened: the escalation itself is not exposed (`statusUpdatedAt` is the ticket's
    // last update of any kind), and the source reads the newest by ticket number, the same order.
    at: epochOf(ticket.createdAt),
    subjects: [`ticket:${ticket.id}`],
  };
}

const ENTITY_NOUN: Record<NeedsYouEntity, string> = {
  approval: 'Approval request',
  incident: 'Incident',
  ticket: 'Ticket',
};

/** What the Mingo button sends: the item, why it needs the user, what else is known, and where it is. */
export function needsYouMingoPrompt(row: NeedsYouRow): string {
  const what = `${ENTITY_NOUN[row.entity]} "${row.name}" needs my attention (${row.reason.toLowerCase()}).`;
  return [what, row.detail && `Details: ${row.detail}.`, `Page: ${row.promptHref ?? row.href}`, 'Help me resolve it.']
    .filter(Boolean)
    .join('\n');
}
