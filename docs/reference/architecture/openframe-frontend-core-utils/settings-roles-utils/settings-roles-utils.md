# Settings Roles Utils

The Settings Roles Utils module is the pure TypeScript utility layer behind the Roles settings experience. It normalizes role data from Relay, derives editor authority, enforces access-level dependencies during editing, tracks sparse drafts, prepares update inputs, and produces consistent holder-related copy.

The module is located under `apps/web/src/app/(app)/settings/roles/utils/`. Its helpers are presentation and transformation boundaries: they make the Roles UI predictable, while the backend remains authoritative for authorization, validation, persistence, and concurrency decisions.

## Purpose and Scope

Settings Roles Utils coordinates five focused concerns:

- **Level rules:** model ordered access levels, detect broken dependencies, and cascade related level changes.
- **Role access:** determine whether the signed-in editor may create, edit, duplicate, or delete roles.
- **Role drafts:** keep only user edits, overlay them on a role record, summarize changes, and build mutation input.
- **Role records:** convert the inline Relay role fragment into a stable local model.
- **Role words:** turn holder counts into readable status and deletion messages.

The module does not render controls, fetch role data, submit mutations, or replace backend authorization.

## Architecture Overview

```mermaid
flowchart TD
    RelayRole["Relay Role Fragment"] --> RoleRecord["Role Record"]
    RoleRecord --> RoleDraft["Role Draft"]
    Permissions["Held Permissions"] --> RoleAccess["Role Access"]
    RoleRecord --> RoleAccess
    LevelCatalogue["Level Dependency Catalogue"] --> LevelRules["Level Rules"]
    RoleDraft --> LevelRules
    LevelRules --> RoleDraft
    RoleRecord --> RoleWords["Role Words"]
    RoleAccess --> RolesUi["Roles Settings UI"]
    RoleDraft --> RolesUi
    RoleWords --> RolesUi
    RoleRecord --> RolesUi
    RolesUi --> Backend["Backend Role Service"]
```

The central data path is a normalized `RoleRecord` overlaid by a sparse `RoleDraft`. `Role Access` and `Level Rules` provide independent policy and consistency checks, while `Role Words` supplies copy for holder-related states.

## Module Components

| Component | Responsibility | Documentation |
| --- | --- | --- |
| Level Rules | Compare `NONE`, `VIEW`, and `MANAGE`; validate dependencies; cascade raises and lowerings. | [Level Rules](level-rules.md) |
| Role Access | Build an `Editor` context and explain blocked role operations. | [Role Access](role-access.md) |
| Role Draft | Represent sparse edits and generate review summaries and update input. | [Role Draft](role-draft.md) |
| Role Record | Normalize Relay role data into `RoleRecord`. | [Role Record](role-record.md) |
| Role Words | Format holder counts and deletion-blocking explanations. | [Role Words](role-words.md) |

## End-To-End Role Editing Flow

```mermaid
sequenceDiagram
    participant Server as "Backend Role Service"
    participant Relay as "Relay Store"
    participant Mapper as "Role Record"
    participant Editor as "Roles Editor"
    participant Rules as "Level Rules"
    participant Draft as "Role Draft"
    participant Access as "Role Access"
    Server-->>Relay: Role fragment payload
    Relay-->>Mapper: Inline fragment reference
    Mapper-->>Editor: Normalized RoleRecord
    Editor->>Draft: Create sparse draft
    Editor->>Rules: Request area level change
    Rules-->>Editor: Updated levels and moved dependencies
    Editor->>Draft: Store changed fields and levels
    Editor->>Access: Check operation permission
    Access-->>Editor: Allowed or explanatory reason
    Editor->>Draft: Build update input
    Draft-->>Server: Role id, version, fields, and levels
    Server-->>Editor: Authoritative result
```

## Core Data Model

### Role Record

`RoleRecord` is the normalized read model. It contains identity, display fields, built-in and locked flags, an optional template identifier, a complete area-to-level map, an optional version, and holder counts. Nullable GraphQL description and template values are normalized at this boundary.

The role fragment supplies levels as `{ area, level }` entries, while local utilities consume a `Levels` record keyed by area. This makes level comparisons and draft overlays direct and keeps catalogue order available for stable summaries.

### Role Draft

`RoleDraft` stores only changed values. Optional `name` and `description` fields distinguish an untouched field from an intentional empty value, and `levels` contains only edited areas. `withEdits` overlays the sparse draft on the role record whenever the editor needs the effective state.

This design also reduces accidental overwrites: an untouched text field becomes `null` in update input, while an intentionally cleared description remains an empty string.

### Editor Authority

`Editor` records whether the signed-in person can Manage Users and roles, which role they hold, the highest level they may give in each area, and the role IDs they may grant. Role Access derives area levels from held permissions, giving Manage precedence over View.

### Level Dependencies

A `LevelDependency` states that a trigger area at or above one level requires another area at or above a required level. Raising a level propagates requirements outward; lowering a prerequisite lowers affected dependents to the highest safe offered level. Automatic changes are returned as `MovedLevel` explanations.

### Holder Counts

`HolderCounts` contains active users, open invitations, and API keys. Role Words omits zero-valued categories and uses the aggregate count to select singular or plural wording.

## Access-Level Semantics

The module uses a simple ordered model:

| Level | Rank | Meaning |
| --- | ---: | --- |
| `NONE` | 0 | No access |
| `VIEW` | 1 | Read-level access |
| `MANAGE` | 2 | Highest supported access |

Missing areas are treated as `NONE`. `reaches` compares levels by rank, and dependency checks use equality as satisfaction. The level catalogue supplied to `setLevel` must list allowed levels from lowest to highest so lowering can select the highest non-triggering option.

