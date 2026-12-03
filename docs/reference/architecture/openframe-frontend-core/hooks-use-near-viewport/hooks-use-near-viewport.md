# Hooks Use Near Viewport

The Hooks Use Near Viewport module provides a React hook for deferring expensive work until an element is close to the browser viewport. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend applications.

The hook combines a callback ref with a one-shot visibility state. Components attach the returned `ref` to a DOM element and render a lightweight fallback until `isNear` becomes `true`. A shared `IntersectionObserver` is reused for each unique combination of `rootMargin` and `threshold`, which keeps large lists and grids from creating one observer per item.

Implementation source: [use-near-viewport.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-near-viewport.ts)

## Purpose And Scope

Hooks Use Near Viewport addresses a common rendering problem in media-heavy or virtualized-looking interfaces: mounting every expensive child immediately can increase startup work, memory use, network requests, and layout cost. The module provides a small gating primitive rather than a complete virtualization system.

The module is responsible for:

- Registering a target element with an `IntersectionObserver`.
- Sharing observers among hook instances with the same observer configuration.
- Opening the render gate once the target is sufficiently near the viewport.
- Handling callback-ref changes and component cleanup.
- Falling back to immediate activation when `IntersectionObserver` is unavailable.

The module does not remove content after it leaves the viewport, implement two-way mount and unmount behavior, or manage data fetching itself.

## Architecture Overview

The implementation has two levels of shared state:

- An observer map stores one `IntersectionObserver` for each `rootMargin` and `threshold` pair.
- A subscriber `WeakMap` associates each observed element with the callback that opens that element's gate.

Each hook instance owns its current element reference and its `isNear` state, while the observer and subscriber registries are shared at module scope.

```mermaid
flowchart TD
    HookInstance["Hook instance"] --> CallbackRef["Callback ref"]
    CallbackRef --> SubscriberMap["Element subscriber map"]
    CallbackRef --> ObserverLookup["Observer lookup"]
    ObserverLookup --> ObserverMap["Shared observer map"]
    ObserverMap --> IntersectionObserver["IntersectionObserver"]
    IntersectionObserver --> CallbackRef
    CallbackRef --> NearState["isNear state"]
    NearState --> HeavyContent["Deferred content"]
```

## Core Components

### UseNearViewportResult

`UseNearViewportResult<T>` is the result shape returned by `useNearViewport`.

| Property | Type | Description |
| --- | --- | --- |
| `ref` | `(node: T \| null) => void` | Callback ref to attach to the element whose proximity should open the gate. |
| `isNear` | `boolean` | Starts as `false` and becomes `true` after the target satisfies the observer conditions. It does not return to `false`. |

The generic element type defaults to `HTMLElement` and can be narrowed to another `Element` subtype when a caller needs a more specific ref type.

### useNearViewport

```typescript
function useNearViewport<T extends Element = HTMLElement>(
  rootMargin?: string,
  threshold?: number,
): UseNearViewportResult<T>
```

#### Parameters

| Parameter | Default | Description |
| --- | --- | --- |
| `rootMargin` | `NEAR_VIEWPORT_ROOT_MARGIN` | CSS-style margin around the viewport used as lookahead space. |
| `threshold` | `0` | Fraction of the target that must be visible before the gate opens. |

Typical configurations include:

- `useNearViewport()` for the module default of `500px` lookahead and any positive intersection.
- `useNearViewport('1000px')` for earlier preparation of large or slow media.
- `useNearViewport('0px')` for strict viewport proximity.
- `useNearViewport('500px', 0.5)` when at least half of the target must be visible.

### NEAR_VIEWPORT_ROOT_MARGIN

`NEAR_VIEWPORT_ROOT_MARGIN` is the exported default margin constant, currently set to `500px`. It is the shared source of truth for the default meaning of “near viewport” in this hook and for related raw two-way observers in the library's media surfaces.

## Observer Reuse

The observer key is formed from the exact `rootMargin` string and numeric `threshold`:

```typescript
`${rootMargin}|${threshold}`
```

When a hook instance registers a target, it looks up the corresponding observer. If no observer exists, the module creates one with the requested configuration and stores it in the module-level map. Subsequent hook instances with the same pair reuse that observer.

This produces the following relationship:

```mermaid
flowchart LR
    MarginA["500px, 0"] --> ObserverA["Shared observer A"]
    MarginB["500px, 0.5"] --> ObserverB["Shared observer B"]
    MarginC["1000px, 0"] --> ObserverC["Shared observer C"]
    CardOne["Card one"] --> MarginA
    CardTwo["Card two"] --> MarginA
    CardThree["Card three"] --> MarginA
    CardFour["Card four"] --> MarginB
```

Observer instances are not explicitly disconnected or removed from the map. The map therefore retains one observer per configuration for the lifetime of the JavaScript module instance. Element subscriptions are stored in a `WeakMap`, so subscriber entries do not keep detached elements alive.

## Intersection Processing

The observer callback processes every delivered entry in these stages:

1. Ignore entries whose `isIntersecting` value is false.
2. Compare `intersectionRatio` with the requested threshold.
3. Allow a small `0.01` tolerance to avoid rejecting an exact threshold because of sub-pixel or floating-point rounding.
4. Look up the target's current subscriber callback.
5. If a callback is still registered, set the hook's state to `true`.
6. Unobserve the target and remove its subscriber entry.

The explicit ratio check is important because `isIntersecting` represents any positive overlap, while callers may request a higher threshold. The hook requires both positive intersection and the requested ratio, subject to the tolerance.

