# Ai Balance Tone

The Ai Balance Tone module provides the shared decision logic for presenting an AI token balance consistently across the application. It converts free-grant usage, purchased-token availability, and optional Auto Top-Up settings into a small set of UI tones: `default`, `warning`, or `error`.

The module lives at `apps/web/src/lib/ai-balance-tone.ts` in the Ai Balance and Attribution area. It is intentionally independent of billing-page components so that the application shell can use the same balance policy without importing a page-level feature.

[View the Ai Balance Tone source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/ai-balance-tone.ts)

## Responsibilities

The Ai Balance Tone module has four responsibilities:

- Define the shared `AiBalanceTone` presentation states.
- Select the effective low-balance threshold for a workspace.
- Determine whether the period's free AI-token grant is exhausted.
- Select the final tone after considering free usage, purchased balance, and threshold availability.

It does not fetch usage data, read Auto Top-Up settings, render UI, initiate a refill, or persist billing state. Callers provide already-read values and use the returned tone to style their own surfaces.

## Position in the Module Tree

The module is a child of the Ai Balance and Attribution module under the shared `lib` area.

```mermaid
flowchart TD
    Lib["Shared lib"] --> BalanceAttribution["Ai Balance and Attribution"]
    BalanceAttribution --> AiBalanceTone["Ai Balance Tone"]
    AiBalanceTone --> BalanceCard["Paid AI Tokens card"]
    AiBalanceTone --> BalanceBlock["AI balance block"]
    AiBalanceTone --> BalanceBar["App-wide balance bar"]
```

The three consuming surfaces are expected to call the same policy rather than reimplementing separate warning rules. This keeps a red card from disagreeing with a yellow application bar when both represent the same balance.

## Public API

### `AiBalanceTone`

`AiBalanceTone` is a string union with three presentation states:

| Value | Meaning |
| --- | --- |
| `default` | The free grant is still available, or the purchased balance is comfortably above the warning threshold. |
| `warning` | The free grant is exhausted and the purchased balance is at or below the effective low-balance threshold. |
| `error` | The free grant is exhausted and no purchased tokens remain. |

The union is a presentation policy, not a billing status. A `default` tone does not mean that tokens are unlimited; it means that this module has no reason to display a warning or error.

### `AI_BALANCE_LOW_TOKENS`

`AI_BALANCE_LOW_TOKENS` is the fallback threshold of `1_000_000` tokens. It is used when Auto Top-Up is disabled, unavailable, unset, or configured with a non-positive threshold.

The threshold is an absolute token count rather than a percentage. The policy uses a fixed value because the product design identifies one million tokens as the point at which a few premium-model conversations can represent meaningful remaining usage.

### `AiBalanceInput`

`AiBalanceInput` supplies the inputs required by `aiBalanceTone`:

| Property | Type | Description |
| --- | --- | --- |
| `freeTokens` | `number` | The period's total free-token grant. |
| `freeUsed` | `number` | The amount of the free grant already consumed. |
| `purchasedRemaining` | `number` | Prepaid tokens still available after the free grant is spent. |
| `lowTokens` | `number \| null \| undefined` | Optional effective warning threshold. An omitted value uses the one-million-token fallback; `null` means the threshold is not known yet and suppresses the warning. |

The names correspond to the usage values supplied by the surrounding application. The module assumes callers have already mapped API or store data into this shape.

### `AutoTopUpThreshold`

`AutoTopUpThreshold` represents the part of `autoTopUpSettings` needed to calculate the workspace threshold:

- `enabled` indicates whether Auto Top-Up is active.
- `thresholdTokens` is the configured refill threshold, when present.

The interface is read-only and accepts a nullable threshold because settings can be incomplete or unavailable while data is loading.

### `aiBalanceLowTokens`

```typescript
function aiBalanceLowTokens(
  settings: AutoTopUpThreshold | null | undefined,
): number
```

This function returns the effective low-balance threshold:

1. If Auto Top-Up is enabled, convert `thresholdTokens` to a number.
2. Use that threshold only when it is greater than zero.
3. Otherwise return `AI_BALANCE_LOW_TOKENS`.

