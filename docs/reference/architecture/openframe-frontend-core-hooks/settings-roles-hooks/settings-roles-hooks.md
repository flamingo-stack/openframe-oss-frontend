# Settings Roles Hooks

## Overview

The Settings Roles Hooks module coordinates role administration in the OpenFrame web application. It combines a Relay-backed roles read, access-catalogue normalization, an in-memory draft store, change detection, save coordination, and navigation protection.

The module deliberately separates the last server-read role from the user's draft. This lets an editor survive route changes while still detecting deletion, concurrent edits, duplicate names, and permission changes that occurred elsewhere.

## Responsibilities

- Load roles and the access catalogue through a conditional GraphQL query.
- Convert backend data into editor-oriented sections, level rules, hidden areas, role records, and grantable-role IDs.
- Maintain one active role draft across page navigation within the running application.
- Track whether edits are meaningful, stale, saving, or rejected because a name is already used.
- Warn before browser unload and explain unsaved changes after the Roles page unmounts.
- Ask for confirmation before abandoning a draft, while allowing navigation during an active save.
- Clear drafts when the authenticated user changes.

## Architecture Overview

```mermaid
flowchart TD
    RolesPage["Roles Page"] --> UseRoles["useRoles"]
    RolesPage --> UseRoleDraft["useRoleDraft"]
    RolesPage --> DiscardQuestion["useDiscardQuestion"]
    UseRoles --> RolesQuery["Relay Roles Query"]
    RolesQuery --> Catalogue["Access Catalogue"]
    RolesQuery --> RoleRecords["Role Records"]
    UseRoles --> RolesData["Roles Data"]
    UseRoleDraft --> DraftStore["Role Draft Store"]
    UseRoleDraft --> SaveRole["useSaveRole"]
    UseRoleDraft --> UnsavedWarning["useUnsavedWarning"]
    SaveRole --> Mutation["Relay Save Mutation"]
    SaveRole --> RolesQuery
    DraftStore --> AuthStore["Auth Store"]
    DiscardQuestion --> UseRoleDraft
```

## Core Components

### `useRoles`

`useRoles(enabled, canManage)` performs the module's roles read with `useNonSuspendingQuery`. The query receives two booleans:

- `list` controls whether roles and the access catalogue are requested.
- `manage` controls whether `grantableRoles` is requested.

The latter is important because the backend refuses `grantableRoles` for users without Manage permission on Users and roles. Omitting that field prevents a field-level authorization failure from invalidating the complete response.

The hook returns normalized `RolesData`, an `isLoading` flag, and `refetch`. Every enabled visit reads again because role permissions and role ownership can change outside the current page.

#### Roles Data Normalization

`toRolesData` returns `null` until both the catalogue and roles are available. Once present, it produces:

- `sections`: catalogue groups containing only areas visible in the editor.
- `rules`: known access-level dependencies and a lookup for valid levels per area.
- `hiddenAreas`: areas retained by the backend but intentionally excluded from the editor.
- `roles`: backend role nodes converted to `RoleRecord` values.
- `grantable`: a read-only set of role IDs the current user may grant, or `null` when Manage permission is unavailable.

Unknown access-level values are ignored during dependency and level normalization. The backend remains authoritative for dependencies that this frontend build does not understand.

### `RoleDraftStore`

`useRoleDraftStore` is a Zustand store containing:

- `draft`: the current `RoleDraft`, or `null`.
- `unsavedRole`: the name of the role with meaningful unsaved changes, or `null`.
- `setDraft` and `setUnsavedRole` mutation functions.

Only one role can be edited at a time. A draft stores the role ID, the role name for messages, the version from which editing began, edited levels, and optional edited name or description fields.

The store is intentionally memory-only. It preserves edits when the user changes route inside the application, but a reload or closed tab loses them. When `setDraft(null)` is called, `unsavedRole` is also cleared.

The store subscribes to the authentication store and clears the draft when the authenticated user ID changes. This prevents one user's edits from appearing for another user in the same browser session.

### `useRoleDraft`

`useRoleDraft(roles, refetch)` is the editing coordinator. It overlays the draft on the most recent `RoleRecord` and exposes the resulting `RoleEdits` contract:

