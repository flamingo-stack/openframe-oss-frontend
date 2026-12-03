# Chat Day Label

The Chat Day Label module provides the single date-captioning rule used by chat history interfaces. It converts a chat timestamp into a viewer-facing day label: `Today`, `Yesterday`, or a localized calendar date. The implementation is shared by the OpenFrame frontend core library and is consumed at runtime by applications such as `apps/web` in OpenFrame OSS Frontend.

The module deliberately separates day grouping from clock-time display. It compares calendar boundaries in the runtime's local calendar and delegates non-relative formatting to the shared date-formatting utility with the viewer's timezone and locale enabled.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`chat-day-label.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-day-label.ts)
- **Exported component:** `chatDayLabel`
- **Owning area:** Chat utilities
- **Runtime role:** Pure presentation utility; it performs no network, storage, or UI rendering work

## Purpose And Responsibilities

`chatDayLabel` provides a consistent caption for a chat's calendar day. The same rule can be used by a chat page header and by grouped history lists, preventing those surfaces from displaying contradictory labels for the same conversation.

Its responsibilities are to:

1. Reject missing timestamps and invalid dates safely.
2. Classify timestamps relative to the beginning of the supplied current day.
3. Return `Today` for timestamps on or after today's local midnight, including future timestamps.
4. Return `Yesterday` for timestamps on or after yesterday's local midnight but before today's local midnight.
5. Format older dates with the shared viewer-timezone and viewer-locale settings.
6. Include the year only when the timestamp's year differs from the current year's year.

It does not:

- Render a separator or heading component.
- Parse application-specific chat records.
- Fetch the current time from a clock service.
- Decide how a caller should handle a `null` result.

## Architecture Overview

The module sits between chat presentation surfaces and the shared date-formatting layer. The frontend application supplies a timestamp, and optionally a deterministic reference time for tests or controlled rendering. The utility returns a display label or `null`.

```mermaid
flowchart LR
    ChatSurface["Chat Header Or History Group"] --> ChatDayLabel["chatDayLabel"]
    ChatDayLabel --> CalendarCheck["Local Calendar Boundary Check"]
    ChatDayLabel --> FormatUtility["formatDateWithTimezone"]
    FormatUtility --> ViewerZone["VIEWER_TIMEZONE"]
    FormatUtility --> ViewerLocale["Viewer Locale Formatting"]
    ChatDayLabel --> LabelResult["Today, Yesterday, Localized Date, Or null"]
```

The formatting dependency belongs to the shared library rather than the Chat Day Label module itself. This keeps locale-sensitive date presentation centralized while keeping relative labels explicit and easy to test.

## Public API

### `chatDayLabel`

```typescript
function chatDayLabel(
  timestamp: Date | string | null | undefined,
  now: Date = new Date(),
): string | null
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `timestamp` | `Date \| string \| null \| undefined` | The chat timestamp to classify. Strings are passed to the JavaScript `Date` constructor. |
| `now` | `Date` | Reference time used to determine today's and yesterday's boundaries. Defaults to the current time when omitted. |

#### Return Value

| Result | Meaning |
| --- | --- |
| `Today` | The timestamp is at or after the start of the reference date. |
| `Yesterday` | The timestamp is before today's start but at or after yesterday's start. |
| Localized date string | The timestamp is older than yesterday and was formatted through the shared viewer-aware formatter. |
| `null` | The timestamp is missing or cannot be parsed as a valid date. |

The function is synchronous and has no observable side effects.

## Classification Rules

The utility computes two boundaries from `now`:

- **Start of today:** local midnight for the reference date.
- **Start of yesterday:** local midnight for the calendar date immediately before the reference date.

The comparisons are inclusive at the lower boundary. As a result, a timestamp exactly at today's local midnight is labeled `Today`, while a timestamp exactly at yesterday's local midnight is labeled `Yesterday`.

