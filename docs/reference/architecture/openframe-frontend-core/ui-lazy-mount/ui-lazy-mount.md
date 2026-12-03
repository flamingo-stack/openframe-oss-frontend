# Ui Lazy Mount

The Ui Lazy Mount module provides a small React layout primitive for deferring expensive content until its reserved box is near the viewport. It is implemented by the `LazyMount` component in the OpenFrame Frontend Core library and is consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The component is intentionally layout-first: the outer box renders immediately, while its `children` are mounted only after the box enters the lookahead region. Once mounted, the content remains mounted for the rest of the component lifetime.

## Module Purpose

Ui Lazy Mount addresses two related performance and layout concerns:

- **Deferred work:** previews, players, images, and other costly React subtrees do not mount until they are likely to be seen.
- **Stable layout:** the caller reserves the final space on the outer box, preventing content from appearing later and shifting surrounding elements.

The module contains two public definitions:

| Definition | Role |
| --- | --- |
| `LazyMount` | Client-side React component that gates `children` behind near-viewport detection. |
| `LazyMountProps` | Props contract for the gated content, placeholder, layout styling, and lookahead margin. |

## Architectural Position

Ui Lazy Mount belongs to the reusable UI layer of OpenFrame Frontend Core rather than to a feature-specific page. The application receives it from the library artifact `@flamingo-stack/openframe-frontend-core`, currently pinned in the repository ecosystem to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The component depends on the library hook `useNearViewport`. That hook owns the shared `IntersectionObserver` behavior, including observer reuse, subscription cleanup, and the one-way transition from not-near to near.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Library["OpenFrame Frontend Core library"]
    Library --> Lazy["LazyMount component"]
    Lazy --> Hook["useNearViewport hook"]
    Hook --> Observer["Shared IntersectionObserver"]
    Lazy --> Box["Reserved layout box"]
    Box --> Placeholder["Placeholder before visibility"]
    Box --> Content["Children after visibility"]
```

## Component Contract

### `LazyMountProps`

`LazyMountProps` exposes the following inputs:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | Content that is mounted once the box is near the viewport. |
| `placeholder` | `ReactNode` | `null` | Content rendered while the box is outside the lookahead region. |
| `className` | `string` | Not set | Class applied to the outer `div`. |
| `style` | `CSSProperties` | Not set | Inline styles applied to the outer `div`; this is where callers can reserve space. |
| `rootMargin` | `string` | `NEAR_VIEWPORT_ROOT_MARGIN` | IntersectionObserver lookahead margin passed to `useNearViewport`. |

The source contract specifically requires the box to have its final size before the children mount. A caller should provide an `aspect-ratio`, `min-height`, fixed dimensions, or an equivalent layout constraint through the surrounding layout or `style`.

### `LazyMount`

`LazyMount` is a client component. It attaches the ref returned by `useNearViewport` to its outer `div`, then selects between `children` and `placeholder`:

- When `isNear` is `false`, it renders `placeholder`.
- When `isNear` is `true`, it renders `children`.
- The outer `div` is rendered in both states and receives `className` and `style` in both states.

The selection is deliberately not a visibility toggle on already-mounted content. The content is absent before activation and is mounted after activation.

## Rendering Lifecycle

```mermaid
stateDiagram-v2
    [*] --> ReservedBox
    ReservedBox --> Waiting: "ref attached"
    Waiting --> Waiting: "outside root margin"
    Waiting --> NearViewport: "intersection observed"
    Waiting --> NearViewport: "IntersectionObserver unavailable"
    NearViewport --> Mounted: "isNear becomes true"
    Mounted --> Mounted: "subsequent renders"
    Mounted --> [*]: "component unmounts"
```

The `isNear` value is monotonic for a mounted instance. `useNearViewport` sets it to `true` when the element enters the configured lookahead area and does not reset it when the element later leaves that area. Consequently, scrolling away after activation does not unmount the children.

## Data And Control Flow

The module does not fetch data and does not define an API endpoint. Its data flow is a local rendering decision driven by an element reference and an observer event.

```mermaid
sequenceDiagram
    participant Parent as "Parent component"
    participant Lazy as "LazyMount"
    participant Hook as "useNearViewport"
    participant IO as "IntersectionObserver"
    participant Child as "Deferred children"

    Parent->>Lazy: "Render children and optional placeholder"
    Lazy->>Hook: "Request ref and isNear"
    Hook-->>Lazy: "Return ref and isNear=false"
    Lazy->>Parent: "Render reserved box with placeholder"
    Hook->>IO: "Observe the outer box"
    IO-->>Hook: "Box enters root margin"
    Hook-->>Lazy: "Set isNear=true"
    Lazy->>Child: "Mount children inside the existing box"
```

### Observer Sharing And Cleanup

The supporting `useNearViewport` hook maintains shared observer state keyed by observer options. This lets multiple lazy mounts use compatible observers rather than requiring one observer instance per component. The hook also:

1. Unsubscribes the previous element when the callback ref receives a different element.
2. Removes the subscription when the component unmounts.
3. Uses identity checks to avoid removing a newer subscription during React Strict Mode remount behavior.
4. Observes the element with the supplied `rootMargin` and the hook's default threshold of `0`.

These mechanics are implementation details of the dependency hook; `LazyMount` only consumes its `ref` and `isNear` result.

## Layout Stability Model

The outer box owns layout. This is the key invariant for avoiding cumulative layout shift:

```mermaid
flowchart TD
    Start["Render reserved box"] --> Size["Apply final aspect ratio or minimum height"]
    Size --> Gate["Wait for near-viewport signal"]
    Gate --> Placeholder["Show placeholder while waiting"]
    Gate --> Mount["Mount children when near"]
    Mount --> Stable["Keep children mounted in the same box"]
