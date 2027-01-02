# Chat Usage

The Chat Usage module provides the read-only usage summary displayed alongside an AI chat. It presents free-token consumption, the current AI balance, chat-context utilization, the memory-compaction threshold, and the most recent reply's token breakdown.

The module is implemented by `ChatUsagePanel` in the OpenFrame OSS Library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The panel is presentational: callers provide already-resolved usage data, while the panel derives display ratios, tone states, labels, and progress-bar values.

Source implementation: [Chat Usage Panel](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/usage/chat-usage-panel.tsx)

## Responsibilities

The module has four primary responsibilities:

- Render the free AI-token allowance and its progress bar.
- Render the current prepaid AI balance, including its tone and formatted currency value.
- Render chat-context usage and visually identify the region near or beyond memory compaction.
- Render the last-reply token breakdown for input, cache reads, cache writes, and output tokens.

It intentionally does not fetch usage data, mutate account state, submit chat messages, or perform compaction. Those concerns belong to the surrounding chat state and transport layers.

## Architecture Overview

`ChatUsagePanel` sits at the presentation boundary of the chat subsystem. The host chat experience supplies a `ChatUsagePanelData` value. The panel uses utility functions from the Chat Usage utilities to normalize context values and format numeric output, then delegates visual progress rendering to the shared `ProgressBar` component.

```mermaid
flowchart LR
    HostChat["Host Chat Experience"] --> UsageData["ChatUsagePanelData"]
    UsageData --> Panel["ChatUsagePanel"]
    Panel --> UsageUtils["Chat Usage Utilities"]
    Panel --> Progress["ProgressBar"]
    Panel --> Loading["Loading Scope and Skeleton"]
    Panel --> UsageView["Read-Only Usage View"]
```

The source component is part of the OpenFrame OSS Library rather than an application-local implementation. The frontend application supplies runtime data and composes the panel into its chat UI.

## Component Surface

### Chat Usage Panel

`ChatUsagePanel` is a public React component with the following surface:

```typescript
function ChatUsagePanel(props: {
  data: ChatUsagePanelData;
  className?: string;
}): React.ReactElement;
```

- `data` contains the free allowance, balance, context state, loading state, and token breakdown used by the view.
- `className` is optional and is merged with the panel's root classes through the shared `cn` utility.
- The root element exposes `role="group"` and the accessible label `Usage`.
- The root sets `data-accent="mingo"`, allowing the design system to apply Mingo's cyan accent where appropriate.

The module also exports `CHAT_USAGE_TONE_COLOR`, a mapping from usage tone to CSS color token:

- `default` uses `var(--color-accent-primary)`.
- `warning` uses `var(--color-warning)`.
- `error` uses `var(--color-error)`.

## Data Model

The exact `ChatUsagePanelData` declaration is owned by the library's Chat Usage types. The panel's implementation establishes the following consumed shape:

```typescript
type ChatUsagePanelData = {
  free: {
    used: number;
    total: number;
  } | null;
  balance: {
    tokens: number;
    usd: number;
    tone?: "default" | "warning" | "error";
  } | null;
  companyLoading: boolean;
  context: {
    used: number | null | undefined;
    limit: number | null | undefined;
    compactionThreshold?: number | null;
  };
  breakdown?: {
    input: number | null;
    cacheRead: number | null;
    cacheWrite: number | null;
    output: number | null;
  } | null;
};
```

The shape above is a documentation-oriented summary of the fields read by `ChatUsagePanel`; the library's exported type remains authoritative.

### Missing And Loading Values

The panel distinguishes loading, missing, and invalid values:

- Company-level values use `companyLoading` to show `TextLineSkeleton` placeholders for the free-token and balance rows.
- Missing values are displayed as an em dash (`—`).
- Invalid context values do not produce a guessed ratio or compaction threshold.
- A missing context ratio produces an empty context progress bar rather than a misleading percentage.
- A missing breakdown value is shown as an em dash in its individual row.

