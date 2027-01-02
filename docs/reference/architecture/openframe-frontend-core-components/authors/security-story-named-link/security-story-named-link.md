# Security Story Named Link

The Security Story Named Link module renders a story-related name as either an inline site link or plain text. It is implemented by the OpenFrame Frontend Core library and is consumed by applications through the library's security-story component set.

The component is intentionally small: it normalizes the supplied destination through the shared `safeHref` utility, applies the shared security-story inline-link class when a usable destination remains, and otherwise preserves the name without creating a link.

## Purpose

Security-story pages often display named references such as a CVE or a recap. A reference may have a destination in one record and no destination in another. `StoryNamedLink` provides one rendering contract for both cases:

- A valid, usable URL produces an inline site link.
- A missing or rejected URL produces the name as text.
- The displayed name is retained in either branch.
- Link presentation is standardized through `INLINE_LINK_CLASS`.

The implementation is defined in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-named-link.tsx).

## Position in the Security Story System

The Security Story Named Link module belongs to the shared security-story component family. It is a leaf presentation component rather than a data-fetching or navigation-policy component. Its callers provide the display name and optional destination, while shared utilities determine whether the destination is safe to pass to the link adapter.

```mermaid
flowchart LR
    StoryPage["Security Story Page"] --> NamedLink["StoryNamedLink"]
    NamedLink --> SafeHref["safeHref"]
    NamedLink --> InlineClass["INLINE_LINK_CLASS"]
    NamedLink --> LinkAdapter["Next Link Adapter"]
    SafeHref --> Decision{{"Usable Destination?"}}
    Decision -->|"Yes"| LinkAdapter
    Decision -->|"No"| PlainName["Plain Name Text"]
```

The component does not own story loading, URL construction, CVE resolution, or page routing. Those responsibilities remain with the surrounding security-story components and utilities.

## Component API

`StoryNamedLink` is a named function component with an inline props object:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Text displayed to the user in both rendering branches. |
| `url` | `string \| null` | Yes | Candidate destination. It is passed to `safeHref` before rendering. |

The component has no local state, effects, event handlers, asynchronous work, or error boundary. Its output is derived entirely from the two props and the result of `safeHref`.

## Rendering Behavior

The render decision follows a simple normalization-first flow:

1. Receive `name` and `url`.
2. Call `safeHref(url)` and store the result as `href`.
3. If `href` is truthy, render the name inside the shared `Link` adapter.
4. If `href` is falsy, render the name directly without an anchor.

```mermaid
flowchart TD
    Input["name and url props"] --> Normalize["Call safeHref(url)"]
    Normalize --> HasHref{{"href is truthy?"}}
    HasHref -->|"Yes"| Linked["Render Link with name"]
    HasHref -->|"No"| Unlinked["Render name as text"]
    Linked --> ClassName["Apply INLINE_LINK_CLASS"]
    Linked --> Destination["Use normalized href"]
```

### Linked Branch

When `safeHref(url)` returns a truthy value, the component renders:

- The imported `Link` adapter from `embed-shims/next-link`.
- `className={INLINE_LINK_CLASS}` for consistent inline security-story styling.
- `href={href}` using the normalized destination, not the raw input.
- `name` as the link content.

The adapter abstraction keeps the component compatible with the host application's link implementation without coupling this module directly to a page-level router.

### Plain-Text Branch

When `safeHref(url)` returns a falsy value, the component returns the name in a fragment. This avoids creating a link for an absent or unusable destination while keeping the visible content available to the reader.

The fallback does not render an empty link, a placeholder URL, or an error message. It is therefore suitable for partially populated story metadata.

## Dependency Responsibilities

| Dependency | Role in this module |
| --- | --- |
| `../../../embed-shims/next-link` | Supplies the host-compatible `Link` component used only when a safe destination exists. |
| `../../../utils/security-story-copy` | Supplies `INLINE_LINK_CLASS`, the shared class for inline security-story links. |
| `../../chat/utils/compact-card-classes` | Supplies `safeHref`, which normalizes or rejects the candidate URL before it reaches the link component. |

These dependencies are used at render time. No network service, NATS subject, browser storage, or application context is accessed by `StoryNamedLink` directly.

## Data and Trust Boundaries

