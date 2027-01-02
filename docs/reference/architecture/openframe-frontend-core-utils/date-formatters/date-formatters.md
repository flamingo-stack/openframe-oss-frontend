# Date Formatters

The Date Formatters module provides a small, consistent set of calendar-date presentation helpers for OpenFrame frontend applications. It is implemented by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend and focuses on rendering the calendar day written in an ISO date or date-time string without introducing a client-timezone shift.

The module exposes four formatters:

- `formatReleaseDate` for long, human-readable dates.
- `formatDateShort` for abbreviated month, day, and year output.
- `formatDayShort` for abbreviated month and day output without a year.
- `formatDateSlashUTC` for compact numeric month/day/year output.

Implementation source: [`date-formatters.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/date-formatters.ts) in the OpenFrame OSS Library.

## Module Role

Date Formatters is a presentation-layer utility rather than a date-storage or date-arithmetic module. Its primary contract is to preserve the `YYYY-MM-DD` calendar portion supplied by the caller while selecting a stable display style. This is important for date-only values: constructing a JavaScript `Date` directly from a date-only string can cause the displayed day to move backward or forward when the browser is west or east of UTC.

The module is part of the `openframe-frontend-core-utils` area of the shared frontend library. The OpenFrame OSS Frontend consumes that library as `@flamingo-stack/openframe-frontend-core` from the pinned package URL recorded in the repository ecosystem metadata.

## Architecture Overview

The implementation has three layers:

1. Public formatter functions select a semantic display style.
2. `formatDayHead` extracts and validates the calendar-date head.
3. `formatDateWithTimezone` performs the final locale-aware rendering with a UTC-pinned date representation.

```mermaid
flowchart TD
    Caller["OpenFrame UI or shared component"] --> Public["Public date formatter"]
    Public --> DayHead["formatDayHead"]
    DayHead --> Split["splitYmd"]
    Split --> UtcFormat["formatDateWithTimezone"]
    UtcFormat --> Output["Stable display string"]
    DayHead --> Fallback["Original input fallback"]
```

The lower-level formatter is supplied by the shared `format` utility. Its contract accepts a date input, an optional timezone, a `ZonedDateStyle` value or `Intl.DateTimeFormatOptions`, and optional locale behavior. Date Formatters passes the extracted date head and a style, while leaving the timezone argument `null`, so the helper renders the calendar day represented by the normalized date head rather than interpreting the original date-time in the viewer's local timezone.

## Input Normalization

### Extracting the Calendar Day

`splitYmd` performs deliberately narrow parsing:

1. It takes the text before the first `T`.
2. It splits that text on hyphens.
3. It accepts the result only when it contains exactly three parts.
4. It returns the year, month, and day strings as a tuple.

For an input such as `2025-11-11T23:30:00.000Z`, the extracted head is `2025-11-11`. For a date-only input such as `2025-11-11`, the same head is retained. The normalized parts are then joined back into `2025-11-11` before rendering.

```mermaid
flowchart LR
    Input["ISO date or date-time string"] --> Head["Text before T"]
    Head --> Parts["Split on hyphens"]
    Parts --> Valid{{"Exactly three parts?"}}
    Valid -->|"Yes"| Join["Join year, month, and day"]
    Valid -->|"No"| Original["Return original input"]
    Join --> Render["Render with UTC-pinned style"]
```

This strategy intentionally does not parse the entire input as a JavaScript `Date` before identifying the day. That avoids the date-only timezone behavior documented in the source comments.

### Fallback Behavior

If the input does not have a three-part hyphenated date head, `formatDayHead` returns the original input unchanged. If the shared renderer returns an empty string, the original input is also returned. Consequently, these helpers are presentation-safe for malformed or unsupported input: they do not silently replace an unrecognized value with an empty label.

The implementation does not validate calendar correctness beyond the shape of the date head. For example, the formatter delegates the validity of the reconstructed date to `formatDateWithTimezone`; callers should provide valid ISO calendar values when they require a rendered date rather than the fallback text.

## Public API

### `formatReleaseDate`

`formatReleaseDate(dateString: string): string` renders a long calendar date using the `long` style.

Typical output is `November 11, 2025`. It is intended for release-oriented copy where the month should be fully written and the year should remain visible.

### `formatDateShort`

`formatDateShort(dateString: string): string` renders the date using the `medium` style.

Typical output is `Jan 5, 2025`. The source describes this as the shared short-month-day-year shape used by hub administration cards and library chat cards. It is appropriate when the year is part of the visible record identity but a full month name would consume unnecessary space.

### `formatDayShort`

`formatDayShort(dateString: string): string` renders the `monthDay` style.

Typical output is `Jan 5`. This is useful when the surrounding interface already communicates the year, or when items are grouped under a year heading.

### `formatDateSlashUTC`

`formatDateSlashUTC(dateString: string): string` renders the `numeric` style.

Typical output is `11/11/2025`. Despite the historical `UTC` name, the key behavior is not conversion of the original timestamp into a user's timezone. The function extracts the written calendar day first, then renders that day through the shared formatter. The source identifies product-release and customer-interview cards as consumers of this compact layout.

## Style Selection

The public functions are thin semantic aliases over `formatDayHead`:

| Function | Shared style | Intended shape | Year included |
| --- | --- | --- | --- |
| `formatReleaseDate` | `long` | Full month, day, year | Yes |
| `formatDateShort` | `medium` | Abbreviated month, day, year | Yes |
| `formatDayShort` | `monthDay` | Abbreviated month and day | No |
| `formatDateSlashUTC` | `numeric` | Numeric month, day, year | Yes |

The styles are members of the shared `ZonedDateStyle` type. The shared formatter currently uses the `en-US` locale by default unless its own optional viewer-locale behavior is requested. Date Formatters does not request viewer-locale rendering, so its output is intended to remain consistent across clients.

## Data Flow

```mermaid
sequenceDiagram
    participant Consumer as UI Consumer
    participant Formatter as Public Formatter
    participant Parser as splitYmd
    participant Renderer as formatDateWithTimezone
    Consumer->>Formatter: Provide date string
    Formatter->>Parser: Extract calendar-date head
    alt Date head is valid
        Parser-->>Formatter: year, month, day
        Formatter->>Renderer: Render normalized day with selected style
        Renderer-->>Formatter: Formatted date
        Formatter-->>Consumer: Display string
    else Date head is not valid
        Parser-->>Formatter: No date head
        Formatter-->>Consumer: Original input
    end
```

## Dependency Boundaries

Date Formatters depends on one shared rendering primitive:

- `formatDateWithTimezone` supplies date conversion, style mapping, and locale-aware `Intl.DateTimeFormat` rendering.
- `ZonedDateStyle` supplies the type-level vocabulary for the four styles used here.

The module does not own timezone arithmetic, locale selection, date parsing for arbitrary formats, or relative-time calculations. Those concerns belong to the shared formatting and date utility layers. Keeping those responsibilities below the public wrappers prevents individual cards and pages from implementing incompatible month-name arrays or timezone workarounds.

```mermaid
flowchart LR
    DateFormatters["Date Formatters"] --> SharedFormat["Shared format utility"]
    SharedFormat --> Intl["Intl date rendering"]
    DateFormatters --> Consumers["Release and card presentation"]
    SharedFormat --> Other["Other shared date presentation"]
```

## Usage Guidance

Use Date Formatters when the input represents a calendar date or when the product requirement is to display the date portion exactly as written.

```typescript
import {
  formatDateShort,
  formatDateSlashUTC,
  formatDayShort,
  formatReleaseDate,
} from '@flamingo-stack/openframe-frontend-core'

const publishedAt = '2025-11-11T23:30:00.000Z'

formatReleaseDate(publishedAt)   // November 11, 2025
formatDateShort(publishedAt)     // Nov 11, 2025
formatDayShort(publishedAt)      // Nov 11
formatDateSlashUTC(publishedAt)  // 11/11/2025
```

The examples illustrate the API shape and style families. Exact punctuation and locale behavior remain governed by the shared formatter.

### Choosing a Formatter

- Choose `formatReleaseDate` for detail views, release metadata, or prose-like date labels.
- Choose `formatDateShort` for compact cards where the year must remain visible.
- Choose `formatDayShort` for grouped lists or contexts that provide the year elsewhere.
- Choose `formatDateSlashUTC` when the surrounding design specifies a numeric slash-separated date.

Do not use these functions to calculate durations, compare timestamps, or express relative time. Preserve the original timestamp for those operations and use a date-arithmetic utility instead.

## Operational Invariants

The module is designed around the following invariants:

1. A valid `YYYY-MM-DD` head is rendered as the same written calendar day on every client timezone.
2. Date-time suffixes after the `T` do not change the selected calendar day.
3. Public functions differ by display style, not by parsing strategy.
4. Invalid or unsupported date-head shapes retain the original input.
5. Rendering behavior is centralized in `formatDateWithTimezone` rather than duplicated in each formatter.

## Testing Considerations

Tests for this module should emphasize boundary behavior rather than only ordinary dates:

- A date-only value such as `2025-11-11` should remain November 11 in west-of-UTC environments.
- A date-time value should use the date before `T`, even when its timestamp would cross a local calendar boundary.
- Each public function should select its documented style.
- An input without exactly three hyphen-separated date-head parts should be returned unchanged.
- A renderer failure represented by an empty result should also preserve the input.
- Leap days and year boundaries should be tested with valid ISO calendar values.

## Source and Ownership

Date Formatters is assembled into OpenFrame OSS Frontend at runtime from the OpenFrame OSS Library dependency, not reimplemented in the application repository. Changes to parsing, style selection, or timezone behavior should therefore be reviewed against the shared library's public API and its consumers. The authoritative implementation is the pinned source file linked above.
