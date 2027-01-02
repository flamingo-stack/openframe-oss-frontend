# Eased Growth Hooks

The Eased Growth Hooks module provides the `useEasedGrowth` hook used to soften visual movement when a chat thread grows inside a scrolling viewport. It observes a spacer element that anchors a thread near the end of its available box, then applies a short additive transform animation to the scroller when the spacer changes by a meaningful amount.

The module is implemented in the OpenFrame Frontend Core library and is consumed at runtime by this repository's web application. The source of truth is [`use-eased-growth.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-eased-growth.ts).

## Purpose and Scope

A chat thread may be shorter than its container and positioned at the container's end with a spacer. When new content arrives, the spacer can shrink and move the thread in a single layout update. Without an easing step, the user sees the thread jump to its new position.

`useEasedGrowth` addresses that transition by:

- Watching the spacer's rendered height with `ResizeObserver`.
- Measuring the scroller's client height to distinguish content growth from viewport or composer resizing.
- Animating the scroller rather than the thread content.
- Treating each qualifying resize as an additive animation, so a later update continues from the current visual position.
- Respecting the user's reduced-motion preference.
- Ignoring changes smaller than 16 pixels, which are considered visually insignificant or already smooth at the row level.

The hook does not own scrolling, message state, layout structure, or spacer creation. Its caller supplies the scroller reference and assigns the returned callback ref to the spacer element.

## Architecture Overview

The module is a small adapter between React layout effects, browser measurement APIs, and the chat viewport. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

```mermaid
flowchart LR
    Caller["Chat thread caller"] --> Hook["useEasedGrowth"]
    Hook --> Spacer["Spacer element"]
    Hook --> Scroller["Scroller element"]
    Spacer --> Observer["ResizeObserver"]
    Observer --> Measure["Layout measurement"]
    Measure --> Decision["Growth decision"]
    Decision --> Animation["Additive translate animation"]
    Animation --> Scroller
    Motion["Reduced-motion preference"] --> Decision
```

### Module Boundary

| Concern | Responsibility | Owner |
| --- | --- | --- |
| Thread and spacer layout | Places the thread and provides the spacer element | Hook caller |
| Scroller ownership | Provides a `RefObject` for the scrolling element | Hook caller |
| Resize detection | Reports spacer size changes before paint-sensitive updates are visible | Browser `ResizeObserver` |
| Growth classification | Checks thread identity, box size, and minimum shift | `useEasedGrowth` |
| Motion policy | Disables the observer when reduced motion is enabled | `usePrefersReducedMotion` |
| Visual transition | Moves the scroller from the inverse shift back to its natural position | Web Animations API |

## Public API

The hook exposes one function:

```typescript
useEasedGrowth(
  scrollerRef: RefObject<HTMLElement | null>,
  threadKey: string,
): (node: HTMLDivElement | null) => void
```

### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `scrollerRef` | `RefObject<HTMLElement \| null>` | Reference to the element whose visual position is animated. The hook reads its `clientHeight` and calls `animate` on it. |
| `threadKey` | `string` | Identity of the thread or logical starting position being displayed. A key change prevents a resize from one thread or thread position from being interpreted as continuous growth. |

### Return Value

The return value is a callback ref setter for the spacer:

```typescript
(node: HTMLDivElement | null) => void
```

Assigning this callback to the spacer causes the hook to begin observing that element after React commits it. Passing `null` during unmount or ref replacement clears the observed element from React state and allows the existing observer effect to clean itself up.

## Core State and Constants

The hook uses four pieces of local state or retained data:

- `spacer`: The current spacer element, stored with React state so the observer effect can be created after the element is mounted.
- `reducedMotion`: The current reduced-motion result from the shared preference hook.
- `keyRef`: A mutable ref containing the latest `threadKey`, allowing the observer callback to read the current key without being recreated for every key change.
- `last`: An observer-local measurement containing the previous key, spacer height, and scroller box height.

The behavior is governed by two constants:

| Constant | Value | Meaning |
| --- | ---: | --- |
| `MIN_SHIFT_PX` | `16` | Minimum absolute spacer-height change required before an animation is started. |
| `EASE_MS` | `200` | Animation duration in milliseconds. |

## Lifecycle and Data Flow

The hook deliberately separates key tracking from observer setup. The key ref is updated in a layout effect, while the observer is created by a second layout effect once a spacer exists and motion is allowed.

```mermaid
sequenceDiagram
    participant React as "React"
    participant Hook as "useEasedGrowth"
    participant Spacer as "Spacer"
    participant Observer as "ResizeObserver"
    participant Scroller as "Scroller"

    React->>Hook: Render with scrollerRef and threadKey
    Hook->>Hook: Store spacer callback and latest key
    React->>Hook: Commit DOM
    Hook->>Observer: Observe spacer in layout effect
    Spacer-->>Observer: Report size change
    Observer->>Scroller: Read clientHeight
    Observer->>Spacer: Read offsetHeight
    Observer->>Hook: Compare current and previous measurement
    Hook->>Scroller: Animate inverse shift to zero when eligible
```

### Initial Observation

The first resize notification establishes the baseline measurement. Because there is no previous measurement, `shift` is zero and no animation is started. This avoids animating the initial mount or treating an initial layout measurement as growth.

### Subsequent Observation

For each later notification, the hook computes:

```text
shift = previousSpacerHeight - currentSpacerHeight
```

The change is eligible only when all of the following are true:

1. A previous measurement exists.
2. The previous and current `threadKey` values match.
3. The previous and current scroller `clientHeight` values match.
4. The absolute shift is at least 16 pixels.

The current measurement is saved before the eligibility result is acted upon, so every notification becomes the baseline for the next notification.

## Growth Decision Logic

```mermaid
flowchart TD
    Start["Spacer resize notification"] --> Read["Read current key, spacer height, and box height"]
    Read --> Previous{{"Previous measurement exists?"}}
    Previous -->|"No"| Save["Save baseline and stop"]
    Previous -->|"Yes"| SameKey{{"Thread key unchanged?"}}
    SameKey -->|"No"| Save
    SameKey -->|"Yes"| SameBox{{"Scroller box height unchanged?"}}
    SameBox -->|"No"| Save
    SameBox -->|"Yes"| LargeShift{{"Absolute shift at least 16 pixels?"}}
    LargeShift -->|"No"| Save
    LargeShift -->|"Yes"| Animate["Animate scroller from inverse shift to zero"]
    Animate --> Save
```

### Why the Scroller Is Animated

The implementation animates the scroller rather than translating the thread content. Translating the content would alter the effective amount that remains to be scrolled and could cause the thread to follow its own movement. Applying the temporary transform to the scroller keeps the content's layout position stable while the viewport catches up visually.

The animation uses the Web Animations API with:

- A starting transform of `translateY(shift px)`.
- An ending transform of `translateY(0)`.
- A duration of 200 milliseconds.
- `ease-out` timing.
- `composite: 'add'`, allowing consecutive growth animations to accumulate instead of replacing the current visual offset.

## Thread Identity and Box Stability

Two measurements protect against false-positive animations.

### Thread Identity

`threadKey` identifies the logical thread position being displayed. When a different thread is rendered, or the same thread begins from a different position because older messages arrived, its first resize must be shown where it naturally lands. The key comparison prevents the previous thread's measurement from being paired with the new thread's measurement.

The latest key is read from `keyRef` inside the observer callback. This avoids closing over a stale key while preserving the observer until another dependency requires it to be rebuilt.

### Scroller Box Height

A change to the scroller's `clientHeight` can result from a window resize or a growing composer rather than from thread growth. In that case, the content naturally moves with the box. Requiring equal previous and current box heights suppresses an unnecessary animation.

## Reduced-Motion Behavior

When `usePrefersReducedMotion` reports that reduced motion is preferred, the observer effect returns without observing the spacer. No animation is scheduled and no resize measurements are retained by this hook.

