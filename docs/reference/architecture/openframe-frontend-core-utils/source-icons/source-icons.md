# Source Icons

The Source Icons module provides the server-safe registry that turns retrieval-table identifiers into presentation metadata. It supplies a stable icon name, a human-readable source label, and the default relationship between a document type and its RAG table. The module is consumed by OpenFrame frontend applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The implementation is maintained in the [Source Icons library file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/source-icons.ts).

## Purpose and Scope

Source Icons centralizes metadata for source-level UI and chat reference resolution:

- It maps each `RagTableConfig.id` to an icon-name string.
- It maps each table identifier to a display label.
- It translates document types emitted in `record://<type>/<id>` references into table identifiers.
- It performs the inverse lookup when a table identifier must be represented by its canonical document type.
- It remains usable in server-side code because it contains data and string resolvers rather than React icon components.

The module does not render icons. A separate client-side icon registry resolves the returned icon name into a visual component. This separation allows server-side chat route handlers and RAG mappers to use the same metadata without importing client-only code.

## Architectural Role

Source Icons sits between source identity and presentation. Retrieval and chat systems identify records by document type or table ID, while chip strips, source glyphs, menus, and sidebars need labels and icon names.

```mermaid
flowchart LR
    Retrieval["Retrieval And Chat Records"] --> Identity["Document Type Or Table ID"]
    Identity --> Registry["Source Icons Registry"]
    Registry --> IconName["Icon Name String"]
    Registry --> Label["Display Label"]
    Registry --> CanonicalType["Canonical Document Type"]
    IconName --> ClientResolver["Client Icon Resolver"]
    Label --> SourceChip["Source Chip Or Menu Label"]
    CanonicalType --> RecordRef["Record Reference Routing"]
```

The module is part of the frontend core library consumed by this repository's web application. It is not a standalone runtime service and does not make network requests, access storage, or depend on a browser API.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `SOURCE_ICON_NAMES` | Constant | Maps table IDs to icon-name strings. |
| `SOURCE_LABELS_BY_TABLE` | Constant | Maps table IDs to human-readable labels. |
| `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` | Constant | Defines the default document-type-to-table-ID contract. |
| `getSourceIconName` | Function | Safely looks up an icon name and returns `undefined` for an empty or unknown ID. |
| `getSourceLabel` | Function | Looks up a display label and falls back to the supplied table ID. |
| `defaultTableIdForDocumentType` | Function | Resolves a document type to its default table ID and returns `null` when unknown. |
| `defaultDocumentTypeForTableId` | Function | Resolves a table ID to its canonical document type and returns `null` when unknown. |

## Registry Data Model

The registry is keyed by `RagTableConfig.id`. That same identifier is used by `chat_source_rag_tables.rag_table_id` and by `ChatRef.sourceRepo`, so table IDs are the module's primary join key.

```mermaid
classDiagram
    class SourceTable {
        +string tableId
        +string iconName
        +string label
    }
    class DocumentReference {
        +string documentType
        +string recordId
    }
    class SourceIconsRegistry {
        +Record~string,string~ SOURCE_ICON_NAMES
        +Record~string,string~ SOURCE_LABELS_BY_TABLE
        +Record~string,string~ DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID
    }
    DocumentReference --> SourceIconsRegistry : resolves
    SourceIconsRegistry --> SourceTable : describes
```

The three registries intentionally use plain string records:

- `SOURCE_ICON_NAMES` is presentation metadata, not a component registry.
- `SOURCE_LABELS_BY_TABLE` is table-level copy used where one label is sufficient for a table.
- `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` is a compatibility and routing contract shared with record links and retrieval configuration.

## Icon Name Registry

`SOURCE_ICON_NAMES` covers source families used by chat, site navigation, administrative areas, and code intelligence. Values are names such as `openframe`, `github`, `slack`, `book-open`, or `code-square`; they are not SVG data and are not React components.

The current entries are organized into these groups:

| Group | Examples | Purpose |
| --- | --- | --- |
| Documentation | `openframe-docs`, `data-room-docs`, `company-policies` | Distinguishes product documentation and policy sources. |
| CMS and programs | `blog-posts`, `product-releases`, `webinars`, `faqs` | Represents published content and program records. |
| Trust and site content | `trust-center`, `website-pages`, `openframe-pricing`, `vendors` | Provides icons for trust, pricing, website, and directory surfaces. |
| Financials | `financial-kpis`, `financial-pnl`, `financial-balance-sheet`, `financial-cash-flow` | Identifies financial information sources. |
| Work management | `clickup-roadmap`, `clickup-delivery`, `clickup-tasks-internal` | Uses the ClickUp glyph for ClickUp-backed records. |
| Engineering collaboration | GitHub table IDs and `slack-messages` | Identifies commits, pull requests, reviews, and community messages. |
| People and product hubs | `what-i-shipped`, `ai-prompts`, `design-docs`, `recorded-calls` | Covers internal employee and product-hub content. |
| Code intelligence | `code-rules`, `code-graph-repos`, `code-symbols`, `change-sets` | Distinguishes code graph and change-analysis records. |

