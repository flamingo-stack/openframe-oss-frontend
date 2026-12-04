# Faq

The Faq module provides a reusable FAQ presentation surface for OpenFrame applications. It is delivered by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository at version `0.0.977` and runs in the web application layer.

The module combines four responsibilities:

- Rendering FAQ records as grouped, accessible accordions.
- Providing a standalone FAQ document page or an embeddable section.
- Optionally offering context-aware assistant prompts beside the questions.
- Producing safe Schema.org `FAQPage` JSON-LD for search engines.

The module is implemented in the OpenFrame OSS Library. The source files are available in the [Faq Ask Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq/faq-ask-card.tsx), [Faq Document Page source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq/faq-document-page.tsx), [Faq Section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq/faq-section.tsx), and [Faq JSON-LD source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq/json-ld.ts).

## Architecture Overview

The module uses a host-provided runtime for endpoints, page topics, assistant availability, navigation, and loading state. FAQ data may be supplied during server rendering or fetched by the client from the host's FAQ endpoint.

```mermaid
flowchart TD
    Host["OpenFrame host application"] --> Page["FaqDocumentPage"]
    Host --> Section["FaqSection"]
    Page --> Section
    Section --> Fetch["Initial data or self-fetch"]
    Fetch --> Group["Group by FAQ section"]
    Group --> Nav["Category navigation"]
    Group --> Accordion["FaqAccordion"]
    Section --> Ask["FaqAskCard"]
    Ask --> Assistant["Assistant ask prompts"]
    Section --> Schema["FAQPage JSON-LD"]
    Section --> Runtime["Endpoint, topic, and loading runtimes"]
```

### Runtime Boundaries

The library owns rendering and interaction behavior, while the consuming application owns the surrounding platform contract:

- The host implements `GET /api/faqs`, unless it supplies an alternate endpoint through the endpoints runtime or `apiBaseUrl`.
- The host resolves platform-scoped FAQ data for the standalone page when using `initialFaqs`.
- The host provides the current page topic through the page-topics runtime.
- The host provides assistant metadata and an opener through the assistant runtime.
- The host decides whether the section is wrapped in a page shell or placed inside an existing application layout.

## Main Components

### FaqSection

`FaqSection` is the module's central rendering component. It accepts FAQ records, fetches them when necessary, groups them, and renders the final section or its loading state.

Important inputs include:

| Input | Purpose |
| --- | --- |
| `initialFaqs` | Supplies SSR-resolved data and skips the first client fetch. |
| `entityType` and `entityId` | Requests FAQs attached to a specific entity. Both values are required for entity scoping. |
| `heading` | Controls the section heading. `undefined` uses the default heading, while `null` lets the surrounding page own the heading. |
| `apiBaseUrl` | Adds a reverse-proxy or third-party embed base to `/api/faqs`. |
| `minResults` | Adds the requested FAQ count to the suggestion request. |
| `ask` | Enables, disables, or configures the assistant card. |
| `aside` | Replaces the assistant card with host-provided content. |
| `skeletonShape` and `skeletonNav` | Describe the loading layout before FAQ data is available. |
| `emitJsonLd` and `jsonLd` | Enable and customize structured FAQ metadata. |
| `showTopic` | Displays the page topic stamp and always exposes the topic through `data-faq-topic`. |

The component deliberately degrades silently. A fetch error or an empty FAQ response returns no FAQ markup instead of leaving an empty shell or showing an error banner in the host page.

### FaqDocumentPage

`FaqDocumentPage` is the complete FAQ page composition. It supplies `PageShell` and `PageLayout`, places the page title in the canonical page heading, and renders `FaqSection` with `heading={null}` so category headings sit directly below the page heading.

Its page-level options include:

- `title` and `subtitle` for the page hero.
- `backButton` for an optional back action. The default points to `/` and the value `false` hides it.
- `shell` for choosing between a complete page shell and content-only rendering inside an existing application layout.
- `initialFaqs` for SSR hydration.
- `emitJsonLd` and `jsonLd` for SEO metadata.
- All endpoint, entity, assistant, and skeleton options forwarded to `FaqSection`.

Use `shell={false}` when the host already owns the application `main` region. This avoids nested page containers while retaining the Faq page layout and spacing.

