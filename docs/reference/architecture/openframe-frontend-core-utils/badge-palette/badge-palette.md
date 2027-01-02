# Badge Palette

The Badge Palette module provides a controlled set of OpenFrame Design System (ODS) badge color keys and the selection logic used to assign a color to a newly created row. It keeps persisted values semantic and token-based rather than storing raw hexadecimal colors.

The module is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the frontend application. The implementation is maintained in the upstream [`badge-palette.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/badge-palette.ts).

## Purpose and Scope

Badge Palette has three responsibilities:

- Define the complete, ordered set of supported badge palette keys.
- Narrow unknown input to a valid `BadgePaletteKey` with a runtime type guard.
- Choose a palette key for a new row while preferring colors not already present in an exclusion list.

It does not render a badge, resolve a key to a CSS class, or persist a selected value. Those responsibilities belong to the consuming UI and data layers. This module returns only semantic keys such as `success` or `cyanSoft`.

## Module Architecture

Badge Palette is a small, dependency-free utility layer. The constant is the source of truth for both the compile-time union type and the runtime validation and selection behavior.

```mermaid
flowchart TD
    PaletteConstant["BADGE_PALETTE: Ordered Key Set"] --> PaletteType["BadgePaletteKey: Literal Union"]
    PaletteConstant --> KeyGuard["isBadgePaletteKey: Runtime Narrowing"]
    PaletteConstant --> ColorPicker["pickBadgePaletteColor: Selection"]
    ColorPicker --> SemanticKey["Selected Semantic Key"]
    SemanticKey --> Consumer["Row or Status Badge Consumer"]
```

### Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `BADGE_PALETTE` | Read-only tuple | Lists the ten supported palette keys in selection order. |
| `BadgePaletteKey` | Type | Derives a union of the tuple's literal values. |
| `isBadgePaletteKey` | Type guard | Checks whether an unknown value is a string contained in `BADGE_PALETTE`. |
| `pickBadgePaletteColor` | Function | Selects a valid key, preferring keys absent from the `avoid` list. |

## Palette Contract

`BADGE_PALETTE` contains five hue families, each represented by a regular and a soft variant where applicable in the naming scheme:

| Key | Intended Semantic Role |
| --- | --- |
| `cyan` | Cyan brand or informational hue. |
| `cyanSoft` | Soft cyan variant. |
| `pink` | Pink brand or accent hue. |
| `pinkSoft` | Soft pink variant. |
| `openYellow` | OpenFrame yellow hue. |
| `warning` | Warning attention hue. |
| `green` | Green brand or positive hue. |
| `success` | Success attention hue. |
| `red` | Red brand or destructive hue. |
| `error` | Error attention hue. |

The exact visual treatment is resolved by the consuming ODS badge implementation. The palette module deliberately stores keys rather than hexadecimal values, which allows visual tokens to remain centralized and theme-aware.

### Type Derivation

The tuple is declared with `as const`. Consequently, `BadgePaletteKey` is the literal union of the tuple entries rather than a general `string`:

```typescript
export type BadgePaletteKey =
  | 'cyan'
  | 'cyanSoft'
  | 'pink'
  | 'pinkSoft'
  | 'openYellow'
  | 'warning'
  | 'green'
  | 'success'
  | 'red'
  | 'error'
```

The displayed union is equivalent to the source expression `(typeof BADGE_PALETTE)[number]`; the source expression remains the authoritative declaration. Adding or removing a palette entry updates the type automatically.

## Runtime Validation

`isBadgePaletteKey(value)` accepts `unknown` and returns a boolean type predicate:

```typescript
function isBadgePaletteKey(value: unknown): value is BadgePaletteKey
```

Validation proceeds in two stages:

1. Confirm that the input is a JavaScript string.
2. Check membership in the read-only palette tuple using `includes`.

This protects consumers at boundaries such as API responses, persisted records, URL parameters, or untyped configuration. When the function returns `true`, TypeScript can safely narrow the value to `BadgePaletteKey` in the current control-flow branch.

```typescript
const storedValue: unknown = readStoredBadgeColor()

if (isBadgePaletteKey(storedValue)) {
  // storedValue is narrowed to BadgePaletteKey here.
  renderBadgeWithPalette(storedValue)
}
```

Values that are not strings are rejected, including `null`, `undefined`, numbers, objects, and arrays. Strings that are not exact entries are also rejected; the guard does not normalize case, trim whitespace, or accept hexadecimal colors.

## Color Selection

`pickBadgePaletteColor` selects a key for a new row:

```typescript
function pickBadgePaletteColor(options?: {
  avoid?: ReadonlyArray<string | null | undefined>
  random?: () => number
}): BadgePaletteKey
```

The function supports two optional inputs:

- `avoid`: Existing palette values that should not be repeated while an unused option remains.
- `random`: A random-number provider, defaulting to `Math.random`, that can be injected for deterministic tests or controlled simulations.

### Selection Algorithm

1. Default `avoid` to an empty array when no options are supplied.
2. Convert `avoid` to a `Set` for membership checks.
3. Filter `BADGE_PALETTE` to produce `free`, the keys not present in the set.
4. Use `free` when at least one key remains; otherwise use the complete palette as the pool.
5. Compute an index from the injected random value with `Math.floor(random() * pool.length) % pool.length`.
6. Return the key at that index.

```mermaid
flowchart TD
    Start["Start"] --> ReadOptions["Read avoid and random options"]
    ReadOptions --> BuildUsed["Build Set from avoid"]
    BuildUsed --> FindFree["Filter palette to unused keys"]
    FindFree --> HasFree{{"Unused keys remain?"}}
    HasFree -->|"Yes"| UseFree["Use unused keys as pool"]
    HasFree -->|"No"| UseAll["Use complete palette as pool"]
    UseFree --> ComputeIndex["Compute random pool index"]
    UseAll --> ComputeIndex
    ComputeIndex --> ReturnKey["Return BadgePaletteKey"]
```

### Avoidance Semantics

Avoidance is best-effort rather than a hard exclusion:

- If `avoid` contains some valid keys, those keys are removed from the candidate pool.
- Unknown strings and nullish values do not match any palette entry and therefore have no effect.
- Duplicate entries in `avoid` have no additional effect because membership is represented by a `Set`.
- If every palette key has been used, the function falls back to all ten keys so it always returns a value.
- The order of `BADGE_PALETTE` determines the fallback pool order and the order of candidates before random selection.

```typescript
const selected = pickBadgePaletteColor({
  avoid: ['cyan', 'success'],
})

// selected is guaranteed to be a BadgePaletteKey and, while alternatives exist,
// will not be 'cyan' or 'success'.
```

## Data Flow

The typical flow starts with existing row values and ends with a semantic key passed to a badge-rendering consumer. Rendering and token resolution occur outside this module.

```mermaid
sequenceDiagram
    participant RowStore as "Row Data"
    participant Picker as "Badge Palette"
    participant Consumer as "Badge Consumer"
    RowStore->>Picker: Existing palette values as avoid
    Picker->>Picker: Build unused candidate pool
    Picker->>Picker: Select using random provider
    Picker-->>RowStore: New BadgePaletteKey
    RowStore->>Consumer: Persisted or in-memory key
    Consumer->>Consumer: Resolve key to ODS badge styling
```

## Integration Guidance

### Assigning a New Row Color

Pass colors already assigned to neighboring or related rows through `avoid`. The picker supplies a valid semantic key and handles exhaustion automatically.

```typescript
const existingColors = rows.map(row => row.badgePalette)
const newColor = pickBadgePaletteColor({ avoid: existingColors })

const nextRow = {
  ...row,
  badgePalette: newColor,
}
```

The source data may include null or undefined values. The function's `avoid` type explicitly permits those values, so callers do not need to pre-filter them.

### Validating External Data

Use the type guard before passing stored or external data into code that expects `BadgePaletteKey`.

```typescript
function getBadgePalette(value: unknown): BadgePaletteKey | undefined {
  return isBadgePaletteKey(value) ? value : undefined
}
```

Do not cast arbitrary input directly to `BadgePaletteKey`; that bypasses the runtime contract and can cause downstream style lookup failures.

### Deterministic Tests

Inject a `random` function when a test needs a predictable selection. For a pool of length `n`, a provider returning `0` selects the first entry, while a provider returning a value in the upper part of the `[0, 1)` range selects a later entry according to the index calculation.

```typescript
const firstColor = pickBadgePaletteColor({
  avoid: ['cyan'],
  random: () => 0,
})

// firstColor is the first available palette key: 'cyanSoft'.
```

A custom random provider should follow the normal `Math.random` contract and return a finite value in the interval from zero, inclusive, to one, exclusive. The module does not clamp or validate that provider's output.

## Invariants and Edge Cases

- Every return value from `pickBadgePaletteColor` is typed as and selected from `BADGE_PALETTE`.
- `isBadgePaletteKey` and `pickBadgePaletteColor` share the same tuple, so validation and generation cannot drift through separate lists.
- The picker does not mutate `avoid` or `BADGE_PALETTE`.
- The picker does not guarantee global uniqueness across calls or across application sessions.
- Uniqueness is local to one call's `avoid` set and lasts only while at least one palette entry is free.
- The picker uses a uniform random index over the selected pool when the random provider behaves like `Math.random`.
- Palette keys are case-sensitive and are not transformed.
- The palette contains no raw color values, CSS declarations, or rendering components.

## Change Considerations

When changing the palette, update the tuple first and review all consumers that map palette keys to ODS styles. Because `BadgePaletteKey` is derived from the tuple, TypeScript will expose many incomplete mappings at compile time, but dynamic data still requires `isBadgePaletteKey` at runtime.

Preserve the following compatibility properties unless the data model and consumers are migrated together:

1. Existing stored keys remain valid.
2. The picker continues to return only supported keys.
3. The fallback behavior remains able to select a color after all entries appear in `avoid`.
4. ODS token names remain the persistence boundary rather than hexadecimal colors.

The module's upstream source is [`openframe-frontend-core/src/utils/badge-palette.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/badge-palette.ts).