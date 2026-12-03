# Utils Source Icons

The Utils Source Icons module provides the shared, server-safe registry for source-level icon names, human-readable labels, and document-type-to-table routing used by OpenFrame frontend applications. It is implemented in the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module keeps source identity consistent across assistant-message citation chips, inline entity cards, navigation surfaces, administrative views, and record-link routing. It returns data and icon names rather than React components, which allows the same lookup logic to run in server-side handlers and client-side UI code.

## Module Location And Ownership

- **Source file:** `openframe-frontend-core/src/utils/source-icons.ts`
- **Upstream library:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/source-icons.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Runtime consumers:** applications in this repository, including the web application
- **Core components:** seven exported values and functions

The source file is deliberately located under `src/utils/` and has no client-only directive. Icon names are resolved to visual components elsewhere, allowing server-side consumers to remain independent of React and the client icon registry.

## Responsibilities

The module has four closely related responsibilities:

1. **Icon selection:** map a RAG table identifier to a stable icon name.
2. **Source labeling:** map a RAG table identifier to the label shown to users.
3. **Forward routing:** map a canonical record `documentType` to its RAG table identifier.
4. **Reverse routing:** recover the canonical `documentType` from a known RAG table identifier.

The registry is keyed by `RagTableConfig.id`, the same identifier used by chat source configuration and `ChatRef.sourceRepo`. This makes the table the stable identity boundary shared by retrieval, chat references, server rendering, and UI presentation.

## Architecture Overview

```mermaid
flowchart LR
    Config["RAG table configuration"] --> Registry["Utils Source Icons registry"]
    Registry --> IconName["Source icon name"]
    Registry --> Label["Source display label"]
    Registry --> Forward["Document type to table ID"]
    Registry --> Reverse["Table ID to document type"]
    IconName --> Resolver["Client icon resolver"]
    IconName --> ServerSurface["Server-rendered source chips"]
    Label --> Chip["Assistant message chips"]
    Label --> Navigation["Menus and navigation surfaces"]
    Forward --> RecordLinks["Record-link routing"]
    Reverse --> MissingType["Rows missing document type"]
```

### Why The Registry Is Separate From Table Configuration

The source registry intentionally does not live on the larger RAG table configuration object:

- Icon names are small strings and can be serialized safely on the server.
- The icon-name-to-component resolver remains in the client-side icon registry.
- The same table mapping applies across platform and source bindings.
- Server-side code can render labels and carry icon metadata without importing UI components.
- A new table can be added to the default routing map without coupling retrieval code to presentation components.

The administrative source-category bucket remains hub-specific because it depends on the hub's `RagSourceCategoryId` enum. This module owns only the shared table-level presentation and routing contract.

## Core Data Registries

### Source Icon Names

`SOURCE_ICON_NAMES` is a `Record<string, string>` keyed by table ID. Values are icon names understood by the client-side icon registry. The map covers the following source families:

| Source family | Example table IDs | Icon behavior |
|---|---|---|
| Documentation | `openframe-docs`, `data-room-docs`, `company-policies` | Product, security, and policy glyphs |
| CMS And Programs | `blog-posts`, `product-releases`, `events`, `podcasts` | Content-type-specific glyphs |
| Trust And Website | `trust-center`, `website-pages`, `openframe-pricing`, `vendors` | Trust, site, financial, and directory glyphs |
| Financials | `investor-updates`, `financial-kpis`, `financial-pnl`, `financial-cash-flow` | Mail, chart, bank, and currency glyphs |
| ClickUp | `clickup-roadmap`, `clickup-delivery`, `clickup-tasks-internal` | ClickUp glyph |
| GitHub | Public and internal commit, pull-request, and review tables | GitHub glyph |
| HubSpot | Ticket and company tables | HubSpot glyph |
| Communications | `slack-messages` | Slack glyph |
| People And Product Hubs | `what-i-shipped`, `design-docs`, `recorded-calls` | Content and collaboration glyphs |
| Code Intelligence | `code-rules`, `code-symbols`, `code-impact`, `change-sets` | Code and change-management glyphs |

