import type { CursorPagerVariables } from '@flamingo-stack/openframe-frontend-core/hooks';
import { forwardPage } from '@/app/hooks/forward-page';
import { apiClient } from '@/lib/api-client';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { API_ENDPOINTS } from '../../../tickets/constants';
import { extractGraphQlData, type GraphQlResponse } from '../../../tickets/utils/graphql';
import type {
  MemoryEntriesPage,
  MemoryEntry,
  MemoryFilter,
  MemoryHistoryPage,
  MemoryKind,
  MemoryPageInfo,
  MemoryRevision,
  MemoryScopeInput,
  MemoryTarget,
} from './memory-types';
import { MemoryWriteError } from './memory-write-error';

/**
 * Mingo Memory over the ai-agent's `/chat/graphql` (raw POST by design: its schema is not in `schema.graphql`). The
 * contract is `mingo-memory-management.graphqls` in openframe-saas-tenant (CU-17tkuw674bu). The backend serves it only
 * while `ai-mingo-conversation-memory-management` is on; off, the list answers an empty page and every write a
 * `userError`.
 */

export type {
  MemoryAction,
  MemoryActor,
  MemoryActorKind,
  MemoryChange,
  MemoryEntriesPage,
  MemoryEntry,
  MemoryFilter,
  MemoryHistoryPage,
  MemoryKind,
  MemoryOrganization,
  MemoryPageInfo,
  MemoryRevision,
  MemoryScope,
  MemoryScopeInput,
  MemoryScopeKind,
  MemorySource,
  MemoryStatus,
  MemoryTarget,
} from './memory-types';

export const SCOPE_FIELDS = `kind organizations { id name }`;
export const ACTOR_FIELDS = `kind user { id firstName lastName }`;
const MEMORY_ENTRY_TYPE = 'MingoMemoryEntry';

const ENTRY_FIELDS = `
  id
  currentRevision { id }
  kind
  status
  text
  scope { ${SCOPE_FIELDS} }
  targets { type id }
  author { ${ACTOR_FIELDS} }
  source { dialog { id title } quote recordedAt contributor { ${ACTOR_FIELDS} } }
  candidate { suggestedText }
  tokenEstimate
  createdAt
  updatedAt
  expiresAt
  lastRecalledAt
  allowedActions
`;

const MEMORY_ENTRIES_QUERY = `
  query MingoMemoryEntries($filter: MingoMemoryFilterInput!, $first: Int, $after: String) {
    mingoMemoryEntries(filter: $filter, first: $first, after: $after) {
      filteredCount
      edges { node { ${ENTRY_FIELDS} } }
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    }
  }
`;

const MEMORY_ENTRY_QUERY = `
  query MingoMemoryEntryForActions($id: ID!) {
    node(id: $id) { ... on MingoMemoryEntry { ${ENTRY_FIELDS} } }
  }
`;

const MEMORY_HISTORY_QUERY = `
  query MingoMemoryHistory($id: ID!, $first: Int, $after: String) {
    node(id: $id) {
      ... on MingoMemoryEntry {
        history(first: $first, after: $after) {
          edges {
            node {
              id kind change text
              scope { ${SCOPE_FIELDS} }
              actor { ${ACTOR_FIELDS} }
              recordedAt validFrom validTo
            }
          }
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        }
      }
    }
  }
`;

const WRITE_PAYLOAD = `entry { ${ENTRY_FIELDS} } userErrors { code message field }`;

const CREATE_RULE_MUTATION = `
  mutation CreateMingoMemoryRule($input: CreateMingoMemoryRuleInput!) {
    createMingoMemoryRule(input: $input) { ${WRITE_PAYLOAD} }
  }
`;

const UPDATE_ENTRY_MUTATION = `
  mutation UpdateMingoMemoryEntry($input: UpdateMingoMemoryEntryInput!) {
    updateMingoMemoryEntry(input: $input) { ${WRITE_PAYLOAD} }
  }
`;

