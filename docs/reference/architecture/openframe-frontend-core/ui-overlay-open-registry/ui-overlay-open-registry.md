# Ui Overlay Open Registry

The Ui Overlay Open Registry module coordinates transient overlays, such as menus and popovers, with the surface that owns them. It provides a small React context and lifecycle-based registration mechanism that tells a surface when at least one overlay is open.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by the OpenFrame OSS Frontend application. Its primary purpose is behavioral coordination: a scrolling or streaming surface can pause movement while an anchored overlay is visible, then resume or catch up after the overlay closes.

## Purpose And Scope

An anchored overlay depends on the position of its trigger. If the underlying surface continues moving while the overlay is open, the trigger can move away from the overlay's visual position. This is particularly relevant to chat or streaming interfaces where new content changes the transcript height and automatic scrolling follows the bottom.

The Ui Overlay Open Registry module separates that concern into two responsibilities:

- A surface owns a registry and receives only the transitions between no open overlays and one or more open overlays.
- An overlay reports its current open state without needing to know how the surface implements scrolling, layout suspension, or catch-up behavior.

The registry does not render an overlay, manage focus, dismiss an overlay, or implement scrolling. It only tracks registrations within one provider scope.

## Architecture Overview

```mermaid
flowchart TD
    Surface["Surface With Moving Ground"] --> Provider["OverlayOpenRegistryProvider"]
    Provider --> Context["OverlayOpenRegistryContext"]
    Context --> Hook["useReportOverlayOpen"]
    Hook --> OverlayA["Overlay A"]
    Hook --> OverlayB["Overlay B"]
    Provider --> Callback["onOpenChange Callback"]
    Callback --> SurfacePolicy["Surface Movement Policy"]
```

The provider establishes a surface boundary. Descendant overlays access the registry through React context. Each overlay contributes one registration while its `open` value is true. The provider reports `true` when the first registration is acquired and `false` when the last registration is released.

## Components And Responsibilities

### `OverlayOpenRegistry`

`OverlayOpenRegistry` is the context-facing contract. It exposes one operation:

- `acquire(): () => void` registers one open overlay and returns an idempotent release function.

The returned release function is intentionally part of the contract. Registration is tied to an overlay effect, so cleanup can release exactly the registration created by that effect.

### `OverlayOpenRegistryContext`

`OverlayOpenRegistryContext` is created with a `null` default. This makes the registry optional. Components can call the reporting hook in reusable code without requiring every caller to add a provider.

When no provider exists, the context value is `null`, and reporting an open state has no effect.

### `useOverlayOpenRegistry`

`useOverlayOpenRegistry` reads the nearest registry from context and returns either:

- the surrounding `OverlayOpenRegistry`, or
- `null` when the overlay is outside a provider.

This hook is useful when a component needs direct access to the registry contract. Most overlays should use `useReportOverlayOpen` instead.

### `useReportOverlayOpen`

`useReportOverlayOpen(open)` reports an overlay's open state to the nearest provider.

The hook uses an effect with `open` and `registry` as dependencies:

- When `open` is false, it does not acquire a registration.
- When `open` becomes true and a provider exists, it acquires one registration.
- When `open` becomes false, or the component unmounts, the effect cleanup releases the registration.
- When no provider exists, the hook remains inert.

The hook is safe to call unconditionally from an overlay component. The overlay does not need conditional hook invocation based on whether it happens to be rendered inside a registered surface.

### `OverlayOpenRegistryProvider`

`OverlayOpenRegistryProvider` owns the count for one surface. Its props are:

| Prop | Type | Description |
| --- | --- | --- |
| `onOpenChange` | `(hasOpenOverlay: boolean) => void` | Optional callback invoked only when the aggregate state changes between zero and nonzero. |
| `children` | `ReactNode` | The surface content and its overlay descendants. |

The provider keeps the count in a ref rather than React state. This prevents count changes from re-rendering the provider's descendants. The provider's context value is also created with `useMemo` and remains referentially stable for its lifetime.

## Registration Lifecycle

The following sequence describes the normal lifecycle for one overlay. The provider observes the aggregate state, not individual overlay updates.

```mermaid
sequenceDiagram
    participant Surface
    participant Provider
    participant Overlay
    participant Registry
    Surface->>Provider: Render provider with callback
    Provider-->>Overlay: Provide stable registry
    Overlay->>Registry: Report open state as true
    Registry->>Provider: Acquire one registration
    Provider->>Surface: Callback true on zero to one
    Overlay->>Registry: Report open state as false or unmount
    Registry->>Provider: Release registration
    Provider->>Surface: Callback false on one to zero
```

For multiple overlays, the first open overlay causes the `false` to `true` transition. Additional overlays increase the internal count but do not cause additional callback calls. The callback changes back to `false` only after the final open overlay releases its registration.

## State And Data Flow

The count is surface-scoped and follows this state model:

```mermaid
flowchart LR
    Closed["No Open Overlays"] -->|"First acquire"| Open["One Or More Open Overlays"]
    Open -->|"Additional acquire"| Open
    Open -->|"Release While Others Remain"| Open
    Open -->|"Final release"| Closed
    Closed -->|"onOpenChange false"| IdlePolicy["Normal Surface Movement"]
    Open -->|"onOpenChange true"| HeldPolicy["Hold Surface Movement"]
```

The provider does not expose the numeric count through the callback. Consumers receive the boolean aggregate state and can decide what to do with it. For example, a chat surface can stop automatic bottom-following while the state is true and reconcile its position when the state becomes false.

## React Lifecycle Details

### Effect-Based Acquisition

Registration occurs in an effect rather than during render. This aligns acquisition and release with committed component lifecycles and avoids changing the registry during speculative renders.

The provider updates its callback ref in an effect after each commit. The registry object itself is created once, while the callback reference can change without replacing the context value. This allows a parent to provide a new callback identity without forcing overlay consumers to re-render solely because the callback changed.

### Strict Mode Safety

Each acquisition returns a release closure with a private `released` flag. Calling that release more than once has no effect. This protects the count from becoming negative when development behavior exercises effect setup and cleanup more than once.

The guard also makes cleanup robust against accidental duplicate release paths. A registration contributes at most one decrement, and a zero transition can be emitted only when the count actually reaches zero.

### Stable Context Value

The provider stores its counter in `countRef` and constructs the registry with `useMemo([])`. As a result, the context value remains stable while registrations change. Registration changes invoke the surface callback but do not turn the count into provider state that propagates renders through every overlay.

This design is important for surfaces containing many interactive descendants or high-frequency content updates. The registry is a coordination signal, not display state.

## Integration Pattern

A moving surface should wrap the relevant region with `OverlayOpenRegistryProvider` and use the callback to control its movement policy. Overlay components inside that region should call `useReportOverlayOpen(open)`.

```tsx
import {
  OverlayOpenRegistryProvider,
  useReportOverlayOpen,
} from '@flamingo-stack/openframe-frontend-core';

function AnchoredMenu({ open }: { open: boolean }) {
  useReportOverlayOpen(open);
  return null;
}

function Surface() {
  return (
    <OverlayOpenRegistryProvider
      onOpenChange={(hasOpenOverlay) => {
        // Pause or resume surface movement here.
        void hasOpenOverlay;
      }}
    >
      <AnchoredMenu open={true} />
    </OverlayOpenRegistryProvider>
  );
}
```

The example illustrates the contract rather than prescribing a particular surface policy. The callback should be connected to the owning surface's existing movement or auto-scroll behavior. The overlay itself should continue to own its normal open state and rendering.

## Scope And Nesting

A provider tracks only registrations made through its own context scope. An overlay reports to the nearest provider, so separate surfaces can coordinate independently. This prevents an open menu in one panel from suppressing movement in an unrelated panel.

When providers are nested, an overlay reports to the closest provider. Applications should place a provider around the smallest surface that needs the signal, unless a larger shared surface intentionally owns the movement policy.

## Behavioral Guarantees

The implementation provides the following guarantees:

- No provider means no behavior change for the overlay.
- Closed overlays do not acquire registrations.
- Each active overlay contributes one registration.
- The callback fires only for aggregate transitions from zero to nonzero and from nonzero to zero.
- Multiple open overlays do not create callback chatter for every acquire or release.
- A release is idempotent.
- The registry context value remains stable while the internal count changes.
- The provider does not prescribe what the surface does when an overlay opens or closes.

## Operational Considerations

### Surface Selection

Register overlays only with the surface whose movement can detach them from their triggers. A global provider may pause too much of the application, while a provider that is too narrow may not control the relevant scrolling behavior.

### Callback Semantics

Treat `onOpenChange(true)` as an aggregate suspension signal, not as an event identifying a particular overlay. Likewise, `onOpenChange(false)` means that no registered overlay remains open in that provider scope.

### Overlay State Ownership

The registry should mirror the overlay's existing `open` state. It should not become a second source of truth for whether the overlay is visible. This keeps rendering, dismissal, focus management, and registry reporting separate.

### Unmounting

Unmounting an open overlay runs the reporting effect cleanup and releases its registration. A surface therefore does not need to manually clear the registry when descendants disappear.

## Dependency And Source Information

The Ui Overlay Open Registry module is implemented in the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The OpenFrame OSS Frontend consumes that artifact through the pinned package preview reference recorded for the application.

The verified implementation source is [`overlay-open-registry.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/overlay-open-registry.tsx).

## Summary

The Ui Overlay Open Registry module is a deliberately small coordination layer between anchored overlays and moving surfaces. Providers aggregate overlay lifecycles, hooks report open state, and a surface callback receives only meaningful zero-to-one and one-to-zero transitions. By keeping the registry optional, effect-based, idempotent, and referentially stable, the module improves overlay anchoring without imposing rendering or scrolling policy on reusable UI components.
