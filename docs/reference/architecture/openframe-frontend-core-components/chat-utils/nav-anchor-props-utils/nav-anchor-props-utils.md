# Nav Anchor Props Utils

## Overview

The Nav Anchor Props Utils module centralizes navigation decisions for links rendered by the OpenFrame frontend chat experience. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by this repository's web application.

The module has two closely related responsibilities:

- Resolve a requested address against the active chat runtime and navigation mode.
- Convert the resulting decision into native anchor attributes such as `href`, `target`, and `rel`.

It also preserves host-owned routes, distinguishes same-origin absolute URLs from external addresses, and keeps document-path metadata consistent when a host route replaces the originally requested address.

Source implementation: [nav-anchor-props.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/nav-anchor-props.ts).

## Module Context

Nav Anchor Props Utils sits in the shared frontend component library rather than in the application repository. The application receives the compiled library behavior through the pinned package `@flamingo-stack/openframe-frontend-core`.

The surrounding navigation pipeline is intentionally layered:

1. A chat reference or rendered component supplies an address and optional target platform.
2. `navLinkTarget` applies runtime resolution and host-route rules.
3. `computeIsNewTab` applies the single new-tab policy.
4. `linkAddress`, `newTabAddress`, and `docPathFor` expose the address appropriate to the next operation.
5. `newTabAnchorAttrs` or `buildAnchorProps` produces native anchor properties for cards, chips, and inline links.
6. Primary click handling can still be performed by the broader navigation executor, while the anchor retains native behavior for modifier clicks, hover previews, and copying links.

```mermaid
flowchart LR
    Input["Chat link input"] --> Decision["navLinkTarget"]
    Decision --> Resolve["Runtime href resolution"]
    Decision --> Tab["New-tab decision"]
    Resolve --> Address["linkAddress or newTabAddress"]
    Tab --> Attrs["newTabAnchorAttrs"]
    Address --> Anchor["Rendered anchor"]
    Attrs --> Anchor
    Decision --> Path["docPathFor"]
```

## Navigation Decision Model

### Runtime Modes

`computeIsNewTab` is the shared policy for deciding whether a resolved address opens in a new tab.

- In `embed` mode, a link opens in a new tab unless it is an absolute HTTP or HTTPS URL on the current page origin. Relative addresses remain new-tab links because they are interpreted as hub-relative after runtime resolution.
- Outside `embed` mode, the helper delegates to `decideNewTab`, passing the target platform and the current runtime source.
- A missing address never opens a new tab.

The helper is deliberately SSR-safe. `isSameOriginAbsoluteHref` returns `false` when `window` is unavailable, when the address is not an absolute HTTP or HTTPS URL, or when URL parsing fails.

```mermaid
flowchart TD
    Start["Address received"] --> Present{"Address present?"}
    Present -->|"No"| SameTab["Same tab"]
    Present -->|"Yes"| Embed{"Runtime mode is embed?"}
    Embed -->|"Yes"| Origin{"Absolute URL on current origin?"}
    Origin -->|"Yes"| SameTab
    Origin -->|"No"| NewTab["New tab"]
    Embed -->|"No"| DefaultRule["Apply decideNewTab"]
    DefaultRule --> Result["Return tab decision"]
```

### Host-Owned Routes

`navLinkTarget` handles host-owned routes before ordinary runtime resolution:

- A caller may mark a relative address as `hostRoute`. Such an address is retained as a host route and stays in the current tab unless `openIn` explicitly requests a new tab.
- If no platform or explicit tab is named, `navigation.ownPage` may identify the requested address as a page owned by the host. The returned host address replaces the requested address, is marked as a host route, and stays in the current tab.
- A host route is not resolved against the hub origin. This prevents an embedded guest from accidentally navigating its host page as though it were a hub-relative link.
- An explicit `openIn: 'new-tab'` request is honored for host routes where the runtime rules allow it. In non-embed mode, an explicit `openIn` value takes precedence over the computed rule.

When no runtime is available, `navLinkTarget` leaves the address unchanged and applies the default `decideNewTab` rule. The result is never marked as a host route because host ownership cannot be established without runtime navigation context.

```mermaid
flowchart TD
    Requested["Requested href"] --> Runtime{"Runtime available?"}
    Runtime -->|"No"| Default["Keep href and use default tab rule"]
    Runtime -->|"Yes"| ExplicitHost{"Explicit relative host route?"}
    ExplicitHost -->|"Yes"| HostResult["Return host route"]
    ExplicitHost -->|"No"| OwnPage{"Host owns requested page?"}
    OwnPage -->|"Yes"| HostResult
    OwnPage -->|"No"| ResolveRuntime["Resolve href for runtime"]
    ResolveRuntime --> Compute["Compute new-tab decision"]
    HostResult --> AddressResult["Expose decided address"]
    Compute --> AddressResult
```

## Core Components

### `NavLinkTarget`

`NavLinkTarget` is the result contract for `navLinkTarget`:

- `href`: the address that should be followed after runtime and host-route processing.
- `isNewTab`: whether the address should open in a new tab.
- `hostRoute`: whether the address is a route served by the host itself.

Consumers should use the returned `href` for host-owned navigation rather than reconstructing the address from the original request.

### `isSameOriginAbsoluteHref`

Checks whether an address is an absolute HTTP or HTTPS URL whose origin matches the current browser location. Relative URLs, cross-origin URLs, non-HTTP URLs, malformed URLs, and server-side execution all return `false`.

The implementation compares origins derived from `location.href` rather than relying on `location.origin`, which keeps behavior compatible with test environments where `location.origin` may be absent.

