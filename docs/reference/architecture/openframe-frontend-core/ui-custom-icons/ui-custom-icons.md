# Ui Custom Icons

The Ui Custom Icons module provides a small set of reusable, inline SVG React components for common interface states and actions. The module is part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the OpenFrame frontend application.

The implementation is intentionally lightweight: each icon accepts an optional CSS class name, renders a 24-by-24 outline glyph, and inherits its color from the surrounding text through `currentColor`.

## Module Scope

The source module exports five icon components:

- `CheckIcon` — a checkmark for successful or selected states.
- `XIcon` — a standalone close or remove glyph.
- `MinusIcon` — a horizontal minus glyph for collapsed, neutral, or indeterminate states.
- `CheckCircleIcon` — a circled checkmark for completed or validated states.
- `XCircleIcon` — a circled X for failed, invalid, or rejected states.

The supplied core-component inventory names `MinusIcon`, `XCircleIcon`, and `XIcon`; the source file also contains `CheckIcon` and `CheckCircleIcon`, which are part of the file’s exported implementation.

## Architecture Overview

Ui Custom Icons is a presentation-only leaf module. It does not fetch data, manage state, access browser APIs, or call application services. Consumers provide styling through `className`, while the SVG paths define the visual geometry.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Package["OpenFrame Frontend Core Package"]
    Package --> Module["Ui Custom Icons Module"]
    Module --> Check["CheckIcon"]
    Module --> Close["XIcon"]
    Module --> Minus["MinusIcon"]
    Module --> CheckCircle["CheckCircleIcon"]
    Module --> CloseCircle["XCircleIcon"]
    ConsumerStyles["Consumer CSS Class"] --> Module
```

### Ownership And Delivery

The module is implemented in the OpenFrame OSS Library rather than in this application repository. This repository consumes the frontend-core package through the pinned preview package reference recorded for the application: `@flamingo-stack/openframe-frontend-core@0.0.977`.

The verified source is available in [the OpenFrame OSS Library custom icons implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/custom-icons.tsx).

```mermaid
flowchart TD
    Source["OpenFrame OSS Library Source"] --> Build["Frontend Core Package Build"]
    Build --> Dependency["Pinned Frontend Core Dependency"]
    Dependency --> Runtime["OpenFrame Frontend Runtime"]
```

## Component Contract

Every icon has the same public prop shape:

```tsx
type IconProps = {
  className?: string;
};
```

`className` is optional. When supplied, it is assigned to the root SVG element, allowing consumers to control size, color, spacing, and other presentation concerns with the application’s styling system. When omitted, the SVG still renders with its intrinsic view box and inherited stroke color.

The shared SVG presentation contract is:

| Property | Value | Purpose |
| --- | --- | --- |
| View box | `0 0 24 24` | Provides a consistent coordinate system and sizing baseline. |
| Fill | `none` | Keeps each icon in an outline style. |
| Stroke | `currentColor` | Inherits the CSS text color from the consumer. |
| Stroke width | `2` | Establishes consistent line weight. |
| Stroke line cap | `round` | Softens the ends of open strokes. |
| Stroke line join | `round` | Softens corners where paths meet. |

## Icon Components

### Check Icon

`CheckIcon` renders a two-segment checkmark using a path from the lower-left area toward the upper-right area. It is appropriate for successful completion, selected options, or affirmative status indicators.

### X Icon

`XIcon` renders two diagonal paths that cross at the center. It is appropriate for close buttons, dismiss actions, clearing a value, or removing an item when a circular status treatment is not needed.

### Minus Icon

`MinusIcon` renders a centered horizontal line. It is useful for neutral states, indeterminate checkboxes, collapsed controls, or compact remove and decrement affordances.

### Check Circle Icon

`CheckCircleIcon` combines a circular outline with a checkmark. It communicates a stronger completion or validation state than the unframed checkmark.

### X Circle Icon

`XCircleIcon` combines a circular outline with a diagonal X. It communicates failure, invalidation, rejection, or an error state while preserving the same visual sizing and stroke treatment as the other icons.

```mermaid
flowchart TD
    State["Interface State"] --> Positive["Positive State"]
    State --> Negative["Negative State"]
    State --> Neutral["Neutral State"]
    Positive --> PlainCheck["CheckIcon"]
    Positive --> FramedCheck["CheckCircleIcon"]
    Negative --> PlainClose["XIcon"]
    Negative --> FramedClose["XCircleIcon"]
    Neutral --> PlainMinus["MinusIcon"]
```

## Rendering Flow

The icons are stateless functional components. Rendering consists of selecting a component, passing an optional class name, and allowing React to emit the SVG element and its fixed path data.

```mermaid
sequenceDiagram
    participant Consumer as Consumer Component
    participant Icon as Ui Custom Icons Component
    participant Browser as Browser Renderer
    Consumer->>Icon: Render icon with optional className
    Icon->>Icon: Apply shared SVG attributes
    Icon->>Icon: Emit component-specific path geometry
    Icon-->>Browser: Return SVG element
    Browser-->>Consumer: Display inherited-color icon
```

## Usage Pattern

Import the required icon from the frontend-core package and style it at the call site. The module does not prescribe a fixed pixel size or semantic color, so the surrounding control remains responsible for accessibility and visual context.

```tsx
import {
  CheckCircleIcon,
  XIcon,
} from '@flamingo-stack/openframe-frontend-core';

export function StatusActions() {
  return (
    <div className="flex items-center gap-2">
      <CheckCircleIcon className="h-4 w-4 text-emerald-600" />
      <button type="button" aria-label="Close">
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
```

The exact import surface should follow the package’s public exports used by the consuming application. The source file itself defines the components listed in this document.

## Styling And Accessibility Considerations

- Use `className` to set dimensions such as height and width; the SVG view box scales without changing the path geometry.
- Use CSS text color or a utility class to control the stroke color because the icons use `currentColor`.
- Pair action-only icons with an accessible name, such as a visible label, an `aria-label`, or an accessible tooltip supplied by the parent control.
- Do not rely on the icon alone to communicate state when color or shape may be insufficient; provide text or an accessible state description where appropriate.
- Preserve the rounded stroke settings when extending the module unless a new icon intentionally belongs to a different visual family.
- Keep the SVG free of embedded event handlers and application logic. Interaction belongs to the consuming button, link, or control.

## Runtime Characteristics

| Concern | Behavior |
| --- | --- |
| State | None. Components are pure render functions. |
| Data dependencies | None. No props are read other than `className`. |
| Network activity | None. |
| Side effects | None. |
| Browser integration | The file is marked with `'use client'`, making it safe to import into client-rendered component trees. |
| Styling | Delegated to the consumer through `className` and inherited `currentColor`. |
| Geometry | Fixed SVG path data in a 24-by-24 view box. |

## Extension Guidelines

When adding another icon to Ui Custom Icons:

1. Keep the component API compatible with the existing optional `className` prop.
2. Use the shared SVG attributes unless the new visual family requires a documented exception.
3. Prefer concise, static SVG path data over runtime calculations.
4. Choose geometry that remains legible at the small sizes used by buttons, badges, and status indicators.
5. Add the icon to the public package export surface if consumers must import it from the package root.
6. Add an accessible name at the consuming control rather than embedding interaction behavior in the icon component.

## Summary

Ui Custom Icons is a deliberately narrow visual foundation for common OpenFrame interface states. Its five stateless SVG components share a consistent outline treatment, inherit consumer color, and expose only an optional CSS class. Because the module has no data or behavioral dependencies, it can be reused safely across client-side controls while leaving semantics, interaction, and accessibility context to its consumers.
