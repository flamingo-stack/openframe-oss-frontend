# Ui Touch Friendly Tooltip

The Ui Touch Friendly Tooltip module provides a reusable tooltip wrapper for interactive elements that must work with both pointer hover and touch input. It is implemented in the published `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by the frontend application.

Unlike a hover-only tooltip, the Ui Touch Friendly Tooltip module treats a touch interaction as an explicit toggle: tapping the trigger opens the tooltip, and tapping it again closes the tooltip. It also ensures that only one wrapped tooltip is open at a time across unrelated component subtrees.

## Module Role

The module is a presentation-layer primitive. It does not fetch data, maintain application state, or communicate with a backend. Callers provide the tooltip content and a single React element to use as the trigger.

The module is especially useful for compact controls, status indicators, icons, and table actions where hover is available on desktop but unavailable or unreliable on touch devices.

## Architecture Overview

The module composes three local tooltip primitives with a small amount of interaction state:

```mermaid
flowchart TD
    Caller["Feature or Page Caller"] --> Wrapper["TouchFriendlyTooltip"]
    Wrapper --> Provider["TooltipProvider"]
    Wrapper --> TooltipRoot["Tooltip Root"]
    TooltipRoot --> Trigger["TooltipTrigger"]
    TooltipRoot --> Content["TooltipContent"]
    Trigger --> Child["Caller Child Element"]
    Content --> Message["Tooltip Content"]
```

`TooltipProvider`, `Tooltip`, `TooltipTrigger`, and `TooltipContent` come from the local tooltip implementation imported by the source file. The wrapper supplies touch behavior and keeps the child element as the trigger through the `asChild` mode.

## Core API

The module exposes `TouchFriendlyTooltipProps` as the contract for callers.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `content` | `ReactNode` or `undefined` | None | Content rendered inside the tooltip. When absent, the child is returned unchanged. |
| `side` | `top`, `right`, `bottom`, or `left` | `left` | Preferred side of the tooltip relative to the trigger. |
| `contentClassName` | `string` or `undefined` | None | Additional classes merged onto the tooltip content box. |
| `children` | `ReactElement` | Required | The single element used as the tooltip trigger. |

The `children` requirement is intentional. The trigger uses `asChild`, so the wrapper expects one concrete React element rather than arbitrary text or multiple sibling nodes.

## Rendering Behavior

When `content` is falsy, the component returns `children` directly. This makes the wrapper safe for optional labels and avoids adding provider, trigger, event handlers, or tooltip markup when there is nothing to display.

When content is present, the component renders the following structure:

1. A `TooltipProvider` with a `150` millisecond delay duration.
2. A controlled `Tooltip` whose visibility is held in local `open` state.
3. A `TooltipTrigger` configured with `asChild` so the caller's element remains the visible trigger.
4. A `TooltipContent` positioned using `side` and styled with a default `max-w-xs` class.

```mermaid
flowchart TD
    Start["Render Wrapper"] --> HasContent{{"Content Present?"}}
    HasContent -->|"No"| Bare["Return Child Unchanged"]
    HasContent -->|"Yes"| Mount["Mount Controlled Tooltip"]
    Mount --> Hover["Allow Tooltip Hover and Focus Behavior"]
    Mount --> Pointer["Inspect Pointer Type"]
    Pointer --> Touch{{"Touch Pointer?"}}
    Touch -->|"No"| Desktop["Keep Standard Pointer Behavior"]
    Touch -->|"Yes"| Prevent["Prevent Native Follow-Up Behavior"]
    Prevent --> Toggle["Toggle Open State"]
    Toggle --> Single["Dismiss Previously Open Tooltip"]
```

## Touch Interaction Model

The implementation uses the trigger's `onPointerDown` event to distinguish touch input from other pointer types. For touch input it:

- Records that the current interaction is touch-driven.
- Prevents the browser's default pointer-down behavior.
- Toggles the controlled `open` state.
- Registers the current tooltip as the globally dismissible tooltip when opening.
- Clears that registration when the current tooltip closes.

The subsequent `onFocus` and `onClick` handlers check the touch marker and prevent those follow-up events from reopening, activating, or otherwise duplicating the toggle. Non-touch pointer interactions are left to the underlying tooltip behavior.

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Tooltip Trigger
    participant Wrapper as Ui Touch Friendly Tooltip
    participant Root as Tooltip Root
    participant Registry as Module-Level Dismissal
    User->>Trigger: Tap
    Trigger->>Wrapper: pointerdown with touch pointer
    Wrapper->>Trigger: Prevent default behavior
    Wrapper->>Root: Toggle controlled open state
    Root-->>User: Show or hide tooltip content
    Wrapper->>Registry: Register current close callback when opening
    Trigger->>Wrapper: Follow-up focus or click
    Wrapper->>Trigger: Prevent duplicate touch activation
```

## Single-Open Coordination

A module-level `dismissOpenTooltip` callback coordinates all instances. This is deliberately outside the component so instances rendered in unrelated React subtrees can still coordinate.

