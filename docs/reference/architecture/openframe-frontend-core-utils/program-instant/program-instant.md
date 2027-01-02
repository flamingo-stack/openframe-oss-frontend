# Program Instant

## Overview

The Program Instant module is a shared scheduling and metadata utility from the `@flamingo-stack/openframe-frontend-core` artifact. It defines one rendering contract for webinar, event, and podcast program data across the OpenFrame web application and hub surfaces.

Its primary responsibility is to ensure that a program's displayed date and time are derived from the same instant and rendered in the same declared timezone. It also centralizes webinar timing, event audience text, and the compact metadata line shown beneath a program title.

The implementation is provided by the OpenFrame OSS Library and consumed by this repository's web application through the pinned frontend-core package. The authoritative source is [`program-instant.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/program-instant.ts).

## Responsibilities

The module solves four related presentation problems:

- Resolves one canonical display instant from a program row.
- Keeps timezone-aware rendering separate from UTC fallback behavior.
- Exposes webinar start and end values for elapsed-duration formatting.
- Builds a consistent compact metadata line for podcasts, events, and webinars.

The module is deliberately independent of date-formatting implementations. Callers provide formatter functions, allowing the utility to remain small and tree-shakeable while each surface controls its own visual formatting.

## Architectural Role

Program Instant sits between raw program records and UI cards. Program records may expose loosely typed fields, while cards need a stable rendering value and type-specific metadata. The utility converts the raw fields into a shared `ProgramInstant` value and delegates final string formatting to caller-provided functions.

```mermaid
flowchart LR
    ProgramRow["Program Row"] --> Resolver["programDateInstant"]
    Resolver --> Instant["ProgramInstant"]
    ProgramRow --> Timing["webinarTiming"]
    Instant --> MetaLine["programMetaLine"]
    Timing --> MetaLine
    Formatters["Caller Formatters"] --> MetaLine
    MetaLine --> PublicCard["Public Program Card"]
    MetaLine --> ChatCard["Chat Program Card"]
```

The same utility can therefore serve multiple surfaces without duplicating the rule that determines which instant and timezone should be displayed.

## Canonical Instant Resolution

### Display Rule

`programDateInstant` treats `item.date` as the canonical instant. It does not prefer `start_at` when a date is available, because `date` is the value already shared with the host, model context, and API wire representation.

The result contains three fields:

| Field | Meaning |
| --- | --- |
| `instant` | The value used for timezone-aware date and time rendering. It is `date`, or `start_at` when `date` is absent and a timezone exists. |
| `timezone` | The declared IANA timezone used by the renderer and optionally shown to the user. |
| `utcDate` | The canonical date fallback, using `date` or `start_at`, when no timezone is declared. |

A row without a timezone deliberately returns `instant: null`. This preserves the caller's UTC-pinned fallback instead of allowing a date formatter to silently reinterpret the value in the viewer's local zone.

```mermaid
flowchart TD
    Start["Program Row"] --> Read["Read date, start_at, and timezone"]
    Read --> HasZone{{"Timezone Declared?"}}
    HasZone -->|"Yes"| HasDate{{"Date Present?"}}
    HasDate -->|"Yes"| ZonedDate["instant = date"]
    HasDate -->|"No"| ZonedStart["instant = start_at"]
    HasZone -->|"No"| UtcFallback["instant = null"]
    ZonedDate --> Result["Return ProgramInstant"]
    ZonedStart --> Result
    UtcFallback --> Result
    Read --> UtcDate["utcDate = date or start_at"]
    UtcDate --> Result
```

This design prevents a date and time from being assembled from different instants. It also avoids hydration mismatches caused by server and browser environments selecting different viewer-local zones.

## Duration Timing

`webinarTiming` reads `start_at` and `end_at` directly from the original row. It intentionally does not read or derive timing from `ProgramInstant`.

This separation reflects two different concepts:

- `ProgramInstant` controls the display date and time.
- `start_at` and `end_at` define elapsed scheduling duration.

The function returns normalized nullable strings:

```typescript
interface WebinarTiming {
  startAt: string | null;
  endAt: string | null;
}
```

Keeping these values on the source row prevents a display-timezone decision from changing duration calculations.

## Metadata Line Construction

