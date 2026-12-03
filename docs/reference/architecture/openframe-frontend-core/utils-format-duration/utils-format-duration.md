# Utils Format Duration

The Utils Format Duration module provides a small, deterministic utility for presenting a duration expressed in milliseconds as a minutes-and-seconds string. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications built on the OpenFrame frontend stack.

The module contains one exported function, `formatDuration`. It performs unit conversion and string formatting only; it does not read application state, access the network, or depend on browser APIs.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/utils/format-duration.ts`
- **Export:** `formatDuration`
- **Input unit:** Milliseconds
- **Output format:** `minutes:seconds`
- **Source:** [format-duration.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/format-duration.ts)

## Purpose And Responsibilities

Utils Format Duration converts a numeric duration in milliseconds into a compact display value suitable for elapsed-time labels, media controls, execution summaries, and other interfaces that need a `minutes:seconds` representation.

Its responsibilities are intentionally narrow:

1. Divide the input into whole minutes.
2. Extract the remaining whole seconds.
3. Pad the seconds field to two characters.
4. Return the two fields joined by a colon.

The function does not format hours separately, preserve fractional seconds, localize labels, or add unit words such as “minutes” or “seconds.”

## Architecture Overview

Utils Format Duration is a leaf utility in the shared frontend library. A consuming application calls the exported function with a millisecond value, and the function returns a presentation string synchronously.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core Library"]
    Core --> Utility["Utils Format Duration"]
    Utility --> Result["minutes:seconds String"]
```

The module has no child modules in the supplied module tree. Its nearest conceptual neighbors are other formatting utilities, but no dependency relationship to those modules is established by the supplied component code. Therefore, Utils Format Duration should be treated as independent rather than as a wrapper around the broader formatting module.

## Exported API

### `formatDuration`

Formats a duration in milliseconds as a minutes-and-seconds string.

```typescript
formatDuration(ms: number): string
```

#### Input

| Parameter | Type | Description |
| --- | --- | --- |
| `ms` | `number` | Duration in milliseconds. |

The implementation uses JavaScript numeric arithmetic. The supplied source does not perform explicit validation, clamping, rounding of the input as a whole, or special handling for invalid numeric values.

#### Output

The returned string has this general shape:

```text
<whole minutes>:<two-digit seconds>
```

The seconds portion is always rendered with at least two characters through `padStart(2, '0')`. The minutes portion is not padded and may contain more than two digits for long durations.

## Conversion Algorithm

The function applies two calculations:

1. `minutes` is the floor of the duration divided by `60000`, because one minute contains 60,000 milliseconds.
2. `seconds` is the floor of the remainder after removing whole minutes, divided by `1000`.

The result is assembled as `${minutes}:${seconds}` after converting the seconds value to a string and left-padding it with zeroes.

```mermaid
flowchart TD
    Input["Duration in Milliseconds"] --> Minutes["Calculate Whole Minutes"]
    Input --> Remainder["Calculate Millisecond Remainder"]
    Remainder --> Seconds["Calculate Whole Seconds"]
    Minutes --> Join["Join Minutes and Padded Seconds"]
    Seconds --> Pad["Pad Seconds to Two Digits"]
    Pad --> Join
    Join --> Output["Return minutes:seconds"]
```

Conceptually, the implementation is equivalent to:

```typescript
const minutes = Math.floor(ms / 60000);
const seconds = Math.floor((ms % 60000) / 1000);
return `${minutes}:${String(seconds).padStart(2, '0')}`;
```

## Processing Flow

The operation is synchronous and has no intermediate asynchronous state.

```mermaid
sequenceDiagram
    participant Caller
    participant Formatter
    Caller->>Formatter: formatDuration(milliseconds)
    Formatter->>Formatter: Divide by 60000 and floor
    Formatter->>Formatter: Take remainder and divide by 1000
    Formatter->>Formatter: Pad seconds to two characters
    Formatter-->>Caller: Return minutes:seconds
```

## Behavior Examples

The following examples describe the arithmetic performed by the implementation.

