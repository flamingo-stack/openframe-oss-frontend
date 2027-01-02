# Software Os Updates Shared

The Software Os Updates Shared module provides the presentation logic for describing automatic operating-system update coverage across a tenant's manageable Windows devices. It converts policy-device counts into a structured sentence made of a leading fragment, an optional actionable link, and a trailing fragment.

The module is intentionally presentation-oriented. It does not fetch data, mutate policies, decide device eligibility, or render UI. Instead, it supplies deterministic copy and a link target to the OS & Updates and Settings surfaces.

## Module Scope

The module contains one public behavior and the supporting types and formatters in `coverage-copy.ts`:

- `CoverageCounts` describes the generated `osUpdatePolicyDeviceCounts` value.
- `CoverageSurface` identifies whether copy is being prepared for the Updates page or Settings.
- `CoverageLinkTarget` identifies whether an action opens the device list or Settings.
- `CoverageCopy` is the render-neutral result: `lead`, optional `link`, and `tail`.
- `coverageCopy` returns coverage copy or `null` when there is no useful coverage statement.

The implementation is part of the frontend application and is backed by the shared frontend GraphQL-generated type. It uses the local pluralization helper for device labels.

## Architecture Overview

```mermaid
flowchart LR
    Query["Generated GraphQL Query Type"] --> Counts["Coverage Counts"]
    Counts --> Coverage["coverageCopy"]
    Surface["Updates Or Settings Surface"] --> Coverage
    Coverage --> Result["Coverage Copy"]
    Result --> Renderer["Surface Renderer"]
    Result --> Navigation["Devices Or Settings Navigation"]
    Pluralizer["pluralize Helper"] --> Coverage
```

The caller supplies both the counts and the destination surface. The function selects the appropriate sentence strategy, while the caller remains responsible for rendering the link and navigating to the selected target.

## Data Contract

### Coverage Counts

`CoverageCounts` is an alias for the `osUpdatePolicyDeviceCounts` field in the generated `autoUpdateCoverageQuery` result. The implementation reads these fields:

| Field | Meaning in this module |
| --- | --- |
| `deviceCount` | Total Windows devices represented by the coverage query. |
| `notManageableDeviceCount` | Devices OpenFrame cannot manage for automatic updates. |
| `enabledPolicyDeviceCount` | Devices covered by an enabled OS update policy. |
| `disabledPolicyDeviceCount` | Devices assigned to a policy that is currently disabled. |
| `noPolicyDeviceCount` | Devices not assigned to any policy. |

The policy counts are treated as mutually exclusive coverage categories. The source type remains authoritative for the exact GraphQL shape; this module only formats the fields it needs.

### Coverage Surface

`CoverageSurface` has two values:

- `updates`: copy displayed on the OS & Updates page.
- `settings`: copy displayed in OS update Settings.

The same counts can produce different copy because the user action differs by surface. The Updates page directs a tenant to Settings when every device is uncovered. Settings instead emphasizes policy membership and uses a device-list action whenever devices lack automatic updates.

### Coverage Copy

`CoverageCopy` separates sentence content from navigation metadata:

```typescript
interface CoverageCopy {
  lead: string;
  link: { label: string; target: 'devices' | 'settings' } | null;
  tail: string;
}
```

This shape lets a renderer place the link in the middle of a sentence without embedding routes or UI components in the shared copy utility. A `null` link means the sentence is informational and has no action associated with it.

## Coverage Decision Model

```mermaid
flowchart TD
    Start["Receive Surface And Counts"] --> HasDevices{{"Any Windows Devices?"}}
    HasDevices -->|"No"| Empty["Return Null"]
    HasDevices -->|"Yes"| Manageable{{"Any Manageable Devices?"}}
    Manageable -->|"No"| Empty
    Manageable -->|"Yes"| Select["Select Surface Formatter"]
    Select --> Updates["Format Updates Copy"]
    Select --> Settings["Format Settings Copy"]
    Updates --> Output["Return Coverage Copy"]
    Settings --> Output
```

The top-level guard is:

```text
if deviceCount is zero, or every device is not manageable, return null
```

