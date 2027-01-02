# Platform Identity

The Platform Identity module is the single source of truth for platform-facing names, descriptions, slogans, brand colors, theme surfaces, and derived CSS or utility-class values. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in the web application and supporting hub or server-only code.

The implementation is intentionally JSX-free and dependency-light. It can be imported through the package subpath `@flamingo-stack/openframe-frontend-core/utils/platform-identity` without pulling React, icon components, or the broader utilities barrel into scripts and server-only modules.

Implementation source: [platform-identity.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/platform-identity.ts)

## Purpose and Responsibilities

Platform Identity centralizes two related classes of decisions:

- **Presentation identity**: display names, compact names, descriptions, slogans, company naming, legal naming, and product names.
- **Visual identity**: accent and secondary color stems, ODS token names, Tailwind classes, CSS variable references, theme, surface colors, and JavaScript-friendly hex values.

Downstream consumers derive their configuration from this module rather than maintaining independent platform maps. The source comments identify platform configuration, badges, application configuration, manifest generation, and `theme-color` metadata as important consumers.

```mermaid
flowchart LR
    Types["Platform Name Type"] --> Identity["Platform Identity"]
    Identity --> Names["Names and Copy"]
    Identity --> Ods["ODS Tokens and Classes"]
    Identity --> Css["CSS Variable References"]
    Identity --> Hex["Hex Color Values"]
    Names --> Consumers["Application and Hub Consumers"]
    Ods --> Consumers
    Css --> Consumers
    Hex --> Consumers
```

## Package Context

The OpenFrame OSS Frontend application consumes the following relevant library artifact:

| Artifact | Version or Source | Role |
| --- | --- | --- |
| `@flamingo-stack/openframe-frontend-core` | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` | Provides Platform Identity and related frontend-core utilities |

The module imports the `PlatformName` type from the library's platform types. Runtime behavior is otherwise self-contained: the identity tables, color stems, token maps, and derivation functions are defined in the module itself.

## Architecture Overview

Platform Identity uses a layered model. Platform names and brand records are the authoritative inputs. Color stems then resolve to ODS token names and static Tailwind class strings. Separate derivations produce CSS variable references and hex values for consumers that cannot use CSS expressions.

```mermaid
flowchart TD
    Platform["Platform Name"] --> Display["Display Name Maps"]
    Platform --> Copy["Description and Slogan Maps"]
    Platform --> Brand["Platform Brand Record"]
    Brand --> Stems["Accent and Secondary Stems"]
    Stems --> Tokens["ODS Stem Tokens"]
    Stems --> Classes["Static ODS Tailwind Classes"]
    Tokens --> Variables["ODS CSS Variable Names"]
    Variables --> References["CSS var Values"]
    Brand --> Hex["Platform Hex Color Mirror"]
    Display --> Presentation["Presentation Metadata"]
    Copy --> Presentation
    Classes --> Presentation
    References --> Presentation
    Hex --> Presentation
