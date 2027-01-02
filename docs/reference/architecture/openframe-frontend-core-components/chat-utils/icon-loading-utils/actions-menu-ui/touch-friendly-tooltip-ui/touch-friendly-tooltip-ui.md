# Touch Friendly Tooltip Ui

The Touch Friendly Tooltip Ui module provides a reusable React wrapper for tooltip content that works with both pointer-based hover interactions and touch taps. It is implemented in the OpenFrame Frontend Core library and is consumed at runtime by applications in the OpenFrame OSS Frontend repository.

The module addresses a specific interaction gap: a conventional hover and focus tooltip may not open reliably on touch devices because touch input does not produce a mouse-leave event. Touch Friendly Tooltip Ui treats a touch press as a toggle, keeps at most one tooltip open across all instances, and leaves non-touch pointer behavior to the underlying tooltip primitives.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/ui/touch-friendly-tooltip.tsx`
- **Source:** [Touch Friendly Tooltip implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/touch-friendly-tooltip.tsx)
- **Runtime consumer:** OpenFrame OSS Frontend applications

The frontend pins the library through the `@flamingo-stack/openframe-frontend-core` package. The module publishes one public props interface and one component function: `TouchFriendlyTooltipProps` and `TouchFriendlyTooltip`.

## Purpose And Responsibilities

Touch Friendly Tooltip Ui has five responsibilities:

1. Render children unchanged when tooltip content is absent.
2. Wrap content and its trigger in the shared tooltip primitives.
3. Toggle the tooltip when the trigger receives a touch pointer press.
4. Prevent the touch gesture from also triggering focus or click behavior that could reopen or immediately close the tooltip.
5. Dismiss a previously opened instance when another instance is opened.

It does not own tooltip positioning, portal behavior, keyboard semantics, visual tokens, or content formatting. Those concerns remain with the imported `Tooltip`, `TooltipContent`, `TooltipProvider`, and `TooltipTrigger` primitives.

## Architecture Overview

The module is a small stateful adapter around the shared tooltip implementation. Its module-level registry supplies coordination between instances that may not share a convenient React ancestor.

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> Wrapper["TouchFriendlyTooltip"]
    Wrapper --> Props["TouchFriendlyTooltipProps"]
    Wrapper --> Provider["TooltipProvider"]
    Provider --> Tooltip["Tooltip Controller"]
    Tooltip --> Trigger["TooltipTrigger"]
    Tooltip --> Content["TooltipContent"]
    Wrapper --> Registry["Module-Level Dismissal Registry"]
    Registry --> Tooltip
    Content --> Primitive["Shared Tooltip Primitives"]
```

### Components And Roles

| Component | Role |
|---|---|
| `TouchFriendlyTooltipProps` | Defines optional content, placement, content styling, and the required single React element trigger. |
| `TouchFriendlyTooltip` | Owns open state and translates touch pointer events into toggles. |
| `TooltipProvider` | Supplies tooltip context locally with a 150 millisecond delay. |
| `Tooltip` | Receives controlled `open` state and `onOpenChange` updates. |
| `TooltipTrigger` | Uses the caller's child as the actual trigger through `asChild`. |
| `TooltipContent` | Renders the supplied content with placement and merged classes. |
| `dismissOpenTooltip` | Stores the close callback for the currently open touch tooltip. |

## Public API

### `TouchFriendlyTooltipProps`

`TouchFriendlyTooltipProps` is the public contract for the component.

| Property | Type | Default | Description |
|---|---|---:|---|
| `content` | `ReactNode` | none | Tooltip body. If it is absent or otherwise falsy, the child is returned without tooltip wiring. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'left'` | Preferred side for the tooltip content. |
| `contentClassName` | `string` | none | Additional classes merged with the module's `max-w-xs` class. |
| `children` | `ReactElement` | required | Exactly one React element used as the tooltip trigger. |

The `children` type is intentionally `ReactElement`, rather than arbitrary `ReactNode`, because the trigger is passed to `TooltipTrigger` with `asChild`. Consumers should provide one element capable of receiving pointer, focus, and click handlers.

### Example Usage

```tsx
<TouchFriendlyTooltip content="Open device details" side="right">
  <button type="button" aria-label="Open device details">
    Details
  </button>
