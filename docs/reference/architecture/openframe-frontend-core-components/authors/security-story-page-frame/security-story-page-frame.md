# Security Story Page Frame

The Security Story Page Frame module provides the breadcrumb-parent model used by security-story pages. Its single exported function, `storyParents`, establishes a stable navigation hierarchy from the site home page to the security-story listing page. Individual story pages can reuse the default listing route or supply a different list route when they are rendered in a specialized context.

The implementation is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source is available in the [security-story-page-frame.ts file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-page-frame.ts).

## Purpose And Scope

Security Story Page Frame is intentionally small. It does not render markup, fetch story data, or decide how a breadcrumb component is styled. Instead, it supplies the parent entries that a host page or breadcrumb renderer can consume.

Its responsibilities are:

- Represent the site-level parent chain for a security story.
- Use the shared security-story base path when no list route is supplied.
- Allow callers to override the list route with `listHref`.
- Return breadcrumb entries in display order: `Home`, then `Stories`.
- Keep breadcrumb typing aligned with the shared `PageBreadcrumbParent` interface.

Its non-responsibilities are:

- Rendering the breadcrumb UI.
- Resolving story-specific titles or URLs.
- Loading security-story content.
- Handling navigation events directly.
- Validating or normalizing the caller-provided `listHref`.

## Module Position

The module belongs to the shared security-story component family in the frontend core library. It is a navigation adapter between security-story page composition and the generic breadcrumb contract.

```mermaid
flowchart LR
    HostPage["Security Story Host Page"] --> Frame["Security Story Page Frame"]
    Frame --> BreadcrumbType["Page Breadcrumb Parent"]
    Frame --> UrlConstant["Security Story Base Path"]
    BreadcrumbType --> BreadcrumbRenderer["Breadcrumb Renderer"]
```

The current frontend application consumes the library artifact through the pinned `@flamingo-stack/openframe-frontend-core` package. The function itself returns data and leaves the final rendering decision to the host application.

## Public API

### storyParents

```typescript
function storyParents(listHref: string = SECURITY_STORY_BASE_PATH): PageBreadcrumbParent[]
```

`storyParents` accepts one optional argument:

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `listHref` | `string` | `SECURITY_STORY_BASE_PATH` | The route used by the `Stories` breadcrumb entry. |

The return value is an ordered array of `PageBreadcrumbParent` objects:

1. `{ label: 'Home', href: '/' }`
2. `{ label: 'Stories', href: listHref }`

The returned objects use only the required `label` and `href` fields of `PageBreadcrumbParent`. They do not add `loading` or `onClick` behavior.

## Breadcrumb Structure

The function models a story page as a child of the security-story list, with the list itself under the site home page.

```mermaid
flowchart TD
    Home["Home"] --> Stories["Stories"]
    Stories --> CurrentStory["Current Security Story"]
```

The current story is not returned by `storyParents`; the caller remains responsible for adding the current-page item, if its breadcrumb presentation requires one. This separation keeps the helper focused on stable parent navigation.

## Default Route Behavior

When called without arguments, `storyParents` uses `SECURITY_STORY_BASE_PATH` for the `Stories` entry. This centralizes the canonical security-story listing route in the URL utility rather than duplicating a path literal in the page-frame helper.

```typescript
const parents = storyParents()

// Equivalent shape, with the list route supplied by the shared URL utility:
// [
//   { label: 'Home', href: '/' },
//   { label: 'Stories', href: SECURITY_STORY_BASE_PATH },
// ]
```

The helper does not inspect or transform the constant. The URL utility remains the source of truth for the default route.

## Custom List Route Behavior

A caller can provide an alternate list route when the same story detail experience is mounted under a different listing context.

```typescript
const parents = storyParents('/security/stories')

// Result:
// [
//   { label: 'Home', href: '/' },
//   { label: 'Stories', href: '/security/stories' },
// ]
```

The override is passed through as the `href` of the second breadcrumb parent. Because the function accepts a string and performs no URL normalization, route construction and validation belong to the caller or the surrounding routing layer.

