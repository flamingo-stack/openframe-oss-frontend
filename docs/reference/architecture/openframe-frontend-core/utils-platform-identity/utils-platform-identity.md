# Utils Platform Identity

The Utils Platform Identity module is the single source of truth for platform-facing names, descriptions, slogans, brand colours, and dark-surface configuration. It is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend, rather than being implemented in the application repository itself.

The module is intentionally JSX-free and dependency-free. This allows browser code, server-only modules, build scripts, manifest generators, and theme configuration to share the same identity decisions without importing React, icon components, or a broad utilities barrel.

Source implementation: [platform-identity.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/platform-identity.ts) in the OpenFrame OSS Library.

## Purpose and Scope

The Utils Platform Identity module centralizes two related concerns:

- **Platform copy:** display names, compact names, descriptions, slogans, and product-name constants.
- **Platform presentation:** accent and secondary colour stems, ODS token names, Tailwind classes, CSS variable names, `var(...)` colour values, hexadecimal fallbacks, and the shared dark surface.

Downstream consumers derive their platform configuration from this module. This prevents platform-specific values from drifting between badges, navigation, manifests, generated assets, server configuration, and CSS.

## Architectural Role

OpenFrame OSS Frontend consumes this module through the published frontend-core artifact. The module itself does not fetch data, render UI, read browser state, or call an API. It provides deterministic constants and lookup functions that other components use to build those behaviours.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core artifact"]
    Core --> Identity["Utils Platform Identity"]
    Identity --> Copy["Platform copy"]
    Identity --> Theme["Brand and surface configuration"]
    Copy --> Consumers["Navigation, manifests, metadata, product copy"]
    Theme --> Ui["Badges, icons, CSS, theme-color, brandColors"]
    Css["ODS color CSS blocks"] -.->|"Parity verification"| Theme
```

The module is a leaf in the dependency graph by design:

- It imports only the `PlatformName` type.
- It contains no JSX.
- It has no runtime dependency on the utility barrel.
- It exposes a dedicated package subpath for scripts and server-only consumers.
- Its colour maps are derived from a small number of stem definitions wherever possible.

## Platform Identity Model

### Platform Names

`platformDisplayNames` provides the canonical human-readable name for each supported platform. The known keys are:

- `openmsp` → `OpenMSP`
- `openframe` → `OpenFrame`
- `flamingo` → `flamingo`
- Hub variants such as `marketing-hub`, `product-hub`, and `security-hub` → `flamingo` followed by the hub name
- `tmcg` → `TMCG`
- `mlg` → `Major League GitHub`
- `universal` → `Universal`

The company-facing constants distinguish the public company name from the legal entity name. `BRAND_PRODUCT_NAMES` derives product names such as `flamingo Code Review`, `flamingo Code Graph`, and `flamingo Code Documentation` from the lowercase `BRAND_NAME` constant.

### Short Names

`platformShortNames` contains overrides only. Currently, `mlg` uses `MLG`; every other platform falls back to its display name. This keeps the short-name map small and avoids duplicate entries that would merely repeat `platformDisplayNames`.

### Descriptions and Slogans

`platformDescriptions` and `platformSlogans` provide platform-specific marketing and metadata copy for the principal platforms. Lookup functions return the input string for an unknown platform, which gives callers a readable fallback instead of `undefined`.

## Colour Stem System

The module represents colours by semantic stems rather than repeating raw token names throughout the code. `OdsColorStem` contains the available brand, attention, and neutral stems:

- `flamingo-pink`, `flamingo-cyan`, and `flamingo-orange`
- `open-yellow`
- `success`, `warning`, and `error`
- `text-primary` and `text-secondary`

`ODS_STEM_TOKENS` maps each stem to an ODS token name without the `--ods-` prefix. `ODS_STEM_CLASSES` maps the same stem to static Tailwind class strings for text, solid background, soft background, and soft border usage.

The Tailwind values are static literals intentionally. Building class names dynamically would prevent Tailwind's source scanner from reliably retaining the generated classes.

```mermaid
flowchart TD
    Stem["Semantic color stem"] --> Token["ODS token name"]
    Stem --> Classes["Static Tailwind classes"]
    Token --> Var["CSS variable name"]
    Var --> Value["var(--ods-...) value"]
    Classes --> Components["UI component classes"]
    Value --> Configuration["Brand configuration and manifests"]
