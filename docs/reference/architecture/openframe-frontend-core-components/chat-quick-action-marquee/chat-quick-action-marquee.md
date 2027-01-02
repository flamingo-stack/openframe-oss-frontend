# Chat Quick Action Marquee

The Chat Quick Action Marquee module provides a single horizontal strip of quick-action chips for chat surfaces. It converts caller-owned action data into the shared quick-action wall and marquee engine, supporting continuous horizontal motion, static rendering, direction changes, hover pausing, reduced-motion behavior, interaction callbacks, repeat padding, and synchronized sibling strips.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend. Its source is [quick-action-marquee.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/quick-action-marquee.tsx).

## Purpose and Scope

Chat Quick Action Marquee is the single-row marquee preset for the broader `QuickActionWall` component. It owns the adapter layer between the simple marquee-facing item model and the wall-facing `QuickActionChip` model:

- Maps each item identifier, label, and icon into a chip.
- Wraps the item-level selection callback in a chip-level callback.
- Configures the wall for horizontal, non-wrapping content.
- Converts the public direction option into the wall's reverse flag.
- Applies a consistent chip and copy gap.
- Disables repeat padding in plain mode.
- Preserves a synchronization controller when the marquee is paired with another strip.
- Returns no rendered output for an empty item list.

The module does not fetch actions, decide which actions are available, submit prompts, or manage chat state. Those responsibilities remain with the consuming chat surface and the surrounding quick-action components.

## Module Architecture

```mermaid
flowchart LR
    Consumer["Chat Surface"] --> Items["QuickActionMarqueeItem[]"]
    Items --> Marquee["QuickActionMarquee"]
    Marquee --> Mapping["Chip Mapping with useMemo"]
    Mapping --> Wall["QuickActionWall"]
    Wall --> Chip["QuickActionChip Rendering"]
    Wall --> Engine["MarqueeWall Engine"]
    Engine --> Output["Horizontal Chip Strip"]
    Sync["Optional MarqueeSyncController"] --> Engine
```

### Architectural Responsibilities

| Layer | Responsibility | Relevant API |
| --- | --- | --- |
| Consumer | Supplies actions and optionally handles selection | `items`, `onSelect` |
| Chat Quick Action Marquee | Defines the single-row preset and adapts item data | `QuickActionMarquee`, `QuickActionMarqueeProps` |
| Quick Action Wall | Renders chips, pads short tracks, and delegates motion | `QuickActionWall` |
| Quick Action Chip | Renders each action as a decorative tag or interactive chip | `QuickActionChip`, `QuickActionChipFromData` |
| Marquee Wall | Applies horizontal movement, pausing, motion preferences, and synchronization | `MarqueeSyncController` |

## Core Components and Types

### QuickActionMarqueeItem

`QuickActionMarqueeItem` is the input model for one action.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier. The wall may suffix this identifier on repeated copies so React keys remain unique. |
| `label` | `string` | Yes | One-line visible action label. |
| `icon` | `ReactNode \| QuickActionIconSpec` | No | Either a pre-rendered icon node or the declarative icon specification accepted by the quick-action chip system. |

The item model intentionally excludes presentation fields such as variant, theme, lozenge, and selection state. Chat Quick Action Marquee supplies the narrow presentation contract required for a marquee; consumers that need richer chip configuration should use the lower-level quick-action components.

### QuickActionMarqueeProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `ReadonlyArray<QuickActionMarqueeItem>` | — | Actions to display. An empty array renders nothing. |
| `mode` | `'animated' \| 'plain'` | `'animated'` | Continuous marquee motion or a static chip row. |
| `direction` | `'left' \| 'right'` | `'left'` | Travel direction. Rightward travel is represented internally by `reverse: true`. |
| `speed` | `number` | `40` | Horizontal speed in pixels per second. The shared marquee engine uses position-based motion, so speed does not vary with the number of actions. |
| `pauseOnHover` | `boolean` | `true` | Pauses movement while the rendered strip is hovered when enabled. |
| `onSelect` | `(item: QuickActionMarqueeItem) => void` | Omitted | Makes chips interactive and receives the original item when a chip is selected. If omitted, chips are decorative. |
| `minChips` | `number` | `12` | Minimum number of chips in the animated track after repeat padding. This helps a short action list overflow a wide container and engage the loop. |
| `sync` | `MarqueeSyncController` | Omitted | Optional controller for pixel-locking this strip with a sibling marquee. |
| `className` | `string` | Omitted | Additional class name applied to the wall container. |

