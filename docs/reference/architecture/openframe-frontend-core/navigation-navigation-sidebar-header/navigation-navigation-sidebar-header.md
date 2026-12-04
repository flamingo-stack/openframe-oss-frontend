# Navigation Navigation Sidebar Header

The Navigation Navigation Sidebar Header module provides the fixed header row at the top of the application navigation sidebar. It presents the OpenFrame mark in every sidebar state and reveals the OpenFrame wordmark when the sidebar is expanded. The component is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and is consumed by applications in this repository.

## Module Location

- **Published artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`navigation-sidebar-header.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-header.tsx)
- **Primary export:** `NavigationSidebarHeader`
- **Props contract:** `NavigationSidebarHeaderProps`
- **Runtime:** Client component

## Purpose and Responsibilities

The Navigation Navigation Sidebar Header has four responsibilities:

1. Render the OpenFrame logo mark as the persistent visual anchor for the sidebar.
2. Render the OpenFrame text wordmark when the sidebar is not minimized.
3. Transition the wordmark between visible and hidden states without changing the logo mark position.
4. Provide a consistent bottom border and spacing that visually separates the header from sidebar navigation entries.

The component deliberately does not own navigation state, routing, persistence, responsive breakpoints, or click behavior. Its parent supplies the current minimized state and may override the border styling.

## Architecture Overview

The module is a presentational leaf in the navigation layout. A sidebar container determines whether the navigation is minimized, then passes that state to the header. The header composes two generated logo primitives and the shared `cn` class-name utility.

```mermaid
flowchart TD
    Layout["Navigation layout"] -->|"minimized state"| Header["NavigationSidebarHeader"]
    Header -->|"always rendered"| Mark["OpenFrameLogoIcon"]
    Header -->|"hidden when minimized"| Wordmark["OpenFrameTextIcon"]
    Header -->|"class composition"| Classes["cn utility"]
    Header -->|"visual separator"| Border["Bottom border"]
```

## Component Structure

`NavigationSidebarHeader` renders one outer container with two visual regions:

- **Logo region:** A non-growing, non-shrinking wrapper containing `OpenframeLogoIcon`.
- **Wordmark region:** A flexible wrapper containing `OpenframeTextIcon`. This region is visually and semantically hidden when `minimized` is `true`.

```mermaid
flowchart LR
    Container["Header row"] --> LogoRegion["Fixed logo region"]
    Container --> WordmarkRegion["Flexible wordmark region"]
    LogoRegion --> Logo["OpenFrame logo mark"]
    WordmarkRegion --> Wordmark["OpenFrame text wordmark"]
```

## Public API

### NavigationSidebarHeaderProps

The component accepts the following properties:

| Property | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `minimized` | `boolean` | Yes | None | Controls whether the text wordmark is hidden. |
| `borderClassName` | `string` | No | `border-ods-border` | Supplies the utility class used for the bottom border. |

The `minimized` property is the only behavior-driving input. The `borderClassName` property changes presentation only and does not affect layout state.

### NavigationSidebarHeader

The component returns a header row with the following layout characteristics:

- `flex` layout with vertically centered content.
- Fixed height of `h-14`.
- Bottom border supplied by `borderClassName`.
- Padding supplied by `p-[var(--spacing-system-m)]`.
- Left-aligned logo and wordmark content.
- A fixed-size logo region that remains visible in minimized mode.
- A flexible wordmark region that prevents overflow with `min-w-0` and `overflow-hidden`.

## Rendering and State Behavior

The component has two visual states. The logo mark is rendered in both states, while the wordmark changes its margin and opacity.

```mermaid
stateDiagram-v2
    [*] --> Expanded
    Expanded --> Minimized: minimized becomes true
    Minimized --> Expanded: minimized becomes false
    Expanded: Logo visible
    Expanded: Wordmark opacity 100 percent
    Expanded: Wordmark left margin spacing extra small
    Minimized: Logo visible
    Minimized: Wordmark opacity 0 percent
    Minimized: Wordmark left margin zero
```

### Expanded State

When `minimized` is `false`:

- The wordmark receives `ml-[var(--spacing-system-xs)]`.
- The wordmark receives `opacity-100`.
- The wordmark participates in the visible header presentation.
- `aria-hidden` is set to `false` through the component's boolean prop value.

### Minimized State

When `minimized` is `true`:

- The logo mark remains visible at `h-6 w-6`.
- The wordmark receives `ml-0` and `opacity-0`.
- The wordmark region remains in the layout so the transition can animate margin and opacity rather than abruptly removing the element.
- `aria-hidden` is set to `true` on the wordmark region, preventing assistive technologies from treating the hidden wordmark as visible content.

The transition uses `transition-[opacity,margin-left] duration-300`, producing a 300 millisecond animation for opacity and horizontal spacing changes.

## Visual Design and Theming

The component uses semantic design tokens rather than hard-coded brand colors:

- The logo mark uses `var(--color-text-primary)` for its primary color.
- The logo mark uses `var(--color-accent-primary)` for its secondary color.
- The wordmark uses `var(--color-text-primary)`.
- The default separator uses the `border-ods-border` utility class.
- Horizontal spacing uses `var(--spacing-system-m)` for the row and `var(--spacing-system-xs)` between the logo and wordmark.

This allows the header to follow the active OpenFrame theme while keeping its geometry stable across themes.

## Rendering Flow

The runtime sequence is intentionally small and synchronous:

```mermaid
sequenceDiagram
    participant Parent as Navigation layout
    participant Header as NavigationSidebarHeader
    participant Mark as OpenFrameLogoIcon
    participant Text as OpenFrameTextIcon

    Parent->>Header: Pass minimized and optional borderClassName
    Header->>Mark: Render logo with semantic theme colors
    Header->>Text: Render wordmark with size and text color
    Header-->>Parent: Return styled header row
    Parent->>Header: Update minimized when sidebar state changes
    Header->>Text: Apply opacity and margin transition
