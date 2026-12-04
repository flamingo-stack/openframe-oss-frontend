# Utils Badge Palette

The Utils Badge Palette module provides a small, deterministic vocabulary of badge-colour keys and the selection logic used to assign a colour to a newly created row. It keeps persisted values semantic and token-based rather than storing raw colour values, while helping neighbouring rows receive distinct visual treatments.

The module is implemented by the shared OpenFrame Frontend Core artifact and is consumed at runtime by applications in OpenFrame OSS Frontend. Source: [badge-palette.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/badge-palette.ts).

## Module Responsibilities

Utils Badge Palette has three responsibilities:

- Define the complete set of supported badge-palette keys through `BADGE_PALETTE`.
- Validate unknown input with `isBadgePaletteKey`.
- Select a key for a new row with `pickBadgePaletteColor`, preferring keys that are not present in an avoidance list.

The palette is an ordered, immutable TypeScript tuple. Its order is part of the selection behaviour when a caller supplies a predictable random function, so changes to the tuple should be treated as behavioural changes.

## Architecture Overview

Utils Badge Palette is a dependency-light utility layer. It does not fetch data, maintain application state, access browser APIs, or render UI. A consuming feature supplies existing assignments and receives a semantic key that can later be interpreted by a badge component or design-token layer.

```mermaid
flowchart LR
    Consumer["Feature Or Row Creator"] --> Selector["pickBadgePaletteColor"]
    Selector --> Palette["BADGE_PALETTE"]
    Selector --> Key["Badge Palette Key"]
    Key --> Badge["Status Badge Or Styling Layer"]
    Stored["Persisted Palette Value"] --> Validator["isBadgePaletteKey"]
    Validator --> Accepted["Accepted Or Rejected Input"]
    Palette --> Validator
```

## Palette Vocabulary

`BADGE_PALETTE` contains ten keys. They represent five hue families, with a solid and soft variant for each family:

| Hue family | Solid key | Soft key | Intended role |
| --- | --- | --- | --- |
| Cyan | `cyan` | `cyanSoft` | Brand or informational emphasis |
| Pink | `pink` | `pinkSoft` | Brand or categorical emphasis |
| Open yellow | `openYellow` | Not separately named | Brand or attention emphasis |
| Warning | `warning` | Not separately named | Warning attention state |
| Green | `green` | `success` | Positive or healthy state |
| Red | `red` | `error` | Error or destructive attention state |

The source describes these as ODS-token-backed schemes. The utility stores and returns keys, not hex values. The exact visual mapping from a key to a rendered colour belongs to the consuming badge or design-token implementation.

> The list contains ten keys but does not encode a strict pair relationship for every key. In particular, `openYellow`, `warning`, `green`, `success`, `red`, and `error` are individual semantic keys. Consumers should use the keys as published rather than deriving names by string manipulation.

## Core Components

### `BADGE_PALETTE`

`BADGE_PALETTE` is an `as const` tuple containing the supported keys:

- `cyan`
- `cyanSoft`
- `pink`
- `pinkSoft`
- `openYellow`
- `warning`
- `green`
- `success`
- `red`
- `error`

Because the tuple is declared with `as const`, TypeScript derives the `BadgePaletteKey` union from its entries. This gives callers a constrained return type while retaining a runtime list for validation and selection.

### `BadgePaletteKey`

`BadgePaletteKey` is the union of all entries in `BADGE_PALETTE`. It is the semantic value that should be stored, passed between components, or used to select a design-token scheme.

The type prevents valid application code from accidentally returning arbitrary strings. Runtime validation remains necessary when values originate from persisted data, API responses, URL parameters, or other untyped boundaries.

### `isBadgePaletteKey`

`isBadgePaletteKey(value: unknown): value is BadgePaletteKey` checks two conditions:

1. The value is a string.
2. The string occurs in `BADGE_PALETTE`.

The type predicate narrows the value to `BadgePaletteKey` after a successful check. Invalid values, including non-string values and strings that resemble a palette name but are not published entries, return `false`.

The function does not normalise case, trim whitespace, map aliases, or provide a fallback. Callers that need such behaviour must perform it before validation and should do so explicitly.

### `pickBadgePaletteColor`

`pickBadgePaletteColor` selects a palette key for a new row:

```typescript
pickBadgePaletteColor({
  avoid?: ReadonlyArray<string | null | undefined>,
  random?: () => number,
}): BadgePaletteKey
```

Its algorithm is:

1. Convert `avoid` to a `Set` named `used`.
2. Filter `BADGE_PALETTE` to produce the keys not found in `used`.
3. Use the unused keys as the selection pool when at least one is available.
4. If every key is already used, fall back to the complete palette.
5. Select an index from the pool using `Math.floor(random() * pool.length) % pool.length`.

The default `avoid` value is an empty array. The default `random` function is `Math.random`.

## Selection Flow

