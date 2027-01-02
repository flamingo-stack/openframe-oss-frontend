# Webhook Status

The Webhook Status module provides the presentation rules and diagnostic notices used by the webhook settings experience. It translates a webhook's operational state into a tagged status label and, when delivery is impaired, produces a contextual notice explaining why deliveries are not behaving normally.

The module is intentionally presentation-focused. It does not send requests, retry deliveries, enable or disable webhooks, or persist configuration. Instead, it consumes a `WebhookRow`, workspace-level automatic-disable configuration, and shared formatting helpers to produce stable UI data.

## Responsibilities

The Webhook Status module has two public responsibilities:

- `WEBHOOK_STATUS` maps every `WebhookState` to a display label and a compatible UI tag variant.
- `webhookNotice` creates an optional warning, error, or neutral notice for the webhook edit form.

An active webhook has no notice. All other states produce a notice that describes the current delivery condition.

## Module Architecture

```mermaid
flowchart TD
    WebhookRow["Webhook Row"] --> StatusMap["WEBHOOK_STATUS"]
    WebhookRow --> NoticeBuilder["webhookNotice"]
    AutoDisable["Auto Disable Limit"] --> NoticeBuilder
    DateFormatter["Date Formatter"] --> NoticeBuilder
    SecondsFormatter["Seconds Formatter"] --> NoticeBuilder
    StatusMap --> StatusTag["Status Tag"]
    NoticeBuilder --> NoticePanel["Edit Form Notice"]
```

The module sits between webhook data and the settings UI. `WebhookRow` supplies the state and delivery-history fields, while the date and duration formatters turn raw values into human-readable text. The resulting objects can be passed to a tag component or notice component without requiring either component to understand webhook state semantics.

## Public Data Contracts

### Webhook Status Presentation

`WebhookStatusPresentation` contains the two values needed to render a status tag:

| Field | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Uppercase text shown to the user. |
| `variant` | `ComponentProps<typeof Tag>['variant']` | A non-null UI tag variant accepted by the shared `Tag` component. |

The type derives its variant from the shared UI component rather than duplicating the component's allowed values. This keeps the status map aligned with the UI library's contract.

### Webhook Notice

`WebhookNotice` describes a delivery-related message:

| Field | Values | Purpose |
| --- | --- | --- |
| `variant` | `warning`, `error`, `neutral` | Visual severity of the notice. |
| `title` | `string` | Short state or timing summary. |
| `description` | `string` | Explanation and, where applicable, recovery guidance. |

The return type of `webhookNotice` is `WebhookNotice | null`. `null` means that the webhook is healthy and does not need an edit-form notice.

## Status Mapping

`WEBHOOK_STATUS` is a complete `Record<WebhookState, WebhookStatusPresentation>`. TypeScript therefore requires a presentation entry whenever a new webhook state is added.

| Webhook state | Label | Tag variant | Notice |
| --- | --- | --- | --- |
| `active` | `ACTIVE` | `success` | None. |
| `failing` | `FAILING` | `warning` | Warning explaining when failures began and that delivery retries are occurring. |
| `turnedOff` | `TURNED OFF` | `error` | Error explaining whether the webhook was disabled because of `410 Gone` or repeated failures. |
| `inactive` | `INACTIVE` | `grey` | Neutral notice explaining that events are not delivered while disabled. |

The tag mapping and notice mapping serve different purposes. The tag is always available for list or summary views, whereas the notice is intended to provide actionable context in the edit form.

## Notice Generation

```mermaid
flowchart TD
    Start["Receive Webhook Row"] --> Limit["Format Auto Disable Limit"]
    Limit --> State{{"Webhook State?"}}
    State -->|"active"| NoNotice["Return null"]
    State -->|"failing"| FailureNotice["Build Warning Notice"]
    State -->|"turnedOff"| OffReason{{"Address Returned 410?"}}
    State -->|"inactive"| InactiveNotice["Build Neutral Notice"]
    OffReason -->|"yes"| GoneNotice["Build Gone Notice"]
    OffReason -->|"no"| RetryNotice["Build Repeated Failure Notice"]
    FailureNotice --> Result["Return Webhook Notice"]
    GoneNotice --> Result
    RetryNotice --> Result
    InactiveNotice --> Result
```

Before selecting a message, the function normalizes the workspace limit:

- An undefined `autoDisableAfterSeconds` becomes `null`, so no automatic-disable duration is mentioned.
- A defined value is passed to `formatSeconds`, which formats the duration using the shared time-span rules.
- A non-null `disabledAt` date is formatted and appended to `turnedOff` and `inactive` titles.

The function then switches on `webhook.state`. The `active` branch and the default branch return `null`; the explicit state branches return a complete notice object.

## State-Specific Behavior

### Active

An active webhook returns `null`. The webhook is considered healthy for the purpose of the edit-form diagnostic message, even though its row may still contain historical delivery information.

