# Chat Usage Utils

The Chat Usage Utils module is the pure calculation layer behind chat token usage presentation. It converts raw context and billing values into stable ratios, severity tones, token labels, and currency labels. The module is supplied by the OpenFrame OSS Library package and runs inside this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

Source implementation: [Chat Usage Utils source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/usage/chat-usage.ts).

## Purpose and Scope

Chat Usage Utils centralizes the numbers and display rules used by the chat Usage panel and the token-counter ring. Its primary design goal is consistency: the panel, counter, and host code use the same threshold, ratio, tone, and formatting functions rather than maintaining separate approximations.

The module is deliberately presentation-oriented and side-effect free. It does not fetch usage, calculate billing balances, persist state, or decide how a host obtains model metadata. Hosts provide the usage data, and this module validates, classifies, and formats it.

## Module Architecture

```mermaid
flowchart LR
    Host["Chat host"] --> UsageData["Chat usage data"]
    UsageData --> Ratio["contextRatio"]
    UsageData --> Threshold["reportedCompactionThreshold"]
    Threshold --> Effective["compactionThresholdOf"]
    Ratio --> Tone["chatContextTone"]
    Effective --> Tone
    UsageData --> TokenFormat["Token formatters"]
    UsageData --> CurrencyFormat["Currency formatter"]
    Ratio --> Panel["Chat Usage panel"]
    Tone --> Panel
    TokenFormat --> Panel
    CurrencyFormat --> Panel
    Tone --> Counter["Token counter ring"]
```

The module's direct consumers are expected to include the Chat Usage panel and the token counter. The adjacent Chat Usage module contains the panel component, while the broader chat component and type modules provide the UI and data contracts that consume the results.

## Core Data Contract

`ChatUsagePanelData` describes the complete input model expected by the Usage panel:

| Field | Shape | Meaning |
| --- | --- | --- |
| `free` | `{ used: number; total: number } \| null` | Free-grant usage for the current period. `null` means the value is not known yet. |
| `balance` | `{ tokens: number; usd: number; tone: ChatUsageTone } \| null` | Prepaid token balance, its currency value, and the host-selected balance tone. |
| `companyLoading` | `boolean` | Optional first-load state for company-level usage rows. |
| `context` | `{ used: number \| null; limit: number \| null; compactionThreshold?: number \| null }` | Current chat context usage, model budget, and backend-reported compaction share. |
| `breakdown` | `{ input: number; cacheRead: number; cacheWrite: number; output: number } \| null` | Token counts by category for the last reply, or `null` when the backend does not report a breakdown. |

Unknown values remain `null` rather than being converted to zero. This lets the panel render an em dash or loading state instead of presenting an invented usage value.

## Context Ratio and Compaction Thresholds

### `reportedCompactionThreshold`

`reportedCompactionThreshold(threshold)` accepts a backend threshold only when it is a number in the interval `(0, 1]`. Invalid values, zero, negative numbers, values greater than one, `null`, and `undefined` all return `null`.

This distinction matters because an absent threshold is not necessarily the same as a backend value of zero. The function explicitly represents an unreported or unusable threshold as `null`.

### `compactionThresholdOf`

`compactionThresholdOf(threshold)` returns the validated backend threshold when one exists. Otherwise, it returns `DEFAULT_COMPACTION_THRESHOLD`, which is `0.75`.

The default is used only to make the visual tone calculable. The implementation notes that the panel does not write this default back to the environment because deployed environments may compact at a different ratio. Consequently, a threshold that was not reported can be displayed as unknown while the color calculation still has a safe fallback.

### `contextRatio`

`contextRatio(used, limit)` returns `used / limit` when both values are numbers, the limit is greater than zero, and the used value is non-negative. It returns `null` when the input is incomplete or invalid.

This validation prevents common display errors:

- A missing reply or missing model budget does not appear as `0%`.
- A zero or negative budget cannot produce an infinite or misleading ratio.
- Negative usage is rejected instead of producing a reassuring but invalid tone.

```mermaid
flowchart TD
    Start["Context inputs"] --> ValidNumbers{{"Used and limit are numbers?"}}
    ValidNumbers -->|"No"| Unknown["Return null"]
    ValidNumbers -->|"Yes"| ValidLimit{{"Limit is greater than zero and used is non-negative?"}}
    ValidLimit -->|"No"| Unknown
    ValidLimit -->|"Yes"| Divide["Return used divided by limit"]
```

## Context Tone Classification

`chatContextTone(used, limit, threshold)` maps context occupancy to one of three `ChatUsageTone` values:

| Condition | Tone | Interpretation |
| --- | --- | --- |
| Usage or budget is unknown or invalid | `default` | No reliable warning can be shown. |
| Ratio is below `threshold - 0.1` | `default` | The chat is comfortably below compaction. |
| Ratio is at least `threshold - 0.1` and no greater than `threshold` | `warning` | The user is within the ten-point lead-in window. |
| Ratio is greater than `threshold` | `error` | The chat has passed the compaction point. |

`CONTEXT_WARNING_LEAD` is `0.1`, representing ten percentage points before compaction. The implementation compares rounded basis points rather than raw floating-point values. This makes boundary behavior deterministic: a ratio exactly at the warning boundary is treated as warning even if binary floating-point arithmetic would otherwise represent the subtraction slightly below the intended value.

At exactly the compaction threshold, the tone remains `warning`. The error tone begins only when the context ratio is greater than the threshold, matching the documented behavior that compaction fires when the chat holds more than the threshold.

