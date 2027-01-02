# Quote Panels And Strips

The Quote Panels And Strips module provides two case-study quote presentations from the `@flamingo-stack/openframe-frontend-core` artifact. `EntityQuotesPanel` renders a counted, stacked list of quotes associated with one record. `QuoteCardsStrip` renders customer quotes as horizontally arranged, interactive cards that navigate to their source case study.

The module is presentational. It does not fetch quotes, transform remote records, or manage navigation state. Hosts supply quote data and destination URLs, while shared loading, card, strip, and people-cell primitives provide layout and interaction behavior.

## Module Scope

| Component | Presentation | Input shape | Empty-state behavior |
| --- | --- | --- | --- |
| `EntityQuotesPanel` | Stacked rows under a `Key Quotes · N`-style title | `EntityQuote[]`, nullable | Renders nothing |
| `QuoteCardsStrip` | A scrolling row of customer quote cards | `QuoteCard[]` | Renders nothing after loading completes |

Both components use `useLoadingScope` to coordinate with the host page's loading lifecycle. Their loading behavior differs because the two components have different responsibilities:

- `EntityQuotesPanel` is optional per record, so it does not draw a placeholder when the loading scope is active.
- `QuoteCardsStrip` is a collection host and can draw a predictable number of card skeletons while data is being read.

## Architecture Overview

```mermaid
flowchart TD
    Host["Case Study Host"] --> Panel["EntityQuotesPanel"]
    Host --> Strip["QuoteCardsStrip"]
    Panel --> QuoteType["EntityQuote Type"]
    Panel --> LoadingScopeA["useLoadingScope"]
    Panel --> Rows["StackedRowsPanel"]
    Strip --> QuoteTypeB["QuoteCard Type"]
    Strip --> LoadingScopeB["useLoadingScope"]
    Strip --> Engine["CardsStrip"]
    Engine --> Tile["QuoteCardTile"]
    Tile --> Person["PersonCell"]
    Tile --> HitLayer["CardHitLayer"]
    Tile --> Card["Card"]
```

The two paths share the loading-scope convention but use different presentation primitives. The panel delegates row framing to `StackedRowsPanel`; the strip delegates horizontal layout, looping, and card activation context to `CardsStrip`.

## Component Responsibilities

### Entity Quotes Panel

`EntityQuotesPanel` is the record-level quote list. It accepts `quotes` as a readonly array or as `null` or `undefined`, plus an optional `className` passed to `StackedRowsPanel`.

For every quote, it creates one row with:

- `q.key` as the stable row identifier.
- A single `quote` column.
- A block quote containing the quote text wrapped in typographic quotation marks.
- An optional speaker line when `q.speaker` is present.

The panel title is composed from `ENTITY_QUOTES_TITLE` and the array length, producing a label such as `Key Quotes · 3`. The count is derived at render time, so it reflects the supplied array rather than an independently configured value.

The outer optional-loading wrapper is marked with `data-loading-optional`. This tells the surrounding loading comparison that the panel may legitimately be absent for a record. The wrapper also preserves the parent's spacing around the single panel.

### Quote Cards Strip

`QuoteCardsStrip` is a horizontally scrolling customer-quote presentation. It accepts an array of `QuoteCard` values and optional loading controls:

- `loading` explicitly requests the strip skeleton.
- `skeletonCount` controls the number of skeleton cards.
- `className` is forwarded to the strip engine.
- `fold` remains in the public type for compatibility but is deprecated and ignored.

When quotes are available, the component copies the readonly array into `CardsStrip` items, uses each quote's `key` for identity, and renders one `QuoteCardTile` per item. The strip disables its title and chevrons because this component supplies a quote-specific rail rather than a titled carousel.

Each loaded tile uses a panel-style `Card`, a large `PersonCell`, and a `CardHitLayer` covering the card. The quote text is displayed as the person's name, the supplied attribution is displayed as secondary text, and `logoUrl` supplies the customer logo or avatar. The hit layer navigates to `href` and uses the quote plus attribution as its accessible label.

## Data Contracts

