# Utils Program Meta Renderers

The Utils Program Meta Renderers module centralizes the renderer set used to build metadata for program cards and page-level program summaries. It publishes one constant, `PROGRAM_META_RENDERERS`, which binds date, duration, and webinar-metadata formatting to the shared formatting implementations in the OpenFrame frontend core library.

This module is intentionally small. Its purpose is coordination rather than presentation: consumers receive a consistent `ProgramMetaRenderers` implementation instead of constructing an equivalent three-function object in each surface.

## Module Scope

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed by:** OpenFrame OSS Frontend applications through the pinned package preview dependency `0.0.977`
- **Source file:** `openframe-frontend-core/src/utils/program-meta-renderers.ts`
- **Published symbol:** `PROGRAM_META_RENDERERS`
- **Related utility family:** `program-instant` and the shared formatting utilities

The source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/program-meta-renderers.ts). The application repository consumes the library rather than reimplementing these renderers locally.

## Purpose and Design

Program metadata is assembled from three concerns:

1. A program date rendered from a resolved `ProgramInstant`.
2. A compact duration rendered from seconds.
3. Webinar timing rendered from start and end timestamps, with an optional timezone label.

`PROGRAM_META_RENDERERS` provides the canonical dispatch table for those concerns. The companion `programMetaFormatters` adapter narrows the general renderer interface for a metadata-line consumer and applies the surface's timezone-label option.

The arrangement prevents drift between program cards and page headers. The renderer set is defined once, while the metadata-line logic remains responsible for deciding which renderer applies to a podcast, event, or webinar.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Library["OpenFrame Frontend Core"]
    Library --> Registry["PROGRAM META RENDERERS"]
    Registry --> Date["formatProgramDate"]
    Registry --> Duration["formatDurationCompact"]
    Registry --> Webinar["formatWebinarTimeMeta"]
    Consumer["programMetaLine"] --> Adapter["programMetaFormatters"]
    Adapter --> Registry
    Consumer --> Instant["programDateInstant"]
    Consumer --> Timing["webinarTiming"]
    Consumer --> Audience["eventAudience"]
```

The registry is the boundary between metadata-line policy and formatting behavior. `programMetaLine` selects the metadata category; the registry supplies the implementation for the selected category.

## Public API

### `PROGRAM_META_RENDERERS`

`PROGRAM_META_RENDERERS` has the `ProgramMetaRenderers` shape:

| Property | Signature | Responsibility |
| --- | --- | --- |
| `date` | `(at: ProgramInstant, style: 'medium' \| 'weekday') => string` | Formats a program date using the resolved instant, timezone, and requested display style. |
| `duration` | `(seconds: number \| null) => string` | Converts a duration in seconds into compact hours-and-minutes or minutes text. |
| `webinarMeta` | `(at: ProgramInstant, opts: { startAt: string \| null; endAt: string \| null; withZoneLabel?: boolean }) => string` | Formats webinar time and range duration, optionally including a timezone label. |

The constant is a value object, not a class or stateful service. Calls are deterministic for the same inputs and do not perform network access, persistence, or UI rendering.

## Renderer Behavior

### Date Rendering

The `date` property delegates to `formatProgramDate`. The formatter uses `at.instant` when a timezone-aware instant exists and falls back to `at.utcDate` otherwise. The timezone is passed through to the underlying date formatter, so a row without a declared timezone remains pinned to its canonical UTC date rather than being converted to the viewer's local timezone.

The renderer accepts both `medium` and `weekday` styles because the shared `ProgramMetaRenderers` contract supports both. The metadata-line adapter normally requests `medium`; a surface that needs weekday text can call the renderer directly with `weekday`.

### Duration Rendering

The `duration` property delegates to `formatDurationCompact`:

- Falsy or absent duration values produce an empty string.
- Durations with one or more hours use `Hh` or `Hh Mm`.
- Durations below one hour use `M min`.

This renderer only formats a supplied duration. The decision about whether a duration is semantically valid for a program remains in `programMetaLine`; for example, an unpublished scheduled podcast does not display its stored duration as elapsed listening time.

### Webinar Metadata Rendering

The `webinarMeta` property delegates to `formatWebinarTimeMeta`. The formatter combines:

1. A program time or time range derived from the resolved `ProgramInstant` and webinar start time.
2. A duration derived from the webinar start and end timestamps.

Empty portions are filtered before joining, so incomplete timing data does not create an extra separator. The `withZoneLabel` option controls whether the rendered time includes its timezone label.

## Data Flow

```mermaid
flowchart TD
    Row["Program Date Fields"] --> Resolve["programDateInstant"]
    Resolve --> At["ProgramInstant"]
    Row --> WebinarInput["webinarTiming"]
    WebinarInput --> WebinarArgs["Start And End Timestamps"]
    At --> DateRenderer["date Renderer"]
    At --> WebinarRenderer["webinarMeta Renderer"]
    WebinarArgs --> WebinarRenderer
    Seconds["Duration Seconds"] --> DurationRenderer["duration Renderer"]
    DateRenderer --> DateText["Date Text"]
    DurationRenderer --> DurationText["Duration Text"]
    WebinarRenderer --> WebinarText["Webinar Metadata Text"]
    DateText --> MetaLine["Program Metadata Line"]
    DurationText --> MetaLine
    WebinarText --> MetaLine
