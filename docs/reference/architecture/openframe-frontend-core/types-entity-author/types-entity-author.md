# Types Entity Author

The Types Entity Author module defines the shared author data contracts used by OpenFrame content surfaces. It provides a normalized hydrated author shape for content rows and detail pages, a social-link representation for author profiles, and the public author-page view model rendered by the shared author-detail component.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its source file is [entity-author.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/entity-author.ts).

## Purpose and Scope

Types Entity Author is a type-only boundary between author data supplied by the hub or entity-specific joins and author-aware presentation components. It standardizes the information required for:

- Metadata-grid author cells.
- Article and content bylines.
- Public author-page links.
- Author detail pages.
- Ordered social-link displays.

The module does not fetch, hydrate, validate, or persist author data. Those responsibilities remain with the producing data-access layer and the consuming UI components.

## Architecture Overview

The module contains three interfaces with two related representations:

```mermaid
flowchart TD
    SourceData["Hub hydration and entity author joins"] --> EntityAuthor["EntityAuthor"]
    EntityAuthor --> Metadata["Metadata-grid author cells"]
    EntityAuthor --> Byline["Article author bylines"]
    EntityAuthor --> AuthorHref["Public author-page href"]
    DirectoryData["Author directory data"] --> AuthorProfile["AuthorProfile"]
    SocialData["Profile social-link junction"] --> AuthorSocialLink["AuthorSocialLink"]
    AuthorSocialLink --> AuthorProfile
    AuthorProfile --> AuthorView["AuthorDetailView"]
```

`EntityAuthor` is the shared hydrated shape attached to content and detail rows. `AuthorProfile` is the page-oriented shape used to render a complete public author view. `AuthorSocialLink` is nested inside `AuthorProfile` and preserves the ordering supplied by the hub.

## Core Interfaces

### EntityAuthor

`EntityAuthor` represents an author attached to a content record or detail-row payload. It is intentionally tolerant of partial data because different payload contexts expose different fields.

| Field | Type | Availability and Role |
| --- | --- | --- |
| `id` | `string \| undefined` | Optional author identifier. |
| `full_name` | `string \| null` | Shared display name; nullable when a profile has no name. |
| `avatar_url` | `string \| null` | Optional avatar source represented as a nullable value. |
| `job_title` | `string \| null \| undefined` | Optional professional title. |
| `about` | `string \| null \| undefined` | Optional profile biography used by the article-author byline. |
| `slug` | `string \| undefined` | Optional public author-page slug. It is available only when the public-author gate passes for real profiles. |
| `email` | `string \| null \| undefined` | Optional server or administrative value. Public DAL payloads strip this field. |

The required `full_name` and `avatar_url` properties make the common author identity shape explicit, while their nullable values allow incomplete profile records to be represented without fabricating content. The remaining optional properties communicate payload-specific availability.

### AuthorSocialLink

`AuthorSocialLink` models one curated social link associated with an author profile.

| Field | Type | Description |
| --- | --- | --- |
| `platform` | `string` | Platform key passed to `SocialIconRow`, such as `linkedin` or `x`. |
| `url` | `string` | Destination URL for the social profile. |
| `username` | `string \| null \| undefined` | Optional account name for display or supporting metadata. |

The hub stores these links through the `profile_social_links` relationship and orders them by `display_order`. Consumers should retain the supplied array order rather than sorting it independently.

### AuthorProfile

`AuthorProfile` is the public author-page view model rendered by `AuthorDetailView`. Unlike `EntityAuthor`, it uses camelCase presentation fields and requires the identity and routing fields needed to render a public profile page.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Author identifier. |
| `slug` | `string` | Public author-page route segment. |
| `fullName` | `string` | Display name. |
| `avatarUrl` | `string \| null` | Optional avatar URL. |
| `about` | `string \| null` | Biography text. |
| `jobTitle` | `string \| null` | Professional title. |
| `company` | `string \| null` | Company or organization name. |
| `knowsAbout` | `string[]` | Topics or subject areas associated with the author. |
| `socialLinks` | `AuthorSocialLink[]` | Ordered curated social links. |

The source comments identify the server-side `PublicAuthor` object as a related producer-side model that may include additional fields such as `updatedAt`. `AuthorProfile` intentionally describes the client-facing rendering contract rather than every server-side field.

## Data Flow

The following flow shows how the two author representations are used at runtime. The arrows describe data movement and presentation responsibility, not a fetch operation performed by this module.

```mermaid
sequenceDiagram
    participant Hub as Hub data layer
    participant Row as Content or detail row
    participant Page as Author page model
    participant View as AuthorDetailView
    participant Social as SocialIconRow
    Hub->>Row: Hydrate author fields
    Row-->>Page: Provide author identity and profile data
    Page->>View: Render AuthorProfile
    View->>Social: Render ordered socialLinks
    View-->>Page: Display biography, title, company, and topics
```

