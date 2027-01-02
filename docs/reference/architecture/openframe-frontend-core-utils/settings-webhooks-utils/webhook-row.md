# Webhook Row

The Webhook Row module converts a Relay-backed webhook endpoint into the stable, display-oriented model used by webhook lists and dialogs. It keeps GraphQL field access in one inline fragment, normalizes timestamps, derives a human-readable name from the endpoint description or URL, and translates backend status fields into a small set of UI states.

The module is located at [`webhook-row.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/webhooks/utils/webhook-row.ts).

## Purpose

Webhook Row provides the boundary between the GraphQL representation of a `WebhookEndpoint` and the application representation consumed by settings UI code. Its main responsibilities are:

- Define the fields required by the webhook list and related dialogs.
- Read Relay inline-fragment data safely with `readInlineData`.
- Convert serialized GraphQL instants into JavaScript `Date` values.
- Derive a display name from `description` or the URL host.
- Map backend status and disable reasons to `active`, `failing`, `turnedOff`, or `inactive`.
- Combine the latest success and failure timestamps into one delivery summary.
- Preserve the expiration time for the previous signing secret after secret regeneration.

It does not fetch data, perform mutations, send deliveries, or decide how a row is rendered. Mutations and dialogs can select the same fragment so Relay updates the row whenever the endpoint changes.

## Module Boundary

The module exposes a compact public surface:

| Export | Role |
| --- | --- |
| `ALL_EVENT_TYPES` | The wildcard event type, represented by `*`. |
| `WebhookState` | The four-state UI vocabulary for endpoint health and enablement. |
| `WebhookRow` | The normalized row contract. |
| `webhookRowFragment` | The Relay inline fragment containing all fields needed by the row and dialogs. |
| `webhookHost` | Extracts a host from a URL, with a safe fallback for invalid addresses. |
| `toWebhookRow` | Converts a Relay fragment reference into a `WebhookRow`. |

The internal helpers `instant`, `stateOf`, and `lastDeliveryOf` keep conversion rules local to the module and are not part of the public API.

## Architecture Overview

Webhook Row is a pure normalization layer. The endpoint data comes from Relay, enum values come from the generated schema, and timestamp parsing comes from the GraphQL scalar utilities. The resulting row can be consumed by any presentation component without requiring those infrastructure details.

```mermaid
flowchart LR
    RelayStore["Relay Store"] --> Fragment["webhookRowFragment"]
    Fragment --> InlineData["readInlineData"]
    InlineData --> Normalizer["toWebhookRow"]
    SchemaEnums["Generated Schema Enums"] --> Normalizer
    ScalarParser["GraphQL Scalar Parser"] --> Normalizer
    Normalizer --> Row["WebhookRow"]
    Row --> List["Webhook List or Dialog"]
```

## Input Contract

The `webhookRow_endpoint` fragment selects these endpoint fields:

| GraphQL field | Normalized output or use |
| --- | --- |
| `id` | `WebhookRow.id` |
| `url` | `WebhookRow.url`; also used for fallback naming |
| `description` | Trimmed display name when present |
| `eventTypes` | `WebhookRow.eventTypes` |
| `status` | Combined with `disabledReason` and `failingSince` to derive `state` |
| `disabledReason` | Determines whether a disabled endpoint was turned off because it failed or went gone |
| `disabledAt` | `WebhookRow.disabledAt` |
| `failingSince` | `WebhookRow.failingSince` and the failing-state decision |
| `lastSuccessAt` | Compared with `lastFailureAt` for `lastDelivery` |
| `lastFailureAt` | Compared with `lastSuccessAt` for `lastDelivery` |
| `previousSecretExpiresAt` | `WebhookRow.previousSecretExpiresAt` |

The fragment is marked `@inline`, so `toWebhookRow` receives a Relay fragment reference rather than an independently fetched query result. The comment in the source establishes an important consistency rule: list and dialog consumers read the same fragment, and mutations return the selected fields so a row follows endpoint changes.

## Normalized Row Model

`WebhookRow` intentionally exposes presentation-ready values:

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable endpoint identifier. |
| `url` | `string` | Configured webhook address. |
| `name` | `string` | Trimmed description, or the URL host when no usable description exists. |
| `eventTypes` | `readonly string[]` | Event types delivered to the endpoint. `*` is the wildcard value represented by `ALL_EVENT_TYPES`. |
| `state` | `WebhookState` | Derived health and enablement state. |
| `gone` | `boolean` | Whether the endpoint was disabled because its address returned HTTP 410. |
| `disabledAt` | `Date \| null` | Time at which the endpoint was disabled. |
| `failingSince` | `Date \| null` | Time at which endpoint failures began, when known. |
| `lastDelivery` | `{ at: Date; delivered: boolean } \| null` | Most recent success or failure, or `null` when neither exists. |
| `previousSecretExpiresAt` | `Date \| null` | End of the overlap period during which the previous signing secret remains valid. |

The model avoids exposing raw GraphQL status strings or serialized timestamps to UI code.

## Transformation Pipeline

`toWebhookRow` performs the following steps:

1. Reads the inline fragment with `readInlineData`.
2. Uses the endpoint identifier, URL, and event types directly.
3. Trims `description`; if the result is empty or absent, calls `webhookHost(url)`.
4. Derives `state` from status, disable reason, and the presence of `failingSince`.
5. Sets `gone` only when the disable reason is `WebhookDisableReason.GONE`.
6. Converts nullable timestamp fields with `parseInstant`.
7. Chooses the newest success or failure timestamp for `lastDelivery`.
8. Returns a complete `WebhookRow` with explicit `null` values where the source has no timestamp.

```mermaid
flowchart TD
    Start["Endpoint Fragment Reference"] --> Read["Read Inline Relay Data"]
    Read --> Name["Trim Description or Derive URL Host"]
    Read --> State["Derive Webhook State"]
    Read --> Delivery["Compare Success and Failure Times"]
    Read --> Dates["Parse Nullable Instants"]
    Name --> Result["Assemble Webhook Row"]
    State --> Result
    Delivery --> Result
    Dates --> Result
    Result --> Consumer["List and Dialog Consumers"]
```

## Display Name Resolution

`webhookHost` uses the platform `URL` parser and returns its `host` value. If parsing succeeds but the URL has no host, or if parsing throws, it returns the original URL text. This makes the fallback total: malformed or nonstandard values remain visible instead of causing row conversion to fail.

The name selection rule is:

```typescript
const name = endpoint.description?.trim() || webhookHost(endpoint.url)
```

Consequences:

- A description containing surrounding whitespace is displayed without that whitespace.
- An empty or whitespace-only description falls back to the host.
- A valid URL normally produces a host such as `hooks.example.test`.
- An invalid URL is displayed as supplied by the endpoint.

## State Derivation

The module has four states:

| State | Condition | Interpretation |
| --- | --- | --- |
| `active` | Status is not disabled and `failingSince` is absent | Deliveries are operating normally. |
| `failing` | Status is not disabled and `failingSince` is present | Deliveries are failing and are being retried. |
| `turnedOff` | Status is disabled and the reason is `FAILING` or `GONE` | OpenFrame disabled the endpoint after prolonged failure or an HTTP 410 response. |
| `inactive` | Status is disabled for any other reason | A person or another non-failure disable path disabled the endpoint. |

The disabled check takes precedence over the failure timestamp. Therefore, a disabled endpoint with a historical `failingSince` value is still `turnedOff` when its disable reason is `FAILING` or `GONE`, rather than being reported as merely `failing`.

```mermaid
flowchart TD
    Status["Endpoint Status"] --> Disabled{{"Status Is Disabled?"}}
    Disabled -->|"No"| Failing{{"Has Failing Since?"}}
    Failing -->|"Yes"| FailingState["failing"]
    Failing -->|"No"| ActiveState["active"]
    Disabled -->|"Yes"| Reason{{"Reason Is Failing or Gone?"}}
    Reason -->|"Yes"| TurnedOffState["turnedOff"]
    Reason -->|"No"| InactiveState["inactive"]
```

## Delivery Recency

The endpoint stores separate timestamps for the latest successful and failed deliveries. `lastDeliveryOf` reduces those values to one record:

- If a success exists and is newer than or equal to the failure, it returns `{ at: success, delivered: true }`.
- If a failure exists and is newer than the success, it returns `{ at: failure, delivered: false }`.
- If only one timestamp exists, that timestamp determines the result.
- If neither exists, it returns `null`.

The equality rule deliberately favors success. When both timestamps represent the same instant, the row reports the delivery as delivered.

```mermaid
flowchart TD
    DeliveryTimes["Success and Failure Timestamps"] --> SuccessExists{{"Success Exists and Is Newer or Equal?"}}
    SuccessExists -->|"Yes"| Delivered["Latest Delivery Delivered"]
    SuccessExists -->|"No"| FailureExists{{"Failure Exists?"}}
    FailureExists -->|"Yes"| Failed["Latest Delivery Failed"]
    FailureExists -->|"No"| NoDelivery["No Delivery Yet"]
```

## Timestamp and Secret-Rotation Semantics

All optional timestamp fields pass through the same `instant` helper. Falsy values become `null`; otherwise, `parseInstant` converts the serialized value into a `Date`. This applies consistently to:

- `disabledAt`
- `failingSince`
- `lastSuccessAt`
- `lastFailureAt`
- `previousSecretExpiresAt`

`previousSecretExpiresAt` is not a delivery timestamp. It marks the end of a signing-secret transition window: deliveries continue to accept or use the previous secret until that time, according to the surrounding webhook delivery implementation. Webhook Row preserves the value so the UI can communicate that overlap period without reinterpreting it.

## Event Type Wildcard

`ALL_EVENT_TYPES` is the canonical wildcard string, `*`. It represents an endpoint subscribed to every event type, including event types introduced later. Consumers should compare event-type values with this constant rather than duplicating the literal.

## Dependency Relationships

```mermaid
flowchart TD
    WebhookRow["Webhook Row"] --> Relay["React Relay graphql and readInlineData"]
    WebhookRow --> GeneratedTypes["Generated webhookRow_endpoint Type"]
    WebhookRow --> SchemaEnums["Generated Webhook Status Enums"]
    WebhookRow --> ScalarUtils["GraphQL Scalar Parsing"]
    WebhookRow --> URLApi["Platform URL Parser"]
```

### React Relay

`graphql` declares the inline fragment and `readInlineData` materializes the fields from a fragment reference. The generated `webhookRow_endpoint$key` type ensures that `toWebhookRow` accepts the reference shape produced for this fragment.

### Generated Schema Enums

`WebhookEndpointStatus.DISABLED` identifies endpoints disabled at the backend level. `WebhookDisableReason.FAILING` and `WebhookDisableReason.GONE` distinguish OpenFrame-enforced shutdowns from other inactive conditions.

### GraphQL Scalar Parsing

`parseInstant` is the single timestamp conversion mechanism. Centralizing parsing avoids leaking serialized GraphQL scalar values into the row contract.

## Component Interaction

The expected interaction is data-oriented rather than event-oriented:

1. A parent query or mutation selects the inline fragment.
2. Relay supplies a `webhookRow_endpoint$key` reference.
3. A list or dialog calls `toWebhookRow`.
4. The consumer renders the normalized row and uses `state`, `gone`, and `lastDelivery` for presentation.
5. A mutation response updates the same fragment fields in the Relay store.
6. The next conversion reflects the updated endpoint without custom synchronization in this module.

```mermaid
sequenceDiagram
    participant Store as Relay Store
    participant Consumer as Webhook Consumer
    participant Row as Webhook Row
    participant Mutation as Webhook Mutation
    Store->>Consumer: Fragment reference
    Consumer->>Row: toWebhookRow(reference)
    Row->>Store: readInlineData(fragment, reference)
    Store-->>Row: Endpoint fields
    Row-->>Consumer: Normalized WebhookRow
    Consumer->>Mutation: Enable, disable, or rotate secret
    Mutation-->>Store: Updated fragment fields
    Store-->>Consumer: Updated fragment reference data
```

## Behavioral Invariants

The following invariants are useful when changing the module or its consumers:

- `toWebhookRow` always returns all `WebhookRow` properties.
- Optional endpoint timestamps are represented as `Date` values or `null`, never as raw strings.
- A whitespace-only description cannot become the display name.
- URL parsing failure cannot prevent row conversion.
- `gone` is true only for the `GONE` disable reason.
- A disabled endpoint is never classified as `active` or `failing`.
- `lastDelivery.delivered` is true only when the selected timestamp came from `lastSuccessAt`.
- Equal success and failure timestamps resolve to a successful delivery.
- The previous-secret expiry remains separate from delivery recency and endpoint status.

## Edge Cases

| Input condition | Result |
| --- | --- |
| Missing description | URL host is used as `name`. |
| Description is only whitespace | URL host is used as `name`. |
| Invalid URL | Original URL text is used as `name`. |
| Disabled with `FAILING` reason | `state` is `turnedOff`, `gone` is `false`. |
| Disabled with `GONE` reason | `state` is `turnedOff`, `gone` is `true`. |
| Disabled with another reason | `state` is `inactive`. |
| Failure timestamp on an enabled endpoint | `state` is `failing`. |
| Both delivery timestamps absent | `lastDelivery` is `null`. |
| Success and failure at the same instant | Successful delivery wins. |
| Absent optional instant | Corresponding property is `null`. |

## Maintenance Guidance

When extending Webhook Row:

1. Add any new field needed by both lists and dialogs to `webhookRowFragment` first.
2. Update the generated Relay type through the repository's normal generation workflow rather than hand-editing it.
3. Add the normalized property to `WebhookRow` and map it in `toWebhookRow`.
4. Keep backend enum interpretation in `stateOf` or a similarly centralized helper.
5. Preserve explicit `null` semantics for absent timestamps.
6. Keep URL and description handling defensive because the row is a presentation boundary.
7. Confirm that mutations return any newly selected fragment fields so Relay can update existing rows.

## Testing Considerations

Tests for this module should focus on transformation behavior rather than rendering details. Important cases include:

- Description trimming and URL-host fallback.
- Invalid URL fallback.
- Each of the four `WebhookState` outcomes.
- `GONE` detection independently from the derived state.
- Success-only, failure-only, both, neither, and equal delivery timestamps.
- Conversion of every optional instant and preservation of `null`.
- Retention of `*` in `eventTypes` as the wildcard event type.
- Previous-secret expiry remaining independent of `lastDelivery`.

The module itself contains no asynchronous work, side effects, network calls, or mutable state, so deterministic input-to-output tests provide the primary coverage value.
