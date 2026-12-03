# List Empty State

The List Empty State module provides the shared empty-state behavior for searchable and filterable lists in OpenFrame. It distinguishes a filtered search miss from a genuinely empty list, then delegates the visual treatment and CTA rendering to the shared `EmptyState` component.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is run by this repository's `apps/web` application. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/list-empty-state.tsx).

## Purpose And Scope

List Empty State standardizes the two outcomes that occur after a list query completes:

- **Filtered miss:** the underlying list may contain records, but the active search or filters exclude every record. The user receives a search icon, filtered-result copy, and a secondary action that clears the list's filters.
- **Genuinely empty list:** no search or filter is narrowing the list, and the list has no records. The user receives a generic icon, empty-list copy, and an optional primary action such as creating the first record.

The component does not fetch data, own filter state, infer whether filters are active, or perform list mutations. The parent list owns those responsibilities and supplies the current state plus callbacks.

## Module Architecture

List Empty State is a small adapter around the shared Empty State presentation component. Its value is the consistent decision boundary and CTA policy, rather than a separate visual system.

```mermaid
flowchart TD
    ParentList["Searchable or Filterable List"] --> State["List State and Filter Ownership"]
    State --> ListEmpty["ListEmptyState"]
    ListEmpty --> Decision{{"isFiltered?"}}
    Decision -->|"yes"| SearchMode["EmptyState type search"]
    Decision -->|"no"| GenericMode["EmptyState type generic"]
    SearchMode --> SearchAction["Secondary Clear Filters Action"]
    GenericMode --> EmptyAction["Optional Primary Empty-List Action"]
```

### Dependency Relationship

The module depends on the `EmptyState` component in the same published frontend-core library. `ListEmptyState` supplies explicit content and CTA behavior so `EmptyState` does not need to choose a path-sensitive default action for list-specific cases.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Package["openframe-frontend-core"]
    Package --> ListEmpty["ListEmptyState"]
    ListEmpty --> Empty["EmptyState"]
    Empty --> UI["Icon, Copy, and Button Surface"]
```

## Core Components

### ListEmptyStateCopy

`ListEmptyStateCopy` is the shared copy shape used for both list outcomes:

| Property | Type | Description |
| --- | --- | --- |
| `title` | `string` | Heading shown above the description. |
| `description` | `string` | Explanatory text shown below the heading. |

The type intentionally keeps copy caller-controlled. Different list domains can explain what is missing without changing the shared presentation logic.

### ListEmptyStateProps

`ListEmptyStateProps` defines the complete input contract:

| Property | Type | Description |
| --- | --- | --- |
| `isFiltered` | `boolean` | Indicates that search or filters are narrowing the list. |
| `filtered` | `ListEmptyStateCopy & { clearText?: string }` | Copy and optional label for the filtered-miss action. |
| `onClearFilters` | `() => void` | Callback that resets every search and filter owned by the list. |
| `empty` | `ListEmptyStateCopy & { ctaText?: string; onCtaClick?: () => void; ctaHref?: string }` | Copy and optional action for a genuinely empty list. |

The `empty` CTA is considered valid only when `ctaText` is accompanied by either `onCtaClick` or `ctaHref`. This prevents an empty list from accidentally exposing `EmptyState`'s path-sniffed default action.

### ListEmptyState

`ListEmptyState` is the exported render component. It performs three tasks:

1. Selects the filtered or genuinely empty presentation from `isFiltered`.
2. Maps the selected state to the appropriate `EmptyState` type and CTA variant.
3. Passes the parent-owned action or link through without owning navigation or filter state.

## Rendering And Data Flow

The parent list first resolves its data and filter state. Once it decides to render an empty result, it passes the state into List Empty State. The component then produces one of two stable render paths.

```mermaid
sequenceDiagram
    participant List as Parent List
    participant LES as ListEmptyState
    participant ES as EmptyState
    participant User as User

    List->>List: Resolve records and active filters
    List->>LES: Render with isFiltered, copy, and callbacks
    alt Filtered miss
        LES->>ES: Render search type and secondary clear action
        ES-->>User: Show filtered-miss message
        User->>ES: Select clear action
        ES->>List: Invoke onClearFilters
        List->>List: Reset owned search and filter state
    else Genuinely empty
        LES->>ES: Render generic type and validated optional CTA
        ES-->>User: Show empty-list message
        opt Empty-list CTA is configured
            User->>ES: Select CTA
            ES->>List: Invoke onCtaClick or follow ctaHref
        end
    end
