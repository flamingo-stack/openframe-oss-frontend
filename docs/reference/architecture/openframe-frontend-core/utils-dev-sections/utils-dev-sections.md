# Utils Dev Sections

## Overview

The Utils Dev Sections module is the shared metadata and URL-contract layer for OpenFrame developer-facing surfaces. It defines the canonical sections displayed by the developer-center navigator, the presentation copy and routes for each section, the search and filter controls, and the URL conventions used to keep list filtering, deep links, DOM anchors, and ticket drawers synchronized.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The pinned package source is [openframe-oss-lib/openframe-frontend-core](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core).

## Responsibilities

Utils Dev Sections centralizes four related concerns:

- **Section registry:** Defines the Roadmap, Bug-fixes & Enhancements, Product Releases, Onboarding Guides, and Help Center entries.
- **Control contracts:** Assigns canonical query parameter names to shared search and section-specific filters.
- **Deep-link composition:** Produces stable ticket links that open the correct drawer, constrain the list to the target ticket, and scroll to the matching row.
- **Presentation metadata:** Supplies routes, icons, navigator copy, hero copy, mirrored-data indicators, search placeholders, and filter options to consuming pages.

Keeping these values together prevents a common integration failure: a control writes one query key while the list view reads another. The module is intentionally reusable by server-side URL builders and client-side views.

## Architecture Overview

The module has two source files. `dev-section-param-keys.ts` owns URL primitives, while `openframe-dev-sections.ts` builds the section registry and imports those primitives.

```mermaid
flowchart LR
    ParamKeys["dev-section-param-keys.ts"] --> Registry["openframe-dev-sections.ts"]
    Registry --> Navigator["Developer-center navigator"]
    Registry --> PageChrome["Shared section page chrome"]
    Registry --> ListViews["Roadmap, delivery, release, and ticket lists"]
    ParamKeys --> DeepLinks["Ticket and row deep links"]
    DeepLinks --> TicketDrawer["Help Center ticket drawer"]
    DeepLinks --> RowAnchors["Section row anchors"]
```

### Source Files

| Source file | Role | Key exports |
| --- | --- | --- |
| [`dev-section-param-keys.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dev-sections/dev-section-param-keys.ts) | Defines URL parameter names, anchor kinds, and ticket deep-link composition. | `DEV_SECTION_PARAM_KEYS`, `devSectionAnchorId`, `TICKET_OPEN_PARAM`, `buildTicketOpenHref` |
| [`openframe-dev-sections.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dev-sections/openframe-dev-sections.ts) | Defines filter options and the complete section metadata registry. | `OPENFRAME_DEV_SECTIONS`, `OpenframeDevSection`, option constants, section key type |

## Section Registry

`OPENFRAME_DEV_SECTIONS` is a readonly registry whose keys are `roadmap`, `delivery`, `releases`, `onboarding`, and `tickets`. Each entry follows the `OpenframeDevSection` contract.

| Key | Route | Data model | Search | Filter | Primary purpose |
| --- | --- | --- | --- | --- | --- |
| `roadmap` | `/roadmap` | Mirrored | Text search | Roadmap status | Planned, active, completed, and community-voted work |
| `delivery` | `/bug-fixes-and-enhancements` | Mirrored | Text search | Task type | Shipped fixes and product enhancements |
| `releases` | `/releases` | Host-authored | Text search | Release stability status | Version history and release notes |
| `onboarding` | `/onboarding-guides` | Host-authored | Host-provided | Host-provided | Step-by-step product walkthroughs |
| `tickets` | `/tickets` | Mirrored | Ticket search | Ticket status | Support ticket creation and tracking |

### Registry Entry Shape

Each entry contains the following fields:

- `href` identifies the canonical route used by navigator cards and internal cross-links.
- `icon` stores a `LucideIcon` component reference. The registry stores the reference but does not render it during module initialization, which keeps the utility safe for server-bundled imports.
- `navigator` contains the short title and description used in homepage navigation.
- `hero` contains the longer title and description used by the destination page.
- `mirrored` identifies whether records originate in an external system such as ClickUp or HubSpot. Mirrored sections can display a synchronization status line.
- `search` describes the local search input or is `null` when the host owns the search experience.
- `filter` describes the filter pill row or is `null` when the host owns the filter experience.

The `satisfies Record<string, OpenframeDevSection>` constraint validates the registry shape while preserving literal key and option types. `OpenframeDevSectionKey` is derived from the registry, so consumers can use the actual section keys without maintaining a second union.

## URL Parameter Contract

`DEV_SECTION_PARAM_KEYS` is the single source of truth for query keys shared by section chrome and list implementations.

| Constant property | Wire key | Used by |
| --- | --- | --- |
| `search` | `search` | Text search across developer-center lists |
| `status` | `status` | Roadmap and Help Center ticket status |
| `releaseStatus` | `release_status` | Product-release stability tier |
| `deliveryTaskType` | `task_type` | Bug-fix versus enhancement task type |

The registry references these constants rather than repeating string literals. This ensures that a search box and its corresponding data fetch use byte-identical keys.

### Default Filter Semantics

Each filter declares a `defaultValue` of `all`. The default option represents no filter, and consuming views can remove the parameter from the URL instead of serializing `all`. The explicit `defaultValue` protects behavior if an options array is reordered later.

The option sets are:

- **Roadmap:** `all`, `completed`, and `in_progress`.
- **Delivery:** `all`, `Bug`, and `Request`. The latter two are the ClickUp custom item labels presented as Bug-fix and Enhancement.
- **Tickets:** `all`, `open`, and `closed`. The lowercase values match the Help Center ticket lookup wire contract.
- **Releases:** Imported from the shared `releaseStatusOptions` type definitions.

## Ticket Deep Links

`TICKET_OPEN_PARAM` defines `ticket` as the canonical query parameter that controls which Help Center ticket drawer is open. `buildTicketOpenHref` is the only intended producer of ticket deep links.

Given a base tickets route and an external ticket identifier, the function produces this shape:

```text
<base>?ticket=<encoded-id>&search=<encoded-id>#ticket-<encoded-id>
```

If the base already contains a query string, the function uses `&` before the ticket parameter. The ticket identifier is encoded once with `encodeURIComponent` and reused in both query values and the anchor.

The three parts have distinct responsibilities:

1. `ticket=<id>` lets the Help Center derive the drawer-open state.
2. `search=<id>` narrows the list to the target record, including records that would otherwise be on a later page.
3. `#ticket-<id>` selects the row anchor for scroll-to-target behavior.

This design supports different host route prefixes, including an application route, a console route, or an embedder-owned support portal route, without changing the link contract.

## Anchor Coordination

`devSectionAnchorId` composes a stable `<section>-<id>` DOM identifier. Its accepted section kinds are `roadmap`, `delivery`, and `ticket`.

The same helper is used by URL composition and row rendering. As a result, a URL hash such as `#ticket-ABC-123` resolves to the exact row identifier produced by the Help Center row component. Adding a new anchorable section requires extending the shared anchor-kind type and then using the helper at both ends of the contract.

```mermaid
sequenceDiagram
    participant Producer as "Deep-link producer"
    participant URL as "Browser URL"
    participant List as "Section list"
    participant Row as "Anchored row"
    participant Drawer as "Ticket drawer"

    Producer->>URL: Write ticket, search, and hash parameters
    URL->>List: Parse search and status parameters
    List->>Row: Render the matching ticket row
    URL->>Drawer: Read the ticket parameter
    Drawer->>Row: Open the matching ticket detail
    URL->>Row: Resolve the ticket section anchor
```

## Section-Specific Behavior

### Roadmap

The Roadmap entry represents public development planning. It is marked `mirrored: true`, uses the shared `search` parameter, and filters records with `status`. Its status labels distinguish all records, completed work, and work in progress.

