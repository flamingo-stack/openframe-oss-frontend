# Ui File Manager

The Ui File Manager module is a reusable, client-side React file-browser surface provided by the `@flamingo-stack/openframe-frontend-core` artifact. It presents a navigable directory listing with breadcrumbs, search, selection, clipboard actions, uploads, per-item menus, file-type icons, and loading and empty states.

The module is consumed by this repository through the pinned preview package `@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation is maintained in the [OpenFrame OSS Library file-manager source](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager).

## Purpose and Scope

Ui File Manager owns presentation and interaction wiring for a file hierarchy. It does not perform filesystem reads, search, uploads, clipboard mutations, or file operations itself. Instead, the host supplies the current file list and state, then handles callbacks such as `onNavigate`, `onSearch`, `onSelectFile`, and `onFileAction`.

The module supports two related listing modes:

- **Folder mode**: folders can be opened and the current path is represented by breadcrumbs.
- **Search-result mode**: when `searchQuery` is truthy, row clicks report the selected `FileItem` through `onFileClick`, and rows display their full path.

## Architecture Overview

`FileManager` is the composition root. It derives breadcrumbs and navigation paths, establishes the loading announcement boundary, and composes the action bar, search input, and table. `FileManagerTable` owns list-level selection and loading rows. `FileManagerTableRow` owns row-level interaction, file presentation, and the context menu. The remaining components provide focused visual primitives.

```mermaid
flowchart TD
    Host["Host application state and callbacks"] --> Manager["FileManager"]
    Manager --> Region["LoadingRegion"]
    Manager --> Breadcrumb["FileManagerBreadcrumb"]
    Manager --> Actions["FileManagerActionBar"]
    Manager --> Search["Search input"]
    Manager --> Table["FileManagerTable"]
    Table --> Header["Selection header"]
    Table --> Row["FileManagerTableRow"]
    Row --> Icon["FileIcon"]
    Row --> Menu["FileManagerContextMenu"]
    Table --> Empty["FileManagerEmpty"]
    Manager --> Host
    Row --> Host
    Actions --> Host
    Breadcrumb --> Host
    Search --> Host
