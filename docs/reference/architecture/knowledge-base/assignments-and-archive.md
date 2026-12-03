# Assignments and Archive

## Overview

The Assignments And Archive module provides the knowledge-base workflows for associating articles with customers or devices and restoring archived articles to a folder. It is implemented as a focused set of React components under the knowledge-base application area:

- `AssignArticleModal` searches for articles and submits one assignment mutation per selected article.
- `AssignedArticlesTarget` defines the target identity used by assignment lists, filters, and mutations.
- `ArchivedArticleActionsCell` exposes the archive-row action that opens the restore flow.
- `UnarchiveArticleModal` selects a destination folder and submits the unarchive mutation.

The module is presentation and orchestration code. Relay GraphQL mutations perform the server-side changes, while list-refresh signaling causes the affected knowledge-base views to read current data again.

## Scope And Responsibilities

### Assignment Responsibilities

The assignment flow supports assigning one or more knowledge-base articles to either:

- A customer organization, represented by `AssignmentTargetType.ORGANIZATION`.
- A device, represented by `AssignmentTargetType.DEVICE`.

The modal deliberately searches all knowledge-base articles, including articles already assigned to the target. The server handles an existing assignment response, so the client can submit every selected article without maintaining a second client-side eligibility rule.

### Archive Responsibilities

The archive flow supports restoring an archived article to a selected folder. The action menu contains only `Unarchive`, reflecting the available action in this surface. The restore modal requires a folder selection, including the root folder, before it commits the mutation.

### Out Of Scope

This module does not define the article editor, folder tree, listing table, or assignment search implementation. Those capabilities are consumed at their boundaries:

- The assignment modal consumes `useAssignmentSearch` from the shared assignments area.
- The restore modal consumes `FolderPicker`, `FolderTarget`, and `ROOT_FOLDER` from the knowledge-base shared folder components.
- The surrounding table owns row dialogs and supplies callbacks such as `onUnarchive`.

## Architecture Overview

```mermaid
flowchart TD
    KnowledgeBaseSurface["Knowledge Base Surface"] --> AssignmentModal["Assign Article Modal"]
    KnowledgeBaseSurface --> ArchiveTable["Archived Article Table"]
    ArchiveTable --> ActionsCell["Archived Article Actions Cell"]
    ActionsCell --> UnarchiveModal["Unarchive Article Modal"]
    AssignmentModal --> AssignmentTarget["Assigned Articles Target"]
    AssignmentModal --> AssignmentSearch["Shared Assignment Search"]
    AssignmentModal --> AssignMutation["assignItem Mutation"]
    UnarchiveModal --> FolderPicker["Shared Folder Picker"]
    UnarchiveModal --> UnarchiveMutation["unarchiveArticle Mutation"]
    AssignMutation --> KnowledgeBaseApi["Knowledge Base API"]
    UnarchiveMutation --> KnowledgeBaseApi
    KnowledgeBaseApi --> RefreshSignals["List Refresh Signals"]
    RefreshSignals --> KnowledgeBaseSurface
```

The module has two independent mutation paths. Assignment uses a repeated `assignItem` mutation for selected articles. Archive restoration uses one `unarchiveArticle` mutation with a destination folder. Both paths notify the surrounding knowledge-base UI after a successful server change.

## Core Components

### Assign Article Modal

Source: `apps/web/src/app/(app)/knowledge-base/components/assigned-articles/assign-article-modal.tsx`

`AssignArticleModal` is a client component with the following public contract:

| Prop | Purpose |
| --- | --- |
| `target` | Customer or device receiving the article assignments. |
| `isOpen` | Controls modal visibility. |
| `onClose` | Closes the modal. |
| `onAssigned` | Refreshes the page-specific assigned-article view after at least one success. |

The modal combines the shared `Autocomplete`, `Button`, and `FieldWrapper` components with `SimpleModal`. It obtains searchable article options through `useAssignmentSearch` using `AssignmentTargetType.KNOWLEDGE_ARTICLE`.

#### Selection State

The autocomplete is multi-select. Its selected values are article IDs, while its displayed options are `{ value, label }` records. Because searching can remove a selected article from the current result set, the component merges selected options back into the option list:

1. Build the set of currently listed option IDs.
2. Append selected options that are not currently listed.
3. Reconstruct selected option records from the merged list when the selection changes.

