# Utils Os Utils

The Utils Os Utils module provides the normalization and classification boundary for operating-system values used by OpenFrame frontend applications. It converts raw API or device strings into the shared operating-system vocabulary, exposes presentation metadata such as labels and icons, maps operating-system types to platform identifiers, and supports platform checks.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source file is [os-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/os-utils.ts).

## Module Scope

Utils Os Utils is a small, pure utility layer. It does not fetch data, mutate application state, access browser storage, or render UI directly. Instead, it coordinates two shared OS metadata sources:

- The OS type definitions provide canonical IDs, display metadata, aliases, icons, and platform IDs.
- The platform option type describes the platform identity used for cross-referencing and filtering.

The current shared OS vocabulary contains `WINDOWS`, `MACOS`, and `LINUX`. Their display labels are Windows, macOS, and Linux respectively.

## Responsibilities

| Responsibility | Public API | Result |
|---|---|---|
| Normalize raw OS names | `normalizeOSType` | A canonical OS ID or `undefined` |
| Resolve a display label | `getOSLabel` | A human-readable label or a fallback string |
| Resolve an icon | `getOSIcon` | An SVG component or `undefined` |
| Resolve complete metadata | `getOSTypeDefinition` | An OS definition or `undefined` |
| Map an OS to a platform | `getOSPlatformId` | An `OSPlatformId` or `undefined` |
| Compare an OS with a platform | `isOSPlatform` | A boolean match result |

The generated core-component inventory explicitly identifies `getOSPlatformId`, `getOSTypeDefinition`, and `isOSPlatform`. The same source file also contains `normalizeOSType`, `getOSLabel`, and `getOSIcon`, which are supporting functions used by those core operations and are part of the module's observable behavior.

## Architecture Overview

Utils Os Utils is an adapter between untrusted or inconsistent OS strings and shared canonical metadata. The utility functions remain stateless and delegate the canonical vocabulary to the OS type definitions.

```mermaid
flowchart LR
    RawInput["Raw OS string"] --> Normalizer["normalizeOSType"]
    Normalizer --> Canonical["Canonical OS ID"]
    Canonical --> Labels["osLabels"]
    Canonical --> Definitions["OS_TYPES definitions"]
    Definitions --> Presentation["Label and icon metadata"]
    Definitions --> Platform["OSPlatformId"]
    Platform --> Comparison["isOSPlatform"]
```

## Shared Types and Metadata

### Canonical OS Types

The shared OS type values are:

| Canonical ID | Display label | Typical aliases or inputs |
|---|---|---|
| `WINDOWS` | Windows | `windows`, Windows version strings |
| `MACOS` | macOS | `mac`, `mac os`, `macOS`, `Darwin` |
| `LINUX` | Linux | `linux`, `Ubuntu`, Linux distribution names |

The exact alias set is owned by the `OS_TYPES` definitions in the shared OS types module. Utils Os Utils does not duplicate that list. This keeps normalization, labels, icons, and platform mapping aligned as the supported vocabulary evolves.

Each `OSTypeDefinition` contains:

- `id`, the canonical `OSType` value.
- `label`, the display label associated with the definition.
- `value`, the source or serialized value used by the shared metadata.
- `icon`, an SVG React component for UI presentation.
- `platformId`, the cross-reference used by platform-oriented features.
- `aliases`, the alternative names accepted by normalization.

### Platform Identity

`OSPlatformId` is the platform-level identity returned by `getOSPlatformId` and accepted by `isOSPlatform`. It is intentionally separate from the canonical OS type so callers can compare device data with platform configuration without depending on the internal OS type representation.

## Normalization Pipeline

`normalizeOSType` accepts an optional string and returns a canonical OS type when the input is recognized.

The algorithm has three stages:

1. Return `undefined` for missing input.
2. Lowercase and trim the input for normalized comparisons.
3. Search aliases in two passes:
   - Exact alias or word-boundary match.
   - Partial alias match as a fallback for versioned values such as `macOS 26.0.1`.

The first pass is deliberately preferred. It prevents a short alias such as `win` from incorrectly matching a longer name such as `Darwin`.

