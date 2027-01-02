# Software Os Updates Policy Hooks

## Overview

The Software Os Updates Policy Hooks module coordinates the client-side state and validation required to create and edit operating-system update policies. It combines a Zod-backed policy form with device selection state and Relay-powered bulk device queries. The module does not perform the final mutation itself. Instead, it produces a validated `OsPolicySave` payload for the surrounding policy editor to submit.

The module supports:

- Policy metadata and update timing configuration.
- Optional installation windows and release-delay rules.
- Incident and ticket settings, including feature-gated incident grouping.
- Workstation, server, or unspecified operating-system targeting.
- Customer-scoped policy validation.
- Device assignment, removal, reassignment, and bulk selection.
- Cursor-paginated Add All and Remove All operations.

The implementation is located in the policy hooks directory:

- [`os-policy-schema.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/policy/os-policy-schema.ts)
- [`use-os-policy-form.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/policy/use-os-policy-form.ts)
- [`use-policy-device-selection.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/policy/use-policy-device-selection.ts)
- [`use-policy-picker-bulk.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/policy/use-policy-picker-bulk.ts)

## Role in the Software Os Updates Flow

The module sits between policy-editing UI controls and the API mutation layer. Form controls update React Hook Form state, while the device picker maintains a separate set of machine identifiers. On submission, both states are validated and normalized into a single save object. The parent editor can then convert the form values to the GraphQL `OsUpdatePolicyInput` shape with `toPolicyInput`.

```mermaid
flowchart LR
    Editor["Policy editor"] --> Form["useOsPolicyForm"]
    Form --> Schema["osPolicySchema"]
    Form --> Selection["usePolicyDeviceSelection"]
    Selection --> Picker["Device picker"]
    Picker --> Bulk["usePolicyPickerBulk"]
    Bulk --> Relay["Relay device queries"]
    Form --> Save["OsPolicySave"]
    Save --> Mutation["Policy save mutation"]
    Schema --> Input["toPolicyInput"]
    Selection --> Input
    Input --> Mutation
```

## Architecture

The module has four cooperating responsibilities:

1. **Schema and normalization** — defines accepted values, defaults, cross-field rules, and API conversion.
2. **Form orchestration** — combines React Hook Form validation with device selection and user-facing error feedback.
3. **Selection state** — tracks the complete machine-id set independently from the currently visible server page.
4. **Bulk device operations** — reads all devices matching the current search and filter before applying Add All or Remove All.

```mermaid
flowchart TD
    Values["Policy form values"] --> Validation["Zod validation"]
    Validation --> Valid["Validated policy values"]
    Devices["Stored and newly picked devices"] --> SelectionState["Selection state"]
    SelectionState --> DeviceInput["PolicyDevicesInput"]
    Valid --> Combined["OsPolicySave"]
    DeviceInput --> Combined
    Combined --> Conversion["toPolicyInput"]
    Conversion --> Api["OsUpdatePolicyInput"]
```

## Policy Schema and API Conversion

The schema file defines the policy contract and the values used by the editor.

### Timing Configuration

`RESTART_DEADLINES` provides the supported postponement choices: one, three, seven, fourteen, or thirty days, plus `none` for indefinite postponement until the user restarts. The schema deliberately accepts any non-negative numeric string as well as `none`, because existing values may have been produced by Mingo or the API and must survive a subsequent save.

`RESTART_COUNTDOWNS` provides one, five, ten, fifteen, and thirty-minute countdown choices. `WINDOW_TIMES` contains every whole hour from `00:00` through `23:00`, represented in the device's local time.

### Validation Rules

`osPolicySchema` validates the following areas:

- Policy names are trimmed and must contain between one and one hundred characters.
- Restart deadlines are either `none` or a numeric string.
- Countdown values are numeric strings.
- Days are valid `DayOfWeek` values.
- Release delays are whole numbers from zero through 365.
- Incident severity is a valid `OsUpdateIncidentSeverity` value.
- Ticket status and assignee identifiers may be null.
- Product targeting is workstation, server, or the internal no-product sentinel.
- A displayed install window must contain at least one day.
- An install window cannot have identical start and end hours.

