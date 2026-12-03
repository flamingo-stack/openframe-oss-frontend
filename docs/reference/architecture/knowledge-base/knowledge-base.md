# Knowledge Base

The Knowledge Base module provides the web application experience for creating, organizing, publishing, searching, assigning, archiving, and restoring operational articles. It treats folders and articles as one navigable item model while keeping article editing, attachment handling, assignment management, and archived content as separate interaction areas.

The module is implemented under `apps/web/src/app/(app)/knowledge-base`. It uses Relay fragments and mutations for server state, React Hook Form and Zod for article editing, URL-backed query state for list filters, and shared OpenFrame UI primitives for tables, dialogs, loading states, navigation, and notifications.

## Module Documentation

The detailed implementation areas are documented in the following verified files:

- [Article Form](article-form.md) covers record loading, form seeding, validation, article saves, file attachments, and inline images.
- [Listing and Folders](listing-and-folders.md) covers hierarchical navigation, search and tag filters, row actions, folder dialogs, and list refresh behavior.
- [Assignments and Archive](assignments-and-archive.md) covers customer and device assignments plus archive and unarchive flows.

## Purpose and Responsibilities

The Knowledge Base module is responsible for:

- Presenting the root and folder-level article listings.
- Distinguishing folders from articles while allowing both to appear in the same list.
- Creating, renaming, moving, and deleting folders.
- Creating and editing articles as drafts or published records.
- Uploading durable inline images for Markdown content.
- Uploading temporary article attachments and reconciling them during save.
- Filtering listings by free-text search and selected tags.
- Assigning articles to organizations and devices.
- Archiving articles and restoring them to a selected folder or the root.
- Providing loading, error, retry, empty, and success or failure feedback states.

The module does not duplicate shared UI behavior. Components such as `TitleBlock`, `PageLayout`, `SimpleModal`, `ActionsMenuDropdown`, `LoadingSuspense`, `Autocomplete`, file-upload controls, and toast hooks come from the shared frontend core or application-level shared components.

## Architecture Overview

The module is organized around a route-facing shell and several feature slices. Relay owns server-backed records and mutations; local React state owns transient dialog and upload state; URL parameters own persistent list filters and cursors.

```mermaid
flowchart TD
    Shell["Knowledge Base Page Shell"] --> Listing["Listing and Folder Navigation"]
    Shell --> Detail["Article Detail"]
    Shell --> Form["Article Form"]
    Listing --> Filters["Search and Tag Filters"]
    Listing --> FolderTree["Folder Tree"]
    Listing --> Dialogs["Folder and Article Dialogs"]
    Form --> Record["Relay Article Record"]
    Form --> Assignments["Assigned Items"]
    Form --> Attachments["Temporary Attachments"]
    Form --> Images["Durable Inline Images"]
    Form --> Save["Create or Update Mutation"]
    Save --> Refresh["List and Assignment Refresh"]
    Dialogs --> Refresh
    Assignments --> Refresh
```

### Page Shell and Boundaries

`KnowledgeBasePageShell` supplies page padding and places `ContentErrorBoundary` inside that padded region. This preserves the page's layout when a query fails and allows a changed record or route identifier to reset a previously failed boundary.

Title components separate navigation from content loading:

- `KnowledgeBaseListTitle` renders the root or folder title, optional Back navigation, route-level actions, and folder actions.
- `KnowledgeBaseFolderTitle` loads and validates a folder independently. An unknown identifier or an article identifier produces a not-found result.
- `ArticleDetailTitle` provides article-specific Back behavior and status-dependent actions.

This island-based approach allows a folder title, table rows, tags, and other regions to load independently rather than blocking the entire page behind one request.

## Core Data Model

A Knowledge Base item is either a folder or an article. Both have an identifier and name, while article-only fields include content, summary, status, tags, timestamps, author information, and attachments.

Folders form a tree through `parentId`. A null parent represents the Knowledge Base root. The shared folder-tree utilities convert a flat Relay response into nested `FolderTreeNode` values, sort siblings with English numeric collation, and omit folders whose parent is absent from the supplied tree.

An article form uses a normalized local shape:

- `title` maps to the server-side article name.
- `body` maps to article content.
- `folderId` maps to the parent folder, with null representing the root.
- `tags` contains selected tag identifiers.
- `assignments` is loaded separately because assignment data comes from its own request.

The edit form therefore waits for both the article record and its assignments before seeding React Hook Form. This prevents an incomplete assignment request from being interpreted as an empty assignment list and accidentally removing existing relationships on the next save.

## Listing and Navigation Flow

A listing is represented by `KnowledgeBaseListing`, containing a parent folder, search text, and selected tag identifiers. With no search or tags, the query uses the `CHILDREN` scope and shows the current level. When either filter is active, it uses the `DESCENDANTS` scope and searches the entire subtree below the selected level.

```mermaid
flowchart LR
    Route["Route and URL Parameters"] --> State["Tag Search State"]
    State --> Args["Knowledge Base Listing Arguments"]
    Args --> Scope{"Filtered?"}
    Scope -->|"No"| Children["Current Folder Children"]
    Scope -->|"Yes"| Descendants["Folder Descendants"]
    Children --> Table["Relay Table"]
    Descendants --> Table
    Table --> RowActions["Row Actions"]
    RowActions --> Article["Article Detail or Edit"]
    RowActions --> Folder["Folder Dialogs"]
```

Search input is responsive because its local value can run ahead of the debounced URL value. Selected tags are encoded as repeated URL parameters in the form `tags=<id>:<key>`, preserving the complete filter across refresh and browser navigation. Filter changes reset cursor pagination in the same URL write so a cursor from a previous query cannot be reused with a new filter.