The `media` entry is deliberately included even though media is not a chat source. It gives site menus and the administrative sidebar a shared glyph for the media library.

### Icon Lookup Behavior

```typescript
getSourceIconName(tableId: string | null | undefined): string | undefined
```

Behavior:

1. If `tableId` is `null`, `undefined`, or an empty string, return `undefined`.
2. Otherwise, return the value from `SOURCE_ICON_NAMES`.
3. For an unknown non-empty ID, return `undefined`.

The undefined result lets a caller choose its own fallback, such as resolving an icon from document type or using a generic file-text icon. The resolver does not silently invent an icon name.

```typescript
const iconName = getSourceIconName(sourceRepo)
const iconToRender = iconName ?? 'file-text'
```

The icon-name-to-component step belongs to the client-side icon registry. Keeping that step outside Source Icons preserves the server-safe boundary.

## Label Registry

`SOURCE_LABELS_BY_TABLE` provides the table-level copy used by server-side source chips, including labels such as `Customer Interviews`, `GitHub Pull Requests`, `OpenMSP Community`, `Repositories`, and `Change Sets`.

The labels intentionally encode product vocabulary and source scope. For example:

- `github-commits` is labeled `GitHub Commits` for internal GitHub content.
- `github-commits-public` is labeled `OpenFrame Commits` for the public-facing projection.
- `hubspot-tickets` is labeled `HubSpot Tickets` for the full-PII product-hub view.
- `hubspot-tickets-anon` is labeled `Tickets` for anonymized logged-out content.
- `hubspot-tickets-self` is labeled `My Tickets` for user-scoped content.

The table-level map is intentionally different from per-source command labels. A command grid or autocomplete dropdown may read a source-specific label from `chat_admin_slash_commands.label`; the Source Icons label is the stable label used by sub-message chips when a single table-level name is appropriate.

### Label Lookup Behavior

```typescript
getSourceLabel(tableId: string): string
```

The function returns `SOURCE_LABELS_BY_TABLE[tableId]` when an entry exists. If it does not, the function returns the raw `tableId`.

This fallback is safe for rendering but also acts as a detection signal: a visible slug means a new table likely needs an entry in `SOURCE_LABELS_BY_TABLE`.

## Document Type and Table Resolution

`DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` is the module's default routing contract. It mirrors the hub's RAG table registry and uses the same vocabulary emitted in record references such as `record://blog_post/123`.

Representative mappings include:

| Document type | Table ID |
| --- | --- |
| `markdown` | `openframe-docs` |
| `data_room_doc` | `data-room-docs` |
| `blog_post` | `blog-posts` |
| `product_release` | `product-releases` |
| `github_pull_request` | `github-pull-requests` |
| `github_pull_request_public` | `github-pull-requests-public` |
| `hubspot_ticket_self` | `hubspot-tickets-self` |
| `slack_message` | `slack-messages` |
| `code_symbol` | `code-symbols` |
| `change_set` | `change-sets` |

The complete map also covers trust, financial, ClickUp, HubSpot, employee-content, product-hub, and code-intelligence document types.

### Forward Lookup

```typescript
defaultTableIdForDocumentType(documentType: string): string | null
```

This function returns the mapped table ID or `null` for an unrecognized document type. Returning `null` allows downstream reference handling, including `discussRef` and `displayRef`, to stop gracefully for stale, custom, or unsupported types.

Callers can provide a custom `tableIdForDocumentType` callback to `useSseChatAdapter` when the table depends on tenant configuration or when a polymorphic document type cannot use the default contract. The default mapping applies only when no custom callback is supplied.

### Reverse Lookup

```typescript
defaultDocumentTypeForTableId(tableId: string): string | null
```

The reverse resolver scans `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID` and returns the first document type whose value matches `tableId`. It returns `null` when the table is absent from the default map.

The registry assumes a one-to-one mapping: the hub contract test pins one canonical document type per table. This assumption is important because the reverse lookup cannot represent multiple canonical types for one table.

## End-To-End Resolution Flow

The following flow shows how a source reference becomes a user-visible source chip and icon.

```mermaid
sequenceDiagram
    participant Record as "Chat Record"
    participant Adapter as "Chat Adapter"
    participant Registry as "Source Icons"
    participant IconResolver as "Client Icon Registry"
    participant Surface as "Source Chip"
    Record->>Adapter: "Read document type or source table"
    Adapter->>Registry: "Resolve table ID"
    Registry-->>Adapter: "Table ID or null"
    Adapter->>Registry: "Resolve label and icon name"
    Registry-->>Adapter: "Label and optional icon name"
    Adapter->>IconResolver: "Resolve icon name"
    IconResolver-->>Surface: "Icon component"
    Adapter-->>Surface: "Label and source metadata"
```

