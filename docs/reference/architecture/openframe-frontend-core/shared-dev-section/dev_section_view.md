# Dev Section View

## Introduction

The Dev Section View module provides the shared client-side presentation and URL-state chrome for OpenFrame development-center sections. It is implemented by `DevSectionView` and its `DevSectionViewProps` contract in the OpenFrame Frontend Core library.

The component centralizes the controls that are common to roadmap, delivery, release, and ticket surfaces:

- Section-title rendering when the host needs a local heading.
- Search input state and URL-parameter updates.
- Status or type filter rendering and URL-parameter updates.
- Optional content inserted before the controls.
- Page-data synchronization messaging.
- A clean boundary for list content supplied through `children`.

The component is deliberately presentation- and state-focused. It does not fetch or render the records in the list. Instead, the page-specific list reads the URL parameters written by this component and decides how to query or filter its own data.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is [Dev Section View in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-section-view.tsx).

The module belongs to the `shared/dev-section` component family. Its sibling page wrapper, `DevSectionPage`, supplies full-page layout concerns, while card-row components supply list-row presentation. `DevSectionView` connects those surfaces without owning their page-specific data logic.

## Responsibilities And Boundaries

### Responsibilities

`DevSectionView` is responsible for:

1. Looking up section metadata from the `OPENFRAME_DEV_SECTIONS` registry.
2. Reading the current search and filter values from the browser URL.
3. Maintaining controlled input state for search text.
4. Committing search changes on submit, or immediately when the field is cleared.
5. Removing linked parameters when a configured search is cleared.
6. Committing filter changes through client-side router replacement.
7. Rendering the optional heading, pre-control slot, controls, and list body in a consistent layout.
8. Providing synchronization context to descendants through `PageDataSyncProvider`.

### Non-Responsibilities

The module does not:

- Fetch roadmap items, delivery tasks, releases, onboarding documents, or tickets.
- Define the available section metadata or filter options.
- Interpret the returned records.
- Render list rows or cards.
- Own full-page title, subtitle, shell, or back-navigation behavior.
- Implement onboarding's custom search and dynamic section pills when the registry disables local search and filtering.

## Architecture Overview

The component sits between a section registry, shared UI controls, router state, and a page-specific list body.

```mermaid
flowchart TD
    Registry["OPENFRAME_DEV_SECTIONS registry"] --> View["DevSectionView"]
    Router["Router and URL search parameters"] --> View
    View --> Heading["SectionHeading"]
    View --> Search["SearchInput"]
    View --> Filter["StatusFilterComponent"]
    View --> Sync["PageDataSyncProvider and PageDataSyncRow"]
    View --> List["Page-specific children"]
    List --> RegistryParams["Search and filter URL contract"]
```

The registry supplies the section-specific title, synchronization flag, search configuration, and filter configuration. The view supplies the controls and URL contract. The list remains responsible for consuming that contract.

## Component Contract

### `DevSectionViewProps`

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `sectionKey` | `OpenframeDevSectionKey` | Required | Selects a section in `OPENFRAME_DEV_SECTIONS`. |
| `preControls` | `ReactNode` | Omitted | Optional content rendered after the heading and before search or filter controls. |
| `children` | `ReactNode` | Required | Page-specific list or content body. |
| `showHeading` | `boolean` | `true` | Controls whether `DevSectionView` renders its own section heading. |

### Section Selection

`sectionKey` is used to retrieve one registry entry:

```typescript
const section = OPENFRAME_DEV_SECTIONS[sectionKey];
```

The selected entry provides the `hero.title` used by the local heading, the `mirrored` value used by page-data synchronization, and optional `search` and `filter` definitions.

### Pre-Control Slot

`preControls` is intended for an entry action or other host-owned surface that should appear between the heading and the controls. The slot is rendered as supplied and is not given additional control behavior by this module. The registry uses the same extension point for surfaces such as the Help Center's ticket-entry experience and onboarding's custom search controls.

Callers should not add top or bottom margin specifically to compensate for this slot. The surrounding column provides the shared spacing.

### Heading Visibility

When `showHeading` is `true`, the component renders `SectionHeading` with the configured section title and an inline `PageDataSyncRow` action. When it is `false`, it omits the duplicate heading and renders a non-inline `PageDataSyncRow` instead.

`DevSectionPage` uses `showHeading={false}` because the page wrapper owns the page title and subtitle through its unified page layout. This keeps the full-page route from rendering two titles while retaining the synchronization line.

## Registry-Driven Sections

The current registry entries establish these behaviors:

| Section | Mirrored | Search | Filter |
| --- | ---: | --- | --- |
| Roadmap | Yes | `search` parameter with a roadmap placeholder | Status options |
| Delivery | Yes | `search` parameter with a task placeholder | Type options |
| Releases | No | `search` parameter with a release placeholder | Release-status options |
| Onboarding | No | Disabled | Disabled; host supplies custom controls |
| Tickets | Yes | `search` parameter with a ticket placeholder | Ticket-status options |

The registry also configures a linked parameter for tickets. Clearing ticket search removes both the search parameter and the ticket drawer parameter, preventing a stale deep-link context from surviving after the search is cleared.

## URL State Model

The URL is the source of truth for committed search and filter values. The view reads it using `useSearchParams()` and updates it with `router.replace()` while preserving unrelated parameters.

```mermaid
flowchart LR
    Url["Current URL"] --> Read["useSearchParams"]
    Read --> ViewState["Rendered control state"]
    Input["User input"] --> Commit["Submit or filter change"]
    Commit --> Params["URLSearchParams copy"]
    Params --> Replace["router.replace without scroll"]
    Replace --> Url
    Url --> List["Page-specific list refetch or filter"]
```

### Search Parameters

When a search configuration exists:

- The current value is read from the configured `paramKey`.
- Non-empty submitted values are trimmed and stored under that key.
- Empty submitted values delete the search key.
- Configured `clearParamKeys` are also deleted when the search is cleared.
- The updated URL replaces the current URL without forcing a scroll reset.

Typing does not commit each keystroke. The controlled input updates locally and commits on submit. Clearing is an exception: when the value becomes an empty string and a committed search exists, the component immediately removes the search and linked parameters.

### Filter Parameters

When a filter configuration exists:

- The current value comes from its URL parameter.
- If no parameter exists, the filter uses its configured `defaultValue`.
- Selecting the default value removes the parameter from the URL.
- Selecting another value writes that value to the URL.
- The URL is replaced without scrolling.

Removing the default value keeps URLs shorter while preserving the same effective behavior.

## Search State Synchronization

The component has two related pieces of local state:

- `searchValue`: the controlled value displayed in `SearchInput`.
- `syncedSearch`: the last URL-derived search value used to detect external URL changes.

The initial state is lazily initialized from the current URL to avoid a first-render mismatch. During later renders, if the URL value changes underneath the component, the component synchronizes both local values with the URL-derived value. This covers tab changes, browser back and forward navigation, and changes made by another part of the page.

This synchronization is intentionally performed during rendering rather than in an effect. The implementation avoids a frame where the input could display the previous section's query after a URL-driven section change.

## Rendering Process

The rendering pipeline is a stable sequence with optional stages.

```mermaid
flowchart TD
    Start["Receive sectionKey and children"] --> Lookup["Read section registry entry"]
    Lookup --> Context["Create PageDataSyncProvider"]
    Context --> Layout["Create vertical layout"]
    Layout --> HeadingCheck{{"showHeading enabled?"}}
    HeadingCheck -->|"Yes"| Heading["Render SectionHeading and inline sync row"]
    HeadingCheck -->|"No"| SyncRow["Render standalone sync row"]
    Heading --> Slot["Render preControls when provided"]
    SyncRow --> Slot
    Slot --> ControlsCheck{{"Search or filter configured?"}}
    ControlsCheck -->|"Yes"| Controls["Render configured controls"]
    ControlsCheck -->|"No"| Children["Render children"]
    Controls --> Children
    Children --> Finish["Page-specific list owns records"]
```

The controls wrapper is rendered only when at least one of `search` or `filter` is configured. Therefore, sections such as onboarding can supply their own controls without an empty local controls container.

## Page-Data Synchronization

`PageDataSyncProvider` receives `section.mirrored`:

- Mirrored sections start in a state that expects a descendant list to report its synchronization source.
- Non-mirrored sections start without a required synchronization statement.
- `PageDataSyncRow` displays the resulting synchronization line.
- When the local heading is shown, the row is rendered inline with the heading action.
- When the local heading is hidden, the row is rendered as a separate element beneath the page-owned title area.

This lets the list report where its records are mirrored from without requiring the shared view to know how the list loads or transforms data.

## Interaction Flow

The following flow describes a typical search interaction and its effect on the list.

```mermaid
sequenceDiagram
    participant User
    participant View as DevSectionView
    participant Router
    participant List
    User->>View: Type a query
    View->>View: Update controlled searchValue
    User->>View: Submit the search
    View->>View: Trim and write the configured parameter
    View->>Router: Replace URL without scrolling
    Router-->>View: Expose updated search parameters
    Router-->>List: Expose the committed URL contract
    List->>List: Refetch or filter records
    List-->>User: Render matching section content
```

