# Ui Skeleton Surface

The Ui Skeleton Surface module defines the shared CSS-class contract for loading skeletons and live activity indicators in OpenFrame. It is a small, framework-neutral module from the `@flamingo-stack/openframe-frontend-core` library, allowing server and client components to consume the same class strings without requiring a client directive.

The module centralizes pulse behavior so loading surfaces share one visual rhythm, respect reduced-motion preferences, and do not create nested or multiplied opacity animations.

## Module Scope

The module is implemented by one source file in the OpenFrame frontend core library:

- [skeleton-surface.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/skeleton-surface.ts)

The source defines three exported constants:

- `SKELETON_SURFACE_MARKER`: the semantic marker applied to skeleton surfaces.
- `SKELETON_SURFACE_CLASS`: the complete class string for a pulsing loading surface.
- `LIVE_PULSE_CLASS`: the class string for a non-loading live activity indicator.

The module tree identifies `SKELETON_SURFACE_CLASS` as the core component. The two additional exports are part of the same file-level contract and are relevant when describing how the module coordinates skeleton and live-indicator behavior.

## Architectural Role

Ui Skeleton Surface is a presentation primitive rather than a data, state, or network module. It does not fetch data, manage loading state, render markup, or subscribe to events. Instead, higher-level loading components apply its class strings to the visual surfaces they render.

The library source specifically calls out unified skeleton presets and `TextHold` bars as consumers of the skeleton surface contract. Those consumers are responsible for deciding when a surface is visible; Ui Skeleton Surface determines how that surface pulses.

```mermaid
flowchart LR
    App["OpenFrame App"] --> Core["OpenFrame Frontend Core"]
    Core --> Surface["Ui Skeleton Surface"]
    Surface --> Skeleton["Loading Skeleton Surfaces"]
    Surface --> Live["Live Activity Indicators"]
    Skeleton --> Browser["Browser Rendering"]
    Live --> Browser
```

## Exported Constants

### `SKELETON_SURFACE_MARKER`

`SKELETON_SURFACE_MARKER` is the literal string `ods-skeleton`. It serves two purposes:

1. It identifies an element as a skeleton surface.
2. It provides the selector target used to suppress descendant pulses.

The marker is intentionally separate from the animation class. A consumer can use the marker to identify skeleton surfaces while the complete class string supplies the visual behavior.

### `SKELETON_SURFACE_CLASS`

`SKELETON_SURFACE_CLASS` contains the following classes:

| Class | Purpose |
| --- | --- |
| `ods-skeleton` | Marks the element as a skeleton surface. |
| `animate-pulse` | Applies the standard pulse animation. |
| `motion-reduce:animate-none` | Disables the animation for users who request reduced motion. |
| `bg-ods-skeleton` | Applies the design-system skeleton background surface. |
| `[&_.ods-skeleton]:animate-none` | Stops descendant skeleton surfaces from starting an additional pulse. |

The class is deliberately a single literal. The source comment states that this keeps every class visible to Tailwind scanning in the built bundle.

### `LIVE_PULSE_CLASS`

`LIVE_PULSE_CLASS` contains the shared pulse and reduced-motion classes:

- `animate-pulse`
- `motion-reduce:animate-none`

It is intended for live indicators such as working dots, connection lights, and busy marks. Unlike `SKELETON_SURFACE_CLASS`, it does not add the skeleton marker or skeleton background and does not suppress descendant skeleton animation.

## Pulse Coordination

A skeleton surface can contain smaller skeleton surfaces. Without coordination, each nested element could run its own opacity animation, producing a faster and harsher visual effect. The descendant selector in `SKELETON_SURFACE_CLASS` disables animation on nested elements so the outer surface supplies the single pulse.

```mermaid
flowchart TD
    Parent["Parent Skeleton Surface"] --> ParentPulse["One Pulse"]
    Parent --> Child["Nested Skeleton Surface"]
    Child --> ChildRule["Descendant Animation Disabled"]
    ParentPulse --> Unified["Unified Visual Rhythm"]
    ChildRule --> Unified
```

