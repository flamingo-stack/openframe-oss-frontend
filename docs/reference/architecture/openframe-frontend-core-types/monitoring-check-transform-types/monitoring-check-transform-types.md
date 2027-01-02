# Monitoring Check Transform Types

The Monitoring Check Transform Types module defines the normalized data contracts and transformation helpers used by the monitoring check settings flow. It converts Relay inline-fragment data into application-facing check and override models, represents global and scoped settings, and prepares safe mutation inputs for updating or resetting check configuration.

The module is located in [`apps/web/src/app/(app)/monitoring/checks/utils/check-transform.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/checks/utils/check-transform.ts).

## Purpose and Scope

Monitoring checks have a built-in definition and may have settings at several scopes:

- **Global**: the default setting for every device without a more specific override.
- **Customer**: an exception for a customer or organization.
- **Tag**: an exception for devices matching a tag.
- **Device**: an exception for one device.

The module provides a boundary between Relay-generated GraphQL data and the rest of the monitoring UI. It keeps GraphQL fragment references at the input boundary, then exposes plain TypeScript objects for rendering, editing, comparison, and mutation preparation.

It does not fetch data, execute mutations, or decide which device ultimately runs a check. Those responsibilities belong to the consuming monitoring hooks and components. This module instead defines the contracts those consumers share.

## Architecture Overview

```mermaid
flowchart TD
    RelayData["Relay Inline Fragment Data"] --> ReadFragments["readInlineData"]
    ReadFragments --> CheckTransform["Check Transform Functions"]
    CheckTransform --> CheckModel["Check Model"]
    CheckTransform --> OverrideModel["Check Override Model"]
    CheckModel --> DraftModel["Check Setting Draft"]
    OverrideModel --> ScopeResolution["Scope Resolution"]
    DraftModel --> MutationInput["Update Mutation Input"]
    ScopeResolution --> MutationInput
    MutationInput --> MonitoringMutation["Monitoring Check Mutation"]
```

The two primary inputs are:

- `checkTransform_insightCheck`, which describes a built-in check as represented at the requested scope.
- `checkTransform_override`, which describes one customer, tag, or device exception.

The `checkTransform_withOverrides` fragment composes both fragments for screens that need the check and its complete override list together.

## Core Data Contracts

### Override Scope Types

`OverrideScopeType` is restricted to the three scope types that can hold an override:

- `CUSTOMER`
- `TAG`
- `DEVICE`

`OVERRIDE_SCOPE_TYPES` is the runtime list of supported values. `isOverrideScopeType` is the type guard used when converting an untrusted or future scope value into a known override scope.

Unknown scope values are intentionally preserved on `CheckOverride`, but they cannot be converted into a writable `CheckScope`. This allows the UI to render or inspect an artifact from a newer server without accidentally emitting an invalid mutation.

### Check Scope

`CheckScope` represents where a setting is written:

- `{ type: GLOBAL, id: null }` for the global default.
- `{ type: CUSTOMER | TAG | DEVICE, id: string }` for a scoped exception.

`GLOBAL_SCOPE` is the canonical global value. The nullable identifier is significant: global mutations must omit `scopeId`, while non-global mutations must include the relevant organization, tag, or machine identifier.

```typescript
const globalScope: CheckScope = { type: InsightCheckScopeType.GLOBAL, id: null };
const deviceScope: CheckScope = {
  type: InsightCheckScopeType.DEVICE,
  id: machineId,
};
```

### Picked Scope

`PickedScope` represents a scope selected by a user while editing an exception. It contains:

- `type`: the override scope type.
- `id`: the persisted scope identifier.
- `name`: the display name, which may be unavailable.

The name is presentation metadata. Scope identity is determined by `type` and `id`.

### Check Parameter

`CheckParameter` is the normalized threshold definition for one parameter on a check. It contains the parameter key, display label, comparison direction, unit, current value, built-in default, and optional bounds.

The additional `setForAllDevices` flag records whether the current value came from a global setting rather than the built-in check definition. This distinction is needed when editing defaults: a value can equal the current built-in value while still having been explicitly stored at the global scope.

### Check

`Check` is the application-facing representation of a built-in check. It includes:

- Identity: `id`, `check`, and display `name`.
- Execution metadata: `platform`, `description`, `severity`, `type`, and `intervalSeconds`.
- Current global-facing state: `enabled` and `parameters`.
- Provenance: `enabledSetForAllDevices` and each parameter's `setForAllDevices`.
- Scope information: `overrideCount`.

The model also normalizes the GraphQL `title` field to the more UI-oriented `name` field.

### Check Override

`CheckOverride` is the normalized representation of a customer, tag, or device exception. It includes:

- Persisted identity: `id`, `scopeType`, and `scopeId`.
- Display metadata: `name` and `deviceCount`.
- Optional enabled state: `true` or `false` is an explicit override, while `null` means inherit from a less-specific scope.
- Sparse threshold values in a record keyed by parameter name.
- Audit metadata: `updatedAt` and a human-readable `updatedBy` value.

The threshold record is deliberately sparse. A missing parameter means that the scope does not replace that parameter and inheritance should continue.

### Check Setting Draft

`CheckSettingDraft` is the form-level representation of one scope's settings:

```typescript
interface CheckSettingDraft {
  enabled: boolean | null;
  parameters: Readonly<Record<string, number>>;
}
```

The draft uses two inheritance markers:

- `enabled: null` means inherit the enabled state.
- An absent parameter key means inherit that threshold.

A non-empty draft is treated as a complete replacement for what the target scope stores, not as a partial patch.

## Relay Fragment Boundary

### Built-In Check Fragment

`checkFragment` reads the fields required to build a `Check`, including the current enabled state, its scope provenance, and parameter provenance. The fragment is marked `@inline`, so `readInlineData` can read it from a Relay fragment reference without creating a separate query result shape.

### Override Fragment

`overrideFragment` reads the fields needed to build a `CheckOverride`, including scope identity, sparse parameters, device count, timestamp, and the last editor.

### Combined Fragment

`checkWithOverridesFragment` spreads both fragments and adds the check's override collection. It supports the check page and write flows that need to re-read the complete state after an update.

```mermaid
flowchart LR
    InsightCheck["InsightCheck"] --> CheckFragment["checkTransform_insightCheck"]
    InsightCheck --> CombinedFragment["checkTransform_withOverrides"]
    Override["InsightCheckOverride"] --> OverrideFragment["checkTransform_override"]
    CheckFragment --> ToCheck["toCheck"]
    OverrideFragment --> ToOverride["toCheckOverride"]
    CombinedFragment --> CombinedTransform["toCheckWithOverrides"]
    ToCheck --> Check["Check"]
    ToOverride --> CheckOverride["CheckOverride"]
    CombinedTransform --> CheckAndOverrides["Check and Overrides"]
```

## Transformation Functions

### `toCheck`

`toCheck` reads the inline check fragment and maps it into a plain `Check` object. Its key responsibilities are:

1. Map `title` to `name`.
2. Preserve check execution metadata.
3. Determine `enabledSetForAllDevices` from `enabledScopeType === GLOBAL`.
4. Normalize each GraphQL parameter.
5. Mark a parameter as globally set when its `scopeType` is `GLOBAL`.

The function does not calculate inherited values itself. It reports the values and provenance supplied by the GraphQL response.

### `toCheckOverride`

`toCheckOverride` converts one inline override fragment into a `CheckOverride`:

1. It collapses the parameter array into a record keyed by parameter name.
2. It preserves nullable enabled state so inheritance remains distinguishable from an explicit `false`.
3. It converts the optional updated user into a display string.
4. It prefers a full first-and-last name, then falls back to email, and finally uses `null` when no user identity is available.
5. It preserves nullable timestamps and scope names.

### `toCheckWithOverrides`

`toCheckWithOverrides` is the aggregate conversion helper. It calls `toCheck` for the check and `toCheckOverride` for every override, returning a stable pair:

```typescript
{
  check: Check,
  overrides: CheckOverride[],
}
```

This keeps consumers from duplicating fragment reads and normalization logic.

### `overrideScope`

`overrideScope` converts a normalized override into a writable `CheckScope` only when its scope type is known. It returns `null` for unsupported scope values. The behavior is intentionally conservative: an unknown server value must not be sent back as though it were a supported customer, tag, or device scope.

## Draft And Mutation Semantics

### `storedDefaultDraft`

`storedDefaultDraft` reconstructs the portion of global state that is explicitly stored:

- The enabled value is included only when the check's enabled state was set globally.
- A threshold is included only when its parameter was set globally.

The result therefore excludes inherited or untouched built-in values.

### `changedDefaults`

`changedDefaults` compares edited thresholds with each parameter's built-in `defaultValue`. It returns only values that differ from the built-in default. Undefined values and unchanged values are omitted.

This representation ensures that the global setting stores an intentional change rather than redundantly copying every built-in threshold.

### `isEmptyDraft`

`isEmptyDraft` identifies a reset draft. A draft is empty when it has no explicit enabled state and no threshold entries. The API refuses an update containing nothing, so callers must treat this result as a reset operation rather than passing an empty update as a normal write.

### `scopeInput`

`scopeInput` translates a `CheckScope` into mutation fields:

| Scope | Result |
|---|---|
| Global | `scopeType` only |
| Customer, tag, or device | `scopeType` and `scopeId` |

This prevents the invalid combination of a global scope and `scopeId`.

### `toUpdateInput`

`toUpdateInput` builds an `UpdateInsightCheckSettingInput` from a check identifier, target scope, and non-empty draft. It serializes the threshold record into the mutation's parameter array.

The update is replacement-oriented: the draft represents everything the target scope should store. A caller must therefore construct the draft with the desired complete scoped state, including any explicit values that should remain after the write.

```mermaid
flowchart TD
    EditForm["Edit Form"] --> Draft["CheckSettingDraft"]
    Draft --> EmptyCheck{{"Draft Empty?"}}
    EmptyCheck -->|"Yes"| Reset["Perform Reset Flow"]
    EmptyCheck -->|"No"| Scope["CheckScope"]
    Scope --> ScopeFields["scopeInput"]
    Draft --> Parameters["Parameter Record"]
    Parameters --> ParameterList["Parameter Array"]
    ScopeFields --> Update["toUpdateInput"]
    ParameterList --> Update
    Update --> Mutation["UpdateInsightCheckSettingInput"]
```

## Override Selection Helpers

### `overridesKeepingItOn`

`overridesKeepingItOn` filters the override collection to entries with `enabled === true`. These are the more-specific scopes that keep a check running even when the global setting is disabled. The result supports a “still running for” view and does not include inherited or explicitly disabled overrides.

### `existingOverride`

`existingOverride` finds the override for a selected scope, excluding the override currently being edited. It returns `null` when:

- No scope has been selected.
- The override list is unavailable.
- No matching override exists.
- The matching row is the row identified by `editingId`.

Matching requires both `scopeType` and `scopeId`, which prevents collisions between identifiers from different scope domains.

```mermaid
sequenceDiagram
    participant Page as Check Page
    participant Transform as Transform Helpers
    participant Form as Override Form
    participant Mutation as Mutation Hook
    Page->>Transform: Read check and override fragments
    Transform-->>Page: Check and CheckOverride models
    Page->>Transform: Find existingOverride for picked scope
    Transform-->>Form: Existing settings or null
    Form->>Transform: Build CheckSettingDraft
    Transform-->>Mutation: UpdateInsightCheckSettingInput
    Mutation-->>Page: Re-read checkWithOverrides fragment
```

## Inheritance And Precedence

The module models storage and provenance, while the monitoring feature determines effective behavior from the available scopes. The intended precedence is from most specific to least specific:

1. Device override.
2. Tag override.
3. Customer override.
4. Global setting.
5. Built-in check default.

For the enabled flag, `null` means continue to the next less-specific scope. For thresholds, a missing record key has the same inheritance meaning. An explicit `false` is different from `null` and must be retained as an override.

```mermaid
flowchart TD
    Device["Device Override"] --> DeviceValue{{"Value Present?"}}
    DeviceValue -->|"Yes"| Effective["Effective Setting"]
    DeviceValue -->|"No"| Tag["Tag Override"]
    Tag --> TagValue{{"Value Present?"}}
    TagValue -->|"Yes"| Effective
    TagValue -->|"No"| Customer["Customer Override"]
    Customer --> CustomerValue{{"Value Present?"}}
    CustomerValue -->|"Yes"| Effective
    CustomerValue -->|"No"| Global["Global Setting"]
    Global --> GlobalValue{{"Value Present?"}}
    GlobalValue -->|"Yes"| Effective
    GlobalValue -->|"No"| BuiltIn["Built-In Default"]
    BuiltIn --> Effective
```

The transform helpers do not silently fill missing values. That preserves the distinction between stored configuration and effective configuration, which is essential for reset behavior and for showing where a value came from.

## Integration With Monitoring Features

The module sits in the monitoring check settings path alongside related monitoring contracts:

- Check mutation hooks consume `toUpdateInput`, `scopeInput`, and empty-draft semantics when writing settings.
- Check pages consume `toCheck` and `toCheckWithOverrides` for display and edit initialization.
- Override selectors use `PickedScope`, `isOverrideScopeType`, and `existingOverride` to identify the currently edited scope.
- The “still running for” presentation uses `overridesKeepingItOn` to explain exceptions to a disabled global check.

The module tree also identifies a neighboring Monitoring Check Mutations Types module. That module owns mutation option types; this module owns the normalized check-setting data and conversion rules used by those mutations. The two concerns should remain separate: mutation orchestration belongs in hooks, while shape conversion belongs here.

## Dependency Direction

```mermaid
flowchart LR
    RelayGenerated["Relay Generated Types"] --> TransformModule["Monitoring Check Transform Types"]
    SchemaEnums["GraphQL Schema Enums"] --> TransformModule
    GraphqlScalars["GraphQL Scalar Types"] --> TransformModule
    TransformModule --> MonitoringPages["Monitoring Check Pages"]
    TransformModule --> MonitoringHooks["Monitoring Check Hooks"]
    MonitoringHooks --> BackendApi["Monitoring API"]
```

The direct dependencies visible in the source are:

- `react-relay` for `graphql` and `readInlineData`.
- Relay-generated fragment data and key types for compile-time contracts.
- The generated `InsightCheckScopeType` enum for scope identity.
- The generated mutation input type for update serialization.
- The shared `Instant` scalar type for override audit timestamps.

## Operational Invariants

When extending this module, preserve these invariants:

1. **Global scope has no identifier.** Never add `scopeId` to a global mutation input.
2. **Explicit false is meaningful.** Do not replace `false` with nullish fallback logic.
3. **Missing parameters inherit.** A sparse parameter record is intentional.
4. **Unknown scope types are read-only.** Preserve them for display but return `null` from `overrideScope`.
5. **Updates replace a scope's stored state.** Do not treat `toUpdateInput` as a merge patch.
6. **Built-in defaults and stored global values are distinct.** Retain provenance flags when transforming Relay data.
7. **Scope identity is composite.** Match both scope type and scope identifier.
8. **Audit display is resilient.** A missing user or name must not make override conversion fail.

## Testing Considerations

Tests for this module should focus on the boundary cases that affect monitoring behavior:

- Conversion of global, customer, tag, and device scopes.
- Preservation of `null` enabled values and sparse threshold records.
- A user with a full name, only email, or no usable identity.
- Unknown override scope values.
- Global mutation input without `scopeId`.
- Non-global mutation input with `scopeId`.
- Empty drafts versus drafts containing an explicit `false` or one threshold.
- Default threshold comparison when a value is undefined, unchanged, or changed.
- Exclusion of the active row in `existingOverride`.
- Filtering only explicit `enabled === true` values in `overridesKeepingItOn`.

## Summary

Monitoring Check Transform Types is the type and transformation boundary for monitoring check settings. It turns Relay data into stable application models, preserves scope provenance and inheritance markers, protects writes from invalid scope shapes, and centralizes the rules for creating replacement-style mutation inputs. Its most important design choice is preserving the difference between an explicit setting and an inherited value, allowing the monitoring UI to edit, reset, and explain check behavior accurately.
