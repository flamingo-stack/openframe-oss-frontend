# Ui Notification Stack

The Ui Notification Stack module provides an animated presentation surface for notifications that have already been collected by the caller. It renders the newest notification at the top, keeps a configurable number of recent notifications fully visible, and gradually folds older notifications into a compact pile of card edges.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. It is a presentation component: it does not fetch, create, remove, or persist notifications. The caller owns the notification list and passes it in oldest-first order.

## Module Responsibilities

The Ui Notification Stack is responsible for:

- Rendering notification nodes in reverse visual order so the newest item is on top.
- Detecting arrivals by comparing the current item count with the previously observed count.
- Expanding newly arrived items while preserving items that have already folded.
- Folding fully visible notifications one at a time, beginning with the oldest visible item.
- Drawing up to two subdued card edges behind the remaining whole notification.
- Animating arrival, displacement, folding, and pile-edge changes with Framer Motion.
- Respecting the user's reduced-motion preference.

It deliberately does not own notification data, notification severity, notification actions, or notification navigation. Those concerns remain in the notification model and tile supplied by the host application.

## Architecture Overview

`NotificationStack` is a controlled visual boundary around caller-owned `NotificationStackItem` values. The component derives its visible window from the item count and maintains only transient display state: how many notifications remain whole and whether the latest render represents an arrival.

```mermaid
flowchart TD
    Caller["Host application"] --> Items["Oldest-first notification items"]
    Items --> Stack["NotificationStack"]
    Stack --> Window["Visible notification window"]
    Stack --> Timing["Linger and fold timers"]
    Stack --> Motion["Framer Motion transitions"]
    Stack --> Pile["Folded pile edges"]
    Window --> Nodes["Caller-provided notification nodes"]
    Motion --> Nodes
    Pile --> Nodes
```

### Component Source

The implementation is in the OpenFrame OSS Library source file:

- [`notification-stack.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/notification-stack.tsx)

The source file defines `NotificationStackItem`, `NotificationStackProps`, and `NotificationStack`.

## Core Components

### NotificationStackItem

`NotificationStackItem` is the input record for one notification:

- `key: string` — stable identity used as the React and animation key.
- `node: ReactNode` — the notification content rendered as-is.

The `key` should remain stable for the lifetime of a notification. Changing a key for an existing notification makes the animation system treat it as a different item.

### NotificationStackProps

`NotificationStackProps` configures the stack:

| Property | Type | Default | Description |
| --- | --- | ---: | --- |
| `items` | `readonly NotificationStackItem[]` | required | Notifications in oldest-first order. |
| `maxExpanded` | `number` | `3` | Maximum number of notifications shown whole after an arrival. |
| `lingerMs` | `number` | `1800` | Delay before the first folding step after an arrival. |
| `foldEveryMs` | `number` | `900` | Delay between subsequent one-at-a-time folding steps. |
| `className` | `string` | none | Additional classes applied to the outer stack container. |

The component accepts a read-only array, so callers can preserve their own collection semantics and avoid exposing mutation expectations to the presentation layer.

### NotificationStack

`NotificationStack` renders a vertical full-width container with a small gap between whole notifications. It uses `AnimatePresence` with `mode="popLayout"` so removed visible items can leave the layout while the remaining items reposition.

The visible items are selected from the end of the input list and reversed:

1. The most recent items are selected.
2. The selected items are reversed for display.
3. The newest item becomes the first visual card and is drawn on top.
4. Older whole items appear below it.

The supplied notification node is not wrapped in a notification-specific data model. This lets the host choose the tile, action controls, semantics, and content structure.

## State And Lifecycle

The component maintains three pieces of transient state:

- `seenCount` — the number of items represented during the previous render.
- `whole` — the number of notifications currently displayed as whole cards.
- `justArrived` — whether the stack is waiting through the post-arrival linger period.

On the first render, `seenCount` is initialized to the current count and `whole` is initialized to the smaller of `maxExpanded` and the item count. This means an initially populated stack opens with the configured number of whole items, without treating the initial data as a new arrival.

When the item count changes during rendering:

- An increase adds the number of new items to the current whole count, capped by the newly calculated visible window.
- Items that were already folded remain folded when new notifications arrive.
- A decrease resets the whole count to the current expanded window.
- `justArrived` becomes true, starting the longer linger timer.

The component observes only item count changes for arrival detection. Replacing the content of an item without changing the count does not start a new arrival cycle.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Expanded: initial items rendered
    Expanded --> Arrived: item count increases
    Expanded --> Reset: item count decreases
    Arrived --> Linger: justArrived is true
    Linger --> Folding: linger timer completes
    Folding --> Folding: whole count remains above one
    Folding --> Settled: one whole item remains
    Reset --> Expanded: visible window recalculated
    Settled --> Arrived: another item arrives
```

## Arrival And Folding Flow

A new item is inserted into the visual top position. Existing whole items are pushed downward through a layout transition. After `lingerMs`, the oldest whole notification exits. Each later fold waits `foldEveryMs`, ensuring that notifications fold sequentially rather than disappearing together.

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Stack as NotificationStack
    participant Timer as Fold timer
    participant Motion as Motion layer
    Host->>Stack: Pass larger oldest-first items array
    Stack->>Stack: Increase whole count and mark arrival
    Stack->>Motion: Render newest item at visual top
    Motion-->>Host: Animate arrival and push existing cards down
    Stack->>Timer: Start linger timer
    Timer-->>Stack: Linger period completes
    Stack->>Motion: Remove oldest whole card
    Motion-->>Host: Fold card behind the cards above it
    Stack->>Timer: Start fold interval timer
    Timer-->>Stack: Next interval completes
    Stack->>Motion: Fold the next oldest whole card
```

### Empty And Single-Item Behavior

- With no items, `shown` is empty and no notification card or pile edge is rendered.
- With one item, the item remains whole and no folding timer is scheduled.
- With multiple items, folding continues until one whole item remains.
- The stack never removes an item from the caller's list; folding changes only its presentation.

## Folded Pile Presentation

The pile uses the constant `MAX_PILE_EDGES`, whose value is `2`. The actual number of folded items may be larger, but the visual representation stops at two card edges because additional edges do not add useful information.

For each displayed edge:

- The edge is positioned absolutely under the last whole card.
- Its vertical offset increases by six pixels per edge.
- Its horizontal scale decreases slightly for each successive edge.
- Its opacity decreases by thirty percentage points per edge.
- Its negative z-index keeps it behind the card while `isolate` prevents the pile from escaping behind unrelated screen content.
- It is marked `aria-hidden` because it is decorative and duplicates no user-facing content.

```mermaid
flowchart LR
    Whole["Newest whole notification"] --> Edge1["First folded edge"]
    Edge1 --> Edge2["Second folded edge"]
    Edge2 --> More["Additional folded items represented implicitly"]
```

## Animation Model

The implementation uses three spring configurations:

| Transition | Role | Configuration intent |
| --- | --- | --- |
| `ARRIVE` | New notification entrance | Gentle spring with no pronounced bounce. |
| `PUSH` | Repositioning of existing whole cards | Softer spring that makes room for the new top card. |
| `FOLD` | Card exit and pile-edge movement | Faster spring that slips an item behind the cards above it. |

The arrival animation starts at reduced opacity, a negative vertical offset, and a slightly smaller scale. The card settles at full opacity, zero vertical offset, and normal scale. Folding reverses that visual emphasis by moving the exiting item upward, reducing its scale, and fading it out.

`layout="position"` is enabled when reduced motion is not requested, allowing existing cards to animate to their new positions. Entering and exiting cards use `AnimatePresence` so their transitions can complete instead of being removed immediately.

## Reduced-Motion Behavior

The component reads the user's preference through Framer Motion's `useReducedMotion` hook. When reduced motion is active:

- Layout-position animation is disabled.
- Arrival and exit vertical travel are set to zero.
- Scale remains at `1` instead of changing during travel.
- Transition duration is zero.
- The stack still updates its content and folds in the same logical sequence.

This preserves the notification state and timing model while removing movement that may be uncomfortable or distracting.

## Data Flow And Ownership

The host application owns the notification lifecycle. A typical data flow is:

```mermaid
flowchart TD
    Source["Notification source"] --> Collection["Host notification collection"]
    Collection --> Props["items prop, oldest first"]
    Props --> Selection["Recent whole-item selection"]
    Selection --> VisualOrder["Reverse for newest-on-top order"]
    VisualOrder --> Render["Render caller-provided nodes"]
    Collection --> Props
    Props --> Count["Count comparison"]
    Count --> Folding["Transient fold state"]
    Folding --> Edges["Decorative pile edges"]
```

The stack does not infer notification meaning from the node. In particular, it does not inspect or transform notification text, category, severity, or action handlers. If the host uses notification models from the library's notification feature, the host remains responsible for mapping those models to `NotificationStackItem` values.

## Integration Guidance

### Provide Stable Keys

Use a stable identifier from the notification record for `NotificationStackItem.key`. Avoid array indexes when notifications can be added, removed, or reordered, because indexes can cause the animation layer to associate the wrong content with an existing card.

### Preserve Oldest-First Input Order

Pass the complete arrival history in oldest-first order. The component selects and reverses the recent items itself. Passing newest-first data would invert the intended fold and visual order.

### Keep Notification Nodes Self-Contained

The `node` should contain the complete notification presentation, including any accessible name, timestamp, status indicator, and action controls required by the host product. `NotificationStack` supplies layout and animation but does not add notification semantics around the node.

### Tune Timing Carefully

`lingerMs` should be long enough for a user to recognize that a new notification arrived. `foldEveryMs` controls how quickly older cards compact. Lower values create a faster turnover; higher values make each fold easier to follow.

`maxExpanded` controls visual density rather than data retention. Increasing it makes more cards readable at once, while decreasing it causes older cards to fold sooner.

### Respect the Caller’s Collection

Do not remove notifications from the source collection merely because they have folded. A folded notification is still present in `items`; only its full-card representation has left the visible window.

## Relationship To Notification Features

The repository's ecosystem includes notification-oriented presentation and model components in the same published frontend-core artifact, including notification drawers, notification popups, notification tiles, notification context providers, and notification type guards. The Ui Notification Stack is a lower-level visual primitive within that wider notification experience:

- Notification providers and feature components can own notification state and actions.
- Notification tiles can supply the actual `node` content.
- The Ui Notification Stack controls only stacking, timing, and motion.
- Notification category and severity utilities remain separate from this component.

This separation keeps the stack reusable for different notification tile designs and avoids coupling layout behavior to a particular notification transport or data source.

## Dependency And Delivery Context

The module comes from the upstream artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository to the package preview version `0.0.977`. The frontend application consumes the component at runtime through that artifact.

The component also depends on:

- React for state, effects, and rendered nodes.
- Framer Motion for presence, layout, reduced-motion detection, and spring transitions.
- The library's `cn` utility for combining the base container classes with `className`.
- OpenFrame design-token classes such as `ods-border` and `ods-card` for pile edges.

No network request, storage API, NATS subscription, or notification backend is used directly by this module.

## Operational Considerations

### Arrival Detection

Arrival detection is count-based. If a caller changes an item key while keeping the same array length, the component does not mark that change as an arrival. If item identity changes are meaningful, the caller should ensure the collection update also reflects the intended count transition or use a higher-level component to coordinate the visual cycle.

### Timer Cleanup

The folding effect creates a timeout only when more than one item is whole. Its cleanup function clears the timeout whenever the whole count, arrival state, or timing properties change, preventing an obsolete timer from folding a card after the configuration or collection has changed.

### Configuration Changes

Changing `lingerMs` or `foldEveryMs` while a timer is active causes the effect to clean up and schedule a timer with the new value. Changing `maxExpanded` affects the next derived visible window and can alter how many cards are shown during the current cycle.

### Accessibility

The stack preserves the semantics supplied by each notification node. Decorative pile edges are hidden from assistive technology. Reduced-motion handling removes travel but does not remove notification content or logical updates.

## Testing Focus

Tests for consumers or maintainers should cover:

- Initial rendering with zero, one, and many items.
- Oldest-first input producing newest-on-top visual order.
- Stable keys preserving item identity during insertion.
- New arrivals increasing the whole count without reopening folded items.
- Folding occurring oldest-first and one item per interval.
- Pile edges being capped at two.
- Count decreases resetting the visible window appropriately.
- Timer cleanup when props or state change.
- Reduced-motion rendering without travel or scale animation.
- Custom `className` composition on the outer container.

## Summary

The Ui Notification Stack is a focused presentation primitive from `@flamingo-stack/openframe-frontend-core`. It accepts caller-owned, oldest-first notification nodes, places the newest node on top, animates new arrivals into the stack, and progressively compresses older items into a small decorative pile. Its transient state, sequential timers, bounded pile edges, and reduced-motion path provide a predictable visual treatment without taking ownership of notification data or delivery.