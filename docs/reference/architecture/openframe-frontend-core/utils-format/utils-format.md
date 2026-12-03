# Utils Format

The Utils Format module is the shared presentation layer for converting dates, times, durations, numbers, monetary values, file sizes, names, URLs, and text into consistent display strings. It is implemented by the `format.ts` module in the published `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by OpenFrame applications, including `apps/web`.

The module is intentionally presentation-oriented. It does not fetch data, mutate application state, or define persistence. Instead, it centralizes display policy so that equivalent values render consistently across cards, tables, headers, dashboards, media views, legal pages, and program or webinar surfaces.

Source: [format.ts in openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/format.ts)

## Purpose And Scope

Utils Format provides five related capabilities:

- **Temporal presentation:** dates, time zones, date ranges, program schedules, webinar metadata, and elapsed durations.
- **Numeric presentation:** grouped numbers, compact metrics, percentages, currencies, prices, and trend styling.
- **Storage and media presentation:** byte counts, file sizes, media timecodes, and durations measured in milliseconds.
- **Identity and text presentation:** initials, first names, title casing, HTML cleanup, biographies, classifications, and pricing-model labels.
- **URL presentation:** human-readable URL labels without schemes, queries, fragments, or optional `www` prefixes.

The module contains both general-purpose helpers and domain-specific presets. The domain-specific functions are still built around shared formatting rules, particularly the explicit time-zone policy and the positive-range validation rule.

## Architectural Position

Utils Format is a dependency-light leaf in the frontend presentation layer. It receives primitive values or resolved domain values, applies deterministic formatting policy, and returns strings or small style objects. It depends on `ProgramInstant` for program scheduling and on vendor classification copy for curated classification labels.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Components["Cards, Tables, Headers, Forms"]
    Components --> Format["Utils Format"]
    Format --> Intl["ECMAScript Intl APIs"]
    Format --> Program["ProgramInstant"]
    Format --> Classification["Vendor Classification Copy"]
    Format --> Display["Consistent Display Strings"]
```

The module is published by the OpenFrame frontend library rather than implemented directly in this repository. This repository consumes that library through its pinned frontend-core package dependency.

## Formatting Flow

Most temporal helpers follow the same path: normalize the input, choose an explicit zone, select a named display shape, reuse a cached formatter, and return an empty value when the input cannot be rendered.

```mermaid
flowchart TD
    Input["Date, Timestamp, Or Domain Value"] --> Normalize["Normalize And Validate Input"]
    Normalize --> Decision{"Valid Input?"}
    Decision -->|"No"| Empty["Return Empty Or Fallback"]
    Decision -->|"Yes"| Zone["Resolve UTC, Viewer, Or IANA Zone"]
    Zone --> Shape["Select Named Display Shape"]
    Shape --> Cache["Reuse Cached Intl Formatter"]
    Cache --> Result["Return Display String"]
```

## Temporal Formatting

### Time-Zone Policy

`formatDateWithTimezone` is the central date renderer. Its `timezone` argument has explicit semantics:

- An IANA time zone, such as `America/New_York`, renders the instant in that zone.
- `null` or `undefined` pins the result to UTC.
- `VIEWER_TIMEZONE`, whose value is `viewer`, renders in the runtime's local time zone.
- An invalid or unresolvable zone falls back to UTC instead of throwing.

The helper also supports fixed `en-US` output or the browser's `navigator.language` when `options.viewerLocale` is enabled. Server-side rendering and test environments without `navigator` use the runtime's default locale when viewer locale is requested.

The explicit zone decision prevents server and browser disagreement, especially for date-only values. Callers should choose UTC for content and calendar dates that must be stable, an IANA zone for event wall-clock times, and viewer time only when the meaning is specifically local to the person viewing the interface.

### Date Functions

