# Ui App Window Frame

The Ui App Window Frame module provides reusable decorative desktop-window chrome for presenting an application surface. It renders a bordered, rounded column with a title bar, a flexible scrolling body region, and an optional footer bar. The component is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by applications in the OpenFrame OSS Frontend repository.

The frame is intended for product surfaces and marketing-oriented compositions rather than operating-system window management. Its three window dots are visual decoration only and do not expose controls or interaction behavior.

## Module Scope

The module contains two exported symbols from the OpenFrame frontend core library:

| Symbol | Role |
| --- | --- |
| `AppWindowFrame` | React component that renders the window frame and its layout regions. |
| `AppWindowFrameProps` | TypeScript props contract for configuring the title, body, footer, agent tint, and CSS classes. |

The implementation is a client component because it uses the `useAgentTint` hook. The component itself does not fetch data, manage navigation, or communicate with a backend service.

## Architecture Overview

`AppWindowFrame` is a presentational boundary around caller-provided content. It owns the window chrome and vertical layout while leaving the body and footer content to the caller.

```mermaid
flowchart TD
    Consumer["Application Surface"] --> Frame["AppWindowFrame"]
    Frame --> Tint["useAgentTint"]
    Frame --> Header["Decorative Title Bar"]
    Frame --> Body["Flexible Body Region"]
    Frame --> Footer["Optional Footer Bar"]
    Header --> Dots["Window Dots"]
    Header --> Title["Centered Title"]
```

The component has three layout responsibilities:

1. **Chrome:** Draw the border, rounded corners, title bar, separator lines, and decorative dots.
2. **Surface tinting:** Resolve an optional agent identity into a style object and apply it to the outer frame.
3. **Content layout:** Keep the body flexible and the footer fixed at the bottom when a footer is supplied.

## Component Structure

The rendered structure is a vertical flex container:

```mermaid
flowchart LR
    Outer["Outer Frame"] --> TitleBar["Title Bar"]
    Outer --> BodyRegion["Body Region"]
    Outer --> FooterRegion["Footer Region"]
    TitleBar --> LeftDots["Visible Dots"]
    TitleBar --> CenterTitle["Optional Centered Title"]
    TitleBar --> RightDots["Invisible Alignment Dots"]
    BodyRegion --> Content["Caller-Provided Children"]
    FooterRegion --> FooterContent["Caller-Provided Footer"]
```

### Outer Frame

The outer element uses the following layout and appearance characteristics:

- `flex flex-col` creates the title-bar, body, and footer column.
- `min-w-0` allows content to shrink within narrow layouts.
- `overflow-hidden` clips content to the rounded frame boundary.
- `rounded-xl border border-ods-border` provides the window silhouette.
- `bg-ods-bg` is used when an agent tint is available.
- `bg-ods-card` is used when no agent tint is available.
- The resolved tint style is applied directly to the outer element.

The caller can add or override classes through `className`.

### Title Bar

The title bar is a non-interactive grid with three columns:

1. Visible decorative dots on the left.
2. A centered title, or an empty placeholder when no title is provided.
3. An invisible second dot group on the right.

The mirrored right-side group preserves visual centering of the title even though only the left dots are visible. The title uses balanced text and allows arbitrary wrapping, so long titles expand the bar instead of being truncated with an ellipsis.

The title bar is marked `aria-hidden` because its contents are decorative presentation chrome. Consumers should provide meaningful accessible labels through the actual body content when the frame is used in an interactive page.

### Body Region

The body is rendered as a flexible nested column:

- `flex-1` consumes the remaining height after the title bar and footer.
- `min-h-0` permits descendants to scroll instead of forcing the frame to grow indefinitely.
- `bodyClassName` lets the caller add scrolling, padding, grid, or other body-specific behavior.

The frame does not impose a fixed height. To make the body fill available space, the caller must provide a height or a height-constrained parent to the frame.

### Footer Region

When `footer` is truthy, the component renders a footer region with:

- `shrink-0` to keep the footer at its intrinsic height.
- A top border matching the frame border.
- `bg-ods-bg` as the footer surface.

When `footer` is omitted or otherwise falsy, no footer element is rendered and the body can occupy the remaining frame height directly.

## Data And Style Flow

The component has one derived value: the tint returned by `useAgentTint(agent)`. The agent identity, rather than a raw color, is passed into the component. This keeps identity-to-color mapping centralized in the agent identity system.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Frame as AppWindowFrame
    participant Identity as useAgentTint
    participant React as React Renderer
    Consumer->>Frame: Provide props and children
    Frame->>Identity: Resolve tint from agent slug
    Identity-->>Frame: Tint style or no tint
    Frame->>React: Render chrome, body, and optional footer
    React-->>Consumer: Display composed window surface