```

## Component Responsibilities

### FileManager

Source: [file-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager.tsx)

`FileManager` coordinates the complete surface.

- Wraps the content in `LoadingRegion` with the announcement label `Loading files`.
- Combines the explicit `loading` prop with the surrounding loading scope. Either source puts the table into its loading form and makes static controls inert.
- Builds breadcrumb items from `currentPath`.
- Recognizes both POSIX-style separators and Windows-style separators, including drive roots such as `C:\\`.
- Routes breadcrumb clicks to both `onBreadcrumbClick` and `onNavigate`.
- Builds a child folder path from the current path and calls `onFolderOpen` followed by `onNavigate`.
- Optionally renders actions and search controls.
- Passes `searchQuery` truthiness to the table as `isSearchResult`.

The component preserves the surrounding layout while data is loading: the breadcrumb, action bar, and search input remain rendered but are marked inert, while the table keeps its header and replaces rows with skeletons.

### FileManagerBreadcrumb

Source: [file-manager-breadcrumb.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-breadcrumb.tsx)

`FileManagerBreadcrumb` renders an ordered path as compact link-style buttons separated by chevrons. The final item receives `aria-current="page"`. Each item reports its path through `onItemClick`; the parent decides how to load that path.

### FileManagerActionBar

Source: [file-manager-action-bar.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-action-bar.tsx)

The action bar exposes the module-level commands:

- New Folder
- Copy
- Cut
- Paste
- Upload
- Select All

Copy and Cut are disabled when `hasSelection` is false. Paste is disabled when `canPaste` is false. The buttons only invoke callbacks; the host owns command execution and error handling.

### FileManagerTable

Source: [file-manager-table.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-table.tsx)

`FileManagerTable` renders a fixed column structure:

| Column | Behavior |
| --- | --- |
| Selection | Optional header and row checkboxes. The header represents all-selected or partially-selected state. |
| Name | File or folder icon and truncated name. Search results may also show the item path. |
| Size | Displays the supplied `FileItem.size` string. |
| Edited | Displays the supplied `FileItem.modified` string. |
| Actions | Per-row context menu and a folder navigation chevron. |

When no files are present and the table is not loading, it renders `FileManagerEmpty`. While loading, it renders eight representative skeleton rows. The table uses a scrollable row region inside a full-height bordered frame.

Selection is controlled by `selectedFiles`. The table derives `allSelected` and `someSelected` from the supplied identifiers and delegates changes through `onSelectFile` and `onSelectAll`.

### FileManagerTableRow

Source: [file-manager-table-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-table-row.tsx)

A row renders a supplied `FileItem` or its loading form. Its interaction rules are:

- Clicking the row invokes `onClick`, except when the click originated in an element marked as not participating in row clicks.
- Checkbox changes invoke `onSelect`.
- Double-click behavior is supplied by the parent. In folder mode, the table uses it to open folders.
- Right-click prevents the browser menu and reports the event through `onContextMenu`.
- The trailing chevron is rendered only for folders and invokes the double-click callback.
- The row context menu reports a `FileAction` through `onActionClick`.

The row shares layout constants with its skeleton and the table header, keeping columns aligned during loading. Long names and paths are truncated with their full values available as titles.

### FileManagerContextMenu

Source: [file-manager-context-menu.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-context-menu.tsx)

The menu supports Download, Copy, Rename, Cut, and Delete. Download is shown for files or when a selection exists. Rename is hidden when a selection exists. Delete is separated from the preceding commands. Menu clicks stop propagation so selecting an operation does not also activate the row.

The menu accepts a controlled `open` state and `onOpenChange`, allowing the row to close it after forwarding an action.

### FileIcon

Source: [file-icon.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-icon.tsx)

`FileIcon` chooses a Lucide icon from the item type and extension:

- Folders use `Folder`.
- Documents use `FileText`.
- Images use `Image`.
- Video uses `FileVideo`.
- Audio uses `FileAudio`.
- Source and markup files use `FileCode`.
- Archives use `FileArchive`.
- Unknown or missing extensions use `File`.

The supported size values are `sm`, `md`, and `lg`. Folder icons use the accent color, while file icons use the secondary text color. The extension comparison is case-insensitive.

### FileManagerEmpty

Source: [file-manager-empty.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/file-manager-empty.tsx)

The empty state communicates that no files or folders were found and explains that the folder is empty. An optional action button lets the host provide a recovery or creation command. The default copy is suitable for an empty folder but can be replaced through `FileManagerEmptyProps`.

## Data Model and Public Types

Source: [types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-manager/types.ts)

### FileItem

A `FileItem` is the row-level data contract:

| Field | Meaning |
| --- | --- |
| `id` | Stable identifier used for selection and row keys. |
| `name` | Display name and the basis for folder navigation. |
| `type` | Either `file` or `folder`. |
| `size` | Optional already-formatted size string. |
| `modified` | Display-ready edited timestamp string. |
| `path` | Item path, used for search-result context and titles. |
| `icon` | Optional custom React node retained by the type contract. |
| `isSelected` | Optional item-level selection hint retained by the type contract; active selection is controlled by `selectedFiles`. |

### FileAction

The action union is `download`, `copy`, `rename`, `cut`, `zip`, `delete`, `paste`, `upload`, and `new-folder`. The action bar emits the module-level actions without a file identifier. Row menus emit item actions with the relevant file identifier through the table and manager callbacks.

### Main Props

`FileManagerProps` separates display state from host behavior:

- `files`, `currentPath`, and `selectedFiles` are controlled state.
- `searchQuery` controls the displayed query and also switches the table into search-result behavior when non-empty.
- `loading`, `region`, and `isSearching` control loading presentation and announcements.
- `showCheckboxes`, `showSearch`, and `showActions` select optional UI regions.
- `canPaste` and `disableSearch` control command and input availability.
- `resultsCount` is accepted as part of the public contract for integrations that track result totals.
- Callback props report navigation, search, selection, folder opening, item clicks, and actions.

## Interaction and Data Flow

The host is the source of truth. A typical navigation or operation follows this sequence:

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant Manager as "FileManager"
    participant Table as "FileManagerTable"
    participant Row as "FileManagerTableRow"
    participant Menu as "Context menu"

    Host->>Manager: Provide files, path, selection, and loading state
    Manager->>Table: Render controlled listing
    Host->>Manager: User clicks breadcrumb or folder
    Manager->>Host: onNavigate(path)
    Host->>Manager: Provide the next folder listing
    Host->>Row: User selects an item
    Row->>Table: onSelect(selected)
    Table->>Manager: onSelectFile(fileId, selected)
    Manager->>Host: Forward selection change
    Host->>Menu: User chooses an item action
    Menu->>Row: onAction(action)
    Row->>Manager: onFileAction(action, fileId)
    Manager->>Host: Forward operation request
```

