# Security Story Card Meta

The Security Story Card Meta module renders the compact metadata row at the top of a security story card. It presents the story kind, urgency, and—when available—the date on which the story was first reported. The component is intentionally constrained to one visual row so that narrow cards do not grow vertically when metadata does not fit.

The module is implemented by `SecurityStoryCardMeta` in the OpenFrame Frontend Core library and is consumed at runtime by this repository's web application. The implementation source is [security-story-card-meta.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-card-meta.tsx).

## Module Scope

Security Story Card Meta is a presentational React component. It does not fetch data, mutate story state, choose a route, or perform a security decision. Its responsibilities are limited to:

- Accepting the story fields required for card metadata.
- Rendering a kind tile and urgency badge.
- Formatting the first-reported timestamp for the card.
- Providing a full date as a tooltip title when a date is shown.
- Rendering a stable loading placeholder.
- Keeping the row height fixed while allowing excess content to be clipped.

The component belongs to the security-story card presentation layer. The surrounding security-story card, list, or page owns data loading and composition; this component only receives the already-selected summary values.

## Architecture Overview

The component sits between a security-story summary and small reusable UI primitives. Formatting is delegated to the security-story figure helpers, while visual treatment is delegated to the kind tile, urgency badge, typography, skeleton, and class-name utilities.

```mermaid
flowchart LR
    StorySummary["Security Story Summary"] --> Meta["Security Story Card Meta"]
    Meta --> KindTile["Security Story Kind Tile"]
    Meta --> UrgencyBadge["Urgency Badge"]
    Meta --> DateHelpers["Story Date Helpers"]
    Meta --> Typography["Secondary Typography"]
    Meta --> Skeleton["Text Line Skeleton"]
    Meta --> ClassNames["Class Name Utility"]
```

## Public Component Contract

### `SecurityStoryCardMeta`

`SecurityStoryCardMeta` accepts one object with two properties:

| Property | Type | Default | Description |
|---|---|---|---|
| `story` | `Pick<SecurityStorySummary, 'kind' \| 'urgency' \| 'firstReportedAt'> \| null` | `undefined` | The summary fields needed to render the metadata row. A missing or null value uses the loading presentation. |
| `loading` | `boolean` | `false` | Selects the loading presentation. When true, loading takes precedence over the `story` value. |

The component does not expose a separate date-formatting option, row-class option, or accessibility-label option. Consumers should provide the supported story summary shape and let the component preserve the established card metadata layout.

### Required Story Fields

The component reads three fields from the supplied summary:

- `kind`: Passed to `SecurityStoryKindTile` to select the story-kind visual.
- `urgency`: Passed to `UrgencyBadge` to select the urgency visual.
- `firstReportedAt`: Used only when truthy. The compact value is produced by `storyCardDate`, and the full value is produced by `storyDate` for the element title.

Because the component uses `Pick<SecurityStorySummary, ...>`, callers do not need to provide the rest of the security-story summary.

## Render States

### Loaded State

When `loading` is false and `story` is present, the row renders these parts in order:

1. A `SecurityStoryKindTile` using `story.kind`.
2. An `UrgencyBadge` using `story.urgency`.
3. A date `Span` when `story.firstReportedAt` is truthy.

The date uses secondary typography and does not wrap within its own part. Its `title` contains the longer date representation, while its visible content uses the compact card representation.

### Loading Or Missing-Story State

When `loading` is true or `story` is absent, the component renders a placeholder row:

1. A loading kind tile with the fixed placeholder kind `weakness`.
2. A loading urgency badge with the fixed placeholder urgency `act_today`.
3. A text-line skeleton sized to the date area.

This state deliberately uses representative values for the loading tile and badge. Those values communicate shape and loading affordance; they are not claims about the eventual story's kind or urgency.

```mermaid
flowchart TD
    Input["Component Input"] --> LoadingCheck{{"Loading or Missing Story?"}}
    LoadingCheck -->|"Yes"| Placeholder["Loading Row"]
    LoadingCheck -->|"No"| Loaded["Loaded Row"]
    Placeholder --> PlaceholderKind["Loading Kind Tile"]
    Placeholder --> PlaceholderUrgency["Loading Urgency Badge"]
    Placeholder --> PlaceholderDate["Date Skeleton"]
    Loaded --> ActualKind["Story Kind Tile"]
    Loaded --> ActualUrgency["Urgency Badge"]
    Loaded --> DateCheck{{"First Reported Date Present?"}}
    DateCheck -->|"Yes"| ActualDate["Formatted Date"]
    DateCheck -->|"No"| NoDate["No Date Part"]
```

## Layout Behavior

The implementation defines two shared layout constants:

- `ROW_CLASS`: A flex row with fixed height `h-8`, horizontal gaps, top-aligned wrapped content, and `overflow-hidden`.
- `PART_CLASS`: A fixed-height flex item with `h-8` and centered alignment.

Together they provide the component's key layout guarantee: the metadata row remains one line tall. If a part wraps because the card is narrow, the wrapped portion is below the row's visible edge and is clipped instead of increasing the card height. The date appears after the kind and urgency parts, so the row's ordering remains stable even when available width is constrained.

The loaded date also uses `whitespace-nowrap`, preventing the date itself from splitting across lines. The outer row's `flex-wrap` allows the browser to place an item beyond the row edge, and `overflow-hidden` hides that overflow.