`programMetaLine` creates the compact line rendered under a program title:

```text
<day> · <type-specific metadata> · <audience>
```

The function returns the resolved instant, the selected type metadata, the audience phrase, and the final joined line:

```typescript
{
  at: ProgramInstant;
  typeMeta: string | null;
  audience: string | null;
  line: string;
}
```

Empty values are removed before joining, so the result does not contain empty separators.

### Type-Specific Behavior

| Program kind | Metadata behavior |
| --- | --- |
| `podcast` | Formats positive `duration_seconds` values, except when `status` is `scheduled`. A scheduled podcast has not elapsed and therefore does not display a duration. |
| `event` | Uses a non-empty, trimmed `location_name`. It also adds the normalized attendee phrase from `guest_count`. |
| `webinar` | Uses the caller's webinar formatter when `start_at` is available, passing both the resolved instant and webinar timing. |
| Other values | Produces no type-specific metadata. The caller can still receive the date and resolved instant. |

```mermaid
flowchart TD
    Input["Program Row and Kind"] --> Resolve["Resolve ProgramInstant"]
    Resolve --> Kind{{"Program Kind"}}
    Kind -->|"Podcast"| PodcastCheck{{"Positive Duration and Not Scheduled?"}}
    PodcastCheck -->|"Yes"| PodcastDuration["Format Duration"]
    PodcastCheck -->|"No"| NoTypeMeta["No Type Metadata"]
    Kind -->|"Event"| LocationCheck{{"Non-empty Location?"}}
    LocationCheck -->|"Yes"| Location["Use Location"]
    LocationCheck -->|"No"| NoLocation["No Type Metadata"]
    Kind -->|"Webinar"| StartCheck{{"Start Time Present?"}}
    StartCheck -->|"Yes"| Webinar["Format Webinar Metadata"]
    StartCheck -->|"No"| NoWebinar["No Type Metadata"]
    PodcastDuration --> Audience["Add Event Audience When Applicable"]
    Location --> Audience
    Webinar --> Audience
    NoTypeMeta --> Audience
    NoLocation --> Audience
    NoWebinar --> Audience
    Audience --> Join["Join Non-empty Parts with a Middle Dot"]
    Join --> Output["Metadata Line"]
```

## Audience Formatting

`eventAudience` converts a positive finite guest count into an English phrase:

- `1` becomes `1 person`.
- Any rounded count greater than `1` becomes `<count> people`.
- Zero, negative, non-finite, non-number, and missing values return `null`.

Counts are rounded and formatted with the `en-US` locale. The function exposes only an aggregate count; it never renders a guest list.

## Formatter Injection

### Program Meta Renderers

`ProgramMetaRenderers` defines the formatter contract supplied by a caller:

```typescript
interface ProgramMetaRenderers {
  date: (at: ProgramInstant, style: 'medium' | 'weekday') => string;
  duration: (seconds: number | null) => string;
  webinarMeta: (
    at: ProgramInstant,
    options: {
      startAt: string | null;
      endAt: string | null;
      withZoneLabel?: boolean;
    },
  ) => string;
}
```

The module does not import the application's general date-formatting utility. Instead, `programMetaFormatters` adapts the caller's renderer set for `programMetaLine`.

### Zone Label Option

`programMetaFormatters` accepts `withZoneLabel`, which defaults to `true`:

- `true` asks webinar formatting to include its zone label.
- `false` omits the inline zone label for compact layouts.

The date formatter is always called with the `medium` style for a metadata line. A surface that needs a weekday presentation can use its date formatter separately rather than adding an unused option to the metadata dispatch.

```mermaid
sequenceDiagram
    participant Surface as "Card Surface"
    participant Adapter as "programMetaFormatters"
    participant Builder as "programMetaLine"
    participant Resolver as "programDateInstant"
    participant Formatter as "Injected Formatters"

    Surface->>Adapter: Create formatters with zone-label preference
    Adapter-->>Surface: Return adapted date, duration, and webinar functions
    Surface->>Builder: Provide row, kind, and adapted formatters
    Builder->>Resolver: Resolve canonical display instant
    Resolver-->>Builder: Return ProgramInstant
    Builder->>Formatter: Format date and type-specific metadata
    Formatter-->>Builder: Return display strings
    Builder-->>Surface: Return metadata line and resolved values
```

