# Security Story Figures

The Security Story Figures module is the shared, presentation-oriented fact and formatting layer for security stories. It does not render a component or fetch data. Instead, it turns dates, source counts, and figure values from a `SecurityStorySummary` into consistent text and drawing metadata for cards, lists, detail pages, and PDF output.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-figures.ts).

## Purpose And Scope

Security Story Figures centralizes the rules that make a story read the same way across presentation surfaces:

- Formats stored dates as short, reader-facing dates.
- Produces a compact story-card date that omits the current year.
- Converts post and link counts into a localized source-count line.
- Builds the ordered facts shown for a story, while removing duplicate dates.
- Splits figure values into numeric and textual parts so numbers can receive distinct styling.
- Converts day and percentage values into proportional share metadata for visual meters.
- Exposes a shared row class for story-page list rows.

The module deliberately contains pure functions and constants only. Rendering remains the responsibility of consumers such as story cards, metadata rows, detail pages, and PDF or export surfaces.

## Architectural Position

The module sits between security-story data and UI components. Its only domain input is the `SecurityStorySummary` shape from the frontend core types, while date and count formatting are delegated to frontend core utilities.

```mermaid
flowchart LR
    Summary["Security Story Summary"] --> Facts["Security Story Figures"]
    DateUtils["Date Formatting Utilities"] --> Facts
    CountUtils["Count Formatting Utility"] --> Facts
    Facts --> Cards["Story Cards"]
    Facts --> Lists["Story Lists"]
    Facts --> Detail["Story Detail Pages"]
    Facts --> Pdf["PDF Or Export Surfaces"]
```

The current artifact dependency is the frontend core package consumed by OpenFrame OSS Frontend. The source module itself does not introduce network, storage, event, or state-management dependencies.

## Public API

### `SECURITY_STORY_ROW_CLASS`

A shared Tailwind-style class string for one row in a story-page list. It establishes a vertical layout, a small gap, a bottom border, vertical padding, and removal of the border from the final row.

Use this constant when multiple list surfaces need identical row separators instead of duplicating the class string.

### `FigurePart`

The `FigurePart` interface describes one segment returned by `splitFigure`:

| Property | Type | Meaning |
| --- | --- | --- |
| `text` | `string` | The original token or grouped words. |
| `number` | `boolean` | Whether the part matches the module's figure-number grammar. |

A number part is intended for prominent numeric styling. A non-number part is intended for supporting words.

### `storyDate(value)`

Formats a nullable stored date with the shared short-date formatter.

| Input | Output |
| --- | --- |
| A date string | A formatted date such as `Jul 20, 2025`. |
| `null` or `undefined` | `null`. |
| An empty string | `null`, because the function treats it as absent. |

This function is the common date normalization step used by the facts builder.

### `storyCardDate(value, now)`

Formats a story-card date using a current-year rule:

- If `value` starts with the UTC year in `now`, it returns a month-and-day form such as `Jul 20`.
- Otherwise, it returns the full short form such as `Jul 20, 2025`.
- `now` defaults to a newly created `Date` and can be supplied explicitly for deterministic rendering or tests.

The comparison is based on the stored date's year prefix and `getUTCFullYear()`. This keeps the card concise for current-year stories while preserving the year for older stories.

### `securityStorySourcesLine(story)`

Accepts the `postCount` and `linkCount` fields of a story summary and returns a business-readable source count. The counts are added together and passed to `countOf`, which uses an English locale number format and singular/plural wording.

| `postCount + linkCount` | Result |
| ---: | --- |
| `0` | `null` |
| `1` | `1 source` |
| `3` | `3 sources` |

A zero count is intentionally omitted rather than rendered as `0 sources`.

### `securityStoryFacts(story, compact)`

Builds the canonical facts line for a story. The function accepts only the fields needed for this output: `firstReportedAt`, `publishedAt`, `checkedAt`, `postCount`, and `linkCount`.

For a full story surface, facts are assembled in this order:

1. The first reported date.
2. The published date, if it differs from the reported date.
3. The checked date, if it differs from both earlier dates.
4. The source count, if there is at least one source.

The labels preserve the intended reader-facing distinction:

- `Reported <date>` is used when a distinct publication date follows.
- The reported date is unprefixed when it is the only date or when publication has the same date.
- `published <date>` follows a reported date, or `Published <date>` when no reported date exists.
- `updated <date>` identifies a distinct checked date.

When `compact` is `true`, the function returns only the formatted reported date, if present. This supports a card layout where the sources are presented on a separate row. Missing dates produce an empty array rather than an empty string.

```mermaid
flowchart TD
    Input["Story Dates And Source Counts"] --> Compact{"Compact Card?"}
    Compact -->|"Yes"| ReportedOnly["Return Reported Date If Present"]
    Compact -->|"No"| Reported["Format First Reported Date"]
    Reported --> Published["Add Distinct Published Date"]
    Published --> Checked["Add Distinct Checked Date"]
    Checked --> Sources["Add Nonzero Source Count"]
    Sources --> Facts["Ordered Facts Array"]
```

### `splitFigure(value)`

