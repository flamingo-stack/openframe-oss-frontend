# Live Dot Ui

The Live Dot Ui module provides the shared `LiveDot` React component used to communicate an active or live state with a small, pulsing visual indicator. It is implemented in the OpenFrame frontend core library and consumed by applications such as `apps/web` through the `@flamingo-stack/openframe-frontend-core` artifact.

The component intentionally has a narrow responsibility: it renders a circular indicator, inherits its color from surrounding text, and disables its pulse when the user requests reduced motion.

## Module Scope

Live Dot Ui contains one exported component:

- `LiveDot` — renders an accessible, non-semantic visual indicator for a live or active state.

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in the OpenFrame OSS Frontend application. The pinned frontend-core dependency is `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

Live Dot Ui is a presentation-only leaf component. It does not fetch data, maintain state, subscribe to events, or perform navigation. A parent component determines whether the indicator should be mounted and supplies optional styling through `className`.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> LiveDot["LiveDot Component"]
    LiveDot --> Cn["cn Class Utility"]
    LiveDot --> Browser["Rendered Span"]
    Browser --> CSS["Pulse and Motion Styles"]
```

The component's source is maintained in the OpenFrame OSS Library:

[Live Dot Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/live-dot.tsx)

## Component Contract

### LiveDot

`LiveDot` accepts a single optional prop:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | Not provided | Additional class names merged with the component's base classes. |

The component returns a span-like visual element with the following behavior:

- It is sized as a small, non-growing dot.
- It uses a fully rounded shape to produce a circle.
- It uses the current text color, allowing the parent context to control the indicator color.
- It applies the `animate-live-pulse` utility for the normal pulse animation.
- It applies `motion-reduce:animate-none` so the pulse stops when reduced motion is enabled.
- It sets `aria-hidden`, because the dot is decorative and does not provide a text alternative by itself.

## Rendering Flow

The render path is synchronous and has no external inputs beyond the optional class name.

```mermaid
flowchart TD
    Start["Parent Renders LiveDot"] --> Props["Read Optional className"]
    Props --> Merge["Merge Base and Consumer Classes with cn"]
    Merge --> Element["Create Decorative Span"]
    Element --> Size["Apply Fixed Size and No Shrink"]
    Size --> Shape["Apply Circular Shape"]
    Shape --> Color["Use Current Text Color"]
    Color --> Motion["Apply Pulse Unless Reduced Motion Is Requested"]
    Motion --> Output["Display Live Indicator"]
```

## Styling Model

The component uses utility classes rather than inline styles. Its base class set is:

```text
size-2 shrink-0 animate-live-pulse rounded-full bg-current motion-reduce:animate-none
```

Each class contributes a specific visual or accessibility-related behavior:

| Class | Responsibility |
| --- | --- |
| `size-2` | Gives the indicator a compact, consistent width and height. |
| `shrink-0` | Prevents flex layouts from compressing the dot. |
| `animate-live-pulse` | Adds the normal live-state pulse animation. |
| `rounded-full` | Produces a circular shape. |
| `bg-current` | Uses the current text color as the dot's background color. |
| `motion-reduce:animate-none` | Removes animation for users who request reduced motion. |

The `className` prop is merged with these defaults through the shared `cn` utility. This allows consumers to provide contextual color, spacing, or other supported utility classes without duplicating the component implementation.

## Accessibility And Motion Behavior

`LiveDot` is intentionally marked `aria-hidden`. The dot communicates state visually, but it does not contain a label or status message. Consumers that need to communicate the live state to assistive technology should provide an adjacent text label, an appropriate accessible name, or a semantic status element at the parent level.

The animation follows the user's reduced-motion preference through the `motion-reduce:animate-none` variant. This preserves the visual indicator while removing the motion component, so the dot remains visible without creating an unnecessary animation effect.

```mermaid
flowchart TD
    User["User Preference"] --> Preference["Reduced Motion Enabled"]
    Preference --> Variant["motion-reduce:animate-none"]
    Variant --> Static["Static Current-Color Dot"]
    User --> Default["Default Motion Preference"]
    Default --> Pulse["animate-live-pulse"]
    Pulse --> Animated["Pulsing Current-Color Dot"]
```

## Component Interaction