## Data Flow

The end-to-end data flow is intentionally one-directional:

1. A host supplies a program row with optional date, schedule, timezone, and type-specific fields.
2. `programDateInstant` normalizes the display instant and timezone.
3. `webinarTiming` preserves the raw scheduling pair for duration-aware webinar formatting.
4. `programMetaLine` selects the type-specific branch.
5. Injected formatters turn the resolved values into display strings.
6. The function joins only non-empty pieces into the final metadata line.

```mermaid
flowchart TD
    Raw["Raw Program Fields"] --> Canonical["Canonical Display Resolution"]
    Raw --> Schedule["Scheduling Pair"]
    Canonical --> DateText["Date Formatter"]
    Schedule --> WebinarText["Webinar Formatter"]
    Raw --> TypeFields["Podcast, Event, or Webinar Fields"]
    TypeFields --> TypeText["Type Metadata"]
    Raw --> Count["Guest Count"]
    Count --> AudienceText["Audience Phrase"]
    DateText --> Assembly["Metadata Assembly"]
    WebinarText --> Assembly
    TypeText --> Assembly
    AudienceText --> Assembly
    Assembly --> Line["Compact Program Meta Line"]
```

## Public API Summary

| Export | Purpose |
| --- | --- |
| `programStr` | Safely reads a non-empty string from an unknown value and otherwise returns `null`. |
| `ProgramInstant` | Describes the canonical display instant, display timezone, and UTC fallback date. |
| `ProgramDateFields` | Structural input contract for date and scheduling fields. |
| `programDateInstant` | Resolves the display instant and timezone policy. |
| `webinarTiming` | Returns nullable webinar start and end values from the source row. |
| `programMetaLine` | Builds type-aware metadata and the final compact line. |
| `eventAudience` | Formats a positive attendee count as a singular or plural phrase. |
| `ProgramMetaRenderers` | Defines injected date, duration, and webinar formatter functions. |
| `programMetaFormatters` | Adapts renderers and applies the zone-label preference. |

## Integration Guidance

Callers should follow these practices:

- Pass the original program row to `programDateInstant` and `programMetaLine` rather than reconstructing a record-shaped object at each surface.
- Treat `item.date` as the canonical display instant.
- Do not replace a null `instant` with a browser-local date. Use the documented `utcDate` fallback behavior.
- Keep duration calculations based on `start_at` and `end_at`.
- Supply formatters that understand the `ProgramInstant` contract.
- Use `withZoneLabel: false` only when the surrounding UI provides an equivalent zone treatment or requires a compact inline layout.
- Preserve the scheduled-podcast rule: stored duration is not displayed until the podcast is no longer scheduled.

## Failure Modes Prevented

The module exists primarily to prevent duplicated presentation rules. Without it, independently implemented cards can produce:

- A date from `item.date` paired with a time from a different instant.
- A date rendered in the viewer's timezone beside a time rendered in the event timezone.
- Server/client hydration differences when the viewer's timezone is unavailable or differs between environments.
- Different zone-label behavior between public and chat cards.
- Inconsistent handling of scheduled podcast duration.
- Different singular/plural or locale formatting for event audience counts.

Centralizing resolution and dispatch makes the behavior explicit and gives every consuming surface the same semantic inputs.

## Ownership And Dependency Boundary

Program Instant is a leaf utility in the OpenFrame frontend core library. It owns program-specific resolution and dispatch, but not general date formatting, UI rendering, network access, or state management.

```mermaid
flowchart LR
    Host["OpenFrame Web Host"] --> Core["openframe-frontend-core"]
    Core --> Utility["Program Instant"]
    Utility --> Contracts["ProgramDateFields and ProgramInstant"]
    Host --> Format["Application Date and Duration Formatters"]
    Format --> Utility
    Utility --> Cards["Program and Chat Cards"]
```

This boundary allows the shared rule to be imported by both the web application's public program surfaces and hub-facing surfaces while keeping application-specific formatting decisions at the edge.

## Source Reference

The implementation and inline design rationale are maintained in the OpenFrame OSS Library:

- [`program-instant.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/program-instant.ts)
