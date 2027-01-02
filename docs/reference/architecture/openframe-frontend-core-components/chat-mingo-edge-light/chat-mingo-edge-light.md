# Chat Mingo Edge Light

The Chat Mingo Edge Light module provides a small, reusable visual effect for Chat Mingo surfaces. It renders an absolutely positioned overlay whose CSS animation draws an accent arc around a host component's border. The overlay is decorative, does not intercept pointer input, and is hidden from assistive technology.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. The component source is available in [the OpenFrame OSS Library implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-edge-light.tsx).

## Purpose And Responsibilities

Chat Mingo Edge Light has one focused responsibility: add a Mingo-branded edge treatment to an existing host element without changing the host's content or interaction model.

Its responsibilities are:

- Render a two-level overlay consisting of an outer frame and an inner animated edge.
- Accept an optional host-radius class so the effect can follow the host's outline.
- Position the overlay across the host's border box.
- Prevent the overlay from receiving pointer events.
- Mark the effect as decorative with `aria-hidden`.
- Delegate class-name composition to the shared `cn` utility.

It does not own chat state, create messages, subscribe to a transport, or perform network requests. It is a presentation primitive used by higher-level Chat Mingo UI.

## Module Boundary

The module is a single React component and its public props interface. The visual animation itself is defined by the library's `styles/chat-animations.css`; the component supplies the required class names and positioning context.

```mermaid
flowchart LR
    Host["Relative Host Surface"] --> Edge["Mingo Edge Light"]
    Edge --> Frame["mingo-edge-frame Overlay"]
    Frame --> Arc["mingo-edge Animated Arc"]
    Styles["chat-animations.css"] --> Arc
    ClassNames["Shared cn Utility"] --> Frame
```

The host is responsible for providing a `relative` positioning context. Chat Mingo Edge Light does not add that context itself because it is intended to be layered onto an existing surface.

## Architecture Overview

Chat Mingo Edge Light uses a wrapper-and-effect structure:

1. `MingoEdgeLight` receives an optional `className`.
2. The component combines the required positioning classes with the caller's class name through `cn`.
3. The outer `span` fills the host using absolute positioning and `inset-0`.
4. The outer element contains an inner `span` with the `mingo-edge` class.
5. CSS applied to the two class names provides the ring, clipping, and motion behavior described by the component contract.

```mermaid
flowchart TD
    Caller["Chat Mingo Caller"] --> Props["MingoEdgeLightProps"]
    Props --> Component["MingoEdgeLight"]
    Component --> Compose["Compose Required Classes"]
    Compose --> Frame["Outer Frame: Absolute, Full Inset, No Pointer Events"]
    Frame --> Inner["Inner Edge: mingo-edge"]
    Inner --> CSS["Chat Animation Styles"]
    CSS --> Visual["Accent Arc Around Host Outline"]
```

## Public API

### `MingoEdgeLightProps`

`MingoEdgeLightProps` contains one optional property:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `className` | `string` | No | Additional classes for the outer frame. The intended use is to provide the host's corner-radius class, such as `rounded-md`, so the ring follows the host outline. |

The component does not expose animation speed, color, thickness, visibility, or event handlers as props. Those concerns remain part of the CSS contract and the surrounding host surface.

### `MingoEdgeLight`

`MingoEdgeLight` is a function component with the following behavior:

- Renders a decorative outer `span` with `aria-hidden="true"`.
- Adds the `data-testid="mingo-edge-light"` marker for component-level tests and inspection.
- Applies `mingo-edge-frame pointer-events-none absolute inset-0` to the outer frame.
- Merges the optional caller class name into the outer frame.
- Renders an inner `span` with the `mingo-edge` class.

A representative usage looks like this:

```tsx
<MingoEdgeLight className="rounded-md" />
```

The host should establish the positioning context and define the shape that the light should follow:

```tsx
<div className="relative rounded-md">
  <MingoEdgeLight className="rounded-md" />
  {/* Host content remains the interactive surface. */}
</div>
```

The exact host markup is application-specific. The important contract is that the host is positioned relatively and that its radius is passed to the edge frame when the host has rounded corners.

## Rendered Structure

The component's DOM shape is intentionally minimal:

```text
Outer span
├── aria-hidden="true"
├── data-testid="mingo-edge-light"
├── mingo-edge-frame
├── pointer-events-none
├── absolute
├── inset-0
└── Inner span
    └── mingo-edge
```

The outer frame is the positioning and interaction boundary. The inner element is the visual effect target. Keeping these responsibilities separate allows the frame to align with the host while the inner element carries the animation styling.

## Positioning And Layering

The required utility classes establish the following layout behavior:

- `absolute` removes the frame from normal document flow.
- `inset-0` stretches the frame to all four edges of its containing block.
- `pointer-events-none` allows clicks, focus, hover, and other pointer interaction to pass through to the host.
- `className` can add the host's radius and any caller-specific styling to the frame.

Because an absolutely positioned element is placed relative to the nearest positioned ancestor, the host should normally use `position: relative`. Without that context, the frame may align with an unintended ancestor or viewport-level containing block.

```mermaid
flowchart TD
    Host["Relative Host"] --> Frame["Absolute Frame Fills Host Border Box"]
    Frame -->|"pointer events pass through"| Interaction["Host Interaction"]
    Frame --> Radius["Caller Radius Class"]
    Radius --> Outline["Ring Follows Host Outline"]
```

