# Script Mappers Types

The Script Mappers Types module is the translation boundary between the script editor's UI-shaped form data and the native OpenFrame GraphQL script model. It normalizes shell and platform identifiers, preserves the semantics of masked secrets, converts argument pairs to the legacy serialized representation, and assembles create or update payloads.

The implementation lives in `apps/web/src/app/(app)/scripts/shared/utils/script-mappers.ts`. It is a type-and-mapping module rather than a network client: it does not execute scripts or perform persistence itself. Callers provide the resulting `ScriptWriteInput` to the script mutation or service layer.

## Responsibilities

Script Mappers Types has four primary responsibilities:

- Convert UI shell identifiers to and from the generated `ScriptShell` enum.
- Convert UI platform identifiers such as `windows`, `darwin`, and `linux` to and from the generated `OsType` enum.
- Translate environment variables in both directions while preserving untouched, server-masked secrets.
- Convert between editor form values and the Relay-style script detail node used by the native API.

It also delegates key/value argument formatting to the sibling `script-key-values` utility. That utility is represented here as a dependency because the mapper chooses the space separator used by the legacy tactical script shape.

## Module Position

Script Mappers Types belongs to the shared script utilities used by the script editor and related script views. Its input and output contracts connect three layers:

```mermaid
flowchart LR
    FormData["Edit Script Form Data"] --> Mapper["Script Mappers Types"]
    Mapper --> WriteInput["Script Write Input"]
    WriteInput --> Mutations["Script Create or Update Layer"]
    GraphNode["GraphQL Script Detail Node"] --> Mapper
    Mapper --> FormData
    KeyValues["Script Key Values Utility"] --> Mapper
    Enums["Generated Script Enums"] --> Mapper
```

The module imports `ScriptArgument` from `@flamingo-stack/openframe-frontend-core`, generated `OsType`, `PrivilegeLevel`, and `ScriptShell` values, edit-form defaults and types, and the key/value parser and serializer. The generated enum values are treated as the schema authority; the mapper avoids allowing UI controls to emit enum values that the current schema does not expose.

## Core Contracts

### ScriptEnvVarInput

`ScriptEnvVarInput` is the write-side representation of one environment variable:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | Environment variable name. |
| `value` | `string \| null` | A concrete value, an intentionally empty value, or `null` to retain an existing stored secret. |
| `secret` | `boolean` | Whether the variable is protected. |

The distinction between `null` and an empty string is significant. An empty string is a valid explicit value for a plain variable and can be used for a newly added secret. `null` means that the existing stored secret should remain unchanged. A plain variable must not use `null`.

### StoredEnvVar

The read-side `StoredEnvVar` type models the server response. Its `value` and `secret` fields are optional and nullable because a server response can omit metadata and masks secret values as `null`.

When a stored secret is read, `envVarsToPairs` converts the masked value into an empty editor value and adds `hasStoredValue`. That marker allows the editor to display the masked-secret state without exposing the original value.

### ScriptWriteInput

`ScriptWriteInput` is the normalized mutation payload:

| Field | Source or conversion |
| --- | --- |
| `name` | Form name. |
| `description` | Form description. |
| `shell` | `shellToEnum` applied to the form shell id. |
| `privilegeLevel` | `USER` when `run_as_user` is true, otherwise `ADMIN`. |
| `scriptBody` | Form `script_body`. |
| `supportedPlatforms` | `platformsToEnums` applied to UI platform ids. |
| `defaultTimeoutSeconds` | Form `default_timeout`. |
| `defaultArgs` | `serializeKeyValues` using a space separator. |
| `envVars` | `envVarsToInput` applied to form arguments. |
| `tagIds` | Form tag ids, replacing the current tag set. |

`tagIds` has replacement semantics rather than additive semantics: the complete selected set is sent with the write.

### ScriptDetailNode

`ScriptDetailNode` is the read-side detail shape consumed by `relayScriptToForm`. It accepts enum values or strings for shell, privilege, and platforms to tolerate the boundary between generated GraphQL values and runtime data. Optional fields receive form defaults when the server omits them.

## Shell Mapping

