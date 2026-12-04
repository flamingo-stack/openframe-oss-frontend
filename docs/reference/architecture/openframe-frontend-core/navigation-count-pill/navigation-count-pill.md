# Navigation Count Pill

The Navigation Count Pill module provides a compact, reusable visual indicator for numeric counts in OpenFrame navigation surfaces. It renders an accent-colored pill that remains at least 24 pixels wide and expands to show `99+` for counts greater than 99.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application in this repository. Its source is available in the [Count Pill implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/count-pill.tsx).

## Purpose and Responsibilities

The Navigation Count Pill module has one focused responsibility: present a count consistently at the end of a navigation row or another count-bearing list item.

It is responsible for:

- Accepting a numeric count and an optional styling override.
- Applying the shared navigation pill layout and accent surface classes.
- Keeping the pill from shrinking when its parent layout becomes constrained.
- Displaying exact values from 0 through 99.
- Condensing values above 99 to `99+` while allowing the pill to widen as needed.

It is not responsible for fetching notification data, deciding what a count means, handling navigation, or managing read and unread state. The containing navigation or list component supplies the already-computed count.

## Module Position in the Frontend

The component belongs to the navigation component family in the shared frontend-core library. The application receives it as an upstream npm dependency rather than defining the component locally.

```mermaid
flowchart LR
    App["OpenFrame web application"] --> Core["openframe-frontend-core artifact"]
    Core --> Pill["CountPill component"]
    Pill --> Surface["Navigation or list row"]
```

The component is therefore a presentation boundary between application state and navigation UI:

1. A parent derives or receives a count.
2. The parent passes the count to `CountPill`.
3. `CountPill` normalizes only the displayed representation for large values.
4. The resulting pill is placed inside the parent row.

## Architecture Overview

The module contains one runtime component and one public prop interface.

```mermaid
flowchart TD
    Props["CountPillProps"] --> Component["CountPill"]
    Component --> Merge["cn class merge"]
    Merge --> Outer["Outer pill span"]
    Component --> Display["Display value"]
    Display --> Inner["Inner text span"]
    Outer --> Row["Navigation or list row"]
    Inner --> Row
```

### Public Components

| Component | Kind | Responsibility |
|---|---|---|
| `CountPillProps` | TypeScript interface | Defines the numeric count and optional class override accepted by the component. |
| `CountPill` | React client component | Renders the pill surface and the normalized count text. |

### Source Ownership

The implementation is not local to this repository. It comes from `openframe-oss-lib`, where the component is exported as part of the `@flamingo-stack/openframe-frontend-core` artifact. The application integrates the library component at runtime through its frontend dependency graph.

## Component Contract

### `CountPillProps`

```typescript
interface CountPillProps {
  count: number;
  className?: string;
}
```

| Property | Type | Required | Behavior |
|---|---|---:|---|
| `count` | `number` | Yes | The value to display. Values above 99 are represented as `99+`. |
| `className` | `string` | No | Additional classes merged with the component's default classes through `cn`. |

The contract intentionally does not include a click handler, destination, loading state, data-fetching callback, or notification identifier. Interactivity and data ownership remain with the parent component.

## Rendering Behavior

The rendered structure has two nested `span` elements:

- The outer element is the pill surface and layout container.
- The inner element contains the visible count text.

The display rule is equivalent to:

```typescript
const displayedCount = count > 99 ? '99+' : count;
```

This means:

| Input | Visible output |
|---:|---|
| `0` | `0` |
| `7` | `7` |
| `99` | `99` |
| `100` | `99+` |
| `250` | `99+` |

The source condition only special-cases values greater than 99. Other JavaScript numeric values are passed through to the text expression according to normal React rendering behavior; callers should provide a non-negative, finite count when they represent unread or pending items.

## Styling and Layout

The default outer class list establishes the component's visual and sizing contract:

| Class or utility | Effect |
|---|---|
| `flex` | Creates a flex layout for centering the text. |
| `h-6` | Sets the pill height to the navigation system's 24-pixel scale. |
| `min-w-6` | Ensures a single-digit count still has a compact pill shape. |
| `shrink-0` | Prevents flex parents from compressing the count indicator. |
| `items-center` | Centers text vertically. |
| `justify-center` | Centers text horizontally. |
| `rounded-md` | Applies the standard medium corner radius. |
| `bg-ods-accent` | Uses the OpenFrame design-system accent background. |
| `px-[var(--spacing-system-xxs)]` | Adds system-token horizontal padding and permits the pill to widen. |

The inner text uses `text-ods-text-on-accent` for contrast against the accent surface and `text-h5` for the navigation count typography.

