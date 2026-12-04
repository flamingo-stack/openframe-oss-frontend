# Ui Device Wallpaper

The Ui Device Wallpaper module defines the shared visual treatment for drawn device screens. It provides one exported CSS class constant, `DEVICE_WALLPAPER_CLASS`, that applies a diagonal gradient across the OpenFrame design-system brand colors. The class is intended to keep device illustrations visually consistent wherever a device screen is rendered, including remote-desktop and phone lock-screen presentations.

The implementation is deliberately presentation-only. It does not manage device state, image assets, interaction, network requests, or runtime configuration.

## Module Overview

| Item | Details |
| --- | --- |
| Module | Ui Device Wallpaper |
| Source file | `openframe-frontend-core/src/components/ui/device-wallpaper.ts` |
| Export | `DEVICE_WALLPAPER_CLASS` |
| Export type | String constant |
| Runtime behavior | Supplies a reusable CSS class name |
| Data ownership | None |
| Upstream artifact | `@flamingo-stack/openframe-frontend-core` |

The implementation is maintained in the OpenFrame OSS Library and consumed by applications in this repository through the frontend-core artifact. The verified source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/device-wallpaper.ts).

## Architecture Overview

Ui Device Wallpaper is a leaf-level styling module. A consuming UI component imports the constant, places the resulting class on the element representing a device screen, and relies on the design-system utility classes to render the gradient.

```mermaid
flowchart LR
    App["Consuming Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Export["DEVICE_WALLPAPER_CLASS"]
    Export --> Screen["Drawn Device Screen"]
    Screen --> Styles["ODS Gradient Utility Classes"]
```

The module does not introduce a new component boundary. Its only boundary is the exported constant, which allows consumers to share the same class string without duplicating the gradient definition.

## Core Component

### `DEVICE_WALLPAPER_CLASS`

`DEVICE_WALLPAPER_CLASS` is a public string constant with the following class sequence:

- `bg-gradient-to-br` selects a background gradient flowing toward the bottom-right.
- `from-ods-flamingo-cyan-secondary` supplies the starting brand color.
- `via-ods-bg-surface` adds the design-system surface color as the middle stop.
- `to-ods-flamingo-pink-secondary` supplies the ending brand color.

Conceptually, the exported value is equivalent to:

```typescript
const DEVICE_WALLPAPER_CLASS =
  'bg-gradient-to-br from-ods-flamingo-cyan-secondary via-ods-bg-surface to-ods-flamingo-pink-secondary';
```

The constant does not calculate colors or inspect the device. It simply centralizes the class list so all supported device illustrations can use the same visual recipe.

## Rendering Flow

A consumer applies the class during normal UI rendering. Since the export is a static string, there is no asynchronous work or state transition inside this module.

```mermaid
sequenceDiagram
    participant Consumer as Consuming UI
    participant Core as Frontend Core
    participant Screen as Device Screen Element
    participant CSS as Design System CSS
    Consumer->>Core: Import DEVICE_WALLPAPER_CLASS
    Core-->>Consumer: Return shared class string
    Consumer->>Screen: Apply class to screen surface
    Screen->>CSS: Resolve gradient utility classes
    CSS-->>Screen: Paint cyan-to-surface-to-pink gradient
```

## Visual Composition

The gradient uses three semantic color tokens rather than hard-coded color values. This keeps the wallpaper aligned with the design system and allows the underlying token definitions to control the final rendered colors.

```mermaid
flowchart LR
    Start["Top-left start"] --> Cyan["Flamingo cyan secondary"]
    Cyan --> Surface["Background surface midpoint"]
    Surface --> Pink["Flamingo pink secondary"]
    Pink --> EndPoint["Bottom-right end"]
```

The result is a shared lighting treatment rather than a device-specific image. Device frames, controls, and foreground content remain the responsibility of their consuming modules.

## Dependencies And Integration

### Design-System Utilities

The class string depends on four utility classes supplied by the OpenFrame design system:

| Utility | Role |
| --- | --- |
| `bg-gradient-to-br` | Defines the gradient direction and background behavior |
| `from-ods-flamingo-cyan-secondary` | Defines the first color stop |
| `via-ods-bg-surface` | Defines the intermediate color stop |
| `to-ods-flamingo-pink-secondary` | Defines the final color stop |

These are class-name dependencies, not TypeScript imports. The module assumes the consuming application includes the CSS configuration that defines the `ods` color tokens and gradient utilities.

### Device Presentation Surfaces

The source comment identifies two presentation contexts for the shared wallpaper:

- A remote desktop shown inside a drawn device screen.
- A phone lock screen shown inside a device illustration.

The module supplies only the wallpaper layer. Device frames, status bars, controls, interaction behavior, and any media displayed over the wallpaper belong to the consuming presentation surface.

## Usage Pattern

A consuming component should import the constant from the frontend-core package and apply it to the element that represents the device screen surface.

```typescript
import { DEVICE_WALLPAPER_CLASS } from '@flamingo-stack/openframe-frontend-core';

const screenClassName = DEVICE_WALLPAPER_CLASS;
```

When additional classes are required, consumers should preserve the shared wallpaper classes and add layout or positioning classes alongside them. The wallpaper constant should not be copied and edited locally, because duplication can cause device illustrations to drift apart visually.

## Runtime And Data Flow Boundaries

Ui Device Wallpaper has no data flow beyond class-name resolution:

```mermaid
flowchart TD
    Input["Imported Constant"] --> ClassName["Static Class String"]
    ClassName --> Element["Device Screen Element"]
    Element --> Browser["Browser CSS Cascade"]
    Browser --> Output["Rendered Gradient"]
```

There are no API calls, persistence operations, event handlers, subscriptions, or error states owned by this module. If the gradient is not visible, investigation should focus on the consuming element, generated CSS, design-system token availability, class-name composition, and CSS precedence.

## Accessibility And Responsive Behavior

The module does not expose semantic markup or interactive behavior, so it does not independently add accessibility semantics. Consumers should ensure that the device illustration has appropriate surrounding labels or accessible descriptions when it conveys meaningful information.

The class does not contain breakpoint-specific behavior. Its visual output scales with the dimensions of the element to which it is applied. Responsive sizing, clipping, contrast against foreground content, and reduced-motion behavior are controlled by the consuming device presentation.

## Testing Considerations

Because the module exports a static value, focused verification should confirm:

1. The export remains available from the expected frontend-core entry point.
2. The class string contains the intended gradient direction.
3. All three semantic color stops remain present and ordered from cyan to surface to pink.
4. A consuming screen element receives the class without being overwritten by unrelated class composition.
5. The consuming application includes the CSS utilities represented by the class names.

Visual regression coverage is appropriate for the device surfaces that use the wallpaper. Such tests should verify the rendered result in context rather than treating the wallpaper module as a stateful unit.

## Maintenance Guidance

- Keep the exported constant stable when changing only implementation details around consuming device surfaces.
- Use semantic ODS color tokens instead of hard-coded hexadecimal values.
- Preserve the order of the gradient stops unless the product-wide visual direction intentionally changes.
- Coordinate any token or utility-class changes with the design-system owners and the consumers that render device illustrations.
- Update this documentation if the export becomes a component, accepts options, or gains runtime behavior.

## Limitations

The provided module contains one constant and no direct consumer definitions. Consequently, this documentation describes the verified styling contract and the integration boundary without assigning the export to a particular application route or screen component. Consumer-specific behavior should be documented with the component that owns that device presentation.
