import type { Notification, NotificationVariant } from '@flamingo-stack/openframe-frontend-core';
import { ConnectionHandler, type RecordProxy, type RecordSourceSelectorProxy, readInlineData } from 'relay-runtime';
import type {
  notificationFields_notification$data as NotificationFieldsData,
  notificationFields_notification$key as NotificationFieldsKey,
} from '@/__generated__/notificationFields_notification.graphql';
import {
  InsightSeverity,
  NotificationEntityType,
  NotificationReadStatus,
  type NotificationSeverity,
} from '@/generated/schema-enums';
import {
  isIncidentDetectedType,
  isIncidentNotificationType,
  NOTIFICATION_ATTR,
  parseAttributeToolCalls,
  readNotificationAttributes,
} from './notification-attributes';
import { notificationFieldsFragment } from './notification-fields';

export {
  INCIDENT_DETECTED_TYPE,
  isApprovalNotificationType,
  isApprovalResolved,
  isIncidentDetectedType,
  isIncidentNotificationType,
  MINGO_APPROVAL_REQUEST_TYPE,
  NOTIFICATION_ATTR,
  parseAttributeToolCalls,
  readNotificationAttributes,
  TICKET_APPROVAL_REQUEST_TYPE,
} from './notification-attributes';

export const NOTIFICATIONS_CONNECTION_KEY = 'NotificationsList_notifications';

/**
 * One entity's notifications (a device, an incident). `id` is the RAW stored id the backend keys the read states
 * on (`Machine.machineId`, `Insight.insightId`), never a Relay global id: the same value
 * `markNotificationsReadForEntity` takes.
 */
export interface NotificationEntityScope {
  type: NotificationEntityType;
  id: string;
}

/** The scope a page's URL asks for, or `null` when it names no entity this build knows. */
export function parseNotificationEntityScope(type: string, id: string): NotificationEntityScope | null {
  const known = Object.values(NotificationEntityType).find(value => value === type);
  return known && id ? { type: known, id } : null;
}

export interface NotificationsConnectionFilters {
  filter: { read: boolean; entity?: NotificationEntityScope };
  search: string | null;
}

export interface NotificationConnectionPair {
  unread: NotificationsConnectionFilters;
  read: NotificationsConnectionFilters;
}

export function notificationsConnectionFilters(
  read: boolean,
  search: string,
  entity?: NotificationEntityScope | null,
): NotificationsConnectionFilters {
  const trimmed = search.trim();
  // Without a scope the key is left out, not set to undefined: the drawer's connection keeps the identity it always
  // had, and the `/notifications` page sends the same filter and search as its query variables.
  const filter = entity ? { read, entity: { type: entity.type, id: entity.id } } : { read };
  return { filter, search: trimmed || null };
}

export const UNFILTERED_NOTIFICATION_PAIR: NotificationConnectionPair = {
  unread: notificationsConnectionFilters(false, ''),
  read: notificationsConnectionFilters(true, ''),
};

const UNREAD_COUNTS_FIELD = 'unreadCountsByCategory';
const UNREAD_CATEGORY_COUNT_TYPENAME = 'UnreadCategoryCount';

/**
 * Adjust the in-store per-category unread count (the `unreadCountsByCategory` root field that
 * drives the sidebar badges) so it stays in lockstep with the drawer connection in the same
 * local transaction — no refetch race. `category` is the backend `NotificationCategory` carried
 * on the node / NATS payload; the bucket it lands in is the same enum value the sidebar reads.
 * No-op when counts aren't loaded yet — the hydrator fetches authoritative values on mount.
 */
