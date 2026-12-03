# Ui Product Screen Frame

The Ui Product Screen Frame module provides a reusable presentation shell for showing a real OpenFrame product screen as a bounded picture, typically in a marketing or product-tour surface. It preserves the child screen's responsive behavior, scales desktop layouts into narrower frames, supplies a loading state before measurement, and keeps overlays inside the frame.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The source file is [product-screen-frame.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/product-screen-frame.tsx).

## Purpose And Scope

Ui Product Screen Frame is a visual composition component rather than a product data or navigation layer. Its child is the actual product component, usually rendered with fixture data for a product demonstration. The frame is responsible for:

- Providing a fixed-height, clipped viewport for the product screen.
- Measuring its own content width with `ResizeObserver`.
- Rendering the child at a desktop design width and scaling it into the frame when appropriate.
- Allowing the child to use its native narrow layout below the scale threshold.
- Preventing the demonstration content from being interpreted as a second accessible page.
- Providing a frame-local portal host and collision boundary for menus and other overlays.
- Applying an optional bottom fade that blends the cropped screen into its surrounding surface.

It does not fetch data, choose a product screen, or define the child screen's internal layout. Those responsibilities remain with the caller and the supplied child component.

## Component Inventory

### ProductScreenFrame

`ProductScreenFrame` is a client-side React component that renders one product screen inside a bounded picture. It owns the frame measurement lifecycle, responsive mode, CSS scale variable, loading transition, portal context, and decorative fade.

### ProductScreenFrameProps

The public props are:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The real product component, normally configured with demonstration or fixture data. |
| `label` | `string` | Required | Accessible description for the frame, exposed through `aria-label`. |
| `height` | `number \| string` | Required | Frame height. Numeric values are interpreted as pixels by React. |
| `appType` | `string` | `openframe` | Product accent identity exposed through `data-app-type`. |
| `designWidth` | `number` | Widest content step | Width at which the child is laid out before scaling. |
| `scaleFrom` | `number` | Content `md` step | Minimum frame width at which scaled desktop layout is selected. |
| `fade` | `boolean` | `true` | Whether to render the bottom gradient over the cropped content. |
| `className` | `string` | None | Additional classes applied to the frame. |

The implementation also exports design constants derived from the shared layout scale:

- `PRODUCT_SCREEN_DESIGN_WIDTH` is the `2xl` content width, currently `1312` pixels.
- `PRODUCT_SCREEN_READABLE_WIDTH` is the `lg` content width, currently `1024` pixels. It represents a readable narrow-frame design width for consumers that need it.
- `PRODUCT_SCREEN_SCALE_FROM` is the `md` content width, currently `720` pixels.

The values come from `LAYOUT_STEPS`, whose content widths are `640` for `sm`, `720` for `md`, `1024` for `lg`, `1216` for `xl`, and `1312` for `2xl`.

## Architecture Overview

The frame separates the visual viewport, the responsive child surface, and the overlay infrastructure. The child remains one mounted tree in every mode; only its loading scope and layout style change.

```mermaid
flowchart TD
    Caller["Marketing or product-tour caller"] --> Frame["ProductScreenFrame"]
    Frame --> Viewport["Measured clipped viewport"]
    Viewport --> Surface["ODS content area"]
    Surface --> Loading["LoadingScope"]
    Loading --> Picture["PagePicture"]
    Picture --> Child["Real product screen"]
    Frame --> PortalContext["Portal container context"]
    Frame --> CollisionContext["Collision boundary context"]
    PortalContext --> Overlay["Child overlays"]
    CollisionContext --> Overlay
    Frame --> Fade["Optional bottom fade"]
```

`PagePicture` marks the descendant tree as content presented as a picture. `LoadingScope` controls the initial skeleton state without mounting a second copy of the child. The portal and collision contexts allow descendant overlay implementations to target the frame instead of the window.

## Responsive Layout Model

The frame uses three internal modes:

1. **Pending**: The frame has not yet been measured. The stylesheet establishes a design-width loading presentation, and `LoadingScope` activates the child loading state.
2. **Scaled**: The measured frame width is at least `scaleFrom` but smaller than `designWidth`. The child is laid out at `designWidth` and transformed down to the frame width.
3. **Native**: The frame is narrower than `scaleFrom`, or at least as wide as `designWidth`. The child occupies the frame directly without scale transformation.