</TouchFriendlyTooltip>
```

A caller can narrow the content box when the default maximum width is too broad:

```tsx
<TouchFriendlyTooltip
  content={<>A longer explanation shown on hover or touch.</>}
  contentClassName="max-w-sm"
>
  <button type="button">More information</button>
</TouchFriendlyTooltip>
```

When no content is available, the trigger remains bare:

```tsx
<TouchFriendlyTooltip content={null}>
  <button type="button">No tooltip</button>
</TouchFriendlyTooltip>
```

## Interaction Model

The component uses controlled tooltip state. `open` is held in local React state and passed to the underlying `Tooltip`; changes from the underlying primitive are accepted through `onOpenChange`.

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Tooltip Trigger
    participant Wrapper as Touch Friendly Tooltip
    participant Registry as Dismissal Registry
    participant Content as Tooltip Content

    User->>Trigger: Press or hover
    alt Touch pointer
        Trigger->>Wrapper: Pointer down with touch type
        Wrapper->>Wrapper: Prevent default and toggle open state
        Wrapper->>Registry: Close previously registered tooltip
        Registry-->>Wrapper: Previous instance closes
        Wrapper->>Registry: Register current close callback
        Wrapper->>Content: Show or hide content
    else Non-touch pointer
        Trigger->>Wrapper: Pointer and focus events
        Wrapper->>Content: Use shared hover and focus behavior
    end
```

### Touch Interaction

The trigger handles `onPointerDown` first. When `pointerType` is `touch`, it:

1. Marks the interaction as touch-originated using `isTouchRef`.
2. Calls `preventDefault()` to suppress the browser's follow-up gesture behavior.
3. Calls the local toggle function.
4. On opening, closes the previously registered tooltip, if it is a different instance.
5. Registers its own stable `close` callback as the active dismissal callback.
6. On closing, clears the registry if this instance is still registered.

The subsequent `onFocus` and `onClick` handlers also call `preventDefault()` for the remembered touch interaction. This prevents the same tap from being interpreted as an additional focus or click transition.

### Non-Touch Interaction

For non-touch pointer types, `onPointerDown` does not toggle state. The component therefore preserves the shared tooltip primitive's normal hover and focus behavior. The local `isTouchRef` also prevents touch-specific suppression from affecting ordinary mouse or other non-touch interactions.

### Single-Open Guarantee

The `dismissOpenTooltip` variable is intentionally module-scoped. It is not React state and is not tied to a particular component subtree. When a tooltip opens by touch, its `close` callback replaces the previous registry entry after dismissing the previous instance.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Touch press
    Open --> Closed: Touch press
    Open --> Open: Another instance opens, current closes
    Open --> Closed: Underlying tooltip requests close
    Closed --> Closed: Missing content renders child only
```

This design means that two independent parts of the application can still coordinate, provided they use the same loaded module instance. It also avoids requiring an application-wide React provider solely for cross-instance dismissal.

## Rendering And Styling

When `content` is truthy, the render tree is conceptually:

```text
TooltipProvider(delayDuration=150)
└── Tooltip(open, onOpenChange)
    ├── TooltipTrigger(asChild)
    │   └── children
    └── TooltipContent(side, className="max-w-xs ...")
        └── content
```

`contentClassName` is merged with `max-w-xs` through the shared `cn` utility. Because the caller's classes are supplied after the default class, consumers can provide a narrower or otherwise adjusted width according to the application's class-merging behavior.

The module does not sanitize, transform, or otherwise interpret `content`. Text, fragments, and other React nodes are passed directly to `TooltipContent`.

## Empty-Content Behavior

The component checks `content` before creating tooltip stateful markup. If `content` is falsy, it returns `children` directly. This behavior is useful for conditional labels because it avoids:

- Creating a tooltip provider when there is nothing to explain.
- Adding pointer and focus handlers to the trigger.
- Creating an empty tooltip content element.
- Participating in the module-level dismissal registry.

Consumers that need to display an empty string as meaningful content should account for this behavior, because an empty string is treated as absent content.

## Data And Event Flow

```mermaid
flowchart LR
    Input["Pointer Input"] --> Classification{{"Touch Pointer?"}}
    Classification -->|"Yes"| Touch["Record Touch Origin"]
    Touch --> Prevent["Prevent Default"]
    Prevent --> Toggle["Toggle Local Open State"]
    Toggle --> Previous["Dismiss Previous Instance"]
    Previous --> Register["Register Current Close Callback"]
    Register --> Render["Render Tooltip Content"]
    Classification -->|"No"| Shared["Delegate to Shared Tooltip Behavior"]
    Shared --> Render
