# Shell Types

The Shell Types module is the centralized registry for shell and script language metadata used by the OpenFrame frontend. It defines the supported shell identifiers, their runtime-facing values, human-readable labels, and corresponding brand icons.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed from the OpenFrame OSS Library. The source file is [shell.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/shell.types.ts).

## Purpose and Scope

Shell Types provides one consistent vocabulary for shell-aware UI and script configuration. It prevents individual consumers from maintaining separate lists of supported shells, labels, and icons.

The module has four primary responsibilities:

- Define the closed set of supported shell identifiers.
- Associate each identifier with a backend- or execution-facing value.
- Provide display labels for controls, lists, and summaries.
- Provide the icon component used to represent each shell type.

It is a metadata module rather than an execution layer. It does not run commands, validate scripts, select an operating system, or communicate with an API.

## Architecture Overview

Shell Types sits in the shared frontend type layer. Its registry combines stable identifiers with presentation metadata and imports the icon components needed by consumers.

```mermaid
flowchart LR
    Registry["Shell Types Registry"] --> Identifiers["Shell Type Identifiers"]
    Registry --> Definitions["Shell Type Definitions"]
    Registry --> Labels["Display Labels"]
    Definitions --> Icons["Brand Icon Components"]
    Registry --> Consumers["Shell-Aware UI and Script Features"]
```

The module is part of the OpenFrame OSS Library rather than application-local code. Applications that consume the shared frontend core can use the same definitions and mappings.

## Supported Shell Types

The `ShellTypeValues` constant defines seven supported identifiers:

| Identifier | Display Label | Value | Icon |
| --- | --- | --- | --- |
| `POWERSHELL` | PowerShell | `powershell` | `PowershellLogoIcon` |
| `CMD` | Batch | `cmd` | `CmdIcon` |
| `BASH` | Bash | `bash` | `BashIcon` |
| `PYTHON` | Python | `python` | `PythonLogoIcon` |
| `NUSHELL` | Nu | `nushell` | `NushellIcon` |
| `DENO` | Deno | `deno` | `DenoIcon` |
| `SHELL` | Shell | `shell` | `ShellIcon` |

The identifier and value are intentionally distinct fields. The uppercase identifier is the TypeScript-level discriminant, while the lowercase value is suitable for serialized or execution-oriented metadata.

## Public Components

### `ShellTypeValues`

`ShellTypeValues` is a const object containing the canonical shell identifiers:

```typescript
export const ShellTypeValues = {
  POWERSHELL: 'POWERSHELL',
  CMD: 'CMD',
  BASH: 'BASH',
  PYTHON: 'PYTHON',
  NUSHELL: 'NUSHELL',
  DENO: 'DENO',
  SHELL: 'SHELL',
} as const;
```

The `as const` assertion preserves each property as a string literal instead of widening it to `string`.

### `ShellType`

`ShellType` is derived from the values of `ShellTypeValues`:

```typescript
export type ShellType = (typeof ShellTypeValues)[keyof typeof ShellTypeValues];
```

This creates a union of the supported identifiers. Code using `ShellType` receives compile-time protection against arbitrary or misspelled shell identifiers.

### `ShellTypeDefinition`

`ShellTypeDefinition` describes one complete registry entry:

```typescript
export interface ShellTypeDefinition {
  id: ShellType;
  label: string;
  value: string;
  icon: ComponentType<IconProps>;
}
```

| Field | Type | Role |
| --- | --- | --- |
| `id` | `ShellType` | Canonical identifier used for typed selection and lookup. |
| `label` | `string` | Human-readable name shown to users. |
| `value` | `string` | Lowercase representation associated with the shell or script type. |
| `icon` | `ComponentType<IconProps>` | React component used to render the shell's icon. |

The icon type is generic over the shared `IconProps` contract, allowing registry consumers to pass the normal icon presentation properties without treating icons as untyped values.

### `SHELL_TYPES`

`SHELL_TYPES` is the ordered array of all `ShellTypeDefinition` entries. It is the module's primary enumeration surface and is documented as the single source of truth.

Its order is:

1. PowerShell
2. Batch
3. Bash
4. Python
5. Nu
6. Deno
7. Shell

Consumers that need to render all available choices should iterate over this array instead of reconstructing the list from `ShellTypeValues` or `shellLabels`.

### `shellLabels`

`shellLabels` maps every `ShellType` identifier to its display label:

```typescript
export const shellLabels: Record<ShellType, string> = {
  [ShellTypeValues.POWERSHELL]: 'PowerShell',
  [ShellTypeValues.CMD]: 'Batch',
  [ShellTypeValues.BASH]: 'Bash',
  [ShellTypeValues.PYTHON]: 'Python',
  [ShellTypeValues.NUSHELL]: 'Nu',
  [ShellTypeValues.DENO]: 'Deno',
  [ShellTypeValues.SHELL]: 'Shell',
};
```

Using `Record<ShellType, string>` makes the mapping exhaustive at compile time: adding a new shell identifier requires adding its label entry before the module type-checks successfully.

## Data Relationships

The registry is the normalized representation of shell metadata. The identifier object supplies the keys, the definition array supplies complete records and ordering, and the label map supplies direct lookup by identifier.

