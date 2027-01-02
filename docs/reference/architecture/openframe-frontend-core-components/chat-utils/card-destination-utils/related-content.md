# Related Content

The Related Content module provides the shared React and TypeScript implementation for displaying records that belong with a host record or page. It reads either an existing set of content references or server-generated suggestions, groups references by content kind, orders the host record's kind first, and renders the result through the shared entity-list presentation.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by applications in this repository. The implementation is located in the library's `src/components/related-content` directory.

## Module Scope

The module contains five cooperating areas:

- **Reference acquisition** — `useRelatedRefs` selects between supplied references and an HTTP suggestion request.
- **Endpoint resolution** — `useRelatedContentEndpoint` selects the configured endpoint and derives the image base URL.
- **Reference grouping** — `groupRefs`, `expectedGroups`, and `pageOf` prepare references for grouped presentation and client-side paging.
- **Section rendering** — `RelatedContentSection` manages loading, empty, and loaded states and delegates rows to `EntityList`.
- **Record-page composition** — `RecordSuggestions` and `SharedRecordSuggestions` compose related records with FAQ content for record pages.

## Architecture Overview

The module is intentionally split between data policy and presentation. The hooks decide whether data should be fetched, while the grouping utilities remain pure and operate on references already in memory. The section component then converts those references into the shape expected by the shared entity-list UI.

```mermaid
flowchart TD
    HostPage["Host Record Page"] --> SharedSuggestions["Shared Record Suggestions"]
    HostPage --> RecordSuggestions["Record Suggestions"]
    RecordSuggestions --> RelatedSection["Related Content Section"]
    SharedSuggestions --> RecordSuggestions
    RelatedSection --> RelatedRefs["Related References Hook"]
    RelatedRefs --> Endpoint["Endpoint Resolution"]
    RelatedRefs --> SelfFetch["Self Fetch"]
    RelatedRefs --> Grouping["Reference Grouping"]
    Grouping --> EntityList["Entity List"]
    RelatedSection --> LoadingRegion["Loading Region"]
    RecordSuggestions --> FaqSection["FAQ Section"]
```

## Runtime Dependencies

The module is part of the frontend core library rather than an application-specific page. Its direct runtime collaborators are:

| Collaborator | Role |
| --- | --- |
| `EntityList` | Displays grouped records and requests additional in-memory pages. |
| `LoadingRegion` | Announces and styles the loading state of the section. |
| `TextLineSkeleton` | Replaces a section title while the host data is loading. |
| `useLoadingScope` | Allows a parent loading boundary to control the section. |
| `useEndpointsRuntime` | Supplies the configured related-content and FAQ endpoints. |
| `useSelfFetch` | Reads suggestion responses from the selected endpoint. |
| `buildSuggestionUrl` | Encodes record identity, counts, and type filters into the request URL. |
| `ContentRef` | Describes a referenced record, including its type, identifier, and optional image. |
| `EntityListGroupData` and `EntityListItem` | Define the grouped list shape used by the presentation layer. |
| `FaqSection` | Renders the FAQ portion of a record's suggestions. |

The module also relies on shared content-reference utilities for canonical type comparison, display labels, and normal type ordering. Those utilities are not reimplemented here.

## Component Relationships

```mermaid
flowchart LR
    Source["Related References Source"] --> Hook["useRelatedRefs"]
    Hook --> Refs["Content References"]
    Refs --> GroupRefs["groupRefs"]
    GroupRefs --> Groups["Grouped Records"]
    Groups --> PageOf["pageOf"]
    PageOf --> List["Entity List"]
    Hook --> Loading["Loading State"]
    Loading --> Section["Related Content Section"]
    Groups --> Section
    Section --> List
    Record["Record Suggestions"] --> Section
    Record --> Faq["FAQ Section"]
```

## Reference Acquisition

### Related Refs Source

`RelatedRefsSource` is the input contract for the data hook and section component. It supports two mutually exclusive data modes:

1. **Explicit references** — `contentRefs` supplies the complete list. No request is made, including when the array is empty.
2. **Record suggestions** — `entityType` and `entityId` identify a host record whose suggestions are requested from the related-content endpoint.

The source also supports:

- `minResults` for the requested count of other content kinds.
- `sameTypeMinResults` for the host record's own kind.
- `includeTypes` to constrain the kinds requested from the server.
- `excludeTypes` to remove kinds locally and from the request parameters.
- `initialItems` to hydrate the first response and avoid an unnecessary initial request.
- `apiBaseUrl` for applications that access the hub through a proxy or alternate base URL.

The server remains authoritative for its own suggestion rules. Client-side inclusion and exclusion options shape the request and the final visible references but do not replace server-side filtering.

### Endpoint Resolution

`useRelatedContentEndpoint` returns both:

- `url` — the endpoint used by `useSelfFetch`.
- `base` — the endpoint's hub base, used to resolve image paths returned as relative URLs.

When an explicit `apiBaseUrl` is not provided, the hook prefers `EndpointsRuntime.relatedContentUrl`. Otherwise it constructs the default `/api/related-content` path from the supplied base or the current site. A path beginning with `/` is treated as a hub-relative image path and is prefixed with the derived base URL.

```mermaid
flowchart TD
    Start["Resolve Related Content Endpoint"] --> Explicit{"Explicit API Base?"}
    Explicit -->|"Yes"| Custom["Use API Base plus Related Content Path"]
    Explicit -->|"No"| Runtime{"Runtime Endpoint Configured?"}
    Runtime -->|"Yes"| RuntimeUrl["Use Runtime Related Content URL"]
    Runtime -->|"No"| Default["Use Current Site Related Content Path"]
    Custom --> Result["Return URL and Image Base"]
    RuntimeUrl --> Result
    Default --> Result
```

### Suggestion Request Conditions

A suggestion request is created only when all of the following are true:

- No explicit `contentRefs` array was supplied.
- `entityType` is present.
- `entityId` is truthy.
- `includeTypes` is not an empty array.

If any condition fails, the hook passes `null` to `useSelfFetch`, so the hook does not issue a request. The returned references are always normalized to an array and filtered against `excludeTypes` before they reach the section.

`initialItems` is wrapped in a memoized object. This keeps the initial fetch data stable across renders and prevents the fetch layer from repeatedly treating equivalent initial data as a new response.

## Grouping And Ordering

### Grouping References

`groupRefs` converts a flat `ContentRef` array into one `EntityListGroupData` object per content kind. Each group contains:

- The canonical content kind in `type`.
- A human-readable title-case label.
- The number of records in `total`.
- The records in their original reference order.

Image URLs that begin with `/` are rewritten through the endpoint base. Absolute and other non-root-relative URLs are preserved.

### Ordering Groups

The group order is derived from the shared content-reference ordering utility. The host record's own kind is then moved to the front by comparing canonicalized types. This ensures that a record page presents related records of the same kind before other kinds without changing the order of records inside a group.

```mermaid
flowchart TD
    FlatRefs["Flat Content References"] --> Extract["Extract Reference Types"]
    Extract --> SharedOrder["Apply Shared Type Order"]
    SharedOrder --> HostFirst["Move Host Type First"]
    HostFirst --> Group["Create One Group per Type"]
    Group --> Labels["Add Display Labels and Totals"]
    Labels --> ImageBase["Resolve Relative Images"]
    ImageBase --> Grouped["Grouped Entity List Data"]
```

### Loading Groups

`expectedGroups` creates placeholder groups while data is being read. It uses the same ordering rules as loaded groups and assigns an expected total without adding records. The host type can have a different expected count through `sameTypeMinResults`; all other types use `minResults`.

This lets the entity-list UI render the expected group structure before real references arrive, while keeping the host type visually first.

### Client-Side Paging

`pageOf` slices a group's already-loaded records using the shared `GROUP_PAGE_SIZE`. Paging does not cause another network request: `RelatedContentSection` passes a resolved promise containing the next slice. This is appropriate because the related-content response is treated as a complete in-memory set for the section.

The page number is one-based. A missing group produces an empty array rather than an exception.

## Related Content Section

`RelatedContentSection` is the primary presentation boundary. Its behavior is:

1. Resolve the endpoint and read references through `useRelatedRefs`.
2. Combine the explicit `loading` prop, the loading scope, and hook state into one loading state.
3. Return no section when loading is complete, no references exist, and `showWhenEmpty` is false.
4. Group loaded references or create expected placeholder groups.
5. Render the title, entity list, and empty state within a labeled loading region.

The default title is **Related Content**. A custom title can be supplied. During loading, a text-line skeleton replaces a supplied title so the heading retains its layout without exposing incomplete text.

When loaded groups exist, the component renders the first page of each group. The `EntityList` receives a key derived from the reference type and identifier pairs, which causes the grouped list to restart its per-group presentation when the reference set changes.

The default empty state is a secondary-text message stating that no related content is available. Consumers can replace it with `emptyState` and opt into rendering the section with `showWhenEmpty`.

## Record Suggestions Composition

`RecordSuggestions` is the record-page composition component. It renders two vertically spaced sections:

1. A related-content section, unless `relatedTypes` is an empty array.
2. An FAQ section with the record FAQ count and a matching skeleton shape.

The default related kinds come from `RECORD_RELATED_TYPES[entityType]`. The related section uses separate counts for other kinds and the host kind, allowing same-type suggestions to receive their own result budget.

When a parent loading scope is active, the component passes stable empty arrays to both child sections. This prevents server-provided initial data from appearing while the parent page is still in its loading transition.

