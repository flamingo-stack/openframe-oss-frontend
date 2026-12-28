import { AuditOutcome } from '@/generated/schema-enums';
import { formatCount } from '@/lib/format-number';
import { pluralize } from '@/lib/pluralize';
import { type AuditActorDisplay, AUDIT_OUTCOME_LABELS } from './audit-actor';

/**
 * The chain on the event page (brief 5.4, plan decision 16): the whole chain from its root, every level on the path
 * from the root to the open event expanded. A level with one row nests straight down; a level with two or more rows is
 * a block (five rows shown, outcome tabs with counts, "Show more" adding twenty, oldest first). The row on the path is
 * expanded inside its block, and pinned there while the loaded page does not hold it. The open event's row is marked;
 * every other row opens its own event page. A chain that started a remote session ends at the session's start
 * (`auditChainInSession`).
 */

/** One event as a chain row draws it (the list's `AuditEvent` and the page's `AuditEventDetails` map onto it). */
export interface AuditChainRow {
  eventId: string;
  occurredAt: string;
  /** The action's code, like script.run. */
  action: string;
  actionLabel: string;
  /** The outcome's code as the wire sends it (a value this build does not know stays readable). */
  outcome: string;
  reason: string | null;
  actor: AuditActorDisplay;
  parentEventId: string | null;
  /** The event that started the chain; null for that event itself (and for an event in no chain). */
  rootEventId: string | null;
  /** How many events this one caused directly. */
  childCount: number;
  targetType: string | null;
  /** The target type's name for people (`targetTypeLabel`): what a block's rows are ("Device"). */
  targetTypeLabel: string | null;
  targetId: string | null;
  /** The target's name, else its id. */
  target: string | null;
}

/** Rows a block shows before "Show more" (brief 5.4). */
export const AUDIT_CHAIN_BLOCK_PAGE_SIZE = 5;
/** Rows "Show more" adds (brief 5.4). */
export const AUDIT_CHAIN_MORE_PAGE_SIZE = 20;
/**
 * How deep the chain is followed, up and down from the open event. The backend writes up to five levels; past this
 * the walk stops instead of following a broken parent link (a cycle) forever.
 */
export const AUDIT_CHAIN_MAX_DEPTH = 10;

/** How the children of one event are drawn: none, one row that nests down, or a block. */
export type AuditChainLevelKind = 'none' | 'row' | 'block';

export function auditChainLevelKind(childCount: number): AuditChainLevelKind {
  if (childCount <= 0) return 'none';
  return childCount === 1 ? 'row' : 'block';
}

/**
 * The next event up the chain to read: the parent of the event read last, unless the walk is done (the root has no
 * parent), already went as deep as it may, or the parent was read before (a cycle).
 */
export function nextAuditAncestorId(nearest: AuditChainRow, readSoFar: readonly AuditChainRow[]): string | null {
  const parentId = nearest.parentEventId;
  if (!parentId || readSoFar.length >= AUDIT_CHAIN_MAX_DEPTH) return null;
  return readSoFar.some(row => row.eventId === parentId) ? null : parentId;
}

/**
 * How the next event up the chain is read (decided 8 Dec): `auditEvent(id)` writes a view event into the audit log on
 * every read, a chain-filtered `auditEvents` none. So:
 * - `member`: an ancestor below the root, found among the chain's events (`rootEventId`) by its id;
 * - `root`: the chain's root, which the chain filter leaves out, read once by `auditEvent` (the one extra view event);
 * - `done`: the walk is over (the top has no parent, a cycle, the depth limit);
 * - `unreachable`: a parent, but no root to search under (a record without `rootEventId`): the walk stops.
 */
export type AuditAncestorRead =
  | { kind: 'member'; id: string; rootEventId: string }
  | { kind: 'root'; id: string }
  | { kind: 'done' }
  | { kind: 'unreachable' };