```

### Source-of-Truth Boundaries

The module deliberately separates values by how they are consumed:

1. `platformDisplayNames`, `platformShortNames`, `platformDescriptions`, and `platformSlogans` hold human-readable identity.
2. `PLATFORM_BRAND` assigns an accent stem and a secondary or link stem to every known `PlatformName`.
3. `ODS_STEM_TOKENS` owns the spelling of ODS token names without the `--ods-` prefix.
4. `ODS_STEM_CLASSES` owns literal Tailwind class strings. Literal strings are required so Tailwind's source scanner can retain the classes.
5. `platformHexColors` mirrors accent colors for database defaults and other JavaScript-value consumers.
6. `PLATFORM_SURFACE` and `PLATFORM_THEME` define the shared dark surface used by all current platforms.

The module maintains two accepted copies of color decisions: the derived brand and token model, and the hand-typed hex mirror. The source states that parity tests compare these values with the platform blocks in `ods-colors.css`.

## Platform Identity Data

### Company and Product Names

The module defines the company name as `flamingo` and the legal entity as `Flamingo AI, Inc.`. These are intentionally different values: the former is used for person-facing product copy, while the latter is reserved for legal, licensing, installer, contract, and structured-data contexts.

`BRAND_PRODUCT_NAMES` derives product names from the company name and currently includes:

- `flamingo Code Review`
- `flamingo Code Graph`
- `flamingo Code Documentation`
- `flamingo Preview`

Hub names are also derived from the company name, producing names such as `flamingo Marketing Hub` and `flamingo Coding Hub`.

### Display Names and Short Names

`platformDisplayNames` contains the canonical human-readable name for each supported platform:

| Platform | Display Name | Short Name Behavior |
| --- | --- | --- |
| `openmsp` | OpenMSP | Falls back to display name |
| `opensec` | OpenSec | Falls back to display name |
| `openframe` | OpenFrame | Falls back to display name |
| `flamingo` | flamingo | Falls back to display name |
| `marketing-hub` | flamingo Marketing Hub | Falls back to display name |
| `product-hub` | flamingo Product Hub | Falls back to display name |
| `revenue-hub` | flamingo Revenue Hub | Falls back to display name |
| `people-hub` | flamingo People Hub | Falls back to display name |
| `coding-hub` | flamingo Coding Hub | Falls back to display name |
| `security-hub` | flamingo Security Hub | Falls back to display name |
| `investment-hub` | flamingo Investment Hub | Falls back to display name |
| `company-hub` | flamingo Company Hub | Falls back to display name |
| `tmcg` | TMCG | Falls back to display name |
| `mlg` | Major League GitHub | MLG |
| `universal` | Universal | Falls back to display name |

`platformShortNames` is intentionally sparse. `getPlatformShortName` uses an override only when one exists; otherwise it returns the display name. This prevents duplicate entries whose short name is identical to the display name.

### Descriptions and Slogans

Descriptions and slogans are keyed by platform string. Known entries describe the MSP directory, OpenFrame, flamingo, TMCG, Major League GitHub, and the universal surface. Unknown values fall back to the input platform name, allowing callers to render a deterministic label rather than receiving `undefined`.

## Color Stem System

`OdsColorStem` is the semantic color vocabulary used by the module. It includes four flamingo brand stems, one Open stem, three attention states, and two text neutrals:

- `flamingo-pink`
- `flamingo-cyan`
- `flamingo-orange`
- `flamingo-violet`
- `open-yellow`
- `success`
- `warning`
- `error`
- `text-primary`
- `text-secondary`

The stem is intentionally more stable than an implementation-specific token name. `ODS_STEM_TOKENS` translates each stem to its ODS token:

| Stem | ODS Token |
| --- | --- |
| `flamingo-pink` | `flamingo-pink-base` |
| `flamingo-cyan` | `flamingo-cyan-base` |
| `flamingo-orange` | `flamingo-orange-base` |
| `flamingo-violet` | `flamingo-violet-base` |
| `open-yellow` | `open-yellow-base` |
| `success` | `attention-green-success` |
| `warning` | `attention-yellow-warning` |
| `error` | `attention-red-error` |
| `text-primary` | `system-greys-white` |
| `text-secondary` | `system-greys-grey` |

`ODS_STEM_CLASSES` maps each stem to four static class forms: text, background, soft background, and soft border. The soft variants use ten percent and thirty percent opacity suffixes respectively.

## Platform Brand Assignments

`PLATFORM_BRAND` assigns both the primary accent and the secondary or link color to every known platform.

| Platform Group | Accent Stem | Secondary Stem |
| --- | --- | --- |
| OpenMSP, OpenSec | `open-yellow` | `open-yellow` |
| OpenFrame | `open-yellow` | `flamingo-cyan` |
| flamingo, TMCG, Marketing Hub | `flamingo-pink` | `flamingo-pink` |
| Product Hub | `success` | `success` |
| Revenue Hub | `warning` | `warning` |
| People Hub | `flamingo-cyan` | `flamingo-cyan` |
| Coding Hub | `text-primary` | `text-primary` |
| Security Hub | `flamingo-orange` | `flamingo-orange` |
| Investment Hub | `flamingo-violet` | `flamingo-violet` |
| Company Hub | `error` | `error` |
| Major League GitHub | `flamingo-pink` | `flamingo-cyan` |
| Universal | `text-secondary` | `text-secondary` |

The universal row is also the fallback brand. Consequently, an unknown platform receives the neutral `text-secondary` accent and secondary stem instead of causing a lookup failure.

## Theme and Surface

All current platforms use the shared dark theme. The module keeps this as one constant, `PLATFORM_THEME`, rather than repeating a per-platform theme field that currently has no variation.

`PLATFORM_SURFACE` defines:

- Background: `system-greys-background`
- Text: `system-greys-white`

The related background and text variable helpers produce `--ods-system-greys-background` and `--ods-system-greys-white`. These helpers are part of the implementation even though they are not included in the supplied core-component index.

## Public API Reference

### Presentation Functions

| Function | Behavior |
| --- | --- |
| `getPlatformDisplayName(platformName)` | Returns the canonical display name or the input value for an unknown platform |
| `getPlatformShortName(platformName)` | Returns a configured compact name, otherwise the display name |
| `getPlatformDescription(platformName)` | Returns configured descriptive copy or the input value |
| `getPlatformSlogan(platformName)` | Returns configured slogan copy or the input value |

### Brand and Token Functions

| Function | Behavior |
| --- | --- |
| `getPlatformBrand(platformName)` | Returns the platform brand row, falling back to `universal` |
| `platformAccentToken(platformName)` | Resolves the accent stem to an ODS token name |
| `platformSecondaryToken(platformName)` | Resolves the secondary stem to an ODS token name |
| `platformAccentVarName(platformName)` | Produces a `--ods-...` CSS variable name for the accent |
| `platformSecondaryVarName(platformName)` | Produces a `--ods-...` CSS variable name for the secondary color |
| `getPlatformAccentColor(platformName)` | Produces a `var(--ods-...)` accent value |
| `getPlatformSecondaryColor(platformName)` | Produces a `var(--ods-...)` secondary value |
| `getPlatformBrandClasses(platformName)` | Returns accent text, background, soft background, soft border, and secondary text classes |
| `getPlatformColor(platformName)` | Returns the platform accent background class, or the universal class |

### Hex Color Functions

| Function | Behavior |
| --- | --- |
| `getDefaultColorForPlatform(platformName)` | Returns the hand-typed accent hex value or universal gray `#888888` |

