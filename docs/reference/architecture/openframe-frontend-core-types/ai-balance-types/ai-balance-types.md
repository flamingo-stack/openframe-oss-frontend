# Ai Balance Types

The Ai Balance Types module defines the shared state contract and interaction logic for selecting an AI credit top-up. It is implemented by the `useAiTopUp` React hook and its related TypeScript types and constants.

The module keeps preset selection, custom whole-dollar input, minimum-amount validation, token estimation, and reset behavior in one place. Billing surfaces can therefore use the same choice model while deciding independently whether a valid amount becomes an immediate purchase, an automatic refill, or a checkout line item.

## Module Responsibilities

The Ai Balance Types module is responsible for:

- Representing preset, custom, no-top-up, and not-yet-selected choices.
- Converting a selected whole-dollar amount into tokens using the current catalog rate.
- Applying a configurable minimum amount, with a shared fallback when no backend minimum is available.
- Delaying validation messages until submission has been attempted.
- Providing stable actions for selecting a preset, selecting no top-up, entering a custom amount, validating, and resetting.
- Exposing enough derived state for a surface to render tiles, token estimates, completion state, and errors.

It does not perform payment, update billing records, or choose a checkout flow. Those responsibilities remain with the calling billing surface.

## Location And Public Surface

The implementation is located at [`use-ai-top-up.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/ai-balance/use-ai-top-up.ts).

The module exports the following contract elements:

| Export | Role |
| --- | --- |
| `TOP_UP_PRESETS_USD` | Default tile amounts: `20`, `50`, and `100` whole dollars. |
| `CUSTOM_TOP_UP` | Selection marker for a user-entered amount. |
| `NO_TOP_UP` | Selection marker for opting out with an amount of zero. |
| `TopUpSelection` | Union of a numeric preset, a custom marker, the no-top-up marker, or `null`. |
| `AiTopUp` | Complete hook result exposed to a consuming surface. |
| `useAiTopUp` | Hook that owns selection state, derived values, validation, and reset behavior. |

`TopUpChoice` and `UseAiTopUpOptions` are implementation-facing interfaces in the source file. They describe the input choice state and hook configuration respectively.

## Architecture Overview

The module sits between billing UI controls and the billing operations that consume the result. It owns interpretation of the choice, but not the operation that follows it.

```mermaid
flowchart LR
    BillingSurface["Billing Surface"] --> Hook["useAiTopUp"]
    Hook --> Choice["Selection State"]
    Hook --> Validation["Amount Validation"]
    Hook --> Pricing["Token Pricing"]
    Hook --> BillingAction["Purchase or Refill Action"]
    Pricing --> Catalog["AI Token Price Catalog"]
    Validation --> Minimum["Configured Minimum"]
```

The graph has three important boundaries:

1. **Input boundary:** a surface supplies the token price, optional initial choice, minimum, preset list, and display-specific custom error.
2. **State boundary:** the hook normalizes the selection and derives `amountUsd`, `tokens`, `isComplete`, and `error`.
3. **Effect boundary:** the caller invokes its own purchase, auto-top-up, or checkout behavior after validation succeeds.

## Core Data Model

### Selection Markers

`TopUpSelection` has four possible states:

| Value | Meaning |
| --- | --- |
| A number | A preset amount in whole dollars. |
| `CUSTOM_TOP_UP` | The custom input is the active source of the amount. |
| `NO_TOP_UP` | The user explicitly chose no top-up. |
| `null` | Nothing has been selected yet. |

The selection marker is separate from the resolved amount. For example, a custom selection with an empty input remains `CUSTOM_TOP_UP`, but its `amountUsd` is `null` until the input becomes valid.

### `TopUpChoice`

`TopUpChoice` stores the user-facing input state:

- `selection`: the active preset or marker.
- `customUsd`: the digits retained for a custom amount.

The custom string is deliberately kept as typed rather than immediately converted to a number. This prevents the form from fighting the user while the field is being edited. Numeric interpretation happens only when the choice is resolved.

### `AiTopUp`

The hook returns the original choice fields plus derived state and actions:

| Field | Type | Meaning |
| --- | --- | --- |
| `presets` | `readonly number[]` | Tile amounts in display order. |
| `allowNone` | `boolean` | Whether the no-top-up tile is offered. |
| `amountUsd` | `number \| null` | Resolved whole-dollar amount, zero for no top-up, or `null` when invalid or unselected. |
| `tokens` | `number \| null` | Token estimate for a nonzero valid amount when a rate is available. |
| `hasRate` | `boolean` | True when the supplied token price is greater than zero. |
| `isComplete` | `boolean` | True when the current choice has no validation problem. |
| `error` | `string \| null` | Validation text after submission has been attempted. |
| `tokensForUsd` | function | Converts any dollar amount using the current catalog rate. |
| Selection actions | functions | Update preset, no-top-up, custom, or custom-input state. |
| `validate` | function | Marks the form attempted and returns the current problem. |
| `reset` | function | Returns to the opening choice and hides validation. |

## Configuration Inputs

`UseAiTopUpOptions` configures the hook for each surface:

| Input | Default | Description |
| --- | --- | --- |
| `tokenPrice` | Required | Dollars per token from the AI pricing catalog, or `null` while unavailable. |
| `initial` | `null` | Opening numeric amount, `NO_TOP_UP`, or no initial choice. |
| `minimumUsd` | `FALLBACK_MIN_TOP_UP_USD` | Smallest whole-dollar amount accepted for a top-up. |
| `presets` | `TOP_UP_PRESETS_USD` | Tile amounts shown by the surface. |
| `allowNone` | `false` | Enables the no-top-up option for the surface. |
| `customProblem` | Not set | Surface-specific message for an empty or undersized custom amount. |

The default presets are intentionally expressed in dollars. Token quantities are derived from the catalog rate, rather than maintained as a second source of truth.

## Initialization Behavior

The `initialChoice` helper maps the optional `initial` value to a `TopUpChoice`:

- `null` or `undefined` creates an unselected choice with an empty custom field.
- `NO_TOP_UP` selects the no-top-up marker.
- A value found in `presets` selects that preset tile.
- Any other numeric value selects Custom and fills `customUsd` with its decimal string.

The hook stores the first user change separately from the opening choice. Until a user changes a field, the hook continues to derive the opening choice from the current `initial` and `presets` inputs. This allows data that arrives after mount to establish the opening selection without overwriting an explicit user choice.

```mermaid
flowchart TD
    Input["Initial Configuration"] --> HasInitial{{"Initial Value Present?"}}
    HasInitial -->|"No"| Empty["Unselected Choice"]
    HasInitial -->|"Yes"| IsNone{{"Is No Top Up?"}}
    IsNone -->|"Yes"| None["No Top Up Selection"]
    IsNone -->|"No"| IsPreset{{"Matches Preset?"}}
    IsPreset -->|"Yes"| Preset["Preset Selection"]
    IsPreset -->|"No"| Custom["Custom Selection With Filled Input"]
```

## Resolution And Validation

The `resolveChoice` helper turns a `TopUpChoice` into `{ amountUsd, problem }`. The rules are evaluated in this order:

1. No selection produces `amountUsd: null` and `Choose a top-up amount.`
2. `NO_TOP_UP` produces `amountUsd: 0` and no problem.
3. A preset uses its numeric selection.
4. A Custom selection parses the digits in `customUsd` as an integer.
5. A non-finite result produces the configured `customProblem`, or `Enter a top-up amount.`.
6. An amount below `minimumUsd` produces the configured `customProblem`, or a formatted minimum-amount message.
7. Otherwise, the amount is valid and returned unchanged.

The hook treats top-ups as whole-dollar amounts. The input action removes every non-digit character, so pasted values such as a currency-prefixed amount or a decimal-formatted amount become their digit sequence. This keeps the value compatible with the backend contract, which accepts whole dollars rather than cents.

```mermaid
flowchart TD
    Choice["Top Up Choice"] --> Selected{{"Selection Exists?"}}
    Selected -->|"No"| ChooseError["Choose a Top Up Amount"]
    Selected -->|"Yes"| NoneChoice{{"No Top Up?"}}
    NoneChoice -->|"Yes"| Zero["Amount Is Zero"]
    NoneChoice -->|"No"| Parse["Resolve Preset or Custom Integer"]
    Parse --> Finite{{"Finite Amount?"}}
    Finite -->|"No"| InputError["Custom Amount Error"]
    Finite -->|"Yes"| Minimum{{"At Least Minimum?"}}
    Minimum -->|"No"| MinimumError["Minimum Amount Error"]
    Minimum -->|"Yes"| Valid["Valid Dollar Amount"]
```

### Validation Visibility

Validation is computed on every render, but the public `error` field remains `null` until `validate` has been called. This supports a quiet form while the user is choosing and an immediately responsive form after the first submit attempt.

After submission has been attempted, every subsequent edit recalculates the displayed error because `error` is derived from the current choice and the persistent `attempted` flag.

`validate` returns the same problem exposed through `error` and sets the attempted flag. A caller can use the return value to prevent a billing action without duplicating the validation rules.

## Token Calculation

For a valid nonzero amount, `tokens` calls the shared `tokensForUsd` pricing helper with the resolved dollar amount and `tokenPrice`. The shared helper is defined in [`ai-token-price.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/shared/ai-token-price.ts).