export function nextAuditAncestorRead(
  open: AuditChainRow,
  ancestorsNearestFirst: readonly AuditChainRow[],
): AuditAncestorRead {
  const parentId = nextAuditAncestorId(ancestorsNearestFirst.at(-1) ?? open, [open, ...ancestorsNearestFirst]);
  if (!parentId) return { kind: 'done' };
  const rootEventId = open.rootEventId?.trim();
  if (!rootEventId) return { kind: 'unreachable' };
  return parentId === rootEventId ? { kind: 'root', id: parentId } : { kind: 'member', id: parentId, rootEventId };
}

/** The path from the top of the chain down to the open event, from the open event and its ancestors read nearest first. */
export function auditChainPath(open: AuditChainRow, ancestorsNearestFirst: readonly AuditChainRow[]): AuditChainRow[] {
  return [...ancestorsNearestFirst].reverse().concat(open);
}

/**
 * Whether the path stops short of the chain's root: its top event still has a parent, which could not be read (older
 * than 92 days, or past the depth limit), so the chain is drawn from the earliest event that could.
 */
export function auditChainIsCut(path: readonly AuditChainRow[]): boolean {
  return (path[0]?.parentEventId ?? null) !== null;
}

/** The row of the path one level under `parentEventId`, if the path goes through that event. */
export function auditChainPathChild(path: readonly AuditChainRow[], parentEventId: string): AuditChainRow | null {
  const index = path.findIndex(row => row.eventId === parentEventId);
  return index >= 0 ? (path[index + 1] ?? null) : null;
}

/** The action of a remote session's start, whose target is the session. */
export const AUDIT_SESSION_START_ACTION = 'remote_session.start';

/** The remote session an event started; null for any other event. */
export function auditStartedSession(event: { action: string; targetId?: string | null }): string | null {
  return event.action === AUDIT_SESSION_START_ACTION ? event.targetId?.trim() || null : null;
}

/**
 * Whether the events under `row` are a remote session's: `row` started one, or the path went through its start on the
 * way to `row`. They are in the session's own list, on the page of its start (`AuditSessionEventsSection`), so the
 * chain ends here and each event is shown once; only the path to the open event is followed on.
 */
export function auditChainInSession(path: readonly AuditChainRow[], row: AuditChainRow): boolean {
  if (auditStartedSession(row)) return true;
  const start = path.findIndex(step => auditStartedSession(step) !== null);
  return start >= 0 && path.findIndex(step => step.eventId === row.eventId) > start;
}

/**
 * How many of a chain's events the chain leaves to their sessions' lists: `sessionEvents` (those of the sessions
 * started in the chain, their `starts` among them) but for the starts, and for the path under a start, both drawn.
 * The backend puts a session's event into its start's chain only under that start, so none of them is drawn elsewhere.
 */
export function auditChainLeftToSessions(
  sessionEvents: number,
  starts: number,
  path: readonly AuditChainRow[],
): number {
  const start = path.findIndex(step => auditStartedSession(step) !== null);
  const pathUnderStart = start >= 0 ? path.length - 1 - start : 0;
  return Math.max(0, sessionEvents - starts - pathUnderStart);
}

/** One row a block draws: `pinned` = the path's row, drawn after the loaded page because the page does not hold it. */
export interface AuditChainBlockRow {
  row: AuditChainRow;
  pinned: boolean;
}

/** A block's rows: the loaded page in order, then the path's row pinned when the page does not hold it yet. */
export function auditChainBlockRows(
  loaded: readonly AuditChainRow[],
  pathRow: AuditChainRow | null,
): AuditChainBlockRow[] {
  const rows = loaded.map(row => ({ row, pinned: false }));
  if (pathRow && !loaded.some(row => row.eventId === pathRow.eventId)) rows.push({ row: pathRow, pinned: true });
  return rows;
}

/**
 * The name of a block's first column: what its rows are, from their target type ("Device" when every row is a
 * device), or "Target" when they differ or say nothing (BE, 7 Dec).
 */
export function auditChainTargetColumn(rows: readonly AuditChainRow[]): string {
  const labels = new Set(rows.map(row => row.targetTypeLabel ?? row.targetType));
  const [only] = labels;
  return labels.size === 1 && only ? only : 'Target';
}

/**
 * The action every row of a block shares, or null when the rows differ. A level of one action (a script's results on
 * its devices) names it once, as the block's title; a level of several actions (what a device registration started)
 * names each row's action in its own column.
 */