```mermaid
flowchart TD
    Start["Request A Palette Key"] --> Inputs["Read Avoid List And Random Function"]
    Inputs --> Used["Build Set Of Used Keys"]
    Used --> Free["Filter Palette For Unused Keys"]
    Free --> Available{"Unused Keys Available?"}
    Available -->|"Yes"| FreePool["Use Unused Keys As Pool"]
    Available -->|"No"| FullPool["Use Complete Palette As Pool"]
    FreePool --> Index["Calculate Random Index"]
    FullPool --> Index
    Index --> Result["Return Palette Key"]
```

## Avoidance Semantics

The `avoid` parameter is intentionally broad: each entry may be a string, `null`, or `undefined`. Values are compared directly against palette keys through `Set.has`.

This has several consequences:

- Valid palette keys in `avoid` are excluded from the free pool.
- Unknown strings do not exclude any palette key.
- `null` and `undefined` do not match palette keys and therefore do not affect selection.
- Duplicate entries have no additional effect because the values are placed in a `Set`.
- When the avoidance list contains every palette key, repetition is allowed by falling back to the full palette.

The utility does not validate or repair the avoidance list. This is useful when callers collect values from heterogeneous row data, because invalid or missing values are harmless during selection.

## Randomness And Testability

The `random` option is injectable. Production callers normally omit it and use `Math.random`; tests can pass a function that returns a known value to make the selected key predictable.

For a pool with `n` entries, a random value in the normal `Math.random` range of `0` inclusive to `1` exclusive produces an index from `0` through `n - 1`. The modulo operation keeps the index within the pool even when a custom random function returns `1`.

A test suite should prefer a small set of explicit scenarios:

- An empty avoidance list selects from the complete palette.
- A partially used palette selects only from free keys.
- An avoidance list containing every valid key permits a repeat.
- Unknown, `null`, and `undefined` avoidance entries do not remove valid keys.
- A controlled random function returns the expected position in the active pool.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Feature as "Feature"
    participant Utility as "Utils Badge Palette"
    participant Palette as "BADGE_PALETTE"
    participant Renderer as "Badge Renderer"
    Feature->>Utility: "Pass existing row colour keys"
    Utility->>Palette: "Read published key list"
    Utility->>Utility: "Build used set and free pool"
    Utility-->>Feature: "Return BadgePaletteKey"
    Feature->>Renderer: "Pass semantic key"
    Renderer->>Palette: "Resolve key to ODS-backed styling"
    Renderer-->>Feature: "Render badge"
```

## Integration Guidance

### Persist Semantic Keys

Store values such as `cyanSoft` or `warning`, not hex colours or generated CSS. This preserves the design-system boundary and allows the visual implementation to evolve independently of stored row data.

### Validate At Untyped Boundaries

Use `isBadgePaletteKey` when reading a value from an API, storage, or other untyped source. A successful check provides both runtime assurance and TypeScript narrowing.

### Select Only For New Rows

Use `pickBadgePaletteColor` when assigning a colour to a new row or entity. Existing rows should retain their stored key unless the product explicitly requires reassignment, because re-running the selector can change the visual identity users have already seen.

### Pass Relevant Existing Values

Build `avoid` from the sibling rows whose colours should be distinct. The function only knows about the values supplied in the current call; it does not inspect a store, database, or rendered DOM.

### Do Not Assume Hue Relationships

Treat `BadgePaletteKey` as an opaque union. Do not assume that a `Soft` suffix exists for every key or that keys can be converted into CSS class names without a separate mapping layer.

## Dependency Boundaries

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact, which this repository consumes at version `0.0.977` from the package preview URL recorded in the repository ecosystem facts. The utility itself has no imports in the provided source and depends only on standard JavaScript and TypeScript primitives: arrays, sets, `Math.floor`, and `Math.random`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Module["Utils Badge Palette"]
    Module --> Runtime["Application Badge Features"]
    Module --> Tokens["ODS Token Mapping In Consumer"]
```

## Operational Considerations

- **Determinism:** Selection is deterministic for a fixed palette, avoidance list, and injected random value.
- **Uniqueness:** Selection prefers an unused key but guarantees uniqueness only until all ten keys are used.
- **Persistence safety:** Semantic keys are stable identifiers; raw colour values are deliberately outside this module's contract.
- **Performance:** Selection is linear in the ten-entry palette and is effectively constant time for normal application use.
- **Failure behaviour:** The validator returns `false` for invalid input. The selector returns a valid palette key under normal random-function behaviour and does not throw for missing `avoid` or `random` options.
- **Scope:** The module does not render badges, apply CSS, persist values, or coordinate assignments across concurrent users.

## Maintenance Notes

When extending the palette, update the tuple first and allow the derived `BadgePaletteKey` type, validator, and selector to consume the new entry automatically. Review any change to tuple order because ordered filtering affects predictable test fixtures and injected-random selection.

When changing the meaning or visual treatment of an existing key, coordinate the change with the consumer that maps palette keys to ODS tokens. The utility's contract is the key vocabulary and selection policy; the rendered appearance is owned by the badge presentation layer.
