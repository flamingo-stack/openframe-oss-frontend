# Format Duration

The Format Duration module provides a small, deterministic utility for converting a duration expressed in milliseconds into a `minutes:seconds` display string. It is implemented by the OpenFrame frontend core library and is consumed by applications in this repository through that library.

Source implementation: [`format-duration.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/format-duration.ts)

## Purpose and Scope

Format Duration addresses the presentation of elapsed durations where a compact minutes-and-seconds value is sufficient. It does not parse text, convert calendar dates, apply locale-specific formatting, or render a user-interface component.

The module contains one exported function:

| Symbol | Responsibility |
| --- | --- |
| `formatDuration` | Converts milliseconds to a `minutes:seconds` string. |

The function is part of the `@flamingo-stack/openframe-frontend-core` dependency used by the OpenFrame OSS Frontend application. The dependency is pinned to a package preview version in this repository's dependency graph.

## Architecture Overview

Format Duration is a leaf-level presentation utility. Application code supplies a numeric duration, the utility performs integer unit conversion, and the caller receives a string suitable for display.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Formatter["formatDuration"]
    Formatter --> Display["minutes:seconds String"]
```

The implementation has no imports, mutable state, configuration, network calls, or dependency on browser APIs. Its only runtime dependency is the JavaScript numeric and string functionality used by the conversion and padding operations.

## Public API

### `formatDuration`

```typescript
formatDuration(ms: number): string
```

#### Input

- `ms`: A duration in milliseconds.

#### Output

A string containing:

1. The whole number of elapsed minutes.
2. A colon separator.
3. The whole number of remaining seconds, padded to at least two digits.

For example, `125000` milliseconds becomes `2:05`.

#### Formatting Contract

The implementation uses the following conversion rules:

- One minute is treated as `60000` milliseconds.
- Minutes are calculated with `Math.floor`, so fractional minutes are discarded.
- Remaining milliseconds are calculated with the remainder operator.
- Remaining seconds are calculated with `Math.floor`, so fractional seconds are discarded.
- The seconds portion is padded with a leading zero when it contains one digit.
- The minutes portion is not padded and may contain more than two digits.

## Processing Flow

```mermaid
flowchart TD
    Start["Duration in milliseconds"] --> Minutes["Calculate whole minutes"]
    Minutes --> Remainder["Calculate milliseconds remaining after minutes"]
    Remainder --> Seconds["Calculate whole remaining seconds"]
    Seconds --> Pad["Pad seconds to two digits"]
    Pad --> Join["Join minutes, colon, and seconds"]
    Join --> Result["Return formatted duration"]
```

Conceptually, the calculation is:

```text
minutes = floor(ms / 60000)
seconds = floor((ms modulo 60000) / 1000)
result = minutes + ":" + seconds padded to two digits
```

## Component Interaction

There is only one core component, so interaction is linear and synchronous. The caller owns the input and the rendering context; Format Duration owns only the conversion and string assembly.

```mermaid
sequenceDiagram
    participant Caller as "Calling Component"
    participant Utility as "formatDuration"
    Caller->>Utility: Provide duration in milliseconds
    Utility->>Utility: Calculate whole minutes
    Utility->>Utility: Calculate remaining whole seconds
    Utility->>Utility: Pad seconds and assemble string
    Utility-->>Caller: Return minutes:seconds text
```

## Examples

```typescript
formatDuration(0)          // "0:00"
formatDuration(1000)       // "0:01"
formatDuration(59000)      // "0:59"
formatDuration(60000)      // "1:00"
formatDuration(125000)     // "2:05"
formatDuration(3600000)    // "60:00"
formatDuration(3723000)    // "62:03"
```

The examples illustrate that the function reports elapsed minutes rather than wrapping minutes at an hour. A one-hour duration is therefore represented as `60:00`, not `1:00:00`.

## Boundary Behavior

### Zero and Sub-Second Values

Values below one second produce `0:00` because both unit calculations use integer flooring. Zero is also formatted as `0:00`.

### Minute Boundaries

At exactly `60000` milliseconds, the minute count increments and the seconds count resets to zero. Values immediately below that boundary remain in the preceding minute.

### Long Durations

The minutes field is unbounded by the formatter. Durations longer than one hour continue increasing the minutes value rather than introducing an hours field.

### Negative Values

The source implementation does not explicitly reject negative inputs or define a special negative-duration format. Because JavaScript's `Math.floor` and remainder behavior are applied directly, negative values can produce a negative or otherwise surprising result. Callers should provide non-negative elapsed durations when using this utility.

### Non-Finite and Invalid Numeric Inputs

The function accepts a TypeScript `number`, but it does not perform runtime validation. `NaN`, positive infinity, negative infinity, and other invalid values are passed through the arithmetic operations and may produce non-displayable output. Validation, if required, belongs at the call site or at the boundary where the duration is received.

## Data and State Characteristics

| Characteristic | Behavior |
| --- | --- |
| Input type | Number representing milliseconds |
| Output type | String |
| State | Stateless |
| Side effects | None |
| I/O | None |
| Rounding | Floors minutes and seconds |
| Seconds width | Minimum of two characters |
| Minutes width | Variable |
| Locale sensitivity | None |

The same input produces the same output regardless of application state, time zone, locale, or browser environment.

## Usage Guidance

Use Format Duration when the interface needs a compact elapsed-time label such as a playback position, timer value, processing duration, or short activity interval.

Before calling it, confirm that:

- The value is expressed in milliseconds rather than seconds.
- The value represents an elapsed duration rather than an absolute timestamp.
- A `minutes:seconds` display is appropriate for the user interface.
- Negative and non-finite values have been handled if they can occur in the data source.

Do not use it when the display requires hours, days, localized units, calendar-aware differences, or millisecond precision. Those requirements need a formatter with a different contract.

## Testing Considerations

Tests for Format Duration should cover unit conversion, padding, and boundary behavior:

| Case | Expected result |
| --- | --- |
| `0` milliseconds | `0:00` |
| Less than one second | `0:00` |
| One second | `0:01` |
| Nine seconds | `0:09` |
| Fifty-nine seconds | `0:59` |
| One minute | `1:00` |
| One minute and five seconds | `1:05` |
| One hour | `60:00` |
| A duration with discarded milliseconds | Seconds are floored |
| A negative or non-finite value | Verify caller validation policy |

A useful test strategy is to test values immediately before and after each second and minute boundary. This confirms that the remainder calculation and flooring behavior remain stable.

## Complexity and Operational Profile

Format Duration performs a fixed number of arithmetic, remainder, flooring, string conversion, and padding operations. Its time and space complexity are both constant, or `O(1)`. It is appropriate for use in render-time formatting and repeated list-item presentation, provided callers do not pass invalid values that the utility is not designed to validate.

## Summary

Format Duration is a focused, stateless adapter from millisecond durations to compact `minutes:seconds` text. It floors partial units, pads the seconds field to two digits, preserves accumulated minutes beyond an hour, and leaves input validation to callers. The implementation is supplied by the OpenFrame frontend core library rather than defined locally in the OpenFrame OSS Frontend application.
