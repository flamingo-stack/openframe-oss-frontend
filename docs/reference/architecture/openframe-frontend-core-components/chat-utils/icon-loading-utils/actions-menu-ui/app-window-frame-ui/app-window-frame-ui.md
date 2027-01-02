# App Window Frame Ui

The App Window Frame Ui module provides a reusable, desktop-style presentation frame for product surfaces and marketing compositions. It renders a title bar with decorative window dots, a flexible scrolling body, and an optional footer bar. When an agent is supplied, the frame derives the agent name and tint from the shared agent identity system.

The implementation is provided by the OpenFrame Frontend Core library in [`app-window-frame.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/app-window-frame.tsx).

## Purpose And Scope

App Window Frame Ui is a visual composition primitive rather than an application-window controller. Its window dots are decorative and are not interactive controls. The component is intended to show a product surface inside a page, especially where a consistent desktop-window metaphor is useful.

The frame owns the following responsibilities:

- Establishing a bordered, rounded, vertically stacked window surface.
- Keeping the title bar fixed while the body expands into available height.
- Centering the title by rendering a matching, invisible set of dots on the right.
- Choosing the title from an explicit `title` or, when omitted, the supplied agent identity.
- Applying the agent-derived tint to the frame when an agent is present.
- Rendering an optional footer as a separate, non-growing bar.

It deliberately does not own navigation, window actions, close or minimize behavior, data loading, or product-specific body content.

## Architecture Overview

The component is a thin composition layer around three shared primitives: the agent identity hooks, the class-name merger, and the typography `Span` component.

```mermaid
flowchart LR
    Consumer["Product or marketing surface"] --> Frame["AppWindowFrame"]
    Frame --> Identity["Agent identity hooks"]
    Identity --> Tint["useAgentTint"]
    Identity --> Name["useAgentIdentityName"]
    Frame --> Classes["cn class-name merger"]
    Frame --> Typography["Span typography primitive"]
    Frame --> Chrome["Decorative window chrome"]
    Frame --> Body["Flexible body slot"]
    Frame --> Footer["Optional footer slot"]
```

The component is published as part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend. The frame itself is implemented in the OpenFrame OSS Library, while the consuming application supplies the body and optional footer content.

## Component Structure

The rendered structure has three main regions:

1. **Title bar** — a non-interactive bar with three dots, a centered title, and an invisible duplicate dot group that preserves visual centering.
2. **Body** — the required `children` slot, configured to fill remaining height and participate in a flex column layout.
3. **Footer** — an optional, fixed-height region separated from the body by a top border.

```mermaid
flowchart TD
    Root["AppWindowFrame root"] --> TitleBar["Title bar"]
    TitleBar --> LeftDots["Visible window dots"]
    TitleBar --> CenterTitle["Centered title"]
    TitleBar --> RightDots["Invisible balancing dots"]
    Root --> Body["Flexible body"]
    Root --> FooterCheck{{"Footer supplied?"}}
    FooterCheck -->|"Yes"| Footer["Footer bar"]
    FooterCheck -->|"No"| NoFooter["No footer region"]
```

The root is a column flex container with `min-w-0` and `overflow-hidden`, allowing embedded content to remain within the rounded border. The body uses `min-h-0 flex-1`, which is important when the parent has a defined height: the body can shrink and its descendants can provide the scrolling behavior without forcing the title bar or footer out of the frame.

## Public API

### App Window Frame Props

`AppWindowFrameProps` defines the public contract for the component.

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `title` | `string` | No | Explicit title shown in the title bar. Long titles wrap rather than being truncated. |
| `children` | `ReactNode` | Yes | Content rendered in the flexible body region. |
| `footer` | `ReactNode` | No | Content rendered in a pinned footer bar below the body. |
| `agent` | `string \| null` | No | Agent slug used to resolve the title fallback and tint. |
| `className` | `string` | No | Additional classes merged onto the root frame. |
| `bodyClassName` | `string` | No | Additional classes merged onto the body region. |

The component also accepts the normal React `children` content through `ReactNode`, so the body can contain arbitrary product-specific markup and components.

## Title Resolution

Title selection follows a simple precedence rule:

```mermaid
flowchart TD
    Start["Render AppWindowFrame"] --> Explicit{{"Explicit title supplied?"}}
    Explicit -->|"Yes"| UseTitle["Use title"]
    Explicit -->|"No"| AgentName["Read agent identity name"]
    AgentName --> NameAvailable{{"Agent name available?"}}
    NameAvailable -->|"Yes"| UseAgentName["Use agent name"]
    NameAvailable -->|"No"| EmptyTitle["Render empty title slot"]
```

The implementation computes `shownTitle` as `title ?? agentName`. This means an explicitly supplied empty string remains empty, while an omitted or `null` title can fall back to the agent name. If neither value is available, the title position is preserved with an empty span so the title bar layout remains stable.

A title is rendered with the shared `Span` typography primitive using the secondary tone. The title is centered, uses balanced text wrapping, and allows arbitrary overflow wrapping. It is also marked `pointer-events-none` because the title is informational rather than interactive.

## Agent Identity And Tinting

The optional `agent` prop connects the frame to the shared agent identity system:

- `useAgentTint(agent)` returns the style value used on the root frame.
- `useAgentIdentityName(agent)` supplies the fallback title.
- When a tint is available, the root uses the `bg-ods-bg` surface class.
- When no tint is available, the root uses the `bg-ods-card` surface class.
- The frame names the agent through its identity rather than presenting a color as the identity.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Frame as AppWindowFrame
    participant Identity as Agent identity hooks
    participant Surface as Window surface

    Consumer->>Frame: Render with optional agent
    Frame->>Identity: Resolve tint and identity name
    Identity-->>Frame: Return style and fallback name
    Frame->>Surface: Apply surface class and tint style
    Frame-->>Consumer: Render titled, themed window
```

The exact identity lookup and tint-generation behavior belongs to the shared agent identity module. App Window Frame Ui only consumes the hook results and applies them to its root element.

## Layout And Styling Behavior

### Root Frame

The root element uses the following layout characteristics:

- `flex flex-col` creates the title-bar, body, and footer stack.
- `min-w-0` allows narrow embedded surfaces to shrink without overflowing horizontally.
- `overflow-hidden` clips content to the rounded frame boundary.
- `rounded-xl border border-ods-border` supplies the window outline.
- `bg-ods-bg` or `bg-ods-card` selects the base surface according to tint availability.
- The optional `className` is merged with these defaults through `cn`.
- The resolved tint is passed through the element style.

Because the component is a column, callers should give the frame an appropriate height when they want the body to fill the remaining space. Without a constrained height, the frame naturally grows with its content.

### Title Bar

The title bar is a three-column grid:

```text
visible dots | centered title | invisible dots
```

The left and right columns have matching content widths. The right `WindowDots` instance uses `invisible`, preserving its layout width while hiding its pixels. This keeps the title visually centered even though only the left dots are visible.

The title bar is marked `aria-hidden`. This reflects the component's decorative intent: the chrome is not exposed as an interactive control surface. Consumers should provide accessible labels and semantics inside the body or footer for any actual actions they render.

### Body

The body receives `flex min-h-0 flex-1 flex-col` by default. `bodyClassName` is merged after these defaults, allowing a consumer to add sizing, spacing, overflow, or presentation classes for a particular surface.

The `min-h-0` rule is especially significant in nested flex layouts. It permits the body to become smaller than its content area, allowing an inner scrolling region to work instead of expanding the entire frame.

### Footer

The footer is rendered only when `footer` is truthy. It uses `shrink-0 border-t border-ods-border bg-ods-bg`, so it remains pinned below the flexible body and is visually separated from it. Footer content is supplied by the consumer; the frame does not impose action semantics or a specific footer layout.

## Rendering And Data Flow

```mermaid
flowchart TD
    Props["AppWindowFrame props"] --> Resolve["Resolve title, tint, and identity"]
    Resolve --> RootStyle["Build root classes and style"]
    RootStyle --> RootRender["Render bordered column frame"]
    RootRender --> BarRender["Render title bar"]
    Props --> ChildRender["Render children in body"]
    Props --> FooterCheck{{"footer is truthy?"}}
    FooterCheck -->|"Yes"| FooterRender["Render footer bar"]
    FooterCheck -->|"No"| SkipFooter["Skip footer"]
    BarRender --> Complete["Complete window presentation"]
    ChildRender --> Complete
    FooterRender --> Complete
    SkipFooter --> Complete
```

There is no local state, event handler, effect, or asynchronous operation in the component. A render is determined by the incoming props and the values returned by the agent identity hooks.

## Usage Pattern

The following example shows the intended composition pattern. The frame owns the shell, while the caller owns the product surface and any footer action area.

```tsx
import { AppWindowFrame } from '@flamingo-stack/openframe-frontend-core/components/ui/app-window-frame';

export function ProductPreview() {
  return (
    <AppWindowFrame
      agent="agent-slug"
      title="Device activity"
      className="h-[32rem]"
      bodyClassName="overflow-auto p-4"
      footer={<div className="px-4 py-3">Status information</div>}
    >
      <section>
        <h2>Activity</h2>
        <p>Product-specific content belongs in the body slot.</p>
      </section>
    </AppWindowFrame>
  );
}
```

When the title should come from the agent identity, omit `title` and provide `agent`. When no agent context is needed, omit `agent` and provide an explicit title if a title is desired.

## Composition Guidelines

- Give the root a height when the body should fill a fixed or viewport-relative area.
- Apply `overflow-auto` or another scrolling strategy to the body through `bodyClassName` or an inner body element when content can exceed the available height.
- Use `footer` for persistent status or action content that must remain outside the scrolling body.
- Treat the dots and title bar as visual chrome; do not rely on them for close, minimize, maximize, or navigation behavior.
- Prefer the `agent` prop when the surface represents a specific agent so its title and tint remain consistent with other agent surfaces.
- Provide meaningful content semantics and accessible controls inside `children` or `footer`, since the decorative title bar is hidden from the accessibility tree.
- Avoid using an agent color as a substitute for an agent name. The component's title fallback is identity-based.

## Integration Boundaries

App Window Frame Ui sits at the boundary between shared design-system behavior and application-specific composition:

| Boundary | Responsibility |
| --- | --- |
| OpenFrame Frontend Core | Supplies `AppWindowFrame`, its props, layout classes, and agent identity integration. |
| Agent identity system | Resolves the optional agent's display name and tint. |
| Typography system | Renders the title through `Span` with the secondary tone. |
| Consuming application | Supplies height, body content, scrolling behavior, title overrides, and footer content. |
| Product surface | Defines actual controls, data, navigation, and accessibility semantics inside the slots. |

The module has no direct dependency on transport, persistence, chat state, or backend services. Those concerns may exist in content composed inside the frame, but they are outside this component's implementation boundary.

## Source Components

- [`AppWindowFrame`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/app-window-frame.tsx) — renders the window shell and resolves title and tint behavior.
- [`AppWindowFrameProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/app-window-frame.tsx) — defines the title, slots, agent, and class customization contract.

## Summary

App Window Frame Ui is a focused presentation primitive. It combines decorative desktop-window chrome with a flexible body and optional footer, while using shared agent identity information to keep title and tint treatment consistent. Its minimal implementation makes it suitable for many product previews and embedded surfaces without imposing application behavior or data-flow decisions.
