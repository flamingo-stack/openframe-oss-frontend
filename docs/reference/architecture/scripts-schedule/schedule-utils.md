# Schedule Utils

The Schedule Utils module contains the data-shaping and comparison logic used by the schedule editor. It translates schedule criteria and per-script custom parameters between three representations:

- The editor's mutable, array-based form state.
- Stored schedule data returned by the API.
- Mutation and device-filter inputs sent back to the API.

The module is intentionally UI-independent. Components and hooks can use these functions to seed forms, calculate effective values, preview device matches, and produce minimal replacement payloads without duplicating backend-shape rules.

## Location And Scope

The module is located at `apps/web/src/app/(app)/scripts/schedule/utils/` and contains two utility files:

- [`schedule-criteria.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/utils/schedule-criteria.ts) defines criteria state, conversion, emptiness, and equality helpers.
- [`schedule-script-params.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/utils/schedule-script-params.ts) defines script override state, inheritance resolution, and sparse payload collection.

The parent Schedule Scripts feature owns schedule editing and execution views. Schedule hooks and schedule components consume the normalized values produced here; the module itself does not render UI, issue requests, or decide navigation behavior.

## Architectural Role

Schedule Utils acts as a boundary adapter. It keeps the editor convenient to operate while preserving the API's important semantics, especially the distinction between an empty list, a missing value, and `null`.

```mermaid
flowchart LR
    Editor["Schedule editor form"] --> Criteria["Schedule criteria utilities"]
    Editor --> Params["Schedule script parameter utilities"]
    Criteria --> Preview["Device preview filter"]
    Criteria --> CriteriaInput["Schedule criteria mutation input"]
    Params --> Effective["Effective script values"]
    Params --> ParamsInput["Sparse custom parameter input"]
    Preview --> Api["Schedule and device APIs"]
    CriteriaInput --> Api
    ParamsInput --> Api
    Api --> Stored["Stored schedule data"]
    Stored --> Criteria
    Stored --> Params
```

### Design Principles

1. **Normalize at the boundary.** Stored nullable arrays become ordinary arrays for form code.
2. **Preserve intent on writes.** Empty arrays clear criteria dimensions, while `null` preserves inheritance for a script parameter field.
3. **Use server filtering for previews.** Criteria are converted to the same device-filter dimensions used by the preview query.
4. **Compare semantic values.** Criteria equality ignores selection order, while script arguments and environment variables retain order.
5. **Keep overrides sparse.** A schedule stores only script fields that differ from the selected script's defaults.

## Schedule Criteria

### Data Model

`ScheduleCriteria` is the editor representation of the “Select Devices by Criteria” rule:

| Field | Type | Meaning |
| --- | --- | --- |
| `organizationIds` | `string[]` | Organization identifiers associated with target machines. |
| `deviceTypes` | `string[]` | Device type enum values. |
| `osTypes` | `string[]` | Operating system type values. The server intersects these with the schedule's supported platforms. |

`EMPTY_SCHEDULE_CRITERIA` provides the canonical unconstrained value, with all three arrays empty.

The matching model is **AND across dimensions and OR within a dimension**. A device must satisfy every non-empty dimension; selected values within one dimension form that dimension's whitelist. An empty dimension means “no constraint,” not “match nothing.” Therefore, all three dimensions empty means that every supported device is eligible.

`StoredScheduleCriteria` mirrors the nullable API shape. Its fields are optional and nullable because the rule may be absent, notably for a `SPECIFIC` schedule.

### Criteria Conversion Flow

```mermaid
flowchart TD
    Stored["Stored criteria or null"] --> FromStored["criteriaFromStored"]
    FromStored --> Form["Normalized ScheduleCriteria"]
    Form --> ToFilter["criteriaToFilter"]
    Form --> ToInput["criteriaToInput"]
    ToFilter --> Preview["Device preview query"]
    ToInput --> Mutation["Schedule mutation"]
    Form --> Unconstrained["isCriteriaUnconstrained"]
    Form --> Equal["criteriaEqual"]
```

