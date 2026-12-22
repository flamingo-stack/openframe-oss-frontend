import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { deviceStatusTag } from './os-update-presentation';

/** One option of a filter as the backend counts it (`OsUpdateFilterOption`). */
export interface FacetOption {
  readonly value: string;
  readonly label: string;
  readonly count: number;
}

const CUSTOMER_SEARCH = { placeholder: 'Search for Customer' } as const;

/** A Customer column's `meta.filter`: the organizations of the facet, by the names the backend gives them. */
export function customerFunnel(facet: readonly FacetOption[]) {
  return {
    options: facet.map(({ value, label, count }): DataTableFilterOption => ({ id: value, value, label, count })),
    search: CUSTOMER_SEARCH,
  };
}

/**
 * A Status column's `meta.filter`, worded as the tags are. The facet holds every status: the ones nothing has are left
 * out, unless ticked (a poll can empty a ticked status, and it must stay there to untick).
 */
export function statusFunnel(facet: readonly FacetOption[], ticked: readonly string[], skipped = false) {
  return {
    options: facet.flatMap(({ value, count }): DataTableFilterOption[] =>
      count > 0 || ticked.includes(value)
        ? [{ id: value, value, label: deviceStatusTag(value, skipped).label, count }]
        : [],
    ),
  };
}
