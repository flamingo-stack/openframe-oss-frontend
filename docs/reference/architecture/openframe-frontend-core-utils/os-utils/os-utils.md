# Os Utils

The Os Utils module provides the normalization and classification boundary for operating-system values used by OpenFrame frontend applications. It converts raw device or API strings into the shared OS taxonomy, exposes presentation metadata such as labels and icons, maps OS types to platform identifiers, and supports platform-aware comparisons.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/os-utils.ts).

## Purpose and Scope

Os Utils keeps OS handling consistent across device lists, filters, cards, command workflows, and other UI surfaces. Callers can provide values from an API, device record, browser-derived value, or user input without first knowing whether the value is canonical, an alias, or a versioned string.

The module has four main responsibilities:

- Normalize recognized values to the shared `OSType` taxonomy.
- Resolve display and visual metadata for a normalized OS.
- Translate an OS type into an `OSPlatformId` for cross-module platform logic.
- Compare a device OS with a target platform without duplicating alias logic.

It is a pure utility layer. It does not fetch data, mutate application state, access the DOM, or perform platform detection itself.

## Architecture Overview

Os Utils sits between untrusted or variable OS strings and the shared OS metadata model. The utility functions depend on the OS definitions and platform identifier types supplied by the OpenFrame frontend core library.

```mermaid
flowchart LR
    RawInput["API or device OS string"] --> Normalizer["normalizeOSType"]
    Normalizer --> Definitions["OS_TYPES definitions"]
    Definitions --> Canonical["Canonical OSType"]
    Canonical --> Label["getOSLabel"]
    Canonical --> Icon["getOSIcon"]
    Canonical --> Definition["getOSTypeDefinition"]
    Definition --> Platform["OSPlatformId"]
    Platform --> Match["isOSPlatform"]
    PlatformTypes["OSPlatformId type"] --> Platform
```

### Dependency Boundaries

The module uses the following shared contracts:

| Dependency | Role |
| --- | --- |
| `OSType` | Canonical identifier for an operating-system family. |
| `OSTypeDefinition` | Metadata record containing the canonical ID, label, icon, platform ID, and aliases. |
| `OS_TYPES` | Ordered registry of supported OS definitions. |
| `osLabels` | Canonical display labels for recognized OS identifiers. |
| `OSPlatformId` | Cross-reference identifier used by platform-aware features. |
| React component types | Type contract for OS icon components returned by `getOSIcon`. |

The OS definition registry is the source of truth for recognition. In the supplied definitions, the supported families are macOS, Windows, and Linux. Their platform identifiers are `darwin`, `windows`, and `linux`, respectively.

## Recognition Model

`normalizeOSType` performs case-insensitive, trimmed matching against aliases. Matching occurs in two stages:

1. **Exact and word-boundary matching.** Exact aliases are checked first. A word-boundary expression then permits values such as `mac os` while avoiding accidental matches inside larger words. This ordering prevents a short alias such as `win` from incorrectly matching `darwin`.
2. **Partial matching.** If no earlier match succeeds, aliases are searched as substrings. This supports versioned values such as `macOS 26.0.1`.

The function returns `undefined` for missing or unrecognized input. It does not invent a new OS category and does not preserve a noncanonical value as a successful classification.

```mermaid
flowchart TD
    Input["Raw OS value"] --> Present{{"Value present?"}}
    Present -->|"No"| Unknown["Return undefined"]
    Present -->|"Yes"| Prepare["Lowercase and trim"]
    Prepare --> WordMatch["Check exact and word-boundary aliases"]
    WordMatch -->|"Matched"| Canonical["Return canonical OSType"]
    WordMatch -->|"No match"| Partial["Check partial aliases"]
    Partial -->|"Matched"| Canonical
    Partial -->|"No match"| Unknown
```

### Supported Alias Examples

The definition registry maps representative values as follows:

| Input examples | Canonical family | Platform ID |
| --- | --- | --- |
| `Darwin`, `macOS`, `mac os`, `OS X` | macOS | `darwin` |
| `Windows`, `win32`, `win64` | Windows | `windows` |
| `Ubuntu`, `Debian`, `Fedora`, `Arch` | Linux | `linux` |

The registry also contains additional aliases. Consumers should use the utility functions rather than reproducing or extending alias lists locally.

## Public API

The source file also contains helper exports used by the three core graph components named for this module. All functions below are documented because they form the module's observable utility surface.

### `normalizeOSType`

```typescript
function normalizeOSType(osType?: string): OSType | undefined
```

Converts a raw OS string into a canonical `OSType`. It accepts undefined input, ignores leading and trailing whitespace, and treats casing as insignificant. It returns `undefined` when the value cannot be associated with a registered OS definition.

Use this function when a caller needs a stable enum-like value for storage, branching, or subsequent metadata lookup.

### `getOSLabel`

```typescript
function getOSLabel(osType?: string): string
```

Returns the canonical display label for a recognized OS. Missing input returns `Unknown`; an unrecognized nonempty value is returned unchanged so a UI can retain useful source text rather than displaying an empty label.

For recognized values, labels come from `osLabels`, including `macOS`, `Windows`, and `Linux`.

### `getOSIcon`

```typescript
function getOSIcon(
  osType?: string,
): React.ComponentType<React.SVGProps<SVGSVGElement>> | undefined
```

Resolves the icon component associated with a recognized OS definition. It returns `undefined` for missing or unrecognized input. The return type lets React consumers render the selected SVG component while keeping icon selection centralized in the OS registry.

