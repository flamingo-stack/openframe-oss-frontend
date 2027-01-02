# Security Story Record Link

The Security Story Record Link module provides the inline link used when a security story names a record, such as a person or product. It keeps the story presentation small while delegating destination resolution and navigation behavior to the shared content-card navigation system.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by the web application. The source implementation is available in [the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-record-link.tsx).

## Purpose and Scope

Security stories often mention records that have their own pages or host-specific navigation rules. `StoryRecordLink` turns that mention into a styled link without hard-coding a route. It is responsible for:

- Accepting the visible record name and the record identity needed for navigation.
- Asking `useContentCardLink` to resolve the record destination.
- Passing the resolved link behavior to the shared Next-compatible link shim.
- Applying the security-story inline-link style.
- Rendering the supplied name as the link label.

It does not fetch record data, render a complete security-story card, or define the route format for a record. Those concerns remain in the shared navigation and content-resolution utilities.

## Component Contract

### Component Identity

- **Component:** `StoryRecordLink`
- **Source:** `openframe-frontend-core/src/components/shared/security-story/security-story-record-link.tsx`
- **Execution model:** Client component
- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Primary role:** Inline navigation from security-story prose to a named record

### Props

The component accepts a required `name` and the record fields selected from the argument contract of `useContentCardLink`:

| Prop | Type | Description |
|---|---|---|
| `name` | `string` | Text displayed to the reader and used as the link content. |
| `type` | `string` | Record type used during content URL resolution. |
| `slug` | `string` | Record slug used to identify the destination. |
| `url` | `string \| null \| undefined` | Server-provided record address. A missing address is permitted by the shared resolver. |

The component destructures `name` from the props and forwards `type`, `slug`, and `url` as the `record` object. This preserves the navigation contract without exposing unrelated resolver arguments at the story component boundary.

## Architecture Overview

`StoryRecordLink` is a presentation adapter around the shared content-card navigation hook. The hook combines the current chat runtime, content URL resolution, link attributes, and click handling into one object that can be spread onto the link shim.

```mermaid
flowchart LR
    StoryRecordLink["StoryRecordLink"] -->|"record identity"| UseContentCardLink["useContentCardLink"]
    UseContentCardLink -->|"runtime URL composer and record fields"| ResolveContentHref["resolveContentHref"]
    UseContentCardLink -->|"resolved href and target platform"| UseEntityCardLink["useEntityCardLink"]
    UseContentCardLink -->|"click event and navigation target"| ExecuteNavigation["executeNavigation"]
    StoryRecordLink -->|"resolved props and inline class"| LinkShim["Next-compatible Link shim"]
    LinkShim -->|"reader activation"| ExecuteNavigation
```

The component itself has no route table. This is important in embedded or host-controlled deployments: the same story link can use the navigation policy supplied by the runtime rather than assuming that every record lives in the current application.

## Rendering Flow

At render time, the component performs a short sequence of transformations:

1. Receive `name`, `type`, `slug`, and `url`.
2. Pass the record fields to `useContentCardLink`.
3. Let the hook read the chat runtime and call `resolveContentHref`.
4. Receive link properties, including the destination and an event handler.
5. Render the link shim with those properties and `INLINE_LINK_CLASS`.
6. Render `name` as the only visible child.

```mermaid
sequenceDiagram
    participant Story as StoryRecordLink
    participant Hook as useContentCardLink
    participant Runtime as Chat Runtime
    participant Resolver as resolveContentHref
    participant LinkShim as Link Shim
    participant Navigation as executeNavigation
    Story->>Hook: Pass type, slug, and url
    Hook->>Runtime: Read current runtime
    Hook->>Resolver: Resolve record destination
    Resolver-->>Hook: Return href and target platform
    Hook-->>Story: Return link props and click handler
    Story->>LinkShim: Render name with link props and inline class
    LinkShim->>Navigation: Handle click when not prevented
    Navigation-->>LinkShim: Apply host-aware navigation
```

## Navigation Behavior

The navigation behavior is intentionally split between destination resolution and click execution.

### Destination Resolution

`useContentCardLink` calls `resolveContentHref` with the runtime's `composeContentUrl` capability and the record fields. The resolver produces the destination information used by the link, including the resolved `href` and a `targetPlatform` value when the host needs to distinguish platforms or destinations.

The record's `url` is passed through as server-provided addressing information. The component does not normalize, concatenate, or validate it locally. That keeps URL policy centralized and ensures that record links behave consistently with content cards elsewhere in the application.

### Link Attributes

The hook passes the resolved destination to `useEntityCardLink`. That utility supplies the link properties appropriate for the destination, such as the target and relationship behavior when applicable. `StoryRecordLink` spreads those properties onto the link shim rather than reconstructing them.

### Click Handling

