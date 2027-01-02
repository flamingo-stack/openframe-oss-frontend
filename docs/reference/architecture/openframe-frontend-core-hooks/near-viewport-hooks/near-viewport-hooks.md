# Near Viewport Hooks

The Near Viewport Hooks module provides a React hook for deferring expensive content until its host element approaches the viewport. It is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module is designed for pages with many independently rendered items, such as media strips, cards, and grids. Instead of creating one `IntersectionObserver` per component, it shares one observer for each unique pair of `rootMargin` and `threshold` values.

## Module Responsibilities

Near Viewport Hooks has four primary responsibilities:

- Expose the `useNearViewport` React hook and its `UseNearViewportResult` contract.
- Detect when an attached element intersects an expanded viewport boundary.
- Convert the first qualifying intersection into a one-way `isNear` state transition.
- Share observers and subscriber bookkeeping across all hook instances using the same observer configuration.

The implementation is located in the OpenFrame OSS Library:

- [use-near-viewport.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-near-viewport.ts)

## Role in the Frontend

This module is a low-level UI performance primitive. A consuming component attaches the returned `ref` to the element that gates expensive work. The component can render a lightweight placeholder while `isNear` is `false`, then mount the heavy child after the element enters the configured lookahead area.

```tsx
function MediaCard() {
  const { ref, isNear } = useNearViewport('500px');

  return (
    <article ref={ref}>
      {isNear ? <HeavyMedia /> : <MediaPlaceholder />}
    </article>
  );
}
```

The hook does not fetch data, manage a cache, or control an animation lifecycle. It only provides the visibility gate. The consuming component owns the placeholder, the expensive child, and any cleanup associated with that child.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["React Consumer"] --> Hook["useNearViewport"]
    Hook --> State["isNear State"]
    Hook --> Ref["Callback Ref"]
    Ref --> Registry["WeakMap Subscriber Registry"]
    Ref --> ObserverMap["Observer Map"]
    ObserverMap --> Observer["Shared IntersectionObserver"]
    Observer --> Viewport["Viewport and Root Margin"]
    Observer --> Callback["Qualified Intersection Callback"]
    Callback --> State
    State --> Content["Heavy Content or Placeholder"]
```

### Shared Observer Registry

The module keeps two module-level registries:

- `observers`: a `Map<string, IntersectionObserver>` keyed by the serialized `rootMargin` and `threshold` pair.
- `subscribers`: a `WeakMap<Element, () => void>` that associates each observed element with its current state callback.

The observer key is generated as `${rootMargin}|${threshold}`. As a result, all hook instances with identical configuration share an observer, while instances with different margins or thresholds remain isolated.

The `WeakMap` is intentionally keyed by the element rather than by the React component. This keeps the subscription tied to the actual DOM target and avoids retaining detached elements through the subscriber registry.

## Core Components

### `UseNearViewportResult`

`UseNearViewportResult<T>` is the public result interface. The generic parameter extends `Element` and defaults to `HTMLElement`.

| Property | Type | Description |
|---|---|---|
| `ref` | `(node: T \| null) => void` | Callback ref to attach to the element whose proximity should be observed. |
| `isNear` | `boolean` | Starts as `false` and becomes `true` after the first qualifying intersection. It never returns to `false` during that hook instance's lifetime. |

### `useNearViewport`

The hook signature is:

```typescript
function useNearViewport<T extends Element = HTMLElement>(
  rootMargin: string = NEAR_VIEWPORT_ROOT_MARGIN,
  threshold: number = 0,
): UseNearViewportResult<T>
```

The parameters are:

| Parameter | Default | Description |
|---|---:|---|
| `rootMargin` | `500px` | CSS-style margin around the viewport. A positive margin starts observation before the element is visibly on screen. |
| `threshold` | `0` | Fraction of the target that must be visible before the gate opens. `0` accepts any overlap, while `0.5` requires approximately half of the element to be visible. |

### `NEAR_VIEWPORT_ROOT_MARGIN`

`NEAR_VIEWPORT_ROOT_MARGIN` is the exported single source of truth for the default lookahead distance. Its value is `500px`.

The source notes that related two-way observers in media strip implementations use the same distance even though those observers have different mount and unmount semantics. This keeps the meaning of “near the viewport” consistent across related UI behavior.

## Intersection Processing

The observer callback processes every entry independently:

1. Ignore entries for which `isIntersecting` is false.
2. Require `intersectionRatio` to meet `threshold`, allowing a small `0.01` tolerance for sub-pixel and floating-point rounding.
3. Re-read the subscriber callback from the `WeakMap` at callback time.
4. Invoke the callback only when a current subscriber exists.
5. Unobserve the target and remove its subscriber after the first qualifying intersection.

```mermaid
flowchart TD
    Entry["Intersection Entry"] --> Intersects{{"Is Intersecting?"}}
    Intersects -->|"No"| Ignore["Ignore Entry"]
    Intersects -->|"Yes"| Ratio{{"Ratio Meets Threshold?"}}
    Ratio -->|"No"| Wait["Remain Observed"]
    Ratio -->|"Yes"| Lookup["Read Current Subscriber"]
    Lookup --> Subscriber{{"Subscriber Exists?"}}
    Subscriber -->|"No"| SafeExit["Exit Safely"]
    Subscriber -->|"Yes"| Notify["Set isNear to True"]
    Notify --> Unobserve["Unobserve Target"]
    Unobserve --> Remove["Delete Subscriber"]