The map also includes non-chat sources such as `media`, `campaigns`, and `contact-submissions`. These entries allow menus, sidebars, and dashboard tiles to use the same source icon vocabulary even when a source is not available as a chat source.

### Source Labels

`SOURCE_LABELS_BY_TABLE` maps the same table IDs to user-facing labels. Labels are intentionally table-level labels rather than per-source command labels.

For example, GitHub tables distinguish internal and public scopes in their labels:

- `github-commits` becomes **GitHub Commits**.
- `github-commits-public` becomes **OpenFrame Commits**.

HubSpot ticket scopes also remain distinct:

- `hubspot-tickets` becomes **HubSpot Tickets** for the internal full-PII view.
- `hubspot-tickets-anon` becomes **Tickets**.
- `hubspot-tickets-self` becomes **My Tickets**.

The chat command grid and autocomplete can still use labels supplied by `chat_admin_slash_commands.label`. The module's labels are used where one stable label is sufficient, especially in server-rendered sub-message chips.

### Default Document-Type Routing

`DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` is the canonical default forward map. Its keys are document types emitted in record links such as `record://<type>/<id>`, while its values are RAG table IDs used by retrieval and source presentation.

Representative mappings include:

| Document type | Table ID | Display label |
|---|---|---|
| `markdown` | `openframe-docs` | OpenFrame Docs |
| `data_room_doc` | `data-room-docs` | Data Room |
| `blog_post` | `blog-posts` | Blog Posts |
| `github_pull_request_public` | `github-pull-requests-public` | OpenFrame Pull Requests |
| `hubspot_ticket_self` | `hubspot-tickets-self` | My Tickets |
| `design_doc` | `design-docs` | Design Docs |
| `code_duplicate` | `code-duplicates` | Duplicates |
| `change_set` | `change-sets` | Change Sets |

The map is maintained as a string-keyed record for forward compatibility. An embedder can supply a custom `tableIdForDocumentType` callback when a polymorphic document type depends on tenant-specific configuration.

## Public API

### `getSourceIconName`

```typescript
getSourceIconName(tableId: string | null | undefined): string | undefined
```

Returns the registered icon name for a table ID. It returns `undefined` when the input is empty or unknown.

This deliberately does not apply a visual fallback. Callers can choose an appropriate fallback based on their surface, such as resolving a document-type icon or using a generic file glyph.

### `getSourceLabel`

```typescript
getSourceLabel(tableId: string): string
```

Returns the human-readable label for a table ID. When the table is not registered, it returns the raw table ID. The fallback keeps rendering total while also making missing registry entries visible as a table slug during development and review.

### `defaultTableIdForDocumentType`

```typescript
defaultTableIdForDocumentType(documentType: string): string | null
```

Resolves a canonical document type to its RAG table ID. Unknown document types return `null`, allowing downstream record-link and discussion code to short-circuit gracefully for stale or custom types.

### `defaultDocumentTypeForTableId`

```typescript
defaultDocumentTypeForTableId(tableId: string): string | null
```

Performs the inverse lookup by scanning `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID`. It returns the first document type whose value equals the supplied table ID, or `null` when no mapping exists.

The reverse operation relies on the contract that the default map is one-to-one. The hub's per-source contract test is described as pinning one document type per table.

### Exported Constants

| Export | Type | Purpose |
|---|---|---|
| `SOURCE_ICON_NAMES` | `Record<string, string>` | Table ID to icon-name registry |
| `SOURCE_LABELS_BY_TABLE` | `Record<string, string>` | Table ID to display-label registry |
| `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` | `Record<string, string>` | Document type to table-ID registry |

## Data Flow

```mermaid
sequenceDiagram
    participant Ref as Chat reference
    participant Lookup as Utils Source Icons
    participant Surface as Source surface
    participant Icons as Client icon registry
    Ref->>Lookup: Read sourceRepo table ID
    Lookup->>Lookup: Resolve icon name and label
    Lookup-->>Surface: Return presentation metadata
    Surface->>Icons: Resolve icon name to component
    Icons-->>Surface: Render source glyph
    Surface-->>Ref: Display labeled source chip or row
```

