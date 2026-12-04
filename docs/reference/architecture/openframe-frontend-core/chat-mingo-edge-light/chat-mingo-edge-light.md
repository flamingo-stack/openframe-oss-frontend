# Chat Mingo Edge Light

The Chat Mingo Edge Light module provides a small, presentational React component for decorating an interactive Mingo surface with an animated accent arc. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications in this repository through that library.

The component does not own chat state, network requests, navigation, or user interactions. Instead, it renders a non-interactive visual layer over a caller-provided host element and delegates animation, masking, and reduced-motion behavior to the shared chat animation styles.

## Module Location

| Item | Value |
| --- | --- |
| Display name | Chat Mingo Edge Light |
| Library artifact | `@flamingo-stack/openframe-frontend-core` |
| Library module | `src/components/chat/mingo-edge-light.tsx` |
| Core components | `MingoEdgeLight`, `MingoEdgeLightProps` |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Source file | [mingo-edge-light.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-edge-light.tsx) |

## Purpose and Responsibilities

Chat Mingo Edge Light is responsible for one narrowly defined concern: placing an animated edge-light overlay on a host surface.

Its responsibilities are:

- Rendering the outer overlay frame.
- Rendering the inner animation element.
- Applying the required positioning and pointer-event behavior.
- Allowing the caller to provide a host corner-radius class so the visual ring follows the host outline.
- Exposing the decoration as hidden from assistive technology because it conveys no independent information.

It deliberately does not:

- Render chat messages, a composer, history, or navigation.
- Manage animation state in JavaScript.
- Handle clicks, focus, keyboard input, or pointer events.
- Fetch or transform data.
- Decide when Mingo is active.

## Architecture Overview

The module is a thin React boundary around CSS-driven presentation. The consuming surface owns the positioning context and decides when to include the component. The component supplies the shared animation class names and merges the optional host-radius class.

```mermaid
flowchart LR
    Host["Relative Mingo host"] --> Edge["MingoEdgeLight"]
    Edge --> Frame["mingo-edge-frame"]
    Frame --> Arc["mingo-edge"]
    Arc --> Styles["Shared chat animation styles"]
    Styles --> Visual["Animated 1px accent ring"]
```

### Rendering Structure

`MingoEdgeLight` renders two nested `span` elements:

1. The outer element uses `mingo-edge-frame`, `pointer-events-none`, `absolute`, and `inset-0`. It covers the host's border box without intercepting input.
2. The inner element uses `mingo-edge`, which supplies the animated arc and ring treatment through CSS.

The outer element also receives the optional `className`. This is intended for a host corner-radius utility such as `rounded-md`, allowing the overlay to match the host's outline.

```text
Host element: relative positioning context
└── MingoEdgeLight: absolute, inset 0, pointer-events disabled
    └── mingo-edge: CSS-driven animated accent arc
```

## Components and API

### MingoEdgeLight

`MingoEdgeLight` is the module's only runtime component. It accepts `MingoEdgeLightProps` and returns a decorative overlay.

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `className` | `string` | No | Additional class names applied to the full-frame overlay, normally the host's corner-radius utility. |

The component includes `data-testid="mingo-edge-light"`, providing a stable test hook for presence and structural rendering tests.

### MingoEdgeLightProps

`MingoEdgeLightProps` is the public props interface. Its sole optional field is `className`.

The prop is intentionally a string rather than a style object or animation configuration. Visual behavior remains centralized in shared CSS, while callers can adapt the overlay to their host surface through existing utility classes.

## Positioning Contract

The host should establish a positioning context, typically with a `relative` class. The overlay is positioned with `absolute inset-0`, so it fills the host's border box.

```mermaid
flowchart TD
    Host["Host has relative positioning"] --> Overlay["Overlay uses absolute inset-0"]
    Overlay --> Radius["Optional className supplies matching corner radius"]
    Radius --> Ring["Ring follows the host outline"]
```

The component does not add `relative` to the host because it does not render or control the host. If the host is not positioned, the absolute overlay may resolve against an ancestor and no longer align with the intended surface.

## Visual Behavior

The shared styles define the visual effect described by the component:

- An accent arc travels around the host outline.
- A CSS mask clips the effect to a narrow ring.
- The host's own background remains visible through the masked area.
- Reduced-motion behavior makes the effect static rather than continuously animated.

The component itself only provides the class names and layout. Changes to timing, colors, masking, or reduced-motion treatment belong in the shared chat animation stylesheet rather than in this React component.

## Interaction and Accessibility

The overlay is intentionally passive:

- `pointer-events-none` ensures that clicks and pointer gestures reach the host.
- `aria-hidden="true"` prevents screen readers from announcing a decorative element.
- No focusable element is rendered.
- No event handlers are attached.

This makes the component safe to place over buttons, panels, cards, or other interactive Mingo surfaces, provided the host establishes the required positioning context.

## Runtime Flow

The runtime path is CSS-driven and has no asynchronous work.

