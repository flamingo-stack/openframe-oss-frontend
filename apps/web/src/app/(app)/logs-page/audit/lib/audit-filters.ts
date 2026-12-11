import type { DateRange } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, prefixedParamName } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { max, min, startOfDay, subDays } from 'date-fns';
import type { AuditEventFilterInput } from '@/__generated__/auditLogTableQuery.graphql';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { dateRangeFromParams, dateRangeToInstantBounds } from '@/lib/date-filter-params';
import { knownValues } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { type Instant, toInstant } from '@/lib/graphql-scalars';
import { AUDIT_ACTOR_TYPE_LABELS, AUDIT_OUTCOME_LABELS } from './audit-actor';

/**
 * The audit list's URL state and what it amounts to for `auditEvents` / `auditEventFilters`. Pure: the list component
 * and its tests share these rules.
 */

/**
 * The prefix of every audit-list key in the URL (`auditSearch`, `auditActor`, `auditCursor`, ...): the Logs page's two
 * tabs share one query string, and the Logs tab's own keys are unprefixed (`search`, `cursor`).
 */
export const AUDIT_PARAM_PREFIX = 'audit';

export const AUDIT_PAGE_SIZE = 20;

/** The backend refuses a longer search with a validation error (CU-17tkuw62pj3). */
export const AUDIT_SEARCH_MAX_LENGTH = 200;

export const AUDIT_SEARCH_PLACEHOLDER = 'Search by person, email, target, device, or a full event or request ID';

/** What the API keeps: the last 92 days; older events are in the archive. */
export const AUDIT_RETENTION_DAYS = 92;

/** The Time control's choices: one at a time, the last 92 days by default. */
export const AUDIT_TIMES = ['24h', '7d', '30d', '92d', 'custom'] as const;
export type AuditTime = (typeof AUDIT_TIMES)[number];
type AuditTimePreset = Exclude<AuditTime, 'custom'>;

export const DEFAULT_AUDIT_TIME: AuditTimePreset = '92d';

export const AUDIT_TIME_LABELS: Record<AuditTime, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '92d': 'Last 92 days',
  custom: 'Custom range',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const PRESET_MS: Record<AuditTimePreset, number> = {
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
  '92d': AUDIT_RETENTION_DAYS * DAY_MS,
};

/**
 * The Customer filter's value for the events of no customer (the tenant's own): `withoutOrganization` in the filter.
 * Not an id: organization ids are ObjectIds.
 */
export const NO_CUSTOMER = 'none';

/**
 * The list's URL params, under {@link AUDIT_PARAM_PREFIX}. The funnel params are named after their columns (the table's
 * column filter keys): `actor` (actor types), `action` (action codes), `target` (target types), `customer`
 * (organization ids and {@link NO_CUSTOMER}), `outcome`. `time` is a preset or `custom` with the picked days in
 * `from` / `to` (local `yyyy-MM-dd`).
 */
export const AUDIT_PARAM_SCHEMA = defineParamSchema({
  search: { type: 'string', default: '' },
  actor: { type: 'array', default: [] },
  action: { type: 'array', default: [] },
  target: { type: 'array', default: [] },
  customer: { type: 'array', default: [] },
  outcome: { type: 'array', default: [] },
  time: { type: 'string', default: DEFAULT_AUDIT_TIME },
  from: { type: 'string', default: '' },
  to: { type: 'string', default: '' },
});

type AuditParamKey = keyof typeof AUDIT_PARAM_SCHEMA;

/** Every audit-list key as it sits in the URL, the pager's included: what the Logs tab drops on a tab switch. */
export const AUDIT_URL_KEYS: readonly string[] = [...Object.keys(AUDIT_PARAM_SCHEMA), ...CURSOR_PAGER_KEYS].map(key =>
  prefixedParamName(AUDIT_PARAM_PREFIX, key),
);

/** The funnel columns, by their id (the column filter key and the URL param). */
export const AUDIT_FILTER_COLUMNS = ['actor', 'action', 'target', 'customer', 'outcome'] as const;
export type AuditFilterColumn = (typeof AUDIT_FILTER_COLUMNS)[number];

/** The `auditEventFilters` list each funnel reads its options from. */
export const AUDIT_FACET_LIST = {
  actor: 'actorTypes',
  action: 'actions',
  target: 'targetTypes',
  customer: 'organizations',
  outcome: 'outcomes',
} as const satisfies Record<AuditFilterColumn, string>;
export type AuditFacetList = (typeof AUDIT_FACET_LIST)[AuditFilterColumn];

export const AUDIT_COLUMN_TITLES: Record<AuditFilterColumn, string> = {
  actor: 'Actor',
  action: 'Action',
  target: 'Target',
  customer: 'Customer',
  outcome: 'Outcome',
};

/** The funnels' ticks as the list reads them: an enum funnel keeps only the values this build knows. */
export interface AuditSelections {
  actor: AuditActorType[];
  action: string[];
  target: string[];
  customer: string[];
  outcome: AuditOutcome[];
}