### Failing

A failing webhook returns a warning with:

- A title in the form `Failing since <date>`.
- A description stating that deliveries are retried.
- An additional sentence stating that the webhook will be turned off after the formatted limit, when the workspace limit has been loaded.

The module uses `failingSince` as the source of the failure start time. The data contract should provide that date for a webhook in the failing state.

### Turned Off

A turned-off webhook returns an error. Its title is `Turned off` and includes the formatted `disabledAt` date when available.

The `gone` flag determines the recovery guidance:

- When `gone` is true, the description explains that the address returned `410 Gone`, that OpenFrame stopped sending to it, and that enabling the webhook will try delivery again.
- Otherwise, the description explains that deliveries kept failing, includes the formatted failure limit when available, and asks the user to fix the address before enabling the webhook.

The `gone` branch takes precedence over the repeated-failure explanation. This preserves the more specific server response as the user-facing reason.

### Inactive

An inactive webhook returns a neutral notice. Its title is `Disabled` and includes `disabledAt` when available. The description states that the webhook receives no events until it is enabled.

Unlike `turnedOff`, this state does not claim a failure or a permanent address problem. It describes an intentional or ordinary disabled state without suggesting an error.

## Data Flow

```mermaid
sequenceDiagram
    participant Row as Webhook Row
    participant Status as Webhook Status
    participant Format as Formatting Helpers
    participant Form as Edit Form
    Row->>Status: Provide state and delivery metadata
    Status->>Format: Format disabledAt or failingSince
    Status->>Format: Format auto-disable seconds when defined
    Format-->>Status: Human-readable date and duration
    Status-->>Form: Status presentation and optional notice
    Form-->>Status: Render tag and diagnostic message
```

The status map does not require runtime data. The notice builder does, because its message includes dates, the automatic-disable threshold, and the `gone` reason.

## Formatting Dependencies

The module delegates display formatting rather than embedding formatting rules:

- `formatDateTime` formats `disabledAt` and `failingSince` for titles.
- `formatSeconds` formats the workspace's automatic-disable threshold. That helper delegates to a time-span formatter with a maximum of two units and a largest unit of days.
- The shared `Tag` component defines the accepted tag variant type used by the status map.
- `WebhookRow` defines the state union and the metadata consumed by the notice builder.

This separation keeps the module focused on wording and state interpretation. Date and duration formatting can evolve independently without changing the state decision logic.

## Operational State Model

```mermaid
stateDiagram-v2
    [*] --> active
    [*] --> inactive
    active --> failing: Delivery errors
    failing --> active: Delivery succeeds
    failing --> turnedOff: Failure limit reached
    inactive --> active: User enables webhook
    turnedOff --> active: User fixes or confirms address
    turnedOff --> inactive: User disables webhook
```

The state model shown here describes the presentation assumptions visible to this module. Delivery execution and state transitions are owned elsewhere. In particular, `webhookNotice` does not perform any transition; it only renders the current state supplied by the row.

## Edge Cases and Invariants

- The automatic-disable limit is optional during initial loading. Until it is available, notices omit duration-specific wording instead of displaying an incomplete or fabricated limit.
- `disabledAt` is optional. Turned-off and inactive titles remain valid when no disable timestamp is available.
- `gone` is only meaningful in the turned-off branch. It does not affect active, failing, or inactive messages.
- The `active` and default branches return `null`. The default protects the presentation helper from producing a notice for an unrecognized runtime value, while the `Record<WebhookState, ...>` map still provides compile-time coverage for known states.
- `WEBHOOK_STATUS` labels are uppercase and intentionally differ from the lower-camel-case state values used in the data model.
- The notice variant is narrower than the full `Tag` variant type because notices support only warning, error, and neutral messaging.

## Usage Pattern

A settings view can use the module in two independent steps:

```typescript
const status = WEBHOOK_STATUS[webhook.state];
const notice = webhookNotice(webhook, autoDisableAfterSeconds);
```

The view can render `status.label` and `status.variant` in every webhook row. It should render a notice only when `notice` is not `null`, using the notice's `variant`, `title`, and `description`.

The module does not prescribe how a user enables a webhook after reading the notice. The surrounding settings form owns that action and should use the notice as explanatory context rather than as a command result.

## Maintenance Guidance

When adding or changing webhook states:

1. Extend `WebhookState` in the webhook-row contract.
2. Add a corresponding entry to `WEBHOOK_STATUS`.
3. Decide whether the new state requires a notice and add an explicit branch to `webhookNotice` if it does.
4. Add or update tests for the status mapping, notice variant, title, optional date, optional limit, and any reason-specific description.
5. Verify that new wording continues to distinguish address failures, repeated delivery failures, and ordinary inactivity.

When changing shared date or duration formatting, review the resulting notice text for all states that include a date or automatic-disable threshold.

## Source

- [Webhook Status source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-status.ts)