The reduced-motion value is an effect dependency. If the preference changes while the component is mounted, React disconnects the old observer and reruns the effect using the new policy.

```mermaid
stateDiagram-v2
    state "Motion allowed" as Allowed
    state "Reduced motion" as Reduced
    state "Observing spacer" as Observing
    state "No observer" as None

    Allowed --> Observing: "Spacer is available"
    Observing --> None: "Preference enables reduced motion"
    Reduced --> None: "Spacer is available"
    None --> Observing: "Motion becomes allowed"
    Observing --> None: "Spacer removed or effect cleaned up"
```

## Effect Cleanup and Resource Management

The observer is created only when both of these conditions hold:

- A spacer element has been assigned.
- Reduced motion is not enabled.

The effect observes exactly one spacer and returns `observer.disconnect()` as its cleanup. This prevents callbacks from an unmounted spacer and releases the browser observer when the spacer, scroller reference, or motion preference changes.

The animation object itself is created through `scroller.animate`. The hook does not retain or cancel an animation handle; additive composition is used so a later animation can begin while a prior one is still running.

## Integration Contract

A caller integrating the hook should provide:

1. A stable ref to the scrolling element.
2. A stable logical `threadKey` for the currently displayed thread position.
3. The returned callback ref on the spacer whose height changes as the thread grows.
4. A browser environment with `ResizeObserver` and the Web Animations API when motion is enabled.

A conceptual integration shape is:

```tsx
const scrollerRef = useRef<HTMLElement | null>(null);
const setGrowthSpacer = useEasedGrowth(scrollerRef, threadKey);

return (
  <section ref={scrollerRef}>
    <div ref={setGrowthSpacer} />
    {threadContent}
  </section>
);
```

The example shows the contract rather than a required DOM structure. The surrounding chat layout remains responsible for choosing the correct spacer placement and for rendering the thread content.

## Operational Scenarios

| Scenario | Measurement outcome | Result |
| --- | --- | --- |
| First spacer observation | No previous measurement | Baseline only, no animation |
| Spacer shrinks by 24 pixels | Same key and same box height | Scroller animates from `translateY(24px)` to zero |
| Spacer grows by 20 pixels | Same key and same box height | Scroller animates from `translateY(-20px)` to zero |
| Spacer changes by 8 pixels | Below threshold | Measurement is saved, no animation |
| Window or composer changes box height | Box height differs | Measurement is saved, no animation |
| New thread or new starting position | Key differs | Measurement is saved, no animation |
| Reduced motion is enabled | Observer is not installed | No resize animation |
| Multiple qualifying updates arrive quickly | Each update is measured | Each animation is additive |

## Performance Considerations

The hook keeps the observer callback small and performs only three layout reads per notification: the current key is read from a ref, the spacer's `offsetHeight` is read, and the scroller's `clientHeight` is read. It does not update React state for every resize, which avoids rerendering the chat thread during growth.

The 16-pixel threshold also limits animations for small layout adjustments. Because the observer is disconnected when motion is reduced or the component unmounts, the hook does not continue processing detached content.

## Compatibility And Failure Boundaries

The hook relies on browser-side behavior and is declared with `'use client'`. It is not a server-side layout mechanism. The caller should ensure that the hook is used in a client-rendered component and that the target scroller is an `HTMLElement` when an eligible resize occurs.

If the scroller ref is temporarily null, the observer callback exits without measuring or animating. If the spacer is absent, the effect does not create an observer. These guards allow normal React mount, ref replacement, and unmount transitions without throwing.

## Source and Ownership

- **Implementation:** [`use-eased-growth.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-eased-growth.ts)
- **Published library:** `@flamingo-stack/openframe-frontend-core`
- **Runtime consumer:** OpenFrame OSS Frontend web application
- **Primary responsibility:** Smooth spacer-driven chat thread growth without changing thread layout semantics

Changes to the hook should preserve the thread-key boundary, box-height guard, reduced-motion behavior, observer cleanup, and additive animation semantics unless the surrounding chat layout contract changes as well.
