# Chat Quick Action Wall

The Chat Quick Action Wall module provides the reusable wall layout for quick-action chips in chat and related surfaces. It combines the shared quick-action data shape with the shared marquee engine, supporting static or animated presentation, loading skeletons, responsive brick-style rows, mixed chip themes, and interactive chip selection.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source file is [quick-action-wall.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/quick-action-wall.tsx).

## Purpose And Scope

The Chat Quick Action Wall is the composition layer between quick-action data and the visual wall in which that data is displayed. It is intended for:

- Chat-agent action sets shown above or around a composer.
- Marketing, onboarding, and demonstration walls that use the same chip language.
- Mixed action streams, such as interleaved IT and security actions.
- Interactive walls whose chips submit an action, as well as decorative walls whose chips are tags.
- Loading states that must preserve the approximate geometry of the loaded wall.

The module does not define a server-side action registry or resolve agent colors. Consumers supply the chips and, when needed, a default theme. The component forwards motion and interaction behavior to `MarqueeWall` and delegates chip rendering to `QuickActionChipFromData`.

## Public API

### QuickActionWall

`QuickActionWall` accepts a `QuickActionWallProps` object and returns either one marquee wall or a stack of horizontal marquee rows.

| Prop | Type | Purpose |
| --- | --- | --- |
| `chips` | Read-only array of `QuickActionChip` | Actions to render. A chip with `onSelect` is interactive; a chip without it is rendered as a tag. |
| `theme` | `QuickActionThemeSpec` | Default theme for chips that do not provide their own theme. |
| `mode` | `animated` or `plain` | Selects marquee behavior. Animated mode is the default; plain mode disables motion and blur-based overflow treatment. |
| `lozenges` | Boolean | Requests the classification lozenge for each chip unless a chip-specific value overrides it. |
| `axis` | Marquee axis | Selects the marquee direction for a non-brick wall. |
| `reverse` | Boolean | Reverses marquee movement. |
| `speed` | Number | Marquee speed in pixels per second. The underlying default is used when omitted. |
| `animate` | Boolean | Enables or disables animation. Animation is also disabled while loading. |
| `pauseOnHover` | Boolean | Pauses movement while the pointer is over the wall. |
| `dragScroll` | Boolean | Enables manual drag and wheel scrolling through the marquee engine. |
| `fade` and `fadeSize` | Marquee fade options | Configure overflow fade edges and their size. |
| `copyGap` | Number or string | One spacing value for chip gaps, repeated-copy seams, and brick-row gaps. |
| `minChips` | Number | Requests enough repeated copies to make a track overflow and engage the loop. In brick mode it is distributed across rows. |
| `rows` | Number | Enables brick mode and defines the maximum number of stacked rows. |
| `agentSlug` | String | When set to `fae` or `mingo`, caps brick mode at two rows and grows the active row count with the supplied chip count. |
| `loading` | Boolean | Forces loading skeletons instead of the supplied chips. |
| `skeletonCount` | Number | Number of loading chips to draw; defaults to 24. |
| `className` | String | Class name for the outer wall container. |
| `contentClassName` | String | Class name for each marquee copy's content layout. |
| `sync` | `MarqueeSyncController` | Synchronizes a non-brick wall with sibling marquee walls. |

### QuickActionWallProps

`QuickActionWallProps` deliberately keeps layout and motion controls at the wall boundary. This allows a host surface to choose between a compact agent wall and a larger decorative wall without changing the underlying chip data.

Important defaults are:

- `mode` is `animated`.
- `animate` is enabled, subject to loading and the behavior of `MarqueeWall`.
- `dragScroll` is disabled.
- `skeletonCount` is 24.
- The spacing value is `var(--chip-wall-gap)` unless `copyGap` is supplied.
- Brick mode uses 14 chips per row before the first measurement and adapts after the wall and chips have been laid out.

### interleave

`interleave<T>(a, b)` merges two read-only arrays by alternating elements at each index. If one array is longer, its remaining elements are appended in their original order.

