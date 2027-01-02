# Ods Color Utils

The Ods Color Utils module provides runtime helpers for OpenFrame Design System (ODS) color tokens, platform-aware theming, semantic CSS colors, color conversion, contrast selection, and interaction-state color derivation. It is implemented in the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [Ods Color Utils source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/ods-color-utils.ts)

## Module Responsibilities

Ods Color Utils centralizes color behavior that would otherwise be duplicated across components:

- Resolve ODS color tokens by category, color name, and interaction variant.
- Validate and enumerate token keys from the ODS token registry.
- Detect the active platform during server-side rendering and in the browser.
- Switch the browser's platform theme and notify interested components.
- Read semantic colors from CSS custom properties.
- Produce platform configuration and a React-friendly color API.
- Convert between hexadecimal, RGB, and HSL representations.
- Interpolate colors for transitions and progressive visual states.
- Choose readable foreground colors using the shared contrast algorithm.
- Derive hover and active colors for custom ticket-status colors.
- Translate selected ODS token names into Tailwind utility classes.

## Architectural Position

The module is a utility layer inside `openframe-frontend-core`. It combines static token data, platform identity configuration, shared numeric helpers, and the color-analysis contrast implementation. Consumers generally call it from UI components or hooks rather than manipulating token values directly.

```mermaid
flowchart LR
    Consumer["Web UI Consumer"] --> OdsUtils["Ods Color Utils"]
    OdsUtils --> TokenRegistry["ODS Token Registry"]
    OdsUtils --> PlatformIdentity["Platform Identity"]
    OdsUtils --> ColorAnalysis["Color Analysis"]
    OdsUtils --> CommonUtils["Common Utilities"]
    OdsUtils --> CssRuntime["Browser CSS Runtime"]
    CssRuntime --> Consumer
```

The implementation source is supplied by the OpenFrame OSS Library, while this repository's web application is the runtime consumer. The repository dependency is pinned to `@flamingo-stack/openframe-frontend-core` version `0.0.1124` through the package preview registry.

## Core Concepts

### ODS Tokens

A token is addressed by a composite key formed from a color category, a color name, and an optional variant:

```text
<category>-<color>-<variant>
```

Supported categories are `open`, `flamingo`, `system`, and `attention`. Supported variants are `base`, `hover`, `active`, `focus`, and `disabled`. `getODSToken` defaults the variant to `base`.

The module reads values from the `colorTokens` registry exported by `ods-color-tokens-stub`. `lookupToken` deliberately returns only string leaves. This prevents nested token groups from being applied as the string value `[object Object]`.

### Platform Theme

The active platform is represented by the `PlatformName` union, re-exported as the compatibility alias `Platform`. On the server, the module uses `NEXT_PUBLIC_APP_TYPE` and falls back to `openmsp`. In the browser, the `data-app-type` attribute on the document root takes precedence over the environment variable.

### Semantic CSS Colors

Semantic colors are CSS custom properties named with the `--color-` prefix. For example, requesting the semantic name `accent` reads `--color-accent` from a temporary element's computed style. This allows the browser's active platform stylesheet to remain the source of truth for resolved semantic values.

## Token Resolution And Validation

The token-related functions provide progressively higher-level access to the ODS registry:

| Function | Purpose | Result |
| --- | --- | --- |
| `getODSToken` | Builds a category, color, and variant key and looks it up | Token value or `undefined` |
| `getTokensByCategory` | Filters registry entries by category prefix | String-keyed token map |
| `isValidODSToken` | Checks whether a key exists in the registry | Boolean |
| `applyColorToken` | Applies a token value to an element style property | No return value |
| `tokenToTailwindClass` | Maps supported shorthand names to ODS Tailwind classes | Class name or `undefined` |

`isValidODSToken` checks registry membership directly. `getODSToken` is stricter about the returned value because it uses `lookupToken`, which rejects non-string entries.

```typescript
const base = getODSToken('attention', 'error');
const hover = getODSToken('attention', 'error', 'hover');

if (isValidODSToken('attention-error-base')) {
  applyColorToken(element, 'ticket-status', 'attention-error-base');
}

const className = tokenToTailwindClass('text-primary', 'text');
```

