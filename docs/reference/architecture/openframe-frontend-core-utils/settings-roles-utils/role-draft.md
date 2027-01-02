# Role Draft

The Role Draft module provides the client-side model and transformation helpers for editing an access role. It keeps only fields and access-level changes made by an editor, overlays those changes on the latest role record for display, summarizes the pending changes, and creates the complete update input expected by the backend.

The module is implemented in [`role-draft.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/roles/utils/role-draft.ts). It is a utility module rather than a visual component: role-editing screens can use it to keep draft state separate from the role that was last read.

## Purpose and Scope

Role Draft addresses four closely related concerns:

- **Draft ownership:** identifies the role being edited and the role version from which editing began.
- **Sparse editing:** stores only values the user changed, rather than cloning the entire role.
- **Display composition:** overlays draft values on a `RoleRecord` to produce the effective role shown by an editor.
- **Save preparation:** produces change summaries and a backend update object, including every access area.

The module does not fetch roles, persist drafts, render controls, or perform the save request. Those responsibilities remain with the surrounding role settings flow.

## Architecture Overview

Role Draft sits between a role record supplied by the role settings flow and the editor or save operation. It depends on the access-level catalogue helpers for defaulting and human-readable labels, and on the shared GraphQL scalar and schema-enum types for update payload typing.

```mermaid
flowchart LR
    RoleRecord["Role Record"] --> NewDraft["newDraft"]
    RoleRecord --> WithEdits["withEdits"]
    RoleDraft["Role Draft"] --> WithEdits
    WithEdits --> EditedRole["Edited Role"]
    EditedRole --> ChangesOf["changesOf"]
    EditedRole --> UpdateInput["updateInput"]
    Levels["Levels"] --> LevelEdits["levelEdits"]
    LevelRules["levelOf and level rules"] --> LevelEdits
    LevelRules --> WithEdits
    AccessLabels["Access labels"] --> ChangesOf
    EditedRole --> LevelInputs["levelInputs"]
    LevelInputs --> UpdateInput
```

### Main Data Boundary

`RoleRecord` is the last-read role. It contains the role identity, editable text, role metadata, and the complete access-level map. `RoleDraft` is a sparse overlay on that record. `EditedRole` is the resolved view used by the editor and by save preparation.

```mermaid
flowchart TD
    Record["Role Record: last read"] --> Overlay["withEdits"]
    Draft["Role Draft: changed values only"] --> Overlay
    Overlay --> Effective["Edited Role: values shown and saved"]
    Effective --> Summary["Role Changes"]
    Effective --> Payload["Update Input"]
```

## Core Types

### `RoleDraft`

`RoleDraft` represents edits made to one role without copying the entire role:

- `roleId` identifies the target role.
- `roleName` preserves the role name for messages that may need to refer to the role after the role itself has been removed from the current view.
- `version` records the role version at the beginning of editing. It can be `null`, matching the role record's version semantics.
- `levels` contains the access-level edits keyed by area.
- `name` and `description` are optional typed values. An absent property means that field has not been edited; an empty string is an intentional edit.

The distinction between an absent property and an empty string is important. It allows an untouched description to remain untouched while still allowing an editor to clear a description deliberately.

### `EditedRole`

`EditedRole` is the fully resolved role state needed by the editor and save logic:

- `name` is always a string.
- `description` is always a string.
- `levels` is the merged access-level map.

It is derived rather than stored as draft state, so the draft remains small and can be reapplied to a newer role record.

### `RoleChange` and `RoleChanges`

A `RoleChange` contains a stable `key` and user-facing `words`. `RoleChanges` separates changes into:

- `fields`, for the name and description fields.
- `levels`, for access areas whose level differs from the last-read role.

`NO_CHANGES` is the reusable empty value. `hasChanges` determines whether either collection contains an item.

## Draft Lifecycle

The typical lifecycle starts with a `RoleRecord`, creates a sparse draft, applies user edits, and derives both a review summary and a save input.

```mermaid
flowchart TD
    Read["Read Role Record"] --> Create["newDraft"]
    Create --> Edit["Apply name, description, or level edits"]
    Edit --> Resolve["withEdits"]
    Resolve --> Review["changesOf"]
    Review --> HasChanges["hasChanges"]
    HasChanges -->|"No"| NoSave["Keep editing or close"]
    HasChanges -->|"Yes"| Prepare["updateInput"]
    Prepare --> Submit["Submit through surrounding role flow"]
```

A significant design property is that the draft is applied over the role as it was last read. If the role changes while a user is editing, recomposing the role with the draft allows the current base role and the user's sparse edits to coexist until the next save operation.

## Functions

### `newDraft`

`newDraft({ id, name, version })` initializes a draft from a `RoleRecord`.

It copies:

- `id` to `roleId`;
- `name` to `roleName`; and
- `version` to `version`.

It starts with an empty `levels` object and does not set `name` or `description`. Consequently, the initial draft expresses no field edits and no level edits.

### `withEdits`

`withEdits(role, draft)` returns the effective role state.

The merge rules are:

1. Use `draft.name` when it is defined; otherwise use `role.name`.
2. Use `draft.description` when it is defined; otherwise use `role.description`.
3. Spread `role.levels` first and overlay `draft.levels` afterward.

The level merge makes the draft sparse: areas absent from the draft retain the role's level, while edited areas take the draft value. A `null` draft is supported and produces the original role values.

### `levelEdits`

`levelEdits(role, levels)` returns only the entries whose level differs from the role's current level.

The comparison uses `levelOf(role.levels, area)`, so a missing role level is interpreted through the shared level rules rather than compared as an untyped `undefined` value. The returned object is suitable for identifying actual changes after an effective level map has been assembled.

### `changesOf`

`changesOf(role, draft)` creates a structured summary of the edits still represented by the draft.

For text fields:

- A name change is detected after trimming the effective name and comparing it with the original role name.
- The name summary includes the original and new values. An all-whitespace new name is displayed as `empty`.
- A description change is detected after trimming the effective description and comparing it with the original description. Its summary identifies the field without embedding the description text.

For levels:

- The function first computes the effective role with `withEdits`.
- It then filters the effective levels with `levelEdits`.
- Each changed area is converted into a `RoleChange` using `areaLabel` and `levelLabel`.
- Level changes follow the role's area order because they are derived from the role's level map, not from edit-click order.

The result is a review-oriented structure, not the backend mutation payload.

### `hasChanges`

`hasChanges({ fields, levels })` returns `true` when at least one field change or level change exists. It returns `false` only when both arrays are empty.

This helper deliberately checks the already-computed `RoleChanges` value. It does not compare role objects or perform additional normalization.

### `levelInputs`

`levelInputs(levels)` converts the keyed `Levels` map into an array of objects with `area` and `level` properties.

The area key is cast to `AccessArea`, and each value remains an `AccessLevel`. The conversion is necessary because the backend update shape expects an array rather than a record.

The function includes every entry passed to it. In the save path, that means the effective level map must contain all catalogue areas so that omitted areas are not interpreted by the backend as `None`.

### `updateInput`

`updateInput(role, draft)` creates the object sent to the surrounding save flow.

It first resolves the effective role and then returns:

- `id`: the role identifier;
- `version`: the role's current version;
- `name`: a trimmed changed name, or `null` when the name was not changed;
- `description`: a trimmed changed description, or `null` when the description was not changed; and
- `levels`: the complete effective level map converted with `levelInputs`.

The `changed` helper applies the text-field policy:

- Built-in roles produce `null` for name and description changes, so their levels are the only update content considered by this function.
- For other roles, a value that trims to the saved value produces `null`.
- A genuinely changed value is trimmed and returned.
- An empty trimmed description is returned as an empty string, which clears the description rather than leaving it unchanged.

This null-versus-empty behavior preserves concurrent text edits when the current editor did not change a field while still allowing an intentional clear operation.

## Data Flow During Save

```mermaid
sequenceDiagram
    participant Editor as Role Editor
    participant Draft as Role Draft
    participant Record as Role Record
    participant Save as Save Flow

    Editor->>Draft: Apply sparse edits
    Editor->>Draft: Request effective role
    Draft->>Record: Read last-read values
    Record-->>Draft: Role metadata and levels
    Draft-->>Editor: Edited role
    Editor->>Draft: Request change summary
    Draft-->>Editor: Fields and level changes
    Editor->>Draft: Request update input
    Draft->>Record: Resolve edited values over role
    Draft-->>Save: id, version, text fields, and all levels
    Save->>Save: Submit through role API
```

The module does not define the save transport or mutation. It defines the deterministic translation from a `RoleRecord` plus `RoleDraft` into values the surrounding flow can review and submit.

## Concurrency And Versioning

`RoleDraft.version` records the version at which editing began, while `updateInput` uses `role.version` from the role record supplied at save time. The module's documented intent is to layer sparse edits over the last-read role so that another person's changes to untouched fields are not undone.

The module itself does not resolve server conflicts. Conflict handling, record refresh, and retry behavior belong to the caller that submits the generated update input. Callers should therefore preserve the role version and treat a rejected or stale save according to the role API's conflict policy.

## Built-In And Custom Roles

The update transformation distinguishes built-in roles from editable custom roles:

- **Built-in roles:** `name` and `description` are represented as `null` in the generated input; the effective levels are still converted into the complete level array.
- **Custom roles:** changed text values are trimmed and returned. Unchanged text values become `null`, while an intentionally empty description remains an empty string.

The module does not inspect `locked`, `template`, or `holders` directly. Those properties remain part of `RoleRecord` for surrounding role-management behavior, but they are not used by the draft transformations shown here.

## Invariants And Edge Cases

- A newly created draft has no name, description, or level edits.
- `withEdits` never mutates the supplied role or draft; it creates a new effective object and a new merged levels object.
- A missing draft is equivalent to no overlay for `withEdits`.
- A missing area level is interpreted by `levelOf` according to the shared access-level rules.
- Name and description comparisons are trimmed for change detection and payload values.
- An all-whitespace name is summarized as `empty` and becomes an empty string for a changed custom role.
- An empty description is different from an untouched description: the former clears the field, while the latter produces `null` in the update input.
- `levelInputs` preserves the entries it receives and does not itself add missing areas.
- Level summaries use role-map order, which makes review output stable relative to the role's catalogue order.
- `NO_CHANGES` is a constant empty summary and should be treated as a shared value rather than mutated.

## Integration Guidance

A role editor using this module should:

1. Create one `RoleDraft` from the role currently being edited.
2. Record only user changes in the draft.
3. Use `withEdits` for the values displayed by the editor.
4. Use `changesOf` and `hasChanges` for confirmation or save-state UI.
5. Use `updateInput` to build the backend input at submission time.
6. Keep the role record and version available until submission completes.
7. Handle transport errors, stale versions, and server responses outside this module.

Keeping draft state sparse is especially important for concurrent editing: a field not present in the draft can remain `null` in the generated text update rather than overwriting a value changed elsewhere.

## Responsibility Boundaries

| Responsibility | Role Draft | Surrounding Role Flow |
|---|---:|---:|
| Store sparse role edits | Yes | No |
| Compose role values for display | Yes | No |
| Produce human-readable change summaries | Yes | No |
| Convert levels to backend input shape | Yes | No |
| Fetch the role | No | Yes |
| Render role controls | No | Yes |
| Submit the update request | No | Yes |
| Resolve server-side conflicts | No | Yes |

## Summary

Role Draft is the normalization boundary for role editing. It preserves the difference between an untouched field and an intentional empty value, overlays sparse edits on a role record, reports stable field and access-level changes, and emits a complete access-level update representation. Its small, pure transformations allow the surrounding settings UI and save flow to remain responsible for interaction, transport, and conflict handling while keeping edit semantics consistent.