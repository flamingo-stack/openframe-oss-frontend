import type { Instant } from '@/lib/graphql-scalars';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import {
  ACTOR_FIELDS,
  SCOPE_FIELDS,
  type MemoryActor,
  type MemoryOrganization,
  type MemoryKind,
  type MemoryScope,
  type MemoryScopeInput,
  memoryGraphql,
  memoryQueryKeys,
  memoryScopeInput,
} from './memory-api';
import { MemoryWriteError } from './memory-write-error';

/**
 * What the chat asks about memory beside the Memory page: the rules an answer followed, and the facts a forget approval
 * proposes. Raw POST to `/chat/graphql`, as the rest of Mingo (its schema is not in `schema.graphql`).
 */

/** The tool Mingo calls to forget saved facts; its approval input is `{ entryIds }`. */
export const FORGET_MEMORY_TOOL = 'forgetConversationMemory';
/** The tool Mingo calls to keep a rule or a note. A Rule approval includes its checked preview ID. */
export const REMEMBER_MEMORY_TOOL = 'rememberConversationMemoryRule';
export const MEMORY_REMEMBER_PREVIEW_STALE = 'MEMORY_REMEMBER_PREVIEW_STALE';

export function isStaleRememberPreview(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === MEMORY_REMEMBER_PREVIEW_STALE;
}

/** The tool Mingo calls to find past topics in memory (`searchConversationMemoryTopics` before it was renamed). */
export const SEARCH_MEMORY_TOOLS = ['searchChatMemory', 'searchConversationMemoryTopics'] as const;
/** The tool Mingo calls to read the facts of a topic it found. */
export const READ_MEMORY_FACTS_TOOL = 'readConversationMemoryFacts';

export interface ChatMemoryRule {
  entry: { id: string; text: string; scope: MemoryScope; author: MemoryActor; updatedAt: Instant };
  tokenEstimate: number;
}

/** The entry a Keep saved from a session entry: where "Saved to Memory" leads. */
export interface KeptMemoryEntry {
  id: string;
  kind: MemoryKind;
}

export interface SessionMemoryEntry {
  id: string;
  currentRevision: { id: string };
  kind: MemoryKind;
  text: string;
  createdAt: Instant;
  /** The viewer's latest readable copy kept from this revision; null until it is kept. */
  savedCopy: KeptMemoryEntry | null;
}

export interface ChatMemoryContext {
  version: number;
  activeRules: ChatMemoryRule[];
  excludedRules: ChatMemoryRule[];
  sessionEntries: SessionMemoryEntry[];
  excludedSessionNoteIds: string[];
  organizations: MemoryOrganization[];
  totalEstimatedTokens: number;
  maxTokens: number;
}

const CHAT_RULE_FIELDS = `entry { id text scope { ${SCOPE_FIELDS} } author { ${ACTOR_FIELDS} } updatedAt } tokenEstimate`;
const CHAT_MEMORY_FIELDS = `
  version
  activeRules { ${CHAT_RULE_FIELDS} }
  excludedRules { ${CHAT_RULE_FIELDS} }
  sessionEntries { id currentRevision { id } kind text createdAt savedCopy { id kind } }
  excludedSessionNoteIds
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

const SET_CHAT_SESSION_NOTE_EXCLUDED = `
  mutation SetMingoChatSessionNoteExcluded($input: SetMingoChatSessionNoteExcludedInput!) {
    setMingoChatSessionNoteExcluded(input: $input) {
      context { ${CHAT_MEMORY_FIELDS} }
      userErrors { code message }
    }
  }
`;

const KEEP_SESSION_ENTRY = `
  mutation KeepMingoSessionMemoryEntry($input: KeepMingoSessionMemoryEntryInput!) {
    keepMingoSessionMemoryEntry(input: $input) { entry { id kind } userErrors { code message } }
  }
