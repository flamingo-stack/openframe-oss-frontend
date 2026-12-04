# Utils Design Doc Readiness

The Utils Design Doc Readiness module provides the shared presentation rules for design-document status and sign-off completion. It is a small, pure utility module from the `@flamingo-stack/openframe-frontend-core` artifact, consumed at runtime by this repository's web application.

The module keeps status wording and completion captions consistent across design-document lists, dashboards, detail pages, and reusable design-document cards. It does not fetch data, mutate state, resolve vocabulary, or apply authorization rules.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined in this repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned source version:** `0.0.977` preview package
- **Source file:** [design-doc-readiness.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/design-doc-readiness.ts)
- **Runtime consumer:** `apps/web` in OpenFrame OSS Frontend
- **Imports:** `DesignDoc`, `DesignDocCompletion`, and `DesignDocVocabularyDisplay` from the library's design-document types

The module has no local child modules. Its three exported functions operate on design-document status and completion values supplied by callers.

## Responsibilities

The module has three responsibilities:

1. Select the status vocabulary row shown by a design-document surface.
2. Format the completed-sign-off count.
3. Add the number of open blocking sign-offs when blockers exist.

It deliberately leaves the following responsibilities to other layers:

- Resolving readiness vocabulary by role.
- Resolving lifecycle vocabulary.
- Calculating completion and blocker counts.
- Loading design documents or participant data.
- Deciding whether a user may change a status or sign off.
- Rendering badges, labels, avatars, or waiting-participant details.

## Architecture Overview

The module sits between typed design-document data and presentation surfaces. The hub or another data-producing layer supplies the already-resolved status rows and calculated completion object. The utility converts those values into display-ready status and text.

```mermaid
flowchart LR
    Source["Design Document Data"] --> Status["designDocStatusDisplay"]
    Source --> Completion["DesignDocCompletion"]
    Completion --> Basic["formatCompletionLabel"]
    Completion --> Detailed["formatCompletionLabelWithBlockers"]
    Status --> Surfaces["Design Document Surfaces"]
    Basic --> Surfaces
    Detailed --> Surfaces
```

### Runtime Dependency Direction

The dependency direction is intentionally one-way. The utility imports only type information from the design-document type module and has no runtime dependency on networking, state management, UI components, or a framework.

```mermaid
flowchart TD
    Types["Design Document Types"] --> Utils["Utils Design Doc Readiness"]
    Utils --> List["Design Document Lists"]
    Utils --> Dashboard["Dashboard Rows"]
    Utils --> Detail["Design Document Detail Page"]
    Utils --> Cards["Design Document Cards"]
```

## Data Model

### Design Document Status

`designDocStatusDisplay` accepts the two resolved display fields from a design document:

- `lifecycle`: a person-set state such as postponed, shipped, or archived.
- `readiness`: the stage derived from sign-off state, such as not ready, active work, blocked, or ready to build.

Each field is a `DesignDocVocabularyDisplay` object with:

- `value`: the stable vocabulary value.
- `label`: the user-facing label.
- `color_scheme`: the `StatusBadge` color-scheme name used by a rendering surface.

The function returns one vocabulary object or `null`.

### Completion

The formatting functions consume `DesignDocCompletion`, which contains:

| Field | Meaning |
| --- | --- |
| `total` | Total number of sign-off participants. |
| `completed` | Number of completed sign-offs. |
| `blocked` | Number of blocked participants. |
| `openBlocking` | Number of currently open blocking sign-offs. |
| `isComplete` | Whether completion requirements are satisfied. |
| `waitingOn` | Participants still relevant to the outstanding completion state. |

Only `total`, `completed`, and `openBlocking` are read by this module. The remaining fields are retained for callers and other presentation logic.

## Status Selection

### `designDocStatusDisplay`

```text
designDocStatusDisplay(doc: Pick<DesignDoc, 'lifecycle' | 'readiness'>): DesignDocVocabularyDisplay | null
```

The function applies a simple precedence rule:

1. Return `doc.lifecycle` when a lifecycle status is present.
2. Otherwise return `doc.readiness`.
3. Return `null` when neither status is available.

This means an explicitly set lifecycle state temporarily overrides readiness. When lifecycle is cleared, the readiness state becomes visible again.

```mermaid
flowchart TD
    Start["Receive Lifecycle And Readiness"] --> Lifecycle{"Lifecycle Present?"}
    Lifecycle -->|"Yes"| ReturnLifecycle["Return Lifecycle Vocabulary"]
    Lifecycle -->|"No"| Readiness{"Readiness Present?"}
    Readiness -->|"Yes"| ReturnReadiness["Return Readiness Vocabulary"]
    Readiness -->|"No"| ReturnNull["Return Null"]
```