## Rendering and Data Flow

```mermaid
sequenceDiagram
    participant Consumer as "Chat Surface"
    participant Marquee as "QuickActionMarquee"
    participant Wall as "QuickActionWall"
    participant Engine as "MarqueeWall"
    participant User as "User"

    Consumer->>Marquee: Provide items and display options
    Marquee->>Marquee: Map items to QuickActionChip values
    Marquee->>Wall: Pass chips and horizontal wall configuration
    Wall->>Engine: Render flex-nowrap content and motion options
    Engine-->>User: Display the chip strip
    User->>Engine: Hover or move pointer
    Engine-->>User: Pause or resume according to pauseOnHover
    User->>Wall: Select an interactive chip
    Wall->>Marquee: Invoke mapped callback with original item
    Marquee-->>Consumer: Call onSelect(item)
```

### Item Mapping

The component memoizes the chip conversion with `useMemo`. Each input item becomes a `QuickActionChip` with the same `id`, `label`, and `icon`. When `onSelect` exists, the component creates a closure that calls the consumer callback with the complete original item rather than only the chip identifier or label.

The memoized mapping changes when either `items` or `onSelect` changes. This avoids rebuilding the chip array on unrelated renders while keeping callbacks aligned with the latest inputs.

### Empty State

When `items.length` is zero, the component returns `null`. No wall, wrapper, placeholder, or marquee engine is mounted. Consumers that need a loading state or an empty-state message must render that state outside Chat Quick Action Marquee or use a higher-level wall that provides loading behavior.

## Display Modes

### Animated Mode

Animated mode is the default. Chat Quick Action Marquee passes the configured `speed`, direction, hover behavior, and optional synchronization controller to Quick Action Wall. The wall pads short lists to `minChips` before delegating to Marquee Wall. The loop engages when the resulting track overflows its container.

The default `minChips` value of `12` is intended to provide enough content for a wide, full-bleed section. It is a minimum rather than a requirement to duplicate an already-long list: when the supplied list already meets or exceeds the target, no padding is required.

### Plain Mode

Plain mode is the consumer's opt-out from motion. It renders the supplied actions once and does not request repeat padding because Chat Quick Action Marquee passes `undefined` for `minChips`. The result is a static, non-looping row with the same chip mapping and horizontal layout.

```mermaid
flowchart TD
    Start["Receive items"] --> Empty{{"Items empty?"}}
    Empty -->|"Yes"| Null["Render nothing"]
    Empty -->|"No"| Map["Map items to chips"]
    Map --> Mode{{"Mode plain?"}}
    Mode -->|"Yes"| Static["Render one static row"]
    Mode -->|"No"| Pad["Repeat short track to minChips"]
    Pad --> Motion["Run horizontal marquee"]
    Static --> Finish["Show quick-action strip"]
    Motion --> Finish
    Null --> Finish
```

## Interaction Model

Without `onSelect`, the wall receives chips without a selection handler. They are rendered as decorative tags and should not be treated as action controls.

When `onSelect` is provided, every original and repeated chip copy receives equivalent interaction behavior through the mapped chip callback. A selection invokes:

```typescript
onSelect(item)
```

where `item` is the original `QuickActionMarqueeItem`. Repeat-copy identifiers used internally by the wall do not replace the item passed to the consumer.

This design also means a consumer should make selection handlers idempotent when the same action is visible in more than one repeated copy. The component does not distinguish between an original chip and a padded copy at the callback boundary.

## Motion, Direction, and Accessibility

### Direction and Speed

The public direction is translated as follows:

| Public setting | Wall setting |
| --- | --- |
| `direction="left"` | `reverse={false}` |
| `direction="right"` | `reverse={true}` |

`speed` is expressed in pixels per second and defaults to `40`. It is passed unchanged to the shared wall engine. The position-based engine keeps perceived speed stable as the number of actions changes.

### Hover Pause

`pauseOnHover` defaults to `true` and is passed to both wall layers. This allows a user to pause a moving strip while inspecting or targeting a chip. Set it to `false` only when uninterrupted motion is an intentional part of the surface.

