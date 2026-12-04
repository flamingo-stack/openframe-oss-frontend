# Features Model Token Rates

The Features Model Token Rates module presents the exchange between OpenFrame tokens and frontier-model tokens. It is a presentational module from the `@flamingo-stack/openframe-frontend-core` package, consumed by this repository's web application. It provides two complementary surfaces:

- A compact, fixed-size rates panel for token-aware product cards.
- A three-step exchange calculator for pricing or explanatory pages.

The module does not fetch rates. A host application owns loading, error handling, provider selection, and server-side model search, then passes the resulting state and data into the components.

## Module Ownership And Source

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Source file: [model-token-rates.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/model-token-rates.tsx)

The shared calculations and types come from the package's model-token-rates utility module. Keeping those calculations outside the React components makes token formatting and arithmetic consistent across the table and calculator.

## Responsibilities

The module is responsible for:

- Rendering model input and output exchange rates.
- Grouping table rows by provider and presenting provider tabs when needed.
- Rendering provider marks by provider name and falling back to provider text when no icon exists.
- Formatting token amounts, prices, and exchange-rate multipliers.
- Calculating the price of a selected OpenFrame-token balance when a token price is available.
- Calculating how many model tokens a balance can buy for input and output usage.
- Providing stable loading, empty, and unavailable layouts.
- Providing accessible labels, table roles, live answer updates, and alert semantics.

It is not responsible for:

- Fetching or caching model rates.
- Filtering model search results on the client.
- Deciding which providers or models are available.
- Persisting the selected provider, model, or token amount.
- Applying billing changes to an account.

## Architecture Overview

The host supplies data and state to the feature components. The feature delegates domain arithmetic and provider labeling to shared utilities, while shared UI primitives provide the controls and loading states.

```mermaid
flowchart LR
    Host["Host Application"] --> Rates["ModelTokenRates"]
    Host --> Exchange["ModelTokenExchange"]
    Host --> Search["Server-Side Model Search"]
    Search --> Exchange
    Rates --> Utility["Model Token Rate Utilities"]
    Exchange --> Utility
    Rates --> UI["Shared UI Primitives"]
    Exchange --> UI
    Utility --> Display["Formatted Rates And Token Counts"]
    UI --> Display
```

### Two Presentation Surfaces

`ModelTokenRates` is intended for a question-mark popover. It keeps a consistent frame while rates load, fail, or are empty. `ModelTokenRatesPopover` supplies the trigger and renders the panel only while the menu is open, which allows a host to perform a lazy read.

`ModelTokenExchange` is intended for a page-level explanation. It arranges three steps:

1. The visitor selects an OpenFrame-token balance.
2. The visitor selects a provider and model.
3. The selected model rate converts that balance into readable and writable model-token capacity.

```mermaid
flowchart TD
    Open["Open Rates Popover"] --> Panel["Model Token Rates Panel"]
    Panel --> ProviderTab["Provider Tab"]
    ProviderTab --> RateTable["Model Rate Table"]
    Page["Exchange Page"] --> Buy["Step 1: Buy OpenFrame Tokens"]
    Buy --> Use["Step 2: Choose Provider And Model"]
    Use --> Charge["Step 3: Apply Input And Output Rates"]
    Charge --> Capacity["Estimated Model Token Capacity"]
```

## Data Model

### Model Token Rate

`ModelTokenRate` describes one model's exchange rates:

| Field | Meaning |
| --- | --- |
| `modelName` | Stable model identifier and fallback display value. |
| `displayName` | Human-readable model name, when supplied. |
| `providerType` | Provider key, such as `ANTHROPIC`, `OPENAI`, or `GOOGLE_GEMINI`. |
| `providerLabel` | Optional server-provided provider name. |
| `providerIcon` | Optional icon-set name for the provider mark. |
| `inputTokenRate` | OpenFrame tokens charged for one model input token. |
| `outputTokenRate` | OpenFrame tokens charged for one model output token. |
| `cacheReadInputTokenRate` | Optional cached-input rate. The current feature surface does not display it. |

A rate is interpreted as “OpenFrame tokens used per model token.” For example, a rate of `1.33×` means that one model token read consumes 1.33 OpenFrame tokens.

### Token Price

`TokenPrice` pairs a token quantity with its monetary price:

| Field | Meaning |
| --- | --- |
| `tokens` | Number of OpenFrame tokens represented by the price. |
| `price` | Monetary price for that token quantity. |

When the host omits a valid token price, the exchange still shows the token quantity, but it does not invent a monetary value.

### Loading Status

Both main surfaces accept the same status vocabulary:

- `loading`: rates or the selected model are being read.
- `ready`: data is available, or the host has confirmed that no data is in effect.
- `error`: the read failed.

The component combines this explicit status with the surrounding loading scope. This lets a host coordinate a page-level loading boundary without losing the component's own stable footprint.

## Compact Rates Panel

### `ModelTokenRates`

`ModelTokenRates` accepts `rates`, `status`, and an optional `autoTopUpEnabled` flag.

When data is ready, it:

1. Groups rows with `groupTokenRatesByProvider` while preserving the first-seen provider order.
2. Shows provider tabs only when more than one provider is present.
3. Uses the selected provider group, or the first group by default.
4. Displays every model for that provider in a vertically scrollable table.
5. Uses the model display name and falls back to `modelName`.
6. Formats input and output values with `formatTokenRate`.

The table has a pinned header and a separate unit line: “OpenFrame tokens used per model token.” Numeric cells use a fixed width and tabular figures so values align across rows.

When no rate group exists, the panel shows the explicit empty message rather than a blank surface. During loading, it keeps the provider-tab, table-header, and row geometry with skeleton content. On error, it renders `ModelTokenRatesUnavailable`.

### `ModelTokenRatesPopover`

`ModelTokenRatesPopover` wraps the panel in a dropdown menu with an accessible question-mark trigger. A host may provide custom `children`; otherwise, the component creates `ModelTokenRates` from the remaining panel props.

This is useful when the host wants to defer the rates read until the user opens the popover. The popover itself does not own the read and does not change the status contract.

### Auto Top Up

When `autoTopUpEnabled` is supplied, the panel reserves a top line independent of rate loading. The enabled state uses the success tint and refresh icon; the disabled state uses secondary text and a close icon. This state describes the subscription balance and therefore remains visible even if rate data is loading or unavailable.

## Exchange Calculator

### `ModelTokenExchange`

`ModelTokenExchange` renders a responsive three-column layout on large screens and a single-column layout on smaller screens. Each step has a fixed visual structure so loading, loaded, empty, and failed states do not cause large layout shifts.

#### Step 1: Buy OpenFrame Tokens

The balance is resolved in this order:

1. A locally selected slider value.
2. `defaultAmount` from the host.
3. `tokenPrice.tokens` when a price is supplied.
4. `MODEL_TOKEN_EXCHANGE_BALANCE`, which is one million tokens.

The slider defaults to `MODEL_TOKEN_EXCHANGE_RANGE`: one million minimum, fifty million maximum, and one-million-token increments. The effective maximum expands when the default balance or a preset exceeds the configured maximum, ensuring every preset remains reachable.

If `tokenPrice` is valid, `tokenCost` calculates the proportional price and the component displays both the price and the token amount. If it is absent or invalid, the component displays the token amount alone.

Hosts can supply one-tap `presets`. Selecting a preset updates the balance and consequently updates the capacity calculation in step 3.

#### Step 2: Use A Frontier AI Model

Provider selection is controlled by the host:

- `providers` supplies provider keys in display order.
- `provider` identifies the selected provider.
- `onProviderChange` receives a newly selected provider.

`PushButtonSelector` renders the provider choices and displays provider marks when available. A provider with no known mark remains usable and is represented by its name.

Model selection is also host-controlled:

- `models` contains the server's search response for the active provider and query.
- `query` is the current search text.
- `onQueryChange` requests a new server-side search.
- `searching` controls the search spinner.
- `onPick` receives the selected model identifier.

The autocomplete disables client filtering. It displays exactly the options supplied by the host, which prevents the browser from applying a different interpretation of server-side model search. If the currently selected `rate` is not present in the current search response, the component prepends it so the selection remains addressable.

#### Step 3: Charge At An Exchange Rate

The selected rate supplies two figures:

- `inputTokenRate`, shown as OpenFrame tokens per token read.
- `outputTokenRate`, shown as OpenFrame tokens per token written.

The answer area calculates capacity with `tokensForBalance`:

```text
model tokens available = OpenFrame token balance / OpenFrame tokens charged per model token
```

The component highlights the input capacity as the primary answer and shows output capacity as the alternative. If no valid rate exists, the whole exchange frame is covered by either the unavailable message or the empty message, depending on whether the host reported an error or a ready-but-empty result.

## Calculation And Formatting Rules

The shared model-token-rate utilities define the display contract used by both surfaces.

| Utility | Behavior |
| --- | --- |
| `groupTokenRatesByProvider` | Preserves input order while grouping rows by `providerType`. |
| `tokenRateProviderLabel` | Uses a stated provider label when available, otherwise resolves the shared provider label. |
| `formatTokenAmount` | Rounds and abbreviates large quantities with compact units; invalid or negative values use the package's empty marker. |
| `formatTokenRate` | Renders positive rates with a multiplication sign, using fixed decimals for ordinary values and significant digits for very small values. |
| `tokenCost` | Computes `(selected tokens / quoted tokens) × quoted price`; invalid or non-positive price data returns no price. |
| `tokensForBalance` | Computes `balance / rate`; invalid, non-positive, or empty inputs return no capacity. |
| `formatPrice` | Converts a valid monetary result into the product's standard price display. |

These rules intentionally distinguish unavailable figures from zero. A zero or invalid rate must not be presented as a meaningful free model-token cost.

## State And Data Flow

