# Mingo Model Draft Store Types

The Mingo Model Draft Store Types module coordinates the model selected for a new Mingo chat before that chat has a persisted dialog record. It combines a small Zustand store with React Query cache priming so the chat engine can consume the selected model at dialog creation time and the first model read can replace the temporary value with authoritative data.

The module is implemented in [`mingo-model-draft-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/models/mingo-model-draft-store.ts).

## Module Responsibilities

The Mingo Model Draft Store Types module has four closely related responsibilities:

- Hold the pending `DialogModel` selection for a new chat composer.
- Expose a Zustand hook for reading and replacing that selection.
- Seed the dialog-model query cache when a dialog is created.
- Consume the pending selection only when the model being adopted is still the current selection.

The store is deliberately separate from chat state. A new dialog is created by the chat engine's history backend, which reads the pending model at creation time. The store therefore represents a short-lived handoff between model-selection UI and dialog creation, rather than the durable model state of an existing conversation.

## Architectural Position

The module sits at the boundary between model-selection state, dialog creation, and model-query state. Its only local domain type is `MingoModelDraftState`; the model value itself is the `DialogModel` contract supplied by the neighboring dialog-model API module.

```mermaid
flowchart LR
    ModelPicker["Model Selection UI"] -->|"setDraft(model)"| DraftStore["Mingo Model Draft Store"]
    DraftStore -->|"read current draft"| ChatEngine["Chat Engine History Backend"]
    ChatEngine -->|"create dialog"| Dialog["New Mingo Dialog"]
    Dialog -->|"adoptDraftModel(dialogId, draft)"| Cache["React Query Dialog Model Cache"]
    Cache -->|"first model read"| ModelApi["Dialog Model API"]
    ModelApi -->|"authoritative model"| Cache
    Cache -->|"invalidate query"| DraftStore
```

The diagram shows two distinct channels:

1. **Creation handoff:** the chat engine reads the draft when it creates a new dialog.
2. **Read-model synchronization:** `adoptDraftModel` temporarily exposes the selected model through the dialog-model query, then invalidates that query so the first read can reconcile it with the backend.

## Core State Contract

`MingoModelDraftState` contains two members:

| Member | Type | Purpose |
| --- | --- | --- |
| `draft` | `DialogModel \| null` | The model selected for a chat that does not yet have a dialog. `null` means no pending model is stored. |
| `setDraft` | `(draft: DialogModel \| null) => void` | Replaces the pending model, or clears it by receiving `null`. |

The exported Zustand hook is `useMingoModelDraftStore`. It is created with an initial state of `{ draft: null }`, so a fresh application session has no pending model until the model-selection flow writes one.

### State Ownership

The draft is not a source of truth for an existing dialog. It is a creation-time value with a narrow lifecycle:

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Drafted: "setDraft(model)"
    Drafted --> Drafted: "setDraft(otherModel)"
    Drafted --> Adopted: "adoptDraftModel(dialogId, draft)"
    Drafted --> Empty: "setDraft(null)"
    Adopted --> Empty: "clearDraftModelIfCurrent(draft)"
    Empty --> [*]
```

`Adopted` is a conceptual transition rather than a persisted store state. The implementation clears the draft after cache adoption when the identity check succeeds, so the steady-state result is `Empty`.

## Model Adoption Flow

`adoptDraftModel` makes a newly selected model immediately visible for the newly created dialog while allowing the normal query path to refresh it.

```mermaid
sequenceDiagram
    participant Picker as "Model Selection UI"
    participant Store as "Zustand Draft Store"
    participant Engine as "Chat Engine"
    participant Query as "React Query Client"
    participant Backend as "Dialog Model Backend"

    Picker->>Store: "setDraft(selectedModel)"
    Engine->>Store: "read pending draft"
    Engine->>Engine: "create dialog"
    Engine->>Query: "adoptDraftModel(dialogId, selectedModel)"
    Query->>Query: "set cached model and effective model"
    Query->>Query: "set modelTokenBudget to null"
    Query-->>Store: "clearDraftModelIfCurrent(selectedModel)"
    Store-->>Store: "clear matching draft"
    Query->>Backend: "invalidate dialog-model query"
    Backend-->>Query: "return authoritative dialog model on next read"
```

The cache entry written by `adoptDraftModel` has the following shape:

| Field | Value | Meaning |
| --- | --- | --- |
| `model` | `draft` | The model selected during creation. |
| `effectiveModel` | `draft` | The effective model is initially the same selected model. |
| `modelTokenBudget` | `null` | Token-budget information is not supplied by the draft adoption step. |

The cache write is optimistic and scoped to the query key returned by `dialogModelQueryKey(dialogId)`. It does not mutate a server record. The subsequent `invalidateQueries` call marks the query for a normal refresh, allowing backend state to become authoritative.

## Functions

### `useMingoModelDraftStore`

`useMingoModelDraftStore` is the Zustand hook and store accessor. Components can subscribe to `draft` for reactive updates or call `setDraft` to replace the selection.

The store is also accessed imperatively by `clearDraftModelIfCurrent` through `useMingoModelDraftStore.getState()`. This is important because model adoption can occur in service or history-backend code without requiring a React component render.

### `adoptDraftModel`

Signature:

```typescript
export function adoptDraftModel(dialogId: string, draft: DialogModel): void
```

Processing steps:

1. Obtain the shared React Query client with `getQueryClient()`.
2. Write an immediately available dialog-model result under `dialogModelQueryKey(dialogId)`.
3. Invalidate the same query key so the normal data source can refresh it.
4. Call `clearDraftModelIfCurrent(draft)` to consume the selection if it has not changed.

The function returns `void`. Query invalidation is intentionally started without awaiting it, so adoption and draft cleanup remain synchronous from the caller's perspective.

### `clearDraftModelIfCurrent`

Signature:

```typescript
export function clearDraftModelIfCurrent(draft: DialogModel): void
```

This function reads the current store state and clears it only if the current draft is the exact same object as the supplied `draft`:

```typescript
if (currentDraft === draft) setDraft(null);
```

The strict identity check prevents an older dialog-creation operation from clearing a newer model selection. For example, if a user changes the model while an earlier dialog is completing creation, the earlier adoption call cannot remove the newer draft unless both operations refer to the same object instance.

## Concurrency And Stale-Operation Protection

The identity check provides a lightweight stale-operation guard:

```mermaid
flowchart TD
    Start["Pending draft A"] --> CreateA["Dialog creation starts with A"]
    CreateA --> Replace["User selects draft B"]
    Replace --> Current["Store now contains B"]
    CreateA --> AdoptA["Adopt A after creation"]
    AdoptA --> CheckA{"Current draft is A?"}
    CheckA -->|"No"| KeepB["Keep draft B"]
    CheckA -->|"Yes"| Clear["Clear the draft"]
```

This protects the store from a common race: an asynchronous dialog-creation path finishes after the user has already made another selection. The cache for the dialog being created can still be populated with model A, but the current pending selection B remains intact.

The guard depends on object identity, not a field-by-field comparison. Callers should therefore pass the same `DialogModel` object instance through the selection, creation, and adoption path when they expect the draft to be consumed.

## Query Cache And Invalidation Semantics

The module uses two React Query operations against the same key:

- `setQueryData(dialogModelQueryKey(dialogId), data)` provides an immediate cache result.
- `invalidateQueries({ queryKey: dialogModelQueryKey(dialogId) })` schedules the query for revalidation through the existing dialog-model data path.

This ordering matters. Consumers can render the selected model immediately after dialog creation instead of waiting for a network response, while invalidation prevents the optimistic value from becoming a permanent substitute for server state.

The module does not fetch data directly, define the dialog-model query key, or interpret the backend response. Those concerns remain with the shared query client and the dialog-model API contract.

## Integration Boundaries

| Boundary | Contract | Interaction |
| --- | --- | --- |
| Model selection | `DialogModel` | A selected model is stored as the pending draft. |
| Chat engine history backend | `useMingoModelDraftStore.getState()` | The backend reads the draft at dialog-creation time. |
| React Query | `getQueryClient()` | The selected model is written into and invalidated from the dialog-model cache. |
| Dialog model API | `dialogModelQueryKey(dialogId)` and `DialogModel` | The module uses the API module's key and model type without duplicating their definitions. |

The module tree also places this module next to model-selection and dialog-model API type modules. Those neighboring modules define the broader selection and dialog contracts; this module focuses specifically on the transient draft handoff and its cache adoption behavior.

## Typical Usage Pattern

A model-selection flow should treat the store as a pending choice, not as permanent conversation state:

```typescript
const setDraft = useMingoModelDraftStore(state => state.setDraft);

setDraft(selectedModel);
```

After the chat engine has created a dialog, the creation path adopts the same model for that dialog:

```typescript
adoptDraftModel(dialogId, selectedModel);
```

To abandon a pending selection—for example, when a composer is reset—the selection flow can clear it explicitly:

```typescript
setDraft(null);
```

These examples describe the public behavior exposed by the module. The module does not prescribe how the model picker renders options, how dialogs are created, or how model data is fetched.

## Invariants And Operational Considerations

- **Empty by default:** the store starts with `draft: null`.
- **One pending selection:** setting a new draft replaces the previous value rather than maintaining a queue.
- **Creation-only scope:** the draft represents a model for a dialog that does not exist yet.
- **Immediate visibility:** adoption writes `model` and `effectiveModel` to the new dialog's cache before revalidation.
- **Eventual authority:** query invalidation delegates final model state to the dialog-model backend path.
- **Race resistance:** cleanup occurs only when the current draft is the same object instance as the adopted draft.
- **No token-budget inference:** adoption explicitly stores `modelTokenBudget: null`.
- **Imperative cleanup support:** draft consumption does not require a React component to be mounted.

## Testing Guidance

Tests for this module should focus on observable state transitions and cache interactions:

1. Verify that the store initializes with a `null` draft.
2. Verify that `setDraft(model)` stores the supplied model and that `setDraft(null)` clears it.
3. Verify that `adoptDraftModel` writes the expected cache object under the dialog-specific query key.
4. Verify that adoption invalidates the same query key.
5. Verify that adoption clears the draft when the supplied model is the current draft.
6. Verify that adoption does not clear a newer draft when the supplied model is a different object instance.
7. Verify that `modelTokenBudget` remains `null` in the optimistic cache entry.

Tests should isolate the shared query client and Zustand store between cases so cache data and pending selections cannot leak between scenarios.

## Failure Modes And Troubleshooting

### The New Dialog Shows No Selected Model

Check that the creation path calls `adoptDraftModel` with the newly created dialog ID and the same `DialogModel` selected by the composer. Also verify that the query key used by the dialog reader is produced by the same `dialogModelQueryKey` function.

### A Newer Selection Disappears

Inspect whether an older adoption operation is passing the newer model object or whether the selection is being mutated in place. Cleanup is intentionally conditional, but callers must preserve the object identity expected by `clearDraftModelIfCurrent`.

### The Cache Value Looks Correct But Later Changes

This is expected when the backend returns a different authoritative model. `adoptDraftModel` is an immediate cache seed followed by query invalidation, not a permanent override of server state.

### The Token Budget Is Missing

The adoption path sets `modelTokenBudget` to `null` by design. The refreshed dialog-model query is responsible for supplying any backend-derived budget information.

## Summary

The Mingo Model Draft Store Types module is a small synchronization layer for the new-chat model-selection lifecycle. Zustand holds the transient selection, the chat engine consumes it during dialog creation, and React Query exposes the selected model immediately while revalidating against the dialog-model backend. Its identity-based cleanup prevents stale asynchronous creation work from erasing a newer user choice without turning the transient draft into durable chat state.
