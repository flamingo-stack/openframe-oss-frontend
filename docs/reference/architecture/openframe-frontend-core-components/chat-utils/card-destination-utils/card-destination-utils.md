# Card Destination Utils

## Overview

The Card Destination Utils module provides the shared, framework-independent decision layer for opening records from chat surfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application through the OpenFrame frontend library.

Its primary guarantee is consistency: a record card, chip, citation, source row, or search result should resolve to the same destination. The module combines the record reference, an optionally fetched row, host runtime navigation rules, and source-row CTA resolution into a single destination model. It does not render React components or interact with the DOM.

The module also contains the related-content support used by record pages. That support groups content references, creates loading groups, fetches or accepts related references, paginates already-loaded rows, and composes related records with FAQ content.

## Module Boundaries

The code documented here comes from the following verified OpenFrame OSS Library sources:

- [Card destination source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/card-destination.ts)
- [Related-content grouping source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/group-refs.ts)
- [Related-content record suggestions source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/record-suggestions.tsx)
- [Related-content section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/related-content-section.tsx)
- [Related-content runtime source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/use-related-refs.ts)
- [Shared record suggestions source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/shared-record-suggestions.tsx)

## Sub-Module Documentation

- [Destination Resolution](destination-resolution.md) documents the pure record-row normalization, CTA resolution, host-route handling, and anchor-target decisions.
- [Related Content](related-content.md) documents reference fetching, grouping, local paging, loading states, and record-page suggestions.

## Architecture Overview

```mermaid
flowchart LR
    Ref["Chat Reference"] --> Row["recordRowOf"]
    Item["Fetched Card Row"] --> Row
    Row --> CTA["resolveSourceRowCTA"]
    Runtime["Chat Runtime"] --> CTA
    CTA --> Destination["Card Destination"]
    Destination --> Card["Card or Source Surface"]
    Row --> RecordDestination["resolveRecordDestination"]
    Runtime --> RecordDestination
    RecordDestination --> Anchor["Record Anchor Target"]
    Anchor --> Host["Host Route or External Platform"]
```

The card path is deliberately layered:

1. `recordRowOf` converts a chat reference and optional fetched item into the row shape expected by source-row navigation.
2. `resolveSourceRowCTA` applies host-specific source-row rules and returns the candidate CTA.
3. `destinationOf` records the CTA URL, target platform, document path, and whether the URL is a host-relative route.
4. `resolveCardDestination` exposes the basic destination for card-like consumers.
5. `resolveRecordDestination` adds link-address rewriting, document-path selection, and the new-tab decision used by record anchors.

## Destination Resolution

### Input Normalization

`CardDestinationInput` contains three values:

- `chatRef`: the record reference used to mount the card. It supplies the record type, identifier, title, and an optional source URL.
- `item`: the fetched card row, when available. Its `url`, `title`, `name`, and metadata path can supplement a bare reference.
- `ctx`: the `SourceRowContext` produced from the chat runtime. This is the same context used to resolve source chips.

`recordRowOf` applies the precedence rules:

- The reference URL wins over the fetched row URL.
- The reference metadata path wins over the fetched row metadata path.
- The source row receives the reference type, identifier, and title.
- `platformOfUrl` derives the target platform from the selected URL.

A missing URL is meaningful. It prevents the module from manufacturing a link for a record that has not supplied a destination.

### Card Destinations

`resolveCardDestination` returns `CardDestination`:

- `url`: the resolved URL, or `null` when no CTA exists.
- `targetPlatform`: the platform associated with the URL, or `null`.
- `path`: the document-tree path from the reference or fetched row, or `null`.
- `hostRoute`: whether the resolved URL is relative and therefore belongs to the host application.

The function is pure with respect to rendering. Consumers can use its result for cards, compact records, citations, or other surfaces without duplicating navigation policy.

### Record Destinations

`resolveRecordDestination` accepts a normalized `SourceRowInput` and a `ChatRuntime`. It returns `RecordDestination`, which extends the card destination with:

- `isNewTab`: the result of the shared `navLinkTarget` decision.
- `cta`: the complete source-row CTA, including display and action metadata.

When a URL exists, the function passes the URL, target platform, and host-route status to `navLinkTarget`. It then uses `linkAddress` to obtain the final anchor address and `docPathFor` to select the document path appropriate to the resulting navigation mode. This keeps the anchor target and click router aligned, including embedded-host behavior.

When no URL exists, `isNewTab` is `false` and the CTA remains available for consumers that need to represent a non-link state.

### Host-Owned Record Pages

`hostRecordTarget` handles records whose page is explicitly owned by the host, such as a device or script page. It applies the same `navLinkTarget` policy while leaving `targetPlatform` and `path` unset because the host owns the destination semantics.

`recordLinkTargetOf` converts a nullable destination into the nullable shape expected by an anchor. It returns `null` when there is no URL, preventing callers from rendering an actionable link for an unresolved record.

### Title Recovery

