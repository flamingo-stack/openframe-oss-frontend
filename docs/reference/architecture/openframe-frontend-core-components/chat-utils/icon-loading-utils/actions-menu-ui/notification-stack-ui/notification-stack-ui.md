# Notification Stack Ui

The Notification Stack Ui module provides a reusable React presentation component for displaying a chronological stream of notifications as an animated, phone-like stack. It accepts already-rendered notification nodes, keeps the newest notification visually prominent, and gradually folds older notifications into a compact pile without removing them from the caller's data.

The implementation is supplied by the OpenFrame OSS Library through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [notification-stack.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/notification-stack.tsx).

## Module Scope

Notification Stack Ui is a presentation and motion-orchestration boundary. It does not fetch notifications, persist them, assign notification identities, or decide whether an event should be shown. The host application owns the notification collection and passes it in oldest-first order.

The module is responsible for:

- Rendering the most recent items above older items.
- Detecting additions or list resets by comparing the current item count with the previous count.
- Keeping a configurable number of notifications fully visible.
- Delaying the first fold after an arrival, then folding older visible items one at a time.
- Representing folded notifications with a maximum of two visual card edges.
- Animating arrivals, pushes, folds, and pile edges with `framer-motion`.
- Respecting the user's reduced-motion preference.
- Combining its default layout classes with an optional caller-provided class name.

It deliberately does not own the notification tile design. Each `node` is a React node supplied by the caller, so the stack can host different notification card implementations without coupling the stack to their data model.

## Architecture Overview

The module sits between application-owned notification state and the rendered notification surface. Its only domain input is the ordered `items` collection; its local state tracks how many items remain whole during the folding sequence.

```mermaid
flowchart LR
    HostState["Host notification state"] -->|"oldest-first items"| Stack["NotificationStack"]
    Stack -->|"visible item nodes"| Presence["AnimatePresence"]
    Presence -->|"motion wrappers"| Surface["Notification surface"]
    Stack -->|"folded edge count"| Pile["Visual pile edges"]
    Motion["framer-motion"] --> Stack
    Preference["Reduced-motion preference"] --> Stack
```

The component is part of the UI component family exported by the OpenFrame OSS Library. In this repository, it is consumed from the pinned frontend-core package rather than implemented in the application itself.

## Component Inventory

### Notification Stack Item

`NotificationStackItem` is the input record for one notification:

- `key`: A stable identity used as the React key for the animated item wrapper.
- `node`: The notification content to render inside the wrapper. This is commonly a notification tile, but the type intentionally permits any `ReactNode`.

The caller must preserve stable keys for the lifetime of a notification. A key change makes React and `AnimatePresence` treat the item as a different element, which can produce an unintended exit and arrival sequence.

### Notification Stack Props

`NotificationStackProps` defines the stack's configuration:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `items` | `readonly NotificationStackItem[]` | Required | Notifications in chronological order, oldest first. |
| `maxExpanded` | `number` | `3` | Maximum number of notifications shown whole immediately after an arrival or reset. |
| `lingerMs` | `number` | `1800` | Delay before the first visible notification folds after a new arrival. |
| `foldEveryMs` | `number` | `900` | Delay between subsequent one-at-a-time folds. |
| `className` | `string` | Not set | Additional classes merged onto the outer stack container. |

The documentation comments describe timing in terms of user-visible behavior: a new item remains readable for the linger interval, then older whole cards fold at the configured cadence.

### Notification Stack

`NotificationStack` is the client-side React component. It renders a full-width vertical container with spacing and bottom padding, then places each currently whole item inside an animated wrapper. The newest item is rendered first in the visual order, while the input remains oldest first.

## Input Ordering And Visual Ordering

The public contract is intentionally oldest-first:

```typescript
const items = [
  { key: 'notification-1', node: <NotificationTile title="Earlier event" /> },
  { key: 'notification-2', node: <NotificationTile title="Latest event" /> },
];

<NotificationStack items={items} />;
```

