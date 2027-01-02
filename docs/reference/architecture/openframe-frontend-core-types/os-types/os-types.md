# Os Types

The Os Types module is the centralized operating-system vocabulary for the OpenFrame frontend. It defines the supported operating-system identities, their display metadata, platform identifiers, icons, and alternate input values. The module is implemented in the OpenFrame OSS Library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

Source: [os.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/os.types.ts)

## Purpose And Scope

Os Types provides one shared representation for three operating-system families:

- **Windows**, represented by `WINDOWS` and the `windows` platform identifier.
- **macOS**, represented by `MACOS` and the `darwin` platform identifier.
- **Linux**, represented by `LINUX` and the `linux` platform identifier.

The module separates stable machine-facing identifiers from user-facing labels and presentation assets. Its alias lists also document the alternate values that upstream systems can provide, including Fleet MDM, OpenFrame RMM, and GraphQL sources.

It is a type-and-configuration module rather than a service. It performs no network requests, persistence, rendering, or runtime operating-system detection by itself.

## Architecture Overview

The module is a small metadata boundary inside the frontend core type system. `OSTypeValues` defines the canonical values, `OSTypeDefinition` describes the shape of each record, `OS_TYPES` supplies the complete catalog, and `osLabels` supplies a lightweight label lookup.

```mermaid
flowchart TD
    OSTypeValues["OSTypeValues constants"] --> OSType["OSType union"]
    OSType --> OSTypeDefinition["OSTypeDefinition"]
    OSTypeDefinition --> OSTypes["OS_TYPES catalog"]
    OSTypeValues --> OSTypes
    OSPlatformId["OSPlatformId from os-platforms"] --> OSTypeDefinition
    BrandIcons["Brand logo icon components"] --> OSTypes
    OSTypeValues --> OsLabels["osLabels lookup"]
```

### Runtime Ownership

The source file belongs to the `openframe-oss-lib` repository, not this frontend repository. This repository consumes the published frontend-core artifact at the pinned package source recorded for the application. The source file identifies the following direct implementation dependencies:

- `OSPlatformId` from the library's operating-system platform utility.
- `AppleLogoIcon` for macOS.
- `WindowsLogoGreyIcon` for Windows.
- `LinuxLogoIcon` for Linux.
- React's component type definitions for icon typing.

These dependencies are metadata and type dependencies. Os Types does not call any of them as a service.

## Canonical Operating-System Model

### OSTypeValues

`OSTypeValues` is a constant object declared with `as const`. It exposes the canonical operating-system values:

| Key | Value | Meaning |
| --- | --- | --- |
| `WINDOWS` | `WINDOWS` | Microsoft Windows family |
| `MACOS` | `MACOS` | Apple macOS family |
| `LINUX` | `LINUX` | Linux distribution family |

The constant-object pattern gives callers both named constants and literal-value typing. Code should use these constants instead of repeating string literals.

### OSType

`OSType` is derived from the values of `OSTypeValues`:

```typescript
type OSType = 'WINDOWS' | 'MACOS' | 'LINUX'
```

This union constrains identifiers, label maps, and operating-system definitions to the catalog's three supported families.

### OSTypeDefinition

`OSTypeDefinition` is the complete record contract for a catalog entry.

| Property | Type | Role |
| --- | --- | --- |
| `id` | `OSType` | Canonical operating-system identity. |
| `label` | `string` | Human-readable name for interfaces. |
| `value` | `string` | Serialized value; the catalog uses the corresponding canonical value. |
| `icon` | `React.ComponentType<React.SVGProps<SVGSVGElement>>` | SVG-compatible React component used for visual presentation. |
| `platformId` | `OSPlatformId` | Platform identifier used by platform-oriented utilities. |
| `aliases` | `string[]` | Alternative input names that map to the operating-system family. |

The interface intentionally keeps `value` as a string while constraining `id` to `OSType`. This supports metadata consumers that need a serializable value while preserving a strict canonical identity for TypeScript callers.

## OS Types Catalog

`OS_TYPES` is the module's complete catalog and is documented as the single source of truth. Its records are:

| Canonical ID | Display Label | Platform ID | Icon | Aliases |
| --- | --- | --- | --- | --- |
| `MACOS` | macOS | `darwin` | `AppleLogoIcon` | `darwin`, `macos`, `mac os`, `osx`, `os x`, `mac` |
| `WINDOWS` | Windows | `windows` | `WindowsLogoGreyIcon` | `windows`, `win32`, `win64`, `win` |
| `LINUX` | Linux | `linux` | `LinuxLogoIcon` | `linux`, `ubuntu`, `debian`, `centos`, `redhat`, `fedora`, `pop`, `pop!_os`, `arch`, `manjaro` |

### Alias Ordering

The macOS and Windows alias arrays include comments explaining ordering decisions:

- More specific aliases appear before shorter aliases.
- `mac` is last for macOS to reduce false matches.
- `win` is last for Windows because it is the shortest Windows alias.

Os Types stores these aliases but does not itself expose a normalization function. A consumer that performs matching should preserve the intended specificity ordering and should not assume that every arbitrary operating-system string is supported.

### Catalog Invariants

Consumers can rely on the following design invariants:

1. Every catalog record has an `id` from `OSType`.
2. Every catalog record has a user-facing label, platform identifier, icon, and alias list.
3. The `value` field matches the corresponding canonical value in the current catalog.
4. The catalog contains one record for each value in `OSTypeValues`.
5. The catalog's labels correspond to the values exposed by `osLabels`.

## Label Lookup

`osLabels` is a `Record<OSType, string>` containing the display label for each canonical operating-system value:

| Key | Label |
| --- | --- |
| `WINDOWS` | Windows |
| `MACOS` | macOS |
| `LINUX` | Linux |

Use `osLabels` when a caller already has a validated `OSType` and only needs text. Use `OS_TYPES` when the caller also needs an icon, platform identifier, aliases, or the complete metadata record.

```typescript
const label = osLabels[OSTypeValues.MACOS]
const definition = OS_TYPES.find(
  (entry) => entry.id === OSTypeValues.MACOS,
)
```

The lookup returns a possibly absent catalog result because `Array.prototype.find` is used in the example. Callers that require a definition should handle the missing case rather than assuming the result is always present.

## Data Flow

The following flow shows how an external operating-system value can be represented in the frontend. Alias matching is performed by a consumer; Os Types supplies the canonical records used after matching.

```mermaid
flowchart LR
    ExternalValue["External OS value"] --> AliasMatcher["Consumer alias matching"]
    AliasMatcher --> CanonicalId["Canonical OSType"]
    CanonicalId --> CatalogLookup["OS_TYPES lookup"]
    CatalogLookup --> PlatformId["OSPlatformId"]
    CatalogLookup --> DisplayLabel["Display label"]
    CatalogLookup --> Icon["React SVG icon"]
```

### Normalization Boundary

The module's comments identify normalization as a platform concern, but the file contains only the values and metadata needed to support it. A normalizer should therefore:

1. Obtain an input value from an upstream source.
2. Compare it against the alias values using the consumer's matching policy.
3. Return a canonical `OSType` when a supported alias matches.
4. Use `OS_TYPES` or `osLabels` for subsequent presentation and platform mapping.
5. Treat unmatched input explicitly instead of coercing it to a supported operating system.

This separation keeps source-specific parsing out of the shared type catalog.

## Component Interaction

```mermaid
sequenceDiagram
    participant Source as Upstream source
    participant Consumer as Frontend consumer
    participant Catalog as Os Types catalog
    participant View as UI view
    Source->>Consumer: Supplies OS string
    Consumer->>Catalog: Reads aliases and canonical values
    Catalog-->>Consumer: Provides OSType identity
    Consumer->>Catalog: Reads definition or label
    Catalog-->>Consumer: Provides metadata and icon
    Consumer->>View: Passes label, platform ID, and icon
```

The catalog is read-only from the perspective of consumers. The icon component is passed as metadata and can then be rendered by a UI component that accepts React SVG component types.

## Process Flow For Adding A Supported OS

Adding a new operating-system family requires coordinated changes to the canonical values and metadata maps. The current file is complete for its supported set; this flow describes the maintenance contract implied by its structure.