Splits a figure into contiguous numeric and non-numeric parts while preserving the words around numbers. Input is trimmed, split on whitespace, and empty tokens are ignored.

The number grammar recognizes an optional approximation, comparison, sign, or currency prefix, followed by digits with optional separators and one optional scale or percent suffix. Examples of recognized numeric tokens include `$141K`, `241`, `30%`, and `−5`.

Adjacent non-number tokens are grouped with a single space. Numeric tokens remain separate, which lets a consumer render each number at the larger figure size while rendering connective words more modestly.

| Input | Resulting parts |
| --- | --- |
| `30 to 60 days` | `30` numeric, `to` text, `60` numeric, `days` text |
| `$141K saved` | `$141K` numeric, `saved` text |
| `Every US state` | One text part: `Every US state` |

The function does not parse arithmetic, normalize values, or infer units. It classifies tokens for presentation only.

### `figureShare(value)`

Converts supported whole-share figures into metadata for a proportional visual strip. The return shape is `{ filled, cells, words }`; unsupported or unsuitable values return `null`.

#### Day Values

Values matching `N days` or `N day` are interpreted as a portion of a 365-day year. The module accepts values from 15 through 365 days inclusive, rounds the equivalent number of months, and returns twelve cells.

For example, `60 days` produces an approximately two-month share and explanatory text in the form `About 2 of the 12 months of a year`. Values below 15 days are left as plain numbers because a month strip would imply too much precision. Values over a year are also rejected.

#### Percentage Values

Values matching an integer or decimal percentage from `0%` through `100%` are mapped to ten cells. The filled count is the percentage divided by ten and rounded to the nearest whole cell. The explanatory text uses the original percentage, such as `30% of them`.

Percentages above `100%`, malformed percentages, and all other units return `null`.

```mermaid
flowchart TD
    Value["Figure Value"] --> Days{"Matches Day Count?"}
    Days -->|"Yes"| DayRange{"15 Through 365 Days?"}
    DayRange -->|"Yes"| MonthStrip["Round To 12 Month Cells"]
    DayRange -->|"No"| Plain["Return Null"]
    Days -->|"No"| Percent{"Matches Percentage?"}
    Percent -->|"Yes"| PercentRange{"At Most 100 Percent?"}
    PercentRange -->|"Yes"| TenCells["Round To 10 Cells"]
    PercentRange -->|"No"| Plain
    Percent -->|"No"| Plain
```

## Data And Rendering Flow

The module's functions are designed to be called during rendering or view-model preparation. They do not mutate the supplied story and do not retain state between calls.

```mermaid
sequenceDiagram
    participant Surface as Story Surface
    participant Figures as Security Story Figures
    participant Summary as Story Summary
    participant Utils as Date And Count Utilities
    Surface->>Figures: Request facts, date, or figure metadata
    Figures->>Summary: Read selected fields
    Figures->>Utils: Format dates or source count
    Utils-->>Figures: Formatted values
    Figures-->>Surface: Text, parts, share metadata, or class name
    Surface->>Surface: Render the returned presentation values
```

## Invariants And Edge Cases

- A source line is absent when both post and link counts are zero.
- Reported, published, and checked dates are de-duplicated by their formatted values, not by raw input strings.
- A compact facts result never includes the source count.
- `splitFigure` preserves the order of tokens and does not discard non-numeric words.
- Whitespace around a figure is normalized, and adjacent words are joined with one space.
- A day share is limited to the meaningful range of 15 to 365 days.
- A percentage share is limited to the inclusive range of 0% to 100%.
- Unsupported values return `null` from `figureShare`; callers can fall back to displaying the original figure.
- Date formatting is delegated to shared utilities, so locale and formatter behavior remain centralized outside this module.

## Testing And Maintenance Guidance

The pure-function design makes the module suitable for focused unit tests. Tests should cover:

- Missing and present dates in `storyDate`.
- Current-year and prior-year values in `storyCardDate`, using an explicit `now` value.
- Singular, plural, and zero source counts.
- Duplicate and missing dates in both compact and full `securityStoryFacts` output.
- Currency, signed, scaled, percentage, and word-only values in `splitFigure`.
- Day-count boundaries at 14, 15, 365, and 366 days.
- Percentage boundaries at 0%, 100%, and values above 100%.
- Grouping of neighboring words around numeric parts.

A repository test snapshot identifies the module's unit-test file as `openframe-frontend-core/src/components/shared/security-story/__tests__/security-story-figures.test.ts` in the OpenFrame OSS Library. Keep changes to formatting rules synchronized with every consuming surface so cards, lists, detail pages, and exports continue to tell the same security story.

## Runtime Dependencies And Boundaries

The module depends on three frontend-core contracts:

- `SecurityStorySummary` supplies the story fields used by the public functions.
- `countOf` localizes numeric source counts and selects singular or plural labels.
- `formatDateShort` and `formatDayShort` provide the shared date presentation policy.

It does not depend on React, browser APIs, routing, asynchronous operations, or a backend service. The consuming application supplies the summary data and decides how returned values are styled, laid out, linked, or exported.
