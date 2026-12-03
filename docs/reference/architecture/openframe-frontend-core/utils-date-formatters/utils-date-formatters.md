# Utils Date Formatters

The Utils Date Formatters module provides calendar-date presentation helpers for OpenFrame frontend applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is executed by this repository's web application. The module exposes three narrowly scoped functions for long, abbreviated, and slash-separated date displays.

The implementation is deliberately calendar-day safe: it reads the `YYYY-MM-DD` portion written in the input string and renders that day with a UTC-pinned formatter. This prevents date-only values from moving to the previous day when a browser runs in a timezone west of UTC.

## Module Identity

| Property | Value |
| --- | --- |
| Display name | Utils Date Formatters |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/utils/date-formatters.ts` |
| Runtime consumer | `apps/web` in OpenFrame OSS Frontend |
| Public functions | `formatReleaseDate`, `formatDateShort`, `formatDateSlashUTC` |
| Direct formatter dependency | `formatDateWithTimezone` from `./format` |

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/date-formatters.ts).

## Responsibilities

The module has four primary responsibilities:

- Extract the calendar-day head from an ISO date or date-time string.
- Preserve the written day instead of allowing JavaScript date parsing to apply a local timezone shift.
- Delegate locale-aware rendering and style selection to `formatDateWithTimezone`.
- Return the original input when it does not contain a valid three-part date head.

It does not parse arbitrary date formats, perform date arithmetic, convert instants between timezones, or validate that the extracted year, month, and day are numerically valid beyond checking that the input has three hyphen-separated parts.

## Architecture Overview

Utils Date Formatters is a small adapter layer around the shared formatting primitive in `./format`. Its private helpers normalize the input shape, while the three exported functions select a display style.

```mermaid
flowchart TD
    Caller["UI card or presentation caller"] --> Public["Exported date formatter"]
    Public --> DayHead["formatDayHead"]
    DayHead --> Split["splitYmd"]
    Split --> DateHead["YYYY-MM-DD calendar head"]
    DateHead --> Shared["formatDateWithTimezone from ./format"]
    Shared --> Result["Formatted calendar date"]
    Split --> Fallback["Original input unchanged"]
```

### Dependency Boundary

The module owns input-shape handling and preset selection. The shared `formatDateWithTimezone` function owns the final rendering behavior for the selected `ZonedDateStyle`.

```mermaid
flowchart LR
    Input["ISO date or date-time string"] --> Formatters["Utils Date Formatters"]
    Formatters -->|"calendar day and style"| Shared["formatDateWithTimezone"]
    Shared --> Output["localized date string"]
    Formatters -->|"no YYYY-MM-DD head"| Unchanged["original input"]
```

## Input Handling

### Calendar-Day Extraction

`splitYmd` performs a structural split:

1. It takes the text before the first `T` character.
2. It splits that head on `-`.
3. It returns the first three parts as a `[year, month, day]` tuple when the head has exactly three parts.
4. It returns `null` for any other shape.

For a date-time such as `2025-11-11T15:30:00Z`, the time portion is discarded before formatting. For a date-only value such as `2025-11-11`, the same date head is used directly.

This approach is important because constructing a JavaScript `Date` from a date-only ISO string can cause the displayed day to shift in local time. Utils Date Formatters instead reconstructs the extracted head and passes it to the shared formatter with UTC behavior.

### Fallback Behavior

`formatDayHead` returns the original `dateString` when either of these operations cannot produce a formatted result:

- `splitYmd` cannot find a three-part date head.
- `formatDateWithTimezone` returns a falsy result.

The fallback makes the helpers non-throwing presentation utilities for malformed, incomplete, or unexpected input.

## Public API

### `formatReleaseDate`

```typescript
formatReleaseDate(dateString: string): string
```

Formats the calendar day using the `long` style. The documented presentation is equivalent to `November 11, 2025`.

Use this form where a release or publication date is shown as a descriptive, human-readable label.

### `formatDateShort`

```typescript
formatDateShort(dateString: string): string
```

Formats the calendar day using the `medium` style. The documented presentation is equivalent to `Jan 5, 2025`.

The short-month-day-year shape is intended for compact cards and repeated administrative displays, including waitlist, publication, media, investor, and campaign surfaces, as well as the campaign card used by chat.

### `formatDateSlashUTC`

```typescript
formatDateSlashUTC(dateString: string): string
```

Formats the calendar day using the `numeric` style. The documented presentation is equivalent to `11/11/2025`.

This compact form is used by product-release and customer-interview card presentations where a slash-separated month/day/year layout is preferred. Despite the name, the function does not convert an instant; it preserves the written calendar day through UTC-pinned rendering.

## Style Mapping

| Exported function | Internal style | Example shape | Primary presentation use |
| --- | --- | --- | --- |
| `formatReleaseDate` | `long` | `November 11, 2025` | Release and publication labels |
| `formatDateShort` | `medium` | `Jan 5, 2025` | Compact cards and admin surfaces |
| `formatDateSlashUTC` | `numeric` | `11/11/2025` | Compact release and customer-interview cards |

The functions share the same parsing and timezone-safe path. Only the selected `ZonedDateStyle` changes.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive dateString"] --> Head["Take text before first T"]
    Head --> Parts["Split head on hyphen"]
    Parts --> Valid{{"Exactly three parts?"}}
    Valid -->|"No"| ReturnInput["Return original input"]
    Valid -->|"Yes"| Rebuild["Rebuild YYYY-MM-DD"]
    Rebuild --> Render["Render with UTC-pinned shared formatter"]
    Render --> Rendered{{"Formatter returned a value?"}}
    Rendered -->|"No"| ReturnInput
    Rendered -->|"Yes"| ReturnDate["Return formatted date"]
```