### Reduced Motion

The component documentation states that motion is always subject to the user's `prefers-reduced-motion` preference. Consumers should therefore treat animated mode as a request for motion, not a guarantee that motion will be shown. The shared marquee implementation is responsible for honoring the preference.

## Synchronizing Sibling Marquees

The optional `sync` property accepts a `MarqueeSyncController`. It is intended for two related strips, such as pending and resolved action rows, that must remain pixel-locked under one position driver.

The controller coordinates the following lifecycle:

1. Each marquee registers its transform writer.
2. One registered member becomes the driver.
3. The driver publishes its position on each animation frame.
4. Other members consume the published position instead of advancing independently.
5. If the driver unmounts, the controller elects a survivor and seeds it from the last published position to avoid snapping back to the beginning.

Synchronization affects motion position, not item selection, action ordering, or the conversion of items into chips. A synchronized pair should use compatible layout and speed settings to avoid visual disagreement caused by different content geometry.

## Layout and Spacing

Chat Quick Action Marquee configures Quick Action Wall with:

- `axis="x"` for horizontal movement.
- `contentClassName="flex-nowrap items-center"` to keep one horizontal row and vertically center its chips.
- `copyGap="var(--spacing-system-xsf)"` to establish the gap between repeated copies.
- The wall's shared gap handling so chip spacing and copy seams remain consistent.

The component does not impose a fixed width or height. Its parent determines the available container width, while the wall decides whether the track overflows and whether an animated loop is necessary.

## Integration Guidance

A typical consumer prepares stable action data and decides whether actions should be selectable. The following example uses only the public marquee-facing model:

```tsx
import { QuickActionMarquee } from '@flamingo-stack/openframe-frontend-core';

const items = [
  { id: 'summarize', label: 'Summarize', icon: summarizeIcon },
  { id: 'draft-reply', label: 'Draft a reply', icon: replyIcon },
];

export function ChatActions() {
  return (
    <QuickActionMarquee
      items={items}
      onSelect={item => submitChatAction(item.id)}
    />
  );
}
```

For a static fallback, set `mode` to `plain`:

```tsx
<QuickActionMarquee items={items} mode="plain" />
```

For a rightward, slower strip that does not pause on hover:

```tsx
<QuickActionMarquee
  items={items}
  direction="right"
  speed={28}
  pauseOnHover={false}
/>
```

The package import path in the examples represents the library artifact consumed by the application. The exact application-level export configuration is owned by the consuming application.

## Behavioral Invariants

- Empty input produces no DOM output from this component.
- The original item object is preserved for selection callbacks.
- Action order is preserved when items are first mapped to chips.
- Animated mode may repeat the sequence to create overflow, but plain mode does not request repeats.
- Repeated visual copies use internally suffixed identifiers while retaining the same action behavior.
- The strip is always configured as a single horizontal row.
- The default direction is leftward and the default speed is `40` pixels per second.
- Hover pausing is enabled by default.
- Motion remains governed by the shared marquee engine's reduced-motion behavior.
- Synchronization is optional and does not change the item or callback contract.

## Performance Considerations

The component keeps the item-to-chip transformation memoized and delegates measurement, repeat padding, overflow detection, and animation to Quick Action Wall and Marquee Wall. Consumers can help maintain predictable rendering by:

- Supplying stable item identifiers.
- Avoiding unnecessary recreation of the `items` array when its contents have not changed.
- Keeping `onSelect` stable where practical, because it is part of the mapping memoization dependency list.
- Choosing `minChips` based on the widest expected layout rather than an arbitrarily large value.
- Using plain mode when motion and repeat copies provide no product value.

## Dependencies and Ownership

Chat Quick Action Marquee is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by OpenFrame OSS Library. The module directly relies on:

- Quick Action Wall for chip rendering, repeat padding, layout, and wall-level motion configuration.
- Quick Action Chip types for icon compatibility and chip data shape.
- Marquee Wall through Quick Action Wall for horizontal animation and synchronized positioning.
- React's `useMemo` for stable chip mapping between relevant input changes.

The application remains responsible for selecting the action set, supplying icons, handling selected actions, and deciding where the marquee appears in the chat experience.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library repository:

- [Chat Quick Action Marquee source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/quick-action-marquee.tsx)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)