export const NO_AUDIT_SELECTIONS: AuditSelections = { actor: [], action: [], target: [], customer: [], outcome: [] };

/** The URL params the list reads (the schema's own names). */
export type AuditParams = { [K in AuditParamKey]: K extends 'search' | 'time' | 'from' | 'to' ? string : string[] };

export function auditSelectionsFrom(params: Pick<AuditParams, AuditFilterColumn>): AuditSelections {
  return {
    actor: knownValues(AuditActorType, params.actor),
    action: params.action,
    target: params.target,
    customer: params.customer,
    outcome: knownValues(AuditOutcome, params.outcome),
  };
}

export function isAuditTime(value: string): value is AuditTime {
  return (AUDIT_TIMES as readonly string[]).includes(value);
}

/** The URL's time choice; an unknown one reads as the default. */
export function auditTimeFrom(value: string): AuditTime {
  return isAuditTime(value) ? value : DEFAULT_AUDIT_TIME;
}

/** The URL's time choice and the days of its custom range, as the list reads them. */
export interface AuditTimeWindow {
  time: AuditTime;
  customRange: DateRange | undefined;
}

/**
 * The URL's time choice and its custom range, held to the days the picker offers ({@link auditPickerBounds}): a link may
 * carry any days, so a start before the first of them reads as the first, an end after today as today. A range with no
 * day left in them (all older, all ahead, or its start after its end) reads as the default window, and so does one
 * with no start day that reads (only an end, or days that are no dates). A custom range with no days at all is the one
 * the Time control writes before a day is picked: it stays custom, with no range. The Time control, the chip and the
 * request all read this, so they show and send the same days; the URL is left as it is.
 */
export function auditTimeWindow(params: Pick<AuditParams, 'time' | 'from' | 'to'>, anchorMs: number): AuditTimeWindow {
  const time = auditTimeFrom(params.time);
  if (time !== 'custom') return { time, customRange: undefined };
  if (!params.from && !params.to) return { time, customRange: undefined };
  const picked = dateRangeFromParams(params.from, params.to);
  if (!picked?.from) return { time: DEFAULT_AUDIT_TIME, customRange: undefined };
  const { fromDate, toDate } = auditPickerBounds(anchorMs);
  const lastDay = startOfDay(toDate);
  const from = max([picked.from, fromDate]);
  const end = min([picked.to ?? picked.from, lastDay]);
  if (from > end) return { time: DEFAULT_AUDIT_TIME, customRange: undefined };
  return { time, customRange: { from, to: picked.to && end } };
}

export interface AuditTimeBounds {
  occurredFrom: Instant;
  occurredTo?: Instant;
}

/**
 * The window the list reads. A preset counts back from `anchorMs` ("now", fixed per URL change and per Refresh, so the
 * query's variables do not move on every render); a custom range covers its picked local days, inclusive, and one with
 * no day picked yet reads as the default.
 */
export function auditTimeBounds(time: AuditTime, custom: DateRange | undefined, anchorMs: number): AuditTimeBounds {
  if (time === 'custom' && custom?.from) {
    const { from, to } = dateRangeToInstantBounds(custom);
    return { occurredFrom: from as Instant, ...(to && { occurredTo: to }) };
  }
  const preset: AuditTimePreset = time === 'custom' ? DEFAULT_AUDIT_TIME : time;
  return { occurredFrom: toInstant(new Date(anchorMs - PRESET_MS[preset])) };
}

/** The custom range's selectable days: none before 92 days ago, none after today. */
export function auditPickerBounds(anchorMs: number): { fromDate: Date; toDate: Date } {
  const today = new Date(anchorMs);
  return { fromDate: startOfDay(subDays(today, AUDIT_RETENTION_DAYS)), toDate: today };
}

const anySelected = (selections: AuditSelections) => AUDIT_FILTER_COLUMNS.some(column => selections[column].length > 0);

/**
 * Only the events that started a chain are listed (`topLevelOnly`) until a search or any filter other than Time asks for
 * more: then the matching child events are listed too.
 */
export function listsChainStartersOnly(selections: AuditSelections, search: string): boolean {
  return search.trim() === '' && !anySelected(selections);
}

/**
 * The window is one the person picked: a preset other than the default, or a custom range with a day picked. The
 * default window (and a custom range with no day yet, which reads as it) is no filter of theirs: no chip, no Clear All.
 */
export function auditTimeNarrows(time: AuditTime, custom: DateRange | undefined): boolean {
  return time === 'custom' ? Boolean(custom?.from) : time !== DEFAULT_AUDIT_TIME;
}

/** Something beyond the defaults narrows the list: an empty answer is a miss ("Clear filters"), not an empty log. */
export function hasAuditNarrowing(
  selections: AuditSelections,
  search: string,
  time: AuditTime,
  custom: DateRange | undefined,
): boolean {
  return search.trim() !== '' || anySelected(selections) || auditTimeNarrows(time, custom);
}

/**
 * `auditEvents(filter:)`: the window, the funnels (OR inside one, AND across them) and `topLevelOnly` by
 * {@link listsChainStartersOnly}. Empty funnels are left out.
 */
