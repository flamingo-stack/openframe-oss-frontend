# Features Entity Tag Badges

The Features Entity Tag Badges module provides the shared OpenFrame presentation for an entity's associated tags. It renders a responsive row of `StatusBadge` components, optionally turns badges into filtered-list links, and supplies a loading representation that preserves the expected row shape.

The module is implemented by `EntityTagBadges` in the OpenFrame Frontend Core library and is consumed at runtime by this repository's web application. Its source is [entity-tag-badges.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/entity-tag-badges.tsx).

## Purpose And Scope

Features Entity Tag Badges centralizes the product-wide tag display rules for entities that expose a flat `entity_tags` association array. It is responsible for:

- Removing invalid associations that do not have a tag name.
- Rendering tag labels in uppercase using the shared card-style status badge.
- Supporting both read-only badges and badges that navigate to a tag-filtered list.
- Applying a maximum number of displayed tags and a responsive phone layout.
- Showing `+N` overflow badges for tags omitted from the visible row.
- Rendering width-aware loading skeletons inside an active loading scope.
- Reusing one exported badge skin so other tag-shaped UI can match the same design.

The module does not fetch tags, mutate associations, or define tag-management behavior. It receives already hydrated data and focuses on presentation and navigation composition.

## Architecture Overview

Features Entity Tag Badges is a small presentation boundary around shared library primitives. The application supplies tag data and optional layout or navigation parameters. The component selects the loaded or loading branch, then delegates individual visual badges to `StatusBadge`.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Entity["EntityTagBadges"]
    Entity --> Loading["Loading Scope"]
    Entity --> Status["StatusBadge"]
    Entity --> Link["Next Link"]
    Entity --> Types["TagAssoc Type"]
    Loading --> LoadingItems["LoadingItems"]
```

### Runtime Ownership

The component belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The frontend application supplies the host-specific `basePath`, tag associations, and sizing choices. The library owns the rendering contract, responsive constants, badge skin, and loading behavior.

The consuming application also uses the shared `cn` utility to merge wrapper, item, and badge classes. No application-specific API client or state store is accessed by this component.

## Core Component

### EntityTagBadges

`EntityTagBadges` is a client-side React component with the following inputs:

| Input | Type | Behavior |
| --- | --- | --- |
| `tags` | `TagAssoc[] \| null` | Flat tag association data. Missing or null values are treated as an empty list. |
| `basePath` | `string` | When present, tags with a slug link to `${basePath}?tags=${slug}` using SPA navigation. |
| `max` | `number` | Maximum number of tag associations rendered in the wider layout. `null` or `undefined` means no cap; zero renders no tag badges and negatives clamp to zero. |
| `skeletonCount` | `number` | Number of loading tag boxes when no `max` is supplied. Defaults to `ENTITY_TAG_BADGES_SKELETON_COUNT`. |
| `skeletonItemClassName` | `string` | Optional sizing class for loading badge labels, useful when the host's typical labels are longer or shorter. |
| `className` | `string` | Additional classes applied to the row wrapper. |

The `TagAssoc` shape comes from the shared blog types and contains a required `tag_id`, with optional `id`, `name`, and `slug` values. Although the component accepts the association type used by blog entities, the display logic is generic and only requires a non-empty `name` to render a badge.

## Rendering Model

The loaded branch follows a predictable sequence:

1. Read the loading-scope state.
2. If loading, render a skeleton row and stop.
3. Filter out nullish associations and associations without a name.
4. Return nothing when no valid associations remain.
5. Calculate the wider-layout limit and the phone-specific limit.
6. Render visible tags as links when both `basePath` and `slug` are available.
7. Render otherwise as non-interactive badges.
8. Add one or two responsive overflow badges when tags are omitted.

```mermaid
flowchart TD
    Start["EntityTagBadges receives props"] --> LoadingCheck{"Loading scope active?"}
    LoadingCheck -->|"Yes"| Skeleton["Render tag skeleton row"]
    LoadingCheck -->|"No"| Filter["Keep associations with a name"]
    Filter --> Empty{"Any valid tags?"}
    Empty -->|"No"| Nothing["Render nothing"]
    Empty -->|"Yes"| Limit["Calculate visible and phone limits"]
    Limit --> Render["Render visible StatusBadge items"]
    Render --> LinkCheck{"Base path and slug present?"}
    LinkCheck -->|"Yes"| Linked["Wrap badge in filtered-list link"]
    LinkCheck -->|"No"| Plain["Render read-only badge"]
    Linked --> Overflow["Render responsive overflow badge"]
    Plain --> Overflow
