# Ai Balance Tone

The Ai Balance Tone sub-module provides the pure policy used by the paid-token card, balance block, and app-wide balance bar.

## Core Components

- `AiBalanceInput` supplies the free grant, free usage, purchased balance, and optional low-balance threshold.
- `AutoTopUpThreshold` supplies the enabled state and configured refill threshold.
- `AiBalanceTone` is the `default`, `warning`, or `error` result produced by the policy.

## Decision Rules

The free grant is evaluated first. While `freeUsed < freeTokens`, the result is `default`, even when purchased balance is zero. Once the grant is exhausted, `purchasedRemaining <= 0` produces `error`. A positive purchased balance produces `warning` when it is at or below the effective threshold; otherwise it remains `default`.

`aiBalanceLowTokens` uses a positive Auto Top-Up threshold when Auto Top-Up is enabled. Disabled, missing, zero, or negative settings use the fixed `AI_BALANCE_LOW_TOKENS` fallback of one million tokens. An explicit `lowTokens: null` means the threshold is not known yet and suppresses a warning, but it does not suppress an error.

## Flow

```mermaid
flowchart TD
    Input["Balance Input"] --> Grant{"Free Grant Exhausted?"}
    Grant -->|"No"| Normal["default"]
    Grant -->|"Yes"| Purchased{"Purchased Tokens Available?"}
    Purchased -->|"No"| Error["error"]
    Purchased -->|"Yes"| Threshold["Compare With Effective Threshold"]
    Threshold -->|"At Or Below"| Warning["warning"]
    Threshold -->|"Above Or Unknown"| Normal
```

## Integration Notes

The functions are synchronous and side-effect free. Callers should derive the threshold from settings, preserve `null` while settings are loading, and map the returned tone to local styles without reimplementing the policy. The source implementation is `apps/web/src/lib/ai-balance-tone.ts`.