This prevents a misleading statement when there are no Windows devices or when OpenFrame cannot manage any of the devices represented by the query. It also means `notManageableDeviceCount` is not itself sufficient to suppress the line; the line remains useful when at least one device is manageable.

## Updates Surface Behavior

The Updates formatter uses the total device count for the headline and treats enabled-policy coverage as the primary state.

### All Devices Have Automatic Updates Disabled

When `enabledPolicyDeviceCount` is zero, the result is:

- Lead: `Auto-update is off for all <device count>. `
- Link: `Turn it on in Settings.` targeting `settings`.
- Tail: empty.

The Settings action is used because the Updates surface does not provide the configuration action itself.

### Some Devices Have Automatic Updates Enabled

When at least one device is covered by an enabled policy, the lead reports the enabled count. Devices outside enabled coverage are then described in this order:

1. Devices with no policy.
2. Devices in a disabled policy.
3. Devices OpenFrame cannot manage.

The first two categories are combined into a device-list link. If unmanaged devices also exist, they are appended to the trailing text. For example, the logical result can represent:

```text
Auto-update is on for 5 of 9 devices. 2 aren't in any policy, 1 is in a policy that is off, and OpenFrame can't manage 1.
```

The exact singular or plural wording is selected for each count.

### Only Unmanaged Devices Remain Outside Coverage

If no policy gaps exist but unmanaged devices are present, the unmanaged count becomes a device-list link with the label `<count> stay out.`. This distinguishes devices that are intentionally outside OpenFrame management from devices requiring policy configuration.

### Complete Coverage

When all devices are covered by enabled policies and no unmanaged devices remain, the result is the non-link sentence:

```text
Auto-update is on for all <device count>.
```

## Settings Surface Behavior

The Settings formatter describes policy membership and always exposes a device-list action when any device has no automatic-update coverage.

### No Devices Are In A Policy

When both `enabledPolicyDeviceCount` and `disabledPolicyDeviceCount` are zero, the result explains that no device is in a policy. If unmanaged devices exist, the sentence also states how many OpenFrame cannot manage. The optional link targets `devices` whenever either policy gaps or unmanaged devices exist.

A policy record with no assigned devices does not affect this branch. The formatter intentionally reads the aggregate device counts rather than inferring coverage from a policy list.

### Mixed Enabled And Disabled Coverage

When policy membership exists, the formatter reports one of these headlines:

- `Auto-update is off for all <device count>.` when no device is in an enabled policy.
- `Auto-update is on for all <device count>.` when enabled coverage equals the total device count.
- `Auto-update is on for <enabled count> of <device count>.` for partial enabled coverage.

The remaining categories are then appended as a natural-language list. Unmanaged devices are included after the no-policy and disabled-policy categories, with the word `more` when another uncovered category was already reported.

The Settings result uses `View Devices` as the link label whenever any no-policy, disabled-policy, or unmanaged count is positive.

## Formatting Helpers

### `outParts`

`outParts` builds the uncovered policy portion of the sentence. It omits zero-valued categories and applies singular grammar independently:

- `1 isn't in any policy` versus `2 aren't in any policy`.
- `1 is in a policy that is off` versus `2 are in a policy that is off`.

### `joinAnd`

`joinAnd` produces readable lists:

- Zero parts: an empty string.
- One part: that part unchanged.
- Multiple parts: comma-separated values with `and` before the final value.

### `capitalize`

The Settings formatter can append a lower-case list fragment after the headline. `capitalize` normalizes the first character before the combined sentence is returned.

### `pluralize`

The total device label is generated through the shared `pluralize` helper, so the headline uses `device` for one device and `devices` for other counts.

## Data Flow

```mermaid
sequenceDiagram
    participant Query as Coverage Query
    participant Caller as Surface Caller
    participant Copy as Coverage Copy
    participant View as Surface View
    Query-->>Caller: osUpdatePolicyDeviceCounts
    Caller->>Copy: coverageCopy(surface, counts)
    Copy->>Copy: Apply empty and manageability guards
    Copy->>Copy: Format sentence and link target
    Copy-->>Caller: CoverageCopy or null
    Caller->>View: Render lead, link, and tail
    View-->>Caller: Navigate to devices or Settings on activation
```

