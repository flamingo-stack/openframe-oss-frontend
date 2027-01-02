# Use Security Story Phone Bar

The Use Security Story Phone Bar module exposes the `useSecurityStoryPhoneBar` React hook. It determines whether a security-story page should display its phone-width bottom action bar while the reader is between the story metadata row and the next action rail or fix card.

The hook is implemented in the shared OpenFrame frontend library and consumed by applications that render security-story pages. It returns a single boolean and leaves the visual rendering of the bar to the calling component.

## Purpose

The Use Security Story Phone Bar module coordinates three page concerns:

- **Viewport mode:** the action is limited to the mobile content breakpoint.
- **Scroll position:** the metadata row must have moved above the visible site header, while the next rail must remain below the viewport.
- **Header geometry:** the scroll boundary follows the live height of the stuck site header rather than a hard-coded offset.

This creates a one-way reading interval: the bar appears after the reader passes the metadata row and disappears once the next rail or fix card enters the viewport.

## Source And Ownership

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` library. The implementation source is [`use-security-story-phone-bar.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/use-security-story-phone-bar.ts).

In this repository, the hook is part of the frontend application surface; it does not publish a separate runtime service or endpoint. Its behavior is entirely driven by DOM references, breakpoint state, and browser scroll and resize events.

## Architecture Overview

The hook is a small composition layer. It does not calculate element positions itself. Instead, it combines a responsive breakpoint hook, a header measurement hook, and an anchor-range hook.

```mermaid
flowchart LR
    Consumer["Security-story page"] --> Hook["useSecurityStoryPhoneBar"]
    Hook --> Breakpoint["useContentMdUp"]
    Hook --> Header["useHeaderHeight with stuckOnly"]
    Hook --> Anchors["useBetweenAnchors"]
    Breakpoint --> Decision["Mobile content check"]
    Header --> Anchors
    Anchors --> Decision
    Decision --> Result["Boolean visibility result"]
    Result --> Consumer
```

### Responsibilities

| Part | Responsibility | Output Used By |
|---|---|---|
| `useSecurityStoryPhoneBar` | Combines the visibility predicates into one public result | Security-story page or action-bar renderer |
| `useContentMdUp` | Reports whether the content area is at least the medium breakpoint | Mobile-only predicate |
| `useHeaderHeight` | Measures the currently stuck site-header height | Top scroll offset |
| `useBetweenAnchors` | Tracks whether the viewport lies between two referenced anchors | Scroll-position predicate |

## Public API

### `useSecurityStoryPhoneBar`

```typescript
useSecurityStoryPhoneBar({
  metaRef,
  railRef,
}: {
  metaRef: RefObject<HTMLDivElement | null>;
  railRef: RefObject<HTMLDivElement | null>;
}): boolean
```

#### Parameters

| Parameter | Type | Meaning |
|---|---|---|
| `metaRef` | `RefObject<HTMLDivElement \| null>` | Reference to the security-story metadata row. The hook considers this anchor passed when its bottom edge is above the stuck header boundary. |
| `railRef` | `RefObject<HTMLDivElement \| null>` | Reference to the following rail or fix-card region. The hook stops reporting visibility when this anchor reaches the viewport. |

#### Return Value

The hook returns `true` only when all of the following are true:

1. The content breakpoint has resolved.
2. The content area is below the medium breakpoint, meaning it is phone-width content.
3. The metadata row is above the current stuck-header boundary.
4. The rail reference is still below the viewport, or is not mounted yet.

It returns `false` for desktop-sized content, before the metadata row has been passed, after the rail has been reached, or while the breakpoint has not resolved to mobile.

## Visibility Decision

The implementation evaluates the equivalent of:

```text
showPhoneBar = (contentMdUp === false) AND beforeRail
```

`contentMdUp === false` is intentionally strict. An unresolved breakpoint is not treated as mobile, which prevents a first render from displaying the phone bar before responsive state has been established.

```mermaid
flowchart TD
    Start["Hook renders"] --> Breakpoint["Is contentMdUp false?"]
    Breakpoint -->|"No, true or undefined"| Hidden["Return false"]
    Breakpoint -->|"Yes"| Range["Is viewport after metadata and before rail?"]
    Range -->|"No"| Hidden
    Range -->|"Yes"| Shown["Return true"]
```

## Anchor Range Semantics

The `useBetweenAnchors` call receives the references in this order:

```typescript
useBetweenAnchors({
  after: metaRef,
  before: railRef,
  topOffset: headerBottom,
})
```

The resulting `beforeRail` state is true when:

- `metaRef.current` exists and its bottom edge is above `headerBottom`.
- `railRef.current` is either absent or its top edge is below the bottom of the viewport.

Conceptually, the visible interval is:

```mermaid
flowchart TD
    Header["Stuck site header boundary"] --> MetaPassed["Metadata bottom is above boundary"]
    MetaPassed --> PhoneInterval["Phone action interval"]
    PhoneInterval --> RailReached["Rail top enters viewport"]
    RailReached --> BarRemoved["Phone bar remains hidden"]
```

The second condition makes the bar disappear permanently for the remainder of the page flow once the next rail or fix card is reached. It also prevents the bar from covering the article's ending action area.

## Header-Aware Scrolling