### `getOSTypeDefinition`

```typescript
function getOSTypeDefinition(osType?: string): OSTypeDefinition | undefined
```

Returns the complete registry entry for a recognized OS. The result includes the canonical identifier, display label, value, icon, platform ID, and aliases. This is the appropriate function when a caller needs more than one piece of OS metadata.

### `getOSPlatformId`

```typescript
function getOSPlatformId(osType?: string): OSPlatformId | undefined
```

Resolves a raw or canonical OS value to the platform identifier stored on its definition. It delegates recognition to `getOSTypeDefinition`, so callers receive the same alias and version handling as the rest of the module.

This mapping is useful when a feature uses platform-level configuration, such as platform-specific commands or filtering, while its input originates as an OS type string.

### `isOSPlatform`

```typescript
function isOSPlatform(
  deviceOS?: string,
  targetPlatform?: OSPlatformId,
): boolean
```

Returns `true` when the device OS resolves to the requested platform ID. Missing device or target values return `false`. The comparison is performed after normalization, so values such as `Darwin`, `Windows 10`, and `Ubuntu` can be compared with `darwin`, `windows`, and `linux` respectively.

## Component Interaction

The normal call path is intentionally layered: callers use a high-level operation, which reuses the same definition lookup rather than maintaining independent matching behavior.

```mermaid
sequenceDiagram
    participant Caller as "UI or feature caller"
    participant Utils as "Os Utils"
    participant Registry as "OS_TYPES registry"
    Caller->>Utils: "Pass raw OS value"
    Utils->>Registry: "Resolve aliases and definitions"
    Registry-->>Utils: "Return canonical definition or no match"
    Utils-->>Caller: "Return label, icon, platform, definition, or boolean"
```

A typical platform check therefore follows this path:

```typescript
const matchesWindows = isOSPlatform(device.os, 'windows');
const platformId = getOSPlatformId(device.os);
const label = getOSLabel(device.os);
const Icon = getOSIcon(device.os);
```

The four operations above are consistent because each uses the same registry and normalization rules. A caller should not compare the raw string directly with `windows`, `Windows`, or another spelling.

## Data and Error Semantics

| Situation | `normalizeOSType` | Metadata helpers | `isOSPlatform` |
| --- | --- | --- | --- |
| Input is missing | `undefined` | Fallback or `undefined`, depending on helper | `false` |
| Input is recognized | Canonical `OSType` | Corresponding metadata | Compares resolved platform ID |
| Input is unrecognized | `undefined` | `getOSIcon`, `getOSTypeDefinition`, and `getOSPlatformId` return `undefined`; `getOSLabel` returns original text | `false` |
| Input includes case or surrounding whitespace differences | Recognized after normalization | Same result as canonical input | Same result as canonical input |
| Input includes a supported version suffix | Usually recognized through partial matching | Same metadata as the OS family | Same platform result |

The distinction between `getOSLabel` and the other metadata helpers is deliberate. Labels are presentation-oriented and preserve unknown source text, while icon, definition, and platform lookups only return values when classification is authoritative.

## Usage Guidance

### Normalize at Boundaries

Normalize values when they enter a feature from an API, device record, or external integration. Pass the raw value to Os Utils rather than duplicating trimming, casing, or alias handling.

### Prefer Definitions for Compound UI

When rendering a card or row that needs a label, icon, and platform, call `getOSTypeDefinition` once and use the returned metadata. This keeps related values from being resolved using different inputs or rules.

### Use Platform Checks for Behavior

Use `isOSPlatform` for boolean branching and `getOSPlatformId` when a downstream API or configuration object needs the platform identifier. Avoid checking the display label because labels are presentation text, not behavioral identifiers.

### Treat Unknown Values as Expected

Device inventories can contain new operating systems, malformed values, or missing fields. Handle `undefined`, `Unknown`, and `false` as normal outcomes. Do not assume every API value belongs to the current registry.

## Process Flow for a Device Surface

```mermaid
flowchart LR
    Device["Device record"] --> Raw["Read OS field"]
    Raw --> Definition["getOSTypeDefinition"]
    Definition --> Known{{"Definition found?"}}
    Known -->|"Yes"| View["Render label and icon"]
    Known -->|"No"| Fallback["Render safe unknown state"]
    Definition --> Platform["Read platformId"]
    Platform --> Behavior["Apply platform-specific behavior"]
```

## Testing Considerations

Tests for consumers of Os Utils should cover behavior rather than implementation details of the registry:

- Case-insensitive input, including leading or trailing whitespace.
- Exact aliases and aliases embedded as separate words.
- Versioned values that rely on partial matching.
- Short aliases that must not match as part of an unrelated word.
- Missing, empty, and unknown strings.
- Correct platform mapping for macOS, Windows, and Linux families.
- Safe handling of missing icons or definitions.
- Preservation of unknown nonempty text by `getOSLabel`.

When adding an OS family or alias, update the shared OS definition registry and its label/icon/platform metadata. Do not add a second alias table inside a consuming feature, because that can cause labels, icons, and behavior to disagree.

## Summary

Os Utils is the canonical adapter between variable operating-system strings and OpenFrame's shared OS model. Its registry-backed functions provide normalization, presentation metadata, platform mapping, and reliable platform comparisons. The module is intentionally small and side-effect free, making it suitable for reuse throughout device management and other platform-aware frontend features.