A missing settings object, disabled Auto Top-Up, missing threshold, zero threshold, or negative threshold all resolve to the one-million-token fallback.

### `aiFreeTokensExhausted`

```typescript
function aiFreeTokensExhausted(
  input: Pick<AiBalanceInput, 'freeTokens' | 'freeUsed'>,
): boolean
```

This function returns `true` when `freeUsed >= freeTokens`. Equality counts as exhaustion, so a grant with exactly all tokens consumed is treated as spent. The helper isolates this boundary rule and is also used by `aiBalanceTone`.

### `aiBalanceTone`

```typescript
function aiBalanceTone(input: AiBalanceInput): AiBalanceTone
```

This is the main policy function. It evaluates the input in this order:

1. If the free grant is not exhausted, return `default`.
2. If the free grant is exhausted and `purchasedRemaining <= 0`, return `error`.
3. If the low-balance threshold is explicitly `null`, return `default` while the threshold is unknown.
4. Otherwise compare `purchasedRemaining` with `lowTokens`, falling back to one million tokens when `lowTokens` is omitted.
5. Return `warning` when the purchased balance is at or below the threshold; otherwise return `default`.

The ordering is important. Purchased balance is not evaluated while free tokens remain, and an exhausted free grant with zero purchased tokens is an error rather than a warning.

## Decision Flow

```mermaid
flowchart TD
    Start["Balance input"] --> FreeCheck{"Free grant exhausted?"}
    FreeCheck -->|"No"| DefaultFree["Return default"]
    FreeCheck -->|"Yes"| PurchasedCheck{"Purchased tokens available?"}
    PurchasedCheck -->|"No"| ErrorTone["Return error"]
    PurchasedCheck -->|"Yes"| ThresholdKnown{"Low threshold is null?"}
    ThresholdKnown -->|"Yes"| DefaultUnknown["Return default while threshold is unknown"]
    ThresholdKnown -->|"No"| Compare["Compare purchased balance with threshold"]
    Compare -->|"At or below threshold"| WarningTone["Return warning"]
    Compare -->|"Above threshold"| DefaultPurchased["Return default"]
```

The comparison is inclusive: a purchased balance exactly equal to the threshold produces `warning`.

## Threshold Resolution Flow

```mermaid
flowchart TD
    Settings["Auto Top-Up settings"] --> Enabled{"Auto Top-Up enabled?"}
    Enabled -->|"No"| Fallback["Use 1,000,000 tokens"]
    Enabled -->|"Yes"| Value["Read thresholdTokens"]
    Value --> Positive{"Threshold is greater than zero?"}
    Positive -->|"No"| Fallback
    Positive -->|"Yes"| WorkspaceThreshold["Use configured threshold"]
```

`aiBalanceLowTokens` is deliberately conservative when settings are unavailable or invalid. It does not return zero, because zero would effectively disable low-balance warnings.

## Data and Control Flow

The surrounding application obtains usage and settings, derives the threshold, and then passes a complete policy input to each display surface.

```mermaid
sequenceDiagram
    participant Usage as Usage source
    participant Settings as Auto Top-Up settings
    participant Policy as Ai Balance Tone
    participant Surface as Balance surface
    Usage->>Policy: Provide freeTokens, freeUsed, purchasedRemaining
    Settings->>Policy: Provide enabled and thresholdTokens
    Policy->>Policy: Resolve effective threshold
    Policy->>Policy: Evaluate exhaustion and purchased balance
    Policy-->>Surface: Return default, warning, or error
    Surface->>Surface: Render matching visual state
```

The module is synchronous and side-effect free. This makes the result deterministic for a given input and allows each surface to render independently while sharing the same rules.

## Behavioral Matrix

The following matrix describes the principal boundary cases. “Effective threshold” means the value supplied in `lowTokens`, or the fallback when it is omitted.