The server-safe portion ends at the icon-name string. Only the client presentation layer turns that string into a component. This separation prevents server-side handlers from importing client-only rendering code.

## Record-Link Routing Flow

```mermaid
flowchart TD
    Start["Record link document type"] --> Forward["defaultTableIdForDocumentType"]
    Forward --> Known{"Known document type?"}
    Known -->|"Yes"| Table["RAG table ID"]
    Known -->|"No"| Null["null and graceful short circuit"]
    Table --> Icon["getSourceIconName"]
    Table --> Label["getSourceLabel"]
    Icon --> Presentation["Source presentation"]
    Label --> Presentation
```

When a row contains a table ID but lacks a document type, the reverse resolver can restore the canonical type before downstream code constructs or displays a record reference.

## Integration With Frontend Surfaces

The module supports several classes of surface:

- **Assistant message chip strips:** use the table label to show source groups such as “Customer Interviews” or “OpenFrame Commits”.
- **Inline entity-card tracking rows:** use the source icon name for a compact source glyph.
- **Site menus and admin sidebars:** use entries that are not necessarily chat sources, including media and campaign sources.
- **Dashboard tiles:** reuse the registry so source glyphs remain consistent outside chat.
- **Server-side RAG mappers and chat route handlers:** call the label and icon-name functions without client imports.
- **SSE chat adapters:** use the default document-type resolver when no custom callback is supplied.

## Lookup Behavior And Edge Cases

### Empty Or Unknown Icon IDs

`getSourceIconName` returns `undefined` for `null`, `undefined`, and empty-string inputs. It also returns `undefined` for an unregistered table ID. The caller is responsible for selecting a fallback icon.

### Unknown Labels

`getSourceLabel` falls back to the supplied table ID. This avoids an empty chip, but a raw slug is also a useful signal that a new table needs an entry in `SOURCE_LABELS_BY_TABLE`.

### Unknown Document Types

`defaultTableIdForDocumentType` returns `null` rather than guessing. This preserves safe behavior for stale record links and custom types.

### Tables Without A Default Type

`defaultDocumentTypeForTableId` returns `null` for tables absent from the default routing map. This is expected for presentation-only or non-RAG entries, such as media and some administrative sources.

### Custom Embedder Mappings

The default resolver is not intended to replace custom routing. Embedders with tenant-specific or polymorphic routing can pass an explicit `tableIdForDocumentType` callback to `useSseChatAdapter`.

## Extension Procedure

When adding a new RAG-backed source:

1. Add its table ID to `SOURCE_ICON_NAMES`.
2. Add the same table ID to `SOURCE_LABELS_BY_TABLE`.
3. Add its canonical document type and table ID to `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID`.
4. Confirm that the icon name is supported by the client icon registry.
5. Confirm that the document type and table ID agree with the hub RAG table configuration.
6. Check both forward and reverse lookup behavior.
7. Verify the affected chip, entity-card, menu, or dashboard surface.

For a presentation-only source, the first two steps may be sufficient. For a source that participates in record links and retrieval, all three registries should be updated together.

## Design Invariants

- Table IDs are the shared source identity across chat references and RAG configuration.
- Icon values are names, not React components.
- Labels are table-level defaults, not necessarily command-level labels.
- The default document-type map is intended to be one-to-one.
- Unknown values fail safely with `undefined`, `null`, or a visible raw-ID label.
- The module remains server-safe and must not acquire client-only imports.
- Presentation metadata is centralized so menus, chips, cards, and server output do not drift apart.

## Maintenance Considerations

The most important maintenance risk is registry drift. A table can be operationally available while still missing a label or icon entry. Such drift produces either a raw table slug or a generic icon at the UI boundary. Updates should therefore treat the table ID, icon name, label, and document type as one reviewable contract.

The upstream source file is the authoritative implementation for this module. When behavior changes, update the library source and ensure the consuming frontend artifact is refreshed at the pinned dependency version used by this repository.