```

## Accessibility Characteristics

The component contributes to accessible navigation layout behavior in several ways:

- The wordmark wrapper receives `aria-hidden={minimized}` so a visually hidden wordmark is also hidden from the accessibility tree while the sidebar is minimized.
- The logo and wordmark are rendered as visual branding assets rather than interactive controls; the header itself does not introduce a button, link, or navigation action.
- The stable logo position gives users a consistent visual reference when the sidebar changes width.
- The transition is limited to opacity and margin, avoiding animated transforms that could move the persistent logo mark.

The component does not define an explicit heading or landmark role. The surrounding application layout remains responsible for the sidebar landmark and any accessible label for the overall navigation region.

## Integration Contract

A parent navigation layout should:

1. Maintain the minimized or expanded sidebar state.
2. Pass that state directly to `NavigationSidebarHeader`.
3. Keep the header mounted while toggling the state so the wordmark transition can complete.
4. Supply `borderClassName` only when the default design-system border is not appropriate.
5. Ensure the surrounding sidebar provides the navigation landmark and interactive navigation items.

Conceptually, integration looks like this:

```tsx
<NavigationSidebarHeader
  minimized={sidebarMinimized}
  borderClassName="border-ods-border"
/>
```

The exact parent component and state-management mechanism are outside this module's responsibility.

## Dependency Boundaries

The module has three direct implementation dependencies:

| Dependency | Role |
| --- | --- |
| `cn` from `../../utils` | Combines the base class list with conditional state classes and the optional border class. |
| `OpenframeLogoIcon` | Renders the persistent OpenFrame logo mark. |
| `OpenframeTextIcon` | Renders the OpenFrame wordmark shown in expanded mode. |

It has no direct dependency on routing, data fetching, authentication, organization selection, notifications, or navigation item configuration.

```mermaid
flowchart TD
    Header["NavigationSidebarHeader"] --> Utility["cn class utility"]
    Header --> Logo["OpenframeLogoIcon"]
    Header --> Text["OpenframeTextIcon"]
    Header -.-> Routing["No routing dependency"]
    Header -.-> Data["No data-fetching dependency"]
    Header -.-> Auth["No authentication dependency"]
```

## Layout Invariants

Maintainers should preserve these invariants when modifying the component:

- The logo mark remains visible in both minimized and expanded states.
- The logo wrapper remains non-shrinking so the mark does not collapse when available width is limited.
- The wordmark wrapper retains `min-w-0` and `overflow-hidden` to prevent long or constrained layouts from introducing horizontal overflow.
- The header remains a 14-unit-height row unless the entire sidebar layout is intentionally redesigned.
- The wordmark transition continues to animate opacity and margin together.
- The default border remains theme-compatible through `border-ods-border`.
- The minimized state remains reflected in `aria-hidden`.

## Testing Considerations

Tests or visual checks for this module should cover:

1. **Expanded rendering:** The logo mark and wordmark are visible, with the expected spacing between them.
2. **Minimized rendering:** The logo mark remains visible, the wordmark is transparent, and the wordmark wrapper is marked `aria-hidden`.
3. **State transition:** Changing `minimized` changes only the wordmark's opacity and left margin classes.
4. **Border override:** A supplied `borderClassName` is included in the outer row classes.
5. **Overflow behavior:** The wordmark region does not force the sidebar beyond its available width.
6. **Theme behavior:** Both logo primitives receive the documented semantic color tokens.

## Operational Notes

This module is part of the shared frontend library rather than an application-specific feature. Changes affect every consuming surface that uses the shared `NavigationSidebarHeader` export. Visual changes should therefore be checked in both expanded and minimized sidebar layouts, including narrow viewport configurations where the sidebar width is constrained.

Because the module contains no asynchronous work, side effects, or external I/O, operational troubleshooting is generally limited to:

- Incorrect `minimized` state passed by the parent.
- Theme tokens not being available in the consuming application.
- Generated logo icon exports changing shape or sizing behavior.
- CSS utility or design-token changes affecting spacing, opacity, or borders.

## Summary

Navigation Navigation Sidebar Header is a small, reusable presentation component that anchors the OpenFrame navigation sidebar visually. It keeps the logo mark stable, transitions the wordmark based on the sidebar's minimized state, exposes a controlled border override, and delegates navigation state and semantics to its parent layout. Its implementation is intentionally isolated, making it safe to reuse while preserving consistent branding and sidebar geometry.
