# Security Story Impact

The Security Story Impact module renders the cost and risk context for a security story. It presents the story-specific fact at risk, optional study-based figures for money, time, and legal impact, and the operational disruption expected while applying a fix. The module is supplied by the OpenFrame Frontend Core library and is consumed at runtime by the `apps/web` application in this repository.

Source implementation: [Security Story Impact in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-impact.tsx)

## Purpose And Scope

`StoryImpact` is a client-side React component for the impact section of a security-story page. Its responsibilities are deliberately focused:

- Show the story's own “at risk” fact before contextual industry figures.
- Select and display the appropriate money figure, including revenue-band selection when the story does not provide a direct money figure.
- Display time and legal figures when they exist.
- Add the disruption cost of applying the fix when disruption data is available.
- Render an explanatory note and a disclaimer that separates study averages from a quote for the reader's company.
- Provide loading placeholders that preserve the final layout.

It does not fetch records, calculate study values, or render the complete security-story page. Those concerns belong to the host page, data layer, security-story types, copy utilities, and the neighboring security-story presentation components in OpenFrame Frontend Core.

## Architectural Position

The module sits inside the shared security-story component family in `@flamingo-stack/openframe-frontend-core`. The host supplies the story impact object and optional fix-disruption object. `StoryImpact` transforms those values into fact cards, figure tiles, revenue filter pills, and a disruption tile.

```mermaid
flowchart LR
    HostPage["Security Story Host Page"] --> StoryImpact["StoryImpact"]
    HostPage --> StoryData["SecurityStory impact data"]
    HostPage --> FixData["FixDisruption data"]
    StoryData --> StoryImpact
    FixData --> StoryImpact
    StoryImpact --> FactCard["SecurityStoryFactCard"]
    StoryImpact --> FigureTile["SecurityStoryFigureTile"]
    StoryImpact --> DisruptionTile["DisruptionTile"]
    FigureTile --> ImpactTile["SecurityStoryImpactTile"]
    DisruptionTile --> ImpactTile
    StoryImpact --> CopyUtils["Security-story and disruption copy utilities"]
    StoryImpact --> LoadingScope["Loading scope"]
```

The implementation is library-owned, while the frontend application supplies the page-level composition and runtime data. This separation lets the same impact presentation be embedded in different story hosts without duplicating the cost-grid rules.

## Public Components And Constants

### `StoryImpact`

`StoryImpact` accepts two props:

- `impact`: the `impact` member of a `SecurityStory` record.
- `disruption`: an optional `FixDisruption` value. It may be `null` or omitted when the story has no recorded fix-disruption assessment.

The component owns one piece of interactive state, `bandKey`, which identifies the revenue band selected by the reader. All other displayed values are derived from the supplied props and shared utilities.

### `IMPACT_GRID_CLASS`

`IMPACT_GRID_CLASS` is an exported responsive grid-class constant for the broader impact layout. It defines a one-column base layout, three columns at the medium content breakpoint, and a horizontally flowing, equal-width row at the large breakpoint. `StoryImpact` itself uses a story-specific grid configuration so that two, three, or four tiles occupy balanced rows beside the fix card.

### Internal `DisruptionTile`

`DisruptionTile` is private to the module. It adapts `FixDisruption` into the same `SecurityStoryImpactTile` shape used by the money, time, and legal tiles. Its wording is intentionally scoped to the fix: the displayed level describes disruption while applying the fix, not the severity or cost of the original attack.

## Component Composition

```mermaid
flowchart TD
    ImpactRoot["StoryImpact"] --> AtRisk["SecurityStoryFactCard"]
    ImpactRoot --> RevenuePicker["Revenue band FilterPill group"]
    ImpactRoot --> FigureGrid["Responsive story grid"]
    FigureGrid --> Money["Money SecurityStoryFigureTile"]
    FigureGrid --> Time["Time SecurityStoryFigureTile"]
    FigureGrid --> Law["Legal SecurityStoryFigureTile"]
    FigureGrid --> FixDisruption["DisruptionTile"]
    FixDisruption --> ImpactTile["SecurityStoryImpactTile"]
    Money --> ImpactTile
    Time --> ImpactTile
    Law --> ImpactTile
    ImpactRoot --> Note["Lead explanatory figure tile"]
    ImpactRoot --> Disclaimer["Secondary study disclaimer"]
```

The figure tiles share a common visual anatomy through `SecurityStoryFigureTile` and `SecurityStoryImpactTile`:

1. A caption identifies the category.
2. A formatted headline presents the figure.
3. A label explains what the figure counts.
4. A value meter may provide relative context.
5. A study link or disruption-section link provides supporting navigation.

The story-specific fact is rendered separately because it is evidence about this story, rather than an industry average.

## Rendering And Data Flow