For example, two streams conceptually shaped as `A1, A2` and `B1, B2, B3` produce `A1, B1, A2, B2, B3`. The function is deterministic and does not reorder an input between renders. It is useful when a host wants one stable wall containing two action categories.

## Architecture Overview

The module is a thin orchestration layer over three shared concerns: loading state, chip presentation, and marquee layout.

```mermaid
flowchart TD
    Host["Chat or decorative host"] --> Props["QuickActionWallProps"]
    Props --> Wall["QuickActionWall"]
    Wall --> Loading["Loading scope and loading prop"]
    Wall --> Chip["QuickActionChipFromData"]
    Chip --> ChipButton["QuickActionChipButton"]
    Wall --> Marquee["MarqueeWall"]
    Marquee --> Track["Animated or plain chip track"]
    Wall --> Interleave["interleave helper"]
    Interleave --> Props
```

### Component Responsibilities

| Component or helper | Responsibility |
| --- | --- |
| `QuickActionWall` | Chooses the rendering mode, prepares tracks or rows, coordinates loading, and passes layout options to the marquee engine. |
| `QuickActionWallProps` | Defines the consumer-controlled data, appearance, motion, sizing, loading, and synchronization contract. |
| `interleave` | Produces a deterministic alternating merge of two action arrays. |
| `QuickActionChipFromData` | Converts a `QuickActionChip` record into the shared chip presentation, applying the wall default theme and lozenge setting. |
| `QuickActionChipButton` | Supplies the chip's loading geometry when the wall is loading. |
| `MarqueeWall` | Provides scrolling, overflow handling, fading, reduced-motion behavior, manual scrolling, and optional synchronization. |
| `LoadingItems` and `useLoadingScope` | Provide consistent loading collection behavior and allow an enclosing loading scope to control the wall. |

## Rendering Modes

### Single-Track Mode

When `rows` is absent or not greater than zero, the component renders one `MarqueeWall`. Its content uses a wrapping flex layout by default, so chips can form a wall inside the available space. The caller may replace that layout with `contentClassName`, for example to request a single-row strip.

The component passes through `axis`, `reverse`, `speed`, `animate`, `pauseOnHover`, `dragScroll`, `fade`, `fadeSize`, and `sync`. It also passes the resolved spacing value to both `copyGap` and the content style, keeping the chip spacing aligned with the repeated-copy seam.

### Brick-Wall Mode

When `rows` is a positive number, the component renders a vertical stack of independent horizontal marquees. Each row has its own loop, while the outer container supplies the shared vertical gap and the stack-level fade mask.

Brick mode uses these rules:

1. The original chips are distributed across active rows before duplicates are added.
2. Distribution is index-based, so row `r` receives chips whose original index satisfies `index % stackRows === r`.
3. Each row is padded by repeating its own chips until it reaches the per-row overflow target.
4. Every row uses the same horizontal axis and spacing value.
5. The fade is applied once to the complete stack rather than independently to each row.
6. The active row count grows with the chip supply for the built-in `fae` and `mingo` agents, but never exceeds two rows.
7. Other surfaces retain the requested `rows` cap.

This approach preserves distinct actions across rows while ensuring each row can loop independently. It also avoids the visual holes that a column-aligned grid would create when chip widths differ.

## Responsive Padding And Measurement

A marquee only needs repeated content when the content would otherwise fit inside its viewport. The module therefore pads tracks selectively rather than always duplicating chips.

### Single-Track Padding

For single-track mode, `minChips` is the optional padding target. If the supplied chip count is below the target, the component repeats the complete chip list. Repeated chips receive suffixed identifiers such as `__r1`, preserving stable React keys while retaining the original chip properties and behavior.

If `minChips` is not supplied, the component leaves the input list unchanged. This is appropriate for walls whose layout or synchronization strategy already guarantees overflow.

### Brick-Mode Padding

Brick mode calculates a per-row target using the following priority:

1. An explicit `minChips` value, divided across the active rows.
2. An adaptive target based on the measured wall width and the narrowest rendered interactive chip.
3. A fallback target of 14 chips per row before layout measurement is available, including server rendering.

The adaptive calculation is conceptually:

```text
per-row target = ceil(wall width / narrowest chip width) + 2
```

The calculated result is bounded between four and 60 chips. The narrowest measured chip is never allowed below 12 pixels for the purpose of this calculation, which protects against degenerate sub-pixel measurements without changing the actual rendered chip.

The component measures the brick container synchronously on mount and observes later size changes with `ResizeObserver` when available. It measures button widths only for interactive walls because those walls are the cases where short content needs padding. A decorative wall keeps the fallback behavior.

## Loading Behavior

Loading is controlled by two sources:

- `useLoadingScope()`, which allows an enclosing surface to put the wall into a shared loading state.
- The explicit `loading` prop, which allows the wall's host to control loading locally.

Either source causes the wall to render loading chips instead of the supplied data. The skeleton chip count is `skeletonCount`, and labels use a deterministic cycle of widths from `WALL_SKELETON_LABEL_CH`. Each skeleton reserves an icon slot and uses the same chip loading form as the loaded chip, which reduces layout movement when real data arrives.

Animation is disabled while loading. In brick mode, the number of skeleton rows is held at the row cap so the wall does not change height when real actions replace the skeletons. In single-track mode, the skeleton collection is rendered directly inside the marquee content.

```mermaid
flowchart TD
    Start["Wall render"] --> Scope["Read loading scope"]
    Scope --> Explicit["Read loading prop"]
    Explicit --> LoadingCheck{{"Either source loading?"}}
    LoadingCheck -->|"Yes"| Skeletons["Render loading chips and disable animation"]
    LoadingCheck -->|"No"| Data["Prepare supplied chips"]
    Skeletons --> Layout["Render single track or brick rows"]
    Data --> Layout
    Layout --> Ready["Display wall"]
```

## Interaction And Accessibility

A chip remains interactive when its source data provides `onSelect`. The wall passes that interaction state to `QuickActionChipFromData`, and repeated copies preserve the chip's full data so visible copies behave consistently.

The underlying marquee engine is responsible for loop copies and focus handling. Loop clones are hidden from assistive technology and have focus suppressed by the clone wrapper, while the source chip remains available to keyboard users. `pauseOnHover` can be enabled so a moving chip does not evade a pointer click; consumers that need predictable pointer interaction should keep that option enabled.

`dragScroll` is an opt-in interaction intended for surfaces such as embeddable chat. When enabled, users can drag or wheel through the content, and the auto-marquee resumes from the new position after the interaction ends.

Plain mode is the non-motion option. It is useful for consumers that want the chip wall's visual grouping without animation or blur-based marquee treatment. Reduced-motion handling remains part of the shared marquee engine rather than being reimplemented here.

## Data And Control Flow

The normal interactive path is:

```mermaid
sequenceDiagram
    participant Host as Host surface
    participant Wall as QuickActionWall
    participant Chip as QuickActionChipFromData
    participant Engine as MarqueeWall
    participant User as User
    Host->>Wall: Supply chips and wall options
    Wall->>Wall: Resolve loading and layout mode
    Wall->>Chip: Render each chip with default theme
    Wall->>Engine: Provide content, spacing, motion, and fade options
    Engine-->>User: Display chip wall
    User->>Chip: Select an interactive chip
    Chip-->>Host: Invoke the chip action
```

The wall itself does not send chat messages, create dialogs, or resolve backend actions. Those behaviors remain in the `onSelect` handlers and host-level chat orchestration. This separation lets the same wall render interactive chat actions and non-interactive presentation content.

## Theme And Lozenge Resolution

Theme resolution follows a wall-default, chip-specific model:

1. The host may pass `theme` as the default `QuickActionThemeSpec`.
2. A chip's own theme takes precedence when present.
3. `lozenges` establishes the wall-wide default for classification markers.
4. A chip's own `lozenge` value takes precedence over the wall default.
5. The wall does not maintain a theme registry or infer agent colors.

For agent-specific colors, the host is expected to resolve the appropriate theme before rendering, potentially using the shared identity and accent utilities. This keeps presentation policy outside the wall and makes the component usable by surfaces with different branding requirements.

