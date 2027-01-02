# Mingo Created Entities Store Types

The Mingo Created Entities Store Types module coordinates list refreshes after Mingo successfully executes a server-side write tool. It combines a tool-to-entity mapping, a stream-chunk classifier, a small Zustand epoch store for Relay-backed lists, and targeted React Query or list-refresh invalidation for other lists.

Mingo operates outside the page mutation handlers. Without this coordination layer, a list that remains mounted while a chat tool creates, edits, assigns, or deletes an entity can continue displaying stale rows. The module refreshes only the affected list and only after a successful tool execution.

The implementation is in [`mingo-created-entities-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-created-entities-store.ts).

## Responsibilities

The module has four primary responsibilities:

- Classify successful executed-tool stream chunks with `createdEntityOf`.
- Map published Mingo write-tool names to the list entity they can change.
- Refresh React Query or list-refresh-backed lists with `refreshList`.
- Increment per-entity epochs for Relay lists and expose deferred epochs through `useMingoCreatedEpoch`.

Read tools and writes that do not alter a list row are intentionally ignored. The module is therefore a narrow invalidation boundary rather than a general chat-event or cache-management system.

## Module Position

The module belongs to the web application’s Mingo store layer and is consumed by the chat stream processing path and by list views that need to react to Mingo writes. Its direct runtime dependencies are React, Zustand, list-refresh utilities, the shared query client, monitoring query-key definitions, ticket message constants, and ticket query-key definitions.

```mermaid
flowchart LR
    ChatStream["Mingo Chat Stream"] --> ToolChunk["Executed Tool Chunk"]
    ToolChunk --> Classifier["createdEntityOf"]
    Classifier --> Refresh["refreshList"]
    Refresh --> RelayEpoch["Zustand Relay Epoch"]
    Refresh --> ReactQuery["React Query Invalidation"]
    Refresh --> ListRefresh["List Refresh Marker"]
    RelayEpoch --> RelayList["Relay List Fetch Key"]
    ReactQuery --> MonitoringLists["Monitoring Lists"]
    ReactQuery --> TicketLists["Ticket Lists and Board"]
    ListRefresh --> MdmLists["MDM Profile Lists"]
```

## Core Types

### Mingo Created Entity

`MingoCreatedEntity` is the closed set of list categories that can be changed by a successful Mingo write:

```typescript
type MingoCreatedEntity =
  | 'script'
  | 'scriptSchedule'
  | 'policy'
  | 'query'
  | 'ticket'
  | 'knowledgeBase'
  | 'mdmProfile';
```

The values describe list refresh targets, not database table names or individual records. Several tools can map to the same target. For example, assigning devices to a policy still refreshes the policy list because the row’s device count may have changed.

### Relay List Entity

`RelayListEntity` is an internal subset of `MingoCreatedEntity`:

```typescript
type RelayListEntity = Extract<
  MingoCreatedEntity,
  'script' | 'scriptSchedule' | 'knowledgeBase'
>;
```

Only scripts, script schedules, and knowledge-base items use the epoch and `fetchKey` mechanism in this module. Policies, scheduled queries, tickets, and MDM profiles use their respective invalidation systems.

### Tool Chunk

`ToolChunk` describes the small part of a streamed message needed to determine whether a write completed:

```typescript
interface ToolChunk {
  type?: string;
  toolFunction?: string;
  success?: boolean;
}
```

All fields are optional because stream chunks can be partial or represent non-tool messages. `ToolChunk` is an internal interface and is used by both `createdEntityOf` and `noteMingoToolExecuted`.

### Mingo Created Entities Store

`MingoCreatedEntitiesStore` defines the Zustand state and action:

```typescript
interface MingoCreatedEntitiesStore {
  epoch: Record<RelayListEntity, number>;
  bump: (entity: RelayListEntity) => void;
}
```

The initial epoch is zero for each Relay-backed list. Calling `bump` increments only the selected entity while preserving the other counters.

## Tool Classification

`WRITE_TOOL_ENTITY` is a read-only mapping from the tool name published by the AI agent to the list category affected by that tool. It includes current names and documented legacy aliases:

| Entity | Mapped Tool Families |
| --- | --- |
| `script` | Create, update, and delete script tools, including `createScript` and V2 names |
| `scriptSchedule` | Schedule creation, update, deletion, script assignment, and device assignment tools, including legacy aliases |
| `policy` | Policy creation, update, deletion, and device assignment tools |
| `query` | Scheduled-query creation, update, deletion, and device assignment tools |
| `ticket` | Ticket creation, update, assignment, unassignment, and closure-confirmation tools |
| `knowledgeBase` | Article and folder creation, update, move, rename, publication, archive, tagging, and deletion tools |
| `mdmProfile` | MDM profile creation, assignment, incident-rule updates, deletion, and retry tools |

The mapping deliberately excludes reads such as `get*`, `list*`, and `runLiveQuery`. It also excludes tag-only writes, ticket notes and replies, `assignItem` links, and `proposeTicketClosure`, because those operations do not change a row in one of the refreshed lists according to the module’s contract.

### Classification Rules

`createdEntityOf` returns an entity only when all of the following are true:

1. `chunk.type` equals `MESSAGE_TYPE.EXECUTED_TOOL`.
2. `chunk.success` is exactly `true`.
3. `chunk.toolFunction` is present.
4. The tool name is an own property of `WRITE_TOOL_ENTITY`.

Otherwise it returns `null`.

The own-property check is significant. A tool name such as `toString` or `constructor` must not resolve through the object prototype and accidentally be treated as an application write. Unknown tool names also return `null`, which makes the classifier forward-compatible with tools that do not affect these lists.

```typescript
export function createdEntityOf(chunk: ToolChunk): MingoCreatedEntity | null {
  if (
    chunk.type !== MESSAGE_TYPE.EXECUTED_TOOL ||
    chunk.success !== true ||
    !chunk.toolFunction
  ) {
    return null;
  }

  return Object.hasOwn(WRITE_TOOL_ENTITY, chunk.toolFunction)
    ? WRITE_TOOL_ENTITY[chunk.toolFunction]
    : null;
}
```

## Refresh Strategies

`refreshList` chooses the refresh mechanism based on the affected entity.

| Entity | Refresh Mechanism | Scope |
| --- | --- | --- |
| `script` | Increment the script Relay epoch | Script list using the corresponding `fetchKey` |
| `scriptSchedule` | Increment the script-schedule Relay epoch | Script-schedule list using the corresponding `fetchKey` |
| `knowledgeBase` | Increment the knowledge-base Relay epoch | Knowledge-base list, including folder rows |
| `mdmProfile` | Call `markListChanged('mdmProfiles')` | MDM profile list consumers |
| `policy` | Invalidate `policiesQueryKeys.lists()` | Policy list queries |
| `query` | Invalidate `queriesQueryKeys.lists()` | Monitoring query lists and a device’s Queries tab |
| `ticket` | Invalidate `dialogsQueryKeys.lists()` and `dialogsQueryKeys.boardColumns()` | Ticket table and board columns |

The policy, query, and ticket paths use the shared query client returned by `getQueryClient`. Ticket detail data and statistics are intentionally not invalidated. The query path likewise refreshes list views without treating an individual query page as changed.

## Relay Epoch Design

A mounted Relay query cannot be refetched from outside the component through the mechanism described by this module. Instead, a Relay-backed list reads its entity-specific counter as part of its `fetchKey`. When the counter changes, the list receives a new key and fetches again.

`useMingoCreatedEpoch` wraps the Zustand selector with React’s `useDeferredValue`. A new `fetchKey` can suspend while fresh data loads. Deferring the counter allows the existing rows to remain visible until the replacement data arrives instead of immediately showing a loading skeleton.

```mermaid
flowchart TD
    WriteSuccess["Successful Mingo Write"] --> Bump["Increment Entity Epoch"]
    Bump --> FetchKey["Relay List Reads New Fetch Key"]
    FetchKey --> Suspense["Fresh Query May Suspend"]
    Suspense --> Deferred["Deferred Epoch Keeps Existing Rows Visible"]
    Deferred --> FreshRows["Relay List Renders Fresh Rows"]
```

The epoch is per entity, so a script write does not force script schedules or knowledge-base lists to fetch. This keeps the invalidation scope narrow and avoids unnecessary network requests.

## End-To-End Processing Flow

`noteMingoToolExecuted` is the public stream-event entry point. It classifies the chunk and refreshes the corresponding list only when classification succeeds.

```mermaid
sequenceDiagram
    participant Stream as Mingo Stream
    participant Handler as noteMingoToolExecuted
    participant Classifier as createdEntityOf
    participant Refresh as refreshList
    participant Cache as List Refresh Mechanism
    Stream->>Handler: Emit tool chunk
    Handler->>Classifier: Inspect type, success, and toolFunction
    alt Successful mapped write
        Classifier-->>Handler: Return entity
        Handler->>Refresh: Refresh entity list
        Refresh->>Cache: Bump epoch or invalidate list queries
    else Read, failed, partial, or unknown chunk
        Classifier-->>Handler: Return null
        Handler-->>Stream: No list refresh
    end
```

This design makes failed writes observationally inert. A tool that reports `success: false` does not invalidate or refetch a list, preventing a failed operation from being represented as a successful local update.

## Public API

### `createdEntityOf`

`createdEntityOf(chunk: ToolChunk): MingoCreatedEntity | null` classifies a stream chunk. Use it when a caller needs to inspect the affected list category without performing the refresh itself.

### `noteMingoToolExecuted`

`noteMingoToolExecuted(chunk: ToolChunk): void` is the orchestration function. It performs classification and invokes the appropriate refresh strategy. Call it once for each relevant streamed tool chunk after the tool result is available.

### `useMingoCreatedEntitiesStore`

`useMingoCreatedEntitiesStore` is the Zustand store hook. Its state contains the three Relay epochs and its `bump` action. The module also accesses the store imperatively through `getState()` when a refresh is initiated outside a React render.

### `useMingoCreatedEpoch`

`useMingoCreatedEpoch(entity: RelayListEntity): number` returns a deferred epoch for a Relay-backed list. A list should use the returned value as part of its fetch-key input rather than subscribing to unrelated entity counters.

## State And Invariants

The implementation maintains the following invariants:

- Epoch keys are limited to `script`, `scriptSchedule`, and `knowledgeBase`.
- Each successful mapped write causes exactly one target-list refresh when noted once.
- Unmapped tools, reads, failed tools, and non-tool chunks cause no refresh.
- Refreshing one entity does not increment another entity’s epoch.
- React Query invalidation targets list keys rather than every query under the feature.
- Ticket list and board-column invalidation are separate because the two views use different query-key branches.
- The knowledge-base target includes folder operations because folders are rows in the knowledge-base list.

## Operational Considerations

### Ordering And Deduplication

The store does not deduplicate tool chunks. Callers should pass each completed tool execution to `noteMingoToolExecuted` once. Replaying the same successful chunk increments an epoch or repeats invalidation, which is safe but may cause an unnecessary fetch.

### Unknown Tools

Unknown tool names are ignored. Adding a new Mingo write tool requires updating `WRITE_TOOL_ENTITY` only if that tool changes one of the list rows represented by `MingoCreatedEntity`.

### New List Backends

When a new entity uses Relay, add it to `RelayListEntity`, initialize its epoch, and ensure the list consumes `useMingoCreatedEpoch`. When it uses React Query or another refresh mechanism, add an explicit branch in `refreshList` and keep the invalidation scoped to the affected list queries.

### Rendering Behavior

The module does not own loading states, error states, or row reconciliation. Relay and React Query consumers remain responsible for fetching and rendering refreshed data. The module only supplies the invalidation signal.

## Example Integration

A Relay list can incorporate the deferred epoch into its fetch key:

```typescript
function ScriptList() {
  const createdEpoch = useMingoCreatedEpoch('script');
  const fetchKey = `scripts-${createdEpoch}`;

  return <ScriptRelayView fetchKey={fetchKey} />;
}
```

A stream handler can notify the module after receiving a tool result:

```typescript
function handleToolChunk(chunk: ToolChunk) {
  noteMingoToolExecuted(chunk);
}
```

These examples show the integration contract. The module does not prescribe how the surrounding chat stream is parsed or how a list performs its actual fetch.

## Testing Guidance

Tests for this module should cover the classification boundary and each refresh branch:

- Return `null` for a non-executed message type.
- Return `null` when `success` is absent or false.
- Return `null` when `toolFunction` is absent.
- Return `null` for an unknown tool name.
- Return `null` for inherited property names such as `toString`.
- Map legacy and current tool names to the same entity.
- Increment only the selected Relay epoch for script, script-schedule, and knowledge-base writes.
- Mark MDM profile lists as changed.
- Invalidate policy and scheduled-query list keys.
- Invalidate both ticket list and board-column keys for ticket writes.
- Verify that ignored operations do not call any refresh mechanism.
- Verify that `useMingoCreatedEpoch` exposes the selected entity’s counter.

## Summary

Mingo Created Entities Store Types is a focused bridge between streamed AI tool results and on-screen list freshness. It recognizes only successful, known write tools, maps them to a small set of list entities, and selects the least invasive refresh strategy available for each list backend. Relay lists use deferred per-entity epochs, while React Query and list-refresh-backed lists use targeted invalidation. This keeps Mingo-driven changes visible without broadly resetting unrelated application state.
