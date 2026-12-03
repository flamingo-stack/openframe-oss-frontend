# Navigation Site Nav Link

The Navigation Site Nav Link module provides the shared link-rendering contract used by site-navigation components in the OpenFrame frontend core library. It separates navigation data from the host application's routing implementation, applies consistent behavior for internal and external destinations, and formats count-aware labels.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application.

## Purpose and Scope

Navigation Site Nav Link addresses three related concerns:

- **Rendering abstraction:** `SiteNavLinkRenderer` lets a host supply a router-aware anchor implementation.
- **Default navigation behavior:** `defaultRenderSiteNavLink` renders through the library's `Link` shim and treats external destinations differently from internal destinations.
- **Label presentation:** `navLinkLabel` replaces a single `{count}` token with the navigation link's count.
- **Consistent focus styling:** `NAV_FOCUS_CLASS` provides the shared focus-ring class used by navigation links and triggers.

The module does not own navigation state, route definitions, active-route matching, menu expansion, or responsive menu behavior. Those concerns belong to the surrounding navigation system and its host application.

## Architecture Overview

The module sits between navigation data and the rendered anchor. A host may use the default renderer or inject a renderer that integrates with its router or unified-navigation layer.

```mermaid
flowchart LR
    NavData["NavLink data"] --> Label["navLinkLabel"]
    NavData --> Renderer["SiteNavLinkRenderer"]
    Renderer --> Default["defaultRenderSiteNavLink"]
    Host["Host router or anchor"] -.-> Renderer
    Default --> LinkShim["Link shim"]
    LinkShim --> Internal["Internal navigation"]
    LinkShim --> External["External navigation"]
    Focus["NAV_FOCUS_CLASS"] --> Renderer
```

### Runtime Ownership

The implementation is defined in the OpenFrame OSS Library rather than in this repository. The frontend application supplies the runtime context and may register or provide a router-aware link through the library's link shim. This arrangement allows the same navigation components to work with different hosts without duplicating link policy.

