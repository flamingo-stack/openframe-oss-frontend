# Trial

The Trial module is a small, server-safe TypeScript utility from the `@flamingo-stack/openframe-frontend-core` artifact. It centralizes the reassurance language and length formatting used when an application presents a free trial. The module keeps fixed terms consistent while allowing the billing plan to supply the trial duration at runtime.

Source implementation: [`trial.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/trial.ts)

## Purpose

The Trial module provides two related capabilities:

- `TRIAL_TERMS` supplies the fixed reassurance labels: no card required, cancellation at any time, and no contract.
- `trialLabels` combines those fixed labels with an optional duration label supplied by the billing plan.

The module deliberately does not define a trial duration. A host application passes the number read from its server or billing-plan data. If that value is unavailable, the returned `length` is `null` rather than a guessed or stale duration.

## Scope and Design Principles

### Shared Trial Language

Every surface that describes the free trial can use the same terms object and label builder. This avoids small copy differences between a sign-up panel, trial button, trust row, or pricing presentation.

### Billing-Owned Duration

The duration belongs to the billing plan, not to this utility. `trialLabels` accepts a number or string so the caller can forward the value it already received without requiring this module to know how the plan was fetched or represented.

### Explicit Unknown State

An absent duration is represented as `length: null`. This gives consumers a stable object shape and lets the UI distinguish “the plan length is not known” from a real duration.

### Runtime Independence

The source contains no React or DOM dependency. It can be used by server-side code, route loaders, shared presentation logic, or client components without requiring a browser environment.

## Module Architecture

The Trial module has one fixed data source and one derived-label function. The function reuses the fixed terms and adds a duration only when the caller supplies one.

```mermaid
flowchart LR
    BillingPlan["Billing Plan Data"] -->|"trial duration"| TrialLabels["trialLabels"]
    TrialTerms["TRIAL_TERMS"] -->|"fixed reassurance labels"| TrialLabels
    TrialLabels -->|"stable label object"| TrialSurface["Trial Presentation Surface"]
```

The module is part of the `openframe-frontend-core` library consumed by the OpenFrame OSS Frontend application. The supplied component metadata identifies the library source and the `apps/web` runtime consumer, but it does not identify individual call sites.

## API Reference

### `TRIAL_TERMS`

```typescript
const TRIAL_TERMS = {
  noCard: 'No card required',
  cancel: 'Cancel Anytime',
  noContract: 'No Contract',
} as const;
```

`TRIAL_TERMS` is an immutable-shaped object whose properties are string literals because of `as const`.

| Property | Value | Meaning |
| --- | --- | --- |
| `noCard` | `No card required` | The trial does not require card details at the point represented by the surface. |
| `cancel` | `Cancel Anytime` | The user can cancel at any time, according to the product's stated trial terms. |
| `noContract` | `No Contract` | The trial does not require a contract, according to the product's stated trial terms. |

The object does not contain a duration. Duration-specific copy is produced by `trialLabels`.

### `trialLengthLabel(days)`

`trialLengthLabel` formats a supplied duration as `${days} day free trial`.

| Parameter | Type | Description |
| --- | --- | --- |
| `days` | `number \| string` | The duration supplied by the billing plan. |

| Return value | Type | Description |
| --- | --- | --- |
| Formatted label | `string` | A duration label such as `30 day free trial`. |

The function performs template-string interpolation. It does not validate, normalize, pluralize, or otherwise interpret the value. For example, a caller that passes a string forwards that string into the label.

### `trialLabels(days)`

`trialLabels` returns all fixed reassurance terms and a computed `length` property.

```typescript
function trialLabels(days: number | string | null | undefined): {
  noCard: 'No card required';
  cancel: 'Cancel Anytime';
  noContract: 'No Contract';
  length: string | null;
}
```

| Input | Result for `length` |
| --- | --- |
| A number such as `30` | `30 day free trial` |
| A non-empty string such as `30` | `30 day free trial` |
| `null` | `null` |
| `undefined` | `null` |
| An empty string | `null` |

The function creates a new object using object spread. Consumers can therefore add presentation-specific fields to their own result without mutating `TRIAL_TERMS`.

## Data Flow

The duration follows a one-way path from billing-plan data to the shared presentation labels. Fixed terms are always available; only the length is conditional.

```mermaid
flowchart TD
    PlanResponse["Billing Plan Response"] --> DurationValue["Read Trial Duration"]
    DurationValue --> TrialLabelsCall["Call trialLabels"]
    FixedTerms["TRIAL_TERMS"] --> TrialLabelsCall
    TrialLabelsCall --> KnownCheck{{"Duration Known?"}}
    KnownCheck -->|"Yes"| FormatDuration["Format Duration Label"]
    KnownCheck -->|"No"| NullLength["Set length to null"]
    FormatDuration --> LabelObject["Return Shared Trial Labels"]
    NullLength --> LabelObject
```

## Processing Flow

The implementation's decision process is intentionally small:

1. Start with the three values from `TRIAL_TERMS`.
2. Check whether `days` is `null`, `undefined`, or an empty string.
3. Return `length: null` for those unknown or empty inputs.
4. Otherwise call the duration formatter and return its string result as `length`.

```mermaid
flowchart TD
    Start["Receive days"] --> MissingCheck{{"null, undefined, or empty?"}}
    MissingCheck -->|"Yes"| UnknownLength["Use length null"]
    MissingCheck -->|"No"| FormatLength["Create day free trial label"]
    UnknownLength --> MergeLabels["Merge with TRIAL_TERMS"]
    FormatLength --> MergeLabels
    MergeLabels --> ReturnLabels["Return trial labels"]
```

## Component Interaction

The module does not fetch plans, persist state, render controls, or enforce billing behavior. Those responsibilities remain with the consuming application and its billing source.

```mermaid
sequenceDiagram
    participant Plan as Billing Plan Source
    participant App as Host Application
    participant Trial as Trial Module
    participant UI as Trial Surface
    Plan->>App: Provide trial duration
    App->>Trial: Call trialLabels with duration or absence
    Trial->>Trial: Reuse fixed reassurance terms
    Trial-->>App: Return labels with length or null
    App->>UI: Render trial copy
```

## Usage Examples

### Known Duration

```typescript
import { trialLabels } from '@flamingo-stack/openframe-frontend-core/utils/trial';

const labels = trialLabels(30);

// labels.length === '30 day free trial'
// labels.noCard === 'No card required'
// labels.cancel === 'Cancel Anytime'
// labels.noContract === 'No Contract'
```

### Unknown Duration

```typescript
import { trialLabels } from '@flamingo-stack/openframe-frontend-core/utils/trial';

const labels = trialLabels(undefined);

// labels.length === null
```

A presentation layer can omit or defer the duration copy when `length` is `null`, while still showing the fixed reassurance terms.

### Forwarding a Plan Value

```typescript
import { trialLabels } from '@flamingo-stack/openframe-frontend-core/utils/trial';

type BillingPlan = {
  trialDays?: number | null;
};

function labelsForPlan(plan: BillingPlan) {
  return trialLabels(plan.trialDays);
}
```

This keeps the billing plan as the source of truth and avoids duplicating a duration constant in the application.

## Behavior and Edge Cases

### Missing Values

`null` and `undefined` produce the same result: the fixed terms are returned and `length` is `null`.

### Empty Strings

An empty string is treated as missing and produces `length: null`. The check is exact; the implementation does not trim whitespace or reject other string contents.

### Numeric Values

Numbers are interpolated directly. The utility does not impose a positive-number constraint, integer constraint, or maximum duration. Validation of billing-plan data belongs to the source that supplies the value.

### Non-Empty Strings

Any non-empty string is interpolated directly. The utility does not parse a string into a number or add pluralization rules.

### Fixed Terms and Duration Are Independent

The fixed labels are returned whether or not the duration is known. An unavailable duration does not remove `noCard`, `cancel`, or `noContract`.

## Integration Boundaries

| Responsibility | Trial Module | Consuming Application or Billing System |
| --- | --- | --- |
| Define shared reassurance copy | Yes | No |
| Format a supplied duration | Yes | No |
| Decide the trial duration | No | Yes |
| Fetch billing-plan data | No | Yes |
| Validate billing-plan values | No | Yes |
| Render buttons, panels, or pricing copy | No | Yes |
| Choose whether to hide unknown duration copy | No | Yes |
| Perform cancellation or billing actions | No | Yes |

## Testing Considerations

Tests for consumers or the library should cover the observable contract:

- `TRIAL_TERMS` exposes the three expected fixed labels.
- `trialLabels` includes all fixed terms for a known duration.
- Numeric durations produce the expected `day free trial` string.
- String durations are interpolated into the same format.
- `null`, `undefined`, and `''` produce `length: null`.
- Fixed labels remain present when the duration is unknown.
- The returned object can be changed by a consumer without changing the exported fixed terms object.

The final item follows from the implementation's object spread: `trialLabels` returns a new object rather than returning `TRIAL_TERMS` itself.

## Operational Notes

- The module has no network calls, browser APIs, timers, or side effects.
- The module does not store the trial duration.
- The module does not infer a default duration.
- The module is suitable for server-safe shared code.
- The source is supplied by `@flamingo-stack/openframe-frontend-core`, pinned in this frontend's ecosystem metadata to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Summary

Trial centralizes the fixed language for a free trial and provides a small adapter for billing-owned duration data. Its key contract is that known durations become labels such as `30 day free trial`, while missing durations remain explicitly represented as `null`. This keeps copy consistent across application surfaces without coupling the utility to billing retrieval, rendering, or browser APIs.
