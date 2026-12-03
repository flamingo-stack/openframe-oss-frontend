# Utils Date Utils

The Utils Date Utils module provides the shared date and time behavior used by OpenFrame frontend applications. It centralizes relative-time labels, absolute and date-time formatting, calendar-day checks, recent-time checks, and UTC timestamp creation.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. Its source file is [date-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/date-utils.ts).

## Module Scope

Utils Date Utils is a presentation and time-boundary utility layer rather than a data store or API client. It accepts ISO timestamp strings, `Date` instances, and, for one fixed-clock helper, a numeric millisecond value. It returns display strings or boolean decisions without mutating the supplied dates.

The module has three related responsibilities:

- **Relative presentation:** Convert elapsed time into labels such as `Just now`, `15m ago`, `3d ago`, or `2 months ago`.
- **Absolute presentation:** Delegate date and date-time rendering to the shared timezone-aware formatter.
- **Temporal predicates and creation:** Determine whether a timestamp is today or within a recent-minute window, and create an ISO UTC timestamp for persistence.

## Architecture Overview

The module deliberately keeps timezone-sensitive formatting in the shared `formatDateWithTimezone` helper imported from `./format`. This prevents local `toLocale*` calls and hand-built date strings from diverging across server-side rendering, browsers, locales, and viewer timezones.

```mermaid
flowchart TD
    Caller["OpenFrame Application Caller"] --> Utils["Utils Date Utils"]
    Utils --> Relative["Relative-Time Logic"]
    Utils --> Absolute["Absolute Date Logic"]
    Utils --> Predicates["Time Predicates"]
    Utils --> Timestamp["UTC Timestamp Creation"]
    Absolute --> Formatter["formatDateWithTimezone"]
    Formatter --> Zone["UTC or Explicit Timezone"]
    Formatter --> Locale["Intl Locale Formatting"]
```

## Exported API

| Export | Inputs | Result | Primary Use |
|---|---|---|---|
| `formatRelativeTime` | ISO string or `Date` | Compact relative label | Current-clock labels in lists and cards |
| `formatRelativeTimeFrom` | ISO string or `Date`, reference `Date` | Compact relative label | Deterministic rendering and tests |
| `formatAbsoluteDate` | ISO string or `Date`, optional `Intl.DateTimeFormatOptions` | Date string | Date-only display |
| `formatDateTime` | ISO string or `Date`, optional `Intl.DateTimeFormatOptions` | Date and time string | Medium-detail timestamps |
| `getDetailedTimeDifference` | ISO string or `Date` | Long-form relative label | Human-readable elapsed-time descriptions |
| `getDetailedTimeDifferenceFrom` | ISO string or `Date`, reference `Date` or milliseconds | Long-form relative label | Fixed-clock views and tests |
| `isToday` | ISO string or `Date` | Boolean | Calendar-day grouping and conditional UI |
| `isWithinMinutes` | ISO string or `Date`, minute limit | Boolean | Recent-event or activity checks |
| `createUTCTimestamp` | None | ISO UTC string | Database insertion and transport payloads |

The source also contains ticket-specific helpers, `formatTicketRelativeTime` and `formatTicketFullTimestamp`, which apply viewer-locale behavior for ticket timestamps. They follow the same timezone-aware formatting policy but use ticket-oriented wording and precision.

## Relative-Time Formatting

### Compact Relative Labels

`formatRelativeTime` uses the current time and delegates to `formatRelativeTimeFrom`. The fixed-clock variant makes the behavior deterministic by accepting an explicit `now` value.

The thresholds are applied in this order:

| Elapsed time | Output form |
|---|---|
| Future or less than one minute | `Just now` |
| One to 59 minutes | `Nm` followed by `ago`, for example `15m ago` |
| One to 23 hours | `Nh ago`, for example `3h ago` |
| One to six days | `Nd ago`, for example `2d ago` |
| Seven to 29 days | `Nw ago`, for example `2w ago` |
| Thirty or more days | Calendar date, with the year included only when the UTC years differ |

Invalid inputs produce a console warning and return `Unknown time`. Older dates are formatted through `formatDateWithTimezone` with a null timezone, which pins the output to the formatter's UTC behavior. The year comparison also uses UTC so server-rendered and client-rendered output does not split at a local year boundary.

