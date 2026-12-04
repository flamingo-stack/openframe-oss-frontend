# Utils Platform Config

The Utils Platform Config module centralizes platform-specific icon rendering and converts platform configuration records into selector-ready options. It provides a consistent visual language for platform choices across filters, administrative selectors, and other UI surfaces while keeping platform branding rules in the platform identity utilities.

The module is implemented in the OpenFrame frontend core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The implementation source is [`platform-config.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/platform-config.tsx).

## Responsibilities

The module has four closely related responsibilities:

- Maintain the supported platform-to-icon mapping in `platformIcons`.
- Render platform marks with the correct size and platform accent class.
- Provide fallback behavior for unknown platform names.
- Adapt `PlatformConfig` records into the `SelectableOption` shape expected by selector components.

It does not define the platform catalog, brand colors, or icon artwork. Those concerns are delegated to the platform type definitions, platform identity helpers, and the shared `PlatformMark` icon loader.

## Architecture Overview

```mermaid
flowchart LR
    Config["PlatformConfig records"] --> Transform["transformPlatformConfigsToOptions"]
    Transform --> Options["SelectableOption records"]
    Name["Platform name"] --> Lookup["Platform icon lookup"]
    Lookup --> Render["renderPlatformIcon"]
    Render --> Mark["PlatformMark"]
    Render --> Brand["getPlatformBrandClasses"]
    Brand --> Accent["Accent text or background class"]
    Mark --> Icon["Rendered platform icon"]
    Accent --> Icon
```

At runtime, callers either request an icon directly by platform name or pass platform configuration records through the transformation function. Both paths converge on the same icon-rendering convention, so icon size and accent treatment remain consistent.

## Core Components

### `platformIcons`

`platformIcons` is a `Record<PlatformName, React.ReactNode>` containing the standard platform icons. Each entry is created through the internal renderer with a `5x5` size class. The mapping includes the following platform names:

- `openframe`
- `openmsp`
- `flamingo`
- `marketing-hub`
- `product-hub`
- `revenue-hub`
- `people-hub`
- `coding-hub`
- `security-hub`
- `company-hub`
- `tmcg`
- `mlg`
- `universal`

The values are React nodes rather than component factories. This makes the mapping convenient for option objects and other APIs that accept an already-renderable icon value.

### `renderPlatformIcon`

`renderPlatformIcon` is the internal rendering primitive. It creates a `PlatformMark` element and combines the requested size classes with the platform's accent text class using `cn`.

The renderer accepts a string rather than the narrower `PlatformName` type. This is important for the small-icon and component helpers, which can receive values from runtime data. The icon loader is responsible for selecting the mark, while `getPlatformBrandClasses(platformName).accentText` applies the single-color brand tint.

### `transformPlatformConfigsToOptions`

`transformPlatformConfigsToOptions` maps each `PlatformConfig` into a selector option:

| Source field | Option field | Purpose |
| --- | --- | --- |
| `id` | `id` | Preserves the database UUID used for matching and selection. |
| `name` | `name` | Preserves the platform enum value. |
| `display_name` | `displayName` | Provides human-readable selector text. |
| `description` | `description` | Carries explanatory platform text. |
| `getPlatformIcon(name)` | `icon` | Supplies the standard platform icon. |
| Platform brand classes | `color` | Supplies the platform accent background class. |

The function preserves input order and returns one option for every input configuration. It does not filter, sort, deduplicate, or mutate the source array.

### `getPlatformIcon`

`getPlatformIcon` returns the standard `5x5` icon for a platform name. Known names use the corresponding entry in `platformIcons`. Unknown names fall back to the `universal` icon instead of returning an empty value.

This fallback is useful when a platform is introduced in backend data before the frontend's typed mapping has been updated. It also prevents selector rows from losing their visual affordance when runtime data is broader than the current `PlatformName` union.

### `getSmallPlatformIcon`

`getSmallPlatformIcon` renders a `4x4` platform icon and adds `flex-shrink-0`. It is intended for compact filter controls and other constrained layouts where the icon must retain its dimensions while adjacent text changes size.

Unlike `getPlatformIcon`, this helper renders directly from the supplied name. Its branding and mark selection therefore follow the same runtime path as the other helpers, but it does not use the prebuilt `platformIcons` node map.

### `getPlatformIconComponent`

`getPlatformIconComponent` renders a platform icon for administrative and selector surfaces. Its default size is `6x6`, and callers can provide a custom class string when the standard size is not appropriate.

The helper returns a `React.ReactNode`, allowing callers to place it directly into option or component props without knowing about `PlatformMark` or the brand-class implementation.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Caller as "UI caller"
    participant Utils as "Utils Platform Config"
    participant Brand as "Platform identity"
    participant Mark as "Platform mark loader"
    Caller->>Utils: Request icon or transform config
    Utils->>Brand: Resolve accent class
    Brand-->>Utils: Return brand class
    Utils->>Mark: Create PlatformMark with platform and size
    Mark-->>Utils: Return renderable mark
    Utils-->>Caller: Return icon or selector option
```

For a direct icon request, the module resolves the mark and accent class before returning the React node. For a transformed configuration, the same process is performed while constructing the option's `icon` and `color` fields.

## Selector Option Transformation

```mermaid
flowchart TD
    Start["PlatformConfig array"] --> Iterate["Iterate in input order"]
    Iterate --> Identity["Copy id and platform name"]
    Identity --> CopyText["Copy display name and description"]
    CopyText --> Icon["Resolve standard platform icon"]
    Icon --> Color["Resolve accent background class"]
    Color --> Option["Create SelectableOption"]
    Option --> More{{"More configurations?"}}
    More -->|"Yes"| Iterate
    More -->|"No"| Result["Return options array"]
```

The transformation is intentionally shallow. It creates new option objects but reuses the source values for identifiers, names, descriptions, and the icon node returned by the icon helper.

## Dependencies and Boundaries

```mermaid
flowchart TD
    PlatformTypes["PlatformConfig and PlatformName"] --> Module["Utils Platform Config"]
    Selectable["SelectableOption type"] --> Module
    ClassNames["cn class combiner"] --> Module
    Identity["Platform identity helpers"] --> Module
    IconLoader["PlatformMark icon loader"] --> Module
    Module --> Consumers["Filters and selectors"]
```

### Platform Types

`PlatformConfig` supplies the configuration shape consumed by the transformation function. Its `id`, `name`, `display_name`, and `description` fields are mapped without additional validation. `PlatformName` constrains the static `platformIcons` mapping.

### `PlatformMark`

`PlatformMark` owns the convention for which visual mark corresponds to each platform. This module does not duplicate that convention; it only supplies the platform name and layout classes.

### Platform Identity Helpers

`getPlatformBrandClasses` supplies semantic brand classes. The module uses the `accentText` class for icon tinting and the `accentBg` class for the selector option's `color` field. This keeps branding decisions in one shared identity layer rather than embedding color values in icon logic.

### `cn`

`cn` combines the caller's size and layout classes with the platform accent class. This allows custom icon classes to coexist with the standard brand treatment.

### Selector Consumers

The returned options conform to the shared `SelectableOption` type used by feature and selector components. This module does not render a selector itself and does not control selection state, filtering, or persistence.

## Data And Fallback Behavior

```mermaid
flowchart LR
    Input["Runtime platform name"] --> Known{{"Known platform?"}}
    Known -->|"Yes"| KnownIcon["Mapped platform mark"]
    Known -->|"No"| Universal["Universal platform mark"]
    KnownIcon --> Tint["Apply platform accent class"]
    Universal --> Tint
    Tint --> Output["Return React node"]
```

The standard lookup path uses a type assertion when indexing `platformIcons`, because callers supply a runtime string while the map is keyed by the narrower `PlatformName` union. If the lookup misses, `getPlatformIcon` explicitly returns `platformIcons.universal`.

The size-specific helpers use `renderPlatformIcon` directly. Consequently, they still produce a renderable mark and apply an accent class for arbitrary runtime names, while the exact mark-selection behavior remains centralized in `PlatformMark`.

## Usage Patterns

### Render A Standard Icon

```typescript
import { getPlatformIcon } from '@flamingo-stack/openframe-frontend-core';

const icon = getPlatformIcon(platformName);
```

Use this when a consumer needs the module's default `5x5` icon node.

### Render A Compact Filter Icon

```typescript
import { getSmallPlatformIcon } from '@flamingo-stack/openframe-frontend-core';

const icon = getSmallPlatformIcon(platformName);
```

Use this for compact controls where the icon should not shrink alongside the label.

### Build Selector Options

```typescript
import { transformPlatformConfigsToOptions } from '@flamingo-stack/openframe-frontend-core';

const options = transformPlatformConfigsToOptions(platformConfigs);
```

The resulting options retain database identifiers for selection matching and include display metadata, icon content, and platform color information.

## Operational Considerations

- Add a platform to the typed platform model and the `platformIcons` mapping when introducing a new statically supported platform.
- Keep mark-selection rules in `PlatformMark`; do not duplicate icon conventions in this module.
- Keep brand colors in the platform identity helpers so icon tinting and selector colors remain aligned.
- Treat `getPlatformIcon`'s universal fallback as intentional compatibility behavior, not as validation of an unknown platform.
- Remember that `transformPlatformConfigsToOptions` does not sort or validate records. Callers that require ordering or validation must perform those steps before transformation.
- Preserve the database `id` separately from the platform `name`; the option contract uses the UUID for matching and the enum-like name for presentation and downstream behavior.

## Summary

Utils Platform Config is a small adapter layer between platform identity data and frontend presentation. It centralizes icon sizing, brand tinting, fallback rendering, and selector-option construction. Its design keeps visual conventions in shared dependencies while giving callers simple functions for standard, compact, and configurable platform icons.