The hook calls `useHeaderHeight` with `stuckOnly: true`. This means the offset represents the portion of the site header that remains fixed at the top of the viewport, excluding a hidden header and unrelated announcement-bar height.

The measured value has these characteristics:

- A default first-paint value is available while the site header is not yet measurable.
- When the header is present, its height is updated through resize observation.
- Header visibility changes are observed through style mutations, allowing the offset to become zero while the header is hidden.
- Changes to the offset cause the anchor-range calculation to be reevaluated.

This avoids treating the browser viewport's top edge as the story boundary when the fixed site header would otherwise obscure the metadata row.

## Responsive Behavior

`useContentMdUp` derives its result from the content breakpoint and returns `boolean | undefined` during breakpoint initialization. The phone bar uses the following state table:

| `contentMdUp` | Interpretation | Phone bar |
|---|---|---|
| `undefined` | Breakpoint has not resolved | Hidden |
| `true` | Content is medium-sized or wider | Hidden |
| `false` | Content is phone-width | Controlled by `beforeRail` |

The check is based on content width rather than a direct device user agent. This allows the bar to follow the layout's responsive rules when the page is embedded, resized, or viewed in a narrow desktop window.

## Lifecycle And Event Flow

The hook itself is client-only and depends on browser layout information. The supporting hooks establish their observers and event listeners after mount. Scroll and resize activity is coalesced by `useBetweenAnchors` through `requestAnimationFrame`.

```mermaid
sequenceDiagram
    participant Page as Security-story page
    participant Hook as Phone-bar hook
    participant Header as Header measurement
    participant Range as Anchor-range tracker
    participant Browser as Browser events
    Page->>Hook: Render with metadata and rail refs
    Hook->>Header: Read stuck header height
    Header-->>Hook: Return header offset
    Hook->>Range: Track range with top offset
    Range-->>Hook: Return beforeRail state
    Hook-->>Page: Return visibility boolean
    Browser->>Range: Scroll or resize event
    Range->>Range: Schedule layout check
    Range-->>Hook: Recompute anchor range
    Hook-->>Page: Update visibility boolean
```

## Component Integration

A consuming page should:

1. Attach `metaRef` to the metadata row that precedes the story body or fix content.
2. Attach `railRef` to the rail or fix-card region that marks the end of the phone-bar interval.
3. Call `useSecurityStoryPhoneBar` from a client component.
4. Render the phone action bar only when the returned value is true.

The hook does not create the bar, choose its action, or manage click behavior. Those concerns belong to the security-story phone action-bar component and the page that owns the story layout.

```typescript
const showPhoneBar = useSecurityStoryPhoneBar({
  metaRef,
  railRef,
});

return showPhoneBar ? phoneActionBar : null;
```

The example illustrates the contract only. The actual action-bar element and its props are owned by the consuming page or shared presentation component.

## State And Edge Cases

### Missing Metadata Reference

If `metaRef.current` is not available, `useBetweenAnchors` reports that the page is not within the interval. The hook therefore returns `false` rather than attempting to infer a position.

### Missing Rail Reference

If `railRef.current` is absent, the range tracker treats the upper boundary as unbounded. Once the metadata row has been passed on a phone-width layout, the hook can return `true` until the rail is mounted or the page changes state.

### Breakpoint Initialization

An unresolved breakpoint produces `false` because the hook checks for `contentMdUp === false`. This conservative behavior avoids a transient mobile action during hydration or initial layout measurement.

### Hidden Header

When the site header is hidden, the stuck-header measurement becomes zero. The metadata row then only needs to clear the viewport's top edge to count as passed.

### Desktop Layout

The hook still participates in the component lifecycle on wider layouts, but the final result is always `false`. The range calculation is not sufficient by itself to display the phone bar.

### Repeated Scroll Direction

The hook does not keep a separate "already shown" flag. Its interval semantics make the action disappear after the rail enters the viewport, and scrolling back upward can make the interval true again if the user returns to that section. The page renderer may apply additional product-specific persistence if a one-time action is required.

## Performance And Cleanup

The module is intentionally lightweight:

- It stores no story data and performs no network requests.
- It delegates layout measurement to shared hooks.
- Scroll checks are scheduled through animation frames rather than running synchronously for every scroll event.
- The underlying event listeners, animation frame, resize observer, and mutation observers are cleaned up by their respective hooks when dependencies change or the component unmounts.

## Testing Considerations

Tests for a consumer or for the hook should cover the predicate combinations rather than visual styling:

- Mobile content with metadata above the header and rail below the viewport returns `true`.
- Desktop content returns `false` regardless of anchor positions.
- An unresolved breakpoint returns `false`.
- Metadata still below the header returns `false`.
- A rail at or inside the viewport returns `false`.
- A missing metadata element returns `false`.
- A missing rail element permits the interval after metadata has been passed.
- Header height changes move the metadata threshold with the stuck header.
- Scroll and resize updates cause the result to be recalculated.

## Operational Summary

The Use Security Story Phone Bar module is a presentation-state hook for security-story pages. It combines responsive layout detection with header-aware anchor tracking to expose a safe, mobile-only window for a bottom action bar. Because it returns only a boolean and performs no I/O, it remains reusable across page implementations while keeping action-bar rendering and business behavior outside the hook.
