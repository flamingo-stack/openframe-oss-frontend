# Software Os Updates Policy

The Software Os Updates Policy module provides the device-side data model and presentation helpers used when assigning devices to an operating-system update policy. It converts Relay picker connection edges into device rows, preserves the policy currently assigned to each device, identifies devices that will move from an existing policy, and summarizes the policies affected by a selection.

The module is deliberately focused on client-side shaping and selection feedback. The provided implementation does not perform the policy save, issue a mutation, or schedule an operating-system update.

## Purpose and Scope

The Software Os Updates Policy module sits between the device picker and the policy form. Its responsibilities are:

- Define the `CurrentPolicy` record used to describe the policy currently naming a device.
- Extend the shared `Device` shape with optional policy ownership through `PolicyDevice`.
- Read `osUpdatePolicy` from Relay inline data.
- Convert picker edges into policy-aware device rows.
- Find selected devices that already belong to another policy.
- Produce a compact, count-aware summary of policies from which devices will be removed.

The module does not own device discovery, pagination, policy persistence, or server-side reassignment rules. Those concerns remain with the picker, the surrounding policy workflow, and the backend API.

## Position in the Frontend

The module consumes three existing frontend capabilities:

1. The device transformation utility turns a Relay machine reference into the application `Device` model.
2. The shared picker utility converts connection edges into rows and handles the common picker edge shape.
3. The pluralization utility formats counts such as `2 devices` and `1 device`.

The module adds the policy-specific part of the row after the shared device conversion has completed.

```mermaid
flowchart LR
    RelayData["Relay machine data"] --> PickerEdges["Picker connection edges"]
    PickerEdges --> RowAdapter["toPolicyDevices"]
    RowAdapter --> DeviceTransform["machineSelectorToDevice"]
    DeviceTransform --> PolicyFragment["policyDevice_machine"]
    PolicyFragment --> PolicyRow["PolicyDevice rows"]
    PolicyRow --> Selection["Selected devices"]
    Selection --> MoveCheck["devicesToMove"]
    MoveCheck --> PolicySummary["policiesLeft"]
    PolicySummary --> FormFeedback["Policy form feedback"]
```

## Architecture Overview

The implementation is a small adapter layer with one data contract, one Relay fragment, one row conversion function, and two selection helpers.

```mermaid
flowchart TD
    Fragment["policyDevice_machine fragment"] --> CurrentPolicy["CurrentPolicy"]
    DeviceSelector["Shared device selector fragment"] --> DeviceModel["Device"]
    DeviceModel --> PolicyDevice["PolicyDevice"]
    CurrentPolicy --> PolicyDevice
    PolicyDevice --> ToRows["toPolicyDevices"]
    ToRows --> DevicesToMove["devicesToMove"]
    DevicesToMove --> PoliciesLeft["policiesLeft"]
    PoliciesLeft --> SelectionSummary["Human-readable selection summary"]
```

### Core Data Contracts

#### CurrentPolicy

`CurrentPolicy` represents the policy that currently names a device:

- `id`: stable policy identifier used for grouping.
- `name`: display name used in the selection summary.

The interface is read-only. This prevents the picker layer from mutating policy identity while a form is being edited.

#### PolicyDevice

`PolicyDevice` is the shared `Device` model augmented with an optional `currentPolicy` property:

- A non-null value means the device is currently assigned to a policy.
- `null` means the device is known and has no current policy.
- An omitted value is reserved for a loading row, according to the type documentation.

This distinction allows consumers to tell the difference between a loaded device with no assignment and a row whose policy data is not available yet.

## Relay Data Flow

The Relay fragment requests only the policy identity needed by this module. The shared device selector fragment supplies the machine fields needed to construct the base `Device` model.

```mermaid
sequenceDiagram
    participant Picker as Device picker
    participant Relay as Relay inline data
    participant Adapter as Policy adapter
    participant Form as Policy form
    Picker->>Relay: Read machine connection edges
    Relay-->>Adapter: Machine references with device and policy fields
    Adapter->>Adapter: Read osUpdatePolicy through policyDevice_machine
    Adapter->>Adapter: Convert machine fields to Device
    Adapter-->>Picker: Return PolicyDevice rows
    Picker->>Form: Report selected rows
    Form->>Adapter: Find devicesToMove
    Adapter-->>Form: Return devices with current policies
    Form->>Adapter: Build policiesLeft summary
    Adapter-->>Form: Return grouped policy text
```

### Inline Fragment Reading

The `policyDevice_machine` fragment is declared with `@inline`. `toPolicyDevice` reads it with `readInlineData`, then combines the result with `machineSelectorToDevice(ref)`.