```

### Empty And Invalid Data

The component applies this predicate before rendering:

- The association itself must be truthy.
- The association must contain a truthy `name`.

Invalid entries do not contribute to the visible count or to overflow. If filtering removes every entry, the component returns `null`, so it produces no empty wrapper or placeholder in the loaded state.

### Label And Key Selection

Each visible label is converted to uppercase before it is passed to `StatusBadge`. React keys are selected in this order:

1. `tag.tag_id`
2. `tag.id`
3. `tag.slug`
4. `tag.name`

This prioritizes stable association identifiers while retaining fallbacks for partially populated data.

## Responsive Display And Overflow

The row uses a wrapping flex layout with consistent spacing. The wider-layout visible set is determined by `max`:

- Without `max`, every valid tag is eligible for display.
- With `max`, only the first `max` valid tags are eligible.
- Negative values are treated as zero.
- The wider-layout overflow count is the number of valid tags beyond the visible set.

Capped rows also apply `ENTITY_TAG_BADGES_PHONE_CAP`, currently `2`, to phone-width layouts. Tags after the phone limit are hidden below the medium content breakpoint and become visible from that breakpoint upward. The phone layout has its own overflow count because it can omit more tags than the wider layout.

```mermaid
flowchart LR
    All["Valid tag associations"] --> Wide["Apply max when supplied"]
    Wide --> WideShown["Wider-layout badges"]
    Wide --> WideOverflow["Wider-layout +N"]
    WideShown --> Phone["Apply phone cap of two for capped rows"]
    Phone --> PhoneShown["Phone-visible badges"]
    Phone --> PhoneOverflow["Phone-visible +N"]
```

When the phone and wider layouts omit the same number of tags, one overflow badge is rendered. When they differ, the component renders a phone-only overflow badge below the breakpoint and a wider-layout overflow badge from the breakpoint upward. The overflow badge uses the same card skin and secondary text color.

## Loading State

Loading is controlled by the shared `useLoadingScope` context rather than by the presence or absence of `tags`. While the scope is active, the component does not inspect or filter the supplied tag data.

For an uncapped row, the skeleton renders `skeletonCount` tag boxes. The default is `ENTITY_TAG_BADGES_SKELETON_COUNT`, currently `3`. For a capped row, the skeleton renders `max` tag boxes plus one overflow-shaped skeleton. This lets the loading row approximate the host's expected wrapping layout instead of collapsing to a generic spinner.

Each skeleton badge:

- Uses `StatusBadge` with `loading` enabled.
- Uses the `card` variant.
- Preserves the tag border treatment.
- Defaults to an eight-character width represented by `w-[8ch]`.
- Can use `skeletonItemClassName` to model a host-specific label width.

The overflow skeleton uses a compact `w-5` width to represent a two-digit `+N` count. Loading items are not hidden at phone widths; the skeleton intentionally keeps the requested count stable at every breakpoint.

```mermaid
sequenceDiagram
    participant Host as "Host Component"
    participant Scope as "Loading Scope"
    participant Badges as "EntityTagBadges"
    participant Items as "LoadingItems"
    participant Status as "StatusBadge"
    Host->>Scope: "Activate loading state"
    Host->>Badges: "Render with layout props"
    Badges->>Scope: "Read useLoadingScope()"
    Scope-->>Badges: "Loading is true"
    Badges->>Items: "Request skeleton count"
    Items->>Status: "Render loading card badge boxes"
    Badges->>Status: "Render optional overflow skeleton"
