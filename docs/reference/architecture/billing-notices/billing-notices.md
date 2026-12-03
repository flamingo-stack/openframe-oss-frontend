# Billing Notices

The Billing Notices module provides the web application's typed, presentation-ready view of active billing notifications. It loads notices through a dedicated Relay query, normalizes nullable and forward-compatible enum values, and exposes helpers for finding a notice by type.

The module currently contains one core component: the `BillingNotice` interface and its associated `useBillingNotices` and `findNotice` functions in `apps/web/src/app/components/billing-notices/use-billing-notices.ts`.

## Purpose And Scope

Billing Notices is the in-product counterpart to billing-related email notifications. It is designed to let host surfaces display payment, account-suspension, trial, and automatic top-up messages without coupling those surfaces' primary queries to the billing-notice service.

The module is responsible for:

- Fetching the active `billingNotices` connection through Relay.
- Reading notice data from an inline fragment.
- Removing notices whose type is not known by the current frontend build.
- Applying safe defaults for unknown severity and reason values.
- Preserving nullable dates and amounts for notice-specific presentation logic.
- Providing a lookup helper for the backend's at-most-one-notice-per-type contract.

The module does not render banners, lock screens, modals, or subscription-management controls. Consumers decide how each normalized notice is presented.

## Architecture Overview

The implementation is intentionally small and sits between the GraphQL API and billing-related UI surfaces. Its independent query boundary keeps notice retrieval separate from the queries used by those surfaces.

```mermaid
flowchart LR
    BillingService["Billing Notice Service"] -->|"billingNotices"| RelayQuery["Relay Query"]
    RelayQuery --> InlineFragment["Inline Fragment"]
    InlineFragment --> Normalizer["Notice Normalizer"]
    Normalizer --> NoticeList["BillingNotice list"]
    NoticeList --> BillingSurface["Billing UI Surface"]
    NoticeList --> NoticeLookup["findNotice(type)"]
    NoticeLookup --> BillingSurface
```

### Component Boundary

The core source file contains four related implementation elements:

1. `useBillingNoticesQuery` defines the standalone GraphQL query.
2. `billingNoticeFragment` declares the inline fragment used to read each notice.
3. `BillingNotice` defines the normalized TypeScript shape consumed by UI code.
4. `useBillingNotices` and `findNotice` provide retrieval and selection behavior.

The private `isKnown` and `toBillingNotice` functions form the compatibility boundary between generated GraphQL values and the frontend's known enum values.

## Data Flow

```mermaid
flowchart TD
    Start["Billing surface requests notices"] --> Query["useBillingNotices executes Relay query"]
    Query --> Response["GraphQL returns billingNotices"]
    Response --> Read["readInlineData reads each fragment"]
    Read --> TypeCheck{{"Known notice type?"}}
    TypeCheck -->|"No"| Drop["Drop notice"]
    TypeCheck -->|"Yes"| Normalize["Normalize severity, amount, dates, and reason"]
    Normalize --> SeverityCheck{{"Known severity?"}}
    SeverityCheck -->|"No"| Warning["Use WARNING"]
    SeverityCheck -->|"Yes"| KeepSeverity["Keep returned severity"]
    Warning --> Result["Return normalized notice"]
    KeepSeverity --> Result
    Drop --> Complete["Return filtered notice list"]
    Result --> Complete
```

The returned list is produced by mapping every server item through `toBillingNotice` and filtering out `null` results. This means an unknown notice type is ignored rather than passed to a consumer with an unsafe or incomplete interpretation.

## GraphQL Contract

The query is:

```graphql
query useBillingNoticesQuery {
  billingNotices {
    ...useBillingNotices_notice
  }
}
```

The inline fragment reads the following fields:

| Field | Normalized Type | Meaning |
| --- | --- | --- |
| `type` | `BillingNoticeType` | Identifies the notice category. Unknown values cause the notice to be omitted. |
| `eventKey` | `string` | Identifies the event and is intended to be passed to a dismissal operation by a consumer. |
| `severity` | `BillingNoticeSeverity` | Controls presentation severity. Unknown values become `WARNING`. |
| `amountDue` | `number` or `null` | Amount associated with a payment-overdue notice, in dollars. |
| `suspensionDate` | `Instant` or `null` | Date associated with a payment-overdue notice. |
| `deletionDate` | `Instant` or `null` | Date associated with an account-suspended notice. |
| `trialEndDate` | `Instant` or `null` | Date associated with a trial-ending notice. |
| `reason` | `AutoTopUpDisabledReason` or `null` | Reason for an automatic-top-up-disabled notice. Unknown reasons become `null`. |

The backend may return `null` for fields that do not apply to a notice type. The normalizer preserves that representation as explicit `null` values.

## Normalized Data Model

```typescript
interface BillingNotice {
  type: BillingNoticeType;
  eventKey: string;
  severity: BillingNoticeSeverity;
  amountDue: number | null;
  suspensionDate: Instant | null;
  deletionDate: Instant | null;
  trialEndDate: Instant | null;
  reason: AutoTopUpDisabledReason | null;
}
```