```mermaid
flowchart TD
    Input["Timestamp and Reference Clock"] --> Parse["Parse Timestamp"]
    Parse --> Valid{{"Valid Date?"}}
    Valid -->|"No"| Unknown["Unknown time"]
    Valid -->|"Yes"| Difference["Calculate Whole Minutes"]
    Difference --> Future{{"Future or Under One Minute?"}}
    Future -->|"Yes"| Now["Just now"]
    Future -->|"No"| Minutes{{"Under One Hour?"}}
    Minutes -->|"Yes"| MinuteLabel["Minutes Ago"]
    Minutes -->|"No"| Hours{{"Under One Day?"}}
    Hours -->|"Yes"| HourLabel["Hours Ago"]
    Hours -->|"No"| Days{{"Under Seven Days?"}}
    Days -->|"Yes"| DayLabel["Days Ago"]
    Days -->|"No"| Weeks{{"Under Thirty Days?"}}
    Weeks -->|"Yes"| WeekLabel["Weeks Ago"]
    Weeks -->|"No"| Calendar["UTC-Pinned Calendar Date"]
```

### Detailed Relative Labels

`getDetailedTimeDifference` delegates to `getDetailedTimeDifferenceFrom` and uses the current clock. The fixed-clock function supports a `Date` or a millisecond number as its reference time.

Its output uses full unit names and pluralizes every unit except one:

- Less than one minute, including future timestamps: `just now`
- One to 59 minutes: `1 minute ago` or `12 minutes ago`
- One to 23 hours: `1 hour ago` or `4 hours ago`
- One to 29 days: `1 day ago` or `14 days ago`
- Less than one year after 30 days: whole 30-day months, such as `12 months ago`
- One year or more: whole 365-day years, such as `2 years ago`

The month and year calculations intentionally use fixed durations rather than calendar arithmetic. Consequently, 360 through 364 days remain `12 months ago` instead of becoming `0 years ago`.

Invalid dates return `Invalid date`. Unlike the compact formatter, this helper does not log a warning for invalid input.

## Absolute Date And Date-Time Formatting

### `formatAbsoluteDate`

`formatAbsoluteDate` formats a date using these defaults:

- Numeric year
- Abbreviated month
- Numeric day
- UTC when no timezone is specified

Callers can override any default through `Intl.DateTimeFormatOptions`. If `options.timeZone` is present, that named timezone is passed to `formatDateWithTimezone`; otherwise the helper remains UTC-pinned. Invalid dates produce a warning and return `Invalid date`.

### `formatDateTime`

`formatDateTime` adds medium date-time defaults:

- Numeric year
- Abbreviated month
- Numeric day
- Numeric hour
- Two-digit minutes

Caller options are spread after these defaults, so a caller can replace fields or provide a timezone. The implementation does not force a 12-hour or 24-hour clock; the shared formatter and locale determine that convention. Invalid dates produce a warning and return `Invalid date`.

### Ticket Timestamp Helpers

The source file also defines ticket-focused formatting helpers:

- `formatTicketRelativeTime` uses `Just now`, minute and hour labels, then a calendar date rendered in the viewer's locale and timezone. Invalid input returns an empty string.
- `formatTicketFullTimestamp` renders a numeric date and clock in the viewer's locale and timezone. It preserves the locale's 12-hour or 24-hour convention.

These helpers are intentionally distinct from the generic compact relative formatter. Ticket timestamps are interpreted by the person viewing the ticket, whereas generic older relative timestamps are UTC-pinned to remain stable across server-side rendering and hydration.

## Temporal Predicates

### `isToday`

`isToday` compares `Date#toDateString()` for the current time and the target time. The comparison therefore uses the runtime's local calendar interpretation rather than UTC formatting. It returns `false` for an invalid target because an invalid date cannot have the same date string as the current date.

Use this predicate when the desired meaning is “today according to the executing viewer or runtime.” Do not use it when a UTC calendar day is required.

### `isWithinMinutes`

`isWithinMinutes` calculates the elapsed difference in minutes from the current clock to the target timestamp and returns `true` only when:

- The target is not in the future.
- The elapsed difference is less than or equal to the supplied limit.

The boundary is inclusive. For example, a timestamp exactly  five minutes old satisfies `isWithinMinutes(timestamp, 5)`. Invalid dates produce a non-finite difference and return `false` through the range checks.

## UTC Timestamp Creation