The UI stores a lowercase shell id. `shellToEnum` builds a reverse lookup from the current `ScriptShell` enum values, so a case-insensitive id resolves to the matching enum. Unknown or missing values fall back to `ScriptShell.SHELL`.

` shellToId ` performs the reverse conversion by lowercasing the enum or string value. Missing values also resolve to the generic shell id. This keeps badges, information sections, and the editor independent from the generated enum member spelling.

```mermaid
flowchart TD
    ShellId["UI Shell Id"] --> Normalize["Lowercase Input"]
    Normalize --> Lookup["Current ScriptShell Values"]
    Lookup -->|"Known Id"| ShellEnum["ScriptShell Enum"]
    Lookup -->|"Unknown or Missing"| ShellFallback["ScriptShell.SHELL"]
    ShellEnum --> Lowercase["Lowercase Enum Value"]
    ShellFallback --> Lowercase
    Lowercase --> EditorId["Editor or Badge Id"]
```

## Platform Mapping

The platform mapping uses UI ids `windows`, `darwin`, and `linux`. Windows and Linux follow their lowercased enum values. macOS intentionally uses the UI id `darwin`.

The forward compatibility design is important:

- `UI_ID_BY_OS_TYPE` is keyed by string enum values, not by enum members such as `OsType.MAC_OS`.
- It recognizes both `MAC_OS` and the older `MACOS` spelling.
- `PLATFORM_ID_TO_ENUM` is derived from the actual `OsType` values exposed by the generated schema.
- A platform absent from the current schema cannot be emitted by `platformsToEnums`.
- An unknown server platform is ignored by `platformsToIds` instead of being presented as a valid checkbox.

```mermaid
flowchart LR
    PlatformIds["UI Platform Ids"] --> PlatformLookup["Derived OsType Lookup"]
    PlatformLookup --> PlatformEnums["OsType Array"]
    PlatformEnums --> OsLookup["String Compatibility Map"]
    OsLookup --> NormalizedIds["windows, darwin, or linux"]
```

`platformsToEnums` lowercases incoming ids, resolves each id, and filters unresolved values. `platformsToIds` returns an empty array for a missing platform list and filters values that do not have a known UI id.

## Environment Variable Lifecycle

Environment variables have a deliberate read/write lifecycle because secret values are masked by the server.

```mermaid
sequenceDiagram
    participant Server as "GraphQL Server"
    participant Mapper as "Script Mappers Types"
    participant Form as "Script Editor Form"
    participant Write as "Script Mutation"
    Server-->>Mapper: "Stored variable, secret value masked as null"
    Mapper->>Form: "Empty value plus hasStoredValue marker"
    Form->>Mapper: "ScriptArgument pairs"
    Mapper->>Mapper: "Drop blank names"
    Mapper->>Write: "ScriptEnvVarInput with null for untouched secret"
    Write->>Server: "Create or update script"
```

### Reading Variables

`envVarsToPairs` maps each stored variable to a `ScriptArgument` with a stable editor id in the form `env-<index>`:

- `name` becomes `key`.
- A missing or null value becomes an empty string.
- A secret with a null value receives `secret: true` and `hasStoredValue: true`.
- Plain variables remain ordinary editable pairs.
- A missing variable list becomes an empty array.

### Writing Variables

`envVarsToInput` filters out pairs whose key is blank after trimming. For each remaining pair:

- An untouched stored secret is emitted as `value: null`.
- A typed replacement is emitted as the typed value.
- A newly added secret with a blank value is emitted as `value: ''`.
- A plain variable with a blank value is also emitted as `value: ''`.
- The pair's key is emitted as `name` and its secret flag defaults to `false`.

The helper `isUntouchedStoredSecret` identifies the first case by requiring a secret flag, `hasStoredValue`, and no current value. Clearing a typed replacement so that the mask is restored follows the same null-preserving path.

## Argument Conversion

The editor uses `ScriptArgument` pairs with `key` and `value` fields. The script API stores default arguments as strings. `formToWriteInput` calls `serializeKeyValues(data.args, ' ')`, so a pair such as `region` and `us-east` becomes `region us-east`.