The shape is intentionally a union-like record rather than separate TypeScript types for each notice category. Consumers should use `type` to determine which optional fields are meaningful:

- `PAYMENT_OVERDUE` uses `amountDue` and `suspensionDate`.
- `ACCOUNT_SUSPENDED` uses `deletionDate`.
- `TRIAL_ENDING` uses `trialEndDate`.
- `AUTO_TOP_UP_DISABLED` uses `reason` when the reason is known.

The server is the source of truth for the event key and notice payload. The client does not synthesize missing dates, amounts, or reasons.

## Query Execution

`useBillingNotices` uses `useLazyLoadQuery` with the following behavior:

- `fetchPolicy: 'store-and-network'` allows an existing Relay value to be used while also requesting current data.
- `skipSubscriptionGate: true` is sent as network metadata.
- The query remains readable in every subscription state, including states where overdue or suspended notices must be shown on a lock screen.

The query is separate from the queries of the surfaces that display notices. Consequently, notice retrieval is an auxiliary concern: a billing-notice problem should not require the main surface query to be expanded or its unrelated data to be blocked.

```mermaid
sequenceDiagram
    participant Surface as Billing UI Surface
    participant Hook as useBillingNotices
    participant Relay as Relay Environment
    participant API as GraphQL API

    Surface->>Hook: Request active notices
    Hook->>Relay: Execute store-and-network query
    Relay->>API: Query billingNotices
    API-->>Relay: Notice records and inline-fragment data
    Relay-->>Hook: Query result
    Hook->>Hook: Read inline data and normalize enum values
    Hook-->>Surface: Filtered BillingNotice list
```

## Compatibility And Forward Evolution

The module is defensive against server values that are newer than the frontend build:

- `isKnown` checks enum membership using the generated enum records.
- An unknown `BillingNoticeType` causes the entire notice to be omitted because the client cannot select the correct presentation semantics.
- An unknown `BillingNoticeSeverity` is downgraded to `BillingNoticeSeverity.WARNING`, preserving visibility without trusting an unsupported severity.
- An unknown `AutoTopUpDisabledReason` becomes `null`, allowing the consumer to show generic copy.
- Nullable scalar fields are normalized with `?? null`, so consumers receive a stable `null` rather than an inconsistent `undefined` value.

This behavior allows the backend to add values without making older clients render misleading content or fail while processing a known notice category.

## Notice Selection

`findNotice` returns the first notice whose `type` matches the requested `BillingNoticeType`, or `null` when none is present:

```typescript
const overdueNotice = findNotice(notices, BillingNoticeType.PAYMENT_OVERDUE);
```

The helper reflects the backend contract that there is at most one active notice per type. It does not sort, merge, dismiss, or otherwise mutate the notice list.

## Presentation Responsibilities

Consumers of this module should:

- Select a notice with `findNotice` or iterate over the returned list.
- Branch on `notice.type` before reading type-specific fields.
- Treat nullable fields as absent when their notice type does not use them.
- Format `amountDue` as USD, consistent with the billing application's existing figures.
- Format `Instant` values according to the surface's date and timezone requirements.
- Use `eventKey` when integrating with a dismissal workflow.
- Provide generic copy when `reason` is `null` for an automatic-top-up-disabled notice.

The hook itself deliberately contains no presentation copy, currency formatter, date formatter, dismissal mutation, or navigation logic.

## Failure And Empty States

An empty result is a valid state. In particular, the backend can return no notices while its notifications flag is disabled, and a surface that renders nothing for an empty list continues to behave as it did before billing notices were introduced.

The hook also filters unsupported records, so the visible result can be empty even when the server returned records. This occurs when every returned record has an unknown notice type.

Because notice retrieval is isolated from the host surface's query, consumers should treat the notice region as optional. The module does not provide an error object or fallback notice; error presentation belongs to the surrounding Relay error/loading boundaries.

## Testing And Maintenance Guidance

When changing this module, verify the following cases:

1. A known notice type is returned with all applicable fields preserved.
2. A notice with an unknown type is omitted.
3. A known type with an unknown severity uses `WARNING`.
4. A known type with an unknown automatic-top-up reason retains the notice and exposes a `null` reason.
5. Missing optional fields become `null`.
6. `findNotice` returns the matching notice and returns `null` when no match exists.
7. Query execution retains `store-and-network` and the `skipSubscriptionGate` metadata unless the subscription-state behavior is intentionally changed.
8. An empty server response produces an empty list without synthetic notices.

The most important compatibility rule is to add presentation support only after the frontend knows the corresponding `BillingNoticeType`. Until then, omitting the unknown record is safer than displaying incomplete billing guidance.

## Module File

The implementation is located at `apps/web/src/app/components/billing-notices/use-billing-notices.ts`.