`createUTCTimestamp` returns `new Date().toISOString()`. The result is an ISO 8601 string normalized to UTC and is appropriate for database insertion, event payloads, and transport boundaries that require a canonical instant.

```mermaid
sequenceDiagram
    participant App as Application
    participant Utils as Utils Date Utils
    participant Clock as Runtime Clock
    participant Formatter as Timezone Formatter
    App->>Utils: Request date label or timestamp
    Utils->>Clock: Read current time when needed
    Utils->>Utils: Parse input and calculate elapsed time
    alt Relative label is sufficient
        Utils-->>App: Compact or detailed relative text
    else Absolute label is required
        Utils->>Formatter: Format instant with UTC or named zone
        Formatter-->>Utils: Locale-aware date text
        Utils-->>App: Absolute date or date-time text
    else Persistence timestamp is required
        Utils->>Clock: Create current instant
        Utils-->>App: ISO UTC timestamp
    end
```

## Dependency And Data Flow

The direct implementation dependency is `formatDateWithTimezone` and `VIEWER_TIMEZONE` from the sibling `./format` utility within the upstream library. The date utilities do not access a database, network service, browser storage, or application state.

```mermaid
flowchart LR
    Source["ISO String or Date"] --> Parse["Date Parsing"]
    Parse --> Relative["Relative Helpers"]
    Parse --> Absolute["Absolute Helpers"]
    Parse --> Checks["Predicates"]
    Relative --> Format["formatDateWithTimezone"]
    Absolute --> Format
    Format --> Output["Locale-Aware Display String"]
    Checks --> Boolean["Boolean Result"]
    Clock["Runtime Clock"] --> Relative
    Clock --> Checks
    Clock --> Utc["toISOString"]
    Utc --> Timestamp["UTC Timestamp String"]
```

## Rendering And Timezone Guarantees

The module's formatting policy is designed around predictable rendering:

1. Absolute and older relative dates are delegated to one timezone-aware formatter.
2. Generic older relative labels use UTC when no explicit timezone is supplied.
3. Ticket helpers explicitly use the viewer timezone and locale because ticket timestamps are viewer-facing.
4. Caller-supplied `timeZone` options override the absolute formatter's UTC default.
5. Relative calculations use whole elapsed units through `Math.floor`, avoiding partial-unit labels.
6. Fixed-clock variants allow tests and fixture-driven screens to avoid dependence on the machine clock.

## Error And Boundary Behavior

| Situation | `formatRelativeTimeFrom` | `formatAbsoluteDate` | `formatDateTime` | `getDetailedTimeDifferenceFrom` |
|---|---|---|---|---|
| Invalid date | Warns, returns `Unknown time` | Warns, returns `Invalid date` | Warns, returns `Invalid date` | Returns `Invalid date` |
| Future date | `Just now` | Formats the date | Formats the date and time | `just now` |
| Exactly one unit | Compact suffix, such as `1h ago` | Not applicable | Not applicable | Singular full unit, such as `1 hour ago` |
| Boundary at a threshold | Uses the lower bucket until the next whole unit | Uses formatter options | Uses formatter options | Uses the lower whole-unit bucket |

## Testing Guidance

Prefer the `From` variants in tests:

- Use `formatRelativeTimeFrom(value, fixedNow)` instead of mocking the system clock for compact labels.
- Use `getDetailedTimeDifferenceFrom(value, fixedNow)` for full-unit labels.
- Test exact threshold values, one millisecond on either side of thresholds, future timestamps, invalid strings, and year boundaries.
- Test explicit timezone overrides in `formatAbsoluteDate` and `formatDateTime`.
- Test locale-sensitive ticket output separately from UTC-pinned generic output.
- Test `isWithinMinutes` at zero, exact-limit, future, and invalid-date boundaries.

## Operational Considerations

Utils Date Utils is a pure utility boundary except for its reads of the current clock and warning logs for invalid inputs. It has no configuration of its own. Timezone and locale behavior should be changed in the shared formatting layer or through explicit formatter options rather than by adding local date-string construction here.

When adding a new date helper, preserve the following conventions:

- Accept the existing `string | Date` input shape where applicable.
- Delegate display formatting to `formatDateWithTimezone`.
- Make timezone intent explicit.
- Provide a fixed-clock variant when output depends on the current time.
- Define invalid-input behavior and threshold boundaries in tests.
- Avoid mixing viewer-local calendar semantics with UTC-pinned persistence or SSR semantics without documenting the distinction.
