# Nav Anchor Props

The Nav Anchor Props module centralizes how chat-rendered links are resolved, classified as same-tab or new-tab navigation, and converted into safe anchor attributes. It is part of the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend at runtime.

The module is intentionally framework-independent: it returns plain URL decisions and attribute objects for callers such as cards, source chips, search results, and runtime-aware navigation wrappers.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined in this repository:

- [nav-anchor-props.ts source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/nav-anchor-props.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed package reference: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Purpose And Design

Chat links can be rendered in a host application or inside an embedded surface. Those environments have different navigation rules:

- Host mode can delegate the decision to the host runtime or use the library default.
- Embed mode normally opens content in a new tab and resolves relative content URLs against the configured content origin.
- Absolute URLs on the current page origin remain same-tab in embed mode so embedded applications can preserve their own in-app routes.
- A host-owned relative route can bypass hub URL resolution through the `hostRoute` option.
- Explicit caller intent can request a new tab or same tab, subject to the embed safety rule.

The module keeps these rules in one place. This prevents individual card and chip implementations from drifting into different interpretations of runtime mode, platform, URL origin, or referrer policy.

## Module Architecture

```mermaid
flowchart LR
    Runtime["Chat Runtime"] --> Target["navLinkTarget"]
    Href["Raw Href"] --> Target
    Platform["Target Platform"] --> Target
    Target --> Resolve["resolveHrefForRuntime"]
    Resolve --> Decision["computeIsNewTab"]
    Decision --> Attrs["newTabAnchorAttrs"]
    Href --> Build["buildAnchorProps"]
    Decision --> Build
    Attrs --> Build
    Build --> Anchor["Anchor Props"]
```

`navLinkTarget` is the main orchestration function. It resolves the URL for the active runtime and determines whether the link should open in a new tab. `newTabAnchorAttrs` turns that boolean into browser attributes, while `buildAnchorProps` combines the URL and attributes for components that optionally render an anchor.

## Public Components

### NavLinkTarget

`NavLinkTarget` is the result shape returned by `navLinkTarget`:

```typescript
interface NavLinkTarget {
  href: string;
  isNewTab: boolean;
}
```

The `href` is the runtime-resolved destination, and `isNewTab` is the single navigation decision that downstream UI should consume.

### NavOpenIn

`NavOpenIn` accepts the caller's explicit preference:

```typescript
type NavOpenIn = 'new-tab' | 'same-tab';
```

An absent value means the runtime and library rules decide. An explicit value is honored in host mode. In embed mode, the embedded guest must not accidentally navigate the host page to hub content, so the embed rule takes precedence except where the function's host-route behavior applies.

### isSameOriginAbsoluteHref

`isSameOriginAbsoluteHref(href)` returns `true` only when all of the following are true:

1. Browser `window` is available.
2. The input begins with an absolute `http` or `https` scheme.
3. The URL origin matches the origin of `window.location.href`.

Relative URLs, cross-origin URLs, non-HTTP URLs, server-side rendering, and malformed URLs return `false`. The function uses `window.location.href` rather than `window.location.origin` because some test environments, including jsdom configurations, may leave the latter undefined.

### computeIsNewTab

`computeIsNewTab(runtime, href, targetPlatform)` is the canonical new-tab rule for rendered chat links.

```typescript
function computeIsNewTab(
  runtime: ChatRuntime,
  href: string | null | undefined,
  targetPlatform: string | null,
): boolean;
```

Its behavior is:

| Condition | Result |
| --- | --- |
| No `href` | `false` |
| Embed mode and same-origin absolute URL | `false` |
| Embed mode and any other URL | `true` |
| Host mode with `runtime.navigation.decideNewTab` | Use the runtime callback |
| Host mode without a callback | Use the library `decideNewTab` fallback |

The fallback receives the resolved URL, the target platform, and `runtime.source` as `currentSource`. This allows the library to distinguish a cross-platform link from a link belonging to the current platform, while still falling back to URL-origin comparison when no current source is available.

### navLinkTarget

`navLinkTarget(runtime, href, targetPlatform?, options?)` is the module's main public decision point.

```typescript
function navLinkTarget(
  runtime: ChatRuntime | null | undefined,
  href: string,
  targetPlatform?: string | null,
  options?: { hostRoute?: boolean; openIn?: NavOpenIn },
): NavLinkTarget;
```

The function follows this sequence:

1. If no runtime exists, return the original `href` and use the library default decision rule.
2. If `hostRoute` is enabled and the URL is relative, preserve the relative route and keep it in the current tab unless `openIn` explicitly requests a new tab.
3. Otherwise resolve the URL with `resolveHrefForRuntime`.
4. In host mode, honor `openIn` when present.
5. Otherwise apply `computeIsNewTab` to the resolved URL.

The `hostRoute` branch is important for routes composed by an embedder. A relative host route belongs to the host application, not to the hub. Resolving it against the embedder's configured content origin would send it to the wrong application.

### newTabAnchorAttrs

`newTabAnchorAttrs(isNewTab, href?, targetPlatform?)` produces the browser-facing attribute pair:

```typescript
function newTabAnchorAttrs(
  isNewTab: boolean,
  href?: string | null,
  targetPlatform?: string | null,
): {
  target?: '_blank';
  rel?: NewTabRel;
};
```

For a new-tab link it returns `target: '_blank'` and a `rel` value supplied by `newTabRel`. For same-tab navigation it returns an empty object, so no new-tab attributes are emitted.

The relationship policy is:

- `noopener` for links known to be internal or associated with a target platform.
- `noopener noreferrer` for third-party links.

This keeps the opener isolated and applies the library's referrer policy consistently across all link surfaces.

### buildAnchorProps

`buildAnchorProps(href, isNewTab, targetPlatform?)` packages a URL and its attributes for an optional card anchor:

```typescript
function buildAnchorProps(
  href: string | null | undefined,
  isNewTab: boolean,
  targetPlatform?: string | null,
): { href: string; target?: '_blank'; rel?: NewTabRel } | undefined;
```

When `href` is empty, it returns `undefined`, not an empty object. Components can therefore test `anchorProps != null` to choose between a clickable anchor and a static presentation element. When a URL exists, the result contains `href` plus the attributes from `newTabAnchorAttrs`.

## Navigation Decision Flow

```mermaid
flowchart TD
    Start["Start With Href"] --> HasHref{{"Href Present?"}}
    HasHref -->|"No"| Same["Same Tab"]
    HasHref -->|"Yes"| RuntimeCheck{{"Runtime Present?"}}
    RuntimeCheck -->|"No"| Default["Use Library Default Rule"]
    RuntimeCheck -->|"Yes"| HostRoute{{"Host Route And Relative?"}}
    HostRoute -->|"Yes"| ExplicitHost{{"Explicit New Tab?"}}
    ExplicitHost -->|"Yes"| NewTab["New Tab"]
    ExplicitHost -->|"No"| Same
    HostRoute -->|"No"| ResolveHref["Resolve Href For Runtime"]
    ResolveHref --> EmbedCheck{{"Embed Mode?"}}
    EmbedCheck -->|"Yes"| SameOrigin{{"Same-Origin Absolute Href?"}}
    SameOrigin -->|"Yes"| Same
    SameOrigin -->|"No"| NewTab
    EmbedCheck -->|"No"| OpenIn{{"Explicit Open-In?"}}
    OpenIn -->|"Yes"| CallerRule["Use Caller Rule"]
    OpenIn -->|"No"| RuntimeRule["Runtime Callback Or Library Rule"]
    Default --> Result["Return NavLinkTarget"]
    CallerRule --> Result
    RuntimeRule --> Result
    Same --> Result
    NewTab --> Result
```

## Runtime Resolution And Embed Mode

The module depends on `resolveHrefForRuntime` for URL normalization. In host mode, the URL is returned unchanged. In embed mode:

- Absolute HTTP URLs are preserved.
- Protocol-relative URLs are preserved.
- Relative URLs are prefixed with `runtime.navigation.defaultContentOrigin` when that origin is configured.
- If no default content origin exists, the relative URL is returned unchanged.

This distinction prevents a relative hub route from being interpreted against the embedder's origin. The runtime contract therefore expects an embedder to configure a content origin whenever relative hub content may be rendered.

```mermaid
sequenceDiagram
    participant Card as Chat Card
    participant Target as Nav Link Target
    participant Runtime as Chat Runtime
    participant Resolver as Href Resolver
    participant Browser as Browser
    Card->>Target: Provide href and target platform
    Target->>Runtime: Read navigation mode
    Target->>Resolver: Resolve href for runtime
    Resolver-->>Target: Resolved href
    Target-->>Card: href and isNewTab
    Card->>Browser: Render anchor attributes
```

## Anchor Attribute Flow

```mermaid
flowchart LR
    Decision["isNewTab"] --> AttrHelper["newTabAnchorAttrs"]
    Href["href"] --> AttrHelper
    Platform["targetPlatform"] --> AttrHelper
    AttrHelper --> Pair["target and rel"]
    Href --> Builder["buildAnchorProps"]
    Pair --> Builder
    Builder --> Optional["Anchor Props Or Undefined"]
```

A component should not independently reconstruct the `target` and `rel` pair. Using the helper guarantees that every new-tab link receives `_blank` with the same `noopener` policy and that same-tab links omit both attributes.

## Consumers And Integration Boundary

The source implementation documents the intended consumers as:

- Inline cards
- Source chips
- `NavLinkAnchorViaRuntime`
- Search results
- Card and chip wrappers
- The click executor that performs navigation

These consumers should treat `navLinkTarget` as the navigation authority. They may render or execute the returned decision, but should not duplicate the embed-mode short circuit, platform comparison, or cross-origin fallback.

The module also complements the broader chat navigation utilities:

- `resolveHrefForRuntime` handles runtime-specific URL resolution.
- `decideNewTab` provides the host-mode default decision.
- `newTabRel` supplies the security and referrer relationship.
- The runtime's `navigate` and `openExternal` callbacks are used by higher-level click execution, not by these pure helpers.

## Typical Usage

A runtime-aware caller first obtains the target, then spreads the generated attributes onto its anchor:

```typescript
const target = navLinkTarget(runtime, href, targetPlatform, {
  openIn: 'same-tab',
});

const anchorProps = buildAnchorProps(
  target.href,
  target.isNewTab,
  targetPlatform,
);
```

A card that supports a static fallback can use the nullable result:

```typescript
const anchorProps = href
  ? buildAnchorProps(href, isNewTab, targetPlatform)
  : undefined;

if (anchorProps) {
  // Render the card as a link using anchorProps.
} else {
  // Render the card as non-clickable content.
}
```

The examples describe the data flow without prescribing a particular component framework. The implementation itself remains a set of pure helpers apart from the browser-origin check in `isSameOriginAbsoluteHref`.

## Edge Cases And Safety Properties

### Server-Side Rendering

`isSameOriginAbsoluteHref` returns `false` when `window` is unavailable. Consequently, embed-mode links default to new-tab behavior during server rendering rather than being incorrectly classified as same-origin.

### Malformed URLs

URL parsing errors are caught and treated as cross-origin or otherwise not same-origin. The helper never throws for malformed input.

### Relative URLs

Relative URLs are not considered same-origin absolute URLs. In embed mode they represent hub-relative content after runtime resolution, unless the caller marks them as `hostRoute`.

### Missing Runtime

A missing runtime does not prevent link rendering. The original URL is retained and the library's default new-tab rule is used with an empty current source.

### Missing URL

`computeIsNewTab` returns `false` for missing URLs, and `buildAnchorProps` returns `undefined`. This prevents empty anchors from being emitted.

### Explicit Caller Intent

In host mode, `openIn` lets a caller name the desired tab. The main exception is the embed boundary: embedded content must not use a guest link to navigate the host page to hub content, so embed-mode resolution and classification remain authoritative.

## Testing Guidance

Tests for this module should cover the rule boundaries rather than only the happy path:

1. `isSameOriginAbsoluteHref` with same-origin, cross-origin, relative, non-HTTP, malformed, and server-side inputs.
2. `computeIsNewTab` with missing URLs, host mode, embed mode, runtime callbacks, and library fallback behavior.
3. `navLinkTarget` with no runtime, host routes, relative routes, absolute URLs, explicit `openIn`, and configured content origins.
4. `newTabAnchorAttrs` for both decisions and internal versus third-party relationship values.
5. `buildAnchorProps` with empty and non-empty URLs.
6. Regression checks that consumers use this centralized rule instead of reimplementing the embed-mode branch.

## Maintenance Notes

Treat `computeIsNewTab` as the single source of truth for the new-tab rule. Changes to embed behavior, platform comparison, or host callbacks should be made here and covered by focused tests. Likewise, changes to the security relationship should flow through `newTabRel` rather than being duplicated in card or chip components.

When adding a new consumer, pass the resolved target through the existing helpers. Do not infer origin from display labels, do not resolve host routes against the hub origin, and do not emit `_blank` without the matching relationship policy.