export function auditListFilter(
  selections: AuditSelections,
  bounds: AuditTimeBounds,
  search: string,
): AuditEventFilterInput {
  const organizationIds = selections.customer.filter(value => value !== NO_CUSTOMER);
  const withoutOrganization = selections.customer.includes(NO_CUSTOMER);
  return {
    ...bounds,
    ...(selections.actor.length > 0 && { actorTypes: selections.actor }),
    ...(selections.action.length > 0 && { actions: selections.action }),
    ...(selections.target.length > 0 && { targetTypes: selections.target }),
    ...(organizationIds.length > 0 && { organizationIds }),
    ...(withoutOrganization && { withoutOrganization: true }),
    ...(selections.outcome.length > 0 && { outcomes: selections.outcome }),
    ...(listsChainStartersOnly(selections, search) && { topLevelOnly: true }),
  };
}

/**
 * The filter a funnel's counts are read under: the list's, never with `topLevelOnly`. An action that only ever happens
 * as a child event (a result per device, a tool call) must be offered, and its count must match the list once picked
 * (the picked funnel lists the child events too).
 */
export function auditFacetFilter(listFilter: AuditEventFilterInput): AuditEventFilterInput {
  const { topLevelOnly: _chainStartersOnly, ...facetFilter } = listFilter;
  return facetFilter;
}

/** What a funnel opening asks `auditEventFilters` for: the lists opened together, under the filter of that moment. */
export interface AuditFacetAsk {
  lists: readonly AuditFacetList[];
  filter: AuditEventFilterInput;
  search: string;
}

/** The facet query's variables: `list` gates the root field, one flag per list (`@include`). Nothing asked: no request. */
export function auditFacetVariables(ask: AuditFacetAsk | null) {
  const asks = (list: AuditFacetList) => ask?.lists.includes(list) ?? false;
  return {
    filter: ask ? auditFacetFilter(ask.filter) : null,
    search: ask?.search.trim() || null,
    list: ask !== null,
    actorTypes: asks('actorTypes'),
    actions: asks('actions'),
    targetTypes: asks('targetTypes'),
    organizations: asks('organizations'),
    outcomes: asks('outcomes'),
  };
}

/** The search box's text, cut at what the backend accepts: the 201st character is refused. */
export function clampAuditSearch(value: string): string {
  return value.slice(0, AUDIT_SEARCH_MAX_LENGTH);
}

/** The Customer filter's name for the events of no customer. */
export function noCustomerLabel(tenantName: string | null | undefined): string {
  const name = tenantName?.trim();
  return name ? `${name} (no customer)` : 'No customer';
}

/** The Time chip's text: the preset, or the picked days. */
export function auditTimeLabel(time: AuditTime, custom: DateRange | undefined): string {
  if (time !== 'custom' || !custom?.from) return AUDIT_TIME_LABELS[time === 'custom' ? DEFAULT_AUDIT_TIME : time];
  const from = formatDate(custom.from);
  const to = custom.to ? formatDate(custom.to) : from;
  return from === to ? from : `${from} – ${to}`;
}

/** A chip of the search box: Time once the person picked a window, and one per narrowed funnel. */
export interface AuditChip {
  value: 'time' | AuditFilterColumn;
  label: string;
}

/**
 * The search box's chips: Time first once the person picked a window ({@link auditTimeNarrows}; at the default there is
 * no Time chip), then each funnel with a tick, its values by name. `labelOf` names an action, a target type or a customer (the answers seen so far); an actor type
 * and an outcome read as this app names them.
 */
export function auditChips(
  selections: AuditSelections,
  time: AuditTime,
  custom: DateRange | undefined,
  labelOf: (column: 'action' | 'target' | 'customer', value: string) => string,
): AuditChip[] {
  const names: Record<AuditFilterColumn, string[]> = {
    actor: selections.actor.map(value => AUDIT_ACTOR_TYPE_LABELS[value]),
    action: selections.action.map(value => labelOf('action', value)),
    target: selections.target.map(value => labelOf('target', value)),
    customer: selections.customer.map(value => labelOf('customer', value)),
    outcome: selections.outcome.map(value => AUDIT_OUTCOME_LABELS[value]),
  };
  const timeChips: AuditChip[] = auditTimeNarrows(time, custom)
    ? [{ value: 'time', label: `Time: ${auditTimeLabel(time, custom)}` }]
    : [];
  return [
    ...timeChips,
    ...AUDIT_FILTER_COLUMNS.filter(column => names[column].length > 0).map(column => ({
      value: column,
      label: `${AUDIT_COLUMN_TITLES[column]}: ${names[column].join(', ')}`,
    })),
  ];
}

/** Every list param back at its default: Clear All, one URL write. */
export const AUDIT_PARAM_RESET = {
  search: '',
  actor: [],
  action: [],
  target: [],
  customer: [],
  outcome: [],
  time: DEFAULT_AUDIT_TIME,
  from: '',
  to: '',
} satisfies Record<AuditParamKey, unknown>;
