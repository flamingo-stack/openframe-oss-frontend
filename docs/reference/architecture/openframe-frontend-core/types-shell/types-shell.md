# Types Shell

The Types Shell module is the centralized type and presentation registry for shell and script runtimes supported by OpenFrame. It defines the canonical shell identifiers, their backend-facing values, display labels, and associated brand icons. The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the OpenFrame frontend at runtime.

The module is intentionally metadata-driven: consumers select a shell from one shared definition list instead of maintaining separate option lists, labels, and icon mappings.

## Module Location And Ownership

The Types Shell module is implemented in `openframe-frontend-core/src/types/shell.types.ts` in the OpenFrame OSS Library. The application consumes the package version published through the `pkg.pr.new` preview registry.

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source file:** [`shell.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/shell.types.ts)
- **Primary consumers:** frontend features that present, store, filter, or render script shell types

## Purpose And Design

The module provides four related responsibilities:

1. **Canonical identifiers** through `ShellTypeValues`.
2. **Compile-time type safety** through the derived `ShellType` union.
3. **Complete UI metadata** through `ShellTypeDefinition` and `SHELL_TYPES`.
4. **Simple label lookup** through `shellLabels`.

This arrangement keeps machine-oriented identifiers, serialized values, labels, and icons consistent across script forms, filters, badges, tables, and detail views.

## Architecture Overview

The module is a small leaf in the shared frontend type layer. It imports React component types, shell brand icons, and the shared icon property type. It exports shell metadata to application features without owning persistence, networking, or runtime state.

```mermaid
flowchart TD
    Consumer["Script And Platform Features"] --> Registry["SHELL_TYPES Registry"]
    Consumer --> Values["ShellTypeValues And ShellType"]
    Consumer --> Labels["shellLabels Lookup"]
    Registry --> Definition["ShellTypeDefinition"]
    Definition --> Icon["Icon Component"]
    Icon --> IconProps["Shared IconProps"]
    Registry --> Runtime["Shell Runtime Metadata"]
```

### Dependency Boundaries

The module depends on three categories of shared code:

| Dependency | Role |
| --- | --- |
| React `ComponentType` | Types the icon component stored in each definition. |
| Generated brand-logo components | Supplies icons for PowerShell, Batch, Bash, Python, Nu, Deno, and generic Shell. |
| `IconProps` from the shared types layer | Defines the props contract expected by every icon component. |

The module does not call APIs, access browser storage, create React state, or execute shell commands. Its output is static metadata suitable for synchronous imports.

## Public Components

### `ShellTypeValues`

`ShellTypeValues` is a `const` object containing the canonical uppercase identifiers used throughout the application:

| Key | Identifier | Intended Runtime |
| --- | --- | --- |
| `POWERSHELL` | `POWERSHELL` | Microsoft PowerShell |
| `CMD` | `CMD` | Windows batch command shell |
| `BASH` | `BASH` | Bash shell |
| `PYTHON` | `PYTHON` | Python interpreter |
| `NUSHELL` | `NUSHELL` | Nu shell |
| `DENO` | `DENO` | Deno runtime |
| `SHELL` | `SHELL` | Generic shell fallback |

Because the object uses `as const`, its properties retain literal types rather than widening to `string`.

### `ShellType`

`ShellType` is a derived union of the values in `ShellTypeValues`. It restricts shell identifiers to the seven supported values and enables TypeScript to detect unsupported or misspelled identifiers at compile time.

Conceptually, the resulting union is:

```typescript
type ShellType =
  | 'POWERSHELL'
  | 'CMD'
  | 'BASH'
  | 'PYTHON'
  | 'NUSHELL'
  | 'DENO'
  | 'SHELL';
```

### `ShellTypeDefinition`

`ShellTypeDefinition` describes one complete shell option:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `ShellType` | Canonical application identifier. |
| `label` | `string` | Human-readable label for UI presentation. |
| `value` | `string` | Lowercase runtime or serialized value. |
| `icon` | `ComponentType<IconProps>` | React icon component for visual presentation. |

The interface separates the canonical `id` from the serialized `value`. This allows application logic to use stable uppercase identifiers while integrations can receive the lowercase values expected by script execution or transport layers.

### `SHELL_TYPES`

`SHELL_TYPES` is the ordered, complete list of `ShellTypeDefinition` objects. Its current order is:

1. PowerShell — `POWERSHELL`, `powershell`, `PowershellLogoIcon`
2. Batch — `CMD`, `cmd`, `CmdIcon`
3. Bash — `BASH`, `bash`, `BashIcon`
4. Python — `PYTHON`, `python`, `PythonLogoIcon`
5. Nu — `NUSHELL`, `nushell`, `NushellIcon`
6. Deno — `DENO`, `deno`, `DenoIcon`
7. Shell — `SHELL`, `shell`, `ShellIcon`

The list is the source of truth for controls that need both options and presentation metadata. Consumers should derive option lists from this registry rather than recreating the entries locally.

### `shellLabels`

`shellLabels` is a `Record<ShellType, string>` mapping canonical identifiers to display labels. It is useful when a consumer has only a stored `ShellType` and needs a label without traversing `SHELL_TYPES`.

The mapping currently resolves the identifiers as follows:

| Identifier | Display Label |
| --- | --- |
| `POWERSHELL` | PowerShell |
| `CMD` | Batch |
| `BASH` | Bash |
| `PYTHON` | Python |
| `NUSHELL` | Nu |
| `DENO` | Deno |
| `SHELL` | Shell |

## Data Flow

The normal data flow starts with a canonical identifier and ends with a runtime value or a rendered UI option.

```mermaid
flowchart LR
    Input["ShellType Identifier"] --> Lookup["Find Definition Or Label"]
    Lookup --> Definition["ShellTypeDefinition"]
    Definition --> Display["Label And Icon"]
    Definition --> Value["Lowercase Runtime Value"]
    Display --> Form["Script Form Or Badge"]
    Value --> Execution["Script Execution Payload"]
```

### Identifier To UI Flow

1. A feature receives or selects a `ShellType` identifier.
2. The feature looks up the matching entry in `SHELL_TYPES` or reads the label from `shellLabels`.
3. The feature renders the definition's `label` and `icon`.
4. The canonical `id` remains available for state, filtering, and comparisons.

### Identifier To Runtime Flow

1. A feature identifies the selected shell using the canonical `id`.
2. It resolves the corresponding definition.
3. It sends the definition's lowercase `value` to a script or runtime integration.
4. The icon and label remain presentation concerns and are not included in the runtime value.

## Component Interaction

The registry and label map intentionally serve different access patterns. The registry is appropriate when a consumer needs the entire option, while the label map is appropriate for direct display.

```mermaid
sequenceDiagram
    participant Feature as Script Feature
    participant Types as Types Shell Module
    participant Registry as SHELL_TYPES
    participant Labels as shellLabels
    participant Runtime as Script Runtime
    Feature->>Types: Request shell metadata
    Types->>Registry: Resolve definition by id
    Registry-->>Types: Return id, label, value, icon
    Types-->>Feature: Return presentation and runtime metadata
    Feature->>Labels: Resolve label when only id is available
    Labels-->>Feature: Return display label
    Feature->>Runtime: Send lowercase shell value
```

## Selection And Rendering Process

The following process describes a typical shell selector without prescribing a specific UI component.

```mermaid
flowchart TD
    Start["Feature Starts"] --> Options["Read SHELL_TYPES"]
    Options --> Render["Render Labels And Icons"]
    Render --> Select["User Selects Shell"]
    Select --> Canonical["Store ShellType Identifier"]
    Canonical --> Resolve["Resolve Matching Definition"]
    Resolve --> Submit["Submit Definition Value"]
    Submit --> Complete["Feature Continues"]
```

## Invariants And Validation Rules

The source code establishes several invariants that consumers can rely on:

- Every `SHELL_TYPES` entry has an `id` accepted by `ShellType`.
- Every canonical identifier has a corresponding display label in `shellLabels`.
- Every registry entry provides a label, lowercase value, and icon.
- The canonical identifiers are uppercase and stable within the module contract.
- The runtime values are lowercase strings intended for serialization or execution configuration.
- The registry order is meaningful for default selector presentation and should not be changed casually.
- Icons conform to the shared `IconProps` contract through `ComponentType<IconProps>`.

The TypeScript compiler enforces key coverage for `shellLabels` because it is declared as `Record<ShellType, string>`. Adding a new value to `ShellTypeValues` therefore requires adding the corresponding label and registry entry.

## Usage Guidance

### Use The Registry For Selectors

Use `SHELL_TYPES` when building a selector, menu, table column, or card that needs labels, values, and icons together.

```typescript
import { SHELL_TYPES } from '@flamingo-stack/openframe-frontend-core';

const shellOptions = SHELL_TYPES.map((shell) => ({
  value: shell.id,
  label: shell.label,
  icon: shell.icon,
}));
```

### Use The Label Map For Direct Presentation

Use `shellLabels` when a component already has a canonical identifier and only needs its display text.

```typescript
import { shellLabels, ShellTypeValues } from '@flamingo-stack/openframe-frontend-core';

const label = shellLabels[ShellTypeValues.BASH];
```

### Preserve The Identifier And Runtime Value Distinction

Do not substitute the lowercase `value` for the canonical `id` in application state unless the consuming API explicitly requires the runtime representation. The distinction prevents presentation or transport formats from becoming the application-wide identity contract.

## Error And Edge-Case Considerations

The module does not provide a fallback lookup function or runtime validation helper. Consumers that receive untyped external data should validate or normalize it before indexing `shellLabels` or selecting from `SHELL_TYPES`.

Recommended handling for untrusted input:

1. Treat external shell strings as unknown data.
2. Match them against the known `id` or `value` fields.
3. Fall back to the generic `SHELL` option only when that behavior is appropriate for the consuming feature.
4. Avoid rendering an arbitrary external string as though it were a supported shell type.

The generic `SHELL` entry is a supported type, not an implicit error state. Features should decide whether it represents a generic shell script, an unknown runtime normalized by the backend, or a broad category in a filter.

## Extension Procedure

When adding a shell type, update all related declarations in the same change:

1. Add the uppercase identifier to `ShellTypeValues`.
2. Add the corresponding `ShellTypeDefinition` entry to `SHELL_TYPES`.
3. Add the display label to `shellLabels`.
4. Import or generate the appropriate brand icon implementing `IconProps`.
5. Confirm that consumers accepting `ShellType` handle the new value.
6. Update tests or fixtures that assert the supported shell count or ordering.
7. Verify the serialized lowercase `value` matches the integration contract.

This procedure preserves the single-source-of-truth design and prevents partially registered shell types.

## Testing Considerations

Tests for features using this module should verify behavior rather than duplicate the registry's contents unnecessarily. Useful checks include:

- A selector renders every entry in `SHELL_TYPES`.
- Selecting an entry stores its canonical `id`.
- Submission uses the entry's lowercase `value`.
- The displayed label comes from the registry or `shellLabels`.
- The associated icon is rendered for each option.
- Unsupported external values are rejected or normalized according to feature policy.

The module itself is static metadata, so the highest-value tests are usually integration tests around selectors, script forms, filters, badges, and submission payload construction.

## Relationship To The Wider Platform

Types Shell belongs to the shared type and metadata layer of `@flamingo-stack/openframe-frontend-core`. It complements platform presentation components such as shell badges and utility functions that resolve shell labels or icons. Those consumers should use this module's canonical definitions rather than creating competing shell catalogs.

The module has no direct delivery, persistence, or network behavior. Its effect is indirect: it standardizes the values and visual metadata used by higher-level script-management and platform features.

## Summary

Types Shell provides one authoritative contract for supported shell runtimes. `ShellTypeValues` and `ShellType` define identity, `SHELL_TYPES` combines identity with runtime and UI metadata, and `shellLabels` supports efficient display lookup. Together they keep shell selection, serialization, and presentation aligned across the OpenFrame frontend.
