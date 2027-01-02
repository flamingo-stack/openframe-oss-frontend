# Count Of

The Count Of module provides one small, client-safe formatting utility: `countOf`. It turns a numeric count and its singular and plural nouns into an English phrase such as `1 device` or `2,429 devices`.

The implementation belongs to the OpenFrame Frontend Core library and is consumed at runtime by applications in this repository through that library. The utility has no imports and no application, network, or storage dependencies.

## Purpose

Count Of standardizes a common presentation concern across the frontend:

- Formats numbers with `en-US` thousands separators.
- Selects the singular noun only when the count is exactly `1`.
- Uses the caller-provided plural noun for every other count, including zero and negative values.
- Returns a ready-to-render string rather than a structured object.
- Keeps wording decisions with the caller by accepting both noun forms.

The function is intentionally English-only. It does not perform localization, grammatical inflection, rounding, validation, or numeric conversion.

## Location And Ownership

- **Library:** OpenFrame Frontend Core
- **Source file:** `openframe-frontend-core/src/utils/count-of.ts`
- **Export:** `countOf`
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source:** [Count Of implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/count-of.ts)

The source file is a leaf utility. Its zero-import design allows it to run in browser code, server-rendered code, and other JavaScript or TypeScript environments that provide `Number.prototype.toLocaleString`.

## Architecture Overview

Count Of has a single responsibility and no internal collaborators. A caller supplies the count and the two noun forms; the function formats the count, chooses a noun, and returns the combined phrase.

```mermaid
flowchart LR
    Caller["Frontend caller"] --> CountOf["countOf utility"]
    CountOf --> NumberFormat["en-US number formatting"]
    CountOf --> NounChoice["Singular or plural selection"]
    NumberFormat --> Phrase["Formatted count phrase"]
    NounChoice --> Phrase
```

### Dependency Boundary

The dependency direction is deliberately simple:

```mermaid
flowchart TD
    App["Application or component"] --> Utility["Count Of utility"]
    Utility --> Runtime["JavaScript runtime"]
    Utility --> NoImports["No imported modules"]
```

The JavaScript runtime supplies `toLocaleString`. The utility itself does not depend on OpenFrame state, UI components, hooks, schemas, APIs, or external services.

## API Reference

### `countOf`

```typescript
function countOf(count: number, one: string, many: string): string
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `count` | `number` | The numeric value to display and use for noun selection. |
| `one` | `string` | The noun to use when `count` is exactly `1`. |
| `many` | `string` | The noun to use for all other values. |

#### Return Value

Returns a string consisting of the locale-formatted count, one space, and the selected noun.

Examples:

```typescript
countOf(1, 'device', 'devices')
// "1 device"

countOf(2429, 'device', 'devices')
// "2,429 devices"
```

## Processing Flow

The function performs two independent presentation steps and combines their results:

1. Calls `count.toLocaleString('en-US')` to format the number.
2. Compares `count` with `1` using strict equality.
3. Selects `one` for an exact match; otherwise selects `many`.
4. Returns the formatted number and selected noun separated by one space.

```mermaid
flowchart TD
    Start["Receive count and noun forms"] --> Format["Format count with en-US locale"]
    Format --> Compare{{"Is count exactly 1?"}}
    Compare -->|"Yes"| Singular["Select one"]
    Compare -->|"No"| Plural["Select many"]
    Singular --> Combine["Join formatted count and noun"]
    Plural --> Combine
    Combine --> Result["Return phrase"]
```

## Behavior Matrix

| Count | Selected noun | Example result |
| ---: | --- | --- |
| `1` | `one` | `1 device` |
| `0` | `many` | `0 devices` |
| `2` | `many` | `2 devices` |
| `1000` | `many` | `1,000 devices` |
| `-1` | `many` | `-1 devices` |

The function does not interpret the meaning of the count. In particular, it does not treat `-1` as singular, and it does not special-case zero.

## Formatting And Pluralization Rules

### Number Formatting

Number formatting is delegated to the built-in `toLocaleString` method with the explicit `en-US` locale. This produces comma-separated groups for typical integer values, for example `2429` becomes `2,429`.

The function does not round, clamp, or otherwise normalize the input before formatting. As a result, the runtime's standard number formatting behavior applies to decimal, very large, non-finite, or otherwise unusual numeric values.

### Noun Selection

Pluralization uses the exact condition `count === 1`:

- Positive one uses `one`.
- Zero uses `many`.
- Values greater than one use `many`.
- Negative values use `many`.
- Decimal values other than exactly `1` use `many`.

The utility does not transform either noun. Callers must provide the correct words, including any irregular plural forms or domain-specific wording.

## Integration Guidance

Use Count Of at presentation boundaries where a concise count phrase is needed in a label, summary, card, table, or status message.

```typescript
const openTicketsLabel = countOf(openTicketCount, 'open ticket', 'open tickets');
const customerLabel = countOf(customerCount, 'customer', 'customers');
```

Prefer passing nouns that are already complete display phrases when additional context is needed. Because the function inserts only a number, a space, and one selected noun, it should not be used to assemble sentences with different word order or locale-specific grammar.

## Data Flow And Side Effects

Count Of is a pure formatting operation from the caller's perspective:

- It reads only its three arguments.
- It does not mutate the arguments.
- It does not access application state.
- It does not perform I/O.
- It does not emit events or log output.
- It returns a new string for each invocation.

```mermaid
sequenceDiagram
    participant Caller as Frontend caller
    participant Utility as Count Of utility
    participant Runtime as JavaScript runtime
    Caller->>Utility: countOf(count, one, many)
    Utility->>Runtime: Format count with en-US locale
    Runtime-->>Utility: Formatted number
    Utility-->>Caller: Number plus selected noun
```

## Limitations And Edge Cases

- **English only:** The API accepts singular and plural English words and does not provide locale-aware plural rules.
- **Exact singular match:** Only the numeric value `1` selects the singular form.
- **Caller-owned grammar:** Irregular nouns, capitalization, articles, and punctuation must be supplied by the caller.
- **No input validation:** The function does not reject unusual numbers or empty noun strings.
- **Runtime locale support:** Output depends on the JavaScript runtime's implementation of `toLocaleString`, although the requested locale is explicitly `en-US`.

For localized applications, use a localization or message-formatting layer instead of extending Count Of with locale-specific rules.

## Testing Considerations

Tests for this utility should verify both formatting and noun selection:

- `1` selects the singular noun.
- `0` selects the plural noun.
- Counts greater than `1` select the plural noun.
- Thousands receive `en-US` separators.
- Negative and decimal values follow the exact-equality rule.
- The returned phrase contains exactly one separator space between the formatted number and noun.

Representative assertions:

```typescript
expect(countOf(1, 'device', 'devices')).toBe('1 device');
expect(countOf(0, 'device', 'devices')).toBe('0 devices');
expect(countOf(2429, 'device', 'devices')).toBe('2,429 devices');
expect(countOf(-1, 'device', 'devices')).toBe('-1 devices');
```

## Summary

Count Of is a deliberately narrow shared utility in OpenFrame Frontend Core. It provides consistent `en-US` number formatting and simple singular-versus-plural selection without introducing application or library dependencies. Its small API makes it suitable for reusable frontend presentation code while leaving localization and complex grammar to higher-level systems.