Live Dot Ui has one direct code dependency and no runtime service dependencies.

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Live as LiveDot
    participant Utility as cn Utility
    participant DOM as Browser DOM
    Parent->>Live: Render with optional className
    Live->>Utility: Merge base classes and className
    Utility-->>Live: Return combined class string
    Live->>DOM: Render decorative circular span
    DOM-->>Parent: Display live indicator
```

The parent owns the state decision. For example, a data row, connection label, or status line can render `LiveDot` only while its associated state is live. Live Dot Ui itself does not inspect that state and does not change its output based on network activity.

## Data And State Flow

There is no data flow through the component. The only input is a presentation override, and the only output is a DOM element with computed classes.

```mermaid
graph LR
    StateOwner["Parent State Owner"] -->|"Mount or omit component"| LiveDot["LiveDot"]
    ClassOverride["Optional className"] --> LiveDot
    LiveDot -->|"Class string and span"| View["Visual Indicator"]
    MotionPreference["Browser Motion Preference"] -->|"CSS variant"| View
```

This design keeps business logic outside the shared UI primitive and makes the component safe to reuse across unrelated live-state surfaces.

## Integration Guidance

### Use The Component For

- A compact on-air or live-state marker.
- A status line where the surrounding text supplies the meaning.
- A row or badge that needs a visual activity cue.
- A decorative indicator whose color should follow the surrounding text color.

### Keep State And Meaning In The Parent

The parent should decide when to render the component and should provide the accessible explanation of the state when one is needed. The component should not be used as the only source of information for a screen-reader user because its visual dot is hidden from the accessibility tree.

### Respect Contextual Styling

Because the dot uses `bg-current`, its color follows the current text color. Place it within a correctly styled parent or pass a compatible class override. Because the dot is intentionally small and non-growing, consumers should avoid relying on it to carry long-form status information.

### Avoid Reimplementing The Primitive

Use the shared `LiveDot` component instead of recreating the pulse, reduced-motion behavior, and sizing classes at each call site. Centralizing these details keeps live indicators visually consistent across applications built on the frontend core library.

## Runtime And Build Dependencies

| Dependency | Role |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core@0.0.1124` | Supplies the `LiveDot` implementation to the consuming frontend application. |
| `cn` utility from the frontend core library | Merges the base utility classes with an optional consumer class name. |
| CSS utility and animation system | Provides sizing, color, shape, pulse animation, and reduced-motion behavior. |
| Browser DOM and media preference support | Renders the span and applies the reduced-motion variant according to user settings. |

The component has no direct NATS, API, storage, or backend dependency. If a live state originates from a service or subscription, that integration belongs to the parent feature and ends at the decision to render or omit `LiveDot`.

## Testing Considerations

Tests for consumers of Live Dot Ui should focus on the behavior owned by the consuming feature, while the shared component's contract can be verified with lightweight rendering checks:

- The component renders one decorative element.
- The rendered element includes the base sizing, shape, color, and animation classes.
- A supplied `className` is present in the merged class list.
- The element is hidden from the accessibility tree through `aria-hidden`.
- The reduced-motion class is retained so CSS can disable the pulse for the appropriate users.
- The parent supplies an accessible label or status text when the live state has semantic meaning.

Visual or browser-level checks may additionally verify that the dot remains circular, inherits color correctly, and becomes static under reduced-motion settings.

## Operational Characteristics

- **Statefulness:** Stateless.
- **Rendering:** Synchronous client-side presentation component.
- **Network activity:** None.
- **Side effects:** None.
- **Accessibility behavior:** Decorative by default through `aria-hidden`.
- **Motion behavior:** Pulses normally and becomes static under reduced-motion preferences.
- **Customization:** Supports additional class names through `className`.
- **Layout behavior:** Fixed compact size and protected from flex shrinking.

## Summary

Live Dot Ui is a small, reusable visual primitive for live-state presentation. Its `LiveDot` component combines a current-color circular dot with a pulse animation, prevents flex compression, merges consumer styling through `cn`, and honors reduced-motion preferences. It deliberately leaves state management, semantics, and data subscriptions to its parent feature, making it suitable for use throughout the OpenFrame frontend without coupling the indicator to any particular domain or transport.