import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { InsightSeverity, InsightType } from '@/generated/schema-enums';
import { INCIDENT_SEVERITY_LABELS, INCIDENT_TYPE_LABELS, labelOf } from '../utils/incident-labels';
import type { GroupFilterOption } from './incident-groups-columns';

/** The funnels share their names with the per-finding list's, so the page's tab switch clears both alike. */
export const GROUP_LIST_PARAMS = defineParamSchema({
  type: { type: 'array', default: [] },
  severity: { type: 'array', default: [] },
  status: { type: 'array', default: [] },
  /** The Detected column's order; the server's default is newest first. */
  sortDir: { type: 'string', default: 'desc' },
});

const FILTER_KEYS = ['type', 'severity', 'status'] as const;

/** What each funnel has chosen; the keys are the columns' ids and the URL's params. */
export type GroupFilters = Record<(typeof FILTER_KEYS)[number], string[]>;

export function enumOptions(values: readonly string[], labels: Record<string, string>): GroupFilterOption[] {
  return values.map(value => ({ id: value, label: labelOf(labels, value), value }));
}

// The API has no facets for groups: a funnel offers every value of its enum, with no count.
export const TYPE_OPTIONS = enumOptions(Object.values(InsightType), INCIDENT_TYPE_LABELS);
export const SEVERITY_OPTIONS = enumOptions(Object.values(InsightSeverity), INCIDENT_SEVERITY_LABELS);

/** The chosen values as TanStack's column filters: a funnel with nothing chosen has no entry. */
export function toColumnFilters(filters: GroupFilters): { id: string; value: string[] }[] {
  return FILTER_KEYS.filter(key => filters[key].length > 0).map(key => ({ id: key, value: filters[key] }));
}

/** TanStack's column filters (or the mobile modal's picks) back into the funnels' choices; a missing funnel is empty. */
export function fromColumnFilters(entries: readonly { id: string; value: unknown }[]): GroupFilters {
  const valueOf = (key: string) => {
    const value = entries.find(entry => entry.id === key)?.value;
    return Array.isArray(value) ? value.map(String) : [];
  };
  return { type: valueOf('type'), severity: valueOf('severity'), status: valueOf('status') };
}