### `criteriaFromStored`

`criteriaFromStored` accepts a stored criteria object, `null`, or `undefined` and returns a `ScheduleCriteria` value.

- A missing stored rule returns `EMPTY_SCHEDULE_CRITERIA`.
- A nullable field becomes a new array through spread syntax.
- The form receives mutable arrays and does not retain references to API response arrays.
- Nullability is handled once, at the utility boundary.

This behavior makes the editor's state predictable: consumers can always read `.length`, append selections, and clear a dimension without checking for `null`.

### `criteriaToFilter`

`criteriaToFilter` creates a `DeviceFilterInput` for live device preview. It copies only non-empty dimensions:

- Non-empty `organizationIds` becomes the organization filter.
- Non-empty `deviceTypes` becomes the device type filter.
- Non-empty `osTypes` becomes the operating system filter.
- Empty dimensions are omitted, preserving the server's “no constraint” behavior.

The schedule criteria dimensions are a strict subset of the device filter dimensions. This lets the preview use the server's matching implementation rather than approximating matching rules in the browser.

### `criteriaToInput`

`criteriaToInput` creates the schedule mutation shape and always includes all three dimensions, including empty arrays. This is deliberate:

- `[]` means that a dimension is explicitly cleared.
- Omitting a dimension could leave an old value in place when a backend interprets omission or `null` as “unchanged.”
- The returned type is `Required<ScheduleCriteria>`, documenting that all dimensions are present on writes.

### `isCriteriaUnconstrained`

`isCriteriaUnconstrained` returns `true` only when all three arrays are empty. It identifies the rule that targets every supported device and can be used by the editor for labels, summaries, or validation messages.

### `criteriaEqual`

`criteriaEqual` compares each dimension as an unordered set-like list. It sorts copies of both arrays and compares their joined values. The original arrays are not mutated.

Selection order is therefore ignored because dropdown click order is not part of the schedule rule. The implementation assumes the arrays represent distinct selections, as they do in the editor. It is not a general-purpose duplicate-aware multiset comparison.

## Script Custom Parameters

### Data Model

A schedule can run one or more scripts. Each script may use its own defaults or override those defaults for the schedule. The stored representation is sparse and keyed by `scriptId`.

| Type | Purpose |
| --- | --- |
| `StoredScriptCustomParams` | API representation of one stored override. `args` and `envVars` are nullable because each field can inherit independently. |
| `ScriptCustomParamsInput` | Mutation representation of one override. Each field is either a complete replacement or `null` to inherit. |
| `ScriptParamsEntry` | Form row containing current values plus the selected script's defaults. |
| `StoredEnvVars` | Nullable stored environment-variable list, including secret metadata and nullable masked values. |

The override is **per field**, not all-or-nothing:

- `args: null` inherits the selected script's default arguments.
- `args: []` explicitly runs with no arguments.
- `envVars: null` inherits the selected script's environment variables.
- `envVars: []` explicitly runs with no environment variables.

The distinction between `null` and an empty array is essential. `null` represents inheritance; an empty array represents an intentional empty replacement.

### Sparse Override Architecture

```mermaid
flowchart LR
    Script["Selected script defaults"] --> FormRow["ScriptParamsEntry"]
    StoredOverride["Stored override by scriptId"] --> Lookup["customParamsByScriptId"]
    Lookup --> FormRow
    FormRow --> Effective["effectiveScriptParams"]
    FormRow --> Collect["collectScriptCustomParams"]
    Script --> Collect
    Collect --> Sparse["Sparse replacement input"]
    Sparse --> ScheduleMutation["Schedule mutation"]
```

### `toEnvVarInputs`

`toEnvVarInputs` converts stored environment variables into the write shape used by the form and mutation layer.