Children are rendered after the FAQ section. This provides an extension point for page-specific content, such as structured data or another trailing record-page element.

```mermaid
flowchart TD
    RecordPage["Record Page"] --> Suggestions["Record Suggestions"]
    Suggestions --> RelatedCheck{"Related Types Empty?"}
    RelatedCheck -->|"No"| Related["Related Content Section"]
    RelatedCheck -->|"Yes"| Faq["FAQ Section"]
    Related --> Faq
    Faq --> Extra["Optional Trailing Children"]
```

## Shared Record Suggestions

`SharedRecordSuggestions` adapts the composition for record pages owned by the shared library, such as guides, releases, or security stories. It reads endpoint configuration from `useEndpointsRuntime` and renders `RecordSuggestions` only when both `relatedContentUrl` and `faqsUrl` are configured.

This guard separates two integration models:

- A library-owned page can render suggestions itself when the runtime supplies both endpoints.
- A host hub can fetch references and FAQs on the server and pass them to `RecordSuggestions`, without requiring the shared runtime endpoint configuration.

The adapter accepts a record `type` and `id`; it does not fetch records or transform the returned references itself.

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Page as Record Page
    participant Suggestions as Record Suggestions
    participant Section as Related Content Section
    participant Hook as Related References Hook
    participant Endpoint as Related Content Endpoint
    participant Server as Related Content API
    participant List as Entity List

    Page->>Suggestions: Render with record type and identifier
    Suggestions->>Section: Pass counts, types, and initial references
    Section->>Hook: Read related reference source
    Hook->>Endpoint: Resolve URL and image base
    Endpoint-->>Hook: Return endpoint details
    Hook->>Server: Request suggestions when no initial references exist
    Server-->>Hook: Return content references
    Hook-->>Section: Return filtered references and loading state
    Section->>List: Render grouped first pages
    List-->>Section: Request another page from local references
    Section-->>List: Return the requested in-memory slice
```

## State Handling

| State | Section behavior |
| --- | --- |
| Parent loading scope active | Uses stable empty inputs and renders the loading form. |
| Explicit `loading` is true | Renders expected groups and loading placeholders. |
| Fetching with no references yet | Renders the loading form. |
| Fetching with initial references | Can render the supplied references while the fetch layer resolves, depending on the fetch result. |
| Loaded with references | Groups records and renders the first page per group. |
| Loaded with no references, `showWhenEmpty` false | Returns no section. |
| Loaded with no references, `showWhenEmpty` true | Renders the title and configured empty state. |
| Explicit `contentRefs` is empty | Does not request suggestions and follows the empty-state rules. |

## Filtering And Trust Boundaries

Filtering happens at two levels:

- `includeTypes` and `excludeTypes` are sent as suggestion parameters when a server request is needed.
- `useRelatedRefs` filters the returned references against `excludeTypes` again before exposing them to consumers.

The second filter protects the presentation layer if the server returns a type that should not be displayed. The server remains responsible for its own recommendation and authorization policy; this module only controls which returned references are presented.

## Integration Guidance

Use `RelatedContentSection` when a page needs only a related-content list. Supply `contentRefs` when the host page already fetched references, or supply `entityType` and `entityId` when the module should request suggestions.

Use `RecordSuggestions` when a record page needs the standard related-content and FAQ pairing. Pass `initialRefs` and `initialFaqs` when the host has already read those datasets. Use `showRelatedWhenEmpty` when the page should preserve the section heading even if no records are available.

Use `SharedRecordSuggestions` only for pages that rely on runtime endpoint configuration. It intentionally renders nothing if either required endpoint is absent.

## Performance Characteristics

- Explicit references avoid a network request entirely.
- Initial references can hydrate the first render and avoid a duplicate first request.
- Grouping and paging are synchronous in-memory operations.
- Additional pages do not trigger network traffic.
- Stable empty arrays and memoized initial data reduce unnecessary child updates and repeated fetch initialization.
- Relative image URLs are normalized once while groups are built rather than during row rendering.

## Source References

The implementation is maintained in the OpenFrame OSS Library:

- [`group-refs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/group-refs.ts) — ordering, grouping, placeholder groups, and paging.
- [`use-related-refs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/use-related-refs.ts) — endpoint selection, request conditions, filtering, and initial data.
- [`related-content-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/related-content-section.tsx) — loading, empty, grouping, and entity-list rendering.
- [`record-suggestions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/record-suggestions.tsx) — record-page composition with FAQs.
- [`shared-record-suggestions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/related-content/shared-record-suggestions.tsx) — runtime endpoint guard for library-owned pages.

The module is consumed through the pinned `@flamingo-stack/openframe-frontend-core` package described by this repository's dependency configuration.