This behavior gives the module a compositional invariant:

> A nested skeleton surface participates in its parent surface instead of adding a second pulse.

The invariant matters for compound loading layouts, including cards, rows, text placeholders, and other shapes assembled from multiple skeleton pieces.

## Reduced-Motion Behavior

Both pulse contracts include the `motion-reduce:animate-none` variant. When the user agent reports a reduced-motion preference, the browser removes the pulse animation while preserving the underlying surface or indicator styling.

```mermaid
flowchart TD
    Render["Render Pulse Class"] --> Preference{{"Reduced Motion?"}}
    Preference -->|"No"| Animate["Run Standard Pulse"]
    Preference -->|"Yes"| Static["Disable Animation"]
    Animate --> SurfaceState["Preserve Surface or Indicator"]
    Static --> SurfaceState
```

This allows loading feedback to remain present without forcing motion on users who have opted out of animation.

## Consumer Interaction

Ui Skeleton Surface is consumed by presentation components rather than called as a function. A consumer imports a class constant and supplies it to the class-name mechanism used by that component.

```typescript
import { SKELETON_SURFACE_CLASS } from '@flamingo-stack/openframe-frontend-core'

const loadingSurfaceClass = SKELETON_SURFACE_CLASS
```

A live indicator uses the narrower contract:

```typescript
import { LIVE_PULSE_CLASS } from '@flamingo-stack/openframe-frontend-core'

const workingIndicatorClass = LIVE_PULSE_CLASS
```

The exact rendering mechanism is owned by the consuming component. Ui Skeleton Surface does not prescribe whether the class is applied to a `div`, a text placeholder, a status dot, or another visual element.

## Rendering and Data Flow

Because the module exports static strings, its runtime flow is intentionally simple:

1. A consuming component imports a constant from the frontend core library.
2. The component applies the constant to a rendered visual surface.
3. Tailwind-generated CSS resolves the utility classes.
4. The browser applies the pulse, background, nesting, and reduced-motion rules.

```mermaid
sequenceDiagram
    participant Consumer as Consumer Component
    participant Module as Ui Skeleton Surface
    participant CSS as Generated CSS
    participant Browser as Browser
    Consumer->>Module: Import class constant
    Module-->>Consumer: Return static class string
    Consumer->>Browser: Render element with class string
    Browser->>CSS: Resolve utility classes
    CSS-->>Browser: Apply surface and motion rules
    Browser-->>Consumer: Display loading or live state
```

No API request, application store, timer, or asynchronous state transition is owned by this module. Loading and live-state transitions occur in the consumers.

## Relationship to Loading Components

The module provides the visual foundation for loading components that assemble predefined shapes. The source documentation explicitly identifies the skeleton surface as the pulse-bearing surface used by `UnifiedSkeleton` and its presets, as well as by `TextHold` bars.

The separation of responsibilities is:

| Responsibility | Owner |
| --- | --- |
| Decide whether content is loading | Feature or page component |
| Choose the skeleton shape and dimensions | Skeleton preset or consuming component |
| Apply the shared pulse and background contract | Ui Skeleton Surface |
| Suppress nested skeleton animation | `SKELETON_SURFACE_CLASS` descendant selector |
| Respect reduced-motion preference | Tailwind motion variant in the class string |
| Render the resulting DOM and CSS | Browser and application renderer |

This design avoids duplicating animation class literals throughout the library. The source comment notes that a test enforces the intended centralization of `animate-pulse` declarations.

## Dependency Boundary

The application consumes Ui Skeleton Surface through the published `@flamingo-stack/openframe-frontend-core` artifact. In this repository, that dependency is pinned to the package preview version `0.0.977`.

The module itself has no application-level dependencies. Its effective runtime dependencies are:

