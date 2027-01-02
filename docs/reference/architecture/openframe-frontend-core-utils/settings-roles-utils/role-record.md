# Role Record

The Role Record module defines the normalized role model used by the Roles page. It converts an inline Relay fragment into a stable TypeScript object that can be consumed by role lists, editors, mutation responses, and role-management utilities.

The module is intentionally a boundary between GraphQL data and local role-management code. It preserves role metadata, converts nullable presentation fields to explicit local defaults, and transforms the GraphQL level list into an area-keyed permission map.

## Purpose and Scope

The Role Record module provides one public operation:

- `toRoleRecord` reads a Relay inline fragment reference and returns a `RoleRecord`.

The module also defines the `RoleRecord` interface and owns the `roleRecord_role` GraphQL fragment. It does not fetch data, validate permission dependencies, edit drafts, or submit mutations. Those responsibilities belong to the surrounding Roles page utilities and consumers.

## Architectural Position

Role Record sits at the data-normalization boundary for role settings. Relay supplies a fragment reference, `readInlineData` materializes the fragment, and the mapper returns the application-facing model.

```mermaid
flowchart LR
    RelayData["Relay Role Fragment"] --> InlineReader["readInlineData"]
    InlineReader --> RoleMapper["toRoleRecord"]
    RoleMapper --> RoleModel["RoleRecord"]
    RoleModel --> RoleList["Role List"]
    RoleModel --> RoleEditor["Role Editor"]
    RoleModel --> MutationResults["Mutation Results"]
    RoleModel --> DraftUtilities["Role Draft Utilities"]
```

### Module Dependencies

The implementation depends on the following contracts:

| Dependency | Role in the Module |
| --- | --- |
| `react-relay` | Provides `graphql` for the fragment declaration and `readInlineData` for reading the fragment reference. |
| `roleRecord_role.graphql` | Generated Relay type for the inline fragment key. |
| `AccessLevel` | Local permission-level type used when rebuilding the levels map. |
| `Long` | Scalar type used for optimistic-concurrency versions. |
| `Levels` | Area-to-access-level representation used by role rules and editors. |
| `HolderCounts` | Counts of users, invitations, and API keys associated with the role. |

The module is part of the frontend's role settings utilities and is consumed by code that needs a role in application form rather than as a Relay fragment reference.

## GraphQL Fragment Contract

The `roleRecord_role` fragment selects the complete role snapshot required by the Roles page:

- Identity and display data: `id`, `name`, and `description`.
- Role classification: `builtIn`, `locked`, and `template`.
- Authorization data: `levels` with `area` and `level` fields.
- Versioning: `version`.
- Assignment counts: `holders.users`, `holders.invitations`, and `holders.apiKeys`.

The fragment is declared with `@inline`, so the mapper can read it directly from a fragment reference without initiating another network request.

```mermaid
classDiagram
    class RoleFragment {
        +string id
        +string name
        +string description nullable
        +boolean builtIn
        +boolean locked
        +string template nullable
        +LevelEntry[] levels
        +Long version nullable
        +HolderCounts holders
    }
    class LevelEntry {
        +string area
        +AccessLevel level
    }
    class RoleRecord {
        +string id
        +string name
        +string description
        +boolean builtIn
        +boolean locked
        +string template nullable
        +Levels levels
        +Long version nullable
        +HolderCounts holders
    }
    class HolderCounts {
        +number users
        +number invitations
        +number apiKeys
    }
    RoleFragment --> LevelEntry
    RoleFragment --> HolderCounts
    RoleRecord --> HolderCounts
```

## Role Record Model

`RoleRecord` is the canonical local representation of a role as read by the Roles page.

| Field | Type | Meaning and Normalization |
| --- | --- | --- |
| `id` | `string` | Stable role identifier from GraphQL. |
| `name` | `string` | Role display name. |
| `description` | `string` | Role description; `null` or an absent value is normalized to an empty string. |
| `builtIn` | `boolean` | Indicates whether the role is provided by the system. |
| `locked` | `boolean` | Indicates that the role cannot be edited. The implementation documents Owner and Admin as locked roles. |
| `template` | `string \\| null` | Identifier of the built-in role from which a custom role was copied. A missing value becomes `null`. |
| `levels` | `Levels` | Permission levels keyed by area, retaining the catalogue order while converting the wire list to a lookup object. |
| `version` | `Long \\| null` | Role version used by edits and mutation concurrency checks. An unedited built-in role can have no version. |
| `holders` | `HolderCounts` | Counts of active users, open invitations, and API keys associated with the role. |

### Holder Counts

`holders` is passed through from the fragment rather than recalculated. Its fields have distinct operational meanings:

- `users` counts active people.
- `invitations` counts open invitations.
- `apiKeys` counts API keys whether enabled or disabled.

Keeping these counts in the record allows list and editor surfaces to explain the impact of changing or removing a role without loading a second role summary.

## Mapping Algorithm

`toRoleRecord` follows a small, deterministic sequence:

1. Read the inline Relay fragment with `readInlineData`.
2. Copy scalar identity and classification fields.
3. Normalize `description` to `''` when GraphQL returns `null`.
4. Normalize `template` and `version` to `null` when they are absent.
5. Convert each `{ area, level }` entry into an `[area, level]` pair.
6. Build the `levels` object with `Object.fromEntries`.
7. Return the normalized record with the original holder counts.

```mermaid
flowchart TD
    Start["Fragment Reference"] --> Read["Read Inline Role Data"]
    Read --> Scalars["Copy Identity and Flags"]
    Scalars --> Description["Normalize Description"]
    Description --> Template["Normalize Template"]
    Template --> Levels["Map Area and Level Entries"]
    Levels --> Version["Normalize Version"]
    Version --> Holders["Attach Holder Counts"]
    Holders --> Result["Return RoleRecord"]
```