```

### Explicit Threshold Enforcement

The implementation does not rely solely on `isIntersecting`. The browser can report an intersection when any portion of an element overlaps the root, even when the configured threshold is greater than zero. The explicit ratio comparison prevents a target from opening its gate prematurely.

The comparison is effectively:

```typescript
entry.isIntersecting &&
  entry.intersectionRatio >= threshold - THRESHOLD_EPSILON
```

For the default threshold of `0`, the ratio check does not narrow the result because the intersection flag is the meaningful gate. For positive thresholds, the epsilon compensates for an exact boundary landing slightly below the requested ratio.

## Lifecycle and Strict Mode Safety

The callback ref handles both registration and replacement:

- When React supplies a new node, the previous node is unsubscribed and unobserved.
- When React supplies `null`, the current node is removed from the registry and observer.
- When a node is registered, the hook creates or reuses the observer for its configuration and starts observing the node.

The cleanup path uses the current element and checks the subscriber registry before removing it. The source also documents an identity-oriented cleanup strategy for React Strict Mode, where development mode can perform a mount, cleanup, and remount sequence. This prevents cleanup from removing a subscription that a later mount has already established.

The observer callback performs a second race-safety check by looking up the callback immediately before invocation. If an observer notification arrives after unmount cleanup, no stale callback is called.

```mermaid
sequenceDiagram
    participant React as React Component
    participant Hook as Near Viewport Hook
    participant Registry as Subscriber Registry
    participant IO as Shared Observer

    React->>Hook: Attach callback ref with element
    Hook->>Registry: Register element callback
    Hook->>IO: Observe element
    IO-->>Hook: Intersection entry
    Hook->>Registry: Re-read current callback
    Hook-->>React: Set isNear to true
    Hook->>IO: Unobserve element
    Hook->>Registry: Delete element callback
    React->>Hook: Detach callback ref or unmount
    Hook->>Registry: Remove remaining subscription if present
    Hook->>IO: Unobserve remaining element
