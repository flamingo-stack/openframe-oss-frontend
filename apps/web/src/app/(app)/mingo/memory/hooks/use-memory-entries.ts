'use client';

import type { UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryPage } from '@/app/hooks/use-query-page';
import type { MingoMemoryTab } from '@/lib/routes';
import { fetchMemoryEntries, type MemoryFilter, type MemoryScopeKind, memoryQueryKeys } from '../api/memory-api';

/** One page of a memory list; its loading state draws this many rows. */
export const MEMORY_PAGE_SIZE = 20;

/** What each tab lists: rules and notes in use, and every forgotten fact of both kinds. */
const TAB_FILTERS: Record<MingoMemoryTab, Pick<MemoryFilter, 'kinds' | 'statuses'>> = {
  rules: { kinds: ['RULE'], statuses: ['ACTIVE'] },
  notes: { kinds: ['NOTE'], statuses: ['ACTIVE', 'EXPIRED'] },
  forgotten: { statuses: ['FORGOTTEN'] },
};

interface UseMemoryEntriesOptions {
  tab: MingoMemoryTab;
  search: string;
  scope: MemoryScopeKind | null;
  organizationId: string | null;
  candidatesOnly?: boolean;
  pager: UseCursorPagerReturn;
  /** The list's URL prefix (a customer page's tab): its auto-refresh interval sits beside its other params. */
  prefix?: string;
  enabled?: boolean;
}

/**
 * A page of Mingo Memory, read through `/chat/graphql` one page per cursor (`useQueryPage`): the page the URL's pager
 * names, the previous page kept on screen while the next is read, a refused or emptied cursor dropped to page 1.
 */
export function useMemoryEntries({
  tab,
  search,
  scope,
  organizationId,
  candidatesOnly = false,
  pager,
  prefix,
  enabled = true,
}: UseMemoryEntriesOptions) {
  const candidateFilter = tab === 'notes' && candidatesOnly;
  const filter: MemoryFilter = {
    ...TAB_FILTERS[tab],
    ...(candidateFilter ? { statuses: ['ACTIVE'], isCandidate: true } : {}),
    search,
    scope,
    organizationId,
  };
  return useQueryPage({
    queryKey: memoryQueryKeys.list(filter),
    // The tab and the customer are the list's place; a search, a layer or a page move inside it keeps the rows on
    // screen, dimmed, until the answer lands.
    scope: { tab, organizationId },
    pager,
    prefix,
    enabled,
    fetchPage: (page, signal) => fetchMemoryEntries(filter, page, MEMORY_PAGE_SIZE, signal),
    pageInfo: page => page.pageInfo,
    rowCount: page => page.entries.length,
  });
}
