# Marquee Wall Ui

The Marquee Wall Ui module provides a reusable React wall for content that either remains clipped and static or moves continuously through an overflow region. It is implemented in the OpenFrame frontend core library and consumed by the frontend application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module combines an overflow-aware layout, transform-based animation, optional manual navigation, reduced-motion behavior, synchronized walls, loop cloning, edge fades, and FLIP-morph coordination. Its design deliberately avoids creating an inner scrolling element during animation, which makes it suitable for constrained layouts such as mobile panels and embedded chat surfaces.

Source implementation: [marquee-wall.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/marquee-wall.tsx)

## Purpose and Scope

Marquee Wall Ui solves the presentation problem of showing more chips, links, logos, or other repeated content than a bounded region can display at once.

Its primary responsibilities are to:

- Measure whether the primary content copy overflows its container.
- Render a second copy only when an animated loop is structurally required.
- Move both copies with a transform rather than an inner native scroller.
- Repeat the content at an accurately measured seam, including CSS-driven gaps.
- Pause or stop work according to visibility, page visibility, reduced-motion preferences, hover, and user interaction.
- Optionally let several walls share one position driver and remain pixel-locked.
- Expose track geometry for FLIP transitions that cross wall mounts and unmounts.
- Apply a consistent fade mask at one or more edges.

The module is a presentation primitive. It does not fetch data, own item state, or decide how individual children respond to activation. Consumers provide clone-safe content and choose the movement and interaction policy through `MarqueeWallProps`.

## Architecture Overview

The module is an exported component and a small set of coordination utilities. The component owns DOM measurement and event wiring, while the shared marquee engine owns frame-by-frame position progression.

```mermaid
flowchart TD
    Consumer["Frontend consumer"] --> Wall["MarqueeWall"]
    Wall --> Measure["Overflow and seam measurement"]
    Wall --> Gates["Visibility and motion gates"]
    Wall --> Engine["Shared marquee engine"]
    Engine --> Position["Position writer"]
    Position --> Transform["Track transform"]
    Wall --> Clone["Primary and clone copies"]
    Wall --> Fade["Edge fade mask"]
    Sync["MarqueeSyncController"] --> Position
    Wall --> Track["FLIP track registry"]
    Track --> Morph["Morph coordination"]
```

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository. The application receives it through the pinned frontend-core package described by the repository dependency metadata.

## Rendering Model

A wall has three structural layers:

1. **Container** — the relative, clipped region. It receives the optional `trackId`, fade style, pointer handlers, and sizing class.
2. **Track** — the transform target. It is horizontal for the `x` axis and vertical for the `y` axis.
3. **Copies** — the primary content copy and, only while the marquee is structurally active, a clone copy separated by `copyGap`.

```mermaid
flowchart LR
    Container["Clipped wall container"] --> Track["Transform track"]
    Track --> Primary["Primary content copy"]
    Track --> Gap["Measured seam gap"]
    Gap --> Clone["Clone content copy"]
    Primary --> Items["Consumer-provided items"]
    Clone --> CloneItems["Clone-safe item rendering"]
```

The clone is marked as hidden from assistive technology and its focusable descendants are suppressed. It remains clickable, allowing the shared loop-clone interaction model while preventing duplicate keyboard stops. A render callback can receive `isClone` when the primary and clone need different markup, such as decorative clone items without FLIP identifiers.

When content fits, when reduced motion is enabled, or when `mode` is `plain`, the wall renders only the primary copy. A temporary run pause does not remove the clone or transform layer: the current visual position is preserved and the wall resumes without a snap.

## Position and Animation Flow

The animation path is transform-based. The engine advances a logical position, wraps that position by the measured seam size, and calls the wall's position writer. The writer converts logical position to a translation along the selected axis.

For forward movement, the translation is the negative logical position. For reverse movement, the translation is the logical position minus the wrap size. This keeps the two copies contiguous at the seam.

```mermaid
sequenceDiagram
    participant Frame as Animation frame
    participant Engine as Marquee engine
    participant Writer as Position writer
    participant Track as Track element
    participant Registry as Track offset registry
    Frame->>Engine: Advance position by speed
    Engine->>Engine: Wrap position by measured seam
    Engine->>Writer: Publish logical position
    Writer->>Track: Apply translate3d transform
    Writer->>Registry: Store applied offset and wrap
    Track-->>Frame: Paint current copy pair
```

The animation speed is expressed in pixels per second. The default is `40`, allowing consumers to use one speed unit across marquee surfaces. The engine is active only when all required gates allow motion:

- The content overflows.
- `mode` is `animated`.
- The user has not requested reduced motion.
- `animate` is enabled.
- The wall is near the viewport and the page is visible.
- The wall is the current driver when synchronization is enabled.
- No applicable pause reason is active.

