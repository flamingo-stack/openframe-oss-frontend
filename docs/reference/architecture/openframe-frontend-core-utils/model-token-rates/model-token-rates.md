# Model Token Rates

The Model Token Rates module provides server-safe, shared primitives for describing AI model token exchange rates, estimating token usage from an OpenFrame token balance, calculating USD costs, and presenting model-rate data consistently. It is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact and is used by applications in the OpenFrame OSS Frontend repository.

The implementation is defined in [`model-token-rates.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/model-token-rates.ts).

## Purpose and Scope

Model Token Rates establishes a common vocabulary and calculation layer for AI token pricing:

- `ModelTokenRate` describes the per-model exchange rates and provider metadata.
- `TokenPrice` describes how many OpenFrame tokens are purchased for a USD price.
- `formatTokenRate` turns positive numeric multipliers into compact display values.
- `tokenCost` converts an OpenFrame token count into a USD amount.
- `formatTokenAmount` presents token counts using `K`, `M`, and `B` suffixes.
- `tokensForBalance` estimates how many model tokens a balance can fund.
- `tokenRateProviderLabel` resolves a provider label using host-provided metadata and shared provider defaults.
- `groupTokenRatesByProvider` organizes rates while preserving provider and model order.

The module does not fetch rates, persist balances, select models, or perform billing mutations. It operates on values supplied by a host application or server response.

## Module Architecture

The module is intentionally small and functional. Rate data enters as plain objects, calculation helpers validate their inputs, and presentation helpers return deterministic strings or nullable results.

```mermaid
flowchart LR
    Host["Host Application"] --> RateData["Model Rate Data"]
    RateData --> Types["ModelTokenRate and TokenPrice"]
    Types --> Calculations["Cost and Balance Calculations"]
    Types --> Presentation["Formatting and Provider Presentation"]
    Presentation --> UI["Usage and Pricing UI"]
    Calculations --> UI
    ProviderDefaults["Shared AI Provider Defaults"] --> Presentation
```

### Runtime Dependency

`tokenRateProviderLabel` delegates provider resolution to the shared `aiProvider` utility. That utility first uses an explicitly stated label, then a known provider entry, and finally derives a human-readable label from an unknown provider key. The same provider lookup also supplies a provider icon, although Model Token Rates exposes only the label through this helper.

Known shared provider entries include:

| Provider key | Default label | Default icon |
| --- | --- | --- |
| `ANTHROPIC` | Anthropic | `anthropic-logo-grey` |
| `OPENAI` | OpenAI | `openai-logo-grey` |
| `GOOGLE_GEMINI` | Google Gemini | `gemini-logo-grey` |

Unknown provider keys are not rejected. They receive a derived label from the shared provider utility and can still be grouped and displayed.

## Data Model

### `ModelTokenRate`

`ModelTokenRate` represents the exchange rate for one AI model:

| Field | Type | Meaning |
| --- | --- | --- |
| `modelName` | `string` | Stable model identifier used when no display name is available. |
| `displayName` | `string \| null \| undefined` | Human-facing model name. |
| `providerType` | `string` | Provider key such as `ANTHROPIC`, `OPENAI`, or `GOOGLE_GEMINI`. |
| `providerLabel` | `string \| null \| undefined` | Optional provider label supplied by the host. |
| `providerIcon` | `string \| null \| undefined` | Optional icon-set name supplied by the host. |
| `inputTokenRate` | `number` | OpenFrame tokens charged per input token. |
| `outputTokenRate` | `number` | OpenFrame tokens charged per output token. |
| `cacheReadInputTokenRate` | `number \| null \| undefined` | Optional rate for an input token read from a prompt cache. |

The rates are multipliers, not currency values. For example, an input rate of `1.33` means that one input token consumes `1.33` OpenFrame tokens.

`displayName` is optional because the model identifier is a valid fallback. Provider metadata is also optional because the host may provide only a provider key and allow the shared provider catalog to fill in the label.

### `TokenPrice`

`TokenPrice` defines the conversion basis for OpenFrame tokens:

| Field | Type | Meaning |
| --- | --- | --- |
| `tokens` | `number` | Number of OpenFrame tokens purchased. |
| `price` | `number` | USD price for that token quantity. |

The pair is interpreted as a linear price: `tokens / tokenPrice.tokens * tokenPrice.price`.

### Empty-Value Convention

`TOKEN_RATE_EMPTY` is the em dash `—`. It is returned by formatting helpers when a value cannot be meaningfully displayed, including missing, non-finite, or invalid values. Calculation helpers use `null` instead because callers generally need to distinguish an unavailable calculation from a formatted display placeholder.

## Core Operations

### Formatting Rate Multipliers

`formatTokenRate(value)` returns a compact multiplier with a `×` suffix.

- Values from `0.1` upward are rounded to two decimal places.
- Values below `0.1` use two significant digits so inexpensive rates do not round to zero.
- `null`, `undefined`, non-finite values, and non-positive values return `—`.

Examples:

| Input | Result |
| ---: | --- |
| `5` | `5×` |
| `1.333` | `1.33×` |
| `0.0333` | `0.033×` |
| `0` | `—` |
| `null` | `—` |

The helper is intended for display, not for subsequent arithmetic. Consumers should retain the original numeric rate for calculations.

### Calculating Token Cost

`tokenCost(tokens, tokenPrice)` returns the USD cost of a non-negative OpenFrame token count. It returns `null` when:

- no price object is supplied;
- `tokenPrice.tokens` is not greater than zero;
- `tokenPrice.price` is not greater than zero; or
- `tokens` is negative or otherwise fails the accepted numeric check.

The calculation is:

```text
USD cost = (OpenFrame tokens / priced token quantity) × USD price
```

A zero token count is valid when the price is valid and produces a zero cost.

### Estimating Model Tokens From a Balance

`tokensForBalance(balance, rate)` divides an OpenFrame token balance by a positive model rate. It returns `null` when the rate is absent, non-finite, or non-positive, or when the balance is not greater than zero.

```text
model tokens available = OpenFrame token balance / model token rate
```

This is an estimate for planning or display. Actual usage may differ because a conversation can contain both input and output tokens and may use a separate cache-read rate.

### Formatting Token Counts

`formatTokenAmount(tokens)` rounds a non-negative token count to a whole number and uses the largest applicable unit:

- values below `1,000` remain plain integers;
- thousands use `K`;
- millions use `M`;
- billions use `B`.

The displayed figure uses up to three significant digits. Unit selection occurs after rounding, so a value just below a boundary can be promoted to the next unit. Invalid, negative, missing, or non-finite values return `—`.

Examples:

| Input | Result |
| ---: | --- |
| `850` | `850` |
| `10_000` | `10K` |
| `750_000` | `750K` |
| `1_250_000` | `1.25M` |
| `999_999` | `1M` |
| `null` | `—` |

### Resolving Provider Labels

`tokenRateProviderLabel(providerType, stated)` returns a provider label through `aiProvider`:

1. use the host-stated label when it is truthy;
2. otherwise use the shared label for a known provider key;
3. otherwise derive a readable label from the provider key.

This lets a server provide customized provider wording without losing a useful fallback for older or unknown provider keys.

### Grouping Rates By Provider

`groupTokenRatesByProvider(rates)` returns an array of groups with this shape:

```typescript
{
  providerType: string;
  rates: ModelTokenRate[];
}
```

Grouping has two ordering guarantees:

- providers appear in the order of their first appearance in the input;
- rates within a provider retain their original input order.

The function does not sort, deduplicate, mutate, or validate the rate objects. An empty input returns an empty group list.

## End-to-End Data Flow

The following flow shows how a host can turn server-provided rates into a grouped, presentable pricing view.

```mermaid
flowchart TD
    Server["Server Rate Table"] --> Normalize["Read ModelTokenRate Values"]
    Normalize --> Group["groupTokenRatesByProvider"]
    Group --> Provider["tokenRateProviderLabel"]
    Group --> RateFormat["formatTokenRate"]
    RateFormat --> RateTable["Rate Table"]
    Provider --> RateTable
    Balance["OpenFrame Token Balance"] --> Estimate["tokensForBalance"]
    Estimate --> AmountFormat["formatTokenAmount"]
    AmountFormat --> BalanceView["Balance Estimate"]
    Purchase["TokenPrice"] --> Cost["tokenCost"]
    Usage["Used OpenFrame Tokens"] --> Cost
    Cost --> CostView["USD Cost"]
```

## Process Flow and Validation Behavior

```mermaid
flowchart TD
    Input["Numeric Input"] --> Present{"Value Present and Finite?"}
    Present -->|"No"| Empty["Return Empty Marker or Null"]
    Present -->|"Yes"| Domain{"Valid Domain for Operation?"}
    Domain -->|"No"| Empty
    Domain -->|"Yes"| Compute["Calculate or Round"]
    Compute --> Display["Return Formatted Value or Number"]
```

The return type communicates the failure mode:

- presentation helpers return `TOKEN_RATE_EMPTY`, making invalid values directly renderable;
- calculation helpers return `null`, allowing callers to omit a value, show a loading or unavailable state, or choose another fallback.

## Usage Pattern

The module is most useful when a host keeps raw numeric values separate from display values:

```typescript
import {
  formatTokenAmount,
  formatTokenRate,
  groupTokenRatesByProvider,
  tokenCost,
  tokenRateProviderLabel,
  tokensForBalance,
} from '@flamingo-stack/openframe-frontend-core/utils/model-token-rates';

const groups = groupTokenRatesByProvider(rates);
const providerName = tokenRateProviderLabel(rate.providerType, rate.providerLabel);
const inputRate = formatTokenRate(rate.inputTokenRate);
const available = tokensForBalance(balance, rate.inputTokenRate);
const availableLabel = formatTokenAmount(available);
const cost = tokenCost(usedTokens, tokenPrice);
```

The exact package export path may be adapted by the consuming application’s bundler or barrel exports. The source implementation and public symbols are maintained in the OpenFrame OSS Library.

## Integration Boundaries

### OpenFrame OSS Library

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend consumes that artifact at the pinned package URL recorded for this repository's dependency graph. The library supplies both Model Token Rates and the `aiProvider` utility used for provider fallback behavior.

### Host Server or Chat Source

The host supplies the model-rate table and can include display names, provider labels, and provider icons. Because the rate interface is server-safe, the same shape can be used in server-rendered metadata, chat-source responses, and client-side pricing views without introducing client-only dependencies.

### Presentation Layer

The presentation layer should use the formatting helpers for user-facing text and retain the numeric fields for calculations. It should not parse strings such as `1.33×`, `10K`, or `1.25M` back into numbers.

## Design Constraints and Edge Cases

- Rates must be positive for `formatTokenRate` and `tokensForBalance` to produce a value.
- A valid `TokenPrice` requires positive token quantity and positive USD price.
- `tokenCost` accepts zero tokens and returns zero when the price basis is valid.
- `formatTokenAmount` accepts zero and displays it as `0`.
- Missing optional provider metadata does not prevent grouping or labeling.
- Unknown provider keys remain usable and receive a derived provider label.
- Grouping preserves source order and therefore does not provide alphabetical or price ordering.
- Formatted strings are display artifacts and should not be used as calculation inputs.

## Maintenance Guidance

When changing this module, preserve the distinction between data, calculations, and display:

1. Extend `ModelTokenRate` only when the additional field represents shared server-to-host rate data.
2. Keep numeric calculations based on raw numbers rather than formatted strings.
3. Preserve `null` for unavailable calculations and `TOKEN_RATE_EMPTY` for unavailable display values unless the consuming contract changes intentionally.
4. Add boundary tests around `0.1` for rate formatting and around `1,000`, `1,000,000`, and `1,000,000,000` for token amount formatting.
5. Verify provider fallback behavior for known keys, stated labels, and unknown keys.
6. Verify that grouping retains both first-seen provider order and within-provider rate order.

## Summary

Model Token Rates is the shared pricing and presentation layer for AI token usage. It defines a compact model-rate contract, provides safe cost and balance estimates, formats rates and token quantities for interfaces, resolves provider labels consistently, and groups models without changing their source order. Its server-safe design allows OpenFrame hosts and frontend surfaces to use the same rate semantics across pricing, balance, and usage views.
