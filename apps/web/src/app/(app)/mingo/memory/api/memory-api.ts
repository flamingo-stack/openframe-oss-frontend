import type { CursorPagerVariables } from '@flamingo-stack/openframe-frontend-core/hooks';
import { forwardPage } from '@/app/hooks/forward-page';
import { apiClient } from '@/lib/api-client';
import type { Instant } from '@/lib/graphql-scalars';
import { API_ENDPOINTS } from '../../../tickets/constants';
import { extractGraphQlData, type GraphQlResponse } from '../../../tickets/utils/graphql';

/**
 * Mingo Memory over the ai-agent's `/chat/graphql` (raw POST by design: its schema is not in `schema.graphql`). The
 * contract is `mingo-memory-management.graphqls` in openframe-saas-tenant (CU-17tkuw674bu). The backend serves it only
 * while `ai-mingo-conversation-memory-management` is on; off, the list answers an empty page and every write a
 * `userError`.
 */

export type MemoryKind = 'RULE' | 'NOTE';
export type MemoryScopeKind = 'PERSONAL' | 'CUSTOMER' | 'TENANT' | 'SESSION';
export type MemoryStatus = 'ACTIVE' | 'FORGOTTEN' | 'EXPIRED';
export type MemoryAction = 'EDIT' | 'PROMOTE' | 'FORGET' | 'RESTORE' | 'DELETE';
export type MemoryChange = 'CREATED' | 'UPDATED' | 'MOVED' | 'PROMOTED' | 'FORGOTTEN' | 'RESTORED';
export type MemoryActorKind = 'TECHNICIAN' | 'ANALYZER';

/** The error code a write answers when the entry changed since it was read (another tab, a colleague, Mingo). */
export const MEMORY_REVISION_CONFLICT = 'MEMORY_REVISION_CONFLICT';

export interface MemoryOrganization {
  id: string;
  name: string;
}

export interface MemoryScope {
  kind: MemoryScopeKind;
  organizations: MemoryOrganization[];
}

export interface MemoryActor {
  kind: MemoryActorKind;
  user: { id: string; firstName: string | null; lastName: string | null } | null;
}

export interface MemorySource {
  dialog: { id: string; title: string | null } | null;
  quote: string | null;
  contributor: MemoryActor | null;
  recordedAt: Instant;
}

export interface MemoryTarget {
  type: string;
  id: string;
}

export interface MemoryEntry {
  id: string;
  currentRevision: { id: string };
  kind: MemoryKind;
  status: MemoryStatus;
  text: string;
  scope: MemoryScope;
  targets: MemoryTarget[];
  author: MemoryActor;
  source: MemorySource | null;
  /** The analyzer's "this note reads like a rule", with the wording it suggests. */
  candidate: { suggestedText: string } | null;
  tokenEstimate: number | null;
  createdAt: Instant;
  updatedAt: Instant;
  expiresAt: Instant | null;
  lastRecalledAt: Instant | null;
  allowedActions: MemoryAction[];
}

export interface MemoryRevision {
  id: string;
  kind: MemoryKind;
  change: MemoryChange;
  text: string;
  scope: MemoryScope;
  actor: MemoryActor;
  recordedAt: Instant;
  validFrom: Instant;
  validTo: Instant | null;
}

export interface MemoryFilter {
  kinds?: MemoryKind[];
  statuses?: MemoryStatus[];
  isCandidate?: boolean;
  scope?: MemoryScopeKind | null;
  organizationId?: string | null;
  search?: string | null;
}

export interface MemoryScopeInput {
  kind: MemoryScopeKind;
  organizationIds?: string[];
}

export interface MemoryPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

export interface MemoryEntriesPage {
  entries: MemoryEntry[];
  pageInfo: MemoryPageInfo;
  filteredCount: number;
}

export interface MemoryHistoryPage {
  revisions: MemoryRevision[];
  pageInfo: MemoryPageInfo;
}

/** A write the server refused: its message for the toast, its code for what the dialog does next. */
export class MemoryWriteError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
    this.name = 'MemoryWriteError';
  }

  get isConflict(): boolean {
    return this.code === MEMORY_REVISION_CONFLICT;
  }
}

export const SCOPE_FIELDS = `kind organizations { id name }`;
export const ACTOR_FIELDS = `kind user { id firstName lastName }`;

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

const WRITE_PAYLOAD = `entry { ${ENTRY_FIELDS} } userErrors { code message }`;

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
  userErrors: { code: string | null; message: string }[];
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
  if (first) throw new MemoryWriteError(payload.userErrors.map(e => e.message).join(', '), first.code ?? null);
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

/** Every revision of an entry, newest first; `null` when the entry is gone or not the viewer's to read. */
export async function fetchMemoryHistory(
  id: string,
  after: string | null,
  signal?: AbortSignal,
): Promise<MemoryHistoryPage | null> {
  const data = await memoryGraphql<{
    node: { history?: { edges: { node: MemoryRevision }[]; pageInfo: MemoryPageInfo } } | null;
  }>(MEMORY_HISTORY_QUERY, { id, first: 20, after }, signal);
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

export async function updateMemoryEntry(version: MemoryVersion, content: MemoryContentInput) {
  const payload = await write(
    UPDATE_ENTRY_MUTATION,
    'updateMingoMemoryEntry',
    { ...version, content: contentInput(content) },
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

export async function forgetMemoryEntry(version: MemoryVersion) {
  return (await write(FORGET_ENTRY_MUTATION, 'forgetMingoMemoryEntry', { ...version }, 'Failed to forget')).entry;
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
  history: (id: string) => [...memoryQueryKeys.all, 'history', id] as const,
  loadedRules: (organizationId: string | null) => [...memoryQueryKeys.all, 'loaded-rules', organizationId] as const,
};
