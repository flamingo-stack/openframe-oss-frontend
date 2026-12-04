# Authors

The Authors module provides the reusable author-profile detail view used by the OpenFrame content experience. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web applications. The module is intentionally presentation-focused: the host supplies an `AuthorProfile`, chooses how authored content is loaded, and may provide an avatar URL proxy.

Source implementation: [`author-detail-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/authors/author-detail-view.tsx)

## Purpose And Scope

`AuthorDetailView` renders the profile body for an author detail page. Its responsibilities are:

- Presenting the author's avatar, name, job title, company, and social links.
- Formatting and displaying the author's biography.
- Showing optional expertise topics as status badges.
- Reserving a slot below the profile for authored-content or other host-provided content.
- Rendering a layout-matched loading state when the surrounding loading scope is active.
- Resolving avatar URLs through an injected mapper or the optional chat runtime without making the view depend on a runtime provider.

The module does not fetch author data, determine routing, render a page heading, or fetch authored content. Those responsibilities remain with the hosting application.

## Module Architecture

The module has one public view and one public props interface. Supporting presentation behavior comes from shared library utilities and UI components.

```mermaid
flowchart TD
    Host["Host Page"] --> Profile["AuthorProfile Data"]
    Host --> View["AuthorDetailView"]
    Host --> Slot["children Slot"]
    Profile --> View
    View --> Identity["Identity Header"]
    View --> Biography["Biography"]
    View --> Topics["Expertise Badges"]
    View --> Slot
    View --> Avatar["Avatar Resolution"]
    Avatar --> Proxy["Injected Proxy Mapper"]
    Avatar --> Runtime["Optional Chat Runtime"]
    Avatar --> Raw["Original Avatar URL"]
```

### Component Inventory

| Component | Role | Key Inputs |
| --- | --- | --- |
| `AuthorDetailView` | Renders the complete profile body and host content slot. | `author`, optional `proxyImageUrl`, optional `children`, optional `className` |
| `AuthorDetailViewProps` | TypeScript contract for the view. | Author profile data and host customization options |

The module tree identifies no child modules beneath Authors. All behavior is contained in the detail view and its shared-library dependencies.

## Public API

### `AuthorDetailView`

`AuthorDetailView` accepts an `AuthorProfile` and renders the profile in a fixed semantic order:

1. Identity header with avatar and textual identity.
2. Biography, when the formatted biography is non-empty.
3. Expertise badges, when `knowsAbout` contains topics.
4. The `children` slot, when supplied.

The component accepts these props:

| Prop | Type | Behavior |
| --- | --- | --- |
| `author` | `AuthorProfile` | Supplies the identity, biography, social links, avatar URL, and expertise topics. |
| `proxyImageUrl` | `(url: string) => string`, optional | Host-injected avatar URL mapper. It takes precedence over the ambient runtime mapper. |
| `children` | `React.ReactNode`, optional | Content rendered below the profile, commonly an authored-content rail. |
| `className` | `string`, optional | Additional class name merged with the view's root layout classes. |

The `AuthorProfile` fields used directly by this view are `fullName`, `avatarUrl`, `jobTitle`, `company`, `about`, `socialLinks`, and `knowsAbout`. Social links provide a platform and URL; expertise topics are strings displayed as badges.

## Rendering Anatomy

```mermaid
flowchart LR
    Start["AuthorProfile"] --> Header["Identity Header"]
    Header --> Avatar["Round Avatar"]
    Header --> Name["Full Name"]
    Header --> Subtitle["Job Title @ Company"]
    Header --> Socials["Compact Social Icons"]
    Start --> Bio["Formatted Biography"]
    Start --> Topics["knowsAbout Badges"]
    Start --> Content["Host Content Slot"]
```

### Identity Header

The identity row places a profile avatar on the left and the identity text on the right. The name is rendered as a styled paragraph rather than an `h1`. This is deliberate: the host owns page-level heading semantics. A host can therefore provide the appropriate page heading without the reusable view introducing a competing heading.

The subtitle combines the non-empty `jobTitle` and `company` values with ` @ `. If both values are absent, the subtitle is omitted in the loaded state. Name and subtitle text use truncation classes so long identity values do not expand the layout unexpectedly.

### Avatar Resolution And Fallbacks

Avatar resolution is handled by `useProxiedImageUrl`:

1. If `proxyImageUrl` is supplied, the host mapper is used.
2. Otherwise, the optional ambient chat runtime may provide an image proxy prefix.
3. If no runtime provider is present, the original avatar URL is retained.
4. If no usable avatar URL remains, the view displays the uppercase first character of `fullName`.

The component uses the library's image embed shim rather than a framework-specific image implementation. This allows the same view to run in the hub and in embedded hosts. The image is marked `unoptimized` because the host or proxy is responsible for the image URL, and its `sizes` value matches the profile avatar frame.

```mermaid
flowchart TD
    Url["author.avatarUrl"] --> Mapper{"Injected Mapper?"}
    Mapper -->|"yes"| Injected["Use proxyImageUrl"]
    Mapper -->|"no"| Ambient{"Runtime Proxy Available?"}
    Ambient -->|"yes"| RuntimeUrl["Use Runtime Proxy"]
    Ambient -->|"no"| Original["Use Original URL"]
    Injected --> Image["Render Image"]
    RuntimeUrl --> Image
    Original --> Image
    Url --> Missing{"Usable URL?"}
    Missing -->|"no"| Initial["Render Name Initial"]
```

### Biography

The `about` value is passed through `formatBioText` before display. An empty formatted result produces no biography paragraph, avoiding an empty visual region. In the loading state, the biography is represented by responsive skeleton lines sized for phone, tablet, and desktop layouts.

### Expertise Topics

When loaded and `author.knowsAbout` is non-empty, each topic becomes a cyan `StatusBadge` with the button variant. The topic list wraps horizontally and uses the topic text as the React key. Expertise badges are intentionally not rendered in the loading state because the number and widths of topics are author-specific.

### Social Links

Loaded social links are mapped into the shared `SocialIconRow` component with compact presentation and list semantics. Each link receives an accessible label in the form `Author Name's Platform`. An empty social-link list produces no social row.

## Loading Behavior

The view participates in the shared `useLoadingScope` mechanism. When the loading scope is active, the host can pass an empty or placeholder profile and the view preserves the final layout with local skeletons.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> Loading: "Loading scope becomes active"
    Loading --> Loaded: "Profile content is ready"
    Loading --> Loading: "Host content slot loads independently"
    Loaded --> [*]
```

Loading behavior includes:

- A round avatar skeleton in the same frame as the loaded avatar.
- A name skeleton and subtitle skeleton with representative widths.
- Five compact social-button skeletons.
- Responsive biography skeletons with five, three, or two lines depending on content width.
- The host's `children` slot remains responsible for its own loading state.
- Expertise badges are suppressed while loading because they are optional and data-dependent.

The identity row is marked `aria-hidden` while loading, and the loading-only biography skeleton is also hidden from assistive technology. This prevents placeholder content from being announced as real author information.

## Authored-Content Slot

The view does not own authored-content retrieval. `children` is a general slot rendered after the profile metadata, allowing each host to select the correct data-loading strategy:

- A hub page can provide a pre-bound related-content section and server-rendered initial items.
- An embed host can provide a library section configured with its API base URL.
- Another host can provide a custom rail, empty state, or no additional content at all.

```mermaid
sequenceDiagram
    participant Host as "Host Page"
    participant View as "AuthorDetailView"
    participant Rail as "Content Slot"
    participant Data as "Host Data Source"
    Host->>Data: "Fetch or prepare AuthorProfile"
    Data-->>Host: "Author profile"
    Host->>View: "Render profile and children"
    View->>Rail: "Render authored-content slot"
    Rail->>Data: "Use host-selected content strategy"
    Data-->>Rail: "Authored items"
```

This separation keeps the view data-in and markup-out. It also prevents the shared component from making assumptions about routing, pagination, server rendering, or API availability.

## Dependency Relationships

The implementation is assembled from the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The principal dependencies visible in the component are:

| Dependency | Responsibility in Authors |
| --- | --- |
| `AuthorProfile` from the entity-author types | Defines the author data consumed by the view. |
| Image embed shim | Makes image rendering portable between framework and embedded hosts. |
| Avatar size tokens | Keeps the avatar frame and requested image size consistent. |
| `useProxiedImageUrl` | Applies host-injected or ambient avatar URL proxying. |
| `formatBioText` | Normalizes biography text before display. |
| `SocialIconRow` | Renders compact social links with shared platform treatment. |
| `SquareAvatar` | Supplies the round loading placeholder frame. |
| `StatusBadge` | Displays expertise topics. |
| Loading-scope and skeleton primitives | Preserve layout and loading accessibility behavior. |
| `cn` | Merges the optional host class with the view layout classes. |

```mermaid
flowchart TD
    View["AuthorDetailView"] --> Types["AuthorProfile Type"]
    View --> ImageShim["Image Embed Shim"]
    View --> AvatarHook["useProxiedImageUrl"]
    View --> Format["formatBioText"]
    View --> Social["SocialIconRow"]
    View --> Loading["Loading Scope And Skeletons"]
    View --> Badge["StatusBadge"]
    View --> Tokens["Avatar Size Tokens"]
```

## Host Integration Guidance

A host integrating Authors should:

1. Obtain or construct an `AuthorProfile` using its own data layer.
2. Render the view inside the host page's heading structure.
3. Pass `proxyImageUrl` when the host has a preferred authenticated or CDN image URL strategy.
4. Provide authored content through `children` instead of expecting the view to fetch it.
5. Wrap the view in the shared loading scope when profile data is not yet available.
6. Preserve the supplied social-link and topic values rather than duplicating their presentation logic.

A minimal integration shape is:

```tsx
<AuthorDetailView
  author={author}
  proxyImageUrl={proxyImageUrl}
>
  {authoredContent}
</AuthorDetailView>
```

The example shows the component contract only. The host remains responsible for defining `author`, `proxyImageUrl`, and the authored-content implementation.

## Accessibility And Responsive Design

The view's accessibility and layout conventions include:

- The host controls the page `h1`; the author name itself is a styled paragraph.
- Social links receive labels tied to the author's name and platform.
- Missing avatars degrade to a readable initial rather than an empty image frame.
- Loading-only identity and biography content is hidden from assistive technology.
- Identity text truncates within a flexible column to protect narrow layouts.
- Expertise badges wrap rather than forcing horizontal overflow.
- Biography skeleton density adapts at content-width breakpoints.
- Avatar image requests use the displayed frame size rather than the source image's intrinsic size.

## Operational Considerations

Authors is a presentational module, so failures in data retrieval are expected to be handled by the host. In particular:

- A missing avatar must be represented by the initial fallback or by a host-level empty profile policy.
- An absent chat runtime is supported and should not cause an exception during avatar rendering.
- The content rail can load independently of the profile view.
- Changes to heading semantics should be coordinated with every host because the component is shared by the hub and embedded pages.
- Changes to `AuthorProfile` fields, social-link shape, or topic values should be treated as public contract changes for consumers of `@flamingo-stack/openframe-frontend-core`.

## Summary

Authors is a reusable, host-controlled profile detail view. It combines identity presentation, portable avatar handling, normalized biography text, social links, optional expertise badges, and a flexible authored-content slot while keeping data fetching and page semantics outside the component. Its loading implementation mirrors the loaded layout, and its embed-oriented dependencies allow the same profile body to run in both full pages and embedded experiences.
