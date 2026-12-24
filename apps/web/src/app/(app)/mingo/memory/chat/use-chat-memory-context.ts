'use client';

import { replaceEqualDeep, useQuery } from '@tanstack/react-query';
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
