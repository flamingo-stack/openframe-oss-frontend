# Chat Day Label Utils

## Overview

The Chat Day Label Utils module provides the shared day-caption rule for chat history surfaces. Its primary export, `chatDayLabel`, converts a chat timestamp into a short human-readable label such as `Today`, `Yesterday`, `9 Oct`, or `Oct 9, 2025`.

The utility is intentionally presentation-oriented rather than a general date parser. It accepts a `Date`, an ISO-compatible date string, or a missing value, and returns either a localized label or `null` when no usable timestamp is available. The chat page header and grouped history views can therefore use one formatting rule and omit the caption when the input is absent or invalid.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The implementation source is [`chat-day-label.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-day-label.ts).

## Module Structure

The module tree identifies two core components for this module:

| Component | Responsibility |
| --- | --- |
| `chatDayLabel` | Normalizes a timestamp, classifies it relative to today and yesterday, and formats older dates. |
| `FileIconProps` | A file-manager presentation type included in the component inventory. It is not imported or used by `chatDayLabel`. |

`chatDayLabel` is the functional center of the module. `FileIconProps` belongs to the same indexed component inventory but represents an unrelated file-manager contract, so it does not participate in the chat-label execution path.

## Architecture Overview

```mermaid
flowchart LR
    ChatSurface["Chat header or history group"] --> ChatDayLabel["chatDayLabel"]
    ChatDayLabel --> InputCheck["Validate timestamp"]
    InputCheck --> RelativeDay["Compare with today and yesterday"]
    RelativeDay --> Today["Today"]
    RelativeDay --> Yesterday["Yesterday"]
    RelativeDay --> OlderDate["formatDateWithTimezone"]
    OlderDate --> ViewerTimezone["VIEWER_TIMEZONE and viewer locale"]
    ChatDayLabel --> Missing["null for missing or invalid input"]
```

The utility sits between chat presentation code and the shared date-formatting infrastructure. It owns the semantic labels for recent days and delegates older-date rendering to `formatDateWithTimezone`, using the shared `VIEWER_TIMEZONE` constant and viewer-locale option.

## Core Component

### `chatDayLabel`

`chatDayLabel` has the following contract:

```typescript
function chatDayLabel(
  timestamp: Date | string | null | undefined,
  now: Date = new Date(),
): string | null
```

#### Inputs

- `timestamp`: A `Date`, a date string accepted by the JavaScript `Date` constructor, `null`, or `undefined`.
- `now`: An optional reference date used for day classification. It defaults to the current time and is useful for deterministic tests or controlled rendering.

#### Outputs

- `Today` when the timestamp is on or after the start of the current day.
- `Yesterday` when the timestamp is before today but on or after the start of the preceding day.
- A localized short date for older timestamps.
- `null` when the timestamp is missing or cannot be parsed into a valid time value.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive timestamp and reference time"] --> Present{{"Timestamp present?"}}
    Present -->|"No"| NullResult["Return null"]
    Present -->|"Yes"| Normalize["Use Date directly or construct Date from string"]
    Normalize --> Valid{{"Date is valid?"}}
    Valid -->|"No"| NullResult
    Valid -->|"Yes"| TodayBoundary["Compute start of today"]
    TodayBoundary --> TodayCheck{{"Timestamp is today or later?"}}
    TodayCheck -->|"Yes"| TodayResult["Return Today"]
    TodayCheck -->|"No"| YesterdayBoundary["Compute start of yesterday"]
    YesterdayBoundary --> YesterdayCheck{{"Timestamp is yesterday?"}}
    YesterdayCheck -->|"Yes"| YesterdayResult["Return Yesterday"]
    YesterdayCheck -->|"No"| FormatOlder["Format older date with viewer timezone and locale"]
    FormatOlder --> OlderResult["Return localized date"]
```

The future-date behavior is deliberate: any valid timestamp at or after the start of the current day is labeled `Today`. This includes times later than the supplied `now` value on the same day.

## Date Classification

The implementation evaluates dates in two stages:

1. It derives the start of today from the year, month, and day of `now`.
2. If the timestamp is earlier than today, it derives the start of yesterday by subtracting one calendar day from the same date components.

The comparisons are inclusive at the lower boundary:

| Timestamp position | Result |
| --- | --- |
| At or after the start of today | `Today` |
| Before today and at or after the start of yesterday | `Yesterday` |
| Before the start of yesterday | Localized older-date string |

Because the function compares timestamps against calendar-day boundaries rather than elapsed 24-hour windows, a timestamp from the previous calendar day is treated as `Yesterday` even when it is less than 24 hours old. Conversely, a timestamp from two calendar days ago is not treated as `Yesterday` even if its elapsed age is close to 24 hours.

## Older-Date Formatting

For dates older than yesterday, `chatDayLabel` delegates to `formatDateWithTimezone` with:

- `VIEWER_TIMEZONE` as the timezone source.
- A numeric day.
- A short month name.
- A numeric year only when `date.getFullYear()` differs from `now.getFullYear()`.
- Viewer-locale formatting enabled through `{ viewerLocale: true }`.

This produces locale-sensitive forms such as `9 Oct` or `Oct 9` for dates in the current year, and includes the year for dates from another year. The exact ordering, punctuation, and language remain the responsibility of the shared formatter and viewer locale.

The year comparison is made from the `Date` objects before formatting. Maintainers changing timezone behavior should preserve the relationship between the day-boundary calculation, the year-inclusion rule, and the formatter's timezone policy so that a date does not receive contradictory labels around midnight or a year boundary.

## Invalid and Missing Inputs

The function exits early for falsy timestamp values, including `null` and `undefined`. For a non-empty string, it constructs a `Date` and checks `getTime()` with `Number.isNaN`:

```typescript
const date = typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
const time = date.getTime();
if (Number.isNaN(time)) return null;
```

Returning `null` rather than a fallback label lets callers decide whether to render a caption at all. It also avoids exposing implementation-specific strings such as `Invalid Date` in chat navigation or history headings.

## Consumer Integration

The utility is designed for shared use by chat presentation surfaces that need consistent day grouping or header text. A caller should pass the same reference time to a group of labels when rendering a snapshot if it needs all labels to use an identical calendar boundary.

Typical integration behavior is:

```typescript
const label = chatDayLabel(thread.createdAt);

if (label) {
  // Render the day caption for the chat header or history group.
}
```

The utility does not fetch data, mutate state, subscribe to events, or render a component. It is a synchronous pure-style transformation for a given timestamp and reference time, with the only implicit dependency being the shared date formatter and timezone configuration.

## Dependency Boundaries

```mermaid
flowchart TD
    Caller["Chat presentation caller"] --> Label["chatDayLabel"]
    Label --> JavaScriptDate["JavaScript Date parsing and calendar boundaries"]
    Label --> Formatter["formatDateWithTimezone"]
    Formatter --> Timezone["VIEWER_TIMEZONE"]
    Formatter --> Locale["Viewer locale"]
    Label --> Result["Caption or null"]
```

The module has no dependency on the file-manager types. `FileIconProps` describes a file icon's `type`, optional `extension`, optional CSS class, and size variant, but it is unrelated to date labeling and should not be introduced into chat-label APIs.

## Testing and Maintenance Considerations

- Use the `now` parameter to test dates at exact calendar boundaries without relying on the machine clock.
- Cover missing values, invalid strings, timestamps at the start of today, timestamps at the start of yesterday, older dates in the current year, and older dates from a different year.
- Test a future timestamp on the current calendar day to preserve the documented `Today` behavior.
- Test locale-sensitive output through the shared formatter rather than asserting a single month order when the viewer locale can vary.
- Be careful when changing timezone handling. The formatter explicitly receives `VIEWER_TIMEZONE`, while the calendar-boundary and year comparisons use `Date` calendar accessors. Any change should verify behavior around local midnight, viewer-timezone midnight, daylight-saving transitions, and New Year's boundaries.
- Keep the `null` result contract stable so callers can omit labels instead of rendering placeholder text.

## Source Components

- [`chat-day-label.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-day-label.ts) — implementation of `chatDayLabel`.
- [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/types.ts) — definition of `FileIconProps`, an indexed but unrelated component contract.
