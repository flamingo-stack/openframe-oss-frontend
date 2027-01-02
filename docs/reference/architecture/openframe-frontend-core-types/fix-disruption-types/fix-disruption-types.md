# Fix Disruption Types

The Fix Disruption Types module defines the shared contract for describing the operational downside of applying a remediation. It is part of the OpenFrame frontend core type library consumed by the web application. The contract gives an owner enough information to decide whether a fix should be applied now, during a maintenance window, or only after additional review.

The module is intentionally small and declarative. It exports three finite value sets, their derived TypeScript union types, and the `FixDisruption` interface. It does not execute fixes, calculate downtime, validate evidence, or call an API.

## Purpose and Scope

A disruption record answers five operational questions:

1. How risky or disruptive is the fix?
2. What does the fix restart?
3. How long will service be unavailable?
4. What might stop working or change afterward?
5. Can the change be undone, and when is the best time to apply it?

The record also preserves the evidence positions supporting the assessment. When no source supports a value, the contract allows an empty evidence list to indicate that the value is a writer judgment.

The module represents the result of an assessment, not the remediation procedure itself. A consumer can render the record in a panel, include it in a security story, or use it as input to an approval workflow without coupling that workflow to a particular fix executor.

## Architecture Overview

Fix Disruption Types belongs to the shared frontend type layer in the OpenFrame OSS Library. The frontend application consumes the published library artifact and uses the contract at compile time and wherever the exported value sets are available at runtime.

```mermaid
flowchart LR
    SourceEvidence["Story Sources"] --> Assessment["Disruption Assessment"]
    WriterJudgment["Writer Judgment"] --> Assessment
    Assessment --> Contract["Fix Disruption Contract"]
    Contract --> WebUI["Web Application UI"]
    Contract --> Workflow["Approval or Change Workflow"]
    Contract --> Audit["Evidence and Audit Display"]
```

The module has no child modules in the supplied tree. Its closest architectural relationship is with the broader frontend core types package, which provides shared data shapes for application features. Components that display remediation impact can depend on this contract without importing implementation details from a fix runner.

## Exported Value Sets and Types

### Disruption Level

`DISRUPTION_LEVELS` is the runtime tuple of accepted disruption levels:

- `low`: the fix is expected to have limited operational impact.
- `medium`: the fix has a meaningful impact or requires coordination.
- `high`: the fix may cause substantial interruption, risk, or change and should normally receive stronger scheduling or approval consideration.

`DisruptionLevel` is derived from the tuple, so its TypeScript values stay synchronized with the runtime list. The module does not define scoring rules for choosing a level; the assessment source or writer supplies the classification.

### Fix Restart

`FIX_RESTARTS` is the runtime tuple describing the largest restart boundary caused by the fix:

- `none`: no application or computer restart is expected.
- `app`: an application or service-level restart is expected.
- `computer`: the computer or machine must restart.

`FixRestart` is the corresponding union type. The source comment aligns this field with the restart concept in Common Security Advisory Framework data while using frontend-oriented values.

### Fix Undo

`FIX_UNDOS` is the runtime tuple describing whether the change can be reversed:

- `yes`: a rollback or uninstall is available.
- `no`: the fix cannot be taken back out through the supported remediation path.

`FixUndo` is the corresponding union type. This field expresses reversibility, not whether a rollback is safe, complete, or currently available in the environment.

## Fix Disruption Contract

The `FixDisruption` interface combines the three finite classifications with plain-language operational details.

| Field | Type | Meaning |
| --- | --- | --- |
| `level` | `DisruptionLevel` | Overall disruption classification. |
| `restart` | `FixRestart` | What restarts when the fix is applied. |
| `downtime` | `string` | A plain-language description of how long things are down during remediation. |
| `mayStopWorking` | `string` | Known issues or behavior that may stop working or change after remediation. |
| `undo` | `FixUndo` | Whether the fix can be rolled back or uninstalled. |
| `bestTime` | `string` | Recommended timing, such as outside working hours or immediately. |
| `refs` | `number[]` | One-based evidence positions supporting the values. Empty when the assessment is writer judgment alone. |

The two free-text fields are deliberate. Downtime and post-fix impact are difficult to reduce to a universal duration or enum because they depend on the affected product, host, user population, and remediation context.

## Data Flow

A typical consumer flow is an assessment-to-presentation pipeline. The contract does not require a particular transport format, so it can be created from story content, API data, or local application state as long as the fields satisfy the interface.

```mermaid
flowchart TD
    Evidence["Evidence Positions"] --> Normalize["Assess Fix Impact"]
    Judgment["Writer Judgment"] --> Normalize
    Normalize --> Level["Select Disruption Level"]
    Normalize --> Restart["Select Restart Boundary"]
    Normalize --> Reversibility["Select Undo Status"]
    Normalize --> Narrative["Write Downtime and Impact"]
    Level --> Record["Build Fix Disruption"]
    Restart --> Record
    Reversibility --> Record
    Narrative --> Record
    Evidence --> Record
    Record --> Render["Render or Persist Assessment"]
```

### Evidence Semantics

