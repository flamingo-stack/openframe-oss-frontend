# Features Video Bites Display

The Features Video Bites Display module is a compatibility wrapper in the OpenFrame frontend component library. It preserves the historical `VideoBitesDisplay` API while delegating rendering to the newer `VideoBitesStrip` implementation. The wrapper is intentionally narrow: it applies legacy defaults and forwards the four historical options without adding display behavior of its own.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed at runtime by the frontend application. The source file is in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-bites-display.tsx).

## Purpose And Scope

`VideoBitesDisplay` exists as a transitional shim between the former aspect-ratio grid and the unified video-bites strip. Existing hub call sites can continue to compile against the four-prop signature while they migrate to `VideoBitesStrip`.

The module is responsible for:

- Exposing the historical `VideoBitesDisplayProps` contract.
- Supplying defaults for the section title, publication filtering, and title visibility.
- Passing the normalized values to `VideoBitesStrip`.
- Preserving the client-component boundary required by the React implementation.

The module is not responsible for filtering, sorting, loading states, hover playback, navigation, responsive sizing, or card rendering. Those concerns belong to the delegated strip and its dependencies.

## Architecture Overview

The wrapper has one rendering path. It receives video teasers, resolves optional values, and creates a `VideoBitesStrip` with the same effective values.

```mermaid
flowchart LR
    Caller["Frontend Call Site"] --> Display["VideoBitesDisplay"]
    Display --> Defaults["Legacy Defaults"]
    Display --> Strip["VideoBitesStrip"]
    Strip --> Cards["Video Bite Cards"]
    Cards --> Preview["Hover Preview Surface"]
    Cards --> Navigation["Optional Source Navigation"]
```

`VideoBitesDisplay` does not maintain local state and does not transform the `bites` array. Its value is API compatibility: callers retain the old entry point while the actual visual surface is the unified strip.

## Core Components

### VideoBitesDisplay

`VideoBitesDisplay` is the exported functional component. It accepts `VideoBitesDisplayProps`, resolves defaults during render, and returns `VideoBitesStrip`.

Its effective forwarding behavior is:

| Input | Default | Forwarded As |
| --- | --- | --- |
| `bites` | None; required | `bites` |
| `title` | `DEFAULT_VIDEO_BITES_TITLE` | `title` |
| `filterPublished` | `true` | `filterPublished` |
| `showTitle` | `true` | `showTitle` |

The component does not clone, sort, or mutate the supplied array. Any ordering or publication filtering is performed by `VideoBitesStrip`.

### VideoBitesDisplayProps

`VideoBitesDisplayProps` defines the compatibility surface:

- `bites: VideoTeaser[]` — the video teasers to display.
- `title?: string` — the section title.
- `filterPublished?: boolean` — whether unpublished teasers are excluded. The default is `true`.
- `showTitle?: boolean` — whether the strip displays its heading. The default is `true`.

The required `bites` value uses `VideoTeaser` from the library's video-processing types. A teaser contains the playback `url` and may include a title, thumbnail, publication state, source metadata, feature metadata, timestamps, and AI extraction metadata.

## Rendering Flow

The wrapper's render flow is deliberately direct. Defaults are resolved by parameter destructuring, then all four values are passed to the strip.

```mermaid
flowchart TD
    Start["Receive Video Teasers And Options"] --> Resolve["Resolve Title And Boolean Defaults"]
    Resolve --> Delegate["Render VideoBitesStrip"]
    Delegate --> Filter["Strip Applies Publication Filter When Enabled"]
    Filter --> Sort["Strip Sorts The In-Scope Items"]
    Sort --> Surface["Strip Renders Cards Or Loading Skeleton"]
```

The last three stages are behavior of `VideoBitesStrip`, not behavior implemented in `VideoBitesDisplay`. This separation allows the compatibility wrapper to remain stable while the strip evolves.

## Delegated Strip Behavior

The delegated `VideoBitesStrip` currently provides the runtime display behavior:

1. It filters to teasers whose `published` value is truthy when `filterPublished` is enabled.
2. It sorts the resulting items with its configured comparator, which defaults to newest creation time first.
3. It renders a loading skeleton while the surrounding loading scope is active.
4. Otherwise, it renders a horizontally arranged card surface with optional automatic scrolling, pause-on-hover behavior, and navigation chevrons.
5. It warms the first video origin so the first hover preview can begin more quickly.
6. It renders each item through `VideoBiteCard`.

Because `VideoBitesDisplay` does not expose the strip's newer options, callers that need strip-specific controls should migrate to `VideoBitesStrip` directly rather than extending this shim.

## Component Interaction

Each strip card receives the item and interaction context from the strip. The card owns the media preview and optional source-content navigation, while the strip owns collection-level interaction such as active-card tracking and scrolling.

