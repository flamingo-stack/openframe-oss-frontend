# Fix Disruption Copy

The Fix Disruption Copy module is a server-safe, presentation-oriented vocabulary layer for describing what may happen when an automated fix runs. It gives every product surface the same labels, severity meanings, badge styles, and pre-run sentences for a fix, including security stories, OpenFrame patches, scripts, dialogs, chat records, PDFs, and loading rows.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application through the pinned frontend-core package. The source of truth is [`fix-disruption-copy.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/fix-disruption-copy.ts).

## Purpose and Scope

Fix Disruption Copy separates disruption data from the words used to present it. Callers provide a `FixDisruption` value, and this module supplies deterministic copy for:

- A disruption level: low, medium, or high.
- The level's human-readable meaning.
- A status-badge colour scheme.
- Restart behaviour.
- Whether the fix can be undone.
- A consistently ordered list of labelled facts.
- A compact summary for a run control or dialog.
- A complete sentence for surfaces without a facts table.

The module does not execute fixes, decide whether a fix is safe, calculate downtime, or infer facts from evidence. It formats facts already supplied by the caller and preserves the distinction between product judgment and evidence through the `refs` field on `FixDisruption`, which is not rendered by these helpers.

## Architecture Overview

```mermaid
flowchart TD
    FixData["FixDisruption data"] --> CopyConstants["Disruption and fix copy constants"]
    FixData --> FactMapper["fixDisruptionFacts"]
    FixData --> SummaryBuilder["beforeYouRunSummary"]
    FixData --> SentenceBuilder["beforeYouRunSentence"]
    FormatHelper["lowerFirst"] --> SentenceBuilder
    CopyConstants --> FactMapper
    CopyConstants --> SummaryBuilder
    CopyConstants --> SentenceBuilder
    FactMapper --> ProductSurfaces["Page, PDF, chat, and loading surfaces"]
    SummaryBuilder --> RunSurfaces["Run controls and Fix dialogs"]
    SentenceBuilder --> FullContextSurfaces["Chat records and second checks"]
```

The module is intentionally small and has no runtime service boundary. Its only formatting dependency is `lowerFirst` from the shared format utilities. The domain shape comes from the shared `types/fix-disruption` contract.

## Domain Contract

`FixDisruption` contains the complete set of facts needed to communicate the impact of a fix:

| Field | Meaning | Used by this module |
| --- | --- | --- |
| `level` | Overall disruption severity. | Selects the level label and badge scheme. |
| `restart` | Whether the app, computer, or server restarts. | Selects restart copy. |
| `downtime` | Plain-language description of how long things are down. | Appears in fact lists and full sentences. |
| `mayStopWorking` | Known functionality that may stop working or change. | Appears in fact lists and full sentences. |
| `undo` | Whether the fix can be reversed. | Selects undo copy. |
| `bestTime` | Recommended timing for the fix. | Appears in fact lists and full sentences. |
| `refs` | One-based evidence positions supporting the values. | Retained by the domain object; not rendered here. |

The supported levels are `low`, `medium`, and `high`. Restart values are `none`, `app`, and `computer`; undo values are `yes` and `no`.

## Shared Copy Constants

### Disruption Level Labels

`DISRUPTION_LEVEL_LABELS` maps the three domain values to title-cased labels:

| Level | Label |
| --- | --- |
| `low` | `Low` |
| `medium` | `Medium` |
| `high` | `High` |

`DISRUPTION_LABEL` is the shared heading text `Disruption`.

### Disruption Meanings

`DISRUPTION_LEVEL_MEANINGS` explains the operational implication of each level:

| Level | Meaning |
| --- | --- |
| `low` | Little or no interruption; people keep working. |
| `medium` | A restart or a short break; plan when to do it. |
| `high` | Systems go down, something important may stop working, or it cannot be undone. |

These meanings are explanatory copy. They do not alter the input or perform a second severity assessment.

### Badge Schemes

`DISRUPTION_BADGE` maps levels to the `StatusBadge` colour scheme expected by consuming UI:

| Level | Scheme | Intent |
| --- | --- | --- |
| `low` | `default` | Neutral presentation. |
| `medium` | `orangeSoft` | Indicates meaningful disruption without using the primary warning yellow. |
| `high` | `error` | Signals the strongest operational impact. |

The medium level deliberately uses `orangeSoft`; the source comments reserve warning yellow for the product's primary call to action.

### Restart and Undo Labels

`FIX_RESTART_LABELS` provides the canonical restart descriptions:

| Value | Copy |
| --- | --- |
| `none` | `No restart` |
| `app` | `Restarts the app only` |
| `computer` | `Restarts the computer or server` |

`FIX_UNDO_LABELS` provides the canonical reversibility descriptions:

| Value | Copy |
| --- | --- |
| `yes` | `Can be undone` |
| `no` | `Cannot be undone` |

Keeping these mappings centralized prevents a page, dialog, and chat surface from describing the same fix differently.

## `fixDisruptionFacts`

`fixDisruptionFacts(d)` converts the domain object into an ordered array of `{ label, value }` pairs. The order is defined by `FIX_DISRUPTION_FACT_LABELS` and must remain stable because every supported surface lists these facts in the same order.

The output order is:

1. `Restart` — the value from `FIX_RESTART_LABELS[d.restart]`.
2. `Downtime` — `d.downtime` unchanged.
3. `May stop working` — `d.mayStopWorking` unchanged.
4. `Undo` — the value from `FIX_UNDO_LABELS[d.undo]`.
5. `Best time` — `d.bestTime` unchanged.

The function does not lowercase, trim, or otherwise rewrite the three free-text values. This preserves the caller's plain-language wording for table-like surfaces.

```mermaid
flowchart LR
    Input["FixDisruption"] --> Restart["Restart label"]
    Input --> Downtime["Downtime text"]
    Input --> StopWorking["May stop working text"]
    Input --> Undo["Undo label"]
    Input --> BestTime["Best time text"]
    Restart --> OrderedFacts["Ordered fact rows"]
    Downtime --> OrderedFacts
    StopWorking --> OrderedFacts
    Undo --> OrderedFacts
    BestTime --> OrderedFacts
```

### Output Shape

```typescript
[
  { label: 'Restart', value: 'Restarts the computer or server' },
  { label: 'Downtime', value: 'About 10 minutes' },
  { label: 'May stop working', value: 'Nothing expected' },
  { label: 'Undo', value: 'Can be undone' },
  { label: 'Best time', value: 'Out of working hours' },
]
```

The example shows the shape and ordering; actual free-text values come from the input object.

## `beforeYouRunSummary`

`beforeYouRunSummary(d)` creates a short sentence for a run button, the Fix dialog, or a compact Mingo context. It includes the three facts that most directly determine whether a person should run the fix immediately:

- The overall disruption level.
- The restart behaviour.
- Whether the fix can be undone.

Its template is:

```text
Before you run: <level> disruption, <restart>, <undo>.
```

The level, restart, and undo labels are lowercased for sentence flow. For example, a medium disruption that restarts the computer and can be undone becomes:

```text
Before you run: medium disruption, restarts the computer or server, can be undone.
```

This function intentionally omits downtime, possible post-fix impact, and best time. Those facts remain available through `fixDisruptionFacts` or the complete sentence helper.

## `beforeYouRunSentence`

`beforeYouRunSentence(d)` creates a complete one-line explanation for surfaces that do not place a facts table beside the copy, such as a chat record or a second confirmation check.

Its template is:

```text
Before you run (<level> disruption): <restart>; downtime: <downtime>; may stop working: <impact>; <undo>; best time: <timing>.
```

The function lowercases the canonical restart, level, and undo labels. It passes `downtime`, `mayStopWorking`, and `bestTime` through `lowerFirst`, which:

- Trims surrounding whitespace.
- Removes trailing periods.
- Lowercases the initial letter for ordinary sentence-case text.
- Avoids changing strings that look like acronyms or mixed-case names.

The resulting sentence adds one final period, so caller-provided trailing periods do not create duplicated punctuation.

```mermaid
sequenceDiagram
    participant Surface as "Product surface"
    participant Sentence as "beforeYouRunSentence"
    participant Labels as "Copy maps"
    participant Format as "lowerFirst"
    Surface->>Sentence: "Pass FixDisruption"
    Sentence->>Labels: "Resolve level, restart, and undo"
    Sentence->>Format: "Normalize free-text fact starts"
    Format-->>Sentence: "Sentence-safe fact text"
    Sentence-->>Surface: "Return complete pre-run sentence"
```

## End-to-End Processing Flow

```mermaid
flowchart TD
    Start["Product receives fix facts"] --> Validate["Use FixDisruption contract"]
    Validate --> ChooseSurface{{"Which surface?"}}
    ChooseSurface -->|"Table or card"| Facts["Call fixDisruptionFacts"]
    ChooseSurface -->|"Compact run context"| Summary["Call beforeYouRunSummary"]
    ChooseSurface -->|"Full text without a table"| Sentence["Call beforeYouRunSentence"]
    Facts --> Render["Render canonical labels and caller text"]
    Summary --> Render
    Sentence --> Render
    Render --> End["Reader decides when to run the fix"]
```

The module's design keeps decision-making with the reader and the calling product. It communicates impact consistently but does not approve, schedule, execute, or undo a fix.

## Integration Guidance

### Choose the Appropriate Helper

| Surface need | Recommended API | Why |
| --- | --- | --- |
| Reusable rows or a facts table | `fixDisruptionFacts` | Preserves the canonical five-row order. |
| Short text beneath a run action | `beforeYouRunSummary` | Shows level, restart, and reversibility without overwhelming the action. |
| A standalone paragraph or chat record | `beforeYouRunSentence` | Includes all five operational facts in one sentence. |
| A badge or explanatory legend | `DISRUPTION_BADGE`, `DISRUPTION_LEVEL_LABELS`, `DISRUPTION_LEVEL_MEANINGS` | Keeps visual and explanatory severity semantics consistent. |

### Preserve the Contract

Callers should provide plain-language values for `downtime`, `mayStopWorking`, and `bestTime`. The formatting functions intentionally do not interpret or rewrite those values beyond sentence-start normalization in `beforeYouRunSentence`.

Callers should also preserve the domain values rather than duplicating the displayed strings. Use the maps in this module for labels so that future copy changes remain centralized.

### Keep Evidence Separate

`refs` identifies evidence positions supporting the disruption facts, but the copy helpers do not render those positions. A surface that displays evidence should handle citations separately while using this module for the human-readable facts.

## Dependency and Delivery Context

This module belongs to the `openframe-frontend-core` utility layer of the OpenFrame OSS Library. OpenFrame OSS Frontend consumes that library as `@flamingo-stack/openframe-frontend-core` at the pinned package reference recorded for the application. The module therefore runs in the web application's JavaScript or TypeScript surfaces, while remaining independent of browser APIs and suitable for server-side rendering or other non-browser presentation paths.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] --> Artifact["openframe-frontend-core artifact"]
    Artifact --> Module["Fix Disruption Copy"]
    Module --> Frontend["OpenFrame OSS Frontend web app"]
    Frontend --> Surfaces["Stories, patches, scripts, dialogs, chat, and PDFs"]
```

## Operational Invariants

- The five fact labels remain in the order `Restart`, `Downtime`, `May stop working`, `Undo`, `Best time`.
- Every supported disruption level has a label, meaning, and badge scheme.
- Every supported restart and undo value has canonical copy.
- Summary copy includes level, restart, and undo status.
- Full-sentence copy includes all five operational facts.
- Free-text facts are not silently replaced with guessed values.
- The module remains formatting-only and does not run or authorize fixes.

## Source Reference

- [Fix Disruption Copy source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/fix-disruption-copy.ts)