export function adjustUnreadCount(store: RecordSourceSelectorProxy, category: unknown, delta: number): void {
  if (typeof category !== 'string' || delta === 0) return;
  const buckets = store.getRoot().getLinkedRecords(UNREAD_COUNTS_FIELD);
  if (!buckets) return;
  const existing = buckets.find(bucket => bucket?.getValue('category') === category);
  if (existing) {
    const current = Number(existing.getValue('count')) || 0;
    existing.setValue(Math.max(0, current + delta), 'count');
    return;
  }
  if (delta < 0) return;
  const bucketId = `client:${UNREAD_CATEGORY_COUNT_TYPENAME}:${category}`;
  const bucket = store.get(bucketId) ?? store.create(bucketId, UNREAD_CATEGORY_COUNT_TYPENAME);
  bucket.setValue(category, 'category');
  bucket.setValue(delta, 'count');
  store.getRoot().setLinkedRecords([...buckets, bucket], UNREAD_COUNTS_FIELD);
}

/** Zero every per-category unread bucket — used when all notifications are marked read at once. */
export function clearUnreadCounts(store: RecordSourceSelectorProxy): void {
  const buckets = store.getRoot().getLinkedRecords(UNREAD_COUNTS_FIELD);
  if (!buckets) return;
  for (const bucket of buckets) bucket?.setValue(0, 'count');
}

/** True when the connection already holds an edge for the node. */
export function connectionHasNode(conn: RecordProxy, nodeId: string): boolean {
  const edges = conn.getLinkedRecords('edges') ?? [];
  return edges.some(edge => edge?.getLinkedRecord('node')?.getDataID() === nodeId);
}

/** The recipient's read state, the one field the store keeps it in. */
export function setReadStatus(node: RecordProxy, status: NotificationReadStatus): void {
  node.setValue(status, 'status');
}

/** Read or archived: a notification the recipient has seen. */
export function isReadStatus(status: unknown): boolean {
  return status === NotificationReadStatus.READ || status === NotificationReadStatus.ARCHIVED;
}

/** A store record still unread. */
export function isUnreadRecord(node: RecordProxy | null | undefined): boolean {
  return node?.getValue('status') === NotificationReadStatus.UNREAD;
}

/**
 * Every updater below is idempotent: it may run for the same notification twice — the user's
 * own mutation, then the read-state event the backend publishes for it, in either order
 * and around the optimistic revert in between. A second pass finds nothing left to flip,
 * remove or count.
 *
 * They edit the unread connections the pairs name (the drawer's) and the per-category buckets. No list keeps a read
 * connection: the `/notifications` page reads one page per request and re-reads it on the live signal instead.
 */
export function makeMarkReadUpdater(
  id: string,
  pairs: NotificationConnectionPair[],
  options: { adjustCount?: boolean; status?: Extract<NotificationReadStatus, 'READ' | 'ARCHIVED'> } = {},
) {
  return (store: RecordSourceSelectorProxy) => {
    const node = store.get(id);
    if (!node) return;
    // Decrement the category bucket only when the node was actually unread, and only when the
    // caller owns the count change (the NATS auto-read path marks it read without ever
    // incrementing, so it must not decrement here).
    if (options.adjustCount !== false && isUnreadRecord(node)) {
      adjustUnreadCount(store, node.getValue('category'), -1);
    }
    setReadStatus(node, options.status ?? NotificationReadStatus.READ);

    const root = store.getRoot();
    const seen = new Set<string>();
    for (const pair of pairs) {
      const unreadConn = ConnectionHandler.getConnection(root, NOTIFICATIONS_CONNECTION_KEY, pair.unread);
      if (unreadConn && !seen.has(unreadConn.getDataID())) {
        seen.add(unreadConn.getDataID());
        ConnectionHandler.deleteNode(unreadConn, id);
      }
    }
  };
}

