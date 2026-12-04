# Scripts Script

## Overview

The Scripts Script module provides the script detail experience for OpenFrame. It coordinates script creation and editing, execution-history browsing, tag-based discovery, device selection for test runs, and reversible archive management.

The module is a client-side React and Relay feature under the web application’s Scripts area. It deliberately keeps script-specific behavior close to the detail page while reusing shared script primitives for parameter rows, execution tables, device filtering, routing, and API error presentation.

## Responsibilities

The Scripts Script module is responsible for:

- Rendering script detail tabs for script metadata and execution history.
- Presenting script arguments and environment variables without displaying empty entries ambiguously.
- Creating and updating scripts through validated forms and Relay mutations.
- Archiving and restoring scripts while keeping the current record and paged lists coherent.
- Filtering script lists by free-text search and tags, including separate active and archived scopes.
- Selecting a compatible, connected device before starting a script test.
- Confirming that execution has started and directing the user to execution history.

It does not own the shared execution-table implementation, the general script parameter-row renderer, the device directory, or the server-side script and execution model. Those capabilities are consumed through shared modules and Relay operations.

## Architecture Overview

The module is organized around four cooperating layers:

1. **Detail presentation** — tabs, argument cards, archive dialogs, restore dialogs, and execution-start feedback.
2. **Form and lifecycle hooks** — validation, create/update submission, archive/unarchive mutations, navigation, and toast feedback.
3. **Relay-backed data access** — script tag queries, script execution queries, and script write mutations.
4. **Shared feature infrastructure** — execution tables, parameter rows, device pickers, pagination, retry behavior, routing, and error handling.

```mermaid
flowchart TD
    Page["Script Detail Page"] --> Tabs["Script Detail Tabs"]
    Page --> Form["Create or Edit Form"]
    Page --> Lifecycle["Archive and Restore Lifecycle"]
    Page --> Test["Test Script Flow"]
    Tabs --> Details["Script Details"]
    Tabs --> History["Execution History"]
    Details --> Arguments["Arguments Card"]
    Details --> Params["Shared Parameter Rows"]
    History --> Query["Script Executions Relay Query"]
    History --> Table["Shared Executions Table"]
    Form --> Validation["Zod and React Hook Form"]
    Form --> Write["Create or Update Mutation"]
    Lifecycle --> Archive["Archive or Unarchive Mutation"]
    Test --> Picker["Connected Device Picker"]
    Test --> DeviceFilter["Supported Platform Filter"]
    Query --> Relay["Relay Store and Network"]
    Write --> Relay
    Archive --> Relay
```

## Component Inventory

### Detail Presentation

- `ArchiveScriptModalProps` describes the destructive confirmation dialog used before an active script is archived. The dialog explains that archiving removes the script from active lists and that restoration remains available.
- `RestoreScriptModalProps` describes the confirmation dialog that returns an archived script to the active collection.
- `ExecutionStartedModalProps` describes the completion feedback shown after a run is accepted. It supports configurable script naming, result-location text, and the call-to-action label so callers can route users to the appropriate history view.
- `ScriptArgumentsCardProps` describes a titled group of script parameter rows. Empty groups render nothing, avoiding empty cards in the detail view.
- `ScriptTabProps` is the shared input for each detail-tab body. A tab receives the current `scriptId` and resolves its own data.
- `ScriptExecutionsTabProps` identifies the script whose executions are being displayed.
- `ScriptsTagFilterProps` defines the search field, selected tag identifiers, optional mobile filter control, and active-versus-archived scope for the tag filter.
- `SelectedTestDevice` is the normalized result of device selection: a machine identifier and display name.

### Form and Lifecycle Hooks

- `UseEditScriptFormOptions` selects create or edit mode and optionally supplies the script identifier.
- `SetArchivedOptions` provides optional Relay store updating, completion, and error callbacks for archive and restore operations.

## Detail Tabs

`DETAIL_TABS` registers two tabs:

- **Script Details** — the script’s primary information and parameters.
- **Execution History** — paged runs for the selected script.

`SCRIPT_DEFAULT_TAB` resolves missing or unknown tab identifiers to Script Details. `scriptTabBody` keeps tab lookup in one place, so the page does not need to know how tab identifiers map to body components.

The tab bodies are memoized and own their loading boundaries. This is important because tab navigation updates the URL query parameter and deferred tab rendering can otherwise re-render heavy table content during both the outgoing and incoming tab transitions.

```mermaid
flowchart LR
    Url["tab Query Parameter"] --> Resolver["scriptTabBody"]
    Resolver --> DetailsTab["Script Details Body"]
    Resolver --> ExecutionsTab["Execution History Body"]
    DetailsTab --> DetailsBoundary["Details Suspense Boundary"]
    ExecutionsTab --> Toolbar["Execution Toolbar"]
    Toolbar --> ExecutionBoundary["Rows Suspense Boundary"]
    ExecutionBoundary --> ExecutionRows["Paged Execution Rows"]
```

