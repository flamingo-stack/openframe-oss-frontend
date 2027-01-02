# Chat List Empty State

## Purpose

The Chat List Empty State module provides consistent empty-list presentation for chat navigation surfaces. It is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and consumed at runtime by this repository's web application.

The module covers two related concerns:

- `ChatListEmptyState` renders the centered visual state used by the Current Chats rail and Chat Archive page.
- `ListEmptyState` standardizes the distinction between a genuinely empty list and a list that has no results because search or filters are active.

The chat-specific component is intentionally presentational. It does not fetch conversations, inspect chat state, clear filters, or create a conversation. Its caller owns those decisions and supplies the icon, copy, density, and optional styling.

## Source Files

- [`chat-list-empty-state.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-list-empty-state.tsx) — `ChatListEmptyState` and `ChatListEmptyStateProps`.
- [`list-empty-state.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/list-empty-state.tsx) — `ListEmptyState`, `ListEmptyStateCopy`, and `ListEmptyStateProps`.

## Architecture Overview

The module has a small presentation layer and delegates generic empty-state semantics to the shared `EmptyState` component when a list is searchable or filterable.

```mermaid
flowchart TD
    ChatRail["Current Chats rail"] --> ChatEmpty["ChatListEmptyState"]
    ArchivePage["Chat Archive page"] --> ChatEmpty
    ChatEmpty --> Icon["Caller-supplied muted icon"]
    ChatEmpty --> Copy["Title and optional description"]
    ChatEmpty --> Density["Default or compact density"]

    FilteredList["Searchable or filterable list"] --> ListEmpty["ListEmptyState"]
    ListEmpty --> Decision{{"Filtered result?"}}
    Decision -->|"Yes"| SearchState["EmptyState search variant"]
    Decision -->|"No"| GenericState["EmptyState generic variant"]
    SearchState --> Clear["Clear filters callback"]
    GenericState --> OptionalAction["Optional create or navigation action"]
```

`ChatListEmptyState` and `ListEmptyState` solve different layers of the problem. The former defines the visual geometry and density of chat-list placeholders. The latter defines interaction semantics for filtered misses versus truly empty collections. They can be used independently or composed by a higher-level list when both concerns are needed.

## Chat List Empty State

### Component Contract

`ChatListEmptyState` accepts the following props:

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `icon` | `ReactNode` | Yes | Centered, muted glyph. The caller sizes it to 24px by default or 20px in compact mode. |
| `title` | `ReactNode` | Yes | Primary title line. It uses `text-h4` by default and `text-shell-body` in compact mode. |
| `description` | `ReactNode` | No | Secondary caption below the title. It uses `text-h6`; it is omitted when not supplied. |
| `density` | `'default' \| 'compact'` | No | Selects layout, spacing, color, icon box size, and title typography. Defaults to `default`. |
| `className` | `string` | No | Appended to the root class list through the shared `cn` utility. |

The component returns a root `div` that fills the available list space with `flex-1`, uses a column layout, and centers its content both vertically and horizontally. This allows the parent list to decide the available height while keeping the empty-state alignment stable.

### Default Density

Default density is intended for the broader chat archive surface and similar full-size list panels:

- Uses a 24px icon container through `size-6`.
- Applies large system spacing between the icon and copy through `--spacing-system-l`.
- Adds `--spacing-system-l` inset padding.
- Uses the secondary text color token `text-ods-text-secondary`.
- Renders the title with `text-h4`.
- Renders the optional description with `text-h6`.

### Compact Density

Compact density is intended for the three-column chat shell's Current Chats list:

- Uses a 20px icon container through `size-5`.
- Uses the extra-small system spacing token `--spacing-system-xsf`.
- Does not add its own inset padding; the surrounding list caption supplies that context.
- Uses `text-ods-text-panel-secondary`.
- Renders the title with `text-shell-body`.
- Adds the same extra-small spacing between title and description.

The density switch changes layout and typography rather than content. Callers can use the same title, description, and icon source across surfaces while adapting the component to the surrounding shell.

### Rendering Flow

```mermaid
flowchart LR
    Props["ChatListEmptyState props"] --> DensityCheck{{"density is compact?"}}
    DensityCheck -->|"Yes"| CompactLayout["20px icon, shell body, panel secondary text"]
    DensityCheck -->|"No"| DefaultLayout["24px icon, h4 title, secondary text, inset padding"]
    CompactLayout --> OptionalDescription["Render description when supplied"]
    DefaultLayout --> OptionalDescription
    OptionalDescription --> CenteredRoot["Centered flex-1 root"]
```

### Layout and Styling Responsibilities

The component owns structural classes that are required for the empty state to behave correctly inside a list:

- `flex-1` makes the state grow into the space left by the list.
- `min-h-0` prevents the flex child from imposing an unnecessary minimum height.
- `items-center justify-center text-center` centers both the content block and its text.
- `shrink-0` on the icon wrapper prevents the icon from collapsing when space is constrained.
- `cn` merges density-specific classes and the caller's `className`.

