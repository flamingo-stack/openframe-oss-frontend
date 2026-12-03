# Settings Types

The Settings Types module defines the TypeScript contracts used to read and update an MSP organization profile. It is a deliberately small boundary module centered on three interfaces: `TenantImage`, `TenantInfo`, and `UpdateTenantInfoInput`.

The module does not contain UI components, network clients, mutation functions, validation logic, or persistence. Instead, it gives settings screens and data-access code a shared shape for tenant identity, branding imagery, and editable organization fields.

## Module Scope

The module is located at `apps/web/src/app/(app)/settings/types/tenant-info.ts`. Its contracts represent the tenant profile commonly described in the product as the MSP Organization profile.

| Contract | Responsibility | Mutability Role |
| --- | --- | --- |
| `TenantImage` | Describes the optional image metadata attached to a tenant | Read model fragment |
| `TenantInfo` | Describes the tenant profile returned to the settings UI | Read model |
| `UpdateTenantInfoInput` | Describes editable fields sent to an update operation | Write input |

The separation between `TenantInfo` and `UpdateTenantInfoInput` is intentional. A read response contains a required identifier and optional profile data, while an update request contains only fields that can be changed by this module's profile editor.

## Architecture Overview

Settings Types sits between the settings feature's presentation and its data-access boundary. The module owns no runtime behavior; it supplies compile-time contracts to the code that loads or saves tenant data.

```mermaid
flowchart LR
    SettingsView["Settings Profile View"] --> TenantInfo["TenantInfo Read Contract"]
    SettingsView --> UpdateInput["UpdateTenantInfoInput Write Contract"]
    TenantInfo --> GraphQLRead["Tenant Profile Read Boundary"]
    UpdateInput --> GraphQLWrite["updateTenantInfo Mutation Boundary"]
    TenantImage["TenantImage Image Fragment"] --> TenantInfo
```

The diagram describes contract flow rather than direct imports. The provided module contains only the three interfaces; the actual settings view, query, mutation, and transport implementation are outside this module.

## Type Relationships

`TenantInfo` is the aggregate read model. Its `image` property optionally contains a `TenantImage` object. `UpdateTenantInfoInput` is intentionally not derived from `TenantInfo`, because it excludes read-only data such as `id` and image metadata.

```mermaid
classDiagram
    class TenantImage {
        +string imageUrl
        +string hash
    }
    class TenantInfo {
        +string id
        +string name
        +string website
        +TenantImage image
    }
    class UpdateTenantInfoInput {
        +string name
        +string website
    }
    TenantInfo "1" o-- "0..1" TenantImage : contains
    TenantInfo ..> UpdateTenantInfoInput : editable fields overlap
```

The nullable and optional combinations in the TypeScript definitions are significant:

- `TenantInfo.id` is always present and is the stable tenant identifier.
- `TenantInfo.name`, `TenantInfo.website`, and `TenantInfo.image` may be absent or explicitly `null` in a response.
- `TenantImage.imageUrl` and `TenantImage.hash` may also be absent or explicitly `null`.
- `UpdateTenantInfoInput.name` and `UpdateTenantInfoInput.website` are optional strings. An omitted property represents a field that is not being changed.

## Core Contracts

### TenantImage

`TenantImage` is the small image metadata object nested inside `TenantInfo`.

```typescript
export interface TenantImage {
  imageUrl?: string | null;
  hash?: string | null;
}
```

#### Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `imageUrl` | `string` or `null`, optional | URL or identifier used to display the tenant image when available |
| `hash` | `string` or `null`, optional | Image version or content marker that can help identify a changed image |

Both fields are optional and nullable because profile responses can omit image metadata or return an explicit empty value. Consumers should therefore guard the object, the fields, and the resulting URL before rendering an image.

### TenantInfo

`TenantInfo` is the editable tenant profile read model and mirrors the `TenantInfo` GraphQL type according to the source comment.

```typescript
export interface TenantInfo {
  id: string;
  name?: string | null;
  website?: string | null;
  image?: TenantImage | null;
}
```

#### Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Required tenant or MSP Organization identifier |
| `name` | `string` or `null`, optional | Display name of the tenant |
| `website` | `string` or `null`, optional | Tenant website value |
| `image` | `TenantImage` or `null`, optional | Optional branding image metadata |

The contract permits partial profile data on the read side. A consumer should not assume that a missing `name`, `website`, or `image` is equivalent to a transport failure; the type explicitly allows those values to be unavailable.

### UpdateTenantInfoInput

`UpdateTenantInfoInput` is the write-side shape for the `updateTenantInfo` mutation.

```typescript
export interface UpdateTenantInfoInput {
  name?: string;
  website?: string;
}
```

The source comment states that only non-null fields are applied by the backend. In practice, callers should construct this input with only the fields the user intends to change. The interface does not include `id` or `image`, so the type boundary prevents those read-model properties from being submitted as editable profile fields through this contract.

## Data Flow

A typical profile edit moves through the contracts in four stages:

```mermaid
flowchart TD
    ReadRequest["Request Tenant Profile"] --> ReadResponse["Receive TenantInfo"]
    ReadResponse --> FormState["Populate Profile Form"]
    FormState --> ChangedFields["Select Changed Name or Website"]
    ChangedFields --> WritePayload["Create UpdateTenantInfoInput"]
    WritePayload --> UpdateMutation["Call updateTenantInfo"]
    UpdateMutation --> RefreshedProfile["Refresh TenantInfo"]
```

