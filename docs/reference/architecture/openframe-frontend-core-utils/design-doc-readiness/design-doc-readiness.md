# Design Doc Readiness

The Design Doc Readiness module provides the shared presentation logic for design-document status and sign-off progress. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by the web application in OpenFrame OSS Frontend.

The module deliberately contains no rendering, network, persistence, or state-management code. It converts already-resolved design-document data into stable display values so the hub, document pages, and design-document cards use the same status precedence and completion wording.

## Purpose

Design Doc Readiness standardizes two related pieces of design-document presentation:

- The status badge shown for a document.
- The sign-off completion caption shown beside or below that status.

A document can have both a lifecycle status and a readiness status. Lifecycle status takes precedence when present. If no lifecycle status is set, the readiness status is shown. Separately, completion formatting reports signed-off counts and, when applicable, the number of open blocking approvals.

## Module Location And Ownership

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and originates in the OpenFrame OSS Library:

- Source file: [`design-doc-readiness.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/design-doc-readiness.ts)
- Consuming application: OpenFrame OSS Frontend
- Local module family: `openframe-frontend-core-utils`
- Imports: the `DesignDoc`, `DesignDocCompletion`, and `DesignDocVocabularyDisplay` types from the library's design-document type definitions

The functions are pure and have no imports beyond the type-only dependency. This keeps the module suitable for use by multiple presentation surfaces without coupling it to a framework or UI component library.

## Architecture Overview

```mermaid
flowchart LR
    HubData["Resolved Design Doc Data"] --> Status["designDocStatusDisplay"]
    HubData --> Completion["DesignDocCompletion"]
    Completion --> Label["formatCompletionLabel"]
    Completion --> Blocking["formatCompletionLabelWithBlockers"]
    Status --> Badge["Shared Status Badge"]
    Blocking --> Caption["Sign Off Caption"]
    Label --> Caption
    Badge --> Surfaces["Hub, Doc Page, And Design Doc Cards"]
    Caption --> Surfaces
```

The module sits at the boundary between resolved domain data and shared UI copy:

1. The hub resolves lifecycle and readiness vocabulary onto a design document.
2. A caller passes the relevant document fields to `designDocStatusDisplay`.
3. A caller passes completion counts to one of the completion formatters.
4. The resulting display values are rendered by the consuming surface.

## Core Components

### `designDocStatusDisplay`

`designDocStatusDisplay` selects the status vocabulary row that a surface should display.

```typescript
function designDocStatusDisplay(
  doc: Pick<DesignDoc, 'lifecycle' | 'readiness'>,
): DesignDocVocabularyDisplay | null
```

#### Selection Rules

The function applies the following precedence:

1. Return `doc.lifecycle` when a lifecycle status exists.
2. Otherwise return `doc.readiness` when a readiness status exists.
3. Return `null` when neither status is available.

This means a lifecycle choice such as postponed, shipped, or archived temporarily masks the readiness stage. When the lifecycle value is cleared, the readiness value becomes visible again.

The function returns the complete `DesignDocVocabularyDisplay` value rather than manufacturing a label or color. Vocabulary resolution remains the responsibility of the hub, so individual UI surfaces do not duplicate status words, colors, or role-specific vocabulary.

#### Behavior Matrix

| Lifecycle | Readiness | Returned Value |
|---|---|---|
| Present | Present | Lifecycle |
| Present | Absent | Lifecycle |
| Absent | Present | Readiness |
| Absent | Absent | `null` |

### `formatCompletionLabel`

`formatCompletionLabel` creates the base sign-off caption from total and completed counts.

```typescript
function formatCompletionLabel(
  completion: Pick<DesignDocCompletion, 'total' | 'completed'>,
): string
```

The output format is:

```text
{completed}/{total} signed off
```

For example, a completion value with `completed: 4` and `total: 6` produces `4/6 signed off`.

The formatter does not calculate percentages, infer missing approvals, or inspect blockers. It reports only the two supplied counts.

### `formatCompletionLabelWithBlockers`

`formatCompletionLabelWithBlockers` extends the base caption with the number of open blocking sign-offs when that number is greater than zero.

```typescript
function formatCompletionLabelWithBlockers(
  completion: DesignDocCompletion,
): string
```

Its behavior is:

- Always call `formatCompletionLabel` for the base count.
- Append ` · {openBlocking} blocking` when `openBlocking > 0`.
- Return the base count unchanged when there are no open blockers.

Examples:

```text
4/6 signed off · 1 blocking
4/6 signed off · 2 blocking
6/6 signed off
```

The function intentionally uses the same count wording as `formatCompletionLabel`, ensuring that the dashboard row, document page, and card remain consistent.

## Data Contracts

The module consumes three type-level contracts from the design-document type definitions.

### Design Document Status Input

`designDocStatusDisplay` requires only the following fields from a `DesignDoc`:

- `lifecycle`: an optional resolved lifecycle vocabulary display.
- `readiness`: an optional resolved readiness vocabulary display.

The `Pick` type makes the function's data requirement explicit. Callers do not need to pass the full design-document object.

### Completion Input

The completion formatters use these values:

- `total`: the total number of required sign-offs.
- `completed`: the number of completed sign-offs.
- `openBlocking`: the number of currently open blocking sign-offs, required by the extended formatter.

The module treats these values as already calculated domain data. It does not validate their ordering, derive them from individual approvals, or determine which roles are blocking.

## Data Flow

```mermaid
flowchart TD
    Source["Design Doc Resolution"] --> Fields["Lifecycle, Readiness, And Completion Fields"]
    Fields --> StatusDecision{{"Lifecycle Present?"}}
    StatusDecision -->|"Yes"| Lifecycle["Use Lifecycle Vocabulary"]
    StatusDecision -->|"No"| ReadinessDecision{{"Readiness Present?"}}
    ReadinessDecision -->|"Yes"| Readiness["Use Readiness Vocabulary"]
    ReadinessDecision -->|"No"| Empty["Return Null"]
    Fields --> Counts["Completed And Total Counts"]
    Counts --> Base["Build Signed Off Caption"]
    Fields --> Blocking["Read Open Blocking Count"]
    Base --> BlockingDecision{{"Open Blocking Greater Than Zero?"}}
    BlockingDecision -->|"Yes"| Extended["Append Blocking Suffix"]
    BlockingDecision -->|"No"| Plain["Keep Base Caption"]
```

The status path and completion path are independent. A caller may render a status badge even when completion data is unavailable, or render a completion caption without changing the selected status.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Consuming Surface
    participant Status as Status Formatter
    participant Completion as Completion Formatter
    participant Types as Design Doc Types
    Surface->>Types: Resolve lifecycle, readiness, and completion data
    Surface->>Status: Pass lifecycle and readiness
    Status-->>Surface: Return lifecycle, readiness, or null
    Surface->>Completion: Pass completed, total, and openBlocking
    Completion->>Completion: Format completed/total signed off
    Completion-->>Surface: Return shared completion caption
    Surface->>Surface: Render badge and caption
```

The functions do not call one another across status and completion concerns. `formatCompletionLabelWithBlockers` does call `formatCompletionLabel`, making the base wording the single source for both completion formats.

## Process Flows

### Status Resolution Flow

```mermaid
flowchart TD
    Start["Receive Lifecycle And Readiness"] --> LifecycleCheck{{"Lifecycle Is Set?"}}
    LifecycleCheck -->|"Yes"| ReturnLifecycle["Return Lifecycle Display"]
    LifecycleCheck -->|"No"| ReadinessCheck{{"Readiness Is Set?"}}
    ReadinessCheck -->|"Yes"| ReturnReadiness["Return Readiness Display"]
    ReadinessCheck -->|"No"| ReturnNull["Return Null"]
```

### Completion Caption Flow

```mermaid
flowchart TD
    CompletionInput["Receive Completion Counts"] --> BaseCaption["Create Completed/Total Signed Off Text"]
    BaseCaption --> BlockerCheck{{"Open Blocking Is Greater Than Zero?"}}
    BlockerCheck -->|"Yes"| AddBlockers["Append Blocking Count"]
    BlockerCheck -->|"No"| ReturnBase["Return Base Caption"]
    AddBlockers --> ReturnExtended["Return Extended Caption"]
```

## Design Characteristics

### Pure And Deterministic

Every function derives its output solely from its arguments. There are no side effects, asynchronous operations, browser APIs, feature flags, or external service calls. The same input always produces the same output.

### Vocabulary Is Resolved Upstream

The module does not define status labels or colors. It returns the vocabulary display already selected by the hub. This prevents the hub, document page, and design-document cards from drifting into different status terminology.

### Narrow Input Requirements

The status helper accepts a projection of the design-document type, while the base completion helper accepts only the two fields it formats. This keeps callers lightweight and makes the helpers easy to reuse in list rows, detail pages, cards, or tests.

### Shared Wording

The blocker-aware formatter delegates its base text to `formatCompletionLabel`. Changes to the signed-off count wording therefore apply consistently to both completion variants.

## Usage Guidance

Use `designDocStatusDisplay` when a surface needs the single status that should be visible to a person. Do not independently choose lifecycle over readiness in a component.

Use `formatCompletionLabel` when only the signed-off count belongs in the surface. Use `formatCompletionLabelWithBlockers` when the surface must communicate an open blocking veto as well.

A typical composition is:

```typescript
const status = designDocStatusDisplay({
  lifecycle: designDoc.lifecycle,
  readiness: designDoc.readiness,
});

const completionLabel = formatCompletionLabelWithBlockers(designDoc.completion);
```

The returned `status` should be passed to the surface's existing badge or vocabulary renderer. The returned `completionLabel` should be rendered as text without reconstructing or reformatting it locally.

## Edge Cases And Invariants

- If both lifecycle and readiness are present, lifecycle always wins.
- If both values are absent, status resolution returns `null` rather than inventing a fallback.
- A zero `openBlocking` count does not add a blocker suffix.
- The blocker suffix is added for any positive `openBlocking` value.
- Completion formatting preserves the supplied counts and does not clamp or normalize them.
- Status selection returns a vocabulary display object, not a string label.
- Completion formatting returns plain strings and does not attach semantic status or color information.

## Testing Considerations

Tests for this module should focus on the observable contracts:

1. Lifecycle status is returned when both lifecycle and readiness exist.
2. Readiness status is returned when lifecycle is absent.
3. `null` is returned when neither status is present.
4. Base completion formatting produces the `completed/total signed off` form.
5. A positive blocker count appends the blocking suffix.
6. A zero blocker count leaves the base caption unchanged.
7. The extended formatter preserves the exact base output from `formatCompletionLabel`.

Because the implementation is pure and dependency-free at runtime, these tests can be small unit tests with inline inputs. No browser, network, or application provider setup is required.

## Runtime Dependencies And Boundaries

The Design Doc Readiness module is part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. Its runtime boundary is intentionally small:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Readiness["Design Doc Readiness"]
    Readiness --> Types["Design Doc Type Contracts"]
    Readiness --> Output["Status And Completion Display Values"]
    Output --> Frontend
```

The module does not publish an API endpoint, persist data, subscribe to events, or communicate with NATS. Any data fetching, sign-off calculation, vocabulary resolution, and rendering occur outside this module.

## Maintenance Notes

When changing this module:

- Preserve lifecycle-over-readiness precedence unless the design-document contract changes intentionally.
- Keep status vocabulary resolution upstream rather than adding hard-coded labels or colors here.
- Reuse `formatCompletionLabel` when introducing another completion presentation so count wording remains consistent.
- Update callers and tests if the `DesignDoc`, `DesignDocCompletion`, or `DesignDocVocabularyDisplay` contracts change.
- Keep the helpers pure so they remain usable across all design-document surfaces.