Internally, the component selects the last `whole` items and reverses them before rendering. Consequently:

1. The newest input item is rendered at the top.
2. Older visible items appear below the newest item.
3. Items that are not whole are represented by pile edges beneath the oldest currently whole item.

This ordering allows the host to append new arrivals naturally while the component handles the visual recency ordering.

## Arrival And Folding Lifecycle

The stack uses the item count as its arrival signal. It does not compare item keys or inspect notification contents.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Expanded: "items rendered"
    Expanded --> ArrivalDetected: "item count increases"
    ArrivalDetected --> Linger: "new item joins visible whole items"
    Linger --> Folding: "lingerMs elapsed"
    Folding --> Folding: "foldEveryMs elapsed and more than one whole item"
    Folding --> Stable: "one whole item remains"
    Stable --> ArrivalDetected: "item count increases"
    Expanded --> Reset: "item count decreases"
    Reset --> Expanded: "visible set opens afresh"
```

### Initial Render

On the first render, `seenCount` is initialized to the current item count and `whole` is initialized to `opened`, where `opened` is the item count capped by `maxExpanded`. An empty collection therefore renders no item wrappers.

### New Arrivals

When the current count differs from `seenCount`, the component updates its render-derived state:

- `seenCount` becomes the current count.
- For an increase, `whole` grows by the number of new items, capped by the current `opened` limit.
- For a decrease, `whole` resets to `opened`.
- `justArrived` becomes `true`.

The increase behavior preserves previously folded items as folded while making room for newly arrived items in the whole set. The component then schedules the first fold using `lingerMs`.

### Folding

An effect schedules a timer whenever more than one item is whole. The first timer after an arrival uses `lingerMs`; later timers use `foldEveryMs`. Each timer decrements `whole` by one and clears `justArrived`.

Because the rendered collection is the newest `whole` items in reverse order, decrementing `whole` removes the oldest whole item from the visible set. The item is not removed from `items`; it becomes part of the folded visual representation.

### List Resets

A count decrease is treated as a list restart or reset rather than as an individual exit sequence. The component opens the remaining list afresh by setting `whole` to the newly calculated `opened` value. Consumers that need per-item removal semantics should manage that behavior before passing the collection to the stack.

## Visual And Motion Model

Each visible item is wrapped in a `motion.div`. The stack uses three spring configurations:

| Motion | Configuration | Visual Role |
| --- | --- | --- |
| Arrival | Stiffness `90`, damping `22`, mass `1` | Brings a new notification down from above. |
| Push | Stiffness `60`, damping `20`, mass `1.1` | Moves existing items as they make room. |
| Fold | Stiffness `140`, damping `28`, mass `1` | Moves an item behind the item above it and animates pile edges. |

The motion design intentionally avoids overshoot and bounce. A new notification starts with reduced opacity, a negative vertical offset, and a slightly smaller scale. It animates to full opacity, normal position, and full scale. A folding item exits upward with reduced opacity and scale, visually slipping behind the cards above it.

```mermaid
sequenceDiagram
    participant Host as "Host state"
    participant Stack as "NotificationStack"
    participant Motion as "Motion layer"
    participant User as "User"
    Host->>Stack: "Append notification item"
    Stack->>Motion: "Render newest item at top"
    Motion-->>User: "New item drops in"
    Motion-->>User: "Existing whole items move down"
    Stack->>Stack: "Wait lingerMs"
    Stack->>Motion: "Fold oldest whole item"
    Motion-->>User: "Item slips behind the stack"
    Stack->>Stack: "Wait foldEveryMs"
    Stack->>Motion: "Fold next oldest item when needed"