The Tailwind mapping is intentionally finite. It covers accent, background, text, border, and status aliases, then emits classes in the form `type-ods-mapped-name`. Unsupported token names return `undefined` instead of creating a guessed class.

## Platform Detection And Theme Switching

### Detecting The Active Platform

`getCurrentPlatform` follows this precedence:

1. In server-side execution, read `NEXT_PUBLIC_APP_TYPE`.
2. If the server value is absent, use `openmsp`.
3. In browser execution, read `document.documentElement[data-app-type]`.
4. If the DOM attribute is absent, fall back to `NEXT_PUBLIC_APP_TYPE` and then `openmsp`.

The function performs an environment check before accessing `window` or `document`, so server-side rendering does not attempt to use browser globals.

### Switching The Platform Theme

`switchPlatformTheme` is browser-only. It updates the root `data-app-type` attribute and dispatches a `platformThemeChanged` `CustomEvent` with the selected platform in `event.detail`. It does not mutate `process.env`, because environment variables are not a reliable runtime theme store in production.

```mermaid
sequenceDiagram
    participant Component as UI Component
    participant Utils as Ods Color Utils
    participant Root as Document Root
    participant Listeners as Theme Listeners

    Component->>Utils: switchPlatformTheme(platform)
    Utils->>Root: Set data-app-type
    Utils->>Listeners: Dispatch platformThemeChanged
    Listeners-->>Component: Re-render or refresh derived colors
```

### Platform Configuration

`getPlatformConfig` returns a compact configuration object containing:

- `platform`: the selected or detected platform
- `accentColor`: the platform accent from platform identity helpers
- `isDarkTheme`: derived from the shared `PLATFORM_THEME` constant
- `isLightTheme`: the inverse of `isDarkTheme`
- `brandName`: the platform display name

The theme flags are not inferred from the platform name. They reflect `PLATFORM_THEME`, which represents the theme inherited by the platform-specific CSS blocks.

## Semantic Color Lookup

`getSemanticColor` requires a browser because it depends on computed CSS styles. When a caller requests a platform different from the current platform, it temporarily switches the root platform attribute, reads the requested CSS custom property from a temporary element, removes that element, and restores the original platform.

```mermaid
flowchart TD
    Start["Request Semantic Color"] --> Browser{{"Browser Available?"}}
    Browser -->|"No"| Undefined["Return undefined"]
    Browser -->|"Yes"| Current["Read Current Platform"]
    Current --> Compare{{"Requested Platform Differs?"}}
    Compare -->|"Yes"| Switch["Temporarily Switch Platform"]
    Compare -->|"No"| Probe["Create Temporary Element"]
    Switch --> Probe
    Probe --> Read["Read Computed --color Property"]
    Read --> Cleanup["Remove Temporary Element"]
    Cleanup --> Restore{{"Platform Was Switched?"}}
    Restore -->|"Yes"| Reset["Restore Original Platform"]
    Restore -->|"No"| Return["Return Trimmed Value"]
    Reset --> Return
```

This temporary-switch behavior makes the function useful for previewing another platform's semantic color without permanently changing the active application theme. Callers should still treat the function as browser-only and account for an absent CSS property by handling `undefined`.

## React Platform Color API

`usePlatformColors` is a lightweight adapter for React components. It resolves a selected platform once per call, obtains its platform configuration, and returns a cohesive object containing the platform identity and bound operations:

- `platform`
- `accentColor`
- `isDarkTheme`
- `isLightTheme`
- `brandName`
- `getToken(category, color, variant?)`
- `switchTheme(newPlatform)`
- `getSemanticColor(semanticName)`

The returned `getSemanticColor` function is bound to the platform selected when `usePlatformColors` was called. The returned `switchTheme` function delegates to the global theme switcher and therefore changes the document-level platform attribute.

```typescript
const colors = usePlatformColors('flamingo');
const primaryText = colors.getToken('open', 'text', 'base');
const semanticAccent = colors.getSemanticColor('accent');

colors.switchTheme('openmsp');
```

