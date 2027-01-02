# Ui In View Hooks

The Ui In View Hooks module provides a React hook for tracking whether an element is currently visible in the browser viewport. It is supplied by the OpenFrame Frontend Core library and consumed by OpenFrame applications through the `@flamingo-stack/openframe-frontend-core` artifact.

Unlike a fire-once near-viewport primitive, the hook reports both visibility transitions: it becomes `true` when the element enters view and returns to `false` when the element leaves. This makes it suitable for behavior that should run only while content is visible, such as autoplay, looping demonstrations, and viewport-scoped work.

## Module Scope

The module contains one hook and two public TypeScript interfaces:

- `UseInViewOptions` configures visibility thresholds, viewport margins, and the pre-observation value.
- `UseInViewResult<T>` exposes a React ref callback and the current `inView` state.
- `useInView<T>()` owns the element reference, creates an `IntersectionObserver`, and translates observer entries into the result state.

The implementation is located in the OpenFrame OSS Library:

[`use-in-view.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-in-view.ts)

## Architecture Overview

Ui In View Hooks is a small client-side adapter around the browser `IntersectionObserver` API. React state supplies the observed element, an effect owns the observer lifecycle, and the observer callback converts intersection data into the public boolean state.

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useInView Hook"]
    Hook --> RefState["Observed Element State"]
    RefState --> Effect["React Effect"]
    Effect --> Observer["IntersectionObserver"]
    Observer --> Callback["Intersection Callback"]
    Callback --> Visibility["inView Boolean"]
    Visibility --> Consumer
```

The module does not fetch data, mutate application records, or publish events. Its output is local UI state derived from the browser's intersection measurements.

## Public API

### `UseInViewOptions`

`useInView` accepts an optional options object:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `threshold` | `number` | `0` | Required visible fraction. A value of `0.6` requires at least 60% of the element, or 60% of the viewport height for an element that cannot expose that fraction of itself. |
| `rootMargin` | `string` | `'0px'` | CSS-style margin around the observer viewport. Positive margins can make an element count as visible before it reaches the viewport; negative margins narrow the effective area. |
| `initial` | `boolean` | `false` | Value returned before the observer reports for the current element, or when observation is unavailable. This is useful when a decorative behavior should proceed even if no observer can report. |

The hook does not validate or normalize these values. The `threshold` and `rootMargin` values are passed into the observer configuration, while the threshold is also used by the callback's visibility calculation.

### `UseInViewResult<T>`

The return value has two fields:

| Field | Type | Description |
| --- | --- | --- |
| `ref` | `(node: T \| null) => void` | Callback ref to attach to the element that should be observed. |
| `inView` | `boolean` | `true` while the element satisfies the intersection requirements and `false` after it leaves view. |

`T` extends `Element` and defaults to `HTMLElement`, allowing the hook to be used with HTML elements as well as other DOM element types.

### `useInView<T>()`

The hook signature is:

```typescript
function useInView<T extends Element = HTMLElement>(
  options?: UseInViewOptions,
): UseInViewResult<T>
```

A typical consumer attaches `ref` to the target element and uses `inView` to gate a visibility-dependent behavior:

```tsx
import { useInView } from '@flamingo-stack/openframe-frontend-core'

function DemoPanel() {
  const { ref, inView } = useInView<HTMLDivElement>({
    threshold: 0.6,
    rootMargin: '0px',
  })

  return (
    <div ref={ref} data-in-view={inView}>
      {inView ? 'Active while visible' : 'Paused outside the viewport'}
    </div>
  )
}
```

The hook reports visibility; it does not itself start, stop, mount, or unmount the consumer's behavior. The consumer decides what `inView` controls.

## Visibility Semantics

### Element And Viewport Thresholds

For each observer entry, the callback checks two possible measurements:

1. **Element fraction:** `intersectionRatio` must be greater than or equal to `threshold`.
2. **Viewport fraction:** when `rootBounds.height` is available, the intersection rectangle's height must be at least `rootBounds.height * threshold`.

The final state also requires `entry.isIntersecting` to be true. The viewport-height fallback handles elements taller than the viewport. Such an element may never expose the requested fraction of its own height, even when a threshold based on the viewport's visible height is satisfied.

```mermaid
flowchart TD
    Entry["Intersection Entry"] --> Intersecting{"isIntersecting?"}
    Intersecting -->|"No"| Hidden["inView = false"]
    Intersecting -->|"Yes"| ElementCheck["intersectionRatio >= threshold"]
    ElementCheck --> ViewportCheck["intersection height >= viewport height times threshold"]
    ViewportCheck --> Visible["inView = element check OR viewport check"]
```

At the default threshold of `0`, any intersecting pixel can qualify. A positive threshold requires the configured fraction according to the two checks above.

### Two-Way Tracking

The result follows the element in both directions:

- An entry that satisfies the intersection rules sets `inView` to `true`.
- An entry that no longer satisfies them sets `inView` to `false`.
- If the element is removed from the ref, the public result immediately becomes `false`.

This behavior distinguishes `useInView` from a fire-once near-viewport pattern. It is appropriate when continued visibility matters, rather than only the first approach to the viewport.

## Observer Configuration

### Five-Percent Reporting Steps

The observer is configured with a fixed list of 21 thresholds from `0` through `1` in increments of `0.05`. The requested `threshold` is not the only threshold supplied to the browser.

```typescript
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20)
```

Using these steps makes the hook re-read the element's current intersection state as visibility changes. With only one threshold, a fast scroll or layout rounding could produce a report just below the requested point and leave the state stale until that threshold is crossed again. The step list gives the observer additional reporting points during the transition.

### Root Margin

`rootMargin` is passed directly to `IntersectionObserver`. It changes the effective observation boundary without changing the element's measured intersection ratio. This allows callers to define an early-entry or late-exit region around the viewport while retaining the same threshold interpretation.

## Lifecycle And State Model

The hook uses two pieces of React state:

- `node` stores the current element assigned through the callback ref.
- `seen` stores the most recent `{ node, inView }` observation.

The observer is created inside an effect keyed by `node`, `threshold`, and `rootMargin`. The effect observes the current node and disconnects the observer during cleanup or whenever one of those dependencies changes.

```mermaid
stateDiagram-v2
    [*] --> NoElement
    NoElement --> Waiting: ref receives element
    Waiting --> Visible: observer reports qualifying entry
    Waiting --> Hidden: observer reports non-qualifying entry
    Visible --> Hidden: element leaves effective viewport
    Hidden --> Visible: element re-enters effective viewport
    Visible --> NoElement: ref receives null
    Hidden --> NoElement: ref receives null
    NoElement --> [*]
```

The observer is deliberately owned by the effect rather than created in the ref callback. This keeps setup and teardown in one lifecycle boundary and allows observation to be established again when React tears down and recreates effects without necessarily re-running the ref callback.

### Initial State And Unsupported Environments

Before an observer has reported for the current element, the result is `initial`. The default is `false`, so visibility-dependent work waits for a browser observation.

If `IntersectionObserver` is unavailable, the effect does not create an observer and the result remains `initial` while the element is attached. When no element is attached, `inView` is always `false`, regardless of `initial`.

This design supports client rendering while remaining safe in environments where the browser observer API is absent, such as server rendering or limited test environments. The module file is marked as a client module because it uses React hooks and browser observation.

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Consumer as React Consumer
    participant Hook as useInView
    participant Effect as React Effect
    participant Browser as IntersectionObserver

    Consumer->>Hook: Call useInView(options)
    Hook-->>Consumer: Return ref and inView
    Consumer->>Hook: Attach ref to target element
    Hook->>Effect: Store target node in state
    Effect->>Browser: Create observer with STEPS and rootMargin
    Effect->>Browser: Observe target node
    Browser-->>Hook: Report intersection entries
    Hook->>Hook: Evaluate isIntersecting and threshold rules
    Hook-->>Consumer: Update inView
    Consumer->>Hook: Detach ref or change options
    Hook->>Browser: Disconnect observer during cleanup
```

## Common Usage Patterns

### Visibility-Gated Animation Or Playback

Use `inView` as a gate for a behavior that should run only while the target is visible. The hook does not prescribe the behavior's implementation, which keeps playback, animation, and resource management in the consuming component.

```tsx
function AutoPlayingCard() {
  const { ref, inView } = useInView<HTMLDivElement>({
    threshold: 0.5,
  })

  return <div ref={ref} data-playing={inView}>Card content</div>
}
```

### Tall Content

For content taller than the viewport, choose a threshold with the viewport fallback in mind. The hook can treat the visible portion of the viewport as sufficient even when the element cannot show the requested fraction of its own height.

### Early Observation

Use `rootMargin` when work should begin before the element reaches the visible viewport. The consumer can still use `inView` as the single source of truth for whether the effective observation region currently qualifies.

### Conservative Pre-Observation Behavior

Keep `initial` at `false` when starting work before the first browser report would be undesirable. Set it to `true` only when the fallback behavior should proceed if observation never reports, such as a decorative strip that should not remain still in a constrained environment.

## Integration Boundaries

Ui In View Hooks runs in the OpenFrame Frontend Core library rather than defining a separate implementation in this repository. The OpenFrame OSS Frontend consumes that library at the pinned package version recorded for the application:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The hook's runtime boundary is the browser DOM:

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["OpenFrame Frontend Core Package"]
    Package --> Hook["Ui In View Hooks"]
    Hook --> Dom["Browser DOM"]
    Dom --> Intersection["IntersectionObserver Measurements"]
    Intersection --> Hook
```

The hook has no direct dependency on NATS, GraphQL, application stores, or server endpoints. Those systems are outside this module's responsibility and are not involved in calculating `inView`.

## Operational Considerations

- Attach the returned `ref` to the actual element whose visibility matters. Wrapping the element in another container changes what is measured.
- Treat `inView` as a current snapshot, not a historical event. It can change from `true` to `false` repeatedly as the user scrolls.
- Use `threshold` deliberately for large or tall elements because the hook evaluates both element-relative and viewport-relative visibility.
- Remember that `rootMargin` changes the effective viewport and can make `inView` become true before the element is visibly inside the physical viewport.
- Avoid assuming that `initial` means the element is visible. It is only the value used until observation has reported, or when observation is unavailable.
- The effect disconnects the observer when the target node or observer options change, preventing the old element from continuing to generate updates.

## Summary

Ui In View Hooks provides a focused, two-way visibility primitive for React UI. It combines a stable callback ref, effect-owned `IntersectionObserver` lifecycle, five-percent reporting steps, element and viewport threshold checks, and an explicit pre-observation fallback. The result is a small API that lets OpenFrame components activate behavior while content is in view and reliably stop it after the content leaves.