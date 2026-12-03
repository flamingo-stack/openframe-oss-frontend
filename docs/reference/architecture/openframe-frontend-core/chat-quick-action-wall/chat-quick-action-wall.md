# Chat Quick Action Wall

The Chat Quick Action Wall is the shared presentation component for displaying chat actions as themed chips in a static wall, a scrolling marquee, or a compact multi-row brick layout. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the pinned preview package dependency.

The component combines three responsibilities:

- Normalize and render shared `QuickActionChip` data.
- Keep short chip collections visually full by repeating items with deterministic suffixed identifiers.
- Delegate scrolling, fading, drag interaction, and motion behavior to the shared `MarqueeWall` engine.

Source: [Quick Action Wall implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/quick-action-wall.tsx)

## Module Scope

The module exports three core definitions:

| Definition | Role |
| --- | --- |
| `QuickActionWall` | React client component that renders a chip wall or stacked brick wall. |
| `QuickActionWallProps` | Configuration contract for appearance, interaction, motion, loading, and layout. |
| `interleave` | Generic deterministic alternating merge utility for two ordered arrays. |

The wall is intentionally presentation-focused. It does not fetch actions, resolve agent themes, submit chat prompts, or own navigation. Consumers supply the chip data and callbacks; the wall supplies layout, loading geometry, repetition, and marquee behavior.

## Architecture Overview

`QuickActionWall` is an adapter between shared chat-chip data and the shared marquee surface. Its direct collaborators are provided by the same frontend-core artifact.

```mermaid
flowchart TD
    Consumer["Chat or Marketing Consumer"] --> Wall["QuickActionWall"]
    Wall --> ChipData["QuickActionChipFromData"]
    ChipData --> ChipButton["QuickActionChipButton"]
    Wall --> Marquee["MarqueeWall"]
    Marquee --> Fades["MarqueeWallFades"]
    Wall --> Loading["LoadingItems and Loading Scope"]
    ChipData --> Theme["Per-Chip Theme or Wall Default"]
    Consumer --> Runtime["Selection Callbacks and Surface Options"]
```

### Dependency Responsibilities

- **`QuickActionChipFromData`** converts each supplied `QuickActionChip` into the shared chip visual. A chip with `onSelect` is treated as interactive; a chip without it is decorative or tag-like.
- **`QuickActionChipButton`** supplies the loading form. The wall uses it for skeleton chips so loading geometry closely matches loaded geometry.
- **`MarqueeWall`** owns the track, axis, animation, overflow detection, pause behavior, drag scrolling, synchronization, and copy gap handling.
- **`MarqueeWallFades`** draws a single fade layer over a brick stack. A plain brick wall omits this layer.
- **`LoadingItems` and `useLoadingScope`** provide the loading-state boundary and repeated loading items.
- **`cn`** combines consumer-provided class names with the wall's default layout classes.

## Rendering Modes

The wall has two mutually exclusive layout paths.

### Single-Track Mode

When `rows` is unset or not greater than zero, the wall renders one `MarqueeWall`. Its content defaults to a wrapping flex layout, making it suitable for a normal chip wall or a vertical marquee whose axis is selected by the caller. The wall forwards fade and synchronization options directly to the marquee engine.

### Brick-Wall Mode

When `rows` is a positive number, the wall renders several independent horizontal `MarqueeWall` instances inside one clipped stack. Each row has its own track and wrap cycle, while the stack shares one pitch and one fade layer.

Brick mode is horizontal by design. The caller's `axis` is ignored in this path and each row receives `axis="x"`. The stack gap, chip gap, and clone-seam gap all use the same resolved `copyGap` value.

```mermaid
flowchart LR
    Input["Chip Input"] --> Mode{"Rows Configured?"}
    Mode -->|"No"| Track["One Marquee Track"]
    Mode -->|"Yes"| Split["Split Originals Across Rows"]
    Split --> Pad["Pad Each Row Independently"]
    Pad --> Rows["Independent Horizontal Tracks"]
    Track --> Surface["Wall Surface"]
    Rows --> Surface
    Surface --> Fade["Optional Overflow Fades"]
```

## Data Model And Theming

