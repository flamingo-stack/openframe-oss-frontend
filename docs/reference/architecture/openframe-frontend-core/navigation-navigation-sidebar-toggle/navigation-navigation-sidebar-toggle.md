# Navigation Navigation Sidebar Toggle

The Navigation Navigation Sidebar Toggle module provides the footer controls that expand or minimize the application navigation sidebar. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend application through the library's navigation surface.

The module exposes two React client components:

- `NavigationSidebarToggle`, a labeled row control for the standard and compact sidebar layouts.
- `NavigationSidebarIconToggle`, an icon-only footer control for the `toggle: 'icon'` layout.

Both components are controlled components. The parent owns the minimized state and supplies an `onToggle` callback; the module renders the current presentation but does not persist or mutate sidebar state itself.

## Module Scope

The Navigation Navigation Sidebar Toggle module is a presentation and interaction boundary at the bottom of the navigation rail. Its responsibilities are intentionally narrow:

- Render a top border separating the toggle footer from navigation entries.
- Render a button that invokes the caller-provided `onToggle` callback.
- Select the appropriate label, icon, size, and spacing for the sidebar variant.
- Mirror directional affordances for a right-hand sidebar.
- Use container queries for responsive label and chevron presentation in compact rails.
- Provide keyboard-accessible button semantics, labels, titles, and focus styling.

State management, sidebar width measurement, persistence, routing, and navigation-item rendering remain outside this module. The surrounding navigation implementation supplies those concerns.

## Architecture Overview

The module sits between the application layout and the shared UI primitives. The application or navigation shell provides state and configuration, while the two toggle components translate that input into a footer control.

```mermaid
graph TD
    AppLayout["Application Layout"] --> NavigationShell["Navigation Sidebar"]
    NavigationShell --> ToggleChoice{{"Selected Toggle Variant"}}
    ToggleChoice --> LabeledToggle["NavigationSidebarToggle"]
    ToggleChoice --> IconToggle["NavigationSidebarIconToggle"]
    LabeledToggle --> ButtonPrimitive["Shared Button Primitive"]
    LabeledToggle --> IconSet["Generated Navigation Icons"]
    IconToggle --> IconSet
    NavigationShell --> ToggleCallback["onToggle Callback"]
    ToggleCallback --> AppLayout
```

### Runtime Ownership

The components receive the following runtime inputs:

| Input | Owner | Effect |
| --- | --- | --- |
| `minimized` | Parent navigation state | Supplies the current sidebar state and determines the icon-only label. It is also part of the labeled component contract, although the labeled visual state is width-driven in compact mode. |
| `showLabel` | Parent navigation presentation state | Controls label opacity and spacing for the non-compact labeled toggle. |
| `onToggle` | Parent navigation controller | Runs when the user activates the button. |
| `compact` | Parent layout configuration | Selects the 44-pixel grouped/tree-row geometry instead of the standard 56-pixel footer row. |
| `side` | Sidebar configuration | Controls whether the chevron or sidebar glyph is mirrored for a right-hand rail. |
| `borderClassName` | Theme or layout caller | Overrides the default top-border utility class. |

The module does not read a router, local storage, media query, or global store. It uses CSS container queries and CSS transitions to reflect the available rail width.

## Component Inventory

### `NavigationSidebarToggle`

`NavigationSidebarToggle` is the labeled footer control. It is appropriate when the sidebar exposes a text action such as “Hide Menu,” including the compact grouped navigation variant.

Its props are:

```typescript
interface NavigationSidebarToggleProps {
  minimized: boolean;
  showLabel: boolean;
  onToggle: () => void;
  compact?: boolean;
  side?: 'left' | 'right';
  borderClassName?: string;
}
```

#### Standard Layout

When `compact` is false, the component renders:

- A top border using `border-ods-border` by default.
- A 56-pixel-high row button.
- A 24-pixel chevron.
- A label whose opacity and left margin follow `showLabel`.
- A left-facing or right-facing chevron based on `side` and the measured rail width.

The standard row uses the shared `Button` component with `variant="row"`. This keeps the toggle's interaction surface consistent with other navigation rows.

#### Compact Layout

When `compact` is true, the component aligns with grouped navigation tree rows:

- The outer footer receives horizontal and vertical insets.
- The button is 44 pixels high.
- The chevron is 20 pixels square.
- The button uses compact row padding and clipped overflow.
- The label fades in at the `140px` container-query threshold.
- Reduced-motion users do not receive the compact padding transition.