`readFetchedCardTitle` reads a human-readable title from a fetched row. It checks `title` first and `name` second, trims whitespace, and returns `null` when neither value is a non-empty string. This avoids displaying an opaque record identifier after a bare reference has been enriched by the fetched card response.

## Related Content Support

The related-content components are included in the module tree because they provide the record-oriented content lists that use the same record-reference and navigation ecosystem.

### Related-Content Data Flow

```mermaid
flowchart TD
    Source["Related Refs Source"] --> Decision{{"Content Refs Provided?"}}
    Decision -->|"Yes"| Given["Use Given References"]
    Decision -->|"No"| Suggestion["Build Suggestion URL"]
    Suggestion --> Fetch["Fetch Related References"]
    Fetch --> Given
    Given --> Group["groupRefs"]
    Group --> Page["pageOf"]
    Page --> List["Entity List"]
    Group --> Loading["expectedGroups"]
    Loading --> List
```

`RelatedRefsSource` supports two operating modes:

- Direct mode uses `contentRefs` and performs no request, even when the array is empty.
- Suggestion mode uses `entityType` and `entityId` to build a related-content request. Optional counts and include or exclude type filters become query parameters.

`initialItems` supplies server-read references to avoid repeating the first request. `apiBaseUrl` supports a host proxy and also supplies the base used to resolve hub-relative image paths.

### Grouping And Paging

`groupRefs` creates one `EntityListGroupData` group per content-reference type. Types are ordered with the host record's own type first, labels are generated from the canonical content type, and root-relative image paths are prefixed with the API base.

`expectedGroups` creates the equivalent group shape during loading. It preserves the host type's priority and assigns separate minimum row counts for the host type and other types.

`pageOf` performs local slicing. Because all references are already in memory, requesting another page does not issue a network request.

### Related Content Sections

`RelatedContentSection` selects a source, reads references, derives loading state from explicit props, the loading scope, and the fetch state, and renders either an `EntityList` or an empty state. While loading, it displays expected groups rather than pretending that no related records exist. Once loaded, it groups and locally pages the references.

The section is omitted by default when no references are available. `showWhenEmpty` keeps the heading and allows a caller-provided empty state to remain visible.

### Record Suggestions

`RecordSuggestions` composes two record-page sections:

1. Related content, with configured counts for same-type and other-type records.
2. FAQs, with a fixed FAQ count and a loading skeleton shape.

It accepts server-provided initial references and FAQs. During a loading scope it replaces them with stable empty arrays so loading placeholders do not display stale content. Optional children are rendered after both sections, allowing page-specific structured data or trailing content.

`SharedRecordSuggestions` is the library-host adapter. It reads endpoint configuration from the endpoints runtime and renders `RecordSuggestions` only when both related-content and FAQ endpoints are configured.

## Key Contracts

| Contract | Responsibility |
| --- | --- |
| `CardDestination` | Describes where a card can open and whether the URL belongs to the host. |
| `CardDestinationInput` | Supplies the reference, fetched row, and source-row context needed for card resolution. |
| `RecordDestination` | Adds the resolved CTA and new-tab decision to a card destination. |
| `RecordLinkTarget` | Defines the complete non-null anchor target shape. |
| `ExpectedRows` | Controls loading counts for same-type and other-type related records. |
| `RelatedRefsSource` | Selects direct references, server suggestions, filters, initial data, and endpoint base. |
| `RecordSuggestionsProps` | Configures the related-content and FAQ composition on a record page. |

## Invariants And Edge Cases

- A missing URL produces no link. The module does not infer a route from an identifier.
- A relative CTA is marked as a host route, so embedded and host navigation can remain internal.
- An absolute URL is passed through platform and new-tab policy rather than being treated as a host route.
- Document paths are retained even when a row has no URL, allowing a bare historical reference to open through the host's document viewer.
- Reference values take precedence over fetched-row values when both describe the same field.
- Related-content exclusion is applied both to request parameters and to the final in-memory references.
- Direct `contentRefs` mode never fetches suggestions.
- An empty `includeTypes` list disables suggestion fetching and display.
- Loading groups are generated from requested or observed types, preserving host-type ordering.

## Integration Notes

The implementation belongs to the OpenFrame OSS Library, not to application-specific UI code. The published frontend artifact is consumed through the pinned package edge documented for this repository: `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The destination utilities depend on the host's runtime navigation composition and source-row CTA resolver. Callers should use these utilities rather than reconstructing URLs, target platforms, document paths, or new-tab behavior independently.

For related content, hosts should provide endpoint configuration through the endpoints runtime when they want library-owned fetching. Hosts that already read related references on the server can pass initial data or direct references instead.

## Verification Checklist

When changing this module, verify that:

- Every record surface still uses the same source-row resolution path.
- Bare references remain useful while rows are loading or replayed from history.
- Host-relative routes stay inside the host, including embedded mode.
- External platform links preserve the expected target and new-tab behavior.
- Document paths remain available for host documentation navigation.
- Related-content loading and empty states do not trigger duplicate requests.
- Direct references, initial data, and server suggestions retain their documented precedence.
