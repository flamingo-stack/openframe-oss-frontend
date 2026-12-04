# Utils Trial

The Utils Trial module provides the shared, server-safe vocabulary for presenting a free trial across OpenFrame surfaces. It centralizes the reassurance terms shown beside trial actions and derives the trial-length label from a billing plan value supplied by the host application.

The module is implemented by the OpenFrame Frontend Core library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency. Its source is [trial.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/trial.ts).

## Purpose And Scope

Utils Trial solves a narrow consistency problem:

- `TRIAL_TERMS` defines the stable reassurance copy shared by trial surfaces.
- `trialLengthLabel` formats the billing plan's trial duration.
- `trialLabels` returns one object containing the reassurance terms and an optional duration label.
- The module deliberately does not determine the duration. The caller supplies a number or string read from its billing plan or server response.
- The module has no React or DOM dependency, so it can be used by server-rendered, client-rendered, or non-UI code.

Keeping duration outside the constant terms prevents a surface from guessing or hard-coding a plan's length.

## Architecture Overview

Utils Trial is a small presentation utility at the boundary between billing-plan data and shared UI copy. Consumers provide the known duration, and the utility returns normalized labels for sign-up panels, trial buttons, trust rows, and pricing copy.

```mermaid
flowchart LR
    BillingPlan["Billing Plan Data"] --> TrialLabels["trialLabels"]
    TrialTerms["TRIAL_TERMS"] --> TrialLabels
    TrialLabels --> TrialSurface["Trial Surface"]
    TrialSurface --> Signup["Sign-Up Panel"]
    TrialSurface --> Buttons["Trial Buttons"]
    TrialSurface --> Trust["Trust Rows"]
    TrialSurface --> Pricing["Pricing Copy"]
```

## Components

### `TRIAL_TERMS`

`TRIAL_TERMS` is an immutable object containing the copy that is independent of trial length:

| Property | Value | Meaning |
| --- | --- | --- |
| `noCard` | `No card required` | A payment card is not required to begin the trial. |
| `cancel` | `Cancel Anytime` | The customer may cancel at any time. |
| `noContract` | `No Contract` | Starting the trial does not create a contractual commitment. |

The object uses a TypeScript `as const` assertion. This preserves literal value types and prevents consumers from treating the values as mutable configuration.

### `trialLengthLabel`

`trialLengthLabel` accepts a `number` or `string` and returns a label in the form `day free trial` with the supplied value before it:

```typescript
trialLengthLabel(30); // "30 day free trial"
trialLengthLabel('14'); // "14 day free trial"
```

The function performs string interpolation rather than numeric validation or conversion. Validation of the billing-plan value belongs to the caller or the billing-plan schema.

### `trialLabels`

`trialLabels` is the primary composition function. It accepts `number | string | null | undefined` and returns the three stable terms plus a `length` property.

When `days` is a number or a non-empty string, `length` contains the result of `trialLengthLabel(days)`. When `days` is `null`, `undefined`, or an empty string, `length` is `null`.

```typescript
trialLabels(30);
// {
//   noCard: 'No card required',
//   cancel: 'Cancel Anytime',
//   noContract: 'No Contract',
//   length: '30 day free trial'
// }

trialLabels(null);
// {
//   noCard: 'No card required',
//   cancel: 'Cancel Anytime',
//   noContract: 'No Contract',
//   length: null
// }
```

The function creates a new object with the spread operator. Consumers can use the returned object as view data without modifying the shared `TRIAL_TERMS` constant.

## Data Flow

The duration follows a one-way path from the billing plan to a presentation-ready label. Missing duration data remains explicitly missing instead of being replaced with an assumed value.

```mermaid
flowchart TD
    Plan["Billing Plan"] --> Read["Read Trial Duration"]
    Read --> Known{{"Duration Known?"}}
    Known -->|"Yes"| Format["trialLengthLabel"]
    Known -->|"No"| Missing["Set length to null"]
    Format --> Compose["Compose with TRIAL_TERMS"]
    Missing --> Compose
    Compose --> Labels["Trial Labels Object"]
    Labels --> Surface["Render Trial Copy"]
```

## Behavior And Contracts

### Input Contract

`trialLabels` accepts these values:

| Input | Resulting `length` |
| --- | --- |
| Positive or otherwise supplied number | A formatted string using that number. |
| Non-empty string | A formatted string using that string. |
| `null` | `null`. |
| `undefined` | `null`. |
| Empty string | `null`. |

The implementation does not explicitly reject negative numbers, fractional numbers, whitespace-only strings, or non-numeric strings. Callers should pass the trusted duration supplied by the billing plan and apply domain validation before calling the utility if required.

### Output Contract

The returned object always contains:

- `noCard`, with the value `No card required`.
- `cancel`, with the value `Cancel Anytime`.
- `noContract`, with the value `No Contract`.
- `length`, containing a formatted duration or `null`.