| Input | Minutes | Seconds | Result |
| ---: | ---: | ---: | --- |
| `0` | `0` | `0` | `0:00` |
| `1000` | `0` | `1` | `0:01` |
| `59000` | `0` | `59` | `0:59` |
| `60000` | `1` | `0` | `1:00` |
| `61500` | `1` | `1` | `1:01` |
| `125000` | `2` | `5` | `2:05` |
| `3600000` | `60` | `0` | `60:00` |

Fractional seconds are discarded because both the minute and second calculations use `Math.floor`. For example, `1500` milliseconds produces `0:01`, not `0:01.5`.

## Formatting Invariants

For ordinary non-negative finite durations, the function provides these invariants:

- The result contains one colon separating minutes and seconds.
- The seconds field represents a whole number from `00` through `59`.
- The seconds field has at least two characters.
- The minutes field is an integer with no leading-zero requirement.
- Milliseconds below the next whole second are ignored.
- Durations of one hour or longer continue increasing the minutes field instead of introducing an hours field.

These invariants make the result appropriate for compact UI labels where a fixed `MM:SS`-style seconds field is useful, while allowing the minute field to grow for longer values.

## Edge-Case Considerations

The implementation does not explicitly validate its argument. Callers should therefore provide a non-negative, finite millisecond value when they need the documented `minutes:seconds` behavior.

The source does not define domain-specific behavior for the following inputs:

- Negative numbers
- `NaN`
- Positive or negative infinity
- Non-number values passed through an untyped boundary

For negative or non-finite values, JavaScript arithmetic and string conversion determine the result. Consumers that accept external, user-entered, or loosely typed values should validate or normalize them before calling `formatDuration` if invalid input must be rejected or represented specially.

## Integration In The Frontend Stack

The function is published as part of the shared `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The consuming application supplies the duration value and owns the surrounding presentation context, such as labels, accessibility text, loading states, or localization.

```mermaid
flowchart TD
    Source["Duration Source"] --> Caller["Application Component or Utility"]
    Caller --> Format["formatDuration"]
    Format --> Display["Compact Elapsed-Time Display"]
    Display --> User["User Interface"]
```

Because Utils Format Duration returns only a string, it does not prescribe how the result is rendered. A caller may place the value in a table cell, status line, media control, execution result, or other component without coupling the formatter to that component's lifecycle.

## Performance And Side Effects

The function performs a constant number of arithmetic, string-conversion, and padding operations. Its time and space requirements are constant with respect to the input value:

- **Time complexity:** O(1)
- **Additional space:** O(1), excluding the returned string
- **Side effects:** None
- **Asynchronous behavior:** None

It does not mutate the input, access shared state, emit telemetry, or perform I/O.

## Testing Guidance

Tests for Utils Format Duration should focus on the conversion boundaries and formatting contract:

1. Verify zero duration produces `0:00`.
2. Verify sub-second and fractional-second inputs are truncated to whole seconds.
3. Verify seconds from `1` through `9` receive a leading zero.
4. Verify the minute boundary at `60000` milliseconds.
5. Verify the seconds rollover from `59` seconds to the next minute.
6. Verify durations of at least one hour remain minute-based, such as `60:00`.
7. Decide at the caller boundary how negative, non-finite, or otherwise invalid values should be handled, since this utility does not specify validation behavior.

Representative test cases can be expressed as follows:

```typescript
describe('formatDuration', () => {
  it('formats zero', () => {
    expect(formatDuration(0)).toBe('0:00')
  })

  it('pads seconds', () => {
    expect(formatDuration(5000)).toBe('0:05')
  })

  it('truncates fractional seconds', () => {
    expect(formatDuration(1500)).toBe('0:01')
  })

  it('rolls over at one minute', () => {
    expect(formatDuration(60000)).toBe('1:00')
  })
})
```

## Maintenance Notes

When changing Utils Format Duration, preserve the distinction between this module and broader date or number-formatting utilities. Changes to units, rounding, hours handling, or invalid-input behavior would alter the public display contract and should be accompanied by explicit tests and an assessment of every consuming presentation surface.

The current implementation is deliberately minimal. Any future extension should state whether it preserves the existing `minutes:seconds` output, introduces a new function for an alternate format, or changes the behavior of `formatDuration` itself.
