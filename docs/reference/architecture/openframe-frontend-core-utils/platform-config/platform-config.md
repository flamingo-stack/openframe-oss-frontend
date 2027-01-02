# Platform Config

The Platform Config module centralizes platform selection and icon rendering for the OpenFrame frontend. It converts persisted platform configuration records into selector-ready options, provides consistent platform marks at several sizes, and applies platform-specific accent styling. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the web application.

## Module Source

The module is implemented in [`platform-config.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/platform-config.tsx) in the OpenFrame OSS Library. This frontend consumes the package from the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose And Responsibilities

Platform Config has four closely related responsibilities:

- Maintain the standard icon map for the supported `PlatformName` values.
- Render platform marks with the requested size and the platform accent text class.
- Convert `PlatformConfig` records into generic `SelectableOption` records for administrative and selector UI.
- Build filter and dropdown options with an explicit `All Platforms` entry.

The module is a presentation and transformation boundary. It does not fetch platform records, persist selections, or decide which platforms are configured. Callers provide the platform configuration list and receive React nodes or option objects suitable for rendering.

## Architecture Overview

```mermaid
flowchart LR
    Config["PlatformConfig records"] --> Transform["transformPlatformConfigsToOptions"]
    Config --> Options["platformOptionsOf"]
    Name["Platform name"] --> Icon["getPlatformIcon"]
    Name --> Small["getSmallPlatformIcon"]
    Name --> Component["getPlatformIconComponent"]
    Transform --> Selectable["SelectableOption records"]
    Options --> Filter["Platform filter options"]
    Icon --> Mark["PlatformMark"]
    Small --> Mark
    Component --> Mark
    Mark --> Identity["Platform brand classes"]
    Identity --> Styled["Accented platform mark"]
```

The module delegates two concerns to neighboring utilities from the same shared package:

- `PlatformMark` supplies the visual mark and is loaded from the shared icon-loading component.
- `getPlatformBrandClasses` supplies the platform accent classes used for icon text and selector backgrounds.

Platform Config only chooses the mark size and composes those shared primitives; it does not define the mark artwork or brand palette.

## Public Components And Data Contracts

### `platformIcons`

`platformIcons` is a `Record<PlatformName, React.ReactNode>` containing one 5-by-5 icon for each statically supported platform name. The map includes the following keys:

- `openframe`
- `openmsp`
- `opensec`
- `flamingo`
- `marketing-hub`
- `product-hub`
- `revenue-hub`
- `people-hub`
- `coding-hub`
- `security-hub`
- `investment-hub`
- `company-hub`
- `tmcg`
- `mlg`
- `universal`

Each entry is created through the same internal renderer, so all mapped icons receive consistent sizing and platform accent text styling.

### `transformPlatformConfigsToOptions`

```typescript
transformPlatformConfigsToOptions(platformConfigs: PlatformConfig[]): SelectableOption[]
```

This function maps each configuration record to a generic selector option:

| Output field | Source | Role |
| --- | --- | --- |
| `id` | `platform.id` | Database identifier used for matching |
| `name` | `platform.name` | Platform enum value |
| `displayName` | `platform.display_name` | Human-readable platform name |
| `description` | `platform.description` | Supporting selector text |
| `icon` | `getPlatformIcon(platform.name)` | Standard 5-by-5 platform mark |
| `color` | Platform brand accent background class | Selector color treatment |

The transformation preserves the input order. It also preserves the distinction between the database identifier and the platform enum: `id` is intended for record matching, while `name` identifies the platform itself.

### `getPlatformIcon`

```typescript
getPlatformIcon(platformName: string): React.ReactNode
```

Returns the mapped 5-by-5 icon for a recognized platform name. Unknown names fall back to the `universal` icon rather than returning an empty value. This makes the function safe for display paths where data may contain a platform value that is newer than the locally installed icon map.

### `getSmallPlatformIcon`

```typescript
getSmallPlatformIcon(platformName: string): React.ReactNode
```

Returns a platform mark sized for compact filter controls. The renderer applies `h-4 w-4 flex-shrink-0`, which keeps the icon compact and prevents flex layouts from shrinking it unexpectedly. Unlike `getPlatformIcon`, this function renders the requested name directly through `PlatformMark`, while still applying the platform accent class.

### `getPlatformIconComponent`

```typescript
getPlatformIconComponent(
  platformName: string,
  className: string = 'h-6 w-6',
): React.ReactNode
```

Returns a platform mark for administrative and selector components. Callers may provide a custom class string; the default size is 6-by-6. The supplied class is combined with the platform accent text class.

### `platformOptionsOf`

```typescript
platformOptionsOf(platforms: readonly PlatformConfig[]): PlatformOption[]
```

Builds the canonical platform filter list:

1. Adds `{ value: 'all', label: 'All Platforms' }` first.
2. Maps each configured platform to its `value`, `label`, and small icon.
3. Preserves the order of the supplied configuration list.

This function accepts a readonly array because it only reads configuration data. It does not mutate the input list.

## Icon Rendering Flow

All icon-producing functions ultimately use the internal `renderPlatformIcon` helper. That helper creates a `PlatformMark` element with:

- `platform`: the requested platform name;
- `className`: the caller's size/layout classes combined with `getPlatformBrandClasses(platformName).accentText`.

The icon map is initialized once from this renderer, while the small and customizable variants render on demand.

```mermaid
sequenceDiagram
    participant Caller
    participant PlatformConfig
    participant PlatformMark
    participant BrandIdentity
    Caller->>PlatformConfig: Request icon for platform name
    PlatformConfig->>BrandIdentity: Resolve accent text class
    BrandIdentity-->>PlatformConfig: Accent class
    PlatformConfig->>PlatformMark: Create mark with size and accent class
    PlatformMark-->>Caller: React node
```

## Configuration Transformation Flow

The two transformation functions serve different UI contracts:

- `transformPlatformConfigsToOptions` creates rich selector records, including identifiers, descriptions, color classes, and a standard icon.
- `platformOptionsOf` creates the narrower filter contract, including the synthetic `All Platforms` choice and compact icons.

```mermaid
flowchart TD
    Start["Configured platform records"] --> Choice{{"Which UI contract?"}}
    Choice -->|"Rich selector"| Rich["Map id, name, display name, description, icon, and color"]
    Choice -->|"Filter or dropdown"| Filter["Prepend All Platforms and map value, label, and small icon"]
    Rich --> RichResult["SelectableOption list"]
    Filter --> FilterResult["PlatformOption list"]
```

## Supported Platform Behavior

The static `platformIcons` map is typed against `PlatformName`, so adding a platform to the shared platform type requires a corresponding icon entry before the map is complete. This provides compile-time pressure to keep the icon registry aligned with the platform vocabulary.

Runtime inputs are less restrictive because the public icon helpers accept `string`. Their behavior is therefore intentionally defensive:

- `getPlatformIcon` uses the universal icon for an unmapped name.
- `getSmallPlatformIcon` and `getPlatformIconComponent` still ask `PlatformMark` to render the supplied name, allowing the shared loader to determine how that name is handled.
- Brand styling is resolved through the shared platform identity utility rather than duplicated in this module.

## Dependency Relationships

```mermaid
flowchart TD
    Module["Platform Config"] --> Types["PlatformConfig, PlatformName, PlatformOption"]
    Module --> Selectable["SelectableOption"]
    Module --> Mark["PlatformMark"]
    Module --> Classes["getPlatformBrandClasses"]
    Module --> ClassNames["cn"]
    Types --> Contracts["Shared platform contracts"]
    Mark --> Icons["Shared icon loading"]
    Classes --> Identity["Shared platform identity"]
    ClassNames --> Styling["Class name composition"]
```

The direct dependencies are:

- React's `createElement` and `React.ReactNode` for constructing and typing returned nodes.
- `PlatformMark` for platform artwork.
- `SelectableOption` for rich selector output.
- `PlatformConfig`, `PlatformName`, and `PlatformOption` for platform data contracts.
- `cn` for combining CSS class names.
- `getPlatformBrandClasses` for accent text and background classes.

No network, storage, or state-management dependency appears in the module. Configuration retrieval and selection state belong to callers, such as platform configuration hooks and UI components.

## Typical Usage Patterns

### Rich Selector Options

Use `transformPlatformConfigsToOptions` when a selector needs database matching, descriptions, and a platform color treatment.

```typescript
const options = transformPlatformConfigsToOptions(platformConfigs);
```

The returned `id` should be used when a UI control must match a persisted configuration record. The `name` and `displayName` fields remain available for platform-oriented logic and presentation.

### Filter Options

Use `platformOptionsOf` when a filter needs an explicit all-platforms state and compact icons.

```typescript
const filterOptions = platformOptionsOf(configuredPlatforms);
```

The first option is always the synthetic `all` choice. The remaining options follow the order of `configuredPlatforms`.

### Direct Icon Rendering

Use the icon helpers according to the available layout space:

```typescript
const standardIcon = getPlatformIcon(platformName);
const compactIcon = getSmallPlatformIcon(platformName);
const adminIcon = getPlatformIconComponent(platformName, 'h-7 w-7');
```

These functions return React nodes rather than URLs or raw image data, so callers can place them directly in React component trees.

## Invariants And Edge Cases

- `platformIcons` always contains the `universal` fallback entry.
- `getPlatformIcon` never returns an undefined map lookup for an unknown string.
- `platformOptionsOf` always includes `All Platforms`, even when the input array is empty.
- Input ordering is retained by both transformation functions.
- The transformation functions do not mutate platform configuration records.
- Platform color styling is derived from the shared identity configuration, keeping brand classes consistent across the application.
- Icon dimensions differ by use case: 5-by-5 for standard icons, 4-by-4 for filter controls, and 6-by-6 by default for admin or selector components.

## Extension Guidance

When introducing a new platform:

1. Add the platform to the shared `PlatformName` contract.
2. Add its mark convention to the shared `PlatformMark` loader.
3. Add the platform key to `platformIcons`.
4. Add brand identity and accent classes to the shared platform identity configuration.
5. Confirm that configuration records expose the fields expected by the transformation functions.
6. Verify rich selectors, compact filters, and custom-size admin selectors independently because they use different icon paths.

This separation keeps platform artwork, brand identity, and option shaping in their respective modules while leaving Platform Config as the integration point for application UI.

## Operational Boundaries

Platform Config does not define platform lifecycle behavior. It does not create or update platform records, fetch configuration from an API, validate permissions, or apply the selected filter to a query. Those responsibilities remain outside this utility and should be documented with the consuming hook, service, or component when available.