### Entity Quote

The panel imports `EntityQuote` from the video-processing types. The component reads only these fields:

| Field | Usage |
| --- | --- |
| `key` | Stable row identity |
| `text` | Main quote content |
| `speaker` | Optional speaker line |

The panel does not assume that an absent quote list is equivalent to an empty array. Both `null` and `undefined` are explicitly treated as no content.

### Quote Card

`QuoteCard` is declared in the quote strip module:

| Field | Type | Usage |
| --- | --- | --- |
| `key` | `string` | Stable strip item and card identity |
| `text` | `string` | Quote shown in the person cell |
| `attribution` | `string` | Customer name and job title shown beneath the quote |
| `logoUrl` | `string \| null` | Customer logo or fallback avatar source |
| `href` | `string` | Case-study destination used by the hit layer |

A quote card is therefore self-contained for display and navigation. The component does not build the destination from an identifier and does not validate or rewrite the URL.

## Rendering And Loading Flow

```mermaid
flowchart TD
    Start["Render Component"] --> Scope["Read Loading Scope"]
    Scope --> PanelDecision{{"Entity Quotes Panel?"}}
    PanelDecision -->|"Yes"| PanelScope{{"Loading Scope Active?"}}
    PanelScope -->|"Yes"| PanelNone["Render Nothing"]
    PanelScope -->|"No"| PanelData{{"Quotes Missing Or Empty?"}}
    PanelData -->|"Yes"| PanelNone
    PanelData -->|"No"| PanelRows["Build Counted Stacked Rows"]
    Scope --> StripDecision{{"Quote Cards Strip?"}}
    StripDecision --> StripLoad{{"Explicit Loading Or Scoped Empty Data?"}}
    StripLoad -->|"Yes"| Skeleton["Render Quote Card Skeletons"]
    StripLoad -->|"No"| StripData{{"Quotes Empty?"}}
    StripData -->|"Yes"| StripNone["Render Nothing"]
    StripData -->|"No"| Cards["Render CardsStrip With Quote Tiles"]
```

### Panel Flow

1. `useLoadingScope()` is evaluated.
2. An active loading scope returns `null`; no panel skeleton is created.
3. A missing or empty `quotes` value also returns `null`.
4. Otherwise, each quote becomes a `StackedRowsPanel` row and the title includes the quote count.

### Strip Flow

1. `useLoadingScope()` is evaluated.
2. Explicit `loading` always takes precedence and renders the skeleton strip.
3. A scoped render with an empty quote array also renders the skeleton strip, using `skeletonCount` or the default count of four.
4. Once loading is complete, an empty array returns `null`.
5. A non-empty array is passed to `CardsStrip`, which renders loaded tiles and any loop clones supplied by the strip engine.

## Interaction Model

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Strip as QuoteCardsStrip
    participant Engine as CardsStrip
    participant Tile as QuoteCardTile
    participant Destination as Case Study Destination
    Host->>Strip: Supply quotes and loading state
    Strip->>Engine: Supply items, keys, and render function
    Engine->>Tile: Render quote with card context
    Tile->>Engine: Report pointer activation on non-touch devices
    Engine-->>Tile: Mark loop clone as decorative when applicable
    Tile->>Destination: Navigate through CardHitLayer on activation
