# Ui Marquee Wall

## Overview

The Ui Marquee Wall module provides a reusable, transform-driven scrolling surface for horizontally or vertically overflowing content. It is implemented in the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

The module combines a clipped container, optional edge fades, a duplicated content track, an animation engine, viewport and accessibility gates, and optional pointer or wheel navigation. Its primary component is `MarqueeWall`. Supporting types and utilities coordinate synchronized walls and FLIP-style layout transitions.

Source implementation: [marquee-wall.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/marquee-wall.tsx)

## Module Responsibilities

The Ui Marquee Wall module is responsible for:

- Rendering one consumer-supplied content copy and, when necessary, a loop clone.
- Measuring overflow and the rendered seam between copies.
- Translating the track with `translate3d` rather than creating an inner scroll container.
- Pausing or stopping animation for hover, manual interaction, off-screen content, hidden tabs, and reduced-motion preferences.
- Providing horizontal and vertical movement with optional reverse direction.
- Drawing configurable fade overlays that communicate additional content beyond the clipped region.
- Synchronizing multiple wall instances through one animation driver.
- Publishing current track offsets so FLIP or morph systems can correct for marquee drift.
- Preserving click behavior for interactive content when drag scrolling is enabled.

## Architecture Overview

`MarqueeWall` is a UI-layer component in the OpenFrame Frontend Core artifact. The application supplies content, layout classes, and behavior options. The component owns measurement, animation lifecycle, pointer handling, clone accessibility, and visual overlays.

```mermaid
flowchart LR
    App["Application Surface"] --> Wall["MarqueeWall"]
    Wall --> Measure["Overflow and Seam Measurement"]
    Wall --> Engine["useMarqueeEngine"]
    Wall --> Gates["Viewport, Tab, Hover, Motion Gates"]
    Wall --> Track["Primary and Clone Track"]
    Wall --> Fades["MarqueeWallFades"]
    Engine --> Transform["translate3d Transform"]
    Track --> Transform
    Sync["MarqueeSyncController"] --> Engine
    Sync --> Peer["Synchronized Peer Wall"]
    Morph["FLIP or Morph Consumer"] --> Offset["Track Offset Helpers"]
    Offset --> Wall
```

## Rendering Model

The component renders a relative, clipped outer container and a track containing the primary copy. When the wall is structurally active, a second copy follows the first by the measured seam distance. The track loops by wrapping its engine position over that seam.

The content contract intentionally accepts only one logical copy. This keeps application code independent of the clone implementation and lets the wall mark the clone as decorative for assistive technology.

```mermaid
flowchart TD
    Start["Render One Content Copy"] --> Measure["Measure Copy and Available Space"]
    Measure --> Fits{"Content Overflows?"}
    Fits -->|"No"| Static["Render Clipped Static Copy"]
    Fits -->|"Yes"| Motion{"Motion Allowed?"}
    Motion -->|"No"| StaticScroll["Render Static Copy or Native Scroll"]
    Motion -->|"Yes"| Clone["Render Primary and Clone Copies"]
    Clone --> Animate["Animate Track Position"]
    Animate --> Wrap["Wrap at Measured Seam"]
    Wrap --> Animate
```

### Structural State And Run State

The module distinguishes between mounting marquee machinery and running animation:

- **Structural state:** `mode === 'animated'`, reduced motion is not active, and the content overflows. The clone and transform track remain mounted in this state.
- **Run state:** structural state is active, `animate` is true, the wall is near the viewport, the document is visible, and the instance is the elected driver when synchronization is enabled.

Changing the run state to paused freezes the current transform. It does not remove the clone or reset the track. This avoids visible repainting or snapping when a deck step, viewport gate, or application-level pause changes. Structural changes, such as content becoming short enough to fit, clear the transform and return the track to its natural origin.

## Public Components And Types

### `MarqueeWall`

`MarqueeWall` is the main component. It accepts one logical content tree or a render callback and turns it into a static or animated wall.

#### Presentation And Motion Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `mode` | `'animated' \| 'plain'` | `'animated'` | Plain mode disables marquee machinery and fades. |
| `axis` | `'x' \| 'y'` | Derived | Controls horizontal or vertical travel. Without an explicit value, top or bottom fades select vertical travel; otherwise horizontal travel is used. |
| `reverse` | `boolean` | `false` | Reverses travel. Forward motion moves left or up; reverse motion moves right or down. |
| `speed` | `number` | `40` | Scroll speed in pixels per second. |
| `animate` | `boolean` | `true` | Run gate for the animation. Pausing preserves the current visual position. |
| `pauseOnHover` | `boolean` | `true` | Pauses for non-touch pointers over the wall. |
| `dragScroll` | `boolean` | `false` | Enables axis-aware pointer dragging and wheel navigation. |

