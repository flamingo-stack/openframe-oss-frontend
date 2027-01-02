# Phone Glyphs Ui

The Phone Glyphs Ui module provides the decorative vector glyphs used by the illustrated phone lock screen. It is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend application. The module contains three focused React components: a camera shortcut, a flashlight shortcut, and a combined status-bar indicator.

These components are intentionally separate from the general icon set. They encode the proportions and geometry of the phone illustration and are intended to be composed by the phone-frame presentation rather than reused as semantic application icons.

## Purpose and Scope

Phone Glyphs Ui supplies the fixed artwork for a drawn phone surface:

- `LockCameraGlyph` renders the camera shortcut inside a 34px round lock-screen button.
- `LockFlashlightGlyph` renders the flashlight shortcut inside a 34px round lock-screen button.
- `StatusBarGlyphs` renders signal strength, Wi-Fi, and battery as one status-bar drawing.

The module does not manage state, events, device capabilities, navigation, or data loading. The glyphs are presentational SVG components. Any interaction, positioning, visibility, and responsive behavior belongs to the parent phone-frame composition.

## Architecture Overview

The module follows a small leaf-component architecture. Each component owns one SVG drawing and exposes only a styling hook through `className`. The consuming phone-frame component supplies layout and inherited color.

```mermaid
flowchart TD
    PhoneFrame["Phone Frame Composition"] --> GlyphGroup["Phone Glyphs Ui"]
    GlyphGroup --> Camera["Lock Camera Glyph"]
    GlyphGroup --> Flashlight["Lock Flashlight Glyph"]
    GlyphGroup --> StatusBar["Status Bar Glyphs"]
    Camera --> CameraSvg["34px Camera SVG"]
    Flashlight --> FlashlightSvg["34px Flashlight SVG"]
    StatusBar --> StatusSvg["54.441px Status Bar SVG"]
```

The source implementation lives in the shared OpenFrame frontend library, not in this repository's application code:

- [Lock Camera Glyph source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-glyphs/lock-camera-glyph.tsx)
- [Lock Flashlight Glyph source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-glyphs/lock-flashlight-glyph.tsx)
- [Status Bar Glyphs source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-glyphs/status-bar-glyphs.tsx)

## Component Inventory

| Component | Drawing | View box | Intended placement |
| --- | --- | --- | --- |
| `LockCameraGlyph` | Camera body, lens, and indicator | `34.0257 × 34.0257` | Camera shortcut button on the lock screen |
| `LockFlashlightGlyph` | Flashlight body and light detail | `34.0257 × 34.0257` | Flashlight shortcut button on the lock screen |
| `StatusBarGlyphs` | Signal bars, Wi-Fi arcs, and battery | `54.441 × 9.78982` | Right side of the phone status bar |

## Rendering Contract

All three components share the same rendering contract:

- They accept an optional `className` string.
- They return an inline SVG with `fill="none"` at the root.
- Their paths use `currentColor`, so the parent determines the visible color through CSS or inherited text color.
- They set `aria-hidden="true"`, identifying the artwork as decorative rather than meaningful content for assistive technology.
- They do not accept labels, click handlers, dimensions, or data props.

Because the SVG dimensions are part of the artwork, callers should control sizing through the supplied class name or a surrounding layout rule without changing the component's intended aspect ratio.

## Component Details

### Lock Camera Glyph

`LockCameraGlyph` is the camera shortcut artwork for the drawn lock screen. Its path describes a rounded camera housing with a central lens and a small viewfinder detail. The component is authored in a square `34.0257` unit view box, matching the 34px round button that contains it.

The component has no camera behavior. A parent that wants a functional shortcut must provide the button, interaction semantics, focus behavior, and accessible name around the decorative glyph.

Example composition shape:

```tsx
<button type="button" className="camera-shortcut" aria-label="Open camera">
  <LockCameraGlyph className="camera-glyph" />
</button>
```

### Lock Flashlight Glyph

