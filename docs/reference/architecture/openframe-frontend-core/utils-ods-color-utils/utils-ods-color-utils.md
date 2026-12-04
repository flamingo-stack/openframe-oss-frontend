# Utils Ods Color Utils

The Utils Ods Color Utils module provides the runtime color and platform-theme helpers used by OpenFrame frontend applications. It combines design-token lookup, platform-aware CSS theme access, color-space conversion, contrast selection, interaction-state derivation, and React-friendly access to the current platform configuration.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. The verified source is [`ods-color-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/ods-color-utils.ts).

## Module Role

Utils Ods Color Utils sits between application components and the OpenFrame Design System (ODS) color model. It has two complementary responsibilities:

- Resolve raw ODS token values and expose them to application code.
- Read or change platform-specific CSS theme state at runtime.

It also contains pure helpers for converting colors between hexadecimal, RGB, and HSL representations. These helpers support interpolation, custom ticket-status interaction colors, and readable foreground selection.

```mermaid
flowchart LR
    App["Frontend Components"] --> Hook["usePlatformColors"]
    App --> Tokens["Token Utilities"]
    App --> Math["Color Conversion Utilities"]
    Hook --> Config["Platform Configuration"]
    Tokens --> Store["ODS Token Map"]
    Config --> Identity["Platform Identity"]
    Config --> CSS["CSS Custom Properties"]
    Math --> Contrast["Readable Text Selection"]
```

## Architecture Overview

The module has four logical layers:

1. **Token access** — `getODSToken`, `getTokensByCategory`, `isValidODSToken`, and `applyColorToken` operate on the imported ODS token map.
2. **Platform theming** — `getCurrentPlatform`, `switchPlatformTheme`, `getSemanticColor`, `getPlatformConfig`, and `usePlatformColors` coordinate platform identity with the document root and CSS variables.
3. **Color mathematics** — `hexToRgb`, `rgbToHex`, `rgbToHsl`, `hslToRgb`, and `interpolateColors` provide deterministic conversions and transitions.
4. **Presentation helpers** — `getReadableTextColor`, `deriveHoverColor`, `deriveActiveColor`, and `tokenToTailwindClass` turn color data into UI-ready values.

```mermaid
flowchart TD
    Tokens["ODS Token Access"] --> Raw["Raw Token Values"]
    Platform["Platform Theme Access"] --> Semantic["Semantic CSS Colors"]
    Raw --> Math["Color Mathematics"]
    Semantic --> Components["Component Presentation"]
    Math --> Components
    Identity["Platform Identity Utilities"] --> Platform
    Analysis["Color Analysis Utilities"] --> Components
```

## Data Sources And Dependencies

| Dependency | Role in Utils Ods Color Utils |
|---|---|
| `ods-color-tokens-stub` | Supplies the imported `colorTokens` object used as the module's token map. |
| `platform-identity` | Supplies platform names, platform accent CSS-variable references, display names, and the shared theme mode. |
| `color-analysis` | Supplies the WCAG-oriented light-or-dark decision used by `getReadableTextColor`. |
| `common` | Supplies `clamp`, used to keep RGB channels and HSL saturation/lightness within valid ranges. |

The current token source is a small token object with `primary`, `secondary`, `background`, `surface`, nested `text`, and `border` entries. The lookup functions in this module are designed for flat keys such as `category-color-variant`; therefore callers should verify that a requested key exists in the supplied token map rather than assuming every semantic name is represented by a flat token.

## Platform Theme Flow

The platform is resolved differently during server-side and browser execution:

- On the server, `NEXT_PUBLIC_APP_TYPE` is read, with `openmsp` as the fallback.
- In the browser, the root document's `data-app-type` attribute takes precedence.
- `switchPlatformTheme` updates that attribute and emits `platformThemeChanged` so interested components can respond.

```mermaid
sequenceDiagram
    participant Component
    participant Utils as "Utils Ods Color Utils"
    participant Root as "Document Root"
    participant CSS as "Computed CSS"

    Component->>Utils: getCurrentPlatform()
    Utils->>Root: Read data-app-type
    Root-->>Utils: Platform or no value
    Utils-->>Component: PlatformName
    Component->>Utils: switchPlatformTheme(platform)
    Utils->>Root: Set data-app-type
    Utils-->>Component: Dispatch platformThemeChanged
    Component->>Utils: getSemanticColor(name)
    Utils->>CSS: Read --color-name
    CSS-->>Utils: Computed color value
    Utils-->>Component: Trimmed color or undefined
```

`getSemanticColor` temporarily switches to a requested platform when it differs from the current platform, creates a temporary element, reads the corresponding `--color-{semanticName}` custom property, removes the element, and restores the original platform. It returns `undefined` during server-side rendering because computed styles require a browser document.

## Token API

### `getODSToken`

Builds a flat token key in the form `{category}-{color}-{variant}` and returns its string value when the key resolves to a string. Supported type-level categories are `open`, `flamingo`, `system`, and `attention`; supported variants are `base`, `hover`, `active`, `focus`, and `disabled`.

Nested token objects are deliberately not returned as raw values. This prevents an object from being stringified into an invalid CSS value such as `[object Object]`.

### `getTokensByCategory`

Returns every token-map entry whose key begins with `{category}-`. The result is a new record, so adding a property to the result does not mutate the imported token map.

### `isValidODSToken`

Checks whether a key exists in the token map. It is an existence check, not a guarantee that the value is a string or that the key follows the type-level category and variant conventions.

### `applyColorToken`

Resolves a string token and assigns it to an element as a CSS custom property. The resulting property name is `--{property}`. Missing tokens and non-string token values are ignored.

### `tokenToTailwindClass`

Maps a supported semantic token name to an ODS Tailwind class. The optional type determines whether the result is prefixed with `bg-ods-`, `text-ods-`, or `border-ods-`. Unknown mappings return `undefined`.

Examples of supported mappings include `accent-primary`, `bg-card`, `text-secondary`, `border-focus`, `success`, `error`, `warning`, and `info`.

## Platform API

### `getPlatformConfig`

Returns a normalized configuration object containing:

- `platform` — the selected `PlatformName`.
- `accentColor` — a platform accent CSS-variable reference from platform identity utilities.
- `isDarkTheme` and `isLightTheme` — complementary flags derived from the shared `PLATFORM_THEME` value.
- `brandName` — the display name for the platform.

The theme mode is not inferred from whether the platform is Flamingo. It uses the shared platform theme constant, which currently represents the mode inherited by the platform theme blocks.

### `usePlatformColors`

Provides the platform configuration together with bound operations for React components:

- `getToken` delegates to `getODSToken`.
- `switchTheme` delegates to `switchPlatformTheme`.
- `getSemanticColor` reads a semantic CSS color for the hook's selected platform.

The hook-like function itself does not manage React state or subscribe to `platformThemeChanged`; components that need re-rendering after a theme change must provide their own event or state integration.

## Color Mathematics

### Hexadecimal And RGB

`hexToRgb` accepts exactly six-digit hexadecimal strings matching `#rrggbb`, including uppercase digits. Invalid values return `null`. `rgbToHex` rounds each channel, clamps it to `0` through `255`, pads each channel to two hexadecimal digits, and returns lowercase `#rrggbb` output.

### RGB And HSL

`rgbToHsl` returns hue in degrees and saturation and lightness as rounded percentages. Achromatic colors use hue `0` and saturation `0`. `hslToRgb` clamps saturation and lightness to `0` through `100`, normalizes hue into the `0` through `360` range, and returns rounded RGB channels.

### Color Interpolation

`interpolateColors` resolves two token values, converts them to RGB, linearly interpolates each channel, and converts the result back to hexadecimal. The `progress` value is used directly and is not clamped, so callers that require a bounded transition should clamp it before calling. Missing tokens fall back to the available endpoint; if both are missing, the function returns `#000000`. An invalid endpoint is treated as black for interpolation.

```mermaid
flowchart TD
    Start["Start Token"] --> ResolveStart["Resolve Token"]
    EndToken["End Token"] --> ResolveEnd["Resolve Token"]
    ResolveStart --> ConvertStart["Hex To RGB"]
    ResolveEnd --> ConvertEnd["Hex To RGB"]
    ConvertStart --> Blend["Interpolate RGB Channels"]
    ConvertEnd --> Blend
    Progress["Progress"] --> Blend
    Blend --> Output["RGB To Hex Output"]
```

### Ticket-Status Interaction Colors

`deriveHoverColor` darkens every RGB channel by `10`, while `deriveActiveColor` darkens every channel by `20`. Values are clamped at black by `rgbToHex`. Invalid hexadecimal input is returned unchanged. This gives user-selected colors interaction states consistent with the design-system presets without maintaining a separate preset for each custom color.

### Readable Foreground Colors

`getReadableTextColor` delegates the light-or-dark decision to `pickReadableTextColor`, which compares contrast against near-black and near-white candidates. It returns `#212121` for a dark foreground or `#fafafa` for a light foreground. This keeps the contrast decision centralized with the color-analysis utility.

## Typical Usage Pattern

```typescript
import {
  getODSToken,
  getReadableTextColor,
  usePlatformColors,
} from '@flamingo-stack/openframe-frontend-core'

const accent = getODSToken('open', 'primary', 'base')
const foreground = accent ? getReadableTextColor(accent) : '#212121'

function PlatformPanel() {
  const colors = usePlatformColors()

  return {
    platform: colors.platform,
    brand: colors.brandName,
    accent: colors.accentColor,
    token: colors.getToken('open', 'primary'),
  }
}
```

The example illustrates the public shape of the API. Actual token availability depends on the token map shipped by the consumed frontend-core artifact.

## Runtime And Compatibility Considerations

- **Browser-only operations:** `switchPlatformTheme` and `getSemanticColor` return without performing DOM work during server-side rendering. `getCurrentPlatform` remains safe on both sides of the rendering boundary.
- **Environment values:** `NEXT_PUBLIC_APP_TYPE` is cast to `PlatformName`; runtime validation is not performed. Configuration should therefore use a supported platform value.
- **Theme restoration:** `getSemanticColor` restores the original root platform after a temporary lookup. Components should avoid overlapping theme mutations while that synchronous operation is running.
- **Token shape:** the module's safe lookup path returns only string leaves. Nested objects in the token source are not valid CSS token values for `applyColorToken`.
- **Color input strictness:** the local `hexToRgb` is stricter than the color-analysis helper and accepts only six-digit values with a leading `#`.
- **Interpolation bounds:** `interpolateColors` does not constrain `progress`; use `clamp(progress, 0, 1)` when the transition must remain between its endpoints.
- **Event handling:** switching themes emits a browser `CustomEvent` named `platformThemeChanged`; consumers must explicitly listen for it if they need to refresh derived state.

## Testing And Maintenance Guidance

When changing this module, preserve coverage for:

1. Server and browser platform resolution, including the DOM-attribute precedence rule.
2. Theme switching and dispatch of `platformThemeChanged`.
3. Temporary platform switching and restoration in semantic color lookup.
4. Missing, nested, and valid string token behavior.
5. RGB channel rounding and clamping.
6. HSL achromatic colors, hue wrapping, and saturation/lightness clamping.
7. Invalid hexadecimal fallback behavior.
8. Hover and active darkening at channel boundaries.
9. Readable text selection for light, dark, and ambiguous backgrounds.

## Summary

Utils Ods Color Utils is the frontend boundary for ODS color tokens and platform-aware theme behavior. Its token functions provide safe lookup and CSS application, its platform functions connect application identity to document-level theme state, and its pure color helpers support contrast, animation, and custom interaction states. The module is intentionally small and composable, allowing UI features to use either raw tokens, semantic CSS variables, Tailwind class mappings, or computed color values according to their rendering needs.
