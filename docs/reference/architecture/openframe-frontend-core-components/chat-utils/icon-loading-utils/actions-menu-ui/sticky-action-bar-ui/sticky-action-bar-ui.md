# Sticky Action Bar Ui

The Sticky Action Bar Ui module provides a reusable bottom-of-viewport call-to-action bar and a visibility hook for displaying that bar only between two page anchors. It is supplied by the OpenFrame Frontend Core library and consumed by this repository's web applications through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module solves two related presentation problems:

- `useBetweenAnchors` determines whether the user has scrolled past an initial anchor but has not yet reached a closing anchor.
- `StickyActionBar` renders one action in a fixed, animated, mobile-safe container that is non-interactive while hidden.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/sticky-action-bar.tsx).

## Module Position

Sticky Action Bar Ui belongs to the UI component layer of `openframe-frontend-core`. The frontend application supplies the anchors, visibility policy, and action content. The library supplies scroll-state computation and the fixed bar presentation.

```mermaid
flowchart LR
    App["Frontend Application"] --> Hook["useBetweenAnchors"]
    App --> Bar["StickyActionBar"]
    Hook --> Visibility["visible Boolean"]
    Visibility --> Bar
    Bar --> React["React Rendering"]
    Bar --> Styles["cn Class Composition"]
    React --> Browser["Browser Viewport"]
    Styles --> Browser
```

The published dependency boundary is:

- **OpenFrame OSS Frontend** consumes `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.
- **Sticky Action Bar Ui** is implemented in the consumed library rather than in the application repository.
- The implementation uses React state and effects, browser viewport APIs, and the library's `cn` class-name utility.

## Architecture Overview

The module is intentionally small and separates policy from presentation:

1. A page creates references for an initial and optional closing anchor.
2. `useBetweenAnchors` observes scroll and resize changes and returns a boolean.
3. The page passes that boolean to `StickyActionBar` as `visible`.
4. `StickyActionBar` keeps the action mounted while changing its visual, pointer, focus, and assistive-technology state.

```mermaid
flowchart TD
    AfterAnchor["Initial Anchor"] --> HookCheck["Anchor Position Check"]
    BeforeAnchor["Closing Anchor"] --> HookCheck
    Viewport["Viewport Height"] --> HookCheck
    Options["topOffset and bottomMargin"] --> HookCheck
    HookCheck --> Decision{{"Between Anchors?"}}
    Decision -->|"true"| Show["visible = true"]
    Decision -->|"false"| Hide["visible = false"]
    Show --> ActionBar["Sticky Action Bar"]
    Hide --> ActionBar
```

## Core Components

### StickyActionBar

`StickyActionBar` accepts three props:

| Prop | Type | Purpose |
| --- | --- | --- |
| `visible` | `boolean` | Controls whether the bar slides into view and is interactive. |
| `children` | `ReactNode` | Supplies the action content rendered inside the bar. |
| `className` | `string`, optional | Adds caller-provided classes to the bar's base classes. |

The component renders a fixed, full-width container attached to the bottom edge of the viewport. Its default presentation includes:

- A high stacking order of `z-[44]`.
- A top border and OpenFrame design-token background.
- Horizontal padding and top padding for the action content.
- Bottom padding that includes `env(safe-area-inset-bottom)` for devices with a home indicator.
- A transform transition when the bar enters or leaves the viewport.
- Reduced-motion handling that disables the transform transition when the user requests reduced motion.

The component does not define the action itself. Consumers can place a button, form action, or another action control in `children` and retain control of that control's behavior and labeling.

### StickyActionBarProps

`StickyActionBarProps` is the public contract for `StickyActionBar`. `visible` is required, so the parent must make the visibility decision explicitly. `children` is also required because an empty action bar is not useful. `className` is an optional extension point for page-specific styling.

### useBetweenAnchors

`useBetweenAnchors` returns `true` only while the viewport is between two logical page positions. It accepts `UseBetweenAnchorsOptions`:

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `after` | `RefObject<Element \| null>` | Required | The first anchor. The bar can appear after this element has moved above the covered top boundary. |
| `before` | `RefObject<Element \| null>` | Required | The second anchor. The bar hides before this element reaches the viewport's bottom boundary. |
| `topOffset` | `number` | `0` | Height occupied by fixed content at the top, such as a sticky header. |
| `bottomMargin` | `number` | `0` | Extra bottom distance that causes the bar to hide before the second anchor reaches the viewport bottom. |

The hook is useful when the same call to action appears in a hero or introductory section and again near the end of a page. It prevents the fixed copy from appearing while either in-page instance is already visible.

## Visibility Algorithm

The hook evaluates two predicates:

- `pastFirst`: the first anchor's bottom edge is above `topOffset`.
- `beforeSecond`: the second anchor's top edge is below `window.innerHeight - bottomMargin`. If the second anchor is unavailable, this predicate defaults to `true`.

The returned state is the conjunction of those predicates:

```text
visible = after.bottom < topOffset AND (before is absent OR before.top > viewportHeight - bottomMargin)
```

The first anchor is required for a positive result. If `after.current` is null during the initial check or a later render, the hook sets the result to `false`. This makes the initial state safe while refs are being attached.

```mermaid
flowchart TD
    Start["Scroll or Resize Event"] --> Schedule["Schedule One Animation Frame"]
    Schedule --> Measure["Read Anchor Rectangles"]
    Measure --> HasAfter{{"Initial Anchor Available?"}}
    HasAfter -->|"no"| NotVisible["Set false"]
    HasAfter -->|"yes"| PastFirst["Check after.bottom < topOffset"]
    PastFirst --> HasBefore{{"Closing Anchor Available?"}}
    HasBefore -->|"no"| SecondPass["Treat closing check as true"]
    HasBefore -->|"yes"| BeforeSecond["Check before.top > viewportHeight - bottomMargin"]
    SecondPass --> Combine["Combine Both Checks"]
    BeforeSecond --> Combine
    Combine --> State["Update between State"]
    NotVisible --> State
