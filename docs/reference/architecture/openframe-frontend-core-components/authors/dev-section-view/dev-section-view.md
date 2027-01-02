# Dev Section View

The Dev Section View module provides the shared control surface for OpenFrame development-center lists. It renders the section heading, optional pre-control content, URL-backed search and filter controls, data-sync status, and the page-specific list body supplied through `children`.

The component is defined in the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. Its canonical implementation is [`dev-section-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/dev-section/dev-section-view.tsx).

## Purpose and Scope

Dev Section View standardizes the chrome shared by development-center sections rather than implementing any section's record-fetching logic. It supports the following configured surfaces:

- Development Roadmap
- Bug-fixes & Enhancements
- Product Releases
- Help Center tickets
- Onboarding Guides, through host-provided controls because that section uses custom search and dynamic pills

The component receives a section key and resolves presentation and URL behavior from the `OPENFRAME_DEV_SECTIONS` registry. The list body remains a caller-owned child. This separation gives every section the same URL contract while allowing each list to fetch, render, paginate, and report its own records.

## Architecture Overview

```mermaid
flowchart TD
    HostPage["Host Page"] --> DevView["Dev Section View"]
    Registry["OPENFRAME DEV SECTIONS Registry"] --> DevView
    DevView --> Heading["Section Heading"]
    DevView --> Search["List Search Bar"]
    DevView --> Filter["Status Filter Component"]
    DevView --> SyncProvider["Page Data Sync Provider"]
    SyncProvider --> SyncRow["Page Data Sync Row"]
    DevView --> ListBody["Page Specific List Body"]
    ListBody --> UrlParams["URL Search Parameters"]
    Search --> UrlParams
    Filter --> UrlParams
```

At the center is `DevSectionView`. The registry supplies section metadata, search configuration, filter configuration, and whether records are mirrored. The view owns controls and URL mutation. The list body owns interpretation of the resulting parameters and record presentation.

## Public API

### `DevSectionViewProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `sectionKey` | `OpenframeDevSectionKey` | Yes | Selects the section configuration from `OPENFRAME_DEV_SECTIONS`. |
| `preControls` | `ReactNode` | No | Content placed between the heading and search or filter controls. Useful for host-specific forms or custom controls. |
| `children` | `ReactNode` | Yes | The page-specific list body. It reads the URL parameters written by Dev Section View. |
| `showHeading` | `boolean` | No | Defaults to `true`. Set to `false` when the host already renders the page title. |

The component does not expose callbacks for search or filter changes. Those interactions are intentionally internal so all configured sections use the same URL behavior.

## Section Configuration

`OPENFRAME_DEV_SECTIONS` is a registry keyed by the section key. Each entry provides:

- `href`: the section route.
- `navigator`: short title and description for navigation surfaces.
- `hero`: the destination title and description.
- `mirrored`: whether the records originate from another system and should display sync status.
- `search`: placeholder, URL parameter key, and optional companion parameters to clear.
- `filter`: label, URL parameter key, default value, and available options.

The registry currently configures the main development-center sections as follows:

| Section | Search | Filter | Mirrored Data |
| --- | --- | --- | --- |
| Roadmap | `Search roadmap items...` | Status | Yes |
| Delivery | `Search tasks...` | Type | Yes |
| Releases | `Search releases...` | Status | No |
| Onboarding | Host-provided custom search | Host-provided dynamic pills | No |
| Tickets | `Search your tickets...` | Status | No |

Onboarding deliberately sets both local controls to `null`. Its host supplies a custom RAG-backed search and dynamic section pills through `preControls`. This keeps Dev Section View's local text-search contract separate from controls whose options depend on fetched content.

## Rendering Structure

The rendered structure is a data-sync provider containing a vertical layout:

1. A `SectionHeading` and inline `PageDataSyncRow` when `showHeading` is enabled.
2. A standalone `PageDataSyncRow` when the host owns the heading.
3. The optional `preControls` slot.
4. A search and filter control group when either control is configured.
5. The caller-provided list body.

```mermaid
flowchart TD
    Provider["Page Data Sync Provider"] --> HeadingChoice{{"Show heading?"}}
    HeadingChoice -->|"Yes"| HeadingWithSync["Section Heading with Inline Sync Row"]
    HeadingChoice -->|"No"| SyncOnly["Standalone Sync Row"]
    HeadingWithSync --> PreControls["Optional Pre-controls"]
    SyncOnly --> PreControls
    PreControls --> ControlsChoice{{"Search or filter configured?"}}
    ControlsChoice -->|"Yes"| Controls["Search and Filter Group"]
    ControlsChoice -->|"No"| Children["List Children"]
    Controls --> Children
```

## URL Contract

The component treats the browser query string as the shared state boundary between controls and lists. It reads the current path and query parameters through the repository's embed shims, then replaces the current URL without scrolling.

### Search Parameters

When a search is submitted:

1. The existing query string is copied into a new `URLSearchParams` instance.
2. A non-empty value is written to the configured search parameter.
3. An empty value removes the search parameter.
4. Empty search also removes every key in `clearParamKeys`.
5. The router replaces the current URL with the updated query string and `{ scroll: false }`.

The companion-key behavior supports deep links that represent one logical context with multiple parameters. For example, the tickets configuration can clear a ticket-opening parameter when its search context is cleared, preventing a stale drawer or record selection from surviving a reset.

### Filter Parameters

When a filter changes:

- Selecting the configured default value removes the filter parameter from the URL.
- Selecting any other value writes that value to the filter parameter.
- The router replaces the URL without scrolling.

Removing the default value keeps the canonical URL concise and means that an absent filter parameter has the same meaning as the section's default option.

```mermaid
sequenceDiagram
    participant User
    participant Controls as Dev Section View Controls
    participant Router
    participant List as List Children
    User->>Controls: Submit search or choose filter
    Controls->>Controls: Copy current query parameters
    Controls->>Controls: Set or remove configured parameter
    Controls->>Router: Replace URL without scrolling
    Router-->>Controls: New search parameters
    Controls-->>List: Render with updated URL contract
    List->>List: Read parameters and refetch records
```

## Search Behavior

Dev Section View passes three values to `ListSearchBar`:

- `placeholder`: the configured input hint.
- `search`: the current value read from the URL, or an empty string.
- `onSearch`: the internal submit handler that writes the URL parameter.

`ListSearchBar` keeps its input synchronized with the URL value. It trims submitted text before Dev Section View handles it. The basic Dev Section View configuration does not provide a suggestion source, so the component acts as a local search control while the list determines how the query is applied to records.

A URL change made by another part of the application is therefore reflected back into the input on the next render. This is important for browser navigation and deep links.

## Filter Behavior

When a section provides a filter, Dev Section View passes the configured options to `StatusFilterComponent` as a new array. The selected value comes from the URL when present, otherwise from the configured default value. The control reports changes through the internal handler, which preserves unrelated query parameters while updating only the filter key.

Although the shared control is named `StatusFilterComponent`, the registry also uses it for non-status classifications such as Delivery's task type. The option labels and values remain section-owned configuration.

## Data Synchronization State

`PageDataSyncProvider` wraps the entire view with the section's `mirrored` flag. This allows the list body to report where its records are mirrored from while the shared view places the resulting status line beside or below the heading.

- With `mirrored: true`, the sync line is stated and loading can be represented while the list reports its source.
- With `mirrored: false`, the sync line is optional. A host-authored list does not remain blocked if it never reports synchronization state.
- With `showHeading: true`, `PageDataSyncRow` is rendered inline as the heading action.
- With `showHeading: false`, the row is rendered separately because the host owns the title layout.

This design prevents each section from implementing its own loading and synchronization chrome while preserving the distinction between mirrored and host-authored data.

## Host Integration Modes

### Compact Tabbed Mode

A tabbed host can render Dev Section View with its default `showHeading` value. The view supplies the section `h2`, inline sync row, controls, and list body.

### Full-Page Mode

`DevSectionPage` uses the host's unified page layout for the title and description, then renders Dev Section View with `showHeading={false}`. In this mode, Dev Section View contributes the controls, sync row, and list without duplicating the page title.

The `preControls` slot is available in both modes. It is appropriate when a host needs an entry action or custom control surface above the list, such as a ticket-creation form or onboarding-specific search controls.

```mermaid
flowchart LR
    TabHost["Tabbed Host"] -->|"showHeading true"| SharedView["Dev Section View"]
    FullHost["Dev Section Page"] -->|"showHeading false"| SharedView
    SharedView --> SearchFilter["Shared Search and Filter Chrome"]
    SharedView --> List["Section List"]
    FullHost --> PageTitle["Unified Page Title and Description"]
```

## Component Interaction Details

### `SectionHeading`

When `showHeading` is true, the section's configured hero title is passed to `SectionHeading` with colon punctuation. The sync row is supplied as the heading action, keeping the source-state message aligned with the section title.

### `ListSearchBar`

The search input is controlled by the URL-derived `currentSearch` value. Submissions are routed through Dev Section View rather than directly to the list, which centralizes query-string preservation and companion-parameter cleanup.

### `StatusFilterComponent`

The filter receives the URL-derived selection and the immutable registry options. Its change callback updates only the configured filter parameter and retains other query parameters.

### `PageDataSyncProvider` and `PageDataSyncRow`

The provider establishes synchronization state for the complete section. The row exposes that state in the appropriate location depending on whether Dev Section View renders its own heading.

### `children`

The child list is deliberately opaque to Dev Section View. It should read the configured URL parameters with the same parameter names used by the registry and refetch or filter its records when those values change. This keeps the shared view independent of the data source and list implementation.

## State and Data Flow

```mermaid
flowchart TD
    Registry["Section Registry"] --> Config["Search and Filter Configuration"]
    Config --> InitialState["Initial Values from URL or Defaults"]
    InitialState --> Controls["Rendered Controls"]
    Controls --> Submit["User Interaction"]
    Submit --> QueryUpdate["URL Query Update"]
    QueryUpdate --> InitialState
    QueryUpdate --> List["List Reads Query Parameters"]
    List --> Sync["List Reports Data Source"]
    Sync --> Provider["Page Data Sync Provider"]
    Provider --> SyncRow["Sync Status Row"]
```

The URL is the durable state boundary. The registry supplies defaults and parameter names, controls update the URL, and lists consume the URL. No local state in Dev Section View is used to coordinate list fetching.

## Invariants and Design Decisions

- **One control implementation:** Search and filter chrome is not duplicated across development-center pages.
- **Preserve unrelated query parameters:** Search and filter changes start from the complete current query string.
- **Canonical defaults:** Selecting a filter's default removes its parameter rather than writing a redundant value.
- **Safe search reset:** Clearing a search also clears explicitly configured companion parameters.
- **No scroll jump:** URL updates use router replacement with scrolling disabled.
- **Host-owned titles:** `showHeading` prevents duplicate headings in full-page layouts.
- **Host extension point:** `preControls` supports controls that cannot use the registry's local search and static filter model.
- **List-owned data behavior:** The view does not fetch, transform, paginate, or render records.
- **Mirroring-aware status:** The registry controls whether synchronization status is required or optional.

## Operational Considerations

### Deep Links

A deep link should use the configured parameter keys. The list and controls will initialize from those values, making a copied URL reproduce the same search and filter context. If a deep link includes a companion parameter, add it to `clearParamKeys` so clearing the search removes the entire linked context.

### Adding a Section

To add a section to the shared view:

1. Add a typed entry to `OPENFRAME_DEV_SECTIONS`.
2. Define the route, navigator copy, hero copy, and mirroring behavior.
3. Add search and filter configuration when the standard controls apply.
4. Set either control to `null` when the host needs a custom implementation.
5. Ensure the list reads the configured parameter keys.
6. Decide whether the host should render the heading or delegate it to Dev Section View.

No new control orchestration should be added to individual lists unless the section's interaction model is intentionally outside the shared contract.

### Troubleshooting

| Symptom | Likely Cause | Check |
| --- | --- | --- |
| The input does not show the expected value | The URL key does not match the registry key | Compare the list's parameter name with the section's `search.paramKey`. |
| Clearing search leaves a stale record context | A linked parameter is not configured for cleanup | Add the key to `search.clearParamKeys`. |
| The filter appears selected but the list is unfiltered | The list is not reading the configured filter key or value | Verify the list's query parsing and option values. |
| Two titles appear on a full page | The host renders a title but Dev Section View still renders its heading | Pass `showHeading={false}`. |
| Sync status never settles | A mirrored list is not reporting its data source | Verify the child list participates in the page data-sync contract. |
| Onboarding controls are missing | The section intentionally has no standard search or filter | Supply custom controls through `preControls`. |

## Runtime and Dependency Context

This module is supplied by the OpenFrame OSS Library and consumed through the pinned frontend-core package used by OpenFrame OSS Frontend. The repository ecosystem records the following relevant dependency:

- `@flamingo-stack/openframe-frontend-core` from OpenFrame OSS Library at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The source implementation and its adjacent shared components therefore evolve in the library repository, while this application provides the host routes and concrete list bodies that compose the view.

## Summary

Dev Section View is the shared orchestration layer for development-center page chrome. It converts registry configuration into a consistent heading, synchronization status, search input, filter row, and list slot. Its most important contract is URL-based: controls write normalized query parameters, and child lists read those parameters to drive their own data operations. The result is consistent navigation behavior across roadmap, delivery, release, ticket, and extensible host-specific surfaces without coupling the view to any particular record backend.