The resulting rules are:

- `tokens` is `null` when `amountUsd` is invalid or unresolved.
- `tokens` is also `null` for `NO_TOP_UP`, because zero is an opt-out rather than a token purchase estimate.
- A valid nonzero amount may still have `tokens: null` when the catalog rate is unavailable.
- `hasRate` is true only when `tokenPrice` is non-null and greater than zero.
- `tokensForUsd` remains available to the surface for calculating estimates for other displayed amounts.

`hasRate` and `tokens` intentionally communicate different facts. `hasRate` describes the catalog state, while `tokens` describes whether the current selection can be converted into a displayed token quantity.

## Interaction Lifecycle

The normal interaction lifecycle is:

```mermaid
sequenceDiagram
    participant Surface as Billing Surface
    participant Hook as useAiTopUp
    participant Catalog as Token Price Catalog
    participant Action as Billing Action
    Surface->>Catalog: Load token price
    Surface->>Hook: Provide price and options
    Hook-->>Surface: Return choice and derived state
    Surface->>Hook: Select preset or custom amount
    Hook-->>Surface: Recalculate amount and token estimate
    Surface->>Hook: Call validate
    alt Choice is invalid
        Hook-->>Surface: Return validation message
    else Choice is valid
        Hook-->>Surface: Return null
        Surface->>Action: Submit resolved amount
        Action-->>Surface: Complete purchase or refill flow
    end
```