The wall also disables animation when the content does not overflow or when the user has enabled `prefers-reduced-motion: reduce`.

#### Fade And Seam Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `fade` | `MarqueeWallFadeEdge \| ReadonlyArray<MarqueeWallFadeEdge>` | None | Enables top, bottom, left, or right fade overlays. |
| `fadeColor` | `string` | `var(--color-bg)` | Color at the opaque end of each gradient. It should match the surface behind the wall. |
| `fadeSize` | `number \| string \| Partial<Record<MarqueeWallFadeEdge, number \| string>>` | 40px vertical, 112px horizontal | Sets one thickness or per-edge thickness. |
| `copyGap` | `number \| string` | `8` | Gap between primary and clone copies. The actual seam is measured from rendered geometry. |

The default fade sizes are 40 pixels for top and bottom edges and 112 pixels for left and right edges. A CSS length such as `var(--chip-gap)` can keep the seam responsive, provided the rendered copies use compatible spacing.

#### Layout And Content Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `className` | `string` | Styles the outer container. Sizing belongs here, including a height cap for vertical walls or a width constraint for horizontal walls. |
| `contentClassName` | `string` | Styles each copy of the content track. |
| `contentStyle` | `CSSProperties` | Applies inline styles to each copy. Useful for shared responsive gap values. |
| `children` | `ReactNode \| ((ctx: { isClone: boolean }) => ReactNode)` | Supplies the logical content. A callback can render a lighter or decorative clone. |
| `sync` | `MarqueeSyncController` | Joins this wall to a shared position driver. |
| `trackId` | `string` | Enables offset publication and stamps the outer container with `data-marquee-track`. |

Content should be clone-safe: it should not depend on refs, duplicate DOM IDs, or mount effects that cannot safely run for a clone. The clone is `aria-hidden` and its focusable descendants are suppressed, but it remains clickable for the shared loop-clone treatment.

### `MarqueeWallFades`

`MarqueeWallFades` renders the edge overlays independently of the track. It is useful for composite surfaces that contain multiple marquee rows but need one shared fade layer over the whole stack.

Each overlay is absolutely positioned, ignores pointer events, and exposes a `data-marquee-fade` edge marker. The parent surface must establish a positioned containing block. Fade overlays use a higher stacking level than FLIP flight ghosts so moving content dissolves under the fade in the same way as stationary content.

### `MarqueeSyncController`

`MarqueeSyncController` coordinates multiple wall instances:

- `register(member)` adds a wall transform writer and returns an unregister function.
- `subscribe(listener)` reports driver-election changes to React.
- `isDriver(member)` identifies the current animation driver.
- `publish(pos)` stores one position and fans it out to every registered member.
- `readPosition()` returns the last published position for a promoted driver.

A controller elects the first registered member as driver. If that member unmounts, the next surviving member is promoted. The promoted engine starts from the last published position instead of snapping to zero.

### `useMarqueeSync`

`useMarqueeSync` creates a controller whose lifetime is tied to the calling component instance. Its lazy state initialization avoids constructing throwaway member sets during rerenders. Pass the returned controller to sibling `MarqueeWall` instances that must remain pixel-locked.

### `MarqueeTrackOffset`

`MarqueeTrackOffset` describes the applied translation and loop size:

| Field | Meaning |
| --- | --- |
| `x` | Current applied horizontal translation in pixels. |
| `y` | Current applied vertical translation in pixels. |
| `wrapX` | Horizontal seam distance, or zero on a vertical wall. |
| `wrapY` | Vertical seam distance, or zero on a horizontal wall. |

### Offset And Clone Helpers

- `getMarqueeTrackOffset(trackId)` returns the last known translation and wrap dimensions for a named wall. The registry deliberately survives unmount so a remount can be compared with the predecessor during a morph.
- `getMarqueeAppliedOffset(trackContainer)` reads the transform actually applied to the first track child in the DOM. Capture-side code should use this value because a freshly remounted wall may not have applied its first transform frame yet.
- `getMarqueeCloneTwin(trackContainer, element, selector)` finds the same indexed item in the clone copy. It returns `null` when the element is not in the primary copy, the clone is absent, or the selector does not find a matching item.

## Animation And Data Flow

The animation engine owns the floating position and wrap behavior. The wall supplies the measured seam, speed, active state, pause predicate, and transform writer. Every engine update goes through `applyPos`, which either writes the local transform or publishes the position to a synchronization controller.

```mermaid
sequenceDiagram
    participant View as Viewport and User
    participant Wall as MarqueeWall
    participant Engine as Marquee Engine
    participant Sync as Sync Controller
    participant DOM as Track DOM
    View->>Wall: Content, layout, and interaction state
    Wall->>Wall: Measure copy size and seam
    Wall->>Engine: Active flag, speed, wrap, pause predicate
    Engine->>Wall: Position on animation frame
    Wall->>Sync: Publish position when synchronized
    Sync->>DOM: Apply position to every member
    Wall->>DOM: Apply local transform when unsynchronized
    View->>Wall: Hover, drag, wheel, or visibility change
    Wall->>Engine: Pause, resume, or move position
```