### FaqAskCard

`FaqAskCard` adapts the shared assistant prompt surface to an FAQ-specific aside. It is shown only when the assistant runtime has both a usable chat opener and an assistant name, and when the page has a topic.

The card uses a `600px` root margin and selects its questions once the card approaches the viewport. This makes prompt selection lazy: visitors who never reach the FAQ do not cause a prompt request. The card remains dimensionally stable while its prompts load.

`FaqAskOptions` supports:

- `exclude` to omit question identifiers already offered by other ask surfaces.
- `count` to control the number of prompts.
- `title` and `description` for assistant-specific wording.
- `onOpen` to provide the opener for the chat associated with this FAQ surface.

An explicit `aside` takes precedence over `ask`. Passing `ask={false}` disables the assistant card without affecting FAQ rendering.

### FaqAccordion

`FaqSection` converts each FAQ record into an item containing its identifier, question, and answer, then passes the items to `FaqAccordion`. Each named category gets its own accordion. Uncategorised records are rendered in a final group without a category heading.

The module does not add redundant per-question category badges. The category heading itself is the semantic grouping boundary.

### Faq Schema Builder

The JSON-LD helpers are pure TypeScript utilities with no React or client-only dependencies:

- `baseFaqSchema` creates the base `FAQPage` object.
- `buildFaqJsonLdFromFaqs` adds each FAQ as a Schema.org `Question` with an `acceptedAnswer`.
- `FaqSchemaOptions` overrides the schema name, description, and URL.

`FaqSection` serializes the resulting object with the shared safe JSON-LD serializer. This protects the generated script payload when administrator-entered FAQ answers contain script-like text.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant Page as "FaqDocumentPage"
    participant Section as "FaqSection"
    participant Runtime as "Endpoint and topic runtimes"
    participant API as "FAQ endpoint"
    participant View as "Grouped FAQ view"

    Host->>Page: Render page configuration and optional initialFaqs
    Page->>Section: Pass FAQ and layout configuration
    Section->>Runtime: Read endpoint, topic, assistant, and loading state
    alt SSR data is supplied
        Section->>View: Group initialFaqs
    else Client data is required
        Section->>API: Request FAQs with topic or entity parameters
        API-->>Section: Return FAQ records
        Section->>View: Group returned records
    end
    View-->>Host: Render category navigation and accordions
    Section-->>Host: Optionally render assistant card and JSON-LD
```

### Request Construction

The request endpoint is selected in this order:

1. `apiBaseUrl` followed by `/api/faqs`, when `apiBaseUrl` is explicitly provided.
2. `EndpointsRuntime.faqsUrl`, when the host configured one.
3. Same-origin `/api/faqs` as the fallback.

For entity FAQs, `entityType` and `entityId` are sent as entity parameters and the page topic does not narrow the entity request. For platform FAQs, the current page topic is included so the endpoint can return content appropriate to the page.

The `minResults` value is sent as the request's count parameter. When omitted, the server's default applies.

## Grouping And Navigation

FAQ records are grouped by the trimmed `section` field. The implementation preserves the server's first-seen order, which is expected to reflect display order. Within each group, the original record order is preserved.

Named groups receive deterministic slugs through the FAQ anchor utility. When there are at least two named groups, the section renders a category navigation row with real hash links. The links remain usable without JavaScript, while the client enhances them with:

- Sticky-header-aware scrolling.
- URL hash synchronization using replacement history.
- Active-category highlighting through an intersection observer.
- Back and forward support through `hashchange` handling.

FAQ item hashes use the `faq-item-<id>` convention. When an item hash is detected, the matching accordion is remounted with that item open and the view scrolls after the fetched list and expansion are ready. Category hashes use the category slug and scroll to the category section.

```mermaid
flowchart LR
    Records["FAQ records"] --> Grouping["Group by section"]
    Grouping --> Named["Named categories"]
    Grouping --> Unnamed["Uncategorised records"]
    Named --> Slugs["Generate category slugs"]
    Slugs --> Pills["Hash navigation pills"]
    Named --> CategoryAccordions["One accordion per category"]
    Unnamed --> FinalAccordion["Final accordion without heading"]