```

`ProgramInstant` carries three related values: a timezone-aware instant when the row declares a timezone, the rendering timezone, and the canonical UTC date fallback. Keeping these values together avoids independently deriving different dates at different call sites.

## Metadata-Line Integration

The registry is used with `programMetaFormatters` and `programMetaLine` as follows:

```mermaid
sequenceDiagram
    participant Surface as "Program Surface"
    participant Line as "programMetaLine"
    participant Adapter as "programMetaFormatters"
    participant Registry as "PROGRAM META RENDERERS"
    participant Formatter as "Shared Formatter"
    Surface->>Adapter: Create surface formatters
    Adapter->>Registry: Read date, duration, and webinarMeta
    Surface->>Line: Build line with item, kind, and formatters
    Line->>Line: Resolve ProgramInstant and program kind
    Line->>Registry: Invoke selected renderer through adapter
    Registry->>Formatter: Format date, duration, or webinar metadata
    Formatter-->>Registry: Return display text
    Registry-->>Line: Return type metadata
    Line-->>Surface: Return date, type metadata, audience, and line
```

`programMetaLine` applies program-specific policy before invoking a renderer:

- **Podcast:** show compact duration only when `duration_seconds` is a positive number and the podcast is not scheduled.
- **Event:** show a non-empty `location_name` as type metadata.
- **Webinar:** show webinar timing when `start_at` is present.
- **Event audience:** independently derive a localized person count from a positive numeric `guest_count`.

The final line joins non-empty values with a middle dot separator. The registry does not perform this selection or joining.

## Dependency Relationships

```mermaid
flowchart TD
    Contract["ProgramMetaRenderers Contract"] --> Registry["PROGRAM META RENDERERS"]
    Date["formatProgramDate"] --> Registry
    Compact["formatDurationCompact"] --> Registry
    Webinar["formatWebinarTimeMeta"] --> Registry
    Registry --> Adapter["programMetaFormatters"]
    Adapter --> Line["programMetaLine"]
    Line --> Instant["programDateInstant"]
    Line --> Timing["webinarTiming"]
    Line --> Audience["eventAudience"]
```

The direct dependencies of the module are deliberately limited:

- `ProgramMetaRenderers` supplies the TypeScript contract.
- `formatProgramDate` supplies date rendering.
- `formatDurationCompact` supplies compact duration rendering.
- `formatWebinarTimeMeta` supplies webinar timing rendering.

`programMetaLine` and its supporting functions are consumers or neighboring utilities, not dependencies imported by the registry itself.

## Input and Output Semantics

| Input area | Accepted values | Resulting behavior |
| --- | --- | --- |
| `ProgramInstant.instant` | ISO-like instant string or `null` | Used for zoned rendering when present. |
| `ProgramInstant.timezone` | Timezone string or `null` | Controls timezone-aware rendering and optional zone labeling. |
| `ProgramInstant.utcDate` | Canonical date string or `null` | Used when no timezone-aware instant is available. |
| Duration seconds | Number, `null`, or `undefined` | Rendered compactly when truthy; otherwise empty text. |
| Webinar start and end | Timestamp strings or `null` | Used to render the time and calculate a range duration. |
| `withZoneLabel` | Boolean or omitted | Included by default through `programMetaFormatters`; can be disabled explicitly. |

The registry does not validate or normalize program records. Record normalization belongs to the `program-instant` helpers and program metadata-line policy.

## Invariants and Edge Cases

### Timezone Fallback

A program row without a timezone must not be converted to the browser's local timezone. `programDateInstant` represents that condition with a `null` instant and retains the canonical date in `utcDate`; `formatProgramDate` then uses that fallback.

### Scheduled Podcast Duration

A scheduled podcast may contain a stored duration, but that value is not treated as elapsed content. `programMetaLine` suppresses it before calling the duration renderer.

### Partial Webinar Data

Webinar metadata can be assembled from incomplete start and end data. The formatter omits empty segments, allowing a time-only or duration-only result instead of producing malformed punctuation.

### Invalid Event Audience Values

`eventAudience` returns no audience text for non-numeric, non-finite, zero, or negative values. Positive values are rounded and formatted with the `en-US` locale, using singular `person` for one and plural `people` otherwise.

## Maintenance Guidance

When changing this module or its neighboring formatters:

1. Preserve the `ProgramMetaRenderers` contract unless all adapters and consumers are updated together.
2. Keep date resolution in `programDateInstant`; do not independently reinterpret timezone or UTC fallback rules inside a renderer.
3. Keep program-kind policy in `programMetaLine`; the registry should remain a formatting dispatch table.
4. Test scheduled podcast, timezone-less date, incomplete webinar range, and zero-duration cases.
5. Update all surfaces that use `programMetaFormatters` if a renderer signature changes.

The main regression risk is not algorithmic complexity but divergence: a new card or header should consume the shared registry rather than introduce a second date, duration, or webinar formatter.

## Testing Considerations

A focused test suite for this module should verify:

- The registry exposes exactly the date, duration, and webinar metadata functions.
- The date renderer preserves the `ProgramInstant` UTC fallback behavior.
- Compact duration output is stable at hour boundaries and for sub-hour values.
- Webinar output omits empty pieces and respects `withZoneLabel`.
- The adapter defaults `withZoneLabel` to enabled and can disable it.
- Metadata-line consumers suppress scheduled podcast durations and omit empty fields.

Because the registry is stateless, tests can primarily assert delegation and output contracts. Network, storage, authentication, and browser lifecycle fixtures are not required.

## Summary

Utils Program Meta Renderers is the canonical formatting registry for program metadata in OpenFrame frontend applications. Its single exported constant unifies date, compact duration, and webinar timing renderers supplied by the shared OpenFrame frontend core library. The surrounding `program-instant` utilities resolve temporal inputs and apply program-kind policy, while this module keeps the actual renderer selection centralized and consistent.