`limitedOsPolicySchema` adds the access rule for users restricted to a customer subset: at least one organization must be selected. An empty organization list means all customers in the general form, but the backend rejects that meaning for a limited user.

### Defaults

`NEW_POLICY_VALUES` establishes the design defaults for a new policy:

- Enabled immediately.
- A seven-day restart deadline.
- A five-minute restart countdown.
- No explicit install window, while all days remain preselected for later use.
- No release delay.
- Workstation targeting.
- No incident or ticket creation unless tenant defaults enable them.

`newPolicyValues` overlays tenant incident settings onto those defaults. Ticket creation is enabled only when incident creation is enabled and the tenant default allows tickets.

### Input Conversion

`toPolicyInput` converts UI-oriented values into the API shape:

- Trims the policy name.
- Converts the deadline and countdown strings to numbers.
- Converts `none` to a null restart deadline and null countdown.
- Converts a disabled install window to null.
- Includes incident settings only when grouped incidents are enabled.
- Copies the selected machine identifiers into a new array.
- Preserves the explicit `moveDevices` confirmation.
- Converts an empty organization selection to null.
- Converts the no-product sentinel to null.

```mermaid
flowchart TD
    FormValues["OsPolicyFormValues"] --> Deadline["Normalize restart values"]
    FormValues --> Window["Normalize install window"]
    FormValues --> Incidents["Apply incident feature gate"]
    FormValues --> Scope["Normalize organization and product scope"]
    DevicesInput["PolicyDevicesInput"] --> Machines["Copy machine ids and move flag"]
    Deadline --> PolicyInput["OsUpdatePolicyInput"]
    Window --> PolicyInput
    Incidents --> PolicyInput
    Scope --> PolicyInput
    Machines --> PolicyInput
```

## Form Orchestration

`useOsPolicyForm` creates the React Hook Form instance with a Zod resolver. It chooses between the general and limited schema based on `useCustomerLimit`, so the access decision is part of validation rather than a separate UI-only check.

The hook also creates `usePolicyDeviceSelection` with the policy's initially stored machine identifiers. Its `submit` callback has two validation paths:

1. **Valid form values** — requires at least one selected device, computes the devices moved from other policies, and calls `onValid` with an `OsPolicySave` object.
2. **Invalid form values** — collects the schema errors and displays them through the shared toast mechanism.

A form with no devices is rejected even if all policy fields are valid. The hook returns `isLoadingAccess` while the customer limit is unresolved, allowing the editor to avoid saving before the correct schema is known.

```mermaid
sequenceDiagram
    participant User
    participant Editor as "Policy editor"
    participant Form as "useOsPolicyForm"
    participant Schema as "Zod schema"
    participant Selection as "Device selection"
    participant Parent as "Save handler"

    User->>Editor: Submit policy
    Editor->>Form: submit()
    Form->>Schema: Validate policy fields
    Form->>Selection: Read machine ids
    alt Invalid policy or no devices
        Form-->>User: Show validation toast
    else Valid policy and devices
        Form->>Form: Compute moved devices
        Form-->>Parent: onValid(OsPolicySave)
    end
```

## Device Selection State

`usePolicyDeviceSelection` keeps selection state separate from the paginated and filtered device lists returned by the server. This separation is essential because a device selected on one page may disappear when the user changes the search, filter, or page.

### State Model

- `stored` is the immutable set of machine identifiers present when editing began.
- `machineIds` is the complete set that will be written on save.
- `touched` retains device records interacted with during the current edit, even if those records are no longer in the current server result.
- `added` contains touched devices that are now selected but were not originally stored.
- `dropped` contains touched devices that were originally stored but are no longer selected.

`policyDeviceKey` prefers `machineId` and falls back to `id`, which allows loading placeholder rows to participate in selection without losing their identity.

The `add` and `remove` operations update the identifier set and retain the affected device records in `touched`. This enables the UI and save orchestration to distinguish ordinary selections from devices that must be moved between policies.

```mermaid
flowchart LR
    Initial["Stored machine ids"] --> Stored["Immutable stored set"]
    Initial --> Current["Current machine ids"]
    Add["Add devices"] --> Current
    Remove["Remove devices"] --> Current
    Add --> Touched["Touched device map"]
    Remove --> Touched
    Stored --> Added["Compute added"]
    Current --> Added
    Stored --> Dropped["Compute dropped"]
    Current --> Dropped
    Touched --> Added
    Touched --> Dropped
```

