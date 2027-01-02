# Tmcg Types

The Tmcg Types module defines the shared TypeScript contracts for TMCG, or The Miami Cyber Gang, member data and member-oriented UI integrations. It is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through the library artifact `@flamingo-stack/openframe-frontend-core`.

The module is intentionally declarative: it does not fetch data, render components, or perform validation. Instead, it gives API clients, React components, and member hooks a consistent vocabulary for member records, social links, response envelopes, loading state, errors, refetch operations, and role labels.

## Module Source And Ownership

The definitions documented here come from the `tmcg.ts` source file in OpenFrame OSS Library:

[View the Tmcg source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/tmcg.ts)

OpenFrame OSS Frontend consumes this module from the pinned OpenFrame Frontend Core preview artifact documented in the repository ecosystem metadata. Changes to the contracts therefore originate in the library and affect every application surface that imports them.

## Responsibilities

The module covers four related responsibilities:

1. **Member domain modeling** — describes a TMCG member and the member's social links.
2. **API response envelopes** — represents collection and single-member responses with success and optional error information.
3. **Presentation contracts** — defines props for member grids and social-link displays.
4. **Hook result contracts and role metadata** — standardizes asynchronous hook state and maps role values to display names.

```mermaid
flowchart TD
    Source["Tmcg Type Definitions"] --> Domain["Member Domain Models"]
    Source --> Responses["API Response Envelopes"]
    Source --> Presentation["Presentation Props"]
    Source --> Hooks["Hook Result Contracts"]
    Source --> Roles["Role Constants And Labels"]
    Domain --> Responses
    Domain --> Presentation
    Domain --> Hooks
    Roles --> Presentation
```

## Type Inventory

| Type or Constant | Category | Purpose |
| --- | --- | --- |
| `TMCGMemberSocialLink` | Domain model | Describes one external social profile link. |
| `TMCGMember` | Domain model | Represents a complete TMCG member record. |
| `TMCGMembersResponse` | Response envelope | Wraps a member collection, count, success flag, and optional error. |
| `TMCGMemberResponse` | Response envelope | Wraps one member, success flag, and optional error. |
| `TMCGMembersGridProps` | Component props | Supplies member data and UI state to a grid. |
| `TMCGSocialLinksProps` | Component props | Supplies social links and display sizing to a social-link view. |
| `UseTMCGMembersResult` | Hook result | Describes collection loading, error, and refetch state. |
| `UseTMCGMemberResult` | Hook result | Describes single-member loading, error, and refetch state. |
| `TMCG_ROLES` | Constant | Provides the supported role values. |
| `TMCGRole` | Derived type | Restricts a value to one of the `TMCG_ROLES` values. |
| `TMCG_ROLE_DISPLAY_NAMES` | Constant | Maps role values to human-readable labels. |

## Member Domain Model

### Tmcg Member Social Link

`TMCGMemberSocialLink` is the normalized representation of a member's external social presence.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `platform` | `string` | Yes | Identifies the social platform. The type does not restrict this to a fixed platform list. |
| `url` | `string` | Yes | The destination URL for the profile or social resource. |
| `username` | `string` | No | Optional platform-specific handle or username. |

The open string type for `platform` allows the server and UI to support platforms beyond a hard-coded set. Consumers should use the URL as the authoritative navigation target and treat `username` as display metadata.

### Tmcg Member

`TMCGMember` is the primary entity shared by list views, detail views, API responses, and hooks.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the member. |
| `full_name` | `string` | Yes | Member's complete display name. |
| `avatar_url` | `string \| null` | No | Optional avatar URL. A present field may still explicitly contain `null`. |
| `company` | `string \| null` | No | Optional company or organization name. |
| `about` | `string \| null` | No | Optional member biography or description. |
| `job_title` | `string \| null` | No | Optional professional title. |
| `tmcg_roles` | `string[]` | Yes | Role values associated with the member. The persisted entity accepts strings rather than enforcing `TMCGRole`. |
| `social_links` | `TMCGMemberSocialLink[]` | Yes | Zero or more normalized social links. |
| `created_at` | `string` | Yes | Creation timestamp in the API's serialized string format. |
| `updated_at` | `string` | Yes | Last-update timestamp in the API's serialized string format. |