export function makeMarkAllReadUpdater(pairs: NotificationConnectionPair[]) {
  return (store: RecordSourceSelectorProxy) => {
    const root = store.getRoot();
    const seen = new Set<string>();

    for (const pair of pairs) {
      const unreadConn = ConnectionHandler.getConnection(root, NOTIFICATIONS_CONNECTION_KEY, pair.unread);
      if (!unreadConn) continue;
      const unreadId = unreadConn.getDataID();
      if (seen.has(unreadId)) continue;
      seen.add(unreadId);

      for (const edge of unreadConn.getLinkedRecords('edges') ?? []) {
        const node = edge.getLinkedRecord('node');
        if (node) setReadStatus(node, NotificationReadStatus.READ);
      }
      unreadConn.setLinkedRecords([], 'edges');
      const pageInfo = unreadConn.getLinkedRecord('pageInfo');
      if (pageInfo) {
        pageInfo.setValue(false, 'hasNextPage');
        pageInfo.setValue(null, 'endCursor');
      }
    }
    // Backend marks every notification read (not just the loaded ones), so clear all buckets.
    clearUnreadCounts(store);
  };
}

export function makeDeleteNotificationUpdater(id: string, pairs: NotificationConnectionPair[]) {
  return (store: RecordSourceSelectorProxy) => {
    const node = store.get(id);
    // Deleting an unread notification frees its category bucket; capture both before removal.
    const wasUnread = isUnreadRecord(node);
    const category = node?.getValue('category');
    const root = store.getRoot();
    const seen = new Set<string>();
    // The record outlives its edges (nothing deletes it from the store), so an UNREAD status
    // alone would decrement again on the second pass. The bucket mirrors the unread
    // connection: it moves only when an unread edge actually goes.
    let removedUnreadEdge = false;
    for (const pair of pairs) {
      const conn = ConnectionHandler.getConnection(root, NOTIFICATIONS_CONNECTION_KEY, pair.unread);
      if (!conn) continue;
      const connId = conn.getDataID();
      if (seen.has(connId)) continue;
      seen.add(connId);
      if (!connectionHasNode(conn, id)) continue;
      ConnectionHandler.deleteNode(conn, id);
      removedUnreadEdge = true;
    }
    if (wasUnread && removedUnreadEdge) adjustUnreadCount(store, category, -1);
  };
}

const READ_STATE_EVENTS = ['READ', 'ARCHIVED', 'DELETED'] as const;

export type NotificationReadStateEvent = (typeof READ_STATE_EVENTS)[number];

export function isReadStateEvent(eventType: string | undefined): eventType is NotificationReadStateEvent {
  return READ_STATE_EVENTS.some(event => event === eventType);
}

/**
 * Apply a live read-state event: the recipient's read-state changed outside this
 * updater (another tab, another device, this tab's own mutation echoing back, or the
 * notification's ticket or dialog being archived), and the event carries the ids only — the
 * cards are already in the store, so each is flipped or dropped in place.
 * An id the store never loaded is skipped, which is why the caller still refetches the
 * counts afterwards.
 */
export function makeReadStateUpdater(
  eventType: NotificationReadStateEvent,
  ids: readonly string[],
  pairs: NotificationConnectionPair[],
) {
  return (store: RecordSourceSelectorProxy) => {
    for (const id of ids) {
      if (eventType === 'DELETED') {
        makeDeleteNotificationUpdater(id, pairs)(store);
        continue;
      }
      // Archiving moves only UNREAD rows, so an ARCHIVED never downgrades a row already READ here:
      // a later mark-read overtook it — the archive and the read are published by different services.
      const status =
        eventType === 'ARCHIVED' && store.get(id)?.getValue('status') !== NotificationReadStatus.READ
          ? NotificationReadStatus.ARCHIVED
          : NotificationReadStatus.READ;
      makeMarkReadUpdater(id, pairs, { status })(store);
    }
  };
}

type KnownSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER';

const KNOWN_SEVERITIES: ReadonlySet<string> = new Set<KnownSeverity>(['INFO', 'SUCCESS', 'WARNING', 'DANGER']);