export function auditChainSharedAction(rows: readonly AuditChainRow[]): string | null {
  const labels = new Set(rows.map(row => row.actionLabel));
  const [only] = labels;
  return labels.size === 1 && only ? only : null;
}

/** A block's tab: every child, or one outcome. */
export type AuditChainTab = 'ALL' | AuditOutcome;

/** The tab counts of a block, from `auditEventFilters(filter: { parentEventId })`. */
export type AuditChainOutcomeCounts = Record<AuditChainTab, number>;

const OUTCOMES = [AuditOutcome.SUCCESS, AuditOutcome.FAILURE, AuditOutcome.REFUSED] as const;

/** The counts behind a block's tabs: `filteredCount` for All, each outcome's count (0 when the list leaves it out). */
export function auditChainOutcomeCounts(
  filteredCount: number,
  outcomes: readonly { value: string; count: number }[],
): AuditChainOutcomeCounts {
  const countOf = (outcome: AuditOutcome) => outcomes.find(option => option.value === outcome)?.count ?? 0;
  return {
    ALL: filteredCount,
    [AuditOutcome.SUCCESS]: countOf(AuditOutcome.SUCCESS),
    [AuditOutcome.FAILURE]: countOf(AuditOutcome.FAILURE),
    [AuditOutcome.REFUSED]: countOf(AuditOutcome.REFUSED),
  };
}

/** The tab selector's items: "All · 11", "Success · 10", "Failure · 1", "Refused · 0". */
export function auditChainTabs(counts: AuditChainOutcomeCounts): { id: AuditChainTab; label: string }[] {
  return [
    { id: 'ALL', label: `All · ${formatCount(counts.ALL)}` },
    ...OUTCOMES.map(outcome => ({
      id: outcome,
      label: `${AUDIT_OUTCOME_LABELS[outcome]} · ${formatCount(counts[outcome])}`,
    })),
  ];
}

/** The outcome filter a tab sends: none for All. */
export function auditChainTabOutcomes(tab: AuditChainTab): AuditOutcome[] | null {
  return tab === 'ALL' ? null : [tab];
}

/** How many rows of the tab are not loaded yet ("Show more · N left"). */
export function auditChainRowsLeft(counts: AuditChainOutcomeCounts, tab: AuditChainTab, loaded: number): number {
  return Math.max(0, counts[tab] - loaded);
}

/** A block's caption: "11 child events · 5 shown". */
export function auditChainBlockCaption(childCount: number, shown: number): string {
  return `${pluralize(childCount, 'child event')} · ${formatCount(shown)} shown`;
}

/**
 * The outcome counts of a session's other events: the session's (`auditEventFilters(filter: { remoteSessionIds })`)
 * without its start, the open event, whose target is the session.
 */
export function auditSessionOutcomeCounts(
  counts: AuditChainOutcomeCounts,
  startOutcome: string,
): AuditChainOutcomeCounts {
  const without = (tab: AuditChainTab) =>
    Math.max(0, counts[tab] - (auditSessionTabHoldsStart(tab, startOutcome) ? 1 : 0));
  return {
    ALL: without('ALL'),
    [AuditOutcome.SUCCESS]: without(AuditOutcome.SUCCESS),
    [AuditOutcome.FAILURE]: without(AuditOutcome.FAILURE),
    [AuditOutcome.REFUSED]: without(AuditOutcome.REFUSED),
  };
}

/** Whether a tab's answer holds the session's start: every event's, and its own outcome's. */
export function auditSessionTabHoldsStart(tab: AuditChainTab, startOutcome: string): boolean {
  return tab === 'ALL' || tab === startOutcome;
}

/** The session list's caption: "3 events · what belongs to this session". */
export function auditSessionCaption(events: number): string {
  return `${pluralize(events, 'event')} · what belongs to this session`;
}

/** The chain's caption: "15 events · open from the event that started it" (the root and every event under it). */
export function auditChainCaption(descendants: number): string {
  return `${pluralize(descendants + 1, 'event')} · open from the event that started it`;
}