```mermaid
flowchart TD
    Entry["Observer entry"] --> Intersecting{"Intersecting?"}
    Intersecting -->|"No"| Ignore["Ignore entry"]
    Intersecting -->|"Yes"| Ratio{"Ratio meets threshold?"}
    Ratio -->|"No"| Wait["Remain subscribed"]
    Ratio -->|"Yes"| Subscriber{"Subscriber still registered?"}
    Subscriber -->|"No"| IgnoreLate["Ignore late callback"]
    Subscriber -->|"Yes"| Open["Set isNear to true"]
    Open --> Stop["Unobserve target"]
    Stop --> Remove["Delete subscriber"]
```

## Lifecycle And Cleanup

The returned callback ref owns subscription changes:

- When it receives an element, it stores the element, registers a subscriber, and starts observing it.
- When it receives `null`, it removes the previous element's subscription and stops observing it.
- When it receives a different element, it cleans up the old element before registering the new one.
- When the component unmounts, the effect cleanup removes the current element from the subscriber map and observer.

The observer callback re-reads the subscriber map at notification time. If an intersection notification arrives after cleanup, no callback is invoked for the removed element. This protects against late observer notifications during unmount and remount transitions.

The hook's state is one-way. Once `isNear` is true, scrolling the element away does not reset it, and the target is no longer observed after the first successful activation.

## Fallback Behavior

If `IntersectionObserver` is not defined, the callback ref immediately sets `isNear` to `true`. This avoids permanently hiding the real content in older browsers, restricted test environments, or DOM implementations that do not provide the API.

The fallback intentionally favors availability over deferred rendering: without an observer, the module cannot determine proximity, so it activates the content rather than leaving the gate closed indefinitely.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Component
    participant Hook
    participant Registry
    participant Browser
    Component->>Hook: Call useNearViewport()
    Hook-->>Component: Return ref and isNear=false
    Component->>Hook: Attach ref to target element
    Hook->>Registry: Register callback for target
    Registry->>Browser: Observe target with shared observer
    Browser-->>Registry: Deliver intersection entry
    Registry->>Registry: Check intersection and threshold
    Registry->>Hook: Invoke target callback
    Hook-->>Component: Update isNear=true
    Registry->>Browser: Unobserve target
    Component->>Component: Render deferred content
```

## Usage Pattern

A component normally renders a placeholder while `isNear` is false and mounts the expensive child after activation.

```tsx
function MediaCard() {
  const { ref, isNear } = useNearViewport('500px')

  return (
    <article ref={ref}>
      {isNear ? <HeavyMedia /> : <MediaPlaceholder />}
    </article>
  )
}
```

The observed element should be a stable wrapper that occupies the intended layout space. Giving the wrapper predictable dimensions helps prevent layout shifts when the deferred content mounts.

## Design Decisions And Constraints

### One-Shot Activation

The one-shot contract is appropriate for content that should remain mounted after it has been prepared, such as video cards, image-heavy panels, and expensive interactive children. It avoids repeatedly mounting and unmounting content while a user scrolls back and forth.

Callers that need repeated activation must unmount and remount the hook or use a separate two-way observer implementation. This hook should not be treated as a visibility boolean.

### Shared Observer Scope

Sharing is keyed by both margin and threshold, so different visibility policies do not interfere with one another. A caller that constructs semantically equivalent but textually different margin strings may create separate observers; use consistent margin formatting when reuse matters.

### Target Subscription Scope

Each element can have one subscriber entry in the module-level `WeakMap`. The hook is designed for one active gate subscription per target element. Reusing the same DOM element for multiple independent hook instances is not a supported composition pattern because the later subscription can replace the earlier callback.

### Threshold Tolerance

The `0.01` epsilon is applied to the explicit ratio comparison. It does not change the browser observer configuration; it only prevents a near-exact ratio from being rejected after browser rounding. With a threshold of `0`, the ratio check does not impose a meaningful additional restriction beyond `isIntersecting`.

## Integration In OpenFrame OSS Frontend

Hooks Use Near Viewport is not a local application service and does not make network requests. It is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` dependency, pinned in this repository to the package preview version `0.0.977`.

Its integration boundary is the browser DOM and React lifecycle:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame frontend core package"]
    CorePackage --> Hook["Hooks Use Near Viewport"]
    Hook --> Dom["Browser IntersectionObserver"]
    Hook --> React["React state and lifecycle"]
```

The hook has no dependency on application routing, authentication, GraphQL, NATS, or backend APIs. It can therefore be used as a presentation-layer primitive wherever a component needs viewport-proximity gating.

## Testing And Maintenance Considerations

Tests and callers should verify the observable contract rather than the internal registry implementation:

- `isNear` begins as `false` when an observer is available.
- A qualifying intersection changes `isNear` to `true`.
- A below-threshold intersection does not open the gate.
- A non-intersecting entry does not open the gate.
- The target is unobserved after activation.
- Unmounting or replacing the ref removes the old subscription.
- The no-`IntersectionObserver` environment activates immediately.
- A late notification after cleanup does not invoke a stale subscriber.
- The state remains `true` after later non-intersection events.

When changing the implementation, preserve the shared observer key semantics, the explicit threshold check, and the fallback behavior unless the public contract is intentionally revised. Changes to `NEAR_VIEWPORT_ROOT_MARGIN` affect the default preparation distance for every caller that omits `rootMargin`.

## Summary

Hooks Use Near Viewport is a lightweight, one-shot activation hook for expensive viewport-adjacent content. Its central optimization is a module-level observer pool keyed by `rootMargin` and `threshold`. Its central safety properties are cleanup on ref changes and unmount, a subscriber lookup at notification time, explicit threshold enforcement, and immediate activation when the browser cannot provide `IntersectionObserver`.
