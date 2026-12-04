# Utils Program Instant

The Utils Program Instant module is the shared scheduling and metadata policy for program surfaces in OpenFrame OSS Frontend. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is used by the web application through the library source file [`program-instant.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/program-instant.ts).

The module resolves one canonical instant and rendering zone for podcasts, events, and webinars. It also centralizes duration inputs, webinar timing, attendee-count wording, and compact metadata-line construction. Its primary purpose is to prevent separate public and chat surfaces from deriving different dates, times, time zones, or labels from the same program record.

## Responsibilities

The Utils Program Instant module owns four related concerns:

- Resolving the display instant from the program's canonical `date` value.
- Preserving a UTC-pinned fallback when a record does not declare a time zone.
- Reading `start_at` and `end_at` exclusively as duration or webinar-timing inputs.
- Building consistent compact metadata for podcasts, events, and webinars.

The module intentionally does not format dates, durations, or webinar labels itself. Callers provide formatter functions, allowing the utility to remain independent of the formatting implementation and to be tree-shaken separately from it.

## Architectural Position

The module is a small policy layer between program records and presentation components. A host surface supplies a program item and formatter functions; the utility resolves the shared `ProgramInstant`, selects type-specific metadata, and returns data that can be rendered by either a public card or a chat card.

```mermaid
flowchart LR
    ProgramRecord["Program Record"] --> Resolver["programDateInstant"]
    Resolver --> Instant["ProgramInstant"]
    ProgramRecord --> Timing["webinarTiming"]
    Instant --> Meta["programMetaLine"]
    Timing --> Meta
    Formatters["Caller Formatters"] --> FormatterAdapter["programMetaFormatters"]
    FormatterAdapter --> Meta
    Meta --> PublicCard["Public Program Card"]
    Meta --> ChatCard["Chat Program Card"]
```

The source file is part of the upstream OpenFrame frontend library rather than application-local feature code. The current repository consumes that library through the `@flamingo-stack/openframe-frontend-core` package at the pinned package-preview URL recorded for this application.

## Core Data Model

### ProgramDateFields

`ProgramDateFields` is a structural input interface. It accepts optional, unknown-valued fields so callers can pass a real program record without casting it to a generic record. The resolver reads these fields:

| Field | Meaning | Used By |
| --- | --- | --- |
| `date` | Canonical instant string for the program row | `programDateInstant` |
| `start_at` | Scheduling start; fallback display instant and duration input | `programDateInstant`, `webinarTiming` |
| `end_at` | Scheduling end | `webinarTiming` |
| `timezone` | IANA-style rendering zone declared by the row | `programDateInstant` |

Values are accepted only when they are non-empty strings. The internal `programStr` helper normalizes all other values to `null`.

### ProgramInstant

`ProgramInstant` is the canonical resolution result:

| Property | Meaning |
| --- | --- |
| `instant` | The value from which both date and time should render, or `null` when no zone is declared |
| `timezone` | The zone in which the instant renders and which may be displayed as a label |
| `utcDate` | The canonical row date, or the `start_at` fallback, retained for the UTC-pinned path |

Keeping `utcDate` on the result prevents each caller from independently re-deriving and re-formatting the fallback date.

## Instant Resolution

`programDateInstant` applies the module's central rule:

1. Read `timezone`, `date`, and `start_at` as non-empty strings.
2. If a time zone exists, use `date` as the display instant and fall back to `start_at` only when `date` is absent.
3. If no time zone exists, set `instant` to `null` and retain `date`, or `start_at`, in `utcDate`.
4. Return the zone and canonical fallback together so every surface uses the same resolution.

```mermaid
flowchart TD
    Start["Read Program Fields"] --> Zone{"Timezone Declared?"}
    Zone -->|"Yes"| HasDate{"Canonical Date Present?"}
    HasDate -->|"Yes"| ZonedDate["instant = date"]
    HasDate -->|"No"| ZonedStart["instant = start_at"]
    Zone -->|"No"| UtcPinned["instant = null, utcDate = date or start_at"]
    ZonedDate --> Result["Return ProgramInstant"]
    ZonedStart --> Result
    UtcPinned --> Result
```

This behavior is deliberate. `item.date` is the canonical instant supplied by the host and must remain the source for the displayed date and time. Replacing it with `start_at` whenever a zone is available can make the card disagree with the model context or API wire value. Conversely, a zoneless row must not be converted into a viewer-local render, because that can produce hydration differences between server and client output.

### Resolution Examples

| Input State | `instant` | `timezone` | `utcDate` |
| --- | --- | --- | --- |
| `date` and `timezone` present | `date` | Declared zone | `date` |
| `timezone` present, `date` absent, `start_at` present | `start_at` | Declared zone | `start_at` |
| No `timezone`, `date` present | `null` | `null` | `date` |
| No `timezone`, only `start_at` present | `null` | `null` | `start_at` |
| No usable date fields | `null` | `null` | `null` |

## Webinar Timing And Duration

`webinarTiming` returns the scheduling pair used by webinar metadata formatters:

```typescript
{
  startAt: string | null;
  endAt: string | null;
}
```

It intentionally does not return or inspect `timezone`. The time zone has already been resolved by `programDateInstant`, while `start_at` and `end_at` represent elapsed scheduling data rather than a second display-date source. Keeping these responsibilities separate prevents the resolved instant from being treated as a duration record.

The same distinction applies to podcasts. A podcast's `duration_seconds` is shown only when it is a positive number and the podcast is not in the `scheduled` state. A scheduled podcast has a stored duration, but that duration does not yet represent elapsed playback time and is therefore omitted.

## Metadata-Line Construction

`programMetaLine` returns a complete presentation model:

```typescript
{
  at: ProgramInstant;
  typeMeta: string | null;
  audience: string | null;
  line: string;
}
```

The final line follows this shape:

```text
<day> · <type-specific metadata> · <audience>
```

Empty values are removed before joining, so the result does not contain empty separators.

### Type-Specific Behavior

| Program Kind | `typeMeta` Source | Additional Rule |
| --- | --- | --- |
| `podcast` | `fmt.duration(duration_seconds)` | Requires a positive numeric duration and a status other than `scheduled` |
| `event` | `location_name` | Requires a non-empty, trimmed string |
| `webinar` | `fmt.webinarMeta(at, webinarTiming(item))` | Requires a usable `start_at`; an empty formatter result becomes `null` |
| Any other kind | `null` | The date and audience rules still apply where applicable |

The event audience is added only for `event` records. It is intentionally a count phrase rather than a guest list, so the output exposes no attendee identities.

```mermaid
flowchart TD
    Input["Program Item and Kind"] --> Resolve["Resolve ProgramInstant"]
    Resolve --> Kind{"Program Kind"}
    Kind -->|"Podcast"| Podcast{"Published With Positive Duration?"}
    Podcast -->|"Yes"| Duration["Format Duration"]
    Podcast -->|"No"| Join["Join Available Parts"]
    Kind -->|"Event"| Location["Use Non-Empty Location"]
    Location --> Audience["Format Guest Count"]
    Audience --> Join
    Kind -->|"Webinar"| Webinar["Format Webinar Timing and Duration"]
    Webinar --> Join
    Kind -->|"Other"| Join
    Duration --> Join
    Join --> Output["Compact Metadata Line"]
```

## Audience Formatting

`eventAudience` converts a finite positive numeric guest count into a localized phrase:

- `1` becomes `1 person`.
- A value such as `34` becomes `34 people`.
- Decimal values are rounded before display.
- Values that are zero, negative, non-finite, non-numeric, or absent return `null`.
- Numeric formatting uses the `en-US` locale, including grouping separators for larger counts.

This function is independent of event rendering and can be used to decide whether an audience segment belongs in the final line.

## Formatter Injection

### ProgramMetaRenderers

`ProgramMetaRenderers` defines the formatter contract supplied by the caller:

- `date(at, style)` formats a resolved instant using either `medium` or `weekday` style.
- `duration(seconds)` formats a duration value.
- `webinarMeta(at, opts)` formats webinar timing and may optionally include a zone label.

The utility does not import the library's general date-formatting module. This keeps the leaf independent of presentation-specific formatting and allows bundlers to remove unused formatter code.

### programMetaFormatters

`programMetaFormatters` adapts the broader renderer contract to the narrower callbacks expected by `programMetaLine`:

- The metadata line always requests the compact `medium` date style.
- The duration formatter is passed through unchanged.
- The webinar formatter receives `startAt`, `endAt`, and the selected zone-label option.
- Zone labels are included by default and omitted only when `withZoneLabel` is explicitly `false`.

This option is the only density axis in the adapter. Compact surfaces can join plain strings inline, while denser surfaces can render the zone as a separate styled element.

```mermaid
sequenceDiagram
    participant Surface as "Program Surface"
    participant Adapter as "programMetaFormatters"
    participant Line as "programMetaLine"
    participant Resolver as "programDateInstant"
    participant Formatter as "Caller Formatter"
    Surface->>Adapter: Supply renderers and zone-label option
    Adapter-->>Surface: Adapted date, duration, and webinar callbacks
    Surface->>Line: Supply item, kind, and adapted callbacks
    Line->>Resolver: Resolve canonical instant
    Resolver-->>Line: Return ProgramInstant
    Line->>Formatter: Format date and type-specific metadata
    Formatter-->>Line: Return display strings
    Line-->>Surface: Return metadata model and joined line
```

## Integration Guidance

When adding or updating a program surface:

1. Pass the program record's `date`, `start_at`, `end_at`, and `timezone` fields to the utility.
2. Use the returned `ProgramInstant` for both date and time rendering.
3. Use `webinarTiming` for webinar duration inputs rather than reading scheduling fields in a second shape.
4. Build the compact metadata with `programMetaLine` instead of reproducing podcast, event, webinar, or audience branching.
5. Supply formatters through `ProgramMetaRenderers` and adapt them with `programMetaFormatters` when the surface needs the standard compact behavior.
6. Preserve the `instant: null` behavior for zoneless records; do not substitute the browser's local time zone.

## Invariants And Edge Cases

- A non-empty `date` takes precedence over `start_at` when a time zone is present.
- `start_at` is a fallback display instant only when `date` is unavailable.
- `start_at` and `end_at` remain scheduling inputs and are not copied into `ProgramInstant`.
- A missing time zone preserves the UTC fallback through `utcDate` and prevents viewer-local rendering.
- A scheduled podcast does not display its stored duration.
- Event locations containing only whitespace are omitted.
- Webinar metadata is attempted only when `start_at` is a usable string.
- Unknown program kinds do not create type-specific metadata.
- Audience text is emitted only for positive, finite event counts.
- The utility returns `null` for unavailable optional values instead of manufacturing display text.

## Failure Modes Prevented

Without this module, independently implemented surfaces can:

- Combine a date from `date` with a time from `start_at` that represents a different instant.
- Render the same zoneless record in different time zones.
- Recompute the UTC fallback with different formatting rules.
- Treat a scheduled podcast's stored duration as elapsed playback time.
- Disagree about whether a webinar's zone label is inline or separately styled.
- Expose an attendee list when only an aggregate count should be shown.

The module is therefore a consistency boundary rather than a generic formatting helper. Its most important output is the shared decision about which instant is authoritative and where that instant renders.

## Testing Considerations

Tests for consumers should cover the resolution matrix and metadata branches rather than duplicating the implementation. At minimum, verify:

- Zoned records prefer `date` over `start_at`.
- Zoned records fall back to `start_at` when `date` is absent.
- Zoneless records return a `null` instant and retain `utcDate`.
- Invalid or empty field values normalize to `null`.
- Scheduled podcasts omit duration metadata.
- Events omit blank locations and format positive attendee counts correctly.
- Webinars receive the resolved instant and the independent timing pair.
- Formatter output is joined without empty separators.
- Zone-label configuration is propagated by `programMetaFormatters`.

## Summary

The Utils Program Instant module provides one authoritative program-time policy for the OpenFrame frontend. `programDateInstant` resolves the canonical display value, `webinarTiming` preserves duration inputs, `programMetaLine` standardizes type-specific metadata, `eventAudience` handles aggregate attendee wording, and `programMetaFormatters` adapts caller-owned formatting logic. Together they keep public and chat program surfaces aligned while remaining independent of any particular UI component or date-formatting implementation.