```

## Folded Pile Representation

The component does not render every folded notification as a full card. It calculates:

- `shown`: The currently whole items, newest first.
- `folded`: The number of pile edges, capped at `MAX_PILE_EDGES`, which is `2`.

Pile edges are rendered only beneath the last item in `shown`, which is the oldest currently whole notification. Each edge is an absolutely positioned `motion.span` with a rounded border, card background, reduced opacity, a small vertical offset, and a progressively smaller horizontal scale. Negative `z-index` values place the edges behind the card while the wrapper's `isolate` class prevents them from falling behind unrelated screen content.

The cap is a deliberate readability choice. Once more than two notifications are folded, additional edges do not add useful information and the pile simply communicates that more notifications exist.

## Reduced-Motion Behavior

The component calls `useReducedMotion` from `framer-motion` and changes behavior when reduced motion is enabled:

- Layout animation is disabled by setting `layout` to `false`.
- Arrival and exit positions remain at `y: 0`.
- Arrival and exit scales remain at `1`.
- Transitions use `{ duration: 0 }`.
- Pile edges appear without travel.

The state machine and timing still operate, but the visual changes occur in place rather than through travel, scaling, or spring motion. This preserves notification visibility while honoring the user's motion preference.

## Rendering Structure

The rendered hierarchy is compact and intentionally generic:

```mermaid
flowchart TD
    Root["Outer flex column"] --> Presence["AnimatePresence"]
    Presence --> Wrapper["motion.div per visible item"]
    Wrapper --> EdgePresence["AnimatePresence for pile edges"]
    EdgePresence --> Edge["motion.span edge"]
    Wrapper --> Node["Caller-provided notification node"]
```

The outer element applies `flex`, `w-full`, vertical spacing, and bottom padding. The caller can add or override styling through `className`, while the notification node remains responsible for its own content, semantics, and card styling.

## Usage Guidance

### Basic Usage

Pass a stable, oldest-first collection and let the component use its defaults:

```tsx
import { NotificationStack } from '@flamingo-stack/openframe-frontend-core/components/ui/notification-stack';

export function NotificationRegion({ notifications }) {
  const items = notifications.map(notification => ({
    key: notification.id,
    node: <NotificationTile notification={notification} />,
  }));

  return <NotificationStack items={items} />;
}
```

The exact import surface can vary with the consuming application's package configuration. The component source and exported symbol are defined in the OpenFrame OSS Library source linked above.

### Tuning The Experience

Use the configuration props to match the density and urgency of the host surface:

```tsx
<NotificationStack
  items={items}
  maxExpanded={4}
  lingerMs={2200}
  foldEveryMs={750}
  className="mx-auto max-w-xl"
/>
```

A larger `maxExpanded` keeps more notifications readable but increases vertical space. A larger `lingerMs` gives users more time to read the initial group. A smaller `foldEveryMs` compresses the stack more quickly after the first fold.

### Handling Empty Collections

An empty `items` array is valid. The component renders its outer container and no notification wrappers. Hosts that need to hide the reserved container space can conditionally mount `NotificationStack` when the collection is non-empty.

## Integration Boundaries

```mermaid
flowchart LR
    Collection["Application notification collection"] --> Adapter["Map to stack items"]
    Adapter --> Stack["NotificationStack"]
    Stack --> Tile["Notification tile or custom node"]
    Tile --> Action["Caller-owned actions"]
    Tile --> A11y["Caller-owned content semantics"]
