# Date Utils

Date Utils is the shared date and time presentation layer supplied by the OpenFrame frontend core library. It provides consistent relative-time labels, absolute and date-time formatting, calendar-day checks, recency checks, and UTC timestamp creation for database writes.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package. The source file is [`date-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/date-utils.ts).

## Purpose And Scope

Date Utils centralizes decisions that otherwise tend to diverge across UI features:

- How elapsed time is reduced to labels such as `Just now`, `15m ago`, or `2 days ago`.
- How invalid timestamps are handled.
- Which time zone is used for absolute dates and date-time values.
- How server-side rendering and browser rendering remain consistent for older dates.
- How callers can inject a fixed reference time for deterministic views and tests.
- How current UTC timestamps are generated for persistence.

The module does not own date parsing beyond the platform `Date` constructor, calendar arithmetic libraries, persistence, or UI rendering. It delegates absolute formatting to `formatDateWithTimezone` from the library's formatting utilities.

## Position In The System

OpenFrame OSS Frontend consumes Date Utils from the published OpenFrame frontend core artifact. The artifact is pinned to the package preview version recorded for this repository. Date Utils itself has no network or storage boundary; it transforms timestamp values synchronously and returns strings or booleans.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> DateUtils["Date Utils"]
    DateUtils --> DateRuntime["JavaScript Date Runtime"]
    DateUtils --> Format["formatDateWithTimezone"]
    DateUtils --> Results["Labels, Dates, Booleans, UTC Strings"]
```

The source dependency relationship is intentionally narrow. Relative-time functions calculate elapsed units locally, while absolute output is routed through the shared formatter so zone and locale behavior remain explicit.

## Architecture Overview

Date Utils has four logical layers:

1. **Input normalization** accepts an ISO string or an existing `Date` object.
2. **Validation** checks whether the resulting date has a valid millisecond value.
3. **Temporal classification** computes elapsed minutes, hours, days, weeks, months, or years, or compares calendar dates.
4. **Presentation and persistence** either delegates formatting to `formatDateWithTimezone` or emits an ISO UTC string.

```mermaid
flowchart TD
    Input["ISO String Or Date"] --> Normalize["Construct Or Reuse Date"]
    Normalize --> Validate{{"Valid Date?"}}
    Validate -->|"No"| Invalid["Invalid Date Result"]
    Validate -->|"Yes"| Classify{{"Requested Operation?"}}
    Classify --> Relative["Relative-Time Classification"]
    Classify --> Absolute["Absolute Date Formatting"]
    Classify --> Calendar["Calendar-Day Comparison"]
    Classify --> Recency["Minute-Window Comparison"]
    Classify --> Utc["UTC Timestamp Creation"]
    Relative --> RelativeResult["Human-Readable Relative Label"]
    Absolute --> Formatter["formatDateWithTimezone"]
    Formatter --> AbsoluteResult["Zone-Aware Date String"]
    Calendar --> BooleanResult["Boolean"]
    Recency --> BooleanResult
    Utc --> UtcResult["ISO UTC String"]
```

## Public API

| Function | Input | Output | Primary Use |
|---|---|---|---|
| `formatRelativeTime` | `string \| Date` | `string` | Relative label using the current time. |
| `formatRelativeTimeFrom` | `string \| Date`, `Date` | `string` | Relative label against an injected reference time. |
| `formatAbsoluteDate` | `string \| Date`, optional `Intl.DateTimeFormatOptions` | `string` | Date-only display with a default year, short month, and day. |
| `formatDateTime` | `string \| Date`, optional `Intl.DateTimeFormatOptions` | `string` | Date and time display with medium-resolution fields. |
| `getDetailedTimeDifference` | `string \| Date` | `string` | Detailed elapsed wording using full unit names. |
| `getDetailedTimeDifferenceFrom` | `string \| Date`, `Date \| number` | `string` | Detailed elapsed wording against a supplied clock. |
| `isToday` | `string \| Date` | `boolean` | Compares the timestamp's calendar date with the current calendar date. |
| `isWithinMinutes` | `string \| Date`, `number` | `boolean` | Tests whether a timestamp is in the non-future interval of the last N minutes. |
| `createUTCTimestamp` | None | `string` | Creates an ISO timestamp for database insertion. |
| `formatTicketRelativeTime` | ISO `string` | `string` | Ticket-specific relative label with minute, hour, and viewer-calendar-day wording. |
| `formatTicketFullTimestamp` | ISO `string` | `string` | Ticket tooltip timestamp in the viewer's zone and locale. |

The last two ticket-specific helpers are exports in the source file even though the supplied core-component index lists the eight general helpers plus `createUTCTimestamp`. They follow the same formatting boundary and are documented here to reflect the implementation accurately.

## Relative-Time Formatting

### Compact Relative Labels

`formatRelativeTime` is the convenience entry point. It uses the current clock and delegates to `formatRelativeTimeFrom`, which exists for fixed-clock rendering and tests.

`formatRelativeTimeFrom` applies these thresholds:

| Elapsed time | Result |
|---|---|
| Future or less than one minute | `Just now` |
| One to 59 minutes | `Nm` |
| One to 23 hours | `Nh` |
| One to six days | `Nd` |
| One to four weeks | `Nw` |
| At least 30 days | A formatted month and day, with the year when the UTC years differ |

The function floors elapsed minutes before selecting a unit. A future timestamp is treated as `Just now`, which provides a graceful result when clocks or event ordering are slightly ahead.

Dates older than 30 days are formatted through `formatDateWithTimezone` with a null zone, meaning the formatter's UTC behavior is used. The year comparison also uses UTC. This avoids a server/client split during server-side rendering, especially near midnight or a year boundary.

```mermaid
flowchart TD
    Start["Timestamp And Reference Time"] --> Difference["Compute Elapsed Minutes"]
    Difference --> Future{{"Less Than Zero?"}}
    Future -->|"Yes"| JustNow["Just now"]
    Future -->|"No"| Minute{{"Less Than One Minute?"}}
    Minute -->|"Yes"| JustNow
    Minute -->|"No"| Hour{{"Less Than One Hour?"}}
    Hour -->|"Yes"| Minutes["N minutes ago"]
    Hour -->|"No"| Day{{"Less Than One Day?"}}
    Day -->|"Yes"| Hours["N hours ago"]
    Day -->|"No"| Week{{"Less Than Seven Days?"}}
    Week -->|"Yes"| Days["N days ago"]
    Week -->|"No"| Month{{"Less Than 30 Days?"}}
    Month -->|"Yes"| Weeks["N weeks ago"]
    Month -->|"No"| Older["UTC-Pinned Month And Day"]
```

### Detailed Relative Labels

`getDetailedTimeDifference` delegates to `getDetailedTimeDifferenceFrom`, allowing the reference clock to be a `Date` or a millisecond number. It uses full unit names and singularizes a count of one:

- Less than one minute: `just now`.
- Minutes through 59 minutes: `1 minute ago` or `N minutes ago`.
- Hours through 23 hours: `1 hour ago` or `N hours ago`.
- Days through 29 days: `1 day ago` or `N days ago`.
- Days through 364 days: whole 30-day months, such as `12 months ago`.
- At least 365 days: whole 365-day years.

The calculation is deliberately duration-based rather than calendar-based. A month is treated as 30 days and a year as 365 days. Consequently, 360 through 364 days remains `12 months ago` instead of becoming `0 years ago`.

Unlike `formatRelativeTimeFrom`, this detailed path does not explicitly special-case future timestamps. A future value produces a negative minute count, which satisfies the less-than-one-minute branch and returns `just now`.

## Absolute Date And Time Formatting

### `formatAbsoluteDate`

`formatAbsoluteDate` formats a valid timestamp as a date. Its defaults are:

- Numeric year.
- Short month name.
- Numeric day.

Callers can override any `Intl.DateTimeFormatOptions` field. If the caller supplies `options.timeZone`, that zone is passed to `formatDateWithTimezone`; otherwise the helper uses its UTC/default-zone behavior through a null zone. This makes the zone choice explicit at the module boundary rather than relying on a local `toLocale*` call.

Invalid input logs a warning and returns `Invalid date`.

### `formatDateTime`

`formatDateTime` uses the shared medium date-time field set:

- Numeric year.
- Short month.
- Numeric day.
- Numeric hour.
- Two-digit minute.

Caller options are spread after those defaults, so an explicit caller value wins. The caller may also provide `timeZone`. Invalid input logs a warning and returns `Invalid date`.

### Ticket Timestamp Helpers

`formatTicketRelativeTime` is a separate ticket-oriented policy. It returns:

- `Just now` for less than one minute.
- `N min ago` for one to 59 minutes.
- `1 hour ago` or `N hours ago` for one to 23 hours.
- A numeric calendar date for older timestamps, rendered in `VIEWER_TIMEZONE` with the viewer locale.

Invalid input returns an empty string rather than `Invalid date` or `Unknown time`.

`formatTicketFullTimestamp` renders a ticket timestamp in `VIEWER_TIMEZONE` with the viewer locale. It requests a two-digit numeric date, numeric hour, and two-digit minute while preserving the locale's own 12-hour or 24-hour convention. It is intended for full timestamp tooltips, not stable server-rendered content.

## Validation And Error Behavior

Date Utils uses `Date.getTime()` and `Number.isNaN` or `isNaN` checks to detect invalid values. Error behavior differs by API because the functions serve different presentation contexts:

| Function family | Invalid input behavior |
|---|---|
| `formatRelativeTimeFrom` | Logs a warning and returns `Unknown time`. |
| `formatAbsoluteDate` | Logs a warning and returns `Invalid date`. |
| `formatDateTime` | Logs a warning and returns `Invalid date`. |
| `getDetailedTimeDifferenceFrom` | Returns `Invalid date` without logging. |
| `formatTicketRelativeTime` | Returns an empty string. |
| `isToday` | No explicit validity guard; it compares the resulting date strings. |
| `isWithinMinutes` | No explicit validity guard; invalid arithmetic produces `false`. |

Consumers should validate required timestamps before calling a helper when a missing or malformed value indicates a data-quality problem rather than an ordinary empty-state condition.

## Calendar And Recency Predicates

### `isToday`

`isToday` compares `toDateString()` for the current date and the target date. This is a local calendar comparison, not a UTC date comparison. It is therefore appropriate when “today” means the calendar day perceived by the browser environment.

### `isWithinMinutes`

`isWithinMinutes` calculates the exact elapsed duration in minutes between the current time and the target. It returns `true` only when:

- The elapsed value is less than or equal to the supplied limit.
- The target is not in the future.

The boundary is inclusive. A timestamp exactly N minutes old qualifies. A future timestamp does not qualify, even though its signed difference is within the numeric upper bound.

## UTC Timestamp Creation

`createUTCTimestamp` calls `new Date().toISOString()`. The result is an ISO 8601 string normalized to UTC and is suitable for database insertion or transport where a canonical instant is required.

```mermaid
sequenceDiagram
    participant Caller as "Application Caller"
    participant Utils as "Date Utils"
    participant DateApi as "JavaScript Date"
    participant Store as "Database Or API"
    Caller->>Utils: "createUTCTimestamp()"
    Utils->>DateApi: "Read current instant"
    DateApi-->>Utils: "Date value"
    Utils->>DateApi: "Convert with toISOString()"
    DateApi-->>Utils: "UTC ISO string"
    Utils-->>Caller: "Canonical timestamp"
    Caller->>Store: "Persist or transmit timestamp"
```

## Component Interaction And Data Flow

The normal formatting path is synchronous and has no mutation. A caller supplies a timestamp and optional policy parameters; Date Utils normalizes the value, computes the requested result, and either returns a label directly or delegates absolute rendering to the shared formatter.

```mermaid
sequenceDiagram
    participant View as "UI View"
    participant Relative as "Relative Helper"
    participant Absolute as "Absolute Helper"
    participant Formatter as "formatDateWithTimezone"
    participant Output as "Rendered Text"
    View->>Relative: "formatRelativeTimeFrom(timestamp, now)"
    Relative->>Relative: "Validate and classify elapsed time"
    alt "Recent timestamp"
        Relative-->>View: "Compact relative label"
    else "Older timestamp"
        Relative->>Absolute: "Format older calendar date"
        Absolute->>Formatter: "Pass timestamp, UTC policy, fields"
        Formatter-->>Absolute: "Formatted date"
        Absolute-->>View: "Stable date label"
    end
    View->>Output: "Display result"
```

## Usage Guidance

Use the narrowest helper that expresses the product meaning:

- Use `formatRelativeTime` for live or frequently refreshed compact activity labels.
- Use `formatRelativeTimeFrom` when a component or test already owns a reference clock.
- Use `getDetailedTimeDifference` when readability is more important than compactness.
- Use `formatAbsoluteDate` for dates without a meaningful clock time.
- Use `formatDateTime` for a general date-plus-time display.
- Use the ticket helpers for ticket timestamps whose semantics are explicitly viewer-local.
- Use `isToday` for browser-local calendar grouping.
- Use `isWithinMinutes` for recent-event or freshness checks.
- Use `createUTCTimestamp` at persistence boundaries where the current instant must be canonical.

Avoid hand-building date strings or calling local `toLocale*` methods in feature code when the result is part of a shared UI convention. Route absolute values through the shared formatter so time-zone behavior remains consistent.

## Testing Considerations

Relative functions that use `new Date()` are time-dependent. Prefer the `From` variants in deterministic tests:

```typescript
const now = new Date('2026-03-20T12:00:00.000Z');

expect(formatRelativeTimeFrom('2026-03-20T11:45:00.000Z', now)).toBe('15m ago');
expect(getDetailedTimeDifferenceFrom('2026-03-19T12:00:00.000Z', now)).toBe('1 day ago');
```

Test boundary values around one minute, one hour, one day, seven days, 30 days, and one year. Also cover future values, invalid strings, caller-provided time zones, year-boundary behavior, and the inclusive boundary in `isWithinMinutes`.

## Design Constraints And Caveats

- **Different relative APIs intentionally use different copy.** Compact helpers use abbreviated units such as `15m ago`, while detailed helpers use `15 minutes ago`.
- **Different invalid-input fallbacks are intentional but should not be mixed casually.** A caller should choose the helper whose empty-state contract it can render correctly.
- **Time zones depend on the operation.** Older general relative dates are UTC-pinned for rendering stability; ticket display helpers use the viewer's zone and locale; `isToday` uses the local calendar.
- **Duration units are approximations in detailed output.** Months are 30 days and years are 365 days; they are not calendar-month or leap-year calculations.
- **`Date` objects are not cloned.** The utilities read them but do not mutate them.
- **The module does not refresh labels.** A UI that displays a relative label must schedule its own rerender if the label needs to age while visible.

## Source And Ownership

Date Utils is implemented by the OpenFrame OSS Library rather than in this repository's application source. The consuming artifact is `@flamingo-stack/openframe-frontend-core`, pinned for this repository to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. When behavior changes, update the library source and its published dependency before changing application call sites.
