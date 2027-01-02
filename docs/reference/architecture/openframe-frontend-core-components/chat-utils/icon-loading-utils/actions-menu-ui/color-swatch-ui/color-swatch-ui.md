# Color Swatch Ui

The Color Swatch Ui module provides a compact, non-interactive color preview for color and status selectors. It renders a fixed-size rounded square from a CSS color value and switches to a loading skeleton when the surrounding loading scope has not resolved the color data.

The implementation is supplied by the OpenFrame OSS Library and consumed by OpenFrame frontend applications through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

Color Swatch Ui has a deliberately narrow responsibility:

- Render a four-by-four utility-sized color preview.
- Preserve layout dimensions while content is loading.
- Accept caller-provided class names for styling extensions.
- Hide the purely visual preview from assistive technology.

It does not manage color selection, validate color strings, expose user interaction, or provide accessible color names. A parent selector or form control must provide those behaviors and any accessible label.

## Source And Ownership

The implementation is defined in [`color-swatch.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/color-swatch.tsx) in the OpenFrame OSS Library. The frontend repository consumes that library through `@flamingo-stack/openframe-frontend-core` at the pinned package reference recorded for the application.

## Architecture Overview

Color Swatch Ui is a presentational leaf component. Its public input is `ColorSwatchProps`. At render time it consults the loading-scope context. The loading branch delegates the visual placeholder to `UnifiedSkeleton`; the resolved branch renders a styled span with the supplied color as its background.

```mermaid
flowchart TD
    Parent["Parent Selector"] --> Props["ColorSwatchProps"]
    Props --> Swatch["ColorSwatch"]
    Swatch --> Scope["useLoadingScope"]
    Scope --> Decision{{"Loading?"}}
    Decision -->|"Yes"| Skeleton["UnifiedSkeleton"]
    Decision -->|"No"| Preview["Color Preview"]
    Skeleton --> Shared["Shared Swatch Box Classes"]
    Preview --> Shared
```

## Public API

### Color Swatch Props

`ColorSwatchProps` is the exported props interface:

| Property | Type | Required | Behavior |
|---|---|---:|---|
| `color` | `string` | Yes | CSS color value assigned to the resolved preview's `backgroundColor` style. |
| `className` | `string` | No | Additional class names merged with the component's base swatch classes. |

The component does not transform or normalize `color`. Callers should provide a valid CSS color string supported by the target browser.

### Render Contract

The exported `ColorSwatch` function:

1. Reads the current loading state with `useLoadingScope()`.
2. If the loading scope is active, renders `UnifiedSkeleton` with `aria-hidden` and the shared box classes.
3. Otherwise, renders a visual span with `aria-hidden`, the shared box classes, and `backgroundColor` set to `color`.
4. In both branches, merges `className` with the base class string using `cn`.

The component has no event handlers, internal state, effects, refs, or asynchronous work.

## Styling Model

The component defines one shared class string:

```typescript
const SWATCH_CLASS = 'inline-block size-4 shrink-0 rounded-sm';
```

These utilities establish the visual and layout contract:

- `inline-block` lets the swatch participate in inline content while retaining box dimensions.
- `size-4` gives the preview equal width and height using the project's utility scale.
- `shrink-0` prevents flex layouts from compressing the preview.
- `rounded-sm` applies a small corner radius.

The same class string is applied to both the resolved preview and the loading placeholder. This keeps the layout stable during the loading transition. Caller-supplied classes are merged through `cn`.

## Loading Behavior

Loading is determined by `useLoadingScope()`, not by the `color` value. A missing, empty, or invalid color string does not itself trigger the skeleton branch.

```mermaid
sequenceDiagram
    participant Parent as Parent Selector
    participant Swatch as Color Swatch Ui
    participant Scope as Loading Scope
    participant Loader as Unified Skeleton
    participant Browser as Browser
    Parent->>Swatch: Provide color and optional className
    Swatch->>Scope: Read loading state
    alt Loading is active
        Scope-->>Swatch: Active
        Swatch->>Loader: Render shared box classes
        Loader-->>Browser: Draw placeholder box
    else Loading is inactive
        Scope-->>Swatch: Inactive
        Swatch-->>Browser: Draw span with background color
    end
```

Because both branches use the same dimensions, parent layouts do not need separate loading-specific spacing logic. The loading placeholder is marked `aria-hidden`, matching the resolved swatch's decorative semantics.

## Data Flow

```mermaid
flowchart LR
    ColorValue["CSS Color String"] --> Props["Color Swatch Props"]
    ClassValue["Optional Class Names"] --> Props
    Props --> LoadingCheck["Loading Scope Check"]
    LoadingCheck -->|"Active"| Placeholder["Unified Skeleton"]
    LoadingCheck -->|"Inactive"| Span["Decorative Span"]
    ClassValue --> Merge["cn Class Merge"]
    BaseClasses["Base Swatch Classes"] --> Merge
    Merge --> Placeholder
    Merge --> Span
    ColorValue --> Background["backgroundColor Style"]
    Background --> Span
```

The `color` value only affects the resolved branch. The `className` value affects both branches, while the base box classes are shared by both output paths.

## Component Interaction

Color Swatch Ui depends on three implementation collaborators:

| Collaborator | Role | Interaction |
|---|---|---|
| `cn` | Class-name composition utility | Combines the base swatch classes and optional `className`. |
| `UnifiedSkeleton` | Loading placeholder | Receives the shared classes when the loading scope is active. |
| `useLoadingScope` | Loading-state hook | Determines whether to render the placeholder or resolved preview. |

These collaborators are implementation dependencies rather than additional public API surface for Color Swatch Ui.

## Accessibility Semantics

Both output branches use `aria-hidden`, so the swatch is treated as decorative. This is appropriate when the surrounding selector already exposes the selected color, status, or option name through text or another accessible control.

Consumers should:

- Provide an accessible name on the containing control or option.
- Avoid using Color Swatch Ui as the only indication of a meaningful state.
- Keep the swatch non-interactive and place click or keyboard behavior on the parent control.
- Ensure the surrounding control communicates the color value when color is important to the user experience.

The component itself does not render a tooltip, text label, focus treatment, or contrast indicator.

## Usage Pattern

A parent component can place the swatch next to a label or status value. The exact import path is determined by the consuming application's package entry points; the component contract is represented by this JSX pattern:

```tsx
<ColorSwatch color={statusColor} className="mr-2" />
```

When the parent is inside an active loading scope, the same usage renders the skeleton automatically without changing the parent's props or layout structure.

## Process Flow

```mermaid
flowchart TD
    Start["Receive Props"] --> ReadScope["Read Loading Scope"]
    ReadScope --> IsLoading{{"Loading Scope Active?"}}
    IsLoading -->|"Yes"| BuildPlaceholder["Merge Classes"]
    BuildPlaceholder --> RenderPlaceholder["Render Unified Skeleton"]
    IsLoading -->|"No"| BuildPreview["Merge Classes"]
    BuildPreview --> ApplyColor["Apply backgroundColor"]
    ApplyColor --> RenderPreview["Render Decorative Span"]
    RenderPlaceholder --> Finish["Return Visual Box"]
    RenderPreview --> Finish
```

## Error And Edge-Case Behavior

Color Swatch Ui contains no explicit error handling or fallback color logic:

- An invalid CSS color may result in no visible background color, depending on browser behavior.
- An empty string is passed through to `backgroundColor` in the resolved branch.
- `className` is optional and is merged with the base classes when supplied.
- Loading state takes precedence over the color value, so the color is not rendered while the loading scope is active.
- The component does not throw for an ordinary string input based on the implementation shown.

Validation, fallback colors, and error presentation belong to the parent or to a higher-level color-selection component.

## Testing Considerations

Tests for Color Swatch Ui should verify the observable contract:

1. A resolved swatch receives the shared sizing classes.
2. A resolved swatch receives the supplied `backgroundColor` value.
3. An optional `className` is present in the rendered output.
4. The resolved output is marked `aria-hidden`.
5. An active loading scope renders the skeleton instead of the color preview.
6. The loading output retains the shared sizing classes and `aria-hidden`.
7. Loading state does not cause the parent layout to lose the swatch dimensions.

The loading-scope provider or test harness should be configured through the owning loading-scope module rather than recreated in Color Swatch Ui tests.

## Runtime And Dependency Boundary

Color Swatch Ui is a UI component from the OpenFrame OSS Library artifact consumed by OpenFrame OSS Frontend. Its direct runtime path is local and synchronous:

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["openframe-frontend-core Package"]
    Package --> ColorSwatch["Color Swatch Ui"]
    ColorSwatch --> ClassUtil["cn Utility"]
    ColorSwatch --> LoadingHook["Loading Scope Hook"]
    ColorSwatch --> Skeleton["Unified Skeleton"]
```

It has no network calls, persistence, browser storage, NATS interaction, or API endpoint of its own. It participates in those systems only when composed inside a larger application component that supplies the color and loading context.

## Design Constraints

When extending Color Swatch Ui, preserve these constraints:

- Keep the component presentational and free of selection state.
- Keep loading and resolved output dimensions aligned.
- Preserve decorative accessibility semantics unless the component becomes responsible for conveying a label.
- Continue to merge caller classes through the shared class utility.
- Do not infer loading from the color string; loading is owned by the loading scope.
- Avoid adding a color parser or fallback policy without a clearly defined consumer requirement.
