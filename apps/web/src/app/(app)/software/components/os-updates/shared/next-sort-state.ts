import type { DataTableSortState } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * A header's 3-state toggle for a table sorted in hand, as the server-sorted Software lists have it (`useServerSort`):
 * unsorted → descending → ascending → unsorted.
 */
export function nextSortState(current: DataTableSortState | null, columnId: string): DataTableSortState | null {
  if (current?.id !== columnId) return { id: columnId, desc: true };
  return current.desc ? { id: columnId, desc: false } : null;
}