// Takes a plain string: the fragment's severity is an enum union that also
// carries Relay's `"%future added value"`, and dropping an unknown value is
// exactly what this does.
function normalizeSeverity(value: string | undefined): KnownSeverity | undefined {
  return value && KNOWN_SEVERITIES.has(value) ? (value as KnownSeverity) : undefined;
}

export function severityToVariant(severity: KnownSeverity | undefined): NotificationVariant {
  switch (severity) {
    case 'DANGER':
      return 'error';
    case 'WARNING':
      return 'warning';
    case 'SUCCESS':
      return 'success';
    case 'INFO':
      return 'info';
    default:
      return 'default';
  }
}

export function parseSeverity(
  input: NotificationSeverity | Lowercase<NotificationSeverity> | undefined,
): KnownSeverity | undefined {
  if (!input) return undefined;
  const upper = String(input).toUpperCase();
  return KNOWN_SEVERITIES.has(upper) ? (upper as KnownSeverity) : undefined;
}

/**
 * Human label for a notification `type`: SNAKE_CASE → Title Case
 * (e.g. TICKET_STATUS_CHANGED → "Ticket Status Changed"). Data-driven so new backend
 * types label themselves, and nothing else: a type that reads wrong on screen is renamed
 * on the backend, never re-worded here.
 */
