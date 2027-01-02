# Program Meta Renderers

The Program Meta Renderers module provides the canonical renderer set used to turn normalized program metadata into display strings. It is a small adapter module in the `@flamingo-stack/openframe-frontend-core` package: it binds the shared date, duration, and webinar-time formatting functions into the `ProgramMetaRenderers` contract.

The module is consumed at runtime by the OpenFrame OSS Frontend applications through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/program-meta-renderers.ts).

## Purpose and Scope

Program cards and page headers need to render a consistent metadata line for podcasts, events, and webinars. The module centralizes the three formatter functions required by that line:

- `date` formats a `ProgramInstant` using a requested date style.
- `duration` formats a duration in seconds as compact human-readable text.
- `webinarMeta` formats webinar timing, optionally including a time-zone label.

`PROGRAM_META_RENDERERS` does not parse records, decide which metadata applies, or assemble the final line. Those responsibilities belong to the adjacent program-instant helpers. This separation keeps the renderer set reusable while leaving record-specific policy in the program metadata orchestration layer.

## Module Architecture

The module is an adapter between shared formatting primitives and the `ProgramMetaRenderers` interface. Its only exported value is a typed object, so consumers can pass one stable renderer set into higher-level helpers rather than importing and wiring each formatter independently.

```mermaid
flowchart LR
    ProgramFields["Program date fields"] --> ProgramInstant["Program instant helpers"]
    Formatters["Shared format functions"] --> RendererSet["PROGRAM_META_RENDERERS"]
    RendererSet --> MetaFormatters["programMetaFormatters"]
    MetaFormatters --> MetaLine["programMetaLine"]
    ProgramInstant --> MetaLine
    MetaLine --> Surface["Program cards and page headers"]
```

### Component Responsibilities

| Component | Responsibility | Relationship to this module |
|---|---|---|
| `PROGRAM_META_RENDERERS` | Exposes the canonical date, duration, and webinar-meta functions as one object. | This module's public export. |
| `ProgramMetaRenderers` | Defines the type contract for the renderer object. | Imported as a type from the program-instant module. |
| `programMetaFormatters` | Adapts the renderer set to the compact date and optional-zone behavior expected by a metadata line. | Receives `PROGRAM_META_RENDERERS`. |
| `programMetaLine` | Selects type-specific metadata and assembles date, type metadata, and audience text. | Calls the adapted renderers. |
| `formatProgramDate` | Formats a program instant using `medium` or `weekday` style. | Bound to the `date` property. |
| `formatDurationCompact` | Converts seconds into compact duration text. | Bound to the `duration` property. |
| `formatWebinarTimeMeta` | Formats webinar start and end timing, with optional zone labeling. | Bound to the `webinarMeta` property. |

## Public API

### `PROGRAM_META_RENDERERS`

`PROGRAM_META_RENDERERS` is a public constant typed as `ProgramMetaRenderers`.

```typescript
const PROGRAM_META_RENDERERS: ProgramMetaRenderers = {
  date: formatProgramDate,
  duration: formatDurationCompact,
  webinarMeta: formatWebinarTimeMeta,
};
```

The object deliberately contains function references rather than wrapper functions. This preserves the signatures of the shared formatters and makes the renderer set a transparent composition layer.

### `ProgramMetaRenderers` Contract

The contract has three operations:

```typescript
interface ProgramMetaRenderers {
  date: (at: ProgramInstant, style: 'medium' | 'weekday') => string;
  duration: (seconds: number | null) => string;
  webinarMeta: (
    at: ProgramInstant,
    opts: {
      startAt: string | null;
      endAt: string | null;
      withZoneLabel?: boolean;
    },
  ) => string;
}
```

The contract establishes the boundary between normalized program time data and presentation text. Callers provide a `ProgramInstant` for date-oriented operations and raw timing fields for webinar metadata. The renderer set returns strings and does not mutate the input record.

## Rendering Flow

Higher-level helpers apply the renderer set in two stages. First, `programMetaFormatters` fixes the policy used by the standard metadata line: the date is always rendered with the `medium` style, and the zone label is enabled unless explicitly disabled. Second, `programMetaLine` chooses a type-specific renderer based on the program kind.

```mermaid
sequenceDiagram
    participant Surface as "Program surface"
    participant Adapter as "PROGRAM_META_RENDERERS"
    participant Policy as "programMetaFormatters"
    participant Line as "programMetaLine"
    participant Format as "Shared format functions"
    Surface->>Adapter: Request canonical renderer set
    Surface->>Policy: Adapt renderer set and zone-label option
    Policy->>Adapter: Select date, duration, and webinar functions
    Surface->>Line: Provide program record, kind, and adapted formatters
    Line->>Format: Format date and selected type metadata
    Format-->>Line: Return display strings
    Line-->>Surface: Return metadata line and structured fields
```

### Date Rendering

