# Ui Color Swatch

The Ui Color Swatch module provides a compact, reusable color preview for selectors and other controls that need a visual representation of a color. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by this repository's web application.

The module has one documented public type, `ColorSwatchProps`, and one rendering component, `ColorSwatch`. The component has two visual states: a colored preview when data is available and a loading skeleton when the surrounding loading scope reports that the value is not ready.

## Purpose and Scope

Ui Color Swatch is intentionally small and presentation-focused. It is responsible for:

- Rendering a square, rounded color preview.
- Applying a caller-provided color through the inline `backgroundColor` style.
- Accepting an optional class name for composition with surrounding UI.
- Replacing the color preview with a shared skeleton while a loading scope is active.
- Hiding the decorative preview from assistive technology with `aria-hidden`.

It does not select colors, validate color strings, persist color values, or manage loading state itself. Those responsibilities belong to the parent control and the shared loading-scope infrastructure.

## Architecture Overview

The module sits at the boundary between application-facing UI controls and shared presentation infrastructure. The web application can compose the component with selectors such as a color preset control, while the component delegates loading presentation to the shared skeleton and loading-scope primitives.

```mermaid
flowchart LR
    App["Web application"] --> Swatch["ColorSwatch"]
    Selector["Color selector"] --> Swatch
    Swatch --> Props["ColorSwatchProps"]
    Swatch --> LoadingScope["useLoadingScope"]
    LoadingScope --> Skeleton["UnifiedSkeleton"]
    Swatch --> ClassNames["cn utility"]
    Swatch --> Preview["Inline color preview"]
```

The implementation is supplied by the OpenFrame OSS Library rather than being defined locally in this repository. The verified source file is [color-swatch.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/color-swatch.tsx).

## Component Model

### ColorSwatch

`ColorSwatch` is a functional React component with the following behavior:

1. It reads the current loading state using `useLoadingScope()`.
2. When the loading scope is active, it renders `UnifiedSkeleton` and does not apply the supplied color.
3. Otherwise, it renders a decorative `span` with the supplied color as its `backgroundColor`.
4. In both states, it combines the fixed swatch shape with the optional caller class through `cn`.
5. In both states, it marks the visual element as hidden from assistive technology.

The fixed shape is defined by the internal `SWATCH_CLASS` value:

- `inline-block` keeps the preview inline while allowing dimensions.
- `size-4` gives the preview a square size.
- `shrink-0` prevents flex layouts from compressing it.
- `rounded-sm` gives the square a small corner radius.

`SWATCH_CLASS` is internal and is not part of the public module API.

### ColorSwatchProps

`ColorSwatchProps` is the public props interface:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `color` | `string` | Yes | CSS color value assigned to the preview's `backgroundColor` when the component is not loading. |
| `className` | `string` | No | Additional class names merged with the component's fixed swatch classes. |

The component passes `color` directly to the style object. Validation and normalization of the string are therefore outside this module's scope.

## Rendering States

Ui Color Swatch has a binary rendering decision controlled by the nearest loading scope.

```mermaid
flowchart TD
    Start["Render ColorSwatch"] --> Read["Read useLoadingScope()"]
    Read --> Loading{"Loading scope active?"}
    Loading -->|"Yes"| Skeleton["Render UnifiedSkeleton"]
    Loading -->|"No"| Color["Render colored span"]
    Skeleton --> Classes["Apply fixed and caller classes"]
    Color --> Style["Apply backgroundColor from color"]
    Style --> Classes
    Classes --> Hidden["Mark visual element aria-hidden"]
    Hidden --> Complete["Return preview"]
```

### Loaded State

In the loaded state, the component renders a `span` with:

- The fixed swatch classes.
- Any caller-provided classes.
- `aria-hidden` so the decorative color block is not announced.
- An inline `backgroundColor` equal to the `color` prop.

The loaded state is appropriate when the parent has a usable color value and the surrounding form or selector is ready to display it.

### Loading State

When `useLoadingScope()` returns a truthy value, the component renders `UnifiedSkeleton` instead of the colored `span`. The skeleton receives:

- `aria-hidden`, preserving the decorative nature of the preview.
- The same fixed swatch classes.
- The caller-provided classes.

This keeps the layout stable while replacing unavailable data with the application's standard loading treatment.

## Data and Control Flow

The component has no network, storage, or mutation path. Its data flow is local to the render operation.

```mermaid
sequenceDiagram
    participant Parent as "Parent control"
    participant Swatch as "ColorSwatch"
    participant Scope as "Loading scope"
    participant UI as "Rendered preview"
    Parent->>Swatch: Pass color and optional className
    Swatch->>Scope: Read current loading state
    alt Loading is active
        Scope-->>Swatch: Loading state
        Swatch->>UI: Render UnifiedSkeleton with swatch classes
    else Loading is inactive
        Scope-->>Swatch: Ready state
        Swatch->>UI: Render span with backgroundColor
    end
```

