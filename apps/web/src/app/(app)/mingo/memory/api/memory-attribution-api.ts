import {
  MINGO_APPLIED_RULES_SELECTION,
  MINGO_APPLIED_SESSION_NOTES_SELECTION,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { memoryGraphql } from './memory-api';

const APPLIED_RULES_QUERY = `
  query MingoAppliedRules($id: ID!) {
    node(id: $id) {
      ... on Message { id lastChunkStreamSeq ${MINGO_APPLIED_RULES_SELECTION} ${MINGO_APPLIED_SESSION_NOTES_SELECTION} }
    }
  }
`;

export interface MessageMemoryAttribution {
  lastChunkStreamSeq: number | null;
  appliedMingoRules: unknown[];
  appliedMingoSessionNotes: unknown[];
}

/** Reads the viewer's memory snapshots. A missing message is null, an unrelated result is undefined. */
export async function fetchMessageMemoryAttribution(
  messageId: string,
  signal: AbortSignal,
): Promise<MessageMemoryAttribution | null | undefined> {
  const { node } = await memoryGraphql<{ node: (MessageMemoryAttribution & { id: string }) | null }>(
    APPLIED_RULES_QUERY,
    { id: ensureGlobalIdForType('Message', messageId) },
    signal,
  );
  if (node == null) return node;
  const isSameMessage = rawIdOfType('Message', node.id) === rawIdOfType('Message', messageId);
  return isSameMessage && Array.isArray(node.appliedMingoRules) ? node : undefined;
}
