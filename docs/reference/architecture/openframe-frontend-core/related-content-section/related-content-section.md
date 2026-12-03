# Related Content Section

The Related Content Section is a reusable client-side rail for displaying content references associated with a page, entity, or author. It lives in the `@flamingo-stack/openframe-frontend-core` library and is consumed by OpenFrame applications through the frontend-core dependency.

The component separates **reference selection** from **card retrieval and rendering**. A reference identifies a content type and record, while the section fetches the corresponding rows, groups them by type, chooses the canonical card implementation, and preserves the reference order supplied by the server or host application.

Source implementation: [related-content-section.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/related-content/related-content-section.tsx).

## Purpose and Scope

The Related Content Section provides a common presentation layer for related content across detail pages, dashboards, investor updates, author pages, and embedders. It supports:

- Explicit, controlled references supplied by a host page.
- Server-selected suggestions for an entity.
- All published content authored by a profile.
- Server-side hydration of references and their first-page rows.
- Per-type cards, skeletons, layouts, and list APIs.
- Host-provided navigation, URL resolution, program configuration, and admin campaign rendering.
- Filtering, grouping, ordering, pagination, loading announcements, and empty states.

It does not own the recommendation algorithm. Suggestion selection is delegated to the related-content API. It also does not render the `reason` attached to suggestion references; that field remains data-only.

## Architectural Position

The component is part of the frontend-core library rather than an application-specific hub. This allows third-party embedders to use the rail without importing a host application's hooks or requiring a React Query provider.

```mermaid
flowchart LR
    Host["Host Page"] --> Rail["Related Content Section"]
    Rail --> RefMode["Reference Selection"]
    RefMode --> Suggestion["Related Content API"]
    RefMode --> Controlled["Host Content References"]
    Rail --> ListFetch["Per-Type List APIs"]
    ListFetch --> Registry["Related Card Registry"]
    Registry --> Cards["Canonical Content Cards"]
    Rail --> Layout["Content Reference Group Configuration"]
    Host --> Injection["Navigation, URL, and Host Injections"]
    Injection --> Rail
```

The host application supplies the runtime-specific seams when necessary. Without those injections, the section uses stored reference URLs, the frontend-core list URL builder, and a default navigation provider based on the chat runtime.

## Core Components

### `RelatedContentSection`

`RelatedContentSection` is the public component. It computes the selection URL, loads references, applies type filters, groups references, orders groups, and renders the section shell. Its main responsibilities are:

1. Determine the active data mode.
2. Load or accept `ContentRef` values.
3. Render a loading skeleton when references are unavailable.
4. Group visible references by `type`.
5. Hoist the host entity's type to the first group when applicable.
6. Delegate each group to `ContentGroup`.

### `RelatedContentSectionProps`

The props fall into five categories:

| Category | Props | Role |
| --- | --- | --- |
| Selection | `contentRefs`, `entityType`, `entityId`, `authorId` | Choose controlled, entity suggestion, or author mode. |
| Selection tuning | `minResults`, `sameTypeMinResults`, `includeTypes`, `excludeTypes` | Control server candidate types and result budgets. |
| Hydration | `initialItems`, `initialRows` | Avoid repeating server work on the client. |
| Presentation | `title`, `columns`, `showWhenEmpty`, `emptyStateText`, `emptyState` | Configure heading, grid density, and empty behavior. |
| Host integration | `apiBaseUrl`, `extras`, `resolveHref`, `buildListUrl`, `LinkProvider`, `adminCampaignCard` | Adapt URLs, navigation, card configuration, and host-only cards. |

`columns` applies only to grid-layout groups and defaults to `2`. `showWhenEmpty` defaults to `false`, preserving the original behavior in which an empty rail renders no shell.

### `CardLinkProvider`

`CardLinkProvider` is a render-prop component interface. It receives an `href` and `targetPlatform`, then supplies anchor properties to the card through its child function. The default provider uses the active chat runtime to decide whether navigation stays in the current tab or opens a new tab.

The provider is deliberately a component injection rather than a callback that calls hooks. Hosts must define the injected component at module scope so cards do not remount on every render.

### `AdminCampaignCardSlot`

`marketing_campaign` is intentionally outside the library card registry because its row type belongs to the host hub. The host may inject a campaign card and skeleton as a pair. If the slot is absent, campaign references render nothing and do not create an orphaned heading.

## Data Modes and Precedence

The component evaluates modes in this order:

1. **Controlled mode** — `contentRefs` is defined, including an explicit empty array. The component does not call the suggestion endpoint and renders exactly those references after client-side exclusion filtering.
2. **Author mode** — when `authorId` is set and controlled mode is inactive, the component requests all published content authored by that profile. Author mode takes precedence over entity suggestions.
3. **Suggestion mode** — when `entityType` and `entityId` are present, the component requests related references from the related-content endpoint.
4. **SSR-hydrated suggestion or author mode** — `initialItems` seeds the self-fetch state. The matching first client request is skipped.

An empty `includeTypes` array means that no content type participates. The component skips the suggestion request and ignores hydrated suggestion references. This is different from omitting `includeTypes`, which allows all server-side candidates.

```mermaid
flowchart TD
    Start["Receive Props"] --> Controlled{"contentRefs defined?"}
    Controlled -->|"Yes"| UseRefs["Use Controlled References"]
    Controlled -->|"No"| Author{"authorId provided?"}
    Author -->|"Yes"| AuthorFetch["Fetch Authored Content"]
    Author -->|"No"| Entity{"entityType and entityId provided?"}
    Entity -->|"Yes"| SuggestFetch["Fetch Suggestions"]
    Entity -->|"No"| Empty["No References"]
    UseRefs --> Filter["Apply Exclusions"]
    AuthorFetch --> Filter
    SuggestFetch --> Filter
    Empty --> EmptyPolicy["Skeleton, Empty State, or Null"]
    Filter --> Group["Group by Content Type"]
```

## Suggestion and Author Requests

Suggestion URLs are built with `buildSuggestionUrl` and use the configured `apiBaseUrl` prefix. Entity suggestions can include:

- `entityType`
- `entityId`
- `count`, from `minResults`
- `sameTypeCount`, from `sameTypeMinResults`
- `types`, from `includeTypes`
- `excludeTypes`, from `excludeTypes`

Author requests use `authorId`, `types`, and `excludeTypes`; they do not send a count because the author mode represents all published content returned by the service.

The server remains authoritative for candidate eligibility and platform policy. `includeTypes` is an allow-list request, not a way to bypass server-side restrictions.

## Grouping, Ordering, and Layout

References are grouped by their `type`. Registered types use `CONTENT_REF_GROUPS`, which defines the display order, layout, and card size. The current shared configuration includes investor updates, product releases, podcasts, webinars, case studies, events, blog posts, customer interviews, onboarding guides, employee content, and AI prompts.

- Grid groups use either two or three desktop columns.
- List groups stack their cards vertically.
- `product_release` uses the larger release-card variant.
- Unknown types fall back to a grid configuration and a default card size, but they render only when a registry entry or host injection exists.
- The host entity type is moved to the front of the rail when a matching canonical type is present.

The displayed group heading is resolved with `getContentRefLabelOrTitleCase`, keeping labels consistent across surfaces. A group heading is rendered inside its group, so a failed or unsupported group does not leave an orphaned heading.

```mermaid
flowchart LR
    Refs["Content References"] --> GroupByType["Group by Type"]
    GroupByType --> Config["CONTENT_REF_GROUPS"]
    Config --> LayoutChoice{"List or Grid?"}
    LayoutChoice -->|"List"| List["Stacked Cards"]
    LayoutChoice -->|"Grid"| Grid["Responsive Grid"]
    Config --> Size["Card Size"]
    GroupByType --> SameType["Hoist Host Type"]
    SameType --> Ordered["Ordered Groups"]
    Ordered --> LayoutChoice
```

## Per-Group Fetching and Rendering

`ContentGroup` paginates large groups using `GROUP_PAGE_SIZE`. Each page produces one list request containing only the IDs visible on that page. Previously fetched pages are retained by URL, so returning to a prior page does not issue another request during the component lifetime.

The list URL comes from the injected `buildListUrl` when supplied. Otherwise, the library's `buildListUrl(type, ids, apiBaseUrl)` is used. Unsupported types return no list URL and therefore do not produce a loaded group.

Rows are indexed with `extractItemId`, not a direct `row.id` access. This accommodates API shapes that use alternate identifiers. Cards are then emitted in `ContentRef` order, preserving recommendation tier order or a host-provided `display_order` rather than the list API's date order.

