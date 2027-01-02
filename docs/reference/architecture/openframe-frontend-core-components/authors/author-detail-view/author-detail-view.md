# Author Detail View

The Author Detail View is the reusable profile shell for an author's page in the OpenFrame frontend core library. It presents breadcrumb context, the author's name, a combined role and biography line, a proxied avatar, social links, and a content slot for published material.

The component is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application through the shared authors component set. Its host supplies an `AuthorProfile`; the view does not fetch author data itself. This keeps the same presentation available to both the hub author route and embedded author pages.

**Source:** [author-detail-view.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/authors/author-detail-view.tsx)

## Responsibilities

The Author Detail View has five primary responsibilities:

- Render page identity through `PageTitleHeader`.
- Format the author's role, company, and biography into one descriptive line.
- Resolve the avatar URL through a host-provided or ambient image proxy.
- Render social links as accessible, bordered icon buttons.
- Provide a `children` slot for the author's published content or another host-defined section.

It deliberately does not own data loading, routing, author lookup, social-link persistence, or the content displayed below the profile.

## Component Architecture

The view is a client component. It composes shared layout, loading, navigation, social, avatar, formatting, and image-proxy primitives rather than implementing those concerns locally.

```mermaid
flowchart TD
    Host["Host Page"] -->|"AuthorProfile and options"| View["Author Detail View"]
    View --> Header["Page Title Header"]
    View --> ImageProxy["Proxied Image URL Hook"]
    ImageProxy --> Avatar["Square Avatar"]
    View --> Socials["Social Icon Row"]
    View --> Content["Children Content Slot"]
    View --> Loading["Loading Scope and Skeletons"]
    Header --> Breadcrumbs["Page Breadcrumb Parents"]
```

### Component Composition

| Composed part | Role in the view |
| --- | --- |
| `PageTitleHeader` | Displays breadcrumbs, the current author name, the page title, and the formatted descriptive line. |
| `useProxiedImageUrl` | Resolves the avatar through the host mapper, ambient runtime, or the original URL. |
| `SquareAvatar` | Displays the round portrait, initials fallback, accessible alternative text, and loading-compatible empty state. |
| `SocialIconRow` | Displays the author's social links with bordered icon buttons and list semantics. |
| `InteractiveSkeleton` and `LoadingItems` | Produce the loading form for the social-link controls. |
| `useLoadingScope` | Coordinates profile loading behavior with the host's loading scope. |
| `cn` | Combines the fixed view layout class with an optional host class. |
| `formatBioText` | Normalizes the author's biography before it is shown in the header line. |

## Public API

The exported component is `AuthorDetailView`, and its props are described by `AuthorDetailViewProps`.

### `AuthorDetailViewProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `author` | `AuthorProfile` | Required | Author identity, avatar, role, company, biography, and social links. |
| `parents` | `readonly PageBreadcrumbParent[]` | `[]` | Breadcrumb levels above the current page, ordered from outermost to innermost. |
| `proxyImageUrl` | `(url: string) => string` | Not set | Host-injected avatar URL mapper. When present, it takes precedence over the ambient chat runtime mapper. |
| `children` | `React.ReactNode` | Not set | Content rendered below the profile identity, such as an entity list of published work. |
| `className` | `string` | Not set | Additional class names merged with the view's root layout class. |

The `parents` prop is optional because the header can render the author's name without any ancestor breadcrumb entries. The component uses a module-level empty array rather than allocating a new default array for each render.

## Author Identity Presentation

The header uses `author.fullName` for both the current breadcrumb item and the page title. It also uses the full name as the avatar alternative text and initials fallback.

The descriptive line is produced by the internal `authorLine` function:

1. `jobTitle` and `company` are filtered for empty values and joined with ` @ `.
2. `about` is normalized by `formatBioText`.
3. When both role and biography exist, they are joined as `role. biography`.
4. When only one exists, that value is used.
5. When neither exists, the header receives `undefined` and does not render a descriptive line.