The list action model distinguishes folders and articles:

- Folder rows expose rename, move, and delete actions.
- Article rows expose edit, move, and archive actions.
- Archived article rows expose unarchive only.
- `data-no-row-click` prevents a menu click from also activating the row's navigation link.

Mutations mark the affected list as changed rather than attempting to predict its server-side page placement. This is important because ordering and pagination are server-defined.

## Article Lifecycle

Articles can be created directly in a selected folder or edited from their detail page. The form exposes two explicit save actions: Save as Draft and Save and Publish. The archive state is entered through the article's page rather than through the regular save status choices.

```mermaid
stateDiagram-v2
    [*] --> Draft
    [*] --> Published
    Draft --> Draft: "Save as Draft"
    Draft --> Published: "Save and Publish"
    Published --> Draft: "Save as Draft"
    Published --> Published: "Save and Publish"
    Draft --> Archived: "Archive"
    Published --> Archived: "Archive"
    Archived --> Draft: "Unarchive to draft"
    Archived --> Published: "Unarchive to published"
```

The save request combines article text, summary, folder placement, status, tags, assignment deltas, newly uploaded attachment identifiers, and attachment deletions. The summary is derived from the first 160 characters of the body. Optimistic tag identifiers are excluded until the server knows their permanent identifiers.

On success, the module marks the Knowledge Base list changed. It additionally refreshes archived articles when an archived record is restored, refreshes assigned-item views when customer or device assignments change, and invalidates the assigned-items query cache. On failure, it keeps the form available and reports the server or transport error through a destructive toast.

## Attachments and Inline Images

The module intentionally uses two different upload paths.

### Article Attachments

General attachments are uploaded before the article save. The client requests a temporary attachment upload URL, uploads the source, and retains the temporary identifier. Existing files removed from the form are retained in a deletion list. The save mutation receives both lists so the server can attach successful uploads and delete removed stored files in the same article write.

The form is locked while an upload is in progress. Failed uploads remain visible with an error status, and discarding a completed temporary upload invokes a cleanup mutation.

### Inline Markdown Images

Inline images need a durable URL because the Markdown body persists the URL. The image handler validates JPEG, PNG, and WebP files and rejects files larger than 10 MB. It then requests image metadata, uploads bytes to the returned presigned URL, and returns a stable image URL for Markdown to embed. This path is separate from temporary attachments because attachment upload URLs are not suitable for long-lived content references.

## Assignments

Articles can be assigned to organizations or devices. `AssignedArticlesTarget` converts an organization identifier or machine identifier into the corresponding Relay global identifier and records the target kind.

The assignment modal searches all Knowledge Base articles, preserves selected options while the search changes, and sends one `assignItem` mutation per selected article. Requests are run together with `Promise.allSettled`, allowing partial success to be reported accurately. Successful assignments refresh the assigned-articles view and notify the parent tab.

When an article is edited, assignments are handled as a delta. Unchanged assignment kinds are omitted, while changed organization or device lists are sent to the article save mutation. A maximum of 50 assigned identifiers per kind is enforced before the mutation is committed.

## Archive and Restore Behavior

Archiving removes an article from normal listings and makes it available in the archived view. The archived table uses `updatedAt` as the archive timestamp because archiving is the article's last change, falling back to `createdAt` when necessary.

Restoring an article requires a destination selected through the folder picker. The destination may be a folder or the root. A successful restore marks both the archived list and the normal Knowledge Base list as changed. The row action and unarchive dialog deliberately keep the restore operation separate from normal article editing.

## Loading, Error, and Consistency Strategy

The module uses scoped loading boundaries to keep table cells and titles stable while Relay data arrives. Cells such as the name, created date, and archived date render their own loading representation when `useLoadingScope` indicates that their fragment is not available. Query islands use `store-and-network` with a retry key so cached content can render quickly while still refreshing from the server.

Mutation completion generally follows a read-after-write strategy:

1. Commit the Relay mutation.
2. Show a success or failure toast.
3. Mark the affected list as changed.
4. Invalidate assignment data when applicable.
5. Let the listing read its page again using the server's ordering.

This avoids fragile client-side reconstruction of paginated lists and ensures that moves, folder creation, archiving, and restoration are reflected even when an item changes page.

## Dependency Boundaries

The module consumes shared frontend capabilities rather than defining replacements for them:

- OpenFrame frontend core supplies UI primitives, iconography, loading boundaries, toasts, and shared hooks.
- Relay supplies fragments, lazy queries, mutations, inline data reads, and generated GraphQL types.
- The application's assignment utilities supply assignment search, target identifiers, and assigned-item cache keys.
- Route and API helpers supply safe Back behavior, image URL resolution, error presentation, list refresh markers, and native file upload integration.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the pinned OpenFrame OSS Library preview package recorded in the repository ecosystem metadata. The Knowledge Base module uses that package as a UI and hook dependency; it does not publish a separate Knowledge Base package.

## Extension Guidance

When changing this module:

- Keep article record loading and assignment loading separate, but do not seed the edit form until both are ready.
- Use the existing list-refresh mechanism after mutations that can change pagination or folder membership.
- Preserve the distinction between temporary attachments and durable inline images.
- Add new folder destinations through the shared folder-tree utilities so cycle prevention and root handling remain consistent.
- Keep URL filter changes and cursor resets atomic.
- Prefer Relay fragments at component boundaries so loading states can remain local.
- Preserve the 50-item assignment limit unless the server contract changes with it.
- Reuse shared UI and error helpers instead of implementing feature-local equivalents.
