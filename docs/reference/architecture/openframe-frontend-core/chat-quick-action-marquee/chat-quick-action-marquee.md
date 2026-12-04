# Chat Quick Action Marquee

The Chat Quick Action Marquee module provides a single-row presentation for chat quick actions. It adapts the shared `QuickActionWall` component into a horizontal strip that can either scroll continuously or render as a static row. The module lives in the shared OpenFrame frontend core library and is consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The implementation is available in [`quick-action-marquee.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/quick-action-marquee.tsx).

## Purpose and Scope

Chat Quick Action Marquee solves the presentation problem for a compact, horizontally overflowing set of suggested chat actions. It is responsible for:

- Translating marquee-specific item data into the shared quick-action chip model.
- Selecting animated or plain rendering.
- Configuring horizontal movement, direction, speed, hover behavior, and repeat padding.
- Preserving interactive behavior across the primary and cloned marquee copies.
- Providing an optional synchronization controller for paired marquee strips.
- Returning no UI when the supplied item list is empty.

It does not create prompts, fetch actions, manage chat threads, or submit messages. The caller owns the action data and supplies `onSelect` when a chip should be actionable.

## Architecture Overview

Chat Quick Action Marquee is a thin composition layer. Its public component creates `QuickActionChip` records and delegates layout, cloning, overflow detection, animation, accessibility behavior, and motion policy to `QuickActionWall` and the underlying `MarqueeWall`.

```mermaid
flowchart LR
    Caller["Chat surface or feature"] --> Props["QuickActionMarqueeProps"]
    Props --> Map["useMemo item-to-chip mapping"]
    Map --> Wall["QuickActionWall"]
    Wall --> Chip["QuickActionChip rendering"]
    Wall --> Marquee["MarqueeWall"]
    Marquee --> Engine["useMarqueeEngine"]
    Marquee --> Motion["Reduced-motion and viewport gates"]
    Marquee --> Clone["Primary and clone copies"]
    Sync["Optional MarqueeSyncController"] --> Marquee
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `QuickActionMarquee` | Defines the single-row preset and converts public items into shared chip data. |
| `QuickActionMarqueeItem` | Describes one stable, labeled action and its optional icon. |
| `QuickActionMarqueeProps` | Configures content, motion, direction, interaction, padding, synchronization, and styling. |
| `QuickActionWall` | Owns chip rendering, repeat padding, content layout, and forwarding of marquee options. |
| `MarqueeWall` | Measures overflow, mounts the clone, applies transforms, handles fades, and manages motion. |
| `useMarqueeEngine` | Advances the position in animation frames at the configured speed and wraps it at the measured seam. |

## Public API

### `QuickActionMarqueeItem`

```tsx
interface QuickActionMarqueeItem {
  id: string;
  label: string;
  icon?: ReactNode | QuickActionIconSpec;
}
```

- `id` is the stable identity used when the item becomes a chip. The wall adds suffixes to repeated copies internally so React keys remain distinct.
- `label` is the visible action text.
- `icon` may be a pre-rendered React node or a declarative `QuickActionIconSpec` resolved by the shared chip implementation.

### `QuickActionMarqueeProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `ReadonlyArray<QuickActionMarqueeItem>` | required | Items displayed by the strip. An empty array renders `null`. |
| `mode` | `'animated' \| 'plain'` | `'animated'` | Enables the endless marquee or opts into a static row. |
| `direction` | `'left' \| 'right'` | `'left'` | Selects travel direction. Rightward travel is forwarded as `reverse`. |
| `speed` | `number` | `40` | Movement speed in pixels per second for the shared marquee engine. |
| `pauseOnHover` | `boolean` | `true` | Pauses the animation while a pointer is over the strip. |
| `onSelect` | `(item) => void` | omitted | Makes chips interactive and receives the original item when selected. |
| `minChips` | `number` | `12` | Repeat target for animated single-track content so the track can overflow wide containers. |
| `sync` | `MarqueeSyncController` | omitted | Shares one position driver with a sibling marquee. |
| `className` | `string` | omitted | Additional class names for the outer wall. |

The marquee also respects the shared wall's automatic motion gates. Animation only runs when the content overflows, motion is not reduced, and the wall is eligible to run near the viewport. In plain mode, the component omits marquee padding and renders each item once.

## Rendering and Data Flow

The component maps each input item with `useMemo`. The mapping preserves the item identity, label, and icon, while wrapping the caller's callback so the callback receives the original `QuickActionMarqueeItem` rather than the internal chip record.

```mermaid
flowchart TD
    Items["Input items"] --> Empty{"Items present?"}
    Empty -->|"No"| Null["Render nothing"]
    Empty -->|"Yes"| Convert["Map to QuickActionChip records"]
    Convert --> Select{"onSelect supplied?"}
    Select -->|"Yes"| Buttons["Interactive chip buttons"]
    Select -->|"No"| Tags["Decorative chip tags"]
    Buttons --> Wall["QuickActionWall"]
    Tags --> Wall
    Wall --> Layout["Horizontal flex-nowrap layout"]
    Layout --> Overflow{"One copy overflows?"}
    Overflow -->|"No"| Static["One natural copy"]
    Overflow -->|"Yes"| Copies["Primary plus clone copy"]
    Copies --> Motion{"Animated mode and motion allowed?"}
    Motion -->|"No"| Frozen["Static or native-scroll fallback"]
    Motion -->|"Yes"| Moving["Position-based marquee"]
```

## Layout Behavior

`QuickActionMarquee` fixes the wall axis to `x` and passes `contentClassName="flex-nowrap items-center"`. This is the key difference from the more general wall preset: the chips remain on one horizontal line rather than wrapping or forming multiple rows.

The component passes `copyGap="var(--spacing-system-xsf)"`. The shared wall uses this value for the spacing between chips, the seam between the primary and clone copies, and any related wall geometry. Keeping one gap value prevents a visible discontinuity when the animation wraps.

### Empty and Fitting Content

- If `items.length` is zero, `QuickActionMarquee` returns `null` before mounting the wall.
- If one rendered copy fits within its container, `MarqueeWall` does not mount the animated clone or transform driver.
- If the content overflows in animated mode, the wall renders a clone and moves the track across the measured wrap distance.
- Plain mode displays one copy without marquee fades or repeat padding.

### Repeat Padding

Animated mode forwards `minChips` to `QuickActionWall`. The wall repeats the original chip sequence until the track reaches the requested target. Repeated chips receive suffixed IDs, while their labels, icons, and selection handlers remain equivalent to the originals.

This padding is a layout aid, not a data operation. It does not create new logical actions and should not be used as a source of action identity.

## Interaction Model

When `onSelect` is omitted, each chip is decorative. When it is supplied, every rendered chip, including a repeated clone, receives an action handler that invokes the callback with the corresponding original item.

This design gives the caller a simple interaction contract:

1. Provide stable IDs and presentation data.
2. Provide `onSelect` if selecting an action should affect the composer or chat state.
3. Treat the callback argument as the authoritative item identity.
4. Avoid assuming that a visible DOM instance is unique, because overflow creates cloned copies.

The marquee itself does not decide what selection means. A host may insert a prompt, open a guided flow, navigate to a feature, or perform another chat-specific action.

## Motion and Accessibility

The motion path is delegated to `MarqueeWall` and `useMarqueeEngine`:

- `speed` is interpreted as pixels per second, so movement remains position-based rather than depending on the number of loop iterations.
- `direction="right"` sets `reverse` and preserves continuity at the wrap boundary.
- `pauseOnHover` adds a pointer-based pause reason without resetting the current position.
- Viewport visibility gates animation work when the wall is away from the viewport.
- `prefers-reduced-motion: reduce` prevents the animated marquee from mounting.
- When a reduced-motion wall is also configured for manual scrolling by a lower-level consumer, the shared wall can fall back to native overflow scrolling. `QuickActionMarquee` itself does not expose the lower-level `dragScroll` option.

The interactive state is determined by `onSelect`, so callers should provide meaningful labels and ensure that selection remains usable from keyboard interaction through the shared chip component. Clone handling is owned by `QuickActionWall` and `MarqueeWall`; consumers should not attempt to hide or disable cloned instances themselves.

## Synchronizing Sibling Strips

The optional `sync` prop is intended for paired strips, such as two visually related rows that must remain pixel-locked. The controller elects one mounted wall as the driver. The driver publishes its position, and the paired wall applies the same position using its own transform writer.

```mermaid
sequenceDiagram
    participant Driver as Driver marquee
    participant Controller as Sync controller
    participant Peer as Sibling marquee
    Driver->>Controller: Register position writer
    Peer->>Controller: Register position writer
    Controller-->>Driver: Driver seat
    Driver->>Controller: Publish position each frame
    Controller->>Peer: Apply shared position
    Driver->>Controller: Unregister on unmount
    Controller-->>Peer: Re-elect surviving driver
```

A synchronized pair should use compatible content geometry and the same general motion configuration. The controller preserves the last position during driver re-election so the surviving wall does not restart from the origin.

## Usage Pattern

The following example shows the intended application-level contract. The action callback remains application-owned; the marquee only presents and forwards the selected item.

```tsx
import { QuickActionMarquee } from '@flamingo-stack/openframe-frontend-core';

const quickActions = [
  { id: 'summarize', label: 'Summarize this issue' },
  { id: 'recent-events', label: 'Show recent events' },
  { id: 'draft-response', label: 'Draft a response' },
] as const;

export function ChatQuickActions() {
  return (
    <QuickActionMarquee
      items={quickActions}
      onSelect={item => {
        openComposerWithPrompt(item.label);
      }}
      className="w-full"
    />
  );
}
```

For a static presentation, use `mode="plain"`:

```tsx
<QuickActionMarquee items={quickActions} mode="plain" />
```

For slower or faster movement, set `speed` in pixels per second. For the opposite direction, use `direction="right"` rather than manually changing CSS transforms.

## Configuration Guidance

### Choosing Animated or Plain Mode

Use animated mode when the action strip is an ambient discovery surface and the content should communicate that more actions are available. Use plain mode when motion is undesirable, when the surrounding surface already provides navigation, or when a host needs a predictable static row.

### Choosing `minChips`

The default target of 12 is designed to create a sufficiently long course for wide layouts. Increase it when the strip is displayed in a substantially wider container or when repeated seams become noticeable. Decrease it only when the host has a narrow surface and the repeated course would be unnecessarily large.

`minChips` affects visual repetition, not the number of logical actions. Do not infer action counts from rendered chip nodes.

### Stable IDs

Use stable, unique IDs for the supplied items. The wall adds internal suffixes to repeated copies, but stable source IDs are still needed for predictable React reconciliation and callback behavior.

### Callback Identity

Because chip callbacks are derived from `items` and `onSelect`, changing either input causes the mapped chip array to be recomputed. Keep item arrays and callbacks stable when practical, especially in frequently rendered chat surfaces.

## Dependencies and System Fit

The module is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its direct runtime composition is limited to chat quick-action and marquee primitives:

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend app"] --> Core["openframe-frontend-core artifact"]
    Core --> MarqueeModule["Chat Quick Action Marquee"]
    MarqueeModule --> WallModule["Quick Action Wall"]
    WallModule --> ChipModule["Quick Action Chip"]
    WallModule --> MarqueeModuleBase["Marquee Wall"]
    MarqueeModuleBase --> EngineModule["Marquee Engine"]
    MarqueeModuleBase --> MotionHooks["Viewport and motion hooks"]
```

The component does not directly depend on chat transport, NATS, GraphQL, or a prompt service. Those concerns belong to the host surface and are reached only through the callback or through data prepared by the host.

## Operational Considerations

- **No data loading:** The component has no loading state or network request of its own. Empty content produces no markup rather than a loading placeholder.
- **No action registry:** Labels, IDs, icons, and callback semantics are supplied by the caller.
- **No theme registry:** The marquee item type exposes only an icon; chip theming is resolved by the shared wall or by other higher-level presets.
- **Overflow is measured:** Whether the loop engages depends on rendered geometry, container size, and motion preferences.
- **Clone-aware testing:** Interactive tests should verify that selecting a visible original or repeated chip invokes the same logical item callback.
- **Responsive testing:** Test narrow and wide containers, because a strip may animate at one width and remain static at another.
- **Reduced-motion testing:** Verify that the content remains available and readable when reduced motion is enabled.

## Testing Checklist

When changing this module or its shared dependencies, verify:

1. An empty `items` array renders no component output.
2. One or more items render in a single horizontal row.
3. Omitted `onSelect` produces decorative chips.
4. Supplied `onSelect` produces interactive chips and passes the original item.
5. Plain mode renders items once without marquee motion or repeat padding.
6. Animated mode repeats short lists up to the configured target.
7. Left and right directions preserve continuous travel at the seam.
8. Hover pauses without resetting the current position.
9. Reduced-motion preferences disable animation while leaving the actions visible.
10. Synchronized sibling marquees remain aligned through driver re-election.

## Source and Ownership

The implementation is maintained in the OpenFrame frontend core library rather than in this application repository. This repository consumes the library artifact at the pinned package reference documented in the repository ecosystem facts. Changes to the component's behavior should therefore be coordinated with the library source and validated in the application surfaces that embed it.