## Spacing And Fade Invariants

`copyGap` is intentionally used in three places:

- The gap between chips in a content copy.
- The gap at the boundary between repeated copies.
- The gap between stacked brick rows.

The default is `var(--chip-wall-gap)`. Keeping these values unified prevents a visible seam from having a different rhythm than the chips themselves and keeps the single-track and brick presentations visually consistent.

In single-track mode, fade options are passed directly to `MarqueeWall`. In brick mode, the outer stack applies `marqueeWallFadeMask` once, and each row receives no independent fade. This produces one continuous edge treatment across the complete wall.

## Integration Guidance

### Interactive Agent Walls

For a compact chat-agent wall:

- Supply chips with `onSelect` handlers.
- Set `rows` to the desired maximum.
- Set `agentSlug` to `fae` or `mingo` when the built-in two-row cap is intended.
- Keep `animate` enabled unless the surface has a motion policy that opts out.
- Consider `pauseOnHover` and `dragScroll` for pointer-heavy or embeddable surfaces.
- Pass an agent-resolved `theme` rather than expecting the wall to infer one.

### Decorative Or Marketing Walls

For a decorative wall:

- Omit `agentSlug` so the host controls the row cap directly.
- Use `mode="plain"` when the surface should remain static.
- Omit `onSelect` from chips to render tags rather than buttons.
- Use `contentClassName` to select a wrapping wall or a single-row strip.
- Use `copyGap` only when the surface genuinely needs a spacing token different from the standard chip wall.

### Loading Policy

The host owns the decision about when a wall is loading. It may use the shared loading scope for page-level coordination or pass `loading` for a local state. The wall should not be treated as an empty-state component: an empty `chips` array is distinct from a loading wall, and the host should choose the appropriate product behavior.

## Performance Characteristics

The component uses memoization for single-track padding so repeated arrays are rebuilt only when the chip list or padding target changes. Brick rows are derived during the brick-mode render because their distribution depends on the active row count and measured geometry.

Measurement is limited to brick mode. The component stores the measured wall width and narrowest button width, updates only when those values change, and disconnects its `ResizeObserver` on cleanup. The bounded adaptive target prevents unusually small measurements from creating unbounded duplicate content.

Repeated copies intentionally duplicate chip records with suffixed IDs. This makes React identity stable within the wall and keeps the repeated copy geometrically equivalent to the original. Consumers should therefore make chip selection handlers safe to invoke from any visible copy.

## Testing And Maintenance Considerations

Changes to this module should preserve the following invariants:

- `interleave` remains deterministic and preserves the relative order of both inputs.
- Loading skeletons do not animate and do not cause an avoidable height jump in brick mode.
- A repeated chip retains its original visual and interaction properties.
- Brick rows receive original chips before row-local padding is applied.
- `copyGap` remains the source for chip, seam, and brick-stack spacing.
- Agent walls never exceed two rows when the agent slug is `fae` or `mingo`.
- Explicit `minChips` takes precedence over adaptive brick-mode padding.
- Single-track synchronization is forwarded through `sync`.
- Plain mode does not accidentally re-enable marquee animation or stack-level fades.
- Clone accessibility remains delegated to the shared marquee implementation.

When changing the wall, validate both pre-measurement behavior and post-`ResizeObserver` behavior. Responsive regressions commonly appear when a narrow composer, a wide desktop wall, or a very short chip label changes the calculated repeat count.

## Module Boundaries

The Chat Quick Action Wall owns wall composition, repetition, row distribution, loading geometry, and wall-level presentation policy. It does not own:

- The definition of the `QuickActionChip` data model.
- Individual chip styling or icon rendering.
- Chat dialog creation or message submission.
- Agent identity lookup or theme registry management.
- Marquee physics, clone accessibility, or reduced-motion implementation.

Those responsibilities belong to the shared quick-action chip, chat orchestration, identity/theme, and marquee layers supplied by the frontend core artifact. Keeping these boundaries intact allows the wall to remain a reusable presentation component across chat, onboarding, and promotional surfaces.
