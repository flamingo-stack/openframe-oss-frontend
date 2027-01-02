# Article Author Byline

The Article Author Byline module is a reusable client-side React component for displaying authorship metadata on article-shaped detail pages. It presents an avatar, author name, optional author link, publication date, job title, and biography in a responsive card. The component also provides a loading skeleton and remains safe to render in hosts that do not mount the optional chat runtime.

The module is implemented in the OpenFrame OSS Library and consumed by this application through the `@flamingo-stack/openframe-frontend-core` package. Its source is maintained in the library at [article-author-byline.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/article-author-byline.tsx).

## Purpose and Scope

Article Author Byline centralizes a consistent authorship presentation for content pages such as blog posts, product releases, onboarding guides, and investor updates. It owns the visual composition and rendering decisions for the byline, while the consuming host owns platform-specific copy and navigation targets.

The component deliberately does not import application configuration. A host that wants branded fallback biography text supplies it through `fallbackBio`. This keeps the shared library portable across consuming applications.

## Architecture Overview

The component is a presentation boundary between article data supplied by a host and shared frontend infrastructure supplied by the library. It does not fetch author data, mutate state, or perform navigation itself. Instead, it normalizes display values and delegates image, link, loading, formatting, and styling concerns to shared primitives.

```mermaid
flowchart LR
    HostPage["Article detail page"] --> Byline["Article Author Byline"]
    HostPage --> Props["ArticleAuthorBylineProps"]
    Props --> AuthorData["Author and article metadata"]
    Byline --> ImageShim["Image embed shim"]
    Byline --> LinkShim["Link embed shim"]
    Byline --> ImageProxy["Proxied image URL hook"]
    Byline --> Formatters["Bio and date formatters"]
    Byline --> LoadingScope["Loading scope"]
    Byline --> DesignSystem["Shared styles and skeletons"]
```

### Runtime Boundaries

- **Host page:** Supplies author content, an optional author destination, fallback copy, and presentation options.
- **Article Author Byline:** Applies render-order, visibility, formatting, and responsive layout rules.
- **Embed shims:** Allow links and images to render through plain HTML-compatible primitives in non-Next hosts, or through registered framework primitives when available.
- **Chat runtime integration:** Supplies optional image-proxy configuration through `useProxiedImageUrl`. The component has a raw-URL fallback when no runtime is mounted.
- **Shared design system:** Supplies avatar dimensions, class composition, loading skeletons, icons, and design tokens.

## Component Contract

The public API consists of `ArticleAuthorByline` and `ArticleAuthorBylineProps`. The props interface is the integration contract for consuming pages.

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `author` | `string \| null` | None | Required display name. An empty or null value hides the card, except during loading. |
| `avatar` | `string \| null` | None | Avatar URL. When absent, a circular user placeholder is rendered. |
| `bio` | `string \| null` | None | Primary biography text. It is normalized before rendering. |
| `jobTitle` | `string \| null` | None | Text rendered beneath the author name. |
| `publishedAt` | `string \| Date \| null` | None | Publication date rendered beside the author name. |
| `href` | `string \| null` | None | Optional destination applied to the author name. |
| `fallbackBio` | `string \| null` | None | Plain host-provided copy used only when the primary biography is empty. |
| `size` | `'md' \| 'lg'` | `'md'` | Avatar density. `md` is 56 pixels and `lg` is 64 pixels. |
| `proxyImageUrl` | `(url: string) => string` | None | Host-provided avatar URL mapper. It takes precedence over ambient runtime proxy resolution. |
| `className` | `string` | None | Additional classes applied to the outer card. |

The `author` prop is the primary visibility control. It is intentionally nullable because article data can arrive after the initial render.

## Render States

Article Author Byline has three top-level states:

1. **Loading without an author:** Renders the internal `ArticleAuthorBylineSkeleton` with the requested size.
2. **No author outside loading:** Returns `null`, so no empty card occupies page space.
3. **Author available:** Renders the complete byline card, including only the metadata that has usable values.

The component calls its hooks before these early returns. This preserves stable hook ordering across transitions from loading data to loaded data.