Stopping the run gate freezes the current transform. It does not reset the logical position or remove the clone. Structural deactivation, such as content becoming small enough to fit, clears the transform and returns the wall to its natural layout position.

## Component API

### `MarqueeWall`

`MarqueeWall` accepts `MarqueeWallProps` and renders one bounded wall. The most important properties are grouped below.

| Property | Default | Description |
| --- | --- | --- |
| `mode` | `animated` | Selects `animated` behavior or a fully plain clipped wall. |
| `axis` | Derived | Uses `y` when a top or bottom fade is present; otherwise uses `x`. |
| `reverse` | `false` | Reverses travel: rightward on `x` or downward on `y`. |
| `speed` | `40` | Logical movement speed in pixels per second. |
| `animate` | `true` | Run gate for the marquee; disabling it freezes the current position. |
| `pauseOnHover` | `true` | Pauses for non-touch pointers over the wall. |
| `dragScroll` | `false` | Enables pointer dragging and dominant-axis wheel navigation. |
| `fade` | Undefined | One edge or a list of top, bottom, left, and right edges to fade. |
| `fadeSize` | Axis-specific defaults | One size or a per-edge size map for the fade mask. |
| `copyGap` | `8` | Gap between primary and clone copies. CSS lengths are supported. |
| `className` | Undefined | Class for the outer container and its sizing constraints. |
| `contentClassName` | Undefined | Class applied to every copy. |
| `contentStyle` | Undefined | Inline style applied to every copy. |
| `children` | Required | A React node or a render callback receiving `isClone`. |
| `sync` | Undefined | A shared `MarqueeSyncController` for pixel-locked walls. |
| `trackId` | Undefined | Stable identifier for FLIP offset publication and DOM stamping. |

The outer container is always positioned relatively. In animated mode it is clipped with hidden overflow. With reduced motion and `dragScroll`, an overflowing wall instead uses native scrolling along its axis, with the scrollbar visually hidden, so users can still reach content without animation.

### Content Contract

Children must be safe to render twice. They should be ref-free, avoid unique DOM identifiers, and avoid mount effects whose behavior would be incorrect for a clone. A render callback is preferred when the clone needs a distinct accessibility or animation representation.

The content class and style are applied independently to both copies. This allows a consumer to keep item pitch and the seam gap aligned through the same responsive CSS value.

### `useMarqueeSync`

`useMarqueeSync` creates an instance-lifetime controller for a group of walls. The controller keeps its member set, elected driver, and latest position in closure state. It is intended to be passed to multiple `MarqueeWall` instances that have compatible geometry.

The first mounted wall becomes the driver. Other walls register transform writers and follow the driver's published position. If the driver unmounts, a surviving member is promoted and seeds its engine from the last published position. This prevents a visible reset to the origin.

```typescript
const sync = useMarqueeSync()

return (
  <>
    <MarqueeWall sync={sync} axis="x">
      {items}
    </MarqueeWall>
    <MarqueeWall sync={sync} axis="x">
      {resolvedItems}
    </MarqueeWall>
  </>
)
```

Synchronized walls should be geometry-compatible while mounted together. Synchronization shares a position, not measurement: each member still applies the position using its own axis, direction, and wrap geometry.

### `marqueeWallFadeMask`

`marqueeWallFadeMask` converts an edge selection and optional edge sizes into the CSS properties used by the shared edge-fade implementation. It is exported for composite layouts that need to fade a whole stack once rather than fade every row independently.

If no edge is supplied, it returns the result of the edge-fade utility for an empty edge set. The component itself applies the mask only in animated mode when content actually overflows.

### `getMarqueeTrackOffset`

`getMarqueeTrackOffset(trackId)` returns the latest known applied translation and wrap dimensions for a named track:

- `x` and `y` are the currently applied transform offsets.
- `wrapX` and `wrapY` identify the loop distance on the active axis.
- Unknown identifiers return a shared zero offset.
- The last value deliberately survives unmount so a FLIP transition can correct for drift accrued before the source wall disappeared.

### `getMarqueeAppliedOffset`

`getMarqueeAppliedOffset(trackContainer)` reads the computed transform from the first child of a marquee container. It reports the transform actually painted in the DOM, rather than the registry's last value. This distinction matters after a same-ID wall remount: the registry may still contain the predecessor's final offset while the new wall has not painted its first frame.

### `getMarqueeCloneTwin`

`getMarqueeCloneTwin(trackContainer, element, selector)` finds the corresponding item in the clone copy by item index. It returns `null` when the element is not inside the primary copy, the clone is absent, or the selector does not find a matching item. The helper keeps consumers from depending on the wall's internal copy structure beyond the documented data attributes.

