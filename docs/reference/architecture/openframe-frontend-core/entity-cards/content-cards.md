# Content Cards

The Content Cards module provides reusable presentation components for editorial and customer-facing entities rendered inside chat, content rails, catalogs, menus, and archive pages. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend, pinned in this application to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The module contains seven entity-specific cards:

- `BlogCard` for blog posts.
- `CaseStudyCard` for customer stories and customer-result presentations.
- `CustomerInterviewCard` for video-based customer interviews.
- `DesignDocCard` for internal design documents and readiness status.
- `InvestorUpdateCard` for investor reporting periods.
- `OnboardingGuideCard` for structured, step-based learning content.
- `ProgramCard` for podcasts, webinars, and events.

Each card keeps content rendering separate from navigation. The host resolves a detail URL and passes it as `href`; the card applies consistent link semantics and renders the entity. This makes the same component usable by chat dispatch, site pages, embedded surfaces, and related-content rails.

## Module Location And Ownership

The source files are owned by the OpenFrame OSS Library rather than this frontend repository. OpenFrame OSS Frontend runs the library's components through its web application.

| Component | Source |
| --- | --- |
| `BlogCard` | [blog-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/blog-card.tsx) |
| `CaseStudyCard` | [case-study-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/case-study-card.tsx) |
| `CustomerInterviewCard` | [customer-interview-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/customer-interview-card.tsx) |
| `DesignDocCard` | [design-doc-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/design-doc-card.tsx) |
| `InvestorUpdateCard` | [investor-update-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/investor-update-card.tsx) |
| `OnboardingGuideCard` | [onboarding-guide-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/onboarding-guide-card.tsx) |
| `ProgramCard` | [program-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/program-card.tsx) |

## Architecture Overview

Content Cards are leaf presentation components within the broader entity-card system. Shared card foundations provide frame styling, compact layouts, portrait layouts, placeholders, navigation attributes, loading scopes, and skeleton primitives. The content-specific cards supply entity fields and density-specific composition.

```mermaid
flowchart TD
    Host["Chat or page host"] --> Resolve["Resolve detail URL and navigation"]
    Resolve --> Card["Content Cards"]
    Card --> Blog["BlogCard"]
    Card --> Study["CaseStudyCard"]
    Card --> Interview["CustomerInterviewCard"]
    Card --> Design["DesignDocCard"]
    Card --> Investor["InvestorUpdateCard"]
    Card --> Guide["OnboardingGuideCard"]
    Card --> Program["ProgramCard"]
    Card --> Foundations["Shared card foundations"]
    Foundations --> Frame["Content card frame"]
    Foundations --> Compact["Compact card primitives"]
    Foundations --> Portrait["Entity portrait card"]
    Foundations --> Navigation["Entity card link resolution"]
    Foundations --> Loading["Loading scope and skeletons"]
    Card --> Models["Typed entity models"]
```

The module does not fetch records, construct API requests, or decide where a record belongs. Those responsibilities remain with the host and dispatch layers. A loaded card receives a record and a resolved `href`; a loading card can render from the loading scope or an explicit `loading` prop without requiring a complete record.

## Shared Rendering Contract

### Navigation Is Supplied By The Caller

The cards are deliberately presentation-oriented. Most loaded variants require `href`, and the host can provide `targetPlatform`, `target`, and `rel`. `useEntityCardLink` normalizes those values so cross-platform destinations can open in a new tab with the appropriate relationship attributes while ordinary internal destinations remain same-tab links.

`DesignDocCard` accepts an optional link and safely renders a non-link card when no usable destination exists. `OnboardingGuideCard` and the other content cards also support runtime-derived navigation through the shared link helper, while explicit props take precedence where documented.

### Loading Is A First-Class State

Cards use `useLoadingScope` as a single loading switch. Most cards also accept `loading: true`, allowing a host to render a skeleton before the record is available. Skeletons intentionally reuse the loaded card's layout constants: cover aspect ratios, title line counts, metadata zones, footer heights, and avatar boxes remain stable between loading and loaded states.