### Delivery

The Delivery entry represents the running log of bug fixes and enhancements. It is mirrored, searches with `search`, and filters with `task_type`. The user-facing labels are Bug-fix and Enhancement, while the wire values remain the ClickUp-compatible `Bug` and `Request` values.

### Releases

The Releases entry is host-authored and therefore sets `mirrored: false`. It uses the shared search parameter and the imported release status option set. Because releases are not mirrored, a synchronization line is not required while the list is loading.

### Onboarding Guides

Onboarding Guides is a navigator-only registry entry for the shared developer-center metadata layer. It deliberately sets `search` and `filter` to `null` because its route is owned by a specialized onboarding catalog view.

The host supplies a RAG-backed document search and dynamic section pills through page slots rather than the static controls used by the other entries. Consumers that do not host `/onboarding-guides` should skip this entry when iterating the registry.

### Help Center Tickets

The Help Center entry is mirrored and provides search, ticket status filtering, and ticket deep-link cleanup. Its `clearParamKeys` includes `ticket`, so clearing the shared search input also clears the companion drawer parameter created by `buildTicketOpenHref`. This prevents a stale ticket query from reopening a drawer after the search context has been removed.

## Data Flow

```mermaid
flowchart TD
    Registry["OPENFRAME_DEV_SECTIONS"] --> Controls["Page controls"]
    Registry --> Copy["Navigator and hero copy"]
    ParamKeys["DEV_SECTION_PARAM_KEYS"] --> Controls
    Controls --> Query["URL query parameters"]
    Query --> Fetch["List fetch and filtering"]
    Query --> DeepLinkState["Deep-link state"]
    DeepLinkState --> Ticket["Ticket drawer"]
    ParamKeys --> Anchor["Canonical section anchor"]
    Anchor --> Fetch
```

## Integration Guidance

When adding or changing a developer-center section:

1. Add or update its metadata in `OPENFRAME_DEV_SECTIONS`.
2. Reuse an existing key from `DEV_SECTION_PARAM_KEYS` whenever the behavior matches an existing control.
3. Add a new canonical parameter in `dev-section-param-keys.ts` before wiring a new list filter.
4. Keep the registry's parameter key and the consuming list's read key identical.
5. Use `devSectionAnchorId` for both row IDs and hash composition.
6. Set `mirrored` according to the record source so loading and synchronization messaging remain accurate.
7. Use `null` controls when a host-owned view supplies its own search or filter implementation.
8. For ticket links, call `buildTicketOpenHref` rather than composing query strings manually.

## Dependency and Runtime Notes

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview URL recorded in the repository ecosystem metadata. The module therefore executes as library code assembled into the frontend application rather than as a local implementation in this repository.

The registry imports Lucide icon component references and shared release options. It does not render icons at module load time. This keeps the utility suitable for server-bundled code paths such as route metadata while allowing client-side navigators and page chrome to render the same icon references.

## Testing Considerations

Tests for this module should focus on contract behavior rather than visual details:

- Verify every registry entry has the required route, copy, mirror flag, and control shape.
- Verify search and filter parameters match the expected wire keys.
- Verify `all` is treated as the default, unfiltered state by consuming views.
- Verify `devSectionAnchorId` is deterministic for each supported section kind.
- Verify ticket identifiers are URL-encoded.
- Verify ticket links use `?` or `&` correctly depending on whether the base already has a query string.
- Verify clearing ticket search removes both `search` and the companion `ticket` parameter.
- Verify the onboarding entry remains inert for shared search and filter chrome.

## Source References

- [Development-section parameter keys and deep-link helpers](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dev-sections/dev-section-param-keys.ts)
- [OpenFrame developer-center section registry](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dev-sections/openframe-dev-sections.ts)
- [OpenFrame Frontend Core package repository](https://github.com/flamingo-stack/openframe-oss-lib)