## Interaction and Accessibility Behavior

### Hover and Page Visibility

For hover-capable pointers, entering the wall records a pause reason when `pauseOnHover` is enabled. Touch pointers do not activate hover pausing. A page-hidden or window-focus transition clears the pointer-inside flag so a missed pointer-leave event cannot leave the wall permanently frozen.

Viewport observation uses a near-viewport margin. The wall stops its animation work when it is sufficiently far from view and resumes at the preserved velocity state when it returns. This is separate from a pause reason: off-screen work is stopped, while hover and drag pause the current motion in place.

### Manual Dragging

`dragScroll` adds transform-based pointer navigation without introducing an inner scroller in the animated path.

- A press initially has no pointer capture, preserving normal clicks on child actions.
- Movement beyond a small threshold becomes a drag and then captures the pointer.
- The track follows the pointer along the configured axis.
- The auto-marquee is suppressed during the gesture and for a short resume window afterward.
- A completed drag suppresses its synthetic click so dragging does not activate an item.
- Pointer cancellation and pre-threshold pointer exit release the internal drag state.

The wall uses a native, non-passive wheel listener because consumed along-axis wheel input must call `preventDefault`. Cross-axis wheel input is ignored so the surrounding page can continue to scroll normally. When the wall is in reduced-motion static mode, `dragScroll` falls back to native overflow scrolling rather than transform dragging.

### Clone Semantics

The clone has `aria-hidden` and suppressed focusable descendants. The primary copy remains the accessible source of content. Consumers should not place unique IDs or clone-sensitive mount behavior in children. Click behavior is intentionally retained for clone content where the shared interaction model requires it.

## Measurement and Layout Rules

The wall measures the primary copy along the active axis and compares it with the container's client size. Overflow is enabled only when the copy is larger by more than one pixel, avoiding unstable toggling caused by fractional layout values.

The seam distance is measured from the rendered positions of the two copies when the clone exists. This supports numeric gaps, CSS variables, and responsive layout changes. Before the clone is present, the wall temporarily estimates the seam as copy size plus a numeric gap; a subsequent measurement corrects the value after the clone mounts.

The default fade sizes are:

| Edge | Default size |
| --- | --- |
| `top` | `40px` |
| `bottom` | `40px` |
| `left` | `112px` |
| `right` | `112px` |

Vertical fades imply a vertical axis when `axis` is omitted. Left or right fades imply a horizontal axis, and a wall with no fades defaults to horizontal movement.

## FLIP Coordination

When `trackId` is set, the container receives `data-marquee-track` and every applied frame updates an in-memory registry. The registry records transform and wrap values rather than React state, so frame updates do not trigger renders.

```mermaid
flowchart TD
    Capture["FLIP capture"] --> Applied["Read current DOM transform"]
    Applied --> Origin["Capture visible item origin"]
    Unmount["Source wall unmounts"] --> Registry["Retain last track offset"]
    Registry --> Correct["Correct drift during morph"]
    Remount["Same track remounts"] --> Correct
    Correct --> Twin["Resolve clone twin when needed"]
    Twin --> Flight["Animate visible item flight"]
```

The separation between DOM reads and registry reads is intentional:

- Capture-side calculations use `getMarqueeAppliedOffset` because the current DOM is authoritative.
- Flight-side calculations can use `getMarqueeTrackOffset` because the prior wall's final drift must remain available after unmount.
- The registry is not cleared merely because a wall mounts again; the first painted frame of the new wall replaces the stale value.
- Reverse travel seeds the logical position near the end of the wrap when necessary, preventing a full-wrap jump on the first frame.

## State and Process Flows

### Structural State

```mermaid
stateDiagram-v2
    [*] --> Measuring
    Measuring --> Static: Content fits
    Measuring --> Animated: Overflow and motion allowed
    Measuring --> Static: Reduced motion
    Animated --> Frozen: Run gate paused
    Frozen --> Animated: Run gate resumes
    Animated --> Static: Content fits or motion becomes reduced
    Static --> Animated: Overflow and motion becomes allowed
    Static --> [*]
```

`Frozen` is a visual pause, not a teardown. The clone and transform layer stay mounted so the wall can resume exactly where it stopped. Returning to `Static` clears the transform because the primary copy must return to its natural layout position.

### Manual Input Flow

```mermaid
flowchart TD
    Press["Pointer down"] --> Threshold{{"Movement exceeds threshold?"}}
    Threshold -->|"No"| Tap["Preserve child click"]
    Threshold -->|"Yes"| Capture["Capture pointer"]
    Capture --> Move["Update wrapped logical position"]
    Move --> Publish["Publish local or synchronized position"]
    Publish --> Suppress["Suppress trailing click"]
    Suppress --> Resume["Resume auto-marquee after delay"]
    Tap --> Natural["Run child action normally"]
```

