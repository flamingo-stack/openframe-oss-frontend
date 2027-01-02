# Mingo Context Store Types

The Mingo Context Store Types module defines the Zustand state contract and implementation for the user's active Mingo navigation context. It tracks the entity currently open in the interface, a bounded history of recently viewed entities, and the short-lived loading state used while a detail page is preparing to announce its active entity.

The store is implemented in [`apps/web/src/app/(app)/mingo/stores/mingo-context-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-context-store.ts). It is a client-side module and persists only recent entities in browser storage.

## Purpose and Scope

Mingo messages need to know what the user is working on. This module provides that working context without making the currently mounted detail page survive a browser reload:

- `openView` identifies the entity currently being viewed.
- `recentViews` stores up to `RECENT_VIEWS_MAX` previously viewed entities, newest first.
- `openViewPending` indicates that a detail page is mounted and is about to set its active entity.
- Store actions handle navigation, stale unmount cleanup, explicit removal, and logout cleanup.
- Zustand `persist` stores recent views under `mingo-context-store`.
- Zustand `devtools` gives state transitions a stable debugging name.

The active entity is intended to be sent with Mingo requests as the current view. Recent views support context selection in the Mingo composer and are not themselves the active view.

## Architectural Role

Mingo Context Store Types sits between entity detail pages and Mingo message orchestration. A page announces an entity through the tracking layer, the store normalizes the transition, and the chat layer reads the resulting active context when constructing a message.

```mermaid
flowchart LR
    DetailPage["Entity Detail Page"] -->|"setOpenView"| ContextStore["Mingo Context Store"]
    DetailPage -->|"clearOpenView"| ContextStore
    ContextStore -->|"currentView"| MingoChat["Mingo Chat Message Builder"]
    ContextStore -->|"recentViews"| ContextPicker["Context Memory Picker"]
    ContextStore -->|"persist recent views"| LocalStorage["Browser Local Storage"]
    ContextTypes["Mingo Context Types"] -->|"ContextRefWithLabel and limit"| ContextStore
```

The store is part of the broader Mingo state model. It complements, rather than replaces, the Mingo context types module, memory APIs, dialog stores, and chat transport. Those modules own their respective data and workflows; this module owns the user's current navigation context.

## State Model

### `MingoContextState`

`MingoContextState` is the exported TypeScript contract used by the Zustand store.

| Field or action | Type | Behavior |
| --- | --- | --- |
| `openView` | `ContextRefWithLabel \| null` | The entity currently open in a detail view. |
| `recentViews` | `ContextRefWithLabel[]` | Previously open entities, newest first, bounded by `RECENT_VIEWS_MAX`. |
| `openViewPending` | `boolean` | Non-persisted signal that a mounted detail page is preparing to set the open view. |
| `setOpenViewPending` | `(pending: boolean) => void` | Updates the pending signal only when its value changes. |
| `setOpenView` | `(ref: ContextRefWithLabel) => void` | Sets or refreshes the active entity and demotes the previous entity when appropriate. |
| `clearOpenView` | `(ref?: { type: string; id: string }) => void` | Clears the active entity and rolls it into recent views, with an optional stale-cleanup guard. |
| `removeView` | `(ref: { type: string; id: string }) => void` | Removes an entity from both active and recent context without demoting an active entity. |
| `clearRecentViews` | `() => void` | Clears the recent-view list while leaving the active view unchanged. |

`ContextRefWithLabel` is supplied by the neighboring Mingo context types module. The store relies on its `type`, `id`, and human-readable context data, but does not redefine that entity-reference shape.

## Entity Identity and Ordering

The private `refKey` helper defines identity as the pair `${type}:${id}`. Labels and other display metadata do not affect identity. This allows a refreshed entity label to replace an older label without creating a duplicate history entry.

The private `rollIntoRecents` helper applies the history policy:

1. Remove an existing entry with the same `type` and `id`.
2. Prepend the supplied reference.
3. Truncate the result to `RECENT_VIEWS_MAX`.

```mermaid
flowchart TD
    Candidate["Entity Reference"] --> Identity["Build type:id Key"]
    Identity --> RemoveDuplicate["Remove Existing Matching Entry"]
    RemoveDuplicate --> Prepend["Prepend Candidate"]
    Prepend --> Limit["Apply RECENT_VIEWS_MAX"]
    Limit --> RecentState["Ordered Recent Views"]
```

This makes recent views deterministic: the newest transition is first, repeated entities appear once, and the list cannot grow without bound.

## State Transition Behavior

### Setting an Open View

`setOpenView` reads the current state before updating it.

- If no entity is open, the supplied reference becomes active and recent views are retained.
- If the same entity is set again, the store updates the reference in place. This refreshes labels or descriptions without moving the entity through history.
- If a different entity is set, the previous active entity is rolled into recent views.
- The newly active entity is removed from recent views because it is now open rather than recent.

```mermaid
flowchart TD
    SetRequest["setOpenView(ref)"] --> HasOpen{"Existing Open View?"}
    HasOpen -->|"No"| Activate["Activate ref"]
    HasOpen -->|"Yes"| SameEntity{"Same type:id?"}
    SameEntity -->|"Yes"| Refresh["Refresh Active Reference"]
    SameEntity -->|"No"| Demote["Roll Previous View Into Recents"]
    Demote --> Activate
    Activate --> RemoveActiveFromHistory["Remove ref From Recents"]
```

### Clearing an Open View

`clearOpenView` is normally called when a detail page unmounts or navigation moves to a non-entity page.

- With no active view, it does nothing.
- With no argument, it clears the current view and demotes it into recent views.
- With a matching `{ type, id }`, it performs the same operation.
- With a non-matching reference, it does nothing. This protects a newer page from stale cleanup performed by an older page during navigation.

The optional reference is therefore a concurrency guard, not a filter for which entity to clear.

### Removing a View Explicitly

`removeView` represents an intentional user deletion, such as removing a context row from the composer. It removes matching entries from `recentViews` and clears `openView` if it matches. Unlike `clearOpenView`, it does not add the removed active entity back into recent views.

This distinction preserves user intent: navigation cleanup means “no longer active, but useful history,” while explicit removal means “forget this context.”

### Clearing Recent Views

`clearRecentViews` replaces the history with an empty array. It does not alter `openView`, so the entity currently displayed remains available to the active Mingo conversation context.

## Persistence and Reload Semantics

The store uses Zustand's `persist` middleware with the storage key `mingo-context-store`. Its `partialize` function persists only `recentViews`.

`openView` is deliberately not persisted. It represents an entity whose detail page is mounted now. Persisting it would allow a browser reload to restore a phantom current view even though no detail page had re-established that view.

`openViewPending` is also not persisted because it describes an in-progress local mount operation rather than durable user context.

```mermaid
flowchart TD
    State["In-Memory Store"] --> Partialize["Select recentViews Only"]
    Partialize --> Storage["mingo-context-store Storage Entry"]
    Storage --> Reload["Browser Reload"]
    Reload --> Restore["Restore Recent Views"]
    Restore --> NoOpen["openView Starts as null"]
    NoOpen --> Reassert["Mounted Detail Page Reasserts Active View"]
```

### Persistence Versioning

The persisted state is version `1`.

- Version `0` is accepted as a valid persisted recent-view list.
- Any other version is migrated to an empty recent-view list.

The migration behavior intentionally favors safety over retaining potentially incompatible context data. The version comment indicates that the version bump was associated with adding the `MDM_PROFILE` kind.

## Logout and Privacy Cleanup

`clearMingoContext` is the session-boundary cleanup function. It performs both operations required for a complete reset:

1. Sets `openView` and `recentViews` to empty in memory.
2. Calls the persistence middleware's `clearStorage` method.

Clearing both layers matters because a logout path may return without reloading the application. Without the in-memory reset, an already-running store could continue attaching a previous user's entity references to Mingo messages. Without storage cleanup, a later session in the same browser could restore labels such as device names, ticket titles, or customer names from the previous user.

```mermaid
sequenceDiagram
    participant User as User Session
    participant Logout as Logout Flow
    participant Store as Mingo Context Store
    participant Storage as Browser Storage
    participant Next as Next Session
    User->>Logout: Sign out
    Logout->>Store: clearMingoContext()
    Store->>Store: Reset openView and recentViews
    Store->>Storage: clearStorage()
    Storage-->>Store: Remove persisted context
    Logout-->>Next: Continue without stale context
```

## Component Interaction

The implementation has four primary collaborators:

| Collaborator | Relationship to this module |
| --- | --- |
| Mingo context types | Supplies `ContextRefWithLabel` and `RECENT_VIEWS_MAX`. |
| Open-view tracking hook | Calls `setOpenViewPending`, `setOpenView`, and `clearOpenView` as detail pages mount and unmount. |
| Mingo chat/message path | Reads the active context and emits it as the current view in Mingo messages. |
| Context-memory composer UI | Reads `recentViews` and uses `removeView` for explicit row removal. |

The source comments identify these interactions, but the store itself remains UI-agnostic. It does not fetch entity data, render controls, send network requests, or determine authorization.

## Operational Invariants

Maintainers should preserve the following invariants when changing this module:

1. **Active identity is unique.** `openView` is either `null` or one reference.
2. **Recent identity is unique.** No two recent entries share the same `type:id` key.
3. **Recent history is bounded.** The list never exceeds `RECENT_VIEWS_MAX`.
4. **The active entity is not recent.** Setting a view removes the same reference from `recentViews`.
5. **Explicit removal is not demotion.** `removeView` must not reinsert an active entity into history.
6. **Stale cleanup is harmless.** A cleanup carrying an old reference cannot clear a newer active view.
7. **Only safe durable state is restored.** Reload restores recent views, not the active view or pending state.
8. **Logout clears both storage layers.** Persisted and live state must be reset together.

## Typical Lifecycle

A normal entity navigation sequence follows this flow:

```mermaid
flowchart LR
    Mount["Detail Page Mounts"] --> Pending["Mark Open View Pending"]
    Pending --> Track["Track Entity Reference"]
    Track --> Open["setOpenView"]
    Open --> Message["Mingo Message Includes Current View"]
    Message --> Navigate["Navigate Away"]
    Navigate --> Cleanup["clearOpenView Matching Reference"]
    Cleanup --> History["Previous View Becomes Recent"]
```

If navigation races with React cleanup, the old page's `clearOpenView` carries its own reference. The store compares that reference to the current active key and leaves a newer active view untouched when they differ.

## Error Prevention and Maintenance Guidance

- Keep identity comparisons based on `type` and `id`, not labels, because labels can change.
- Preserve the optional reference guard on `clearOpenView`; removing it reintroduces a navigation-order race.
- Do not persist `openView` unless the application gains a reliable reload-time detail-page handshake.
- Use `removeView` for user-directed deletion and `clearOpenView` for lifecycle cleanup.
- If a new context kind is introduced, review persistence migration behavior and the `RECENT_VIEWS_MAX` contract.
- Treat context references as session-sensitive data. They may contain human-readable entity labels and must be cleared at logout.

## Testing Considerations

A focused test suite for this store should cover:

- Setting the first active view.
- Refreshing the same `type:id` while replacing its label.
- Moving from one entity to another and verifying ordering.
- Deduplicating an entity already present in recent views.
- Enforcing the recent-view cap.
- Ignoring a stale `clearOpenView` reference.
- Clearing without a reference.
- Removing an active view without demoting it.
- Removing a recent-only view.
- Restoring recent views while leaving `openView` null after reload.
- Migrating version `0` and discarding unsupported persisted versions.
- Clearing both live and persisted state through `clearMingoContext`.

## Summary

Mingo Context Store Types is the state boundary for navigation-aware Mingo context. Its implementation combines identity-based deduplication, bounded most-recent-first history, race-safe lifecycle cleanup, selective persistence, and explicit session teardown. The result is context that follows the user's current work during a session without leaking a stale active view across reloads or users.
