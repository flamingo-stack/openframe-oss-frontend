# Software Os Updates Shared Hooks

The Software Os Updates Shared Hooks module contains the shared mutation workflow for enabling automatic operating-system updates across devices. Its current implementation exposes one client-side hook, `useTurnOnForAll`, which coordinates a Relay mutation, customer-scope handling, the shared new-device enrollment setting, store invalidation, completion refreshes, and user-facing notifications.

This module is intentionally small but sits at the center of the OS updates experience. The device, overview, policy, settings, action-form, and shared utility modules provide the surrounding screens and behaviors; this hook owns the cross-screen action that turns on automatic updates for an entire selected customer scope.

## Module Scope

The module is located at:

```text
apps/web/src/app/(app)/software/components/os-updates/shared/use-turn-on-for-all.ts
```

The module tree identifies one documented public type in this file:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `TurnOnSummary` | TypeScript interface | Carries the preview text displayed after the operation succeeds. |
| `useTurnOnForAll` | React hook | Commits the enablement mutation and coordinates local UI state. |

The file is a client module because it uses React hooks, Relay's client mutation API, and toast notifications.

## Responsibilities

Software Os Updates Shared Hooks performs the following responsibilities:

1. Defines the Relay mutation for `turnOnOsUpdatePolicies`.
2. Accepts a list of organization identifiers that limits the mutation scope.
3. Converts an empty organization list to `null`, allowing the server to interpret the request as an unrestricted or default scope.
4. Invalidates the Relay store after the mutation so OS update counts and policy state are reread.
5. Displays a success toast using the preview summary supplied by the caller.
6. Enables the setting that causes newly enrolled devices to join automatically, except when the current user has a limited customer scope.
7. Invokes the caller's completion callback after the mutation succeeds.
8. Displays a normalized error toast when Relay or the backend reports a failure.
9. Exposes a combined in-flight state for both the policy mutation and the new-device setting save.

It does not render controls, calculate the preview summary, choose individual policy names, or directly fetch OS update screens. Those concerns belong to the calling page or to the backend mutation.

## Architecture Overview

The hook is an orchestration boundary between the OS updates UI, shared frontend services, and the backend GraphQL mutation.

```mermaid
flowchart TD
    OsUpdatesScreen["OS Updates Screen"] --> SharedHook["useTurnOnForAll"]
    SharedHook --> RelayMutation["Relay useMutation"]
    RelayMutation --> GraphQLApi["turnOnOsUpdatePolicies GraphQL Mutation"]
    SharedHook --> CustomerScope["useCustomerLimit"]
    SharedHook --> DeviceSetting["useAddNewDevicesSetting"]
    SharedHook --> ToastService["useToast"]
    SharedHook --> ErrorMapper["getRelayErrorMessage"]
    RelayMutation --> RelayStore["Relay Store Invalidation"]
    RelayStore --> OsUpdatesScreen
    GraphQLApi --> PolicyState["OS Update Policy State"]
```

### Component Relationships

- **Calling screen** supplies organization IDs, a precomputed `TurnOnSummary`, and an `onDone` callback.
- **Relay** sends `turnOnOsUpdatePolicies`, tracks the mutation's in-flight state, and invalidates the local store through the updater.
- **Customer-scope logic** determines whether the current user is limited to selected customers.
- **New-device setting logic** persists the automatic enrollment preference for users who can change the global setting.
- **Toast services** communicate success and failure without coupling the hook to a particular page layout.
- **Backend policy logic** creates or selects policies, enables disabled policies, and assigns devices according to the server-side rules described by the hook's documentation.

## Public API

### `TurnOnSummary`

`TurnOnSummary` contains the text that describes the expected policy and device changes.

```typescript
interface TurnOnSummary {
  description: string;
}
```

The summary is generated before `turnOn` is called. The hook does not recompute counts or verify that the description still matches the server response. It uses the supplied description as the success-toast content.

### `useTurnOnForAll`

```typescript
function useTurnOnForAll(onDone: () => void): {
  turnOn: (organizationIds: readonly string[], summary: TurnOnSummary) => void;
  isTurningOn: boolean;
}
```

#### Input

| Input | Type | Description |
| --- | --- | --- |
| `onDone` | `() => void` | Callback invoked after the mutation succeeds and the success side effects are scheduled. |

#### Returned Values

| Value | Type | Description |
| --- | --- | --- |
| `turnOn` | Function | Starts the enablement workflow for the supplied organizations and summary. |
| `isTurningOn` | Boolean | `true` while the policy mutation or the new-device setting save is in flight. |

