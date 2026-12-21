import type { DataTableFilterOption, DataTableSortState } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { OsProductType } from '@/generated/schema-enums';
import { PRODUCT_TYPE_LABEL } from '../shared/os-update-presentation';

/** The Type funnel's value for a policy of every device type (`osProductType` null). */
export const ANY_TYPE = 'ANY';

/** The Type funnel (design P1): the two device types and Any, as the TYPE column words them. */
export const POLICY_TYPE_OPTIONS: DataTableFilterOption[] = [
  { id: OsProductType.WORKSTATION, value: OsProductType.WORKSTATION, label: PRODUCT_TYPE_LABEL.WORKSTATION },
  { id: OsProductType.SERVER, value: OsProductType.SERVER, label: PRODUCT_TYPE_LABEL.SERVER },
  { id: ANY_TYPE, value: ANY_TYPE, label: 'Any' },
];

export interface PolicyRowFacts {
  readonly osProductType?: string | null;
  readonly organizationIds?: readonly string[] | null;
  readonly deviceCount?: number | null;
}

export interface PolicyFilters {
  types: readonly string[];
  customers: readonly string[];
}

/**
 * The policies the table shows (design P1), from the list in hand (`osUpdatePolicies` is not paged): of the picked
 * types, covering a picked customer (a policy of every customer covers them all), by DEVICES when its header is sorted.
 */
export function visiblePolicies<T extends PolicyRowFacts>(
  rows: readonly T[],
  filters: PolicyFilters,
  sort: DataTableSortState | null,
): T[] {
  const kept = rows.filter(row => {
    const type = row.osProductType ?? ANY_TYPE;
    if (filters.types.length > 0 && !filters.types.includes(type)) return false;
    const customers = row.organizationIds ?? [];
    if (filters.customers.length > 0 && customers.length > 0) {
      return customers.some(id => filters.customers.includes(id));
    }
    return true;
  });
  if (!sort) return kept;
  const count = (row: T) => row.deviceCount ?? 0;
  return kept
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (sort.desc ? count(b.row) - count(a.row) : count(a.row) - count(b.row)) || a.index - b.index)
    .map(entry => entry.row);
}
