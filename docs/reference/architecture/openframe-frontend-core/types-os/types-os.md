# Types Os

The Types Os module is the centralized operating-system vocabulary used by OpenFrame frontend applications. It defines the supported operating-system identifiers, their display metadata, platform mappings, aliases, and user-facing labels.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/os.types.ts). The OpenFrame OSS Frontend consumes that library through its pinned package reference.

## Purpose and Responsibilities

Types Os provides one shared representation for three operating-system families:

- **Windows**, identified by `WINDOWS` and mapped to the `windows` platform identifier.
- **macOS**, identified by `MACOS` and mapped to the `darwin` platform identifier.
- **Linux**, identified by `LINUX` and mapped to the `linux` platform identifier.

Its responsibilities are deliberately narrow:

1. Define a closed set of supported operating-system values.
2. Associate each value with a display label and brand icon.
3. Map each operating-system value to an `OSPlatformId`.
4. Record alternative input spellings and distribution names as aliases.
5. Expose a simple label map for contexts that do not need the complete metadata object.

## Architecture Overview

Types Os is a data-and-type module rather than a stateful service. The exported constants are consumed by UI and platform-related code, while the `OSTypeDefinition` interface describes the metadata contract.

```mermaid
flowchart LR
    A["OS Input Values"] --> B["OS Types Catalog"]
    B --> C["OSTypeDefinition"]
    B --> D["Display Labels"]
    B --> E["Platform Identifiers"]
    B --> F["Brand Icons"]
    C --> G["Device and Platform UI"]
    D --> G
    E --> G
    F --> G
```

The catalog is the central integration point. Consumers should use the catalog and its exported types instead of defining separate operating-system lists or label mappings.

## Core Components

### OSTypeValues

`OSTypeValues` is a `const` object containing the canonical operating-system identifiers:

| Key | Value | Meaning |
| --- | --- | --- |
| `WINDOWS` | `WINDOWS` | Microsoft Windows family |
| `MACOS` | `MACOS` | Apple macOS family |
| `LINUX` | `LINUX` | Linux and supported Linux distributions |

The object uses literal inference, so the derived `OSType` union remains synchronized with the object values.

### OSTypeDefinition

`OSTypeDefinition` describes the metadata for one operating-system entry:

| Property | Type | Role |
| --- | --- | --- |
| `id` | `OSType` | Canonical operating-system identifier |
| `label` | `string` | Human-readable name shown in the interface |
| `value` | `string` | Serialized value associated with the entry |
| `icon` | `React.ComponentType<React.SVGProps<SVGSVGElement>>` | SVG component used for visual presentation |
| `platformId` | `OSPlatformId` | Platform identifier used by platform-oriented utilities |
| `aliases` | `string[]` | Alternative values that can map to the operating-system entry |

The interface keeps identity, presentation, platform integration, and input compatibility together. This prevents consumers from having to coordinate several independent maps.

### OS_TYPES

`OS_TYPES` is the complete catalog of `OSTypeDefinition` entries. Although the module tree highlights `OSTypeDefinition`, `OSTypeValues`, and `osLabels` as its core components, `OS_TYPES` is the principal runtime registry defined in the same source file.

The catalog currently contains the following entries:

| Canonical ID | Label | Platform ID | Representative aliases |
| --- | --- | --- | --- |
| `MACOS` | macOS | `darwin` | `darwin`, `macos`, `mac os`, `osx`, `os x`, `mac` |
| `WINDOWS` | Windows | `windows` | `windows`, `win32`, `win64`, `win` |
| `LINUX` | Linux | `linux` | `linux`, `ubuntu`, `debian`, `centos`, `redhat`, `fedora`, `pop`, `pop!_os`, `arch`, `manjaro` |

The alias ordering is significant for entries whose aliases overlap. For example, more specific macOS and Windows aliases appear before the shorter `mac` and `win` forms, reducing the risk of premature or overly broad matching in consumers.

## Operating-System Metadata Flow

The module does not fetch data or maintain application state. Instead, it supplies static metadata that can be selected by canonical ID or used as the basis for input normalization.

```mermaid
flowchart TD
    A["Raw OS Value"] --> B["Compare Against Aliases"]
    B --> C{{"Matching OS Entry?"}}
    C -->|"Yes"| D["Read Canonical ID"]
    D --> E["Read Label, Icon, and Platform ID"]
    C -->|"No"| F["Handle Unknown Value"]
```

The source file defines the aliases and their target entries. Matching behavior itself is left to the consuming code; the catalog supplies the data needed to perform that match.

