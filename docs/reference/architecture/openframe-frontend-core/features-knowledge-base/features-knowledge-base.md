# Features Knowledge Base

The Features Knowledge Base module is the reusable presentation layer for browsing and opening knowledge-base articles and folders, displaying article metadata, and managing links from other content to knowledge-base articles. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module deliberately separates presentation from data access. Hosts provide article data, navigation callbacks, actions, rendered content, and mutation behavior. The shared components provide consistent layout, icons, status presentation, table behavior, loading states, and attachment rendering.

## Module Scope

The module contains six core source files in the upstream library:

| Area | Source file | Responsibility |
| --- | --- | --- |
| Link management | [`knowledge-base-links-manager.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/knowledge-base-links-manager.tsx) | Adds and removes relative article-path entries. |
| Article presentation | [`knowledge-base-article-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/knowledge-base/knowledge-base-article-view.tsx) | Renders a complete article detail surface. |
| Item identity | [`knowledge-base-item-icon.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/knowledge-base/knowledge-base-item-icon.ts) | Maps article and folder types to shared icons. |
| Article status | [`knowledge-base-status.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/knowledge-base/knowledge-base-status.ts) | Defines the status vocabulary and visual variants. |
| Table model and cells | [`knowledge-base-table.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/knowledge-base/knowledge-base-table.tsx) | Defines rows, columns, loading cells, navigation, and responsive table composition. |

## Architecture Overview

The module follows a host-driven composition model. The host owns fetching and mutations, while the shared library owns rendering conventions.

```mermaid
flowchart LR
    Host["Web application host"] --> Inputs["Article and folder data"]
    Host --> Actions["Navigation and row actions"]
    Host --> Content["Rendered article content"]
    Inputs --> Article["KnowledgeBaseArticleView"]
    Inputs --> Table["KnowledgeBaseTableBody"]
    Actions --> Article
    Actions --> Table
    Content --> Article
    Table --> Icons["Item icons and status tags"]
    Article --> Layout["Page layout and metadata card"]
    Article --> Attachments["Attachment section"]
    Links["KnowledgeBaseLinksManager"] --> LinkState["KBLink[]"]
    LinkState --> Host
```

## Core Responsibilities

### Article Detail Presentation

`KnowledgeBaseArticleView` presents one article in a page-oriented layout. It accepts a title, optional back navigation, primary actions, menu actions, tags, author information, a formatted update label, status, rendered body content, attachments, and host-provided child content.

The component does not query or mutate article data. Its documentation explicitly treats the host as responsible for reading and changing the article, including publishing, archiving, moving, and rendering the body. This keeps the component usable with different API clients and routing systems.

The rendered surface is organized as follows:

1. `PageLayout` displays the title, optional back button, and action controls.
2. Article tags are displayed as outline tags when at least one tag exists.
3. A metadata card shows the author, last-updated label, and status.
4. The host-supplied `content` node renders the article body.
5. Attachments are rendered through `TicketDetailSection` and `TicketAttachmentsList` when present.
6. `children` allows the host to append assigned items, dialogs, or other article-specific controls.

The author model supports a display name, an optional image URL, and a deleted-account state. Deleted authors use `DeletedUserAvatar` and an error-colored name. Missing names fall back to `Unknown` in the visible label and `A` for the avatar fallback.

### Knowledge-Base Table

`KnowledgeBaseTableBody` renders articles and folders through the shared data-table system. The table is intentionally data-source agnostic: callers provide the rows and a stable `getHref` function that determines where each row and its open-in-new-tab control lead.

A `KnowledgeBaseRow` contains:

- `id`, `type`, and `name` as the required identity fields.
- Optional `parentId` for folder hierarchy context.
- Optional `status` for article state presentation.
- Optional `summary` for article previews.
- Optional `createdAt` and `updatedAt` timestamps.
- Optional keyed and colored tags.

The row type accepts `ARTICLE`, `FOLDER`, or another string. Unknown types are treated as articles for icon selection, which gives the table a safe default while allowing hosts to extend the data model.

The standard table has these columns:

| Column | Standard mode | Archive mode | Behavior |
| --- | --- | --- | --- |
| Name | Name | Name | Shows the item icon, truncated name, draft or archived tag, and an article summary. |
| Date | Created | Archived | Uses `createdAt` in standard mode and prefers `updatedAt`, falling back to `createdAt`, in archive mode. |
| Open | Open in new tab | Open in new tab | Opens the host-provided destination and is hidden at smaller breakpoints. |

The optional actions column is inserted between the leading columns and the open column. Compact mode keeps only the name column and omits the open-in-new-tab column, making it suitable for narrow layouts or embedded views.

### Link Management

`KnowledgeBaseLinksManager` adapts the generic `ArrayEntryManager` to knowledge-base article references. A `KBLink` stores a relative article path in `kb_article_path` and may include a `display_order` value.

The component supplies the field label, placeholder, empty-state copy, add-button text, and a file icon. It is controlled through `links` and `onChange`, so persistence remains the responsibility of the host form or mutation layer.

The expected path format is a relative path such as `/api/authentication/api-keys.md`. The manager presents and edits that value; it does not resolve, fetch, validate, or publish the referenced document.

## Shared Vocabulary and Visual Rules

### Article and Folder Icons

`KnowledgeBaseItemType` defines the two canonical item types: `ARTICLE` and `FOLDER`. `KNOWLEDGE_BASE_ITEM_ICON` maps them to `BookTextIcon` and `FolderIcon`, respectively.

The mapping is shared by the knowledge-base table and Mingo mention chips. Keeping the mapping in one place ensures that an article or folder has the same visual identity in the knowledge-base page and in chat surfaces.

### Article Statuses

`KnowledgeBaseArticleStatus` defines three canonical statuses:

| Status | Tag variant | Meaning in the shared presentation layer |
| --- | --- | --- |
| `DRAFT` | `warning` | The article is not presented as published content. |
| `PUBLISHED` | `success` | The article is published. |
| `ARCHIVED` | `grey` | The article is retained as archived content. |

`KNOWLEDGE_BASE_STATUS_VARIANT` is the single mapping consumed by the article view and table. The table shows draft and archived tags beside names; published is represented by the absence of a secondary name tag in the name cell, while the article detail view displays the selected status explicitly.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Host as "Web application"
    participant Table as "KnowledgeBaseTableBody"
    participant View as "KnowledgeBaseArticleView"
    participant Manager as "KnowledgeBaseLinksManager"
    participant Renderer as "Host markdown renderer"

    Host->>Table: Provide rows, mode, and getHref
    Table->>Table: Build memoized columns
    Table->>Table: Render loading rows or supplied items
    Host->>View: Provide article fields and actions
    View->>Renderer: Render supplied content node
    View->>View: Render metadata, attachments, and children
    Host->>Manager: Provide KBLink entries
    Manager->>Host: Emit changed KBLink entries
```

## Loading, Empty, and Responsive Behavior

The table integrates with the shared loading scope. While loading, it supplies placeholder article rows and keeps the real cell components active, so skeletons match the final table geometry. The date cell draws two text-line skeletons, and the name cell preserves the icon and text layout.

When no data is available, `KnowledgeBaseTableBody` uses `No items found.` unless the host supplies a different `emptyMessage`. The row count can use a server-side `totalCount`; without that value, it reflects only the currently loaded rows.

Responsive behavior is built into the table and article view:

- The open-in-new-tab column hides at the medium breakpoint.
- The date column hides at the large breakpoint.
- Compact mode removes date and open controls entirely.
- Article metadata uses a two-column layout by default and expands to three columns at the large content breakpoint.
- The article metadata card inserts a divider between mobile sections.
- Long names, summaries, author names, and update labels use truncation rather than forcing layout expansion.

## Navigation and Host Integration

The module does not define application routes. Instead, the host supplies `getHref` for rows and `onBack` for article navigation. This is important for deployments that mount the same shared component under different route structures.

The table uses the same destination function for row navigation and the open-in-new-tab button. The open control is rendered as a button rather than a nested link because the row itself may render as a link. While loading, the control is inert and disabled.

Article actions are also host-owned. `actions` provides page-level buttons and `menuActions` provides grouped menu entries. The shared view only places them into `PageLayout`; it does not infer which actions are legal for a status or user.

## Dependency Relationships

The module is assembled from the following shared library primitives:

- Layout: `PageLayout`.
- Metadata and content framing: `Card`, `TicketDetailSection`, and `TruncateText`.
- Identity and state: `SquareAvatar`, `DeletedUserAvatar`, and `Tag`.
- Attachments: `TicketAttachment` and `TicketAttachmentsList`.
- Collection editing: `ArrayEntryManager`.
- Tables: `DataTable`, `useDataTable`, column definitions, loading-row helpers, and layout properties.
- Loading: `useLoadingScope`, `TextLineSkeleton`, and shared table skeleton constants.
- Navigation: `openInNewTab` and host-supplied href functions.
- Icons: generated article, folder, and open-in-new-tab icons.

These dependencies are provided by the same `@flamingo-stack/openframe-frontend-core` artifact consumed by the application. The application also consumes the NATS Rust client separately for runtime messaging, but the supplied Features Knowledge Base components do not directly depend on that transport.

## Extension Guidelines

When extending the module:

1. Add new article statuses to `KnowledgeBaseArticleStatus` and `KNOWLEDGE_BASE_STATUS_VARIANT` together so every surface receives a visual mapping.
2. Preserve the `ARTICLE` and `FOLDER` icon mapping unless the product intentionally changes the shared language used by both the table and chat mentions.
3. Keep fetching, authorization, route construction, and mutations in the host application.
4. Pass a stable `getHref` function, preferably a module-level function or a memoized callback, so columns and rows do not rebuild unnecessarily.
5. Use the existing table loading path rather than introducing a separate placeholder layout.
6. Keep article body rendering outside the shared view and pass it as `content`; this preserves the host's markdown, link, media, and security policy.
7. Keep link editing controlled through `links` and `onChange`, allowing forms to validate and persist paths according to their own API contract.

## Operational Boundaries

The shared module does not establish the following policies:

- Whether an article may be published, archived, or moved.
- Which users may edit articles or links.
- How article paths are resolved to API requests or routes.
- How folder hierarchy is fetched or expanded.
- How markdown is parsed, sanitized, or enriched.
- How attachments are uploaded, authorized, or deleted.
- Which backend or GraphQL operations supply the row data.

Those concerns belong to the host application and its data-access modules. The Features Knowledge Base module provides stable, reusable UI contracts around those concerns without duplicating them.

## Source and Package Context

All core components documented here originate in the OpenFrame OSS Library repository and are consumed through the pinned `@flamingo-stack/openframe-frontend-core` package. The current application dependency is the package preview reference `@0.0.977` recorded for this repository.

For implementation details, use the source links in the module scope table. Those links point to the exact upstream revision from which the supplied component definitions were indexed.
