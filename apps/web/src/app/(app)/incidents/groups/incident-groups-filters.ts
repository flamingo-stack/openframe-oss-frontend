import { filterSectionValue, splitFilterSectionValues } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { InsightAffectedType, InsightSeverity, InsightSource, InsightType } from '@/generated/schema-enums';
import type { FilterOption } from '@/lib/filter-utils';
import {
  INCIDENT_AFFECTED_TYPE_LABELS,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_SOURCE_LABELS,
  INCIDENT_TYPE_LABELS,
  labelOf,
} from '../utils/incident-labels';

/** The grouped list's filter params the per-finding list does not have. */
export const GROUP_ONLY_FILTER_PARAMS = defineParamSchema({
  affectedType: { type: 'array', default: [] },
  source: { type: 'array', default: [] },
});
/** Every group-only filter param at its default — keyed to the schema, so a param missing here fails tsc. */
export const NO_GROUP_ONLY_FILTERS = { affectedType: [], source: [] } satisfies Record<
  keyof typeof GROUP_ONLY_FILTER_PARAMS,
  unknown
>;

/**
 * The funnels share their names with the per-finding list's, so the page's tab switch clears both alike; `search` and
 * `organizationId` are the per-finding list's too. `affectedType` and `source` are the grouped list's own: the page
 * clears them with {@link NO_GROUP_ONLY_FILTERS}.
 */
export const GROUP_LIST_PARAMS = defineParamSchema({
  search: { type: 'string', default: '' },
  type: { type: 'array', default: [] },
  severity: { type: 'array', default: [] },
  status: { type: 'array', default: [] },
  ...GROUP_ONLY_FILTER_PARAMS,
  organizationId: { type: 'array', default: [] },
  /** The sorted column: `affected` for the Affected column (see {@link groupSortField}), empty for Detected. */
  sortBy: { type: 'string', default: '' },
  /** The sorted column's order; the server's default is newest first. */
  sortDir: { type: 'string', default: 'desc' },
});

/** The Affected column: its funnel's own options are the types, its Customer section the customers. */
export const AFFECTED_COLUMN_ID = 'affected';
export const CUSTOMER_SECTION_ID = 'organizationId';

/** The fields the grouped list orders by. */
export type GroupSortField = 'AFFECTED_COUNT' | 'DETECTED_AT';

/** The sort params a sortable header's click writes; no `sortBy` keeps the sorted column. */
export interface GroupSortParams {
  sortBy?: string;
  sortDir: 'asc' | 'desc';
}

/**
 * The field the list is ordered by: the affected count for `?sortBy=affected`, else when the incident was detected.
 * The count only while `incident-affected` is on: a backend without that sort refuses the whole request.
 */
export function groupSortField(sortBy: string, affected: boolean): GroupSortField {
  return affected && sortBy === AFFECTED_COLUMN_ID ? 'AFFECTED_COUNT' : 'DETECTED_AT';
}

/**
 * The params a sortable header's click writes. The sorted column flips its order; another column starts descending:
 * Affected at the most affected, Detected at the newest, its default.
 */
export function groupSortClick(sortedColumnId: string, ascending: boolean, columnId: string): GroupSortParams {
  if (columnId === sortedColumnId) return { sortDir: ascending ? 'desc' : 'asc' };
  return { sortBy: columnId === AFFECTED_COLUMN_ID ? AFFECTED_COLUMN_ID : '', sortDir: 'desc' };
}

/** The search box's limit: a longer term is refused, and with it the whole list. */
export const MAX_GROUP_SEARCH_LENGTH = 100;

/** What each funnel has chosen; the keys are the URL's params and the narrow layout's filter groups. */
export type GroupFilters = Record<
  'type' | 'source' | 'severity' | 'status' | 'affectedType' | 'organizationId',
  string[]
>;

