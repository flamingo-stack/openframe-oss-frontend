# Layout Steps

The Layout Steps module is the shared source of truth for responsive layout thresholds in OpenFrame's frontend core. It defines viewport breakpoints, their content-area counterparts, and the media query used to enable mouse- or trackpad-based drag-and-drop behavior.

The module is intentionally small and dependency-free. It is consumed by Tailwind configuration and runtime UI utilities, allowing CSS variants and JavaScript hooks to make the same responsive decisions.

Source: [layout-steps.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/layout-steps.ts)

## Purpose and Scope

Layout Steps centralizes two related kinds of responsive policy:

- **Viewport steps** describe the full browser-window width at which a layout changes behavior.
- **Content steps** describe the usable content width after accounting for navigation or other persistent chrome.
- **Drag-and-drop media requirements** restrict reorder-by-drag interactions to sufficiently large, fine-pointer, hover-capable devices.

The module does not render UI, manage state, or perform browser detection itself. It exports immutable configuration values that other layers interpret through Tailwind variants and hooks.

## Module Contents

| Export | Type | Role |
| --- | --- | --- |
| `LAYOUT_STEPS` | Readonly object | Maps named responsive steps to viewport and content widths in pixels. |
| `DRAG_AND_DROP_MEDIA` | String | Defines the media query for enabling drag-and-drop list reordering. |

The `as const` assertion preserves literal keys and values for consumers that use the configuration as a type-safe contract.

## Architecture Overview

```mermaid
flowchart TD
    LayoutSteps["Layout Steps Module"] --> LayoutStepsConst["LAYOUT_STEPS"]
    LayoutSteps --> DragMedia["DRAG_AND_DROP_MEDIA"]
    LayoutStepsConst --> TailwindConfig["Tailwind Configuration"]
    LayoutStepsConst --> RuntimeHooks["Responsive Runtime Hooks"]
    DragMedia --> DragHook["useDragAndDropEnabled"]
    DragMedia --> DragVariants["can-drag and no-drag Variants"]
    TailwindConfig --> ResponsiveStyles["Responsive Styles"]
    RuntimeHooks --> ResponsiveBehavior["Responsive UI Behavior"]
    DragHook --> ReorderableLists["Reorderable Lists"]
    DragVariants --> ReorderableLists
```

The same breakpoint definitions are available to build-time styling and runtime behavior. This avoids a CSS/JavaScript mismatch in which a component appears responsive at one width but a hook applies behavior at another.

## Breakpoint Contract

`LAYOUT_STEPS` contains five named steps:

| Step | Viewport Width | Content Width | Typical Interpretation |
| --- | ---: | ---: | --- |
| `sm` | 640 px | 640 px | Small responsive layout. |
| `md` | 800 px | 720 px | Tablet-oriented layout and the minimum viewport step for drag-and-drop. |
| `lg` | 1,280 px | 1,024 px | Large desktop layout. |
| `xl` | 1,440 px | 1,216 px | Wide desktop layout. |
| `2xl` | 1,536 px | 1,312 px | Extra-wide desktop layout. |

The `viewport` value represents the browser window. The `content` value represents the content-area counterpart, where persistent navigation has reduced the available width. For example, the `md` viewport step is 800 pixels while its content step is 720 pixels.

## Why Viewport and Content Steps Differ

A full-window media query and a content-area media query answer different questions:

- A viewport query asks whether the browser window is wide enough for a layout mode.
- A content query asks whether the main application area is wide enough for that mode after navigation has been applied.

Keeping both values together makes the relationship explicit and prevents independently maintained breakpoint tables from drifting apart. Consumers can select the appropriate value for the surface they are measuring while retaining a shared step name such as `md` or `lg`.

## Drag-and-Drop Policy

`DRAG_AND_DROP_MEDIA` is built from the `md` viewport value and requires all of the following conditions:

1. The primary pointer is fine-grained, such as a mouse or trackpad: `(pointer: fine)`.
2. The device reports hover support: `(hover: hover)`.
3. The viewport is at least the `md` threshold: `(min-width: 800px)`.

This policy avoids exposing drag-based list reordering on touch-first devices and on narrow screens where drag interactions are less suitable. The value is assembled from `LAYOUT_STEPS.md.viewport`, so changing the `md` viewport threshold updates the drag policy automatically.

## Drag-and-Drop Decision Flow

```mermaid
flowchart TD
    DragRequest["List Reordering Interaction"] --> FinePointer{{"Fine Pointer?"}}
    FinePointer -->|"No"| DisableDrag["Disable Drag Reordering"]
    FinePointer -->|"Yes"| HoverSupport{{"Hover Supported?"}}
    HoverSupport -->|"No"| DisableDrag
    HoverSupport -->|"Yes"| ViewportCheck{{"Viewport at Least md?"}}
    ViewportCheck -->|"No"| DisableDrag
    ViewportCheck -->|"Yes"| EnableDrag["Enable Drag Reordering"]
```