For content rows, the hydration path supplies `EntityAuthor` directly to metadata and byline surfaces. For the public author page, an embedder or application constructs `AuthorProfile` from its available directory data and passes it to the author detail view.

## Representation Boundaries

### Hydrated Content Representation

`EntityAuthor` uses snake_case names because it mirrors the hub and content-row payload shape. It is suitable when the same author object is attached to multiple entity types, including product releases and onboarding guides.

Important boundary rules are:

1. Do not assume `slug` exists. It is conditional on the public-author eligibility gate.
2. Do not expose `email` from public payloads. The field is reserved for server or administrative payloads.
3. Treat `full_name`, `avatar_url`, and `about` as nullable where their declarations permit null.
4. Use `about` as the biography source for author-aware article bylines.

### Public Author-Page Representation

`AuthorProfile` uses camelCase names and a complete page-oriented contract. It requires `id`, `slug`, and `fullName`, and it always provides an array for `knowsAbout` and `socialLinks`. This makes the view model predictable for `AuthorDetailView` while still allowing nullable biography, title, company, and avatar values.

The two interfaces are related but are not structurally interchangeable without mapping. In particular, the name, avatar, title, and biography properties use different naming conventions between `EntityAuthor` and `AuthorProfile`.

## Component Interaction

```mermaid
flowchart LR
    EntityAuthor["EntityAuthor"] --> Byline["Article author byline"]
    EntityAuthor --> Grid["Metadata-grid author cell"]
    EntityAuthor --> Link["Author-page link"]
    AuthorProfile["AuthorProfile"] --> Detail["AuthorDetailView"]
    AuthorProfile --> Links["AuthorSocialLink array"]
    Links --> SocialIcons["SocialIconRow"]
```

The interfaces are consumed as contracts:

- Content presenters read the hydrated identity and optional biography from `EntityAuthor`.
- Routing or link-building presenters use `slug` when it is present and eligible for public use.
- The public author detail surface reads the complete `AuthorProfile` model.
- Social presentation uses each `AuthorSocialLink.platform` as the icon-platform key and preserves link ordering.

## Design Considerations

### Nullability and Optionality

The module distinguishes between missing fields and explicitly empty values:

- Optional properties may be absent because a payload context does not provide them.
- Nullable properties may be present with `null` when the profile has no value.
- Required properties on `AuthorProfile` are guaranteed by the view-model contract, even when their nested values are nullable.

Consumers should render graceful empty states rather than deriving substitute names, URLs, or biographies from unrelated fields.

### Public and Private Data

`email` is deliberately marked as available only on server or administrative payloads. Public data-access layers strip it. Code that serializes or forwards `EntityAuthor` should preserve this privacy boundary and should not add email to public author-page models.

### Ordering Guarantees

`AuthorSocialLink[]` is documented as ordered by `display_order`. Ordering is part of the presentation behavior: changing it can change the visible priority of an author's social profiles.

### Naming Conventions

The mixed naming styles are intentional:

- `EntityAuthor` mirrors hydrated content payloads and therefore uses fields such as `full_name` and `avatar_url`.
- `AuthorProfile` is a client-facing view model and uses fields such as `fullName` and `avatarUrl`.
- `AuthorSocialLink` is shared by the profile view model and remains a stable nested contract.

## Usage Guidance

When adding a new author-aware surface:

1. Accept `EntityAuthor` when the surface is attached to an existing content or detail row.
2. Use `about` for the author biography when rendering an article byline.
3. Generate a public author link only when `slug` is present.
4. Map payload naming explicitly when constructing `AuthorProfile`; do not rely on an implicit structural assignment.
5. Pass `socialLinks` through in its existing order.
6. Keep administrative fields such as `email` out of public view models and client-facing links.

When extending the contract, consider whether the new property belongs to hydrated row data, the public author page, or both. Preserve the distinction between server payloads and public presentation models.

## Relationship to the OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the `@flamingo-stack/openframe-frontend-core` library, where Types Entity Author is defined. The frontend application assembles and presents these contracts; the shared library owns their reusable type definitions and associated author presentation components. The module does not publish a separate API endpoint or standalone runtime service.

## Summary

Types Entity Author is the shared type boundary for author identity and author-page presentation. `EntityAuthor` supports hydrated content rows and bylines, `AuthorSocialLink` captures ordered curated social destinations, and `AuthorProfile` supplies the complete public author-page model. Together they keep author data consistent across content metadata, article bylines, author links, and author detail views while preserving payload-specific privacy and availability rules.
