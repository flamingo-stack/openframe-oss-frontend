# Mingo Context Memory Types

The Mingo Context Memory Types module defines the view-model contract that connects navigation context to the chat composer. Its central hook, `useMingoContextMemory`, converts the current and recently viewed entities into chat context items, coordinates feature-gate loading, exposes per-item removal, and reports whether the strip should remain in its loading state.

The module is intentionally presentation-oriented. It does not fetch memory records or persist context itself. Instead, it reads the navigation-context store—the same context that is sent with Mingo messages—and returns the shape consumed by the embeddable chat context-memory slot.

## Purpose And Scope

The module provides one public interface and one public hook:

- `MingoContextMemory` describes the data and callbacks required by the context-memory strip.
- `useMingoContextMemory` derives that interface from the Mingo context store and the Windows MDM profiles availability gate.

The module covers:

1. Ordering the currently open entity before recent entities.
2. Preserving the chat library's `ChatContextItem` shape without an additional mapping step.
3. Hiding context items while the profiles gate is unresolved when gated items are present.
4. Filtering unavailable context kinds after the gate resolves.
5. Removing an entity through the store's `removeView` operation.
6. Keeping the strip in a pending state while the detail page or feature gate is still resolving.

It does not own navigation, memory persistence, message transport, entity loading, or the implementation of the chat strip itself.

## Architecture Overview

```mermaid
flowchart LR
    Store["Mingo Context Store"] --> Hook["useMingoContextMemory"]
    Gate["Windows MDM Profiles Gate"] --> Hook
    Availability["Context Kind Availability"] --> Hook
    Hook --> Strip["Embeddable Chat Context Memory Slot"]
    Strip -->|"Remove item"| Hook
    Hook -->|"removeView"| Store
    Store -->|"Open and recent views"| Messages["Mingo Message Context"]
```

The hook is an adapter between application state and a shared chat-component contract:

- The Mingo context store supplies `openView`, `recentViews`, `removeView`, and `openViewPending`.
- The Windows MDM profiles gate supplies `loading`, `on`, or another resolved state used to determine availability.
- `isContextKindAvailable` decides whether each context kind can be displayed.
- The returned object is consumed by the embeddable chat context-memory slot.

Because the store also supplies context to Mingo messages, the visible strip represents the same navigation context that the agent receives rather than a separately fetched or independently maintained list.

## Public Contract

### `MingoContextMemory`

`MingoContextMemory` is the return type of `useMingoContextMemory`.

| Property | Type | Meaning |
| --- | --- | --- |
| `items` | `ChatContextItem[]` | Context entities displayed by the chat memory strip. |
| `onRemove` | `(item: ChatContextItem) => void` | Removes the selected entity from context. |
| `pending` | `boolean` | Indicates that the strip should use its loading form. |

`ChatContextItem` is imported from the `@flamingo-stack/openframe-frontend-core/components/chat` package. The local context references are structurally compatible with that contract: they provide `type`, `id`, `label`, and optionally `description`. The hook therefore passes the references through without creating a second representation.

### `useMingoContextMemory`

```typescript
function useMingoContextMemory(): MingoContextMemory
```

The hook is a client-side React hook. Its result is memoized so consumers receive stable object and callback identities when the underlying values have not changed.

## Source State And Dependencies

### Mingo Context Store

The hook selects four values from `useMingoContextStore`:

- `openView`: the entity currently open in the application, or `null`.
- `recentViews`: previously viewed entities.
- `removeView`: the store operation used by the row-level removal action.
- `openViewPending`: whether a detail page is still reading the entity it will register as the open view.

The store is responsible for navigation-context lifecycle rules. In particular, setting a new open view can demote the previous one into recent views, while removing an open view explicitly does not demote it. This distinction preserves the difference between navigation and a user's request to forget an entity.

### Context Availability

`isContextKindAvailable` is used twice conceptually:

1. While the profiles gate is loading, it detects whether any current view belongs to a context kind whose availability cannot yet be determined.
2. After the gate resolves, it filters the complete view list using the resolved profile availability.

This prevents a gated profile item from appearing after the rest of the list and shifting the strip unexpectedly.

### Windows MDM Profiles Gate

`useWindowsMdmProfilesGate` supplies the feature state used for profile-related context kinds. The hook treats the `loading` state specially. A resolved `on` state is passed to availability checks as enabled; all other resolved states are treated as not enabled by the call shown in this module.

## Derivation Pipeline

```mermaid
flowchart TD
    Open["Current open view"] --> Combine["Combine views"]
    Recent["Recent views"] --> Combine
    Combine --> GateCheck{{"Gate loading with gated view?"}}
    GateCheck -->|"Yes"| Empty["Use empty items"]
    GateCheck -->|"No"| Filter["Filter available context kinds"]
    Filter --> Items["ChatContextItem items"]
    Empty --> Pending["pending = true"]
    Items --> PendingState["pending reflects open view or gate work"]
```

The derivation proceeds in a fixed order:

1. If an `openView` exists, create `[openView, ...recentViews]`; otherwise use `recentViews` unchanged.
2. If the profiles gate is loading and at least one view is not available without the resolved flag, return an empty item list.
3. Otherwise, keep only views for which `isContextKindAvailable(view.type, profilesGate === 'on')` returns true.
4. Return the resulting references as `ChatContextItem` values.
5. Set `pending` to `openViewPending || flagPending`.

## Ordering And Duplicate Behavior

The current open entity leads the list. Recent entities retain the ordering supplied by the store, which is documented as most-recent-first. The hook does not deduplicate the array itself. Any identity or duplicate-management policy therefore remains a responsibility of the context store.