A filter interaction follows the same pattern, except selecting the default value deletes the filter parameter instead of writing `all` or another sentinel value.

## Integration With The Dev-Section Family

### Full-Page Routes

`DevSectionPage` wraps `DevSectionView` with page-level concerns:

- It selects the same section registry entry.
- It builds an optional back-button configuration.
- It renders the title and description through the unified page layout.
- It passes `showHeading={false}` to avoid a duplicate title.
- It forwards `preControls` for host-owned actions or alternate controls.
- It renders shared FAQ content after the view.
- It optionally supplies a page shell around the whole surface.

### Tabbed Development Center

A tabbed host can render `DevSectionView` with its default `showHeading={true}` behavior. In that mode, the view provides the compact section heading and keeps the search and filter controls adjacent to the list body.

### List Content

The `children` slot is intentionally opaque to `DevSectionView`. A list can report synchronization state through the surrounding provider and can read the URL using the same parameter names selected by its section configuration. This separation prevents every section from reimplementing search controls, filter pills, and URL replacement logic.

### Card Rows

`DevCardRowContent` is a sibling presentation component for individual development-center rows. It handles loading skeletons, titles, subtitles, descriptions, and right-side badges. It is not called directly by `DevSectionView`; a page-specific list may use it while supplying that list as `children`.

## Behavior Matrix

| Situation | Heading | Search | Filter | Sync row |
| --- | --- | --- | --- | --- |
| Default view with both configurations | Rendered | Rendered | Rendered | Inline with heading |
| `showHeading={false}` | Omitted | Rendered when configured | Rendered when configured | Separate row |
| Search-only section | Rendered according to `showHeading` | Rendered | Omitted | Rendered |
| Filter-only section | Rendered according to `showHeading` | Omitted | Rendered | Rendered |
| Onboarding registry entry | Rendered according to `showHeading` | Omitted locally | Omitted locally | Rendered |
| Empty search submission | Unchanged heading | Search key deleted | Preserved | Preserved |
| Empty ticket search | Unchanged heading | Search key deleted | Preserved | Preserved; ticket companion key also deleted |
| Default filter selected | Unchanged | Preserved | Filter key deleted | Preserved |

## Implementation Considerations

### Preserve Unrelated URL Parameters

Both search and filter handlers begin with a copy of the complete current query string. They modify only the parameters owned by the selected control. This is important for pages that carry additional state, such as a ticket drawer parameter.

### Avoid Fetching On Every Keystroke

The search field is controlled locally, but committed search state is URL-based. Consumers should treat the URL parameter as the query that is safe to use for fetching or expensive filtering.

### Treat Registry Configuration As Authoritative

The view does not infer section behavior from the section name. It uses the registry's search and filter objects, including placeholders, parameter keys, defaults, options, and linked clear keys. New sections should be configured through the registry rather than adding section-specific branches to this component.

### Keep List Logic In The Child

A child list should consume the URL contract and report its own data synchronization status where applicable. It should not duplicate the shared search or filter controls unless the section intentionally disables the local controls and supplies custom controls through `preControls`.

## Failure And Edge Cases

- If a section has no search configuration, search submission is ignored.
- If a section has no filter configuration, filter changes are ignored.
- Empty search input clears a previously committed search immediately.
- Search values are trimmed before being committed, so whitespace-only submissions clear the search.
- The input is resynchronized when the URL changes externally.
- The filter defaults to the registry's default value when its URL parameter is absent.
- A missing `PageDataSyncProvider` would make `PageDataSyncRow` render nothing, but `DevSectionView` always supplies the provider around its own content.

## Maintenance Guidance

When modifying this module:

1. Keep URL parameter names and default values in the section registry.
2. Preserve unrelated query parameters during router updates.
3. Maintain the distinction between local typing state and committed URL state.
4. Keep clearing behavior consistent with linked deep-link parameters.
5. Use `showHeading` for layout composition instead of adding duplicate title logic to callers.
6. Keep data fetching and record rendering in the `children` implementation.
7. Verify that any new control configuration has a corresponding consumer in the page-specific list.
8. Retain the no-scroll behavior of URL replacements unless the host explicitly requires navigation scrolling.

## Summary

Dev Section View is the shared interaction and layout boundary for OpenFrame development-center sections. Its registry-driven design gives roadmap, delivery, release, and ticket pages consistent search, filtering, heading, and synchronization behavior while allowing each list to own its data lifecycle. Full-page hosts can delegate title and shell presentation to `DevSectionPage`, while compact hosts can use the view's own heading. The result is one URL contract and one control implementation across multiple development-center surfaces.