```

## First-Intersection Semantics

Near Viewport Hooks is intentionally one-way. Once a target qualifies, the hook sets `isNear` to `true`, unobserves the element, and removes its subscriber. It does not set the state back to `false` when the element leaves the viewport.

This behavior is suitable for mount-on-approach scenarios where content should remain mounted after it has been reached. It is not suitable for virtualization or visibility-driven unmounting that must respond to both entering and leaving the viewport.

To observe an element again, callers must create a new hook instance by unmounting and remounting the consuming component. A caller that needs two-way behavior must use a separate observer strategy or extend the hook with different semantics.

## Browser and Test-DOM Fallback

When `IntersectionObserver` is unavailable, the callback ref immediately sets `isNear` to `true`. This fallback avoids permanently hiding content in older browsers, server-like environments, or test DOM implementations where the browser API is not provided.

The fallback treats the gated content as the safe default: if proximity cannot be measured, the application renders the content rather than leaving a permanent placeholder.

## Data and Control Flow

```mermaid
flowchart LR
    Config["rootMargin and threshold"] --> Key["Stable Observer Key"]
    Key --> Reuse{{"Observer Already Exists?"}}
    Reuse -->|"Yes"| Shared["Reuse Shared Observer"]
    Reuse -->|"No"| Create["Create IntersectionObserver"]
    Create --> Shared
    Element["DOM Element"] --> Register["Register Callback"]
    Shared --> Observe["Observe Element"]
    Register --> Observe
    Observe --> Intersection["Browser Reports Intersection"]
    Intersection --> Validate["Validate Intersection and Ratio"]
    Validate --> Gate["Set isNear to True"]
    Gate --> Render["Render Heavy Content"]
    Gate --> Stop["Unobserve and Remove Subscriber"]
```

## Configuration Guidance

### Choosing `rootMargin`

- Use the default `500px` for general media and card preloading.
- Use a larger positive margin when the expensive content needs more startup time or network lead time.
- Use `0px` when the content should mount only after it is strictly on screen.
- Keep equivalent use cases on the same margin value so they can share an observer.

### Choosing `threshold`

- Use `0` when any overlap is enough to begin work.
- Use a fractional value such as `0.5` when meaningful visibility is required before mounting.
- Remember that the threshold is evaluated against the visible fraction of the target, not the distance from the viewport.
- Avoid changing the configuration object or values unnecessarily. A changed margin or threshold selects a different observer registry entry and causes the callback ref to resubscribe.

## Performance Characteristics

The module reduces observer allocation on dense pages by maintaining one observer per unique configuration instead of one observer per component. Each target still has an independent subscriber and is unobserved immediately after its first qualifying event.

The principal performance characteristics are:

- Observer creation is amortized across all subscribers sharing a configuration.
- Subscriber lookup is constant-time through a `WeakMap`.
- A target is observed only until it first qualifies.
- A positive root margin allows expensive work to begin before visible rendering is required.
- The fallback favors rendering over a permanently blocked gate when observation is unavailable.

The observer map itself remains module-scoped for the lifetime of the loaded module. Observers are reused by key and are not removed when their last target is unobserved. This is a deliberate trade-off that keeps future registrations inexpensive and retains only the small observer objects associated with configurations that have been used.

## Integration Boundaries

Near Viewport Hooks is part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by this repository. The application owns the component that calls the hook, while the library owns observer sharing, threshold validation, lifecycle cleanup, and the exported default margin.

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] --> Package["openframe-frontend-core Package"]
    Package --> Module["Near Viewport Hooks"]
    Module --> Browser["IntersectionObserver API"]
    Module --> React["React State and Callback Ref APIs"]
    App --> UI["Placeholder and Heavy Content"]
    Module --> UI
```

No network endpoint, persistence layer, or server-side contract is involved in this module. Its only external runtime dependencies are React and the browser's `IntersectionObserver` capability.

## Testing and Troubleshooting Considerations

When testing a consumer, provide an `IntersectionObserver` mock if the test needs to exercise the observed path. The implementation's fallback path should also be tested by removing or undefining the API and verifying that `isNear` becomes `true`.

Useful behaviors to verify include:

- The default margin is `500px`.
- A custom margin and threshold are passed to the observer constructor.
- A below-threshold intersection does not open the gate.
- A qualifying intersection opens the gate once and unobserves the target.
- A late observer callback after unmount does not call a stale state setter.
- Replacing the callback-ref node removes the old subscription and observes the new node.
- Multiple hook instances with the same configuration reuse one observer.
- Different configuration pairs create separate observers.
- The hook remains safe during React Strict Mode's development remount cycle.

## Summary

Near Viewport Hooks provides a shared, one-way viewport proximity gate for expensive React content. Its central design decisions are observer sharing by configuration, explicit threshold enforcement, first-intersection teardown, Strict Mode-safe cleanup, and an eager fallback when `IntersectionObserver` is unavailable. The result is a small reusable primitive that supports responsive media and card rendering without requiring each component to manage its own observer lifecycle.