The selection rule is equivalent to:

```typescript
const scaled = frameWidth >= scaleFrom && frameWidth < designWidth;
const scale = scaled ? frameWidth / designWidth : 1;
```

This distinction is important because a CSS transform changes pixels but does not change the width seen by container-query or content-layout logic. In scaled mode, the child therefore continues to read its intended desktop content width while its visual result fits the frame. In native mode, the product's own narrow layout is used.

```mermaid
flowchart TD
    Measure["Measure frame client width"] --> Threshold{"Width at least scaleFrom?"}
    Threshold -->|"No"| Native["Native narrow layout"]
    Threshold -->|"Yes"| DesignCheck{"Width below designWidth?"}
    DesignCheck -->|"Yes"| Scaled["Design-width layout, transformed to frame"]
    DesignCheck -->|"No"| NativeWide["Native full-width layout"]
    Scaled --> CssScale["Write --product-screen-scale"]
    Native --> Render["Render one child tree"]
    NativeWide --> Render
    CssScale --> Render
```

### Scaled Mode Geometry

In scaled mode, the content area receives:

- `width: designWidth` so the child lays itself out at the desktop design width.
- A height of `calc(100% / var(--product-screen-scale))` so the visible crop remains the requested height after scaling.
- `transform: scale(var(--product-screen-scale))` with `transform-origin: top left` so the upper-left corner remains anchored.

The scale is written directly to the frame's `--product-screen-scale` CSS variable on every resize. React state changes only when the mode crosses a threshold, avoiding a child re-render for every pixel of a resize.

### Native Mode Geometry

In native mode, the child receives `width: 100%` and `height: 100%`. The implementation also applies `transform: translateZ(0)`. Besides helping establish the rendering surface, this makes the screen the containing block for descendants that use fixed positioning, such as an action bar. Without that containing block, such an element could escape into the browser window.

## Measurement And Rendering Lifecycle

The component uses `useLayoutEffect` because the frame must be measured before the browser presents the settled responsive mode.

```mermaid
sequenceDiagram
    participant Browser
    participant Frame
    participant Observer
    participant Child
    Browser->>Frame: Render frame and pending loading surface
    Frame->>Frame: Measure client width in layout effect
    Frame->>Frame: Set CSS scale variable
    Frame->>Child: Switch to scaled or native mode
    Frame->>Observer: Observe frame resize
    Observer->>Frame: Report later width changes
    Frame->>Frame: Update CSS scale or mode
```

The pending state is deliberately part of the design:

- Server-rendered HTML and the pre-hydration stylesheet show the screen's loading form at the intended design width.
- `LoadingScope` activates skeleton states within the child.
- The unscaled, fully interactive product screen is never briefly painted as the first state.
- The child is not mounted twice; the same `PagePicture` tree is retained throughout the transition.

When the component unmounts or its `designWidth` or `scaleFrom` dependency changes, the `ResizeObserver` is disconnected by the effect cleanup.

## Overlay And Portal Behavior

The outer frame provides two contexts:

- `PortalContainerContext` receives a host placed inside the content area. Descendant overlays can portal into this host, keeping them visually associated with the demonstration.
- `CollisionBoundaryContext` receives the measured frame element. Overlay positioning can use the frame as its collision boundary, preventing menus or popovers from being positioned against the full browser viewport.

The portal host uses `display: contents`, so it contributes no additional visual box while remaining available as a mounting target. The frame itself carries `data-app-type`, allowing overlay styling and product accent logic to resolve the same application identity as the screen.

```mermaid
flowchart LR
    Frame["Product screen frame"] --> Host["Frame-local portal host"]
    Frame --> Boundary["Frame collision boundary"]
    Host --> Menu["Menu or popover portal"]
    Boundary --> Menu
    Frame --> Accent["data-app-type accent"]
    Accent --> Menu
```

## Accessibility Model

The frame intentionally presents the child as an image-like visual:

- The outer element has `role="img"` and uses the required `label` as `aria-label`.
- The child content is marked `inert` and `aria-hidden`, so assistive technology does not traverse the duplicated demonstration UI.
- The decorative fade is also `aria-hidden` and has `pointer-events-none`.
- While pending, `LoadingScope` activates the loading presentation. Because the frame is already treated as a labelled picture, the loading internals remain visual implementation details rather than a second accessible interaction surface.

