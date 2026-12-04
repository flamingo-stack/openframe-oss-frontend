# Listing and Folders

The Listing And Folders module provides the knowledge-base browsing model and folder-management interactions used by the OpenFrame web application. It combines hierarchical folder navigation with mixed folder and article listings, search and tag filtering, row-level actions, and modal workflows for creating and moving items.

The module is centered on Relay-backed GraphQL data. Folder pickers consume one unpaged folder tree, while the visible listing remains separately paged and is refreshed after mutations that can change its membership or order.

## Responsibilities

The Listing And Folders module is responsible for:

- Representing the current knowledge-base level with `parentId`, search text, and tag identifiers.
- Translating that representation into `knowledgeBaseItems` filter and search arguments.
- Building a nested, locale-aware folder tree from a flat GraphQL result.
- Converting folder trees into selectable action-menu items, including nested submenus.
- Preventing a folder from being moved into itself or one of its descendants.
- Rendering folder and article row actions through a common actions-cell contract.
- Creating folders through a Relay mutation and updating the cached folder tree.
- Moving folders or articles through a Relay mutation and refreshing the visible listing.
- Reporting successful and failed mutations through toast notifications.

## Architecture Overview

The module separates three concerns:

1. **Listing semantics** determine which records belong in the table at the current level.
2. **Folder-tree utilities** turn the server's flat folder collection into navigation and picker data.
3. **Mutation dialogs and row actions** initiate changes while coordinating Relay cache updates and list refreshes.

```mermaid
flowchart LR
    ListingState["Knowledge Base Listing"] --> ListingArgs["Listing Arguments"]
    ListingArgs --> GraphQLItems["knowledgeBaseItems Query"]
    GraphQLItems --> ItemTable["Folder And Article Table"]
    FolderAnswer["knowledgeBaseFolderTree Answer"] --> TreeBuilder["Folder Tree Builder"]
    TreeBuilder --> FolderPicker["Folder Picker Data"]
    ItemTable --> ActionsCell["Item Actions Cell"]
    ActionsCell --> MoveDialog["Move To Folder Modal"]
    ActionsCell --> NewFolderDialog["New Folder Modal"]
    MoveDialog --> MoveMutation["moveFolder Mutation"]
    NewFolderDialog --> CreateMutation["createFolder Mutation"]
    MoveMutation --> ListRefresh["Knowledge Base List Refresh"]
    CreateMutation --> FolderTreeCache["Relay Folder Tree Cache"]
    CreateMutation --> ListRefresh
```

## Core Data Model

### Knowledge Base Listing

`KnowledgeBaseListing` describes one view of the knowledge base:

| Field | Type | Meaning |
| --- | --- | --- |
| `parentId` | `string \| null` | The folder being browsed. `null` represents the knowledge-base root. |
| `search` | `string` | The current text search. An empty string means no search. |
| `tagIds` | `readonly string[]` | Tag filters applied to the listing. |

The listing is deliberately independent from pagination. The caller supplies the listing to `knowledgeBaseListingArgs`, then adds the page-related variables required by the table query.

### Folder Targets And Nodes

`FolderTarget` is the selection contract used by folder pickers. Its `id` is nullable so the root can be selected, and its `name` supplies the user-facing confirmation text. `ROOT_FOLDER` represents the root as `Knowledge Base`.

`FolderTreeNode` is the recursive view model used by menus and pickers:

- `id` identifies the folder.
- `name` is the display name.
- `children` contains nested folders.

The server-facing flat representation includes `parentId`. The tree representation intentionally omits `parentId` after nesting has been established.

## Listing Semantics

### Child Listings And Subtree Listings

A listing without a search term or tag filter is a direct-child view. It shows the folders and articles immediately inside `parentId`.

A listing with either a non-empty search term or at least one tag filter is a subtree view. It can return matching records at any depth below `parentId`, so rows may belong to different folders.

`isSubtreeListing` is the single predicate that determines this distinction:

```mermaid
flowchart TD
    Start["Listing"] --> SearchCheck{"Search Is Non Empty"}
    SearchCheck -->|"Yes"| Descendants["Use Descendants Scope"]
    SearchCheck -->|"No"| TagCheck{"Has Tag Filters"}
    TagCheck -->|"Yes"| Descendants
    TagCheck -->|"No"| Children["Use Children Scope"]
```

