# Chat Usage

The Chat Usage module is the read-only presentation and calculation layer for Mingo token consumption. It combines company-level allowance and balance data with the active chat's context usage, compaction boundary, and last-reply token breakdown. The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

The module deliberately separates pure usage calculations from React presentation. This lets the chat usage panel, token counter, and host data adapters share the same threshold and formatting rules without producing conflicting values.

## Module Scope

The module contains two source files from the OpenFrame OSS Library:

| Source file | Responsibility | Key exports |
| --- | --- | --- |
| [`chat-usage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/usage/chat-usage.ts) | Pure data model, threshold logic, context classification, and number formatting | `ChatUsagePanelData`, `ChatUsageTone`, `reportedCompactionThreshold`, `compactionThresholdOf`, `contextRatio`, `chatContextTone`, `formatTokensFull`, `formatTokensShort`, `formatUsd` |
| [`chat-usage-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b/openframe-frontend-core/src/components/chat/usage/chat-usage-panel.tsx) | Client-side read-only panel and progress-bar presentation | `ChatUsagePanel`, `CHAT_USAGE_TONE_COLOR` |

The module does not fetch billing or dialog data itself. A host builds `ChatUsagePanelData` from billing records and chat metadata, then passes the result to `ChatUsagePanel`.

## Architecture Overview

```mermaid
flowchart LR
    Host["Web application host"] --> Data["ChatUsagePanelData"]
    Billing["Billing data"] --> Data
    Dialog["Dialog token usage"] --> Data
    Data --> Rules["Pure usage functions"]
    Rules --> Panel["ChatUsagePanel"]
    Rules --> Counter["Chat token counter"]
    Panel --> Allowance["Free token allowance"]
    Panel --> Balance["Current AI balance"]
    Panel --> Context["Chat context and compaction"]
    Panel --> Breakdown["Last reply breakdown"]
```

The host remains responsible for data acquisition and business-specific balance tone. The shared functions are responsible for interpreting values once supplied, including handling unknown values without converting them to misleading zeroes.

## Data Contract

`ChatUsagePanelData` has four logical sections:

### Free Token Allowance

`free` is either `null` or an object containing `used` and `total` token counts for the current period. The panel displays this as a short value pair such as `12.4K / 100K` and renders a progress bar. If the total is not positive, progress is treated as zero.

### Current AI Balance

`balance` is either `null` or an object containing:

- `tokens`, the remaining prepaid token balance.
- `usd`, the monetary value of that balance.
- `tone`, supplied by the host and mapped to `default`, `warning`, or `error` styling.

The panel does not derive the balance tone. This keeps billing policy outside the reusable presentation component.

### Chat Context

`context` contains `used`, `limit`, and an optional `compactionThreshold`:

- `used` is the number of tokens currently held by the chat context.
- `limit` is the model or environment context budget.
- `compactionThreshold` is the backend-reported fraction at which memory compaction occurs.

The values may be `null` while a new chat has no reply, the backend has not reported a budget, or an older backend does not report the compaction ratio.

### Last Reply Breakdown

`breakdown` is either `null` or a four-part token record:

- `input`
- `cacheRead`
- `cacheWrite`
- `output`

The source contract states that these values add up to `context.used` when reported. The panel displays an em dash for an unavailable breakdown rather than treating missing data as zero.

## Context Classification

The context functions use a ratio of used tokens to the positive context limit. The calculation is intentionally conservative about invalid input.

```mermaid
flowchart TD
    Start["Context values received"] --> Valid["Are used and limit numeric?"]
    Valid -->|"No"| Default["Use default tone and unknown display"]
    Valid -->|"Yes"| Limit["Is limit positive and used non-negative?"]
    Limit -->|"No"| Default
    Limit -->|"Yes"| Ratio["Calculate used divided by limit"]
    Ratio --> Threshold["Resolve compaction threshold"]
    Threshold --> Error["Ratio above threshold"]
    Threshold --> Warning["Ratio within ten points before threshold"]
    Threshold --> Normal["Ratio below warning band"]
    Error --> Red["Error tone"]
    Warning --> Yellow["Warning tone"]
    Normal --> Blue["Default tone"]
```

### Reported Threshold Validation

`reportedCompactionThreshold` accepts only numeric values in the interval `(0, 1]`. Invalid, missing, zero, negative, or greater-than-one values become `null`. The panel then displays an unknown compaction point instead of claiming that the environment compacts at a known percentage.

`compactionThresholdOf` provides a calculation fallback of `0.75`, represented by `DEFAULT_COMPACTION_THRESHOLD`. This fallback is used for color classification only. The panel's explanatory label uses `reportedCompactionThreshold`, so an unreported backend threshold is shown as `—` rather than as an asserted 75% boundary.

### Warning and Error Boundaries

`CONTEXT_WARNING_LEAD` is `0.1`. Therefore:

- The default tone applies below ten percentage points before compaction.
- The warning tone applies from that lead-in boundary through the compaction threshold.
- The error tone applies only when usage is above the compaction threshold.
- Usage exactly at the threshold remains warning, because compaction is described as firing when usage is greater than the threshold.

Comparisons use rounded basis points, or one ten-thousandth of a ratio. This prevents floating-point representation differences from changing a boundary result such as exactly 65%.

## Formatting Rules

The formatting functions produce the strings used by the panel and can also be reused by a token counter.

### Full Token Values

`formatTokensFull` rounds a count to the nearest whole token and applies English thousands separators. For example, `12840` becomes `12,840`.

### Short Token Values

`formatTokensShort` clamps negative values to zero, floors the count, and uses at most one decimal place:

| Range | Suffix |
| --- | --- |
| Below `1,000` | No suffix |
| `1,000` through below `1,000,000` | `K` |
| `1,000,000` through below `1,000,000,000` | `M` |
| `1,000,000,000` and above | `B` |

The value is rounded down before abbreviation so a partially spent allowance does not appear to have reached its total prematurely. A small positive balance also remains visible instead of becoming `0M`, `0K`, or another misleading rounded value.

### Monetary Values

`formatUsd` clamps negative amounts to zero and formats the result with a dollar sign, thousands separators, and exactly two decimal places. For example, `38.4` becomes `$38.40`.

## Panel Presentation

`ChatUsagePanel` is a client component with the following public shape:

```typescript
interface ChatUsagePanelProps {
  data: ChatUsagePanelData;
  className?: string;
}
```

The root is an accessible group labelled `Usage` and marks the panel with the Mingo accent. It is divided into three visual sections.

### Free AI Tokens Section

The first section contains:

1. A label row for the used and total free-token grant.
2. A segmented progress bar.
3. Loading skeletons for company figures when `companyLoading` is true or when the surrounding loading scope is active.

The progress percentage is `(used / total) * 100` when a free grant exists and its total is positive. Otherwise, the bar receives zero progress while the value itself remains unknown when the grant is unavailable.

### Current AI Balance Section

The second section renders the current prepaid balance and its USD equivalent. Its row class is selected from the balance tone. If no balance is available, the value is shown as `—` and the default tone is used.

### Chat Context Section

The third section contains:

1. The current context usage and limit using full token formatting.
2. A segmented progress bar using the resolved context tone.
3. A secondary track color that distinguishes the context budget.
4. A dimmed track boundary when a valid backend compaction threshold is reported.
5. The statement `Mingo compacts chat memory at ...`.
6. The input, cache-read, cache-write, and output breakdown rows.

The context progress bar uses zero progress when the ratio is unknown. This is a visual fallback only; the accompanying values remain `—` so the UI does not imply that the chat has no usage.

## Loading and Unknown-State Behavior

The module distinguishes unavailable data from numeric zero:

- `null` free or balance data displays `—`.
- `null` context values display `—` and produce a default tone.
- An invalid context limit does not produce a ratio.
- A missing breakdown displays `—` for each breakdown row.
- Company-level values can show skeletons while the initial billing read is in progress.
- Context values do not use the company loading flag because they come from the dialog state.

This behavior is important for a new chat and for partial backend responses. It prevents the panel from presenting incomplete data as settled billing or usage information.

## Component Relationships

```mermaid
classDiagram
    class ChatUsagePanelData {
        free
        balance
        companyLoading
        context
        breakdown
    }
    class ChatUsagePanel {
        data
        className
        renders usage sections
    }
    class UsageFunctions {
        reportedCompactionThreshold()
        compactionThresholdOf()
        contextRatio()
        chatContextTone()
        formatTokensFull()
        formatTokensShort()
        formatUsd()
    }
    ChatUsagePanelData --> ChatUsagePanel : supplied by host
    ChatUsagePanel --> UsageFunctions : calculates and formats
    UsageFunctions --> ChatUsagePanel : shared display values
```

The panel imports the pure functions from the same usage module. This arrangement avoids duplicating threshold, ratio, and formatting logic in the React component.

## Integration Guidance

When integrating the module into a host screen:

1. Build `ChatUsagePanelData` from the host's billing and dialog sources.
2. Preserve unknown values as `null`; do not substitute zero before passing them to the panel.
3. Pass the backend compaction ratio when it is known and valid.
4. Compute balance tone in the host according to the billing policy.
5. Reuse the pure functions for any token counter or context ring so its color and labels match the panel.
6. Keep the panel read-only. It reports usage and does not mutate allowances, balances, dialog history, or compaction state.

## Dependency and Delivery Context

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded for the application. The documented source files belong to that library rather than to this repository, so implementation changes should be reviewed against the linked library revision and the consuming web application.

The panel relies on shared library primitives for class composition, loading scope, skeleton text, and segmented progress presentation. Those primitives are presentation dependencies; billing and chat data acquisition remain outside the module boundary.

## Source References

- [`chat-usage-panel.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/usage/chat-usage-panel.tsx)
- [`chat-usage.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/usage/chat-usage.ts)
