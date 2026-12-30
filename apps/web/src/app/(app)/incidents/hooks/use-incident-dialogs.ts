'use client';

import type { MingoDialogNode } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { keepPreviousData, type QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMingoAccess } from '@/app/hooks/use-mingo-access';
import { retryUnlessRefused } from '@/lib/access';
import { apiClient } from '@/lib/api-client';
import { extractGraphQlData, type GraphQlResponse } from '../../tickets/utils/graphql';

/** One freshness policy for one answer, whichever query asks. */
const DIALOG_LOOKUP_STALE_MS = 30 * 1000;

export type IncidentDialogSession = Pick<MingoDialogNode, 'dialogId'>;

const ACTIVE_INCIDENT_DIALOG_QUERY = `
  query ActiveIncidentDialog($incidentId: ID!) {
    activeIncidentDialog(incidentId: $incidentId) {
      dialogId
    }
  }
`;

export function latestIncidentDialogQuery(insightId: string) {
  return queryOptions({
    queryKey: ['mingo-dialogs', 'insight', insightId],
    queryFn: async (): Promise<IncidentDialogSession | null> => {
      const response = await apiClient.post<GraphQlResponse<{ activeIncidentDialog: IncidentDialogSession | null }>>(
        '/chat/graphql',
        { query: ACTIVE_INCIDENT_DIALOG_QUERY, variables: { incidentId: insightId } },
      );
      const { activeIncidentDialog } = extractGraphQlData(response);
      // Only `null` says "no chat yet": an answer without the field is a failed check.
      if (activeIncidentDialog === undefined) throw new Error('Could not check for an existing Mingo session');
      return activeIncidentDialog;
    },
    staleTime: DIALOG_LOOKUP_STALE_MS,
  });
}

export function refreshIncidentDialog(
  queryClient: QueryClient,
  insightId: string,
): Promise<IncidentDialogSession | null> {
  return queryClient.fetchQuery({ ...latestIncidentDialogQuery(insightId), staleTime: 0 });
}

/** Not asked for a person without Mingo (`useMingoAccess`): the chat backend refuses them. */
export function useLatestIncidentDialog(insightId: string) {
  const enabled = useMingoAccess() === 'shown';
  // One retry: the default three hold the action on its skeleton for ~7s before it can offer Retry.
  return useQuery({ ...latestIncidentDialogQuery(insightId), enabled, retry: retryUnlessRefused(1) });
}

/** Per incident: the chat, null for none, undefined while the lookup is pending. */
export type IncidentDialogLookup = Readonly<Record<string, IncidentDialogSession | null | undefined>>;

const NO_LOOKUP: IncidentDialogLookup = {};

/**
 * The table's answers. The API looks up a single incident, so this is one
 * request per row — but ONE query for the table, keyed on the id set, whose
 * function fans out through `fetchQuery` so each per-incident answer lands in
 * the cache entry the Summary reads. (Per-row `useQueries` was tried: a
 * fresh query list and combine per render churned the observer, and the rows
 * need a stable answer object.) `keepPreviousData` keeps the known rows
 * answered while a scrolled-in page adds ids. A failed lookup does not block the rest of the table.
 * Not asked for a person without Mingo, as {@link useLatestIncidentDialog}.
 */
export function useLatestIncidentDialogs(insightIds: readonly string[]): IncidentDialogLookup {
  const queryClient = useQueryClient();
  const access = useMingoAccess();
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
    enabled: ids.length > 0 && access === 'shown',
    staleTime: DIALOG_LOOKUP_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return query.data ?? NO_LOOKUP;
}
