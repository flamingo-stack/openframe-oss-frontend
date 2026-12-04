# Hooks Ui Use In View

The Hooks Ui Use In View module provides a React hook for tracking whether a DOM element is currently visible in the viewport. It is implemented in the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The hook is designed for UI behavior that should remain active only while an element is visible, such as autoplaying media, looping demonstrations, and viewport-aware animations. It differs from a near-viewport or lazy-mount pattern because it tracks visibility in both directions: an element can enter the viewport and later become inactive when it leaves.

## Module Contents

The module is supplied by the `use-in-view.ts` source file in the OpenFrame Frontend Core library.

| Component | Kind | Responsibility |
| --- | --- | --- |
| `UseInViewOptions` | TypeScript interface | Configures the visibility threshold, viewport margin, and initial state. |
| `UseInViewResult<T>` | TypeScript interface | Defines the callback ref and two-way visibility result returned by the hook. |
| `useInView` | React hook | Owns the observed element, creates an `IntersectionObserver`, and derives `inView`. |

Source: [`use-in-view.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-in-view.ts)

## Role In The Frontend

The OpenFrame Frontend Core package provides reusable frontend hooks and UI primitives. Hooks Ui Use In View sits in the UI hooks layer and connects React component lifecycle state to the browser's `IntersectionObserver` API.

The application supplies a ref callback to an element. The hook observes that element after React commits it, evaluates the latest intersection entry against the configured threshold, and returns a boolean that components can use to start or stop visible-only work.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Hook["useInView Hook"]
    Hook --> Observer["IntersectionObserver"]
    Observer --> Browser["Browser Viewport"]
    Observer --> State["inView State"]
    State --> Behavior["Visible-Only UI Behavior"]
```

## Public API

### UseInViewOptions

`UseInViewOptions` is optional. Calling `useInView()` with no argument applies the defaults shown below.

| Option | Type | Default | Behavior |
| --- | --- | --- | --- |
| `threshold` | `number` | `0` | Minimum visible fraction. A value of `0` means any intersecting pixel is sufficient. |
| `rootMargin` | `string` | `'0px'` | CSS-style margin around the viewport used by the observer. |
| `initial` | `boolean` | `false` | Value returned before the observer reports, or when observation is unavailable. |

The threshold is interpreted primarily as a fraction of the target element. For an element taller than the viewport, the implementation also accepts the equivalent fraction of the viewport height, because the target cannot expose that fraction of its own height while constrained by the viewport.

### UseInViewResult

The hook returns a `UseInViewResult<T>` object:

| Property | Type | Description |
| --- | --- | --- |
| `ref` | `(node: T \| null) => void` | Callback ref to attach to the element that should be observed. |
| `inView` | `boolean` | `true` while the target satisfies the visibility test and `false` after it leaves or is not attached. |

The generic element type defaults to `HTMLElement`, but callers can specialize it for another DOM element type.

## Architecture And State Ownership

The hook separates element ownership from observer ownership. React state stores the current DOM node, while an effect creates and cleans up the observer for that node.

```mermaid
flowchart TD
    Ref["Callback Ref"] --> Node["Observed Node State"]
    Node --> Effect["Observer Effect"]
    Effect --> Create["Create IntersectionObserver"]
    Create --> Observe["Observe Current Node"]
    Observe --> Entries["Intersection Entries"]
    Entries --> Evaluate["Evaluate Ratio And Bounds"]
    Evaluate --> Seen["Last Seen State"]
    Seen --> Result["Derive inView"]
    Result --> Consumer["Component Behavior"]
    Effect --> Cleanup["Disconnect On Cleanup"]
```

### Why The Element Is Stored As State

The callback ref is the `setNode` state setter. When React attaches or detaches the ref, the node changes and the effect keyed on that node runs again. This gives the observer a clear lifecycle:

1. React assigns the DOM element to `ref`.
2. The node is stored in state.
3. The effect creates an observer and observes the node.
4. Intersection updates are recorded for that node.
5. Cleanup disconnects the observer when the node, threshold, or root margin changes.
6. A later node attachment creates a fresh observer.

This avoids coupling observer creation to the ref callback. The implementation notes that an observer created directly in the callback can be lost when React re-runs effects without re-attaching refs, such as during Fast Refresh or Activity visibility changes.

## Visibility Evaluation

The observer receives a set of thresholds at five-percent intervals rather than only the caller's requested threshold:

```text
0.00, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50,
0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 1.00
```

This produces more reliable updates during fast scrolling or layout rounding. With only one threshold, an observer can report just below that threshold and fail to report again at the expected moment. The five-percent step array gives the hook repeated opportunities to re-read the element's actual position.

For the latest observer entry, the hook computes two tests:

1. **Element test:** `intersectionRatio >= threshold`.
2. **Viewport test:** when a positive root height is available, the intersection rectangle's height is at least `rootBounds.height * threshold`.

The final result is true only when the entry is intersecting and at least one of those tests passes.

```mermaid
flowchart TD
    Entry["Latest Intersection Entry"] --> Intersect["isIntersecting?"]
    Entry --> ElementTest["intersectionRatio >= threshold"]
    Entry --> ViewportTest["intersectionRect Height >= Viewport Height * threshold"]
    Intersect --> Decision{{"Intersecting And Threshold Met?"}}
    ElementTest --> Decision
    ViewportTest --> Decision
    Decision -->|"Yes"| Visible["inView = true"]
    Decision -->|"No"| Hidden["inView = false"]
```

## Runtime Flow

The normal runtime sequence is:

```mermaid
sequenceDiagram
    participant Component
    participant Hook as useInView
    participant Observer as IntersectionObserver
    participant Viewport as Browser Viewport
    Component->>Hook: Attach ref to target element
    Hook->>Observer: Create observer with step thresholds
    Hook->>Observer: Observe target element
    Viewport-->>Observer: Report intersection entry
    Observer->>Hook: Evaluate latest entry
    Hook-->>Component: Return updated inView value
    Viewport-->>Observer: Report target leaving viewport
    Observer->>Hook: Set inView to false
    Hook-->>Component: Stop visible-only behavior
```

## Initial And Unsupported States

The returned value is intentionally conservative by default:

- If no element is attached, `inView` is `false`.
- If an element is attached but the observer has not reported yet, `inView` is `initial`.
- If `IntersectionObserver` is unavailable, the effect does not observe the node and `inView` remains `initial` for the attached element.
- If the observed element changes, a result previously associated with another node is not reused.

The default `initial: false` prevents visible-only work from starting before visibility is known. A caller may pass `initial: true` for decorative content that should continue moving when an observer is unavailable or has not reported.

## Typical Usage Pattern

Attach the returned ref to the element whose visible lifetime controls the behavior. The hook does not start or stop the behavior itself; the consuming component decides what `inView` means for its own work.

```tsx
import { useEffect } from 'react';
import { useInView } from '@flamingo-stack/openframe-frontend-core';

export function AutoAdvanceDemo() {
  const { ref, inView } = useInView<HTMLDivElement>({
    threshold: 0.6,
    rootMargin: '0px 0px -10% 0px',
  });

  useEffect(() => {
    if (!inView) return;

    // Start visible-only work here.
    return () => {
      // Stop or pause the work when the element leaves the viewport.
    };
  }, [inView]);

  return <div ref={ref}>Demo content</div>;
}
```

The example uses a TypeScript React code block because the module is a TypeScript React hook. The actual side effect, timer, animation, or media control belongs to the consuming component.

## Configuration Guidance

### Choosing A Threshold

Use `0` when any visible pixel should activate the behavior. Use a fractional value when the component should be meaningfully visible before work starts.

- `0`: activate as soon as the element intersects.
- `0.5`: require approximately half of the element, or the corresponding viewport height for a tall element.
- `1`: require full element visibility when the viewport can accommodate the element.

Higher thresholds reduce activation during brief edge intersections but may delay activation for large or tall elements.

### Choosing A Root Margin

`rootMargin` expands or contracts the observer's effective viewport. A positive margin can activate work before the element is visibly on screen. A negative margin requires the element to be farther inside the viewport before activation.

Because root margin affects the observer's intersection reports, it should be selected together with the threshold. It is not a replacement for the threshold: the threshold still controls the required visible fraction in the resulting intersection.

### Choosing An Initial Value

Keep `initial` at `false` when the behavior should wait for confirmed visibility. Use `true` only when a fallback behavior is preferable to waiting, for example a decorative animation that should not remain stopped if observation is unsupported.

## Lifecycle And Cleanup

The observer effect depends on `node`, `threshold`, and `rootMargin`. Any change to these values disconnects the existing observer and creates a new one with the current configuration.

Cleanup is handled by `observer.disconnect()`. This prevents stale observers from continuing to update state after a component unmounts, a target changes, or configuration changes.

The observer callback reads the last entry in the callback's entry list. If no entry is present, it returns without changing state. Each stored result includes the node that produced it, allowing the result calculation to reject stale visibility state from a previous element.

## Integration Boundaries

Hooks Ui Use In View has a small runtime boundary:

- **React:** provides `useEffect` and `useState` for lifecycle and node state.
- **Browser platform:** provides `IntersectionObserver`, `IntersectionObserverEntry`, intersection ratios, intersection rectangles, and root bounds.
- **OpenFrame Frontend Core:** publishes the hook and its TypeScript interfaces.
- **Application components:** attach the ref and interpret `inView` to control behavior.

It does not fetch data, call an API, persist state, or depend on application-specific stores.

```mermaid
flowchart LR
    React["React Lifecycle"] --> Hook["Hooks Ui Use In View"]
    Browser["IntersectionObserver API"] --> Hook
    Hook --> App["Application Components"]
    App --> UI["Autoplay, Animation, Or Deferred Work"]
```

## Failure Modes And Edge Cases

### No Intersection Observer

Server rendering, test environments, or older browsers may not provide `IntersectionObserver`. The hook safely skips observation. The returned state follows `initial` for an attached node and remains `false` when no node is attached.

### Fast Scrolling

Fast scrolling can skip the exact requested threshold. The fixed five-percent threshold steps reduce the chance that the hook remains stuck at an outdated value by providing intermediate observer notifications.

### Tall Elements

An element taller than the viewport may never expose the requested fraction of its own height. The viewport-height comparison allows the threshold to be satisfied based on the visible portion of the viewport.

### Node Replacement

When a ref moves from one element to another, the hook associates the recorded visibility with the node that produced it. The old node's result is not applied to the new node.

### Strict Or Repeated Effect Lifecycles

The observer is owned by the effect and recreated when React tears down and re-runs that effect. This keeps the hook recoverable across lifecycle patterns that do not necessarily invoke the ref callback again.

## Testing Considerations

Consumers should test both directions of visibility rather than only the first intersection:

1. Render a component with the hook.
2. Attach the ref to a target element.
3. Verify the initial result before an observer callback.
4. Emit an intersecting entry meeting the threshold.
5. Verify `inView` becomes `true`.
6. Emit a non-intersecting or below-threshold entry.
7. Verify `inView` becomes `false`.
8. Replace or detach the target and verify the detached result is `false`.
9. Test behavior when `IntersectionObserver` is undefined.
10. Change `threshold` or `rootMargin` and verify the old observer is disconnected.

Tests should also cover tall targets and entries with missing root bounds, since the viewport-based test is conditional on a positive root height.

## Maintenance Notes

When changing this module, preserve the following invariants unless the public contract is intentionally revised:

- Visibility is two-way, not fire-once.
- No attached node means `inView` is `false`.
- The default pre-observation state is `false`.
- Observer creation and cleanup are owned by an effect keyed to the observed node and configuration.
- The observer uses five-percent step thresholds for robust updates.
- The latest entry is evaluated using both element and viewport measurements.
- The returned visibility result is associated with the current node.

For implementation details and the authoritative source, consult the pinned source file in the OpenFrame Frontend Core repository linked above.
