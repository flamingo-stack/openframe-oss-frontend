# Empty State

The Empty State module provides a reusable, client-side React component for communicating that a collection, search, or filtered view contains no matching content. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend applications.

The component combines three responsibilities:

- Selecting a default icon, title, and description for vendors, posts, search results, or generic empty content.
- Choosing an appropriate call to action, including filter reset, navigation, a caller-provided callback, or an explicit link.
- Rendering optional recovery navigation through a consistent OpenFrame button treatment.

The implementation is defined in the [Empty State source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/empty-state.tsx) in the OpenFrame OSS Library.

## Module Scope

The module exposes two core symbols:

| Symbol | Role |
| --- | --- |
| `EmptyState` | React component that renders the empty-state surface and its actions. |
| `EmptyStateProps` | TypeScript contract for content, CTA, navigation, and presentation options. |

The component is a presentation and interaction boundary. It does not fetch records, apply server-side filters, or own collection state. Instead, it receives the empty-state category and optional overrides, then uses the application router for navigation and query-string updates.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame application"] --> Component["EmptyState component"]
    Component --> Content["Default content resolver"]
    Component --> Actions["CTA resolver"]
    Component --> View["Empty-state view"]
    Actions --> Router["Embedded navigation router"]
    Actions --> Window["Browser pathname and query state"]
    View --> Button["Shared Button component"]
    Content --> Icons["Lucide icon components"]
```

The module is supplied by the OpenFrame OSS Library and executed by consuming application surfaces. The application decides when an empty result should be shown; `EmptyState` decides how that condition is explained and what recovery action is offered.

## Component Contract

### Empty State Props

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `'vendors' \| 'posts' \| 'search' \| 'generic'` | Required | Selects the default icon, title, description, and smart CTA behavior. |
| `title` | `string` | Type-specific title | Replaces the default heading. |
| `description` | `string` | Type-specific description | Replaces the default explanatory text. |
| `showBackButton` | `boolean` | `false` | Enables the optional back button when `onGoBack` is also supplied. |
| `onGoBack` | `() => void` | Not set | Callback invoked by the back button. |
| `backButtonText` | `string` | `'Go Back'` | Visible label for the back button. |
| `showCTA` | `boolean` | `true` | Controls both link and smart CTAs. |
| `ctaText` | `string` | Context-dependent | Overrides the CTA label. For link CTAs, it falls back to `Contact us`. |
| `onCtaClick` | `() => void` | Not set | Supplies a custom CTA callback when paired with `ctaText`. |
| `ctaHref` | `string` | Not set | Renders the CTA as a navigation link, including plain or `mailto:` URLs. |
| `ctaVariant` | `'primary' \| 'secondary'` | `'primary'` | Maps the CTA to the shared `accent` or `outline` button variant. |

`type` is the only required input. All other properties support customization or optional recovery behavior.

## Default Content

The component resolves default content in `getDefaultContent`. Caller-provided `title` and `description` values take precedence over the selected defaults, while the icon remains associated with the selected `type`.

| Type | Icon | Default title | Default description |
| --- | --- | --- | --- |
| `vendors` | Package | `No vendors found` | Explains that no vendors match the criteria and suggests adjusting filters or search terms. |
| `posts` | File text | `No articles found` | Explains that no articles match and suggests trying categories, tags, or search terms. |
| `search` | Search | `No results found` | Explains that the search returned no results and suggests different keywords or browsing categories. |
| `generic` | Search | `Nothing found` | Explains that the requested content could not be found and suggests adjusting search or filters. |

The default content is deliberately independent of route state. This allows the same component to provide predictable copy on list pages, profile surfaces, and other content views.

## CTA Resolution

CTA behavior is evaluated in a strict order. This ordering prevents an explicit link from depending on browser-only route inspection and gives application callers a direct override when necessary.

```mermaid
flowchart TD
    Start["Render EmptyState"] --> Visible{"CTA visible?"}
    Visible -->|"No"| NoCta["Render no CTA"]
    Visible -->|"Yes"| Link{"ctaHref provided?"}
    Link -->|"Yes"| LinkCta["Render Button link"]
    Link -->|"No"| Custom{"ctaText and onCtaClick provided?"}
    Custom -->|"Yes"| CustomCta["Render custom callback CTA"]
    Custom -->|"No"| Smart["Resolve smart CTA from type and path"]
    Smart --> Reset{"Filter reset context?"}
    Reset -->|"Yes"| ResetCta["Delete owned query parameters"]
    Reset -->|"No"| Navigate["Navigate to a content route"]