```mermaid
flowchart TD
    Start["Receive optional OS string"] --> Present{"Input present?"}
    Present -->|"No"| Unknown["Return undefined"]
    Present -->|"Yes"| Prepare["Lowercase and trim input"]
    Prepare --> Exact["Check exact aliases and word boundaries"]
    Exact --> ExactMatch{"Match found?"}
    ExactMatch -->|"Yes"| Canonical["Return canonical OSType"]
    ExactMatch -->|"No"| Partial["Check partial aliases"]
    Partial --> PartialMatch{"Match found?"}
    PartialMatch -->|"Yes"| Canonical
    PartialMatch -->|"No"| Unknown
```

### Matching Behavior

The matching rules make the utility tolerant of values from APIs, device inventory, and operating-system reporting tools:

- Matching is case-insensitive.
- Leading and trailing whitespace is ignored for normalized comparisons.
- Exact aliases are accepted.
- Word-boundary matching accepts phrases such as `mac os` without matching an alias embedded inside an unrelated word.
- Partial matching handles version suffixes and distribution names when an alias is present.
- Unknown strings remain unknown rather than being forced into a category.

Because the fallback pass uses substring matching, callers should treat the alias table as the source of truth and avoid adding overly broad aliases.

## Public API

### `normalizeOSType`

```typescript
normalizeOSType(osType?: string): OSType | undefined
```

Use this function when a caller needs the canonical OS ID. It is the foundation for the label, icon, definition, and platform helpers.

Examples of documented behavior:

```typescript
normalizeOSType('windows') // 'WINDOWS'
normalizeOSType('Darwin') // 'MACOS'
normalizeOSType('Ubuntu') // 'LINUX'
normalizeOSType('macOS 26.0.1') // 'MACOS', when the shared aliases include macOS
normalizeOSType(undefined) // undefined
```

### `getOSLabel`

```typescript
getOSLabel(osType?: string): string
```

`getOSLabel` normalizes the input and looks up the canonical label in `osLabels`. Missing input returns `Unknown`. An unrecognized, non-empty input is returned unchanged so a UI can preserve useful source information instead of hiding it.

This behavior gives callers a stable presentation path:

```mermaid
flowchart LR
    Input["OS input"] --> LabelHelper["getOSLabel"]
    LabelHelper --> Normalize["normalizeOSType"]
    Normalize --> Known{"Known OS?"}
    Known -->|"Yes"| SharedLabel["Canonical label from osLabels"]
    Known -->|"No"| Fallback["Original input or Unknown"]
```

### `getOSIcon`

```typescript
getOSIcon(osType?: string): React.ComponentType<React.SVGProps<SVGSVGElement>> | undefined
```

`getOSIcon` resolves the canonical OS type and returns the icon component from its `OSTypeDefinition`. It returns `undefined` when the input is absent, cannot be normalized, or has no matching definition.

The helper returns a component reference rather than rendering it. This keeps rendering decisions with the consuming component and allows callers to supply size, color, accessibility, and layout props.

### `getOSTypeDefinition`

```typescript
getOSTypeDefinition(osType?: string): OSTypeDefinition | undefined
```

`getOSTypeDefinition` is the metadata lookup primitive. It first normalizes the input and then finds the corresponding entry in `OS_TYPES`. Consumers that need more than one property should prefer this helper over separately resolving labels, icons, and platform IDs.

Returned metadata can include the canonical ID, display label, serialized value, icon component, platform ID, and aliases.

### `getOSPlatformId`

```typescript
getOSPlatformId(osType?: string): OSPlatformId | undefined
```

`getOSPlatformId` maps an arbitrary OS string to the `platformId` stored in its canonical definition. It returns `undefined` when the OS cannot be normalized or no definition exists.

This is the cross-reference boundary between OS type data and platform-specific configuration. It avoids making callers understand how raw values, aliases, and canonical IDs are represented.

### `isOSPlatform`

```typescript
isOSPlatform(deviceOS?: string, targetPlatform?: OSPlatformId): boolean
```

`isOSPlatform` checks whether a device OS belongs to a requested platform. It returns `false` when either argument is missing. Otherwise, it resolves the device OS through `getOSPlatformId` and compares the result with `targetPlatform`.

Examples of documented behavior:

```typescript
isOSPlatform('Darwin', 'darwin') // true
isOSPlatform('Windows 10', 'windows') // true
isOSPlatform('Ubuntu', 'linux') // true
isOSPlatform(undefined, 'linux') // false
```

## Data Flow Through Platform Matching