## Navigation Semantics

`FileManager` always starts breadcrumbs with `Root` at the empty path. For POSIX paths, each non-empty segment is accumulated with `/`; the root path is represented as `/`. For Windows paths, drive letters are promoted to their own breadcrumb item and subsequent segments use `\\`.

Opening a folder uses the current path and the folder name:

```mermaid
flowchart TD
    Start["Folder open event"] --> RootCheck{"At root path?"}
    RootCheck -->|"yes"| DriveCheck{"Folder name is a drive?"}
    DriveCheck -->|"yes"| DrivePath["Use drive path with a trailing separator"]
    DriveCheck -->|"no"| RootChild["Use folder name"]
    RootCheck -->|"no"| Separator["Choose separator from current path"]
    Separator --> Join["Join current path and folder name"]
    DrivePath --> Notify["Call onFolderOpen and onNavigate"]
    RootChild --> Notify
    Join --> Notify
```

The host should treat the callback as a request to load data and then rerender `files`, `currentPath`, and any selection state. The component does not mutate the path internally.

## Loading, Empty, and Search States

### Loading

Loading is active when either the explicit `loading` prop or an enclosing loading scope is active. `LoadingRegion` announces the state when `region` is true. The table retains its header and renders eight inert skeleton rows. Controls above the table remain visible but are inert and marked as hidden from assistive technology while the read is in progress.

Set `region` to false when Ui File Manager is already nested inside another loading announcement boundary to avoid duplicate announcements.

### Empty

An empty, non-loading list renders the default empty state. Because the default table path does not pass a custom action to `FileManagerEmpty`, hosts that need a creation button should provide that action in an enclosing experience or compose the lower-level empty component directly.

### Search

When `searchQuery` is non-empty, `FileManager` sets `isSearchResult` on the table. In that mode:

- Rows show the item path beneath the name.
- A row click invokes `onFileClick` with the complete `FileItem`.
- Folder-opening behavior is not used for the row click or double-click path.
- The host remains responsible for querying and replacing `files`.

`isSearching` displays pending state in the search input. It does not perform a search by itself.

## Accessibility and Interaction Details

- Breadcrumbs use a navigation landmark and mark the current location with `aria-current="page"`.
- Loading rows are inert and hidden from assistive technology while the loading region announces the operation.
- Checkboxes are available for keyboard and pointer selection when `showCheckboxes` is enabled.
- Menu and chevron buttons stop propagation so their actions do not accidentally trigger row navigation.
- File and path labels are truncated visually but expose their complete values through title attributes.
- The context menu is rendered through the shared dropdown primitives and is aligned independently from the row surface.

## Integration Guidance

A host integration should:

1. Keep `files`, `currentPath`, and `selectedFiles` in controlled state.
2. Load a directory after receiving `onNavigate` or `onFolderOpen`.
3. Implement search outside the component and pass the resulting rows back through `files`.
4. Execute `FileAction` operations outside the component, including confirmation and error reporting for destructive actions.
5. Set `canPaste` based on the host clipboard model and set `loading` around directory reads.
6. Use stable `FileItem.id` values so selection and row reconciliation remain predictable.

The module is a UI boundary, not a storage or transport layer. Filesystem permissions, authentication, download URLs, upload progress, rename validation, and conflict resolution must be supplied by the consuming application.

## Dependency and Ownership Notes

All implementation components documented here come from the OpenFrame OSS Library rather than this repository's application source. The frontend consumes them through the `@flamingo-stack/openframe-frontend-core` npm artifact at the pinned preview version recorded for this repository. The component source links above point to the exact library revision used by the component inventory.