The hook installs an `onClick` handler that checks `event.defaultPrevented`. If another handler has already canceled the event, navigation is skipped. Otherwise, the handler calls `executeNavigation` with the runtime, resolved href, and target platform.

This allows the link to participate in host-specific navigation rules while retaining normal event semantics. The story component does not decide whether the destination opens in place or on another site.

## Component Interaction Details

```mermaid
flowchart TD
    Input["Story record name and identity"] --> Props["name, type, slug, url"]
    Props --> Hook["useContentCardLink"]
    Hook --> Runtime["Current chat runtime"]
    Hook --> Href["Resolved href"]
    Hook --> Platform["Target platform"]
    Hook --> Attributes["Shared link attributes"]
    Hook --> Handler["Navigation click handler"]
    Href --> Output["Rendered inline record link"]
    Platform --> Output
    Attributes --> Output
    Handler --> Output
    Output -->|"click not prevented"| HostNavigation["Host-aware navigation"]
```

The visible output is deliberately minimal. The user sees the record name, while the shared hook carries the behavior required by the hosting environment.

## Styling and Accessibility Considerations

`INLINE_LINK_CLASS` is imported from the security-story copy utility and applied directly to the link. The component does not add a second visual wrapper or alter the provided name. Consequently:

- The record name remains the accessible link text.
- Styling stays consistent with other inline links in security-story content.
- Presentation changes can be made through the shared security-story style constant rather than in every caller.
- The component does not add an icon, tooltip, loading state, or fallback label.

Callers should provide a meaningful `name`. Because the name is the only rendered child, an empty or ambiguous name would produce an ineffective link even if navigation resolves correctly.

## Runtime and Integration Requirements

The component expects the shared content-card navigation environment to be available. In particular, `useContentCardLink` reads the chat runtime through `useChatRuntime`. The runtime may provide a `composeContentUrl` function that affects how record destinations are composed.

When the component is used in a host that does not provide a custom composer, the shared resolver remains responsible for its fallback behavior. `StoryRecordLink` should not be changed to duplicate that fallback logic.

The component is marked as a client component because its navigation hook reads runtime state and installs a browser click handler. It therefore belongs in a client-rendered path wherever it is consumed.

## Data and Control Boundaries

| Boundary | Responsibility | Owned By |
|---|---|---|
| Story content to link | Provide readable name and record identity | Security-story caller |
| Record identity to destination | Compose or resolve a content URL | `resolveContentHref` |
| Destination to link attributes | Determine link target and relationship behavior | `useEntityCardLink` |
| Click to navigation | Apply runtime and host navigation policy | `executeNavigation` |
| Link presentation | Apply inline security-story styling | `INLINE_LINK_CLASS` |

This separation prevents the Security Story Record Link module from becoming coupled to a particular record type, route schema, or hosting surface.

## Failure Modes and Edge Cases

### Missing Record Address

The `url` prop allows `null` and `undefined`, matching the shared resolver's contract. The component still delegates resolution to `useContentCardLink`; it does not invent a destination or render a separate error state.

### Prevented Click

If a preceding event handler calls `preventDefault`, the hook's click handler does not invoke `executeNavigation`. This preserves event composition for callers that need to intercept navigation.

### Host-Specific Destination

A resolved `targetPlatform` can cause navigation to follow a host or platform-specific path. The component forwards the hook's result and does not force same-origin behavior.

### Runtime-Dependent Resolution

Because destination composition can depend on the current runtime, the same record identity can resolve differently in different hosts. Consumers should treat the hook result as authoritative rather than deriving an href independently.

## Maintenance Guidance

When changing this module:

1. Preserve the `name`, `type`, `slug`, and `url` contract unless the shared `useContentCardLink` contract changes as well.
2. Continue forwarding navigation props from the hook to the link shim.
3. Keep `defaultPrevented` handling in the shared hook rather than duplicating click policy in this component.
4. Avoid adding route construction or host detection to the story component.
5. Keep the visible link text meaningful because it is also the primary accessible name.
6. Update the shared security-story style source if the inline presentation needs to change globally.

## Testing Considerations

Tests for consumers of this component should verify behavior at the public boundary:

- The supplied `name` is rendered as the link content.
- `type`, `slug`, and `url` reach the shared content-link hook.
- Link properties returned by the hook are forwarded to the link shim.
- The inline security-story class is applied.
- A prevented click does not trigger navigation.
- An ordinary click delegates navigation to the shared navigation path.

Destination composition, target-platform rules, and host navigation should be tested with the corresponding shared utilities rather than reimplemented in Security Story Record Link tests.

## Summary

Security Story Record Link is a deliberately thin integration component. It turns a named security-story record into a styled, accessible inline link while relying on shared OpenFrame navigation infrastructure for URL composition, link attributes, runtime awareness, and click behavior. Its main design guarantee is that story content remains independent of the host application's route structure.