The component does not prescribe a `z-index`. The host's stacking context and surrounding layout determine whether the effect appears above the host background and below the host content. Callers should choose a stacking arrangement that keeps the light visible without obscuring controls or readable content.

## Animation And Reduced Motion

The component source identifies `mingo-edge-frame` and `mingo-edge` as the CSS hooks for the effect. The inner edge is described as an accent arc that travels around the host outline and is clipped to a 1px ring by a CSS mask, allowing the host background to show through. Under reduced-motion preferences, the effect is static rather than animated.

The runtime sequence is therefore:

```mermaid
sequenceDiagram
    participant Host as Host Surface
    participant Frame as Edge Frame
    participant CSS as Animation CSS
    participant User as User
    Host->>Frame: Mount decorative overlay
    Frame->>CSS: Apply mingo-edge-frame and mingo-edge
    CSS->>Frame: Size overlay to host border box
    CSS->>User: Show accent ring or travelling arc
    User->>CSS: Enable reduced motion preference
    CSS->>User: Keep the edge light static
```

The component itself contains no timers, animation hooks, or media-query logic. Motion behavior is owned by CSS, which keeps the React component deterministic and makes reduced-motion behavior a styling concern.

## Data And Interaction Flow

Chat Mingo Edge Light has no application data flow. Its input is limited to a class-name string, and its output is a decorative render tree.

```mermaid
flowchart LR
    Input["Optional className"] --> Merge["cn Class Composition"]
    Required["Required Frame Classes"] --> Merge
    Merge --> Render["Decorative Frame Render"]
    Render --> Style["CSS Mask And Arc Styling"]
    Style --> Paint["Visual Edge Light"]
    Render --> Events["No Pointer Events"]
    Events --> Host["Underlying Host Receives Input"]
```

This isolation means the module can be placed around a loading state, active assistant surface, or other Chat Mingo host without coupling the effect to the host's business logic.

## Accessibility

The edge light is explicitly decorative:

- The outer frame uses `aria-hidden="true"`, preventing assistive technologies from treating it as meaningful content.
- The frame uses `pointer-events-none`, so it does not create an invisible interaction obstacle.
- No text, label, focus target, or semantic control is introduced.

The host remains responsible for accessible names, keyboard behavior, focus management, status announcements, and any meaning conveyed by the surrounding chat surface. The edge light must not be used as the only indication of a state that users need to perceive.

## Testing And Diagnostics

The outer frame includes `data-testid="mingo-edge-light"`. Tests can use this stable marker to verify that the effect is mounted without depending on the nested element structure or generated class composition.

Useful checks include:

- The marker is present when the host state requires the edge light.
- The outer frame contains the required positioning and pointer-event classes.
- A supplied radius class is retained on the outer frame.
- The inner element carries the `mingo-edge` class.
- Pointer interaction continues to reach the host.
- Reduced-motion styling produces a static effect.

The test marker identifies the overlay only. It does not assert that the CSS animation has rendered correctly; visual or style-level tests are still needed for masking, dimensions, and motion behavior.

## Integration Guidelines

When integrating Chat Mingo Edge Light into another surface:

1. Place it inside the host element that should receive the border effect.
2. Make the host a positioned ancestor, normally with a `relative` class.
3. Pass the host's corner-radius class through `className` when the host is rounded.
4. Keep the host's content and controls separate from the decorative overlay.
5. Do not add interaction handlers to the edge light.
6. Preserve a non-motion state for users who prefer reduced motion.
7. Treat the visual effect as supplemental feedback rather than the sole state indicator.

## Failure Modes And Troubleshooting

### The Edge Light Is Positioned Incorrectly

Verify that the host establishes a relative positioning context. Also check whether another positioned ancestor is unintentionally becoming the containing block.

### The Ring Does Not Follow Rounded Corners

Pass the same corner-radius class used by the host to `MingoEdgeLight`. For example, a host using `rounded-md` should generally render the component with `className="rounded-md"`.

### The Effect Blocks Clicks

The component includes `pointer-events-none` by default. If custom classes override that behavior, remove the override and confirm that the overlay is not wrapped by another interactive element.

### The Animation Does Not Appear

Confirm that the library's chat animation styles are loaded and that the `mingo-edge-frame` and `mingo-edge` class names are not removed or overridden by the consuming build. Also inspect stacking order if the host content or background hides the effect.

### Motion Is Unexpected For A Reduced-Motion User

Check the resolved CSS media-query behavior and ensure that the chat animation stylesheet is available in the consuming surface. The React component does not independently enforce reduced motion.

## Dependencies And Runtime Context

The module depends on:

- React's function-component rendering model.
- The shared `cn` utility imported from the OpenFrame OSS Library.
- CSS definitions for `mingo-edge-frame` and `mingo-edge`, including the mask, ring, and reduced-motion behavior.
- A consuming host surface that supplies positioning and, where needed, matching corner-radius classes.

It does not directly depend on NATS, chat transport adapters, GraphQL history, message reducers, or application stores. Those systems may determine when a parent renders the edge light, but they are outside this module's implementation boundary.

## Operational Summary

Chat Mingo Edge Light is a deliberately thin visual primitive. Its React code establishes a predictable overlay and accessibility boundary, while CSS provides the actual edge animation. Correct integration depends primarily on three conditions: a relative host, matching corner-radius classes, and the animation stylesheet being loaded. Because it has no state or network behavior, it can be reasoned about and tested independently from the larger Chat Mingo conversation system.