The host owns all remote reads. The components only transform the supplied values into stable UI states and emit user intent through callbacks.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant View as Token Rate View
    participant API as Rate Service
    participant User as User
    Host->>View: Render loading status
    View-->>Host: Render stable skeleton
    Host->>API: Request providers and rates
    API-->>Host: Return rate data
    Host->>View: Pass rates and ready status
    View-->>User: Show providers and model rates
    User->>View: Select provider or type model query
    View->>Host: Emit provider change or query change
    Host->>API: Search models for provider and query
    API-->>Host: Return model options
    Host->>View: Pass options and selected rate
    View-->>User: Update exchange calculation
```

The exchange calculator's local state is limited to the selected token amount. Provider, query, search results, selected model, and rate status remain controlled by the host. This separation keeps server search behavior and billing data ownership outside the reusable UI.

## Accessibility And Interaction Details

- The popover trigger has the `Per-model token rates` accessible label.
- The compact table uses `table`, `row`, `rowgroup`, `columnheader`, `rowheader`, and `cell` roles.
- The exchange answer uses an `aria-live` region so a balance or model change can be announced.
- The unavailable surface uses `role="alert"`.
- The amount slider has a generated stable identifier, a visible output, and an explanatory `aria-valuetext`.
- Provider and model controls preserve keyboard-oriented shared primitive behavior.
- Numeric values use tabular figures and non-wrapping containers where wrapping would obscure the relationship between a value and its unit.

## Failure, Empty, And Loading Behavior

| Surface | Loading | Error | Ready With No Data |
| --- | --- | --- | --- |
| Compact panel | Fixed-height skeleton with tabs, header, and typical rows | `ModelTokenRatesUnavailable` | “No token rates are in effect right now.” |
| Exchange calculator | Per-figure skeletons and loading controls | Full-frame unavailable overlay | Full-frame empty message |
| Model search | Autocomplete field loading state; server search spinner when a query is active | Host decides how to represent the failed search | “No model matches” when the supplied option list is empty |

The unavailable copy explicitly states that rates are a reference and do not change the user's plan or price. This is important because rate data can be unavailable without making the underlying subscription unavailable.

## Integration Guidance

A host integrating the module should:

1. Read rates from its own API or application state.
2. Pass `status="loading"` before the read completes.
3. Pass `status="error"` when the read fails, and retain the surrounding layout.
4. Pass `status="ready"` with an empty list when no rates are currently effective.
5. Keep provider and model search controlled by the server.
6. Pass the selected model's full `ModelTokenRate` as `rate`.
7. Supply `TokenPrice` only when both its token quantity and price are positive.
8. Keep the provider order stable when presenting a page-level exchange flow.
9. Avoid interpreting the displayed estimates as a billing authorization or invoice calculation.

A typical integration shape is:

```typescript
<ModelTokenRates
  rates={rates}
  status={ratesStatus}
  autoTopUpEnabled={subscription.autoTopUpEnabled}
/>

<ModelTokenExchange
  rate={selectedRate}
  status={selectedRateStatus}
  providers={providerKeys}
  provider={selectedProvider}
  onProviderChange={setProvider}
  models={modelSearchResults}
  query={modelQuery}
  onQueryChange={searchModels}
  searching={searching}
  onPick={selectModel}
  tokenPrice={tokenPrice}
  presets={planPresets}
/>
```

The exact host-side fetch, cache, route, and authorization behavior is intentionally outside this module and must be documented by the consuming application.

## Operational Considerations

- The package is an upstream runtime dependency of this frontend, so changes to the implementation or utility contract should be coordinated with the pinned package version.
- Provider icons are resolved by name. Adding a provider does not require this feature to import provider-specific icon modules, but an unknown icon name falls back to text.
- Rates are shown in the order provided by the host. If ordering matters for a billing or pricing page, the host should define that order before rendering.
- The compact table renders all rates for the selected provider; the scroll container handles long provider lists rather than pagination.
- The optional cached-input rate is part of the shared data model but is not currently rendered by this feature.
- The UI uses reference language and does not mutate balances, plans, or auto-top-up configuration.

## Component Inventory

| Component Or Export | Role |
| --- | --- |
| `MODEL_TOKEN_RATES_COPY` | Centralized wording for the table, exchange flow, status messages, and auto-top-up state. |
| `ModelTokenRatesProps` | Props contract for the compact panel. |
| `ModelTokenRates` | Fixed-size provider-grouped rate table. |
| `ModelTokenRatesPopover` | Question-mark trigger and lazy-capable dropdown wrapper. |
| `ModelTokenRatesUnavailable` | Reusable unavailable-state panel. |
| `ModelTokenExchangeProps` | Props contract for the three-step exchange page. |
| `ModelTokenExchange` | Interactive balance, provider, model, and capacity calculator. |
| `MODEL_TOKEN_EXCHANGE_BALANCE` | Default one-million-token balance. |
| `MODEL_TOKEN_EXCHANGE_RANGE` | Default slider bounds and increment. |

## Summary

Features Model Token Rates is a controlled presentation layer for explaining model-token economics. It combines shared rate arithmetic with responsive React views, while leaving data acquisition and billing ownership to the host. The compact panel answers “what are the rates?” and the exchange calculator answers “what model-token capacity does this balance represent?” Both surfaces use the same rate definitions, formatting rules, and explicit unavailable behavior so the explanation stays consistent across the application.