The nullable optional fields distinguish two cases: the property may be absent from a partial object, or it may be present with `null` when the source explicitly has no value. Presentation code should handle both cases.

```mermaid
classDiagram
    class TMCGMember {
        +string id
        +string full_name
        +string avatar_url
        +string company
        +string about
        +string job_title
        +string[] tmcg_roles
        +TMCGMemberSocialLink[] social_links
        +string created_at
        +string updated_at
    }
    class TMCGMemberSocialLink {
        +string platform
        +string url
        +string username
    }
    TMCGMember "1" --> "0..*" TMCGMemberSocialLink : contains
```

## API Response Envelopes

The module uses a consistent envelope shape for collection and detail operations.

### Collection Response

`TMCGMembersResponse` contains:

- `success`, a required boolean indicating the operation result.
- `data.members`, the returned `TMCGMember` collection.
- `data.count`, the collection count supplied by the API.
- `error`, an optional error message.

### Single-Member Response

`TMCGMemberResponse` contains:

- `success`, a required boolean indicating the operation result.
- `data`, the returned `TMCGMember`.
- `error`, an optional error message.

Both response types require `data` even when `success` is false. Consumers should therefore follow the success flag before presenting or dereferencing the payload, while retaining defensive handling for incomplete or error responses.

```mermaid
flowchart LR
    Request["Member Request"] --> Envelope["Response Envelope"]
    Envelope --> Success["success"]
    Envelope --> Payload["data"]
    Envelope --> Error["Optional error"]
    Payload --> Collection["members and count"]
    Payload --> Member["single member"]
```

## Presentation Contracts

### Tmcg Members Grid Props

`TMCGMembersGridProps` supplies the state required by a member-grid component:

| Field | Type | Default Or Behavior |
| --- | --- | --- |
| `members` | `TMCGMember[]` | Required collection to display. |
| `isLoading` | `boolean` | Optional loading indicator state. |
| `error` | `string \| null` | Optional error message. It may be omitted or explicitly set to `null`. |
| `className` | `string` | Optional styling hook. |

The contract keeps data and request state together so a grid can render loading, error, empty, and populated states without knowing how the data was fetched.

### Tmcg Social Links Props

`TMCGSocialLinksProps` supplies a social-link display component:

| Field | Type | Default Or Behavior |
| --- | --- | --- |
| `socialLinks` | `TMCGMemberSocialLink[]` | Required links to display. |
| `className` | `string` | Optional styling hook. |
| `size` | `'sm' \| 'md' \| 'lg'` | Optional visual size. |

The size union provides a small, explicit presentation vocabulary while leaving styling implementation to the consuming component.

## Hook Result Contracts

The two hook result types mirror the two API shapes.

### Use Tmcg Members Result

`UseTMCGMembersResult` exposes:

- `members`, defaulting conceptually to a collection-oriented value for the consumer.
- `isLoading`, which indicates an active or initial request.
- `error`, represented as `string | null`.
- `refetch`, a no-argument function that starts or schedules another collection request.

### Use Tmcg Member Result

`UseTMCGMemberResult` exposes:

- `member`, which is either a `TMCGMember` or `null` when no member is available.
- `isLoading`, which indicates an active or initial request.
- `error`, represented as `string | null`.
- `refetch`, a no-argument function for requesting the member again.

The hook contracts deliberately omit transport details. A component can depend on the stable state interface without coupling itself to the underlying fetch, cache, or API client implementation.

```mermaid
sequenceDiagram
    participant View as "Member View"
    participant Hook as "TMCG Hook"
    participant Api as "Member API"
    View->>Hook: Request member state
    Hook->>Api: Fetch collection or member
    Api-->>Hook: Response envelope
    Hook-->>View: Data, loading, and error state
    View->>Hook: refetch()
    Hook->>Api: Repeat request
```

## Role Constants And Display Labels

`TMCG_ROLES` is the canonical runtime object for supported role values:

| Key | Value | Display Name |
| --- | --- | --- |
| `FOUNDER` | `founder` | Founder |
| `ORGANIZER` | `organizer` | Organizer |
| `MEMBER` | `member` | Member |
| `CONTRIBUTOR` | `contributor` | Contributor |
| `SPEAKER` | `speaker` | Speaker |
| `MENTOR` | `mentor` | Mentor |