```

## Loading And Layout Stability

The loading state is rendered by `FaqSectionSkeleton` and is designed to occupy the same general structure as the loaded section:

- The heading and optional topic label are preserved.
- Question rows are rendered as accordion skeleton bars.
- Named skeleton groups receive category heading bars.
- Multiple named groups receive a category navigation skeleton unless the host explicitly supplies `skeletonNav`.
- `skeletonNav` forces a single non-wrapping row of category pills when the host knows that its loaded data is categorised.
- An assistant card or custom aside remains in its intended layout position.

With an aside, the content-large layout places the heading and navigation in the left column, the questions in the right column, and the aside below the left column. On smaller layouts, the content collapses to one column.

The host should define `skeletonShape` from the expected server response shape rather than copying a live FAQ response. This keeps loading geometry predictable across deployments.

## Accessibility And SEO

The module supports a semantic document outline:

- `FaqDocumentPage` owns the page `h1`.
- `FaqSection` uses `h2` for its default heading when embedded.
- Category headings become `h2` when `heading={null}` and `h3` when nested beneath a section heading.
- Category links are crawlable in-page anchors with `aria-current` for the active category.
- Loading content is wrapped in a labelled loading region.
- FAQ answers are exposed as accepted answers in optional `FAQPage` structured data.

Schema output is disabled by default. This prevents duplicate structured data when multiple embedded FAQ sections appear on one page. Enable it only for the surface that owns the canonical FAQ document metadata.

## Integration Guidance

### Standalone FAQ Page

Use `FaqDocumentPage` with SSR-resolved, platform-scoped data and enable structured data on the canonical page.

```tsx
<FaqDocumentPage
  initialFaqs={faqs}
  emitJsonLd
  jsonLd={{
    name: 'Frequently Asked Questions',
    description: 'Answers for OpenFrame users.',
    url: canonicalUrl,
  }}
  skeletonNav
/>
```

### Embedded FAQ Section

Use `FaqSection` when the host already owns page chrome or when FAQs belong to an entity.

```tsx
<FaqSection
  entityType="customer"
  entityId={customerId}
  heading="Common Questions"
  minResults={5}
/>
```

### FAQ On A Shared Content Page

`SharedPageFaq` reads the host's configured FAQ endpoint and renders the page's own FAQ block only when that endpoint exists. The current page topic supplies the topic scope, so shared pages do not need to pass a separate topic prop.

## Failure Modes And Operational Notes

- **No FAQ endpoint:** The section falls back to same-origin `/api/faqs`; the host must implement that route for self-fetching surfaces.
- **Fetch failure:** The section returns `null`, allowing the surrounding page to remain usable.
- **Empty response:** The section also returns `null` after loading completes.
- **Partial entity parameters:** If only one of `entityType` or `entityId` is supplied, the request is treated as a platform FAQ request.
- **Missing assistant runtime or topic:** The FAQ remains a single-column FAQ without the ask card.
- **Duplicate SEO metadata:** Keep `emitJsonLd` enabled on only the canonical FAQ surface.
- **Unsafe answer text:** Preserve the provided JSON-LD serialization path; do not replace it with direct stringification in host code.

## Dependency And Ownership Summary

| Area | Implemented By | Consumed By Faq |
| --- | --- | --- |
| FAQ page and section | OpenFrame OSS Library | `FaqDocumentPage`, `FaqSection` |
| FAQ record model | OpenFrame OSS Library | `Faq` type |
| Accordion presentation | OpenFrame OSS Library | `FaqAccordion` |
| Endpoint selection | Host runtime and OpenFrame OSS Library | `useEndpointsRuntime` |
| Topic selection | Host runtime and OpenFrame OSS Library | `usePageTopic` |
| Assistant prompts | OpenFrame OSS Library | `FaqAskCard` and `AssistantAskPrompts` |
| Hash navigation | OpenFrame OSS Library | FAQ category and item deep links |
| Structured data | OpenFrame OSS Library | `baseFaqSchema`, `buildFaqJsonLdFromFaqs` |

The consuming frontend publishes the `openframe_console` Cargo artifact at version `0.1.0`, while the Faq runtime behavior described here comes from its pinned npm dependency, `@flamingo-stack/openframe-frontend-core` at `0.0.977`.
