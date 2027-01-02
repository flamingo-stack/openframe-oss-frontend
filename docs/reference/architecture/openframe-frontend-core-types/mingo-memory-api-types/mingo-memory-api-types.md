# Mingo Memory Api Types

The Mingo Memory Api Types module defines the frontend contract and GraphQL transport for Mingo conversation memory. It combines TypeScript request and response types with the queries, mutations, identifier normalization, pagination, filtering, and write-error handling required to manage memory entries from the web application.

The module is implemented in [`memory-api.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-api.ts). Its GraphQL schema is intentionally issued as raw text over the AI agent chat GraphQL endpoint because the schema is not included in the repository's generated `schema.graphql` file.

## Purpose And Scope

Mingo Memory Api Types provides a single API boundary for:

- Listing memory entries with filters and cursor pagination.
- Fetching one memory entry by identifier.
- Reading the revision history of an entry.
- Creating a memory rule.
- Updating an existing entry with optimistic revision checks.
- Promoting a memory note into a rule.
- Forgetting, restoring, and permanently deleting entries.
- Converting frontend memory inputs into GraphQL-compatible payloads.
- Normalizing Relay-style global identifiers and raw identifiers.
- Converting GraphQL user errors into a typed `MemoryWriteError`.
- Supplying stable query keys for list, entry, history, and loaded-rule caches.

The module is an API adapter rather than a UI component. It does not render memory, own application state, or decide when a query should be refreshed. Consumers such as memory hooks and Mingo UI components can use its functions as a typed transport layer.

## Architectural Position

Mingo Memory Api Types sits between Mingo features in the web application and the AI agent GraphQL service. It uses shared application infrastructure for HTTP requests, GraphQL envelope extraction, Relay identifier conversion, and cursor pagination.

```mermaid
flowchart LR
    MingoFeatures["Mingo Features"] --> MemoryApi["Mingo Memory Api Types"]
    MemoryApi --> ApiClient["Shared API Client"]
    MemoryApi --> GraphQlExtractor["GraphQL Response Extractor"]
    MemoryApi --> RelayIds["Relay ID Utilities"]
    MemoryApi --> CursorPaging["Cursor Pagination Helper"]
    ApiClient --> ChatGraphql["AI Agent /chat/graphql"]
    ChatGraphql --> MemoryContract["Mingo Memory GraphQL Contract"]
```

The backend feature flag `ai-mingo-conversation-memory-management` controls availability. When the feature is disabled, the documented behavior is an empty list for reads and a GraphQL `userError` for writes. The frontend adapter preserves those service-level outcomes and exposes write failures through `MemoryWriteError`.

## Core Data Model

The API revolves around a memory entry and its revisions. An entry represents the current state, while a revision records a historical version and its validity interval.

```mermaid
classDiagram
    class MemoryEntry {
        +string id
        +MemoryRevisionRef currentRevision
        +MemoryKind kind
        +MemoryStatus status
        +string text
        +MemoryScope scope
        +MemoryTarget[] targets
        +MemoryActor author
        +MemorySource source
        +Candidate candidate
        +number tokenEstimate
        +Instant createdAt
        +Instant updatedAt
        +Instant expiresAt
        +Instant lastRecalledAt
        +MemoryAction[] allowedActions
    }
    class MemoryRevision {
        +string id
        +MemoryKind kind
        +MemoryChange change
        +string text
        +MemoryScope scope
        +MemoryActor actor
        +Instant recordedAt
        +Instant validFrom
        +Instant validTo
    }
    class MemoryScopeInput {
        +MemoryScopeKind kind
        +string[] organizationIds
    }
    class MemoryTarget {
        +string type
        +string id
    }
    class MemoryActor {
        +MemoryActorKind kind
        +User user
    }
    MemoryEntry --> MemoryRevision : current revision reference
    MemoryEntry --> MemoryScope : visibility scope
    MemoryEntry --> MemoryTarget : applies to
    MemoryEntry --> MemoryActor : authored by
    MemoryRevision --> MemoryActor : changed by
```

### Memory Entry

`MemoryEntry` is the primary read model. It includes:

- `id`: The entry identifier, which may be a Relay global ID.
- `currentRevision.id`: The revision required for optimistic writes.
- `kind` and `status`: The entry's semantic type and lifecycle state.
- `text`: The current memory content.
- `scope`: The visibility or applicability boundary.
- `targets`: Typed records to which the memory applies.
- `author`: The actor associated with the entry.
- `source`: Optional dialog and quote provenance.
- `candidate`: Optional analyzer output indicating that a note resembles a rule.
- `tokenEstimate`: Optional estimated token cost.
- Timestamps for creation, update, expiry, and last recall.
- `allowedActions`: Actions currently permitted by the service.

### Memory Content Input

`MemoryContentInput` is the common write content shape:

```typescript
interface MemoryContentInput {
  text: string;
  scope: MemoryScopeInput;
  targets: MemoryTarget[];
}
```

`memoryScopeInput` serializes the scope. It always includes `kind`. For a `CUSTOMER` scope, it also includes `organizationIds`, defaulting to an empty array when the caller omits it. Other scope kinds do not receive that field.

Targets are deliberately generic records with a `type` and `id`. The adapter maps only those two fields into GraphQL, leaving target semantics to the backend contract.

### Memory Actors And Revisions

A `MemoryActor` contains an actor kind and an optional user projection with identifier and optional first and last names. A `MemoryRevision` records the change kind, text, scope, actor, recording time, and validity interval. `validTo` is nullable because the current revision may still be active.

## GraphQL Operations

All operations are sent through `memoryGraphql`. The helper posts a query and variables object to `API_ENDPOINTS.GRAPHQL` using `apiClient`, then delegates envelope and GraphQL error handling to `extractGraphQlData`.

```mermaid
flowchart TD
    Start["Memory API Function"] --> Build["Build Query Or Mutation"]
    Build --> Post["POST /chat/graphql"]
    Post --> Extract["Extract GraphQL Data"]
    Extract --> ReadResult["Return Typed Read Result"]
    Extract --> WritePayload["Inspect Write Payload"]
    WritePayload --> HasErrors{{"Has user errors?"}}
    HasErrors -->|"No"| WriteResult["Return Entry Or Deleted ID"]
    HasErrors -->|"Yes"| TypedError["Throw MemoryWriteError"]
```

### Listing Entries

`fetchMemoryEntries(filter, page, pageSize, signal)` executes `MingoMemoryEntries`.

- The filter is converted by `filterInput`.
- Cursor variables are created with `forwardPage(page, pageSize)`.
- Each GraphQL edge is flattened to an entry.
- `filteredCount` and `pageInfo` are returned unchanged.
- An optional `AbortSignal` is passed to the HTTP client.

The returned shape is a `MemoryEntriesPage` containing entries, page information, and the filtered count.

`filterInput` omits empty or absent selections. This means an empty filter represents “all” rather than an explicit empty filter. It includes:

- `kinds` only when the array is non-empty.
- `statuses` only when the array is non-empty.
- `isCandidate` when it is explicitly `true` or `false`.
- `scopes` as a single-element array when a scope is selected.
- `organizationId` when supplied.
- A trimmed `search` value when the trimmed string is non-empty.

### Fetching An Entry

`fetchMemoryEntry(id, signal)` executes `MingoMemoryEntryForActions` through the GraphQL `node` field. The supplied ID is converted to a global `MingoMemoryEntry` ID before the request. The response is accepted only when the returned node has an ID and its raw ID matches the requested raw ID. Otherwise, the function returns `null`.

`rawMemoryEntryId` removes the Relay type wrapper using `rawIdOfType`. This allows callers to work with either a raw or global identifier without accidentally treating a different node type as the requested memory entry.

### Fetching Revision History

`fetchMemoryHistory(id, after, signal)` executes `MingoMemoryHistory` with a fixed page size of 20. It returns revisions in the order supplied by the service, documented as newest first, together with cursor page information.

The function returns `null` when the node is absent or does not expose history. That result covers both a missing entry and an entry the viewer is not permitted to read, as represented by the service response.

### Creating A Rule

`createMemoryRule(content, requestId)` executes `CreateMingoMemoryRule`. It sends:

- `content`, normalized through `contentInput`.
- `requestId`, allowing the backend to associate or deduplicate the request.

The function returns the created `MemoryEntry` or `null` when the payload contains no entry.

### Updating An Entry

`updateMemoryEntry(version, content)` executes `UpdateMingoMemoryEntry`. The version identifies the entry and expected revision:

```typescript
interface MemoryVersion {
  entryId: string;
  expectedRevisionId: string;
}
```

The content can optionally provide a new `kind`. The update payload includes `kind` only when it is truthy. An optional `dialogId` is accepted internally for editable versions and is converted to a global `Dialog` ID before transmission. This supports edits originating from a dialog while keeping the public version contract compact.

### Promoting A Note

`promoteMemoryNote(version, content)` executes `PromoteMingoMemoryNote`. It uses the expected entry and revision identifiers and sends normalized content. The resulting entry is returned, or `null` if the service returns no entry.

### Forgetting, Restoring, And Deleting

The lifecycle operations use the following mutations:

| Function | GraphQL Mutation | Result |
| --- | --- | --- |
| `forgetMemoryEntry` | `forgetMingoMemoryEntry` | Updated entry or `null` |
| `restoreMemoryEntry` | `restoreMingoMemoryEntry` | Updated entry or `null` |
| `deleteMemoryEntry` | `deleteMingoMemoryEntry` | Deleted entry ID or `null` |

Forget accepts the internal editable version shape, so it may include a dialog ID. Restore and delete use the base `MemoryVersion`. All operations include `entryId` and `expectedRevisionId`, ensuring that the backend can reject stale writes.

## Write Error Handling

Mutation responses use a common payload containing an optional entry and a list of user errors:

```typescript
interface WritePayloadGql {
  entry: MemoryEntry | null;
  deletedEntryId?: string | null;
  userErrors: {
    code: string | null;
    message: string;
    field?: string[] | null;
  }[];
}
```

The private `write` helper performs three checks:

1. It looks up the expected mutation field in the GraphQL data.
2. It throws a generic fallback error if that payload is absent.
3. It converts the first error code, all messages, and all field paths into `MemoryWriteError` when `userErrors` is non-empty.

Multiple user-error messages are joined with `, `. Field paths are flattened into one readonly array. The resulting error retains a nullable backend code and exposes `isConflict`, which is true when the code represents a memory revision conflict. Consumers should use `isConflict` to distinguish stale optimistic writes from validation or authorization failures.

## Identifier Handling

The adapter uses Relay-style IDs at the GraphQL boundary:

- `ensureGlobalIdForType('MingoMemoryEntry', id)` is used for entry and history queries.
- `ensureGlobalIdForType('Dialog', dialogId)` is used for dialog-aware edits and forget operations.
- `rawIdOfType('MingoMemoryEntry', id)` is used to compare IDs independently of their global-ID encoding.

This makes the public functions tolerant of raw IDs while ensuring that GraphQL receives type-qualified IDs.

## Query Key Contract

`memoryQueryKeys` provides stable keys for a query cache:

```typescript
const memoryQueryKeys = {
  all: ['mingo-memory'],
  lists: () => ['mingo-memory', 'list'],
  list: (filter) => ['mingo-memory', 'list', filter],
  entry: (id) => ['mingo-memory', 'entry', id],
  history: (id) => ['mingo-memory', 'history', id],
  loadedRules: (organizationId) => ['mingo-memory', 'loaded-rules', organizationId],
};
```

The key hierarchy supports targeted invalidation:

- Invalidating `all` affects every memory query.
- Invalidating `lists()` affects every filtered list.
- Invalidating one `list(filter)` affects one filter combination.
- `entry(id)` and `history(id)` isolate detail and revision queries.
- `loadedRules(organizationId)` separates organization-specific loaded-rule data, including the `null` organization case.

The module defines keys for loaded rules even though the loaded-rules request itself belongs to another API module. This keeps related memory cache namespaces consistent.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Feature as Mingo Feature
    participant Api as Memory API
    participant Client as API Client
    participant Service as Chat GraphQL
    Feature->>Api: Call typed memory function
    Api->>Api: Normalize filters, IDs, and content
    Api->>Client: Post query and variables
    Client->>Service: POST /chat/graphql
    Service-->>Client: GraphQL envelope
    Client-->>Api: HTTP response
    Api->>Api: Extract data and inspect payload
    Api-->>Feature: Typed result or MemoryWriteError
```

## Feature Availability And Failure Semantics

The memory management backend is feature-gated. The adapter does not perform a separate feature check. Instead, it relies on the GraphQL contract's behavior:

- Reads can return an empty page while memory management is disabled.
- Writes can return `userError` entries while memory management is disabled.
- Missing mutation payloads produce operation-specific fallback errors such as “Failed to add the rule” or “Failed to save the change”.
- Backend-declared write errors become `MemoryWriteError` instances with their code and fields preserved.
- Revision conflicts are detectable through `MemoryWriteError.isConflict`.
- Request cancellation is supported by read functions that accept an `AbortSignal`; mutation functions do not currently expose a signal parameter.

## Consumer Guidance

When adding a consumer around this module:

1. Use `filterInput` indirectly through `fetchMemoryEntries` rather than assembling GraphQL filter objects yourself.
2. Preserve `currentRevision.id` as `expectedRevisionId` when editing, forgetting, restoring, or deleting.
3. Treat a `null` entry as a valid service result for create, update, promotion, forget, and restore operations.
4. Handle `MemoryWriteError.isConflict` separately so the UI can refresh the entry before retrying.
5. Use `rawMemoryEntryId` only for comparisons or display-independent cache decisions. Send IDs through the API functions rather than constructing GraphQL IDs manually.
6. Pass an `AbortSignal` to list, entry, and history reads when a component or request lifecycle can be cancelled.
7. Invalidate the relevant `memoryQueryKeys` after successful mutations so list, detail, history, and loaded-rule views do not diverge.

## Operational Invariants

The following invariants are important when changing this module:

- Every memory GraphQL operation goes through `memoryGraphql`, preserving shared envelope handling.
- Every write goes through `write`, preserving consistent missing-payload and `userErrors` behavior.
- Every editable write uses the expected revision ID to protect against lost updates.
- Customer scopes always serialize an `organizationIds` array.
- Empty filter selections are omitted rather than sent as empty arrays.
- Entry IDs are type-normalized at the GraphQL boundary.
- The GraphQL field selection must remain aligned with the backend memory-management contract because the query strings are handwritten.

## Source And Related Contracts

The primary implementation is [`memory-api.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-api.ts). The implementation imports the memory domain types from the adjacent `memory-types` module and the typed write error from `memory-write-error`. Their definitions are part of the same Mingo memory API area and are re-exported or consumed by this module where needed.

The runtime GraphQL contract is maintained by the AI agent service. This repository intentionally does not generate that schema into `schema.graphql`, so changes to query fields, mutation inputs, payload fields, or feature-gate behavior must be coordinated with the service contract before deployment.