`refs` contains positions rather than source objects or URLs. This keeps the contract independent of a particular citation model. A consumer that has the corresponding story sources can resolve each one-based position for display. A consumer without those sources can still render the operational assessment, but should avoid presenting the numbers as standalone citations.

An empty `refs` array is meaningful: it indicates that the writer supplied the assessment without source-backed evidence. It does not mean that the disruption is low, that evidence was checked and found absent, or that the fix is safe.

## Component Interaction

The module separates classification from narrative detail. This makes it possible for a UI to use the finite values for badges, filters, and conditional warnings while showing the strings as explanatory copy.

```mermaid
sequenceDiagram
    participant Assessor as Assessor
    participant Types as Fix Disruption Types
    participant Consumer as Frontend Consumer
    participant Owner as Owner
    Assessor->>Types: Create a disruption record
    Types-->>Consumer: Provide typed classifications and narrative fields
    Consumer->>Consumer: Render severity, restart, undo, timing, and evidence
    Consumer-->>Owner: Present remediation impact
```

The type module is not an active participant at runtime in the sequence. The diagram represents the contract boundary: the assessor and consumer agree on the record shape, while the application performs rendering or workflow decisions.

## Process Flow for Applying the Contract

A consumer can use the contract in the following order without treating the fields as an automated approval decision:

```mermaid
flowchart TD
    Start["Receive Fix Assessment"] --> CheckLevel["Review Disruption Level"]
    CheckLevel --> CheckRestart["Review Restart Boundary"]
    CheckRestart --> CheckImpact["Review Downtime and Possible Impact"]
    CheckImpact --> CheckUndo["Review Reversibility"]
    CheckUndo --> CheckTiming["Review Best Time"]
    CheckTiming --> CheckRefs["Resolve Evidence Positions"]
    CheckRefs --> Decide["Owner Decides Whether and When to Apply"]
```

The final decision remains with the owner or the surrounding change-management process. In particular, `undo: yes` must not be interpreted as permission to proceed, and `level: low` must not be interpreted as zero risk.

## TypeScript Usage

The following example shows the intended shape. The finite values are constrained by the exported union types, while the narrative fields remain plain strings.

```typescript
import type { FixDisruption } from '@flamingo-stack/openframe-frontend-core'

const disruption: FixDisruption = {
  level: 'medium',
  restart: 'app',
  downtime: 'The agent service may be unavailable for about two minutes.',
  mayStopWorking: 'Active monitoring can pause while the service restarts.',
  undo: 'yes',
  bestTime: 'Apply outside the customer\'s working hours.',
  refs: [1, 3],
}
```

The exact package entry point used by an application depends on its library configuration. The example illustrates the public contract and is not an assertion about a repository-local import alias.

## Validation and Invariants

The module encodes several invariants at the type level and through its exported tuples:

- `level` must be one of the values in `DISRUPTION_LEVELS`.
- `restart` must be one of the values in `FIX_RESTARTS`.
- `undo` must be one of the values in `FIX_UNDOS`.
- `downtime`, `mayStopWorking`, and `bestTime` are required strings, including when the answer is a concise statement such as `None expected`.
- `refs` is always an array of numbers and uses one-based positions by convention.
- The value tuples are read-only because they are declared with `as const`.

These are compile-time guarantees when TypeScript types are preserved. The module does not perform runtime schema validation for data received from an API, storage layer, or untyped JavaScript. A boundary that accepts external data should validate the finite values, required strings, and reference-number shape before constructing or trusting a `FixDisruption` value.

## Design Rationale

### Shared Runtime and Compile-Time Vocabulary

Each finite vocabulary has both a runtime tuple and a derived union type. Consumers can iterate over the tuple for a select control or filter while receiving compile-time protection when assigning values in TypeScript.

### Plain-Language Operational Fields

The contract favors owner-facing explanations over numeric fields. A phrase such as `The device will reboot once` communicates the expected consequence more directly than a generic duration or boolean. It also leaves room for context-specific details that cannot be represented reliably by a fixed enum.

### Source Independence

The contract stores evidence positions rather than embedding story records. This avoids coupling the type package to a specific source schema and allows the same assessment to be rendered by different frontend surfaces.

### Explicit Reversibility

Rollback capability is represented separately from disruption severity. A high-impact fix can be reversible, and a low-impact fix can be irreversible. Consumers should therefore display and evaluate `level` and `undo` independently.

## Operational Considerations

When producing a `FixDisruption` record:

1. Use `level` for the overall operational consequence, not merely the duration of downtime.
2. Set `restart` to the largest restart boundary the owner should expect.
3. Describe downtime in terms an owner can understand.
4. Include known post-fix behavior in `mayStopWorking`, even when the fix is expected to succeed.
5. Treat `undo` as a statement about the existence of a rollback or uninstall path, not a guarantee that rollback is risk-free.
6. Use `bestTime` to communicate scheduling guidance rather than encoding scheduling logic.
7. Preserve one-based source positions in `refs` and use an empty array when the assessment is explicitly judgment-based.

## Source

The `FixDisruption` contract and its value sets are defined in the OpenFrame OSS Library:

[Fix Disruption Type Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/fix-disruption.ts)