```mermaid
flowchart TD
    Render["Render Article Author Byline"] --> ResolveImage["Resolve avatar URL"]
    ResolveImage --> ReadLoading["Read loading scope"]
    ReadLoading --> HasLoadingAuthor{{"Loading and author absent?"}}
    HasLoadingAuthor -->|"Yes"| Skeleton["Render Article Author Byline Skeleton"]
    HasLoadingAuthor -->|"No"| HasAuthor{{"Author present?"}}
    HasAuthor -->|"No"| Empty["Return null"]
    HasAuthor -->|"Yes"| Format["Format bio and publication date"]
    Format --> Card["Render byline card"]
```

### Loading Skeleton

The skeleton mirrors the loaded card's structure and density:

- A circular avatar placeholder uses the same shared avatar size as the loaded card.
- A name bar occupies the heading position.
- A job-title bar occupies the secondary metadata position.
- Three biography lines occupy the biography position.
- The skeleton is marked as hidden from assistive technology because it is a visual loading representation.

The skeleton receives both `size` and `className`, keeping its outer dimensions and host customization aligned with the loaded state.

## Render Order and Layout

When an author is available, the card renders content in this order:

1. **Avatar:** A proxied or original image when `avatar` exists, otherwise a circular user icon placeholder.
2. **Name row:** The author name, optionally wrapped in the embed-shim link, followed by the formatted publication date when supplied.
3. **Job title:** Rendered immediately beneath the name row when present.
4. **Biography:** The normalized primary bio, or the host-supplied fallback biography when the primary bio has no displayable content.

The outer frame uses a rounded card, border, card background, padding, and a responsive flex layout. The default layout stacks the avatar above the text on narrower widths and changes to a horizontal arrangement at the content breakpoint.

```mermaid
flowchart TD
    Frame["Byline card frame"] --> AvatarArea["Avatar area"]
    Frame --> Body["Text body"]
    AvatarArea --> AvatarImage{{"Avatar URL present?"}}
    AvatarImage -->|"Yes"| Image["Image with proxy fallback"]
    AvatarImage -->|"No"| Placeholder["User icon placeholder"]
    Body --> NameRow["Author name and date"]
    NameRow --> AuthorLink{{"Author href present?"}}
    AuthorLink -->|"Yes"| LinkedName["Linked author name"]
    AuthorLink -->|"No"| PlainName["Plain author name"]
    Body --> Job["Optional job title"]
    Body --> BioChoice{{"Formatted bio present?"}}
    BioChoice -->|"Yes"| Bio["Primary biography"]
    BioChoice -->|"No"| FallbackChoice{{"Fallback bio present?"}}
    FallbackChoice -->|"Yes"| Fallback["Italic fallback biography"]
    FallbackChoice -->|"No"| NoBio["No biography"]
```

## Data and Formatting Flow

The component performs display-level transformations only:

- `useProxiedImageUrl` receives the nullable avatar URL and the optional host mapper.
- The resolved image URL is preferred when it is truthy; the original avatar URL remains the final fallback.
- `formatBioText` normalizes the primary biography before the component checks whether it should render.
- `formatDateWithTimezone` formats publication dates using the long date style with a UTC-pinned content-date policy.
- `fallbackBio` is not passed through the bio formatter. It is rendered as host-provided plain copy when `bio` produces no displayable text.

```mermaid
sequenceDiagram
    participant Page as Article detail page
    participant Byline as Article Author Byline
    participant Proxy as Image URL resolver
    participant Format as Shared formatters
    participant UI as Rendered card
    Page->>Byline: Provide author metadata and options
    Byline->>Proxy: Resolve optional avatar URL
    Proxy-->>Byline: Proxied URL or no resolved URL
    Byline->>Format: Normalize bio and format date
    Format-->>Byline: Display-ready values
    Byline->>UI: Render avatar, name, metadata, and biography
```

## Avatar Resolution and Embedding

Avatar handling supports both framework-hosted and embedded usage:

1. The component always invokes `useProxiedImageUrl` with the avatar and optional `proxyImageUrl` mapper.
2. A host-injected `proxyImageUrl` wins over ambient runtime resolution.
3. If the runtime resolves a URL, that URL is supplied to the image primitive.
4. If no proxy URL is available, the original avatar URL is used.
5. If no avatar is supplied, the component renders a placeholder rather than attempting a request.