## Execution History

The execution-history tab uses the shared `ExecutionsTabShell` and `ExecutionsTable`, configured with script-specific table settings. Its paging state uses the `exec` URL prefix and the `scriptExecutions` Relay connection.

For each load, the tab:

1. Reads backend filters, search text, sort order, and page variables from the shared tab state.
2. Executes `scriptExecutionsRelayQuery` with the current `scriptId` and those variables.
3. Derives facet options from `scriptExecutionFilters`.
4. Converts non-null Relay edges into `UiExecution` rows with `toUiExecution`.
5. Builds cursor or page navigation with `usePagedTable`.
6. Supplies rows, facets, counts, refresh behavior, and empty-state copy to `ExecutionsTable`.

The tab uses a defensive edge conversion: an edge without a node is ignored instead of causing the entire history view to fail. The query uses a store-and-network policy and a retry key, allowing the shared retry mechanism to request fresh data after a recoverable failure.

The empty state is intentionally script-specific: **No Execution History**, with the explanation that runs of the current script will appear there. The loading boundary is below the toolbar, so changing filters refreshes rows without discarding the search and filter controls.

## Script Arguments and Environment Variables

`ScriptArgumentsCardProps` supplies a title and an array of `ScriptParamRow` values to the shared `ScriptParamRows` renderer. The card returns `null` when there are no rows.

This design preserves the distinction between:

- A parameter with a real value.
- A valueless parameter.
- A secret or otherwise specially presented entry.

The shared row builder owns the textual representation of those cases. The card only provides the visual frame and therefore avoids duplicating parameter formatting rules in the detail module.

## Script Creation and Editing

`useEditScriptForm` supports both create and edit workflows:

- Edit mode starts with the shared edit defaults.
- Create mode starts with one visible argument row and one visible environment-variable row, making the optional inputs discoverable immediately.
- The form uses React Hook Form with a Zod resolver and validates on change.
- The module extends the shared schema so script content is required and the unsupported category field does not block submission.
- `formToWriteInput` converts form data into the native script write shape and removes empty parameter rows.

On save, the hook submits either `createScriptMutation` or `updateScriptMutation`:

- A successful update shows a success toast and navigates back to the script detail route.
- A successful create shows a success toast and navigates to the new script’s detail route when an identifier is returned; otherwise it falls back to the scripts list.
- Relay errors are converted into user-facing messages with `getRelayErrorMessage`.
- Invalid submissions show the collected validation messages and scroll to the first invalid field.

```mermaid
sequenceDiagram
    participant User
    participant Form as "Script Form"
    participant Validation as "Zod and React Hook Form"
    participant Relay as "Relay Mutation"
    participant Router

    User->>Form: Click Save
    Form->>Validation: Validate fields
    alt Validation fails
        Validation-->>Form: Field errors
        Form->>User: Toast and scroll to first invalid field
    else Validation succeeds
        Form->>Relay: Create or update script
        alt Mutation succeeds
            Relay-->>Form: Script identifier and status
            Form->>User: Success toast
            Form->>Router: Navigate to script details or list
        else Mutation fails
            Relay-->>Form: Error
            Form->>User: Error toast
        end
    end
```

## Archive and Restore Lifecycle

`useScriptArchive` exposes `setArchived`, `isArchiving`, and `isUnarchiving`. The boolean operation selects either the archive or unarchive mutation.

Both mutations request the script identifier and resulting status. On completion, the hook:

1. Allows Relay to update the mounted script record with the returned status.
2. Calls `markListChanged('scripts')`, prompting script list views to read their affected page again.
3. Invokes the caller’s completion callback.

This split is intentional. The detail page can update immediately from the mutation payload, while the server remains the authority for which paged active or archived list contains the script.

The archive modal uses a destructive confirmation style and an **Archiving...** pending label. The restore modal uses the default confirmation style and a **Restoring...** pending label. Both dialogs expose controlled open state and allow their parent to own the mutation and post-success navigation.

```mermaid
stateDiagram-v2
    [*] --> Active
    Active --> Archiving: Confirm archive
    Archiving --> Archived: Mutation succeeds
    Archiving --> Active: Mutation fails
    Archived --> Restoring: Confirm restore
    Restoring --> Active: Mutation succeeds
    Restoring --> Archived: Mutation fails
```

## Tag Filtering

`ScriptsTagFilter` wraps its reader in a live loading boundary. The component keeps the search input and selected tag identifiers controlled by its parent, while it owns retrieval of tags assigned to scripts.

The `archived` flag changes the Relay query variables:

- `true` requests tags assigned to archived scripts.
- `false` or an omitted value requests tags for active scripts.