```

### Explicit Link CTA

When `ctaHref` is present, the component renders a link-style `Button` and does not call `getSmartCTA`. This is important for server-rendered pages: smart CTA resolution reads `window.location.pathname`, while link mode remains safe without browser path inspection. The link may be a normal application URL or a `mailto:` URL.

The link CTA uses:

- `ctaText` when supplied.
- `Contact us` when no link label is supplied.
- The shared `accent` variant for `primary`.
- The shared `outline` variant for `secondary`.

### Custom Callback CTA

Without `ctaHref`, a caller can provide both `ctaText` and `onCtaClick`. When both exist, the component uses them as the CTA label and action. This branch is useful when the parent owns a modal, mutation, or domain-specific recovery operation.

A `ctaText` without `onCtaClick` does not create a custom CTA branch; smart CTA behavior continues to apply.

### Smart CTA Defaults

When neither an explicit link nor a complete custom callback is supplied, the component combines `type` with the current browser pathname.

| Context | CTA label | Action |
| --- | --- | --- |
| `search` | `Reset Filters` | Removes `search` and `page`. |
| `posts` on a path containing `/blog` or `/case-studies` | `Reset Filters` | Removes `search`, `page`, `category`, and `tags`. |
| `posts` on a path containing `/profile` | `Browse Vendors` | Navigates to `/vendors`. |
| Other `posts` paths | `View All Posts` | Navigates to `/blog`. |
| `vendors` on a path containing `/profile` | `Browse Vendors` | Navigates to `/vendors`. |
| `vendors` on a path containing `/vendors` or `/margin-increase/compare` | `Reset Filters` | Removes `search`, `page`, `category`, and `subcategory`. |
| Other `vendors` paths | `Browse Vendors` | Navigates to `/vendors`. |
| `generic` | `Browse Vendors` | Navigates to `/vendors`. |

The pathname checks are substring checks rather than route-parser rules. Therefore, consuming routes should preserve the established route naming conventions if they rely on smart defaults.

## Filter Reset Behavior

The `resetParams` helper performs a surgical reset rather than replacing the complete query string:

1. It exits without side effects when executed outside the browser.
2. It reads the existing query string into `URLSearchParams`.
3. It deletes only the parameters owned by the current empty-state surface.
4. It serializes the remaining parameters.
5. It preserves the current hash fragment.
6. It calls `router.replace` with `scroll: false`.

This preserves unrelated view state and prevents a filter reset from adding a browser history entry or jumping the page. For example, a page anchor such as `#delivery-123` remains intact after a reset.

```mermaid
sequenceDiagram
    participant User as User
    participant Empty as EmptyState
    participant Browser as Browser URL
    participant Router as Navigation router
    User->>Empty: Select Reset Filters
    Empty->>Browser: Read pathname, query, and hash
    Empty->>Browser: Delete owned filter parameters
    Empty->>Router: Replace URL without scrolling
    Router-->>User: Show the unfiltered surface
```

## Rendering Structure

The rendered surface is vertically centered and text-aligned. Its layout uses responsive spacing changes at the `content-md` breakpoint.

```mermaid
flowchart TD
    Surface["Centered empty-state surface"] --> IconFrame["Circular icon frame"]
    Surface --> Heading["Title heading"]
    Surface --> Description["Description text"]
    Surface --> LinkAction["Optional link CTA"]
    Surface --> SmartAction["Optional smart CTA"]
    Surface --> BackAction["Optional back button"]
    IconFrame --> Icon["Package, file, or search icon"]
```

The visual hierarchy is:

1. An icon inside a rounded card with an ODS border and card background.
2. An `h2` title using primary text styling.
3. A constrained paragraph using secondary text styling.
4. A full-width CTA constrained to a compact action width.
5. An optional full-width outline back button below the CTA.

The link CTA and smart CTA occupy the same visual slot. Because link mode takes precedence, the component never renders both for a single instance. The back button is independent and can appear below either CTA.

