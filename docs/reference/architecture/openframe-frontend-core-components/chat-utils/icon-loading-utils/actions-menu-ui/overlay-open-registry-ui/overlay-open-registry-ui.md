# Overlay Open Registry Ui

The Overlay Open Registry Ui module provides a small, surface-scoped coordination mechanism for transient overlays such as menus and popovers. A surface registers overlays while they are open, receives notifications only when the aggregate open state changes, and can temporarily suspend behavior that would move the overlay's anchor.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [Overlay Open Registry source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/overlay-open-registry.tsx).

## Purpose And Problem

An overlay is visually attached to the element that opened it. In a moving surface, however, automatic movement can separate the overlay from that trigger. A common example is a chat transcript that continues to grow while a response streams:

1. A user opens a menu inside the transcript.
2. The transcript continues to receive content.
3. Auto-scroll keeps following the bottom of the transcript.
4. The trigger moves while the overlay remains positioned against its original anchor.
5. The overlay can become detached from the card or disappear against a panel edge.

The module addresses this by exposing the aggregate state of overlays inside a surface. The surface can stop moving the underlying content while at least one overlay is open and resume its normal behavior after the last overlay closes. This avoids dismissing an overlay on every scroll event, which is especially important for touch interactions and momentum scrolling.

## Design Overview

The module has two sides:

- **Surface side:** `OverlayOpenRegistryProvider` owns a count of open overlays and calls `onOpenChange` only on transitions between zero and nonzero overlays.
- **Overlay side:** `useReportOverlayOpen` reports one overlay's Boolean open state to the nearest provider.
- **Context access:** `useOverlayOpenRegistry` exposes the nearest registry for advanced integrations or inspection.
- **No-provider behavior:** Overlay reporting is inert when no provider exists, so an overlay can be used outside a coordinated surface without requiring special branching.

```mermaid
flowchart TD
    Surface["Moving Surface"] --> Provider["Overlay Open Registry Provider"]
    Provider --> Context["React Context"]
    Context --> OverlayA["Overlay A"]
    Context --> OverlayB["Overlay B"]
    OverlayA --> ReporterA["useReportOverlayOpen"]
    OverlayB --> ReporterB["useReportOverlayOpen"]
    ReporterA --> Acquire["Acquire And Release Handles"]
    ReporterB --> Acquire
    Acquire --> Count["Open Overlay Count"]
    Count --> Callback["onOpenChange"]
    Callback --> Behavior["Suspend Or Resume Surface Movement"]
```

## Core Components

### Overlay Open Registry

`OverlayOpenRegistry` is the context value's interface. It exposes one operation:

| Member | Signature | Description |
| --- | --- | --- |
| `acquire` | `() => () => void` | Registers one open overlay and returns an idempotent release function. |

The registry deliberately models open overlays as acquisitions rather than storing overlay identifiers. Each overlay owns the release function returned for its acquisition, which keeps the provider independent of overlay identity and lifecycle details.

### `useOverlayOpenRegistry`

`useOverlayOpenRegistry` reads the nearest `OverlayOpenRegistryContext` value. It returns either the registry or `null` when the component is outside a provider.

This hook is useful when a custom overlay integration needs direct access to the registry. Most overlays should use `useReportOverlayOpen` instead, because that hook handles effect-based acquisition and cleanup.

### `useReportOverlayOpen`

`useReportOverlayOpen(open)` reports the current open state of one overlay.

Its effect behavior is:

- When `open` is `false`, it does nothing.
- When `open` is `true` and a provider exists, it calls `registry.acquire()`.
- When the effect is cleaned up because the overlay closes, the registry changes, or the component unmounts, it calls the returned release function.
- When no provider exists, it remains inert.

The hook is safe to call unconditionally from an overlay component. The overlay does not need to detect whether a provider is present.

### `OverlayOpenRegistryProvider`

`OverlayOpenRegistryProvider` creates and supplies one registry for a surface. Its props are:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `onOpenChange` | `(hasOpenOverlay: boolean) => void` | No | Receives aggregate state transitions. |
| `children` | `ReactNode` | Yes | The surface content and overlays that should share the registry. |