The store's removal key is `type:id`. The hook preserves that identity by passing the chat row's item directly to `removeView`. This means removal applies to the same entity identity represented in the visible list and avoids an additional translation layer.

## Loading And Gate Semantics

There are two independent reasons for a pending strip:

### Detail-Page Resolution

`openViewPending` is true while a detail page is mounted and still reading the entity it will set as the open view. During this interval, the hook may already have items from the existing store state, but `pending` remains true so the consumer can show the appropriate loading treatment.

### Feature-Gate Resolution

`flagPending` is true only when both conditions hold:

- `profilesGate === 'loading'`.
- At least one current view is not available without enabling the profiles flag.

When `flagPending` is true, `items` is deliberately an empty array. Listing non-profile items first would cause a profile item to appear later and change the strip layout after the flag resolves.

If the gate is loading but no gated view is present, `flagPending` is false and available non-gated views can be displayed immediately.

## Component Interaction

```mermaid
sequenceDiagram
    participant Page as Detail Page
    participant Store as Mingo Context Store
    participant Hook as Context Memory Hook
    participant Gate as Profiles Gate
    participant Chat as Chat Context Strip

    Page->>Store: Set open view or mark view pending
    Hook->>Store: Read open and recent views
    Hook->>Gate: Read gate state
    Hook->>Hook: Combine and filter views
    Hook-->>Chat: Return items and pending state
    Chat->>Hook: Invoke onRemove(item)
    Hook->>Store: removeView(item)
    Store-->>Hook: Updated context state
    Hook-->>Chat: Recompute visible items
```

The hook does not call an API during this interaction. Store updates trigger React re-rendering, after which the derived item list and pending state are recalculated.

## Memoization Strategy

The implementation uses three `useMemo` calls and one `useCallback`:

- `views` is memoized from `openView` and `recentViews`.
- `items` is memoized from `flagPending`, `views`, and `profilesGate`.
- `onRemove` is memoized from `removeView`.
- The returned `{ items, onRemove, pending }` object is memoized from those derived values.

The comment on `views` clarifies that the memoization is primarily for identity stability, not an attempt to optimize a costly computation. This matters because the shared chat strip can use stable references to avoid unnecessary downstream work.

## Process Flow

```mermaid
flowchart TD
    Start["Hook renders"] --> Read["Read store and gate state"]
    Read --> Build["Place open view before recent views"]
    Build --> Loading{{"Profiles gate is loading?"}}
    Loading -->|"No"| Available["Filter by resolved availability"]
    Loading -->|"Yes"| Gated{{"Any gated view present?"}}
    Gated -->|"No"| Available
    Gated -->|"Yes"| Wait["Return no items while pending"]
    Available --> Return["Return items, callback, and pending"]
    Wait --> Return
    Return --> EndState["Chat strip renders current state"]
```

## Usage Expectations

Consumers should treat the returned values as follows:

- Render `items` through the chat library's context-memory slot.
- Use `onRemove` for the row-level forget action rather than mutating the store directly.
- Use `pending` to choose the loading presentation, including the empty-strip loading form described by the hook.

The hook is designed for the Mingo embeddable chat integration. Consumers should not assume that `items` represents durable memory records; it represents navigation context references currently eligible for the chat context strip.

## Boundary Conditions

| Situation | `items` | `pending` | Result |
| --- | --- | --- | --- |
| No open view and no recent views | Empty | `openViewPending || false` | Empty or loading strip depending on store state. |
| Open view exists | Open view followed by recent views, subject to filtering | Store pending state, plus any gate pending state | Current entity is shown first when available. |
| Gate loading with no gated view | Available views | Usually false for gate work | Non-gated context can remain visible. |
| Gate loading with a gated view | Empty | `true` | Prevents list shifting while availability resolves. |
| Gate resolved | Available views only | `openViewPending` | Gated items appear only when permitted. |
| User removes an item | Store recalculates the list | Derived on next render | The item is forgotten and is not demoted into recent views. |

## Relationship To Nearby Modules

The module participates in the Mingo context and chat layers represented in the supplied module tree:

- `mingo-context-types` defines the local context reference concepts that supply the `type`, `id`, `label`, and optional description consumed here.
- `mingo-context-store-types` describes the state and lifecycle operations read by this hook.
- `mingo-track-open-view-types` represents the input used to track the currently open view before it reaches the store.
- `chat-context-memory-bar`, `chat-context-picker`, and related chat context components are presentation consumers of context-memory data.
- `mingo-memory-types` and the Mingo memory API type modules describe durable memory and memory API contracts; they are separate from this navigation-context adapter.

Those module names are included to explain the boundary. Their implementation details are intentionally not duplicated here.

## Implementation Reference

The implementation is in [`use-context-memory.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/use-context-memory.ts) in the OpenFrame OSS Frontend repository.

The module depends on the shared `ChatContextItem` type from the `@flamingo-stack/openframe-frontend-core/components/chat` package and on application-local context store and availability utilities. The frontend consumes the shared package version recorded in the repository ecosystem metadata.

## Maintenance Notes

When changing this module:

1. Preserve the open-view-first ordering unless the chat contract changes.
2. Keep gate-loading behavior atomic for gated views; returning partial results can cause visible layout shifts.
3. Route removal through `removeView` so the store can preserve its forget semantics.
4. Keep `pending` inclusive of both detail-page resolution and feature-gate resolution.
5. Update the `ChatContextItem` compatibility assumptions if the shared chat package changes its item contract.
6. Avoid introducing a separate fetch for the strip unless the message-context source is also changed; the current design intentionally displays what Mingo receives.