The module only supplies the media-query policy. The hook or variant implementation remains responsible for evaluating that policy and applying the resulting behavior or styles.

## Data Flow

```mermaid
sequenceDiagram
    participant Layout as Layout Steps
    participant Build as Tailwind Configuration
    participant Hook as Runtime Hook
    participant UI as Responsive UI
    Layout->>Build: Provide viewport and content thresholds
    Layout->>Hook: Provide drag media policy
    Build->>UI: Generate responsive style variants
    Hook->>UI: Report drag capability
    UI->>UI: Apply layout and interaction behavior
```

The data flow is deliberately one-directional: the module publishes constants, while consumers decide how to interpret them. No value is fetched, mutated, or derived from application state at runtime beyond the media-query string construction performed during module evaluation.

## Implementation Details

The module is designed to be safe for Tailwind configuration imports:

- It contains no imports.
- It relies only on primitive object and string literals.
- It exports plain constants suitable for build-time configuration.
- It uses pixel values directly, avoiding unit conversion at the configuration boundary.
- It uses `as const` to preserve readonly literal types.

The implementation can be represented conceptually as follows:

```typescript
export const LAYOUT_STEPS = {
  sm: { viewport: 640, content: 640 },
  md: { viewport: 800, content: 720 },
  lg: { viewport: 1280, content: 1024 },
  xl: { viewport: 1440, content: 1216 },
  '2xl': { viewport: 1536, content: 1312 },
} as const;

export const DRAG_AND_DROP_MEDIA =
  `(pointer: fine) and (hover: hover) and (min-width: ${LAYOUT_STEPS.md.viewport}px)`;
```

The source comment identifies `viewport` as the window step and `content` as its content-area counterpart. It also documents the consumers of the drag policy: `useDragAndDropEnabled` and the `can-drag:` and `no-drag:` variants.

## Integration Points

### Tailwind Configuration

Tailwind configuration imports `LAYOUT_STEPS` to derive responsive styling thresholds. Because the module has no imports or aliases, it can be loaded from configuration code without pulling in application runtime dependencies.

The configuration layer should use the `viewport` values for window-oriented variants and the `content` values for content-area variants. The exact variant names are defined by the consuming configuration rather than by this module.

### Runtime Responsive Hooks

Runtime hooks can use the same values to align JavaScript decisions with CSS breakpoints. The documented drag consumer, `useDragAndDropEnabled`, evaluates `DRAG_AND_DROP_MEDIA` to determine whether list reordering should be available.

### Drag Variants

The `can-drag:` and `no-drag:` variants use the same drag media policy for style-level behavior. This lets an interface change cursor, affordance, or interaction styling consistently with the hook that controls drag capability.

## Change Management Guidance

When changing a step, update the corresponding viewport and content values together unless there is a documented reason for them to diverge. Review the following effects before merging a change:

- Tailwind-generated breakpoint behavior.
- Content-area layouts that account for navigation.
- Runtime hooks that compare against the named step.
- Drag-and-drop availability at the `md` threshold.
- Components that rely on `can-drag:` or `no-drag:` styling.

Prefer changing the named values in this module instead of duplicating pixel literals in consuming code. The module's value comes from keeping the responsive contract centralized.

## Invariants

The following invariants describe the intended contract:

- Every step has both a `viewport` and a `content` width.
- Widths are expressed in pixels as numeric values.
- The `md` viewport threshold is the source for the drag-and-drop minimum width.
- The module remains free of imports and aliases.
- Consumers treat the exported configuration as readonly.
- CSS and runtime consumers should use the same named step definitions rather than maintain parallel breakpoint values.

## Testing and Verification Considerations

Changes to Layout Steps should be verified at both the CSS and runtime boundaries:

1. Confirm that generated responsive styles use the intended viewport or content threshold.
2. Confirm that content-area behavior accounts for navigation correctly.
3. Test drag-and-drop on a fine pointer with hover support at widths below and above `md`.
4. Test touch-first devices to ensure drag reordering remains disabled when the media query does not match.
5. Check the boundary at exactly 800 pixels and immediately below it.
6. Confirm that the `can-drag:` and `no-drag:` variants agree with `useDragAndDropEnabled`.

## Summary

Layout Steps is the responsive layout contract for OpenFrame's frontend core. `LAYOUT_STEPS` centralizes viewport and content-area thresholds, while `DRAG_AND_DROP_MEDIA` applies a device-capability and viewport policy to list reordering. Its dependency-free design makes the values usable by both Tailwind configuration and runtime consumers without duplicating responsive rules.
