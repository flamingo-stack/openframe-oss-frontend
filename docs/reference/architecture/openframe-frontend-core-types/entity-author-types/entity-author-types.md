# Entity Author Types

The Entity Author Types module defines the shared TypeScript contracts for author data across OpenFrame content surfaces. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in this repository through the frontend core library.

The module separates three related concerns:

- `EntityAuthor`: a hydrated author shape attached to content and detail records.
- `AuthorSocialLink`: one ordered social profile link.
- `AuthorProfile`: the complete public author-page view model.

## Module Context

Entity Author Types belongs to the frontend core type library rather than to an application-specific feature. Its contracts allow content-producing code and author-facing UI code to exchange author information without duplicating structural definitions.

```mermaid
flowchart LR
    Source["Content or author data source"] --> Hydration["Author hydration or entity join"]
    Hydration --> EntityAuthor["EntityAuthor"]
    EntityAuthor --> Detail["Content detail surfaces"]
    EntityAuthor --> Byline["Article author byline"]
    Directory["Author directory data"] --> Profile["AuthorProfile"]
    Social["Ordered social links"] --> SocialLink["AuthorSocialLink"]
    SocialLink --> Profile
    Profile --> AuthorPage["Public author detail view"]
```

## Package And Source

The definitions are implemented in the shared OpenFrame frontend library:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: [`entity-author.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/entity-author.ts)
- Consuming application: OpenFrame OSS Frontend

The module contains interfaces only. It does not perform hydration, validation, persistence, URL construction, or rendering. Those behaviors belong to the callers and the UI components that consume these contracts.

## Type Relationships

`EntityAuthor` is optimized for author information embedded in content records. `AuthorProfile` is optimized for a public author page and uses camelCase property names. `AuthorSocialLink` is shared by `AuthorProfile` as the element type of its ordered `socialLinks` collection.

```mermaid
classDiagram
    class EntityAuthor {
        +string id
        +string full_name
        +string avatar_url
        +string job_title
        +string about
        +string slug
        +string email
    }

    class AuthorSocialLink {
        +string platform
        +string url
        +string username
    }

    class AuthorProfile {
        +string id
        +string slug
        +string fullName
        +string avatarUrl
        +string about
        +string jobTitle
        +string company
        +string[] knowsAbout
        +AuthorSocialLink[] socialLinks
    }

    AuthorProfile "1" *-- "0..*" AuthorSocialLink : contains
```

## EntityAuthor

`EntityAuthor` is the shared hydrated author shape attached to content detail rows. The source comments identify it as the common contract for metadata-grid author cells, article bylines, and author-page hrefs.

### Fields

| Field | Type | Optionality | Purpose |
|---|---|---:|---|
| `id` | `string` | Optional | Author identifier when the source payload provides one. |
| `full_name` | `string \| null` | Required | Display name. The value may be explicitly null. |
| `avatar_url` | `string \| null` | Required | Avatar URL, or null when no avatar is available. |
| `job_title` | `string \| null` | Optional | Author role or job title. |
| `about` | `string \| null` | Optional | Author bio paragraph. The source documents this as the value used by article-author bylines on detail pages. |
| `slug` | `string` | Optional | Public author-page slug. The source indicates that it is present only when the public-author gate passes. |
| `email` | `string \| null` | Optional | Server or administrative email value. Public data-access layers strip this field. |

### Nullability And Optionality

The distinction between an optional property and a nullable property is significant:

- Optional properties may be absent because a producer does not provide them.
- Nullable properties may be present with `null` to represent unavailable data.
- `full_name` and `avatar_url` are always part of the object shape, but their values may be null.
- `id`, `job_title`, `about`, `slug`, and `email` may be omitted entirely.

### Field Naming

`EntityAuthor` uses snake_case field names such as `full_name`, `avatar_url`, and `job_title`. Consumers should not assume that these fields have already been transformed into the camelCase naming used by `AuthorProfile`.

## AuthorSocialLink

`AuthorSocialLink` represents one curated social link attached to an author profile. The source describes the links as ordered by `display_order` in the host system.

| Field | Type | Optionality | Purpose |
|---|---|---:|---|
| `platform` | `string` | Required | Platform key used by social-link presentation, such as `linkedin` or `x`. |
| `url` | `string` | Required | Destination URL for the social profile. |
| `username` | `string \| null` | Optional | Platform username when available. |

The `platform` field is intentionally a string rather than a closed union. This permits the host system to support platform keys without changing this contract for every addition. Presentation code is responsible for mapping a platform key to an icon or label.

## AuthorProfile

`AuthorProfile` is the public author-page view model rendered by the author detail view. It is a normalized, camelCase representation intended for page-level presentation.

| Field | Type | Optionality | Purpose |
|---|---|---:|---|
| `id` | `string` | Required | Author identifier. |
| `slug` | `string` | Required | Public author-page slug. |
| `fullName` | `string` | Required | Author display name. |
| `avatarUrl` | `string \| null` | Required | Avatar URL, or null when unavailable. |
| `about` | `string \| null` | Required | Author biography, or null when no biography exists. |
| `jobTitle` | `string \| null` | Required | Author role or job title, or null when unavailable. |
| `company` | `string \| null` | Required | Company name, or null when unavailable. |
| `knowsAbout` | `string[]` | Required | Topics associated with the author. An author with no topics is represented by an empty array. |
| `socialLinks` | `AuthorSocialLink[]` | Required | Ordered curated social links. An author with no links is represented by an empty array. |

Unlike `EntityAuthor`, all `AuthorProfile` properties are required at the type level. Nullable scalar values represent missing profile content, while collection fields remain arrays so renderers can iterate without an additional undefined check.

## Data Flow

A typical author flow begins with a source record or directory entry, is normalized into one of the module's contracts, and is then passed to a presentation surface.

```mermaid
flowchart TD
    Input["Source author payload"] --> Choose{{"Content row or public author page?"}}
    Choose -->|"Content row"| Hydrate["Hydrate or join author fields"]
    Hydrate --> Entity["EntityAuthor contract"]
    Entity --> ContentSurface["Byline, metadata cell, or author link"]
    Choose -->|"Public author page"| Normalize["Build page view model"]
    Normalize --> Profile["AuthorProfile contract"]
    Profile --> SocialLinks["Render ordered AuthorSocialLink values"]
    Profile --> DetailView["Render author detail view"]
```

## Interoperability Considerations

### Content Author Versus Public Profile

Use `EntityAuthor` when author information is embedded in another entity, such as a product release or onboarding guide. Use `AuthorProfile` when the complete author page is being rendered. The two interfaces are related conceptually but are not structurally interchangeable:

- `EntityAuthor` uses snake_case names and permits several fields to be absent.
- `AuthorProfile` uses camelCase names and requires a complete page view model.
- `EntityAuthor.full_name` may be null, while `AuthorProfile.fullName` must be a string.
- `EntityAuthor.slug` is optional, while `AuthorProfile.slug` is required.

A conversion layer should explicitly handle missing values and naming changes rather than using a blind cast.

### Public And Administrative Data

The optional `email` field on `EntityAuthor` is specifically documented for server or administrative payloads. Public data-access layers remove it. Callers should avoid exposing or serializing this field in public author-page responses.

### Ordering

`AuthorSocialLink[]` preserves the order supplied by the host system. Renderers should retain that order and should not sort links alphabetically unless a product requirement explicitly calls for a different presentation.

## Component Interaction

The module's interfaces are data contracts, so interaction occurs through object construction and consumption rather than method calls.

```mermaid
sequenceDiagram
    participant Source as Content or directory source
    participant Adapter as Application adapter
    participant Contract as Entity Author Types
    participant View as Author-facing UI
    Source->>Adapter: Provide author payload
    Adapter->>Contract: Shape EntityAuthor or AuthorProfile
    Contract-->>Adapter: Type-checked author data
    Adapter->>View: Pass author model
    View->>View: Render identity, biography, and links
```

## Usage Guidance

When adding a consumer of these types:

1. Choose `EntityAuthor` for author data embedded in another record.
2. Choose `AuthorProfile` for a public author detail view.
3. Preserve the documented snake_case or camelCase naming convention for the selected interface.
4. Treat nullable values as valid states and provide a suitable UI fallback.
5. Treat optional properties as potentially absent, not merely null.
6. Preserve `socialLinks` ordering.
7. Keep administrative `email` data out of public payloads.
8. Convert between the two models explicitly when moving from content metadata to a public author page.

## Process Summary

```mermaid
flowchart LR
    Start["Receive author data"] --> Classify["Classify target surface"]
    Classify --> Embedded["Embedded content surface"]
    Classify --> Public["Public author page"]
    Embedded --> ValidateEmbedded["Handle optional and nullable EntityAuthor fields"]
    Public --> ValidatePublic["Handle required AuthorProfile fields"]
    ValidateEmbedded --> RenderEmbedded["Render content author presentation"]
    ValidatePublic --> RenderPublic["Render profile and ordered social links"]
    RenderEmbedded --> Finish["Complete"]
    RenderPublic --> Finish
```

## Maintenance Notes

Changes to these interfaces can affect every consumer of the shared frontend core artifact. In particular:

- Renaming `EntityAuthor` fields can break content bylines and metadata cells.
- Changing nullable fields to required non-null fields can make existing API adapters invalid.
- Removing optional fields can affect author links, biographies, and administrative tooling.
- Replacing `string` platform keys with a narrower union can reject newly supported social platforms.
- Changing `AuthorProfile.socialLinks` ordering semantics can alter the public author-page presentation.

The authoritative implementation is the linked `entity-author.ts` source file in the OpenFrame OSS Library.
