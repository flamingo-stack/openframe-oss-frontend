# Shared Product Release

The Shared Product Release module is the reusable product-update surface supplied by `@flamingo-stack/openframe-frontend-core`. It presents releases consistently across catalog, compact inline, and detail-page experiences. The module is consumed by this frontend through the pinned preview package documented in the repository ecosystem facts.

The module has three responsibilities:

- Render release cards in rich catalog and compact inline forms.
- Fetch, filter, paginate, and navigate a release catalog.
- Fetch and present one release with changelog, media, metadata, related roadmap work, delivery work, and external links.

The implementation lives in the upstream OpenFrame OSS Library. Source links are included in the component documentation below.

## Architecture Overview

```mermaid
flowchart TD
    Host["Host application"] --> Catalog["Product Releases View"]
    Host --> Detail["Release Detail Page"]
    Catalog --> Card["Product Release Card"]
    Card --> Skeleton["Product Release Card Skeleton"]
    Detail --> Markdown["Markdown renderer"]
    Detail --> Changelog["Release changelog sections"]
    Detail --> Media["Media and video surfaces"]
    Detail --> Related["Roadmap, delivery, and related links"]
    Catalog --> ReleaseApi["Release list endpoint"]
    Detail --> ReleaseDetailApi["Release detail endpoint"]
    Detail --> TaskApis["Roadmap and delivery endpoints"]
    Card --> SharedTypes["Product release types"]
    Catalog --> SharedTypes
    Detail --> SharedTypes
```

## Component Areas

| Area | Responsibility | Documentation |
| --- | --- | --- |
| Card presentation | Rich and compact release cards, navigation, metadata, changelog summaries, and loading parity | [Card Presentation](card-presentation.md) |
| Release catalog | URL-driven filtering, pagination, fetching, stable loading slots, and card navigation | [Release Catalog](release-catalog.md) |
| Release detail | Release loading, metadata, markdown, media, changelog, linked work, and related links | [Release Detail](release-detail.md) |

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Catalog as "Product Releases View"
    participant API as "Release API"
    participant Card as "Product Release Card"

    Browser->>Catalog: Read search, status, and page parameters
    Catalog->>API: GET releases with limit, offset, and filters
    API-->>Catalog: Release list and count
    Catalog->>Card: Supply release fields and card extras
    Card-->>Browser: Render linked release card
    Browser->>Card: Select a release
    Card-->>Browser: Navigate through runtime-aware anchor
```

## Loading And Layout Stability

Loading is treated as part of the component contract rather than as a host concern. `ProductReleaseCard` switches to `ProductReleaseCardSkeleton` when its own `loading` prop is true or when an enclosing loading scope is active. The large and compact skeletons mirror their loaded counterparts so resolving data does not cause avoidable layout shift.

`ProductReleasesView` keeps a fixed number of list slots and reserves pagination space while data is being read. `ReleaseDetailPage` uses a page-level loading fallback and stable skeleton geometry for titles, metadata, tags, media, and summaries. Optional record-dependent sections remain hidden until their data exists.

## Navigation And Integration Boundaries

The catalog composes a release URL through the runtime content URL resolver. It then supplies anchor properties to the card, allowing modifier clicks, middle clicks, cross-platform targets, and same-origin navigation to follow the shared navigation policy. The card retains an `onClick` path for legacy callers, but anchor properties take precedence.

The detail page is intentionally self-fetching. Hosts configure an endpoint, an optional initial response, and optional rendering slots for markdown, roadmap, delivery, and video content. This keeps fetching and loading behavior consistent while allowing host-specific presentation.

## Upstream Package

The release components are supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The repository currently consumes the pinned preview build shown in the ecosystem facts. The source files are linked from the generated component documentation, not duplicated into this repository.

## Design Notes

- The large card always preserves Type, Status, Released, and Author cells, using placeholders when values are absent.
- Changelog counts use one taxonomy across catalog and detail views: features, fixes, improvements, and breaking changes.
- The compact card uses phrasing-content elements so it can safely appear inside rich chat message markup.
- Release detail sections support progressive disclosure for long changelogs and delivery lists.
- Hosts can provide server-fetched initial data to avoid an initial client round trip.