The absence of an event handler or internal state means updates are driven by normal React prop or context changes. A changed `color` prop causes the loaded preview to receive a new inline background color. A changed loading scope causes the component to switch between the skeleton and the preview.

## Dependency Relationships

The implementation has three direct dependencies:

| Dependency | Role |
| --- | --- |
| `cn` from `utils/cn` | Merges the fixed swatch classes with an optional caller class. |
| `UnifiedSkeleton` from `loading/unified-skeleton` | Provides the loading-state visual while color data is unavailable. |
| `useLoadingScope` from `ui/loading-scope` | Reports whether the component is currently inside an active loading scope. |

These dependencies are all part of the OpenFrame OSS Library. Ui Color Swatch does not directly depend on application routes, GraphQL, NATS, browser storage, or backend APIs.

```mermaid
flowchart TD
    Component["ColorSwatch"] --> Utility["cn class merger"]
    Component --> Hook["useLoadingScope hook"]
    Component --> Loading["UnifiedSkeleton"]
    Utility --> Output["Final class list"]
    Hook --> Decision["Loaded or loading branch"]
    Loading --> Decision
    Decision --> Output
```

## Integration Guidance

### Supplying a Color

Pass a CSS-compatible color string through `color`. The component does not interpret the value or generate a fallback. Examples include named colors, hexadecimal values, RGB values, and CSS custom-property expressions when supported by the consuming styling environment.

```tsx
<ColorSwatch color="#4F46E5" />
```

### Extending the Appearance

Use `className` for layout or local presentation adjustments. The supplied class is merged with the component's required shape classes, so callers do not need to recreate the base dimensions and radius.

```tsx
<ColorSwatch color="rgb(16 185 129)" className="ring-1 ring-slate-300" />
```

Callers should avoid overriding the component's dimensions unless a different size is an intentional part of the surrounding control's design. The same caller class is used in both loaded and loading states, which helps preserve layout consistency.

### Using a Loading Scope

Place the component within the application's loading-scope provider or boundary when its color is populated asynchronously. The component automatically follows the active scope and renders `UnifiedSkeleton` until the scope is ready.

The component itself should not be given a separate loading prop. Loading state is deliberately inherited from context so a group of related controls can transition together.

## Accessibility and Semantics

The rendered preview is decorative rather than a source of information. Both the loaded swatch and the loading skeleton use `aria-hidden`, so assistive technology will not announce the visual block.

If the color conveys meaning that is not already represented by nearby text, the parent control should provide an accessible label or textual value. Ui Color Swatch does not expose an accessible name, tooltip, selection state, or keyboard interaction by itself.

For interactive color selection, compose the swatch with an appropriately labeled button, option, or selector. Keep the interactive semantics on the parent control rather than treating the decorative preview as an interactive element.

## Performance Characteristics

Ui Color Swatch is a lightweight synchronous render component:

- It performs one loading-scope lookup.
- It performs one class-name merge.
- It creates either a skeleton element or a styled `span`.
- It performs no asynchronous work and no explicit DOM measurement.
- It does not introduce a subscription, timer, network request, or local state store.

Its rendering cost is therefore primarily the cost of the parent React render and the shared loading-scope lookup.

## Testing Considerations

Tests for consumers of Ui Color Swatch should verify behavior rather than internal implementation details:

- A supplied color appears as the preview background in the ready state.
- Caller classes are present in the rendered element.
- The preview remains decorative through `aria-hidden`.
- An active loading scope renders the skeleton branch.
- The loading branch preserves the fixed swatch shape and caller classes.
- Color values are passed through consistently, including the formats accepted by the consuming design system.

The component has no public state transitions or callbacks to test. Context-based loading behavior is the principal integration boundary.

## Failure Modes and Boundaries

- **Invalid color string:** The component passes the value to `backgroundColor`; it does not validate or sanitize it. The browser determines how an invalid CSS value is rendered.
- **Missing color:** `color` is required by the type contract. Callers should not rely on an implicit fallback.
- **Loading mismatch:** The component follows the nearest loading scope. If the parent scope is active, the swatch intentionally does not display the supplied color.
- **Accessibility gap:** Because the visual element is hidden from assistive technology, meaningful color information must be exposed by surrounding text or control semantics.
- **Styling collision:** A caller can override fixed classes through `className`; doing so may alter sizing or shape in both loaded and loading states.

## Module Boundary Summary

Ui Color Swatch is a shared visual primitive, not a complete color-picker feature. The shared library owns the component implementation and its loading integration, while consuming application modules own:

- Color selection and editing behavior.
- Color value validation and persistence.
- Labels, selection semantics, and keyboard interaction.
- Loading-scope lifetime and coordination with related fields.
- Responsive layout and placement within a form or selector.

This separation keeps the component reusable across color and status selectors without coupling it to a specific feature workflow.
