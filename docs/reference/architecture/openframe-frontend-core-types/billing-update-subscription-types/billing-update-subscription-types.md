# Billing Update Subscription Types

The Billing Update Subscription Types module defines the client-side contract and mutation workflow for applying a subscription plan change in place. It is implemented by the `useUpdateSubscription` hook, which sends an `updateSubscription` Relay mutation, translates mutation and transport failures into toast notifications, exposes the mutation's in-flight state, and lets each caller decide what should happen after success.

The module is located in `apps/web/src/app/(app)/settings/billing-usage/components/plan/use-update-subscription.ts`.

## Purpose And Scope

The Billing Update Subscription Types module coordinates the user-facing portion of a billing plan change without owning page navigation or invoice presentation. Its responsibilities are:

- Expose the generated `PackageUpdateInput` and `UpdateSubscriptionInput` types to callers.
- Define the Relay mutation used to apply a subscription update.
- Submit a caller-provided mutation input.
- Report backend validation failures and transport failures through the application toast system.
- Report successful updates with a neutral message that does not assume an invoice was created.
- Expose whether the request is in flight through `isPending`.
- Invoke an optional caller callback after a successful mutation.

The hook intentionally does not refetch products or invoices and does not navigate. Callers remain responsible for refreshing the views whose data changed and for deciding where the user should go next.

## Architecture Overview

The module is a thin orchestration layer between billing UI code, Relay, the GraphQL billing API, the shared toast system, and the shared Relay error helpers.

```mermaid
flowchart LR
    Caller["Billing UI Caller"] --> Hook["useUpdateSubscription Hook"]
    Hook --> Relay["React Relay useMutation"]
    Relay --> Api["GraphQL updateSubscription"]
    Hook --> Toast["Shared Toast System"]
    Hook --> ErrorHelpers["Relay Error Helpers"]
    Api --> Relay
    Relay --> Hook
    Hook --> Caller
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useUpdateSubscription` | Provides the public mutation function and pending state. |
| `UpdateSubscriptionOptions` | Defines the optional `onSuccess` callback accepted by the mutation function. |
| `PackageUpdateInput` | Re-exported generated type for package-level update data. |
| `UpdateSubscriptionInput` | Re-exported generated type for the GraphQL mutation input. |
| `useUpdateSubscriptionMutation` | Generated Relay operation type used to type the mutation response. |
| Relay `useMutation` | Executes the mutation and tracks whether it is in flight. |
| `useToast` | Presents success and failure feedback to the user. |
| `getRelayGraphqlErrors` and `getRelayErrorMessage` | Extract structured GraphQL errors and choose a transport error message. |

## Public Contract

### Exported Types

The module re-exports `PackageUpdateInput` and `UpdateSubscriptionInput` from the generated Relay operation definitions. This allows plan-selection callers to use the same input contract as the mutation without importing the generated file directly.

The local `UpdateSubscriptionOptions` interface is not exported. It accepts one optional callback:

| Member | Type | Behavior |
| --- | --- | --- |
| `onSuccess` | `() => void` | Runs after the server reports a successful update and the success toast is issued. |

### Hook Return Value

`useUpdateSubscription()` returns:

| Member | Shape | Description |
| --- | --- | --- |
| `mutate` | `(input: UpdateSubscriptionInput, options?: UpdateSubscriptionOptions) => void` | Starts the subscription update. |
| `isPending` | `boolean` | Indicates that Relay currently has the mutation in flight. |

The hook does not return the subscription status or the pending invoice collection. The mutation selects only the subscription identifier, subscription status, and error messages. Callers that need updated products or invoices must refetch or otherwise refresh those resources.

## GraphQL Mutation Contract

The Relay operation is named `useUpdateSubscriptionMutation` and accepts a required `UpdateSubscriptionInput` variable. It calls the `updateSubscription` field and selects the following response fields:

```graphql
mutation useUpdateSubscriptionMutation($input: UpdateSubscriptionInput!) {
  updateSubscription(input: $input) {
    subscription {
      id
      status
    }
    errors {
      message
    }
  }
}
```

The selected `subscription.status` is retained so application-wide subscription-state guards can observe the new state. The operation deliberately does not select `pendingInvoices`; selecting a shorter invoice shape than the billing page expects can replace Relay's stored invoice list with incomplete records. A plan change also affects product package options, but the backend does not return those options from this mutation, so callers must refetch them when needed.

## Mutation Lifecycle

The mutation has two distinct completion paths:

1. **Application-level failure:** The network request completes, but `updateSubscription.errors` contains one or more messages.
2. **Transport or Relay failure:** The request fails through the Relay `onError` callback, such as a timeout, gateway failure, or blocked request.

A successful network response with no backend errors produces a success toast and then calls the optional success callback.