While the tag query is loading, the component renders the same shared tag-filter bar with an empty tag collection. This preserves the search value and selected identifiers and prevents the loaded and loading states from drifting visually. Once data arrives, tag records are mapped to selectable `{ id, key }` entries and passed to `TagFilterBar`.

## Test Script Flow

`TestScriptModal` lets an operator choose one device on which to test the current script. It derives a device filter from the script’s supported platforms and mounts the device picker only while the modal is open.

The flow is:

1. If no supported platforms are configured, show an explanatory empty panel.
2. Otherwise, query and display devices matching the supported-platform filter.
3. Allow exactly one device selection.
4. Disable devices without a machine identifier and explain that the agent is not connected.
5. On confirmation, reject an empty selection or missing machine identifier with a destructive toast.
6. Return the selected machine identifier and display name through `onDeviceSelected`.
7. Clear local selection and close the modal.

The selected device name is normalized through the shared device-name helper, while the picker’s stable identity comes from the shared primary-device identifier helper.

## Data and Dependency Boundaries

The module consumes the following neighboring capabilities from the application:

- Shared script components provide parameter rows, execution-table shells, execution mapping, and script table settings.
- Shared script utilities provide form-to-write mapping and platform-aware test-device filtering.
- Device components provide the selectable device list and device identity helpers.
- Application hooks provide paged-table state, retry keys, page refetching, safe back navigation, and toasts.
- Relay operations provide tag retrieval, execution retrieval, creation, updating, archiving, and restoration.
- The frontend core package supplies modal, button, icon, loading, device-name, and feature primitives.

The module therefore acts as an orchestration layer rather than a replacement for those shared services.

## State, Loading, and Error Handling

The module follows several consistency rules:

- Relay reads use store-and-network behavior where the view needs cached content plus freshness.
- Retry keys allow shared retry controls to re-run queries without reconstructing the page.
- Suspense boundaries are placed at the smallest useful scope: tag loading replaces tag data, execution filtering replaces rows, and tab changes do not reload the entire page.
- Archive and restore expose pending state to confirmation dialogs so duplicate actions can be prevented.
- Form errors are summarized in a toast and paired with a scroll to the first invalid control.
- Missing Relay execution nodes are skipped defensively.
- Mutation errors are translated into user-facing copy rather than exposing raw Relay error objects.

## Operational Flow Summary

```mermaid
flowchart TD
    Start["Open Script Area"] --> List["Script List or Script Detail"]
    List --> Filter["Search and Filter by Tags"]
    List --> Detail["Open Script Detail"]
    Detail --> Inspect["Inspect Script Details"]
    Detail --> History["Open Execution History"]
    Detail --> Edit["Create or Edit Script"]
    Detail --> ArchiveChoice{{"Archive or Restore?"}}
    Detail --> Test["Select Device for Test"]
    Test --> Accepted["Execution Accepted"]
    Accepted --> History
    Edit --> Saved["Mutation Completed"]
    Saved --> Detail
    ArchiveChoice --> Archived["Archive or Restore Mutation"]
    Archived --> List
    History --> Refresh["Filter, Page, or Refresh"]
    Refresh --> History
```

## Maintenance Notes

When changing this module:

- Add a new detail tab through `DETAIL_TABS` and preserve the tab body’s loading boundary and memoization behavior.
- Keep execution URL parameters under the `exec` prefix so script detail tabs do not collide with page-level parameters.
- Use the shared parameter-row builders when adding argument or environment-variable displays; do not recreate empty-value or secret-value formatting locally.
- Preserve the distinction between updating the mounted Relay record and refreshing affected script lists after archive operations.
- Keep test-device selection single-select and reject devices without a machine identifier.
- Route new create or update fields through the Zod schema and `formToWriteInput` so validation and API mapping remain aligned.
- Keep user-visible mutation failures behind the existing error-message conversion and toast pattern.

## Source Components

The module’s documented core components are defined in:

- `apps/web/src/app/(app)/scripts/script/components/archive-script-modal.tsx`
- `apps/web/src/app/(app)/scripts/script/components/execution-started-modal.tsx`
- `apps/web/src/app/(app)/scripts/script/components/restore-script-modal.tsx`
- `apps/web/src/app/(app)/scripts/script/components/script-arguments-card.tsx`
- `apps/web/src/app/(app)/scripts/script/components/script-detail-tabs.ts`
- `apps/web/src/app/(app)/scripts/script/components/script-executions-tab.tsx`
- `apps/web/src/app/(app)/scripts/script/components/scripts-tag-filter.tsx`
- `apps/web/src/app/(app)/scripts/script/components/test-script-modal.tsx`
- `apps/web/src/app/(app)/scripts/script/hooks/use-edit-script-form.ts`
- `apps/web/src/app/(app)/scripts/script/hooks/use-script-archive.ts`
