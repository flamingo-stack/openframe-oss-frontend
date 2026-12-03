# Made With Love

The Made With Love module provides a small, reusable attribution component for OpenFrame surfaces. It renders a responsive “Made with love by Flamingo” label, displays the Flamingo mark, and links users to the configured Flamingo platform URL.

The component is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the frontend application. Its implementation is intentionally self-contained: it owns responsive viewport detection, hover presentation, sizing, and external-link behavior.

## Purpose And Scope

Made With Love is designed for footer, authentication, landing-page, or other branded surfaces where the application needs a compact attribution treatment. It supports three presentation sizes and can optionally be hidden on narrow screens.

The module does not fetch data, persist state, perform authentication, or communicate with an API. Its only runtime inputs are component properties and browser viewport and pointer events.

## Architecture Overview

The component combines four responsibilities:

1. **Presentation:** Renders attribution text, the Flamingo mark, and a branded link.
2. **Responsive behavior:** Tracks whether the viewport is narrower than the small-screen breakpoint.
3. **Interaction feedback:** Tracks pointer hover to toggle link underlining.
4. **Platform integration:** Resolves the Flamingo destination and brand label through shared library utilities.

```mermaid
flowchart TD
    Consumer["Frontend Consumer"] --> Component["Made With Love"]
    Component --> Viewport["Browser Viewport"]
    Component --> PlatformUrl["Platform URL Resolver"]
    Component --> BrandName["Platform Brand Identity"]
    Component --> Mark["Flamingo Mark Icon"]
    Component --> Output["Responsive Attribution Link"]
```

## Component Details

### Made With Love

`MadeWithLove` is a client-side React component. The client directive is required because it uses React state and an effect to observe browser viewport changes.

The component renders:

- A container with the text `Made with love by`.
- A link resolved from the Flamingo platform configuration.
- The generated Flamingo mark icon.
- The shared `BRAND_NAME` value as the linked label.

The link opens in a new browser tab and includes `noopener noreferrer` protection.

### Inputs

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | `''` | Additional class name applied to the outer container. |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | Selects logo dimensions, text sizes, and container spacing. |
| `showOnMobile` | `boolean` | `true` | Controls whether the component remains visible below the small-screen breakpoint. |

### Size Variants

The size variant changes the icon size, text size, and spacing as follows:

| Variant | Logo size | Mobile text | Desktop text | Container gap |
| --- | ---: | ---: | ---: | ---: |
| `sm` | 14 pixels | 12 pixels | 14 pixels | 4 pixels |
| `md` | 16 pixels | 14 pixels | 16 pixels | 4 pixels |
| `lg` | 20 pixels | 16 pixels | 18 pixels | 6 pixels |

The link itself uses a 14-pixel font size for all variants. This is an implementation detail worth preserving when changing the component because the selected size primarily affects the outer attribution text and mark.

## Responsive Behavior

Made With Love treats a viewport narrower than 640 pixels as mobile. The initial viewport state is desktop-oriented, then the effect performs an immediate check after mount. A resize listener keeps the state synchronized while the component is mounted.

When `showOnMobile` is `false` and the viewport is mobile, the outer container receives `display: none`. Otherwise, it uses `inline-flex` and vertically centers its contents.

```mermaid
flowchart TD
    Mount["Component Mounts"] --> Check["Read Window Width"]
    Check --> MobileDecision{{"Width Below 640 Pixels?"}}
    MobileDecision -->|"Yes"| Mobile["Set Mobile State"]
    MobileDecision -->|"No"| Desktop["Set Desktop State"]
    Mobile --> Visibility{{"Show On Mobile Enabled?"}}
    Visibility -->|"No"| Hidden["Hide Container"]
    Visibility -->|"Yes"| RenderMobile["Render Mobile Typography"]
    Desktop --> RenderDesktop["Render Desktop Typography"]
    RenderMobile --> Resize["Listen For Resize"]
    RenderDesktop --> Resize
    Resize --> Check
    Hidden --> Cleanup["Remove Resize Listener On Unmount"]
    RenderMobile --> Cleanup
    RenderDesktop --> Cleanup
```

The breakpoint is implemented in JavaScript rather than through a CSS media query. Consumers should therefore avoid assuming that CSS-only responsive rules will update the component state; the component's resize listener is the source of truth for visibility and typography.

## Interaction And Link Behavior

The Flamingo link is visually transparent until the pointer enters it. Hover state changes the link's `textDecoration` from `none` to `underline`, with a 0.2-second transition. Pointer exit restores the non-underlined presentation.

The link destination is produced by `getPlatformUrl('flamingo')`, which keeps the destination aligned with the shared platform-domain configuration. The displayed name comes from `BRAND_NAME`, so the attribution label does not duplicate the brand string locally.