The `chips` prop is a read-only array of the shared `QuickActionChip` shape. Each chip may carry its own theme and lozenge configuration. The optional `theme` prop is a wall-level default used only when a chip does not provide its own theme. This allows one wall to mix classifications, such as IT and security actions, without requiring the wall to know how colors are selected.

Theme resolution is deliberately delegated to the caller. The implementation documentation specifically describes agent colors as being resolved outside the wall, for example through an identity-based helper, and then passed as a `QuickActionThemeSpec`.

The `lozenges` prop supplies a wall-level default that asks rendered chips to show their theme lozenge. A chip's explicit `lozenge` value takes precedence over this default.

## Prop Reference

### Content And Appearance

| Prop | Description |
| --- | --- |
| `chips` | Ordered chip data to render. This is the only required prop. |
| `theme` | Default theme for chips without a per-chip theme. |
| `lozenges` | Enables theme lozenges by default. |
| `mode` | `animated` by default; `plain` disables motion and blur-style overflow treatment. |
| `className` | Class name for the outer wall container. In brick mode it controls the stack container. |
| `contentClassName` | Class name for each content copy. It can change wrapping behavior, such as selecting a single-row flex layout. |
| `copyGap` | Shared gap for chips, clone seams, and brick-row spacing. Defaults to `var(--chip-wall-gap)`. |

### Motion And Scrolling

| Prop | Description |
| --- | --- |
| `axis` | Marquee axis for single-track mode. The marquee determines the default when omitted. |
| `reverse` | Reverses marquee direction. |
| `speed` | Marquee speed in pixels per second. The documented default is 40 pixels per second from `MarqueeWall`. |
| `animate` | Enables animation when content is ready. Defaults to `true`. |
| `pauseOnHover` | Pauses movement while the pointer is over the track. |
| `dragScroll` | Enables manual drag and wheel scrolling, after which automatic movement resumes from the current position. |
| `sync` | Shares a `MarqueeSyncController` with sibling walls that need coordinated movement. This applies to single-track mode. |
| `fade` | One fade edge or multiple fade edges forwarded to the marquee. |
| `fadeColor` | Background color into which the fade blends. |
| `fadeSize` | Fade sizing forwarded to the marquee. |

### Layout And Repetition

| Prop | Description |
| --- | --- |
| `rows` | Maximum row count for brick mode. Positive values activate brick mode. |
| `agentSlug` | When equal to `fae` or `mingo`, limits brick mode to two rows and grows the active row count from chip supply. |
| `minChips` | Repetition budget. In single-track mode it pads the complete track; in brick mode it is divided across active rows. |

### Loading

| Prop | Description |
| --- | --- |
| `loading` | Explicitly displays loading chips. |
| `skeletonCount` | Number of loading chips, defaulting to 24. |

Loading is also activated by `useLoadingScope`. The effective state is the scope state OR the explicit `loading` prop, so a host can control loading globally or locally.

## Data Flow

The wall preserves caller order. In normal rendering, it maps the resulting list to `QuickActionChipFromData`. In loading rendering, it maps a count to `QuickActionChipButton` instances with reserved icon space and deterministic label widths.

```mermaid
sequenceDiagram
    participant Host as "Host Surface"
    participant Wall as "QuickActionWall"
    participant Chip as "QuickActionChipFromData"
    participant Engine as "MarqueeWall"
    Host->>Wall: "Provide chips and layout options"
    Wall->>Wall: "Resolve loading and copy gap"
    alt "Loading"
        Wall->>Wall: "Create skeleton chips"
        Wall->>Engine: "Render without animation"
    else "Loaded single track"
        Wall->>Wall: "Pad track when requested"
        Wall->>Chip: "Render ordered chip data"
        Wall->>Engine: "Render one marquee track"
    else "Loaded brick wall"
        Wall->>Wall: "Split originals across rows"
        Wall->>Wall: "Pad each row with its own repeats"
        Wall->>Engine: "Render one horizontal track per row"
    end
    Engine-->>Host: "Display wall with optional fades"
```

## Repetition And Stable Identity

A marquee only loops content that overflows its container. A small action set could otherwise fit entirely inside the available width and remain static. The wall therefore supports repeat padding.

### Single-Track Padding