## Rendered Sections

The panel is divided into three sections separated by design-system border lines.

### Free AI Tokens

The first section contains:

- The label `Free AI Tokens`.
- A compact used-versus-total value, such as `12.5K / 100K`.
- A segmented progress bar.

The percentage is calculated as `used / total * 100` when a free-token record exists. If the total is not greater than zero, the progress value is `0`. This section always uses the default usage color and does not inherit the balance tone.

### Current AI Balance

The second section contains:

- The label `Current AI Balance`.
- A compact token count followed by a USD amount, for example `250K ($12.50)`.
- A tone-dependent background and text treatment.

The balance tone defaults to `default` when no balance or tone is available. The tone controls both the section styling and, through the exported color map, the visual language used by usage indicators.

### Chat Context

The third section contains:

- The label `Chat Context`.
- Full-format used and limit token counts.
- A context progress bar.
- A compaction note such as `Mingo compacts chat memory at 80%`.
- Four last-reply token rows: `Input`, `Cache Read`, `Cache Write`, and `Output`.

The context bar uses the current context tone and a secondary accent track. If a valid compaction threshold is available, the bar dims its track from that threshold onward. The panel does not display a fabricated threshold when the backend has not reported one.

## Usage Tone Behavior

Context tone is calculated from context utilization and the reported compaction threshold:

1. Invalid or unavailable `used` and `limit` values produce the `default` tone.
2. A valid ratio above the compaction threshold produces `error`.
3. A valid ratio within the warning lead-in before compaction produces `warning`.
4. Lower utilization remains `default`.

The comparison is performed using basis-point precision by the utility layer, which avoids unstable tone changes caused by small floating-point differences. The panel itself only consumes the resulting tone and maps it to CSS tokens.

```mermaid
flowchart TD
    Start["Context Used and Limit"] --> Ratio["Calculate Context Ratio"]
    Ratio --> Valid{{"Ratio Valid?"}}
    Valid -->|"No"| Default["Use Default Tone"]
    Valid -->|"Yes"| Threshold["Resolve Compaction Threshold"]
    Threshold --> Over{{"Ratio Above Threshold?"}}
    Over -->|"Yes"| Error["Use Error Tone"]
    Over -->|"No"| Near{{"Ratio Near Threshold?"}}
    Near -->|"Yes"| Warning["Use Warning Tone"]
    Near -->|"No"| Default
```

## Formatting Rules

The panel delegates formatting to the Chat Usage utilities.

### Token Counts

- `formatTokensShort` floors negative values to zero and abbreviates thousands, millions, and billions using `K`, `M`, and `B` suffixes.
- `formatTokensFull` rounds the value and uses US locale grouping, such as `12,345`.
- Free-token and balance summaries use the short format.
- Context totals and the breakdown rows use the full format.

### Currency

`formatUsd` clamps negative values to zero and formats the amount as US currency with exactly two decimal places, such as `$0.00` or `$12.50`.

### Compaction Threshold

`reportedCompactionThreshold` accepts only numeric values greater than zero and no greater than one. Invalid values become `null`. The panel converts a valid ratio into a rounded percentage for the explanatory note and into a percentage offset for the progress-bar track.

## Data And Rendering Flow

The following flow describes one render cycle. It does not imply that the panel owns any network request.

```mermaid
sequenceDiagram
    participant Host as Host Chat
    participant Panel as ChatUsagePanel
    participant Utils as Chat Usage Utilities
    participant Bar as ProgressBar
    Host->>Panel: Provide usage data
    Panel->>Utils: Resolve ratio, tone, threshold, and labels
    Utils-->>Panel: Derived display values
    Panel->>Bar: Render free-token progress
    Panel->>Bar: Render context progress
    Panel-->>Host: Render read-only usage sections
```

## Component Interaction

The component uses a small set of shared primitives:

| Dependency | Role in Chat Usage |
| --- | --- |
| Chat Usage utilities | Validate context values, calculate ratios and tones, and format token and currency values. |
| `ProgressBar` | Draw the segmented free-token and context bars. |
| `useLoadingScope` | Combines ambient loading state with the explicit company loading flag. |
| `TextLineSkeleton` | Represents free-token and balance values while company-level data is loading. |
| `cn` | Merges caller-provided classes with the panel's layout classes. |

The panel's internal `Section`, `LabelRow`, and `BreakdownRow` helpers keep layout concerns local. They are not part of the public module API.

## Layout And Styling

The panel uses a vertical layout with divided sections. Each section applies consistent horizontal and vertical spacing from the design-system spacing tokens. Numeric values use tabular numerals so changing counts do not cause unnecessary visual jitter.

Progress bars use a fixed visual specification:

- Height: 8 pixels.
- Segment width: 5 pixels.
- Segment gap: 2 pixels.
- The same dimensions are used on mobile and non-mobile layouts.

The context section uses a secondary accent track and optionally dims the track from the compaction threshold. Warning and error balance tones apply both a semantic background token and a semantic text token.

## Operational Behavior

### Loading

The `companyLoading` flag affects the free-token and balance value rows and their associated free-token progress bar. The context section does not use that flag for its labels, because context data is supplied independently. An ambient loading scope can also cause the label rows to show skeletons.

### Read-Only Semantics

There are no buttons, inputs, mutations, or event handlers in the panel. It is safe to mount it in a menu, side panel, or chat header surface where usage should be inspected without changing account or conversation state.

### Accessibility

The root usage group is labeled for assistive technology with `aria-label="Usage"`. Labels and values are presented as paired rows, and progress values are delegated to the shared `ProgressBar` implementation. Consumers should preserve the supplied label structure when wrapping or restyling the component.

## Integration Guidance

When integrating Chat Usage into a chat surface:

1. Resolve account-level free-token and balance data before rendering the panel.
2. Pass `companyLoading` while those account-level values are being fetched.
3. Pass context `used`, `limit`, and `compactionThreshold` as reported by the chat engine or backend.
4. Pass the latest reply's token breakdown when available; use `null` for unavailable categories.
5. Avoid calculating display percentages in the host. The panel and its utility functions own normalization and formatting.
6. Treat the panel as read-only and keep chat sending, history, and transport behavior in the surrounding Chat Engine and chat state modules.

## Failure And Edge Cases

| Condition | Display behavior |
| --- | --- |
| No free-token data | Shows `—` and a zero-progress bar, subject to loading state. |
| Free-token total is zero or negative | Shows the supplied summary but uses zero progress. |
| No balance data | Shows `—` and uses the default balance tone. |
| Invalid context limit | Shows `— / —`, uses zero context progress, and uses the default tone. |
| Negative context used value | Context ratio is invalid and the panel avoids deriving a tone from it. |
| Invalid compaction threshold | Shows `Mingo compacts chat memory at —` and does not dim the track. |
| Missing breakdown value | Shows `—` for that breakdown row. |
| Negative token or USD values | Formatting utilities clamp displayed values to zero where applicable. |

## Testing Considerations

Tests for this module should focus on observable behavior rather than private layout helpers:

- Verify the three section labels and the four breakdown labels.
- Verify loading skeletons appear for free-token and balance values when company loading is active.
- Verify missing values render as em dashes.
- Verify compact token and USD formatting is applied to summaries.
- Verify full token formatting is applied to context totals and breakdown rows.
- Verify default, warning, and error context tones at values below, near, and above the compaction threshold.
- Verify an invalid threshold does not create a dimmed track or a guessed percentage.
- Verify `className` is preserved on the root element.
- Verify the root accessibility role and label remain available.

## Source And Ownership

The implementation and its Chat Usage utilities are published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core`. This frontend repository consumes that library artifact; therefore, changes to the component implementation, utility thresholds, or exported data types should be coordinated with the library version used by the application.