| Function | Behavior | Typical Use |
|---|---|---|
| `formatDate` | Formats a `Date` or ISO string using a configurable `Intl` shape; invalid input returns `Invalid Date`. | General legacy date display. |
| `formatDateWithTimezone` | Formats a date in an explicit zone using a named `ZonedDateStyle` or custom `Intl.DateTimeFormatOptions`; missing or invalid input returns an empty string. | Canonical date and date-time rendering. |
| `formatDateUTC` | Accepts ISO values, epoch milliseconds, numeric timestamp strings, or empty input; UTC is the default and invalid input returns `N/A` or a supplied fallback. | Stable audit, reporting, and retrieval output. |
| `formatDateUTC` with `timezone: 'local'` | Uses viewer time instead of the UTC anchor. | Chat-card timestamps where local relevance is preferred. |
| `formatDateTimeYmd` | Produces a sortable `YYYY/MM/DD, HH:MM` shape using the selected zone. | Dense operator UI, log lines, and last-seen values. |
| `formatLegalDate` | Produces an `MM/DD/YYYY` `en-US` calendar date pinned to UTC. | Legal and policy documents. |
| `formatEntryMonthUTC` | Produces `Mon YYYY` or `Month YYYY`, returning `null` for empty input. | Reporting-month and shipped-work labels. |
| `formatDateRange` | Joins two dates with an em dash; bare `YYYY-MM-DD` values are treated as calendar dates and pinned to UTC. | Review-cycle ranges and summary headers. |
| `formatDateTimeAt` | Combines a viewer-local medium date and local clock time as `Date at Time`. | Podcast and webinar administration cards. |

The named `ZonedDateStyle` presets include `medium`, `weekday`, `long`, `numeric`, `monthYear`, `monthYearShort`, several date-time shapes, and a locale-style date-time shape. A caller may also supply custom fields, but the explicit `timezone` argument remains authoritative; a `timeZone` field inside a custom style is ignored.

### Program And Webinar Functions

Program surfaces use `ProgramInstant`, which contains the resolved instant, canonical UTC date, and optional time zone. The module keeps those values together so that the date and time portions of a program cannot accidentally render different moments.

| Function | Behavior |
|---|---|
| `formatProgramDate` | Renders the resolved program instant with a named date style. It uses the instant when available and otherwise the canonical UTC date. |
| `formatProgramDateRange` | Returns a compact multi-day range, such as `Aug 14 – 20, 2026`; returns `null` for a missing, reversed, same-day, or invalid range. An end at midnight closes the preceding day. |
| `formatProgramTimeRange` | Renders a program start and optional end in the resolved zone. Reversed or unusable end values are omitted rather than shown as an impossible range. A zone label is applied only to the final clock when requested. |
| `formatWebinarTimeMeta` | Combines the resolved program clock and a validated duration as `Time · Duration`; empty pieces are omitted. |
| `isOrderedRange` | Returns `true` only when both endpoints parse and the end is strictly later than the start. |

The ordering rule is shared by range renderers. Corrupt data therefore produces no impossible negative duration or backwards clock range.

```mermaid
sequenceDiagram
    participant Surface as "Program Surface"
    participant Format as "Utils Format"
    participant Instant as "ProgramInstant"
    participant Intl as "Intl Formatter"
    Surface->>Format: "formatWebinarTimeMeta(at, options)"
    Format->>Instant: "Read resolved instant and zone"
    Format->>Intl: "Render program time in resolved zone"
    Format->>Format: "Validate start and end ordering"
    Format->>Format: "Format positive duration"
    Format-->>Surface: "Time and duration meta string"
```

### Duration Functions

Duration functions use different units and output conventions. They should not be substituted for one another merely because they all return text.

| Function | Input | Output Style | Empty Or Invalid Behavior |
|---|---|---|---|
| `formatDurationMMSS` | Seconds | `MM:SS` or `H:MM:SS` | Empty string for falsy input. |
| `formatDurationCompact` | Seconds | `1h`, `1h 30m`, or `30 min` | Empty string for falsy input. |
| `formatDuration` | Seconds | Verbose `seconds`, `minutes`, or `hours and minutes` | Assumes a numeric duration. |
| `formatDurationFromMs` | Milliseconds | `ms`, `X.Xs`, or `X.Xm` | `0ms` for null, `NaN`, zero, or negative input. |
| `formatDurationFromRange` | Start and end dates | `45m`, `1h`, or `1h 30m` | Empty string unless the range is valid and strictly forward. |

