# Schedule Criteria Types

The Schedule Criteria Types module defines the normalized criteria model used by the schedule editor to select devices. It converts between the editor's always-array representation, the persisted `ScriptSchedule.deviceCriteria` shape, the device-filter shape used for live previews, and the mutation input used to save a schedule.

The module is intentionally small and has no runtime state, network access, or UI rendering. Its functions provide the boundary between schedule editing and the APIs that persist schedules or resolve matching devices.

Source: [`schedule-criteria.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/utils/schedule-criteria.ts)

## Purpose And Responsibilities

Schedule criteria are three independent whitelists:

- `organizationIds` selects organizations.
- `deviceTypes` selects `DeviceType` values.
- `osTypes` selects operating-system values.

The matching model is **AND across dimensions** and **OR within a dimension**. A device must satisfy every dimension that contains values. An empty dimension imposes no constraint, so an entirely empty rule targets every supported device rather than no devices.

The module has four primary responsibilities:

1. Normalize nullable stored values into mutable arrays for editor state.
2. Produce a device filter for the server-backed live preview.
3. Produce a complete mutation payload so cleared dimensions are persisted.
4. Compare criteria as sets, ignoring selection order.

## Architecture Overview

```mermaid
flowchart LR
    StoredSchedule["Persisted ScriptSchedule.deviceCriteria"] -->|"criteriaFromStored"| EditorCriteria["ScheduleCriteria editor model"]
    EditorCriteria -->|"criteriaToFilter"| DeviceFilter["DeviceFilterInput preview filter"]
    DeviceFilter --> Preview["Server device preview"]
    EditorCriteria -->|"criteriaToInput"| MutationInput["Schedule mutation input"]
    MutationInput --> Persistence["Schedule persistence"]
    EditorCriteria -->|"criteriaEqual and isCriteriaUnconstrained"| EditorBehavior["Editor decisions"]
```

The editor model is the central representation. It prevents editor code from repeatedly handling the distinction between `null`, an absent property, and an empty array. Conversion functions restore the representation expected at each external boundary.

## Core Data Model

### `ScheduleCriteria`

`ScheduleCriteria` is the editor-facing model:

```typescript
interface ScheduleCriteria {
  organizationIds: string[];
  deviceTypes: string[];
  osTypes: string[];
}
```

All three properties are required mutable arrays. This gives selection controls a consistent value shape and makes clearing a selection explicit by assigning an empty array.

The values have these meanings:

| Property | Meaning | Matching behavior |
| --- | --- | --- |
| `organizationIds` | Raw organization identifiers from `Machine.organization.organizationId` | A device matches when its organization is one of the selected identifiers. |
| `deviceTypes` | `DeviceType` enum values | A device matches when its type is one of the selected values. |
| `osTypes` | `Machine.osType` strings | A device matches when its operating system is selected and supported by the schedule. |

The `osTypes` description is important: the schedule's supported platforms are applied server-side in addition to this criterion. The module does not duplicate that intersection locally.

### `EMPTY_SCHEDULE_CRITERIA`

`EMPTY_SCHEDULE_CRITERIA` is the canonical unconstrained value:

```typescript
const EMPTY_SCHEDULE_CRITERIA: ScheduleCriteria = {
  organizationIds: [],
  deviceTypes: [],
  osTypes: [],
};
```

`criteriaFromStored` returns this value when there is no stored rule. Consumers should treat it as the semantic default for an absent rule. As with any shared object constant, callers should avoid mutating it directly; create a new criteria object when changing editor state.

### `StoredScheduleCriteria`

`StoredScheduleCriteria` models the persisted rule read from `ScriptSchedule.deviceCriteria`:

```typescript
interface StoredScheduleCriteria {
  readonly organizationIds?: ReadonlyArray<string> | null;
  readonly deviceTypes?: ReadonlyArray<string> | null;
  readonly osTypes?: ReadonlyArray<string> | null;
}
```

Each dimension is optional and nullable because persisted data may omit a property or represent it as `null`. The properties are read-only and may be immutable arrays, which prevents the editor from accidentally modifying the source object.

The stored rule is documented as `null` for `SPECIFIC` schedules. The module itself does not inspect the schedule type; callers provide the stored value and decide when criteria apply.

## Conversion Functions

### `criteriaFromStored`

Signature:

```typescript
function criteriaFromStored(
  stored: StoredScheduleCriteria | null | undefined,
): ScheduleCriteria
```

Behavior:

1. If `stored` is `null` or `undefined`, return `EMPTY_SCHEDULE_CRITERIA`.
2. Otherwise, read each optional dimension.
3. Convert `null` or an omitted property to `[]`.
4. Spread each available array into a new mutable array.

This is a defensive normalization step. The returned arrays are not aliases of the stored arrays, so editor operations can update them without mutating the persisted representation.

```mermaid
flowchart TD
    Start["Stored criteria"] --> Present{{"Value present?"}}
    Present -->|"No"| Empty["Use empty criteria"]
    Present -->|"Yes"| Normalize["Normalize each missing or null dimension to an empty array"]
    Normalize --> Clone["Clone arrays into mutable editor values"]
    Empty --> Editor["ScheduleCriteria"]
    Clone --> Editor
```

### `criteriaToFilter`

Signature:

```typescript
function criteriaToFilter(criteria: ScheduleCriteria): DeviceFilterInput
```

The function creates an initially empty filter and copies only non-empty dimensions into it. The resulting filter has the same three selection dimensions as the schedule criteria and can be passed to the server-backed device lookup used by the live preview.

For example, criteria with an organization selection and no device-type or operating-system selection produces a filter containing only `organizationIds`. Empty dimensions are omitted here because this representation is intended for filtering and preview rather than clearing persisted state.

The server remains the source of truth for matching. The preview therefore reflects server-side behavior, including the interaction between selected operating systems and the schedule's supported platforms, rather than a client-side reimplementation.

### `criteriaToInput`

Signature:

```typescript
function criteriaToInput(criteria: ScheduleCriteria): Required<ScheduleCriteria>
```

This function returns all three dimensions, including empty arrays. That distinction is deliberate:

- In the editor, `[]` means “no constraint.”
- In a mutation, sending `[]` means “clear the previously stored values.”
- Omitting a dimension could be interpreted by a backend as “leave the old value unchanged.”

The function does not omit empty dimensions and does not convert them to `null`. It preserves the editor model as a complete mutation payload.

## Predicate And Equality Helpers

### `isCriteriaUnconstrained`

Signature:

```typescript
function isCriteriaUnconstrained(criteria: ScheduleCriteria): boolean
```

The function returns `true` only when all three arrays are empty. This is the semantic test for a rule that targets every supported device. It is useful for editor labels, empty-state handling, and deciding whether a criteria-specific affordance should be shown.

A rule with values in any one dimension is constrained, even when the other two dimensions are empty.

### `criteriaEqual`

Signature:

```typescript
function criteriaEqual(a: ScheduleCriteria, b: ScheduleCriteria): boolean
```

The function compares each dimension through `sameSet`. Two dimensions are equal when they have the same length and their sorted values produce the same delimiter-separated sequence. The comparison is therefore order-insensitive:

```text
["macOS", "Windows"] == ["Windows", "macOS"]
```

The original arrays are not sorted in place. `sameSet` sorts copies, so equality checks do not change editor state. The helper also preserves multiplicity because lengths are compared before the sorted values; duplicate entries are not silently treated as a single value.

The implementation uses a NUL character as the join delimiter. This avoids ambiguity for ordinary identifier and enum values while keeping the comparison compact. The module does not normalize case, whitespace, aliases, or platform names; callers must provide values in the canonical form expected by the API.

## Data Flow Through A Schedule Edit

```mermaid
sequenceDiagram
    participant Editor as Schedule editor
    participant Criteria as Criteria helpers
    participant Preview as Device preview API
    participant Schedule as Schedule mutation API

    Editor->>Criteria: Read stored deviceCriteria
    Criteria-->>Editor: ScheduleCriteria with arrays
    Editor->>Criteria: Convert criteria to DeviceFilterInput
    Criteria->>Preview: Request matching devices
    Preview-->>Editor: Server-resolved device list
    Editor->>Criteria: Convert criteria to mutation input
    Criteria->>Schedule: Save all three dimensions
    Schedule-->>Editor: Persisted schedule result
```

This flow separates two similar-looking but materially different boundary contracts:

- The preview filter omits empty dimensions.
- The save input includes empty dimensions to clear old selections.

Using the wrong conversion at either boundary can produce incorrect behavior: omitting empty dimensions during save may retain stale criteria, while treating an empty preview dimension as a restrictive filter could incorrectly show no devices.

## Matching Semantics

The criteria can be expressed as the following logical rule:

```text
matches(device) =
  (organizationIds is empty OR device.organizationId is in organizationIds)
  AND
  (deviceTypes is empty OR device.deviceType is in deviceTypes)
  AND
  (osTypes is empty OR device.osType is in osTypes)
```

The module stores the three whitelists and delegates actual device resolution to the server. The expression describes the contract represented by the data; it is not a client-side matching implementation in this module.

```mermaid
flowchart TD
    Device["Candidate device"] --> Organization{{"Organization dimension empty or matched?"}}
    Organization -->|"No"| Reject["Device excluded"]
    Organization -->|"Yes"| DeviceType{{"Device type dimension empty or matched?"}}
    DeviceType -->|"No"| Reject
    DeviceType -->|"Yes"| OsType{{"OS dimension empty or matched?"}}
    OsType -->|"No"| Reject
    OsType -->|"Yes"| Supported["Apply schedule supported-platform rules"]
    Supported --> Result["Server returns device when supported"]
```

## Integration Guidance

### Loading Criteria Into Editor State

Use `criteriaFromStored` at the boundary where a schedule is loaded. This gives selection controls a stable array-based value and avoids spreading null checks through the UI.

### Showing A Live Preview

Use `criteriaToFilter` for the request that resolves available devices. Treat the response as authoritative and do not derive a second matching result from the local arrays.

### Saving Criteria

Use `criteriaToInput` when constructing a schedule mutation. Always send all three dimensions so that clearing a selection is persisted reliably.

### Detecting Meaningful Changes

Use `criteriaEqual` when comparing draft criteria with an existing criteria value. It ignores click order, which is not part of the rule, and avoids reporting a false change when a user selects the same values in a different order.

### Handling The Unconstrained Case

Use `isCriteriaUnconstrained` to distinguish “all supported devices” from a rule constrained by one or more dimensions. Do not interpret an empty array as “matches nothing.”

## Invariants And Edge Cases

- Every `ScheduleCriteria` dimension is present and is an array.
- `criteriaFromStored` maps missing and `null` dimensions to empty arrays.
- `criteriaFromStored` clones stored arrays rather than returning their references.
- `criteriaToFilter` never includes an empty dimension.
- `criteriaToInput` always includes all three dimensions.
- A completely empty criteria object is unconstrained.
- Criteria equality is independent of array order.
- Criteria equality does not perform case folding or value canonicalization.
- Platform compatibility is resolved server-side; the module does not calculate it.
- Schedule-type decisions, including whether a schedule is `SPECIFIC`, belong to the caller.

## Scope And Dependencies

The module imports the `DeviceFilterInput` type from the `@flamingo-stack/openframe-frontend-core/components/features` package. The import is type-only, so the module has no runtime dependency on that package. The local implementation is otherwise self-contained: it defines the schedule criteria contracts, the empty default, normalization, boundary conversions, unconstrained detection, and equality comparison.

The module tree places this module under the schedule utilities and alongside schedule edit, archive, device-assignment, device-filter, and script-parameter type modules. Those neighboring modules are not linked here because their generated documentation files were not provided or verified in this run.

## Summary

Schedule Criteria Types provides the canonical translation layer for device-selection rules on schedules. Its central `ScheduleCriteria` model makes editor state predictable, while its conversion functions preserve the different meanings of empty dimensions at storage, preview, and mutation boundaries. The result is a small but important contract: selections are composable across three dimensions, empty values mean no restriction, previews use server matching, and saves explicitly clear dimensions when requested.
