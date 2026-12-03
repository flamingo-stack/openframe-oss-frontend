# Utils Model Token Rates

The Utils Model Token Rates module provides the shared, server-safe rules for describing AI model exchange rates, estimating model-token capacity from an OpenFrame token balance, calculating token prices, and presenting token-related values consistently. It is implemented in the `openframe-oss-lib` repository and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package.

Source: [model-token-rates.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/model-token-rates.ts)

## Module Role

The module is a pure utility layer. It does not fetch rates, persist balances, or call a billing service. Instead, it accepts rate and pricing data supplied by a host application and applies shared validation, grouping, formatting, and arithmetic rules.

Its responsibilities are:

- Define the shape of one model's input, output, and optional cache-read rates.
- Normalize provider labels through the shared AI-provider registry.
- Preserve host-provided rate ordering while grouping models by provider.
- Convert OpenFrame token balances into estimated model-token capacity.
- Convert token quantities into USD estimates when a valid token price is available.
- Format rates and token quantities for compact display.
- Represent unavailable or invalid display values with an em dash.

## Architecture Overview

The module sits between host-provided model metadata and UI or server-rendered presentation. Provider fallback behavior is delegated to the sibling `ai-providers` utility in the same library source package.

```mermaid
flowchart LR
    Host["Host rate data"] --> Shape["ModelTokenRate"]
    Shape --> Group["groupTokenRatesByProvider"]
    Shape --> Provider["tokenRateProviderLabel"]
    Shape --> Math["Balance and cost calculations"]
    Math --> Balance["tokensForBalance"]
    Math --> Cost["tokenCost"]
    Shape --> Display["Formatting functions"]
    Display --> Rate["formatTokenRate"]
    Display --> Amount["formatTokenAmount"]
    Provider --> Registry["aiProvider and AI_PROVIDERS"]
    Group --> Consumer["Model-rate table or metadata"]
    Balance --> Consumer
    Cost --> Consumer
    Rate --> Consumer
    Amount --> Consumer
```

## Core Data Model

### Model Token Rate

`ModelTokenRate` describes the rate for one model:

| Field | Type | Meaning |
| --- | --- | --- |
| `modelName` | `string` | Model identifier used by the host. |
| `displayName` | `string \| null \| undefined` | Human-readable model name. The model identifier is the fallback when this is absent. |
| `providerType` | `string` | Provider key, such as `ANTHROPIC`, `OPENAI`, or `GOOGLE_GEMINI`. Unknown keys are supported. |
| `providerLabel` | `string \| null \| undefined` | Optional provider name supplied by the host. |
| `providerIcon` | `string \| null \| undefined` | Optional provider icon name supplied by the host. |
| `inputTokenRate` | `number` | OpenFrame tokens charged for one input token. |
| `outputTokenRate` | `number` | OpenFrame tokens charged for one output token. |
| `cacheReadInputTokenRate` | `number \| null \| undefined` | Optional charge for one input token read from the prompt cache. |

The rate values are multipliers, not prices in USD. For example, a rate of `1.33` means that one model token consumes `1.33` OpenFrame tokens.

### Token Price

`TokenPrice` represents a price quote in the form of tokens and dollars:

- `tokens`: the number of OpenFrame tokens covered by the quote.
- `price`: the USD price for that quantity.

The shape supports proportional cost calculations without embedding a fixed currency conversion in the utility.

## Provider Resolution

`tokenRateProviderLabel(providerType, stated)` returns the provider label through `aiProvider`. A host-provided label takes precedence. If no label is supplied, known provider keys use the shared registry:

| Provider key | Shared label |
| --- | --- |
| `ANTHROPIC` | Anthropic |
| `OPENAI` | OpenAI |
| `GOOGLE_GEMINI` | Google Gemini |

For an unknown provider key, `aiProvider` derives a readable label from the key words. This allows new or host-specific providers to remain displayable without changing this module first. Provider icon resolution is available through `aiProvider`, although `tokenRateProviderLabel` itself returns only the label.

```mermaid
flowchart TD
    Input["Provider key and optional stated label"] --> Stated{{"Stated label available?"}}
    Stated -->|"yes"| UseStated["Use host label"]
    Stated -->|"no"| Known{{"Known shared provider?"}}
    Known -->|"yes"| UseRegistry["Use shared provider label"]
    Known -->|"no"| Derive["Derive readable label from key"]
    UseStated --> Output["Provider label"]
    UseRegistry --> Output
    Derive --> Output
```

## Rate Grouping

`groupTokenRatesByProvider(rates)` groups a read-only list of model rates into provider buckets.

The function has three important ordering guarantees:

1. A provider's first appearance determines the provider-group order.
2. Models remain in their original order inside each provider group.
3. A provider appears only once in the returned array.

The function does not sort, deduplicate, validate, or modify rate objects. An empty input produces an empty array.

```mermaid
flowchart TD
    Rates["Ordered model rates"] --> Iterate["Read each rate"]
    Iterate --> Existing{{"Provider group exists?"}}
    Existing -->|"yes"| Append["Append rate to existing group"]
    Existing -->|"no"| Create["Create group at first appearance"]
    Append --> More{{"More rates?"}}
    Create --> More
    More -->|"yes"| Iterate
    More -->|"no"| Result["Provider groups with stable order"]
```

## Calculations

### Token Cost

`tokenCost(tokens, tokenPrice)` calculates a proportional USD cost:

```text
cost = (tokens / tokenPrice.tokens) × tokenPrice.price
```

It returns `null` when:

- No token price is supplied.
- `tokenPrice.tokens` is not greater than zero.
- `tokenPrice.price` is not greater than zero.
- `tokens` is negative.

A zero token quantity is valid when the price object is valid, and returns zero. The function does not explicitly reject `NaN` or infinity for the `tokens` argument; callers should provide finite token counts.

### Tokens for Balance

`tokensForBalance(balance, rate)` estimates how many model tokens a balance can fund:

```text
model tokens = balance / rate
```

It returns `null` when the rate is missing, non-finite, zero, or negative, or when the balance is not greater than zero. Consequently, a zero balance is treated as unavailable rather than as a valid zero-capacity estimate.

### Calculation Flow

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Utility as Utils Model Token Rates
    participant View as Rate presentation
    Host->>Utility: Provide balance, rate, or token price
    Utility->>Utility: Validate required numeric conditions
    alt Valid balance and rate
        Utility-->>View: Return balance divided by rate
    else Invalid balance or rate
        Utility-->>View: Return null
    end
    alt Valid token price
        Utility-->>View: Return proportional USD cost
    else Missing or invalid token price
        Utility-->>View: Return null
    end
```

## Formatting Rules

### Rate Formatting

`formatTokenRate(value)` produces a multiplier string or the `TOKEN_RATE_EMPTY` em dash.

It returns the em dash when the value is absent, non-finite, zero, or negative. Positive values are formatted using a precision rule designed to keep inexpensive rates visible:

- Values from `0.1` upward are rounded to two decimal places.
- Values below `0.1` use two significant digits.
- The result includes the multiplication sign, such as `1.33×`, `5×`, or `0.033×`.

The source file also exports `TOKEN_RATE_EMPTY`, even though the supplied core-component index lists the primary formatter and calculation symbols separately.

### Token Amount Formatting

`formatTokenAmount(tokens)` creates a compact count using rounded whole tokens:

| Range | Unit | Example |
| --- | --- | --- |
| Below `1,000` | None | `850` |
| Thousands | `K` | `10K` |
| Millions | `M` | `1.25M` |
| Billions | `B` | `2.5B` |

The input is rounded before the unit is selected. This avoids output such as `1000K`; a value that rounds to the next unit is displayed as `1M` or `1B`. Values are rendered with up to three significant digits after unit conversion. Missing, non-finite, and negative values return the em dash.

## End-to-End Processing

The typical processing path is:

```mermaid
flowchart TD
    Raw["Host model-rate response"] --> Model["ModelTokenRate records"]
    Model --> ProviderLabels["Resolve provider labels"]
    Model --> Groups["Group by provider"]
    Model --> Capacity["Estimate model-token capacity"]
    Model --> Pricing["Estimate USD token cost"]
    ProviderLabels --> Presentation["Rate presentation"]
    Groups --> Presentation
    Capacity --> Presentation
    Pricing --> Presentation
    Presentation --> RateText["Format rate multipliers"]
    Presentation --> AmountText["Format token quantities"]
    RateText --> Output["Rendered table or server metadata"]
    AmountText --> Output
```

## Usage Guidance

- Treat `inputTokenRate` and `outputTokenRate` as OpenFrame-token multipliers, not USD values.
- Pass host labels to `tokenRateProviderLabel` only when they are authoritative; otherwise let the shared provider registry provide the fallback.
- Use `groupTokenRatesByProvider` when the display needs provider sections, and rely on its stable input order rather than adding a second sort.
- Handle `null` from `tokenCost` and `tokensForBalance` as unavailable calculations, not as zero.
- Use `formatTokenRate` and `formatTokenAmount` for user-facing output so unavailable values use the same em-dash convention.
- Keep cache-read rates optional because the UI may omit them when there is insufficient space.
- Validate finite numeric inputs at application boundaries, especially for token quantities passed to `tokenCost`.

## Relationship to the Frontend

The frontend consumes this functionality from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The library also contains the `features-model-token-rates` components, which expose model-rate presentation types such as `ModelTokenRatesProps`, `ModelTokenExchange`, and `ModelTokenRatesUnavailable`. This utility module supplies the lower-level data and formatting behavior those presentation components can share; it does not itself render a component.

The frontend application consumes the library through the pinned package reference documented in the repository ecosystem metadata. The implementation source remains in the OpenFrame OSS Library, so changes to rate semantics should be reviewed there and then validated in the consuming frontend.

## Error And Edge-Case Behavior

| Situation | Result |
| --- | --- |
| Missing or invalid rate passed to `formatTokenRate` | Em dash |
| Missing or invalid token count passed to `formatTokenAmount` | Em dash |
| Missing or invalid price passed to `tokenCost` | `null` |
| Negative token count passed to `tokenCost` | `null` |
| Missing, non-positive, or non-finite rate passed to `tokensForBalance` | `null` |
| Zero balance passed to `tokensForBalance` | `null` |
| Empty rate list passed to `groupTokenRatesByProvider` | Empty group list |
| Unknown provider key | Readable derived provider label |
| Host provider label supplied | Host label takes precedence |

These behaviors intentionally distinguish display absence, represented by an em dash, from unavailable calculations, represented by `null`.

## Source And Ownership

The authoritative implementation is the versioned source file in the OpenFrame OSS Library:

[OpenFrame OSS Library model-token-rates.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/model-token-rates.ts)

When changing the rate shape, provider fallback rules, rounding behavior, or nullability contract, update consumers and tests in the library and verify the resulting behavior in the OpenFrame OSS Frontend application.
