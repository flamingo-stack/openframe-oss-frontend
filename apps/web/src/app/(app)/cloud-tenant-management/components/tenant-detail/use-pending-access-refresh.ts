'use client';

import { useEffect } from 'react';
import { fetchQuery, type GraphQLTaggedNode, useRelayEnvironment } from 'react-relay';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { DirectoryAccessState } from '@/generated/schema-enums';
import { sessionPollsAllowed } from '@/lib/session-poll';

/** The backend rechecks a fresh consent about every 30 seconds; reading faster would only repeat its answer. */
export const PENDING_ACCESS_POLL_MS = 30_000;

/**
 * While a tenant is PENDING (the admin consented, Microsoft is still applying the grant, at most ~15 minutes), the
 * details page reads it again every `PENDING_ACCESS_POLL_MS`, so the page turns connected (or Not authorised) without a
 * reload or a "Check Connection". The answer lands in the store and every card reading the connection updates.
 * Only in a visible tab, a healthy session and an open subscription (nothing automatic goes out behind the lock).
 */
export function usePendingAccessRefresh(query: GraphQLTaggedNode, id: string, state: string | null | undefined): void {
  const environment = useRelayEnvironment();
  const subscriptionOpen = useSubscriptionOpen();
  const pending = state === DirectoryAccessState.PENDING;

  useEffect(() => {
    if (!pending || !subscriptionOpen) return undefined;
    const read = () => {
      if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
      // A failed read leaves the page as it is; the next one asks again.
      fetchQuery(environment, query, { id }, { fetchPolicy: 'network-only' }).subscribe({ error: () => undefined });
    };
    const timer = setInterval(read, PENDING_ACCESS_POLL_MS);
    return () => clearInterval(timer);
  }, [pending, subscriptionOpen, environment, query, id]);
}
