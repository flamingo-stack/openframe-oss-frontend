# Status Indicator Ui

The Status Indicator Ui module provides a compact, reusable React indicator for displaying one of four operational states: success, pending, error, or missing. It renders a colored circular marker beside a status label and can optionally make the complete indicator an external link. When the surrounding page is in a loading scope, it replaces the status display with an accessible loading skeleton.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, which this frontend consumes at version `0.0.1124` through the configured package preview source.

## Source And Ownership

The implementation is defined in [`status-indicator.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/status-indicator.tsx) in the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes this component as part of its shared UI component surface; the component itself does not contain application-specific data fetching or state management.

## Purpose And Responsibilities

Status Indicator Ui has four responsibilities:

- Present a normalized status value with a color-coded dot and label.
- Preserve a consistent row layout through shared spacing and dot-size classes.
- Provide optional navigation to a related resource in a new browser tab.
- Replace status content with a layout-matched skeleton while the page loading scope is active.

It deliberately does not determine whether a resource is healthy, poll for updates, fetch status data, or translate arbitrary status values. Callers provide the already-resolved status and display label.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Application Caller"] --> Indicator["StatusIndicator"]
    Indicator --> Scope["useLoadingScope"]
    Indicator --> Styles["Shared Size Styles"]
    Indicator --> LinkShim["Next Link Shim"]
    Indicator --> Skeleton["StatusIndicatorSkeleton"]
    Skeleton --> Unified["UnifiedSkeleton"]
    Skeleton --> TextLine["TextLineSkeleton"]
    Indicator --> Output["Status Row"]
    LinkShim --> Output
```

The component is a presentation boundary. Its direct dependencies provide environment-compatible navigation, design-token sizing, loading-state detection, and skeleton primitives. The component combines those dependencies but does not own them.

## Component Surface

### StatusIndicator

`StatusIndicator` is the exported component. Its input shape is:

| Property | Type | Required | Description |
|---|---|---:|---|
| `status` | `'success' \| 'pending' \| 'error' \| 'missing'` | Yes | Determines the dot and label color tokens. |
| `label` | `string` | Yes | Text displayed beside the status dot. |
| `href` | `string` | No | If provided, wraps the indicator in a link that opens in a new tab. |

The `status` field is a closed union. The implementation includes a muted fallback in its internal color resolver, but TypeScript callers cannot pass an unsupported value without bypassing the declared props contract.

### StatusIndicatorSkeleton

`StatusIndicatorSkeleton` is an internal component used only when `useLoadingScope()` reports that the page is loading. It is not part of the exported component surface.

The skeleton mirrors the normal row geometry:

- A circular `UnifiedSkeleton` uses the same medium dot-size class as the live indicator.
- A `TextLineSkeleton` uses the `h6` type and a fixed width of `w-24`.
- The wrapper preserves the same row and gap classes.
- `aria-hidden` keeps placeholder content out of the accessibility tree.

## Status Mapping

The component maps each accepted status to a pair of design-token utility classes:

| Status | Dot token | Label token | Meaning supplied by the caller |
|---|---|---|---|
| `success` | `bg-ods-success` | `text-ods-success` | The associated operation or resource succeeded. |
| `pending` | `bg-ods-warning` | `text-ods-warning` | The associated operation is still in progress. |
| `error` | `bg-ods-error` | `text-ods-error` | The associated operation or resource failed. |
| `missing` | `bg-ods-warning` | `text-ods-warning` | The associated value or resource is absent. |

The `pending` and `missing` states intentionally share warning styling. Their semantic distinction remains in the supplied label and status value rather than in color alone.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive status, label, and optional href"] --> Loading{{"Loading scope active?"}}
    Loading -->|"Yes"| Skeleton["Render loading skeleton"]
    Loading -->|"No"| Resolve["Resolve status color tokens"]
    Resolve --> Row["Build dot and label row"]
    Row --> HasHref{{"href provided?"}}
    HasHref -->|"Yes"| Linked["Wrap row in external link"]
    HasHref -->|"No"| Plain["Return row directly"]
    Skeleton --> Finish["Return rendered indicator"]
    Linked --> Finish
    Plain --> Finish
```

The loading check occurs before status-color resolution. While loading is active, the component does not render the supplied status, label, or link.

## Normal Display Structure

The live indicator is composed of three visual layers:

1. A flex row with centered alignment and a `gap-1.5` spacing utility.
2. A rounded medium-sized dot whose background class comes from the status mapping.
3. A `text-h6` label whose text class comes from the same mapping.

The dot and text use the same semantic color family. This keeps the indicator visually coherent while allowing the label to remain readable as text rather than relying on the dot alone.

```mermaid
flowchart LR
    Row["Status Row"] --> Dot["Medium Circular Dot"]
    Row --> Label["H6 Status Label"]
    Dot --> Background["Background Status Token"]
    Label --> Foreground["Text Status Token"]
```

## Optional Navigation

When `href` is omitted, the row is returned as non-interactive content. When `href` is present, the row is wrapped by the library's Next link shim with the following behavior:

- `target="_blank"` opens the destination in a new browser tab.
- `rel="noopener noreferrer"` prevents the new page from retaining an opener reference and avoids sending referrer information.
- `cursor-pointer` communicates clickability.
- `hover:underline` adds a hover affordance to the linked content.

The component does not validate, normalize, or construct the URL. URL ownership and safety remain with the caller and the link shim's surrounding platform behavior.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant Indicator as StatusIndicator
    participant Scope as Loading Scope
    participant Browser as Browser
    Caller->>Indicator: Provide status, label, and optional href
    Indicator->>Scope: Read current loading state
    alt Loading is active
        Scope-->>Indicator: Loading enabled
        Indicator-->>Caller: Return skeleton
    else Loading is inactive
        Scope-->>Indicator: Loading disabled
        Indicator-->>Caller: Return status row or linked status row
        Caller->>Browser: Activate linked row when clicked
        Browser->>Browser: Open target in a new tab
    end
```

## Loading Behavior

Status Indicator Ui participates in the shared loading-scope pattern through `useLoadingScope`. This creates a stable layout transition for pages that render the component before status data is ready:

1. The component reads the current loading scope.
2. If the scope is active, it returns `StatusIndicatorSkeleton` immediately.
3. If the scope is inactive, it resolves the supplied status and renders the live row.
4. The skeleton and live row share the same row and dot classes, minimizing layout shift when the content becomes available.

Because the loading decision is scope-based, callers do not need to add a separate `loading` prop to the component. The surrounding page or provider controls the loading context.

## Dependency Relationships

```mermaid
flowchart TD
    Component["StatusIndicator"] --> LoadingHook["useLoadingScope"]
    Component --> SizeToken["DOT_SIZE.md"]
    Component --> Navigation["Next Link Shim"]
    Component --> SkeletonParts["Unified Skeleton Primitives"]
    LoadingHook --> LoadingContext["Page Loading Scope"]
    SizeToken --> DotGeometry["Medium Rounded Dot"]
    Navigation --> ExternalDestination["Related Resource"]
    SkeletonParts --> LoadingPlaceholder["Accessible Placeholder Row"]
```

The component's dependency direction is intentionally one-way: shared infrastructure supplies behavior and styling primitives, while Status Indicator Ui assembles them into a domain-neutral status presentation.

## Accessibility And Interaction

- The loading placeholder is marked `aria-hidden`, so assistive technology does not announce decorative skeleton content.
- The live label is rendered as visible text, so status is not communicated only through color.
- Linked indicators use a keyboard-capable link supplied by the navigation shim rather than a clickable non-semantic container.
- New-tab links include `noopener noreferrer`.
- The component does not add an explicit ARIA status role or live region. Callers should provide an informative `label` and decide whether surrounding page semantics require additional announcements.

## Usage Considerations

When integrating Status Indicator Ui:

- Pass a stable, user-facing label rather than an internal status code.
- Use `missing` when the resource is absent and `pending` when work is still in progress; both render with warning styling.
- Provide `href` only when the indicator itself should navigate to a related resource.
- Ensure the loading scope is configured at the page or feature boundary if the indicator should display its skeleton before data resolution.
- Do not depend on color as the only status signal. The label should communicate the state in text.

A representative call site has the following shape. The exact import path should be taken from the application's configured OpenFrame OSS Library exports.

```tsx
<StatusIndicator status="success" label="Connected" />
<StatusIndicator status="pending" label="Syncing" />
<StatusIndicator status="error" label="Connection failed" href="/details" />
<StatusIndicator status="missing" label="Not configured" />
```

## Failure And Edge Cases

- An unsupported status passed through an untyped boundary falls back to muted dot and text classes in the internal resolver.
- An empty label remains a valid string at runtime but produces a dot without meaningful visible status text. Callers should avoid empty labels.
- A truthy `href` activates link rendering. URL parsing and route existence are not handled by this component.
- During loading, even a supplied `href` is not rendered because the skeleton branch returns first.
- The component has no asynchronous work and therefore cannot itself represent request errors beyond the caller-provided `error` status.

## Maintenance Notes

Changes to this module should preserve the following contracts:

- Keep the status union and mapping synchronized so each accepted state has a deliberate visual treatment.
- Preserve shared row and dot classes across live and skeleton states to avoid layout shifts.
- Keep external-link security attributes when changing navigation behavior.
- Maintain visible text for every live status so the component remains understandable without color perception.
- Treat `StatusIndicatorSkeleton` as an implementation detail unless the library intentionally expands the public API.

## Related Shared Concepts

Status Indicator Ui is adjacent to other shared UI primitives such as status badges, status lines, loading scopes, and unified skeletons. Those modules may provide richer presentation or different interaction patterns, but Status Indicator Ui remains focused on a single compact dot-and-label row with optional navigation.