- Tailwind utility generation for the referenced class names.
- The design-system `bg-ods-skeleton` token or class definition.
- Browser support for CSS animation and the reduced-motion media preference.

```mermaid
flowchart TD
    Package["Frontend Core Package"] --> Constants["Ui Skeleton Surface Constants"]
    Constants --> Tailwind["Tailwind Class Scan"]
    Tailwind --> CSS["Generated CSS"]
    CSS --> Token["ODS Skeleton Background"]
    CSS --> Motion["Pulse and Reduced Motion Rules"]
    Token --> UI["Rendered UI"]
    Motion --> UI
```

## Usage Guidelines

### Use the Skeleton Contract for Loading Surfaces

Use `SKELETON_SURFACE_CLASS` for elements that represent content which has not loaded yet. The class supplies both the marker and the background surface, so consumers should not recreate those pieces independently.

### Use the Live Contract for Activity Indicators

Use `LIVE_PULSE_CLASS` for an active or working state that is not a placeholder for content. Examples include a connecting light, busy mark, or working status dot.

### Preserve Nested-Surface Semantics

When composing loading shapes, retain the `ods-skeleton` marker on nested surfaces. The parent selector depends on that marker to disable descendant animation and maintain a single pulse.

### Keep Class Literals Centralized

Do not add new `animate-pulse` literals to individual components without first checking whether the component should use one of the shared exports. Centralization keeps timing consistent and preserves the library's animation contract.

### Preserve Reduced-Motion Support

Do not replace the shared class strings with equivalent-looking classes that omit `motion-reduce:animate-none`. Reduced-motion behavior is part of the module's accessibility contract.

## Failure Modes and Diagnostics

| Symptom | Likely Cause | Diagnostic Direction |
| --- | --- | --- |
| A loading surface has no background | `SKELETON_SURFACE_CLASS` was not applied, or the ODS skeleton background utility is unavailable | Inspect the rendered class list and generated CSS. |
| Nested placeholders pulse independently | The parent is missing the descendant suppression rule, or nested elements do not carry `ods-skeleton` | Confirm that the shared skeleton class is used at the parent and that nested surfaces retain the marker. |
| Motion continues for reduced-motion users | A consumer used only `animate-pulse` or a custom class | Confirm that `motion-reduce:animate-none` is present. |
| Tailwind does not emit a referenced utility | A class was dynamically assembled instead of kept as a literal | Use the exported literal constants and verify the build scanner sees the source. |
| A live indicator receives an unintended skeleton background | The consumer used `SKELETON_SURFACE_CLASS` for a live status marker | Use `LIVE_PULSE_CLASS` when the element is not a loading placeholder. |

## Maintenance Considerations

Changes to this module affect every consumer that uses the shared constants. Before changing a class string, verify the following:

1. The change preserves the distinction between loading surfaces and live indicators.
2. Nested skeleton surfaces still produce one pulse rather than multiple pulses.
3. Reduced-motion users still receive a non-animated presentation.
4. The class string remains statically discoverable by the Tailwind build.
5. The design-system skeleton background token remains compatible with the generated class.
6. Existing loading components retain their expected dimensions and visual hierarchy.

Because the module is a plain TypeScript module with no client directive, it can remain usable from server-rendered code. Adding browser-only state or side effects would change that architectural property and would be outside the current module's purpose.

## Summary

Ui Skeleton Surface is the shared styling contract for loading and live pulse feedback in OpenFrame frontend surfaces. Its central responsibilities are small but cross-cutting:

- identify skeleton surfaces with `ods-skeleton`;
- provide the standard skeleton background and pulse;
- suppress nested skeleton animations;
- disable motion when reduced motion is requested; and
- provide a matching pulse class for non-loading live indicators.

The module contains no business logic or asynchronous behavior. It gives higher-level components a stable, centralized visual primitive so loading states remain consistent across the application.