### `computeIsNewTab`

Applies the module's single new-tab rule to a runtime, address, and optional target platform. Callers should use this helper instead of duplicating embed-mode checks or calling `decideNewTab` directly.

### `navLinkTarget`

Produces the complete `NavLinkTarget` decision. It coordinates:

- Optional runtime absence.
- Explicit host-route handling.
- Host-owned page detection through `navigation.ownPage`.
- Runtime-specific address resolution through `resolveHrefForRuntime`.
- Explicit `openIn` behavior.
- The shared `computeIsNewTab` policy.

This is the primary entry point when a caller needs both the final address and the tab behavior.

### `linkAddress`

Returns the address used for the navigation decision. For a host route, it returns the decided host address. For all other decisions, it returns the originally requested address.

This distinction lets callers preserve the original address for ordinary links while correctly reflecting a host-owned replacement.

### `newTabAddress`

Returns the address that a new browser tab should open. For host routes, it absolutizes the relative host address against `document.baseURI`. For other links, it returns the address as requested.

Because it accesses `document`, callers should invoke it in a browser context rather than during server-side rendering.

### `newTabAnchorAttrs`

Converts a boolean new-tab decision into the native attribute pair used by an anchor:

- New-tab links receive `target: '_blank'` and a `rel` value from `newTabRel`.
- Same-tab links receive neither property.
- The `href` and target platform are passed to `newTabRel`, which determines the appropriate referrer and opener protections.

This keeps anchor behavior consistent across cards, source chips, and runtime navigation anchors.

### `buildAnchorProps`

Combines an address with `newTabAnchorAttrs`. It returns `undefined` when the address is absent, allowing card components to distinguish a clickable anchor from a static presentation element without testing a falsy object.

For a present address, the result contains `href` and, when required, `target` and `rel`.

### `docPathFor`

Returns the document path only when the decided navigation address still corresponds to the originally requested address. If a host-owned page replaced the request, it returns `null`, preventing stale document-path metadata from being attached to the replacement route.

## End-to-End Behavior

The following sequence shows the intended relationship between address resolution, tab selection, and anchor rendering.

```mermaid
sequenceDiagram
    participant Caller
    participant Target as "navLinkTarget"
    participant Runtime as "Chat runtime"
    participant Policy as "New-tab policy"
    participant Anchor as "Anchor builder"

    Caller->>Target: Provide href, platform, and optional openIn
    Target->>Runtime: Check mode and host ownership
    Runtime-->>Target: Return resolved href or host route
    Target->>Policy: Decide tab behavior for resolved address
    Policy-->>Target: Return isNewTab
    Target-->>Caller: Return NavLinkTarget
    Caller->>Anchor: Build anchor props from href and isNewTab
    Anchor-->>Caller: Return href, target, and rel
```

## Usage Guidance

### Use the Full Decision for Runtime Links

Use `navLinkTarget` when a component needs to navigate, display, or execute a link and therefore needs the resolved address, host-route status, and tab decision together.

```typescript
const decided = navLinkTarget(runtime, href, targetPlatform);
const address = linkAddress(decided, href);
const anchorProps = buildAnchorProps(address, decided.isNewTab, targetPlatform);
```

### Use Anchor Helpers for Rendered Cards

When a component already has the final address and a tab decision, use `buildAnchorProps`. The `undefined` result is useful for rendering a non-clickable fallback when no URL exists.

```typescript
const anchorProps = buildAnchorProps(cardUrl, isNewTab, targetPlatform);
```

### Preserve Native Browser Behavior

Keep `href`, `target`, and `rel` on the inner anchor even when primary clicks are intercepted by higher-level navigation handling. Native attributes preserve modifier-click behavior, hover previews, and link copying.

### Avoid Reimplementing Policy

Do not inline the embed-mode origin check, call `decideNewTab` separately for a new component, or create a second `target` and `rel` pairing. The module is designed so all link surfaces share one decision path.

## Edge Cases and Constraints

- Empty, `null`, or `undefined` addresses produce a same-tab result from `computeIsNewTab` and no anchor props from `buildAnchorProps`.
- Relative addresses are not considered same-origin absolute addresses.
- Same-origin detection is browser-dependent and intentionally returns `false` during SSR.
- `newTabAddress` requires `document.baseURI` and should not be evaluated during SSR.
- Host-route status changes which address is used for link metadata and new-tab navigation.
- An explicit tab request does not allow an embedded guest to treat the host page as a hub route; host-route and embed-mode rules remain in force.
- The `rel` value is delegated to `newTabRel`, so callers should not hard-code `noopener` or `noreferrer` around this module.

## Relationship to Data-Table Row Utilities

The module tree also associates `activeRowProps` from the data-table row-class utility with this utility grouping. `activeRowProps` is independent of link resolution: it adds `data-active` and `aria-current` attributes when a data-table row is active. It should be treated as a table-row accessibility and styling helper, not as part of the navigation decision pipeline.

Source implementation: [data-table-row-classes.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table/data-table-row-classes.ts).

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `ChatRuntime` | Supplies navigation mode, source context, and host-owned page resolution. |
| `resolveHrefForRuntime` | Resolves an address for the active runtime and embed context. |
| `decideNewTab` | Provides the default host-mode new-tab decision. |
| `isRelativeHref` | Identifies relative addresses for host-route and runtime handling. |
| `newTabRel` | Selects the safe `rel` value for a new-tab anchor. |

Together, these dependencies make Nav Anchor Props Utils a policy boundary: callers provide link intent and runtime context, while the module returns a consistent navigation decision and safe native anchor properties.