## Execution Flow

The function is synchronous and deterministic. Every invocation creates a new two-item array, uses the fixed home entry, and uses either the supplied route or the shared default route.

```mermaid
flowchart TD
    Start["Call storyParents"] --> HasArgument{{"listHref supplied?"}}
    HasArgument -->|"No"| DefaultRoute["Use Security Story Base Path"]
    HasArgument -->|"Yes"| CustomRoute["Use Supplied listHref"]
    DefaultRoute --> Build["Build Home and Stories Entries"]
    CustomRoute --> Build
    Build --> ReturnValue["Return Page Breadcrumb Parent Array"]
```

There are no asynchronous operations, side effects, network requests, or mutable module-level state in this flow.

## Component Interaction

The interaction boundary is a type contract rather than a component hierarchy:

- `storyParents` imports `SECURITY_STORY_BASE_PATH` from the security-story URL utility.
- `storyParents` imports `PageBreadcrumbParent` as a type.
- A page composition layer calls `storyParents`.
- A breadcrumb renderer receives the resulting array.
- The renderer may add current-page information or apply host-specific navigation behavior.

```mermaid
sequenceDiagram
    participant Page as Security Story Page
    participant Frame as Page Frame Helper
    participant URL as URL Utility
    participant Breadcrumbs as Breadcrumb Renderer
    Page->>Frame: Call storyParents(optional listHref)
    Frame->>URL: Read default base path when needed
    URL-->>Frame: Return security-story base path
    Frame-->>Page: Return ordered parent entries
    Page->>Breadcrumbs: Provide breadcrumb parents
    Breadcrumbs-->>Page: Render navigation
```

The sequence is conceptual: the base path is an imported module constant, so reading it does not represent a runtime request.

## Data Contract

The returned value conforms to the shared `PageBreadcrumbParent` shape:

```typescript
interface PageBreadcrumbParent {
  label: string
  href: string
  loading?: boolean
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
}
```

`storyParents` populates the required fields only. This means consumers can use the result with generic breadcrumb infrastructure while retaining the option to add loading state or click handling at a higher layer when needed.

## Invariants

The following properties are stable for every call:

- The result contains exactly two entries.
- The first entry has label `Home` and href `/`.
- The second entry has label `Stories`.
- The second entry href is the supplied `listHref`, or the shared security-story base path when omitted.
- Entry order is always home first and stories second.
- The function does not mutate its input or shared URL configuration.

These invariants make the helper suitable for consistent breadcrumb composition across story detail, fix, evidence, and other security-story page variants, while allowing those pages to choose their own current-page content.

## Failure And Edge-Case Behavior

The function has no explicit validation or error handling. In particular:

- An empty string is accepted as `listHref` and becomes the `Stories` href.
- A relative or absolute string is passed through unchanged.
- Missing arguments select the default route through the parameter default.
- No exception is intentionally raised by the function itself.

Callers that require route validation, canonicalization, or external-link policy should perform those checks before invoking the helper or in the routing layer.

## Integration Guidance

Use the default call when the page belongs to the canonical security-story collection:

```typescript
const breadcrumbParents = storyParents()
```

Use the override when the page is presented under a known alternate listing route:

```typescript
const breadcrumbParents = storyParents(listRoute)
```

Keep the current story label and href outside this helper. The helper describes parent navigation, while the page-level composition owns story identity and page-specific actions.

## Maintenance Notes

When changing this module, preserve the following boundaries:

- Keep the canonical default path in the shared security-story URL utility.
- Continue returning `PageBreadcrumbParent[]` so generic breadcrumb consumers remain compatible.
- Preserve the `Home` then `Stories` ordering unless the site-wide navigation model changes.
- Avoid adding data fetching or rendering responsibilities to this pure navigation helper.
- Treat caller-provided route strings as opaque unless a deliberate routing-policy change requires normalization.

For source-level details, consult the [security-story-page-frame.ts implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-page-frame.ts).
