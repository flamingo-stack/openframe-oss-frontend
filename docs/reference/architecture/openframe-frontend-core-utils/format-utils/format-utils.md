# Format Utils

The Format Utils module is the shared presentation layer for dates, times, durations, numbers, currencies, names, URLs, classifications, and text cleanup in the OpenFrame frontend. It is provided by the `@flamingo-stack/openframe-frontend-core` package and runs in the web application through the `openframe-oss-lib` dependency.

The module is intentionally policy-oriented rather than being a thin collection of convenience wrappers. It centralizes timezone decisions, locale selection, invalid-input behavior, compact display conventions, and semantic presentation rules so that cards, tables, headers, reports, and operational views render the same data consistently.

**Source:** [`openframe-frontend-core/src/utils/format.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/format.ts)

## Module Role

Format Utils is a pure, synchronous utility module with a small amount of in-memory formatter caching. It does not fetch data, mutate application state, or render UI. Callers provide primitive values or the resolved `ProgramInstant` domain value, and the module returns display-ready strings, nullable values, or styling class names.

Its responsibilities fall into six groups:

- **Temporal presentation:** dates, date ranges, timezone-aware clocks, program schedules, webinar metadata, and elapsed durations.
- **Numeric presentation:** separators, abbreviations, bytes, metrics, prices, currencies, percentages, and trend colors.
- **Identity presentation:** person names, initials, first names, and fallback initials.
- **Text presentation:** title casing, HTML/entity cleanup, biographies, classifications, pricing models, and sentence fragments.
- **URL presentation:** readable URL labels without transport metadata.
- **Validation boundaries:** invalid dates and inverted ranges are converted into stable empty or fallback values instead of impossible UI output.

## Architecture Overview

```mermaid
flowchart TD
    Consumers["Frontend Cards, Tables, Headers, Reports"] --> FormatUtils["Format Utils"]
    FormatUtils --> DatePolicy["Date And Time Policy"]
    FormatUtils --> NumericPolicy["Numeric And Metric Policy"]
    FormatUtils --> IdentityPolicy["Name And Initial Policy"]
    FormatUtils --> TextPolicy["Text And Label Policy"]
    FormatUtils --> UrlPolicy["URL Display Policy"]
    DatePolicy --> Intl["Intl.DateTimeFormat And Intl.NumberFormat"]
    NumericPolicy --> IntlNumber["Locale Number Formatting"]
    FormatUtils --> VendorCopy["Vendor Classification Copy"]
    FormatUtils --> ProgramInstant["ProgramInstant Input"]
```

The central design is that higher-level helpers compose a smaller set of policy helpers. For example, `formatProgramDate`, `formatProgramTimeRange`, and `formatWebinarTimeMeta` all use the same timezone-aware rendering path rather than independently interpreting a schedule.

## Dependency And Runtime Context

The frontend consumes the Format Utils implementation from the OpenFrame OSS Library artifact. The repository ecosystem pins the frontend-core package to `@flamingo-stack/openframe-frontend-core@0.0.1124` through the package preview URL. The utility itself also imports the library's `ProgramInstant` type and vendor-classification presentation helper.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> FormatFile["utils/format.ts"]
    FormatFile --> ProgramType["utils/program-instant"]
    FormatFile --> ClassificationCopy["utils/vendor-classification"]
    FormatFile --> RuntimeIntl["Browser Or Server Intl APIs"]
```

The source file is part of the library rather than application-local code. Changes to formatting behavior therefore affect every consuming surface that imports the package's Format Utils exports.

## Date And Time Formatting

### Explicit Timezone Policy

`formatDateWithTimezone` is the primary date renderer. It accepts a date-like input, an explicit timezone policy, a named display style, and an optional viewer-locale switch.

The timezone argument has three important meanings:

- An IANA timezone such as `America/New_York` renders the instant in that zone.
- `null` or `undefined` pins the value to UTC. This is the default for content dates, reporting periods, legal dates, and other values that must not shift by machine location.
- `VIEWER_TIMEZONE`, whose value is `viewer`, uses the runtime's local timezone. This is intended for client-facing local-time concepts such as booking slots or a viewer's activity time.

An invalid timezone falls back to UTC. An invalid or missing date returns an empty string from the general timezone-aware helpers, preventing malformed rows from breaking a surface.

```mermaid
flowchart TD
    DateInput["Date-Like Input"] --> ValidDate{"Valid Date?"}
    ValidDate -->|"No"| Empty["Return Empty String"]
    ValidDate -->|"Yes"| ZoneChoice{"Timezone Policy?"}
    ZoneChoice -->|"IANA Zone"| NamedZone["Render In Named Zone"]
    ZoneChoice -->|"Null Or Undefined"| UtcZone["Render In UTC"]
    ZoneChoice -->|"VIEWER_TIMEZONE"| ViewerZone["Render In Runtime Zone"]
    NamedZone --> Formatter["Cached Intl Formatter"]
    UtcZone --> Formatter
    ViewerZone --> Formatter
    Formatter --> Output["Display String"]
```

The formatter cache is keyed by locale, timezone, and field options. This avoids constructing a new `Intl.DateTimeFormat` instance for every table row while preserving the output contract for each unique combination.

### Named Date Styles

`ZonedDateStyle` provides reusable shapes:

| Style | Intended Shape | Typical Use |
| --- | --- | --- |
| `medium` | `Mar 19, 2026` | General compact date |
| `monthDay` | `Mar 19` | Date without year |
| `weekday` | `Thursday, March 19` | Schedule headings |
| `long` | `March 19, 2026` | Long-form content dates |
| `numeric` | `03/19/2026` | Legal and numeric displays |
| `monthYear` | `March 2026` | Reporting periods |
| `monthYearShort` | `Mar 2026` | Compact reporting periods |
| `numericDateTime` | `03/19/2026, 9:18 PM` | Numeric operator views |
| `mediumDateTime` | `Mar 19, 2026, 9:18 PM` | Human-readable timestamps |
| `weekdayDateTimeZoned` | `Thursday, March 19 at 9:18 PM EDT` | Scheduled events with zone context |
| `shortWeekdayDateTime` | `Thu, Mar 19, 9:18 PM` | Compact schedule rows |
| `numericDateTime24h` | `03/19/2026, 21:18` | Dense operational interfaces |
| `localeDateTime` | Runtime locale date and time | Viewer-oriented local display |

`formatDate` is a compatibility-oriented general date helper. It accepts a `Date` or ISO string, validates the value, and delegates to the timezone-aware path. `formatDateUTC` is intentionally different: it returns a caller-configurable fallback, treats date-only strings as UTC midnight, and optionally uses local time when audit stability is not required.

### Date Helpers

- `formatDateWithTimezone` is the canonical renderer for an explicit zone and style.
- `formatDate` provides a long-date default and honors `options.timeZone` as the actual rendering zone.
- `formatDateUTC` handles ISO strings, epoch milliseconds, numeric timestamp strings, and fallback text such as `N/A`.
- `formatDateTimeYmd` produces a sortable, locale-independent `YYYY/MM/DD, HH:MM` representation using the same timezone policy.
- `formatTimeWithTimezone` renders a wall-clock time and can append a short zone label.
- `formatEntryMonthUTC` renders reporting months as either `Mon YYYY` or `Month YYYY` and returns `null` for missing input.
- `formatLegalDate` renders legal-document dates as stable `MM/DD/YYYY` values pinned to UTC.
- `formatDateRange` renders two endpoints with an em dash. Bare calendar dates are UTC-pinned; full timestamps are rendered in viewer-local time.
- `formatDateTimeAt` combines a viewer-local date and time with the word `at`.

### Program And Webinar Formatting

Program scheduling uses the `ProgramInstant` value as the resolved source of truth. `formatProgramDate` renders its resolved instant or UTC fallback in the supplied style. `formatProgramDateRange` renders a multi-day range, treating an end at midnight as the exclusive boundary of the prior day and returning `null` when the range cannot be displayed as a forward multi-day span.

`formatProgramTimeRange` renders a program's start and optional end clock in the resolved timezone. The zone label is attached only to the final clock so a range remains readable. `formatWebinarTimeMeta` composes the clock with the duration, using the resolved instant for time and the original endpoints for elapsed length.

```mermaid
sequenceDiagram
    participant Surface as "Schedule Surface"
    participant Format as "Format Utils"
    participant Instant as "ProgramInstant"
    participant Intl as "Intl Formatter"
    Surface->>Format: "formatWebinarTimeMeta(at, endpoints)"
    Format->>Format: "formatDurationFromRange(endpoints)"
    Format->>Format: "formatProgramTimeRange(at)"
    Format->>Instant: "Read resolved instant and timezone"
    Format->>Intl: "Render start and optional end clocks"
    Intl-->>Format: "Clock text"
    Format-->>Surface: "Time plus duration metadata"
```

`isOrderedRange` is the shared ordering rule for interval renderers. Both endpoints must parse successfully and the end must be strictly later than the start. Inverted or malformed intervals are not rendered as negative durations or backward clock ranges.

## Duration Formatting

The module intentionally exposes multiple duration formats because each serves a different UI contract:

| Helper | Input | Output Convention | Use Case |
| --- | --- | --- | --- |
| `formatDurationMMSS` | Seconds | `MM:SS` or `H:MM:SS` | Media controls and timecodes |
| `formatDurationCompact` | Seconds | `Xh Xm`, `Xh`, or `X min` | Cards, headers, and chips |
| `formatDurationFromRange` | Two timestamps | `45m`, `1h 30m` | Webinar or event intervals |
| `formatDurationFromMs` | Milliseconds | `Xms`, `X.Xs`, or `X.Xm` | Job and orchestration telemetry |
| `formatElapsed` | Milliseconds | `3s`, `1m 12s`, or `2h 5m` | Inline elapsed-time labels |
| `formatDuration` | Seconds | Verbose words | Human-readable prose |

Missing, zero, invalid, or negative values are handled according to each helper's contract. In particular, `formatDurationFromRange` returns an empty string for a non-positive or malformed interval, and `formatElapsed` returns `null` for durations shorter than one second.

## Number, Currency, And Metric Formatting

### General Numbers And File Sizes

- `formatNumber` delegates to the runtime locale for thousands separators.
- `formatLargeNumber` emits whole-unit `K`, `M`, or `B` values and preserves a negative sign.
- `formatAbbreviatedNumber` emits one decimal where useful, such as `1.2K`, while retaining locale formatting below one thousand.
- `formatBytes` supports binary units through `YB`, uses configurable decimal precision, and spells the first unit as `Bytes`.
- `formatBytesShort` is optimized for constrained upload interfaces, uses `B`, and caps at `TB`.
- `formatFileSize` is retained for historical file-size semantics, using one decimal, `B`, and a cap at `GB`.

The source comments identify `formatFileSize` as a compatibility behavior distinct from the newer `formatBytesShort` and `formatBytes` contracts. Callers should not substitute these helpers without checking their unit spelling, precision, and maximum unit.

### Currency And Percentages

- `formatPrice` uses `Intl.NumberFormat` with `en-US` and a configurable currency code, including currency decimals by default.
- `formatCurrency` formats nullable USD values as whole dollars and returns `N/A` for missing values.
- `formatWholeDollars` formats whole-unit prices with a configurable currency code.
- `formatPercent` emits two decimal places and returns `N/A` for missing values.
- `formatCompactMetric` supports number, currency, percentage, and months modes with optional prefixes and suffixes.

`formatCompactMetric` is designed for KPI and investor surfaces. It handles signs, compact currency units, percentage values, month labels, and zero values without requiring each card to reproduce the same branching logic.

### Trend Semantics

`getTrendColors` maps direction and business polarity to ODS text and badge classes. An upward trend is not inherently positive: for a negative-polarity metric such as churn or burn rate, downward is the favorable direction. Neutral direction or neutral polarity always produces secondary gray styling.

```mermaid
flowchart TD
    Trend["Direction And Polarity"] --> Neutral{"Direction Or Polarity Neutral?"}
    Neutral -->|"Yes"| Gray["Secondary Text And Border Classes"]
    Neutral -->|"No"| Outcome{"Is Direction A Positive Outcome?"}
    Outcome -->|"Yes"| Success["Success Text And Badge Classes"]
    Outcome -->|"No"| Error["Error Text And Badge Classes"]
```

## Identity And Name Formatting

`nameInitials` is the single policy function for initials. It trims input, ignores words without a letter or digit, supports a configurable maximum, and supports either leading words or first-and-last selection. Empty input uses the supplied fallback and output is uppercase.

The named wrappers express common semantic contracts:

- `personInitials` uses first and last words and returns an empty value when no name exists.
- `personFirstName` returns the first usable whitespace-delimited word or a configurable fallback.
- `singleInitial` returns one leading character or `?` when no name exists.

This distinction matters for middle names. `nameInitials('John Michael Doe', ..., { pick: 'first-last' })` produces `JD`, while the default leading-word policy produces `JM` when the maximum is two.

## Text And Label Formatting

### Case And Labels

- `titleCaseFromSlug` splits on an explicit separator and capitalizes each segment.
- `formatUnderscoreText` delegates to `titleCaseFromSlug` with `_` and is used for fallback labels.
- `formatClassification` first uses curated vendor classification copy, then falls back to underscore title casing.
- `formatPricingModel` applies explicit labels for values such as `one_time` and `self_hosted`, then falls back to underscore title casing.
- `lowerFirst` prepares a sentence fragment by lowercasing a normal leading word and removing trailing full stops while preserving names and acronyms.

The separator in `titleCaseFromSlug` is deliberately explicit. Hyphenated scheduling labels and underscore-based enum values must not silently share a combined splitter because that could change established display strings.

### HTML And Biography Cleanup

`stripHtml` removes tag-like markup iteratively, decodes common named and numeric entities, collapses whitespace, and trims the result. Entity replacement intentionally processes `&amp;` last so encoded text such as `&amp;lt;` is not decoded twice.

`formatBioText` handles empty values, paragraph-based rich-text content, and plain text. Paragraph content is extracted, cleaned with `stripHtml`, filtered for empty paragraphs, and joined with spaces. If no usable paragraph content is found, the function falls back to cleaned whole-text content or the caller's fallback.

These helpers are presentation cleaners, not full HTML sanitizers. Their purpose is to produce plain display text for contexts that cannot or should not render rich markup.

## URL Formatting

`formatUrlForDisplay` creates a readable address label rather than a navigable URL. It removes the HTTP or HTTPS scheme, strips query strings and fragments, and removes a trailing slash. The `keepWww` option preserves the `www.` prefix when the site's own naming convention requires it.

For example, the input `https://www.example.com/mobile?from=qr` is displayed as `example.com/mobile` by default. The helper does not validate, resolve, or redirect the address.

## Input And Error Behavior

The module favors predictable presentation over propagating malformed values:

| Input Condition | Representative Behavior |
| --- | --- |
| Invalid date in `formatDate` | Logs a warning and returns `Invalid Date` |
| Invalid or missing date in timezone-aware helpers | Returns an empty string |
| Missing `formatDateUTC` value | Returns `N/A` or the configured fallback |
| Invalid timezone | Falls back to UTC |
| Inverted date range | Returns empty, `null`, or a single start value according to the helper |
| Missing metric value | Returns `0`-style output or `N/A` according to the metric helper |
| Empty person name | Uses the wrapper-specific fallback |
| Empty biography | Returns the caller's fallback |

Callers should choose the helper whose missing-value contract matches the surface. For example, a table cell may prefer `N/A`, while an optional metadata line should usually use an empty string so the surrounding layout can omit it.

## Usage Guidance

### Choosing A Date Helper

1. Use `formatDateWithTimezone` when the timezone and display shape are part of the feature's contract.
2. Use `formatDateUTC` for stable content, audit, or RAG-style dates that need a visible fallback.
3. Use `formatDateTimeYmd` for dense sortable operator output.
4. Use `formatProgramDate`, `formatProgramTimeRange`, or `formatWebinarTimeMeta` when working with a `ProgramInstant`.
5. Use `formatTimeWithTimezone` when only the clock is needed.
6. Avoid rebuilding date strings from `Date#getUTC*` or `Date#get*` methods in consuming components; doing so bypasses the shared timezone policy.

### Choosing A Duration Helper

- Use `formatDurationMMSS` for playback controls.
- Use `formatDurationCompact` for human-facing cards.
- Use `formatDurationFromMs` when the source unit is milliseconds.
- Use `formatDurationFromRange` only when both endpoints describe one positive interval.
- Use `formatDuration` when the output will be read as prose.

### Preserving Consistency

- Do not duplicate classification, pricing-model, initials, trend-color, or timezone branches in components.
- Preserve the distinction between UTC-pinned calendar dates and viewer-local timestamps.
- Keep `ProgramInstant` whole when passing schedule data so date and time cannot resolve different instants.
- Treat empty output as a deliberate layout signal, not as an error requiring a placeholder.
- When adding a new display shape, prefer extending the named style or policy helper rather than introducing a second formatter with an implicit timezone.

## Performance Characteristics

Most functions are pure and constant-space apart from the shared `FORMATTERS` map. Date rendering uses cached `Intl.DateTimeFormat` instances keyed by locale, timezone, and field set. Number formatting constructs `Intl.NumberFormat` instances at the point of use. No helper performs network access or asynchronous work.

The module's practical cost is proportional to the number of values rendered. Consumers rendering large lists should reuse already formatted values when appropriate, while relying on the date formatter cache to avoid repeated date-formatter construction.

## Testing Considerations

Tests for Format Utils should cover:

- UTC, named IANA zones, viewer-local mode, and invalid timezone fallback.
- Date-only inputs near midnight and daylight-saving transitions.
- Missing, malformed, zero, negative, and inverted duration values.
- Program values with and without a resolved timezone.
- Multi-day ranges ending at midnight and ranges that cross months or years.
- Names with whitespace, punctuation, middle names, Unicode letters, digits, and no usable words.
- Entity decoding order and nested or malformed tag-like text.
- Currency, compact metric, percentage, and negative-value behavior.
- URLs with schemes, `www`, query strings, fragments, and trailing slashes.

The most important invariant is semantic consistency: equivalent surfaces should call the same policy helper instead of independently reconstructing the same output. This is especially important for timezone rendering, program schedules, durations, initials, and trend colors.

## Public API Inventory

The Format Utils source exports the following principal types, constants, and functions:

- **Types and options:** `FormatDateUTCOptions`, `NameInitialsOptions`, `ZonedDateStyle`, `MetricFormat`, and `TrendPolarity`.
- **Date and time:** `formatDate`, `formatDateWithTimezone`, `formatDateUTC`, `formatDateTimeAt`, `formatDateTimeYmd`, `formatDateRange`, `formatEntryMonthUTC`, `formatLegalDate`, `formatProgramDate`, `formatProgramDateRange`, `formatProgramTimeRange`, `formatTimeWithTimezone`, and `formatWebinarTimeMeta`.
- **Durations:** `formatDuration`, `formatDurationCompact`, `formatDurationFromMs`, `formatDurationFromRange`, `formatDurationMMSS`, and `formatElapsed`.
- **Numbers and metrics:** `formatAbbreviatedNumber`, `formatBytes`, `formatBytesShort`, `formatCompactMetric`, `formatCurrency`, `formatLargeNumber`, `formatNumber`, `formatPercent`, `formatPrice`, `formatWholeDollars`, and `getTrendColors`.
- **Identity:** `nameInitials`, `personFirstName`, `personInitials`, and `singleInitial`.
- **Text and labels:** `formatBioText`, `formatClassification`, `formatPricingModel`, `formatUnderscoreText`, `lowerFirst`, `stripHtml`, and `titleCaseFromSlug`.
- **Other presentation helpers:** `formatUrlForDisplay` and `isOrderedRange`.
- **Policy values:** `VIEWER_TIMEZONE` and `viewerLocale`.
