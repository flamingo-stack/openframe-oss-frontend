# Settings Webhooks Utils

The Settings Webhooks Utils module is the presentation and normalization layer for webhook management in the OpenFrame settings experience. It turns Relay-backed webhook endpoints into stable row data, organizes event subscriptions, describes page-local dialog state, and translates operational status into user-facing labels and notices.

The module is implemented under `apps/web/src/app/(app)/settings/webhooks/utils/`. It is composed of four focused utility files:

- [Webhook Row](webhook-row.md) normalizes GraphQL endpoint data into `WebhookRow` values.
- [Webhook Event Types](webhook-event-types.md) groups event catalogue entries and summarizes selected events.
- [Webhook Dialog](webhook-dialog.md) defines the payloads for the one active dialog and the short-lived issued-secret result.
- [Webhook Status](webhook-status.md) maps operational state to tag presentation and diagnostic notices.

## Purpose And Scope

Settings Webhooks Utils keeps webhook-specific interpretation out of page components and form controls. Its responsibilities are deliberately split:

1. **Data normalization**: convert Relay fragment data, generated enums, and serialized instants into a UI-oriented `WebhookRow`.
2. **Event presentation**: preserve event selection identity while producing ordered groups and compact summaries.
3. **Dialog state contracts**: make add, edit, test, secret, regeneration, disable, delete, and issued-secret flows explicit through a discriminated union.
4. **Operational feedback**: turn active, failing, turned-off, and inactive states into status tags and contextual notices.

The module does not fetch endpoints, execute mutations, send webhook deliveries, persist secrets, or render dialogs. Those responsibilities belong to the surrounding settings page, Relay operations, and UI components.

## Architecture Overview

```mermaid
flowchart LR
    RelayStore["Relay Store"] --> RowNormalizer["Webhook Row Normalizer"]
    SchemaEnums["Generated Schema Enums"] --> RowNormalizer
    ScalarParser["GraphQL Scalar Parser"] --> RowNormalizer
    RowNormalizer --> RowModel["WebhookRow"]
    RowModel --> EventSummary["Event Summary"]
    RowModel --> DialogState["Webhook Dialog State"]
    RowModel --> StatusPresentation["Status Presentation"]
    EventCatalogue["Event Catalogue"] --> EventGrouping["Event Grouping"]
    SelectedEvents["Selected Events"] --> EventGrouping
    EventGrouping --> FormOptions["Grouped Form Options"]
    StatusPresentation --> SettingsUI["Webhook Settings UI"]
    DialogState --> SettingsUI
    FormOptions --> SettingsUI
```

The normalized row is the central domain value. It is consumed by event summaries, dialogs, and status presentation, while event grouping also accepts the server-provided catalogue and the current selection.

## Component Relationships

```mermaid
flowchart TD
    RowModule["Webhook Row"] --> RowContract["WebhookRow Contract"]
    RowContract --> DialogModule["Webhook Dialog"]
    RowContract --> StatusModule["Webhook Status"]
    RowContract --> EventModule["Webhook Event Types"]
    EventModule --> EventContracts["EventTypeGroup and EventTypeOption"]
    DialogModule --> DialogContracts["DeliveryFacts and IssuedSecret"]
    StatusModule --> StatusContracts["WebhookStatusPresentation and WebhookNotice"]
    RowContract --> SettingsPage["Settings Webhooks Page"]
    DialogContracts --> SettingsPage
    EventContracts --> SettingsPage
    StatusContracts --> SettingsPage
```

### Webhook Row

[Webhook Row](webhook-row.md) is the boundary between backend-shaped data and frontend-shaped data. Its inline Relay fragment selects endpoint identity, event subscriptions, status fields, delivery timestamps, and secret-rotation metadata. `toWebhookRow` then derives:

- A display name from the trimmed description or URL host.
- One of four stable states: `active`, `failing`, `turnedOff`, or `inactive`.
- A `gone` flag for HTTP 410 disablement.
- JavaScript `Date` values for optional instants.
- The latest delivery result from the most recent success or failure timestamp.