The `Image` import comes from the library's embed shim. This means the component does not require a Next.js host to register a Next image implementation before it can render. The rendered image uses intrinsic dimensions derived from the shared avatar scale, while layout sizing remains class-driven.

## Date and Biography Behavior

### Publication Date

`publishedAt` accepts either an ISO-like string or a `Date` object. A truthy value is formatted with the long date style and displayed beside a calendar icon. A missing or null value omits the date span entirely.

The formatter pins content dates to UTC so the displayed day remains consistent between server and client rendering and across viewer time zones.

### Biography Precedence

Biography rendering follows a strict precedence order:

1. Render formatted `bio` when it contains displayable content.
2. Otherwise render `fallbackBio` in italic styling when it is supplied.
3. Otherwise render no biography element.

This allows consuming applications to provide branded copy without overriding an author-specific biography.

## Sizing and Styling

The `size` prop controls the shared avatar scale and placeholder icon size:

| Size | Avatar dimension | Placeholder icon |
| --- | ---: | ---: |
| `md` | 56 pixels | 28 pixels |
| `lg` | 64 pixels | 32 pixels |

Both loaded and skeleton states use the same avatar size mapping. The card uses shared design tokens for borders, card background, primary text, secondary text, and accent hover behavior. The `className` prop is merged onto the outer frame, allowing a host to add layout or spacing without replacing the component's baseline classes.

## Dependency Relationships

The direct implementation dependencies are shared library primitives rather than application services.

```mermaid
flowchart LR
    Byline["Article Author Byline"] --> Icons["lucide-react icons"]
    Byline --> Shims["Embed shims"]
    Byline --> Sizes["Shared avatar sizes"]
    Byline --> ClassNames["Class composition utility"]
    Byline --> Formatters["Bio and date formatting"]
    Byline --> ProxyHook["Proxied image hook"]
    Byline --> Skeletons["Unified loading skeletons"]
    Byline --> Scope["Loading scope hook"]
    Byline --> Tokens["ODS design tokens"]
```

These dependencies are internal implementation boundaries of the upstream `@flamingo-stack/openframe-frontend-core` artifact. Article Author Byline does not directly depend on a data API, NATS subject, router, or application configuration provider.

## Integration Guidance

A consuming page should:

- Pass the author display name when it is available.
- Pass `null` while author data is unavailable if the page wants the loading scope to show the skeleton.
- Supply `fallbackBio` explicitly when the application requires platform-specific wording.
- Supply `href` only when the author name should navigate to a verified author destination.
- Pass `proxyImageUrl` when the host has an image proxy that is not represented by the ambient chat runtime.
- Use `size="lg"` only when the surrounding content hierarchy calls for the larger avatar treatment.

A consuming page should not expect the component to fetch author records, infer application configuration, or create a destination URL. Those responsibilities remain with the host page.

## Accessibility and Resilience

- The avatar uses the author name as its alternative text.
- The placeholder icon is decorative in context because it is presented as an avatar substitute inside the author card.
- The loading skeleton is hidden from assistive technology.
- Missing author data produces no empty card outside a loading scope.
- Missing avatar data produces a stable visual placeholder rather than a broken image request.
- Missing bio, job title, date, and author link are handled by omitting only the corresponding optional content.
- The embed-shim and raw-URL fallback behavior prevent the component from requiring a particular host runtime in order to render.

## Operational Considerations

Article Author Byline is a synchronous presentation component. It has no internal network request or persistence behavior. Runtime effects are limited to resolving an avatar URL through the optional proxy mechanism and reading the current loading scope.

Changes to shared avatar sizes, formatting utilities, loading scope behavior, or embed shims can affect both this component and its skeleton. When modifying those shared boundaries, verify the loaded and loading states at both `md` and `lg` sizes, with and without an avatar, biography, publication date, and author link.

## Source Reference

The authoritative implementation is the `ArticleAuthorByline` component and its `ArticleAuthorBylineProps` interface in the OpenFrame OSS Library:

- [Article Author Byline source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/article-author-byline.tsx)