`TMCGRole` is derived from the values of `TMCG_ROLES`, so code can use a compile-time union while using the same values at runtime. `TMCG_ROLE_DISPLAY_NAMES` maps those values to labels intended for user-facing interfaces.

A member's persisted `tmcg_roles` field is typed as `string[]`, which is broader than `TMCGRole[]`. This allows the API to carry future or externally managed roles without making the current client unable to represent them. Consumers that need strict role behavior should check whether a value is a known `TMCGRole` before using the display-name map.

```typescript
const role = member.tmcg_roles[0];
const displayName = TMCG_ROLE_DISPLAY_NAMES[role] ?? role;
```

## Data And Component Interaction

The intended interaction pattern is a one-way flow from an API envelope to a hook result and then to presentation props. The types do not impose this architecture, but they align the boundaries so each layer can be tested independently.

```mermaid
flowchart TD
    ApiResponse["TMCGMembersResponse or TMCGMemberResponse"] --> HookResult["UseTMCGMembersResult or UseTMCGMemberResult"]
    HookResult --> GridProps["TMCGMembersGridProps"]
    HookResult --> SocialProps["TMCGSocialLinksProps"]
    Member["TMCGMember"] --> GridProps
    Member --> SocialLinks["social_links"]
    SocialLinks --> SocialProps
    Roles["TMCG_ROLES"] --> RoleLabels["TMCG_ROLE_DISPLAY_NAMES"]
    RoleLabels --> GridProps
```

## Usage Guidance

### For API And Hook Authors

- Preserve the response envelope shape so callers can consistently inspect `success` and `error`.
- Populate `data.members` and `data.count` together for collection responses.
- Return timestamps as serialized strings that match the API convention.
- Keep absent optional profile fields distinguishable from populated values.
- Call `refetch` without requiring view components to know transport arguments.

### For Component Authors

- Handle loading before showing an empty collection state.
- Treat both omitted and `null` optional fields as unavailable content.
- Use `TMCG_ROLE_DISPLAY_NAMES` for known roles and provide a fallback for unknown values.
- Use `url` for social-link navigation and treat `username` as optional display metadata.
- Keep member-grid and social-link rendering independent so each can be reused in detail and list views.

### For Type Authors

- Add new role values to `TMCG_ROLES` and `TMCG_ROLE_DISPLAY_NAMES` together.
- Prefer extending the shared member or response contracts over creating local duplicates.
- Preserve the distinction between a missing optional field and an explicit nullable value when changing interfaces.
- Keep transport and UI behavior out of this type-only module.

## Architectural Boundaries

Tmcg Types sits at the shared-contract boundary of the frontend architecture. It depends on TypeScript's type and object-literal features only; it has no runtime dependency on a network client, state library, or UI framework. The runtime exports are limited to the role constants and the display-name mapping.

```mermaid
flowchart LR
    Core["OpenFrame Frontend Core"] --> Types["Tmcg Types"]
    Types --> Web["Web Application"]
    Types --> ApiLayer["API And Hooks"]
    Types --> Components["Member Components"]
    Types --> Tests["Contract And Component Tests"]
    ApiLayer --> Components
```

This boundary provides three practical benefits:

1. **Consistency** — member views and data hooks share the same field names and state vocabulary.
2. **Isolation** — UI code can be tested with typed fixtures without invoking the API.
3. **Evolution** — API and presentation code can evolve behind stable contracts, with intentional changes visible at the shared type boundary.

## Limitations And Compatibility Notes

- `TMCGMember.tmcg_roles` accepts arbitrary strings, so the client cannot assume every value has a display-name entry.
- `TMCGMemberResponse.data` is required even though the response also carries a success flag; error-handling code should not assume a meaningful member is present on failure.
- Timestamp fields are strings rather than a date object, leaving parsing and timezone treatment to the consuming layer.
- Optional nullable fields require consumers to handle both `undefined` and `null`.
- `TMCGMembersGridProps.isLoading` is optional, whereas hook loading state is required. Components should define a sensible default when used without a hook.

## Summary

Tmcg Types is the shared contract layer for TMCG member experiences. It models members and social links, standardizes collection and detail responses, defines props for member-oriented views, describes hook state, and centralizes role values and labels. Its most important design characteristic is separation of concerns: data acquisition, state management, and rendering remain outside the module while sharing precise, reusable TypeScript interfaces.
