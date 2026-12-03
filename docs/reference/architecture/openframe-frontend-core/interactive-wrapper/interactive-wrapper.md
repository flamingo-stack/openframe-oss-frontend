# Interactive Wrapper

The Interactive Wrapper module provides a reusable React boundary for adding interaction state, accessibility metadata, ripple feedback, loading presentation, and element-specific styling to arbitrary intrinsic elements. It is published by the OpenFrame Frontend Core library and consumed by the OpenFrame OSS Frontend application through the `@flamingo-stack/openframe-frontend-core` package.

The module exports two public APIs:

- `InteractiveWrapper`, a polymorphic wrapper rendered as a configurable intrinsic element.
- `InteractivePresets`, a collection of preconfigured Card, NavItem, Input, and Toggle variants.

The implementation is defined in [`interactive-wrapper.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/interactive-wrapper.tsx) in the OpenFrame OSS Library.

## Module Responsibilities

The Interactive Wrapper module coordinates four concerns:

1. **Interaction tracking** — delegates hover, focus, press, and active-state bookkeeping to `useInteractiveState`.
2. **Polymorphic rendering** — uses the `as` prop and `React.createElement` to render a `div`, anchor, input, or another intrinsic element.
3. **Accessibility signaling** — applies `role`, `tabIndex`, `aria-disabled`, `aria-busy`, and `aria-pressed` where configured.
4. **Visual feedback** — renders a ripple node and a pulsing loading overlay when enabled.

It does not own application data, navigation, persistence, or network communication. It is a presentational foundation that callers compose with event handlers and element-specific attributes.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["OpenFrame Frontend consumer"] --> Wrapper["InteractiveWrapper"]
    Presets["InteractivePresets"] --> Wrapper
    Wrapper --> Hook["useInteractiveState"]
    Hook --> State["Hover, focus, and press state"]
    Wrapper --> Element["Intrinsic element selected by as"]
    Wrapper --> Ripple["RippleEffect"]
    Wrapper --> Loading["Loading overlay"]
    Wrapper --> Accessibility["ARIA and focus metadata"]
```

The wrapper receives configuration and ordinary DOM attributes, obtains interaction handlers from `useInteractiveState`, then combines them into the selected element. Presets are thin adapters over the same wrapper and do not introduce a separate state-management system.

## Public Components

### InteractiveWrapper

`InteractiveWrapper` is a `forwardRef` component with the following conceptual contract:

| Prop | Purpose | Default |
| --- | --- | --- |
| `interactive` | Compatibility configuration for interaction behavior | `{}` |
| `as` | Intrinsic element tag to render | `div` |
| `showRipple` | Enables the ripple child when a ripple position is available | `true` |
| `rippleColor` | CSS color used by the ripple | `currentColor` in `RippleEffect` |
| `role` | Accessibility role | Not set |
| `focusable` | Adds `tabIndex={0}` and focus styling | `false` |
| `loading` | Adds busy metadata and a loading overlay | `false` |
| `disabled` | Adds disabled metadata | `false` |
| `active` | Sets `aria-pressed` | `false` |
| `onStateChange` | Receives the current `InteractiveState` after state changes | Not set |
| `className` | Additional classes merged with module classes | Not set |
| `style` | Inline styles merged after computed state styles | Not set |
| `onClick` | Consumer click callback | Not set |

All remaining HTML attributes are forwarded to the selected element. The component merges the forwarded `style` with `getStateStyles()` and merges the consumer class name with its base classes.

### InteractivePresets

`InteractivePresets` supplies opinionated compositions for common UI roles.

| Preset | Rendered element | Main behavior and styling |
| --- | --- | --- |
| `Card` | `div` | Focusable button-like card with rounded border, card background, padding, and `role="button"` |
| `NavItem` | `a` | Focusable navigation link with block layout, rounded corners, and text color transitions |
| `Input` | `input` | Focusable full-width input with border, background, padding, and text styling |
| `Toggle` | `div` | Focusable switch-like control with `role="switch"`, `aria-checked`, and a translated thumb |

The preset implementations use `Omit` to hide the `interactive` prop. `NavItem` and `Input` also hide `as`, ensuring their element type cannot be accidentally replaced by a caller.

## Interaction State Flow

The wrapper calls `useInteractiveState()` once per instance. That hook exposes an `InteractiveState` object and event handlers for pointer and focus transitions.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Hovered: mouse enter
    Hovered --> Idle: mouse leave
    Idle --> Focused: focus
    Focused --> Idle: blur
    Idle --> Pressed: mouse down
    Hovered --> Pressed: mouse down
    Pressed --> Hovered: mouse up
    Pressed --> Idle: mouse up after leave
```

The state shape includes `isHovered`, `isFocused`, `isPressed`, and `isActive`. The wrapper reports that object through `onStateChange` in an effect whenever the state or callback changes.

The handlers are merged as follows:

- `onMouseEnter`, `onMouseLeave`, `onFocus`, `onBlur`, `onMouseDown`, and `onMouseUp` come from the hook.
- The wrapper replaces the hook's no-op `onClick` with a callback that first invokes the hook handler and then invokes the consumer callback unless the event is already prevented.
- Consumer-provided handlers in the remaining props can override keys in the final prop object because the spread order places `...props` after `...mergedHandlers`. In normal use, callers should avoid passing duplicate handler keys other than `onClick`, which is explicitly composed.

## Rendering Pipeline

```mermaid
sequenceDiagram
    participant Caller
    participant Wrapper as InteractiveWrapper
    participant Hook as useInteractiveState
    participant DOM as Selected element

    Caller->>Wrapper: Render with props
    Wrapper->>Hook: Create state and handlers
    Wrapper->>DOM: Attach ref, classes, styles, ARIA, and handlers
    DOM-->>Hook: Emit hover, focus, and press events
    Hook-->>Wrapper: Update InteractiveState
    Wrapper-->>Caller: Invoke onStateChange
    Wrapper->>DOM: Render ripple or loading overlay when configured
```

During rendering, the wrapper:

1. Extracts wrapper-only props so they are not leaked into the DOM.
2. Obtains state, event handlers, style/class providers, a ripple position, and an internal ref from `useInteractiveState`.
3. Synchronizes `loading` and `disabled` with the hook through effects.
4. Forwards the internal ref to the caller's callback or mutable ref.
5. Builds the base class list with `cn`.
6. Creates the selected intrinsic element and appends children, ripple feedback, and the loading overlay.

## Accessibility Behavior

The wrapper exposes accessibility-related props without trying to infer semantics for every element:

- `focusable={true}` produces `tabIndex={0}` and adds `focus:outline-none`.
- `role` is forwarded directly, allowing presets to establish button or switch semantics.
- `disabled` becomes `aria-disabled`, including for elements such as `div` and `a` that do not support the native `disabled` attribute.
- `loading` becomes `aria-busy`.
- `active` becomes `aria-pressed`.
- `InteractivePresets.Toggle` adds `aria-checked={checked}` and `role="switch"`.

These attributes communicate state but do not automatically block interaction. In particular, the wrapper does not add a native `disabled` attribute for inputs, does not prevent clicks while `disabled` is true, and does not toggle `checked`. Consumers must enforce behavioral semantics in their event handlers or use an element with appropriate native behavior.

## Visual Feedback

### Base Classes

Every instance receives:

- `interactive-wrapper`
- `relative`
- `overflow-hidden`
- `transition-all`
- `duration-200`

The hook's `getStateClasses()` and `getStateStyles()` are included in the generated class and style values. The caller's `className` and `style` are then merged so application-specific presentation remains possible.

### Ripple Effect

When `showRipple` is true and the hook returns a ripple position, the wrapper renders `RippleEffect`. The effect is positioned at the supplied coordinates, uses `rippleColor` or `currentColor`, and runs a 600 millisecond `ripple-expand` animation with reduced opacity.

The current hook implementation returns `{ x: 0, y: 0 }` as its ripple position. Therefore, the default wrapper renders the ripple at the origin of the positioned wrapper rather than calculating the pointer location. A future hook implementation can provide meaningful coordinates without requiring changes to the wrapper API.

### Loading Overlay

When `loading` is true, the wrapper appends an absolutely positioned overlay with:

- `pointer-events-none`, so the overlay itself does not capture pointer input.
- `absolute inset-0`, so it covers the wrapper.
- `bg-current opacity-10`, so it uses a translucent current-color surface.
- `LIVE_PULSE_CLASS`, imported from the skeleton surface implementation, to provide the pulse treatment.

The overlay is visual and semantic only. It does not itself cancel or queue events.

## State And Compatibility Details

The `interactive` prop contains options such as `enableHover`, `enableFocus`, `enablePress`, `enableRipple`, `enableAnimations`, `enableColorShifts`, `enableAccessibilityEnhancements`, `animations`, and `enableHapticFeedback`. The wrapper intentionally destructures this value as `_interactive` so it is not spread onto the DOM.

At the current implementation level, `useInteractiveState()` accepts no options and returns empty state styles and classes. Consequently, the option object is a forward-compatible call-shape retained for `InteractivePresets` and existing consumers; it does not currently enable or disable individual behaviors.

Similarly, `setLoading` and `setDisabled` are called when the corresponding props change, but the current hook exposes them as no-ops. The wrapper still emits `aria-busy`, `aria-disabled`, and the loading overlay directly, so those visible and semantic effects remain controlled by the component itself.

## Preset Composition

```mermaid
flowchart LR
    Base["InteractiveWrapper"] --> Card["Card preset"]
    Base --> Nav["NavItem preset"]
    Base --> Input["Input preset"]
    Base --> Toggle["Toggle preset"]
    Card --> CardStyle["Card surface and button role"]
    Nav --> NavStyle["Anchor and navigation styling"]
    Input --> InputStyle["Input surface and focus styling"]
    Toggle --> ToggleStyle["Switch role and moving thumb"]
```

### Card

`Card` configures a focusable `div` with `role="button"`. Its default classes create a rounded card surface. It is appropriate for clickable summary content when the consumer supplies the click behavior and accessible label.

### NavItem

`NavItem` fixes the rendered element to `a`, making it suitable for navigation links. It is focusable by default and supplies secondary-to-primary text color styling. Consumers should provide an `href` or the navigation behavior expected by the application.

### Input

`Input` fixes the rendered element to `input` and provides input-oriented layout and color classes. It forwards native input attributes through the wrapper's remaining props. Because `focusable` is enabled, it also receives `tabIndex={0}`; native input focus behavior remains available.

### Toggle

`Toggle` renders a focusable `div` with `role="switch"` and `aria-checked`. Its child thumb translates between two positions based on `checked`. The preset does not update `checked` itself, so a parent must own the value and change it in response to the click or keyboard interaction.

## Ref Handling

`InteractiveWrapper` owns the ref returned by `useInteractiveState` because the hook may need to associate state with the rendered element. It also mirrors that ref to the forwarded ref in an effect:

- Callback refs receive the current element.
- Mutable refs receive the current element through `.current`.

Preset refs are typed to their expected rendered element: `HTMLDivElement` for `Card` and `Toggle`, `HTMLAnchorElement` for `NavItem`, and `HTMLInputElement` for `Input`.

## Usage Pattern

The following example illustrates the public shape without assuming application-specific routing or state management.

```tsx
import { InteractivePresets, InteractiveWrapper } from '@flamingo-stack/openframe-frontend-core';

export function Example() {
  return (
    <InteractiveWrapper
      as="button"
      type="button"
      focusable
      role="button"
      loading={false}
      onClick={() => {
        // Perform the consumer action.
      }}
    >
      Run action
    </InteractiveWrapper>
  );
}

export function PresetExamples() {
  return (
    <>
      <InteractivePresets.Card onClick={() => {}}>Summary</InteractivePresets.Card>
      <InteractivePresets.NavItem href="/devices">Devices</InteractivePresets.NavItem>
      <InteractivePresets.Input aria-label="Search" placeholder="Search" />
      <InteractivePresets.Toggle checked={true} onClick={() => {}} />
    </>
  );
}
```

When choosing an element, prefer a native element whose semantics match the interaction. Use `role` and ARIA attributes to supplement semantics, not to replace keyboard behavior, form behavior, or application state management.

## Dependency Boundaries

The module depends on the following library-level pieces:

- `useInteractiveState` supplies the state object, event handlers, state style/class hooks, ripple position, and internal ref.
- `cn` combines conditional and caller-provided class names.
- `LIVE_PULSE_CLASS` supplies the loading pulse class.
- React supplies `forwardRef`, effects, refs, and polymorphic element creation.

These dependencies are assembled from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`; they are not reimplemented by the OpenFrame OSS Frontend application.

## Testing And Maintenance Considerations

When changing this module, verify the following behaviors:

- The selected element receives the forwarded ref.
- Hover, focus, press, and blur events update `onStateChange` as expected.
- A consumer `onClick` runs after the wrapper's click handler and does not run when the event is already prevented.
- `className` and `style` are preserved while wrapper state presentation is applied.
- Wrapper-only props such as `interactive`, `showRipple`, and `rippleColor` do not appear as unintended DOM attributes.
- `focusable`, `role`, `aria-disabled`, `aria-busy`, `aria-pressed`, and preset-specific ARIA attributes are correct.
- Loading content remains visually covered without intercepting pointer events.
- Toggle rendering updates the thumb position when `checked` changes.
- Disabled and loading states are tested for actual event behavior, not only their ARIA output, because the current wrapper does not automatically suppress clicks.
- Ripple positioning is tested against the hook contract; the current hook supplies a fixed origin position.

## Known Limitations

The current implementation intentionally preserves a broader API than the current hook behavior supports. Maintainers should account for these limitations before relying on the option names as functional switches:

1. `interactive` options are accepted for compatibility but are not consumed by `useInteractiveState`.
2. `getStateStyles()` and `getStateClasses()` currently return empty values.
3. `setLoading()` and `setDisabled()` currently do nothing inside the hook.
4. `setActive()` is exposed by the hook but is not called by `InteractiveWrapper`; the `active` prop only controls `aria-pressed`.
5. Ripple coordinates currently default to the origin rather than the pointer location.
6. `disabled` and `loading` do not independently prevent the consumer's click callback.
7. Preset roles and ARIA attributes do not implement keyboard interaction automatically.

These boundaries make the wrapper safe as a presentation layer, but callers remain responsible for complete interaction semantics, controlled state, and business behavior.