```

## State Selection Rules

### Filtered Miss

When `isFiltered` is `true`, the component always renders:

- `EmptyState` with `type="search"`.
- The title and description from `filtered`.
- A CTA whose label is `filtered.clearText`, or `Clear filters` when no custom label is supplied.
- `onClearFilters` as the CTA handler.
- `ctaVariant="secondary"`.

This branch always exposes the reset action because a filtered miss is treated as recoverable list state rather than absence of data.

### Genuinely Empty List

When `isFiltered` is `false`, the component renders:

- `EmptyState` with `type="generic"`.
- The title and description from `empty`.
- A CTA only when `empty.ctaText` and either `empty.onCtaClick` or `empty.ctaHref` are present.
- The supplied click callback or link when configured.

If no valid CTA is supplied, `showCTA` is `false`. This explicit choice is important because `EmptyState` can otherwise generate a context-sensitive default action from its `type` and current route.

```mermaid
flowchart TD
    Start["List Result Is Empty"] --> Filtered{{"Search or Filter Active?"}}
    Filtered -->|"yes"| FilteredCopy["Use filtered.title and filtered.description"]
    FilteredCopy --> ClearLabel["Use clearText or Clear filters"]
    ClearLabel --> Secondary["Render Secondary Clear Action"]
    Filtered -->|"no"| EmptyCopy["Use empty.title and empty.description"]
    EmptyCopy --> HasAction{{"CTA Text and Handler or Link?"}}
    HasAction -->|"yes"| Primary["Render Optional Primary Action"]
    HasAction -->|"no"| NoAction["Render Without CTA"]
```

## CTA And Navigation Semantics

### Filter Reset

`onClearFilters` is deliberately supplied by the parent. The callback should reset every search and filter that the list owns, while preserving unrelated page state when appropriate. List Empty State does not inspect the URL or decide which filter keys to remove.

### Empty-List Action

An empty-list action can be either:

- `onCtaClick`, for an in-place operation such as opening a create form or drawer.
- `ctaHref`, for a navigation link such as opening a creation route or contact page.

The component passes both values to `EmptyState`, which gives link mode precedence when `ctaHref` is present. The empty-list branch does not assign a default CTA, so lists that have no natural next step remain action-free.

## Integration Contract

A parent list should follow this pattern conceptually:

```tsx
<ListEmptyState
  isFiltered={hasActiveFilters}
  filtered={{
    title: 'No devices match these filters',
    description: 'Try changing the search or filter values.',
  }}
  onClearFilters={resetDeviceFilters}
  empty={{
    title: 'No devices yet',
    description: 'Connect a device to begin managing this fleet.',
    ctaText: 'Add a device',
    onCtaClick: openAddDevice,
  }}
/>
```

The example illustrates the contract only: the list remains responsible for determining `hasActiveFilters`, implementing `resetDeviceFilters`, and defining the empty-list action.

## Accessibility And Responsive Behavior

List Empty State inherits the semantic and responsive behavior of `EmptyState`:

- The title is rendered as a level-two heading.
- The description is rendered as supporting paragraph text.
- Actions use the shared button implementation, including keyboard interaction and focus styling.
- The search and generic states use distinct icons to communicate whether the issue is filtering or absence of records.
- The layout centers the icon, copy, and action and expands its vertical spacing at the medium content breakpoint.

Because the action is rendered by the shared component, callers should provide concise, action-oriented CTA text and descriptive copy rather than recreating buttons around List Empty State.

## Runtime Boundaries

| Concern | Owner |
| --- | --- |
| Fetching records | Parent list or its data layer |
| Determining whether filters are active | Parent list |
| Clearing search and filters | Parent callback passed as `onClearFilters` |
| Deciding whether an empty-list CTA exists | `ListEmptyState` validation of `empty` CTA fields |
| Rendering icons, heading, description, and buttons | Shared `EmptyState` component |
| Navigating through a link CTA | Shared `EmptyState` button/link surface and the supplied `ctaHref` |

## Operational Considerations

- Use `isFiltered=true` only when the active query or filters are responsible for the zero-result outcome.
- Keep `onClearFilters` aligned with all filter controls owned by the list; partial resets create a misleading empty state.
- Provide both `ctaText` and an action target for the empty branch. Text without a callback or link intentionally produces no CTA.
- Prefer `ctaHref` for declarative navigation and `onCtaClick` for local UI actions.
- Do not duplicate the filtered-versus-empty branching in individual list pages; use this module to preserve consistent icon, button, and copy behavior.

## Summary

List Empty State is the reusable policy layer for empty searchable lists. It converts a single boolean state into either a recoverable filtered-miss experience or a deliberately actioned genuinely empty experience, while delegating visual rendering to `EmptyState`. The result is consistent behavior across OpenFrame list surfaces without coupling the shared component to any particular list's data, URL, or domain actions.
