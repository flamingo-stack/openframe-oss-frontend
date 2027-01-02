# Security Story Impact Tile

The Security Story Impact Tile is a reusable client-side React component for presenting one quantified dimension of a security story. It renders a compact fact card with a caption, prominent figure, explanatory label, optional meter, and supporting footnote. The component is designed for use in a row or grid of story-impact cards, where consistent vertical slots and responsive typography keep adjacent tiles aligned.

The implementation is provided by the OpenFrame Frontend Core library and is consumed by applications such as `apps/web` in OpenFrame OSS Frontend. The source of truth is [`security-story-impact-tile.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-impact-tile.tsx).

## Purpose And Scope

Security Story Impact Tile solves the presentation problem for story-level impact figures such as financial exposure, remediation cost, affected systems, or time to fix. It is deliberately a display component rather than a data-fetching component:

- The parent supplies the figure, label, meter data, and foot content.
- The component decides how figures are split and styled.
- Loading state is derived from the loading scope, the explicit `loading` prop, or a missing headline.
- The component preserves the meter and footnote slots even when their content is absent, supporting stable card geometry.
- The component does not fetch data, mutate state, navigate, or submit actions.

## Module Architecture

The module is part of the security-story presentation layer in OpenFrame Frontend Core. Its immediate collaborators provide figure parsing, meter rendering, loading behavior, card framing, and class-name composition.

```mermaid
flowchart TD
    StoryParent["Security Story Parent"] --> ImpactTile["Security Story Impact Tile"]
    ImpactTile --> FigureValue["Security Story Figure Value"]
    ImpactTile --> Meter["Security Story Meter"]
    ImpactTile --> Card["Fact Card"]
    ImpactTile --> LoadingScope["Loading Scope"]
    FigureValue --> SplitFigure["Figure Splitter"]
    ImpactTile --> Skeleton["Text Line Skeletons"]
    StoryParent --> StoryData["Story Impact Data"]
    StoryData --> ImpactTile
```

### Runtime Dependency Roles

| Dependency | Role In The Tile |
| --- | --- |
| `Card` with the `fact` variant | Supplies the outer fact-card frame. |
| `cn` | Combines fixed layout classes with the caller-provided `className`. |
| `useLoadingScope` | Allows an ancestor loading scope to place the tile into loading mode. |
| `TextLineSkeleton` | Represents the headline, label, and footnote while content is loading. |
| `SecurityStoryMeter` | Renders the optional segmented meter and its accessible label. |
| `splitFigure` | Separates numeric tokens from surrounding words so they can use different typography. |

The component is distributed through the `@flamingo-stack/openframe-frontend-core` artifact. In the repository ecosystem, the frontend consumes that artifact from the OpenFrame OSS Library at the pinned package reference recorded for the application.

## Component API

### Security Story Impact Tile Props

`SecurityStoryImpactTileProps` defines the data and layout contract for the tile.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `caption` | `string` | Yes | Short text above the figure, such as “Money” or “Cost of fixing it”. It is truncated to one line. |
| `headline` | `string` | No | Main figure or short phrase. A missing value automatically activates loading mode. |
| `label` | `string` | No | Describes what the headline counts. It receives a minimum two-line line box so neighboring tiles retain the same structure. |
| `meter` | `SecurityStoryMeterValue \| null` | No | Segmented meter data. `null` or omission keeps the meter slot but hides the meter in loaded mode. |
| `meterTitle` | `string` | No | Optional title above the meter. It is also passed to the meter skeleton during loading. |
| `foot` | `ReactNode` | No | Supporting source, study name, or “read more” content placed at the bottom of the tile. |
| `loading` | `boolean` | No | Explicitly requests loading mode. |
| `className` | `string` | No | Additional classes for the tile frame, including grid placement or height. |

> Note: The type notation above is represented as `SecurityStoryMeterValue | null` in the source. `null` intentionally means “no meter content” rather than “do not reserve the meter area.”

### Security Story Meter Value

`SecurityStoryMeterValue` is supplied by the companion meter component:

| Property | Type | Description |
| --- | --- | --- |
| `cells` | `number` | Total number of segments. |
| `filled` | `number` | Number of leading segments rendered with the accent color. |
| `label` | `string` | Accessible label for the meter image role. |
| `caption` | `string` | Visible explanatory line under the segments. |

## Rendering Structure

A loaded tile renders the following ordered slots:

1. **Caption** — a secondary-tone, single-line label.
2. **Figure** — `SecurityStoryFigureValue`, rendered at the largest story-card type scale.
3. **Label** — the meaning of the figure, with a two-line minimum height.
4. **Meter** — the optional segmented meter and its title or caption.
5. **Foot** — supporting context anchored toward the bottom of the tile.

This order is intentionally identical across tiles. The meter remains in the layout when no meter is supplied, and the label reserves two lines even when its text is short. These choices prevent cards in the same impact row from shifting their lower content independently.

```mermaid
flowchart TD
    Tile["Security Story Impact Tile"] --> Caption["Caption: one line"]
    Tile --> Figure["Figure: headline value"]
    Tile --> Label["Label: minimum two lines"]
    Tile --> MeterSlot["Meter slot: visible or reserved"]
    Tile --> Foot["Foot: bottom-aligned context"]
    MeterSlot --> MeterTitle["Optional meter title"]
    MeterSlot --> MeterBars["Segmented meter"]
    MeterSlot --> MeterCaption["Meter caption"]
```

## Figure Formatting

`SecurityStoryFigureValue` applies the story-card convention to `headline` values:

- It calls `splitFigure(value)` to classify whitespace-separated tokens as numeric or non-numeric.
- If at least one numeric token exists, numeric tokens use the largest figure style and non-numeric tokens use a smaller secondary style.
- A space is inserted between rendered parts so a value such as a number followed by a unit remains readable.
- If the value contains no numeric token, a single word uses the narrow value style. A multi-word phrase uses the next smaller heading style.
- The outer figure keeps the largest line box, which makes numeric figures and text phrases occupy comparable vertical space.
- All content uses wrapping rather than clipping, so longer values remain readable.

The figure splitter groups consecutive non-numeric tokens together. This means a phrase such as “Every US state” is treated as one textual portion rather than several independently styled fragments.

```mermaid
flowchart TD
    Headline["Headline string"] --> Split["splitFigure"]
    Split --> HasNumber{{"Contains numeric token?"}}
    HasNumber -->|"Yes"| NumericStyle["Numeric tokens use figure style"]
    HasNumber -->|"Yes"| WordStyle["Words use secondary style"]
    HasNumber -->|"No"| PhraseCheck{{"Contains whitespace?"}}
    PhraseCheck -->|"No"| ShortPhrase["Use narrow value style"]
    PhraseCheck -->|"Yes"| LongPhrase["Use smaller heading style"]
```

## Loading Behavior

The tile enters loading mode when any of these conditions is true:

```text
loading = useLoadingScope() || Boolean(loadingProp) || headline == null
```

In loading mode, the tile preserves the same overall slot order with skeleton content:

- The headline is represented by an `h1` text-line skeleton at half width.
- The label is represented by a two-line `h4` skeleton at full width.
- The meter renders its own loading form, including the optional `meterTitle`.
- The foot is represented by an `h6` skeleton and uses auto margin to remain at the bottom.

The loading component receives the active loading scope again, so both local and ancestor-level loading controls are honored. A caller can therefore set a shared loading scope without threading a separate loading flag through every tile.

```mermaid
flowchart TD
    Render["Render Tile"] --> Scope["Ancestor Loading Scope"]
    Render --> Prop["Explicit Loading Prop"]
    Render --> Headline["Headline Present?"]
    Scope --> LoadingDecision{{"Any loading condition?"}}
    Prop --> LoadingDecision
    Headline --> LoadingDecision
    LoadingDecision -->|"Yes"| SkeletonTile["Render aligned skeleton slots"]
    LoadingDecision -->|"No"| LoadedTile["Render supplied story data"]
```

## Responsive Layout And Styling

The outer `Card` is a flex column and establishes a container query context through `@container`. The body is also a flex column and uses responsive padding:

- Tiles narrower than 250 pixels use the smaller body padding.
- At 250 pixels and above, the body uses the larger padding step.
- A narrow numeric figure uses the next smaller figure size so values remain legible without forcing the tile wider.
- The caption truncates because it is intended to be a short label.
- The figure, meter text, and foot content wrap rather than truncate.
- The foot uses `mt-auto`, placing it at the bottom when the tile has extra vertical space.

The layout assumes the tile will be placed by a parent impact grid or card layout. `className` is intentionally applied to the outer card so the caller can control grid span, height, and placement without modifying the component's internal slot structure.

## Accessibility Behavior

The tile's accessibility behavior is primarily delegated to its semantic children:

- The figure is rendered as a bold element containing the displayed value.
- A supplied meter receives an image role and its `label` as the accessible name.
- When no meter is supplied, the meter container is invisible and marked as hidden from assistive technology.
- Meter captions are visual-only because the meter label provides the accessible description.
- Loading skeletons preserve the visual structure but do not invent story values.
- Wrapped text avoids hiding long labels, headlines, or study names from keyboard and assistive-technology users.

Consumers should provide a meaningful `meter.label` and ensure that `foot` content has appropriate link text when it contains an action or source link.

## Data And Interaction Flow

The component is intentionally a one-way rendering boundary. A parent resolves story data, maps it into the tile props, and receives no events from the tile.

```mermaid
sequenceDiagram
    participant Parent as Story Parent
    participant Tile as Impact Tile
    participant Figure as Figure Value
    participant Meter as Story Meter
    Parent->>Tile: Provide caption, headline, label, meter and foot
    Tile->>Tile: Resolve loading state
    alt Loading
        Tile->>Meter: Render loading meter with meter title
        Tile-->>Parent: Render aligned skeleton card
    else Loaded
        Tile->>Figure: Format headline with splitFigure
        Tile->>Meter: Render meter or reserved empty slot
        Tile-->>Parent: Render fact card
    end
```

## Usage Guidance

Use the tile when:

- A security story has a small set of comparable impact facts.
- Each fact needs a headline plus explanatory context.
- The parent layout benefits from fixed slot ordering and stable loading geometry.
- A meter communicates a normalized or categorical value alongside the headline.

Prefer a different component when:

- The content requires interactive controls or actions within the fact body.
- The figure is a time series, chart, or table rather than a single story fact.
- Data loading, caching, or error handling must be owned by the component itself.
- The content needs a full story detail layout instead of a compact impact summary.

## Integration Considerations

- Treat `headline` as presentation text. Format currency, units, and localization before passing the value to the tile.
- Keep `caption` short because it is deliberately truncated to one line.
- Provide `label` even when the headline seems self-explanatory; it identifies what the value counts.
- Use `meter: null` when a row must retain the meter slot without showing a meter.
- Set `loading` when the parent knows the data is not ready. Omitting `headline` also activates loading mode, which is useful for initial asynchronous rendering.
- Keep `foot` concise, but allow it to wrap when a source or study title is longer.
- Supply a stable `className` from the grid when the tile needs a particular span or minimum height.

## Failure Modes And Edge Cases

| Situation | Result |
| --- | --- |
| `headline` is omitted | The tile renders loading skeletons. |
| `loading` is true | All content slots render their loading forms. |
| An ancestor loading scope is active | The tile renders loading forms even if its local prop is false. |
| `meter` is omitted or `null` in loaded mode | The meter room remains, but the meter is invisible and hidden from assistive technology. |
| `headline` contains a number and words | Numeric and textual portions receive distinct typography. |
| `headline` is a multi-word phrase without numbers | The phrase uses the smaller heading style and remains wrapped. |
| `label`, headline, or foot is long | Text wraps; the component does not clip it. |
| The tile is under 250 pixels wide | Padding and numeric figure typography step down through container-query classes. |

## Testing And Maintenance Notes

The most important behavioral assertions for tests or future changes are:

1. Loading state must preserve the same slot order as loaded state.
2. Missing `headline` must continue to imply loading unless the loading contract changes explicitly.
3. A missing meter must not collapse the meter slot, because neighboring tiles depend on aligned rows.
4. Numeric and non-numeric figure portions must retain their separate visual treatment.
5. Long text must wrap rather than be clipped, especially in the label and foot slots.
6. The meter's accessible label must remain available when a meter is present.
7. Container-query behavior must continue to support narrow tiles beside a larger story-fix card.

Because the component lives in OpenFrame Frontend Core, changes should be evaluated alongside the companion security-story meter, figure utilities, fact-card styling, and the parent security-story impact layout. The source implementation and its neighboring modules are maintained in the OpenFrame OSS Library rather than in this application repository.