```mermaid
sequenceDiagram
    participant Host as "Story host"
    participant Impact as "StoryImpact"
    participant Money as "securityStoryMoneyFigure"
    participant Tiles as "Figure and disruption tiles"
    participant Reader as "Reader"
    Host->>Impact: "Provide impact and optional disruption"
    Impact->>Impact: "Read loading scope"
    alt "Loading scope is active"
        Impact-->>Reader: "Render fact and tile skeletons"
    else "Loaded"
        Impact->>Money: "Resolve direct or revenue-band money figure"
        Money-->>Impact: "Return money figure or null"
        Impact->>Tiles: "Build available money, time, legal, and disruption tiles"
        Tiles-->>Reader: "Render responsive impact grid"
        Reader->>Impact: "Select a revenue band"
        Impact->>Money: "Resolve the selected band"
        Money-->>Reader: "Render the updated money tile"
    end
```

### Loaded Rendering Path

1. The component reads `useLoadingScope()`.
2. It resolves the money figure with `securityStoryMoneyFigure(impact, bandKey)`.
3. The resolver prefers `impact.money`, then the selected revenue-band figure, then the first revenue-band figure.
4. Money, time, and legal entries are collected and filtered so absent figures do not create empty tiles.
5. The optional disruption tile is appended after the cost figures.
6. The story-specific `impact.data.value` is rendered before the grid when present.
7. An optional note is rendered as a lead-sized figure tile below the grid.
8. The disclaimer appears when at least one figure or note is shown.

### Loading Path

When the loading scope is active, the component does not attempt to read or format final values. It renders:

- A one-line `SecurityStoryFactCard` skeleton.
- Two figure-tile skeletons for the money and time positions.
- A disruption-tile skeleton.
- A text-line skeleton for the lower explanatory area.

The loading layout intentionally represents the normal three-tile structure even before the data determines whether a legal tile or a disruption tile will be present. `SecurityStoryImpactTile` also treats a missing headline as loading, which keeps the tile behavior consistent when a parent passes an incomplete value during an intermediate render.

## Money Figure Selection

Money figures have two supported sources:

- `impact.money`, which is the story's direct money figure.
- `impact.revenueBands`, which contains figures selected by company-revenue band.

The selection algorithm is:

```text
Direct story money figure
    -> selected revenue-band figure
    -> first revenue-band figure
    -> no money tile
```

The revenue picker is shown only when both conditions are true:

- The story has no direct `impact.money` figure.
- More than one revenue band is available.

The first revenue band is selected by default. Clicking a `FilterPill` updates local `bandKey` state, and the next render resolves the corresponding money figure. A direct story money figure suppresses the picker because there is no reader-dependent value to choose.

This behavior keeps the distinction between a concrete story fact and a context-dependent estimate explicit in the interface.

## Impact Categories And Tile Rules

| Category | Source | Render condition | Presentation |
| --- | --- | --- | --- |
| At-risk fact | `impact.data.value` | `impact.data` exists | `SecurityStoryFactCard` above the grid |
| Money | `securityStoryMoneyFigure` | A direct or revenue-band figure resolves | `SecurityStoryFigureTile` |
| Time | `impact.time` | `impact.time` exists | `SecurityStoryFigureTile` |
| Legal | `impact.law` | `impact.law` exists | `SecurityStoryFigureTile` |
| Fix disruption | `disruption` prop | A non-null disruption object is supplied | Private `DisruptionTile` |
| Explanatory note | `impact.note` | `impact.note` exists | Lead-sized `SecurityStoryFigureTile` |
| Study disclaimer | Derived | At least one figure or note exists | Secondary paragraph |

The three standard category captions are taken from `SECURITY_STORY_IMPACT_LABELS`: money, time, and law. The implementation filters unavailable figures before calculating the responsive column count, so the grid adapts to the actual data rather than leaving blank cards.

## Fix Disruption Presentation

The disruption tile translates the fix assessment into a cost-of-fixing card:

- Caption: `Cost of fixing it`.
- Headline: the human-readable disruption level, such as Low, Medium, or High.
- Label: disruption while the reader applies the fix.
- Meter: one cell per supported disruption level, with cells filled through the current level.
- Meter caption: the restart label from the fix-disruption copy table.
- Footer: a link to the full disruption section on the surrounding security-story page.

The meter derives its fill count from the index of the selected level in `DISRUPTION_LEVELS`. The tile is deliberately not derived from the story's impact figures: it describes implementation disruption and must not be read as the attack's impact.

`FixDisruption` contains additional operational details such as downtime, possible post-fix breakage, undo behavior, best time, and evidence references. `StoryImpact` uses only the level and restart fields because the detailed values are presented elsewhere in the story page.

## Responsive Layout

The module uses two layout strategies:

- `IMPACT_GRID_CLASS` is the exported general-purpose grid for impact-oriented layouts. At larger widths it flows tiles as one equal-width row.
- `STORY_GRID_CLASS` and `STORY_COLUMNS_CLASS` are private layout rules for this component. The story grid uses one column by default, two columns for two or four tiles at the medium breakpoint, and three columns for three tiles.

This produces balanced arrangements for the common combinations:

- One tile: one full-width tile.
- Two tiles: two equal columns on medium content widths.
- Three tiles: three columns on medium content widths.
- Four tiles: two rows of two on medium content widths.

At smaller widths every tile becomes a full-width row, which preserves readability for long labels and study links.

## Loading, Accessibility, And Navigation

### Loading Consistency

The component uses the shared loading scope rather than maintaining a separate request state. This allows a parent page to coordinate skeleton rendering across the complete security-story view. Child components receive explicit loading flags where needed, so the visual skeleton remains stable even when an individual figure is absent.

### Accessibility Semantics

The revenue selector is exposed as a group with the accessible label `Your company's revenue`. Each option is a `FilterPill` with selected state managed by the component. Supporting copy uses secondary typography, while the fact card and figure tiles preserve their semantic labels through the shared presentation components.

### Internal Navigation

The disruption tile links to the section identified by `SECURITY_STORY_DISRUPTION_SECTION_ID`. Its link text comes from `SECURITY_STORY_DISRUPTION_TITLE`, allowing the page's disruption terminology to remain centralized in shared copy utilities. Study links are delegated to `SecurityStoryFigureTile` and its study-link child rather than being assembled in `StoryImpact`.

## Error And Empty-State Behavior

The component is intentionally tolerant of partial impact data:

- Missing `impact.data` omits the at-risk fact card.
- Missing money, time, and law figures removes the corresponding tile.
- A missing or null disruption omits the disruption tile.
- Missing note removes the lead explanatory tile.
- No figures and no note suppress the disclaimer.
- A revenue-band picker appears only when multiple bands can produce a meaningful choice.

There is no local error state or fallback calculation. Invalid or incomplete records remain the responsibility of the supplying data layer and story host.

## Dependencies

### Direct Dependencies

- React `useState` for revenue-band selection.
- The repository's Next-link shim for internal disruption-section navigation.
- `SecurityStory` and `FixDisruption` types from OpenFrame Frontend Core.
- `cn` for conditional class composition.
- Fix-disruption copy and level definitions.
- Security-story copy, labels, section identifiers, and money-figure resolution.
- Shared loading primitives: `TextLineSkeleton` and `useLoadingScope`.
- Shared typography primitives: `P` and `Span`.
- `FilterPill` for revenue-band selection.
- `SecurityStoryFactCard`, `SecurityStoryFigureTile`, and `SecurityStoryImpactTile` for presentation.

### Dependency Responsibilities

```mermaid
flowchart TD
    StoryImpact["StoryImpact"] --> Types["Security story and fix-disruption types"]
    StoryImpact --> Copy["Centralized copy and figure resolver"]
    StoryImpact --> Loading["Loading primitives"]
    StoryImpact --> Controls["Filter pill control"]
    StoryImpact --> Cards["Security-story cards and tiles"]
    Cards --> Meter["SecurityStoryMeter"]
    Cards --> StudyLink["SecurityStoryStudyLink"]
    StoryImpact --> LinkShim["Next-link shim"]
```

The component contains the orchestration policy, while shared child components own typography, card styling, value formatting, meters, skeleton details, and study-link rendering. Changes to those shared primitives can affect the final appearance without changing the impact-selection logic.

## Integration Contract

A host integrating `StoryImpact` should:

1. Load or construct a `SecurityStory` impact object using the library's security-story types.
2. Pass `story.impact` to the `impact` prop.
3. Pass `story.fixDisruption` to `disruption` when the story has a fix-disruption assessment.
4. Place the component within a page that contains the disruption section identified by the shared disruption-section copy.
5. Provide the surrounding loading scope while the story record is being fetched.
6. Keep study and story-specific data distinct so the disclaimer remains accurate.

The host should not pre-format money values or duplicate revenue-band selection. Those rules belong to `securityStoryMoneyFigure` and the figure-tile components.

## Maintenance Considerations

When changing this module, preserve these invariants:

- The story-specific at-risk fact remains visually and conceptually separate from study averages.
- A direct money figure takes precedence over revenue-band figures.
- A revenue picker is not shown when the story already supplies a direct money figure.
- Disruption wording refers to applying the fix, not to the original attack.
- The grid count is based on the figures that actually render.
- The disclaimer continues to state that study values are not a company-specific quote.
- Loading output remains structurally compatible with the loaded layout.
- Internal disruption navigation continues to use centralized section identifiers and labels.

The authoritative implementation and neighboring shared components remain in the OpenFrame OSS Library source linked above. This repository consumes the published frontend-core artifact rather than reimplementing the component locally.