```

## Brand Records and Derived Values

`PLATFORM_BRAND` assigns each `PlatformName` an `accentStem` and a `secondaryStem` through the `PlatformBrand` interface.

- The accent stem is the primary brand colour and corresponds to the platform CSS block's accent value.
- The secondary stem is the link colour. It usually matches the accent, but `openframe` and `mlg` intentionally use different secondary stems.
- Unknown platform names resolve to the `universal` brand record.

The following functions derive all later representations from that record:

| Function | Result |
| --- | --- |
| `getPlatformBrand` | Full accent and secondary stem record, with `universal` fallback |
| `platformAccentToken` | Accent ODS token name |
| `platformSecondaryToken` | Secondary ODS token name |
| `platformAccentVarName` | Accent CSS variable name |
| `platformSecondaryVarName` | Secondary CSS variable name |
| `getPlatformAccentColor` | Accent `var(--ods-...)` value |
| `getPlatformSecondaryColor` | Secondary `var(--ods-...)` value |
| `getPlatformBrandClasses` | Accent and secondary Tailwind classes |
| `getPlatformColor` | Accent background class |

`platformColors` is constructed from `PLATFORM_BRAND` and `getPlatformBrandClasses`, so it is not a second hand-maintained class map.

## Shared Theme and Surface

All platforms currently use the dark theme, represented by the `PLATFORM_THEME` constant. The shared `PLATFORM_SURFACE` record identifies the ODS tokens for the background and primary text surface.

The related surface-variable helpers produce:

- `--ods-system-greys-background`
- `--ods-system-greys-white`

A platform-specific theme field should only be introduced when a platform actually differs from the shared dark configuration.

## Lookup Behaviour

The public lookup functions accept a `string`, which makes them safe at application boundaries where the value may come from configuration, a URL, a manifest, or external data.

```mermaid
flowchart TD
    Input["Platform string"] --> Known{"Known platform?"}
    Known -->|"Yes"| Record["Use platform record"]
    Known -->|"No"| Universal["Use universal brand fallback"]
    Record --> Derived["Derive token, variable, class, or copy"]
    Universal --> Derived
    Derived --> Output["Stable caller-facing value"]