This prevents layout shift in chat streams and content rails. Static labels that communicate structure, such as `Read`, a content-type badge, or a configured action label, may remain visible in a skeleton; record-dependent values become text, media, or avatar skeletons.

### Media Uses A Fallback Chain

Image-bearing cards generally follow this order:

1. Use the entity's own cover, featured image, thumbnail, or artwork.
2. Use a caller-supplied or runtime-derived OG placeholder.
3. Render the card's background or a type-specific glyph when no image is available.

Image errors are handled by shared fallback or hide-on-error behavior. The card therefore remains usable when a remote image is missing or cannot be loaded. Program artwork is treated differently from editorial covers: it can be contained on its edge color so podcast, webinar, or event artwork is not unintentionally cropped.

### Density Is A Presentation Choice

The common densities are:

| Density | Primary surface | Characteristics |
| --- | --- | --- |
| `default` | Page grids, archives, detail rails | Full title, description or summary, media, and entity metadata. |
| `sm` | Chat-inline results | Compact horizontal row with a thumbnail, title, metadata, and summary. |
| `portrait` | Mixed rails and strips | Shared portrait anatomy and optional content-type badge. |

Some cards add specialized densities. `CaseStudyCard` adds `menu` and `result`; `OnboardingGuideCard` adds `catalog`; `ProgramCard` adds `feature` and `row`. These variants preserve the same navigation and loading principles while tailoring the information hierarchy to their surface.

## Component Details

### Blog Card

`BlogCard` renders a `BlogPostSummary` in three densities:

- `default` is a vertical editorial card with an OG-aspect cover, two-line title, two-line summary, author/date byline, and localized view count.
- `sm` is a compact horizontal card with publication date, first category, optional `Video` badge, and summary.
- `portrait` delegates to the shared portrait shell and shows the blog post type badge, title, author, avatar, and date.

The default card uses the post's featured image, then the resolved placeholder. The cover, title, summary, author row, and view-count row have fixed structural boxes shared with `BlogCardSkeleton`. The card formats dates with the common timezone-aware formatter and falls back to `Anonymous` when author data is absent.

### Case Study Card

`CaseStudyCard` supports the widest set of story presentations:

- `default` shows the cover, story title, and a person row containing the customer contact and optional MSP identity.
- `sm` shows a compact cover, title, customer/MSP metadata, and summary.
- `portrait` uses the common mixed-rail anatomy and labels the entity `Case Study` when requested.
- `menu` renders a site-menu card with a cover or highlight-video preview, MSP identity, storyteller, and a `Watch the story` or `Read the story` action.
- `result` renders the first complete customer metric, the storyteller, story title, and `Read` affordance. It returns no card when the story has no metric with both a value and label.

The menu preview prefers an explicit highlight video and otherwise chooses the newest featured video bite. It never substitutes the full story video for the hover preview. The result variant is the only variant that displays a metric, keeping the normal story cards structurally consistent.

### Customer Interview Card

`CustomerInterviewCard` supports `default`, `sm`, and `portrait` densities. It represents a customer interview as a media-first card:

- The default cover displays a play treatment when a main video exists.
- The compact cover uses a smaller video glyph and includes the participant and MSP in its subtitle.
- The portrait card uses the shared type-badge and person-footer conventions.

The default layout includes title, optional video summary, participant avatar or initial fallback, job title, and an optional MSP icon overlay. When no cover exists, the default card presents a video glyph rather than an empty image region.

### Design Doc Card

`DesignDocCard` is optimized for operational and administrative review rather than media discovery. It shows:

- The document title, with `Untitled design doc` as a fallback.
- A metadata line containing the DRI and short updated date.
- A status badge derived by `designDocStatusDisplay`.
- A three-line summary.
- Completion text, including blockers where applicable.
- An avatar stack for the DRI followed by feature leads.

The status badge is displayed beside the heading at medium widths and below the heading on smaller screens. `designDocPeople` creates display-only avatar-stack entries, while `designDocMetaLine` keeps DRI/date wording consistent. Unlike the other entity cards, the link is optional and loading is controlled by the loading scope rather than an explicit union branch.

### Investor Update Card

`InvestorUpdateCard` supports `default`, `sm`, and `portrait` densities. It uses the reporting period as the primary metadata rather than inventing an author:

- `default` wraps `AdminContentCard` with title, strategic-update or content preview, update-number badge, and calendar period.
- `sm` shows the cover, title, optional update number, period, and a shortened content preview. A calendar glyph fills the media slot when no image is available.
- `portrait` uses the period as the footer identity and does not fabricate an avatar or person initial.

`formatInvestorUpdatePeriod` is the single source for period text across all variants. The default skeleton delegates to `AdminContentCard`'s skeleton, while compact and portrait variants use their corresponding shared skeletons.

### Onboarding Guide Card

`OnboardingGuideCard` supports `catalog`, `default`, `sm`, and `portrait`:

- `catalog` is a rich public-catalog card with a large cover, title, cleaned summary, author metadata, section, step order, publication date, optional video play mark, and duration.
- `default` is a horizontal numbered card for a `More in` rail, showing step number, title, section, and summary.
- `sm` is a compact chat card with cover, step/section/author metadata, summary, and an external-link affordance.
- `portrait` maps guide media and section metadata into the shared rail anatomy.

The card strips Markdown syntax from `video_summary` or `content` before presenting previews. This avoids exposing headings, emphasis markers, links, code fences, and list markers in a constrained card. Cover selection prefers featured image, main-video thumbnail, and OG image before the generated placeholder. Video duration is formatted from milliseconds into a short minutes-and-seconds label.

### Program Card

`ProgramCard` is generic over a configured program type and supports podcasts, webinars, and events. Its densities are:

- `default`: a large horizontal detail card with square artwork, title, date, type-specific metadata, description, optional tags, hosts, gallery, and configured action.
- `sm`: compact chat card with artwork, shared date/type metadata, description, and external-link affordance.
- `portrait`: shared mixed-rail card with program type badge, artwork, title, and author/host or date-duration footer.
- `feature`: editorial lead card with wide cover, eyebrow, title, date, description, and profile.
- `row`: editorial companion row with square thumbnail, title, date/type/person metadata, and description.

`ProgramCard` centralizes metadata through `programMetaLine` and configured renderers. This keeps podcast duration, webinar metadata, event location, audience, date ranges, and timezone behavior aligned across default and compact surfaces. Published podcasts are playable; scheduled podcasts are not. Podcast or video hover-play indicators are rendered only when the configured item is playable.

The default variant can render a media gallery. Gallery clicks are captured before the surrounding card link so opening an image modal does not also navigate to the program detail page. Hosts may be supplied as an array or serialized JSON; malformed host data is handled by returning an empty host list after logging a warning.

## Data Flow

The normal loaded path begins with a host receiving or fetching an entity. The host resolves navigation and any runtime placeholder URL, then selects the entity card. The card derives display-only values, selects a density, and emits a link or a non-link representation.

```mermaid
flowchart LR
    Record["Typed entity record"] --> Host["Host or chat dispatcher"]
    Host --> URL["Resolved detail URL"]
    Host --> Placeholder["Optional placeholder URL"]
    Record --> Card["Selected content card"]
    URL --> Card
    Placeholder --> Card
    Card --> Link["Navigation attributes"]
    Card --> Media["Cover, thumbnail, or artwork"]
    Card --> Meta["Title, summary, date, status, or people"]
    Card --> Surface["Chat, rail, catalog, menu, or archive"]
```

The loading path does not require a complete record. A loading scope or explicit loading flag selects the matching skeleton, preserving the eventual loaded dimensions.

```mermaid
sequenceDiagram
    participant Host as Host
    participant Card as Content Card
    participant Scope as Loading Scope
    participant Surface as Surface
    Host->>Card: Render record, href, and density
    Card->>Scope: Read loading state
    alt Record is loading
        Scope-->>Card: Loading
        Card-->>Surface: Density-specific skeleton
    else Record is loaded
        Scope-->>Card: Ready
        Card->>Card: Resolve link and media fallback
        Card-->>Surface: Loaded entity card
    end
```

## Component Interaction

The following interaction shows the shared responsibilities without implying that every card uses every helper. `ProgramCard` adds media and metadata services, while `DesignDocCard` adds readiness and avatar-stack presentation.