```mermaid
sequenceDiagram
    participant Rail as Related Content Section
    participant Group as Content Group
    participant API as Per-Type List API
    participant Registry as Related Card Registry
    Rail->>Group: Pass one type and one page of references
    Group->>Group: Build URL from page IDs
    Group->>API: Fetch rows for page IDs
    API-->>Group: Return rows
    Group->>Group: Extract row IDs and restore reference order
    Group->>Registry: Resolve card and skeleton entry
    Registry-->>Group: Render typed card
    Group-->>Rail: Render group and pagination
```

## Card Registry and Host Seams

`RELATED_CARD_REGISTRY` is the dispatch table for library-owned cards. Each entry pairs:

- A skeleton renderer.
- A row decoder from `unknown` to that card's row shape.
- A card renderer receiving shared context.

The registry currently covers blog posts, case studies, customer interviews, product releases, programs such as podcasts and webinars, investor updates, onboarding guides, employee content, and roadmap or delivery entries. Program cards can depend on `extras` such as program configuration. Product releases can use a host override for their card props.

`CardForType` performs one registry lookup and passes common rendering context, including the resolved URL, target platform, anchor attributes, placeholder image URL, card size, and image priority. The first card in the first group is marked as a priority image to improve the largest early paint.

The registry is intentionally separate from the chat-side compact card registry. The Related Content Section renders larger rail cards, while chat renders compact cards. A newly supported fetch-mode type must be registered in both dispatchers when both surfaces need it.

## Loading, Hydration, and Error Behavior

The section uses `useSelfFetch`, not React Query. This keeps the component usable by embedders without a `QueryClientProvider` and avoids pulling React Query into the related-content chunk through a broad chat barrel.

Loading behavior has several layers:

- A suggestion or author request with no data renders a section skeleton.
- A loading group renders one skeleton per reference on the current page.
- Skeletons use the same type-specific card skeleton as the final card where possible, minimizing layout shift.
- `initialItems` prevents a duplicate suggestion or author request.
- `initialRows[type]` seeds the first page of a group, allowing server-rendered cards instead of a browser request per group.
- Later group pages always fetch when first visited.
- A failed self-fetch resolves to an empty page rather than throwing through the component.
- A group with no resolved cards disappears when it has no pagination. If pagination exists, the group heading and pager remain so navigation is not stranded.

The outer loading region announces one loading state for the rail while individual groups suppress duplicate announcements. When the component is inside an existing loading scope, it renders the deterministic section skeleton and defers fetching until the scope is released.

## Filtering and Empty States

`excludeTypes` is honored in every mode. In controlled mode it performs the actual client-side filtering. In suggestion and author modes it is also sent to the server, then applied again as an idempotent guard.

When no visible references remain:

- During loading, the component renders a skeleton.
- With `showWhenEmpty: false`, a settled empty result returns `null`.
- With `showWhenEmpty: true`, it renders the title and either `emptyState` or `emptyStateText`.

This makes the same component suitable for optional related-content rails and always-present profile sections such as an employee's shipped work.

## Integration Guidance

Use controlled mode when a page already owns a curated reference list:

```tsx
<RelatedContentSection
  contentRefs={references}
  title="More Like This"
  excludeTypes={["internal_task"]}
/>
```

Use suggestion mode when the related-content service should choose candidates:

```tsx
<RelatedContentSection
  entityType="blog_post_existing"
  entityId={postId}
  minResults={4}
  sameTypeMinResults={6}
  includeTypes={["blog_post_existing", "case_study"]}
  initialItems={serverReferences}
  initialRows={serverRows}
/>
```

For an embed or host with platform-specific routing, inject `apiBaseUrl`, `resolveHref`, `buildListUrl`, and `LinkProvider`. For hub-only campaigns, also inject `adminCampaignCard`. Keep injected components at module scope and pass only the host-specific seams required by the page.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. An explicitly supplied `contentRefs`, including `[]`, disables suggestion fetching.
2. Author mode takes precedence over entity suggestion mode.
3. An empty `includeTypes` array means no candidates, not all candidates.
4. Reference order is authoritative after rows are fetched.
5. List requests contain only IDs for the current group page.
6. Card and skeleton dispatch must remain paired.
7. Host-only campaign rendering must remain optional.
8. Hydrated URLs must prevent duplicate first-fetch requests.
9. Loading announcements should be emitted once for the rail, not once per group.
10. The component must remain independent of React Query.

These rules keep the Related Content Section consistent across OpenFrame pages, library consumers, and embedded applications while allowing each host to retain control over routing and host-owned card types.