The function is synchronous and side-effect free. It does not access browser state, network state, policy records, or routing APIs.

## Component Interaction

```mermaid
flowchart TD
    QueryResult["autoUpdateCoverageQuery Result"] --> TypeAlias["CoverageCounts"]
    TypeAlias --> Formatter["coverageCopy"]
    Formatter --> UpdateStrategy["Updates Strategy"]
    Formatter --> SettingsStrategy["Settings Strategy"]
    UpdateStrategy --> UpdateLink["Devices Or Settings Target"]
    SettingsStrategy --> SettingsLink["Devices Target When Needed"]
    UpdateLink --> Surface["Rendered Coverage Line"]
    SettingsLink --> Surface
```

The module sits between data access and UI presentation:

1. A query layer obtains aggregate counts.
2. A surface-level caller supplies the current surface.
3. `coverageCopy` selects the strategy and formats copy.
4. A UI component renders the fragments and maps `CoverageLinkTarget` to an existing navigation action.

## Invariants And Edge Cases

- `coverageCopy` returns `null` when `deviceCount` is zero.
- It also returns `null` when `notManageableDeviceCount` is greater than or equal to `deviceCount`.
- Zero-valued categories are omitted rather than rendered as redundant text.
- A count of one uses singular grammar; all other counts use plural grammar.
- `CoverageCopy.link` is `null` only when the result has no required action.
- Updates copy can target Settings, but Settings copy targets the device list when uncovered devices exist.
- The formatter does not validate that all category counts sum to `deviceCount`; it relies on the generated query contract and its documented aggregate semantics.
- The formatter does not infer coverage from policy objects. In particular, an empty policy assignment does not count as a covered device.
- Negative or otherwise malformed counts are outside the function's contract and are not normalized here.

## Usage Pattern

A caller should pass the surface explicitly and render the returned fragments without assuming that a link is always present:

```typescript
const copy = coverageCopy('updates', counts);

if (copy) {
  renderCoverageLine(copy.lead, copy.link, copy.tail);
}
```

The renderer should interpret `target: 'devices'` and `target: 'settings'` using the navigation conventions of its surface. Route construction remains outside this module, which keeps the copy logic reusable and avoids coupling it to a particular router.

## Dependencies And Integration

The module has two direct dependencies:

- The generated `autoUpdateCoverageQuery` GraphQL type supplies the `CoverageCounts` shape.
- The local `pluralize` helper supplies singular and plural device labels.

At the repository level, the frontend consumes the shared `@flamingo-stack/openframe-frontend-core` package and the `openframe_common` and `async_nats` Rust dependencies. Those broader dependencies are not called by this formatter; they belong to the application and shared platform layers around it.

The module is also conceptually adjacent to the Software Os Updates policy, overview, device, and Settings hooks. Those modules may obtain or mutate the data represented here, but this utility should remain limited to formatting the aggregate coverage statement.

## Testing Considerations

Tests for this module should cover both return-value structure and sentence content:

- Empty device count returns `null`.
- All devices being unmanageable returns `null`.
- All enabled, partially enabled, all disabled, no-policy, and mixed-policy states.
- Singular and plural values for every count-bearing phrase.
- Unmanaged devices with and without policy gaps.
- Updates links to Settings only when enabled coverage is zero.
- Settings links to devices whenever any device lacks automatic-update coverage.
- A policy with no assigned devices does not change the aggregate result.
- `lead`, `link`, and `tail` remain independently renderable.

The implementation source is available at [`coverage-copy.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/shared/auto-update-coverage/coverage-copy.ts).

## Maintenance Guidance

When changing the coverage model, update the generated GraphQL type and this formatter's field assumptions together. Preserve the distinction between policy gaps and unmanaged devices because the two categories have different user actions and different wording. Keep navigation outside the formatter, and preserve the `null` result for tenants with no actionable manageable Windows-device coverage.
