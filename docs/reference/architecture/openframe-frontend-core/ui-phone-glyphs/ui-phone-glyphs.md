# Ui Phone Glyphs

## Overview

The Ui Phone Glyphs module provides the small, design-specific SVG drawings used inside the illustrated phone lock screen. It is part of the shared `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application through the library artifact.

The module deliberately contains three focused glyph components rather than general-purpose icons:

- `LockCameraGlyph` draws the camera shortcut inside the lock-screen action button.
- `LockFlashlightGlyph` draws the flashlight shortcut inside the lock-screen action button.
- `StatusBarGlyphs` draws the right side of the status bar as one combined signal, Wi-Fi, and battery graphic.

These components are presentation-only. They do not manage state, handle interaction, select icons dynamically, or communicate with an API.

## Position In the Frontend

The module belongs to the shared UI layer of `openframe-frontend-core`, alongside the phone frame that provides the surrounding illustrated device. The glyphs are intentionally kept separate from the broader icon set because their geometry is specific to the phone illustration.

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] --> Core["openframe-frontend-core"]
    Core --> Phone["Phone Frame"]
    Phone --> Camera["Lock Camera Glyph"]
    Phone --> Flashlight["Lock Flashlight Glyph"]
    Phone --> Status["Status Bar Glyphs"]
```

The source files are maintained in the `flamingo-stack/openframe-oss-lib` repository and are consumed here through the pinned frontend-core package dependency. The current dependency is published from the OpenFrame OSS Library preview package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Architecture Overview

Ui Phone Glyphs is a leaf-level visual module. Each component owns one static SVG drawing and receives only an optional CSS class. The parent phone composition supplies placement, size, and inherited text color.

```mermaid
flowchart LR
    Parent["Phone Frame Composition"] --> Props["className Prop"]
    Props --> Camera["LockCameraGlyph"]
    Props --> Flashlight["LockFlashlightGlyph"]
    Props --> Status["StatusBarGlyphs"]
    Camera --> CameraSvg["34px Camera SVG"]
    Flashlight --> FlashlightSvg["34px Flashlight SVG"]
    Status --> StatusSvg["54px Status Bar SVG"]
```

### Component Boundaries

| Component | Visual role | SVG view box | Color behavior | Interaction |
| --- | --- | --- | --- | --- |
| `LockCameraGlyph` | Camera shortcut glyph | `0 0 34.0257 34.0257` | Uses `currentColor` | None |
| `LockFlashlightGlyph` | Flashlight shortcut glyph | `0 0 34.0257 34.0257` | Uses `currentColor` | None |
| `StatusBarGlyphs` | Signal, Wi-Fi, and battery status group | `0 0 54.441 9.78982` | Uses `currentColor`, with opacity on battery outline and terminal | None |

## Component Details

### Lock Camera Glyph

`LockCameraGlyph` is the camera shortcut drawing for the illustrated phone's lock screen. Its geometry includes a camera body, lens, and small detail representing the camera control surface.

The component renders an SVG with a square 34-pixel coordinate space. The SVG is marked `aria-hidden="true"` because it is decorative and does not expose an independent semantic action. The path is filled with `currentColor`, allowing the surrounding phone composition to determine the visible color through CSS.

```typescript
LockCameraGlyph({ className?: string }): JSX.Element
```

Source: [Lock Camera Glyph](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/lock-camera-glyph.tsx)

### Lock Flashlight Glyph

`LockFlashlightGlyph` is the flashlight shortcut drawing for the illustrated phone's lock screen. The path describes the flashlight housing and its central light detail within the same 34-pixel coordinate space as the camera shortcut.

Like the camera glyph, it accepts an optional class, renders a decorative SVG, and uses `currentColor` rather than introducing a fixed color token. This keeps the shortcut visually coupled to the text color of the phone frame while leaving layout and button styling to the parent.

```typescript
LockFlashlightGlyph({ className?: string }): JSX.Element
```

Source: [Lock Flashlight Glyph](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/lock-flashlight-glyph.tsx)

### Status Bar Glyphs

`StatusBarGlyphs` combines three status indicators into a single horizontal SVG:

1. Four ascending bars for cellular signal strength.
2. Three curved marks and a center element for Wi-Fi.
3. A battery outline, terminal, and filled interior.

The view box is approximately 54 by 10 units, matching the compact horizontal status-bar placement in the phone illustration. The battery outline and terminal use reduced opacity to preserve the visual hierarchy of the design, while the inner battery fill uses the inherited current color.

```typescript
StatusBarGlyphs({ className?: string }): JSX.Element
```

