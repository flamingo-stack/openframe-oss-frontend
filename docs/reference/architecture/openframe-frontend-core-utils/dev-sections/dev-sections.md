# Dev Sections

The Dev Sections module is the shared metadata and URL-contract layer for OpenFrame's public development-center surfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the web application running in this repository.

The module keeps section navigation, hero copy, search behavior, filter behavior, record synchronization state, and deep-link conventions in one place. Its primary goal is to prevent the homepage navigator, destination-page chrome, list views, and ticket links from drifting apart.

## Module Scope

Dev Sections covers five development-center destinations:

- **Development Roadmap** at `/roadmap`
- **Bug-fixes & Enhancements** at `/bug-fixes-and-enhancements`
- **Product Releases** at `/releases`
- **Onboarding Guides** at `/onboarding-guides`
- **Help Center** at `/tickets`

The module is implemented by two source files from the OpenFrame OSS Library:

- [`dev-section-param-keys.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dev-sections/dev-section-param-keys.ts) defines canonical query keys, anchor IDs, and ticket deep-link construction.
- [`openframe-dev-sections.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dev-sections/openframe-dev-sections.ts) defines section metadata and filter option sets.

## Architecture Overview

Dev Sections is intentionally a data-and-contract module rather than a rendering module. The registry describes how a section should appear and how its URL state behaves, while consuming pages render the controls and records.

```mermaid
flowchart LR
    Registry["OPENFRAME_DEV_SECTIONS registry"] --> Navigator["Homepage navigator"]
    Registry --> Hero["Destination page hero"]
    Registry --> Controls["Search and filter controls"]
    Registry --> Lists["Section list views"]
    ParamKeys["DEV_SECTION_PARAM_KEYS and anchor helpers"] --> Controls
    ParamKeys --> Lists
    ParamKeys --> DeepLinks["Ticket deep links"]
    DeepLinks --> TicketList["Help Center list and drawer"]
    Lists --> Records["Roadmap, delivery, release, and ticket records"]
```

### Design Principles

1. **Single-source metadata**: `OPENFRAME_DEV_SECTIONS` is the canonical registry for route, icon, copy, synchronization state, search, and filtering.
2. **Shared URL vocabulary**: `DEV_SECTION_PARAM_KEYS` prevents producers and consumers from using different query parameter names.
3. **Stable deep links**: `devSectionAnchorId` gives row components and URL composers the same DOM anchor format.
4. **Host-specific extension points**: Onboarding Guides can provide custom search and filter controls without pretending to use the generic controls.
5. **Server-safe imports**: The utilities can be imported by server-bundled code because icon imports are retained as component references and are not rendered during module initialization.

## Section Registry

`OPENFRAME_DEV_SECTIONS` satisfies the `Record<string, OpenframeDevSection>` contract. Each entry contains the following fields:

| Field | Purpose |
| --- | --- |
| `href` | Canonical route used by navigator cards and internal links. |
| `icon` | Lucide icon reference used by the section's navigation surfaces. |
| `navigator` | Short title and description for the homepage navigator card. |
| `hero` | Longer title and description for the destination-page hero. |
| `mirrored` | Whether records are synchronized from another system and may show sync-state messaging. |
| `search` | Search placeholder and query key, or `null` when the host supplies a custom control. |
| `filter` | Filter label, query key, default value, and options, or `null` when no generic filter is used. |

### Development Roadmap

The Roadmap section is mirrored data at `/roadmap`. It uses the shared `search` query key and a `status` filter with these values:

- `all`: no status restriction
- `completed`: completed roadmap work
- `in_progress`: work currently in progress

Its navigator copy invites users to see what is being built next and vote on upcoming features. Its hero copy frames the roadmap as a public view of planned, active, and community-voted work.

### Bug-fixes and Enhancements

The Delivery section is mirrored data at `/bug-fixes-and-enhancements`. It uses the shared `search` query key and a `task_type` filter:

- `all`: all delivery records
- `Bug`: displayed as **Bug-fix**
- `Request`: displayed as **Enhancement**

The wire values correspond to ClickUp custom item labels, while the display labels provide product-facing language.

### Product Releases

The Releases section is host-authored data at `/releases`, so `mirrored` is `false`. It uses the shared `search` query key and the `release_status` filter supplied by the package's release-status types. The section presents version history, change summaries, and alpha, beta, or stable release tiers.

### Onboarding Guides

Onboarding Guides is host-authored at `/onboarding-guides` and has no generic search or filter configuration. Both `search` and `filter` are intentionally `null` because the host supplies:

- A custom RAG-backed search dropdown through `useRecordSearch`.
- Dynamic section pills whose counts depend on available content.

This registry entry still supplies the navigator card and hero metadata. Embedders that do not host the onboarding route should skip this entry rather than attempting to render the shared Dev Section chrome for it.

### Help Center

The Help Center is available at `/tickets`. Its records originate from HubSpot, but the registry sets `mirrored` to `false` because the Help Center list does not present synchronization-state messaging.

It uses the shared `search` query key and a `status` filter:

- `all`: all tickets
- `open`: open tickets
- `closed`: closed tickets

The search configuration also declares `ticket` as a companion parameter to clear. This is necessary because ticket deep links set both `ticket` and `search`; clearing search must clear the drawer-opening ticket context as well.

## URL Contracts

### Canonical Query Parameters

`DEV_SECTION_PARAM_KEYS` defines the URL keys used across section navigation and list fetching:

| Constant | Wire key | Meaning |
| --- | --- | --- |
| `search` | `search` | Free-text search shared by section lists. |
| `status` | `status` | Roadmap and Help Center status filter. |
| `releaseStatus` | `release_status` | Product Releases stability-tier filter. |
| `deliveryTaskType` | `task_type` | Delivery task-type filter. |