```

## Navigation Behavior

A badge is interactive only when both conditions are true:

- `basePath` is supplied.
- The association has a `slug`.

The resulting destination is formed as `${basePath}?tags=${tag.slug}` and is passed to `next/link`. This provides client-side navigation to the host's filtered list. A tag without a slug remains a plain, read-only badge even if `basePath` is present.

Interactive badges add a pointer cursor, a color transition, and an accent-colored border on hover. Non-interactive badges use the same base skin without the interactive classes.

The component does not URL-encode the slug or merge existing query parameters. Hosts should provide a suitable base path and slug format for the target filtered-list route.

## Visual Contract

`TAG_BADGE_CLASS` is exported as the canonical tag skin:

- Card-colored background through `bg-ods-card`.
- Border through `border-ods-border`.
- Rounded, uppercase heading-style presentation supplied by `StatusBadge`.

The local `BADGE_CLASS` alias ensures that the component and its overflow badges use the same skin. The exported constant also allows other tag-shaped surfaces, such as an FAQ section badge, to reuse the exact visual treatment rather than defining a parallel style.

The layout contract is also centralized:

- `TAG_ROW_CLASS` defines a full-width wrapping row with centered items and a gap.
- `TAG_ITEM_CLASS` defines each item as an inline flex box.
- `PAST_PHONE_CAP_CLASS` hides capped-row items below the medium content breakpoint.
- `ENTITY_TAG_BADGES_PHONE_CAP` defines the phone cap.
- `ENTITY_TAG_BADGES_SKELETON_COUNT` defines the default uncapped skeleton size.

## Data Flow And Dependencies

The module has no network or persistence edge. Its data flow is entirely from a host-rendered association list to a visual row and, for interactive tags, a navigation destination.

```mermaid
flowchart TD
    Data["Hydrated entity_tags associations"] --> Normalize["Filter missing names"]
    Normalize --> Count["Calculate max and phone limits"]
    Count --> Labels["Uppercase tag names"]
    Labels --> Badge["StatusBadge card variant"]
    Count --> Destination["Build basePath and tags query"]
    Destination --> NextLink["next/link navigation"]
    Scope["LoadingScope context"] --> Skeleton["LoadingItems and loading StatusBadge"]
```

The direct implementation dependencies are:

| Dependency | Role |
| --- | --- |
| `TagAssoc` | Describes hydrated tag associations. |
| `cn` | Combines wrapper, item, and badge class names. |
| `LoadingItems` | Repeats skeleton badge boxes. |
| `useLoadingScope` | Selects the loading branch. |
| `StatusBadge` | Supplies the shared badge rendering and loading skin. |
| `next/link` | Provides client-side navigation for slugged tags. |

## Integration Guidance

Use Features Entity Tag Badges when a host already has a flat association array and needs consistent tag presentation. A typical integration should:

1. Pass the entity's hydrated tag associations through `tags`.
2. Omit `basePath` for informational detail views.
3. Supply `basePath` when a tag should navigate to a filtered list.
4. Set `max` when the host needs a bounded row.
5. Tune `skeletonItemClassName` only when the host's typical label lengths materially change wrapping.
6. Place the component inside the same loading scope used by the surrounding entity content.

Avoid duplicating the badge class, overflow logic, phone cap, or skeleton implementation in host components. Those behaviors are deliberately centralized here so entity pages remain visually and behaviorally consistent.

## Operational Considerations

### Accessibility

`StatusBadge` remains the visual primitive for both loaded and loading states. Interactive tags are rendered through `next/link`, making the filtered destination available as a normal navigable link. Non-interactive tags are rendered as spans because they do not represent an action.

The skeleton wrapper is marked `aria-hidden`, preventing loading geometry from being announced as entity content. The loaded branch has no separate empty-state announcement because no valid tags results in no rendered content.

### Layout Stability

The component treats tags as a read list and marks individual items with `data-loading-item`. Skeleton sizing and item counts are chosen to approximate the loaded row's wrapping behavior. Hosts with unusual label lengths can provide a sizing class rather than changing the shared renderer.

### Query Construction

The navigation URL is intentionally simple and uses a `tags` query parameter. If a host route requires additional query state, it should construct an appropriate `basePath` before rendering or provide a route integration that preserves that state. This component itself does not merge query strings.

## Testing And Maintenance Focus

Changes to this module should preserve the following cases:

- Null, empty, and name-less association arrays render nothing when loaded.
- Names are displayed in uppercase.
- Stable key fallbacks remain available for partial associations.
- `max` distinguishes an omitted cap from zero and negative values.
- Phone and wider overflow counts can differ for capped rows.
- Slugged tags link only when `basePath` is supplied.
- Tags without slugs remain non-interactive.
- Loading mode does not render loaded tags.
- Uncapped and capped skeleton rows use their respective counts.
- Custom skeleton sizing affects badge width without replacing row layout classes.
- The exported tag skin remains identical for component and overflow badges.

## Summary

Features Entity Tag Badges is the single shared renderer for OpenFrame entity tag chips. It combines normalized association data, responsive limits, optional filtered navigation, and layout-aware loading placeholders around the shared `StatusBadge` primitive. Keeping these rules in the OpenFrame Frontend Core library prevents individual entity surfaces from drifting in styling, overflow behavior, or loading geometry.