```mermaid
flowchart TD
    Input["Timestamp And Reference Time"] --> Present{"Timestamp Present?"}
    Present -->|"No"| Missing["Return null"]
    Present -->|"Yes"| Parse["Create Or Use Date"]
    Parse --> Valid{"Date Valid?"}
    Valid -->|"No"| Invalid["Return null"]
    Valid -->|"Yes"| TodayBoundary["Compute Start Of Today"]
    TodayBoundary --> TodayCheck{"Timestamp At Or After Today?"}
    TodayCheck -->|"Yes"| Today["Return Today"]
    TodayCheck -->|"No"| YesterdayBoundary["Compute Start Of Yesterday"]
    YesterdayBoundary --> YesterdayCheck{"Timestamp At Or After Yesterday?"}
    YesterdayCheck -->|"Yes"| Yesterday["Return Yesterday"]
    YesterdayCheck -->|"No"| Older["Format In Viewer Zone And Locale"]
    Older --> DateLabel["Return Localized Date"]
```

### Future Timestamps

A valid timestamp later than `now` is also labeled `Today`, because it is after the start of the current local calendar day. This behavior follows the module's day-based rule rather than comparing timestamps to the current instant.

### Older Dates

Dates older than yesterday are formatted with:

- Numeric day.
- Short month name.
- The year only when the timestamp's year differs from the reference year's year.
- The viewer's timezone and locale through `formatDateWithTimezone` and `VIEWER_TIMEZONE`.

Typical output is equivalent to `9 Oct` or `Oct 9`, depending on the viewer locale. The exact ordering, punctuation, and language are controlled by the shared formatter.

## Data Flow

```mermaid
sequenceDiagram
    participant Surface as Chat Surface
    participant Label as chatDayLabel
    participant Date as JavaScript Date
    participant Formatter as Shared Date Formatter
    Surface->>Label: Provide timestamp and optional now
    Label->>Date: Parse string or use Date instance
    Date-->>Label: Millisecond timestamp
    alt Missing or invalid timestamp
        Label-->>Surface: null
    else Timestamp is today
        Label-->>Surface: Today
    else Timestamp is yesterday
        Label-->>Surface: Yesterday
    else Older timestamp
        Label->>Formatter: Format date with viewer zone and locale
        Formatter-->>Label: Localized date text
        Label-->>Surface: Localized date text
    end
```

## Component Interaction

The module has one local function and two imported formatting concerns:

| Component | Responsibility | Interaction |
| --- | --- | --- |
| `chatDayLabel` | Orchestrates validation, boundary calculation, classification, and output selection. | Calls the JavaScript date APIs and the shared formatter when needed. |
| `VIEWER_TIMEZONE` | Supplies the timezone used for older-date presentation. | Passed to `formatDateWithTimezone`. |
| `formatDateWithTimezone` | Produces locale-aware date text. | Receives the date, viewer timezone, date-part options, and `{ viewerLocale: true }`. |

The relative labels are intentionally returned directly by `chatDayLabel`; they do not pass through locale formatting. This gives all consumers one stable English relative-day vocabulary while older dates retain viewer-locale formatting.

## Detailed Processing Steps

1. **Check presence:** A falsy `timestamp` produces `null` immediately.
2. **Normalize input:** A string is converted with `new Date(timestamp)`; a `Date` object is used directly.
3. **Validate time value:** `date.getTime()` is checked with `Number.isNaN`. Invalid dates produce `null`.
4. **Build today's boundary:** The year, month, and day from `now` are used to construct local midnight.
5. **Classify today:** A timestamp at or after that boundary produces `Today`.
6. **Build yesterday's boundary:** The local date is moved back one day, allowing the JavaScript `Date` constructor to handle month and year transitions.
7. **Classify yesterday:** A timestamp at or after yesterday's boundary produces `Yesterday`.
8. **Format older dates:** All remaining valid timestamps are passed to `formatDateWithTimezone` with a short month, numeric day, conditional year, viewer timezone, and viewer locale.

## Boundary And Error Behavior