The module also exports `ALL_EVENT_TYPES`, the `*` sentinel representing every current and future event type.

### Webhook Event Types

[Webhook Event Types](webhook-event-types.md) provides pure transformations for event selection. `eventGroupLabel` derives a group from the prefix before the first dot, replacing underscores and hyphens with spaces. `groupEventTypes` preserves catalogue order and appends selected names that are missing from the current catalogue, preventing a form from silently dropping an older or newer selection. `eventTypesSummary` produces either `All events` or a pluralized count with distinct group labels.

### Webhook Dialog

[Webhook Dialog](webhook-dialog.md) defines the page-local `WebhookDialog` discriminated union. Existing-webhook variants carry a `WebhookRow`, edit and test variants additionally carry effective `DeliveryFacts`, and the `issued` variant carries an `IssuedSecret`.

The issued secret is intentionally transient: it belongs in page state only and must not be moved into a durable store. The union represents open dialog states; closing a dialog is represented by clearing the owning page's selection rather than by a member in the union.

### Webhook Status

[Webhook Status](webhook-status.md) maps each `WebhookState` to a tag label and shared UI variant through `WEBHOOK_STATUS`. Its `webhookNotice` helper produces:

- No notice for an active endpoint.
- A warning for an endpoint currently failing and being retried.
- An error for an endpoint turned off after repeated failures or a `410 Gone` response.
- A neutral notice for an intentionally inactive endpoint.

Dates and automatic-disable durations are formatted by shared helpers rather than reimplemented here.

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Backend as Webhook Backend
    participant Relay as Relay Store
    participant Row as Webhook Row Utility
    participant Types as Event Type Utility
    participant Page as Settings Webhooks Page
    participant Dialog as Dialog State
    participant Status as Status Utility

    Backend-->>Relay: Endpoint fields and event types
    Relay-->>Row: Inline fragment reference
    Row->>Row: Normalize endpoint and timestamps
    Row-->>Page: WebhookRow
    Page->>Types: groupEventTypes(catalogue, chosen)
    Types-->>Page: Ordered event groups
    Page->>Types: eventTypesSummary(eventTypes)
    Types-->>Page: Count and group summary
    Page->>Dialog: Select one WebhookDialog variant
    Page->>Status: webhookNotice(webhook, limit)
    Status-->>Page: Tag mapping and optional notice
    Page-->>Dialog: Render selected dialog with normalized data
```

This flow is data preparation, not delivery execution. The utilities do not call an endpoint or change the webhook's backend state.

## Operational State Model

```mermaid
stateDiagram-v2
    [*] --> active
    active --> failing: Delivery failures begin
    failing --> active: Delivery succeeds
    failing --> turnedOff: Failure limit reached
    active --> inactive: User disables endpoint
    failing --> inactive: User disables endpoint
    turnedOff --> active: Endpoint is enabled again
    inactive --> active: Endpoint is enabled again
```

`Webhook Row` derives the current state from endpoint status, disable reason, and `failingSince`. `Webhook Status` only presents that state; it does not perform transitions. A disabled endpoint with an automatic failure or gone reason is classified as `turnedOff`, while other disabled endpoints are `inactive`.

## Event Selection Behavior

Event selection has two distinct representations:

- **Form representation**: `groupEventTypes` returns `EventTypeGroup[]`, with options ordered according to the catalogue and unknown selected names retained as name-only options.
- **List representation**: `eventTypesSummary` returns concise text. The wildcard `*` takes precedence and yields `All events`; otherwise the result includes a pluralized event count and distinct group labels.

```mermaid
flowchart TD
    Input["Catalogue And Chosen Events"] --> Known["Identify Known Names"]
    Known --> Missing["Find Missing Chosen Names"]
    Missing --> Preserve["Preserve Unknown Names"]
    Preserve --> Group["Build Ordered Event Groups"]
    Chosen["Selected Event Names"] --> SummaryCheck{{"Includes All Events Sentinel?"}}
    SummaryCheck -->|"Yes"| AllEvents["All events"]
    SummaryCheck -->|"No"| Count["Pluralized Count And Distinct Groups"]
