import {
  appliedRulesOf,
  type ChatAppliedRule,
  MINGO_APPLIED_RULES_SELECTION,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { Instant } from '@/lib/graphql-scalars';
import { rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import {
  ACTOR_FIELDS,
  SCOPE_FIELDS,
  type MemoryActor,
  type MemoryOrganization,
  type MemoryKind,
  type MemoryScope,
  type MemoryScopeInput,
  MemoryWriteError,
  memoryGraphql,
  memoryQueryKeys,
  memoryScopeInput,
} from './memory-api';

/**
 * What the chat asks about memory beside the Memory page: the rules an answer followed, and the facts a forget approval
 * proposes. Raw POST to `/chat/graphql`, as the rest of Mingo (its schema is not in `schema.graphql`).
 */

/** The tool Mingo calls to forget saved facts; its approval input is `{ entryIds }`. */
export const FORGET_MEMORY_TOOL = 'forgetConversationMemory';
/** The tool Mingo calls to keep a rule or a note; its approval input is `{ text, kind, scope }`. */
export const REMEMBER_MEMORY_TOOL = 'rememberConversationMemoryRule';

interface ChatMemoryRule {
  entry: { id: string; text: string; scope: MemoryScope };
  tokenEstimate: number;
}

export interface SessionMemoryEntry {
  id: string;
  currentRevision: { id: string };
  kind: MemoryKind;
  text: string;
}

export interface ChatMemoryContext {
  version: number;
  activeRules: ChatMemoryRule[];
  excludedRules: ChatMemoryRule[];
  sessionEntries: SessionMemoryEntry[];
  organizations: MemoryOrganization[];
  totalEstimatedTokens: number;
  maxTokens: number;
}

const CHAT_RULE_FIELDS = `entry { id text scope { ${SCOPE_FIELDS} } } tokenEstimate`;
const CHAT_MEMORY_FIELDS = `
  version
  activeRules { ${CHAT_RULE_FIELDS} }
  excludedRules { ${CHAT_RULE_FIELDS} }
  sessionEntries { id currentRevision { id } kind text }
  organizations { id name }
  totalEstimatedTokens
  maxTokens
`;

const CHAT_MEMORY_QUERY = `
  query MingoChatMemory($id: ID!) {
    dialog(id: $id) { mingoMemoryContext { ${CHAT_MEMORY_FIELDS} } }
  }
`;

const CHAT_MEMORY_CUSTOMERS_QUERY = `
  query MingoChatMemoryCustomers($id: ID!) {
    dialog(id: $id) { mingoMemoryContext { organizations { id } } }
  }
`;

type ChatMemoryDialog<T> = { dialog: { mingoMemoryContext: T | null } | null };

export async function fetchChatMemoryContext(id: string, signal?: AbortSignal): Promise<ChatMemoryContext | null> {
  const data = await memoryGraphql<ChatMemoryDialog<ChatMemoryContext>>(CHAT_MEMORY_QUERY, { id }, signal);
  return data.dialog?.mingoMemoryContext ?? null;
}

export async function resolveManageMemoryHref(dialogId: string | null): Promise<string> {
  if (!dialogId) return routes.mingo.memory();
  try {
    const data = await memoryGraphql<ChatMemoryDialog<{ organizations: Pick<MemoryOrganization, 'id'>[] }>>(
      CHAT_MEMORY_CUSTOMERS_QUERY,
      { id: dialogId },
    );
    const ids = data.dialog?.mingoMemoryContext?.organizations.map(organization => organization.id) ?? [];
    const [only, ...rest] = [...new Set(ids.map(id => rawIdOfType('Organization', id)))];
    if (only && rest.length === 0) return routes.customers.details(only, { tab: 'memory' });
  } catch {
    return routes.mingo.memory();
  }
  return routes.mingo.memory();
}

const SET_CHAT_RULE_EXCLUDED = `
  mutation SetMingoChatRuleExcluded($input: SetMingoChatRuleExcludedInput!) {
    setMingoChatRuleExcluded(input: $input) {
      context { ${CHAT_MEMORY_FIELDS} }
      userErrors { code message }
    }
  }
`;

const KEEP_SESSION_ENTRY = `
  mutation KeepMingoSessionMemoryEntry($input: KeepMingoSessionMemoryEntryInput!) {
    keepMingoSessionMemoryEntry(input: $input) { entry { id } userErrors { code message } }
  }
`;

interface ChatMemoryWrite {
  userErrors: { code: string | null; message: string }[];
}

function checkWrite(payload: ChatMemoryWrite) {
  const [first] = payload.userErrors;
  if (first) throw new MemoryWriteError(first.message, first.code);
}

export async function setChatRuleExcluded(input: { dialogId: string; entryId: string; excluded: boolean }) {
  const data = await memoryGraphql<{
    setMingoChatRuleExcluded: ChatMemoryWrite & { context: ChatMemoryContext | null };
  }>(SET_CHAT_RULE_EXCLUDED, { input });
  const result = data.setMingoChatRuleExcluded;
  checkWrite(result);
  return result.context;
}

export async function keepSessionMemoryEntry({
  scope,
  ...entry
}: {
  dialogId: string;
  entryId: string;
  expectedRevisionId: string;
  requestId: string;
  kind: MemoryKind;
  scope: MemoryScopeInput;
}): Promise<void> {
  const data = await memoryGraphql<{
    keepMingoSessionMemoryEntry: ChatMemoryWrite & { entry: { id: string } | null };
  }>(KEEP_SESSION_ENTRY, { input: { ...entry, scope: memoryScopeInput(scope) } });
  checkWrite(data.keepMingoSessionMemoryEntry);
  if (!data.keepMingoSessionMemoryEntry.entry) throw new Error('Memory entry was not kept.');
}

export type ForgetCandidateStatus = 'READY' | 'STALE' | 'UNAVAILABLE';

export interface ForgetCandidate {
  entry: { id: string } | null;
  revision: { id: string; text: string; kind: MemoryKind; actor: MemoryActor; recordedAt: Instant } | null;
  suggested: boolean;
  status: ForgetCandidateStatus;
  reason: string | null;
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
          entry { id }
          revision { id text kind recordedAt actor { ${ACTOR_FIELDS} } }
          suggested
          status
          reason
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
  context: (dialogId: string) => [...memoryQueryKeys.all, 'chat-context', dialogId] as const,
  forgetPreview: (approvalRequestId: string) => ['mingo-memory', 'forget-preview', approvalRequestId] as const,
};