The component does not create an icon, translate copy, or infer whether the list is filtered. Those are explicit caller responsibilities.

## Searchable and Filterable Lists

### `ListEmptyState` Contract

`ListEmptyState` provides a reusable decision point for lists with search or filter controls.

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `isFiltered` | `boolean` | Yes | Selects the filtered-miss branch when true. |
| `filtered` | `ListEmptyStateCopy & { clearText?: string }` | Yes | Supplies filtered-miss title, description, and optional clear-button text. |
| `onClearFilters` | `() => void` | Yes | Resets every search and filter owned by the list. |
| `empty` | `ListEmptyStateCopy & { ctaText?: string; onCtaClick?: () => void; ctaHref?: string }` | Yes | Supplies genuine-empty copy and an optional action. |

`ListEmptyState` always renders the shared `EmptyState` component. This prevents individual lists from implementing inconsistent empty and filtered states.

### Filtered-Miss Branch

When `isFiltered` is true, the component renders:

- `EmptyState` with `type="search"`.
- The title and description from `filtered`.
- A secondary CTA.
- The supplied `filtered.clearText`, or `Clear filters` when no custom label is supplied.
- `onClearFilters` as the CTA handler.

This branch treats an empty result as a reversible query state rather than evidence that the underlying collection has no records.

### Genuine-Empty Branch

When `isFiltered` is false, the component renders:

- `EmptyState` with `type="generic"`.
- The title and description from `empty`.
- A CTA only when `ctaText` and either `onCtaClick` or `ctaHref` are both present.
- The optional click handler or link destination supplied by the caller.

The explicit `hasCta` check is important: a genuinely empty list with no action does not accidentally receive a default button from `EmptyState`.

## State and Data Flow

This module has no internal state, effects, network requests, subscriptions, or persistence. The normal data flow is:

```mermaid
sequenceDiagram
    participant List as "Chat or list container"
    participant Empty as "Empty state component"
    participant User as "User"

    List->>Empty: Supply copy, icon, density, and callbacks
    Empty->>User: Render centered empty or filtered-miss state
    User->>List: Select clear, create, or navigation action
    List->>Empty: Re-render with updated list state
```

For `ChatListEmptyState`, the callback step is usually absent because the component itself has no CTA. For `ListEmptyState`, callbacks are passed through to `EmptyState` and invoked by the parent-owned action flow.

## Accessibility and Content Guidance

The module leaves semantic content and icon accessibility decisions to the caller because `icon` and copy are arbitrary React nodes. Integrators should:

- Provide concise, meaningful title and description text.
- Ensure a decorative icon is not announced redundantly, or provide an accessible label when the icon conveys information not present in the copy.
- Keep the clear-filters action explicit for filtered misses.
- Provide a genuine-empty CTA only when the surrounding product flow can complete that action.
- Preserve the distinction between “no records exist” and “the current query found no records.”

The component's text alignment and centered layout support narrow chat rails, but callers remain responsible for copy length and localization suitability.

## Integration Guidance

Use `ChatListEmptyState` when the surface is specifically a chat list and the desired result is a centered icon, title, and optional caption. Choose `density="compact"` for the constrained Current Chats rail and the default density for a larger archive-style panel.

Use `ListEmptyState` when a list owns search or filter state and needs a consistent reset action. Its `onClearFilters` callback should reset all relevant query inputs, not only one visible filter.

Do not put data loading or error handling into this module. A loading skeleton, transport failure, and empty collection represent different states and should be selected by the parent container before rendering an empty state.

## Dependency Boundary

The source package is `@flamingo-stack/openframe-frontend-core`, consumed by OpenFrame OSS Frontend at the pinned package URL recorded for this repository. The chat-specific implementation imports only React's `ReactNode` type and the shared `cn` class-name utility. The generic list implementation imports the shared `EmptyState` component.

This means the module is presentation-focused and has a narrow dependency boundary:

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["openframe-frontend-core"]
    CorePackage --> ChatState["ChatListEmptyState"]
    CorePackage --> ListState["ListEmptyState"]
    ChatState --> ClassNames["cn utility"]
    ListState --> Empty["EmptyState"]
```

## Operational Considerations

- The module does not determine whether a chat list is empty. The parent must derive that condition from its own chat or archive data.
- The module does not distinguish loading from empty. Render a loading state until the parent has enough information to establish that the collection is empty.
- `className` is additive, so callers can extend the root styling, but density-specific classes remain part of the component's visual contract.
- The icon wrapper defines the intended icon footprint; callers should pass an icon already sized for the selected density.
- The generic list helper's default clear-button label is part of its behavior and should be overridden when product copy requires a different localized label.

## Source Artifact

The components documented here come from the OpenFrame OSS Library source tree and are assembled into the frontend through the `@flamingo-stack/openframe-frontend-core` artifact. Refer to the verified source links above for implementation details and change history.