```

The only application data carried through this component is the caller-provided `content`. Interaction state consists of the local `open` boolean, the `isTouchRef` pointer-origin marker, and the module-level close callback.

## Lifecycle And Edge Cases

### Opening A Second Tooltip

If instance A is open and instance B receives a touch press, B calls the registered close callback for A before registering B's callback. A's state becomes closed, and B becomes the only registered open instance.

### Closing The Active Tooltip

If the active instance receives another touch press, it toggles closed and clears the registry because its callback is still the registered callback. The registry is not cleared when an unrelated instance closes.

### External Close Requests

The underlying tooltip primitive may call `onOpenChange(false)` for reasons such as dismissal or focus changes. The component accepts that state update. The module-level registry is specifically maintained by the touch toggle path, so integrations should rely on the underlying tooltip behavior for normal non-touch lifecycle events.

### Component Unmounting

The implementation does not install an explicit unmount cleanup effect for the module-level callback. In normal use, opening another touch tooltip replaces a stale callback, while closing through the touch toggle clears the active entry. Consumers should avoid retaining references to an unmounted instance through custom event flows.

### Child Requirements

The child must be a single React element suitable for `asChild` composition. A fragment, multiple siblings, or a child that does not forward the trigger props can prevent pointer and focus behavior from reaching the actual interactive element.

## Accessibility Considerations

Touch Friendly Tooltip Ui improves access to supplementary information for touch users without replacing the semantics of the shared tooltip primitives. Consumers should still:

- Use an interactive trigger when the tooltip is opened by user action.
- Provide an accessible name for icon-only triggers with `aria-label` or equivalent accessible content.
- Keep essential instructions and actions outside the tooltip, since tooltip content may be transient.
- Verify keyboard focus behavior with the underlying tooltip implementation.
- Test the trigger at the target mobile viewport and with assistive technology.

The wrapper does not add an `aria-label`, role, or keyboard shortcut itself. Those semantics belong to the child and the imported tooltip primitives.

## Dependencies

The source file imports the following implementation dependencies:

| Dependency | Purpose |
|---|---|
| React `ReactElement`, `ReactNode`, `useCallback`, `useRef`, `useState` | Defines the public child/content types and manages local interaction state. |
| `../../utils/cn` | Merges the default and caller-provided content classes. |
| `./tooltip` | Supplies `Tooltip`, `TooltipContent`, `TooltipProvider`, and `TooltipTrigger`. |

The module has no network, storage, timer, or external service dependency. Its behavior is entirely local to the rendered React tree plus the module-level dismissal callback.

## Operational Guidance

Use Touch Friendly Tooltip Ui when a compact explanation should be available through hover, keyboard focus, and touch. Prefer a regular tooltip primitive directly when the application explicitly controls touch behavior or needs a shared provider configuration that this wrapper does not expose.

When integrating the module:

1. Pass one interactive or trigger-compatible element as `children`.
2. Keep `content` concise and non-essential to completing the primary task.
3. Choose `side` based on the available space around the trigger.
4. Use `contentClassName` only for local presentation adjustments.
5. Test multiple instances together to confirm that opening one dismisses the other.
6. Test mouse, keyboard, and touch input separately because the wrapper intentionally routes them through different paths.

## Testing Scenarios

A focused test suite should cover:

- Content is rendered through the tooltip when provided.
- Missing content returns the child without tooltip wrappers or handlers.
- The default side is `left`.
- A supplied side reaches `TooltipContent`.
- `max-w-xs` is present and custom content classes are merged.
- A touch pointer press opens the tooltip.
- A second touch press closes the same tooltip.
- Opening a second instance closes the first instance.
- Touch focus and click follow-up events are prevented.
- Non-touch pointer input does not use the touch toggle path.
- The child remains the trigger through `asChild`.

## Summary

Touch Friendly Tooltip Ui is a focused compatibility layer for tooltip interactions on touch-capable devices. It preserves the shared tooltip system for hover and focus, adds tap-to-toggle behavior for touch, and coordinates instances with a module-level dismissal callback so that only one touch-open tooltip remains visible at a time. Its small public API keeps placement and content styling configurable while leaving positioning, accessibility primitives, and visual rendering to the underlying tooltip implementation.
