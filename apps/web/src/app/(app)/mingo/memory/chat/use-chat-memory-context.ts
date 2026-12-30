'use client';

import { replaceEqualDeep, useQuery, useQueryClient } from '@tanstack/react-query';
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

/** Whether a chat read before holds a rule that reaches every chat (the workspace's, or the reader's own). */
export function useMemoryReachesEveryChat(): boolean {
  const queryClient = useQueryClient();
  return queryClient
    .getQueriesData<ChatMemoryContext | null>({ queryKey: memoryChatQueryKeys.contexts })
    .some(([, context]) =>
      context?.activeRules.some(({ entry }) => entry.scope.kind === 'TENANT' || entry.scope.kind === 'PERSONAL'),
    );
}