`LockFlashlightGlyph` is the flashlight shortcut artwork for the drawn lock screen. Its path describes the flashlight head, body, and internal highlight detail. Like the camera glyph, it uses a square `34.0257` unit view box and is designed to sit inside its own 34px round button.

The component is decorative and does not toggle a flashlight or expose an action callback. The parent owns any flashlight action and its accessibility semantics.

Example composition shape:

```tsx
<button type="button" className="flashlight-shortcut" aria-label="Toggle flashlight">
  <LockFlashlightGlyph className="flashlight-glyph" />
</button>
```

### Status Bar Glyphs

`StatusBarGlyphs` combines three status indicators into a single SVG:

1. Four ascending bars represent signal strength.
2. Three curved shapes represent Wi-Fi connectivity.
3. A battery outline, terminal, and filled inner body represent battery status.

The view box is `54.441 × 9.78982`, giving the drawing a wide, shallow aspect ratio suitable for the right side of the phone's status bar. The outer battery outline and terminal use reduced opacity to create the layered appearance of the source design, while the signal, Wi-Fi, and battery fill use `currentColor`.

The component is a static illustration. It does not report actual network or battery state and should not be presented as live device telemetry.

## Visual Data Flow

The components receive no runtime data. Their visual output is determined by the selected component, its inherited color, and any class-based sizing or positioning supplied by the parent.

```mermaid
flowchart LR
    Parent["Phone Frame Parent"] -->|"className and inherited color"| Camera["Lock Camera Glyph"]
    Parent -->|"className and inherited color"| Flashlight["Lock Flashlight Glyph"]
    Parent -->|"className and inherited color"| StatusBar["Status Bar Glyphs"]
    Camera -->|"decorative SVG"| LockScreen["Illustrated Lock Screen"]
    Flashlight -->|"decorative SVG"| LockScreen
    StatusBar -->|"decorative SVG"| LockScreen
```

## Styling and Layout Guidance

Use the components as artwork primitives rather than standalone responsive controls:

- Preserve the square ratio of the camera and flashlight glyphs when scaling them.
- Preserve the wide ratio of the status-bar drawing so the signal, Wi-Fi, and battery groups do not become distorted.
- Set color on the glyph or an ancestor because the paths use `currentColor`.
- Use the optional `className` for sizing, placement, and transitions instead of modifying the SVG path data.
- Keep the status-bar glyph aligned to the phone illustration's status-bar baseline.
- Place camera and flashlight glyphs inside the round shortcut surfaces expected by the phone-frame design.

## Accessibility Considerations

The SVG roots are marked `aria-hidden="true"` because these drawings are decorative parts of a larger phone illustration. If a glyph is placed inside an interactive control, the control must provide the accessible name and keyboard behavior. Do not rely on the SVG to communicate the action or state.

The status-bar drawing should remain decorative when it is used as a visual mockup. If a future use represents real signal, Wi-Fi, or battery state, the surrounding UI must expose that information through an appropriate accessible text representation rather than relying on this static glyph.

## Dependencies and Boundaries

Phone Glyphs Ui is a leaf of the shared component library:

- It depends on React's JSX rendering through the library build.
- It uses native SVG primitives only; no icon registry, state store, network client, or hook is involved.
- It is designed to belong to the phone-frame presentation and is not part of the general icon set.
- The consuming application receives the library artifact through the pinned `@flamingo-stack/openframe-frontend-core` package source used by this repository.

There are no internal sub-modules in Phone Glyphs Ui. The three source files are peers with a common visual contract.

## Maintenance Notes

When changing a glyph, treat the path geometry and view box as design assets:

1. Preserve the exported component name unless all consumers are migrated.
2. Preserve `currentColor` so themes and parent styling continue to work.
3. Preserve decorative accessibility behavior unless the component's role changes.
4. Preserve the documented aspect ratio and intended placement.
5. Validate the result inside the phone-frame composition, since the glyphs are designed for that context rather than as independent icons.
