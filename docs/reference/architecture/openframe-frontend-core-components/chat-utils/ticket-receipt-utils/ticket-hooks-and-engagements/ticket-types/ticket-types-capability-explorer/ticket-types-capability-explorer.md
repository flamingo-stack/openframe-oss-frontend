# Ticket Types Capability Explorer

## Overview

The Ticket Types Capability Explorer is a reusable responsive interface for presenting the jobs that a product can perform. In the OpenFrame OSS Frontend, the module is consumed from the pinned `@flamingo-stack/openframe-frontend-core` package supplied by the OpenFrame OSS Library.

The module is implemented by `CapabilityExplorer` and its supporting public types in the library source file [capability-explorer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/capability-explorer.tsx). The host application supplies capability data, labels, the selected capability, navigation state, avatars, and the product screen for each capability.

At a high level, the module:

- Displays capability jobs with titles, icons, captions, badges, introductions, highlights, examples, screens, and optional footers.
- Uses a vertical tablist and fixed-height detail panel at the content-lg breakpoint and above.
- Uses a swipeable card carousel below the content-lg breakpoint.
- Preserves the host's selected capability through `activeId` and `onActiveChange`.
- Provides accessible keyboard navigation for the wide layout.
- Provides loading skeletons for both responsive layouts without requiring the host to duplicate loading markup.
- Delegates screen rendering to the host through `renderScreen`, allowing each capability to show its real product surface.

## Module Boundary and Ownership

The module is presentation-oriented. It does not fetch capability data, interpret URLs, or decide which capability is selected. The host owns those concerns and passes the resulting state into `CapabilityExplorer`.

The package boundary is:

- **Consuming application:** OpenFrame OSS Frontend.
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Pinned package source:** OpenFrame OSS Library, using the package preview version recorded by the repository ecosystem metadata.
- **Source of the explorer:** `openframe-frontend-core/src/components/features/capability-explorer.tsx`.

The module also uses shared library primitives for responsive breakpoints, loading scopes, icons, avatars, buttons, truncation, and snap carousels. Those primitives remain implementation details of the library; the host integrates through the explorer's props rather than reaching into its internal layout.

## Architecture Overview

```mermaid
flowchart TD
    Host["OpenFrame OSS Frontend host"] -->|"items, labels, activeId"| Explorer["CapabilityExplorer"]
    Host -->|"renderScreen(item, options)"| Screen["Capability product screen"]
    Explorer -->|"wide viewport"| Tabs["Vertical capability tablist"]
    Explorer -->|"narrow viewport"| Carousel["Snap carousel cards"]
    Explorer -->|"loading state"| Skeleton["Responsive loading skeleton"]
    Explorer --> Shared["Shared frontend primitives"]
    Shared --> Breakpoint["Content breakpoint hook"]
    Shared --> Loading["Loading scope and skeletons"]
    Shared --> Controls["Buttons, icons, avatars, truncation"]
```

## Public API

### `CapabilityExplorerItem`

`CapabilityExplorerItem` is the host-owned data model for one capability.

| Field | Type | Purpose |
|---|---|---|
| `id` | `string` | Stable identity used by `activeId` and selection callbacks. |
| `title` | `string` | Capability name shown in the list, card, and detail panel. |
| `iconName` | `string` optional | Icons-v2 name used for the capability tile. |
| `intro` | `string` | Short explanation of what the capability does. |
| `highlights` | `readonly string[]` optional | Short benefits; at most the first three are rendered. |
| `caption` | `string` optional | Secondary line such as what the capability is built on. |
| `badge` | `ReactNode` optional | Host-provided mark beside the title. |
| `example` | object or `null` optional | Request and outcome example, with optional requester and responder identity. |
| `footer` | `ReactNode` optional | Host-provided line pinned beneath the product screen. |

The `example` object contains `request` and `outcome`, plus optional `requester` and `responder` parties. Each party can provide a name, note, avatar or agent mark, and a loading state for its name.

### `CapabilityExplorerLabels`