This stable shape lets a UI render the fixed reassurance terms immediately while conditionally rendering `length` only when it is available.

### Missing-Value Semantics

A missing duration is represented by `null`, not by a guessed default. This distinction is important when the billing plan is loading, unavailable, or supplied by a host that has not yet resolved the plan configuration. A consumer should omit or defer the duration copy when `length` is `null`.

## Component Interaction

The following interaction shows how a host surface should use the module without coupling fixed terms to billing-plan retrieval.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Plan as Billing Plan Source
    participant Trial as Utils Trial
    participant View as Trial Surface
    Host->>Plan: Read trial duration
    Plan-->>Host: Return number, string, or missing value
    Host->>Trial: Call trialLabels(days)
    Trial->>Trial: Combine TRIAL_TERMS and length
    Trial-->>Host: Return labels object
    Host->>View: Provide labels to the surface
    View-->>Host: Render available trial copy
```

## Process Flow

A typical rendering process is:

1. The host application reads the trial duration from its billing-plan or server data.
2. The host calls `trialLabels(days)`.
3. Utils Trial copies the stable reassurance terms into a new result object.
4. If the duration is missing, Utils Trial assigns `null` to `length`.
5. Otherwise, Utils Trial calls `trialLengthLabel(days)` and stores the formatted result in `length`.
6. The consuming surface renders the fixed terms and conditionally renders the length label.

```mermaid
flowchart TD
    Start["Receive Billing Plan"] --> Call["Call trialLabels"]
    Call --> Terms["Copy Stable Trial Terms"]
    Terms --> Check{{"days Is Missing?"}}
    Check -->|"Yes"| NullLength["length = null"]
    Check -->|"No"| Duration["Format Trial Duration"]
    NullLength --> Return["Return Labels"]
    Duration --> Return
    Return --> Render["Render Consistent Trial Copy"]
```

## Integration Guidance

### Pass Authoritative Duration Data

Pass the duration read from the billing plan or server response. Do not add a fallback such as `30` in a UI component unless that value is explicitly part of the plan contract.

```typescript
const labels = trialLabels(billingPlan?.trialDays);
```

### Handle An Unavailable Duration

Treat `length: null` as a supported state. The fixed terms remain usable while the duration is unavailable.

```typescript
const labels = trialLabels(trialDays);
const visibleLabels = labels.length === null
  ? [labels.noCard, labels.cancel, labels.noContract]
  : [labels.length, labels.noCard, labels.cancel, labels.noContract];
```

### Keep Copy Centralized

Use the returned labels rather than recreating the strings in individual components. This avoids inconsistent capitalization or wording between sign-up, pricing, and trust surfaces.

### Preserve Server Safety

Because the module does not depend on React or the DOM, it can be imported into shared rendering and data-preparation paths. Consumers should preserve that separation and avoid adding browser-only behavior to this utility.

## Error Handling And Validation

Utils Trial does not throw for the supported input types. It also does not validate whether a string represents a valid duration. The expected responsibility split is:

- Billing-plan or API code validates the source value.
- Utils Trial formats a trusted value and represents absent values as `null`.
- UI code decides whether and where to display the resulting labels.

If a malformed value reaches `trialLengthLabel`, it will be interpolated as provided. This behavior keeps the utility predictable but means callers should not use it as a billing-plan validator.

## Testing Considerations

Tests for consumers should cover both the stable terms and the duration state:

- A numeric duration produces the expected formatted label.
- A string duration is preserved in the formatted label.
- `null`, `undefined`, and an empty string produce `length: null`.
- Every result contains all three reassurance terms.
- The returned object can be changed by a consumer without changing `TRIAL_TERMS`.
- Rendering remains correct when the duration is temporarily unavailable.

A compact behavioral example is:

```typescript
const complete = trialLabels(30);
const unavailable = trialLabels(undefined);

console.assert(complete.length === '30 day free trial');
console.assert(unavailable.length === null);
console.assert(complete.noCard === 'No card required');
```

## Dependency And Ownership

Utils Trial belongs to the OpenFrame Frontend Core library rather than to an application-specific page. In this repository, that library is consumed as `@flamingo-stack/openframe-frontend-core` at the pinned package reference recorded for OpenFrame OSS Frontend.

The module has no direct dependency on application routes, React components, browser APIs, or a specific billing provider. Its only external input is the duration value supplied by the caller.

## Summary

Utils Trial is the canonical source for free-trial reassurance labels and duration formatting. `TRIAL_TERMS` owns invariant copy, `trialLengthLabel` formats an authoritative duration, and `trialLabels` combines both while preserving an explicit `null` state for unknown duration. This design keeps trial messaging consistent across surfaces without allowing the presentation layer to invent billing-plan facts.