```mermaid
flowchart TD
    Card["Entity card"] --> Scope["useLoadingScope"]
    Card --> Link["useEntityCardLink"]
    Card --> Placeholder["useEntityCardPlaceholder"]
    Card --> Skeleton["Content-specific skeleton"]
    Card --> Frame["ContentCardFrame or shared frame"]
    Card --> Compact["Compact card classes"]
    Card --> Portrait["EntityPortraitCard"]
    Card --> Entity["Entity type model"]
    Entity --> Formatting["Dates, status, metadata, and previews"]
    Formatting --> Card
    Media["Image or video source"] --> Fallback["Fallback or hide-on-error behavior"]
    Fallback --> Card
```

## Process Flows

### Selecting A Variant

```mermaid
flowchart TD
    Start["Receive entity and surface"] --> Density{"Surface density?"}
    Density -->|"Chat inline"| Small["Render sm"]
    Density -->|"Mixed rail or strip"| Portrait["Render portrait"]
    Density -->|"Catalog or archive"| Default["Render default"]
    Density -->|"Special editorial surface"| Specialized["Render feature, row, menu, result, or catalog"]
    Small --> Link["Apply resolved link"]
    Portrait --> Link
    Default --> Link
    Specialized --> Link
```

### Resolving Media

```mermaid
flowchart TD
    Start["Card needs media"] --> Own{"Entity media exists?"}
    Own -->|"Yes"| Render["Render entity media"]
    Own -->|"No"| Placeholder{"Placeholder available?"}
    Placeholder -->|"Yes"| RenderPlaceholder["Render placeholder"]
    Placeholder -->|"No"| Fallback["Render background or type glyph"]
    Render --> Error{"Media load error?"}
    Error -->|"Yes"| Hide["Hide or advance fallback"]
    Error -->|"No"| Complete["Keep media visible"]
    RenderPlaceholder --> Complete
    Fallback --> Complete
    Hide --> Complete
```

## Accessibility And Interaction Behavior

- Cards use semantic headings, paragraphs, article or link containers, and descriptive image alternatives based on the entity title.
- View counts in `BlogCard` expose a localized accessible label rather than relying on the icon alone.
- Loading shells are marked as hidden or inert where appropriate so skeleton decoration does not become content for assistive technology.
- Video and play treatments are visual cues; navigation remains owned by the card link.
- Program galleries intercept interaction before the enclosing link so image inspection does not trigger detail navigation.
- Compact and portrait layouts constrain titles and summaries with line clamps and stable rows, preventing long content from breaking a rail.
- External or cross-platform navigation can supply `_blank` and `noopener` behavior through the shared link contract.

## Maintenance Guidelines

When adding or changing a card:

1. Keep the component presentation-only. Resolve records, URLs, permissions, and routing in the host or dispatch layer.
2. Add or update every supported density and its skeleton together. Shared layout constants should be read by both loaded and loading branches.
3. Preserve the `href`, `target`, `rel`, and `targetPlatform` contract so chat and embedded surfaces can make navigation decisions consistently.
4. Reuse the common placeholder, compact-card, portrait-card, and loading primitives instead of introducing a one-off card anatomy.
5. Keep type-specific metadata in a shared formatter when the same value is displayed in more than one density. `ProgramCard` demonstrates this with `programMetaLine`.
6. Do not fabricate entity identity. For example, investor updates use their reporting period instead of a synthetic author, and customer cards use explicit fallback labels when people are missing.
7. Keep media fallback behavior resilient to absent or failed remote images.
8. For new source files, update the pinned `@flamingo-stack/openframe-frontend-core` artifact only through the repository's dependency workflow; these components are published by the OpenFrame OSS Library.

## Summary

Content Cards form a consistent rendering layer for heterogeneous OpenFrame content. Their common contract makes navigation, loading, media fallback, responsive density, and accessibility predictable, while each entity-specific card preserves the fields and interactions that make that entity meaningful. The result is a single family of components that can render the same content in chat, rails, catalogs, menus, editorial sections, and administrative surfaces without duplicating routing or loading behavior.
