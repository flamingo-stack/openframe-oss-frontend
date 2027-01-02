# Mingo Track Open View Types

The Mingo Track Open View Types module defines the input contract used when an entity detail page registers itself as Mingo's current open view. It provides the identity and presentation metadata needed to populate the Mingo context store, associate the view with its originating page, and move the previous view into recent-view history when the page is replaced or unmounted.

The module contains one public type, `TrackOpenViewInput`, in the `useTrackOpenView` implementation file. The type is intentionally small: it describes an entity reference rather than fetching data, managing state, or performing navigation.

## Module Location

- **Source file:** [`use-track-open-view.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/use-track-open-view.ts)
- **Public type:** `TrackOpenViewInput`
- **Runtime owner:** `useTrackOpenView`
- **Primary state owner:** `useMingoContextStore`

## Responsibilities

Mingo Track Open View Types has a narrow responsibility boundary:

1. Describe the entity currently represented by a detail page.
2. Require stable identity fields for entity kind, identifier, and display label.
3. Allow optional descriptive text for the Mingo context strip.
4. Provide a type-safe input to the open-view lifecycle hook.

The type does not define the store, determine how entities are rendered, or communicate with a backend. Those behaviors belong to the hook and the Mingo context store that consume this contract.

## Architecture Overview

The type sits between an entity detail page and the Mingo context lifecycle. A page creates a `TrackOpenViewInput` value after its entity data is available, then passes that value to `useTrackOpenView`.

```mermaid
flowchart LR
    DetailPage["Entity Detail Page"] -->|"TrackOpenViewInput"| OpenViewHook["useTrackOpenView"]
    OpenViewHook -->|"setOpenView"| ContextStore["Mingo Context Store"]
    OpenViewHook -->|"clearOpenView"| ContextStore
    ContextStore -->|"openView and recentViews"| MingoMessage["Mingo Message Context"]
```

This design keeps the contract reusable across device, ticket, customer, or other entity detail pages while leaving entity-specific naming and loading decisions to the caller.

## Type Contract

`TrackOpenViewInput` has three required properties and one optional property:

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `type` | `ContextEntityKind` | Yes | Identifies the kind of entity being viewed. |
| `id` | `string` | Yes | Provides the entity's stable identifier. |
| `label` | `string` | Yes | Supplies the human-readable name shown in Mingo context. |
| `description` | `string` | No | Adds supplementary context when a detail page has useful descriptive text. |

The `type` field is imported from the neighboring Mingo context type definitions. Its concrete values are therefore governed by the application-wide context entity vocabulary rather than by this module.

### Required Identity And Presentation Fields

The combination of `type` and `id` identifies the open entity. The `label` field is required because Mingo should be able to present a meaningful context entry without having to infer a name from an arbitrary entity payload.

Callers may use the identifier as a fallback label when no better display name is available. The hook itself also falls back to the identifier when the value passed to its internal store update is nullish, although the public type requires callers to provide a string.

### Optional Description

`description` is supplemental metadata. It can contain a short status, role, location, or other detail-page context. Omitting it is valid and does not change the entity identity.

## Lifecycle Integration

The type is consumed by `useTrackOpenView`, which manages two related lifecycle paths:

- **Resolved entity path:** when `type` and `id` are present, the hook records the entity and the current browser page.
- **Pending entity path:** when the page is still loading and no reference exists, the hook marks the open view as pending so the Mingo context strip can use its loading presentation.

```mermaid
flowchart TD
    PageMount["Detail Page Mounts"] --> EntityReady{{"Entity Reference Available?"}}
    EntityReady -->|"Yes"| Register["Create Open View Record"]
    EntityReady -->|"No, loading"| Pending["Mark Open View Pending"]
    Pending --> EntityLoaded["Entity Resolves"]
    EntityLoaded --> Register
    Register --> PageChange["Entity Changes or Page Unmounts"]
    PageChange --> Clear["Clear Matching Open View"]
    Clear --> Recent["Store Previous View in Recent Views"]
```

The cleanup behavior is guarded by entity identity. If another detail page mounts during a route transition and replaces the current open view first, the cleanup for the older page must not clear the newer view.

## Data Flow

When a detail page calls the hook, the relevant primitive fields are read from the reference:

1. `type`, `id`, `label`, and `description` are extracted from the input.
2. The current pathname and query string are converted into a page reference.
3. The hook sends the entity metadata and page reference to `setOpenView`.
4. The context store exposes the resulting open view and recent views to Mingo messages.
5. On cleanup, `clearOpenView` removes the view only if it still matches the same entity.

```mermaid
sequenceDiagram
    participant Page as Detail Page
    participant Hook as useTrackOpenView
    participant Store as Mingo Context Store
    participant Mingo as Mingo Message
    Page->>Hook: Pass TrackOpenViewInput
    Hook->>Hook: Read pathname and search params
    Hook->>Store: setOpenView(entity, page)
    Store-->>Mingo: Provide openView and recentViews
    Page-->>Hook: Unmount or change entity
    Hook->>Store: clearOpenView(type, id)
    Store-->>Mingo: Update context history
```

## Loading And Pending Semantics

The hook accepts a separate loading option in addition to `TrackOpenViewInput`:

- Passing `null` or `undefined` without loading indicates that there is no entity to track yet.
- Passing `{ loading: true }` while the reference is absent marks the open view as pending.
- Once the reference becomes available, the pending state is cleared and the entity is registered.
- When the page leaves, pending state is cleaned up as part of the effect lifecycle.

This distinction prevents an unresolved entity from being treated as an empty or invalid entity. It also lets the Mingo context strip reserve the correct loading presentation instead of appearing prematurely and shifting the chat layout.

## Identity And Refresh Behavior

The hook depends on primitive fields instead of the reference object's identity. A caller can therefore construct a fresh object during rendering without causing an unnecessary lifecycle re-registration solely because the object identity changed.

Changes to `label` or `description` still flow through the `setOpenView` call. The store can refresh presentation data for the same entity while retaining the entity's identity. Changes to `type` or `id` represent a different entity and trigger the replacement and cleanup semantics associated with a new open view.

## Integration Example

The following example shows the intended shape for a detail page after its entity has resolved. The code uses a language-specific TypeScript fence so that the type contract remains explicit.

```typescript
import { useTrackOpenView } from '../context/use-track-open-view';

function DeviceDetailPage({ device }: { device: { id: string; name?: string } | null }) {
  useTrackOpenView(
    device
      ? {
          type: 'DEVICE',
          id: device.id,
          label: device.name || device.id,
        }
      : null,
    { loading: !device },
  );

  return null;
}
```

The entity kind in a real caller must be one of the values accepted by `ContextEntityKind`. The display label should be deterministic for the entity, and the identifier should remain stable for the lifetime of the detail page.

## Dependency Boundaries

Mingo Track Open View Types participates in the following dependency chain:

```mermaid
flowchart TD
    Contract["TrackOpenViewInput"] --> ContextKind["ContextEntityKind"]
    Hook["useTrackOpenView"] --> Contract
    Hook --> ContextStore["useMingoContextStore"]
    Hook --> PageResolver["viewPageOf"]
    ContextStore --> MessageContext["Mingo Message Context"]
```

- **`ContextEntityKind`:** supplies the allowed entity-kind vocabulary.
- **`useMingoContextStore`:** owns open-view, pending-view, and recent-view state transitions.
- **`viewPageOf`:** converts the current route into the page metadata associated with the open view.
- **Mingo message context:** consumes the store's resulting `openView` and `recentViews` values.

The contract should remain independent of storage implementation details. If the context store changes, callers should continue to exchange the same entity reference shape unless the domain vocabulary itself changes.

## Invariants For Callers

Callers should preserve these invariants:

- Provide both `type` and `id` for every resolved entity.
- Use an identifier that uniquely identifies the entity within its entity kind.
- Prefer a user-facing `label`; use the identifier only as a fallback.
- Pass `null` or `undefined` while data is unavailable rather than constructing a partial reference.
- Use the loading option when the page is actively reading the entity and the loading form should be visible.
- Do not reuse a reference for a different entity by mutating its identity fields in place.
- Keep descriptions concise and suitable for context displayed alongside Mingo conversations.

## Error And Edge-Case Behavior

The type itself does not validate values at runtime. The hook performs a minimal guard and skips registration when `type` or `id` is absent. This makes unresolved data safe to pass through the hook, but it does not replace correct typing and caller discipline.

During route transitions, cleanup is conditional on the tracked entity still being current. This avoids a stale page unmount clearing a newer entity's open-view record. A same-entity label or description update is treated as a refresh rather than a new entity.

## Testing And Maintenance Guidance

Tests around consumers of this contract should focus on observable lifecycle behavior:

1. A resolved reference registers the expected entity and page.
2. A missing reference does not register an open view.
3. Loading without a reference marks the view as pending.
4. Resolving the entity clears pending state and registers the entity.
5. Unmounting clears the matching entity and preserves a newer replacement.
6. Label and description changes refresh the same entity rather than creating duplicate history entries.

When changing `TrackOpenViewInput`, inspect the hook's store calls and all detail-page callers together. A change to `type` or `id` affects identity and history semantics; a change to `label` or `description` affects context presentation without necessarily changing identity.

## Summary

Mingo Track Open View Types is the type boundary for representing an entity detail page in Mingo's contextual view state. Its `TrackOpenViewInput` contract combines an entity kind, stable identifier, display label, and optional description. The `useTrackOpenView` lifecycle hook consumes that contract to register, refresh, defer, and safely clear the open view while the Mingo context store carries the resulting information into subsequent messages.
