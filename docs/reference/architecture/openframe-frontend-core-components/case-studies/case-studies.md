# Case Studies

The Case Studies module is a focused presentation layer in the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. It composes customer quotes and a review-submission call to action for case-study pages, while leaving data loading, navigation, endpoint resolution, and form state to shared host and library services.

The module contains three source components:

- `EntityQuotesPanel` renders optional quotes attached to a single record.
- `QuoteCardsStrip` renders navigable customer quote cards in a horizontal strip.
- `ShareExperienceSection` invites customers to share their experience and submits the request through the reusable Contact Form.

The detailed component documentation is split into the following verified files:

- [Quote Panels And Strips](quote-panels-and-strips.md)
- [Share Experience Section](share-experience-section.md)

## Module Purpose

Case Studies supports two complementary user journeys:

1. **Evidence and discovery:** show a record's key quotes or provide quote cards that lead to related case studies.
2. **Participation:** explain how customers can share their experience and collect the contact details needed to arrange a case study or review.

The module is intentionally compositional. It accepts already shaped data, delegates layout to common UI primitives, and delegates submission to Contact Form. It does not own a case-study query, route construction, quote normalization, or direct network request.

## Architecture Overview

```mermaid
flowchart TD
    Host["Case Study Host"] --> QuotePanel["Entity Quotes Panel"]
    Host --> QuoteStrip["Quote Cards Strip"]
    Host --> Experience["Share Experience Section"]
    QuotePanel --> Rows["Stacked Rows Panel"]
    QuoteStrip --> StripEngine["Cards Strip"]
    StripEngine --> QuoteTile["Quote Card Tile"]
    QuoteTile --> Person["Person Cell"]
    QuoteTile --> HitLayer["Card Hit Layer"]
    Experience --> Benefits["Review Platform Benefits"]
    Experience --> Contact["Contact Form"]
    Contact --> Runtime["Ambient Endpoints Runtime"]
```

The Case Studies module sits above shared primitives and below the page or embed host. Its components follow a consistent boundary:

- The host supplies records, quote data, loading state, destination URLs, and optional form overrides.
- Case Studies chooses the presentation and applies case-study defaults.
- Shared primitives provide loading behavior, accessibility surfaces, card layout, icons, and submission behavior.

## Component Relationships

### Quote Presentation

`EntityQuotesPanel` and `QuoteCardsStrip` both present customer language but serve different contexts. The panel is record-oriented and displays a complete counted list. The strip is discovery-oriented and turns each quote into a case-study navigation surface.

`EntityQuotesPanel` consumes `EntityQuote` values from the video-processing type family. It reads a stable key, quote text, and optional speaker. `QuoteCardsStrip` consumes its own `QuoteCard` contract, which adds attribution, a logo or avatar URL, and a destination URL.

### Participation Call to Action

`ShareExperienceSection` is independent of quote rendering. It provides the case-study CTA, review-platform benefit cards, and a Contact Form configured with case-study defaults. Hosts can replace visible copy or override form properties without duplicating the section.

## Data And Loading Flow

```mermaid
flowchart LR
    Source["Host Data Source"] --> RecordQuote["Entity Quote Data"]
    Source --> CardQuote["Quote Card Data"]
    RecordQuote --> Panel["Entity Quotes Panel"]
    CardQuote --> Strip["Quote Cards Strip"]
    Loading["Loading Scope"] --> Panel
    Loading --> Strip
    Panel --> Optional["Optional Stacked Panel"]
    Strip --> Skeleton["Quote Card Skeletons"]
    Strip --> Navigation["Case Study Destination"]
```

Loading behavior is deliberately asymmetric:

- The entity panel returns nothing while the shared loading scope is active because the quote section is optional per record.
- The quote strip can render a predictable skeleton rail while its query is pending. It uses an explicit `loading` prop or an empty result within a loading scope.
- The experience section does not own loading state. Contact Form owns input, validation, submission, and success or error behavior.

## Public Contracts

### Entity Quotes Panel

`EntityQuotesPanel` accepts:

| Prop | Type | Purpose |
| --- | --- | --- |
| `quotes` | `readonly EntityQuote[] \| null \| undefined` | Quotes associated with the current record |
| `className` | `string` | Classes forwarded to the stacked panel |

The panel returns nothing for a missing or empty quote collection. For loaded data, it creates one row per quote and labels the panel with the shared entity-quote title and count.

### Quote Cards Strip

`QuoteCardsStrip` accepts a readonly list of `QuoteCard` values and optional loading controls:

| Field or prop | Type | Purpose |
| --- | --- | --- |
| `key` | `string` | Stable item identity |
| `text` | `string` | Quote displayed on the card |
| `attribution` | `string` | Customer name and role |
| `logoUrl` | `string \| null` | Customer logo or avatar source |
| `href` | `string` | Case-study destination |
| `loading` | `boolean` | Explicitly render the loading rail |
| `skeletonCount` | `number` | Number of loading cards; defaults to four |
| `fold` | `number` | Deprecated compatibility prop, ignored |
| `className` | `string` | Classes forwarded to the strip |

Stable keys and meaningful attribution are important because the strip uses keys for item identity and combines quote text and attribution in the card's accessible navigation label.

### Share Experience Section

`ShareExperienceSection` accepts configurable copy and partial Contact Form properties:

| Prop | Type | Purpose |
| --- | --- | --- |
| `title` | `React.ReactNode` | Replaces the default invitation heading |
| `subtitle` | `React.ReactNode` | Replaces the default review-incentive copy |
| `howItWorksTitle` | `React.ReactNode` | Replaces the workflow heading |
| `howItWorksBody` | `React.ReactNode` | Replaces the workflow explanation |
| `contactFormProps` | `Partial<ContactFormProps>` | Overrides case-study form defaults |
| `className` | `string` | Adds classes to the outer section |

The section merges its defaults first and `contactFormProps` second, so host values take precedence. The default form is prefilled for a case-study request, hides fields that are not needed for this CTA, uses an outline full-width button, and supplies case-study rescue and success copy.

## End-To-End Interaction

```mermaid
sequenceDiagram
    participant Visitor
    participant Host as Case Study Host
    participant Strip as Quote Cards Strip
    participant Destination as Case Study Page
    participant Section as Share Experience Section
    participant Form as Contact Form
    participant Runtime as Endpoints Runtime

    Visitor->>Host: Opens case-study experience
    Host->>Strip: Supplies quote cards
    Visitor->>Strip: Selects a quote card
    Strip->>Destination: Navigates through the card hit layer
    Host->>Section: Renders CTA with optional overrides
    Visitor->>Form: Enters contact details
    Form->>Runtime: Resolves ambient contact URL
    Runtime-->>Form: Returns submission endpoint
    Form-->>Visitor: Shows validation or success result
```

## Dependency And Ownership Boundaries

The component source is supplied by the OpenFrame OSS Library rather than implemented directly in this repository. The consumed artifact is pinned in the repository ecosystem metadata as `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

Verified source files:

- [`EntityQuotesPanel`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/entity-quotes-panel.tsx)
- [`QuoteCardsStrip`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/quote-cards-strip.tsx)
- [`ShareExperienceSection`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/share-experience-section.tsx)

The principal shared dependencies are:

| Dependency | Responsibility in Case Studies |
| --- | --- |
| `EntityQuote` and `ENTITY_QUOTES_TITLE` | Record quote contract and counted panel caption |
| `StackedRowsPanel` | Entity quote list framing |
| `useLoadingScope` | Shared loading lifecycle coordination |
| `CardsStrip` | Horizontal layout, looping, and render context |
| `Card`, `CardHitLayer`, and `PersonCell` | Quote card surface, navigation, attribution, and logo display |
| `LoadingRegion` | Accessible quote-card loading state |
| `ContactForm` | Contact fields, validation, submission, and result handling |
| `BenefitCardGrid` and `BenefitCard` | Review-platform destination presentation |
| `BRAND_NAME` and `RESCUE_FORMS` | Brand-aware copy and case-study form rescue configuration |

## Integration Guidance

Use the quote panel for a detail view where quotes are optional and should appear as a complete list. Use the quote strip when each quote should be a discovery link to a case study. Map source data at the host boundary rather than changing the shared components to handle multiple record shapes.

For loading states, pass `loading={true}` to the strip when the host explicitly knows its query is pending. Set `skeletonCount` when the expected result count is not four. Do not expect the entity panel to render a skeleton; its omission during the loading scope is intentional.

For embedded use of the experience section, override brand-specific copy when necessary and configure the host's ambient endpoint runtime so Contact Form can resolve its contact URL. Prefer `contactFormProps` over a fork when only submission behavior, prefill, callbacks, or redirects need to change.

## Maintenance Considerations

- Preserve stable quote keys to avoid remounts and inconsistent strip behavior.
- Keep loop clones decorative through the existing `CardsStrip` render context.
- Preserve the difference between optional entity-panel loading and skeleton-producing strip loading.
- Keep Contact Form overrides after the default props so host configuration wins.
- Route contact submission through Contact Form and the ambient endpoint seam rather than adding direct network calls.
- Update the linked sub-module documentation when public contracts or default behavior change.