#### `turnOn` Arguments

| Argument | Type | Description |
| --- | --- | --- |
| `organizationIds` | `readonly string[]` | Customer or organization scope for the backend mutation. An empty array is sent as `null`. |
| `summary` | `TurnOnSummary` | Human-readable preview text used in the success toast. |

## Mutation Contract

The hook declares the following Relay mutation:

```graphql
mutation useTurnOnForAllMutation($organizationIds: [String!]) {
  turnOnOsUpdatePolicies(organizationIds: $organizationIds) {
    id
    name
    enabled
    deviceCount
  }
}
```

The selected fields indicate that the mutation returns the policies affected by the operation and their resulting state:

- `id` identifies the policy.
- `name` supports policy-oriented UI and diagnostics.
- `enabled` reflects whether automatic updates are active for the policy.
- `deviceCount` reflects the resulting assignment count.

The hook does not consume the returned policy records directly in `onCompleted`. Instead, it invalidates the Relay store and lets the relevant OS update views query fresh data.

## Turn-On Workflow

The operation has two related effects:

1. The backend mutation turns on OS update policies for the requested customer scope.
2. For users who are not customer-limited, the hook saves the setting that automatically enrolls new devices.

The hook documentation describes the server-side policy behavior as follows: an eligible device without a policy joins a matching customer policy when one exists, otherwise a suitable all-customer policy, and otherwise a newly created policy for the device class. Disabled policies are enabled as part of the operation.

```mermaid
flowchart TD
    Start["User Confirms Auto-Update"] --> BuildInput["Build Organization Scope And Summary"]
    BuildInput --> EmptyScope{{"Organization List Empty?"}}
    EmptyScope -->|"Yes"| SendNull["Send Null Scope"]
    EmptyScope -->|"No"| SendIds["Send Organization IDs"]
    SendNull --> Commit["Commit Relay Mutation"]
    SendIds --> Commit
    Commit --> MutationResult{{"Mutation Succeeds?"}}
    MutationResult -->|"No"| ErrorToast["Show Destructive Error Toast"]
    MutationResult -->|"Yes"| Invalidate["Invalidate Relay Store"]
    Invalidate --> Limited{{"Customer Scope Limited?"}}
    Limited -->|"Yes"| SuccessToast["Show Success Toast"]
    Limited -->|"No"| SaveSetting["Save New-Device Enrollment Setting"]
    SaveSetting --> SuccessToast
    SuccessToast --> Refresh["Invoke onDone"]
```

### Success Sequence

On successful mutation completion, the hook performs these actions in order:

1. Shows a success toast titled `Auto-update turned on`.
2. Uses `summary.description` as the toast description.
3. Saves the new-device enrollment setting to `true` with quiet notification behavior when the user is not customer-limited.
4. Calls `onDone` so the calling page can reread or refresh its view.

The Relay updater invalidates the store during the mutation lifecycle. This is important because the mutation changes policy membership and counts that may be displayed by multiple OS updates screens.

### Failure Sequence

When Relay reports an error, the hook:

1. Does not show the success toast.
2. Does not call `onDone`.
3. Uses `getRelayErrorMessage` to select a useful error description.
4. Shows a destructive toast titled `Couldn't turn on auto-update`.

The fallback error text is `Failed to turn on auto-update`.

## Customer Scope Behavior

The hook reads the result of `useCustomerLimit` and compares it with `limited`.

| User scope | Policy mutation | New-device setting | Completion callback |
| --- | --- | --- | --- |
| Not limited | Runs with the supplied organization IDs or `null` | Saves `true` quietly | Invoked after success |
| Limited | Runs with the supplied organization IDs or `null` | Not saved by this hook | Invoked after success |

This distinction prevents a user restricted to selected customers from changing a setting that applies beyond their permitted customer scope. The policy mutation still receives the explicit organization scope supplied by the caller.

## State And Concurrency

Relay supplies `isInFlight` for the GraphQL mutation. The new-device setting hook supplies `setting.saving` for its persistence operation. The module combines both states:

```typescript
const isTurningOn = isInFlight || setting.saving;
```

This means a caller should treat the operation as active until both the policy mutation and any eligible setting save have completed. The returned state is suitable for disabling a confirmation control or showing a loading indicator.

The hook itself does not add a second submission guard. Consumers should use `isTurningOn` to prevent duplicate user actions while the workflow is active.

## Data Flow