Labels provide accessible and contextual copy without hard-coding host terminology into the component:

- `list` names the capability list for assistive technology.
- `requester` and `responder` name the two example turns.
- `requesterNote` and `responderNote` add secondary context to those turns.
- `previous` and `next` label carousel controls.

### `CapabilityExplorerProps`

The required integration props are:

- `items`: ordered capability records.
- `labels`: accessible and example-specific labels.
- `activeId`: currently selected item id.
- `onActiveChange`: callback invoked when the user selects another item.
- `renderScreen`: callback that renders the selected item's product screen. It receives `{ compact: true }` for mobile cards and `{ compact: false }` for the wide detail panel.

Optional props include default requester and responder marks, `loading`, `skeletonCount`, deprecated `fold`, and `className`.

## Responsive Presentation

The component calls `useContentLgUp()` to select one of two layouts. When the breakpoint cannot yet be determined, it renders the skeleton so server and client layout decisions do not briefly duplicate or shift the content.

### Wide Layout

The wide layout is a two-column fixed-height region:

1. A vertically scrollable `role="tablist"` containing one row per capability.
2. A detail panel containing the active title, introduction, up to three highlights, an optional example, the rendered screen, and an optional footer.

The active tab receives the `id` generated by `capabilityTabId(item.id)`. This deliberately differs from the capability's own id because the host owns the page anchor that links to a capability section. The panel uses `aria-labelledby` to connect itself to the active tab.

The panel's layout constants keep transitions stable between capabilities:

- Overall panel height: `824px`.
- Intro and example region: `256px`.
- Product screen region: `420px`.
- Optional footer region: `52px`.
- Capability list column: up to `360px`.
- Example column: up to `380px`.

### Narrow Layout

The narrow layout uses `SnapCarousel` and renders every item as an equal-height card. Each card includes:

1. Capability icon, title, and optional caption or badge.
2. A three-line-clamped introduction.
3. The compact product screen from `renderScreen`.
4. The optional request-and-outcome example.
5. The optional footer aligned to the bottom of the card.

Cards use an `86%` basis so the next card can peek into view and communicate horizontal navigation. Carousel focus follows the item whose id matches `activeId`.

## Interaction and Navigation

### Controlled Selection

Selection is controlled by the host. Clicking a wide-layout tab calls `onActiveChange(item.id)`. On narrow screens, the carousel receives the active item index and brings that card into view.

This allows the host to synchronize the explorer with URL hashes or other application state without the component owning routing. The component does not add an anchor to the capability row because the host's page anchor must remain the target of external links.

### Keyboard Support

The wide tablist handles:

- `ArrowDown`: select the next capability, wrapping to the first.
- `ArrowUp`: select the previous capability, wrapping to the last.
- `Home`: select the first capability.
- `End`: select the last capability.

After a keyboard selection, the corresponding tab receives focus. Non-selected tabs use roving `tabIndex` values: the selected item is `0`, and other items are `-1`.

### Carousel Behavior

`SnapCarousel` owns narrow-layout movement, previous and next controls, item focus, and its standard autoplay policy. The explorer passes the current item index as `focusIndex` and uses each item's id as its stable key.

## Loading Behavior

Loading is resolved from either the explicit `loading` prop or the surrounding `useLoadingScope()` context. While loading, the component renders `CapabilityExplorerSkeleton` instead of partially populated content.

The skeleton intentionally draws both possible layouts:

- The narrow card carousel is present under the narrow-layout CSS rule.
- The wide tablist and panel are present under the wide-layout CSS rule.
- CSS determines which layout is visible after the viewport is known.
- `skeletonCount` controls the number of placeholder jobs; the default is eight.
- The outer `LoadingRegion` announces `Loading capabilities` unless an ancestor loading scope already announces the request.