### Selection Actions

- `selectPreset(usd)` keeps the existing choice fields and changes `selection` to the supplied preset amount.
- `selectNone()` changes `selection` to `NO_TOP_UP`.
- `selectCustom()` changes `selection` to `CUSTOM_TOP_UP` without clearing the existing custom text.
- `setCustomUsd(next)` strips non-digits and stores the resulting string.

The actions update only hook-owned state. They do not submit a billing request.

### Reset Behavior

`reset()` clears the explicit user choice and resets the attempted flag. The next render returns to the opening choice derived from `initial` and `presets`, and any previously shown error disappears.

This is useful after a refused purchase, canceled checkout, closed modal, or completed flow where the surface wants to reopen with its configured starting state.

## Integration Points

The code graph identifies two direct consumers of `useAiTopUp`:

- `ManageAiBalanceForm`, which uses the shared choice model for the billing page's balance-management flow.
- `usePlanCheckout`, which uses it while preparing a checkout flow.

The same hook can support these different outcomes because it stops at a validated dollar amount and token estimate. The caller remains responsible for translating that result into its own API payload or checkout input.

The pricing helper is also used by `AutoTopUpSettingsFields`, showing that token arithmetic is shared across the balance and auto-top-up settings surfaces rather than being reimplemented inside this module.

## State Invariants

Consumers can rely on these invariants:

- `amountUsd === 0` means the no-top-up choice was selected.
- A nonzero `amountUsd` is at least `minimumUsd`.
- `amountUsd === null` means there is no amount that can be submitted.
- `isComplete` is true when the current choice has no resolution problem, including the explicit no-top-up choice.
- `error` is hidden before the first validation attempt, even when the current choice is incomplete.
- `tokens` is never presented for a zero amount.
- `hasRate` does not imply that the current amount is valid.
- Selecting a preset, no top-up, or Custom counts as an explicit user choice and stops the hook from following later changes to the opening `initial` value.

## Extension And Maintenance Guidance

When changing this module:

1. Preserve the separation between selection markers and resolved dollar amounts.
2. Keep token quantities derived from the shared catalog rate rather than adding token-valued presets.
3. Keep validation in `resolveChoice` so all consuming surfaces receive the same rules.
4. Use `customProblem` only for presentation-specific wording, not for changing validity semantics.
5. Preserve delayed error visibility unless the calling form explicitly requires a different interaction model.
6. Update the hook tests when changing initialization, parsing, minimum handling, or reset behavior.
7. Treat billing submission as a caller responsibility; this hook should remain free of payment side effects.

The associated test file is [`use-ai-top-up.test.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/ai-balance/use-ai-top-up.test.tsx).

## Summary

Ai Balance Types is a stateful boundary for AI top-up selection. It normalizes user choices into a validated whole-dollar amount, derives a catalog-based token estimate when possible, and exposes a consistent interaction contract to billing surfaces. By keeping selection, validation, pricing, and reset behavior together while leaving payment effects outside the hook, the module prevents divergent top-up behavior across balance management and checkout flows.