The `platformHexColors` table contains the following important values: Open platforms use `#ffc008`, flamingo-family platforms use `#f357bb`, Product Hub uses `#5ea62e`, Revenue Hub uses `#e1b32f`, People Hub uses `#5efaf0`, Security Hub uses `#ff8a3d`, Investment Hub uses `#a78bfa`, Company Hub uses `#f36666`, Coding Hub uses `#fafafa`, and Universal uses `#888888`.

## Request and Data Flow

A typical consumer begins with a platform identifier and chooses the output representation appropriate to its rendering boundary.

```mermaid
sequenceDiagram
    participant Consumer as "Application Consumer"
    participant Identity as "Platform Identity"
    participant Maps as "Identity Maps"
    participant Output as "CSS or Metadata Output"
    Consumer->>Identity: Request platform presentation or color
    Identity->>Maps: Resolve platform row and fallback
    Maps-->>Identity: Return display, brand, token, or hex data
    Identity->>Output: Derive classes, CSS variable, or metadata value
    Output-->>Consumer: Provide stable platform-specific result
```

For example, a component can use the class-oriented API, while manifest generation can use the CSS variable or hex-oriented API. Both consumers start from the same `PLATFORM_BRAND` row and therefore remain consistent.

## Fallback and Unknown-Platform Behavior

The module uses two fallback strategies:

- **Text fallback**: name, description, and slogan functions return the input string when no known entry exists.
- **Brand fallback**: brand and color functions use the `universal` brand row or universal hex value.

This distinction is useful operationally. Unknown content can preserve its source label, while unknown visual identity remains neutral and safe rather than accidentally inheriting a more specific platform's brand.

```mermaid
flowchart TD
    Input["Platform Identifier"] --> Known{{"Known Platform?"}}
    Known -->|"Yes"| Row["Use Platform Row"]
    Known -->|"No"| TextFallback["Return Input for Text"]
    Known -->|"No"| Universal["Use Universal Brand and Color"]
    Row --> Derived["Derive Requested Output"]
    Universal --> Derived
    TextFallback --> TextOutput["Presentation Text"]
    Derived --> VisualOutput["Visual or Metadata Output"]
```

## Integration Guidance

### Choosing an API

- Use display and short-name functions for navigation, manifests, JSON-LD alternate names, and headings.
- Use description and slogan functions for platform summaries and marketing or hub metadata.
- Use `getPlatformBrandClasses` when rendering Tailwind-based UI.
- Use `getPlatformAccentColor` or `getPlatformSecondaryColor` when a configuration object needs CSS `var(...)` values.
- Use `getDefaultColorForPlatform` when a consumer requires a concrete JavaScript hex string, such as a database default or a non-CSS metadata generator.
- Use the token and variable helpers when integrating with ODS-aware CSS or theme configuration.

### Avoiding Drift

Do not add a platform-specific color or display-name map in a downstream component. Extend this module first, then consume the derived function or table. When adding a new platform, update the complete identity set as applicable:

1. `platformDisplayNames`
2. `platformDescriptions` and `platformSlogans`
3. `PLATFORM_BRAND`
4. `platformHexColors`
5. Any parity fixtures or CSS platform blocks maintained by the library package

The source identifies tests in the library package that lock the hex mirror against `ods-colors.css`. Changes should therefore be treated as coordinated design-token changes, not local UI tweaks.

## Testing and Invariants

The implementation establishes several invariants worth preserving:

- Every `PlatformName` has a `PLATFORM_BRAND` entry.
- Every brand stem resolves through `ODS_STEM_TOKENS` and `ODS_STEM_CLASSES`.
- Static Tailwind class literals remain in source so they are discoverable by the scanner.
- Platform hex values mirror the corresponding accent color decisions.
- Unknown platform inputs remain renderable through text and universal-brand fallbacks.
- Platform Identity remains JSX-free and has no runtime dependency on React or icon components.
- Current platforms share the dark theme and the declared dark surface tokens.

## Operational Considerations

Platform Identity is a library-owned module, not an application route or service endpoint. Its behavior is deterministic and synchronous. There is no network request, browser storage, asynchronous initialization, or mutable runtime registry in the supplied implementation.

Because the module is imported by both browser-facing and server-only code, keep future additions compatible with those environments. In particular, avoid introducing browser globals, JSX, framework-specific imports, or code that forces consumers to load the complete frontend component graph.

## Summary

Platform Identity consolidates the platform vocabulary and visual system used by OpenFrame OSS Frontend. Its brand records are the central input; ODS tokens, Tailwind classes, CSS variable references, presentation strings, and hex values are derived outputs. The universal fallback and explicit parity expectations make the module resilient for unknown platform identifiers while protecting the consistency of known platform branding.