```

## Event And Scheduling Model

The hook performs an immediate check when its effect is installed. It then registers:

- A passive `scroll` listener.
- A `resize` listener.

Both listeners call the same scheduler. The scheduler uses `requestAnimationFrame` as a coalescing gate, so multiple scroll events in one frame result in at most one geometry measurement. The frame identifier is reset before the measurement runs.

When dependencies change or the component unmounts, the effect:

1. Cancels a pending animation frame, if one exists.
2. Removes the scroll listener.
3. Removes the resize listener.

This prevents stale listeners and avoids leaving a queued measurement active after the owning component has gone away.

## Component Interaction Flow

A typical page composition places an initial action inside the page, a closing action later in the page, and a fixed action bar alongside them. The following example is illustrative and focuses on the data flow rather than a package import path.

```tsx
function ExamplePage() {
  const firstActionRef = useRef<HTMLDivElement>(null);
  const closingActionRef = useRef<HTMLDivElement>(null);
  const visible = useBetweenAnchors({
    after: firstActionRef,
    before: closingActionRef,
    topOffset: 64,
    bottomMargin: 24,
  });

  return (
    <main>
      <section ref={firstActionRef}>
        <button type="button">Primary action</button>
      </section>

      <section>Page content</section>

      <section ref={closingActionRef}>
        <button type="button">Primary action</button>
      </section>

      <StickyActionBar visible={visible}>
        <button type="button">Primary action</button>
      </StickyActionBar>
    </main>
  );
}
```

The example assumes the page imports React's `useRef`, the hook, and the component through the application's established frontend-core export surface. The source file shown above is the verified implementation location; this document does not prescribe an import route that is not shown in the provided component data.

```mermaid
sequenceDiagram
    participant Page as Page Component
    participant Hook as useBetweenAnchors
    participant Window as Browser Window
    participant Bar as StickyActionBar
    Page->>Hook: Provide anchor refs and offsets
    Hook->>Window: Register scroll and resize listeners
    Hook->>Hook: Perform initial geometry check
    Hook-->>Page: Return between state
    Page->>Bar: Pass visible state and action children
    Window->>Hook: Emit scroll or resize event
    Hook->>Window: Request one animation frame
    Window-->>Hook: Run geometry check
    Hook-->>Page: Update between state
    Page->>Bar: Re-render with visible true or false