- A missing or `null` list becomes an empty list.
- `name` and `secret` are preserved.
- A secret with a masked `null` value remains `null`. This allows an untouched secret to compare equal to the stored/default representation without exposing its value.
- A non-secret `null` value becomes an empty string, because ordinary variables need a concrete editable value.
- Each result is a new object, so form edits do not mutate stored response data.

### `customParamsByScriptId`

`customParamsByScriptId` indexes stored overrides in a `Map` keyed by `scriptId`. A missing or `null` collection produces an empty map.

The map supports efficient lookup when form rows are initialized. Since the backend model is keyed by script rather than by schedule-entry position, all occurrences of a script share the same stored override.

### `effectiveScriptParams`

`effectiveScriptParams` resolves what a script actually runs with. It selects each field independently:

1. Use the custom `args` when that field is not `null` or `undefined`.
2. Otherwise use the script's `defaultArgs`.
3. Use the custom `envVars` when present.
4. Otherwise convert the script's own stored `envVars` with `toEnvVarInputs`.

The nullish-coalescing behavior is intentional. An override containing `args: []` must remain an empty argument list rather than falling through to defaults.

```mermaid
flowchart TD
    Start["Script and optional override"] --> ArgsCheck{{"Custom args present?"}}
    ArgsCheck -->|"yes, including empty list"| CustomArgs["Use custom args"]
    ArgsCheck -->|"no, null or undefined"| DefaultArgs["Use default args"]
    Start --> EnvCheck{{"Custom env vars present?"}}
    EnvCheck -->|"yes, including empty list"| CustomEnv["Use custom env vars"]
    EnvCheck -->|"no, null or undefined"| DefaultEnv["Convert default env vars"]
    CustomArgs --> Result["Effective script parameters"]
    DefaultArgs --> Result
    CustomEnv --> Result
    DefaultEnv --> Result
```

### `collectScriptCustomParams`

`collectScriptCustomParams` converts form rows into the sparse list sent to the schedule mutation.

For each row, it:

1. Skips rows without a `scriptId`.
2. Skips later occurrences of a script already collected.
3. Serializes form arguments with `serializeKeyValues` using a space separator.
4. Converts form environment variables with `envVarsToInput`.
5. Compares the resulting arguments with `defaultArgs` in order.
6. Compares environment variables by position and by `name`, `value`, and `secret`.
7. Omits the row when both fields still equal the script defaults.
8. Emits a complete replacement for each changed field and `null` for each unchanged field.

The result is a de-duplicated list keyed by script ID. This preserves inheritance when the underlying script changes later, because unchanged fields are not frozen into the schedule.

### Repeated Scripts

A schedule may contain the same script more than once. Because the stored schema has no per-entry identifier, repeated occurrences necessarily share one override.

The utility keeps the first occurrence of a given `scriptId` and ignores later occurrences. This is safe only because the schedule form is expected to reject conflicting repeated rows before collection. If repeated rows disagree, the form must surface that conflict rather than relying on this utility to represent two independent overrides.

## End-To-End Processing

The following sequence shows how a schedule editor can use both halves of the module during load, preview, and save.

```mermaid
sequenceDiagram
    participant Api as API
    participant Utils as Schedule Utils
    participant Form as Schedule form
    participant Preview as Device preview
    Api-->>Utils: Stored criteria and script overrides
    Utils->>Utils: Normalize nullable arrays
    Utils->>Form: Seed criteria and script rows
    Form->>Utils: Current criteria
    Utils->>Preview: DeviceFilterInput for non-empty dimensions
    Preview-->>Form: Server-resolved matching devices
    Form->>Utils: Edited script rows and criteria
    Utils->>Utils: Compare values with defaults
    Utils->>Api: Full criteria dimensions and sparse script overrides
    Api-->>Form: Saved schedule
```

## API Semantics At A Glance

