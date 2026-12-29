'use client';

import type { QueryStatus } from '@tanstack/react-query';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { isAccessRefusal } from '@/lib/access';
import { sessionPollMeta, sessionRetry } from '@/lib/session-poll';

/** Reuse the Memory list's refresh setting for failed reads and stop polling once they recover. */
export function useMemoryQueryRecovery(prefix?: string) {
  const { queryInterval } = useAutoRefresh({ prefix });

  return {
    // One: the interval retries too, and a query with no data drops its error for a skeleton while it retries.
    retry: sessionRetry(1),
    meta: sessionPollMeta,
    refetchInterval: ({ state }: { state: { status: QueryStatus; error: Error | null } }) => {
      if (!queryInterval) return false;
      if (state.status !== 'error') return false;
      if (isAccessRefusal(state.error)) return false;
      return queryInterval();
    },
  };
}