## Numeric, Currency, And Metric Formatting

### Numbers And Monetary Values

- `formatNumber` delegates thousands grouping to the runtime locale.
- `formatLargeNumber` emits whole-unit abbreviations such as `1K`, `2M`, and `3B`, preserving a negative sign.
- `formatAbbreviatedNumber` emits one decimal where useful, such as `1.2K`, while leaving values below 1,000 locale-formatted.
- `formatPrice` uses `en-US` currency formatting and accepts a configurable currency code, defaulting to USD.
- `formatCurrency` formats nullable USD values with no cents and returns `N/A` for nullish input.
- `formatWholeDollars` formats a configurable currency with no cents.
- `formatPercent` formats a nullable percentage with exactly two decimal places and returns `N/A` for nullish input.

`formatCompactMetric` is intended for KPI and investor surfaces. Its format can be `number`, `currency`, `percentage`, or `months`, with optional prefix and suffix overrides. It preserves signs, uses compact `K`, `M`, and `B` notation for large values, rounds month values to one decimal, and handles zero with format-specific output.

### Trend Colors

`getTrendColors` maps a direction and a polarity to ODS CSS classes:

- Positive polarity treats an upward change as favorable and a downward change as unfavorable.
- Negative polarity reverses that interpretation.
- Neutral polarity, or a neutral direction, always uses secondary text and border styles.

This keeps the meaning of a trend separate from its direction. For example, a lower churn rate can be styled as favorable even though its direction is `down`.

```mermaid
flowchart TD
    Direction["Trend Direction"] --> Polarity["Trend Polarity"]
    Polarity --> Neutral{"Neutral Direction Or Polarity?"}
    Neutral -->|"Yes"| Gray["Secondary Text And Border"]
    Neutral -->|"No"| Outcome["Determine Positive Outcome"]
    Outcome --> Positive["ODS Success Classes"]
    Outcome --> Negative["ODS Error Classes"]
```

## File Size And Media Formatting

### File Sizes

The three file-size helpers intentionally have different contracts:

| Function | Precision | Units | Cap And Zero Output |
|---|---:|---|---|
| `formatBytes` | Configurable, default two decimals | `Bytes`, `KB`, `MB`, through `YB` | `0 Bytes`; broad general-purpose range. |
| `formatBytesShort` | Two decimals | `B`, `KB`, `MB`, `GB`, `TB` | `0 B`; compact upload-progress display. |
| `formatFileSize` | One decimal | `B`, `KB`, `MB`, `GB` | `0 B`; historical file-size display contract. |

All binary conversions use 1,024 bytes per unit. The short and file-size functions should not be merged: their precision and unit ceilings are deliberately different.

### Media Durations

Use `formatDurationMMSS` for player-style timecodes, `formatDurationCompact` for card or header labels, and `formatDurationFromMs` for telemetry whose natural input is milliseconds. `formatDurationFromRange` is reserved for elapsed time derived from two timestamps and rejects invalid ordering.

## Identity And Text Formatting

### Names And Initials

`nameInitials` is the shared policy for avatar and identity fallbacks. It trims whitespace, splits on whitespace, uppercases the selected leading letters, and returns a configurable fallback when no usable name exists. Its options support a maximum number of letters and either leading-word selection or first-and-last-word selection.

- `personInitials` selects first and last words and returns an empty string when no name exists.
- `personFirstName` returns the first usable whitespace-delimited word or a configurable fallback.
- `singleInitial` returns one leading uppercase letter or `?` for an empty name.

The `first-last` mode makes `John Michael Doe` render as `JD`, while the default leading-word mode can produce `JM` when two letters are requested.