`;

interface ChatMemoryWrite {
  userErrors: { code: string | null; message: string }[];
}

function checkWrite(payload: ChatMemoryWrite) {
  const [first] = payload.userErrors;
  if (first) throw new MemoryWriteError(first.message, first.code);
}

export async function setChatRuleExcluded({
  dialogId,
  ...input
}: {
  dialogId: string;
  entryId: string;
  excluded: boolean;
}) {
  const data = await memoryGraphql<{
    setMingoChatRuleExcluded: ChatMemoryWrite & { context: ChatMemoryContext | null };
  }>(SET_CHAT_RULE_EXCLUDED, { input: { ...input, dialogId: ensureGlobalIdForType('Dialog', dialogId) } });
  const result = data.setMingoChatRuleExcluded;
  checkWrite(result);
  return result.context;
}

export async function setChatSessionNoteExcluded({
  dialogId,
  entryId,
  excluded,
}: {
  dialogId: string;
  entryId: string;
  excluded: boolean;
}): Promise<ChatMemoryContext> {
  const { setMingoChatSessionNoteExcluded: result } = await memoryGraphql<{
    setMingoChatSessionNoteExcluded: ChatMemoryWrite & { context: ChatMemoryContext | null };
  }>(SET_CHAT_SESSION_NOTE_EXCLUDED, {
    input: { dialogId: ensureGlobalIdForType('Dialog', dialogId), entryId, excluded },
  });
  checkWrite(result);
  if (!result.context) throw new Error('Chat memory was not updated.');
  return result.context;
}

export async function keepSessionMemoryEntry({
  scope,
  dialogId,
  ...entry
}: {
  dialogId: string;
  entryId: string;
  expectedRevisionId: string;
  requestId: string;
  kind: MemoryKind;
  scope: MemoryScopeInput;
}): Promise<KeptMemoryEntry> {
  const data = await memoryGraphql<{
    keepMingoSessionMemoryEntry: ChatMemoryWrite & { entry: KeptMemoryEntry | null };
  }>(KEEP_SESSION_ENTRY, {
    input: { ...entry, dialogId: ensureGlobalIdForType('Dialog', dialogId), scope: memoryScopeInput(scope) },
  });
  checkWrite(data.keepMingoSessionMemoryEntry);
  const kept = data.keepMingoSessionMemoryEntry.entry;
  if (!kept) throw new Error('Memory entry was not kept.');
  return kept;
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

export interface RememberApprovalDraft {
  text: string;
  kind: MemoryKind;
  scope: MemoryScopeInput;
}

export type RememberConflictStatus =
  'CLEAR' | 'CONFLICT' | 'REPLACEMENT' | 'BLOCKED' | 'LIMIT_EXCEEDED' | 'UNAVAILABLE';

export interface RememberRuleConflict {
  text: string;
  scope: MemoryScope;
  effectiveRule: 'PROPOSED' | 'EXISTING' | 'UNDETERMINED';
}

export interface RememberApprovalPreview {
  previousText: string | null;
  ruleCount: number;
  estimatedTokens: number;
  maxTokens: number;
  conflictStatus: RememberConflictStatus | null;
  conflicts: RememberRuleConflict[];
  previewId: string | null;
  checkedRuleCount: number | null;
  checkedRuleCounts: { personal: number; customer: number; workspace: number; session: number } | null;
}

const REMEMBER_PREVIEW_QUERY = `
  query MingoRememberApprovalPreview(
    $approvalRequestId: ID!
    $toolExecutionRequestId: String!
    $draft: RememberApprovalDraftInput
  ) {
    rememberApprovalPreview(
      approvalRequestId: $approvalRequestId
      toolExecutionRequestId: $toolExecutionRequestId
      draft: $draft
    ) {
      previousText
      ruleCount
      estimatedTokens
      maxTokens
      conflictStatus
      conflicts { text scope { ${SCOPE_FIELDS} } effectiveRule }
      previewId
      checkedRuleCount
      checkedRuleCounts { personal customer workspace session }
    }
  }
`;

/** Null once the approval is answered, or for a viewer who may not see the rule it replaces. */
export async function fetchRememberApprovalPreview(
  approvalRequestId: string,
  toolExecutionRequestId: string,
  draft?: RememberApprovalDraft,
  signal?: AbortSignal,
): Promise<RememberApprovalPreview | null> {
  const data = await memoryGraphql<{ rememberApprovalPreview: RememberApprovalPreview | null }>(
    REMEMBER_PREVIEW_QUERY,
    { approvalRequestId, toolExecutionRequestId, draft },
    signal,
  );
  return data.rememberApprovalPreview ?? null;
}

const rememberPreviewForCall = (approvalRequestId: string, toolExecutionRequestId: string) =>
  [...memoryQueryKeys.all, 'remember-preview', approvalRequestId, toolExecutionRequestId] as const;

const chatContexts = [...memoryQueryKeys.all, 'chat-context'] as const;

export const memoryChatQueryKeys = {
  rememberPreviewForCall,
  rememberPreview: (approvalRequestId: string, toolExecutionRequestId: string, draft?: RememberApprovalDraft) =>
    [...rememberPreviewForCall(approvalRequestId, toolExecutionRequestId), draft] as const,
  contexts: chatContexts,
  context: (dialogId: string) => [...chatContexts, dialogId] as const,
  forgetPreview: (approvalRequestId: string) => [...memoryQueryKeys.all, 'forget-preview', approvalRequestId] as const,
};