### Measurement And Looping

Measurement proceeds as follows:

1. The primary copy is measured along the selected axis.
2. The available container dimension is read along the same axis.
3. Overflow is set when the copy is more than one pixel larger than the available space.
4. If a clone exists, the offset between the primary and clone copies becomes the exact wrap size.
5. Before the clone mounts, numeric `copyGap` provides a temporary fallback of copy size plus gap.
6. A `ResizeObserver` repeats measurement when the container or primary copy changes size.

The measured seam is preferable to arithmetic based only on `copyGap`, because CSS variables, responsive layout, font changes, and wrapping can change the actual distance between copies.

### Direction And Reverse Continuity

For forward movement, the track translation is the negative engine position. For reverse movement, the translation is the position minus the wrap size. On activation, reverse walls seed the engine near the end of the wrap when necessary so the first painted frame does not jump by one complete copy.

## Interaction And Accessibility

### Hover And Visibility Pauses

Hover pausing applies to hover-capable pointers and ignores touch pointers. The wall uses a near-viewport gate so animation frames stop when the wall is outside the configured observation margin. The shared autoplay behavior also accounts for document visibility. If a pointer-leave event is missed because the page loses focus or an overlay interrupts the pointer, page-hidden cleanup clears the stale hover flag.

### Reduced Motion

When reduced motion is requested, the marquee does not mount its clone or transform engine. The wall remains static. If `dragScroll` is enabled and content overflows, the wall falls back to native axis-specific scrolling so users can still reach clipped content without forced animation.

### Clone Focus Handling

The clone is marked `aria-hidden`. `useSuppressCloneFocus` suppresses focusable descendants in the clone while preserving click behavior. This prevents duplicate keyboard stops and duplicate accessible content while maintaining loop interaction semantics for pointer-driven surfaces.

### Manual Drag And Wheel Scrolling

Manual scrolling is opt-in and is designed for interactive quick-action walls:

1. A pointer press records the starting coordinate and engine position without immediately capturing the pointer.
2. Movement greater than three pixels establishes a drag.
3. Only then does the container capture the pointer, allowing ordinary taps to reach child actions.
4. The pointer delta is converted to a wrapped engine position, with direction adjusted for `reverse`.
5. Auto-marquee is suppressed during the gesture and for 1,200 milliseconds afterward.
6. A real drag suppresses its trailing synthetic click so a drag does not trigger a chip action.
7. Wheel handling consumes only the dominant axis. The listener is native and non-passive so consumed horizontal movement can prevent browser history-swipe behavior.

Cross-axis wheel movement is ignored, allowing the surrounding page to continue scrolling normally.

## FLIP And Morph Coordination

A wall with `trackId` publishes its current transform and wrap distance in a module-level registry. This supports transitions where content is removed and remounted while the wall is still drifting.

The intended distinction is:

- Use `getMarqueeAppliedOffset` when reading the current DOM position during capture.
- Use `getMarqueeTrackOffset` when correcting for drift between capture and a later render, including drift that occurred immediately before unmount.
- Use `getMarqueeCloneTwin` when a morph needs to resolve the corresponding item in the loop clone.

```mermaid
flowchart TD
    Capture["Capture Element Geometry"] --> Applied["Read Applied DOM Transform"]
    Applied --> Flight["Create FLIP or Morph Flight"]
    Registry["Read Registered Track Offset"] --> Drift["Correct for Marquee Drift"]
    Drift --> Flight
    Primary["Primary Item"] --> Twin["Find Indexed Clone Twin"]
    Twin --> Target["Resolve Visible Loop Target"]
    Flight --> Fade["Fade Overlay Clips Flight"]
    Target --> Fade
```

The registry is not cleared merely because a wall mounts. This is intentional: a same-ID remount in one commit must retain the previous wall's final drift long enough for the morph system to calculate correct flight origins. Structural deactivation clears the transform and records a zero offset.

## Synchronization Lifecycle

Synchronized walls share a controller but retain independent transform writers. The controller stores mutable membership, driver identity, and position in closure state. React observes only driver-election changes through `useSyncExternalStore`.

```mermaid
stateDiagram-v2
    [*] --> Unregistered
    Unregistered --> Driver: First member registers
    Unregistered --> Follower: Later member registers
    Driver --> Driver: Publish position to members
    Driver --> Follower: Driver unregisters
    Follower --> Driver: Next member is promoted
    Follower --> Unregistered: Member unregisters
    Driver --> Unregistered: Last member unregisters
```