```mermaid
flowchart TD
    Start["Define canonical value"] --> AddValue["Add OSTypeValues entry"]
    AddValue --> AddDefinition["Add OS_TYPES definition"]
    AddDefinition --> AddPlatform["Assign OSPlatformId"]
    AddPlatform --> AddIcon["Assign SVG icon component"]
    AddIcon --> AddAliases["Add ordered aliases"]
    AddAliases --> AddLabel["Add osLabels entry"]
    AddLabel --> Verify["Verify catalog invariants"]
    Verify --> Finish["Use shared catalog"]
```

A new record should include a stable identifier, a user-facing label, a platform identifier accepted by `OSPlatformId`, an appropriate SVG icon, and aliases that are specific enough to avoid accidental matches. The label map must be updated at the same time so the type-level record remains exhaustive.

## Usage Guidance

### Choose The Right Export

- Use `OSTypeValues` when constructing or comparing canonical operating-system values.
- Use `OSType` for function parameters, state, or records that must accept only supported operating systems.
- Use `OSTypeDefinition` when defining APIs or components that consume the complete metadata record.
- Use `OS_TYPES` for selectors, icon-and-label displays, platform mapping, and alias-aware workflows.
- Use `osLabels` for direct label lookup when the canonical type is already known.

### Avoid Duplicating Operating-System Metadata

Do not create local lists of operating-system labels, aliases, icons, or platform identifiers. Duplicated lists can drift from the shared catalog and produce inconsistent display or matching behavior. Read the shared catalog instead.

### Keep Canonical Values Distinct From Labels

Canonical values are uppercase identifiers such as `MACOS`; display labels preserve product spelling such as `macOS`. Consumers should not derive identity by comparing display labels when a canonical value is available.

### Treat Aliases As Input Vocabulary

Aliases represent alternate names and values from external systems. They are not intended to replace the canonical `OSType` values in application state, URLs, or persisted records.

## Failure Modes And Edge Cases

- **Unknown input:** An input string not represented in an alias list has no supported `OSType` mapping in this module.
- **Ambiguous substring matching:** Short aliases such as `mac` and `win` can create false positives if a consumer performs unrestricted substring matching. Consumers should use a deliberate matching strategy.
- **Catalog lookup failure:** A lookup by `id` can produce no result if the input is not a valid catalog value or if the catalog is changed inconsistently.
- **Label drift:** Adding a value without adding its `osLabels` entry breaks the intended exhaustive mapping contract.
- **Icon portability:** The `icon` field is a React SVG component type, so non-React consumers should use the identity, label, or platform fields instead of attempting to render the component.

## Dependency And Delivery Context

Os Types is delivered as part of the frontend-core library consumed by OpenFrame OSS Frontend. The repository ecosystem records the dependency as `@flamingo-stack/openframe-frontend-core`, sourced from the OpenFrame OSS Library. The application itself publishes `openframe_console` as a Cargo artifact, but Os Types is frontend TypeScript metadata and is not that Cargo artifact's API.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"frontend-core artifact"| Frontend["OpenFrame OSS Frontend"]
    Frontend --> Apps["Frontend applications"]
    Apps --> Catalog["Os Types metadata"]
```

## Maintenance Checklist

When modifying Os Types:

1. Preserve the canonical `OSTypeValues` entries and their literal typing.
2. Keep `OSTypeDefinition` aligned with every catalog record.
3. Add or update the corresponding `OS_TYPES` entry.
4. Keep aliases ordered from specific to general when matching depends on order.
5. Keep `osLabels` exhaustive and consistent with catalog labels.
6. Confirm the referenced icon component and `OSPlatformId` value are available in the library.
7. Check consumers that perform alias matching, platform filtering, or operating-system display.

## Summary

Os Types is the shared operating-system contract for the OpenFrame frontend. Its three canonical values, metadata records, aliases, platform identifiers, icons, and labels provide a consistent boundary between heterogeneous upstream operating-system data and frontend presentation. The module is intentionally small and declarative: consumers perform source-specific matching, while Os Types supplies the canonical vocabulary and the metadata needed to display and route supported operating-system information.