## Display Labels

`osLabels` is a `Record<OSType, string>` containing the minimal label mapping:

```typescript
const osLabels: Record<OSType, string> = {
  WINDOWS: 'Windows',
  MACOS: 'macOS',
  LINUX: 'Linux',
}
```

The actual implementation uses computed keys from `OSTypeValues`, which keeps the map aligned with the canonical identifiers. Use this map when a consumer only needs text and does not need an icon, alias list, or platform identifier.

## Icon Integration

Each catalog entry references a generated SVG brand-logo component:

- macOS uses `AppleLogoIcon`.
- Windows uses `WindowsLogoGreyIcon`.
- Linux uses `LinuxLogoIcon`.

The `icon` property is typed as a React SVG component, allowing presentation components to render the selected operating-system mark without knowing which concrete icon module is associated with the entry.

## Platform Integration

The catalog connects the application-level `OSType` union to `OSPlatformId` values imported from the library's OS-platform utility module:

```mermaid
flowchart LR
    A["OSType"] --> B["OSTypeDefinition"]
    B --> C["OSPlatformId"]
    C --> D["Platform Utilities"]
    A --> E["osLabels"]
    B --> F["OS Icon Component"]
```

This separation is useful because the canonical UI values are uppercase application identifiers, while platform utilities use identifiers such as `darwin`, `windows`, and `linux`.

## Consumer Guidance

### Prefer the Canonical Catalog

Use `OS_TYPES` when a feature needs complete metadata:

```typescript
import { OS_TYPES } from '@flamingo-stack/openframe-frontend-core'

const linux = OS_TYPES.find((entry) => entry.id === 'LINUX')
```

A consumer can then use `linux.label`, `linux.icon`, `linux.platformId`, or `linux.aliases` without maintaining a second mapping.

### Use the Literal Values for Typed State

Use `OSTypeValues` when assigning or comparing operating-system state:

```typescript
import { OSTypeValues } from '@flamingo-stack/openframe-frontend-core'

const selectedOs = OSTypeValues.MACOS
```

This avoids duplicating string literals and preserves the relationship between the runtime constants and the `OSType` type.

### Use `osLabels` for Text-Only Rendering

Use `osLabels` where only a stable display name is required. Use `OS_TYPES` when the view also needs an icon, aliases, or platform mapping.

### Treat Unknown Values Explicitly

The catalog contains a finite set of supported operating systems. Inputs from external systems may use aliases or values that are not represented in the catalog. Consumers should handle an unmatched value explicitly rather than assuming that every external string is a valid `OSType`.

## Component Interaction

```mermaid
sequenceDiagram
    participant Source as "External OS Source"
    participant Consumer as "Frontend Consumer"
    participant Catalog as "OS_TYPES Catalog"
    participant View as "OS Presentation"
    Source->>Consumer: "Provide raw OS value"
    Consumer->>Catalog: "Inspect aliases or canonical IDs"
    Catalog-->>Consumer: "Return OS metadata"
    Consumer->>View: "Pass label, icon, and platform ID"
    View-->>Consumer: "Render OS-aware UI"
```

The catalog is read-only from the perspective of consumers. It does not perform network requests, persist selections, or decide how an unknown source value should be displayed.

## Design Invariants

The following invariants are important when extending the module:

- Every `OS_TYPES` entry has an `id` drawn from `OSType`.
- Every canonical value has a corresponding display label in `osLabels`.
- Every entry has a platform mapping and an icon component.
- Aliases should remain understandable and should be ordered from more specific to less specific where matching can overlap.
- New operating-system families should be added to `OSTypeValues`, `OS_TYPES`, and `osLabels` together.
- Consumers should not introduce competing operating-system registries.

## Dependencies and Source Ownership

The Types Os source is owned by the OpenFrame OSS Library, not by the application repository. It imports:

- React types for the SVG component contract.
- Generated Apple, Linux, and Windows logo components for display icons.
- `OSPlatformId` from the library's OS-platform utilities for platform interoperability.

The source of truth for the implementation is [`os.types.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/os.types.ts).

## Summary

Types Os standardizes operating-system identity across OpenFrame frontend features. `OSTypeValues` provides canonical values, `OSTypeDefinition` defines the metadata contract, `OS_TYPES` provides the complete runtime catalog, and `osLabels` provides a lightweight label lookup. Together, these exports support consistent normalization inputs, platform integration, and OS-aware presentation without duplicating definitions across applications.