```mermaid
sequenceDiagram
    participant User as User
    participant View as Made With Love
    participant Resolver as Platform URL Resolver
    participant Browser as Browser
    User->>View: Render attribution
    View->>Resolver: Resolve Flamingo platform URL
    Resolver-->>View: Return configured URL
    View-->>User: Display brand label and Flamingo mark
    User->>View: Move pointer over link
    View-->>User: Underline link
    User->>Browser: Activate link
    Browser-->>User: Open Flamingo destination in a new tab
```

## Styling Model

The component uses inline primitive styles for its visual contract. This makes the component portable across consuming frameworks and reduces dependence on consumer stylesheet names.

### Outer Container

The outer container:

- Uses `inline-flex` when visible.
- Aligns content vertically with `alignItems: center`.
- Applies the selected size's gap.
- Uses the mobile or desktop font size derived from viewport state.
- Uses inherited font family and a line height of 1.5.
- Uses white text.
- Applies the caller-provided `className` without replacing it.

### Link

The link:

- Uses an inline flex layout.
- Has transparent background and no border.
- Uses a pointer cursor.
- Removes default padding and margin.
- Uses the heading font family variable `--font-family-heading`.
- Uses white text and a 14-pixel font size.
- Underlines only while hovered.
- Opens in a separate tab with safe relationship attributes.

### Flamingo Mark

The `FlamingoMarkIcon` receives the selected logo size and the fixed color `#f357bb`. The direct color value is intentional: the source notes that it supports cross-framework compatibility instead of relying on a CSS variable.

## Runtime Data Flow

The module's data flow is local and deterministic. Configuration values are resolved during render, while browser-derived values are maintained as component state.

```mermaid
flowchart LR
    Props["Component Properties"] --> Size["Size Configuration"]
    Size --> Styles["Inline Styles"]
    Window["Window Width"] --> MobileState["Mobile State"]
    MobileState --> Styles
    Platform["Flamingo Platform Key"] --> Url["Resolved Flamingo URL"]
    Url --> Link["External Link"]
    Identity["Shared Brand Name"] --> Link
    Mark["Flamingo Mark Icon"] --> Link
    Styles --> Container["Rendered Container"]
    Link --> Container
```

## Lifecycle And Cleanup

On mount, the effect:

1. Defines a viewport-checking function.
2. Runs the function immediately.
3. Registers it for browser resize events.
4. Removes the listener during cleanup.

The cleanup prevents stale listeners from updating an unmounted component. Hover state is event-driven and does not require a separate cleanup step.

## Usage Considerations

### Choosing A Size

Use `md` for general-purpose application surfaces. Use `sm` in compact footers or dense layouts, and `lg` where the attribution needs to remain legible alongside larger branding.

### Mobile Visibility

Keep `showOnMobile` enabled when attribution should remain available on all screen sizes. Set it to `false` when the surrounding mobile layout does not have enough room for the attribution treatment.

### Container Styling

Use `className` for layout integration, positioning, or consumer-specific overrides. The core visual properties remain inline, so stylesheet rules that target inherited layout behavior should be tested against the component's inline display and spacing values.

### External Navigation

The component intentionally opens the Flamingo destination in a new tab. Consumers should not wrap the component in another navigation element, because doing so can create nested interactive controls and conflicting navigation behavior.

## Dependencies And Ownership

Made With Love is defined by the shared OpenFrame frontend core library rather than by application-local code.

| Dependency | Role | Source |
| --- | --- | --- |
| `next-link` embed shim | Provides the link abstraction used by the component. | Shared OpenFrame frontend core library |
| `getPlatformUrl` | Resolves the configured Flamingo platform URL. | Shared OpenFrame frontend core library |
| `BRAND_NAME` | Supplies the displayed brand name. | Shared OpenFrame frontend core library |
| `FlamingoMarkIcon` | Renders the Flamingo mark. | Shared OpenFrame frontend core library |
| React `useState` and `useEffect` | Manage hover state and viewport state. | React |

The consuming application receives this module through the pinned `@flamingo-stack/openframe-frontend-core` package dependency. The source implementation is maintained in the [OpenFrame frontend core library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/made-with-love.tsx).

## Testing And Verification Guidance

When changing Made With Love, verify the following behaviors:

- The default render uses the `md` configuration.
- All three size variants apply the expected logo size, text sizes, and outer gap.
- `showOnMobile={false}` hides the component below 640 pixels.
- `showOnMobile={true}` keeps the component visible below 640 pixels.
- Resize events update mobile and desktop presentation.
- The resize listener is removed when the component unmounts.
- Pointer entry underlines the link and pointer exit removes the underline.
- The link uses the resolved Flamingo URL, opens in a new tab, and includes `noopener noreferrer`.
- The brand name and Flamingo mark are supplied by shared library dependencies.

## Summary

Made With Love is a focused attribution primitive with a small public API and no remote data requirements. Its key design decisions are client-side responsive state, inline styling, shared platform identity resolution, and safe external navigation. Keeping those boundaries intact allows the component to be reused consistently across OpenFrame surfaces while preserving the Flamingo brand experience.
