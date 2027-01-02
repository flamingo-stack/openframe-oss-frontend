# Product Screen Frame Ui

The Product Screen Frame Ui module renders a real product interface as a responsive, accessible visual on a marketing or presentation surface. It accepts several prepared renderings of the same screen, selects the richest rendering that remains readable at the current frame width, and scales that rendering when necessary.

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. In this application, the component is consumed from that library rather than implemented in the local frontend source tree.

Source implementation: [product-screen-frame.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/product-screen-frame.tsx)

## Module Purpose

Product Screen Frame Ui solves a presentation problem that ordinary responsive pages do not: a marketing surface needs to show an authentic product screen inside a fixed visual frame without allowing the screen to become unreadably small or allowing its own responsive breakpoints to follow the browser viewport.

The module provides:

- A fixed-height frame with a responsive width supplied by its parent layout.
- A list of progressively simpler screen layouts.
- Readability-based layout selection using the frame's measured width.
- Pixel-level scaling through a CSS custom property rather than React re-renders.
- A narrow-layout fallback for frames where a wider rendering would be cropped.
- Correct handling of overlays and fixed-position product UI through portal and collision-boundary contexts.
- Server-render-safe loading behavior that avoids painting an unscaled screen before measurement.
- A picture-like accessibility contract: the screen contents are hidden from assistive technology and the frame exposes one descriptive label.

## Library Context

The module belongs to the `ui` component collection of OpenFrame OSS Library's frontend core package. The application consumes that package at the pinned preview version recorded in the repository ecosystem metadata:

- Package: `@flamingo-stack/openframe-frontend-core`
- Version: `0.0.1124`
- Source repository: OpenFrame OSS Library

At runtime, Product Screen Frame Ui composes library facilities for layout styling, page-picture rendering, loading states, and overlay placement. The supplied screen itself is application or fixture content passed through `layouts`; the frame does not fetch data or own product-screen business state.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Marketing Page"] --> Frame["ProductScreenFrame"]
    Frame --> Measure["Frame Measurement"]
    Measure --> Select["Layout Selection"]
    Select --> Layer["ScreenLayer"]
    Layer --> Picture["PagePicture"]
    Layer --> Loading["LoadingWhen"]
    Layer --> Portal["Portal Container"]
    Frame --> Boundary["Collision Boundary"]
    Layer --> Screen["Product Screen Rendering"]
    Screen --> Overlay["Screen Overlay"]
    Boundary --> Overlay