Although its name follows React hook conventions, the implementation is a plain function and does not itself call React hooks. It can be used as a color API factory, but callers should follow their application's conventions when invoking it from components.

## Color Conversion And Interpolation

### Hexadecimal And RGB

`hexToRgb` accepts exactly six-digit hexadecimal strings in the form `#rrggbb`, case-insensitively. Invalid values return `null`. It does not accept shorthand hex, alpha channels, or CSS color functions.

`rgbToHex` rounds each channel, clamps it to the inclusive range `0` through `255`, converts it to a two-digit hexadecimal component, and returns a lowercase `#rrggbb` string.

```typescript
const rgb = hexToRgb('#336699');
const hex = rgbToHex(51, 102, 153);
```

### HSL Conversion

`rgbToHsl` expects RGB channels in the conventional `0` through `255` range and returns:

- `h`: hue in degrees from `0` through `359`
- `s`: saturation as a rounded percentage
- `l`: lightness as a rounded percentage

For grayscale colors, hue and saturation are both zero. `hslToRgb` clamps saturation and lightness to `0` through `100`, normalizes hue cyclically, and returns rounded RGB channels. A zero saturation produces a gray value for all three channels.

### Color Interpolation

`interpolateColors` resolves two token keys, converts their values to RGB, linearly interpolates each channel, and converts the result back to hex. The `progress` value is passed through to the channel calculation; callers should normally provide a value from `0` through `1` for a transition from the start color to the end color.

Fallback behavior is deterministic:

- If both tokens are missing, return `#000000`.
- If one token is missing, return the other token's value.
- If a resolved token is not parseable as six-digit hex, treat that endpoint as black.
- The final RGB output is clamped through `rgbToHex`.

```mermaid
flowchart LR
    StartToken["Start Token"] --> StartRgb["Start RGB"]
    EndToken["End Token"] --> EndRgb["End RGB"]
    StartRgb --> Interpolate["Per-Channel Linear Interpolation"]
    EndRgb --> Interpolate
    Progress["Progress 0 to 1"] --> Interpolate
    Interpolate --> HexResult["Clamped Hex Result"]
```

## Contrast And Interaction Colors

### Readable Foreground Colors

`getReadableTextColor` delegates the light-or-dark decision to `pickReadableTextColor` from `color-analysis.ts`, keeping the library's contrast decision in one place. It returns one of two fixed foreground colors:

- `#212121` for a dark readable foreground
- `#fafafa` for a light readable foreground

The input is expected to be a valid hex color. The underlying contrast behavior should be preferred over creating another luminance formula in a consumer.

### Hover And Active Derivation

`deriveHoverColor` and `deriveActiveColor` darken a valid six-digit hex color by subtracting a fixed amount from each RGB channel:

- Hover: subtract `10` from each channel.
- Active: subtract `20` from each channel.

Channels are clamped at zero. Invalid hex values are returned unchanged. This makes custom ticket-status colors follow the same interaction pattern as design-system presets without requiring a separate hardcoded variant for every custom color.

```typescript
const normal = '#6aa6d8';
const hover = deriveHoverColor(normal);
const active = deriveActiveColor(normal);
```

## End-To-End Data Flow

```mermaid
flowchart TD
    Input["Component Input"] --> Choice{{"Token, Semantic Name, or Raw Hex?"}}
    Choice -->|"Token"| Registry["ODS Token Registry"]
    Registry --> TokenResult["Resolved Token Value"]
    Choice -->|"Semantic Name"| Platform["Active Platform Attribute"]
    Platform --> Css["Computed CSS Custom Property"]
    Css --> SemanticResult["Resolved Semantic Value"]
    Choice -->|"Raw Hex"| Convert["Hex, RGB, or HSL Conversion"]
    Convert --> ColorResult["Normalized Color"]
    TokenResult --> Presentation["Component Presentation"]
    SemanticResult --> Presentation
    ColorResult --> Presentation
```

## Runtime And SSR Considerations