Every metadata line begins with the program date. The standard adapter calls the date renderer with the `medium` style. A surface that needs weekday presentation can call the date renderer directly with `weekday`; the standard metadata-line adapter intentionally does not expose a `dateStyle` option because its compact date policy is fixed.

### Podcast Rendering

For an aired podcast, `programMetaLine` passes a positive numeric `duration_seconds` value to the duration renderer. Scheduled podcasts do not display stored duration, because that value represents future content length rather than elapsed listening time.

### Event Rendering

For an event, the metadata line uses a non-empty `location_name` as type metadata. The renderer set is not involved in location selection; it only supplies the shared date formatter. Event audience text is computed separately from `guest_count`.

### Webinar Rendering

For a webinar with a valid `start_at` value, `programMetaLine` derives timing through `webinarTiming` and passes the result to `webinarMeta`. The standard adapter enables the time-zone label by default. Consumers can disable that label when adapting the renderer set for a surface with its own zone context.

```mermaid
flowchart TD
    Record["Program record"] --> Kind{"Program kind?"}
    Kind -->|"podcast"| Podcast["Use duration when aired and positive"]
    Kind -->|"event"| Event["Use non-empty location"]
    Kind -->|"webinar"| Webinar["Use webinar timing when start exists"]
    Podcast --> Date["Format program date"]
    Event --> Date
    Webinar --> Date
    Date --> Join["Join non-empty metadata with separators"]
    Podcast --> Join
    Event --> Join
    Webinar --> Join
    Join --> Result["Structured result and display line"]
```

## Data and Output Model

`programMetaLine` returns a structured result rather than only a string:

| Field | Meaning |
|---|---|
| `at` | The normalized `ProgramInstant` derived from the record's date fields. |
| `typeMeta` | Type-specific text: duration, event location, webinar timing, or `null`. |
| `audience` | Event audience text or `null` for non-events. |
| `line` | Non-empty values joined with ` · ` in date, type metadata, audience order. |

The renderer set contributes to `typeMeta` and the date portion of `line`; it does not determine whether values are included. The orchestration helper filters falsy values before joining, which prevents empty renderer output from creating dangling separators.

## Configuration and Options

The module has no runtime configuration, global state, or environment-variable dependency. Configuration is supplied at the orchestration boundary:

- `programMetaFormatters(rendererSet)` uses zone labels by default.
- `programMetaFormatters(rendererSet, { withZoneLabel: false })` suppresses the zone label for a surface that already communicates the relevant zone.
- Direct calls to `rendererSet.date` may choose `medium` or `weekday` style.
- Direct calls to `rendererSet.webinarMeta` may provide `startAt`, `endAt`, and an explicit `withZoneLabel` value.

A consumer should prefer the shared constant and the adapter helper over recreating the object locally. The module exists specifically to prevent multiple copies of the same renderer triple from drifting across cards, headers, and other surfaces.

## Integration Example

The normal integration pattern is to pass the shared renderer set through the program metadata adapter and then into the line builder.

```typescript
import {
  PROGRAM_META_RENDERERS,
  programMetaFormatters,
  programMetaLine,
} from '@flamingo-stack/openframe-frontend-core';

const formatters = programMetaFormatters(PROGRAM_META_RENDERERS);
const metadata = programMetaLine(program, 'webinar', formatters);

console.log(metadata.line);
```

For a surface that supplies its own time-zone context, disable the renderer's zone label at the adaptation boundary rather than changing the shared constant.

```typescript
const formatters = programMetaFormatters(PROGRAM_META_RENDERERS, {
  withZoneLabel: false,
});
```

## Invariants and Maintenance Guidance

- Keep the three properties of `PROGRAM_META_RENDERERS` aligned with `ProgramMetaRenderers`.
- Preserve the direct mapping to the shared format functions unless the formatting contract itself changes.
- Keep record-selection rules in `programMetaLine` and option adaptation in `programMetaFormatters`; do not move those policies into this constant.
- Treat renderer output as presentation text. The module should not mutate program records or perform API operations.
- When changing a formatter signature, update the interface and every adapter together so TypeScript catches incomplete wiring.
- Prefer adding behavior to the shared formatter or orchestration helper when the behavior is generally applicable; add a renderer-set change only when the three-function contract changes.

## Dependency and Delivery Context

The Program Meta Renderers module is part of the `@flamingo-stack/openframe-frontend-core` npm artifact, consumed by the OpenFrame OSS Frontend. The frontend also consumes the `openframe_common` Rust artifact and the NATS Rust client for other application concerns, but those dependencies are outside this module's rendering path. This module is presentation-only and has no direct NATS, network, persistence, or authentication behavior.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"exports renderer constant"| Package["openframe-frontend-core package"]
    Package -->|"consumed by"| Frontend["OpenFrame OSS Frontend"]
    Frontend -->|"renders"| Surfaces["Program cards and headers"]
```

## Source Reference

- [Program Meta Renderers implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/program-meta-renderers.ts)
