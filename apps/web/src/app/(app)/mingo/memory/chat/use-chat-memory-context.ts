'use client';

import { notifyManager, replaceEqualDeep, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import type { MemoryScopeKind } from '../api/memory-api';
import { type ChatMemoryContext, fetchChatMemoryContext, memoryChatQueryKeys } from '../api/memory-chat-api';

function latestContext(previous: unknown, next: unknown): unknown {
  const current = previous as ChatMemoryContext | undefined;
  const updated = next as ChatMemoryContext | null;
  const stale = current && updated && current.version > updated.version;
  if (stale) return current;
  return replaceEqualDeep(previous, next);
}

export function useChatMemoryContext(dialogId: string) {
  return useQuery({
    queryKey: memoryChatQueryKeys.context(dialogId),
    queryFn: ({ signal }) => fetchChatMemoryContext(dialogId, signal),
    structuralSharing: latestContext,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
}

/** The layers whose rules reach every chat: the workspace's, and the reader's own. */
const REACHES_EVERY_CHAT: ReadonlySet<MemoryScopeKind> = new Set(['TENANT', 'PERSONAL']);

/** Whether a chat read so far holds a rule that reaches every chat; told when another chat's memory lands. */
export function useMemoryReachesEveryChat(): boolean {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    [queryClient],
  );
  const read = () =>
    queryClient
      .getQueriesData<ChatMemoryContext | null>({ queryKey: memoryChatQueryKeys.contexts })
      .some(([, context]) => context?.activeRules.some(({ entry }) => REACHES_EVERY_CHAT.has(entry.scope.kind)));
  return useSyncExternalStore(subscribe, read, () => false);
}