This preserves labels for selected chips and prevents a selected article from disappearing merely because the search query changed.

#### Submission Behavior

On submission, the modal:

1. Returns immediately when no article is selected or a submission is already running.
2. Sets the submitting state, disabling the picker and modal actions.
3. Creates one `assignItem` request for each selected article.
4. Starts all requests together with `Promise.allSettled`.
5. Counts successful and failed requests independently.
6. Marks `assignedItems` as changed and invokes `onAssigned` when at least one request succeeds.
7. Closes the modal and shows a success toast only when every request succeeds.
8. Shows a destructive partial-failure or total-failure toast when one or more requests fail.

There is no batch mutation in this component. Partial success is intentionally retained: successful assignments remain applied, while the error message reports the first rejected request.

### Assigned Articles Target

Source: `apps/web/src/app/(app)/knowledge-base/components/assigned-articles/assigned-articles-target.ts`

`AssignedArticlesTarget` is the common target model used by the assigned-article surface:

```typescript
interface AssignedArticlesTarget {
  readonly targetType: AssignmentTargetType.ORGANIZATION | AssignmentTargetType.DEVICE;
  readonly targetId: string;
}
```

The target ID is a Relay global ID. The helper constructors translate the IDs already held by customer and device pages:

| Helper | Target type | Global ID encoding |
| --- | --- | --- |
| `customerArticlesTarget(organizationId)` | Organization | `Organization` plus the organization ID |
| `deviceArticlesTarget(machineId)` | Device | `Machine` plus the machine ID |

`targetNoun` provides the user-facing noun for empty states: `customer` for organization targets and `device` for device targets.

The same target object supplies the target side of the assignment mutation and the `assignedTo` filter used by knowledge-base item and tag queries. Keeping the type and global ID together prevents customer and device pages from constructing incompatible assignment inputs.

### Archived Article Actions Cell

Source: `apps/web/src/app/(app)/knowledge-base/components/archive/archived-article-actions-cell.tsx`

`ArchivedArticleActionsCell` is a small table action cell with one prop, `onUnarchive`. It renders an `ActionsMenuDropdown` containing the `Unarchive` action and a box-archive icon from the shared frontend component library.

The cell includes two interaction safeguards:

- `data-no-row-click` prevents the table row's navigation handler from firing when the action menu is used.
- `pointer-events-auto` keeps the action cell interactive when the table applies row-level pointer behavior.

The cell does not own dialog state or mutation state. The parent table supplies the callback and therefore controls the row dialog lifecycle.

### Unarchive Article Modal

Source: `apps/web/src/app/(app)/knowledge-base/components/dialogs/unarchive-article-modal.tsx`

`UnarchiveArticleModal` receives a Relay article fragment key, visibility state, and close callback. Its fragment reads the article's `id` and `name`, allowing the modal to display the article identity in the success message while keeping the mutation input tied to the Relay record.

The modal uses `FolderPicker` to choose a `FolderTarget`. The root folder is valid and is used as the picker placeholder through `ROOT_FOLDER`. The `Unarchive` button remains disabled until a target exists or while the mutation is in flight.

When the mutation completes successfully, the component:

1. Marks both `archivedArticles` and `knowledgeBase` lists as changed.
2. Shows a success toast stating that the article was restored.
3. Closes the modal.

When the mutation fails, it preserves the dialog and shows a destructive toast produced through `getRelayErrorMessage`.

## Data And Mutation Model

```mermaid
classDiagram
    class AssignedArticlesTarget {
        +AssignmentTargetType targetType
        +string targetId
    }
    class ArticleOption {
        +string value
        +string label
    }
    class AssignArticleModalProps {
        +AssignedArticlesTarget target
        +boolean isOpen
        +function onClose
        +function onAssigned
    }
    class UnarchiveArticleModalProps {
        +KnowledgeBaseItem article
        +boolean isOpen
        +function onClose
    }
    AssignedArticlesTarget --> AssignArticleModalProps : supplies target
    AssignArticleModalProps --> ArticleOption : selects many
    UnarchiveArticleModalProps --> KnowledgeBaseItem : reads fragment
```

### Assignment Mutation Inputs

The assignment mutation sends these values for each selected article:

| Input | Source |
| --- | --- |
| `itemId` | Selected article option value |
| `itemType` | `AssignmentItemType.KNOWLEDGE_ARTICLE` |
| `targetType` | `AssignedArticlesTarget.targetType` |
| `targetId` | `AssignedArticlesTarget.targetId` |

The mutation requests the resulting assignment `id`. The component does not use the returned record to reorder or update the list locally; it relies on the server-backed assigned-article list after refresh.

### Unarchive Mutation Inputs And Results

The unarchive mutation sends:

| Input | Source |
| --- | --- |
| `id` | Article fragment ID |
| `parentId` | Selected folder target ID |

It requests the restored item's `id`, `status`, `parentId`, parent name, and `updatedAt`. These fields describe the restored state and are available to the Relay response, while list refresh causes the surrounding views to obtain their complete current records.

## Assignment Flow

```mermaid
sequenceDiagram
    participant User
    participant Modal as Assign Article Modal
    participant Search as Assignment Search
    participant Relay
    participant API as Knowledge Base API
    participant Lists as Assigned Article Lists
    User->>Modal: Open modal
    Modal->>Search: Search knowledge articles
    Search-->>Modal: Return article options
    User->>Modal: Select one or more articles
    User->>Modal: Click Assign
    Modal->>Relay: Start one assignItem request per article
    Relay->>API: Submit assignment mutations together
    API-->>Relay: Return successes and failures
    Relay-->>Modal: Settle all requests
    Modal->>Lists: Mark assignedItems changed when any succeeds
    Modal-->>User: Show success or partial-failure toast
    Modal->>Lists: Invoke onAssigned after any success
```

The search query is active only while the modal is open. Search results are server-filtered because the autocomplete sets `disableClientFilter`. Selected options remain visible even when the current query no longer returns them.

## Archive Restoration Flow

```mermaid
flowchart TD
    ArchivedRow["Archived Article Row"] --> ActionMenu["Actions Menu"]
    ActionMenu --> UnarchiveDialog["Unarchive Article Dialog"]
    UnarchiveDialog --> ChooseFolder["Choose Destination Folder"]
    ChooseFolder --> ValidTarget{{"Folder Selected?"}}
    ValidTarget -->|"No"| ChooseFolder
    ValidTarget -->|"Yes"| CommitRestore["Commit unarchiveArticle"]
    CommitRestore --> RestoreSuccess{{"Mutation Succeeds?"}}
    RestoreSuccess -->|"No"| ErrorToast["Show Error Toast"]
    RestoreSuccess -->|"Yes"| MarkLists["Refresh Archived And Knowledge Base Lists"]
    MarkLists --> SuccessToast["Show Success Toast"]
    SuccessToast --> CloseDialog["Close Dialog"]
```

The destination is selected before the request is sent. Closing the dialog clears the selected folder during the close transition, avoiding stale state appearing during modal animation when the dialog is reopened.

## State Management And Lifecycle

### Modal Reset Behavior

Both modals track the previous open state and clear transient state when `isOpen` changes from true to false during render:

- `AssignArticleModal` clears selected articles and the search input.
- `UnarchiveArticleModal` clears the selected folder.

The implementation intentionally avoids an effect for this reset. The component comments explain that an effect would allow stale values to remain visible for a frame during the closing animation.

### In-Flight Guards

The assignment modal uses `isSubmitting` and the unarchive modal uses Relay's `isInFlight` state. These states protect against duplicate actions and keep inputs consistent while a mutation is pending:

- Assignment selections and the autocomplete are disabled while requests settle.
- Cancel and submit controls are disabled during the relevant request.
- The assignment handler exits when no article is selected or a submission is already active.
- The unarchive handler exits when no folder is selected or a mutation is already active.

## Error Handling And User Feedback

Errors from Relay are normalized through `getRelayErrorMessage`, with operation-specific fallback messages:

- Assignment fallback: `Unable to assign the article`.
- Unarchive fallback: `Unable to unarchive article`.

Assignment reports three user-visible outcomes:

| Outcome | Feedback |
| --- | --- |
| Every selected article succeeds | Success toast and modal close |
| Some articles succeed | Destructive partial-failure toast; successful changes remain refreshed |
| Every article fails | Destructive failure toast; modal remains open |

Unarchive reports either a success toast and close or a destructive error toast while keeping the modal available for correction or retry.

## Refresh And Consistency Boundaries