The key/value utility follows these rules:

- Blank keys are omitted during serialization.
- A pair with a truthy value is joined with the selected separator.
- A pair with an empty value serializes as only its key.
- Parsing splits at the first separator and keeps the remainder as the value.
- A string without the separator becomes a key with an empty value.

This preserves values containing additional separator characters after the first split.

## Form-to-API Flow

`formToWriteInput` is the write-side orchestration function. It does not validate business rules itself; instead, it normalizes fields into the exact payload shape expected by the script API.

```mermaid
flowchart TD
    Form["Edit Script Form Data"] --> Shell["shellToEnum"]
    Form --> Privilege["run_as_user to PrivilegeLevel"]
    Form --> Platforms["platformsToEnums"]
    Form --> Args["serializeKeyValues with Space"]
    Form --> Env["envVarsToInput"]
    Form --> Tags["Copy Complete Tag Id Set"]
    Shell --> Payload["ScriptWriteInput"]
    Privilege --> Payload
    Platforms --> Payload
    Args --> Payload
    Env --> Payload
    Tags --> Payload
```

The privilege conversion is intentionally inverted from the form flag: a true `run_as_user` produces `PrivilegeLevel.USER`; false produces `PrivilegeLevel.ADMIN`. The resulting payload is suitable for both create and update operations, with the caller responsible for choosing the mutation and supplying any record identifier required by that mutation.

## API-to-Form Flow

`relayScriptToForm` converts a script detail node into the editor's `EditScriptFormData` shape:

1. Copy the name and body, defaulting missing values to empty strings.
2. Convert the shell enum or string to a lowercase UI id.
3. Use the server timeout or `EDIT_SCRIPT_DEFAULT_VALUES.default_timeout`.
4. Parse serialized default arguments using a space separator.
5. Set `run_as_user` only when the privilege is exactly `PrivilegeLevel.USER`.
6. Rehydrate environment variables through `envVarsToPairs`.
7. Copy the description with an empty-string fallback.
8. Convert supported platform enums to UI ids.
9. Use the first tag key as the legacy `category` field.
10. Preserve every tag id in `tag_ids`.

```mermaid
flowchart LR
    Node["ScriptDetailNode"] --> Shell["shellToId"]
    Node --> Timeout["Timeout or Form Default"]
    Node --> Args["parseKeyValues with Space"]
    Node --> Privilege["PrivilegeLevel.USER Check"]
    Node --> Env["envVarsToPairs"]
    Node --> Platforms["platformsToIds"]
    Node --> Tags["First Tag Key and All Tag Ids"]
    Shell --> Form["Edit Script Form Data"]
    Timeout --> Form
    Args --> Form
    Privilege --> Form
    Env --> Form
    Platforms --> Form
    Tags --> Form
```

## Edge Cases and Invariants

- Missing environment variables, platforms, or default arguments produce empty arrays.
- Blank environment variable names are never written.
- Unknown shell ids fall back to the generic shell enum.
- Unknown platform ids are filtered instead of sent to GraphQL.
- The macOS UI id is `darwin`, even when the schema value is `MAC_OS` or the legacy `MACOS`.
- A masked stored secret must round-trip as `null`, not as an empty replacement.
- An explicit empty value remains distinguishable from an untouched secret.
- Missing descriptions and script bodies become empty strings in form state.
- Missing timeouts use the shared edit-form default.
- The first tag supplies the legacy category display field, while all tag ids are retained for writes.
- Tag assignment is replacement-based because the complete `tagIds` collection is sent.

## Maintenance Guidance

When the generated schema changes, prefer extending string compatibility maps or deriving mappings from current enum values rather than indexing directly by generated enum members. This keeps a schema rename from becoming a frontend compile failure and prevents stale UI options from generating invalid variables.

Changes to secret behavior should be reviewed together with the editor's `ScriptArgument` handling and the script API contract. In particular, do not collapse `null` and `''`: they represent different server operations. Changes to argument formatting should be coordinated with the `script-key-values` utility and any consumer that expects the legacy space-delimited representation.

For the implementation, see the verified source file at [script-mappers.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/utils/script-mappers.ts).