```

### Host Responsibilities

The host should:

- Maintain the source collection and append new arrivals in chronological order.
- Supply stable item keys.
- Render notification content in each `node`.
- Provide dismissal, navigation, action handling, and accessibility semantics inside the notification node.
- Decide whether a notification should remain in the collection.
- Choose timing and expanded-count values appropriate to the surface.

### Stack Responsibilities

The stack should:

- Preserve the supplied notification nodes.
- Control which items are whole at a given time.
- Animate the visual transition between whole and folded states.
- Keep the newest item visually dominant.
- Avoid motion when reduced motion is requested.

## Behavioral Invariants

The implementation relies on the following invariants:

1. `items` is interpreted as oldest first.
2. The newest item is always the first item in `shown` after reversal.
3. `whole` never intentionally exceeds the current item count because it is bounded through `opened` during initialization and arrival handling.
4. At least one item is selected for `shown` whenever `count` is nonzero.
5. The number of visible pile edges never exceeds two.
6. Folding changes presentation state only; it does not mutate or remove an entry from `items`.
7. Timers are cleared when dependencies change or the component unmounts.
8. Reduced motion changes animation parameters, not notification ordering or folding state.

## Dependency Notes

The core implementation imports:

- `AnimatePresence`, `motion`, and `useReducedMotion` from `framer-motion` for presence transitions, layout animation, spring motion, and preference-aware behavior.
- `useEffect` and `useState` from React for timer-driven folding state.
- `ReactNode` as the caller-facing content type.
- `cn` from the OpenFrame OSS Library utility layer to merge the default outer-container classes with `className`.

At runtime, the component is client-side code because it uses React state and effects. The `'use client'` directive ensures it is treated as a client component in environments that distinguish server and client component boundaries.

## Edge Cases And Maintenance Considerations

### Multiple Arrivals Before Folding Completes

When several items arrive while some notifications are already folded, the component increases `whole` by the number of new items but caps it at `opened`. Existing folded items remain folded. This gives new arrivals priority without reopening the entire history.

### Arrival While One Item Is Whole

The folding effect is inactive when `whole` is one or less. A subsequent arrival changes the count, adds the new item to the visible set subject to the cap, and marks the sequence as a new arrival so the linger delay is applied again.

### Runtime Configuration Changes

Changes to `lingerMs` and `foldEveryMs` affect the next timer scheduled by the effect. Changes to `maxExpanded` affect the computed opening limit and are applied when the count changes or when the component is initialized. Applications should avoid changing timing values on every render unless that behavior is intentional.

### Item Identity Changes

Because `item.key` is used as the animated wrapper key, changing a key for the same logical notification can trigger a new presence lifecycle. Keep keys tied to stable notification identity rather than array position.

### Timer Cleanup

The folding effect returns `clearTimeout`, preventing a pending timer from updating state after its dependencies change or after the component unmounts.

## Testing Recommendations

Tests for a host integration should verify behavior through the public props rather than relying on private state:

- The newest item appears above older items.
- An initial collection shows no more than `maxExpanded` whole items.
- A new item is visible after it is appended.
- The first fold occurs after `lingerMs`.
- Later folds occur one at a time at `foldEveryMs` intervals.
- Folded edges never exceed two.
- A count decrease reopens the remaining collection according to the configured limit.
- Stable keys preserve the expected presence lifecycle.
- Reduced-motion preferences remove travel and scale transitions while preserving content and ordering.
- Unmounting before a fold timer fires does not produce a state-update warning.

Use fake timers for timing assertions and provide deterministic item keys. Motion-specific tests should focus on rendered presence and class/style outcomes rather than exact spring interpolation values.

## Performance Characteristics

The component renders at most `maxExpanded` full notification nodes at a time, plus at most two pile-edge spans. The source `items` collection remains owned by the caller and is not copied deeply. The main work on a count change is slicing and reversing the visible subset and scheduling one timeout for the next fold.

The component does not virtualize notification nodes. A host should therefore keep the input collection bounded if it can grow indefinitely, especially when notification nodes are expensive to render. The visual pile cap limits the number of decorative elements, but it does not limit the size of the caller's `items` array.

## Source And Ownership

Notification Stack Ui is implemented in the OpenFrame OSS Library and consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The canonical implementation, including the prop contracts and motion constants, is maintained at:

[OpenFrame OSS Library notification-stack.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/notification-stack.tsx)

Changes to the component should be made in that library and then consumed through the frontend dependency update process. The frontend application should treat the component as a reusable UI primitive and keep notification data, business rules, and notification tile content at the host layer.