### GraphQL Arguments

`knowledgeBaseListingArgs` creates the filter sent with the listing query:

- `parentId` is passed through unchanged.
- `type: null` requests folders and articles together, with folders first according to the server listing behavior.
- `tagIds` is copied into a new array when filters exist; otherwise it is sent as `null`.
- `scope` is `KnowledgeBaseScope.DESCENDANTS` for subtree listings and `KnowledgeBaseScope.CHILDREN` for direct-child listings.
- The search string is sent as `null` when empty, otherwise as the supplied search value.

This keeps query construction consistent across browsing, searching, and tag filtering.

## Folder Tree Construction

### Building The Tree

`buildFolderTree` accepts a flat collection of folders and groups them by `parentId` in a map. It then recursively reads the group for each parent and sorts siblings before creating child nodes.

Sorting uses `Intl.Collator` with English collation, numeric comparison, and accent sensitivity. Consequently, names are ordered in a way that matches the server's documented ordering, including natural numeric order such as `Folder 2` before `Folder 10`.

A folder whose parent is not present in the supplied collection is not attached to the root and is therefore omitted from the returned tree. This is intentional: the function only displays folders that can be connected to the supplied tree answer.

```mermaid
flowchart TD
    FlatFolders["Flat Folder Records"] --> GroupByParent["Group By parentId"]
    GroupByParent --> RootGroup["Read Root Group"]
    RootGroup --> SortSiblings["Sort Siblings With Natural Collation"]
    SortSiblings --> CreateNodes["Create Folder Tree Nodes"]
    CreateNodes --> ChildGroup["Read Each Child Group"]
    ChildGroup --> SortSiblings
    CreateNodes --> FolderTree["Nested Folder Tree"]
```

### Reading Relay Inline Data

`readFolderTree` adapts Relay fragment references into the flat shape required by `buildFolderTree`. It reads `id`, `name`, and `parentId` from the inline `folderTree_folder` fragment and normalizes a missing parent identifier to `null` before building the tree.

The inline fragment keeps this utility independent from a particular component's parent fragment while still ensuring the tree only reads fields declared for its data contract.

### Looking Up Folder Names

`findFolderName` recursively searches a tree by identifier. It returns the matching display name or `null` when the identifier is not represented in the current tree. The null result is important for stale or partial tree data because callers can distinguish an unknown folder from a valid folder with an empty name.

## Folder Menu Behavior

`folderMenuItems` converts a tree into `ActionsMenuItem` values. A leaf folder is a directly selectable item. A folder with children becomes a submenu whose first option selects the folder itself, followed by a separator and the nested descendants.

The optional `excludeFolderId` is applied at every level. Excluding a folder removes that folder and its complete subtree from the menu. The move dialog uses this behavior to prevent a folder from becoming its own descendant through a move operation.

```mermaid
flowchart TD
    Tree["Folder Tree"] --> Visit["Visit Folder Node"]
    Visit --> HasChildren{"Has Child Folders"}
    HasChildren -->|"No"| Leaf["Selectable Leaf Item"]
    HasChildren -->|"Yes"| Submenu["Submenu With Self Option"]
    Submenu --> Descendants["Nested Child Items"]
    Exclude["Excluded Folder Identifier"] --> Visit
    Leaf --> Select["onSelect Folder Target"]
    Submenu --> Select
```

## Row Actions

`KnowledgeBaseItemActionsCell` is the common action-menu cell for table rows. It reads the row's identifier and type through the `knowledgeBaseItemActionsCell_item` fragment and chooses actions based on whether the row is a folder or an article.

### Article Actions

Articles expose:

- **Edit**, which links to the article's edit route generated by `routes.knowledgeBase.edit`.
- **Move to folder**, which asks the table to open the move dialog.
- **Archive**, which asks the table to open the archive dialog. The archive workflow belongs to the broader knowledge-base feature rather than this module's supplied core components.

### Folder Actions

Folder actions are delegated to `folderMenuGroups`. The supplied action cell does not duplicate those actions; it passes the same `onOpen` dialog callback used by article actions.

### Row Interaction Safety

The action cell marks its wrapper with `data-no-row-click` and enables pointer events on the menu container. This prevents clicking the overflow menu from also activating the row's navigation link.

While a row is in a loading scope, the action trigger remains present but its menu has no items. This preserves the table shape without attempting to read a fragment that is not ready.