| Free grant | Purchased balance | `lowTokens` | Result | Reason |
| --- | ---: | ---: | --- | --- |
| Not exhausted | Any value | Any value | `default` | Purchased balance is not in play until the grant is spent. |
| Exhausted | `0` or less | Any value | `error` | No purchased tokens remain. |
| Exhausted | Positive and above threshold | Number | `default` | Balance is healthy. |
| Exhausted | Positive and equal to threshold | Number | `warning` | The low-balance boundary is inclusive. |
| Exhausted | Positive and below threshold | Number | `warning` | Balance is low. |
| Exhausted | Positive | `null` | `default` | Threshold is not known, so warning is held back. |
| Exhausted | Positive | Omitted | Compare with `1,000,000` | The fixed fallback applies. |

## Example Usage

```typescript
const threshold = aiBalanceLowTokens(autoTopUpSettings)

const tone = aiBalanceTone({
  freeTokens: usage.aiTokensFree,
  freeUsed: usage.aiTokensFreeUsed,
  purchasedRemaining: usage.purchasedTokensRemaining,
  lowTokens: threshold,
})
```

When settings are still loading, a caller can preserve the late-warning behavior by passing `null` directly as `lowTokens` rather than replacing it with a guessed value:

```typescript
const tone = aiBalanceTone({
  freeTokens: usage.aiTokensFree,
  freeUsed: usage.aiTokensFreeUsed,
  purchasedRemaining: usage.purchasedTokensRemaining,
  lowTokens: settingsLoading ? null : aiBalanceLowTokens(autoTopUpSettings),
})
```

The second example illustrates the distinction between an omitted threshold and an explicitly unknown threshold. Omission means “use the standard fallback”; `null` means “do not warn until the real threshold is known.”

## Invariants and Edge Cases

- Free-token exhaustion uses `>=`, not `>`. A fully consumed grant is exhausted.
- Purchased-token depletion uses `<= 0`. Zero and negative values produce `error` after the grant is exhausted.
- Low-balance detection uses `<=`. A balance exactly at the threshold is a warning.
- A non-exhausted free grant always produces `default`, even if purchased balance is zero.
- An explicit `lowTokens: null` suppresses the warning only after the free grant is exhausted and purchased tokens are positive. It does not suppress the `error` state.
- `aiBalanceLowTokens` falls back for disabled Auto Top-Up and for missing, zero, or negative configured thresholds.
- The module does not validate whether usage numbers are finite or whether token counts are internally consistent. Validation and normalization belong to the data-producing layer.

## Integration Guidance

Consumers should:

1. Read usage and Auto Top-Up settings from the existing application data layer.
2. Preserve `null` when the effective threshold is not yet known.
3. Call `aiBalanceLowTokens` when deriving a threshold from Auto Top-Up settings.
4. Call `aiBalanceTone` once for the data represented by a surface.
5. Map the returned union to local visual styles without changing the policy semantics.

Consumers should not:

- Treat purchased balance as alarming before the free grant is exhausted.
- Recreate the comparison logic in individual cards, bars, or billing sections.
- Convert an unknown threshold to zero, because that changes loading behavior into an immediate warning.
- Use `warning` as a synonym for “no tokens remain”; exhausted purchased balance is `error`.

## Testing Considerations

Tests for this module should focus on boundary behavior and the distinction between unavailable and omitted configuration:

- Free usage just below, exactly at, and above the grant.
- Purchased balance just above, exactly at, and below the effective threshold.
- Zero and negative purchased balances.
- Auto Top-Up disabled, enabled with a positive threshold, and enabled with missing or non-positive thresholds.
- `lowTokens` omitted, set to a number, and set to `null`.
- Consistent output across all consuming surfaces for identical inputs.

Because the functions are pure, these cases can be tested without a browser, network request, billing fixture, or mounted component.

## Summary

Ai Balance Tone is a small shared policy module that keeps AI-token messaging consistent across the application. It prioritizes the free grant, reports an error when purchased tokens are depleted, and reports a warning only when a known purchased balance reaches its effective threshold. Auto Top-Up can supply a workspace-specific threshold, while a fixed one-million-token fallback protects behavior when it cannot.
