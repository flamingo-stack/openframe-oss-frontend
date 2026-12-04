# Types Tmcg

The Types Tmcg module defines the shared TypeScript contract for TMCG (The Miami Cyber Gang) member data, API responses, role metadata, social links, and presentation-layer properties. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame web application.

Source implementation: [`tmcg.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/tmcg.ts)

## Module Role

Types Tmcg is a contract-only module. It does not fetch data, render components, or persist state. Instead, it gives TMCG-related hooks, API clients, and UI components a consistent vocabulary for:

- Representing a TMCG member and their profile information.
- Representing one-member and many-member API responses.
- Configuring member cards, member grids, and social-link displays.
- Describing hook state and refetch behavior.
- Restricting supported role values and mapping roles to display labels.

The module publishes no runtime service of its own. Its constants, however, are emitted as JavaScript and can be used at runtime to build role filters or present role labels.

## Architecture Overview

The module is organized around a central `TMCGMember` model. Transport response types wrap that model, presentation props consume it, and hook result types expose it to application state.

```mermaid
flowchart TD
    RoleConstants["Role Constants"] --> Member["TMCGMember"]
    SocialLink["TMCGMemberSocialLink"] --> Member
    Member --> CollectionResponse["TMCGMembersResponse"]
    Member --> SingleResponse["TMCGMemberResponse"]
    Member --> CardProps["TMCGMemberCardProps"]
    Member --> GridProps["TMCGMembersGridProps"]
    SocialLink --> SocialProps["TMCGSocialLinksProps"]
    CollectionResponse --> MembersHook["UseTMCGMembersResult"]
    SingleResponse --> MemberHook["UseTMCGMemberResult"]
```

## Core Data Model

### TMCGMemberSocialLink

`TMCGMemberSocialLink` describes one external identity associated with a member:

| Field | Type | Meaning |
| --- | --- | --- |
| `platform` | `string` | Social or professional network name. |
| `url` | `string` | Link to the member's profile or presence. |
| `username` | `string \| undefined` | Optional platform handle or username. |

The type intentionally leaves platform names open-ended. This permits the API to support additional networks without requiring a library release for every new platform.

### TMCGMember

`TMCGMember` is the canonical member record. It contains required identity and audit fields, plus optional profile content:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable member identifier. |
| `full_name` | `string` | Member's display name. |
| `avatar_url` | `string \| null \| undefined` | Optional avatar URL. |
| `company` | `string \| null \| undefined` | Optional company affiliation. |
| `about` | `string \| null \| undefined` | Optional biography or introduction. |
| `job_title` | `string \| null \| undefined` | Optional professional title. |
| `tmcg_roles` | `string[]` | Roles assigned to the member. |
| `social_links` | `TMCGMemberSocialLink[]` | Associated external links. |
| `created_at` | `string` | Creation timestamp as supplied by the API. |
| `updated_at` | `string` | Last-update timestamp as supplied by the API. |

The nullable and optional profile fields distinguish three states that consumers may need to handle: a value is present, the service explicitly returned `null`, or the field is absent from a partial response.

## API Response Contracts

### TMCGMembersResponse

`TMCGMembersResponse` represents a collection request:

- `success` indicates whether the request succeeded.
- `data.members` contains the returned `TMCGMember` records.
- `data.count` contains the collection count.
- `error` optionally carries an error message.

### TMCGMemberResponse

`TMCGMemberResponse` represents a single-member request. It has the same success and optional error fields, while `data` contains one `TMCGMember` rather than a collection wrapper.

The response shape allows callers to preserve transport-level failure information without treating an empty member list as an error.

```mermaid
sequenceDiagram
    participant Consumer as "Application Consumer"
    participant Hook as "TMCG Hook"
    participant API as "TMCG API"
    Consumer->>Hook: Request member data
    Hook->>API: Fetch collection or member
    API-->>Hook: TMCGMembersResponse or TMCGMemberResponse
    Hook-->>Consumer: Data, loading state, or error
    Consumer->>Hook: Invoke refetch()
    Hook->>API: Repeat request
```

## Presentation Contracts

### TMCGMemberCardProps

Configures a member card with:

- `member`, the required `TMCGMember` record.
- `className`, an optional styling hook.
- `compact`, an optional compact-layout flag.

### TMCGMembersGridProps

Configures a collection view with:

- `members`, the records to display.
- `isLoading`, an optional loading indicator state.
- `error`, an optional nullable error message.
- `className`, an optional styling hook.

This contract keeps loading and error presentation close to the grid while leaving data retrieval to another layer.

### TMCGSocialLinksProps

Configures social-link presentation with:

- `socialLinks`, the links to render.
- `className`, an optional styling hook.
- `size`, an optional visual size constrained to `sm`, `md`, or `lg`.

## Hook Result Contracts

### UseTMCGMembersResult

The collection hook result exposes:

- `members`, which defaults conceptually to a collection-shaped result for consumers.
- `isLoading`, a required request-state flag.
- `error`, a nullable error message.
- `refetch`, a no-argument callback for requesting fresh data.

### UseTMCGMemberResult

The single-member hook result exposes the same request-state controls, with `member` typed as `TMCGMember | null` when no record is available.

The hook contracts deliberately separate data state from transport state. Components can render loading and failure states without inferring them from the presence or absence of a member.

## Role Constants and Display Metadata

`TMCG_ROLES` is an immutable role vocabulary with these values:

| Key | Value | Display Name |
| --- | --- | --- |
| `FOUNDER` | `founder` | Founder |
| `ORGANIZER` | `organizer` | Organizer |
| `MEMBER` | `member` | Member |
| `CONTRIBUTOR` | `contributor` | Contributor |
| `SPEAKER` | `speaker` | Speaker |
| `MENTOR` | `mentor` | Mentor |

The derived `TMCGRole` type is the union of the supported constant values. `TMCG_ROLE_DISPLAY_NAMES` maps role strings to human-readable labels. The map is keyed by `string`, so it can also safely accommodate an unknown role received from a future API version; consumers should provide a fallback when a key is not present.

```typescript
import {
  TMCG_ROLE_DISPLAY_NAMES,
  TMCG_ROLES,
  type TMCGMember,
  type TMCGRole,
} from '@flamingo-stack/openframe-frontend-core'

const role: TMCGRole = TMCG_ROLES.MENTOR
const label = TMCG_ROLE_DISPLAY_NAMES[role] ?? 'TMCG member'

const member: TMCGMember = {
  id: 'member-1',
  full_name: 'Example Member',
  tmcg_roles: [role],
  social_links: [],
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
}
```

## Data And State Flow

The expected flow is from an API response into a hook result and then into presentation props. The type layer does not prescribe the implementation of the API client or hook; it only defines the boundaries between those layers.

```mermaid
flowchart LR
    APIResponse["API Response"] --> NormalizedData["TMCGMember Data"]
    NormalizedData --> HookResult["Hook Result"]
    HookResult --> Grid["Members Grid"]
    HookResult --> Card["Member Card"]
    NormalizedData --> SocialLinks["Social Links"]
    SocialLinks --> SocialView["Social Links View"]
    RoleMap["Role Display Map"] --> Card
```

## Dependency And Distribution Context

Types Tmcg is implemented in the upstream OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The repository graph records the dependency at the pinned preview version `0.0.977`:

```text
@flamingo-stack/openframe-frontend-core@0.0.977
```

The upstream source is the authoritative location for the definitions documented here. Changes to field names, nullability, role values, or response envelopes should be coordinated with the consumers that retrieve and render TMCG data.

## Usage Guidance

- Treat `TMCGMember` as the shared boundary model; do not create parallel member shapes in UI components.
- Handle optional and nullable profile fields before rendering text, images, or links.
- Use `TMCG_ROLES` rather than duplicating literal role strings in filters or conditional logic.
- Use `TMCG_ROLE_DISPLAY_NAMES` for labels and provide a fallback for roles introduced by a newer service.
- Keep `success`, `error`, and loading state handling separate from empty-data handling.
- Preserve the timestamp strings at the transport boundary and format them only in presentation code.
- Use the props contracts to keep retrieval concerns out of cards, grids, and social-link views.

## Maintenance Considerations

This module is a compatibility boundary between the upstream TMCG API and application features. When extending it:

1. Add fields in a backward-compatible way when the API can omit them.
2. Update both response and presentation contracts when a new view needs a different shape.
3. Add a role constant and display mapping together so filtering and presentation remain aligned.
4. Review all consumers when renaming snake-case API fields such as `full_name`, `created_at`, or `tmcg_roles`.
5. Preserve the upstream source link and keep this documentation aligned with the exported definitions.