```mermaid
flowchart TD
    Inputs["Used, limit, threshold"] --> Ratio["Calculate context ratio"]
    Ratio --> Known{{"Ratio is known?"}}
    Known -->|"No"| Default["default tone"]
    Known -->|"Yes"| Effective["Resolve reported threshold or 0.75"]
    Effective --> Past{{"Ratio is greater than threshold?"}}
    Past -->|"Yes"| Error["error tone"]
    Past -->|"No"| Near{{"Ratio is at least threshold minus 0.1?"}}
    Near -->|"Yes"| Warning["warning tone"]
    Near -->|"No"| Default
```

## Token Formatting

### `formatTokensFull`

`formatTokensFull(count)` rounds to the nearest whole token and formats the result using the `en-US` locale. For example, `12840` becomes `12,840`.

This is intended for detailed usage figures, where the full magnitude is useful and compact suffixes would hide information.

### `formatTokensShort`

`formatTokensShort(count)` produces the compact notation used for company-level figures:

- Values from thousands use `K`.
- Values from millions use `M`.
- Values from billions use `B`.
- Values below one thousand remain whole numbers.

The function first clamps negative values to zero and floors the input. Compact values are rounded down to one decimal place. Rounding down prevents a spent amount from visually reaching its total too early, such as displaying `9.9M / 10M` instead of `10M / 10M` before the total has actually been reached. It also ensures that a small positive balance does not become a misleading `0M` or `0K`.

Examples of the intended output include:

| Input category | Output style |
| --- | --- |
| `842` | `842` |
| `3,240` | `3.2K` |
| `9,950,000` | `9.9M` |
| `1,000,000,000` | `1B` |

The internal `trimDecimal` helper applies locale formatting with at most one fractional digit and is not part of the public module API.

## Currency Formatting

`formatUsd(amount)` clamps negative amounts to zero and formats the result as US currency with exactly two decimal places and comma separators. Examples include `$38.40` and `$1,000,000.00`.

The formatter is intentionally deterministic and does not perform currency conversion, rounding policy selection, or billing validation. The caller is responsible for supplying the amount in US dollars.

## Processing Flow

The normal rendering flow is:

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Utils as Chat Usage Utils
    participant Panel as Usage panel
    participant Counter as Token counter
    Host->>Utils: Provide context, threshold, token, and USD values
    Utils->>Utils: Validate threshold and context inputs
    Utils->>Utils: Calculate ratio and tone
    Utils->>Utils: Format tokens and currency
    Utils-->>Panel: Return display-ready values
    Utils-->>Counter: Return context tone
    Panel-->>Host: Render usage state
```

For an initial load, the host can provide `null` for unknown usage and set `companyLoading`. The utility functions preserve that uncertainty: `contextRatio` returns `null`, `chatContextTone` returns `default`, and the panel can choose its loading or em-dash treatment without the utility layer fabricating data.

## API Reference

| Export | Parameters | Return value | Responsibility |
| --- | --- | --- | --- |
| `reportedCompactionThreshold` | `number \| null \| undefined` | `number \| null` | Validate a backend-reported compaction share. |
| `compactionThresholdOf` | `number \| null \| undefined` | `number` | Select a valid threshold or the `0.75` fallback. |
| `contextRatio` | `used`, `limit` | `number \| null` | Calculate a safe context-to-budget ratio. |
| `chatContextTone` | `used`, `limit`, optional threshold | `ChatUsageTone` | Classify context occupancy as default, warning, or error. |
| `formatTokensFull` | `count: number` | `string` | Render a full token count with grouping separators. |
| `formatTokensShort` | `count: number` | `string` | Render a compact, downward-rounded token count. |
| `formatUsd` | `amount: number` | `string` | Render a non-negative US dollar amount with two decimals. |

The module also exports the `ChatUsageTone` union and `ChatUsagePanelData` interface, plus the constants `DEFAULT_COMPACTION_THRESHOLD` and `CONTEXT_WARNING_LEAD`.

## Integration Guidance

- Use `contextRatio` instead of dividing context values directly when either value may be unavailable.
- Pass the backend threshold through `reportedCompactionThreshold` or `chatContextTone`; do not duplicate threshold validation in a UI component.
- Treat `null` usage as unknown, not as zero.
- Use `formatTokensFull` for detailed chat context and breakdown values.
- Use `formatTokensShort` for compact company grant and balance figures.
- Use `formatUsd` for dollar display only; it does not validate billing data.
- Keep tone decisions in this module so the Usage panel and token-counter ring cannot drift at threshold boundaries.

## Dependency Boundaries

Chat Usage Utils depends only on standard TypeScript and locale-number formatting. It has no network, storage, React, NATS, or browser lifecycle dependency. The surrounding chat system supplies its inputs through the chat usage types and renders the results through the Chat Usage panel and other chat UI components.

At runtime, the module is consumed from the OpenFrame OSS Library artifact pinned by this repository. The frontend application owns orchestration and data acquisition, while the library owns these reusable usage rules. This boundary keeps billing and chat transport concerns outside the formatting and classification functions.

## Testing Considerations

Tests for this module should emphasize boundary behavior and invalid input handling:

1. Accept thresholds strictly above zero and at most one.
2. Fall back to `0.75` for absent or invalid thresholds.
3. Return `null` for missing values, non-positive limits, or negative usage.
4. Keep the exact threshold at `warning` and move to `error` only above it.
5. Treat the ten-point lead-in boundary as `warning`.
6. Verify locale separators and two-decimal currency formatting.
7. Verify compact token values floor rather than round up.
8. Verify negative token and dollar values clamp to zero.

These cases protect both visual consistency and the semantic distinction between unknown usage and zero usage.