The same table metadata is also used by the tracking-row source glyph on inline entity cards. Both surfaces get consistent source identity without duplicating table-specific labels or icon decisions.

## Server And Client Boundaries

Source Icons is located under `src/utils/` and has no `use client` directive. This is deliberate:

- Server-side RAG mappers can call `getSourceLabel` and `getSourceIconName`.
- Chat route handlers can resolve source metadata while constructing responses.
- Client-side chat code can import the same functions through the client chat barrel.
- Server code never needs to load a React icon component.

The boundary can be summarized as follows:

```mermaid
flowchart TD
    ServerMapper["Server RAG Mapper"] --> SourceUtils["Source Icons Utilities"]
    ChatRoute["Chat Route Handler"] --> SourceUtils
    ClientChat["Client Chat Surface"] --> SourceUtils
    SourceUtils --> StringMetadata["Labels And Icon Names"]
    StringMetadata --> ClientRegistry["Client Icon Registry"]
    ClientRegistry --> RenderedGlyph["Rendered Glyph"]
```

A future change should preserve this boundary. Adding a component import, browser-only API, or client directive to the module would prevent server consumers from using the registry directly.

## Invariants And Compatibility Rules

The module relies on several cross-system invariants:

1. **Table ID alignment:** keys must match `RagTableConfig.id`, `chat_source_rag_tables.rag_table_id`, and `ChatRef.sourceRepo` values exactly.
2. **Record-link alignment:** document-type keys must match the type segment used in `record://<type>/<id>` references.
3. **Shared coverage:** a newly supported RAG table should normally receive an icon entry, a label entry, and a document-type mapping when it has a document type.
4. **String-only icon metadata:** `SOURCE_ICON_NAMES` must contain resolver-compatible names, not React components or SVG markup.
5. **Stable fallback semantics:** unknown icon IDs return `undefined`; unknown document types and table IDs return `null`; unknown labels return the raw table ID.
6. **One canonical reverse mapping:** each default table ID is expected to have at most one canonical document type.
7. **Table-level labels are not command labels:** do not replace the registry label with a per-source slash-command label when rendering a table-level chip.

## Extension Workflow

When adding a new source:

1. Identify the canonical `RagTableConfig.id`.
2. Add a resolver-compatible icon name to `SOURCE_ICON_NAMES`.
3. Add the product-facing table label to `SOURCE_LABELS_BY_TABLE`.
4. If the source has a document type, add the type-to-table entry to `DEFAULT_DOCUMENT_TYPE_TO_TABLE_ID`.
5. Confirm that the client icon registry recognizes the chosen icon name.
6. Verify that server-side chip rendering uses the intended table-level label.
7. Verify forward and reverse resolution for the new table.
8. If the source is tenant-specific or polymorphic, prefer an explicit adapter callback rather than changing the global default contract.

A useful manual check is:

```typescript
const tableId = defaultTableIdForDocumentType('new_document_type')
const label = tableId ? getSourceLabel(tableId) : undefined
const iconName = tableId ? getSourceIconName(tableId) : undefined
const documentType = tableId ? defaultDocumentTypeForTableId(tableId) : null
```

Expected behavior for a fully registered source is a non-null table ID, a deliberate label, a recognized icon name, and the original canonical document type on the reverse lookup.

## Error Handling And Fallbacks

Source Icons does not throw for normal unknown-key cases. Its fallback contract is designed for partially deployed or stale data:

| Operation | Missing or unknown input | Result |
| --- | --- | --- |
| `getSourceIconName` | Empty, null, undefined, or unknown table ID | `undefined` |
| `getSourceLabel` | Unknown table ID | Raw table ID |
| `defaultTableIdForDocumentType` | Unknown document type | `null` |
| `defaultDocumentTypeForTableId` | Unknown table ID | `null` |

This behavior keeps chat and reference surfaces renderable while making incomplete registry coverage visible during development and review.

## Relationship To Neighboring Capabilities

Source Icons complements, rather than replaces, other source-related concerns:

- Source grouping determines how sources are grouped and how citation indices are formatted.
- Chat reference and citation components decide how resolved metadata is displayed.
- The client icon registry turns a string icon name into a component.
- RAG table configuration remains the authority for retrieval and source registration.

The Source Icons module should remain focused on its small cross-runtime contract: table identity, display labels, icon names, and default document-type routing.

## Maintenance Notes

The source registry is intentionally centralized because duplicated per-component maps drift quickly. When a table is renamed, removed, or split, update the mappings as one compatibility change and check both server-rendered chips and client-rendered glyphs.

The authoritative implementation is the [Source Icons library file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/source-icons.ts).