- `draft` and `changedRole` identify the active edit.
- `changes` separates field changes from level changes.
- `setField` edits a role name or description.
- `setLevels` converts selected access levels into level edits.
- `discard` clears the draft.
- `save` delegates to `useSaveRole`.
- `isSaving` and `takenName` expose save status and duplicate-name feedback.
- `isStale` indicates that the server version differs from the version captured when editing began.

A draft can exist without a meaningful change. `changedRole` is populated only when `hasChanges(changes)` is true, so the rest of the module can distinguish typed or selected values from changes that actually differ from the server record.

When editing begins, the draft captures the current role version. Subsequent edits preserve that original version. This makes concurrent modification detectable rather than silently overwriting another user's save.

If the server read no longer contains the drafted role, the hook clears the draft and displays a warning that the role was deleted and the edits were lost.

### `useDiscardQuestion`

`useDiscardQuestion` provides a small state machine for leaving the editor:

1. If there is no changed role, or a save is already in progress, `leave` immediately invokes the supplied continuation.
2. Otherwise it snapshots the changed field and level descriptions and opens a confirmation question for the current role.
3. `cancel` closes the question while preserving its wording.
4. `confirm` closes the question, discards the draft, and then invokes the saved continuation.

The confirmation is based on `RoleEdits`, so it cannot accidentally discard a different role's edits or interrupt an in-flight save.

### `useSaveRole`

`useSaveRole` sends the edited role through the Relay save mutation. On success it:

- Shows a success toast using the effective trimmed role name.
- Calls the `onSaved` callback, allowing `useRoleDraft` to clear the draft only when the saved draft is still the active one.
- Informs the user that existing sessions receive the change on their next request and do not need to sign in again.

On failure it interprets known Relay error codes:

- `ROLE_NAME_TAKEN` stores the rejected name in `takenName` for focused form feedback.
- `VERSION_CONFLICT` keeps the user's changes, tells them that another person changed the role, and asks them to review before saving again.
- Other errors use the backend error message or a generic save failure message.

Every failed save requests fresh roles data. This allows the editor to reconcile the draft with the newest role version without silently dropping the user's work.

### `useUnsavedWarning`

`useUnsavedWarning(roleName, isSaving)` synchronizes the active unsaved role with the draft store and handles page lifecycle feedback.

When a meaningful draft exists, the store installs a `beforeunload` listener. Browsers can therefore ask for confirmation before a reload or tab close. The listener is removed when no unsaved role remains.

When the Roles page unmounts, the hook schedules a deferred check. If the page was genuinely left, a draft remains, and saving is not active, it displays a warning explaining that the changes remain available when the user returns to Roles but will be lost on reload or close. The deferred check avoids false warnings caused by an immediate development-mode remount.

## Edit Lifecycle

```mermaid
flowchart TD
    Read["Read roles and catalogue"] --> Select["Select role"]
    Select --> Draft["Create draft from current role"]
    Draft --> Edit["Edit fields or access levels"]
    Edit --> Compare["Compute role changes"]
    Compare --> Meaningful{{"Meaningful changes?"}}
    Meaningful -->|"No"| Draft
    Meaningful -->|"Yes"| Protect["Install unsaved-change protection"]
    Protect --> Leave{{"Leave editor?"}}
    Leave -->|"No"| Edit
    Leave -->|"Yes, saving"| SaveInFlight["Continue without discard"]
    Leave -->|"Yes, not saving"| Confirm["Ask whether to discard"]
    Confirm -->|"Cancel"| Edit
    Confirm -->|"Confirm"| Discard["Discard draft and continue"]
    Protect --> Save["Save role"]
    Save --> Result{{"Mutation result"}}
    Result -->|"Success"| Refresh["Clear active draft"]
    Result -->|"Conflict or other error"| Keep["Keep edits and refetch roles"]
    Keep --> Compare
    Refresh --> Read
```

## Concurrency and Safety Rules

### Version Capture

The draft captures the role version only when the first edit starts. `isStale` becomes true when the current server record has a different version. The save mutation also sends the version through its update input, allowing the backend to reject a conflicting write.