export function enumOptions(values: readonly string[], labels: Record<string, string>): FilterOption[] {
  return values.map(value => ({ id: value, label: labelOf(labels, value), value }));
}

// The API has no facets for groups: a funnel offers every value of its enum, with no count.
export const TYPE_OPTIONS = enumOptions(Object.values(InsightType), INCIDENT_TYPE_LABELS);
export const SOURCE_OPTIONS = enumOptions(Object.values(InsightSource), INCIDENT_SOURCE_LABELS);
export const SEVERITY_OPTIONS = enumOptions(Object.values(InsightSeverity), INCIDENT_SEVERITY_LABELS);
export const AFFECTED_TYPE_OPTIONS = enumOptions(Object.values(InsightAffectedType), INCIDENT_AFFECTED_TYPE_LABELS);

/**
 * The chosen values as TanStack's column filters: a funnel with nothing chosen has no entry. The Affected funnel holds
 * its types as they are and its customers under the Customer section's prefix.
 */
export function toColumnFilters(filters: GroupFilters): { id: string; value: string[] }[] {
  const columns = (['type', 'source', 'severity', 'status'] as const)
    .filter(key => filters[key].length > 0)
    .map(key => ({ id: key, value: filters[key] }));
  const affected = [
    ...filters.affectedType,
    ...filters.organizationId.map(id => filterSectionValue(CUSTOMER_SECTION_ID, id)),
  ];
  return affected.length > 0 ? [...columns, { id: AFFECTED_COLUMN_ID, value: affected }] : columns;
}

/** TanStack's column filters back into the funnels' choices; a missing funnel is empty. */
export function fromColumnFilters(entries: readonly { id: string; value: unknown }[]): GroupFilters {
  const valueOf = (key: string) => {
    const value = entries.find(entry => entry.id === key)?.value;
    return Array.isArray(value) ? value.map(String) : [];
  };
  const affected = splitFilterSectionValues(valueOf(AFFECTED_COLUMN_ID), [CUSTOMER_SECTION_ID]);
  return {
    type: valueOf('type'),
    source: valueOf('source'),
    severity: valueOf('severity'),
    status: valueOf('status'),
    affectedType: affected.own,
    organizationId: affected.sections[CUSTOMER_SECTION_ID],
  };
}

/** The narrow layout's filter sheet, whose groups are keyed by the funnels' params; a missing group is empty. */
export function fromFilterGroups(groups: Record<string, readonly string[] | undefined>): GroupFilters {
  const valueOf = (key: keyof GroupFilters) => [...(groups[key] ?? [])];
  return {
    type: valueOf('type'),
    source: valueOf('source'),
    severity: valueOf('severity'),
    status: valueOf('status'),
    affectedType: valueOf('affectedType'),
    organizationId: valueOf('organizationId'),
  };
}

/** The narrow layout's filter sheet: the funnels of the wide one, each its own group, keyed by the funnels' params. */
export function groupFilterSheetGroups({
  affected,
  withSource,
  statusOptions,
  customerOptions,
}: {
  affected: boolean;
  withSource: boolean;
  statusOptions: FilterOption[];
  customerOptions: FilterOption[];
}): { id: keyof GroupFilters; title: string; options: FilterOption[] }[] {
  return [
    { id: 'type', title: 'Category', options: TYPE_OPTIONS },
    ...(affected ? [{ id: 'affectedType' as const, title: 'Affected', options: AFFECTED_TYPE_OPTIONS }] : []),
    ...(affected && customerOptions.length > 0
      ? [{ id: 'organizationId' as const, title: 'Customer', options: customerOptions }]
      : []),
    ...(withSource ? [{ id: 'source' as const, title: 'Source', options: SOURCE_OPTIONS }] : []),
    { id: 'severity', title: 'Severity', options: SEVERITY_OPTIONS },
    ...(statusOptions.length > 1 ? [{ id: 'status' as const, title: 'Status', options: statusOptions }] : []),
  ];
}