```mermaid
flowchart LR
    Card["Security Story Card"] --> Row["Fixed Height Metadata Row"]
    Row --> KindPart["Kind Part"]
    Row --> UrgencyPart["Urgency Part"]
    Row --> DatePart["No-Wrap Date Part"]
    Row --> Clip["Overflow Clipping"]
    Clip --> StableHeight["Stable Card Height"]
```

## Data And Formatting Flow

`SecurityStoryCardMeta` does not format dates directly. It calls two helpers from `security-story-figures`:

- `storyCardDate(firstReportedAt)` supplies the concise visible date.
- `storyDate(firstReportedAt)` supplies the full date used by the date element's `title`.

The `title` is assigned only when the full helper returns a value. The visible date element also sets `suppressHydrationWarning`, which acknowledges the implementation's documented boundary condition around server and reader clocks during the transition into a new year. The server's selected wording is preserved rather than producing a hydration warning for a transient year difference.

```mermaid
sequenceDiagram
    participant Parent as Story Card Parent
    participant Meta as Security Story Card Meta
    participant Kind as Security Story Kind Tile
    participant Urgency as Urgency Badge
    participant Dates as Story Date Helpers
    Parent->>Meta: Provide story summary and loading flag
    Meta->>Meta: Select loading or loaded branch
    alt Loading or story missing
        Meta->>Kind: Render loading tile
        Meta->>Urgency: Render loading badge
        Meta-->>Parent: Render date skeleton
    else Story available
        Meta->>Kind: Pass story kind
        Meta->>Urgency: Pass story urgency
        opt First reported date exists
            Meta->>Dates: Format compact card date
            Meta->>Dates: Format full title date
        end
        Meta-->>Parent: Render metadata row
    end
```

## Component Interaction Details

### Security Story Kind Tile

The kind tile owns the visual representation of the story category. In the loaded branch, the component passes through the supplied `kind`. In the loading branch, it renders the `weakness` kind with `loading` enabled to reserve the same visual area.

### Urgency Badge

The urgency badge owns urgency-specific presentation. In the loaded branch, it receives `story.urgency`. In the loading branch, it receives `act_today` with `loading` enabled to create a stable placeholder footprint.

### Typography Span

The loaded date is rendered through the shared `Span` typography primitive with `tone="secondary"`. This keeps the date visually subordinate to the kind and urgency metadata. The `title` attribute exposes the fuller date representation without adding another visible line.

### Text Line Skeleton

The loading date area uses `TextLineSkeleton` with `type="h6"`, rendered as a span and styled to `h-8 w-12 justify-center`. This keeps the placeholder aligned with the fixed-height metadata parts.

### Class Name Utility

The `cn` utility combines the shared part layout class with `whitespace-nowrap` for the loaded date. No consumer-provided class names are accepted by the component.

## Rendering Process

```mermaid
flowchart TD
    Start["Receive Props"] --> Branch{{"Loading or Story Missing?"}}
    Branch -->|"Yes"| LoadingRow["Create Fixed Height Loading Row"]
    LoadingRow --> LoadingTile["Add Loading Kind Tile"]
    LoadingTile --> LoadingBadge["Add Loading Urgency Badge"]
    LoadingBadge --> LoadingSkeleton["Add Date Skeleton"]
    LoadingSkeleton --> Finish["Return Row"]
    Branch -->|"No"| DataRow["Create Fixed Height Data Row"]
    DataRow --> Kind["Render Story Kind"]
    Kind --> Urgency["Render Story Urgency"]
    Urgency --> DateBranch{{"First Reported Date Truthy?"}}
    DateBranch -->|"Yes"| Format["Format Visible and Full Dates"]
    DateBranch -->|"No"| FinishLoaded["Return Row Without Date"]
    Format --> FinishLoaded
```

## Integration Guidance

Use the component where a security-story card needs its standard first metadata line. The parent should:

- Pass only the summary fields required by the component.
- Set `loading` while the story summary is unavailable or while the parent is intentionally displaying a loading state.
- Preserve the component's output as part of the card's fixed-height header area.
- Avoid duplicating kind, urgency, or date formatting in the parent.

A parent that has no story yet can omit `story`; it does not need to construct a partial placeholder object. Conversely, a parent should not treat the placeholder values rendered during loading as actual story data.

## Accessibility And User Experience

The module improves information density without making the row taller on narrow cards. The full date in the `title` attribute provides additional context for the abbreviated visible date. The kind tile and urgency badge remain responsible for their own semantics and loading behavior; this component composes them rather than replacing those responsibilities.

No interactive behavior is introduced by this module. There are no click handlers, links, form controls, network requests, or state transitions.

## Maintenance Notes

When changing this component, preserve the following invariants unless the card design is intentionally changing:

- Keep the metadata order as kind, urgency, then date.
- Keep loaded and loading rows at the same fixed height.
- Keep date rendering conditional on `firstReportedAt`.
- Continue using the shared date helpers instead of formatting timestamps locally.
- Retain the full-date title and hydration-warning handling around the visible date.
- Keep overflow clipped so a long metadata value cannot unexpectedly increase card height.

Changes to the shape or allowed values of `kind`, `urgency`, or `firstReportedAt` should be coordinated with `SecurityStorySummary` and the child components that consume those values.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The authoritative source file is [security-story-card-meta.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-card-meta.tsx).