### Slugs, Classifications, And Pricing Models

- `titleCaseFromSlug` splits on an explicitly supplied separator, lowercases each word, capitalizes its first character, and joins words with spaces.
- `formatUnderscoreText` is the underscore-specific delegate for values such as `open_source`.
- `formatClassification` first uses curated vendor classification copy and falls back to underscore title casing.
- `formatPricingModel` applies curated labels for values such as `one_time` and `self_hosted`, then falls back to underscore title casing.

The separator is explicit by design. Hyphenated labels and underscore-backed enum values have different shipped display contracts.

### HTML And Biography Cleanup

`stripHtml` removes tag-like segments iteratively, decodes common named and numeric entities, collapses whitespace, and trims the result. Ampersands are decoded last to avoid double-decoding escaped entity text.

`formatBioText` handles empty values with a fallback, extracts non-empty paragraph contents when paragraph tags are present, and otherwise passes the content through `stripHtml`. These helpers produce plain display text; they are not an HTML renderer or a general-purpose sanitizer.

## URL Formatting

`formatUrlForDisplay` creates a readable label rather than a navigable URL. It removes the HTTP or HTTPS scheme, strips query strings and fragments, removes a trailing slash, and drops `www.` by default. The `keepWww` option preserves the prefix when the site's own branding requires it.

For example, `https://www.example.com/mobile?from=qr` becomes `example.com/mobile` with default options.

## Error And Missing-Value Behavior

The module uses output conventions appropriate to each caller type:

- Temporal display helpers generally return an empty string for missing or unparseable input.
- Retrieval and audit-oriented `formatDateUTC` returns a visible fallback, defaulting to `N/A`.
- `formatLegalDate` and non-nullable primitive formatters expect a usable input.
- Nullable currency and percentage helpers return `N/A`.
- Invalid ranges are suppressed rather than rendered as negative or backwards values.
- Invalid time zones degrade to UTC in the shared formatter instead of throwing.

Callers should preserve these distinctions. Replacing an empty string with `N/A`, or replacing a stable UTC date with viewer-local time, changes the presentation contract.

## Performance Characteristics

The module caches `Intl.DateTimeFormat` instances in a module-level map keyed by locale, time zone, and field configuration. This avoids constructing a formatter for every row in a table or every card in a list. The cache is internal and has no application lifecycle API.

Most other helpers are pure transformations. `formatDate` may log a warning for an invalid `Date`, while the canonical time-zone helpers avoid throwing for invalid values and return the documented empty or fallback output.

## Usage Guidance

1. Choose the helper whose input unit and output shape match the UI. Do not use a media timecode formatter for an elapsed dashboard duration.
2. Decide the time-zone semantics before calling a date helper. Use UTC for stable content dates, an IANA zone for event wall-clock times, and `VIEWER_TIMEZONE` only for explicitly viewer-local UI.
3. Use `formatProgramDate`, `formatProgramTimeRange`, and `formatWebinarTimeMeta` with the complete resolved `ProgramInstant` rather than reconstructing the instant and zone at each call site.
4. Validate or suppress reversed ranges with `isOrderedRange`-based helpers; do not display negative durations.
5. Keep `formatBytes`, `formatBytesShort`, and `formatFileSize` distinct because their precision and unit contracts differ.
6. Use `stripHtml` and `formatBioText` when plain text is required. Do not treat their output as a replacement for rich Markdown or trusted HTML rendering.
7. Use curated classification and pricing helpers for domain enums so user-facing labels remain consistent with the shared copy mapping.

## Summary

Utils Format is the common formatting boundary for OpenFrame frontend presentation. Its most important architectural decisions are the centralized explicit time-zone policy, cached internationalization formatters, shared positive-range validation, and named contracts for similar-looking outputs such as file sizes and durations. Keeping those decisions in one library module prevents cards, tables, dashboards, and public pages from drifting apart as individual features evolve.
