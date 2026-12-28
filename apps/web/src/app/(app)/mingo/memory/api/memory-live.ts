import { getQueryClient } from '@/lib/query-client';
import { memoryQueryKeys } from './memory-api';

/** The ai-agent's chunk when a chat's memory changed: a fact kept, forgotten or edited, a rule left out of the chat. */
const MEMORY_CONTEXT_UPDATED = 'MINGO_MEMORY_CONTEXT_UPDATED';

/**
 * A chat chunk that says Mingo's memory changed refreshes every memory list on screen (the Memory page, a customer's
 * Memory tab), so a fact Mingo just kept or forgot shows without a reload.
 */
export function noteMingoMemoryChanged(raw: unknown): void {
  if (typeof raw !== 'object' || raw === null || !('type' in raw) || raw.type !== MEMORY_CONTEXT_UPDATED) return;
  void getQueryClient().invalidateQueries({ queryKey: memoryQueryKeys.all });
}