The optional `className` is merged after the defaults are supplied to `cn`. Consumers can use it for contextual adjustments, but should preserve sufficient contrast, readable text, and the minimum target size expected by the surrounding navigation design.

## Data Flow

`CountPill` is deliberately stateless. It does not subscribe to a store or request data from an API. The count flows in one direction from the containing row to the rendered text.

```mermaid
sequenceDiagram
    participant Parent as Navigation or list parent
    participant Pill as CountPill
    participant DOM as Rendered pill
    Parent->>Pill: Pass count and optional className
    Pill->>Pill: Compare count with 99
    Pill->>Pill: Merge default and custom classes
    Pill->>DOM: Render surface and display text
    DOM-->>Parent: Show compact or 99+ indicator
```

The parent remains the source of truth. If the underlying unread state changes, the parent re-renders with a new `count`, and the pill updates as a normal React function component.

## Interaction with Navigation Layouts

The pill is designed to be appended to a row rather than to define the row itself. The `shrink-0` utility is especially important in grouped sidebars and narrow navigation layouts: it keeps the indicator visible when the label consumes available width.

```mermaid
flowchart LR
    Row["Navigation row"] --> Icon["Row icon"]
    Icon --> Label["Navigation label"]
    Label --> Spacer["Available flex space"]
    Spacer --> Pill["CountPill"]
    Pill --> Value["Count or 99+"]
```

A list row can use the same component for a count representing the same underlying notification or work queue. This gives related surfaces a consistent height, radius, accent treatment, and overflow convention without coupling those surfaces to one another.

## Lifecycle and State Model

The component has no internal lifecycle state.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Ready: Parent renders with a new count
    Ready --> Ready: Parent changes className
    Ready --> [*]: Parent unmounts component
```

There are no effects, timers, subscriptions, event handlers, or asynchronous operations. This makes the component safe to render in any client-side navigation surface that already participates in the application's React tree.

## Usage Pattern

A parent component supplies the count and positions the pill within its own row layout.

```tsx
import { CountPill } from '@flamingo-stack/openframe-frontend-core/components/navigation/count-pill';

export function AlertsNavigationRow({ unreadCount }: { unreadCount: number }) {
  return (
    <div className="flex items-center">
      <span className="flex-1">Alerts</span>
      <CountPill count={unreadCount} />
    </div>
  );
}
```

The exact import surface may depend on the consuming application's package configuration. The source implementation and public names are defined by the linked frontend-core file.

## Accessibility Considerations

The component itself renders a non-interactive `span` and does not add an accessible name, role, or live-region behavior. The parent is responsible for making the complete navigation item understandable to assistive technology.

When the count is meaningful to a user, the containing control should provide an accessible label that includes the count or its meaning. For example, a parent may expose an accessible name such as “Alerts, 4 unread” while using the pill as the visual treatment. If the count is decorative because the same information is already conveyed elsewhere, the parent should decide whether the visual text needs to be hidden from the accessibility tree.

The component also does not announce count changes. Applications that require announcements should implement that behavior at the notification or navigation level, where the meaning and urgency of the count are known.

## Integration Guidelines

- Pass a number owned by the parent rather than making the pill responsible for data retrieval.
- Use the same count semantics across navigation and list rows when the indicators describe the same items.
- Treat `99+` as a display abbreviation, not as the underlying count.
- Keep custom class overrides limited to context-specific layout needs.
- Preserve the accent/text contrast established by `bg-ods-accent` and `text-ods-text-on-accent`.
- Ensure the surrounding interactive row supplies keyboard behavior, focus styling, and accessible naming where applicable.
- Avoid adding click behavior directly to the pill; make the enclosing navigation row the interactive target.

## Testing and Verification Focus

Because the component is a small pure render function, verification should focus on its public contract and visual boundaries:

1. Render counts of 0, a single digit, 99, and values above 99.
2. Verify that 100 and larger values display `99+`.
3. Verify that the default classes establish the 24-pixel height and minimum width.
4. Verify that a supplied `className` is present alongside the defaults.
5. Verify that a parent row can render the pill without it shrinking under constrained width.
6. Verify that accessibility semantics are supplied by the containing navigation control when the count conveys user-relevant state.

## Summary

Navigation Count Pill is a focused presentation component from `@flamingo-stack/openframe-frontend-core`. `CountPillProps` defines a numeric count and optional class override, while `CountPill` renders a 24-pixel accent pill with centered text. Counts through 99 remain exact; larger counts are represented as `99+`. Data, interaction, accessibility naming, and navigation behavior belong to the consuming parent, allowing the pill to remain reusable across grouped navigation and count-bearing list rows.