const PROMOTE_NOTE_MUTATION = `
  mutation PromoteMingoMemoryNote($input: PromoteMingoMemoryNoteInput!) {
    promoteMingoMemoryNote(input: $input) { ${WRITE_PAYLOAD} }
  }
`;

const FORGET_ENTRY_MUTATION = `
  mutation ForgetMingoMemoryEntry($input: ForgetMingoMemoryEntryInput!) {
    forgetMingoMemoryEntry(input: $input) { ${WRITE_PAYLOAD} }
  }
`;

const RESTORE_ENTRY_MUTATION = `
  mutation RestoreMingoMemoryEntry($input: RestoreMingoMemoryEntryInput!) {
    restoreMingoMemoryEntry(input: $input) { ${WRITE_PAYLOAD} }
  }
`;

const DELETE_ENTRY_MUTATION = `
  mutation DeleteMingoMemoryEntry($input: DeleteMingoMemoryEntryInput!) {
    deleteMingoMemoryEntry(input: $input) { deletedEntryId userErrors { code message } }
  }
`;

interface WritePayloadGql {
  entry: MemoryEntry | null;
  deletedEntryId?: string | null;
  userErrors: { code: string | null; message: string; field?: string[] | null }[];
}

/** One memory operation over `/chat/graphql`: the shared envelope check, the shared error with its code. */
export async function memoryGraphql<T>(query: string, variables: Record<string, unknown>, signal?: AbortSignal) {
  const response = await apiClient.post<GraphQlResponse<T>>(API_ENDPOINTS.GRAPHQL, { query, variables }, { signal });
  return extractGraphQlData(response);
}

async function write(
  mutation: string,
  field: string,
  input: Record<string, unknown>,
  fallback: string,
): Promise<WritePayloadGql> {
  const data = await memoryGraphql<Record<string, WritePayloadGql>>(mutation, { input });
  const payload = data[field];
  if (!payload) throw new Error(fallback);
  const [first] = payload.userErrors;
  if (first) {
    const message = payload.userErrors.map(e => e.message).join(', ');
    throw new MemoryWriteError(
      message,
      first.code ?? null,
      payload.userErrors.flatMap(e => e.field ?? []),
    );
  }
  return payload;
}

/** The filter as the API takes it: empty selections left out, so "all" is the absence of a filter. */
export function filterInput(filter: MemoryFilter): Record<string, unknown> {
  return {
    ...(filter.kinds?.length ? { kinds: filter.kinds } : {}),
    ...(filter.statuses?.length ? { statuses: filter.statuses } : {}),
    ...(typeof filter.isCandidate === 'boolean' ? { isCandidate: filter.isCandidate } : {}),
    ...(filter.scope ? { scopes: [filter.scope] } : {}),
    ...(filter.organizationId ? { organizationId: filter.organizationId } : {}),
    ...(filter.search?.trim() ? { search: filter.search.trim() } : {}),
  };
}

export async function fetchMemoryEntries(
  filter: MemoryFilter,
  page: CursorPagerVariables,
  pageSize: number,
  signal?: AbortSignal,
): Promise<MemoryEntriesPage> {
  const data = await memoryGraphql<{
    mingoMemoryEntries: { edges: { node: MemoryEntry }[]; pageInfo: MemoryPageInfo; filteredCount: number };
  }>(MEMORY_ENTRIES_QUERY, { filter: filterInput(filter), ...forwardPage(page, pageSize) }, signal);
  const { edges, pageInfo, filteredCount } = data.mingoMemoryEntries;
  return { entries: edges.map(edge => edge.node), pageInfo, filteredCount };
}

export async function fetchMemoryEntry(id: string, signal?: AbortSignal): Promise<MemoryEntry | null> {
  const { node } = await memoryGraphql<{ node: MemoryEntry | null }>(
    MEMORY_ENTRY_QUERY,
    { id: ensureGlobalIdForType(MEMORY_ENTRY_TYPE, id) },
    signal,
  );
  if (!node?.id) return null;
  return rawMemoryEntryId(node.id) === rawMemoryEntryId(id) ? node : null;
}

export function rawMemoryEntryId(id: string): string {
  return rawIdOfType(MEMORY_ENTRY_TYPE, id);
}