## Creating A Folder

`NewFolderModal` creates a folder under the selected parent. The parent is supplied as a nullable identifier, so the same dialog supports both root-level and nested folder creation.

### Input Rules

The dialog trims the entered name before submission. Submission is allowed only when the trimmed name is non-empty and no mutation is in flight. Pressing Enter submits the same validated value and prevents the browser's default input behavior.

The name is cleared when the modal begins closing. The reset happens during the render transition rather than in an effect so the closing animation does not briefly display stale input.

### Mutation And Cache Behavior

The dialog sends the following mutation variables:

- `name`: the trimmed folder name.
- `parentId`: the selected parent identifier, or `null` for the root.

The mutation returns `id`, `name`, and `parentId`, which are the fields required by folder pickers. Its Relay updater calls `addToFolderTree` with the created record. If the folder tree is present in the store, the record is appended unless it is already known. The paged listing is separately marked as changed because the new folder may belong to another page or affect server ordering.

Success produces a `Folder created` toast and closes the dialog. Failure uses `getRelayErrorMessage` to produce a user-facing `Create folder failed` toast without changing the listing state.

```mermaid
flowchart TD
    OpenCreate["Open New Folder Modal"] --> EnterName["Enter Folder Name"]
    EnterName --> TrimName["Trim Name"]
    TrimName --> Validate{"Name Is Non Empty"}
    Validate -->|"No"| EnterName
    Validate -->|"Yes"| Create["createFolder Mutation"]
    Create --> Success{"Mutation Succeeds"}
    Success -->|"Yes"| AddTree["Add Record To Folder Tree Cache"]
    AddTree --> RefreshCreate["Mark Knowledge Base Listing Changed"]
    RefreshCreate --> ToastCreate["Show Success Toast And Close"]
    Success -->|"No"| ErrorCreate["Show Error Toast"]
```

## Moving A Folder Or Article

`MoveToFolderModal` accepts a Relay fragment reference for the item being moved. The fragment supplies the item's `id`, `type`, and `name`, which are used for mutation variables, self-move protection, and success messaging.

### Destination Selection

The dialog stores a nullable `FolderTarget` selected by `FolderPicker`. A null target means no destination has been selected and disables the Move button. A selected root target has a null identifier and is valid once the picker supplies it as a target.

For folder rows, the current folder identifier is passed as `excludeFolderId`. Because the folder menu excludes the folder and all descendants, the user cannot create a cycle by selecting the moved folder or a nested folder. Article rows do not need this exclusion and pass `null`.

### Mutation And Refresh Behavior

The dialog sends `id` and the selected target's `parentId` to `moveFolder`. The response includes the moved item's new parent and the parent's name, allowing search results to display the row's current folder without requiring a separate lookup.

After a successful move, the dialog marks the knowledge-base listing as changed. This is required because the item may leave the current level, enter it from another level, or remain visible through a subtree search. The dialog then shows a `Moved` toast containing the item and destination names and closes.

The mutation is guarded against duplicate confirmation while in flight. Cancel is also disabled during the request. Errors are converted with `getRelayErrorMessage` and shown as `Move failed` without closing the dialog.

```mermaid
flowchart TD
    OpenMove["Open Move To Folder Modal"] --> SelectTarget["Select Folder Or Root"]
    SelectTarget --> Confirm{"Target Selected And Not In Flight"}
    Confirm -->|"No"| SelectTarget
    Confirm -->|"Yes"| Move["moveFolder Mutation"]
    Move --> SuccessMove{"Mutation Succeeds"}
    SuccessMove -->|"Yes"| RefreshMove["Mark Knowledge Base Listing Changed"]
    RefreshMove --> ToastMove["Show Moved Toast And Close"]
    SuccessMove -->|"No"| ErrorMove["Show Move Failed Toast"]
```

## Relay Store And List Refreshing

The module treats the folder tree and paged listings differently because they have different data lifecycles.

### Folder Tree Cache

The folder tree is a single unpaged root field named `knowledgeBaseFolderTree`. `addToFolderTree` and `removeFromFolderTree` edit that linked-record collection in place when it exists in the Relay store. They are defensive:

- If the field is absent, the updater does nothing.
- A create operation does not add a duplicate record with the same data identifier.
- A delete operation filters out only the requested identifier.