## Integration Guidance

Use an animated wall for content that benefits from passive discovery, such as compact action chips or logo rows. Use `mode="plain"` when the layout should preserve the same clipping structure without motion or fade behavior.

Recommended integration practices:

- Provide a real size constraint through `className`; measurement cannot determine overflow without a bounded container.
- Keep `contentClassName` and `contentStyle` identical between copies unless clone rendering intentionally differs.
- Set `axis` explicitly when fade placement does not fully describe the desired direction.
- Use `trackId` only when FLIP or other transform-aware morph coordination needs the wall's live offset.
- Use `sync` only for walls that should share one logical position and have compatible visual geometry.
- Enable `dragScroll` only when users need to browse items manually; it adds pointer and wheel interaction behavior.
- Keep children clone-safe and avoid unique DOM IDs in repeated content.
- Test both overflow and non-overflow states because the clone exists only in the former.
- Test reduced-motion behavior, including native scrolling for overflowing manually navigable walls.

## Performance Characteristics

The component keeps animation state in refs, engine closures, and the synchronization controller rather than React state. Per-frame updates write transforms directly and publish synchronized positions without rendering the wall again. `ResizeObserver` recalculates copy and seam dimensions when the container or primary copy changes.

Work is reduced through several independent controls:

- No engine or clone is needed when content fits.
- No animation frame runs while the wall is outside the near-viewport region.
- Reduced-motion preferences disable the animated path.
- Hover, drag, and wheel interactions pause progression rather than repeatedly rebuilding the component.
- Synchronized groups run one shared driver loop while fan-out writers update their peers.

The transform track receives `will-change-transform` only while the marquee is structurally mounted. Keeping that layer stable across ordinary pauses avoids compositor teardown and repaint flicker.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic focus |
| --- | --- | --- |
| No movement | Content does not overflow, reduced motion is enabled, or a gate is closed | Check container sizing, media preference, `animate`, and viewport state. |
| Content snaps on resume | The wall was structurally remounted instead of run-paused | Confirm that `animate` changes do not change the rendered structural state. |
| Seam is visible | Copy layout gap and `copyGap` do not match | Measure rendered copy offsets and align the CSS gap with `copyGap`. |
| Synced walls drift | Members have different geometry or a position was written outside the sync path | Keep geometry compatible and route manual updates through the controller. |
| A drag activates an item | The child was activated before the drag threshold or custom handlers bypassed the wall | Preserve the threshold behavior and avoid competing pointer capture. |
| Wall remains frozen after pointer exit | Pointer-leave was interrupted or custom event handling retained stale state | Confirm page-hidden/focus recovery and inspect drag cancellation handling. |
| FLIP animation jumps by one copy | Reverse position was not seeded or the wrong offset source was used | Use the DOM offset for capture and the retained registry offset for flight correction. |
| Clone receives keyboard focus | Clone focus suppression was replaced or child markup does not cooperate | Verify the clone's `aria-hidden` and focus-suppression behavior. |

## Dependency Relationships

The module is assembled from the OpenFrame frontend core library and relies on shared UI infrastructure for:

- Autoplay and page-visibility gating.
- Near-viewport observation.
- Marquee position progression and wrapping.
- Media-query detection for reduced motion.
- Focus suppression for loop clones.
- Class-name composition and edge fade CSS generation.

The frontend application consumes the library artifact at the repository-pinned prerelease version. The source implementation and its exact revision are linked above; behavior changes should be reviewed in that upstream file before updating assumptions in application documentation.

## Maintenance Notes

The synchronization controller is intentionally instance-scoped and stable for the lifetime of the hook call. Do not recreate it on every render. Driver election is external-store based so promotion during unmount does not push state updates into a peer that is simultaneously leaving the tree.

The track-offset registry intentionally retains entries after unmount. Clearing an entry during cleanup would remove the source drift needed by a same-commit FLIP transition. Likewise, avoid clearing the registry merely on mount; the new wall has not necessarily painted its first transform yet.

Changes to copy structure, data attributes, clone accessibility, transform direction, or measurement timing can affect synchronized walls and FLIP consumers even when the visible component API is unchanged. Preserve the following internal contracts when modifying the implementation:

- Primary and clone copies use `data-marquee-copy="primary"` and `data-marquee-copy="clone"`.
- The container uses `data-marquee-track` when `trackId` is supplied.
- Only one synchronized member runs the shared animation driver.
- All position writes for synchronized manual interaction go through `publish`.
- Structural deactivation clears the transform; ordinary pauses preserve it.