```

## Render And Accessibility Behavior

The bar remains in the render tree in both states. Visibility changes through classes rather than conditional mounting:

- **Visible:** the bar uses `translate-y-0`, so it occupies the bottom visual layer and accepts interaction.
- **Hidden:** the bar uses `translate-y-full` and `pointer-events-none`, moving it below the viewport and preventing pointer interaction.
- **Assistive technology:** `aria-hidden` is set to the inverse of `visible`.
- **Keyboard and programmatic interaction:** the `inert` attribute is set while hidden, making the subtree non-focusable and non-interactive in supporting browsers.

Together, the hidden-state mechanisms are defense in depth: the visual transform hides the bar, pointer-events block mouse or touch interaction, `aria-hidden` removes it from the accessibility tree, and `inert` prevents focus and interaction from reaching hidden descendants.

Consumers should still provide accessible names and appropriate semantics for the controls passed as `children`. `StickyActionBar` manages the container's visibility state but does not infer labels, button types, loading states, or action outcomes.

## Layout And Styling Contract

The base class list establishes the module's layout contract:

| Concern | Implementation behavior |
| --- | --- |
| Position | Fixed to the bottom and stretched across the viewport horizontally. |
| Layering | Uses `z-[44]` so the bar can remain above ordinary page content. |
| Surface | Uses OpenFrame border and background tokens. |
| Spacing | Applies horizontal and top padding, plus safe-area-aware bottom padding. |
| Motion | Uses transform transition for slide-in and slide-out behavior. |
| Reduced motion | Uses `motion-reduce:transition-none`. |
| Extension | Merges `className` with the base classes through `cn`. |

The safe-area expression adds the device-provided bottom inset to the base bottom spacing. This is important for phones with gesture areas and should be preserved when overriding styles.

## State And Edge Cases

### Initial Render

`between` starts as `false`. The effect immediately measures the anchors after mounting, so the bar does not appear merely because the component has rendered before its refs are available.

### Missing Initial Anchor

A missing `after` element always produces `false`. Pages should attach the ref to a stable element that is present for the lifetime of the page section.

### Missing Closing Anchor

A missing `before` element does not prevent the bar from appearing after the first anchor. The hook treats the closing boundary as unbounded. This supports pages that have a beginning anchor but no final in-page action.

### Sticky Header Coverage

Set `topOffset` to the height of fixed content that covers the first anchor. Without this adjustment, the bar may become eligible while the first action is still hidden beneath the header.

### Early Hide Near The Bottom

Set `bottomMargin` when the closing action should take precedence before it reaches the exact bottom edge of the viewport. Larger values make the fixed bar hide earlier.

### Rapid Scrolling

The animation-frame scheduler coalesces repeated scroll notifications. The hook still evaluates the latest layout during the scheduled frame rather than updating synchronously for every browser event.

### Resizing

Resize events use the same scheduling path as scroll events, allowing viewport-height changes to update the closing-anchor boundary.

## Integration Guidance

1. Identify the first in-page action after which the fixed action should become eligible.
2. Identify the closing action or section that should replace the fixed action.
3. Attach stable refs to those elements.
4. Account for any fixed top header with `topOffset`.
5. Use `bottomMargin` to avoid visual competition with the closing action.
6. Pass the hook result directly, or combine it with page-specific conditions such as permissions or loading state.
7. Keep the action's accessible label and behavior in the `children` content.
8. Preserve safe-area padding and reduced-motion behavior when adding custom classes.

A page-specific condition can be combined with the hook without changing the module's internal policy:

```tsx
const betweenAnchors = useBetweenAnchors({
  after: firstActionRef,
  before: closingActionRef,
});

const visible = betweenAnchors && canPerformAction && !isSubmitting;

return (
  <StickyActionBar visible={visible}>
    <button type="button" disabled={isSubmitting}>
      Save changes
    </button>
  </StickyActionBar>
);
```

## Responsibilities And Non-Goals

### Responsibilities

- Measure the relationship between two DOM anchors and the viewport.
- Throttle scroll and resize measurement work to animation frames.
- Present a fixed bottom action surface.
- Handle hidden-state pointer, focus, and assistive-technology behavior.
- Respect top safe-area insets and reduced-motion preferences.

### Non-Goals

- Performing the action represented by `children`.
- Fetching data or managing server state.
- Choosing action labels or button variants.
- Managing page navigation, permissions, loading state, or form submission.
- Providing a responsive breakpoint policy beyond the fixed-bar behavior supplied by its classes.

## Maintenance Considerations

Changes to the hook should preserve the distinction between the first-anchor threshold and the closing-anchor threshold. In particular, changing strict comparisons can cause the bar to flicker at boundary positions or overlap an in-page action.

Changes to the component should preserve all four hidden-state protections: transform-based hiding, disabled pointer events, `aria-hidden`, and `inert`. Styling changes should also retain safe-area bottom padding and reduced-motion support unless the consuming design system intentionally replaces those guarantees.

The implementation source is maintained in the OpenFrame OSS Library. The frontend application receives it through the pinned frontend-core package dependency described in the repository ecosystem metadata.
