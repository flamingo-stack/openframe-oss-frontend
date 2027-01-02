# Icon Registry Utils

## Overview

The Icon Registry Utils module provides the shared icon-resolution and color-selection behavior used by OpenFrame frontend applications. It is implemented in the upstream `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module has two complementary responsibilities:

- Resolve a semantic or brand name to a renderable icon component or a sized React element.
- Provide reusable color-preset and custom-color controls for interfaces that need consistent status or branding colors.

The icon helpers deliberately keep registry ownership elsewhere: icon names are normalized and resolved through the upstream icon-reference and icon-loading utilities. This module supplies the rendering policy and safe fallbacks rather than maintaining the complete icon catalog.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Frontend caller"] --> Registry["Icon Registry Utils"]
    Registry --> Refs["Icon references and key normalization"]
    Registry --> Loading["Icon loading and component factories"]
    Registry --> Fallback["Globe or file-text fallback"]
    Registry --> ColorUI["Color preset and custom picker UI"]
    ColorUI --> Palette["Preset palette"]
    ColorUI --> Conversion["HEX, RGB, and HSL conversion"]
```

`getIconComponent` returns a component suitable for a brand-oriented icon slot. `getDynamicIcon` returns a sized element and applies known social-brand colors. The color-picker components are independent of icon lookup but share the module's presentation-oriented role and the common UI primitives supplied by the upstream library.

## Module Layout

### Icon Rendering

The icon-rendering surface contains the two public helpers from `icon-registry.ts`:

- `getIconComponent` resolves a brand icon reference and returns its component. When a name is absent or unknown, it returns a `file-text` Lucide fallback so consumers still receive a glyph.
- `getDynamicIcon` resolves a brand icon name into a React element with an `xs`, `sm`, `md`, `lg`, or `xl` size preset. Missing names use a globe fallback; unknown names are reported and also use the globe.

See [Icon Rendering](icon_rendering.md) for the detailed resolution and fallback behavior.

### Color Preset Selection

The color-selection surface defines preset data and interactive controls:

- `ColorPreset` describes a stable key, display label, and color value.
- `ColorPresetSelect` exposes a preset menu with a custom-color option.
- `ColorPickerInput` provides a color wheel plus HEX, RGB, and HSL editing modes.
- `ColorPickerInputProps` and `ColorPresetSelectProps` define the public controlled-component contracts.

See [Color Preset Selection](color_preset_selection.md) for state, conversion, loading, and accessibility details.

## Runtime Data Flow

```mermaid
flowchart TD
    Input["Icon name or color value"] --> Decision{{"Which surface?"}}
    Decision -->|"Icon"| Normalize["Normalize icon key"]
    Normalize --> Lookup["Resolve brand icon reference"]
    Lookup -->|"Found"| Render["Create icon component or element"]
    Lookup -->|"Missing"| IconFallback["Use file-text or globe fallback"]
    Decision -->|"Color"| Preset["Select preset or custom mode"]
    Preset --> Picker["Edit through picker or format inputs"]
    Picker --> Hex["Emit controlled HEX color"]
```

## Integration Notes

### Upstream Artifact

The implementation comes from `@flamingo-stack/openframe-frontend-core`, pinned in this application through the package preview URL recorded by the repository ecosystem metadata. The source files are:

- [`icon-registry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-registry.ts)
- [`color-preset-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/color-preset-select.tsx)

### Consumer Expectations

Icon callers should pass user or API-provided names through the public helpers rather than constructing icon references directly. The helpers accept both PascalCase aliases and canonical kebab-case names through the shared normalization path. Callers should also treat fallback rendering as expected behavior, not as proof that a name is valid.

Color controls are controlled components: the parent owns the current value and receives updates through `onChange`. Color-picker updates are emitted as HEX strings, while preset selection additionally reports the selected preset key when one is active.

## Operational Considerations

- Unknown icons do not throw. They produce a visible fallback and, for `getDynamicIcon`, write a diagnostic error.
- An omitted icon name produces a globe fallback and a warning from `getDynamicIcon`.
- Preset colors are copied into the emitted value; selecting Custom retains the current color and clears the preset key.
- Loading color inputs are inert and cannot open their picker while the value is being read.
- Size presets are Tailwind-style classes. A caller-provided class is merged after the preset class so consumers can provide an additional sizing override.

## Source Components

This module documents the following upstream definitions:

- `getDynamicIcon`
- `getIconComponent`
- `ColorPickerInputProps`
- `ColorPreset`
- `ColorPresetSelect`
- `ColorPresetSelectProps`

The implementation source and version context are maintained by the upstream OpenFrame OSS Library. This repository consumes the artifact; it does not own the source files linked above.
