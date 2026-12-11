import {
  appliedRulesOf,
  type ChatAppliedRule,
  MINGO_APPLIED_RULES_SELECTION,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { Instant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { type MemoryActor, type MemoryKind, memoryGraphql } from './memory-api';

/**
 * What the chat asks about memory beside the Memory page: the rules an answer followed, and the facts a forget approval
 * proposes. Raw POST to `/chat/graphql`, as the rest of Mingo (its schema is not in `schema.graphql`).
 */

/** The tool Mingo calls to forget saved facts; its approval input is `{ factIds }`. */
export const FORGET_MEMORY_TOOL = 'forgetConversationMemory';
/** The tool Mingo calls to keep a rule or a note; its approval input is `{ text, kind, scope }`. */
export const REMEMBER_MEMORY_TOOL = 'rememberConversationMemoryRule';

const CHAT_MEMORY_CUSTOMERS_QUERY = `
  query MingoChatMemoryCustomers($id: ID!) {
    dialog(id: $id) { mingoMemoryContext { organizationIds } }
  }
`;

export async function resolveManageMemoryHref(dialogId: string | null): Promise<string> {
  if (!dialogId) return routes.mingo.memory();
  try {
    const data = await memoryGraphql<{ dialog: { mingoMemoryContext: { organizationIds: string[] } | null } | null }>(
      CHAT_MEMORY_CUSTOMERS_QUERY,
      { id: dialogId },
    );
    const ids = data.dialog?.mingoMemoryContext?.organizationIds ?? [];
    const [only, ...rest] = ids;
    if (only && rest.length === 0) return routes.customers.details(only, { tab: 'memory' });
  } catch {
    return routes.mingo.memory();
  }
  return routes.mingo.memory();
}

export type ForgetCandidateStatus = 'READY' | 'STALE' | 'UNAVAILABLE';

export interface ForgetCandidate {
  factId: string;
  revisionId: string;
  /** Mingo proposed this one; the others are near matches the technician may add. */
  suggested: boolean | null;
  status: ForgetCandidateStatus;
  text: string | null;
  kind: MemoryKind | null;
  author: MemoryActor | null;
  recordedAt: Instant | null;
}

export interface ForgetCallPreview {
  toolExecutionRequestId: string;
  candidates: ForgetCandidate[];
}

const APPLIED_RULES_QUERY = `
  query MingoAppliedRules($id: ID!) {
    node(id: $id) { ... on Message { ${MINGO_APPLIED_RULES_SELECTION} } }
  }
`;

/** The saved rules a stored answer followed (its live stream names the message only). */
export async function fetchAppliedRules(messageId: string): Promise<ChatAppliedRule[]> {
  const data = await memoryGraphql<{ node: { appliedMingoRules?: unknown } | null }>(APPLIED_RULES_QUERY, {
    id: messageId,
  });
  return appliedRulesOf(data.node?.appliedMingoRules);
}

const FORGET_PREVIEW_QUERY = `
  query MingoForgetApprovalPreview($approvalRequestId: ID!) {
    forgetApprovalPreview(approvalRequestId: $approvalRequestId) {
      toolCalls {
        toolExecutionRequestId
        candidates {
          factId
          revisionId
          suggested
          status
          text
          kind
          recordedAt
          author { kind userId displayName }
        }
      }
    }
  }
`;

/** The facts each forget call of a pending approval proposes, and whether each can still be forgotten. */
export async function fetchForgetApprovalPreview(
  approvalRequestId: string,
  signal?: AbortSignal,
): Promise<ForgetCallPreview[]> {
  const data = await memoryGraphql<{ forgetApprovalPreview: { toolCalls: ForgetCallPreview[] } | null }>(
    FORGET_PREVIEW_QUERY,
    { approvalRequestId },
    signal,
  );
  return data.forgetApprovalPreview?.toolCalls ?? [];
}

export const memoryChatQueryKeys = {
  forgetPreview: (approvalRequestId: string) => ['mingo-memory', 'forget-preview', approvalRequestId] as const,
};