Source: [Status Bar Glyphs](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/status-bar-glyphs.tsx)

## Rendering And Styling

All three components follow the same rendering contract:

- The optional `className` is forwarded to the root SVG element.
- The SVG uses `fill="none"` at the root and defines its visible geometry through path-level fill or stroke values.
- The glyphs use `currentColor`, so the parent controls color without changing component code.
- The components do not set width, height, margin, positioning, or responsive behavior.
- The camera and flashlight glyphs share a coordinate system sized for their 34-pixel circular lock-screen buttons.
- The status-bar graphic uses a separate, wider coordinate system suited to a single horizontal status group.

A consuming composition should therefore treat these components as drawing primitives. It should provide the layout box and a text color through the parent or the supplied class rather than modifying the SVG paths.

## Accessibility Behavior

Each root SVG is explicitly marked `aria-hidden="true"`. This is appropriate when the glyph is placed inside a separately labeled decorative phone illustration or an already-labeled control. The glyph itself does not provide an accessible name and should not be used as the sole accessible label for an interactive button.

If a product surface turns either lock-screen shortcut into a real control, the accessible name and interaction semantics belong on the surrounding button or control. The glyph should remain decorative and hidden from the accessibility tree.

## Data And State Flow

Ui Phone Glyphs has no data flow beyond presentation props. There are no hooks, stores, effects, event handlers, network requests, or external configuration values.

```mermaid
sequenceDiagram
    participant Parent as "Phone Frame"
    participant Glyph as "Glyph Component"
    participant Browser as "Browser SVG Renderer"

    Parent->>Glyph: Render with optional className
    Glyph->>Browser: Return static SVG paths
    Browser-->>Parent: Paint using inherited currentColor
```

## Usage Guidance

Use these components when composing the illustrated phone lock screen and when the design requires the exact phone-specific geometry. Do not substitute a generic camera, flashlight, signal, Wi-Fi, or battery icon if visual fidelity to the phone illustration matters.

Keep the following responsibilities outside the module:

- Button hit areas and click behavior.
- Lock-screen state and device status data.
- Responsive sizing and positioning.
- Theme or text-color selection.
- Accessible labels for interactive controls.
- Animation or transitions.

A conceptual composition looks like this:

```tsx
<PhoneFrame>
  <button aria-label="Open camera">
    <LockCameraGlyph className="text-current" />
  </button>
  <button aria-label="Turn on flashlight">
    <LockFlashlightGlyph className="text-current" />
  </button>
  <StatusBarGlyphs className="text-current" />
</PhoneFrame>
```

The example shows responsibility boundaries only. The exact `PhoneFrame` API and button arrangement are owned by their respective components and are not defined by Ui Phone Glyphs.

## Maintenance Considerations

### Preserve The Geometry

The path data is design output. Changes to coordinates, opacity, or view boxes can alter alignment with the phone frame even when the component API remains unchanged. Treat visual changes as coordinated design changes with the phone composition.

### Preserve The Color Contract

The use of `currentColor` is intentional. Avoid replacing it with hard-coded colors unless the design explicitly requires a new fixed-color asset. Hard-coded colors would prevent the parent phone frame from controlling contrast and theme alignment.

### Preserve Decorative Semantics

Keep `aria-hidden="true"` when the glyph remains a purely decorative child of a labeled phone illustration or control. If the surrounding product behavior changes, update the containing control's accessibility semantics rather than making the SVG independently interactive.

### Keep Phone-Specific Drawings Here

The source comments explicitly distinguish these drawings from the general icon set. New phone-frame-only artwork should follow the same boundary when it is tied to the illustration's geometry and is not intended for reuse as a general application icon.

## Dependency And Ownership Summary

| Concern | Owner |
| --- | --- |
| Glyph implementation | OpenFrame OSS Library, `openframe-frontend-core` |
| Application consumption | This repository's web application |
| Phone composition and placement | The consuming phone-frame component |
| Runtime data and interaction | The consuming application or parent component |
| Shared package version | `@flamingo-stack/openframe-frontend-core` preview build `0.0.977` |

The repository ecosystem identifies this frontend as an application that consumes `@flamingo-stack/openframe-frontend-core`; Ui Phone Glyphs is therefore library-supplied UI code rather than an independently published artifact of this frontend repository.

## Source References

- [Lock Camera Glyph source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/lock-camera-glyph.tsx)
- [Lock Flashlight Glyph source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/lock-flashlight-glyph.tsx)
- [Status Bar Glyphs source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-glyphs/status-bar-glyphs.tsx)