## Interaction and Navigation Dependencies

```mermaid
flowchart LR
    Empty["EmptyState"] --> NextShim["embed-shims/next-navigation"]
    NextShim --> Push["push for destination navigation"]
    NextShim --> Replace["replace for filter reset"]
    Empty --> SharedButton["ui/button Button"]
    Empty --> Lucide["lucide-react icons"]
    BrowserState["window.location pathname, search, hash"] --> Empty
```

### Router

The component imports `useRouter` from the library's navigation shim rather than directly coupling the module to a particular application framework implementation. Smart navigation uses `router.push`, while filter resets use `router.replace` with scrolling disabled.

### Button

All actions use the shared `Button` component. This keeps CTA and back-button behavior aligned with the host application's focus, disabled, link, and variant conventions.

### Icons

The component imports `Search`, `FileText`, and `Package` from `lucide-react`. Each icon is rendered at full size inside a responsive icon container.

## Usage Patterns

### Type-Driven Empty State

Use a type-driven instance when the standard copy and smart action match the page context.

```tsx
<EmptyState type="vendors" />
```

### Customized Copy

Use `title` and `description` when the visual behavior is correct but the domain-specific wording needs to be more precise.

```tsx
<EmptyState
  type="search"
  title="No matching devices"
  description="Try a different device name, status, or organization filter."
/>
```

### Explicit Link

Use `ctaHref` when the action is known independently of the current path, especially for server-rendered pages or contact flows.

```tsx
<EmptyState
  type="generic"
  title="No support contacts configured"
  description="Add a support contact to continue."
  ctaHref="/settings/support"
  ctaText="Configure support"
  ctaVariant="secondary"
/>
```

### Parent-Owned Callback

Use a complete `ctaText` and `onCtaClick` pair when the parent owns the action.

```tsx
<EmptyState
  type="posts"
  title="No saved articles"
  showCTA
  ctaText="Create an article"
  onCtaClick={openArticleEditor}
/>
```

### Back Navigation

The back button appears only when both `showBackButton` and `onGoBack` are truthy.

```tsx
<EmptyState
  type="generic"
  showCTA={false}
  showBackButton
  onGoBack={handleBack}
  backButtonText="Return to list"
/>
```

## Server Rendering and Browser Safety

The module is marked `'use client'` because it uses `useRouter` and browser URL state. Its explicit link CTA path is intentionally resolved before smart CTA path inspection. This avoids entering code that reads `window.location.pathname` for a server-rendered page whose link destination is already known.

When smart CTA mode is used, the implementation still guards browser access with `typeof window !== 'undefined'`. On the server, the current path is treated as empty, so consumers that require deterministic server output should prefer `ctaHref` or a caller-owned callback.

## Accessibility and UX Considerations

- The empty-state heading is rendered as an `h2`, preserving semantic hierarchy within a page section.
- Action labels are visible text rather than icon-only controls.
- The CTA and back button use the shared button implementation, which centralizes interaction styling and focus behavior.
- The explanatory description is constrained to a readable width.
- Filter resets preserve unrelated query parameters and hash anchors, reducing surprising navigation side effects.
- A caller should provide concise, specific custom copy when the empty condition is caused by a domain action rather than a general search or filter.

## Maintenance Notes

When changing this module:

1. Preserve the precedence of `ctaHref` over smart CTA resolution unless the SSR safety contract is intentionally redesigned.
2. Update the smart CTA table and route behavior together when adding or renaming consuming surfaces.
3. Keep filter reset lists scoped to parameters owned by the associated surface.
4. Preserve hash fragments during query changes.
5. Use the shared `Button` variants rather than styling the CTA with ad hoc color classes.
6. Keep default content aligned with the `type` union so every supported type has an icon, title, description, and action strategy.
7. Update consuming applications when changing public prop names or the `type` union.

## Summary

Empty State is a small but cross-cutting UI primitive supplied by the OpenFrame OSS Library. It standardizes empty-result communication while allowing consuming applications to customize copy and action handling. Its most important behavioral guarantees are explicit link CTA precedence, scoped filter resets, preserved URL hashes, non-scrolling route replacement, and consistent rendering through shared icons and buttons.
