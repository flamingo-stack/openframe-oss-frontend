# Webhook Dialog

The Webhook Dialog module defines the type-safe state contracts used by the Webhooks settings page to open exactly one dialog at a time. It does not render a dialog, perform a network request, or store secrets. Instead, it describes the data each dialog variant needs and the short-lived result shown after a signing secret is issued.

The implementation is in [`webhook-dialog.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-dialog.ts).

## Purpose

Webhook Dialog provides four related contracts:

- `DeliveryFacts` captures the workspace-level delivery settings that affect editing and testing a webhook.
- `IssuedSecret` carries a newly issued signing secret for display in the page state only.
- `SECRET_USE_NOTE` provides consistent explanatory text wherever a signing secret is shown.
- `WebhookDialog` is a discriminated union representing the currently open dialog.

The module is intentionally a plain TypeScript module. Its value is in making dialog transitions explicit and preventing callers from passing the wrong data to a dialog variant.

## Module Boundaries

Webhook Dialog sits beneath the Webhooks settings utilities and depends on the `WebhookRow` contract from the sibling `webhook-row` module. The dialog state is consumed by the Webhooks page and its dialog-rendering code, but those consumers are outside the supplied component set.

```mermaid
flowchart TD
    WebhooksPage["Webhooks Settings Page"] --> DialogState["WebhookDialog State"]
    DialogState --> DialogRenderer["Dialog Renderer"]
    DialogState --> AddDialog["Add Dialog"]
    DialogState --> EditDialog["Edit Dialog"]
    DialogState --> TestDialog["Test Dialog"]
    DialogState --> SecretDialogs["Secret Dialogs"]
    DialogState --> LifecycleDialogs["Disable and Delete Dialogs"]
    WebhookRow["WebhookRow Contract"] --> DialogState
    DeliveryFacts["DeliveryFacts Contract"] --> DialogState
    IssuedSecret["IssuedSecret Contract"] --> DialogState
```

## Core Contracts

### Delivery Facts

`DeliveryFacts` represents the effective delivery configuration for the workspace:

| Property | Type | Meaning |
| --- | --- | --- |
| `enabled` | `boolean` | Whether delivery is enabled. When `false`, every event for the workspace waits. |
| `timeoutSeconds` | `number \| undefined` | The effective delivery timeout, when configured. |
| `autoDisableAfterSeconds` | `number \| undefined` | The effective interval after which an automatically failing webhook is disabled, when configured. |

The optional numeric values are deliberately represented as `undefined` rather than assigned defaults by this module. Dialog consumers therefore receive the effective values without this module deciding how missing configuration should be displayed or submitted.

### Issued Secret

`IssuedSecret` is the page-state representation of a signing secret that has just been returned by an operation:

| Property | Type | Meaning |
| --- | --- | --- |
| `title` | `string` | The title shown by the secret dialog. |
| `webhookName` | `string` | The webhook associated with the secret. |
| `secret` | `string` | The signing secret to show to the user. |
| `note` | `string \| undefined` | Optional explanation of what happened to the previous secret. It is absent for a new webhook. |

The source comment establishes an important lifecycle rule: the secret is kept in page state only and is never kept in the store. This limits the lifetime of sensitive material to the issued-secret dialog flow.

`SECRET_USE_NOTE` is the shared explanation for the secret:

> Use it to check that a request really comes from OpenFrame.

### Webhook Dialog

`WebhookDialog` is a discriminated union. Every member has a `kind` property, so a consumer can narrow the state with a switch or an equivalent discriminant check.

| `kind` | Additional data | Purpose |
| --- | --- | --- |
| `add` | None | Starts creation of a webhook. |
| `edit` | `webhook`, `delivery` | Edits an existing webhook using its row data and effective delivery facts. |
| `test` | `webhook`, `delivery` | Tests delivery for an existing webhook using its row data and effective delivery facts. |
| `secret` | `webhook` | Opens the secret view for an existing webhook. |
| `regenerate` | `webhook` | Confirms regeneration of an existing webhook's signing secret. |
| `issued` | `issued` | Shows the newly issued secret represented by `IssuedSecret`. |
| `disable` | `webhook` | Confirms disabling an existing webhook. |
| `delete` | `webhook` | Confirms deletion of an existing webhook. |

The union intentionally distinguishes `secret` and `regenerate` from `issued`. The first two identify an action against a webhook, while `issued` contains the result that must be displayed after a secret is issued.

## Architecture

The module separates stable domain data from transient dialog selection:

```mermaid
flowchart LR
    RowData["WebhookRow Data"] --> ExistingDialog["Existing Webhook Dialogs"]
    DeliveryData["DeliveryFacts Data"] --> EditDialog["Edit Dialog"]
    DeliveryData --> TestDialog["Test Dialog"]
    SecretResult["IssuedSecret Result"] --> IssuedDialog["Issued Secret Dialog"]
    AddSelection["Add Selection"] --> DialogUnion["WebhookDialog Union"]
    ExistingDialog --> DialogUnion
    IssuedDialog --> DialogUnion
    DialogUnion --> PageState["Page-Local Open Dialog State"]
    PageState --> RenderedView["Rendered Dialog"]
```

### Stable Data

`WebhookRow` supplies the identity and operational state of an existing webhook. The imported contract includes:

- `id`, `url`, and `name` for identity and presentation
- `eventTypes` for the events configured on the webhook
- `state` for its current status
- `gone` for an endpoint that returned HTTP 410
- `disabledAt` and `failingSince` for lifecycle and failure timing
- `lastDelivery` for the most recent delivery result
- `previousSecretExpiresAt` for the overlap period after secret regeneration

Webhook Dialog does not duplicate or transform these fields. It embeds the whole `WebhookRow` in the variants that operate on an existing webhook.

### Transient State

The source describes the dialog as mounted only while open, with every opening starting fresh. Consequently, `WebhookDialog` should be treated as an ephemeral selection rather than a durable webhook record. In particular, an `issued` state is a display result, not a replacement for the webhook row or a persistent secret store.

## Dialog State Model

The discriminant gives the page a finite state model. A closed state is represented by the absence of a `WebhookDialog` value in the owning page state; the supplied type describes only open states.

```mermaid
stateDiagram-v2
    [*] --> Add
    [*] --> Edit
    [*] --> Test
    [*] --> Secret
    [*] --> Regenerate
    [*] --> Disable
    [*] --> Delete
    Add --> [*]
    Edit --> [*]
    Test --> [*]
    Secret --> [*]
    Regenerate --> Issued
    Issued --> [*]
    Disable --> [*]
    Delete --> [*]
```

The diagram shows the type-level possibilities, not an implementation of transitions. The supplied module defines the states and their payloads but does not define event handlers, mutation calls, or success and error policies.

## Data Flow

The principal data flows are:

1. The Webhooks page selects a dialog kind.
2. Existing webhook operations receive a `WebhookRow`.
3. Edit and test operations additionally receive `DeliveryFacts`.
4. A secret result is wrapped in `IssuedSecret` and selected as `issued`.
5. The mounted dialog reads the narrowed variant and renders its payload.
6. Closing the dialog removes the page-local selection, including any issued secret held by that state.

```mermaid
flowchart TD
    SelectAction["User Selects Webhook Action"] --> ChooseKind["Create Discriminated Dialog Value"]
    ChooseKind --> ExistingPayload{{"Existing Webhook?"}}
    ExistingPayload -->|"No"| AddState["kind: add"]
    ExistingPayload -->|"Yes"| RowPayload["Attach WebhookRow"]
    RowPayload --> DeliveryPayload{{"Needs Delivery Settings?"}}
    DeliveryPayload -->|"Yes"| EditOrTest["Attach DeliveryFacts"]
    DeliveryPayload -->|"No"| SecretOrLifecycle["Secret, Regenerate, Disable, or Delete"]
    AddState --> Render["Render Mounted Dialog"]
    EditOrTest --> Render
    SecretOrLifecycle --> Render
    Render --> SecretOperation{{"Secret Issued?"}}
    SecretOperation -->|"Yes"| IssuedState["kind: issued with IssuedSecret"]
    SecretOperation -->|"No"| Close["Close Dialog"]
    IssuedState --> RenderIssued["Render Issued Secret"]
    RenderIssued --> Close
```

## Component Interaction

The contracts support a predictable interaction between page state and dialog content:

```mermaid
sequenceDiagram
    participant User
    participant Page as Webhooks Page
    participant State as Dialog State
    participant Dialog as Dialog View

    User->>Page: Selects an action
    Page->>State: Stores one WebhookDialog value
    State->>Dialog: Provides narrowed dialog data
    Dialog-->>User: Displays the selected dialog
    User->>Dialog: Confirms or cancels
    Dialog->>Page: Reports the outcome
    Page->>State: Replaces or clears the dialog value
```

This sequence is intentionally implementation-neutral. `webhook-dialog.ts` does not expose a state setter, callback type, API client, or mutation. Those responsibilities remain with the page and dialog views.

## Secret Lifecycle

Signing secrets need special handling because they are sensitive and are only newly available immediately after issuance. The two relevant union states are:

- `regenerate`, which identifies the webhook whose secret should be regenerated
- `issued`, which carries the resulting `IssuedSecret` for display

The `IssuedSecret.note` field can explain what happened to the previous secret. This supports the overlap behavior documented by `WebhookRow.previousSecretExpiresAt`: after regeneration, the previous secret may remain valid until its expiry. The dialog contract carries the explanatory note but does not calculate expiry or enforce secret validity.

```mermaid
flowchart LR
    RegenerateAction["Regenerate Action"] --> RegenerateState["regenerate with WebhookRow"]
    RegenerateState --> IssueSecret["Secret-Issuing Operation"]
    IssueSecret --> IssuedResult["IssuedSecret in Page State"]
    IssuedResult --> ShowSecret["Issued Secret Dialog"]
    ShowSecret --> RemoveSecret["Clear Page-Local Secret State"]
```

### Security Considerations

- Do not move `IssuedSecret` into a persistent store based on this contract.
- Do not treat `secret` as a value suitable for logs, analytics, URLs, or durable browser storage.
- Keep the secret visible only for the duration required by the issued-secret dialog.
- Use `SECRET_USE_NOTE` when the UI needs to explain that the secret verifies that a request came from OpenFrame.
- Use `note` for user-facing context about a prior secret rather than exposing internal mutation details.

These are lifecycle expectations derived from the source comments and type shape. The module itself does not provide redaction, clipboard handling, or automatic clearing.

## Usage Pattern

A consumer should narrow the union by `kind` and use only the payload guaranteed for that variant. The following example is illustrative and does not introduce a new API:

```typescript
function getDialogTitle(dialog: WebhookDialog): string {
  switch (dialog.kind) {
    case 'add':
      return 'Add webhook';
    case 'edit':
      return `Edit ${dialog.webhook.name}`;
    case 'test':
      return `Test ${dialog.webhook.name}`;
    case 'secret':
      return `Secret for ${dialog.webhook.name}`;
    case 'regenerate':
      return `Regenerate secret for ${dialog.webhook.name}`;
    case 'issued':
      return dialog.issued.title;
    case 'disable':
      return `Disable ${dialog.webhook.name}`;
    case 'delete':
      return `Delete ${dialog.webhook.name}`;
  }
}
```

The exhaustive switch makes adding a new dialog kind a deliberate change: consumers that handle all variants must decide how the new state should be rendered.

## Responsibilities and Non-Responsibilities

### Responsibilities

- Define the shape of effective delivery facts.
- Define the shape and lifecycle intent of an issued signing secret.
- Provide shared secret-use copy.
- Enumerate all supported open-dialog states.
- Associate each state with the minimum domain payload described by the current source.

### Non-Responsibilities

- Rendering modal or form controls.
- Fetching or mutating webhook data.
- Validating URLs, event types, or delivery settings.
- Selecting defaults for optional delivery settings.
- Persisting webhook rows or signing secrets.
- Deciding how errors, loading states, or notifications are displayed.
- Implementing dialog transitions or page state storage.

## Maintenance Guidance

When extending the module:

1. Prefer a new discriminated-union member when a new dialog has a distinct lifecycle or payload.
2. Reuse `WebhookRow` instead of copying webhook fields into the union.
3. Keep effective workspace delivery values in `DeliveryFacts` rather than recomputing them in a dialog.
4. Keep issued secrets page-local and short-lived.
5. Update every union consumer so its narrowing remains exhaustive.
6. Preserve the distinction between an action state, such as `regenerate`, and its result state, `issued`.

## Source Reference

- [Webhook Dialog source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-dialog.ts)
- [Webhook Row source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-row.ts)
