'use client';

import {
  type MingoDialogNode,
  type MingoDialogsConnection,
  mingoDialogsQuery,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { keepPreviousData, type QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { ACTIVE_DIALOG_STATUSES } from '../../mingo/hooks/use-mingo-unified-chat-state';
import type { GraphQlResponse } from '../../tickets/utils/graphql';

/** One freshness policy for one answer, whichever query asks. */
const DIALOG_LOOKUP_STALE_MS = 30 * 1000;

/**
 * The latest Mingo chat about an incident, or null — a chat whose first
 * message carries the incident ("Fix with Mingo" attaches it) is listed under
 * it, and the Mingo button offers to reopen that instead of starting another.
 * Only the statuses the drawer can show: an archived chat would leave the
 * button pointing at a conversation the drawer refuses.
 *
 * The ai-agent lookup only returns null when it confirms no active session.
 * Opening a fresh draft requires this lookup to succeed.
 */
export function latestIncidentDialogQuery(insightId: string) {
  return queryOptions({
    queryKey: ['mingo-dialogs', 'insight', insightId],
    queryFn: async (): Promise<MingoDialogNode | null> => {
      const response = await apiClient.post<GraphQlResponse<{ dialogs: MingoDialogsConnection }>>('/chat/graphql', {
        query: mingoDialogsQuery({ pendingApproval: false }),
        variables: {
          filter: { agentTypes: ['ADMIN'], statuses: ACTIVE_DIALOG_STATUSES, insightId },
          first: 1,
        },
      });
      const envelope = response.data;
      if (!response.ok || !envelope?.data?.dialogs || envelope.errors?.length) {
        throw new Error('Could not check for an existing Mingo session');
      }
      return envelope.data.dialogs.edges[0]?.node ?? null;
    },
    staleTime: DIALOG_LOOKUP_STALE_MS,
  });
}

export function refreshIncidentDialog(queryClient: QueryClient, insightId: string): Promise<MingoDialogNode | null> {
  return queryClient.fetchQuery({ ...latestIncidentDialogQuery(insightId), staleTime: 0 });
}

export function useLatestIncidentDialog(insightId: string): MingoDialogNode | null | undefined {
  return useQuery(latestIncidentDialogQuery(insightId)).data;
}

/** Per incident: the chat, null for none, undefined while the lookup is pending. */
export type IncidentDialogLookup = Readonly<Record<string, MingoDialogNode | null | undefined>>;

const NO_LOOKUP: IncidentDialogLookup = {};

/**
 * The table's answers. The API filters by a single `insightId`, so this is one
 * request per row — but ONE query for the table, keyed on the id set, whose
 * function fans out through `fetchQuery` so each per-incident answer lands in
 * the cache entry the Summary reads. (Per-row `useQueries` was tried: a
 * fresh query list and combine per render churned the observer, and the rows
 * need a stable answer object.) `keepPreviousData` keeps the known rows
 * answered while a scrolled-in page adds ids. A failed lookup does not block the rest of the table.
 */
export function useLatestIncidentDialogs(insightIds: readonly string[]): IncidentDialogLookup {
  const queryClient = useQueryClient();
  const ids = [...new Set(insightIds)].sort();
  const query = useQuery({
    queryKey: ['mingo-dialogs', 'insights', ids],
    queryFn: async (): Promise<IncidentDialogLookup> => {
      const entries = await Promise.all(
        ids.map(async id => {
          const session = await queryClient.fetchQuery(latestIncidentDialogQuery(id)).catch(() => undefined);
          return [id, session] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
    enabled: ids.length > 0,
    staleTime: DIALOG_LOOKUP_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return query.data ?? NO_LOOKUP;
}