Callers should make `label` describe the complete picture, not the implementation name. For example, it should identify what the demonstrated screen shows and, where useful, which product area is visible.

## Visual Composition

The root frame combines the following visual responsibilities:

1. `relative` positioning establishes the containing surface for the child and fade.
2. `overflow-hidden` crops the product screen to the requested height and width.
3. `ods-content-area` provides the shared content-area styling and layout-query boundary.
4. `ods-content-scope` scopes the product screen's content styles.
5. The optional bottom gradient fades from the ODS background color to transparency over the final `4rem` of the frame.

The fade is decorative and should be disabled when the full lower edge must remain visible or when the surrounding surface does not match the ODS background.

## Dependency Relationships

The direct implementation dependencies are small and focused:

| Dependency | Role |
| --- | --- |
| `LAYOUT_STEPS` | Supplies shared content widths for design and threshold defaults. |
| `cn` | Merges conditional and caller-provided class names. |
| `PagePicture` | Marks the descendant product tree as picture content. |
| `LoadingScope` | Activates the child loading state while measurement is pending. |
| `PortalContainerContext` | Supplies a frame-local overlay mount point. |
| `CollisionBoundaryContext` | Supplies the frame as the overlay collision boundary. |
| React layout and resize APIs | Measure the frame and update its responsive mode. |

The component consumes the `@flamingo-stack/openframe-frontend-core` artifact at the version recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Integration Guidance

A caller should supply a complete product component as the child and a stable frame height. The child should be safe to render as a visual fixture because the frame makes it inert and removes it from the accessibility tree.

```tsx
<ProductScreenFrame
  label="OpenFrame device management screen"
  height={520}
  appType="openframe"
>
  <DevicesScreenView />
</ProductScreenFrame>
```

Use `designWidth` when the child has a known desktop composition that differs from the shared `2xl` content width. Use `scaleFrom` when a narrow marketing surface should switch to the product's native responsive layout earlier or later than the standard `md` content threshold. Use `PRODUCT_SCREEN_READABLE_WIDTH` when a narrow frame should preserve a smaller desktop layout that remains legible after scaling.

The child should not assume that the browser viewport is its layout width. It should use the frame's content area and its supported content-layout conventions so the scaled and native modes remain predictable.

## Operational Considerations

### Resize Behavior

The `ResizeObserver` watches the frame, not the global window. This supports responsive cards, columns, dialogs, and other parent layouts whose width can change independently of the viewport. The scale variable updates without causing a React render for each resize measurement.

### Cropping

The requested `height` is the visible frame height. Content extending below that boundary is intentionally cropped. The optional fade softens that crop but does not change the amount of content rendered.

### Fixed Position Descendants

Product fixtures that contain fixed-position action bars or similar controls should rely on the frame's containing-block behavior in native mode. Changes to the child that introduce fixed-position elements should be tested in both native and scaled modes.

### Hydration And First Paint

The pending stylesheet contract is part of the component's behavior. Changes to the component or its CSS should preserve the invariant that the first visual state is a loading form at the design layout, rather than an unscaled desktop screen or an unexpectedly narrow layout.

## Testing Checklist

Tests and visual reviews for Ui Product Screen Frame should cover:

- Initial pending rendering before the first measurement.
- A frame narrower than `scaleFrom`, confirming native narrow layout.
- A frame between `scaleFrom` and `designWidth`, confirming scale and top-left anchoring.
- A frame at or above `designWidth`, confirming native full-width rendering.
- Resize transitions across both thresholds.
- CSS variable updates during same-mode resizing without unnecessary child remounts.
- Cleanup of the `ResizeObserver` on unmount.
- Correct frame height and clipping behavior.
- Overlay portal placement inside the frame.
- Collision handling against the frame rather than the window.
- Propagation of `data-app-type` to the frame.
- Accessible role and label on the frame, with child content inert and hidden.
- Fade enabled and disabled states.
- Fixed-position descendant behavior in native mode.

## Summary

Ui Product Screen Frame turns a real product component into a stable, accessible visual demonstration. Its central design decision is to separate layout width from rendered scale: desktop content remains desktop content while it fits a smaller frame, and genuinely narrow frames use the product's own responsive layout. Measurement, loading, portal containment, collision boundaries, and accessibility treatment are all handled by the frame so callers can focus on supplying the product screen and its fixture state.