Source implementation: [`site-nav-link.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/site-nav-link.tsx) in the `flamingo-stack/openframe-oss-lib` repository.

## Core Components

### `SiteNavLinkRenderer`

`SiteNavLinkRenderer` is a function type describing how a host renders one navigation link. It receives a deliberately small view contract:

| Property | Type | Meaning |
| --- | --- | --- |
| `link` | `Pick<NavLink, 'href' \| 'external'>` | Destination URL and whether it leaves the site. |
| `className` | `string \| undefined` | Optional styling, including the shared focus class. |
| `children` | `React.ReactNode` | Rendered link content, usually the formatted label and optional icon. |
| `onClick` | `(event: React.MouseEvent) => void \| undefined` | Optional click handler supplied by the navigation surface. |
| `aria-current` | `'page' \| undefined` | Identifies the current page for assistive technology. |
| `aria-label` | `string \| undefined` | Accessible name override when visible content is insufficient. |

The renderer returns `React.ReactNode`, so a host can return a framework link, a normal anchor, or another compatible navigation presentation.

This narrow contract is important: the renderer receives only the destination fields needed to choose link behavior, while the rest of the navigation item remains owned by the caller.

### `defaultRenderSiteNavLink`

`defaultRenderSiteNavLink` is the fallback implementation for hosts that do not provide a custom renderer. It uses the library's `Link` shim:

- For an internal link, it renders `Link` with `href` and forwards the remaining presentation and event properties.
- For an external link, it renders `Link` with `target="_blank"` and `rel="noopener noreferrer"`, then forwards the remaining properties.

The `Link` shim may produce a plain anchor or a host-registered router link. Therefore, internal links can soft-navigate when the host provides router integration, while the module remains usable in a plain-anchor environment.

### `navLinkLabel`

`navLinkLabel` accepts a link label and optional count:

```typescript
function navLinkLabel(
  link: Pick<NavLink, 'label' | 'count'>,
): string
```

Its behavior is deterministic:

- When `count` is `undefined`, it returns `link.label` unchanged.
- When `count` is present, it replaces the first `{count}` token with `String(link.count)`.
- It does not otherwise normalize, pluralize, clamp, or localize the label.

For example, a label such as `Tickets ({count})` becomes `Tickets (4)` when `count` is `4`. If the label has no `{count}` token, the count is not appended; the original label is returned after the replacement operation has no effect.

### `NAV_FOCUS_CLASS`

`NAV_FOCUS_CLASS` is the shared focus styling token:

```text
outline-none focus-visible:ring-2 focus-visible:ring-ods-accent
```

It removes the browser's default outline and adds a visible two-pixel accent ring only for keyboard-style focus. Callers can apply it through the renderer's `className` property so links and navigation triggers share the same focus treatment.

## Rendering Flow

The following flow shows how a navigation item becomes a rendered link.

```mermaid
flowchart TD
    Start["Navigation item arrives"] --> Format["Format label with navLinkLabel"]
    Format --> Choose{{"Custom renderer provided?"}}
    Choose -->|"Yes"| Custom["Call host renderer"]
    Choose -->|"No"| Fallback["Call defaultRenderSiteNavLink"]
    Custom --> Anchor["Render host-compatible navigation element"]
    Fallback --> External{{"link.external?"}}
    External -->|"No"| Internal["Link with href"]
    External -->|"Yes"| NewTab["Link with href, target, and rel"]
    Internal --> Anchor
    NewTab --> Anchor
    Anchor --> Focus["Apply optional focus and accessibility props"]
```

## Internal And External Navigation

The `external` flag is the routing decision consumed by the default renderer. It is not inferred from the URL in this module. Callers must provide the correct value in the `NavLink` data.

| Destination | Default attributes | Expected behavior |
| --- | --- | --- |
| Internal | `href` | Uses the host's registered router link when available, enabling soft navigation. |
| External | `href`, `target="_blank"`, `rel="noopener noreferrer"` | Opens the destination in a new tab with reverse-tabnabbing protection. |

Because the external decision comes from data, navigation configuration should keep `href` and `external` consistent. A URL that leaves the site but is marked internal will not receive the new-tab and security attributes from the default renderer.

## Component Interaction

Navigation Site Nav Link is typically used by higher-level navigation surfaces that already decide which item is visible, active, or expanded. The interaction boundary is intentionally one-way: those surfaces prepare props, and this module renders the link or formats its text.

```mermaid
sequenceDiagram
    participant Surface as Navigation surface
    participant Label as navLinkLabel
    participant Renderer as SiteNavLinkRenderer
    participant LinkShim as Link shim
    participant Browser as Browser or router
    Surface->>Label: Provide label and optional count
    Label-->>Surface: Return display label
    Surface->>Renderer: Provide destination and UI props
    Renderer->>LinkShim: Render href and forwarded props
    LinkShim->>Browser: Navigate to destination
    Browser-->>Surface: Display destination state
```

The module does not itself call a data API, subscribe to events, persist state, or perform route matching. It is a pure presentation and delegation layer around link rendering.

## Data And Propagation Model

The data path is small and predictable:

1. A navigation configuration supplies `href`, `external`, `label`, and optionally `count`.
2. The caller uses `navLinkLabel` to create the visible text.
3. The caller selects a custom `SiteNavLinkRenderer` or falls back to `defaultRenderSiteNavLink`.
4. The renderer receives accessibility, event, and style props without changing the destination data.
5. The `Link` shim chooses plain-anchor or router-aware rendering according to host registration.

```mermaid
flowchart LR
    Config["Navigation configuration"] --> Destination["href and external"]
    Config --> Copy["label and count"]
    Copy --> Display["Visible label"]
    Destination --> Policy["Internal or external policy"]
    Display --> Props["Renderer children"]
    Policy --> Props
    Props --> Output["Rendered navigation link"]
```

## Accessibility Behavior

The renderer contract supports the accessibility state needed by a navigation item without prescribing how the host computes it:

- Pass `aria-current="page"` when the item represents the current page.
- Pass `aria-label` when the visible content does not provide a sufficient accessible name.
- Preserve `onClick` behavior supplied by the parent navigation surface.
- Apply `NAV_FOCUS_CLASS` or an equivalent focus treatment so keyboard users can identify the focused link.

The default renderer forwards these properties through `rest` to the `Link` shim. Custom renderers should preserve the same semantics when adapting the contract to another anchor or router component.

## Usage Pattern

A higher-level navigation component can use the module without depending on a particular routing framework:

```tsx
const label = navLinkLabel(link);
const renderLink = customRenderer ?? defaultRenderSiteNavLink;

return renderLink({
  link,
  className: NAV_FOCUS_CLASS,
  children: label,
  'aria-current': isCurrent ? 'page' : undefined,
});
```

A custom renderer is appropriate when the host needs framework-specific behavior, such as a router link with route prefetching or an application-specific navigation context. The custom implementation should continue to honor `link.external`, accessibility props, click handling, and the destination in `link.href`.

## Invariants And Edge Cases

- `link.external` is the sole input used by the default renderer to select external-link behavior.
- External links always receive `target="_blank"` and `rel="noopener noreferrer"` from the default renderer.
- Internal links do not receive a target override from this module.
- `navLinkLabel` replaces only the `{count}` token and does not append a count when the token is absent.
- A count of `0` is treated as present because only `undefined` means that no count was supplied.
- Other values are converted using `String`, so the formatting function does not impose numeric-only validation.
- The module does not validate URLs, infer origins, or sanitize labels.
- The renderer may return any `React.ReactNode`, allowing host-specific composition.

## Testing And Maintenance Guidance

When changing this module, tests should cover the observable contract rather than a particular host framework:

1. Internal links preserve `href` and forwarded props without adding a new-tab target.
2. External links receive the new-tab target and secure relationship attributes.
3. `navLinkLabel` leaves labels unchanged when `count` is `undefined`.
4. `navLinkLabel` replaces `{count}` correctly for zero and other values.
5. Accessibility and click props reach the rendered link.
6. A custom renderer can receive the same contract as the default renderer.
7. The focus class remains compatible with the design-system accent token.

Changes to the `SiteNavLinkRenderer` contract should be reviewed alongside all higher-level navigation components that inject or consume renderers. Changes to `NavLink` fields should also be checked because this module intentionally depends on only `href`, `external`, `label`, and `count`.

## Relationship To The Frontend Application

OpenFrame OSS Frontend consumes this module through the pinned `@flamingo-stack/openframe-frontend-core` package. The application owns the surrounding navigation configuration and runtime integration, while the library owns this reusable rendering policy. This division keeps navigation links consistent across site headers, navigation menus, and other site-navigation surfaces without requiring each host to reimplement external-link security or count-label formatting.