## Bulk Device Picker

`usePolicyPickerBulk` implements Add All and Remove All for the current filter and search scope. It does not assume that the visible page contains every matching device. Instead, it reads the complete Relay connection in pages of 200 records and applies the resulting list to the selection state.

### Add All

Add All reads `osUpdatePolicyAssignableDevices` with:

- The current policy identifier, when editing an existing policy.
- The active device filter.
- The active search string.
- `withDevicesOfOtherPolicies: true`, allowing reassignment candidates.

The returned devices are combined with rows already shown locally and passed to `selection.add`.

### Remove All

Remove All reads the current policy's `assignedDevices` connection. It requires a policy identifier because there is no stored assignment to query for a new policy. The complete result is combined with locally shown rows and passed to `selection.remove`.

### Pagination and Errors

`readAll` follows Relay cursors until `hasNextPage` is false. `usePolicyPickerBulk` exposes `busy` while a bulk operation is running. Query failures are caught and reported with a destructive toast using the shared Relay error formatter. The busy state is cleared in `finally`, so failures cannot leave the picker permanently disabled.

When the server reports a zero match count, the hook skips the network request and applies the locally shown rows immediately. Remove All also skips the query when no policy identifier is available.

```mermaid
flowchart TD
    Scope["Search and filter scope"] --> Count["Server match count"]
    Count -->|"zero"| Local["Apply shown rows"]
    Count -->|"nonzero"| PageOne["Fetch first page"]
    PageOne --> More{{"More pages?"}}
    More -->|"Yes"| Next["Fetch next cursor page"]
    Next --> More
    More -->|"No"| Apply["Apply all matching devices"]
    Local --> Selection["Selection state"]
    Apply --> Selection
    PageOne --> Errors["Relay error handler"]
    Errors --> Toast["Destructive toast"]
```

## Save Contract

The form hook emits the following conceptual save contract:

- `values` — validated policy fields.
- `devices.machineIds` — the complete final machine-id set, not only the visible page.
- `devices.moveDevices` — true when at least one newly selected device came from another policy.
- `moved` — the concrete newly selected `PolicyDevice` records that explain the reassignment.

The parent mutation layer is responsible for deciding how to present moved devices, requesting user confirmation where appropriate, and invoking `toPolicyInput`. The hooks intentionally keep that mutation concern outside their scope.

## Invariants and Edge Cases

- A policy cannot be saved without at least one device.
- A limited customer user cannot save a policy with no organization scope.
- Disabling the install window sends `installWindow: null`, regardless of retained day and time values.
- `none` means no automatic restart deadline and therefore no countdown value.
- Incident form values are discarded at conversion time when grouped incidents are disabled.
- A device removed from the current server page remains represented if it was touched during the edit.
- Add All reads the full filtered result rather than selecting only the currently rendered page.
- A device selected from another policy requires `moveDevices: true` so the backend can apply the reassignment explicitly.
- `organizationIds` is sent as null when the general form has no explicit customer restriction.

## Dependencies and Scope

The module relies on shared application and library contracts for several concerns:

- Generated schema enums provide day, product, and incident-severity values.
- The shared incident-settings module supplies incident defaults and conversion.
- The shared operating-system update presentation module supplies the no-product sentinel.
- React Hook Form and Zod provide form state and validation.
- The OpenFrame frontend core hook package provides toast behavior.
- Relay supplies the environment, GraphQL queries, cursor connections, and generated query types.
- Local device-picker helpers provide `PolicyDevice`, device mapping, and moved-device detection.

The module owns policy-specific validation, selection semantics, and bulk query orchestration. It does not own the policy page layout, mutation execution, server-side authorization, or the backend rules that ultimately accept or reject the converted input.

## Maintenance Guidance

When changing a policy field, update the schema, defaults, conversion logic, and any dependent editor controls together. When changing device assignment behavior, preserve the distinction between the full `machineIds` set and the server's currently visible page. Changes to bulk queries should retain cursor traversal and error cleanup, because partial reads would otherwise produce incomplete policy assignments.