| Situation | Representation | Meaning |
| --- | --- | --- |
| Criteria field is empty in editor | `[]` | No constraint for that dimension. |
| Criteria field is written | `[]` included in mutation | Clear any prior values for that dimension. |
| Stored criteria is absent | `null` or `undefined` | Normalize to an unconstrained rule. |
| Script arguments inherit defaults | `args: null` | Do not override script arguments. |
| Script arguments intentionally empty | `args: []` | Run without arguments. |
| Script environment variables inherit defaults | `envVars: null` | Do not override script environment variables. |
| Script environment variables intentionally empty | `envVars: []` | Run without environment variables. |
| Form values equal script defaults | No emitted entry | Preserve future inheritance and keep payload sparse. |
| Secret value is masked | `value: null`, `secret: true` | Preserve the masked value without treating it as an edit. |

## Integration Guidance

### When Loading A Schedule

1. Pass the stored device criteria to `criteriaFromStored`.
2. Index stored script overrides with `customParamsByScriptId`.
3. Resolve each script's displayed or executable values with `effectiveScriptParams`.
4. Preserve the selected script defaults in each `ScriptParamsEntry`; collection depends on them.

### When Showing A Device Preview

1. Read the current `ScheduleCriteria` from the form.
2. Pass it through `criteriaToFilter`.
3. Use the resulting filter with the existing device-preview query.
4. Treat an empty filter as unconstrained and let the server determine supported devices.

### When Saving

1. Convert criteria with `criteriaToInput`; do not omit empty dimensions.
2. Convert script rows with `collectScriptCustomParams`.
3. Send the resulting sparse list as the complete replacement for stored custom parameters.
4. Keep duplicate-script validation in the form layer, before collection.

## Correctness Considerations

- Do not replace `??` with truthiness checks when resolving overrides. Empty arrays are meaningful values.
- Do not merge custom environment variables with defaults. An override is a full replacement for that field.
- Do not use `criteriaEqual` to compare ordered script arguments or environment variables. Criteria selections are order-insensitive; script values are order-sensitive.
- Do not omit empty criteria arrays from mutation input when the intent is to clear a previous selection.
- Do not treat a masked secret `null` as an instruction to erase the secret.
- Do not assume duplicate script occurrences have independent persisted parameters; the storage key is `scriptId`.

## Dependency Boundaries

The module depends on shared schedule helpers for serialization and environment-variable mapping, and on the shared frontend core package for `DeviceFilterInput`, `ScriptArgument`, and related API types. It returns plain TypeScript values and has no runtime dependency on React, a router, or a network client.

```mermaid
flowchart TD
    CriteriaUtils["schedule-criteria.ts"] --> DeviceTypes["DeviceFilterInput from frontend core"]
    ParamsUtils["schedule-script-params.ts"] --> ScriptTypes["ScriptArgument from frontend core"]
    ParamsUtils --> KeyValues["Shared script key-value serializer"]
    ParamsUtils --> EnvMapper["Shared environment-variable mapper"]
    ScheduleFeature["Schedule components and hooks"] --> CriteriaUtils
    ScheduleFeature --> ParamsUtils
```

## Testing Focus

Tests for consumers of Schedule Utils should cover the semantic boundaries rather than only happy-path object conversion:

- Missing, `null`, and partially populated stored criteria.
- Empty criteria dimensions and explicit clearing behavior.
- Criteria equality with different selection orders.
- Criteria preview filters that omit empty dimensions.
- Custom arguments and environment variables independently inheriting defaults.
- Empty custom arrays remaining explicit overrides.
- Secret environment variables with masked values.
- Rows whose values equal defaults being omitted from the payload.
- Repeated script IDs producing one entry.
- Conflicting repeated script rows being rejected before collection.

## Summary

Schedule Utils is the schedule feature's semantic boundary. Its criteria helpers normalize and compare device-selection rules while preserving server-side preview behavior. Its script-parameter helpers resolve field-level inheritance, protect masked secrets, and produce sparse replacement payloads keyed by script ID. Keeping these rules centralized prevents UI components and hooks from accidentally changing the meaning of empty arrays, `null`, defaults, or repeated scripts.