```

The preservation rule is important for compatibility: a catalogue that is temporarily incomplete must not cause a saved webhook to lose a selected event that the server still understands.

## Secret Lifecycle

Signing-secret data is handled separately from ordinary row data:

1. A user chooses regeneration for an existing `WebhookRow`.
2. The page opens the `regenerate` dialog state.
3. The mutation returns a newly issued secret.
4. The page replaces the dialog state with `issued` and an `IssuedSecret` payload.
5. The secret is displayed briefly and then removed with the page-local dialog state.

`WebhookRow.previousSecretExpiresAt` preserves the previous-secret overlap deadline for ordinary row and dialog presentation. `IssuedSecret.note` can explain that transition to the user. Neither utility calculates secret validity or stores secrets persistently.

## Dependency Boundaries

The module relies on a small set of surrounding contracts:

| Dependency | Used By | Role |
| --- | --- | --- |
| React Relay `graphql` and `readInlineData` | Webhook Row | Declares and reads the inline endpoint fragment. |
| Generated webhook schema enums | Webhook Row | Interprets disabled status and disable reasons. |
| GraphQL scalar parsing | Webhook Row | Converts serialized instants to `Date` values. |
| `pluralize` | Webhook Event Types | Formats singular and plural event counts. |
| Shared date and duration formatters | Webhook Status | Produces readable failure, disablement, and timeout text. |
| Shared `Tag` component types | Webhook Status | Keeps status variants aligned with the UI component contract. |

These utilities consume those dependencies but do not own their behavior. Changes to enum values, scalar parsing, or formatter output should be reviewed against webhook row and status expectations.

## Invariants And Edge Cases

- `WebhookRow` always contains every property in its contract.
- Missing or malformed URLs cannot prevent row conversion; the original URL is used as a fallback name.
- Whitespace-only descriptions do not become display names.
- Disabled endpoints are never classified as `active` or `failing`.
- A `GONE` disable reason sets `gone` to `true` and produces turned-off guidance.
- Equal success and failure timestamps resolve to a successful latest delivery.
- Optional timestamp fields are represented as `Date` values or `null` after normalization.
- Unknown selected event names remain visible in grouped form options.
- `ALL_EVENT_TYPES` is a sentinel, not a synthetic event option.
- `WEBHOOK_STATUS` covers every known `WebhookState` at compile time.
- An undefined automatic-disable limit is omitted from notice wording rather than displayed as a fabricated value.
- Issued secrets remain page-local and short-lived.

## Maintenance Guidance

When changing this module:

1. Add fields required by both lists and dialogs to the Relay fragment and the `WebhookRow` normalization together.
2. Keep backend enum interpretation centralized in the row normalization layer.
3. Update all `WebhookDialog` consumers when adding a new dialog kind, and keep switch statements exhaustive.
4. Treat event names as stable selection identities and preserve unknown selected values unless an explicit migration policy exists.
5. Add a `WEBHOOK_STATUS` entry whenever `WebhookState` gains a new member.
6. Test state-specific notice wording with and without optional dates and automatic-disable limits.
7. Never move issued secret material into persistent state, URLs, analytics, or logs.
8. Keep utility functions pure and leave network behavior, mutations, rendering, and persistence to their owning layers.

## Testing Focus

The highest-value tests are deterministic input-to-output tests:

- Relay endpoint normalization, including name fallback and timestamp conversion.
- Each webhook state and disable reason combination.
- Latest delivery selection for success-only, failure-only, equal, and absent timestamps.
- Wildcard event summaries and preservation of unknown selected events.
- Event grouping order and label normalization.
- Every dialog union variant and its required payload.
- Status tag mapping and notice variants, titles, and optional duration text.
- Secret-state handling that confirms issued data is page-local by design.

## Source Files

- [Webhook Dialog source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-dialog.ts)
- [Webhook Event Types source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-event-types.ts)
- [Webhook Row source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-row.ts)
- [Webhook Status source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/webhooks/utils/webhook-status.ts)