## Draft And Save Boundaries

```mermaid
flowchart LR
    Record["Last-Read RoleRecord"] --> Overlay["withEdits"]
    SparseDraft["Sparse RoleDraft"] --> Overlay
    Overlay --> Effective["Effective EditedRole"]
    Effective --> Summary["RoleChanges"]
    Effective --> Input["Update Input"]
    Input --> Mutation["Surrounding Save Flow"]
    Mutation --> Backend["Backend Role Service"]
```

`changesOf` is intended for confirmation and review UI. `updateInput` is intended for submission and includes every level present in the effective map, because an omitted area would become `NONE` according to the backend contract. Network errors, stale versions, and conflict resolution remain outside this module.

## Operation Guardrails

Role Access exposes a consistent result convention: `undefined` means no client-side blocking reason, while a string explains why an operation is unavailable.

- Creating requires Manage access and fewer than 50 custom roles.
- Editing rejects locked roles, the editor's own role, missing Manage access, and roles outside the editor's grantable scope.
- Duplicating checks both custom-role capacity and source-role grantability.
- Deleting checks grantability and then refuses roles held by users, invitations, or API keys.
- The built-in `OWNER` role is identified by ID and is not offered for copying or granting.

These checks improve user feedback but do not authorize the request. The backend still decides whether a role mutation succeeds.

## Dependency And Responsibility Boundaries

```mermaid
flowchart TD
    Graphql["GraphQL and Relay"] --> RecordMapper["Role Record Normalization"]
    RecordMapper --> LocalRecord["RoleRecord"]
    LocalRecord --> DraftUtils["Role Draft Utilities"]
    LocalRecord --> AccessUtils["Role Access Utilities"]
    AccessCatalogue["Backend Level Catalogue"] --> LevelUtils["Level Rules Utilities"]
    DraftUtils --> LevelUtils
    HolderData["Backend Holder Counts"] --> WordsUtils["Role Words Utilities"]
    LocalRecord --> WordsUtils
    DraftUtils --> SettingsUi["Settings Roles UI"]
    AccessUtils --> SettingsUi
    LevelUtils --> SettingsUi
    WordsUtils --> SettingsUi
    SettingsUi --> Backend["Backend Authorization and Persistence"]
```

The utilities are intentionally pure or mostly functional. They do not own global state, caching, transport, or rendering. This keeps unit tests focused on input/output contracts and makes the role editor responsible for orchestration.

## Typical Usage Sequence

1. Read the role fragment and normalize it with `toRoleRecord`.
2. Build the signed-in editor context with `editorOf` using the permission catalogue and held permissions.
3. Initialize a draft with `newDraft` and record only user changes.
4. Apply level changes through `setLevel` so dependency-driven moves are visible to the editor.
5. Use `changesOf` and `hasChanges` to decide whether to show a review or enable Save.
6. Use `createProblem`, `editProblem`, `duplicateProblem`, or `deleteProblem` before presenting an action.
7. Use `updateInput` at submission time, then let the backend validate the version, dependencies, and authorization.
8. Use `whoHasTheRole` or `heldReason` for holder-related status and deletion guidance.

## Invariants And Edge Cases

- The backend remains the final authority for role permissions and mutation acceptance.
- Missing level entries behave as `NONE` during comparisons.
- `setLevel` does not mutate the input level map.
- Automatic level changes are separated from the explicitly requested change in `moved`.
- Pre-existing dependency violations unrelated to the current edit are not repaired automatically.
- Sparse drafts preserve untouched text fields during concurrent editing.
- An empty description is a deliberate clear operation, not an untouched field.
- Built-in role names and descriptions are not emitted as editable changes.
- Built-in roles do not count toward the 50-role custom-role limit.
- A role with no holders has no deletion-blocking reason; a held role does.
- Client-side operation checks must not be treated as a security boundary.

## Testing Guidance

Because the utilities are deterministic, tests should emphasize observable contracts:

- Level ranking, missing-area defaults, broken dependencies, transitive raises, and cascading lowerings.
- Editor permission derivation, grantability, operation precedence, custom-role limits, locked roles, and own-role protection.
- Draft overlay behavior, trimmed text changes, intentional empty descriptions, stable level summaries, complete level inputs, and version preservation.
- Relay normalization of nullable fields, level mapping, holder counts, and forward-compatible level values.
- Holder wording for zero, singular, plural, and mixed holder categories.

Tests should also verify that original role and level objects are not mutated and that backend errors or stale-version responses are handled by the surrounding save flow rather than hidden by these helpers.

## Maintenance Guidance

When changing this module, keep the following contracts synchronized:

- The `AccessLevel` and `AccessArea` schema enums, permission naming, and level ordering.
- The backend dependency catalogue and the `levelsOf` ordering contract.
- The Relay fragment and the `RoleRecord` normalization shape.
- The backend custom-role limit and role-holder deletion semantics.
- The shared access-label, list, pluralization, and number-formatting helpers.
- The UI convention that `undefined` means an operation is allowed and a string means it is blocked.

For backend authorization, GraphQL mutation details, and deployment behavior, use the platform and backend documentation. This module documents frontend preparation and feedback, not server-side policy enforcement.

## Summary

Settings Roles Utils is the composition layer for role administration. Role Record turns Relay data into a stable model, Role Draft tracks and serializes edits, Level Rules keeps access dependencies coherent, Role Access explains operation guardrails, and Role Words supplies consistent holder copy. Together they provide a predictable editor experience while preserving clear boundaries around backend authority and persistence.