```mermaid
flowchart TD
    Values["ShellTypeValues"] --> Type["ShellType Union"]
    Type --> Definition["ShellTypeDefinition"]
    Values --> Registry["SHELL_TYPES Array"]
    Definition --> Registry
    Type --> LabelMap["shellLabels Map"]
    Registry --> Icon["Icon Component"]
    Registry --> Value["Serialized Value"]
    Registry --> Label["Display Label"]
```

The same identifier values appear in both `SHELL_TYPES` and `shellLabels`. This keeps enumeration and direct lookup consistent, while the TypeScript types help detect omissions during development.

## Rendering Flow

A typical shell selector or shell summary can use `SHELL_TYPES` as follows:

```mermaid
sequenceDiagram
    participant Consumer as Shell-Aware Consumer
    participant Registry as SHELL_TYPES
    participant Entry as Shell Type Definition
    participant Icon as Icon Component
    Consumer->>Registry: Iterate supported shell definitions
    Registry-->>Consumer: Return id, label, value, and icon
    Consumer->>Icon: Render with IconProps
    Icon-->>Consumer: Display shell icon
```

The module supplies metadata only. The consuming component remains responsible for selection state, persistence, script execution, and user interaction.

## Dependency Structure

Shell Types has two categories of dependencies:

- **React type dependency:** `ComponentType` supplies the type for icon components.
- **Shared frontend-core dependencies:** the generated brand-logo icons and the shared `IconProps` type provide the visual implementations and icon contract.

```mermaid
flowchart TD
    ShellModule["Shell Types Module"] --> ReactTypes["React ComponentType Type"]
    ShellModule --> IconProps["Shared IconProps Type"]
    ShellModule --> Powershell["PowershellLogoIcon"]
    ShellModule --> Cmd["CmdIcon"]
    ShellModule --> Bash["BashIcon"]
    ShellModule --> Python["PythonLogoIcon"]
    ShellModule --> Nushell["NushellIcon"]
    ShellModule --> Deno["DenoIcon"]
    ShellModule --> GenericShell["ShellIcon"]
```

The registry does not depend on shell processes, operating-system APIs, network services, or persistence providers.

## Usage Guidance

### Rendering a Shell Choice List

Use `SHELL_TYPES` when a consumer needs the complete supported set and the canonical order:

```typescript
SHELL_TYPES.map(({ id, label, icon: Icon }) => ({
  id,
  label,
  Icon,
}));
```

A UI component can render the returned `Icon` component with the application's normal icon properties.

### Looking Up a Label

Use `shellLabels` when the consumer already has a typed identifier and needs a display string:

```typescript
function getShellLabel(shellType: ShellType): string {
  return shellLabels[shellType];
}
```

This is preferable to duplicating conditional logic or hard-coded label switches.

### Persisting or Transmitting a Value

Use the `value` field from the matching `ShellTypeDefinition` when a serialized, lowercase representation is required:

```typescript
function getShellValue(shellType: ShellType): string | undefined {
  return SHELL_TYPES.find((definition) => definition.id === shellType)?.value;
}
```

The registry does not define how a remote service interprets these values. Consumers should rely on the contract of the service or feature that receives them.

## Invariants and Maintenance Rules

The module's design implies several invariants:

- Every `SHELL_TYPES` entry has an `id` belonging to `ShellType`.
- Every supported identifier has one display label in `shellLabels`.
- Every registry entry has one icon component.
- The identifier, label, value, and icon for a shell should be changed together.
- The uppercase identifiers and lowercase values should not be conflated.
- Consumers should use the registry rather than maintain parallel shell lists.

When adding a shell type, update all of the following in the same change:

1. Add the identifier to `ShellTypeValues`.
2. Add a complete entry to `SHELL_TYPES`.
3. Add the display label to `shellLabels`.
4. Import or provide the corresponding icon component.
5. Confirm the lowercase `value` matches the receiving feature's contract.
6. Update tests or UI fixtures that assert the supported shell count or order.

When removing or renaming a shell type, review serialized values and persisted selections separately from display labels. A display-label change is generally presentation-only, while changing an identifier or value can affect compatibility.

## Error Prevention

The strongest safeguards provided by this module are compile-time exhaustiveness and centralized metadata. They help prevent:

- Unsupported string literals from entering typed shell selections.
- Missing labels for newly added shell identifiers.
- Inconsistent icon assignments across different consumers.
- Divergent ordering or naming between shell selectors.

The module does not validate arbitrary external strings at runtime. If a consumer receives untrusted or untyped input, it must perform its own runtime narrowing before treating that input as `ShellType`.

## Operational Boundaries

Shell Types should be understood as a shared contract and presentation registry:

- It defines what shell types the frontend knows about.
- It does not prove that every shell is available on every managed device.
- It does not select a shell based on operating-system detection.
- It does not execute PowerShell, Batch, Bash, Python, Nu, Deno, or generic shell code.
- It does not provide command escaping, script validation, or transport behavior.

Those concerns belong to the feature or service that consumes this metadata.

## Summary

Shell Types centralizes shell and script metadata for OpenFrame frontend consumers. `ShellTypeValues` and `ShellType` provide the typed vocabulary, `ShellTypeDefinition` defines the shape of a complete entry, `SHELL_TYPES` supplies the canonical ordered registry, and `shellLabels` provides exhaustive label lookup. Together, these components give shell-aware interfaces one consistent source for identifiers, serialized values, labels, and icons.