The most common end-to-end use case is filtering or classifying a device. The raw device value is normalized first, then resolved to shared metadata, and finally compared by platform ID.

```mermaid
sequenceDiagram
    participant Device as Device data
    participant Utils as Utils Os Utils
    participant Types as Shared OS metadata
    participant Consumer as Device or filter consumer
    Device->>Utils: Provide raw OS string
    Utils->>Types: Resolve aliases in OS_TYPES
    Types-->>Utils: Return canonical definition
    Utils->>Types: Read platformId
    Types-->>Utils: Return OSPlatformId
    Utils-->>Consumer: Return platform match or metadata
```

## Usage Guidance

### Choose the Narrowest Helper

- Use `normalizeOSType` when business logic needs the canonical OS enum.
- Use `getOSLabel` for user-facing text.
- Use `getOSIcon` when a view needs only the icon component.
- Use `getOSTypeDefinition` when several metadata fields are needed.
- Use `getOSPlatformId` when interoperating with platform configuration.
- Use `isOSPlatform` for a direct boolean filter or guard.

### Preserve Unknown Values

Unknown values are expected at integration boundaries. Do not assume every device reports a supported OS name. Use the `undefined` results from the lookup helpers to choose an explicit fallback, and use `getOSLabel` when preserving the original non-empty value is useful to users.

### Keep Classification Centralized

Do not duplicate alias checks in feature modules. Centralizing classification in Utils Os Utils ensures that device lists, filters, badges, selectors, and platform-specific controls interpret OS values consistently.

### Do Not Use Icon Resolution as Classification

An absent icon does not necessarily express a business rule. Use `normalizeOSType`, `getOSTypeDefinition`, or `getOSPlatformId` for classification. Use `getOSIcon` only for presentation.

## Error and Fallback Semantics

The module uses non-throwing lookups:

| Condition | `normalizeOSType` | Label | Icon | Definition | Platform | Match |
|---|---|---|---|---|---|---|
| Missing input | `undefined` | `Unknown` | `undefined` | `undefined` | `undefined` | `false` |
| Unknown non-empty input | `undefined` | Original input | `undefined` | `undefined` | `undefined` | `false` |
| Recognized input | Canonical ID | Shared label | Icon component | Full definition | Platform ID | Comparison result |

This makes the helpers safe for optional API fields and incomplete device records. It also means callers should not use exceptions as the normal control flow for unsupported operating systems.

## Dependency Relationships

The source file imports the shared OS type definitions and the `OSPlatformId` type. The dependency direction is intentionally one-way: Utils Os Utils consumes canonical metadata and does not define a second OS registry.

```mermaid
flowchart TD
    TypeDefinitions["OS type values and definitions"] --> OsUtils["Utils Os Utils"]
    PlatformTypes["OS platform identity"] --> OsUtils
    OsUtils --> DeviceFeatures["Device classification"]
    OsUtils --> FilterFeatures["Platform filters"]
    OsUtils --> PresentationFeatures["OS labels and icons"]
```

At runtime, the module is part of the `@flamingo-stack/openframe-frontend-core` package at the version consumed by this repository. The package supplies the shared implementation; application modules call the exported helpers rather than reimplementing OS parsing.

## Testing Considerations

Tests for this module should cover both canonical results and boundary behavior:

- Case-insensitive input such as `windows` and `WINDOWS`.
- Leading and trailing whitespace.
- Known aliases such as `Darwin` and `Ubuntu`.
- Versioned values such as `Windows 10` and `macOS 26.0.1`.
- The distinction between word-boundary and partial matching.
- Missing input and unknown strings.
- Label fallback for unknown non-empty input.
- Icon and definition lookup for recognized and unrecognized values.
- Platform mapping for each canonical OS.
- False results when either argument to `isOSPlatform` is missing.
- A mismatch between two valid platform identifiers.

A useful test structure treats `normalizeOSType` as the classification unit and verifies that the other helpers consistently build on its result.

## Operational Summary

Utils Os Utils is the frontend's OS interpretation boundary. It accepts inconsistent external strings, resolves them against shared aliases, exposes canonical and presentation-friendly forms, and provides platform-level comparisons. Its pure, non-throwing design makes it suitable for device tables, OS badges, platform filters, and other UI features that must tolerate incomplete or versioned operating-system data.
