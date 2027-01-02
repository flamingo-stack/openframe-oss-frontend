# Role Access

The Role Access module centralizes the client-side access decisions used by the Roles settings experience. It converts the signed-in person's held permissions and role relationships into an `Editor` context, then returns either no error or a human-readable explanation for each role operation: create, edit, duplicate, or delete.

The module is intentionally a presentation-layer policy helper, not the authorization boundary. Its own source states that the backend decides whether a requested change is ultimately accepted. The frontend uses these results to disable actions, explain restrictions, and keep the role editor consistent with the role catalogue.

Source: [Role Access implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/roles/utils/role-access.ts)

## Module Scope

Role Access contains one exported interface, one constant, and seven exported functions:

| Export | Purpose |
| --- | --- |
| `Editor` | Describes what the signed-in person may change and grant on the Roles page. |
| `CUSTOM_ROLES_MAX` | Mirrors the backend limit of 50 custom roles. |
| `ownLevels` | Reduces held permissions to one access level per catalogue area. |
| `editorOf` | Builds an `Editor` by adding derived own levels to the remaining editor state. |
| `isOwnerRole` | Identifies the built-in `OWNER` role. |
| `limitReached` | Reports when the tenant has reached the custom-role limit. |
| `createProblem` | Explains why a new role cannot be created. |
| `editProblem` | Explains why a role cannot be edited. |
| `duplicateProblem` | Explains why a role cannot be copied. |
| `deleteProblem` | Explains why a role cannot be deleted. |

The module also has internal helpers for comparing a target role with the editor's own levels and for composing permission explanations.

## Architecture Overview

Role Access sits between role data, the signed-in person's `/me` permissions, and the Roles UI. It does not fetch data and does not mutate roles. It derives values from inputs and returns either `undefined` for an allowed operation or a description for a blocked operation.

```mermaid
flowchart LR
    Permissions["Held permissions from /me"] --> EditorContext["Editor context"]
    RoleRecords["Role records"] --> AccessChecks["Role operation checks"]
    EditorContext --> AccessChecks
    LevelRules["Level rules"] --> AccessChecks
    AccessChecks --> RolesView["Roles view"]
    AccessChecks --> RoleEditor["Role editor"]
    AccessChecks --> ActionMessages["Disabled actions and explanations"]
    RolesView --> Backend["Backend authorization"]
    RoleEditor --> Backend
```

## Core Data Model

### Editor

`Editor` captures the signed-in person's effective scope for role administration:

| Property | Type | Meaning |
| --- | --- | --- |
| `canManage` | `boolean` | Whether the person has Manage access for Users and roles. |
| `ownRoleId` | `string \| null` | Identifier of the role held by the signed-in person, when known. |
| `ownLevels` | `Levels` | Highest access level the person may give in each area. |
| `grantable` | `ReadonlySet<string> \| null` | Role IDs the person may grant. It is `null` when the person cannot Manage users and roles. |

`ownLevels` is derived rather than accepted directly from callers. This keeps the level map aligned with the permission catalogue and prevents a stale or incomplete caller-provided map from being used for the comparison.

### RoleRecord

The access checks consume `RoleRecord` values from the role catalogue. The relevant fields are:

- `id`, `name`, and `levels` identify the role and its access configuration.
- `builtIn` distinguishes built-in roles from custom roles.
- `locked` marks roles that cannot be edited, such as Owner and Admin roles.
- `holders` records active users, invitations, and API keys assigned to the role.

The `holders` counts are used only by deletion checks. The `levels` map is used when determining whether a role grants more access than the editor may grant.

### Access Levels

The module maps permissions to the three effective levels used by the role catalogue:

| Held permission | Derived level |
| --- | --- |
| `${area}_MANAGE` | `MANAGE` |
| `${area}_VIEW` | `VIEW` |
| Neither permission | `NONE` |

Manage takes precedence over View. The implementation also treats a string-valued `HeldPermissions` input as unavailable and derives `NONE` for every area, rather than attempting to interpret the string as a permission set.

## Permission Derivation

### `ownLevels`

`ownLevels(areas, held)` iterates over the supplied catalogue areas and creates a `Levels` object. For every area, it checks the held-permission set in descending privilege order:

1. If the set contains `${area}_MANAGE`, return `MANAGE`.
2. Otherwise, if it contains `${area}_VIEW`, return `VIEW`.
3. Otherwise, return `NONE`.

This produces a complete area-to-level map, including areas where the person has no permission.

### `editorOf`

`editorOf(areas, held, rest)` preserves the caller's `Editor` fields and supplies `ownLevels` from `ownLevels`. If `held` is unavailable in its string form, the function uses an empty set, resulting in `NONE` for every area.

```mermaid
flowchart TD
    Start["Editor input"] --> HeldType{{"Held permissions available?"}}
    HeldType -->|"Yes"| PermissionSet["Use held permission set"]
    HeldType -->|"No"| EmptySet["Use empty permission set"]
    PermissionSet --> AreaLoop["Evaluate each catalogue area"]
    EmptySet --> AreaLoop
    AreaLoop --> ManageCheck{{"Has area Manage?"}}
    ManageCheck -->|"Yes"| ManageLevel["Assign MANAGE"]
    ManageCheck -->|"No"| ViewCheck{{"Has area View?"}}
    ViewCheck -->|"Yes"| ViewLevel["Assign VIEW"]
    ViewCheck -->|"No"| NoneLevel["Assign NONE"]
    ManageLevel --> EditorResult["Return Editor with ownLevels"]
    ViewLevel --> EditorResult
    NoneLevel --> EditorResult
```

## Grantability and Comparison

A role can be granted only when the editor is allowed to grant that role and the role does not exceed the editor's own authority.

The internal `grantProblem` helper applies two checks:

1. If `canManage` is false, it returns the shared explanation that Manage on Users and roles is required.
2. Otherwise, it checks `grantable` for the role ID. A missing role ID produces an `aboveOwnReason` explanation.

`aboveOwnReason` compares every area in the target role's `levels` against the editor's `ownLevels`. It uses the level-rule helpers `levelOf` and `reaches` so the comparison follows the project’s access-level ordering. When one or more areas exceed the editor's level, their display labels are formatted into a message such as “This role allows more than your own on Billing and Audit log.” If no specific area can be listed, the generic explanation is returned.

```mermaid
flowchart TD
    TargetRole["Target role"] --> ManageCheck{{"Can editor Manage users and roles?"}}
    ManageCheck -->|"No"| ManageReason["Return Manage permission reason"]
    ManageCheck -->|"Yes"| GrantSetCheck{{"Role ID is grantable?"}}
    GrantSetCheck -->|"Yes"| Allowed["Operation may continue"]
    GrantSetCheck -->|"No"| CompareLevels["Compare role levels with own levels"]
    CompareLevels --> ExceedsCheck{{"Any area exceeds own level?"}}
    ExceedsCheck -->|"Yes"| SpecificReason["Return labelled above-own reason"]
    ExceedsCheck -->|"No"| GenericReason["Return generic above-own reason"]
```

## Operation Checks

All operation helpers use the same convention: `undefined` means the frontend found no reason to block the operation; a string is the user-facing reason for blocking it.

### Creating a Role

`createProblem(roles, editor)` first requires `editor.canManage`. If Manage is absent, it returns the shared Users and roles permission reason.

When Manage is present, it calls `limitReached`. The custom-role count excludes built-in roles. If fewer than 50 custom roles exist, creation is allowed. At 50 or more, the result contains:

- A title in the form `50 of 50 custom roles`.
- A description explaining that the tenant is full and that an unheld custom role should be deleted before adding another.

`limitReached` returns `null` while there is capacity, which keeps capacity checks separate from permission checks.

### Editing a Role

`editProblem(role, editor)` evaluates restrictions in this order:

1. A locked role is refused because it always has every level and cannot be edited.
2. A person without Manage is refused because they can view roles but cannot change them.
3. The person's own role is refused using the shared own-role explanation.
4. All other roles are passed through the grantability comparison.

The ordering is significant. A locked role receives its immutable-role explanation even if the editor also lacks Manage, and the editor's own role receives the own-role explanation before the general above-own check.

### Duplicating a Role

`duplicateProblem(role, roles, editor)` composes two independent constraints:

1. `createProblem` verifies Manage access and available custom-role capacity.
2. `grantProblem` verifies that the source role may be granted or copied by this editor.

The nullish-coalescing composition means the capacity or permission-to-create reason takes precedence. The source role is not copied when either condition produces a reason.

### Deleting a Role

`deleteProblem(role, editor)` first applies `grantProblem`. A role that is outside the editor's grantable scope cannot be deleted. If the role is grantable, the helper calls `heldReason(role.holders)` and refuses deletion when the role is still assigned to active users, open invitations, or API keys.

This prevents the UI from encouraging deletion of a role that still has principals attached to it. The returned holder explanation is derived by the role-word utility so the wording can account for the holder categories consistently.

### Owner Role

`isOwnerRole(role)` identifies the built-in role whose ID is `OWNER`. Owner is never offered as a role to give or copy, so callers can omit those actions rather than presenting a disabled action with a misleading explanation.

## Operation Decision Matrix

| Operation | Manage required | Capacity checked | Target scope checked | Other restriction |
| --- | ---: | ---: | ---: | --- |
| Create | Yes | Yes | No | Maximum of 50 custom roles |
| Edit | Yes | No | Yes | Locked roles and the editor's own role are protected |
| Duplicate | Yes | Yes | Yes | Source role must be grantable |
| Delete | Yes, through grantability | No | Yes | Role must not have holders |

## Component Interaction

```mermaid
sequenceDiagram
    participant View as Roles view
    participant Access as Role Access
    participant Rules as Level rules
    participant Words as Role wording
    participant Backend as Backend role service
    View->>Access: Build editor context from held permissions
    Access->>Rules: Derive and compare area levels
    View->>Access: Ask whether an operation has a problem
    Access->>Words: Format holder or permission explanation when needed
    Access-->>View: undefined or user-facing reason
    View->>Backend: Submit an allowed role operation
    Backend-->>View: Authoritative success or rejection
```

## Invariants and Edge Cases

- `CUSTOM_ROLES_MAX` is 50 and is documented as mirroring the backend `RoleService` limit. If the backend limit changes, this frontend constant must be reviewed with it.
- Built-in roles do not count toward the custom-role limit.
- Manage implies View in the permission model, but `ownLevels` still checks Manage first to make that precedence explicit.
- A `null` `grantable` set represents an editor who cannot Manage and therefore cannot grant roles.
- `isOwnerRole` relies on the stable built-in ID `OWNER`, not the display name.
- Locked roles are not editable regardless of the editor's other permissions.
- A person cannot edit their own role, even if the role would otherwise be within their grantable set.
- Deletion is blocked when any supported holder category remains: users, invitations, or API keys.
- Returning `undefined` is the allow signal. Callers should not treat an empty string as equivalent unless they explicitly normalize the result.
- These checks improve UX but do not replace backend authorization.

## Consumers and Testing

The code graph identifies the Roles view as a consumer of `limitReached` and the Role editor as a consumer of `editProblem`. The module has a dedicated test file at `apps/web/src/app/(app)/settings/roles/utils/role-access.test.ts`, which is the appropriate place to cover changes to permission precedence, role comparison, capacity limits, and holder restrictions.

Recommended test cases include:

1. Manage, View, and absent permissions for multiple areas.
2. A string-valued held-permissions input producing `NONE` levels.
3. Custom-role counts below, at, and above 50, including built-in roles.
4. Locked roles, the editor's own role, and roles outside the grantable set.
5. Roles that exceed the editor's level in one area and several areas.
6. Duplicate requests blocked by capacity before source-role grantability.
7. Delete requests blocked first by grantability and then by each holder category.
8. The `OWNER` role being identified independently of its display name.

## Maintenance Guidance

When changing Role Access, keep the following contracts aligned:

- The permission names and access-level ordering used by `use-permission-gate`, the access helpers, and the level rules.
- The `RoleRecord` shape returned by the role settings data layer.
- The backend custom-role limit and its deletion semantics.
- The wording utilities used for permission and holder explanations.
- The Roles view and Role editor behavior that interprets `undefined` as allowed and a string as blocked.

For deployment or service-side authorization details, refer to the platform and backend documentation rather than treating this frontend helper as the source of truth.