In this mode, the component intentionally uses the sidebar's measured container width rather than `showLabel` to determine when the label is visible. This keeps the toggle aligned with the labels in the grouped navigation rows.

### `NavigationSidebarIconToggle`

`NavigationSidebarIconToggle` is the icon-only footer control. It is intended for the icon toggle configuration and keeps the footer at a fixed 56-pixel height.

Its props are:

```typescript
interface NavigationSidebarIconToggleProps {
  minimized: boolean;
  onToggle: () => void;
  side?: 'left' | 'right';
  borderClassName?: string;
}
```

The component derives its accessible text from `minimized`:

- `minimized === true`: “Show Menu”
- `minimized === false`: “Hide Menu”

It selects `SidebarIcon` for a left sidebar and `SidebarFlipIcon` for a right sidebar. The button is 32 pixels square, receives hover and active surface styles, and uses an inset focus ring.

## Responsive Direction and Label Behavior

The toggle uses the `of-nav-sidebar` container query context. The compact and standard chevrons start in the collapsed-rail orientation and rotate when the rail reaches `140px`.

For a left sidebar:

- Narrow rail: the chevron points toward the collapsed state.
- Rail at or above `140px`: the chevron rotates toward the expanded state.

For a right sidebar, the rotation is reversed so the visual affordance follows the sidebar edge. This is based on the rail's measured width, not only on the `minimized` prop. That distinction prevents a stale server-rendered state from briefly showing a direction that conflicts with the actual hydrated rail width.

The compact label follows the same width threshold. It is hidden below `140px` and becomes visible at or above that threshold. The standard label instead uses the explicit `showLabel` prop.

```mermaid
flowchart TD
    Render["Render Toggle"] --> CompactCheck{{"Compact Layout?"}}
    CompactCheck -->|"Yes"| WidthCheck{{"Rail At Least 140px?"}}
    CompactCheck -->|"No"| ShowLabelCheck{{"showLabel Is True?"}}
    WidthCheck -->|"No"| CompactCollapsed["Hide Label, Collapsed Rail Spacing"]
    WidthCheck -->|"Yes"| CompactExpanded["Show Label, Expanded Rail Spacing"]
    ShowLabelCheck -->|"No"| StandardHidden["Hide Label"]
    ShowLabelCheck -->|"Yes"| StandardVisible["Show Label"]
    CompactCollapsed --> SideCheck["Apply Sidebar Side Direction"]
    CompactExpanded --> SideCheck
    StandardHidden --> SideCheck
    StandardVisible --> SideCheck
    SideCheck --> Ready["Render Interactive Footer"]
```

## Interaction Flow

Neither component changes `minimized` locally. The click event is delegated to the parent through `onToggle`, which can update the owning layout state and cause the sidebar to render again with new dimensions.

```mermaid
sequenceDiagram
    participant User as User
    participant Toggle as Toggle Component
    participant Parent as Navigation Parent
    participant Layout as Sidebar Layout
    User->>Toggle: Activate button
    Toggle->>Parent: Invoke onToggle
    Parent->>Parent: Update sidebar state
    Parent->>Layout: Re-render with new state
    Layout-->>Toggle: Provide updated props and width
    Toggle-->>User: Update label, icon, and direction
```

The callback is the only behavior attached to activation. There is no built-in navigation, request, persistence operation, or side effect in this module.

## Accessibility Behavior

The module uses native button semantics and supplies an accessible name for both variants:

- `NavigationSidebarToggle` sets `aria-label` to “Hide Menu.” When minimized, it also sets a `title` of “Hide Menu.” Its visible label is “Hide Menu.”
- `NavigationSidebarIconToggle` sets both `aria-label` and `title` from the derived “Show Menu” or “Hide Menu” state.
- The icon-only button uses `type="button"`, preventing accidental form submission when rendered inside a form.
- The icon-only button has a visible focus ring using `focus-visible` styles.
- The labeled control hides its decorative text from assistive technology when `showLabel` is false through `aria-hidden`.

Consumers should ensure that the parent keeps the supplied `minimized` and `showLabel` values synchronized with the actual sidebar state. In particular, the labeled component's accessible label is currently fixed to “Hide Menu,” while the icon-only variant derives its label from `minimized`; callers should account for that distinction when selecting a variant or reviewing accessibility behavior.

## Styling and Theming

Styling is composed with the shared `cn` utility and uses OpenFrame design-token utility classes. The module does not define CSS files or inline style objects.

Important style groups include:

- `border-ods-border` for the footer divider.
- `text-ods-text-secondary` and `text-ods-text-panel-secondary` for icon and button text colors.
- `hover:bg-ods-bg-hover`, `active:bg-ods-bg-active`, and `hover:text-ods-text-primary` for icon-toggle interaction states.
- `focus-visible:ring-ods-focus` for keyboard focus.
- `transition-transform`, opacity transitions, and padding transitions for responsive presentation.
- `motion-reduce:transition-none` for the compact control's padding transition.

`borderClassName` is a narrow customization point for callers that need a different divider token or want to suppress or replace the default border utility. The caller is responsible for passing a compatible class name.

## Dependencies and Integration Boundaries

The core implementation imports three local library concerns:

1. **Class composition:** `cn` combines conditional utility classes.
2. **Iconography:** `Chevrons03LeftIcon`, `SidebarFlipIcon`, and `SidebarIcon` provide the directional and sidebar glyphs.
3. **Button primitive:** `Button` supplies the standard row variant used by `NavigationSidebarToggle`.

At the application level, the module is part of the broader navigation system represented in the module tree by the navigation sidebar, sidebar header, grouped and sectioned sidebar entries, app layout, and navigation configuration components. Those neighboring components are responsible for composing the rail, measuring or configuring its width, supplying entries, and deciding which footer toggle variant to render. The toggle module only consumes the resulting props.

```mermaid
graph LR
    Config["Navigation Configuration"] --> Parent["Navigation Sidebar Parent"]
    Entries["Grouped Or Sectioned Entries"] --> Parent
    Layout["Application Layout"] --> Parent
    Parent --> Labeled["NavigationSidebarToggle"]
    Parent --> IconOnly["NavigationSidebarIconToggle"]
    Parent --> Width["Sidebar Container Width"]
    Width --> Labeled
    Width --> IconOnly
    Labeled --> Footer["Navigation Footer"]
    IconOnly --> Footer
```

## Usage Pattern

A parent chooses a variant and owns the state transition. The following example demonstrates the controlled integration without assuming a particular state store or routing framework.

```tsx
<NavigationSidebarToggle
  minimized={isMinimized}
  showLabel={shouldShowLabel}
  compact={isGroupedSidebar}
  side={sidebarSide}
  onToggle={toggleSidebar}
/>
```

For an icon-only footer:

```tsx
<NavigationSidebarIconToggle
  minimized={isMinimized}
  side={sidebarSide}
  onToggle={toggleSidebar}
/>
```

When overriding the divider, pass the desired utility class through `borderClassName` rather than modifying the component implementation.

## State and Layout Matrix

| Sidebar condition | Recommended component | Label source | Icon source | Height |
| --- | --- | --- | --- | --- |
| Standard expanded or minimized rail | `NavigationSidebarToggle` | `showLabel` and the visible “Hide Menu” text | `Chevrons03LeftIcon` | 56 pixels |
| Grouped or tree-style rail | `NavigationSidebarToggle` with `compact` | Rail width at the `140px` container threshold | `Chevrons03LeftIcon` | 44 pixels |
| Icon toggle configuration | `NavigationSidebarIconToggle` | Derived from `minimized` and exposed through `aria-label` and `title` | `SidebarIcon` or `SidebarFlipIcon` | 56 pixels |
| Right-hand sidebar | Either component with `side="right"` | Same as selected variant | Mirrored direction | Variant-dependent |

## Testing Considerations

Tests for this module should focus on observable behavior rather than implementation details:

- The supplied `onToggle` callback runs once per button activation.
- The labeled component uses the standard 56-pixel row by default and the compact 44-pixel row when requested.
- The `borderClassName` override is applied to the footer container.
- The icon-only component announces “Show Menu” when minimized and “Hide Menu” otherwise.
- The icon-only component renders a button with `type="button"` and a focus-visible class.
- Left and right sidebar configurations select the expected icon or rotation classes.
- Compact mode includes the `140px` container-query behavior for the label and padding.
- The labeled component marks its hidden visible-label span as `aria-hidden` when `showLabel` is false.
- Reduced-motion styling is present for compact transitions.

Because the direction and compact label are CSS container-query behaviors, browser-level or computed-style tests are useful in addition to shallow render assertions. Tests should not assume that `minimized` alone determines the compact chevron direction.

## Source Reference

The implementation is maintained in the shared OpenFrame OSS library:

[Navigation sidebar toggle source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-toggle.tsx)

The OpenFrame OSS Frontend consumes this library artifact at the pinned package reference recorded for the application ecosystem. Changes to the component's implementation, icon dependencies, or button primitive should therefore be reviewed in the library repository as well as in the consuming application.