The `url` prop is an input boundary between story data and navigation markup. The component does not send the raw value to `Link`; it first delegates to `safeHref`. This ordering is important because the link branch is reachable only after URL normalization or validation has produced a truthy result.

```mermaid
sequenceDiagram
    participant Parent as Story Consumer
    participant Named as StoryNamedLink
    participant Guard as safeHref
    participant Adapter as Link Adapter
    Parent->>Named: Provide name and url
    Named->>Guard: Normalize candidate URL
    alt Usable destination
        Guard-->>Named: Return href
        Named->>Adapter: Render class, href, and name
        Adapter-->>Parent: Render linked name
    else Missing or rejected destination
        Guard-->>Named: Return falsy result
        Named-->>Parent: Render name as text
    end
```

The component itself should not be treated as a URL builder. Callers should provide the destination associated with the story record, and the shared URL utility remains the single place responsible for deciding whether that value can be used as a link destination.

## Example Usage

The following example illustrates both supported input states. It uses the public component contract and does not assume a particular security-story page implementation.

```tsx
import { StoryNamedLink } from './security-story-named-link';

export function StoryReference() {
  return (
    <p>
      <StoryNamedLink name="CVE-2025-0001" url="/security-stories/cve-2025-0001" />
      <StoryNamedLink name="Unresolved Reference" url={null} />
    </p>
  );
}
```

In the first instance, the result depends on `safeHref` accepting the supplied path. In the second instance, the name is rendered without a destination because the input is `null`.

## Architectural Characteristics

### Presentation Only

`StoryNamedLink` is a pure presentation boundary. It does not fetch story data, calculate story facts, or decide which reference should be shown. This makes it reusable across story cards, detail pages, recap views, and other consumers that already have a name and candidate URL.

### Shared Styling

The component does not define local styling. The `INLINE_LINK_CLASS` constant centralizes the visual treatment of inline links across the security-story experience and prevents individual consumers from duplicating class names.

### Host-Compatible Navigation

The imported link comes from the embed shim rather than directly from a framework package. As a result, navigation behavior is supplied by the hosting application or embedding environment, while this component retains a stable rendering interface.

### Safe Degradation

A missing destination is a normal state, not an exceptional state. The plain-text fallback preserves the story's readable name and avoids exposing a non-functional interaction.

## Process Contract

The component's effective contract can be summarized as follows:

```mermaid
stateDiagram-v2
    [*] --> CandidateReceived
    CandidateReceived --> DestinationChecked
    DestinationChecked --> LinkedName: safeHref returns href
    DestinationChecked --> PlainName: safeHref returns falsy
    LinkedName --> [*]
    PlainName --> [*]
```

The state model has no retry, loading, or failure state because all work is synchronous and local to rendering.

## Testing Considerations

Tests for this module should focus on observable output and the boundary with `safeHref`:

- A truthy normalized destination renders the supplied name through the link adapter.
- The linked branch receives the normalized destination rather than the original raw value.
- The linked branch receives `INLINE_LINK_CLASS`.
- A `null` URL renders the name without a link.
- A rejected or otherwise falsy result from `safeHref` also renders the name without a link.
- The same `name` is visible in both branches.
- No link is created when there is no usable destination.

Because the component has no state or side effects, tests do not need timers, network mocks, NATS fixtures, or browser storage setup. A focused render test with a controlled `safeHref` boundary is sufficient for the component-level contract.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Continue passing candidate URLs through `safeHref` before rendering a link.
2. Continue using the shared `Link` adapter instead of introducing a separate navigation implementation.
3. Keep `INLINE_LINK_CLASS` as the source of inline-link styling.
4. Preserve the plain-name fallback for missing or unusable destinations.
5. Keep the component free of data fetching and story-specific business logic.

Changes to URL acceptance rules belong with `safeHref`; changes to shared visual treatment belong with `INLINE_LINK_CLASS`; changes to host navigation belong with the link shim. Keeping those responsibilities separate prevents this small component from becoming a second URL policy or routing layer.

## Summary

Security Story Named Link is a compact adapter between security-story metadata and safe inline navigation. It accepts a required name and nullable URL, validates the candidate through `safeHref`, renders a styled host-compatible link when possible, and otherwise renders readable plain text. Its narrow contract makes it a dependable building block for security-story interfaces while leaving data, routing, URL policy, and styling ownership with their respective shared modules.
