# Mingo Model Selection Types

The Mingo Model Selection Types module defines the state contracts used by the Mingo chat model picker and implements the selection behavior that applies those contracts. It coordinates feature-flag state, the tenant's supported models, the active dialog's persisted model, a new-chat draft, model availability, pricing presentation, and chat lifecycle locks.

The module is implemented in [`use-mingo-model-selection.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/models/use-mingo-model-selection.tsx). Although the module is classified as a types module, its two exported interfaces describe the hook's input and output while the same file supplies the stateful selection hook that produces the output.

## Purpose and Scope

The module gives the Mingo composer one consistent model-selection surface. It answers four questions:

- Which model should answer the current chat?
- Which model should a new chat use before it has a dialog identifier?
- Can the user change the model at this moment?
- Which provider and model choices should the model menu display?

It supports both unsaved and persisted chats:

- A new chat starts with the draft selection, or with the tenant's current AI model when no draft exists.
- An open chat reads its selection and server-resolved effective model from the dialog model API.
- Choosing a model in an open chat persists the choice through a mutation.
- Choosing a model in a new chat updates the draft store and does not persist until the chat exists.

## Module Position

Mingo Model Selection Types sits below the Mingo model-selection hook and beside the dialog-model API, model draft store, model comparison UI, and pricing logic. It consumes shared AI settings and component contracts rather than defining provider catalogs or menu primitives itself.

```mermaid
flowchart LR
    FeatureFlag["Mingo Model Feature Flag"] --> Selection["Mingo Model Selection Hook"]
    Supported["Supported Models Hook"] --> Selection
    Status["AI Model Status"] --> Selection
    DialogApi["Dialog Model API"] --> Selection
    DraftStore["Mingo Model Draft Store"] --> Selection
    Pricing["Mingo Model Pricing"] --> Selection
    ChatState["Mingo Chat State"] --> Selection
    Selection --> Output["Mingo Model Selection Contract"]
    Output --> Composer["Chat Composer Model Menu"]
    Output --> ChatRow["Current Model Row"]
```

## Core Contracts

### Mingo Model Chat State

`MingoModelChatState` describes the parts of chat lifecycle state that affect model selection:

| Field | Type | Meaning |
| --- | --- | --- |
| `activeDialogId` | `string \| null` | Identifies the persisted dialog. `null` means the composer is creating a new chat. |
| `streamingPhase` | `string` | Current streaming phase. Selection is unlocked only when this value is `idle`. |
| `archived` | `boolean` | Prevents changes for archived chats. |
| `isCompacting` | `boolean` | Prevents changes while chat context compaction is in progress. |

The interface deliberately accepts `streamingPhase` as a string because the hook only needs to compare it with the lifecycle value `idle`; the source of the phase state remains in the surrounding chat implementation.

### Mingo Model Selection

`MingoModelSelection` is the view-model returned to the composer:

| Field | Type | Meaning |
| --- | --- | --- |
| `gate` | `FeatureFlagGate` | Feature-flag state, including the loading state. |
| `current` | `DialogModel \| null` | The selected or effective answering model. It includes a display label when a model is known. `null` means the chat keeps its own label. |
| `contextSize` | `number \| null` | The answering model's token budget after the server responds. |
| `menu` | `ModelMenu \| null` | The menu definition for the composer, or `null` while the feature is disabled after flag evaluation. |
| `loading` | `boolean` | Optional indicator that the active dialog's model is still being read. |

The returned `menu` is a presentation contract. It includes provider submenus, radio model choices, default-model selection, provider icons, comparison content, and pricing details without requiring the composer to understand how those choices are built.

## Model Identity And Labels

The hook compares models by the pair `(provider, modelName)`. `isSameModel` intentionally ignores the display label, allowing labels to be resolved or refreshed without making the hook treat the model as changed.

The `labelOf` helper resolves a display name in this order:

1. Use `DialogModel.displayName` when the server supplied one.
2. Find the matching model in the supported-model catalog.
3. Fall back to the model's raw `modelName`.

This keeps persisted model identities stable while allowing the UI to show friendly names.

## Selection State Model

The hook derives the answering model from chat identity and available state:

```mermaid
flowchart TD
    Start["Selection Request"] --> DialogCheck{{"Has Active Dialog?"}}
    DialogCheck -->|"No"| DraftCheck{{"Has Draft Model?"}}
    DraftCheck -->|"Yes"| Draft["Use Draft Model"]
    DraftCheck -->|"No"| TenantDefault["Use Tenant AI Model"]
    DialogCheck -->|"Yes"| SavedCheck{{"Dialog Model Loaded?"}}
    SavedCheck -->|"No"| Loading["Keep Model Name Hidden"]
    SavedCheck -->|"Yes"| Saved["Use Saved Effective Model"]
    Draft --> Answering["Answering Model"]
    TenantDefault --> Answering
    Saved --> Answering
```

The distinction between `selected`, `current`, and `answering` is important:

- `selected` is the explicit dialog choice, or the draft choice for a new chat. A `null` value means the chat follows the default.
- `current` is the selected or server-resolved model exposed to the consumer.
- `answering` is the model that will answer the next message. For a new chat, it falls back to the tenant's AI model; for an existing chat, it uses the dialog's effective model.

A new chat uses the tenant default only as a fallback. Once a dialog has been saved, the server-resolved model is authoritative and the hook does not substitute the tenant default while the request is pending.

## Feature Flag Behavior

`MINGO_MODEL_FLAG` controls whether the model picker is active.

- When the flag is `on`, the hook reads dialog state when a dialog is active and builds the complete menu.
- While the flag is `loading`, the hook returns a disabled empty menu through `LOADING_MENU`, preserving the model trigger's initial height and setting `loading` to `true`.
- When the flag is resolved as off, the hook returns `menu: null` and no current model.

This behavior prevents a transient fallback model name from appearing while the flag or an open dialog's model is still being resolved.

## Query And Mutation Lifecycle

The active dialog model is read with TanStack Query using `dialogModelQueryKey(activeDialogId)`. The query is enabled only when the feature is enabled and an active dialog exists. It has no stale period and refetches when the browser window regains focus, so the model row reflects changes made elsewhere.

Model changes use a mutation whose payload contains:

- `dialogId`: the persisted dialog identifier.
- `model`: a `DialogModelChoice`, or `null` to return to the default model.
- `previousModel`: the model being replaced, used to decide whether a success toast is necessary.

On success, the hook:

1. Writes the returned dialog state into the exact dialog query cache.
2. Invalidates that query to detect a concurrent update.
3. Broadcasts the dialog identifier to other browser tabs.
4. Shows a success toast only when the effective model identity changed.

On failure, it shows a destructive toast using the error message when the error is an `Error`, otherwise using a generic retry message.

```mermaid
sequenceDiagram
    participant User as User
    participant Menu as Model Menu
    participant Hook as Selection Hook
    participant Query as Dialog Query
    participant Api as Dialog Model API
    participant Tabs as Other Browser Tabs

    User->>Menu: Choose model
    Menu->>Hook: Invoke choice handler
    Hook->>Api: Update dialog model
    Api-->>Hook: Return effective dialog model
    Hook->>Query: Update and invalidate cache
    Hook->>Tabs: Broadcast dialog identifier
    Tabs->>Query: Cancel and invalidate matching query
    Hook-->>User: Show change toast when identity changed
```

## Menu Construction

When model selection is enabled, the menu contains two logical sections:

1. A default-model row whose label is `Using default model` when the dialog already follows the default, otherwise `Use default model`.
2. One submenu per provider listed in `LLM_PROVIDER_OPTIONS`, but only when that provider has supported models.

Each provider submenu includes:

- The provider label from `LLM_PROVIDER_LABEL`.
- The provider icon from `LLM_PROVIDER_ICON`.
- A checked state when the answering model belongs to that provider.
- Comparison footer content and per-model comparison rows.
- Radio choices generated from `comparisonOptions`.
- Optional price descriptions calculated from the current pricing state.

The menu uses `mobileDrillDown: true` and a viewport submenu boundary. Its disabled state is controlled by the same lock calculation used by the selection handler, keeping visual state and behavior aligned.

## Locking And Choice Rules

Selection is locked when any of the following is true:

- A model mutation is pending.
- The active dialog model query is pending.
- The chat is streaming.
- The chat is archived.
- The chat is compacting.

The choice handler also ignores no-op selections:

- Selecting the same answering model does nothing.
- Selecting the default does nothing when the dialog already follows the default.

For a persisted dialog, a valid choice starts the mutation. For a new chat, a valid choice updates the draft store immediately. If the resulting answering model differs from the current model, the hook shows the same success message used for persisted changes, explaining that the new model applies from the next message and does not affect other chats.

## Cross-Tab Synchronization

When model selection is enabled and `BroadcastChannel` is available, the hook listens on `openframe:mingo-dialog-model-changes`. A received message is relevant only when its value equals the currently active dialog identifier. The hook then cancels and invalidates the exact dialog-model query.

The cancellation step matters when an initial read began before another tab saved a model. Invalidating alone would otherwise allow the earlier request to win temporarily. The effect closes the channel when the active dialog changes, the feature is disabled, or the component unmounts.

## Data Flow And Ownership

```mermaid
flowchart TD
    Inputs["Chat State And Feature Flag"] --> Derive["Derive Selection State"]
    Catalog["Supported Provider Catalog"] --> Derive
    Tenant["Tenant AI Model"] --> Derive
    Draft["New Chat Draft"] --> Derive
    SavedModel["Saved Dialog Model"] --> Derive
    Derive --> Identity["Resolve Model Identity"]
    Identity --> Label["Resolve Display Label"]
    Identity --> Menu["Build Provider Menu"]
    Pricing["Pricing State"] --> Menu
    Lifecycle["Streaming, Archive, Compaction"] --> Lock["Compute Disabled State"]
    Lock --> Menu
    Menu --> Composer["Composer UI"]
    Derive --> Context["Expose Token Context Size"]
    Context --> Composer
```

Ownership is intentionally split:

- The dialog model API owns server persistence and effective-model resolution.
- The draft store owns the unsaved new-chat choice.
- The supported-model hook owns provider/model availability.
- AI model status owns the tenant default fallback.
- Pricing and comparison modules own model presentation details.
- This module owns orchestration, lifecycle gating, cache coordination, and the contract consumed by the composer.

## Integration Notes

A consumer should pass the current chat lifecycle state to `useMingoModelSelection` and use the returned values as a single view-model. In particular:

- Render a loading skeleton when `loading` is true rather than deriving a name from a fallback model.
- Treat `menu` as nullable because the feature can be disabled.
- Use `menu.disabled` to disable interaction rather than duplicating the lock rules.
- Use `current` for the resolved display model and `contextSize` for model-context presentation.
- Preserve the `null` model choice as the explicit request to follow the tenant default.

A representative type-level usage shape is:

```typescript
const selection = useMingoModelSelection({
  activeDialogId,
  streamingPhase,
  archived,
  isCompacting,
});

const modelName = selection.loading
  ? undefined
  : selection.current?.displayName;

renderModelControl({
  label: modelName,
  menu: selection.menu,
  contextSize: selection.contextSize,
});
```

The example shows the contract shape only; the actual composer rendering remains outside this module.

## Failure And Loading Semantics

The module favors stable UI over speculative model labels:

- Feature-flag loading produces a locked, empty menu.
- An active dialog query in progress reports `loading` and does not fall back to the tenant model.
- A query error ends the pending state, allowing the consumer to render the normal non-loading state rather than waiting indefinitely.
- Mutation errors leave the existing selection intact and report the failure through a destructive toast.
- Missing provider catalog entries do not create empty provider menu groups.
- Missing friendly labels fall back to the raw model name.

## Testing Considerations

Tests for this module should cover the observable contract and transitions rather than implementation details:

- Feature flag loading, enabled, and disabled states.
- New-chat selection with no draft, an existing draft, an explicit model, and a return to the default.
- Existing-chat loading, saved explicit model, saved default, and effective-model label resolution.
- Locking during streaming, compaction, archive state, query loading, and mutation pending state.
- No-op selection of the current model and current default.
- Mutation success, cache update, invalidation, broadcast, and conditional success toast.
- Mutation failure with both `Error` and non-`Error` values.
- Cross-tab messages for the active dialog and unrelated dialogs.
- Provider groups with no supported models and model pricing enabled or hidden.
- Cleanup of the broadcast channel when dependencies change or the consumer unmounts.

## Summary

Mingo Model Selection Types is the boundary between Mingo chat state and the composer model picker. Its exported contracts make lifecycle and selection state explicit, while `useMingoModelSelection` centralizes default resolution, persisted and draft choices, menu construction, model comparison presentation, locking, cache invalidation, cross-tab synchronization, and user feedback. This keeps the composer focused on rendering a stable model-selection experience while the module preserves the distinction between a new chat's draft and an existing dialog's server-owned model.