This arrangement prevents cleanup code from calling state setters on peer components that may be unmounting in the same React commit. It also preserves the shared position across driver promotion.

## Styling And Layout Guidance

- Put the sizing constraint on `className`, not on the content copy.
- Use `contentClassName` for the layout of every copy, such as a wrapping chip row or fixed-width grid.
- Keep `contentStyle` identical for both copies unless the render callback intentionally varies clone content.
- Match `copyGap` to the visual gap between items when possible. A CSS variable can be shared by `copyGap` and the content layout.
- Ensure `fadeColor` matches the actual background surface. A mismatched color creates a visible rectangular gradient.
- Use vertical fades with a height-constrained container. A flex-filled container taller than its content should not be covered by fades over empty space.
- Prefer transform movement over nested scrolling in deck panels or other surfaces that prohibit inner scrollers.

## Typical Configuration Patterns

### Decorative Horizontal Wall

```tsx
<MarqueeWall
  fade="right"
  contentClassName="flex gap-2"
  className="max-w-full"
>
  {chips}
</MarqueeWall>
```

This uses the default animated mode, derives a horizontal axis from the right fade, and pauses on hover.

### Interactive Quick-Action Wall

```tsx
<MarqueeWall
  dragScroll
  pauseOnHover
  fade={["left", "right"]}
  copyGap="var(--quick-action-gap)"
  contentClassName="flex gap-[var(--quick-action-gap)]"
>
  {({ isClone }) => renderActions({ isClone })}
</MarqueeWall>
```

The render callback can omit identifiers or other stateful details from the clone while preserving the same visible action layout.

### Synchronized Walls

```tsx
const sync = useMarqueeSync();

<MarqueeWall sync={sync} trackId="pending-actions">
  {pendingActions}
</MarqueeWall>
<MarqueeWall sync={sync} trackId="resolved-actions">
  {resolvedActions}
</MarqueeWall>
```

Both walls follow one position driver. Their geometry should be compatible while mounted together; synchronization does not make different axes, copy sizes, or seam lengths visually identical.

## Operational Invariants

The module relies on these invariants:

1. Only one member of a synchronization controller drives the shared animation frame.
2. Every published position is applied to every registered member without recursively republishing.
3. A paused run gate preserves the current transform.
4. Structural deactivation restores the track's natural transform.
5. The clone is present only when animation is structurally active.
6. The measured copy-to-copy offset is the authoritative loop seam.
7. Manual movement uses the same position writer as automatic movement, including synchronized walls.
8. A drag does not capture the pointer until movement crosses the drag threshold.
9. Reduced-motion users receive a static experience, with native scrolling retained for opt-in manual walls.
10. Named track offsets remain available across remounts for morph coordination.

## Troubleshooting

### The Wall Does Not Move

Check that the content actually overflows the container, the wall is not in plain mode, reduced motion is not enabled, and `animate` is true. For synchronized walls, also verify that at least one member is registered and that the current member is the elected driver.

### The Seam Is Visible

Ensure the layout gap between copies matches `copyGap`. Prefer a shared CSS variable for both the content gap and the prop. Remember that the component measures rendered geometry, so wrapping, font loading, or responsive changes can alter the seam.

### A Fade Looks Like A Box

Set `fadeColor` to the exact surface color behind the wall. Also verify that the selected edge and fade size match the direction and container dimensions.

### Interactive Chips Stop Responding After Drag Scrolling Is Enabled

The component intentionally delays pointer capture until movement exceeds three pixels. If a consumer adds its own pointer capture on pointer-down, it can bypass this protection and retarget ordinary taps. Child actions should also remain clone-safe.

### Content Is Inaccessible Under Reduced Motion

When `dragScroll` is enabled, the reduced-motion fallback uses native scrolling. Confirm that the container has a usable dimension along the selected axis and that no surrounding CSS prevents scrolling.

## Dependencies And Ownership

The implementation is supplied by the OpenFrame Frontend Core library rather than defined in this repository. Its direct internal collaborators are:

- `useMarqueeEngine` for frame timing, speed, wrapping, and position state.
- `useAutoplay` for document or application-level play state.
- `useInView` and `NEAR_VIEWPORT_ROOT_MARGIN` for near-viewport activation.
- `useMediaQuery` for reduced-motion detection.
- `useResetOnPageHidden` for stale pointer-state recovery.
- `useSuppressCloneFocus` for clone accessibility behavior.
- `cn` for class composition.

The frontend application consumes this functionality through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact recorded for the repository. The module itself does not define a network endpoint, persistence model, or server-side data flow; it operates entirely on caller-provided React content and browser layout state.

## Source Reference

All component behavior described here is implemented in [openframe-oss-lib `marquee-wall.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/marquee-wall.tsx).