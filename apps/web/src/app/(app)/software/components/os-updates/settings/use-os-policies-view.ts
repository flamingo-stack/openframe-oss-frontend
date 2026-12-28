'use client';

import type { DataTableSortState } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { type ServerSortInput, useServerSort } from '../../shared/use-server-sort';
import { type OS_POLICIES_FILTER_KEYS, OS_POLICIES_SORTABLE_IDS } from './os-policies-columns';

type PolicySelections = Record<(typeof OS_POLICIES_FILTER_KEYS)[number], string[]>;

export interface OsPoliciesView {
  /** Live: what the funnels draw as ticked. */
  selections: PolicySelections;
  setSelections: (next: PolicySelections) => void;
  /** Live: what the header draws. */
  sortState: DataTableSortState | null;
  onSortChange: (columnId: string) => void;
  /** Deferred: what the query reads, so the policies on screen stay (dimmed) until the next ones answer. */
  query: { selections: PolicySelections; sort: ServerSortInput | null };
  isPending: boolean;
}

/** The policies table's funnels and sort, kept in the URL (`type`, `customers`, `sortBy`, `sortDir`). */
export function useOsPoliciesView(): OsPoliciesView {
  const { params, setParams } = useApiParams({
    type: { type: 'array', default: [] },
    customers: { type: 'array', default: [] },
    sortBy: { type: 'string', default: '' },
    sortDir: { type: 'string', default: 'desc' },
  });
  const { sort, sortState, onSortChange } = useServerSort({
    sortBy: params.sortBy,
    sortDir: params.sortDir,
    sortableIds: OS_POLICIES_SORTABLE_IDS,
    keepScroll: true,
    onChange: (sortBy, sortDir) => setParams({ sortBy, sortDir }),
  });
  const { type, customers } = params;
  const selections = useMemo<PolicySelections>(() => ({ type, customers }), [type, customers]);
  // Memoized for identity: `useDeferredQuery` tells a pending refetch by comparing references.
  const live = useMemo(() => ({ selections, sort }), [selections, sort]);
  const { deferredFilters, isPending } = useDeferredQuery(live, '');
  return { selections, setSelections: setParams, sortState, onSortChange, query: deferredFilters, isPending };
}