The type module participates at the read-response, form-state, and write-payload boundaries. It does not prescribe how forms compare values, how URLs are validated, or how the mutation is executed.

## Component Interaction

The following interaction model shows the expected responsibilities around the contracts without attributing implementations to this module:

```mermaid
sequenceDiagram
    participant View as Settings Profile View
    participant Query as Tenant Profile Query
    participant Form as Profile Form State
    participant Mutation as updateTenantInfo Mutation
    View->>Query: Request tenant profile
    Query-->>View: Return TenantInfo
    View->>Form: Initialize editable name and website
    Form-->>View: Return changed fields
    View->>Mutation: Submit UpdateTenantInfoInput
    Mutation-->>View: Return updated profile or error
```

`TenantImage` is consumed while rendering the profile returned by the query. It is not part of the update interaction represented by `UpdateTenantInfoInput`.

## Profile Update Process

The contract design supports a partial-update process:

```mermaid
flowchart TD
    Start["Profile Edit Starts"] --> Load["Load TenantInfo"]
    Load --> HasImage{{"Image Available?"}}
    HasImage -->|"Yes"| RenderImage["Render TenantImage Metadata"]
    HasImage -->|"No"| RenderFallback["Render Image Fallback"]
    RenderImage --> Edit["Edit Name or Website"]
    RenderFallback --> Edit
    Edit --> HasChanges{{"Fields Changed?"}}
    HasChanges -->|"No"| Stop["Leave Profile Unchanged"]
    HasChanges -->|"Yes"| BuildInput["Build UpdateTenantInfoInput"]
    BuildInput --> Save["Submit Update"]
    Save --> Reload["Read Updated TenantInfo"]
```

The process intentionally excludes image upload or image mutation. Although `TenantInfo` can expose image metadata, no image field appears in `UpdateTenantInfoInput`; image management therefore belongs to another contract or workflow.

## Nullability And Partial Updates

There are two distinct forms of absence in the module:

1. **Optional properties** can be omitted entirely. This is common when a response is partial or when an update should leave a field untouched.
2. **Nullable properties** can be present with the value `null`. This represents an explicitly empty or unavailable value in the read model.

The distinction is most important when mapping a read model into a write input:

```typescript
const input: UpdateTenantInfoInput = {
  ...(nameChanged ? { name: nextName } : {}),
  ...(websiteChanged ? { website: nextWebsite } : {}),
};
```

This pattern avoids sending unchanged fields and keeps the update payload aligned with the source contract's partial-update semantics. Runtime rules such as URL validation, empty-string handling, authorization, and backend error handling are not defined here.

## Dependency Boundaries

The module has no imports and no runtime dependencies. Its dependency direction is therefore one-way at the architectural level:

```mermaid
flowchart LR
    TenantInfoTypes["Settings Types"] --> SettingsScreens["Settings Screens"]
    TenantInfoTypes --> SettingsData["Settings Data Access"]
    SettingsData --> GraphQLApi["GraphQL API"]
    SettingsScreens --> SharedUi["Shared UI Components"]
```

The arrows indicate consumers of the contracts, not imports confirmed in the provided source. The only confirmed source-level facts are the three exported interfaces in `tenant-info.ts` and the absence of implementation code in that file.

## Usage Guidance

### Reading A Tenant Profile

Treat `id` as required and handle every other property defensively. In particular, an image renderer should account for all of the following states:

- `image` is omitted.
- `image` is `null`.
- `image` exists but `imageUrl` is omitted.
- `imageUrl` is `null`.
- `imageUrl` contains a usable string.

### Building An Update Payload

Include only editable fields that should be applied. Do not copy the entire `TenantInfo` object into an update request because `id` and `image` are not members of `UpdateTenantInfoInput`.

### Preserving Backend Semantics

The source documents that only non-null fields are applied by the backend. Callers should avoid treating an omitted property as a request to clear a value unless the mutation's external contract explicitly defines that behavior. This module alone does not define a clearing convention.

## Testing Considerations

Because the module contains interfaces only, it has no runtime branches or executable functions to unit test. Useful verification belongs at consumer boundaries:

- Type-check query mappings against `TenantInfo`.
- Type-check mutation variables against `UpdateTenantInfoInput`.
- Exercise missing and null image data in profile rendering tests.
- Verify that unchanged form fields are omitted from update payloads.
- Verify that the settings data layer refreshes or reconciles the profile after a successful update.

## Maintenance Notes

When changing these contracts, review both sides of the settings profile boundary:

- Changes to `TenantInfo` can affect query mapping, profile display, image fallback behavior, and cached tenant state.
- Changes to `TenantImage` can affect image rendering and cache-busting behavior.
- Changes to `UpdateTenantInfoInput` can affect mutation variables, form serialization, and partial-update behavior.

Keep read-only fields separate from write inputs unless the backend explicitly makes them editable. Preserve the distinction between omitted and nullable values, because consumers may use it to decide whether to display fallback content or whether to submit a field at all.

## Summary

Settings Types is a focused contract layer for tenant profile data. `TenantInfo` describes the profile received by the settings experience, `TenantImage` describes optional branding metadata, and `UpdateTenantInfoInput` constrains profile updates to the editable name and website fields. Together they provide a clear, compile-time boundary between settings presentation, data access, and the `updateTenantInfo` operation without embedding runtime behavior in the type module.