```

The frame is the orchestration boundary:

1. The parent supplies screen renderings and a descriptive label.
2. Product Screen Frame measures its own content width.
3. The measurement chooses one layout and computes its scale.
4. Screen Layer mounts only the selected rendering after measurement.
5. Page Picture supplies the visual content wrapper, while Loading When controls the pre-measurement skeleton state.
6. Portal Container Context and Collision Boundary Context keep screen overlays inside the scaled frame.

## Core Components

### Product Screen Frame

`ProductScreenFrame` is the public React component. It owns the frame element, measurement lifecycle, selected layout, scale variable, and optional bottom fade.

Its important behaviors are:

- Uses a `ResizeObserver` so selection follows the frame rather than the browser window.
- Stores the selected layout and whether it is scaled in React state.
- Writes the scale to `--product-screen-scale` on the frame, allowing continuous resize changes without repeatedly rendering the screen tree.
- Renders only the selected layer once measurement is available.
- Provides the measured frame to `CollisionBoundaryContext`.
- Marks the frame as `role="img"` with `aria-label={label}`.

### Product Screen Layout

`ProductScreenLayout` is the configuration shape for one rendering:

- `children`: the product screen component, normally configured with fixture or demonstration data.
- `width`: the design width at which that rendering is laid out.
- `from`: an optional minimum frame width at which that rendering becomes eligible.

The array is ordered from the fullest rendering to the simplest rendering. This ordering is part of the component contract and is used by the first-match selection algorithm.

### Product Screen Frame Props

`ProductScreenFrameProps` contains the following public inputs:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `layouts` | `readonly ProductScreenLayout[]` | Required | Ordered renderings, fullest first and narrowest last. |
| `label` | `string` | Required | Accessible description for the picture. |
| `height` | `number \| string` | Required | Frame height. Numbers are interpreted as pixels; strings may use a CSS length. |
| `appType` | `string` | `openframe` | Product accent identifier exposed through `data-app-type`. |
| `fade` | `boolean` | `true` | Whether to fade the cropped bottom edge into the background surface. |
| `className` | `string` | None | Additional classes for the frame. |

## Layout Selection Model

The component treats each rendering as a design-width screen. It does not ask each screen to reflow to the frame width. Instead, it lays out the screen at its design width and scales it down when the frame is narrower.

Two exported layout constants establish the default thresholds:

- `PRODUCT_SCREEN_READABLE_WIDTH` is the large content width from `LAYOUT_STEPS.lg.content`. It represents the smallest desktop layout intended to preserve the largest readable text.
- `PRODUCT_SCREEN_NARROW_UNDER` is the medium content width from `LAYOUT_STEPS.md.content`. It bounds the last rendering so a narrow product layout is used before a table or similar content is cut off.

The implementation uses these additional values:

- `READABLE_TEXT_PX = 10`: the minimum displayed body-text size accepted for a layout.
- `BODY_TEXT_VAR = '--font-size-h4-body'`: the CSS custom property used to determine the product screen's body-text size.
- `BODY_TEXT_PX = 18`: the fallback body-text size when the custom property is unavailable.

### Threshold Calculation

For a layout with design width `width`, the default eligibility threshold is:

```text
readable threshold = width × (10px ÷ body text size at the frame)
```

An explicit `from` value overrides that calculation. For the last layout, the threshold is additionally capped at `PRODUCT_SCREEN_NARROW_UNDER`.

This means a phone-sized or otherwise contextually smaller body-text setting can allow a layout to remain eligible at a narrower frame width, while the final layout is still protected from being used in a frame where its narrow structure would be visibly cut.

### Selection Algorithm

The frame measures `element.clientWidth`, computes the body-text size from the frame's computed style, and finds the first layout whose threshold is satisfied.

```mermaid
flowchart TD
    Start["Measure frame width"] --> Text["Read body text size"]
    Text --> Thresholds["Compute layout thresholds"]
    Thresholds --> Match{{"Eligible layout found?"}}
    Match -->|"Yes"| Choose["Choose first eligible layout"]
    Match -->|"No"| Last["Choose final narrow layout"]
    Choose --> Scale{{"Frame narrower than design width?"}}
    Last --> Scale
    Scale -->|"Yes"| Scaled["Scale layout to frame"]
    Scale -->|"No"| Natural["Render at natural width"]
```

The first eligible layout wins. Therefore, callers should provide the broadest or most detailed rendering first and the most resilient narrow rendering last.

## Rendering and Scaling

### Before Measurement

`fit` is initially `null`. During this phase:

- The frame keeps its intended box and height.
- CSS variables such as `--product-screen-design-width`, `--product-screen-scale-from`, and `--product-screen-shown-from` allow the stylesheet to choose an appropriate loading form before hydration and measurement.
- `ScreenLayer` marks its content as pending.
- `LoadingWhen` causes the product screen's skeleton state to render instead of the live screen.
- The unscaled live screen is never briefly painted as the first client-visible state.

This behavior is especially important for server-rendered pages, where the initial HTML exists before the browser can measure the frame.

### After Measurement

If the selected rendering is narrower than the available frame, `styleOf` applies:

- `width: layout.width`
- `height: calc(100% / var(--product-screen-scale))`
- `transform: scale(var(--product-screen-scale))`
- `transform-origin: top left`

The scale is `available frame width ÷ design width`. The height is increased by the inverse scale so the visible crop remains expressed in frame pixels.

If the rendering fits without scaling, the layer uses the frame's width and height and applies `translateZ(0)`. The transform also ensures the screen remains a containing block for product UI that uses fixed positioning, such as an action bar.

### Continuous Resize Behavior

The component intentionally separates discrete and continuous work:

- React state changes only when the selected layout or the `scaled` flag changes.
- The scale value changes on every resize measurement but is written directly to `--product-screen-scale`.
- The screen tree therefore avoids unnecessary React re-renders while the frame is being resized.

## Overlay and Portal Behavior

A product screen may contain a menu, tooltip, action bar, or other overlay as part of its fixture state. Those overlays must remain visually aligned with a scaled screen and must not escape into the browser window.

Each `ScreenLayer` creates a portal host at the end of its content area and provides it through `PortalContainerContext`. The outer frame provides the selected frame element through `CollisionBoundaryContext`.

```mermaid
flowchart TD
    Frame["Product Screen Frame"] --> Boundary["Collision Boundary Context"]
    Frame --> Layer["Selected Screen Layer"]
    Layer --> Host["Layer Portal Host"]
    Layer --> Content["Product Screen Content"]
    Content --> Overlay["Menu or Action Overlay"]
    Overlay --> Host
    Overlay --> Boundary
    Host --> Scaled["Overlay Scales with Screen"]
    Boundary --> Clipped["Overlay Collides with Frame Edges"]