- `getCurrentPlatform` is safe to call during server-side rendering because it checks for `window` before touching the DOM.
- `switchPlatformTheme` returns immediately on the server.
- `getSemanticColor` returns `undefined` on the server because computed styles require a browser.
- CSS-based semantic lookups depend on the relevant `--color-*` custom property being present in the active stylesheet.
- `applyColorToken` mutates the supplied element directly and silently does nothing when the token is absent.
- Token lookup is string-only, which avoids accidentally applying nested token objects as CSS values.

## Error And Fallback Behavior

The module favors non-throwing fallbacks for UI resilience:

| Operation | Invalid or unavailable input | Behavior |
| --- | --- | --- |
| `getODSToken` | Unknown key or non-string registry entry | `undefined` |
| `getTokensByCategory` | Category with no entries | Empty object |
| `isValidODSToken` | Unknown key | `false` |
| `tokenToTailwindClass` | Unsupported mapping key | `undefined` |
| `getSemanticColor` | Server execution or missing CSS property | `undefined` |
| `hexToRgb` | Not exactly six-digit hex | `null` |
| `interpolateColors` | Missing token values | Other endpoint or `#000000` |
| `interpolateColors` | Unparseable endpoint hex | Treat endpoint as black |
| `deriveHoverColor` and `deriveActiveColor` | Invalid hex | Original input unchanged |

## Practical Usage Guidance

1. Prefer `getODSToken` for token-driven values and `getSemanticColor` for values that must reflect the active platform stylesheet.
2. Use `isValidODSToken` when validating configurable token names before applying them.
3. Use `tokenToTailwindClass` only for the supported mapping vocabulary; do not construct ODS classes by guessing token names.
4. Use `getReadableTextColor` rather than duplicating contrast calculations in components.
5. Keep semantic-color reads in browser-aware code paths, especially when rendering on the server.
6. Use the platform change event when a component needs to react to a theme switch outside its own state.
7. Use `deriveHoverColor` and `deriveActiveColor` for custom status colors so interaction states remain consistent with preset colors.

## Exported API Summary

| Export | Category | Description |
| --- | --- | --- |
| `Platform` | Type | Compatibility alias for `PlatformName` |
| `ColorCategory` | Type | ODS token category union |
| `ColorVariant` | Type | ODS token interaction variant union |
| `getODSToken` | Token access | Resolve a token value |
| `getCurrentPlatform` | Platform | Detect the active platform |
| `switchPlatformTheme` | Platform | Update the DOM platform attribute and emit an event |
| `getSemanticColor` | CSS integration | Read a platform semantic CSS color |
| `tokenToTailwindClass` | Styling | Map supported token aliases to Tailwind classes |
| `getTokensByCategory` | Token access | Enumerate token entries in a category |
| `isValidODSToken` | Validation | Check registry membership |
| `getPlatformConfig` | Platform | Build platform and theme metadata |
| `applyColorToken` | CSS integration | Apply a token as an inline custom property |
| `interpolateColors` | Color math | Interpolate two token colors |
| `usePlatformColors` | Component API | Return platform-aware color operations |
| `getReadableTextColor` | Contrast | Select a readable near-black or near-white color |
| `HEX_PATTERN` | Constant | Six-digit hex validation pattern |
| `hexToRgb` | Color conversion | Convert six-digit hex to RGB |
| `rgbToHex` | Color conversion | Convert and clamp RGB to lowercase hex |
| `deriveHoverColor` | Color math | Darken a color by ten per channel |
| `deriveActiveColor` | Color math | Darken a color by twenty per channel |
| `rgbToHsl` | Color conversion | Convert RGB to rounded HSL |
| `hslToRgb` | Color conversion | Convert clamped HSL to RGB |

## Summary

Ods Color Utils is the shared boundary between ODS design tokens, platform identity, browser CSS variables, and component-level color presentation. Its token APIs provide predictable registry access, its platform APIs keep branding and theme state synchronized, and its color math APIs provide safe normalization and interaction-state behavior. Keeping these responsibilities in one library module helps the web application render consistent colors across OpenFrame platforms and execution environments.