### Deletion While Editing

A missing role ID after a refetch is treated as deletion by another actor. The hook clears the draft and reports the deletion rather than applying edits to a different role.

### Authentication Changes

The draft is cleared when the authenticated user ID changes, including sign-out. This is a data-isolation boundary, not merely a convenience reset.

### Save Completion

The success callback clears the draft only if the store still contains the exact draft that was saved. This guards against a later edit replacing the active draft while a mutation was in flight.

### Hidden Areas and Unknown Levels

The catalogue can include areas hidden from the editor, such as Audit log. Those areas remain in each role's level data but are exposed separately as `hiddenAreas`. Unknown enum values are not presented as known editable levels; backend validation remains the final authority.

## Data Contracts

### `RoleRecord`

A `RoleRecord` contains identity, display fields, built-in and locked flags, an optional template role, all catalogue-ordered levels, an optional version, and holder counts. Locked roles such as Owner and Admin are represented by the read model but are not edited through the ordinary field and level workflow.

### `RoleDraft`

A `RoleDraft` contains the role identity, original version, edited levels, and optional name and description values. Optional fields distinguish an untouched field from a field explicitly edited to an empty value.

### `RoleChanges`

`RoleChanges` groups human-readable field and level changes. This is used both for editor presentation and for the discard confirmation's list of changes.

### `LevelRules`

`LevelRules` supplies valid levels per area and known dependencies between levels. It enables the editor to present catalogue-aware choices while leaving unknown backend rules to server validation.

## Integration Boundaries

- **Relay and GraphQL:** `useRoles` reads roles, access-catalogue groups, dependencies, hidden-area markers, and grantable-role IDs. `useSaveRole` performs the update mutation.
- **Authentication state:** `RoleDraftStore` observes `useAuthStore` and clears edits across identity changes.
- **Zustand:** The draft and unsaved-role indicators are shared across mounted Roles views and route transitions.
- **Frontend core hooks:** Toast presentation and the non-suspending query behavior come from the `@flamingo-stack/openframe-frontend-core` package and the application's shared hooks.
- **Role utilities:** Draft comparison, level editing, role conversion, and access-level normalization are supplied by the neighboring Roles utility layer.

## Operational Scenarios

### Normal Edit and Save

The page reads roles, the user edits a field or level, and `useRoleDraft` creates a versioned draft. The draft remains available during in-app navigation. Saving succeeds, a success toast is shown, and the draft is cleared when the saved object is still current.

### Duplicate Role Name

The backend returns `ROLE_NAME_TAKEN`. The rejected name is retained in `takenName`, a destructive toast is shown, and the roles query is refreshed. The draft remains available for correction.

### Concurrent Role Update

The backend returns `VERSION_CONFLICT`. The user keeps their edits, sees that the role changed elsewhere, and can compare the refreshed record before saving again.

### Navigating Away With Changes

The discard hook asks for confirmation when the role has meaningful changes. If the user confirms, the draft is removed before navigation. If they cancel, the editor remains intact. Browser unload protection covers reload and tab close separately.

### Role Deleted Elsewhere

A refetch no longer contains the drafted role. The hook clears the draft and emits a warning that the role was deleted and the changes went with it.

## Maintenance Guidance

- Preserve the single-role invariant unless the discard, save, and unload semantics are redesigned together.
- Keep version capture tied to the first meaningful editing session; updating it on every keystroke would defeat conflict detection.
- Treat permission-gated GraphQL fields as conditional. Adding a restricted field to the common selection can make the complete query fail for otherwise authorized users.
- Preserve draft identity checks in save completion handlers to avoid clearing newer edits.
- Keep user-facing change descriptions derived from the same `RoleChanges` structure used by the editor so discard prompts accurately describe what would be lost.
- Do not treat an empty downstream consumer list as proof that no other repository uses the published application artifact; the ecosystem snapshot has partial coverage.

## Related Source Areas

The module's implementation is located under `apps/web/src/app/(app)/settings/roles/hooks/`. Its role conversion, draft comparison, level-rule, save-mutation, and unsaved-warning collaborators are adjacent to the hook files described here.