```mermaid
flowchart LR
    Preview["Preview Summary"] --> TurnOn["turnOn"]
    Scope["Organization IDs"] --> TurnOn
    TurnOn --> Variables["Relay Variables"]
    Variables --> Backend["OS Update Policy Mutation"]
    Backend --> Policies["Updated Policies"]
    Policies --> Store["Invalidated Relay Store"]
    Store --> RefreshViews["Refreshed OS Update Views"]
    Backend --> Completion["onCompleted"]
    Completion --> Toast["Success Toast"]
    Completion --> Enrollment["New-Device Enrollment Setting"]
    Completion --> Done["onDone"]
```

The preview summary travels through the client only for user feedback. The organization IDs travel to the server as mutation variables. The server response is not mapped into a local summary by this hook; refreshed screens obtain authoritative state through their normal data queries.

## Integration With Neighboring OS Updates Modules

The module tree places this hook beside specialized OS updates modules:

- **Software Os Updates Device Hooks** supplies device-level refresh behavior.
- **Software Os Updates Overview Hooks** supplies overview filtering options.
- **Software Os Updates Policy Hooks** owns policy-form and policy-device-selection concerns.
- **Software Os Updates Settings Hooks** supports policy settings views.
- **Software Action Form Hooks** and **Software Action List Hooks** cover software action workflows rather than this policy-wide toggle.
- **Software Os Updates Shared** utility code provides shared OS update helpers outside the React hook layer.

These relationships should be treated as composition boundaries. The shared hook should remain focused on the cross-customer enablement action rather than absorbing overview filtering, device refresh, policy form validation, or software action behavior.

## Typical Usage Pattern

A page normally prepares the scope and preview before invoking the hook:

```tsx
const { turnOn, isTurningOn } = useTurnOnForAll(refreshOsUpdates);

const handleConfirm = () => {
  turnOn(selectedOrganizationIds, {
    description: previewDescription,
  });
};
```

The example illustrates the contract without prescribing a particular screen or modal. The caller remains responsible for selecting organizations, producing the preview description, rendering loading state, and deciding what `onDone` should refresh.

## Error And Refresh Semantics

### Error Handling

The hook delegates error interpretation to `getRelayErrorMessage`. This keeps backend or Relay error formatting consistent with other application workflows and avoids exposing raw error objects to users.

### Cache Invalidation

The updater calls `store.invalidateStore()` rather than manually updating each affected policy record. This is appropriate because the mutation can change several policies and device counts at once. It also avoids duplicating server-side assignment rules in the browser.

### Page Refresh

`onDone` is deliberately supplied by the caller. Different OS update screens may need different follow-up work, such as rereading counts, closing a confirmation surface, or resetting local preview state. The hook only guarantees that the callback is reached after a successful mutation.

## Testing Considerations

Tests for this module should cover:

1. Non-empty organization IDs are sent as a new array in the mutation variables.
2. An empty organization list is sent as `null`.
3. The Relay updater invalidates the store.
4. A successful unrestricted operation shows the success toast, saves the new-device setting quietly, and calls `onDone`.
5. A successful limited-scope operation skips the global new-device setting save and still calls `onDone`.
6. A mutation error shows the destructive toast with the normalized Relay message and does not call `onDone`.
7. `isTurningOn` is true while either the Relay mutation or setting save is active.
8. The supplied `TurnOnSummary.description` is displayed unchanged in the success toast.

The tests should treat the backend's policy selection and device assignment as a mutation contract. Those rules should not be reimplemented in hook tests beyond verifying the variables sent to the mutation.

## Operational Notes

- The hook assumes that the caller has already shown or otherwise derived a meaningful preview summary.
- The success toast describes the preview, not a locally calculated interpretation of the mutation response.
- Store invalidation is the authoritative client refresh mechanism for policy counts and enabled state.
- Limited customer scope affects persistence of the new-device enrollment setting, not whether the scoped mutation is attempted.
- The setting save uses `{ quiet: true }` so the shared setting operation does not produce a competing notification after the primary success toast.

## Maintenance Guidance

When changing this module:

- Preserve the distinction between organization-scoped policy changes and the broader new-device enrollment setting.
- Keep the mutation response fields aligned with the generated Relay type.
- Update success and failure tests together if toast text or completion ordering changes.
- Prefer store invalidation or a deliberate Relay updater over duplicating policy assignment logic in the client.
- Keep preview generation outside this hook unless the backend contract changes to return an authoritative summary.
- Reassess the limited-scope behavior before changing the setting persistence path, because that setting applies beyond an individual customer selection.