```mermaid
sequenceDiagram
    participant Caller
    participant React
    participant Overlay
    participant CSS
    Caller->>React: Render MingoEdgeLight with optional className
    React->>Overlay: Create frame and inner edge elements
    Overlay->>CSS: Resolve mingo-edge-frame and mingo-edge rules
    CSS-->>Overlay: Paint masked accent ring
    CSS-->>Overlay: Keep ring static when reduced motion is preferred
```

## Data and State Flow

There is no application data flow. The only input is the optional class-name string, and the only output is a decorative DOM subtree.

```mermaid
flowchart LR
    Input["Optional className"] --> Merge["cn class merge"]
    Merge --> Frame["Frame class list"]
    Frame --> DOM["Decorative DOM subtree"]
    DOM --> Paint["CSS paint and animation"]
```

The `cn` utility imported from the shared library combines the fixed frame classes with the optional caller-provided class. No state is stored or updated by `MingoEdgeLight`.

## Integration Guidance

### Host Requirements

Use Chat Mingo Edge Light as an overlay child of a host that:

- Has `position: relative` or an equivalent positioning context.
- Has a visible surface whose outline should receive the effect.
- Uses a compatible corner-radius class when its corners are rounded.
- Keeps sufficient contrast between the accent and the surrounding surface.

A conceptual integration looks like this:

```tsx
<div className="relative rounded-md">
  <MingoEdgeLight className="rounded-md" />
  {/* Mingo surface content */}
</div>
```

The example shows the positioning and radius contract; the host's actual content and activation logic remain the responsibility of the consuming feature.

### Activation Ownership

The consuming feature should decide whether to mount the component. This keeps product behavior separate from visual decoration. For example, a caller may render the edge light only while an assistant surface is active, loading, or awaiting attention, but those conditions are not encoded in this module.

### Styling Ownership

Use the existing `mingo-edge-frame` and `mingo-edge` class contract. Avoid duplicating animation declarations in application components. Centralizing the effect preserves consistent behavior across Mingo surfaces and ensures reduced-motion handling remains aligned.

## Dependency Boundaries

The module has two direct implementation dependencies:

| Dependency | Role |
| --- | --- |
| `cn` from the shared utility layer | Merges fixed frame classes with the optional `className`. |
| Shared chat animation styles | Define the edge arc, mask, ring appearance, and reduced-motion behavior. |

It has no direct dependency on chat transport, NATS, GraphQL, stores, routing, authentication, or feature data.

```mermaid
flowchart TD
    Component["MingoEdgeLight"] --> Utility["cn utility"]
    Component --> Classes["mingo-edge-frame and mingo-edge"]
    Classes --> Animation["Chat animation stylesheet"]
    Component --> HostContract["Caller-owned relative host"]
```

## Testing Considerations

Tests should focus on the component's structural and behavioral contract rather than attempting to validate browser animation timing.

Recommended checks include:

- The `data-testid="mingo-edge-light"` hook is present.
- The outer element contains `mingo-edge-frame`.
- The inner element contains `mingo-edge`.
- The outer element is non-interactive through `pointer-events-none`.
- The overlay is absolutely positioned and fills its host through `absolute inset-0`.
- A supplied `className` is merged onto the outer frame.
- The overlay is hidden from assistive technology with `aria-hidden="true"`.

Visual regression or browser-level checks can verify alignment with rounded hosts, ring clipping, and reduced-motion presentation. Those checks depend on the shared CSS environment and should not be replaced by unit tests that inspect only the React return value.

## Failure Modes and Troubleshooting

### Overlay Appears in the Wrong Location

Confirm that the host has a positioning context such as `relative`. Because the component uses `absolute inset-0`, it relies on the nearest positioned ancestor.

### Rounded Corners Do Not Match

Pass the same corner-radius utility to `className` that the host uses. The component does not infer the host's radius.

### The Overlay Blocks Interaction

The standard component includes `pointer-events-none`. If interaction is blocked, inspect surrounding layers or custom CSS for an overriding pointer-events rule.

### The Ring Is Not Animated

Check that the shared chat animation stylesheet is loaded and that the `mingo-edge` class is not overridden. Also verify whether reduced-motion preferences intentionally select the static presentation.

### The Decoration Is Announced by Assistive Technology

The component sets `aria-hidden="true"`. If an announcement still occurs, inspect the host and surrounding accessible name computation rather than treating the decorative overlay as interactive content.

## Design Summary

Chat Mingo Edge Light is intentionally small and framework-light at the feature level. Its design separates concerns cleanly:

- React defines the DOM structure and positioning contract.
- The caller controls placement, activation, and host shape.
- The shared utility layer handles class composition.
- CSS owns animation, masking, and reduced-motion behavior.
- Accessibility and pointer-event behavior ensure the visual layer remains decorative.

This boundary allows the same visual treatment to be reused across Mingo experiences without coupling presentation to chat state or transport implementation.