The function does not inspect `lifecycle_status`, infer a readiness stage, compare vocabulary values, or synthesize a fallback badge. The caller must provide the resolved `lifecycle` and `readiness` display rows.

## Completion Formatting

### `formatCompletionLabel`

```text
formatCompletionLabel(completion: Pick<DesignDocCompletion, 'total' | 'completed'>): string
```

The function produces the base sign-off caption:

```text
completed/total signed off
```

For example, `completed = 4` and `total = 6` produce `4/6 signed off`.

The function reports counts only. It does not append status, blocker, or waiting-participant information.

### `formatCompletionLabelWithBlockers`

```text
formatCompletionLabelWithBlockers(completion: DesignDocCompletion): string
```

The function first delegates to `formatCompletionLabel`, then appends blocker information only when `openBlocking` is greater than zero:

- `openBlocking = 0`: `4/6 signed off`
- `openBlocking = 1`: `4/6 signed off · 1 blocking`
- `openBlocking = 3`: `4/6 signed off · 3 blocking`

This function uses `openBlocking`, not `blocked`. The distinction matters: a participant can be blocked without representing an open blocking veto, while the caption is specifically intended to identify active blocking sign-offs.

```mermaid
flowchart TD
    Input["Receive Completion"] --> Base["Format Completed And Total"]
    Base --> Blocking{"Open Blocking Greater Than Zero?"}
    Blocking -->|"No"| Plain["Return Base Caption"]
    Blocking -->|"Yes"| Append["Append Blocking Count"]
    Append --> Full["Return Caption With Blockers"]
```

## Component Interaction

The detailed formatter composes the basic formatter rather than duplicating its count format. This keeps the count wording centralized and makes the blocker suffix an optional extension.

```mermaid
sequenceDiagram
    participant Surface as Design Document Surface
    participant Formatter as Utils Design Doc Readiness
    participant Data as Design Document Completion
    Surface->>Formatter: Request completion caption
    Formatter->>Data: Read completed, total, and openBlocking
    Formatter->>Formatter: Build completed/total signed off
    alt Open blocking count is positive
        Formatter->>Formatter: Append blocking count
    else No open blocking count
        Formatter->>Formatter: Keep base caption
    end
    Formatter-->>Surface: Return display caption
```

## Behavioral Reference

| Input condition | Status result | Completion result |
| --- | --- | --- |
| Lifecycle and readiness are present | Lifecycle vocabulary row | Base count or count with blockers |
| Lifecycle is absent and readiness is present | Readiness vocabulary row | Base count or count with blockers |
| Both status rows are absent | `null` | Base count or count with blockers |
| `openBlocking` is zero | Not applicable | No blocker suffix |
| `openBlocking` is positive | Not applicable | Append ` · N blocking` |

The functions do not normalize negative values, clamp counts, singularize `blocking`, or validate that `completed` is no greater than `total`. Those invariants must be established by the producer of `DesignDocCompletion`.

## Integration Guidance

Use `designDocStatusDisplay` whenever a surface needs the canonical status badge input. Do not independently implement lifecycle-versus-readiness precedence in a list, dashboard, detail page, or card.

Use `formatCompletionLabel` when a surface needs only the sign-off count. Use `formatCompletionLabelWithBlockers` when the surface should expose active blocking sign-offs, as indicated by the shared design-document surfaces described by the source file.

A typical integration sequence is:

1. Load or receive a `DesignDoc` object.
2. Use the resolved `lifecycle` and `readiness` fields as the input to `designDocStatusDisplay`.
3. Render the returned `label` and apply its `color_scheme` through the consuming UI component.
4. Pass `completion` to the appropriate completion formatter.
5. Render the returned string without adding another status or blocker suffix.

## Purity And Error Characteristics

The module is synchronous and deterministic:

- It performs no I/O.
- It has no side effects.
- It does not access browser APIs or storage.
- It does not throw for ordinary missing status values; missing status resolves to `null`.
- Its output depends only on the fields read from its arguments.

Because the functions are pure, they can be used in list mapping, derived view models, server-side rendering, and unit tests without setup for providers or network clients.

## Testing Considerations

Tests for this module should focus on observable formatting and precedence:

- Lifecycle status wins over readiness when both exist.
- Readiness is returned when lifecycle is absent.
- `null` is returned when both status values are absent.
- Completion counts are formatted in `completed/total signed off` order.
- A zero `openBlocking` value produces no suffix.
- A positive `openBlocking` value produces the exact ` · N blocking` suffix.
- The detailed formatter preserves the base formatter's wording.
- Unused completion fields do not affect the formatted caption.

## Operational Boundary

The module is presentation logic, not the design-document gate itself. Readiness calculation, participant state transitions, vocabulary resolution, and lifecycle mutations belong to the hub and design-document domain layers. This module should remain small so every display surface can share the same established vocabulary and caption rules.
