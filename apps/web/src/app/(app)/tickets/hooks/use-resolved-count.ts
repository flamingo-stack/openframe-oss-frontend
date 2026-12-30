'use client';

import { useQuery } from '@tanstack/react-query';
import { retryUnlessRefused } from '@/lib/access';
import { ticketService } from '../services';
import { ticketsQueryKeys } from '../utils/query-keys';
import type { ArchiveResolvedFilter } from './use-archive-resolved-mutation';

interface UseResolvedCountParams {
  /** The tenant's Resolved status. */
  resolvedStatusId: string | undefined;
  /** The filter "Archive Resolved" sends. */
  filter: ArchiveResolvedFilter;
  /** Which opening of the dialog asks: each one reads a number of its own, never the last one's. */
  opening: number;
  enabled: boolean;
}

/**
 * How many tickets "Archive Resolved" takes: the server's count of the Resolved lane under the filter the archive sends,
 * read when its dialog opens. What the page holds is older (a lane polls every 15s, the statistics know no filter).
 */
export function useResolvedCount({ resolvedStatusId, filter, opening, enabled }: UseResolvedCountParams) {
  return useQuery({
    queryKey: ticketsQueryKeys.resolvedCount(resolvedStatusId, filter, opening),
    queryFn: async () => {
      const page = await ticketService.fetchBoardColumnByStatusId({
        ...filter,
        statusId: resolvedStatusId ?? '',
        limit: 1,
      });
      return page.filteredCount;
    },
    enabled: enabled && resolvedStatusId !== undefined,
    gcTime: 0,
    // A person waits for it in the open dialog.
    retry: retryUnlessRefused(1),
  });
}
