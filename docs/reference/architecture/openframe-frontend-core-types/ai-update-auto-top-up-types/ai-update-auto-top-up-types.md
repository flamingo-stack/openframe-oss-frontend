# Ai Update Auto Top Up Types

The Ai Update Auto Top Up Types module defines the client-side mutation workflow for changing an account's automatic AI balance top-up arrangement. Although the module is named for its exported option type, its implementation also provides the `useUpdateAutoTopUp` React hook, which commits a Relay mutation, reconciles the returned settings into the Relay store, reports failures through a toast, and exposes the request's pending state.

The implementation is located in [`use-update-auto-top-up.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/ai-balance/use-update-auto-top-up.ts).

## Module Responsibilities

The module has five closely related responsibilities:

- Export the generated `AutoTopUpSettingsInput` type for callers that construct update requests.
- Expose the `UpdateAutoTopUpOptions` callback contract.
- Commit the `updateAutoTopUp` GraphQL mutation through Relay.
- Relink the mutation payload to the `autoTopUpSettings` root record so current billing UI reads refresh immediately.
- Convert the backend response into `AutoTopUpStatus`, surface completion to the caller, and show a destructive toast when the request fails.

The hook does not define the backend validation rules or the complete shape of the generated input and mutation response. Those contracts are supplied by the generated Relay artifact and the server schema.

## Architectural Context

The module sits in the billing and usage area of the web application. A billing UI invokes the hook with an `AutoTopUpSettingsInput`, Relay sends the request, and the returned arrangement is written into the client store under the root field consumed by the auto-top-up display.

```mermaid
flowchart LR
    BillingUi["Billing UI"] --> Hook["useUpdateAutoTopUp"]
    Hook --> Relay["Relay useMutation"]
    Relay --> Graphql["updateAutoTopUp GraphQL field"]
    Graphql --> Backend["Billing Backend"]
    Backend --> Response["Auto Top Up Status"]
    Response --> Updater["Relay Store Updater"]
    Updater --> Root["autoTopUpSettings Root Record"]
    Root --> BillingUi
    Response --> Callback["onCompleted Callback"]
    Relay --> Failure["onError Handler"]
    Failure --> Toast["Destructive Toast"]
```

### Main Components

| Component | Role |
| --- | --- |
| `useUpdateAutoTopUp` | Public hook that coordinates mutation submission and result handling. |
| `UpdateAutoTopUpOptions` | Optional caller configuration, currently containing `onCompleted`. |
| `AutoTopUpSettingsInput` | Generated GraphQL input type re-exported for request construction. |
| `updateAutoTopUpMutation` | Relay GraphQL mutation requesting the `autoTopUpStatus_settings` fragment. |
| `toAutoTopUpStatus` | Converts the generated response payload into the domain status passed to callers. |
| `getRelayErrorMessage` | Converts a Relay error into a user-facing fallback-safe message. |
| `useToast` | Supplies the notification function used for failed saves. |

## Public Contract

### `UpdateAutoTopUpOptions`

`UpdateAutoTopUpOptions` is an internal interface used by the `mutate` function. It contains one optional callback:

```typescript
interface UpdateAutoTopUpOptions {
  onCompleted?: (status: AutoTopUpStatus) => void;
}
```

The callback receives the normalized `AutoTopUpStatus`, not the raw Relay response. This lets the caller interpret the server's resulting arrangement, including a response that indicates a payment card must be added before automatic top-up can be enabled.

### `useUpdateAutoTopUp` Return Value

The hook returns:

```typescript
{
  mutate: (input: AutoTopUpSettingsInput, options?: UpdateAutoTopUpOptions) => void;
  isPending: boolean;
}
```

- `mutate` starts the update request.
- `isPending` mirrors Relay's `isInFlight` value and is `true` while the mutation is being submitted.

The hook does not return the status directly. Consumers receive the normalized result through `onCompleted` and observe the updated settings through Relay-backed UI data.

## Mutation Contract

The mutation declares one required variable, `input`, with the generated `AutoTopUpSettingsInput!` type:

```graphql
mutation useUpdateAutoTopUpMutation($input: AutoTopUpSettingsInput!) {
  updateAutoTopUp(input: $input) {
    ...autoTopUpStatus_settings
  }
}
```

The source comment establishes two important business constraints handled by the backend:

- Enabling requires a threshold.
- The configured amount must exceed that threshold.

The backend also applies the same rules used by a manual purchase. The frontend therefore submits the input and interprets the returned arrangement rather than duplicating server validation locally. The exact input fields and response fragment are generated from the GraphQL schema and are not restated by this module.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant UI as Billing UI
    participant Hook as Update Hook
    participant Relay as Relay Mutation
    participant API as Billing Backend
    participant Store as Relay Store
    participant Toast as Toast System

    UI->>Hook: mutate(input, options)
    Hook->>Relay: commit variables input
    Relay->>API: updateAutoTopUp(input)
    API-->>Relay: settings payload
    Relay->>Store: Read updateAutoTopUp root field
    Store->>Store: Link payload as autoTopUpSettings
    Relay-->>Hook: onCompleted response
    Hook->>Hook: Convert response to AutoTopUpStatus
    Hook-->>UI: Invoke options.onCompleted(status)
    API-->>Relay: Error
    Relay-->>Hook: onError(error)
    Hook->>Toast: Show destructive failure message
```

## Relay Store Reconciliation

The mutation uses a custom `updater` because `AutoTopUpSettings` has no identifier. Without an identifier, Relay cannot automatically merge the payload into the existing settings record that the page reads.

The updater performs these steps:

1. Read the mutation payload from the root field `updateAutoTopUp`.
2. If the payload exists, link it from the store root under `autoTopUpSettings`.
3. Allow views that read `autoTopUpSettings` to observe the new arrangement without requiring a separate refetch.

Conceptually, the store transition is:

```text
Before:  Store Root -> autoTopUpSettings -> previous settings
Mutation: Store Root -> updateAutoTopUp -> returned settings
After:   Store Root -> autoTopUpSettings -> returned settings
```

The null check around the payload prevents the updater from attempting to link an absent record.

## Completion Handling

Relay invokes the completion handler with the generated mutation response. The hook then calls `toAutoTopUpStatus` and passes the normalized value to the optional callback:

```typescript
onCompleted: response =>
  options?.onCompleted?.(toAutoTopUpStatus(response.updateAutoTopUp))
```

This boundary is important because consumers receive a domain-oriented status instead of depending on the generated GraphQL response shape. The resulting status can represent the arrangement as accepted or indicate that the user must add a payment card before enabling can succeed, as described by the source module.

If no `onCompleted` callback is supplied, the mutation still updates the Relay store; only the caller notification is skipped.

## Error Handling

Mutation failures are handled by Relay's `onError` callback. The hook:

1. Converts the error with `getRelayErrorMessage`.
2. Uses `Failed to save the auto-top-up settings` as the fallback description.
3. Displays a toast titled `Auto Top-up Not Saved`.
4. Marks the toast as `destructive`.

```typescript
toast({
  title: 'Auto Top-up Not Saved',
  description: getRelayErrorMessage(
    err,
    'Failed to save the auto-top-up settings',
  ),
  variant: 'destructive',
});
```

The hook does not invoke `onCompleted` after an error. Consumers should use `isPending` to manage request-time controls and rely on the toast for the standard failure notification.

## State And Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Pending: mutate called
    Pending --> Applying: backend returns payload
    Applying --> Idle: store linked and callback notified
    Pending --> Failed: Relay error
    Failed --> Idle: destructive toast shown
```

The hook's lifecycle is intentionally small:

- **Idle:** No update is in flight.
- **Pending:** Relay is submitting the mutation; `isPending` is `true`.
- **Applying:** The response is being normalized and linked into the Relay store.
- **Failed:** The request failed and the error toast is emitted.
- **Idle again:** Relay completes the callback path and the hook becomes available for another update.

## Integration Guidance

A billing component using this module should:

1. Build an `AutoTopUpSettingsInput` using the generated contract.
2. Call `mutate` with that input.
3. Disable or otherwise guard the save control while `isPending` is `true`.
4. Use `onCompleted` to react to the normalized status, especially a response requiring payment-card setup.
5. Read the current settings from the Relay data source that exposes `autoTopUpSettings`, allowing the updater to refresh the UI in place.

The caller should not attempt to update `autoTopUpSettings` manually after completion. The hook owns that cache relinking operation so all consumers use the same mutation result.

## Failure And Edge Cases

| Situation | Module Behavior | Caller Consideration |
| --- | --- | --- |
| Valid update | Relay receives the mutation response, the root record is relinked, and `onCompleted` receives `AutoTopUpStatus`. | Refresh-specific UI from the callback if needed; normal settings UI should update from Relay. |
| Missing payment card while enabling | The backend returns a status describing where a card must be added. | Route the user to the payment-card flow or show the status-specific guidance. |
| Missing threshold or invalid amount relationship | Backend validation rejects the request. | Keep the user-facing form state available and rely on the error message supplied by the API when appropriate. |
| Network or Relay error | A destructive toast is shown and the completion callback is not invoked. | Keep or restore the form's editable state after `isPending` becomes false. |
| Empty mutation payload | The updater does not link a record because it checks for a payload. | Do not assume the cache changed unless a valid response was returned. |

## Dependencies And Boundaries

The module depends on the following layers:

- **React Relay:** `graphql` defines the operation and `useMutation` manages submission, completion, error handling, and in-flight state.
- **Generated Relay types:** `AutoTopUpSettingsInput` and `UseUpdateAutoTopUpMutationType` keep variables and responses aligned with the schema.
- **Billing status mapping:** `toAutoTopUpStatus` converts the generated payload to the public status consumed by the callback.
- **Frontend notifications:** `useToast` provides the user notification mechanism.
- **Error presentation:** `getRelayErrorMessage` produces a readable failure description.

The module does not own payment processing, card storage, backend validation, or navigation to card setup. Those behaviors remain outside this hook and are selected by the consumer based on the returned status.

## Maintenance Notes

When changing this module, preserve the following invariants:

- Keep the mutation variable type synchronized with the generated `AutoTopUpSettingsInput` contract.
- Continue requesting the `autoTopUpStatus_settings` fragment required by the status conversion and Relay data dependencies.
- Preserve the `autoTopUpSettings` root-field relinking unless the consuming query and payload identity strategy change together.
- Keep completion consumers insulated from generated response details by passing `AutoTopUpStatus` through `toAutoTopUpStatus`.
- Preserve a destructive notification for failed saves and retain a useful fallback message.
- Treat backend validation as authoritative; do not duplicate or weaken the threshold and amount rules in this hook.

## Source Reference

- [Ai Update Auto Top Up Types implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/ai-balance/use-update-auto-top-up.ts)