The provider stores the count in a ref rather than state. Consequently, changes to the count do not re-render the provider's descendants. Only the surface callback runs when the count changes from zero to one or from one to zero.

## State And Lifecycle

The registry uses a reference count with two meaningful aggregate states:

| Count | Aggregate state | Callback behavior |
| ---: | --- | --- |
| `0` | No overlay is open | `onOpenChange(false)` is emitted when the count reaches zero from one. |
| `1` or more | At least one overlay is open | `onOpenChange(true)` is emitted when the count reaches one from zero. |

Intermediate changes do not notify the surface. For example, opening a second overlay while another is already open changes the count from one to two but does not emit another `true` notification.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: acquire, count becomes 1
    Open --> Open: acquire, count remains above 0
    Open --> Closed: release, count becomes 0
    Closed --> Closed: release is not possible without an acquisition
```

Each acquisition returns a release closure with a private `released` flag. Calling that closure more than once has no effect. This protects the count from becoming negative when effect cleanup is invoked more than once during development or when a caller accidentally repeats cleanup.

## Interaction Flow

The normal interaction between a surface and an overlay is as follows:

```mermaid
sequenceDiagram
    participant Surface as Moving Surface
    participant Provider as Registry Provider
    participant Overlay as Overlay Component
    participant Hook as Reporting Hook

    Surface->>Provider: Mount provider with onOpenChange
    Provider-->>Overlay: Provide stable registry through context
    Overlay->>Hook: Report open state as true
    Hook->>Provider: Acquire one overlay slot
    Provider-->>Surface: onOpenChange(true)
    Surface->>Surface: Suspend automatic movement
    Overlay->>Hook: Report open state as false
    Hook->>Provider: Release overlay slot
    Provider-->>Surface: onOpenChange(false)
    Surface->>Surface: Resume movement and catch up when appropriate
```

The final surface behavior is owned by the caller. The registry does not implement scrolling, positioning, dismissal, or overlay rendering. It only communicates whether the surface currently contains at least one open overlay.

## React Implementation Details

### Stable Context Value

The provider creates the registry with `useMemo` and an empty dependency list. The registry object remains referentially stable for the provider's lifetime. This is important because the context value does not change every time an overlay opens or closes, preventing all overlay consumers from re-rendering for count-only changes.

### Mutable Count

The count is held in `countRef`, not React state. `acquire` increments the ref and invokes the callback only when the new count is one. The returned release function decrements it and invokes the callback only when the new count is zero.

Because the count is not rendered, this pattern is appropriate for coordination state that affects a parent or surface controller but is not itself visual output.

### Current Callback Reference

The provider keeps `onOpenChange` in `onOpenChangeRef`. An effect refreshes that ref after each commit. The stable registry can therefore invoke the latest callback without being recreated whenever the callback prop changes.

This separates two concerns:

- **Registry identity:** stable for consumers.
- **Callback implementation:** refreshed to the latest prop value.

### Effect-Based Registration

Registration occurs from `useReportOverlayOpen`'s effect rather than during render. This aligns acquisition and release with committed component lifecycles and avoids mutating registry state during rendering.

## Integration Pattern

A surface should place the provider around the region whose automatic behavior must respond to overlays. Overlay components inside that region can call the reporting hook without receiving a registry prop.

The following example illustrates the relationship without prescribing a particular scrolling implementation:

```tsx
import {
  OverlayOpenRegistryProvider,
  useReportOverlayOpen,
} from '@flamingo-stack/openframe-frontend-core';

function Surface({ children }: { children: React.ReactNode }) {
  const handleOverlayChange = (hasOpenOverlay: boolean) => {
    // Pause automatic movement while an overlay is open.
    // Resume or catch up when the last overlay closes.
    void hasOpenOverlay;
  };

  return (
    <OverlayOpenRegistryProvider onOpenChange={handleOverlayChange}>
      {children}
    </OverlayOpenRegistryProvider>
  );
}