For example, a profile with a job title, company, and biography is represented as:

```text
Founder and CEO @ Flamingo. Built and supports open-source MSP tooling.
```

The component does not independently trim or rewrite role and company values beyond filtering falsy fields and delegating biography normalization to `formatBioText`.

## Avatar Resolution And Fallbacks

Avatar handling is designed for both the main application and embedded consumers. The component passes the profile avatar URL to `useProxiedImageUrl` unless the view is loading.

The effective precedence is:

1. `proxyImageUrl`, when supplied by the host.
2. The ambient `ChatRuntime` image-proxy configuration.
3. The original avatar URL when no proxy is available.

The resolved value is converted to `undefined` when empty so that `SquareAvatar` can use its own fallback behavior. The avatar is configured with:

- `round` presentation;
- `portrait` size;
- the author's full name as `alt` text;
- the author's full name as the fallback source for initials;
- an `h2`-sized initials class.

```mermaid
flowchart TD
    Profile["Author Avatar URL"] --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| Empty["No Picture URL"]
    LoadingCheck -->|"No"| HostMapper{{"Host Mapper Provided?"}}
    HostMapper -->|"Yes"| HostProxy["Use proxyImageUrl"]
    HostMapper -->|"No"| RuntimeMapper{{"Ambient Runtime Mapper?"}}
    RuntimeMapper -->|"Yes"| RuntimeProxy["Use Runtime Proxy"]
    RuntimeMapper -->|"No"| Original["Use Original URL"]
    Empty --> Avatar["Square Avatar"]
    HostProxy --> Avatar
    RuntimeProxy --> Avatar
    Original --> Avatar
```

## Social Link Rendering

When the profile is loaded, each item in `author.socialLinks` is mapped to the shape expected by `SocialIconRow`:

- `platform` is passed through unchanged.
- `url` becomes `href`.
- The accessible label is generated as `${author.fullName}'s ${link.platform}`.

The row is rendered with `bordered` and `listItems` enabled. This gives each social destination a consistent visual control and list semantics while allowing `SocialIconRow` to own platform-specific icon rendering and link behavior.

The view does not validate, normalize, or filter social URLs. Those responsibilities remain with the profile producer or the shared social-link component.

## Loading Behavior

Loading is controlled by `useLoadingScope`. The host can render the view inside a loading scope with an empty profile, allowing the profile structure and its child content to load independently.

During loading:

- The avatar URL is forced to `null`, allowing `SquareAvatar` to display its loading-compatible state.
- The identity row is marked `aria-hidden`.
- The social row is replaced by five interactive skeleton buttons.
- The title header receives `lineLines`, with responsive line counts of six on phone, three at medium width, and two at large width.
- `children` remains responsible for rendering its own loading state.

The five-button count is represented by `AUTHOR_SKELETON_SOCIALS`. It models the typical number of social destinations without requiring actual profile links during loading.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    [*] --> Loading
    Loading --> LoadingHeader
    LoadingHeader --> LoadingAvatar
    LoadingAvatar --> LoadingSocials
    LoadingSocials --> ChildControlledLoading
    ChildControlledLoading --> Loaded
    Loaded --> [*]
```

The implementation does not introduce a separate error state. If the host cannot obtain an author profile, the host decides whether to show an error, redirect, or provide a fallback profile before rendering this component.

## Layout And Styling

The root element uses the fixed layout class `flex flex-col gap-[var(--spacing-system-xl)]`. The optional `className` is merged onto that root, allowing a host to add page-specific styling without replacing the component's base layout.

The identity row uses `flex items-center gap-[var(--spacing-system-m)]`, placing the avatar beside the social controls. The same row structure is retained in loading mode so that the skeleton preserves the loaded layout.

The component keeps layout constants local:

- `VIEW_CLASS` defines the vertical page rhythm.
- `IDENTITY_ROW_CLASS` defines avatar-to-social spacing.
- `LINE_LINES` defines responsive header skeleton lengths.
- `AUTHOR_SKELETON_SOCIALS` defines the social skeleton count.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant View as Author Detail View
    participant Scope as Loading Scope
    participant Proxy as Image Proxy Hook
    participant Header as Page Title Header
    participant Row as Social Icon Row
    participant Slot as Children Slot

    Host->>View: Render with AuthorProfile and options
    View->>Scope: Read loading state
    View->>Proxy: Resolve avatar URL when loaded
    View->>Header: Pass name, parents, title, and author line
    alt Loading profile
        View->>Row: Render five social skeleton buttons
    else Loaded profile
        View->>Row: Render mapped social links
    end
    View->>Slot: Render host-provided published content
```