The transformation can be represented conceptually as follows:

```typescript
function toRoleRecord(ref: roleRecord_role$key): RoleRecord {
  const role = readInlineData(roleRecordFragment, ref)

  return {
    id: role.id,
    name: role.name,
    description: role.description ?? '',
    builtIn: role.builtIn,
    locked: role.locked,
    template: role.template ?? null,
    levels: Object.fromEntries(
      role.levels.map(({ area, level }) => [area, level as AccessLevel]),
    ),
    version: role.version ?? null,
    holders: role.holders,
  }
}
```

The example illustrates the mapping contract; the module's implementation is the source of truth for formatting and type details.

## Permission Level Representation

The GraphQL response represents permissions as an ordered list. The local record represents them as an area-keyed object:

```text
GraphQL: [{ area: "tickets", level: "admin" }, { area: "devices", level: "read" }]
Local:   { tickets: "admin", devices: "read" }
```

This shape supports direct access by area in editors and rule utilities. The mapper does not sort, validate, or add entries. It preserves the server-provided catalogue order while constructing the object, and it includes areas that the current editor may not draw.

The explicit `AccessLevel` cast is deliberate. It allows a level introduced by a newer server or library build to pass through this frontend build unchanged. A later save can therefore send the value back instead of silently dropping it during deserialization.

### Duplicate Areas

The mapper uses `Object.fromEntries`, so if the GraphQL response contains the same area more than once, the later entry replaces the earlier entry. The fragment contract is expected to provide one level per area. Validation of that invariant is outside this module.

## Nullability and Compatibility Rules

The mapper establishes predictable local semantics:

| GraphQL Value | Local Value | Reason |
| --- | --- | --- |
| `description: null` | `description: ''` | Consumers can render or edit text without repeated null checks. |
| `template: null` | `template: null` | Absence has meaning: the role has no source template. |
| `version: null` | `version: null` | Absence has meaning for built-in roles that have never been edited. |
| Unknown permission level | Preserved through the `AccessLevel` cast | Forward compatibility with newer permission catalogues. |

No default is applied to `name`, flags, levels, or holder counts. Those fields are expected to be supplied by the GraphQL contract.

## Interaction With Role Editing

A `RoleRecord` is a read model, while a role draft is an edit model. The record supplies the initial role identity, version, and permission map. Editing code can then track only changed fields and retain the original version for optimistic concurrency.

```mermaid
sequenceDiagram
    participant Server as GraphQL Server
    participant Relay as Relay Store
    participant Mapper as Role Record Mapper
    participant Page as Roles Page
    participant Draft as Role Draft

    Server-->>Relay: Role fragment payload
    Relay-->>Mapper: roleRecord_role key
    Mapper-->>Page: RoleRecord
    Page->>Draft: Initialize editable state
    Draft-->>Page: Changed name, description, and levels
    Page->>Server: Submit mutation with role id and version
    Server-->>Page: Updated role payload
    Page->>Mapper: Normalize mutation response
```

The record itself does not mutate. This makes it safe to share across list rows, detail panels, and mutation-result handling.

## Invariants and Design Decisions

### Stable Record Shape

Every returned record contains all fields declared by `RoleRecord`. Nullable GraphQL presentation values are normalized at the boundary, reducing defensive logic in consumers.

### Read-Only Interpretation

`toRoleRecord` maps data but does not apply business rules. In particular, it does not determine whether a level is allowed, enforce dependencies between areas, or infer whether a role can be edited. Those decisions require the role rules and access utilities used by the surrounding settings feature.

### Server Authority

The mapper trusts the GraphQL response for role flags, levels, versions, and holder counts. It does not fetch supplementary data or derive counts locally.

### Forward-Compatible Permission Data

Permission levels are cast to the current `AccessLevel` type without runtime rejection. This is specifically intended to preserve values that may be newer than the frontend build.

### Version Preservation

The `version` field is retained exactly when present. Consumers can use it to detect stale edits or pass the correct concurrency token to a mutation.

## Data Flow Summary

```mermaid
flowchart LR
    RoleQuery["Role Query or Mutation"] --> Fragment["roleRecord_role Fragment"]
    Fragment --> Reference["roleRecord_role Key"]
    Reference --> Normalize["toRoleRecord"]
    Normalize --> Record["Normalized RoleRecord"]
    Record --> Display["Display and Holder Counts"]
    Record --> Permissions["Area-Keyed Permission Levels"]
    Record --> EditState["Role Draft Initialization"]
    EditState --> Save["Mutation Version and Changes"]
```

## Usage Guidance

Use `toRoleRecord` whenever a consumer receives a `roleRecord_role$key` and needs a complete role object. Consumers should not reconstruct the record manually because doing so can omit holder counts, lose the `version`, or mishandle nullable fields.

When changing the GraphQL fragment:

1. Update the `RoleRecord` interface if the local shape changes.
2. Preserve explicit null normalization for optional fields.
3. Reconsider forward compatibility if permission-level semantics change.
4. Regenerate the Relay artifact so `roleRecord_role$key` matches the fragment.
5. Check list, editor, and mutation-result consumers for assumptions about the record shape.

When changing the permission catalogue, verify that unknown levels still round-trip as intended and that the server continues returning one entry per area.

## Limitations

- The module does not validate malformed fragment data.
- It does not enforce locked-role behavior.
- It does not resolve template identifiers into template records.
- It does not apply level dependencies or editor visibility rules.
- It does not perform network operations or mutation submission.

These limits keep the module focused on normalization and make its output predictable for the rest of the Roles feature.