```mermaid
flowchart TD
    Start["Caller invokes mutate"] --> Commit["Relay commits mutation"]
    Commit --> Pending["isPending becomes true"]
    Pending --> Completion{"Response path?"}
    Completion -->|"Backend errors"| BackendFailure["Show Update Failed toast with backend messages"]
    Completion -->|"Transport error"| TransportFailure["Show Update Failed toast with Relay or fallback message"]
    Completion -->|"No errors"| Success["Show Subscription Updated toast"]
    Success --> Callback["Invoke onSuccess when provided"]
    BackendFailure --> Finish["Request handling complete"]
    TransportFailure --> Finish
    Callback --> Finish
    Finish --> Idle["Relay clears in-flight state"]
```

## Success Behavior

When the response contains no backend errors, the hook displays:

- **Title:** `Subscription Updated`
- **Variant:** `success`
- **Description:** `Your changes have been applied. Check the invoices list in Billing & Usage for any pending payments.`

The wording is intentionally neutral. An upgrade may create a pending invoice, while a downgrade may not. The hook therefore directs the user to the invoice list without claiming that an invoice exists.

After the success toast is issued, `options.onSuccess` runs when supplied. This callback is the extension point for caller-specific behavior such as refreshing data, closing a plan-selection surface, or updating local UI state. The hook itself does not call a router or choose a destination.

## Error Handling

### Backend Errors

When the response is valid but `result.errors` is non-empty, the hook joins every backend message with `. ` and displays a destructive toast:

- **Title:** `Update Failed`
- **Description:** The backend messages in response order.
- **Variant:** `destructive`

The success callback is not called on this path.

### Transport And Relay Errors

When Relay invokes `onError`, the hook checks whether the structured Relay error list contains a message:

- If a message exists, `getRelayErrorMessage(err)` supplies the user-facing description.
- If no backend message is available, the hook uses the fallback text: `Your plan change wasn't saved. Please try again; if it keeps failing, contact support.`

Both paths use an `Update Failed` destructive toast, and neither invokes `onSuccess`.

```mermaid
flowchart LR
    Error["Mutation failure"] --> Structured{"Structured error message?"}
    Structured -->|"Yes"| RelayMessage["Use getRelayErrorMessage"]
    Structured -->|"No"| Fallback["Use NOT_SAVED fallback"]
    RelayMessage --> FailureToast["Destructive Update Failed toast"]
    Fallback --> FailureToast
```

## Data And State Flow

The input is supplied by the caller and passed unchanged as the mutation's `input` variable. Relay owns request execution and exposes its in-flight state to the hook. The response is interpreted locally; only the status-bearing subscription fragment and error messages are read by the hook.

```mermaid
sequenceDiagram
    participant Caller as Billing UI Caller
    participant Hook as useUpdateSubscription
    participant Relay as Relay Mutation
    participant Api as GraphQL API
    participant Toast as Toast System
    Caller->>Hook: mutate(input, options)
    Hook->>Relay: commit variables with input
    Relay->>Api: updateSubscription(input)
    Api-->>Relay: subscription status and errors
    Relay-->>Hook: onCompleted(response)
    alt response contains backend errors
        Hook->>Toast: Show destructive failure toast
    else response is successful
        Hook->>Toast: Show success toast
        Hook-->>Caller: Invoke onSuccess when provided
    end
    Api-->>Relay: Transport or Relay error when request fails
    Relay-->>Hook: onError(error)
    Hook->>Toast: Show destructive failure toast
```

## Integration Guidance

A billing plan-selection surface should generally:

1. Build an `UpdateSubscriptionInput` using the re-exported generated type.
2. Call `mutate(input)` when the user confirms the change.
3. Disable duplicate submission or show progress while `isPending` is true.
4. Use `onSuccess` for page-specific refresh, close, or navigation behavior.
5. Refresh product package options and invoice data separately when the surrounding view needs them.

The hook does not prescribe whether a plan change is an upgrade, downgrade, or other package update. That distinction belongs in the input assembled by the caller and in the server-side billing rules.

## Operational Invariants

The following behaviors are important when modifying this module:

- Do not add navigation to the hook. It can be invoked from the Billing & Usage page, where unconditional navigation is redundant and can interfere with caller-owned flows.
- Do not assume every successful update creates an invoice.
- Do not add `pendingInvoices` to this mutation without selecting the complete shape expected by the billing page and reviewing Relay store replacement behavior.
- Preserve the distinction between backend errors and transport errors so users receive the most useful available message.
- Keep the success callback after the successful toast and never invoke it for either failure path.
- Preserve `isPending` as the Relay in-flight state so callers can prevent duplicate actions.

## Source Reference

Implementation source: [use-update-subscription.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/plan/use-update-subscription.ts)
