# Shared Article Author Byline

The Shared Article Author Byline module provides a reusable author card for article-shaped detail pages. It presents an author's avatar, name, optional author link, job title, published date, and biography in a responsive card. The component is implemented in the OpenFrame frontend core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` package.

The module is intentionally embed-ready. It uses the library's Next-compatible image and link shims, accepts host-provided fallback copy, and can resolve avatar URLs through either an optional runtime proxy or a host-injected mapper.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in the application repository:

- Source file: [`article-author-byline.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/article-author-byline.tsx)
- Exported component: `ArticleAuthorByline`
- Exported props contract: `ArticleAuthorBylineProps`
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Version used by this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The source file is the authoritative reference for implementation details and should be consulted when changing rendering, sizing, or embed behavior.

## Responsibilities

The Shared Article Author Byline module has five primary responsibilities:

1. Render a consistent author card across article-like pages.
2. Hide the card when no author is available in a loaded page.
3. Render a size-matched skeleton while the author is being read inside a loading scope.
4. Format biography text and published dates consistently with the shared library.
5. Resolve avatar URLs without requiring every host to mount the same runtime providers.

The component does not fetch author data, derive platform-specific copy, or own navigation. Callers provide those values through props.

## Architecture Overview

The module is a presentation component with a small number of shared-library integration points. The caller owns content and navigation intent, while the byline owns layout, formatting, loading behavior, and avatar presentation.

```mermaid
flowchart LR
    Caller["Article Detail Page"] --> Byline["ArticleAuthorByline"]
    Props["ArticleAuthorBylineProps"] --> Byline
    Byline --> Format["Shared Format Utilities"]
    Byline --> ImageShim["Image Shim"]
    Byline --> LinkShim["Link Shim"]
    Byline --> Loading["Loading Scope"]
    Byline --> Proxy["Optional Avatar Proxy"]
    Byline --> UI["Responsive Author Card"]
```

### Library Boundaries

The component belongs to the shared portion of the frontend core library. It is not coupled to a specific article feature. The same contract can support blog posts, product releases, onboarding guides, investor updates, or another page with article-shaped metadata.

The implementation keeps platform awareness outside the library:

- `fallbackBio` is plain caller-supplied text.
- The component does not import application configuration.
- The optional `ChatRuntime` is used only for ambient avatar proxy configuration.
- Hosts can bypass the runtime with `proxyImageUrl`.

## Component Structure

The rendered card has two primary regions: an avatar region and a content region. The content region contains the name row, optional job title, and optional biography.

```mermaid
flowchart TD
    Card["Byline Card"] --> AvatarRegion["Avatar Region"]
    Card --> BodyRegion["Content Region"]
    AvatarRegion --> AvatarImage["Avatar Image"]
    AvatarRegion --> AvatarPlaceholder["User Placeholder"]
    BodyRegion --> NameRow["Author Name and Date"]
    BodyRegion --> JobTitle["Job Title"]
    BodyRegion --> Bio["Biography or Fallback Biography"]
    NameRow --> AuthorLink["Optional Author Link"]
    NameRow --> PublishedDate["UTC-Pinned Published Date"]
```

### Layout And Density

The card uses a shared frame class with a rounded border, card background, padding, and a responsive flex layout. On smaller content widths, the avatar and content stack vertically. At the `content-md` breakpoint, they are arranged in a row.

Two density variants are supported:

| Variant | Avatar scale | Avatar pixels | Default use |
| --- | --- | ---: | --- |
| `md` | `byline` | 56 px | Standard article detail pages |
| `lg` | `xl` | 64 px | More prominent detail-page presentations |

The avatar's CSS sizing comes from the shared avatar scale. The pixel dimension is supplied separately to the image shim as its intrinsic `width` and `height`.

## Rendering Flow

The component calls its hooks before conditional returns so hook execution remains stable across renders. It first resolves the avatar URL and reads the loading scope, then selects one of three rendering outcomes.

```mermaid
flowchart TD
    Start["Render ArticleAuthorByline"] --> ResolveAvatar["Resolve Avatar URL"]
    ResolveAvatar --> ReadLoading["Read Loading Scope"]
    ReadLoading --> HasLoadingAuthor{{"Loading and Author Missing?"}}
    HasLoadingAuthor -->|"Yes"| Skeleton["Render Matching Skeleton"]
    HasLoadingAuthor -->|"No"| HasAuthor{{"Author Present?"}}
    HasAuthor -->|"No"| Empty["Return Null"]
    HasAuthor -->|"Yes"| FormatValues["Format Bio and Published Date"]
    FormatValues --> RenderCard["Render Author Card"]
```

### Empty And Loading States

The state behavior is deliberately distinct:

- **Loading scope with no author:** renders `ArticleAuthorBylineSkeleton`, preserving the selected density and card frame.
- **Loaded state with no author:** returns `null`, so no empty card occupies page space.
- **Author present, even in a loading scope:** renders the actual byline. The supplied author is treated as page-owned content rather than loading content.

The skeleton is marked `aria-hidden` because it is visual loading decoration. It matches the card's avatar, name, job-title, and three-line biography geometry to reduce layout movement when content arrives.

## Data And Formatting Flow

The byline does not transform raw article data into props. A page or wrapper maps its article model to the component contract. Once props are received, the component applies shared formatting rules.

```mermaid
sequenceDiagram
    participant Page as Article Detail Page
    participant Byline as ArticleAuthorByline
    participant Proxy as Avatar URL Resolver
    participant Format as Shared Format Utilities
    participant View as Author Card
    Page->>Byline: Pass author metadata and display options
    Byline->>Proxy: Resolve optional avatar URL
    Proxy-->>Byline: Proxied URL or no override
    Byline->>Format: Format biography text
    Byline->>Format: Format published date in UTC
    Format-->>Byline: Display-ready values
    Byline->>View: Render avatar, name, metadata, and bio
```

### Biography Selection

Biography rendering follows a strict precedence order:

1. `bio` is normalized with `formatBioText`.
2. If normalized biography text exists, it is rendered as the regular biography.
3. Otherwise, a non-empty `fallbackBio` is rendered in italic styling.
4. If neither value is available, no biography paragraph is rendered.

This allows host applications to provide branded or platform-aware fallback copy without making the shared library aware of application configuration.

### Published Date Selection

When `publishedAt` is present, the component formats it with the shared `formatDateWithTimezone` utility using a `null` timezone argument and the `long` display style. The implementation treats published dates as content dates and pins them to UTC so server and client rendering agree on the displayed day.

The date appears beside the author name with a calendar icon. If no date is provided, the date element is omitted.

## Avatar Resolution And Fallbacks

Avatar rendering has two paths:

- With an avatar URL, the component renders the URL returned by `useProxiedImageUrl`, falling back to the original URL when no proxy result is available.
- Without an avatar URL, the component renders a circular placeholder with the shared `User` icon.

The host-injected `proxyImageUrl` function takes precedence over ambient runtime proxy resolution. This supports applications with bespoke CDN rewriting or image proxy behavior outside the optional `ChatRuntime` configuration.

```mermaid
flowchart TD
    AvatarInput["Avatar Prop"] --> HasAvatar{{"Avatar URL Present?"}}
    HasAvatar -->|"No"| Placeholder["Circular User Placeholder"]
    HasAvatar -->|"Yes"| HostMapper{{"Host Mapper Provided?"}}
    HostMapper -->|"Yes"| Mapped["Use proxyImageUrl Result"]
    HostMapper -->|"No"| RuntimeProxy["Try Ambient Runtime Proxy"]
    RuntimeProxy --> RuntimeResult{{"Proxy URL Available?"}}
    RuntimeResult -->|"Yes"| Proxied["Use Proxied URL"]
    RuntimeResult -->|"No"| Original["Use Original URL"]
    Mapped --> Image["Render Image Shim"]
    Proxied --> Image
    Original --> Image
```

Because the runtime is optional, the component can render outside a provider without throwing. This is important for embedded hosts and for applications that do not use the chat runtime.

## Props Reference

### Required Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `author` | `string \| null` | Required display name. An empty or null value hides the loaded card. |

### Optional Content Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `avatar` | `string \| null` | Avatar URL. A placeholder is rendered when absent. |
| `bio` | `string \| null` | Primary biography text, normalized before rendering. |
| `jobTitle` | `string \| null` | Text displayed directly below the name row. |
| `publishedAt` | `string \| Date \| null` | Published date displayed beside the name. |
| `href` | `string \| null` | Link target for the author name. |
| `fallbackBio` | `string \| null` | Fallback biography shown only when `bio` has no renderable content. |

### Presentation And Integration Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `size` | `'md' \| 'lg'` | Selects avatar density. Defaults to `md`. |
| `proxyImageUrl` | `(url: string) => string` | Host-provided avatar URL mapper. Overrides ambient runtime resolution. |
| `className` | `string` | Additional classes applied to the outer card frame. |

## Component Interaction Contracts

The module relies on several shared library contracts rather than local implementations.

| Dependency | Role in the module |
| --- | --- |
| `embed-shims/next-image` | Provides an image primitive that works in Next hosts and non-Next embedded hosts. |
| `embed-shims/next-link` | Provides link rendering that can degrade to a plain anchor outside Next. |
| `styles/component-sizes` | Supplies avatar class tokens and intrinsic pixel dimensions. |
| `utils/cn` | Combines the base frame classes with caller-provided classes. |
| `utils/format` | Normalizes biography text and formats published dates. |
| `useProxiedImageUrl` | Resolves optional avatar proxy behavior. |
| `ui/loading-scope` | Indicates whether the component should render its read-state skeleton. |
| `loading/unified-skeleton` | Provides the avatar and text skeleton primitives. |
| `lucide-react` | Supplies the calendar and user icons. |

These dependencies are implementation details of the published library. Consumers should normally use the public component and props contract rather than importing the internal helpers directly.

## Usage Pattern

A consuming page supplies article-owned values and can optionally inject platform-specific fallback copy or avatar URL behavior.

```tsx
import { ArticleAuthorByline } from '@flamingo-stack/openframe-frontend-core';

<ArticleAuthorByline
  author={article.author?.name ?? null}
  avatar={article.author?.avatarUrl}
  bio={article.author?.bio}
  jobTitle={article.author?.jobTitle}
  publishedAt={article.publishedAt}
  href={article.author?.href}
  fallbackBio={defaultAuthorFallbackBio}
  size="md"
/>
```

The exact article model and fallback-copy source belong to the consuming application. The shared component should receive already-selected display values and should not be made responsible for application configuration lookup.

## Accessibility And Semantics

The component uses semantic and assistive behavior appropriate for an author card:

- The author name is rendered as an `h3` heading.
- When `href` is provided, only the author name becomes the link target.
- The image uses the author name as its alternative text.
- The placeholder is decorative in intent and contains the user icon rather than an additional author label.
- The loading skeleton is hidden from assistive technology with `aria-hidden`.
- Date and job-title metadata remain regular text, so their content is available to assistive technology.

Callers should provide a meaningful author name and a navigable `href` only when the destination is valid for the host application.

## Responsive Behavior

The outer frame uses a column layout by default and switches to a row layout at the shared `content-md` breakpoint. The body uses `min-w-0` and `flex-1` so long names and biographies can wrap without forcing the card beyond its container.

The name row uses wrapping flex layout. Consequently, the date can move beneath or beside the author name depending on available width, while the job title and biography remain below the name row.

## Testing And Maintenance Guidance

When changing this module, verify the following scenarios:

1. A non-empty author renders the card.
2. A null or empty author returns no card outside a loading scope.
3. A missing author inside a loading scope renders a skeleton with the selected size.
4. An author supplied inside a loading scope renders actual content rather than a skeleton.
5. Both `md` and `lg` variants use the matching avatar class and intrinsic dimensions.
6. A missing avatar renders the user placeholder.
7. A supplied avatar uses the host mapper when `proxyImageUrl` is present.
8. A supplied avatar remains renderable when no runtime provider is mounted.
9. A renderable `bio` takes precedence over `fallbackBio`.
10. A fallback biography is italic and appears only when the primary biography is empty.
11. Published dates remain consistent between server and client renders.
12. Author links, long names, long biographies, and narrow containers wrap correctly.

Changes to shared avatar tokens, formatting utilities, loading scope behavior, or embed shims can affect this module even when its source file is unchanged. Review those contracts together with the component source before modifying visual or loading behavior.

## Summary

The Shared Article Author Byline module is a small, reusable presentation boundary for author metadata. Its main design goals are consistent article-page presentation, stable loading geometry, deterministic date formatting, and safe use across full applications and embedded hosts. Content ownership remains with callers, while the shared library supplies the card structure and cross-host rendering behavior.