```

`CardsStrip` supplies a render context containing the card key, clone status, touch status, and activation callbacks. `QuoteCardsStrip` uses that context in three ways:

- `ctx.cardKey` becomes the React key for the tile.
- `ctx.isClone` sets the tile's `decorative` property so loop clones can remain out of the accessibility tree while preserving their click behavior.
- Pointer enter and leave handlers call `ctx.onActivate` and `ctx.onDeactivate` only for non-touch contexts.

`QuoteCardTile` passes `aria-hidden` when it is decorative. It still renders the hit layer with the destination, allowing the strip's visual loop to retain its interaction without presenting duplicate content to assistive technology.

## Styling And Composition

### Panel Styling

The panel defines a compact vertical quote layout:

- The quote block uses a column flex layout with the system extra-extra-small gap.
- Quote text and speaker text both use the `text-h4` typography class.
- Quote text uses the primary ODS text color.
- Speaker text uses the secondary ODS text color.

The `className` supplied to `EntityQuotesPanel` is applied to `StackedRowsPanel`, allowing the host to control panel-level placement without changing row content.

### Card Styling

A loaded quote tile uses the `panel` card variant and adds padding from the system spacing token. Loaded cards add the ODS hover-border class. The tile has `relative` positioning so `CardHitLayer` can provide the whole-card navigation surface.

The strip adds `shrink-0` to each tile, preserving each quote card's natural width in the horizontal rail. The skeleton uses the same card composition and `PersonCell` loading form, so loading and loaded states retain the same broad geometry.

## Loading Skeleton Behavior

`QuoteCardsStripSkeleton` renders a `CardsStrip` with:

- No title.
- No chevrons.
- Auto-scroll disabled.
- A generated item for each requested skeleton card.
- A loading `QuoteCardTile` for every item.

The default skeleton count is four. Hosts that know their query limit can pass `skeletonCount` to align the loading rail with the expected result count. The deprecated `fold` prop has no effect and should not be used for new integrations.

`QuoteCardTileSkeleton` uses `LoadingRegion` with the label `Loading a customer story` and a loading `PersonCell`. This keeps the skeleton's semantics local to the card instead of requiring the strip host to duplicate loading markup.

## Dependency Relationships

The module is assembled from the following library pieces:

| Dependency | Role |
| --- | --- |
| `EntityQuote` and `ENTITY_QUOTES_TITLE` from video-processing types | Quote data contract and panel caption |
| `StackedRowsPanel` | Counted stacked-row presentation for record quotes |
| `useLoadingScope` | Shared loading-scope coordination |
| `CardsStrip` | Horizontal strip layout, looping, and render context |
| `Card` | Panel-style quote tile surface |
| `CardHitLayer` | Whole-card case-study navigation |
| `PersonCell` | Quote attribution, logo or avatar, and loading form |
| `LoadingRegion` | Accessible loading region for card skeletons |
| `cn` | Class-name composition for tile and skeleton classes |

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The two source files are:

- [`EntityQuotesPanel`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/entity-quotes-panel.tsx)
- [`QuoteCardsStrip`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/quote-cards-strip.tsx)

## Integration Guidance

### Choosing a Presentation

Use `EntityQuotesPanel` when quotes belong to the currently displayed record and should be read as a complete, counted list. Its nullable input and no-content behavior make it suitable for optional sections in a detail page.

Use `QuoteCardsStrip` when quotes should act as discovery links to multiple case studies. Every card must provide an `href`, and the host should provide a stable `key` for each quote.

### Supplying Loading State

For a strip whose data request is still pending, pass `loading={true}`. If the host already participates in the shared loading scope, pass the current data result and let the scoped-empty condition draw the skeleton. Set `skeletonCount` when the expected query size differs from four.

Do not expect `EntityQuotesPanel` to display a loading placeholder. Its design intentionally treats quotes as optional and omits the panel while the loading scope is active.

### Accessibility Considerations

- Keep `key` values stable and unique within the supplied collection.
- Provide meaningful `attribution` text because it is part of the card's accessible hit-layer label.
- Treat strip clones as implementation details; `QuoteCardsStrip` already marks them decorative through the strip context.
- Preserve the supplied quote text rather than replacing it with a visually shortened value, since the text is also used in the navigation label.

## Maintenance Notes

The panel and strip intentionally do not share a single quote interface. The panel consumes the record-oriented `EntityQuote` contract, including an optional speaker, while the strip consumes the navigation-oriented `QuoteCard` contract, including attribution, logo, and destination. If a host needs both views, it should map source data at the integration boundary rather than adding host-specific branching inside these components.

The loading rules are also intentionally asymmetric. Changing the panel to render skeletons would alter optional-layout behavior, while changing the strip to return nothing during scoped loading would remove the stable rail geometry expected by its host. Preserve these distinctions when modifying either component.