## Integration Contract

A host integrating the Author Detail View should:

1. Obtain or construct an `AuthorProfile` before rendering the loaded view.
2. Pass breadcrumb parents when the page is nested in a larger information architecture.
3. Provide `proxyImageUrl` when avatars must be authenticated, resized, cached, or routed through an application image service.
4. Wrap the view in the shared loading scope when profile and content loading need a coordinated visual state.
5. Render the author's published material through `children`, rather than expecting the view to query or list content itself.
6. Ensure social-link data uses platform values recognized by `SocialIconRow`.

The component is suitable for both a route-level page and an embedded surface because it has no direct data-fetching or route-navigation dependency.

## Data And Dependency Boundaries

The Author Detail View consumes the following domain and shared contracts:

- `AuthorProfile` from the entity-author types module supplies the profile data shape.
- `PageBreadcrumbParent` supplies breadcrumb entries.
- `PageTitleHeader` owns title and breadcrumb presentation.
- `SocialIconRow` owns social-platform presentation.
- `useProxiedImageUrl` owns runtime-aware image URL resolution.
- `useLoadingScope` defines the loading context contract.

The package is published by the OpenFrame OSS Library and consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. The view itself has no direct NATS, API, or persistence operation; any runtime data transport is owned by the host application and its surrounding frontend services.

## Accessibility Considerations

The component delegates most interactive accessibility behavior to shared primitives while supplying the profile-specific labels they need:

- The avatar receives meaningful alternative text based on the author's full name.
- Initials use the same full name as a fallback when an image is unavailable.
- Social links receive labels that identify both the author and platform.
- The identity row is hidden from assistive technology while its loading skeleton is displayed, avoiding exposure of incomplete profile content.
- `PageTitleHeader` receives the author name as the page title and current breadcrumb value.
- `listItems` is enabled for social links so the row can expose an appropriate list structure.

Hosts should ensure that `author.fullName` is a meaningful, non-empty value and that profile social links point to destinations appropriate for the rendered surface.

## Testing Considerations

Tests for the Author Detail View should cover the public behavior rather than internal layout constants alone:

- Renders the full name as the title, current breadcrumb, avatar alternative text, and fallback name.
- Renders parent breadcrumbs in the order supplied by the host.
- Combines job title, company, and biography correctly for all combinations of missing values.
- Uses the host image mapper before an ambient runtime mapper.
- Passes the original avatar URL through when no proxy is configured.
- Maps every social link to its platform, URL, and author-specific accessible label.
- Shows five social skeleton controls inside a loading scope.
- Omits the descriptive line when both role data and biography are absent.
- Renders arbitrary `children` below the identity row.
- Merges `className` without removing the base vertical layout.

A host-level integration test should additionally verify that its `AuthorProfile` construction and loading scope provide the expected values. URL validation, image authorization, route behavior, and published-content fetching are outside this component's unit-test boundary.

## Operational Summary

The Author Detail View is a presentation boundary for author identity. It accepts normalized profile data, applies consistent page and accessibility structure, and leaves data acquisition and published-content rendering to the host. Its proxy-aware image resolution and scoped loading behavior are the key integration features: they let the same profile presentation work in a full page, an embedded page, and a progressively loading application surface.
