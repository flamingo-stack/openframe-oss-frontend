# Shared Dev Section

The Shared Dev Section module is the reusable presentation and interaction layer for OpenFrame development-center surfaces. It is published by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application. The module provides a consistent page shell, section heading, source-attribution line, search and status filtering, URL synchronization, loading treatment, and reusable record-row chrome for roadmap, delivery, release, ticket, and future development-center views.

The implementation is supplied by the OpenFrame OSS Library at version `0.0.977` through the package preview dependency used by this repository. The source files are:

- [`dev-card-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-card-row.tsx)
- [`dev-section-page.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-section-page.tsx)
- [`dev-section-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-section-view.tsx)

## Purpose And Scope

Shared Dev Section separates development-center concerns into three layers:

1. **Page composition**: `DevSectionPage` mounts a complete standalone or embedded page and supplies the canonical title, subtitle, back action, list body, and FAQ surface.
2. **Section controls**: `DevSectionView` reads the section registry, renders optional heading and source attribution, owns search and status-filter controls, and writes their state to the URL.
3. **Record presentation**: `DevCardRowContent` provides aligned title, metadata, description, badge, and skeleton layout that callers can place inside a static row or an interactive control.

The module deliberately keeps record-specific behavior outside the shared layer. Callers provide list bodies, badge content, loading markers, navigation behavior, and any section-specific actions.

## Architecture Overview

```mermaid
flowchart TD
    Registry["OPENFRAME_DEV_SECTIONS registry"] --> Page["DevSectionPage"]
    Registry --> View["DevSectionView"]
    Page --> Layout["PageLayout and PageShell"]
    Page --> View
    View --> Sync["PageDataSyncProvider"]
    View --> Controls["SearchInput and StatusFilterComponent"]
    View --> List["Section-specific list body"]
    Controls --> Url["URL search and filter parameters"]
    Url --> List
    List --> Row["DevCardRowContent"]
    Row --> Badges["Caller-supplied badges"]
    Row --> Skeleton["Aligned loading skeleton"]
    View --> Source["PageDataSyncRow"]
    Page --> Faq["SharedPageFaq"]
```

`OPENFRAME_DEV_SECTIONS` is the configuration boundary. A section key selects the hero copy, search parameter, filter parameter, filter options, and mirrored-source statement. `DevSectionPage` and `DevSectionView` both resolve their behavior from that registry, which keeps full-page and tabbed presentations consistent.

## Component Responsibilities

| Component | Responsibility | Main Consumers Of Its Output |
| --- | --- | --- |
| `DevSectionPage` | Composes a full development-center page, including layout, title, back navigation, section view, and FAQ | Route-level page components and embedded hosts |
| `DevSectionView` | Renders heading and controls, synchronizes search and filter state with the URL, and hosts the list body | Roadmap, delivery, release, ticket, and help-center surfaces |
| `DevCardRowContent` | Renders aligned record text and caller-provided badges, or an equivalent loading skeleton | Delivery cards, ticket cards, and future development-center row types |
| `DevCardRowContentProps` | Defines the neutral row contract, including metadata, fallback copy, badges, loading, and `data-*` markers | Row implementations and list loading instrumentation |
| `DevSectionPageProps` | Defines page composition and embedding options | Standalone and application-shell integrations |
| `DevSectionViewProps` | Defines section selection, list content, optional controls, and heading ownership | Tabbed and full-page integrations |

Detailed component documentation is available in:

- [Dev Card Row](dev_card_row.md)
- [Dev Section Page](dev_section_page.md)
- [Dev Section View](dev_section_view.md)

## Page Composition

`DevSectionPage` is the page-level factory. It accepts an `OpenframeDevSectionKey` and resolves the corresponding section metadata from `OPENFRAME_DEV_SECTIONS`. The page-specific list is passed as `children`, so the shared wrapper does not need to know how records are fetched, paginated, selected, or opened.

The normal standalone composition is:

```mermaid
flowchart TD
    Shell["PageShell"] --> PageLayout["PageLayout"]
    PageLayout --> Title["Title and subtitle"]
    PageLayout --> Back["Optional back button"]
    PageLayout --> Section["DevSectionView"]
    Section --> ListBody["Page-specific list body"]
    PageLayout --> Faq["SharedPageFaq"]
```

### Standalone And Embedded Modes

The `shell` prop controls ownership of the outer page container:

- With `shell={true}`, the component renders the library's `PageShell`, including its own main region, background, maximum width, and spacing contract. This is appropriate for marketing or hub surfaces that do not already have an application shell.
- With `shell={false}`, the component renders only the `page-shell-content` padding box. This avoids nesting another main region when the host application already provides the page container, such as an application layout.

Both modes consume the host page-shell custom properties, so spacing remains consistent across embedding contexts.

### Title And Back Navigation

The page routes its title and subtitle through the canonical `PageLayout` title block. This prevents a duplicate heading when `DevSectionView` is configured with `showHeading={false}`. Callers can override the registry hero copy with `title` and `subtitle`.

The back-button contract is intentionally small:

- Omitted configuration defaults to a `Back to home` action targeting `/`.
- An object can override the label and destination.
- `false` removes the back button entirely.
- Navigation is performed through the library's router shim, which keeps the component usable in supported host environments.

## Section Controls And URL State

`DevSectionView` owns the controls shared by all development-center sections. It reads the selected section's search and filter configuration, then preserves the host pathname and unrelated query parameters while changing only the relevant keys.

```mermaid
sequenceDiagram
    participant User
    participant Controls as "DevSectionView controls"
    participant Router
    participant List
    User->>Controls: Enter search text
    Controls->>Router: Replace search parameter without scrolling
    Router->>List: Render with updated URL
    List->>List: Read parameter and refetch or filter
    User->>Controls: Select status
    Controls->>Router: Replace filter parameter without scrolling
    Router->>List: Render with updated URL
```

### Search Behavior

When a section has search configuration:

- The input is initialized from the current URL parameter.
- Typing changes local input state without changing the URL on every keystroke.
- Submitting commits a trimmed value with `router.replace` and preserves scroll position.
- Clearing the input commits immediately, removing the search parameter.
- Clearing also removes any configured companion parameters, such as a record drawer parameter that should not survive an empty search.
- If the URL changes externally through tab navigation or browser history, the controlled input is synchronized during render so stale text does not flash for a frame.

When no search configuration exists, no search input is rendered and the list receives no artificial search contract.

### Filter Behavior

When a section has filter configuration, `StatusFilterComponent` receives the registry's options and current value. Selecting the default value removes the parameter from the URL; selecting another value sets it. This keeps default state represented by a clean URL and makes deep links shareable.

The list body is responsible for consuming the resulting URL parameters. `DevSectionView` does not fetch records or impose a data model on the list.

### Optional Pre-Control Slot

`preControls` is rendered between the heading or source-attribution row and the search/filter controls. It is intended for section-specific entry actions, such as an action to open a new ticket. The shared view provides the spacing container; callers should not add compensating vertical margins.

## Source Attribution And Data Synchronization

The selected registry entry provides a `mirrored` value describing where the displayed records are mirrored from. `DevSectionView` supplies that value to `PageDataSyncProvider` and renders `PageDataSyncRow`:

- With `showHeading={true}`, the source line is placed in the section heading row.
- With `showHeading={false}`, the source line is rendered independently below the host's title.

This allows a full-page host to use the unified `PageLayout` title while retaining the same data-origin statement used by compact or tabbed views.

## Record Row Layout

`DevCardRowContent` standardizes the internal geometry of development-center rows without controlling the row's outer interaction. Its layout has two columns on wider content sizes and stacks vertically on smaller surfaces:

- **Text column**: a two-line-clamped title, a single-line uppercase subtitle, and a three-line-clamped description.
- **Badge column**: a caller-owned vertical stack of badges.
- **Fallback description**: `No description provided` by default, with an override for ticket or delivery-specific copy.
- **Outer interaction**: supplied by the caller, which may wrap the content in a static container or a button.

Fixed minimum-height text blocks keep neighboring rows aligned even when titles or descriptions have different lengths. The component accepts arbitrary `data-*` markers and forwards them to the rendered content root, allowing list instrumentation to work in both loaded and loading states.

## Loading State Design

Loading is handled at row level rather than selected by the parent list. `DevCardRowContent` enters its skeleton state when either the loading scope is active or the explicit `loading` prop is true.

The skeleton preserves the loaded row's geometry:

- A full-width title bar mirrors the title block.
- A half-width subtitle bar mirrors the metadata line.
- Three description bars mirror the description block.
- A loading status badge preserves the right-column footprint.
- The same loading markers are forwarded to the skeleton root.

This design avoids layout shift when records arrive and lets a list render loading rows through its own row abstraction. It also means a list can use the same loading instrumentation and row dimensions before and after data resolution.

## Extension Points

The module is designed for additive section growth:

1. Add a section entry to `OPENFRAME_DEV_SECTIONS` with hero, search, filter, and mirrored-source configuration.
2. Mount `DevSectionPage` from a route-level page, or mount `DevSectionView` inside an existing layout when a full page wrapper is not appropriate.
3. Supply the section-specific list body as `children`.
4. Use `DevCardRowContent` for row alignment and supply the badges required by that record type.

No new control implementation is required for a section that follows the existing search and status-filter contract. Likewise, row-specific actions remain local to the caller instead of becoming conditional branches in shared layout code.

## Runtime Relationships

The module assembles library primitives rather than implementing lower-level behavior itself:

- `PageShell` and `PageLayout` provide page containment, title treatment, and back-button presentation.
- `SearchInput` provides the input surface while `DevSectionView` owns URL commit semantics.
- `StatusFilterComponent` provides status selection from registry-defined options.
- `PageDataSyncProvider` and `PageDataSyncRow` communicate record provenance.
- `TextLineSkeleton`, `StatusBadge`, and the loading-scope utilities provide stable loading presentation.
- The `OPENFRAME_DEV_SECTIONS` registry supplies section-specific copy and parameter names.

These dependencies all come from the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository at the pinned package-preview version documented above.

## Design Invariants

Maintainers should preserve the following invariants when changing this module:

- A section's controls and its list must share the registry's parameter keys.
- Search and filter updates must preserve unrelated query parameters and avoid scroll jumps.
- Empty search must clear configured companion parameters.
- Full-page usage must not render a duplicate heading.
- `shell={false}` must not introduce a nested main region.
- Loaded rows and skeleton rows must retain the same geometry and list markers.
- Badge composition and record behavior must remain caller-owned.
- Development-center surfaces should use the shared row chrome rather than recreating title, metadata, description, or loading alignment locally.
