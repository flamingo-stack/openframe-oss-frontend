# Tenant Info Types

The Tenant Info Types module defines the TypeScript contracts used to read and update an MSP organization’s editable tenant profile. It is a small, type-only boundary around tenant identity, presentation metadata, and the variables accepted by the `updateTenantInfo` mutation.

The module is located at `apps/web/src/app/(app)/settings/types/tenant-info.ts` and contains three exported interfaces:

- `TenantImage` describes optional tenant image metadata.
- `TenantInfo` describes the tenant profile returned to the settings experience.
- `UpdateTenantInfoInput` describes editable fields sent to the update mutation.

## Purpose And Scope

Tenant Info Types separates the shape of tenant profile data from settings components, GraphQL operations, and form state. The contracts make the following boundary explicit:

1. A tenant has a required stable identifier.
2. Display-oriented profile fields may be absent or explicitly `null`.
3. Image metadata is optional and independently nullable.
4. Update variables contain only editable profile fields.
5. Omitted update fields have distinct semantics from fields supplied with values: the backend applies only non-null fields.

This module defines types only. It does not perform network requests, validate URLs, upload images, normalize responses, or persist settings.

## Module Architecture

The module has one source file and three related contracts. `TenantInfo` composes `TenantImage`, while `UpdateTenantInfoInput` remains intentionally separate because read and write shapes have different responsibilities.

```mermaid
flowchart TD
    SettingsPage["Settings Experience"] --> TenantInfo["TenantInfo"]
    TenantInfo --> TenantImage["TenantImage"]
    SettingsForm["Tenant Settings Form"] --> UpdateInput["UpdateTenantInfoInput"]
    UpdateInput --> UpdateMutation["updateTenantInfo Mutation"]
    GraphQLResponse["Tenant Profile Response"] --> TenantInfo
```

### Contract Relationships

| Contract | Role | Shape Summary |
| --- | --- | --- |
| `TenantImage` | Nested read model | Optional image URL and optional image hash |
| `TenantInfo` | Tenant profile read model | Required `id`, optional name, website, and image |
| `UpdateTenantInfoInput` | Mutation variables | Optional name and website update fields |

## Type Definitions

### `TenantImage`

`TenantImage` represents image information associated with a tenant profile.

| Property | Type | Meaning |
| --- | --- | --- |
| `imageUrl` | `string \| null \| undefined` | Image location when one is available |
| `hash` | `string \| null \| undefined` | Optional image version or identity value |

Both properties are optional and nullable. Consumers must therefore handle all of the following states: the property is omitted, the property is explicitly `null`, or the property contains a string.

The interface does not specify whether the URL is public, authenticated, proxied, or temporary. URL handling belongs to the consuming image or asset layer.

### `TenantInfo`

`TenantInfo` is the editable tenant profile read model and mirrors the `TenantInfo` GraphQL type.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable tenant identifier; always required |
| `name` | `string \| null \| undefined` | Tenant or MSP organization display name |
| `website` | `string \| null \| undefined` | Tenant website value |
| `image` | `TenantImage \| null \| undefined` | Optional image metadata |

The required `id` allows a profile to be identified even when optional presentation fields are not configured. The nested `image` property has two layers of absence: the image object itself may be missing or null, and its individual fields may also be missing or null.

### `UpdateTenantInfoInput`

`UpdateTenantInfoInput` is the write-side contract for the `updateTenantInfo` mutation.

| Property | Type | Meaning |
| --- | --- | --- |
| `name` | `string \| undefined` | New tenant name when supplied |
| `website` | `string \| undefined` | New tenant website when supplied |

Unlike the read model, update fields are optional but not explicitly nullable. The source comment documents the mutation behavior: only non-null fields are applied by the backend. A caller should omit a field when it does not intend to update that field.

The input does not include `id`, `imageUrl`, or `hash`. This indicates that the contract is for updating the editable text profile fields represented here, not for identifying the tenant in the input object or managing image metadata.

## Read And Write Data Flow

The following flow shows how the contracts fit between the settings UI and the GraphQL boundary. The module supplies compile-time shapes; the actual request and response handling are outside this file.

```mermaid
flowchart LR
    ProfileQuery["Profile Query"] --> ProfileResponse["TenantInfo Response"]
    ProfileResponse --> SettingsForm["Settings Form State"]
    SettingsForm --> FormValues["Name And Website Values"]
    FormValues --> MutationInput["UpdateTenantInfoInput"]
    MutationInput --> UpdateMutation["updateTenantInfo Mutation"]
    UpdateMutation --> UpdatedProfile["Updated Tenant Profile"]
    UpdatedProfile --> ProfileResponse
```

### Read Path

1. A profile query returns tenant data matching `TenantInfo`.
2. The settings UI reads the required `id` and conditionally renders `name`, `website`, and `image`.
3. Image presentation code must account for an absent image object and absent image properties.

### Update Path

1. The settings form collects editable name and website values.
2. The caller constructs `UpdateTenantInfoInput`.
3. The caller sends only fields intended to change.
4. The mutation applies supplied non-null fields.
5. The updated profile can be represented again as `TenantInfo`.