```

The style decision is:

| Agent input | Outer surface |
| --- | --- |
| A recognized or usable agent identity | `bg-ods-bg` plus the tint style returned by `useAgentTint`. |
| `undefined`, `null`, or no resolved tint | `bg-ods-card` with no tint style effect. |

The component does not interpret the tint, select a color itself, or expose a color prop. This prevents callers from bypassing agent identity semantics.

## Props Reference

### `AppWindowFrameProps`

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `title` | `string` | No | Text centered in the title bar. Long text wraps and can increase the title-bar height. |
| `children` | `ReactNode` | Yes | Content rendered in the flexible body region. |
| `footer` | `ReactNode` | No | Content rendered in a pinned footer bar when truthy. |
| `agent` | `string \| null` | No | Agent slug passed to `useAgentTint`; the frame names an agent rather than accepting a direct color. |
| `className` | `string` | No | Additional classes applied to the outer frame. |
| `bodyClassName` | `string` | No | Additional classes applied to the body region. |

### Prop Composition Rules

- `children` should contain the main application preview or product surface.
- Use `bodyClassName` for body-specific layout and overflow rules rather than styling the footer or title bar indirectly.
- Use `className` for frame-level sizing, placement, and outer spacing.
- Use `agent` when the displayed surface belongs to an agent identity; do not derive or pass a color directly.
- Use `footer` for persistent status, actions, or supporting information that should remain below the body.

## Layout And Overflow Behavior

The frame is designed to work as a height-constrained column. A typical composition gives the frame a height and makes the body the scrollable region:

```tsx
<AppWindowFrame
  title="Device Overview"
  agent="mingo"
  className="h-[32rem]"
  bodyClassName="overflow-y-auto p-4"
  footer={<StatusLine />}
>
  <DeviceOverview />
</AppWindowFrame>
```

In this arrangement:

1. The title bar keeps its intrinsic height and cannot shrink.
2. The footer keeps its intrinsic height and cannot shrink.
3. The body receives the remaining height.
4. `overflow-y-auto` on `bodyClassName` makes body content scroll independently.

Without a constrained height, `flex-1` has no bounded space to consume and the frame generally grows with its content. Without an overflow class on the body or its descendants, content may also expand the frame rather than scroll.

## Rendering Process

```mermaid
flowchart TD
    Start["Receive Props"] --> Resolve["Resolve Agent Tint"]
    Resolve --> Surface["Choose Outer Surface"]
    Surface --> Header["Render Title Bar"]
    Header --> HasTitle{{"Title Provided?"}}
    HasTitle -->|"Yes"| RenderTitle["Render Wrapping Centered Title"]
    HasTitle -->|"No"| EmptyTitle["Render Center Placeholder"]
    RenderTitle --> Body["Render Body Children"]
    EmptyTitle --> Body
    Body --> HasFooter{{"Footer Provided?"}}
    HasFooter -->|"Yes"| RenderFooter["Render Fixed Footer Bar"]
    HasFooter -->|"No"| Finish["Complete Frame"]
    RenderFooter --> Finish
```

## Usage Guidance

### Recommended Uses

- Product screenshots or interactive-looking previews embedded in marketing pages.
- Application mockups that need consistent OpenFrame window chrome.
- Agent-specific surfaces where the surrounding window should inherit the agent identity tint.
- Compositions with a stable bottom status line or action area.

### Non-Goals

`AppWindowFrame` does not provide:

- Window movement, resizing, minimizing, maximizing, or closing.
- Functional controls for the three decorative dots.
- Modal behavior, focus trapping, or portal placement.
- Data loading, error handling, navigation, or persistence.
- Automatic height selection or automatic body scrolling.

If functional application layout behavior is required, compose the frame with the appropriate navigation, overlay, or interaction components instead of treating the decorative dots as controls.

## Accessibility Considerations

The title bar and its dots are explicitly hidden from assistive technology with `aria-hidden`. This matches the component's role as decorative chrome. The caller remains responsible for accessibility of the content supplied through `children` and `footer`.

When using the frame around an interactive preview:

- Ensure controls inside the body have accessible names and keyboard behavior.
- Do not rely on the visual title bar as the only accessible description of the content.
- Keep footer actions keyboard reachable and distinguishable from the decorative frame.
- Avoid adding interactive descendants to the title bar through styling or composition assumptions.

## Integration And Dependencies

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact, consumed by OpenFrame OSS Frontend at the pinned package reference recorded for this application. The source file imports two local library utilities:

| Dependency | Purpose |
| --- | --- |
| `cn` | Combines the component's fixed Tailwind classes with caller-provided classes. |
| `useAgentTint` | Resolves agent identity into the tint style applied to the frame. |

The implementation source is maintained in the OpenFrame OSS Library repository:

[App Window Frame source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/app-window-frame.tsx)

## Maintenance Notes

When modifying this module:

1. Preserve the mirrored title-bar columns unless title centering is intentionally changed.
2. Keep the decorative dots non-interactive and synchronized with the `aria-hidden` title bar behavior.
3. Retain `min-h-0` on the body when changing flex layout; removing it can prevent nested scrolling in constrained frames.
4. Keep footer content outside the flexible body so it remains pinned beneath the body.
5. Pass agent identity through `useAgentTint` rather than introducing a direct color prop.
6. Verify long titles, missing titles, missing footers, tall body content, and narrow frame widths.

## Summary

Ui App Window Frame is a small, composable presentation component that standardizes desktop-window styling around caller-owned content. Its key contract is the separation of concerns between decorative chrome, agent-derived tinting, a flexible body, and an optional fixed footer. Correct usage depends primarily on providing an appropriate height constraint and explicitly configuring body overflow when the embedded surface should scroll.
