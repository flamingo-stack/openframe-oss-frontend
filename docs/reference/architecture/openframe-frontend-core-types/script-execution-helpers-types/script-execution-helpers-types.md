# Script Execution Helpers Types

The Script Execution Helpers Types module centralizes the presentation and formatting rules used by script execution history and execution-detail views. It converts schema-level statuses, failure reasons, privilege levels, and initiator or output records into stable values suitable for tables, badges, avatars, and detail panels.

The implementation is in [`execution-helpers.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/utils/execution-helpers.ts). The module is part of the scripts area of the OpenFrame OSS Frontend application and consumes shared presentation definitions from `@flamingo-stack/openframe-frontend-core`, generated schema enums, and two local utilities: `presentationFor` and `EMPTY_VALUE`.

## Purpose and Scope

The module provides five related responsibilities:

- Keep execution status labels, badge variants, and in-flight behavior in one exhaustive table.
- Keep failure-reason labels synchronized with the schema enum.
- Present privilege levels using user-facing terminology.
- Format execution initiators consistently, including safe fallbacks for incomplete user records.
- Combine all execution output streams into one readable string without losing diagnostic context.

It is a presentation and normalization layer. It does not execute scripts, poll a backend, mutate execution state, or decide whether a user is authorized to run a script.

## Architecture Overview

```mermaid
flowchart TD
    SchemaEnums["Generated Schema Enums"] --> Helpers["Execution Helpers"]
    CoreLibrary["OpenFrame Frontend Core Presentation Tables"] --> Helpers
    ExhaustiveMap["presentationFor Utility"] --> Helpers
    EmptyValue["EMPTY_VALUE Constant"] --> Helpers
    Helpers --> History["Execution History Table"]
    Helpers --> Details["Execution Details Page"]
    Helpers --> Diagnostics["Output and Diagnostic Views"]
```

The helper module deliberately sits between domain data and UI components. Shared tables from the frontend core provide the canonical status and failure-reason presentation data, while the local functions add defensive handling for values received as nullable strings or values not yet known to the current schema.

## Public API

### Status Presentation Helpers

| Helper | Input | Result | Behavior |
| --- | --- | --- | --- |
| `executionStatusLabel` | Nullable status or string | `string` | Returns the configured human label, the raw value for an unknown non-empty status, or `EMPTY_VALUE`. |
| `executionStatusVariant` | Nullable status or string | `TagVariant` | Returns the configured badge variant, or `grey` when the status is absent or unknown. |
| `isExecutionInFlight` | Nullable status or string | `boolean` | Returns the configured polling state, or `false` for absent or unknown values. |
| `executionFailureReasonLabel` | Nullable failure reason or string | `string | undefined` | Returns the configured reason label, the raw reason for an unknown non-empty value, or `undefined`. |

`TagVariant` is an alias of `ScriptExecutionStatusVariant`, so consumers use the same variant vocabulary as the shared frontend-core presentation model.

### Privilege Formatting

`privilegeLevelLabel` maps generated privilege values to the following display labels:

| Schema value | Display label | Meaning in the helper contract |
| --- | --- | --- |
| `ADMIN` | `System` | Execution runs elevated as the system account. |
| `USER` | `User` | Execution runs as the ordinary user context. |
| `ELEVATED_USER` | `Elevated User` | Execution runs as the logged-on Windows user with the UAC token. |

A known value receives its configured label. An unknown non-empty value is returned as text, and a missing value uses `EMPTY_VALUE`.

### Initiator Formatting

`InitiatorLike` is an internal structural interface with optional nullable `firstName`, `lastName`, and `email` fields. It is intentionally narrower than a complete user model, allowing the helpers to accept records from different API or UI contexts.

`initiatorName` applies this precedence order:

1. Join the available first and last names with a single space.
2. Fall back to the email address.
3. Fall back to `Unknown` when no user or identifying field is available.

`initiatorInitials` applies a related avatar fallback policy:

1. Use the first character of the first name and the first character of the last name when either exists.
2. Uppercase the resulting one- or two-character value.
3. If names are unavailable, use the first two trimmed email characters.
4. Use `UN` when no identifying information is available.

The implementation trims names before extracting initials. It does not attempt to derive initials from multiple words in a name or from the full email address beyond its first two characters.

### Execution Output Formatting

`ExecutionOutput` is an internal structural interface with optional nullable `stdout`, `stderr`, and `error` fields. `executionOutput` preserves every non-empty channel in this order:

1. Standard output.
2. Standard error.
3. Dispatch or execution error.

Each retained channel is separated by a blank line. The function therefore preserves progress written to standard output even when the execution also writes a failure reason to standard error. When all fields are empty, null, or absent, it returns an empty string.

## Exhaustive Mapping Design

The module uses two compile-time checked mappings:

- `EXECUTION_STATUS_PRESENTATION` is typed as `Record<ScriptExecutionStatus, ScriptExecutionStatusPresentation>` and receives the shared `SCRIPT_EXECUTION_STATUS_PRESENTATION` table.
- `EXECUTION_FAILURE_REASON_LABELS` is typed as `Record<ExecutionFailureReason, string>` and receives the shared `SCRIPT_EXECUTION_FAILURE_REASON_LABELS` table.

This design makes schema evolution visible during type checking. When generated enums gain a new member, the shared table must provide the corresponding label and, for statuses, a color variant and in-flight answer before the application compiles successfully. Runtime fallback behavior still protects the UI when an unknown string arrives from an older or newer service.

```mermaid
flowchart LR
    Backend["Execution Service"] --> Generated["Generated Enum Values"]
    Generated --> StatusTable["Exhaustive Status Table"]
    Generated --> ReasonTable["Exhaustive Failure Reason Table"]
    StatusTable --> StatusHelpers["Status Helper Functions"]
    ReasonTable --> ReasonHelper["Failure Reason Helper"]
    StatusHelpers --> Badge["Label, Variant, Polling State"]
    ReasonHelper --> ReasonLabel["Human Failure Reason"]
```

## Data Flow

```mermaid
sequenceDiagram
    participant Source as Execution Record
    participant Helper as Script Execution Helpers
    participant Table as Presentation Tables
    participant View as Script View
    Source->>Helper: Provide status, reason, privilege, initiator, and output
    Helper->>Table: Look up known enum value
    Table-->>Helper: Presentation metadata or no match
    Helper->>Helper: Apply fallback and formatting rules
    Helper-->>View: Labels, variants, initials, and combined output
```

The lookup operation is delegated to `presentationFor`, which checks that the key is non-null and is an own property of the supplied map. This avoids indexing a map with `null` or `undefined` and prevents inherited properties from being treated as valid presentation entries.

## Process Flows

### Status Rendering

```mermaid
flowchart TD
    Start["Receive Execution Status"] --> Lookup["Look Up Status Presentation"]
    Lookup --> Known{{"Known Status?"}}
    Known -->|"Yes"| Label["Use Configured Label and Variant"]
    Known -->|"No"| Value{{"Non-Empty Value?"}}
    Value -->|"Yes"| Raw["Use Raw Status and Grey Variant"]
    Value -->|"No"| Empty["Use Empty Value and Grey Variant"]
    Label --> Poll["Read In-Flight Flag"]
    Raw --> PollDefault["Use False for In-Flight"]
    Empty --> PollDefault
```

### Initiator Rendering

```mermaid
flowchart TD
    User["Receive Initiator"] --> Present{{"Initiator Present?"}}
    Present -->|"No"| Unknown["Name: Unknown, Initials: UN"]
    Present -->|"Yes"| Names{{"Any Name Characters?"}}
    Names -->|"Yes"| NameResult["Use Name and Name Initials"]
    Names -->|"No"| Email{{"Email Present?"}}
    Email -->|"Yes"| EmailResult["Use Email and First Two Email Characters"]
    Email -->|"No"| Unknown
```

### Output Aggregation

```mermaid
flowchart TD
    Output["Receive stdout, stderr, and error"] --> Collect["Keep Non-Empty Fields"]
    Collect --> Order["Preserve stdout, stderr, error Order"]
    Order --> Join["Join with Blank Lines"]
    Join --> Result["Return Combined Diagnostic Text"]
```

## Integration Boundaries

### Shared Frontend Core

The module imports status and failure-reason presentation definitions from `@flamingo-stack/openframe-frontend-core/components/features`. That package owns the canonical user-facing status metadata consumed here. This module adds the application-facing functions and fallback semantics but does not duplicate the shared status labels or variants.

### Generated Schema Enums

`ScriptExecutionStatus`, `ExecutionFailureReason`, and `PrivilegeLevel` come from the generated schema-enum layer. The first two drive exhaustive mapping checks; `PrivilegeLevel` drives the local privilege label table. The generated values are therefore the contract boundary between backend execution data and frontend presentation.

### Local Utilities

- `presentationFor` performs safe map lookup for nullable or forward-compatible string values.
- `EMPTY_VALUE` supplies the repository's standard empty display value for status and privilege labels.

## Compatibility and Failure Handling

The helpers accept both generated enum types and plain strings for status, failure reason, and privilege inputs. This is important for data loaded from APIs, persisted records, or partially migrated services where a value may be present before the local generated schema has been updated.

Fallback behavior is intentionally conservative:

- Unknown status: raw text, `grey` variant, and not in flight.
- Unknown failure reason: raw text.
- Unknown privilege: raw text.
- Missing status or privilege: `EMPTY_VALUE`.
- Missing failure reason: `undefined`, allowing the caller to omit the field.
- Missing initiator: `Unknown` and `UN`.
- Empty output channels: omitted from the combined result.

These fallbacks prevent crashes while keeping recognized values governed by the typed presentation tables.

## Usage Pattern

A view should obtain all display values from the helpers rather than rebuilding mappings locally. A typical rendering sequence is:

```typescript
const label = executionStatusLabel(execution.status);
const variant = executionStatusVariant(execution.status);
const inFlight = isExecutionInFlight(execution.status);
const reason = executionFailureReasonLabel(execution.failureReason);
const initiator = initiatorName(execution.initiator);
const initials = initiatorInitials(execution.initiator);
const output = executionOutput(execution);
```

The example illustrates the intended boundary: the view supplies execution data and receives presentation-ready values. The exact execution record type may contain additional fields, but only the fields documented by the helper contracts are used here.

## Maintenance Guidance

When the execution schema changes:

1. Regenerate the schema enums using the repository's normal schema-generation workflow.
2. Update the shared frontend-core status or failure-reason presentation tables when a new enum member is introduced.
3. Confirm that status labels, variants, and in-flight behavior remain appropriate.
4. Verify fallback rendering for unknown string values.
5. Exercise both execution history and execution-detail consumers because this module is designed to keep their presentation synchronized.

When changing initiator or output formatting, preserve the documented precedence and ordering. These rules affect both visual consistency and the diagnostic usefulness of failed execution records.

## Summary

Script Execution Helpers Types is a small but important boundary module. It combines exhaustive compile-time contracts with runtime-safe fallbacks, ensuring that script execution data is displayed consistently across the frontend. Status and failure metadata come from the shared frontend core, schema enums provide the domain vocabulary, and local helpers handle nullable records, forward compatibility, avatar fallbacks, and complete output aggregation.