```mermaid
flowchart LR
    AssignSuccess["Successful Assignment"] --> AssignedSignal["markListChanged assignedItems"]
    AssignedSignal --> AssignedCallback["onAssigned Callback"]
    AssignedCallback --> ArticleView["Article Assignees View"]
    RestoreSuccess["Successful Restoration"] --> ArchiveSignal["markListChanged archivedArticles"]
    RestoreSuccess --> KnowledgeSignal["markListChanged knowledgeBase"]
    ArchiveSignal --> ArchiveView["Archive Listing"]
    KnowledgeSignal --> KnowledgeView["Knowledge Base Listing"]
```

The module uses explicit refresh keys rather than assuming that a local mutation response is sufficient for every view:

- `assignedItems` tells the assignment-related list to reload.
- `archivedArticles` refreshes the archive listing after restoration.
- `knowledgeBase` refreshes the active knowledge-base listing after the article leaves the archive.

For assignment, `onAssigned` additionally lets the owning page refresh the article's assignee tab. The component does not assume where the server places a newly assigned article in list order.

## Integration Contracts

### Parent Knowledge-Base Surfaces

The parent surface is responsible for:

- Supplying the correct organization or device target.
- Passing the article fragment reference to the unarchive modal.
- Owning dialog visibility and row-dialog behavior.
- Refreshing or re-reading page-specific data in response to `onAssigned`.

### Shared Assignment Search

`AssignArticleModal` expects `useAssignmentSearch` to return an option list and loading state. The hook is called with the knowledge-article target type, the current search text, and modal visibility. The modal intentionally does not duplicate search, pagination, or server filtering logic.

### Shared Folder Picker

`UnarchiveArticleModal` expects `FolderPicker` to accept a folder ID value and report a `FolderTarget` through `onSelect`. The root folder is represented as a valid target, not as an absent selection. Consequently, the confirm action checks for a selected target object rather than requiring a non-root folder ID.

### Shared Frontend Core

The components depend on shared frontend-core UI, icon, and hook packages for modal controls, autocomplete behavior, action menus, toast notifications, and icon rendering. These are library capabilities consumed by the application and are not reimplemented in this module.

## Operational Scenarios

### Assign Articles To A Customer

1. Construct a target with `customerArticlesTarget(organizationId)`.
2. Open `AssignArticleModal` with that target.
3. Search and select one or more knowledge-base articles.
4. Submit the selection.
5. Wait for all individual assignment requests to settle.
6. Refresh the assigned-article view when at least one request succeeds.

### Assign Articles To A Device

1. Construct a target with `deviceArticlesTarget(machineId)`.
2. Use the same modal and selection flow as the customer case.
3. The target type and global ID ensure that the server stores the assignment against the device rather than its owning organization.

### Restore An Archived Article

1. Open the archived row action menu.
2. Choose `Unarchive`.
3. Select the destination folder, including the root folder when appropriate.
4. Confirm the restore.
5. Refresh both archive and active knowledge-base lists after success.

## Testing Considerations

Tests for this module should verify behavior at the mutation and lifecycle boundaries rather than implementation details of shared controls:

- Customer targets encode an organization global ID and device targets encode a machine global ID.
- `targetNoun` returns the correct empty-state noun.
- Selected assignment options remain represented when search results change.
- The assignment button is disabled with no selection and while submission is active.
- Multiple assignment requests are issued for multiple selected articles.
- Partial assignment success refreshes lists and reports an error without pretending all requests succeeded.
- Complete assignment success closes the modal and reports the correct singular or plural message.
- Closing either modal clears transient selection state.
- Unarchive cannot be confirmed without a folder target.
- Successful unarchive marks both affected lists as changed and closes the modal.
- Failed unarchive preserves the modal and displays the normalized error message.
- The archive action does not trigger the row navigation handler.

## Design Constraints And Extension Points

- Keep assignment requests independent unless the GraphQL API adds a supported batch mutation; the current implementation intentionally sends one request per article.
- Preserve selected autocomplete labels when changing the search query.
- Treat global IDs as part of the assignment contract; do not pass raw organization or machine IDs to the mutation.
- Continue refreshing server-backed lists after mutations because ordering and related views are server-owned.
- Add archive actions through the owning table and action cell contract rather than embedding row navigation or dialog ownership in the action cell.
- Keep user-facing error text behind `getRelayErrorMessage` so Relay errors remain consistent with the rest of the application.