```

This arrangement preserves two properties:

1. The portal destination is inside the layer that receives the same scale transform as the screen.
2. Collision logic receives the frame element, so overlays can account for the frame's clipped boundaries.

## Accessibility Contract

Product Screen Frame Ui represents the screen as a visual illustration rather than as a second interactive copy of the product.

- The outer frame has `role="img"` and receives the caller's `label` through `aria-label`.
- Each screen layer is `inert` and `aria-hidden`, preventing its controls and text from entering the accessibility tree.
- The bottom fade is also `aria-hidden` and has `pointer-events-none` behavior.
- The `label` should describe the screen's subject or purpose, not merely repeat the component name.

Because the inner screen is intentionally non-interactive, callers should not use this component as a substitute for the actual product workflow. The frame is appropriate for product tours, landing pages, documentation illustrations, and other visual demonstrations.

## Data Flow and Lifecycle

```mermaid
sequenceDiagram
    participant Parent as "Parent Page"
    participant Frame as "ProductScreenFrame"
    participant Observer as "ResizeObserver"
    participant Screen as "ScreenLayer"
    participant Overlay as "Product Overlay"
    Parent->>Frame: "Provide layouts, label, and height"
    Frame->>Screen: "Render pending loading state"
    Frame->>Observer: "Observe frame element"
    Observer-->>Frame: "Report frame width"
    Frame->>Frame: "Compute body size, threshold, layout, and scale"
    Frame->>Screen: "Render selected layout"
    Screen->>Overlay: "Provide portal host"
    Overlay-->>Screen: "Render inside scaled layer"
    Observer-->>Frame: "Report later resize"
    Frame->>Frame: "Update CSS scale or selected layout"
```

The lifecycle has four practical stages:

1. **Configuration**: the caller creates ordered layouts, usually with the same product screen configured for different responsive states or fixture detail levels.
2. **Initial loading**: the frame renders a skeleton-aware layer while the browser element is not yet measured.
3. **Fit calculation**: a layout effect measures the frame, observes future size changes, and writes the scale variable.
4. **Maintenance**: resize events update the CSS scale continuously and replace the mounted layer only when the layout choice changes. Cleanup disconnects the observer.

## Usage Pattern

The following example illustrates the public contract. The screen component name and fixture data are placeholders for an application-provided rendering.

```tsx
<ProductScreenFrame
  label="OpenFrame device dashboard showing device health"
  height={520}
  layouts={[
    {
      width: PRODUCT_SCREEN_READABLE_WIDTH,
      children: <DeviceDashboard fixture="full" />,
    },
    {
      width: 960,
      children: <DeviceDashboard fixture="condensed" />,
    },
    {
      width: 640,
      children: <DeviceDashboard fixture="narrow" />,
    },
  ]}