## Calendar-Day Safety

The central invariant is that the `YYYY-MM-DD` day written by the producer remains the day shown to the user. For example, an input beginning with `2025-11-11` remains a November 11 calendar date even when the browser is running in a timezone west of UTC.

The implementation achieves this by:

- Avoiding `new Date(...)` in the date-formatting path.
- Separating the date head from any time and timezone suffix.
- Passing the reconstructed date head to `formatDateWithTimezone` with a UTC-pinned rendering path.
- Applying the same behavior to date-only and date-time inputs.

This behavior is appropriate for values that represent a named calendar day, such as a release date. It should not be interpreted as an instant conversion utility for event timestamps.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as UI caller
    participant Formatter as Utils Date Formatters
    participant Parser as splitYmd
    participant Shared as formatDateWithTimezone
    Caller->>Formatter: Call a public formatter with dateString
    Formatter->>Parser: Extract date head
    alt Invalid date-head shape
        Parser-->>Formatter: null
        Formatter-->>Caller: Original input
    else Three-part date head
        Parser-->>Formatter: year, month, day
        Formatter->>Shared: Format rebuilt date with selected style
        alt Shared formatter returns empty result
            Shared-->>Formatter: Falsy result
            Formatter-->>Caller: Original input
        else Shared formatter succeeds
            Shared-->>Formatter: Formatted calendar date
            Formatter-->>Caller: Formatted date
        end
    end
```

## Usage Guidance

- Use `formatReleaseDate` when readability and an expanded month name matter.
- Use `formatDateShort` for dense cards, tables, and repeated date metadata.
- Use `formatDateSlashUTC` when the surrounding product surface uses a compact numeric date convention.
- Pass ISO-like values whose calendar-day head is in `YYYY-MM-DD` form.
- Treat the returned string as presentation output, not as a value for sorting or date arithmetic.
- Keep instant-specific and relative-time behavior in the broader date utility and formatting layers rather than adding it to this module.

## Edge Cases and Guarantees

| Input characteristic | Result |
| --- | --- |
| `YYYY-MM-DD` date-only value | Formats the written calendar day |
| `YYYY-MM-DDTHH:mm:ss...` date-time value | Ignores the time portion and formats the written date head |
| Head with anything other than three hyphen-separated parts | Returns the original input |
| Shared formatter returns a falsy value | Returns the original input |
| Date head has three parts but unusual or invalid numeric content | The input is structurally accepted and delegated to the shared formatter |

The last case is intentional: `splitYmd` is a shape extractor, not a full date validator. Validation requirements belong at the data boundary that supplies the string.

## Testing Considerations

Tests for this module should verify behavior at the public-function boundary rather than coupling to the private helper implementation. Important cases include:

- Long, medium, and numeric style selection.
- Date-only input preservation across timezone settings.
- Date-time input with a `T` suffix.
- A date value with a timezone suffix whose written day must remain unchanged.
- Malformed input with no valid three-part date head.
- Fallback when the shared formatter returns an empty result.
- Consistent handling across all three exported functions.

A useful regression test runs the same date-only input under a timezone west of UTC and asserts that the formatted day does not become the preceding calendar day.

## Maintenance Notes

Utils Date Formatters is intentionally small and centralized. When changing date presentation behavior:

1. Preserve the calendar-day invariant unless the product requirement explicitly changes from calendar dates to instants.
2. Prefer adding or adjusting a shared `ZonedDateStyle` mapping over duplicating month-name arrays or parsing logic.
3. Keep fallback behavior stable so malformed display data does not cause a rendering exception.
4. Update callers and tests when changing an output style, because multiple administrative and chat card surfaces rely on the shared presets.
5. Keep the implementation aligned with the source artifact version consumed by OpenFrame OSS Frontend.

## Summary

Utils Date Formatters is the calendar-date presentation boundary for three common display conventions. It extracts the written ISO day, avoids local timezone shifts, delegates rendering to `formatDateWithTimezone`, and provides a safe original-input fallback. Its small API keeps date presentation consistent across release, administrative, customer-interview, media, campaign, investor, waitlist, and chat card surfaces.