When a tooltip is opened, it checks whether another close callback is registered. If the registered callback belongs to another instance, the old tooltip is closed before the new callback is stored. Consequently, a second touch trigger dismisses the first tooltip instead of leaving multiple floating surfaces open.

The callback is cleared only when the instance that owns it closes. The comparison against the instance's memoized `close` callback prevents one tooltip from clearing another tooltip's registration.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Touch trigger toggles on
    Open --> Closed: Same trigger toggles off
    Open --> Open: Another trigger opens
    Open --> Closed: Registered close callback runs
    Closed --> [*]
```

The `Open --> Open` transition represents cross-instance coordination: the newly opened tooltip becomes active while the previously open tooltip is dismissed.

## Desktop, Keyboard, and Touch Accessibility

The wrapper preserves the underlying tooltip primitive's normal pointer and focus behavior for non-touch interactions. On touch devices, it replaces hover dependence with an explicit tap toggle, which makes the content discoverable without requiring a mouse hover state.

The implementation also prevents touch-generated focus and click events after the pointer-down toggle. This avoids a common double-activation problem where one tap would both toggle the tooltip and trigger a second event through the browser's compatibility event sequence.

The module does not define an independent focus-management or dismissal policy beyond the behavior delegated to the local tooltip primitives. Consumers should therefore provide an appropriate interactive child and avoid using the tooltip as the only way to expose essential information or an action.

## Styling and Placement

The content box always receives the default `max-w-xs` class. If `contentClassName` is supplied, it is merged with that default using the shared `cn` utility. This allows a caller to narrow or otherwise customize the content surface without replacing the module's baseline width constraint.

The `side` property is passed directly to `TooltipContent`. The default placement is `left`, while callers can choose `top`, `right`, or `bottom` when the surrounding layout requires a different direction.

## Dependency Flow

The module has a small dependency surface:

```mermaid
flowchart LR
    Props["TouchFriendlyTooltipProps"] --> Component["TouchFriendlyTooltip"]
    Component --> React["React State and Event Hooks"]
    Component --> ClassMerge["cn Class Merger"]
    Component --> TooltipPrimitives["Local Tooltip Primitives"]
    TooltipPrimitives --> Provider["TooltipProvider"]
    TooltipPrimitives --> Root["Tooltip"]
    TooltipPrimitives --> Trigger["TooltipTrigger"]
    TooltipPrimitives --> Surface["TooltipContent"]
```

- React supplies `useState`, `useRef`, and `useCallback` for controlled visibility, pointer classification, and stable dismissal callbacks.
- The shared `cn` utility merges the default and caller-provided content classes.
- The local tooltip primitives provide the underlying positioning, hover, focus, and content rendering behavior.

## Usage Pattern

A caller wraps one interactive element and supplies optional content:

```tsx
<TouchFriendlyTooltip
  content="Additional context for this control"
  side="top"
  contentClassName="max-w-sm"
>
  <button type="button" aria-label="Open details">
    Details
  </button>
</TouchFriendlyTooltip>
```

For conditional content, the wrapper can remain in place. When the content value is absent, the child renders without tooltip wiring:

```tsx
<TouchFriendlyTooltip content={maybeDescription}>
  <span>{label}</span>
</TouchFriendlyTooltip>
```

Use a semantically appropriate child when the tooltip is attached to an action. A tooltip should clarify a visible control, not substitute for an accessible name, form label, validation message, or essential instruction.

## Operational Considerations

### Nested or Repeated Instances

Each instance owns its own local `open` state, but the module-level callback coordinates touch-opened instances globally. This means repeated usage in tables, cards, navigation, or independently rendered portals still follows the one-open-tooltip rule.

### Controlled State Boundaries

The component controls the underlying `Tooltip` through `open` and `onOpenChange`. Consumers do not supply an external open state or an external close callback through the current props contract.

### Content Values

The no-content branch uses a falsy check. Empty strings, `null`, and `undefined` therefore render the child bare. Non-empty strings, elements, fragments, and other renderable React nodes enable the tooltip.

### Event Semantics

Touch handling is attached to the trigger rather than to a document-level listener. The module does not install global event listeners; its only cross-instance state is the module-level dismissal callback.

## Testing Guidance

Tests for this module should verify behavior rather than implementation details:

- The child renders unchanged when content is absent.
- Content is rendered when a valid React node is supplied.
- The default side is `left`, and each supported side is forwarded.
- The default `max-w-xs` class is present and caller classes are merged.
- A touch pointer-down opens a closed tooltip.
- A second touch pointer-down on the same trigger closes it.
- Touch-generated focus and click events do not cause duplicate toggles.
- Opening a second instance closes the first instance.
- Non-touch pointer interactions retain the underlying tooltip behavior.

The source implementation is maintained in the [OpenFrame OSS Library touch-friendly tooltip source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/touch-friendly-tooltip.tsx).