export function notificationTypeLabel(type: string | null | undefined): string | undefined {
  if (!type) return undefined;
  return type
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Incident severities whose detection card is painted red (Figma: the error variant). */
const RED_INCIDENT_SEVERITIES: ReadonlySet<string> = new Set([InsightSeverity.CRITICAL, InsightSeverity.HIGH]);

/**
 * The severity an incident notification is DRAWN with, which is not the one the backend
 * stamps on it.
 *
 * The backend's severity is per type, not per emission (`NotificationTypeSpec.getSeverity`
 * takes no seed): every detection is WARNING, every transition INFO. The design keys the
 * card on the incident itself instead - the neutral grey card unless a critical or high
 * incident was just detected, and grey again once someone acknowledges, snoozes or resolves
 * it, whatever its severity. The `insightSeverity` attribute travels on every incident type
 * for exactly this, so the card reads it and the stamped value is set aside. Every other
 * type keeps what the backend said.
 */
function presentedSeverity(
  type: string | undefined,
  attributes: Record<string, string>,
  stamped: KnownSeverity | undefined,
): KnownSeverity | undefined {
  if (!isIncidentNotificationType(type)) return stamped;
  const insightSeverity = attributes[NOTIFICATION_ATTR.insightSeverity];
  const isRed = isIncidentDetectedType(type) && insightSeverity != null && RED_INCIDENT_SEVERITIES.has(insightSeverity);
  return isRed ? 'DANGER' : 'INFO';
}

/**
 * An HTML tag, by the same rule as oss-lib's `PlainText`: its name and then attributes only, each name=value or one of
 * HTML's that stand alone, so "cpu < 10 and ram > 90" and "free<min and cpu>90" stay text.
 */
const HTML_TAG =
  /<(?:[!?][^>]*|\/?[a-zA-Z][^\s<>]*(?:\s+(?:[^\s=<>"']+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"']+)|(?:allowfullscreen|allowpaymentrequest|scoped|seamless|truespeed|alt|async|autofocus|autoplay|checked|compact|contenteditable|controls|crossorigin|default|defer|disabled|download|draggable|formnovalidate|hidden|inert|ismap|itemscope|loop|multiple|muted|nohref|nomodule|noresize|noshade|novalidate|nowrap|open|playsinline|popover|readonly|required|reversed|sandbox|selected|spellcheck|translate|(?:data|aria|_ng[a-z]*)-[\w.:-]+)(?=[\s/>])))*\s*\/?)>/g;

/**
 * Defensive plain-text pass over notification title/description: strips common markdown
 * and HTML artifacts so previews (drawer tiles, table rows, OS toasts) never show raw
 * formatting. Canonical sanitization belongs on the BE at emission time (ClickUp 86ajn8hpg);
 * this only guards records written before that fix and any stragglers.
 */
export function stripNotificationMarkup(text: string): string {
  return (
    text
      .replace(HTML_TAG, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images -> alt text
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links -> label
      // Bold / italic / strikethrough; an underscore counts at a word's edges only, so an address keeps its own.
      .replace(/(\*{1,3}|~~)(\S(?:.*?\S)?)\1|(?<![\p{L}\p{N}_])(_{1,3})(\S(?:.*?\S)?)\3(?![\p{L}\p{N}_])/gu, '$2$4')
      .replace(/`{1,3}([^`]*)`{1,3}/g, '$1') // inline / fenced code
      .replace(/^[^\S\n]{0,3}#{1,6}[^\S\n]+/gm, '') // headings
      .replace(/[^\S\n]#{2,6}[^\S\n]+/g, ' ') // stray mid-line heading markers ("text. ## Summary"); 2+ hashes so "#238" survives
      .replace(/^[^\S\n]{0,3}>[^\S\n]?/gm, '') // blockquotes
      .replace(/^[^\S\n]{0,3}(?:[-*+]|\d+\.)[^\S\n]+/gm, '') // list markers
      // Collapse whitespace within lines only - newlines survive so the full-text
      // hover/tooltip keeps its paragraph structure (clamped previews ignore them anyway).
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

const EPOCH_MS_THRESHOLD = 1e12;

function toEpochMs(value: number): number {
  return value < EPOCH_MS_THRESHOLD ? value * 1000 : value;
}

export function parseCreatedAt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return toEpochMs(value);
  if (typeof value === 'string') {
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) return toEpochMs(asNumber);
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

/** Reads a `notificationFields_notification` spread off either list's edges. */
export function readNotificationNode(ref: NotificationFieldsKey): NotificationFieldsData {
  return readInlineData(notificationFieldsFragment, ref);
}

/**
 * Flattens a notification row into the core lib's `Notification`. Takes the read
 * data rather than the fragment reference, so a caller that also needs the raw
 * fields (the section table's own columns) reads the node once.
 *
 * Reads the `type` + `attributes` contract only. A row carrying neither (nothing the
 * backfill migration has swept) still maps: it keeps its title, body, severity and
 * timestamp, and offers no type or entity metadata — a plain tile, no navigation.
 */
export function mapNotificationNode(node: NotificationFieldsData): Notification {
  const attributes = readNotificationAttributes(node.attributes);
  const notificationType = node.type ?? undefined;
  const severity = presentedSeverity(notificationType, attributes, normalizeSeverity(node.severity));

  // Entity ids (`ticketId`, `dialogId`) drive navigation and auto-read uniformly across
  // types (see resolveNotificationAction); they sit at fixed keys for every type, known or
  // not, so the spread carries them into `meta` as-is.
  const meta: Record<string, unknown> = {
    // Every attribute the backend sent, including keys this release has no code for.
    ...attributes,
    // The precise backend type — what the core lib's approval gate and the route mapping read.
    notificationType,
  };

  if (attributes[NOTIFICATION_ATTR.approvalRequestId]) {
    // Must end up an ARRAY: the core lib's `getApprovalMeta` bails on anything else, which
    // would silently downgrade the approval tile to a plain one. The spread above put the
    // raw JSON string here, so this assignment is not optional.
    meta.toolCalls = parseAttributeToolCalls(attributes[NOTIFICATION_ATTR.toolCalls]);
  }

  return {
    id: node.id,
    type: notificationTypeLabel(notificationType),
    title: stripNotificationMarkup(node.title),
    description: node.description == null ? undefined : stripNotificationMarkup(node.description),
    createdAt: parseCreatedAt(node.createdAt),
    read: isReadStatus(node.status),
    severity,
    variant: severityToVariant(severity),
    category: node.category ?? undefined,
    meta,
  };
}
