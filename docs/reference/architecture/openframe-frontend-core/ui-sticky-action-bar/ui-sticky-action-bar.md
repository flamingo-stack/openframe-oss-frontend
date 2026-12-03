# Ui Sticky Action Bar

The Ui Sticky Action Bar module provides a reusable bottom-of-viewport call-to-action surface and a visibility hook for displaying that surface only between two page anchors. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in the OpenFrame OSS Frontend workspace.

The module combines two responsibilities:

- `useBetweenAnchors` determines whether the viewport has passed a first anchor but has not yet reached a second anchor.
- `StickyActionBar` renders a fixed bottom bar that is interactive and exposed to assistive technology only while it is visible.

The implementation is defined in [`sticky-action-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/sticky-action-bar.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

A page may contain the same primary action near the top and near the end of a long document. The Ui Sticky Action Bar fills the interval between those two instances: it appears after the first action has left the viewport and disappears before the closing action arrives. This keeps the action available during the middle of the page without presenting duplicate actions at the same time.

The module is intentionally presentation-focused. It does not submit forms, navigate, manage application data, or define the action placed inside the bar. Callers provide the child content and decide which action should be rendered.

## Module Architecture

The module has a small, two-part architecture. The hook owns viewport-relative state, while the component owns the fixed visual and accessibility surface.

```mermaid
flowchart TD
    Page["Page or feature component"] --> Hook["useBetweenAnchors"]
    Hook --> Visibility["Boolean visibility state"]
    Visibility --> Bar["StickyActionBar"]
    Page --> Bar
    Bar --> Action["Caller-provided action content"]
    Bar --> Layout["Fixed bottom layout and safe-area padding"]
    Bar --> Accessibility["Inert and aria-hidden state"]
```

### Runtime Dependency Boundary

The source file has two direct implementation dependencies:

- React supplies `ReactNode`, `RefObject`, `useEffect`, and `useState`.
- The shared `cn` utility combines the module's fixed class names with an optional caller class name.

The module itself does not call an API, subscribe to application data, or depend on NATS, GraphQL, or a router. Its runtime inputs are DOM references, viewport measurements, a visibility boolean, child content, and an optional class name.

```mermaid
flowchart LR
    React["React runtime"] --> Hook["useBetweenAnchors"]
    Browser["Browser viewport and events"] --> Hook
    Utility["Shared cn utility"] --> Bar["StickyActionBar"]
    Hook --> Bar
    Caller["Caller props and children"] --> Bar
    Bar --> Surface["Bottom action surface"]
```

## Public API

### `UseBetweenAnchorsOptions`

`UseBetweenAnchorsOptions` configures the anchor-based visibility calculation.

| Property | Type | Default | Description |
| --- | --- | ---: | --- |
| `after` | `RefObject<Element \| null>` | Required | Reference to the first anchor. The bar can appear after this element has passed above the relevant top boundary. |
| `before` | `RefObject<Element \| null>` | Required | Reference to the second anchor. The bar hides when this element reaches the viewport's lower boundary, adjusted by `bottomMargin`. |
| `topOffset` | `number` | `0` | Height occupied by fixed content at the top, such as a sticky header. |
| `bottomMargin` | `number` | `0` | Extra distance from the viewport bottom at which the bar hides before the second anchor arrives. |

### `useBetweenAnchors`

`useBetweenAnchors(options: UseBetweenAnchorsOptions): boolean` returns `true` only when both of these conditions hold:

1. The first anchor's bottom edge is above `topOffset`.
2. The second anchor is absent, or its top edge is below `window.innerHeight - bottomMargin`.

The hook starts with `false`. It performs an initial check after the effect is established, then recalculates in response to scroll and resize events.

A missing first anchor always produces `false`. A missing second anchor is treated as an unbounded lower interval, so the bar may remain eligible after the first anchor has passed.

### `StickyActionBarProps`

`StickyActionBarProps` defines the rendering contract for the bar.

| Property | Type | Description |
| --- | --- | --- |
| `visible` | `boolean` | Controls whether the bar is on screen and interactive. |
| `children` | `ReactNode` | The action or action group displayed inside the bar. |
| `className` | `string` | Optional additional class names merged with the module's default classes. |

### `StickyActionBar`

`StickyActionBar` renders a `div` fixed to the bottom edge of the viewport. It applies a top border, background, horizontal padding, transition behavior, and bottom padding that includes the device safe-area inset.

When `visible` is `true`, the surface is translated into view. When `visible` is `false`, it is translated below the viewport and receives `pointer-events-none`.

## Visibility Algorithm

The hook uses geometry rather than an intersection observer. On every scheduled check it reads the bounding rectangles of the configured anchors:

```mermaid
flowchart TD
    Start["Scroll or resize occurs"] --> Schedule["Schedule one animation-frame check"]
    Schedule --> FirstRef["Read first anchor reference"]
    FirstRef --> MissingFirst{{"First anchor missing?"}}
    MissingFirst -->|"Yes"| Hidden["Set visibility to false"]
    MissingFirst -->|"No"| FirstRect["Read first anchor rectangle"]
    FirstRect --> PastFirst["Check first bottom is above top offset"]
    PastFirst --> SecondRef["Read second anchor reference"]
    SecondRef --> MissingSecond{{"Second anchor missing?"}}
    MissingSecond -->|"Yes"| LowerOpen["Treat lower boundary as open"]
    MissingSecond -->|"No"| SecondRect["Read second anchor rectangle"]
    SecondRect --> BeforeSecond["Check second top is below viewport bottom minus margin"]
    LowerOpen --> Combine["Combine upper and lower checks"]
    BeforeSecond --> Combine
    PastFirst --> Combine
    Combine --> Result["Set between state"]
```

The effective predicate is:

```text
pastFirst = firstAnchor.bottom < topOffset
beforeSecond = secondAnchor exists
  ? secondAnchor.top > window.innerHeight - bottomMargin
  : true
visible = pastFirst && beforeSecond
```

The source uses `requestAnimationFrame` as a small scheduler. Multiple scroll or resize events received before the next animation frame share one geometry check, reducing repeated layout reads during fast scrolling.

## Event And Effect Lifecycle

The hook registers listeners inside a React effect whose dependencies are the two references and both numeric offsets.

1. The effect initializes the animation-frame handle.
2. It runs one immediate geometry check.
3. It registers a passive `scroll` listener and a `resize` listener.
4. Each event schedules a check if one is not already pending.
5. The scheduled callback reads anchor geometry and updates state.
6. Cleanup cancels a pending frame and removes both listeners.

```mermaid
sequenceDiagram
    participant View as "Viewport"
    participant Hook as "useBetweenAnchors"
    participant Browser as "Browser scheduler"
    participant React as "React state"

    Hook->>Hook: "Run initial check"
    View->>Hook: "Emit scroll or resize"
    Hook->>Browser: "Request one animation frame"
    Browser-->>Hook: "Run scheduled check"
    Hook->>View: "Read anchor rectangles"
    Hook->>React: "Set between state"
    React-->>Hook: "Re-render consumer"
    Hook->>Hook: "Cleanup listeners on dependency change or unmount"
```

## Rendering And Layout Behavior

The rendered surface uses the following layout characteristics:

- `fixed inset-x-0 bottom-0` anchors the bar to the viewport's bottom edge and spans the available width.
- `z-[44]` places it above ordinary page content within the application's stacking order.
- `border-t border-ods-border bg-ods-bg` separates the bar from content and uses the OpenFrame design-system border and background tokens.
- `px-4 pt-3` supplies horizontal and top spacing.
- `pb-[calc(1rem+env(safe-area-inset-bottom))]` preserves a normal bottom inset and adds device safe-area padding, such as the home-indicator area on mobile devices.
- `transition-transform` animates entry and exit through a vertical translation.
- `motion-reduce:transition-none` disables that transition for users who request reduced motion.

The component does not impose a layout on `children` beyond placing them inside the bar. Callers are responsible for the action's width, alignment, grouping, and responsive behavior.

## Accessibility And Interaction States

The hidden state is deliberately more than a visual translation:

| State | `aria-hidden` | `inert` | Pointer behavior | Transform |
| --- | --- | --- | --- | --- |
| Visible | `false` | `false` | Normal interaction | `translate-y-0` |
| Hidden | `true` | `true` | Disabled with `pointer-events-none` | `translate-y-full` |

This combination prevents an off-screen action from remaining in the keyboard navigation or assistive-technology tree. It also prevents pointer interaction while the bar is hidden. The action supplied by the caller should still have an accessible name and should expose its own loading, disabled, and error states where applicable.

## Typical Integration Flow

A feature can use the module by creating references for the first and last in-flow action surfaces, passing those references to `useBetweenAnchors`, and forwarding the returned boolean to `StickyActionBar`.

```tsx
import { useRef } from 'react';

function FeaturePage() {
  const firstActionRef = useRef<HTMLDivElement | null>(null);
  const closingActionRef = useRef<HTMLDivElement | null>(null);
  const visible = useBetweenAnchors({
    after: firstActionRef,
    before: closingActionRef,
    topOffset: 64,
    bottomMargin: 24,
  });

  return (
    <>
      <div ref={firstActionRef}>Primary action near the introduction</div>
      <main>Long-form page content</main>
      <div ref={closingActionRef}>Primary action near the end</div>
      <StickyActionBar visible={visible}>
        <button type="button">Primary action</button>
      </StickyActionBar>
    </>
  );
}
```

The example illustrates the data flow, not an additional API: the actual package import path and application-specific action should follow the consuming application's module conventions.

## Configuration Guidance

### Choosing the First Anchor

Use an element whose bottom edge represents the point at which the original action is no longer available. If a first anchor is not mounted yet, the hook intentionally keeps the sticky bar hidden rather than guessing its position.

### Choosing the Second Anchor

Use the closing action or another element that marks the end of the interval. The bar hides when that element's top edge reaches the lower boundary. If the page has no closing anchor, omit the reference target by leaving `before.current` unset; the lower interval remains open.

### Accounting for a Sticky Header

Set `topOffset` to the height of fixed content that covers the top of the page. The first anchor is considered passed only when its bottom edge is above that offset, not merely above the physical viewport edge.

### Accounting for Bottom UI

Set `bottomMargin` when another bottom-region control, visual affordance, or spacing requirement means the bar should disappear before the second anchor reaches the exact viewport bottom. The value is measured in CSS pixels.

## Performance Characteristics

The module is lightweight and event-driven:

- It does not run a polling timer.
- Scroll and resize events are coalesced into one `requestAnimationFrame` callback.
- Geometry is read only during the scheduled check.
- Event listeners are removed when the effect is cleaned up.
- The rendered bar remains mounted while hidden, allowing transform-based entry and exit without mounting churn.

Because the hook reads layout rectangles, callers should avoid changing the anchor references on every render. Stable refs created with React's ref APIs are the intended input.

## Edge Cases And Operational Notes

- **First anchor is unavailable:** visibility is forced to `false`.
- **Second anchor is unavailable:** the hook treats the second boundary as open-ended.
- **Anchor exactly at a boundary:** strict comparisons are used. The first anchor must be above `topOffset`, and the second anchor must be below the adjusted viewport bottom.
- **Viewport resizing:** the result is recalculated, so orientation changes and desktop window resizing can change visibility immediately.
- **Reduced motion:** the CSS transition is disabled through the reduced-motion utility variant, while visibility and accessibility state still change normally.
- **Safe-area devices:** the bottom padding includes `env(safe-area-inset-bottom)` so content is not placed beneath a home indicator.
- **Server rendering:** the module is marked as a client component because it uses React effects and browser viewport APIs. The viewport check runs from the effect after client mounting.
- **Browser support for `inert`:** the component expresses the intended interaction contract with the native `inert` property. The consuming application should retain its normal browser support and polyfill strategy if it targets environments without native `inert` support.

## Testing Considerations

Tests for consumers or for changes to this module should cover both geometry and interaction semantics:

1. The bar is hidden before the first anchor passes the configured top offset.
2. The bar becomes visible after the first anchor passes.
3. The bar hides when the second anchor reaches the configured lower boundary.
4. A missing first anchor yields `false`.
5. A missing second anchor leaves the lower interval open.
6. Scroll and resize events are cleaned up when the hook unmounts or its dependencies change.
7. Hidden output has `aria-hidden`, `inert`, and disabled pointer interaction.
8. Visible output removes the hidden interaction state.
9. Safe-area padding and reduced-motion classes remain present in the rendered surface.

The provided module source defines the behavior above but does not include test components in the supplied core-component set.

## Ownership And Source Reference

The Ui Sticky Action Bar module is supplied by the `@flamingo-stack/openframe-frontend-core` dependency at the pinned package reference recorded for OpenFrame OSS Frontend. The authoritative implementation and comments are in [`openframe-frontend-core/src/components/ui/sticky-action-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/sticky-action-bar.tsx).

Changes to anchor semantics, accessibility state, safe-area spacing, or transition behavior should be reviewed as shared-library changes because they can affect every consuming application surface that uses this module.