## Component Interaction

Although the file contains no executable components, its interfaces define the interaction between the principal consumers of tenant settings data.

```mermaid
sequenceDiagram
    participant View as Settings View
    participant Form as Profile Form
    participant Types as Tenant Info Contracts
    participant API as GraphQL API
    View->>API: Request tenant profile
    API-->>View: Return TenantInfo-shaped data
    View->>Form: Initialize editable fields
    Form->>Types: Construct UpdateTenantInfoInput
    Form->>API: Submit updateTenantInfo variables
    API-->>Form: Return mutation result
    Form-->>View: Refresh displayed tenant profile
```

`Types` in this diagram is a compile-time boundary, not a runtime service. It does not receive requests or transform values.

## Optionality And Nullability

The contracts intentionally distinguish several states:

- `TenantInfo.id` is always present as a string.
- `TenantInfo.name`, `TenantInfo.website`, and `TenantInfo.image` may be omitted or explicitly null.
- `TenantImage.imageUrl` and `TenantImage.hash` may be omitted or explicitly null.
- `UpdateTenantInfoInput.name` and `UpdateTenantInfoInput.website` may be omitted, but the interfaces do not permit explicit null values.

This distinction matters when mapping GraphQL results to form state. A read response may use `null` to communicate that a value is not configured, while an update payload should omit a field when no change is requested.

```mermaid
flowchart TD
    ReadValue["Read TenantInfo Field"] --> Presence{"Value Present?"}
    Presence -->|"No, omitted or null"| EmptyState["Render Or Initialize Empty State"]
    Presence -->|"Yes, string or image"| DisplayState["Render Existing Value"]
    FormDecision["Should Field Change?"] -->|"No"| OmitField["Omit Update Field"]
    FormDecision -->|"Yes"| IncludeField["Include Non-Null String"]
```

## Usage Guidelines

### Reading A Tenant Profile

Consumers should treat optional profile fields defensively. In particular, image rendering should not assume that `image` exists merely because a `TenantInfo` object exists.

```typescript
function tenantDisplayName(tenant: TenantInfo): string {
  return tenant.name ?? "Unnamed tenant";
}

function tenantImageUrl(tenant: TenantInfo): string | undefined {
  return tenant.image?.imageUrl ?? undefined;
}
```

### Building An Update Payload

Construct an update payload from fields that the user intends to modify. Do not add `id` or image properties to this input because they are not part of `UpdateTenantInfoInput`.

```typescript
const input: UpdateTenantInfoInput = {
  name: form.name,
  website: form.website,
};
```

When a form supports partial updates, omit untouched fields rather than representing them as `null`:

```typescript
const input: UpdateTenantInfoInput = {
  ...(nameChanged ? { name: nextName } : {}),
  ...(websiteChanged ? { website: nextWebsite } : {}),
};
```

### Handling Image Metadata

`TenantImage` contains metadata only. Image upload, URL authorization, cache invalidation, and hash generation must be implemented by the relevant asset or settings workflows rather than inferred from this type.

## Validation And Error Handling Boundary

No validation rules are encoded in these interfaces. In particular, the types do not enforce:

- Website URL syntax.
- Name length or whitespace rules.
- Image URL accessibility.
- Hash format.
- Authorization to update a tenant.
- Backend mutation errors.

Validation can be layered above these contracts in form schemas or API adapters. Runtime error handling likewise belongs to the mutation and settings layers.

## Dependencies And System Fit

The module has no imports and no runtime dependencies. It is part of the frontend settings type layer and is consumed conceptually by tenant profile views, forms, and the GraphQL operation that updates tenant information.

```mermaid
flowchart LR
    TenantTypes["Tenant Info Types"] --> SettingsUI["Settings UI"]
    TenantTypes --> GraphQLMapping["GraphQL Mapping"]
    TenantTypes --> FormState["Form State"]
    SettingsUI --> GraphQLMapping
    FormState --> GraphQLMapping
    GraphQLMapping --> TenantAPI["Tenant Profile API"]
```

The module does not itself depend on the shared frontend component, hook, utility, or schema modules listed elsewhere in the repository. Any such integration is performed by importing these interfaces at the point where tenant settings are implemented.

## Maintenance Considerations

When changing this module, preserve the separation between read and write contracts:

- Add fields to `TenantInfo` only when the tenant profile read model exposes them.
- Add fields to `UpdateTenantInfoInput` only when the mutation supports updating them.
- Keep `id` required unless the profile query contract changes fundamentally.
- Preserve null-safe handling for optional GraphQL-backed fields.
- Document any change in backend null-versus-omitted update semantics.
- Avoid placing runtime transformation or validation logic in this type-only file.

## Source Summary

The module is implemented in `apps/web/src/app/(app)/settings/types/tenant-info.ts` and exports `TenantImage`, `TenantInfo`, and `UpdateTenantInfoInput`. The source comments identify `TenantInfo` as the editable MSP organization profile and state that update mutations apply only non-null fields.