/>
```

For a layout with a known design-specific breakpoint, callers can provide `from` explicitly:

```tsx
const layouts = [
  {
    width: 1280,
    from: 900,
    children: <ProductOverview fixture="desktop" />,
  },
  {
    width: 768,
    from: 560,
    children: <ProductOverview fixture="tablet" />,
  },
  {
    width: 480,
    children: <ProductOverview fixture="narrow" />,
  },
] as const;
```

The exact screen component is outside Product Screen Frame Ui. The frame only requires renderable React children and the layout metadata.

## Implementation Details

### Measuring Body Text

`bodyTextPx` reads `--font-size-h4-body` from the frame's computed style. If the value is expressed in `rem`, it is multiplied by the root document font size. A missing or non-numeric value falls back to `18px`.

This makes layout selection sensitive to the typography context in which the frame is rendered. The same screen can therefore use a slightly different threshold when embedded in a context with a different base text size.

### Stable Layout Identity

The effect dependency is a JSON representation of each layout's `width` and `from`, not the `children` values. This prevents newly created React element objects from causing a measurement cycle when the layout geometry has not changed.

Each selected layer is keyed by its width, optional threshold, and array position. The key distinguishes layout configurations while avoiding dependence on the identity of the child element.

### Last Layout Guarantee

If no threshold is satisfied, the component selects the last layout. The last layout is therefore the required safety net for the narrowest frame. It is not optional from an algorithmic perspective: an empty `layouts` array would leave no valid screen layer and should be treated as invalid caller configuration.

### Cropping and Fade

The frame uses overflow clipping so a scaled or tall screen cannot escape its presentation box. When `fade` is enabled, an absolutely positioned gradient overlays the bottom 16 pixels of the frame and fades the cropped content into the `ods-bg` surface color.

## Integration Guidance

### Choosing Layouts

- Put the most complete rendering first.
- Put the narrowest rendering last.
- Keep each `width` equal to the design width at which its screen should be laid out.
- Use `from` only when the default body-text-derived threshold does not describe the intended transition.
- Ensure the last layout remains visually coherent when it is shown unscaled at a narrow width.

### Designing Screen Content

- Treat the children as a visual fixture, not an interactive product instance.
- Prefer deterministic fixture data so server and client output remain consistent.
- Make loading states meaningful because they are visible before measurement and may be used during layout transitions.
- Keep menus and other overlays compatible with the portal and collision contexts supplied by the frame.
- Avoid relying on the browser viewport for responsive behavior inside the screen; the frame is intended to be the relevant content boundary.

### Accessibility and Semantics

- Write a concise, useful `label` for the entire visual.
- Do not depend on inner headings, buttons, or text to communicate information to assistive technology because the content is deliberately hidden from it.
- Provide the real accessible product experience elsewhere on the page when the visual represents an actual workflow.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| The richest layout appears too small | Its threshold is too low or its design width is too large | Inspect `width`, `from`, and the computed body-text custom property. |
| A table is cut in the narrow state | The final layout is not sufficiently narrow or its design width is inaccurate | Make the last layout the product's true narrow layout and verify its width. |
| The screen flashes at full size during hydration | The stylesheet or loading integration is missing from the consuming application | Verify that the Product Screen Frame styles and loading-scope styles from the library are included. |
| A menu escapes the frame | The overlay does not use the provided portal or collision contexts | Route the overlay through the library's portal-container integration. |
| Fixed-position controls escape to the window | The screen's containing block assumptions are incompatible with the selected layer | Check that the screen is rendered inside the layer and that its fixed-position element is supported by the frame's transform behavior. |
| Nothing is rendered | `layouts` is empty or all screen children are invalid | Supply at least one rendering, with the narrowest rendering last. |
| Resize causes too many screen renders | The caller remounts or recreates layout geometry unnecessarily | Keep `width` and `from` stable and let the component update its CSS scale variable. |

## Summary

Product Screen Frame Ui is a layout and presentation boundary for embedding authentic product screens in responsive visual frames. Its central design decision is to separate layout choice from scale: it chooses among a small number of readable renderings, then applies continuous CSS scaling inside the measured frame. Loading-aware SSR behavior, inert picture semantics, and frame-local portal and collision handling make the component suitable for polished marketing and product-demonstration surfaces without duplicating the product screen's implementation.