| Input or condition | Output | Reason |
| --- | --- | --- |
| `null` | `null` | No timestamp is available. |
| `undefined` | `null` | No timestamp is available. |
| Empty string | `null` | The presence check rejects it before parsing. |
| Invalid date string | `null` | `getTime()` is `NaN`. |
| Valid timestamp at today's midnight | `Today` | Today's lower boundary is inclusive. |
| Valid timestamp later today | `Today` | It is after today's start. |
| Valid future timestamp | `Today` | Future times still belong to the current day under this rule. |
| Valid timestamp at yesterday's midnight | `Yesterday` | Yesterday's lower boundary is inclusive. |
| Older timestamp in the current year | Localized day and month | The year is omitted. |
| Timestamp from a previous year | Localized day, month, and year | The year is included. |

## Timezone And Locale Semantics

The function uses two related but distinct notions of time:

- **Boundary calculation:** Today's and yesterday's starts are constructed from `now` using the JavaScript runtime's local calendar fields.
- **Older-date presentation:** Older dates are sent to the shared formatter with `VIEWER_TIMEZONE` and viewer-locale formatting enabled.

This distinction is part of the module contract. Callers should provide a `now` value appropriate for the same viewer context used by the surrounding chat surface. They should not pre-format the timestamp before calling the function, because doing so would remove the utility's ability to validate and classify the original instant.

## Usage Example

```typescript
import { chatDayLabel } from './chat-day-label';

const label = chatDayLabel(message.createdAt);

if (label) {
  renderDayCaption(label);
}
```

For deterministic tests or reproducible previews, pass an explicit reference time:

```typescript
const referenceTime = new Date('2025-10-10T15:30:00Z');
const label = chatDayLabel('2025-10-09T08:00:00Z', referenceTime);
```

The caller owns the rendering decision. A `null` result should normally omit the caption rather than render an empty heading.

## Integration In Chat Interfaces

A history list can call the utility once for each message or conversation group and use the returned value as the group caption. A chat header can call the same utility for the active conversation's timestamp. Because both surfaces share the same function, the relative-day and year-selection rules remain aligned.

```mermaid
flowchart TD
    MessageTimestamp["Message Or Conversation Timestamp"] --> HistoryGroup["History Group Caption"]
    ConversationTimestamp["Active Conversation Timestamp"] --> ChatHeader["Chat Header Caption"]
    HistoryGroup --> SharedRule["chatDayLabel"]
    ChatHeader --> SharedRule
    SharedRule --> TodayOutput["Today"]
    SharedRule --> YesterdayOutput["Yesterday"]
    SharedRule --> LocalizedOutput["Viewer-Localized Date"]
    SharedRule --> OmittedOutput["Omit Caption When null"]
```

## Testing Guidance

Tests should supply an explicit `now` value so that assertions do not depend on wall-clock time. The most important cases are:

- Missing values: `null`, `undefined`, and an empty string.
- Invalid date strings and invalid `Date` instances.
- Exact start-of-day and start-of-yesterday boundaries.
- A timestamp later on the current day.
- A future timestamp.
- A date from yesterday and an older date.
- A year transition, such as a timestamp from the previous December when `now` is in January.
- A timestamp from the current year versus a timestamp from another year.
- Viewer-locale and viewer-timezone formatting for older dates.

Tests should verify the classification contract rather than assume a particular older-date string for every locale. When asserting formatted output, fix the locale and timezone through the date-formatting test setup.

## Maintenance Considerations

Changes to this module affect every chat surface that uses the shared day-label rule. In particular:

- Changing the boundary comparisons can alter grouping around midnight.
- Changing the year condition can change labels across New Year's boundaries.
- Replacing `VIEWER_TIMEZONE` or disabling viewer-locale formatting can make history labels inconsistent with the rest of the application.
- Returning an empty string instead of `null` would change how callers detect whether a caption should be rendered.
- Removing the optional `now` parameter would make deterministic testing and controlled rendering harder.

Keep the function focused on classification and formatting selection. Rendering, grouping layout, accessibility text, and data retrieval belong to its callers.

## Summary

Chat Day Label is a small but central chat presentation utility. It normalizes valid date inputs, classifies them against local calendar-day boundaries, handles future timestamps as `Today`, and delegates older-date localization to the shared date formatter. Its nullable result lets chat surfaces omit captions for missing or malformed timestamps while using one consistent rule everywhere.