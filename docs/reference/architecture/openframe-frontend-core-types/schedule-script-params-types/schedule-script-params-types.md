# Schedule Script Params Types

The Schedule Script Params Types module defines the data model and transformation rules for script arguments and environment variables attached to scheduled script runs. It bridges the schedule-edit form, the selected script's defaults, and the backend `ScriptSchedule.scriptCustomParams` representation.

The module is implemented in [`schedule-script-params.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/utils/schedule-script-params.ts). It is a focused TypeScript utility module: it does not render UI, perform network requests, or persist state. Its responsibility is to preserve field-level inheritance while producing the sparse write payload expected by schedule mutations.

## Module Responsibilities

The Schedule Script Params Types module provides four related responsibilities:

- Represent stored customizations returned by schedule queries.
- Represent the editable script-row state used by the schedule form.
- Resolve effective run parameters from a script's defaults and an optional override.
- Convert editable rows into a sparse, full-replacement write payload.

The module treats arguments and environment variables independently. A schedule can override arguments while continuing to inherit environment variables, or override environment variables while continuing to inherit arguments.

## Architecture Overview

```mermaid
flowchart LR
    ScriptDefaults["Selected Script Defaults"] --> FormRows["Schedule Form Rows"]
    StoredOverrides["Stored Script Custom Params"] --> Lookup["Lookup By Script ID"]
    Lookup --> Effective["Effective Script Params"]
    ScriptDefaults --> Effective
    FormRows --> Collect["Collect Custom Params"]
    Collect --> Payload["Sparse Schedule Write Payload"]
    Effective --> FormRows
```

The module sits between script metadata and schedule persistence:

1. Script defaults provide the inherited arguments and environment variables.
2. Stored overrides are indexed by `scriptId` when a schedule is loaded.
3. Effective parameters seed or describe what each scheduled script actually runs with.
4. Form rows capture user edits together with the original defaults.
5. Collection compares each row against those defaults and emits only changed fields.

## Core Data Model

### Stored Script Custom Params

`StoredScriptCustomParams` models one entry returned by the schedule detail query or schedule mutations:

```typescript
interface StoredScriptCustomParams {
  readonly scriptId: string;
  readonly args?: ReadonlyArray<string> | null;
  readonly envVars?: ReadonlyArray<StoredEnvVar> | null;
}
```

Important semantics:

- `scriptId` identifies the script whose parameters are overridden.
- `args: null` means the schedule inherits the script's `defaultArgs`.
- `envVars: null` means the schedule inherits the script's default environment variables.
- An empty `args` array is meaningful: it explicitly means that the script runs without arguments.
- The stored environment-variable shape can include `secret` and nullable `value` fields. A masked secret is preserved as `null` rather than converted to an empty string.
- The list is sparse. An absent entry means that the schedule has no custom parameters for that script.

The `readonly` annotations describe the read-side contract. They prevent accidental mutation of query results while the form or transformation code is preparing its own editable values.

### Script Custom Params Input

`ScriptCustomParamsInput` is the write shape expected by the schedule mutation:

```typescript
interface ScriptCustomParamsInput {
  scriptId: string;
  args: string[] | null;
  envVars: ScriptEnvVarInput[] | null;
}
```

Both fields use full-replacement semantics rather than merge semantics:

- A non-null `args` array replaces the script's default arguments for this schedule.
- A non-null `envVars` array replaces the script's default environment variables for this schedule.
- `null` removes the override for that field and restores inheritance.
- The collected array contains no entry for a script whose two fields still match its defaults.

### Script Params Entry

`ScriptParamsEntry` is the form-facing row model:

```typescript
interface ScriptParamsEntry {
  scriptId: string;
  args: ScriptArgument[];
  envVars: ScriptArgument[];
  defaultArgs: string[];
  defaultEnvVars: ScriptEnvVarInput[];
}
```

The row stores both current values and the selected script's defaults. Keeping both values in the row allows `collectScriptCustomParams` to determine whether a field is genuinely customized instead of serializing every visible value as an override.

The two `ScriptArgument` collections are editable form values. `defaultArgs` and `defaultEnvVars` are the comparison baseline. The defaults are not merely initial values: they define whether inheritance should be retained in the write payload.

## Supporting Transformations

### Environment Variable Normalization

`toEnvVarInputs` converts stored environment variables into the write and form representation:

```typescript
function toEnvVarInputs(
  envVars: ReadonlyArray<StoredEnvVar> | null | undefined,
): ScriptEnvVarInput[]
```

Its behavior is intentionally asymmetric for nullable values:

| Stored value | Result | Reason |
|---|---|---|
| Plain variable with `value: null` | `value: ''` | A missing non-secret value becomes an editable empty value. |
| Secret with `value: null` | `value: null` | A masked secret remains unknown and must not be replaced accidentally. |
| Missing or null list | `[]` | The form and comparison logic use an empty collection. |
| Present `secret` flag | Same boolean value, defaulting to `false` | Keeps the write shape explicit. |

This preserves the important distinction between an unseen secret and a plain variable whose value is empty.

### Indexing Stored Overrides

`customParamsByScriptId` creates a `Map` keyed by script ID:

```typescript
function customParamsByScriptId(
  params: ReadonlyArray<StoredScriptCustomParams> | null | undefined,
): Map<string, StoredScriptCustomParams>
```

Null, undefined, and empty input produce an empty map. The map is used to seed or inspect schedule rows without repeatedly scanning the stored list. The script ID, rather than the row position, is the identity of an override.

### Resolving Effective Parameters

`effectiveScriptParams` computes the parameters a script will actually run with:

```typescript
function effectiveScriptParams(
  script: {
    readonly defaultArgs?: ReadonlyArray<string> | null;
    readonly envVars?: ReadonlyArray<StoredEnvVar>;
  },
  custom: StoredScriptCustomParams | undefined,
): {
  args: string[];
  envVars: ScriptEnvVarInput[];
}
```

Resolution is performed independently for each field:

```mermaid
flowchart TD
    Start["Resolve Script Parameters"] --> ArgsCheck{{"Custom Arguments Present?"}}
    ArgsCheck -->|"Yes"| CustomArgs["Use Custom Arguments"]
    ArgsCheck -->|"No"| DefaultArgs["Use Script Default Arguments"]
    CustomArgs --> EnvCheck{{"Custom Environment Variables Present?"}}
    DefaultArgs --> EnvCheck
    EnvCheck -->|"Yes"| CustomEnv["Normalize Custom Environment Variables"]
    EnvCheck -->|"No"| DefaultEnv["Normalize Script Environment Variables"]
    CustomEnv --> Result["Return Effective Parameters"]
    DefaultEnv --> Result
```

The implementation uses nullish coalescing for this decision. Consequently, an override with `args: []` is retained as an explicit empty argument list; it does not fall through to the script default. Environment variables follow the same field-level rule.

## Collecting The Write Payload

`collectScriptCustomParams` transforms form rows into the sparse write payload:

```typescript
function collectScriptCustomParams(
  entries: ReadonlyArray<ScriptParamsEntry>,
): ScriptCustomParamsInput[]
```

The process is:

1. Create an empty map keyed by `scriptId`.
2. Skip rows without a script ID.
3. Skip later rows for a script ID already seen.
4. Serialize the row's argument fields with `serializeKeyValues` using a space separator.
5. Convert the row's environment variables with `envVarsToInput`.
6. Compare each converted field with its corresponding default.
7. Omit the row when neither field changed.
8. Emit `null` for an unchanged field and the full replacement value for a changed field.
9. Return the map values as an array.

```mermaid
flowchart TD
    Rows["Form Script Rows"] --> Iterate["Inspect Rows In Order"]
    Iterate --> HasId{{"Script ID Present?"}}
    HasId -->|"No"| Next["Skip Row"]
    HasId -->|"Yes"| Seen{{"Script ID Already Seen?"}}
    Seen -->|"Yes"| Next
    Seen -->|"No"| Convert["Serialize Arguments And Environment Variables"]
    Convert --> CompareArgs["Compare Arguments With Defaults"]
    Convert --> CompareEnv["Compare Environment Variables With Defaults"]
    CompareArgs --> Changed{{"Either Field Changed?"}}
    CompareEnv --> Changed
    Changed -->|"No"| Next
    Changed -->|"Yes"| Emit["Emit Changed Fields And Null For Inherited Fields"]
    Emit --> Payload["Return Sparse Payload"]
    Next --> More{{"More Rows?"}}
    More -->|"Yes"| Iterate
    More -->|"No"| Payload
```

### Field-Level Inheritance

The output for a row is determined per field. For example, if only arguments differ from the defaults, the result has the following shape:

```typescript
{
  scriptId: 'script-123',
  args: ['--repair', 'full'],
  envVars: null,
}
```

If only environment variables differ, `args` is `null`. This prevents an argument edit from freezing the current environment-variable defaults, and vice versa. Future edits to the underlying script can therefore continue to flow into the schedule for every inherited field.

### Full Replacement For Changed Fields

A changed environment-variable field is emitted as the complete normalized array, not as a patch. Deleting one variable or reordering variables therefore produces a full replacement. Consumers of `ScriptCustomParamsInput` must preserve this PUT-style behavior and must not interpret the array as an additive merge.

## Duplicate Script Entries

A schedule may contain the same script more than once. The override schema is keyed only by `scriptId`, so it cannot represent separate custom parameters for two occurrences of the same script.

`collectScriptCustomParams` therefore keeps the first row for a script ID and ignores later rows. This is safe only because the schedule-edit form is expected to reject conflicting repeated rows. Repeated rows that agree collapse to one identical override; conflicting rows must be surfaced as a form validation error rather than silently choosing a value.

```mermaid
flowchart LR
    Recipe["Schedule Recipe"] --> First["Script A, First Occurrence"]
    Recipe --> Second["Script A, Second Occurrence"]
    First --> Key["Shared Key: scriptId"]
    Second --> Key
    Key --> Rule["Rows Must Agree Or Form Rejects Conflict"]
    Rule --> Stored["One Stored Override"]
```

This identity rule is distinct from positional identity. Reordering schedule rows does not create a new override key, while two occurrences of the same script still share one customization.

## Data Flow Through The Schedule Editor

```mermaid
sequenceDiagram
    participant Defaults as Script Defaults
    participant Store as Schedule Data
    participant Form as Schedule Editor
    participant Mapper as Parameter Mapper
    participant Backend as Schedule Mutation
    Store-->>Form: Stored custom parameter entries
    Defaults-->>Mapper: Script default arguments and environment variables
    Mapper->>Form: Effective values for each script row
    Form->>Mapper: Edited rows with original defaults
    Mapper->>Mapper: Compare fields and remove unchanged inheritance
    Mapper->>Backend: Sparse ScriptCustomParamsInput array
    Backend-->>Store: Replace stored custom parameter set
```

The write operation is a replacement of the stored set. An empty result from `collectScriptCustomParams` represents a schedule with no custom script parameters and should clear the previously stored customizations when passed to the corresponding mutation.

## Invariants And Edge Cases

### Null Versus Empty

The module distinguishes three states:

- `null`: inherit the script's default for that field.
- `[]`: explicitly use no arguments or no environment variables.
- Non-empty array: explicitly use the supplied values.

This distinction must be preserved when adding or changing callers. Replacing nullish checks with truthiness checks would incorrectly treat an empty override as absent.

### Secret Environment Variables

A secret returned with a masked null value remains null after `toEnvVarInputs`. This allows an untouched secret to compare equal to its default and prevents the form from sending a fabricated empty secret. Plain variables with null values are normalized to an empty string because an empty plain value is editable and safe to represent directly.

### Missing Script IDs

Rows without a `scriptId` are ignored by `collectScriptCustomParams`. They cannot be associated with a backend override and therefore do not contribute to the payload.

### Ordering

The returned payload follows the first-seen order of unique script IDs because it is derived from a JavaScript `Map`. The backend contract is keyed by script ID, so callers should not rely on payload order for identity.

### Input Immutability

The resolver returns new arrays for arguments and normalized environment variables. The collection function also creates a new map and output array. Callers can therefore use the result as a mutation payload without modifying the stored query data or the original form row collections.

## Complexity

For `n` form rows, collection performs a single pass over the rows, with field comparisons proportional to the argument and environment-variable list lengths. Its map lookup and duplicate detection are constant-time on average:

- Row traversal: `O(n)` before accounting for field lengths.
- Per-row comparison: `O(a + e)`, where `a` is the argument count and `e` is the environment-variable count.
- Stored override indexing: `O(m)` for `m` stored entries.
- Effective parameter resolution: linear in the selected environment-variable list and argument list copied.

## Extension Guidance

When extending this module:

1. Preserve the distinction between null inheritance and empty explicit values.
2. Compare arguments and environment variables independently.
3. Keep secret values nullable when they are masked or unseen.
4. Treat `scriptId` as the only persistence identity for an override.
5. Emit complete replacement arrays for changed fields.
6. Update duplicate-row validation if the schedule form's repeat-script behavior changes.
7. Keep normalization symmetric between effective-value resolution and payload collection so comparisons do not create false changes.

For the surrounding schedule form behavior, refer to the schedule editor implementation and its validation rules in the repository. This module intentionally contains no UI validation, mutation invocation, or duplicate-conflict presentation logic.

## Summary

Schedule Script Params Types protects the schedule editor's inheritance model. It resolves effective values from defaults and overrides, preserves explicit empty values, safeguards masked secrets, and emits only the field-level customizations required by the backend. Its central design choice is to represent overrides sparsely by `scriptId` while keeping arguments and environment variables independently inheritable.