The registry writes these keys and list views read the same keys. Keeping the values in a shared module prevents silent filtering failures caused by mismatched literals.

### Section Anchors

`devSectionAnchorId(section, id)` returns a stable anchor in the form `section-id`. Supported section kinds are `roadmap`, `delivery`, and `ticket`.

The same helper is used by row components and URL composers, so a deep link can scroll to the exact rendered record. Adding another anchor-bearing section requires extending the shared section-kind type rather than duplicating string construction at every call site.

### Ticket Deep Links

`buildTicketOpenHref(base, ticketExternalId)` creates the canonical Help Center link. For a base path without an existing query string, the resulting shape is:

```text
<base>?ticket=<encoded-id>&search=<encoded-id>#ticket-<encoded-id>
```

The three parts have separate responsibilities:

1. `ticket` tells the Help Center to open the ticket drawer.
2. `search` narrows the list to the linked ticket so the drawer lookup succeeds even when the ticket would normally appear on a later page.
3. `#ticket-...` supplies the scroll target used by the dev-section anchor flow.

The function uses `encodeURIComponent` for the external ticket identifier and chooses `?` or `&` depending on whether the supplied base already contains query parameters. This allows the same producer to work with nested host routes and embedded ticket surfaces.

## Filter Behavior

Every generic filter identifies a `defaultValue`. When the default option is selected, the corresponding query parameter is removed instead of being written with an explicit default value. This keeps URLs compact and represents the absence of a restriction consistently.

The filter option arrays are readonly tuples. This preserves literal values and labels for consumers while preventing accidental mutation of the shared option definitions.

```mermaid
flowchart TD
    Selection["User selects a search or filter value"] --> Write["Control writes canonical query key"]
    Write --> Fetch["List reads the same query key"]
    Fetch --> Render["Filtered records render"]
    Default["User selects the default option"] --> Remove["Remove the filter query key"]
    Remove --> Fetch
    TicketLink["Ticket deep link opens"] --> Pair["ticket and search are present"]
    Pair --> Drawer["Help Center finds and opens the ticket"]
    Clear["User clears ticket search"] --> ClearPair["Clear search and ticket together"]
    ClearPair --> Unfiltered["Return to the unfiltered Help Center list"]
```

## Data Flow by Consumer

### Navigator and Hero

The homepage navigator reads `href`, `icon`, and `navigator`. The destination page reads `hero` to provide consistent page-level messaging. Both surfaces are therefore driven by the same registry entry and cannot diverge through independent route metadata.

### Search and Filter Controls

Generic Dev Section controls read `search` and `filter` from the active registry entry. The control writes the configured `paramKey`, and the corresponding list reads that same key. Onboarding Guides bypasses these controls through its `null` configuration and host-provided slots.

### Record Lists

Roadmap, Delivery, Releases, and Help Center list views use the registry's query configuration to translate URL state into fetch or local filtering behavior. The registry does not fetch records itself; it provides the contract that lets each view interpret state consistently.

### Ticket Drawer Navigation

Ticket cards and other ticket-link producers call `buildTicketOpenHref`. The Help Center reads the resulting query parameters and hash, opens the requested ticket, and scrolls to the matching `ticket-<id>` anchor. A single producer avoids subtly different ticket URLs across chat cards, alert buttons, and future surfaces.

## Type And Runtime Contracts

### `OpenframeDevSection`

The `OpenframeDevSection` interface describes all metadata required by generic Dev Section chrome:

- `href` and `icon` identify the destination.
- `navigator` and `hero` provide two presentation contexts.
- `mirrored` controls synchronization messaging expectations.
- `search` is either a configured text-search contract or `null`.
- `filter` is either a configured pill-filter contract or `null`.

`OpenframeDevSectionKey` is derived from the registry, so consumers can use the exact set of registered keys without maintaining a second union manually.

### Readonly Configuration

The registry uses `as const satisfies Record<string, OpenframeDevSection>`. This combination keeps literal route and option values available to TypeScript while validating that each entry conforms to the interface. It also catches missing fields or incompatible configuration during package compilation.

## Dependency And Ownership Context

This repository consumes the Dev Sections implementation from the OpenFrame OSS Library through the pinned npm artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The module depends on shared release-status types and Lucide icon definitions inside that library. The frontend application owns the page rendering and data-fetching consumers, while the library owns the reusable metadata and URL contracts documented here.

## Extension Guidance

To add a new generic Dev Section:

1. Add its metadata to `OPENFRAME_DEV_SECTIONS`.
2. Add or reuse canonical query keys in `DEV_SECTION_PARAM_KEYS`.
3. Define readonly filter options when the section needs a static filter.
4. Add a new `DevSectionAnchorKind` literal if rows require deep-link anchors.
5. Ensure the host route and list view consume the configured `href`, query keys, and anchor format.
6. Treat custom-hosted sections like Onboarding Guides as `null` search and filter configurations when they do not use the shared controls.

Avoid redeclaring query-key literals, ticket parameter names, or anchor formats in page components. Those duplications defeat the module's main invariant: every producer and consumer must agree on the same URL contract.

## Limitations And Operational Notes

- The registry describes behavior; it does not perform record synchronization, fetching, or rendering.
- `mirrored` is metadata for page synchronization messaging and does not itself establish a data connection.
- `onboarding` is intentionally inert for generic search and filter chrome.
- The Help Center's `mirrored: false` value reflects current page behavior, even though its records originate from HubSpot.
- The external ticket identifier is encoded, but the caller remains responsible for supplying the correct identifier and base route.