/** Every revision of an entry, newest first; `null` when the entry is gone or not the viewer's to read. */
export async function fetchMemoryHistory(
  id: string,
  after: string | null,
  signal?: AbortSignal,
): Promise<MemoryHistoryPage | null> {
  const data = await memoryGraphql<{
    node: { history?: { edges: { node: MemoryRevision }[]; pageInfo: MemoryPageInfo } } | null;
  }>(MEMORY_HISTORY_QUERY, { id: ensureGlobalIdForType(MEMORY_ENTRY_TYPE, id), first: 20, after }, signal);
  const history = data.node?.history ?? null;
  return history && { revisions: history.edges.map(({ node }) => node), pageInfo: history.pageInfo };
}

export interface MemoryContentInput {
  text: string;
  scope: MemoryScopeInput;
  targets: MemoryTarget[];
}

export function memoryScopeInput({ kind, organizationIds }: MemoryScopeInput) {
  return { kind, ...(kind === 'CUSTOMER' ? { organizationIds: organizationIds ?? [] } : {}) };
}

function contentInput({ text, scope, targets }: MemoryContentInput) {
  return { text, scope: memoryScopeInput(scope), targets: targets.map(({ type, id }) => ({ type, id })) };
}

export async function createMemoryRule(content: MemoryContentInput, requestId: string): Promise<MemoryEntry | null> {
  const payload = await write(
    CREATE_RULE_MUTATION,
    'createMingoMemoryRule',
    { content: contentInput(content), requestId },
    'Failed to add the rule',
  );
  return payload.entry;
}

export interface MemoryVersion {
  entryId: string;
  expectedRevisionId: string;
}

type EditableMemoryVersion = MemoryVersion & { dialogId?: string };

function editableMemoryVersionInput({ dialogId, ...version }: EditableMemoryVersion) {
  return dialogId ? { ...version, dialogId: ensureGlobalIdForType('Dialog', dialogId) } : version;
}

export async function updateMemoryEntry(
  version: EditableMemoryVersion,
  { kind, ...content }: MemoryContentInput & { kind?: MemoryKind },
) {
  const payload = await write(
    UPDATE_ENTRY_MUTATION,
    'updateMingoMemoryEntry',
    { ...editableMemoryVersionInput(version), content: contentInput(content), ...(kind && { kind }) },
    'Failed to save the change',
  );
  return payload.entry;
}

export async function promoteMemoryNote(version: MemoryVersion, content: MemoryContentInput) {
  const payload = await write(
    PROMOTE_NOTE_MUTATION,
    'promoteMingoMemoryNote',
    { ...version, content: contentInput(content) },
    'Failed to make it a rule',
  );
  return payload.entry;
}

export async function forgetMemoryEntry(version: EditableMemoryVersion) {
  return (
    await write(
      FORGET_ENTRY_MUTATION,
      'forgetMingoMemoryEntry',
      editableMemoryVersionInput(version),
      'Failed to forget',
    )
  ).entry;
}

export async function restoreMemoryEntry(version: MemoryVersion) {
  return (await write(RESTORE_ENTRY_MUTATION, 'restoreMingoMemoryEntry', { ...version }, 'Failed to restore')).entry;
}

export async function deleteMemoryEntry(version: MemoryVersion) {
  return (
    (await write(DELETE_ENTRY_MUTATION, 'deleteMingoMemoryEntry', { ...version }, 'Failed to delete')).deletedEntryId ??
    null
  );
}

export const memoryQueryKeys = {
  all: ['mingo-memory'] as const,
  lists: () => [...memoryQueryKeys.all, 'list'] as const,
  list: (filter: MemoryFilter) => [...memoryQueryKeys.lists(), filter] as const,
  entry: (id: string) => [...memoryQueryKeys.all, 'entry', id] as const,
  history: (id: string) => [...memoryQueryKeys.all, 'history', id] as const,
  loadedRules: (organizationId: string | null) => [...memoryQueryKeys.all, 'loaded-rules', organizationId] as const,
};