```mermaid
sequenceDiagram
    participant Caller as Frontend Call Site
    participant Display as VideoBitesDisplay
    participant Strip as VideoBitesStrip
    participant Card as VideoBiteCard
    participant Preview as Video Preview Surface

    Caller->>Display: Provide bites and optional display props
    Display->>Display: Apply compatibility defaults
    Display->>Strip: Forward bites, title, filterPublished, showTitle
    Strip->>Strip: Filter and sort in-scope bites
    Strip->>Card: Render each bite with strip interaction context
    Card->>Preview: Provide URL, poster, active state, and clone state
    Preview-->>Card: Render poster or playback preview
    Card-->>Caller: Expose card content and optional navigation
```

The card interaction model is responsive to input type. Pointer users can activate a preview on hover; touch users use a deliberate activation step before navigation. The compatibility wrapper does not alter this behavior.

## Data Model

The display accepts `VideoTeaser` values. The most relevant fields for this module are:

| Field | Role In The Display Surface |
| --- | --- |
| `url` | Playback source and stable strip item identity. |
| `title` | Optional card title and accessible navigation label fallback. |
| `thumbnail_url` | Optional poster used before video playback. |
| `published` | Determines inclusion when publication filtering is enabled. |
| `created_at` | Used by the strip's default newest-first ordering. |
| `href` | Optional source-content destination when supported by the broader card contract. |
| `profile` | Optional author or host presentation data when supplied by the strip caller. |

The teaser model also carries fields used by upstream ingestion and editorial workflows, such as `id`, `source_url`, `featured`, `featured_at`, `source`, clip offsets, confidence, and viral rationale. The compatibility wrapper treats these as opaque data and forwards the complete teaser objects to the strip.

## Publication And Ordering Semantics

By default, `filterPublished` is `true`. As a result, an item with `published` unset or false is excluded by the delegated strip. Set `filterPublished` to `false` when the caller intentionally needs to display the complete input collection, such as an editorial or preview context.

The wrapper does not impose ordering. The delegated strip applies its default creation-time comparator unless a direct `VideoBitesStrip` caller supplies another comparator. Therefore, changing the input order alone should not be treated as a stable way to control the rendered order when the default strip behavior is active.

## Loading And Empty States

Loading behavior is owned by the delegated strip. When its loading scope is active, the strip returns a skeleton surface and uses the configured title and heading visibility. When loading is complete, the strip renders the filtered and sorted cards.

The compatibility wrapper does not define a separate empty-state component or message. The resulting behavior for an empty or fully filtered collection is consequently determined by the current `VideoBitesStrip` implementation.

## Accessibility And Interaction

The wrapper itself adds no DOM structure beyond the delegated component. Accessibility behavior comes from the strip and card layers, including:

- Previous and next labels for strip navigation controls.
- A card hit layer for source-content navigation when a target exists.
- An accessible fallback label based on the teaser title or generic source-content text.
- Keyboard focus activation for card previews.
- Clone-card marking so repeated strip items do not create duplicate accessible content.
- Touch behavior that avoids immediate navigation on the first preview tap.

Consumers should provide meaningful teaser titles and valid navigation targets where available. The wrapper should not be modified to introduce competing links or controls.

## Dependency Relationships

```mermaid
flowchart TD
    Display["VideoBitesDisplay"] --> Props["VideoBitesDisplayProps"]
    Props --> Teaser["VideoTeaser"]
    Display --> Title["DEFAULT_VIDEO_BITES_TITLE"]
    Display --> Strip["VideoBitesStrip"]
    Strip --> Card["VideoBiteCard"]
    Card --> Shared["Video Bites Shared Types And Helpers"]
    Card --> Preview["Video Hover Preview"]
    Card --> Hit["Card Hit Layer"]
    Strip --> Warmup["Video Warmup Hook"]
```

The source file imports only the teaser type, the default title, and the strip component. Other relationships in the diagram describe the strip's delegated runtime composition rather than direct imports from the compatibility wrapper.

## Migration Guidance

`VideoBitesDisplay` is deprecated. New code should use `VideoBitesStrip` directly so it can access the unified strip API and avoid extending a scheduled-for-deletion shim.

A migration should preserve the existing values first:

```tsx
<VideoBitesStrip
  bites={bites}
  title={title}
  filterPublished={filterPublished}
  showTitle={showTitle}
/>
```

After migration, callers may adopt strip-specific capabilities such as automatic-scroll configuration, card sizing, custom sorting, skeleton sizing, header content, section navigation, and bite navigation callbacks. Those options should be added at the direct strip call site, not to `VideoBitesDisplay`.

The wrapper is scheduled for deletion in the next library minor release after the hub migration's consumer grep gate confirms that no call sites remain. Until that gate passes, avoid adding features, state, or new props to this module.

## Operational Considerations

- The module is a client component and must remain usable from client-rendered React call sites.
- The published component comes from `@flamingo-stack/openframe-frontend-core`; application behavior depends on the version consumed by the frontend.
- The wrapper is intentionally transparent, so visual changes generally belong in `VideoBitesStrip`, `VideoBiteCard`, or their shared video modules.
- Teaser URLs should remain stable because the strip uses the raw URL for item identity and card keys in its collection surface.
- Thumbnail URLs are optional; the delegated preview surface can fall back to the video's first frame when no thumbnail is available.

## Source Reference

- [Video Bites Display source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-bites-display.tsx)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)