When `rows` is not active, `minChips` is the padding target. If the input has fewer chips than the target, the wall repeats the complete input enough times to reach the target. The first copy preserves its original objects and identifiers. Later copies clone each chip and append a suffix in the form `__r<number>`.

The result is deterministic for a stable input array: item order does not change between renders, and each repeated chip retains the original selection behavior and presentation data.

### Adaptive Brick Padding

Brick mode computes a per-row target. An explicit `minChips` takes priority and is divided across the active row count. Otherwise, the wall measures the container and the narrowest rendered button, then estimates the target as:

```text
ceil(container width / narrowest chip width) + 2
```

The adaptive count is clamped between 4 and 60. Before measurement, during server rendering, or when no interactive button has been measured, the fallback is 14 chips per row. A minimum measured width of 12 pixels protects the calculation from degenerate sub-pixel values.

This measurement strategy avoids relying on one guessed chip width. It keeps a narrow container from receiving excessive duplicates while still ensuring that a wide container has enough content to engage the marquee loop.

## Brick-Mode Row Algorithm

The row algorithm is intentionally split into two phases:

1. Determine the active row count.
2. Distribute unique originals across those rows.
3. Pad each row using only the originals assigned to that row.

For ordinary surfaces, the active row count is the configured `rows` value. For `fae` and `mingo`, the configured value is capped at two. The data row count is the smaller of that cap and the number of rows required by `ceil(chips.length / 14)`, with at least one row for a non-empty layout. While loading, the stack uses the row cap so the loaded result does not cause a row-count jump.

Original chips are distributed by index modulo the active row count. Each row is then repeated independently until it reaches the per-row target. This prevents one row from containing only duplicates while another row contains all unique actions.

```mermaid
flowchart TD
    Chips["Ordered Original Chips"] --> Cap["Resolve Row Cap"]
    Cap --> Agent{"Built-In Agent?"}
    Agent -->|"fae or mingo"| Two["Cap At Two Rows"]
    Agent -->|"Other or Unset"| Config["Use Configured Rows"]
    Two --> Split["Assign By Index Modulo Row Count"]
    Config --> Split
    Split --> Measure["Resolve Per-Row Target"]
    Measure --> Repeat["Repeat Only Each Row's Own Chips"]
    Repeat --> TrackRows["Render Independent Tracks"]
```

## Loading Behavior

Loading is designed to preserve the wall's visual footprint.

- The wall reads both the loading scope and the explicit `loading` prop.
- Skeleton chips use the same button component and reserve icon space.
- Label widths cycle through `WALL_SKELETON_LABEL_CH`, creating a realistic spread rather than identical placeholders.
- The default skeleton count is 24, enough to overflow typical wall caps.
- Animation is disabled while loading, preventing placeholder motion.
- In brick mode, skeletons occupy the row cap, so the number of rows remains stable when real chips arrive.
- Once loaded, the wall switches to real chips and permits animation according to `animate`.

## Interaction And Accessibility

Interactive behavior comes from the chip data and the marquee engine rather than from a separate wall-level selection API.

- Chips with `onSelect` render as buttons through `QuickActionChipFromData`.
- Chips without `onSelect` remain non-interactive visual tags.
- Repeated copies preserve the complete chip data, so visible repeated instances behave consistently.
- Hover pausing is intended to prevent a moving chip from escaping under the pointer during selection.
- Marquee clones are managed by the shared engine. The implementation describes clone wrappers as hidden from assistive technology and focus-suppressed, while visible chip copies remain usable.
- Plain mode removes wall motion and skips the brick stack's fade layer, providing a surface-level opt-out for reduced visual movement or decorative contexts.

Consumers should still provide meaningful chip labels and selection behavior. The wall does not add labels, keyboard actions, analytics, or submission semantics on their behalf.

## Measurement Lifecycle

Brick mode uses a ref attached to the outer stack and measures after mount. The measurement reads the stack's `offsetWidth` and the `offsetWidth` of rendered buttons. A `ResizeObserver` updates the values when the container changes size. The observer is disconnected during cleanup.

The effect depends on the `chips` array. This allows newly rendered interactive chip geometry to be measured after the chip set changes. Static or decorative walls do not provide button measurements and therefore use the safe fixed fallback.

