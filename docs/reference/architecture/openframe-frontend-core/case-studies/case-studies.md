# Case Studies

The Case Studies module provides reusable React components for presenting customer evidence and inviting customers to share their experience. It is delivered by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The module is intentionally presentation-focused: it receives case-study records, quote data, and contact-form overrides from its host rather than owning a data-fetching layer.

The module has three primary responsibilities:

- Render optional quotes attached to an entity such as a case study, customer interview, or recorded call.
- Present customer quotes as a horizontally scrolling, case-study-linked card strip.
- Provide a configurable “Share Your Experience” call to action backed by the shared contact-form integration.

The implementation is defined in the upstream OpenFrame OSS Library. The source files are:

- [`entity-quotes-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/case-studies/entity-quotes-panel.tsx)
- [`quote-cards-strip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/case-studies/quote-cards-strip.tsx)
- [`share-experience-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/case-studies/share-experience-section.tsx)

## Architecture Overview

Case Studies is a UI composition layer. Its components consume typed content and delegate generic behavior to shared library primitives for cards, loading states, people cells, scrolling strips, benefits, headings, and contact submission.

```mermaid
flowchart TD
    Host["Case Studies Host"] --> Data["Case Study And Quote Data"]
    Host --> Runtime["Ambient Runtime And Contact Configuration"]
    Data --> Panel["Entity Quotes Panel"]
    Data --> Strip["Quote Cards Strip"]
    Runtime --> Share["Share Experience Section"]
    Panel --> Rows["Stacked Rows Panel"]
    Strip --> Cards["Cards Strip And Quote Card Tiles"]
    Share --> Contact["Contact Form"]
    Share --> Reviews["Review Platform Benefit Cards"]
    Contact --> Endpoint["Endpoints Runtime Contact URL"]
```

### Module Boundaries

The module does not define a route, query, API client, persistence model, or server-side action. Hosts are responsible for obtaining and mapping content into the component contracts. The shared library supplies the rendering primitives and runtime seams used after the host mounts the components.

The package is consumed at the pinned preview-package URL recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Component Responsibilities

### Entity Quotes Panel

`EntityQuotesPanel` renders a record’s optional `quotes` collection as a titled list. It is designed for detail views where each quote should be readable in full rather than compressed into a card.

Its public contract is `EntityQuotesPanelProps`:

- `quotes` accepts a read-only array of `EntityQuote` values, `null`, or `undefined`.
- `className` optionally customizes the outer panel styling.

For each quote, the component creates one `StackedRowsPanel` row. The row uses the quote key as its identifier and renders the quote text in a blockquote. When a speaker is present, the speaker appears beneath the text. The title is generated as `Key Quotes · N`, where `N` is the number of quotes.

The component deliberately renders no output in either of these cases:

- The surrounding loading scope is active.
- The quote collection is missing or empty.

When quotes are available, the panel is wrapped in a `data-loading-optional` block. This tells the host loading comparison that the panel is optional for records that do not contain quotes. That behavior prevents a quote panel from appearing as an unexplained loading placeholder.

### Quote Cards Strip

`QuoteCardsStrip` presents customer quotes as a horizontal card rail. It uses the shared `CardsStrip` engine and keeps each card’s natural width. A card opens the case study associated with its quote through the `href` supplied by the host.

The public content model is `QuoteCard`:

- `key` uniquely identifies the quote.
- `text` is the customer’s quoted statement.
- `attribution` contains the customer’s name and role, for example a name followed by a job title.
- `logoUrl` contains the customer logo, or an avatar fallback, and may be `null`.
- `href` identifies the case study destination.

`QuoteCardTile` is the single-card renderer. It combines:

- A panel-style card surface.
- A large `PersonCell` whose primary text is the quoted statement and whose secondary text is the attribution.
- A `CardHitLayer` covering the card, making the whole tile activate the case-study destination.
- A decorative mode for cloned cards in the scrolling loop. Clones preserve pointer interaction but are hidden from the accessibility tree.

The strip has three display states:

1. **Loading:** `loading`, or an active loading scope with no loaded quotes, displays a skeleton strip. The default skeleton count is four cards, and callers may provide `skeletonCount`.
2. **Empty:** an empty, loaded quote array renders nothing.
3. **Loaded:** each quote becomes a `QuoteCardTile` in the shared strip engine.

The strip disables the generic title, chevrons, and automatic scrolling. Pointer activation is enabled for non-touch contexts and omitted on touch devices. This lets the shared strip coordinate hover behavior without imposing hover semantics on touch users.

The `fold` property remains in the public type for compatibility but is deprecated and ignored. Skeleton sizing is controlled by `skeletonCount`; the strip does not fold the quote list.

### Share Experience Section

`ShareExperienceSection` is the conversion-oriented portion of the module. It presents explanatory copy, review-platform destinations, and a contact form for customers who want to participate in a case study.

Its public contract, `ShareExperienceSectionProps`, supports:

- `title`, `subtitle`, `howItWorksTitle`, and `howItWorksBody` as overridable React nodes.
- `contactFormProps` for forwarding host-specific contact-form configuration.
- `className` for outer layout customization.

The default content preserves the Case Studies hub experience. The default contact-form configuration:

- Prefills the reason and message with a case-study request.
- Hides company size, referral source, help category, and message fields.
- Uses an outline button spanning the available width.
- Provides a case-study-specific success toast.
- Enables the shared `RESCUE_FORMS.caseStudyPitch` form-rescue configuration.

Host-supplied `contactFormProps` are spread after the defaults, so explicit host values take precedence. This supports embedders that need a different prefill, success redirect, hidden field set, or submission callback without forking the section.

The section displays four review-platform benefit cards: G2, Capterra, Trustpilot, and GetApp. These cards are visual affordances for the review process; the component does not itself submit reviews to those services.

## Data And Rendering Flow

The following flow shows how content moves through the module. Quote content is supplied by the host, while contact submission uses the ambient endpoint runtime through the shared form.

```mermaid
sequenceDiagram
    participant Host as "Case Studies Host"
    participant Panel as "Entity Quotes Panel"
    participant Strip as "Quote Cards Strip"
    participant Share as "Share Experience Section"
    participant Form as "Contact Form"
    participant Runtime as "Endpoints Runtime"

    Host->>Panel: Pass optional entity quotes
    Panel->>Panel: Check loading scope and emptiness
    Panel-->>Host: Render stacked quote rows or nothing
    Host->>Strip: Pass quote cards and destinations
    Strip->>Strip: Select skeleton, empty, or loaded state
    Strip-->>Host: Render linked quote card rail
    Host->>Share: Pass copy and contact overrides
    Share->>Form: Merge defaults with contactFormProps
    Form->>Runtime: Submit through contactUrl
    Runtime-->>Form: Return submission result
    Form-->>Share: Show success or validation state
```

## Loading And Optional Content Behavior

Loading behavior is coordinated through the shared loading-scope primitives rather than through a module-level data store.

- `EntityQuotesPanel` returns `null` while the loading scope is active. Its host must know that a quote panel is expected if it wants a skeleton representation.
- `QuoteCardTile` owns its skeleton, so a strip can preserve card geometry during loading.
- `QuoteCardsStrip` renders a full skeleton rail when explicitly loading or when a loading scope has no quotes handed over to it.
- A loaded empty state renders no strip or panel, avoiding empty chrome for records without customer evidence.
- `ShareExperienceSection` has no loading branch because its copy and form shell are local component configuration; loading and submission feedback are handled by `ContactForm`.

This division keeps optional entity content from destabilizing host layouts while preserving a predictable loading shape for repeated quote cards.

## Accessibility And Interaction Model

The module uses shared primitives to preserve consistent interaction behavior:

- Quote text is rendered as a semantic blockquote in the entity panel.
- Card clones are marked `aria-hidden` while remaining clickable for the strip loop.
- `CardHitLayer` provides a single card-level navigation target and an accessible label combining the quote and attribution.
- Hover activation is disabled for touch input.
- Loading cards use `LoadingRegion` with the label `Loading a customer story`.
- The contact section uses heading hierarchy and a standard contact form rather than a bespoke submission control.

## Integration Guidance

### Supplying Entity Quotes

Use `EntityQuotesPanel` when the host has an entity detail view and wants to show all available quotes. Pass `null` or `undefined` when the record has no quote field, and pass an empty array when the field is known but contains no entries. Both cases intentionally produce no panel.

### Supplying Quote Cards

Map each featured quote to `QuoteCard` before passing it to `QuoteCardsStrip`. The `key` should be stable across renders, and `href` should be the already-resolved destination expected by the host navigation system. The component does not infer destinations from record IDs.

If the host knows how many quote cards it is fetching, pass that value as `skeletonCount` to make the loading rail match the expected result count. Do not rely on `fold`; it is retained only for compatibility.

### Embedding The Experience Form

Use `contactFormProps` to adapt the shared form to an embedding application. The section’s defaults are applied first, and host overrides are applied second. The component expects the ambient endpoint runtime to provide the contact submission URL; the section does not accept or construct a per-call-site endpoint.

## Dependency Map

```mermaid
flowchart LR
    Entity["Entity Quotes Panel"] --> QuoteType["EntityQuote Type"]
    Entity --> Stack["Stacked Rows Panel"]
    Strip["Quote Cards Strip"] --> StripEngine["Cards Strip"]
    Strip --> Person["Person Cell"]
    Strip --> Hit["Card Hit Layer"]
    Strip --> Loading["Loading Region"]
    Share["Share Experience Section"] --> Contact["Contact Form"]
    Share --> Rescue["Case Study Form Rescue"]
    Share --> Benefits["Benefit Card Grid"]
    Share --> Heading["Heading Utilities"]
    Contact --> Endpoint["Ambient Contact Endpoint"]
```

## Core Component Inventory

| Source area | Core components | Role |
| --- | --- | --- |
| `components/case-studies/entity-quotes-panel.tsx` | `EntityQuotesPanel`, `EntityQuotesPanelProps` | Optional full-width quote list for an entity detail view |
| `components/case-studies/quote-cards-strip.tsx` | `QuoteCard`, `QuoteCardTile`, `QuoteCardTileProps`, `QuoteCardsStrip`, `QuoteCardsStripProps` | Typed quote cards and a responsive scrolling rail |
| `components/case-studies/share-experience-section.tsx` | `ShareExperienceSection`, `ShareExperienceSectionProps` | Review invitation and case-study contact CTA |

## Operational Considerations

The Case Studies module is part of the published `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application. It has no separately recorded downstream consumers in the repository ecosystem snapshot. Changes to these public component contracts should therefore be reviewed as library API changes: preserve loading behavior, keep optional quote handling explicit, and maintain the contact-form override precedence.

The repository ecosystem also records a direct Cargo dependency on the NATS Rust Client for the broader application, but the Case Studies components shown here do not directly use NATS. Their runtime integration is limited to the shared frontend-core primitives and the ambient contact endpoint seam.