This strategy preserves dimensions while the capability query resolves. The loaded and loading versions share the same major frames, including panel, card, example, icon, text, and screen regions.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host page"
    participant Explorer as "CapabilityExplorer"
    participant Screen as "Host screen renderer"
    participant User as "User"

    Host->>Explorer: items, activeId, labels, renderScreen
    Explorer->>Explorer: Choose wide tabs or narrow carousel
    Explorer->>Screen: renderScreen(active item, compact mode)
    Screen-->>Explorer: Product screen node
    User->>Explorer: Select capability
    Explorer->>Host: onActiveChange(item.id)
    Host->>Explorer: Updated activeId
    Explorer->>Screen: Render newly active screen
```

## Accessibility Design

The module provides accessibility semantics for both layouts:

- The wide list is a vertical tablist with tabs and one tabpanel.
- The active tab is associated with the panel through `aria-controls` and `aria-labelledby`.
- Carousel labels and previous or next labels are supplied by the host through `CapabilityExplorerLabels`.
- Example requester and responder names are rendered as text rather than relying only on avatars.
- Loading names use text skeletons while marks use host-compatible avatar skeletons.
- Decorative and informative behavior remains under the host's control because badges, footer content, and avatar nodes are supplied as React nodes.

## Rendering Contracts for Hosts

### Screen Renderer

The screen renderer is the main extension point. It should render the product surface represented by the capability and honor the `compact` option:

- `compact: true` is used inside a narrow card and should fit the card's constrained screen region.
- `compact: false` is used in the wide panel and can render the full-width product surface.

The explorer does not inspect or transform the returned node. The host is responsible for ensuring that the screen is safe to render in both sizes and that any screen-specific loading state is coordinated with the capability data.

### Stable Item Identity

Each item id must be unique and stable across renders. The id is used for selection, tab ids, carousel keys, and active-index lookup. Duplicate or changing ids can cause focus to move to the wrong capability or cause the carousel to reuse the wrong card.

### Host-Owned Anchors

If a page links to a capability section, the host should place its anchor on the section heading or surrounding page content. The explorer creates only the tab id through `capabilityTabId`; it intentionally does not claim the capability id as an in-component anchor.

## Empty and Invalid Selection States

An empty `items` array renders nothing. When `activeId` does not match an item, the wide layout safely falls back to index zero. The host should still keep `activeId` synchronized with the supplied item set so URL state and visible state remain consistent.

An item without `example`, `highlights`, `caption`, `badge`, or `footer` remains valid. The wide intro expands to use the available top-row width when no example is supplied, while optional content is omitted without leaving interactive gaps.

## Performance and Layout Stability

The implementation favors stable geometry over content-dependent resizing:

- Fixed panel and card heights prevent the page from jumping as the selected capability changes.
- Text is truncated or line-clamped to fit those regions.
- The screen renderer is called only for the active wide item or each narrow card rendered by the carousel.
- Skeleton counts can match the host query limit, reducing layout changes when data arrives.
- Loading scopes prevent each child surface from independently replacing the explorer frame.

## Related Library Primitives

The explorer assembles the following primitives from the same `@flamingo-stack/openframe-frontend-core` artifact:

- `useContentLgUp` for the content breakpoint.
- `SnapCarousel`, `SnapCarouselControls`, and `SnapCarouselSlide` for narrow responsive behavior.
- `useLoadingScope`, `LoadingRegion`, and `LoadingItems` for loading coordination.
- `EntityIcon`, `Chevron02RightIcon`, and `CheckIcon` for capability and state marks.
- `AgentAvatar` and `SquareAvatar` for example-party loading and identity states.
- `Button` for accessible wide-layout tabs and carousel-compatible controls.
- `TruncateText` and text skeleton components for fixed-height copy.

These are internal assembly dependencies of the library implementation. Consumers should use the explorer's public props rather than importing its internal layout constants.

## Source Reference

The authoritative implementation and public component contracts are maintained in the OpenFrame OSS Library source file [capability-explorer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/capability-explorer.tsx). The OpenFrame OSS Frontend consumes this implementation through `@flamingo-stack/openframe-frontend-core` rather than defining a second local explorer.