```mermaid
stateDiagram-v2
    [*] --> Unmeasured
    Unmeasured --> Measured: "Mounted brick stack"
    Measured --> Measured: "Resize observed"
    Measured --> Unmeasured: "Chip set changes"
    Unmeasured --> Fallback: "No measurable buttons or SSR"
    Fallback --> Measured: "Interactive chips laid out"
    Measured --> [*]: "Observer cleanup"
```

## Utility: `interleave`

`interleave(a, b)` creates a new array by taking index-matched values alternately from the first and second input arrays. It iterates to the longer input length and skips missing positions. The function does not mutate either input.

For example, the conceptual result for `[A, B]` and `[1, 2, 3]` is `[A, 1, B, 2, 3]`. The implementation uses a simple index loop, so it is predictable and preserves the order within both source arrays.

The current `QuickActionWall` rendering path does not call `interleave`; the utility is exported for related consumers that need to create one deterministic mixed stream before passing chips to a wall or another presentation component.

## Operational Considerations

### Choosing A Mode

Use single-track mode when the surface needs one wrapping wall, one vertical or horizontal track, or synchronized marquee behavior. Use brick mode when the surface needs multiple horizontal courses that share a visual wall pitch.

Use `plain` when motion and fades are not appropriate. Otherwise, leave `mode` as `animated` and let `MarqueeWall` disable motion when content fits, reduced motion is active, or loading is in progress.

### Choosing Repetition

Use `minChips` when a surface needs a predictable repetition budget. Omit it in adaptive brick mode to let the wall measure the real layout. Avoid padding FLIP-tracked or otherwise identity-sensitive consumers unless duplicated identifiers are explicitly supported by that surface.

### Agent Walls

Set `agentSlug` only when the wall belongs to a built-in chat agent. The special values `fae` and `mingo` activate the compact two-row cap. Decorative, marketing, and onboarding surfaces should omit the prop unless they intentionally need this behavior.

### Gap Consistency

Treat `copyGap` as a wall-wide pitch. Changing it changes chip spacing, the gap at copy seams, and the vertical gap between brick rows. This is preferable to independently styling those gaps because independent values can reveal the loop seam or make rows look misaligned.

## Failure Modes And Diagnostics

| Symptom | Likely Cause | Diagnostic Direction |
| --- | --- | --- |
| A short wall does not move | The content does not overflow and no padding target was supplied. | Set `minChips`, or use adaptive brick mode. |
| A brick row has too many duplicates | A large explicit `minChips` was divided across rows. | Reduce the budget or omit it and use adaptive measurement. |
| The wall has more agent rows than expected | `agentSlug` is not exactly `fae` or `mingo`, or the configured `rows` value is already smaller. | Check the slug and configured cap. |
| A loading wall moves | A host may be bypassing the wall's loading state or using a different component around it. | Confirm `useLoadingScope()` and `loading` resolve to true. |
| A repeated chip cannot be selected | The issue is likely in the supplied chip callback or the shared marquee clone handling. | Verify `onSelect` exists and inspect the shared chip and marquee implementations. |
| A row stops scrolling after resize | Measurement may not have produced interactive button widths. | Check that chips render as buttons and that the container has a non-zero width. |

## Testing Guidance

Tests for consumers of the Chat Quick Action Wall should cover behavior rather than internal DOM details:

- Required `chips` render in caller order.
- A chip with `onSelect` is interactive; a chip without it is not treated as a button.
- Wall-level theme and lozenge defaults apply without overriding explicit per-chip values.
- `plain` mode does not request animation or brick-stack fades.
- `minChips` creates deterministic suffixed copies without changing the original chip identifiers.
- Brick mode distributes originals across rows before applying repetition.
- `fae` and `mingo` never exceed two rows.
- Loading uses the requested skeleton count and disables animation.
- `interleave` handles unequal arrays and does not mutate its inputs.

The core implementation is owned by the shared library rather than this application repository. When changing integration behavior, validate the host's supplied chip data and props first, then consult the linked library source for component-level changes.

## Summary

The Chat Quick Action Wall is a reusable visual boundary around quick actions. It keeps data ownership with the host, keeps chip presentation in the shared chip components, and keeps motion mechanics in the shared marquee engine. Its distinctive logic is deterministic repetition, adaptive brick-row padding, stable loading geometry, and compact row handling for built-in chat agents.
