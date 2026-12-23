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

interface AppliedRulesMessage {
  id: string;
  lastChunkStreamSeq: number | null;
  appliedMingoRules: unknown[];
  appliedMingoSessionNotes: unknown[];
}

/** Reads the viewer's memory snapshots and the content sequence of the answer they belong to. */
export async function fetchMessageAppliedRules(
  messageId: string,
  signal: AbortSignal,
): Promise<AppliedRulesMessage | null> {
  const { node } = await memoryGraphql<{ node: AppliedRulesMessage | null }>(
    APPLIED_RULES_QUERY,
    { id: ensureGlobalIdForType('Message', messageId) },
    signal,
  );
  if (!node) return null;
  const isSameMessage = rawIdOfType('Message', node.id) === rawIdOfType('Message', messageId);
  return isSameMessage && Array.isArray(node.appliedMingoRules) ? node : null;
}