```

A placeholder is optional, but reserving space is not. If the box has no meaningful height before the child mounts, the observer target can collapse and the eventual child can still cause a layout jump. The component therefore should not be treated as a substitute for sizing or skeleton design.

## Browser And Test Behavior

When `IntersectionObserver` is available, the component follows the normal near-viewport path. When it is unavailable, `useNearViewport` immediately marks the element as near and the children render. This fallback prevents content from remaining hidden forever in older browsers, limited DOM implementations, and test environments.

This behavior means tests do not need to emulate intersection events merely to verify that content can render in an environment without `IntersectionObserver`. Tests that specifically verify deferred mounting should provide an observer mock and assert the transition from placeholder to children.

## Usage Pattern

The following example demonstrates the intended usage pattern. The sizing style belongs to the reserved box, not only to the deferred content.

```tsx
import { LazyMount } from '@flamingo-stack/openframe-frontend-core';

export function PreviewTile() {
  return (
    <LazyMount
      className="preview-tile"
      style={{ aspectRatio: '16 / 9', minHeight: 180 }}
      placeholder={<div className="preview-skeleton" aria-hidden="true" />}
    >
      <ExpensivePreviewPlayer />
    </LazyMount>
  );
}
```

For a group of large previews, render the stable tile chrome immediately and place only the expensive portion inside `LazyMount`. Use a custom `rootMargin` when a feature needs more or less lookahead than the shared `NEAR_VIEWPORT_ROOT_MARGIN` provides.

```tsx
<LazyMount
  style={{ minHeight: 240 }}
  rootMargin="400px 0px"
  placeholder={<PreviewSkeleton />}
>
  <LargeImagePreview />
</LazyMount>
```

The exact margin is a product decision. The module does not impose a second hard-coded policy when the caller supplies one.

## State And Ownership Rules

- **The parent owns content identity.** `LazyMount` does not clone, transform, or cache `children`.
- **The box owns geometry.** Put dimensions, aspect ratio, and layout constraints on the wrapper or its class.
- **The placeholder owns the waiting state.** It may be `null`, a skeleton, or lightweight static UI.
- **The hook owns activation.** Do not duplicate intersection logic in callers for the same mount.
- **Activation is one-way.** Once the children mount, leaving the viewport does not unmount them.
- **Unmounting is normal React behavior.** If the parent removes `LazyMount`, its children and observer subscription are removed with it.

## Accessibility Considerations

Ui Lazy Mount does not add semantics, labels, focus management, or loading announcements. Callers should therefore ensure that:

- The placeholder does not present misleading interactive controls.
- Any loading indicator has suitable accessible treatment for the surrounding feature.
- Interactive children are only expected to be keyboard-accessible after they mount.
- The reserved box does not hide essential content indefinitely; the observer fallback allows activation when observation is unavailable.

If content must be available immediately for accessibility or task completion, it should not be deferred with this component.

## Performance Characteristics

The component reduces initial render and browser work for content that is below the fold. It is especially suitable for grids containing media players, large image previews, or other components with expensive initialization.

The trade-offs are:

- Each deferred subtree still mounts fully once its box enters the lookahead region.
- A large positive `rootMargin` mounts content earlier and can reduce perceived latency, but increases work before the content is visible.
- A small margin defers more work, but may expose the mount cost closer to the moment of interaction.
- Because mounted children remain mounted, the component avoids repeated setup during scrolling at the cost of retaining the subtree.

## Testing Guidance

Recommended tests cover the observable contract rather than the hook's internal observer registry:

1. Render with a placeholder and assert that the placeholder is shown before activation.
2. Attach an `IntersectionObserver` test double and trigger an intersection for the wrapper.
3. Assert that the children mount after activation.
4. Trigger a non-intersecting update after activation and assert that the children remain mounted.
5. Render without `IntersectionObserver` and assert that the children render immediately.
6. Verify that `className` and sizing styles remain on the wrapper in both states.
7. Unmount the component and verify that the observer test double no longer tracks the element.

Avoid asserting a numeric default margin unless the shared `NEAR_VIEWPORT_ROOT_MARGIN` constant is part of the test's explicit subject. `LazyMount` delegates that default to the hook so the policy can remain consistent across near-viewport consumers.

## Dependency Reference

The implementation is supplied by the OpenFrame Frontend Core library. The source file and its public definitions are documented here:

- [`lazy-mount.tsx` in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/lazy-mount.tsx)

The supporting `useNearViewport` hook is part of that same library and provides the shared near-viewport observer behavior used by `LazyMount`.

## Summary

Ui Lazy Mount is a one-way, near-viewport mount gate around a sized `div`. It keeps the page's geometry stable, renders a lightweight placeholder until the reserved box is close to view, and then mounts the real content exactly once. Its small public API makes it appropriate for reusable media and preview surfaces while leaving sizing, accessibility, and placeholder design with the consuming feature.