```

Fallback rules are intentionally consistent but differ by data category:

- Brand lookups use the `universal` brand record.
- Colour-class lookups use the universal accent class.
- Hex colour lookups use the universal hexadecimal colour.
- Copy lookups return the unknown input string.
- Short-name lookups first try an override, then the display-name lookup.

This means an unknown value remains visible and does not silently become an unrelated platform name.

## Public API Reference

### Constants and Types

| Symbol | Responsibility |
| --- | --- |
| `OdsColorStem` | Union of supported semantic colour stems |
| `PlatformBrand` | Accent and secondary stem pair for a platform |
| `BRAND_PRODUCT_NAMES` | Derived names for Flamingo products |
| `ODS_STEM_TOKENS` | Stem-to-ODS-token mapping |
| `ODS_STEM_CLASSES` | Stem-to-static-Tailwind-class mapping |
| `PLATFORM_BRAND` | Complete platform-to-brand mapping |
| `PLATFORM_SURFACE` | Shared dark background and text tokens |
| `platformDisplayNames` | Canonical display names |
| `platformShortNames` | Compact-name overrides |
| `platformDescriptions` | Platform descriptions |
| `platformSlogans` | Platform slogans |
| `platformColors` | Derived accent background classes |
| `platformHexColors` | Hand-maintained hexadecimal accent mirror |
| `PLATFORM_THEME` | Shared theme value, currently `dark` |

### Copy Functions

- `getPlatformDisplayName(platformName)` returns the canonical display name or the input value.
- `getPlatformShortName(platformName)` returns an explicit compact override or the display name.
- `getPlatformDescription(platformName)` returns platform description copy or the input value.
- `getPlatformSlogan(platformName)` returns platform slogan copy or the input value.

### Colour Functions

- `getPlatformBrand(platformName)` resolves the brand record and defaults to `universal`.
- `platformAccentToken(platformName)` and `platformSecondaryToken(platformName)` resolve ODS token names.
- `platformAccentVarName(platformName)` and `platformSecondaryVarName(platformName)` resolve CSS variable names.
- `getPlatformAccentColor(platformName)` and `getPlatformSecondaryColor(platformName)` return CSS `var(...)` values.
- `getPlatformBrandClasses(platformName)` returns the accent text, background, soft background, soft border, and secondary text classes.
- `getPlatformColor(platformName)` returns the platform's accent background class.
- `getDefaultColorForPlatform(platformName)` returns the platform's hexadecimal accent mirror or the universal value.

## Hexadecimal Colour Mirror

`platformHexColors` exists for consumers that need a JavaScript colour value, such as database defaults, generated assets, or metadata that cannot directly use a CSS variable. It is deliberately a mirror of the accent token rather than the primary styling source.

The source file documents two accepted copies of the colour decision:

1. `platformHexColors` in the utility module.
2. The `[data-app-type='...']` blocks in `ods-colors.css`.

A package parity test locks every hexadecimal row against the CSS blocks. Changes to a platform's colour therefore require updating the canonical CSS definition and this mirror together, then running the relevant package tests.

## Typical Consumption Flow

A platform-aware caller should pass the platform identifier to the module and use the returned semantic representation appropriate for its output channel.

```typescript
import {
  getPlatformAccentColor,
  getPlatformBrandClasses,
  getPlatformDisplayName,
  getDefaultColorForPlatform,
} from '@flamingo-stack/openframe-frontend-core/utils/platform-identity';

const platform = 'openframe';
const label = getPlatformDisplayName(platform);
const classes = getPlatformBrandClasses(platform);
const cssAccent = getPlatformAccentColor(platform);
const hexAccent = getDefaultColorForPlatform(platform);
```

Use CSS-variable values for runtime theme-aware styling, static classes for Tailwind-rendered UI, and hexadecimal values only where a plain JavaScript colour is required. Do not recreate platform maps in application code.

## Integration Boundaries

The module feeds several categories of downstream behaviour described by its source contract:

- `platform-config.tsx` can derive platform icon and colour presentation.
- `PlatformBadge` and related UI can derive consistent class names.
- Application configuration can populate `brandColors`.
- Manifest generators can populate names, short names, descriptions, theme values, and colours.
- Browser metadata can derive the `theme-color` value.
- Hub scripts and `server-only` modules can import the dedicated utility subpath without pulling in UI dependencies.

The module does not own platform icons, CSS declarations, route configuration, authentication, or API requests. Those concerns remain in their respective consumers; this module supplies the identity and colour decisions they should consume.

## Maintenance and Validation

When adding or changing a platform:

1. Add or update the platform's display name, description, and slogan as applicable.
2. Add its `PlatformBrand` row so accent and secondary colours are explicit.
3. Add the hexadecimal accent mirror if the platform is part of `PlatformName`.
4. Add the corresponding CSS platform block and keep its accent token aligned.
5. Confirm that derived class and variable helpers produce the intended values.
6. Run the frontend-core parity tests, especially `mlg-platform-leaves.test.ts`.
7. Check all generated manifests, metadata, badges, and configuration consumers.

When adding a new colour stem, update `OdsColorStem`, `ODS_STEM_TOKENS`, and `ODS_STEM_CLASSES` together. Keep Tailwind class values as literal strings so they remain discoverable by the scanner.

## Design Invariants

The following invariants are central to the module's correctness:

- There is one owner for platform-facing strings and colour decisions.
- Accent and secondary values are represented semantically by stems before being converted to tokens or classes.
- Unknown platform values remain safe through universal or input-preserving fallbacks.
- Every supported platform has an explicit brand record.
- The dark surface is shared until a real platform-specific difference exists.
- Hexadecimal values remain synchronized with CSS through parity tests.
- The utility remains JSX-free and dependency-free to preserve its use in scripts and server-only code.