### Paged Listings

Visible listings are not edited directly by these helpers. Mutations call `markListChanged('knowledgeBase')`, allowing the list query to read its page again. This is important for server-defined ordering and for records that move across folder levels or search results.

```mermaid
flowchart LR
    Mutation["Folder Mutation"] --> TreeDecision{"Unpaged Tree In Store"}
    TreeDecision -->|"Yes"| TreeUpdate["Update knowledgeBaseFolderTree"]
    TreeDecision -->|"No"| NoTreeChange["Leave Tree Cache Unchanged"]
    Mutation --> PageRefresh["markListChanged knowledgeBase"]
    PageRefresh --> Requery["Read Visible Listing Page Again"]
```

## End-To-End Interaction

The following flow shows how a user action travels through the module:

```mermaid
flowchart TD
    User["Knowledge Base User"] --> Listing["Listing View"]
    Listing --> Query["Relay Listing Query"]
    Query --> Rows["Folder And Article Rows"]
    Rows --> Menu["Row Actions Menu"]
    Menu --> Dialog["Create Or Move Dialog"]
    Dialog --> ValidateAction["Validate Input Or Destination"]
    ValidateAction --> Mutation["Relay GraphQL Mutation"]
    Mutation --> Cache["Update Relevant Relay Cache"]
    Mutation --> Refresh["Mark Listing Changed"]
    Cache --> UI["Updated Picker Data"]
    Refresh --> UI
    UI --> Listing
```

## Error And Loading Behavior

The supplied components use consistent mutation-state behavior:

- Mutation controls are disabled while a request is in flight.
- The primary action displays a loading state during submission.
- Invalid input or a missing destination prevents a mutation from being committed.
- Relay errors are normalized through `getRelayErrorMessage` before being shown to the user.
- Successful operations show a success toast and close the relevant modal.
- Failed operations show a destructive toast and keep the modal available for correction or retry.
- The row action cell renders an inert empty menu while its row fragment is still loading.

## Dependencies And Integration Boundaries

The module relies on the following platform capabilities:

| Dependency | Role |
| --- | --- |
| Relay GraphQL | Inline fragments, fragment reads, mutations, and store updaters. |
| Generated schema enums | Supplies `KnowledgeBaseScope` and `KnowledgeBaseItemType`. |
| OpenFrame frontend core UI | Action menus, buttons, inputs, labels, and loading scopes. |
| OpenFrame frontend core hooks | Toast notifications. |
| Knowledge-base route helpers | Builds the article edit destination. |
| List refresh utility | Requests a fresh knowledge-base listing after mutations. |
| API error helper | Converts Relay errors into readable messages. |
| Shared modal and folder picker components | Provides the modal shell and destination selection surface. |

The module publishes no standalone service or package. It is a feature slice inside the OpenFrame OSS Frontend application and consumes the shared `@flamingo-stack/openframe-frontend-core` UI and hook packages.

## Source Files

The implementation described here is in the following verified files:

- [`folder-tree.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/knowledge-base/components/shared/folder-tree.ts) — folder targets, tree construction, lookup, and menu conversion.
- [`knowledge-base-listings.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/knowledge-base/components/shared/knowledge-base-listings.ts) — listing semantics, GraphQL arguments, and Relay tree updates.
- [`knowledge-base-item-actions-cell.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/knowledge-base/components/item-list/knowledge-base-item-actions-cell.tsx) — folder and article row actions.
- [`move-to-folder-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/knowledge-base/components/dialogs/move-to-folder-modal.tsx) — move destination selection and mutation workflow.
- [`new-folder-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/knowledge-base/components/dialogs/new-folder-modal.tsx) — folder creation form and mutation workflow.

## Maintenance Guidance

When changing this module, preserve the following contracts:

1. Keep direct-child browsing distinct from subtree search and tag filtering.
2. Keep folder picker data unpaged and listing data refreshable independently.
3. Preserve natural, case-insensitive sibling ordering unless the server ordering contract changes.
4. Exclude a moved folder's complete subtree from its destination menu.
5. Keep root selection represented by a null folder identifier.
6. Refresh the visible listing after create and move mutations rather than assuming the current page can be patched locally.
7. Keep mutation controls and modal state safe during in-flight requests and close transitions.
8. Keep visible text in user-facing names while retaining the existing GraphQL field and route contracts.