This arrangement keeps policy data local to the row adapter while reusing the shared machine-to-device mapping. The adapter does not duplicate hardware, customer, or organization mapping logic.

## Public Functions

### toPolicyDevices

`toPolicyDevices(edges)` converts optional picker edges into an array of `PolicyDevice` rows.

Behavior:

1. Pass the edges to the shared `toPickerRows` helper.
2. Convert each row through the private `toPolicyDevice` adapter.
3. Return an empty row collection when the picker input is undefined, according to the shared picker helper's contract.

The function accepts `PickerEdges<PolicyDeviceRef> | undefined`, so callers can use it directly with an in-flight or absent connection value.

### devicesToMove

`devicesToMove(added)` filters a selection to devices whose `currentPolicy` is not null.

The result identifies devices that are already named by another policy and therefore need to be moved as part of saving the new selection. Devices with no current policy are excluded. Because the check is `currentPolicy != null`, both `null` and `undefined` are treated as not currently assigned.

The function does not remove duplicates, validate policy compatibility, or change any device state.

### policiesLeft

`policiesLeft(devices)` summarizes the policies represented by the selected devices:

1. Ignore rows without a current policy.
2. Group rows by `currentPolicy.id`.
3. Preserve each policy's display name from the first grouped record.
4. Count devices in each group.
5. Sort groups from the largest count to the smallest count.
6. Format each group as `Policy Name (count device)` or `Policy Name (count devices)`.
7. Join groups with a comma and a space.

For example, a selection with two devices from Workstations and one from Servers becomes `Workstations (2 devices), Servers (1 device)`.

The summary is intended for confirmation or warning copy. It is not a persistence payload and should not be parsed as one.

## Selection Processing

```mermaid
flowchart TD
    Start["Selected PolicyDevice rows"] --> HasPolicy{{"Has current policy?"}}
    HasPolicy -->|"No"| Ignore["Exclude from move list"]
    HasPolicy -->|"Yes"| Move["Include in devicesToMove"]
    Move --> Group["Group by policy id"]
    Group --> Count["Count devices per policy"]
    Count --> Sort["Sort largest groups first"]
    Sort --> Format["Pluralize device label"]
    Format --> Summary["Return policiesLeft text"]
```

## Invariants and Edge Cases

- A device with `currentPolicy: null` is not considered a move.
- A device with an omitted `currentPolicy` is also not considered a move by the nullish check.
- Policy grouping uses the policy ID, not the display name. Two policies with the same name remain separate groups.
- The displayed name is taken from the grouped policy record and is not normalized.
- An empty input or an input containing no assigned devices produces an empty string from `policiesLeft`.
- Counts are pluralized through the shared `pluralize` helper, so singular and plural wording stays consistent with the rest of the frontend.
- The helper sorts only by descending device count. Equal-count groups retain the ordering produced by the map's insertion order.
- The conversion preserves the complete `Device` result from `machineSelectorToDevice` and adds policy ownership without replacing device fields.

## Error and Loading Boundaries

The module has no explicit error handling or loading state machine. It relies on its inputs and shared utilities:

- Undefined picker edges are accepted by `toPolicyDevices`.
- Loading rows are represented by the optional `currentPolicy` property in the `PolicyDevice` type.
- Relay data access is delegated to `readInlineData`.
- Device field normalization is delegated to `machineSelectorToDevice`.

Consumers should keep server errors, mutation failures, and retry behavior outside this module.

## Integration Responsibilities

A policy screen using this module should:

1. Supply picker edges whose references satisfy both the shared device selector and policy fragments.
2. Render the returned `PolicyDevice` rows.
3. Pass the newly selected rows to `devicesToMove` when it needs to explain reassignment.
4. Use `policiesLeft` for display-only confirmation or warning text.
5. Execute the actual policy mutation through the surrounding feature workflow.
6. Refresh or reconcile picker data after a successful save so `currentPolicy` reflects the server state.

The module should not be used as a replacement for authorization checks or backend ownership validation. A UI summary describes the intended move; the server remains authoritative.

## Testing Considerations

Tests for this module should cover the observable contracts rather than Relay internals alone:

- A policy-bearing machine becomes a `PolicyDevice` with the expected policy ID and name.
- A machine without a policy produces `currentPolicy: null`.
- Picker conversion handles undefined or empty edges.
- `devicesToMove` excludes unassigned devices and includes assigned devices.
- Multiple devices under one policy are counted together.
- Policies with identical names but different IDs remain separate groups.
- Singular and plural device labels are rendered correctly.
- Empty input produces an empty policy summary.
- Summary ordering places the policy with the most selected devices first.

## Source Reference

The implementation documented here is in [`policy-device.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/policy/policy-device.ts).