function Menu({ open }: { open: boolean }) {
  useReportOverlayOpen(open);
  return open ? <div>Menu content</div> : null;
}
```

The provider must wrap the overlay component in the rendered tree. If the overlay is rendered outside the provider, `useReportOverlayOpen` remains intentionally inert and the surface receives no registration for that overlay.

## Multiple Overlays

Multiple overlays can share one provider. Each open overlay acquires an independent slot:

```mermaid
flowchart LR
    OverlayOne["Overlay One Open"] --> AcquireOne["Acquire"]
    OverlayTwo["Overlay Two Open"] --> AcquireTwo["Acquire"]
    AcquireOne --> Count["Count: 2"]
    AcquireTwo --> Count
    Count --> Stable["Surface Remains Suspended"]
    OverlayOne --> ReleaseOne["Release"]
    ReleaseOne --> Remaining["Count: 1"]
    Remaining --> Stable
    OverlayTwo --> ReleaseTwo["Release"]
    ReleaseTwo --> Empty["Count: 0"]
    Empty --> Resume["Surface May Resume"]
```

The surface is notified only once when the first overlay opens and once when the final overlay closes. Closing one of several overlays does not prematurely resume movement.

## Boundary And Failure Behavior

### Provider Omitted

Without a provider, `useOverlayOpenRegistry` returns `null`, and `useReportOverlayOpen` does nothing. This is a deliberate compatibility behavior for overlays used in static surfaces, legacy screens, or contexts that do not need movement coordination.

### Provider Replaced

If an overlay moves from one provider to another, the reporting effect cleans up its old acquisition and registers with the new registry. The hook includes the registry in its effect dependencies so the transition is handled by normal React effect cleanup and setup.

### Duplicate Cleanup

A release function is idempotent. Repeated cleanup cannot decrement the count more than once for the corresponding acquisition.

### Stale Callback Avoidance

The provider's registry remains stable, but the callback reference is refreshed after commits. Acquisitions that outlive a callback prop change still notify the current callback rather than the callback captured when the registry was first created.

### Scope

The registry is surface-scoped, not global. A provider should be placed at the smallest region whose automatic movement should be suspended. Separate surfaces can therefore coordinate independently without affecting one another.

## Responsibilities And Non-Responsibilities

### Responsibilities

- Track how many registered overlays are open inside one surface.
- Notify the surface on aggregate transitions only.
- Keep the context value stable.
- Tie registration and release to overlay effects.
- Remain safe when no provider is present.
- Protect the count from duplicate releases.

### Non-Responsibilities

- Rendering menus, popovers, dialogs, or backdrops.
- Positioning an overlay against its trigger.
- Dismissing overlays in response to scrolling.
- Implementing scrolling or transcript auto-follow behavior.
- Deciding whether a surface should resume immediately or catch up later.
- Managing overlay identifiers or prioritization.

## Testing Considerations

Tests for an integration using this module should verify aggregate behavior rather than implementation details of the ref count:

1. The first open overlay causes `onOpenChange(true)`.
2. Opening additional overlays does not cause additional `true` transitions.
3. Closing one overlay while another remains open does not cause `false`.
4. Closing the final overlay causes `onOpenChange(false)`.
5. Repeated cleanup does not produce a negative-count transition or an extra callback.
6. An overlay outside a provider does not throw and does not invoke a surface callback.
7. Replacing the provider moves registration from the old surface to the new surface.
8. Updating `onOpenChange` uses the latest callback for later transitions.

A surface-level test should additionally verify that its movement policy pauses while the callback reports an open overlay and resumes according to the surface's own policy after the final overlay closes.

## Operational Guidance

- Wrap only the region whose movement can disrupt anchored overlays.
- Call `useReportOverlayOpen` with the overlay's actual open Boolean on every render; do not conditionally call the hook.
- Keep the surface callback focused on movement coordination, not overlay rendering.
- Let effect cleanup release the registration instead of manually maintaining a parallel count.
- Treat the callback as an aggregate transition signal, not an event stream for every overlay change.
- Prefer this coordination mechanism over dismissing overlays on every scroll event, especially for touch and momentum-scrolling surfaces.

## Source And Ownership

The documented implementation belongs to the OpenFrame OSS Library and is consumed by this frontend through `@flamingo-stack/openframe-frontend-core`. The source file contains the provider, context, hooks, and registry interface described here:

[OpenFrame OSS Library: `overlay-open-registry.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/overlay-open-registry.tsx)
