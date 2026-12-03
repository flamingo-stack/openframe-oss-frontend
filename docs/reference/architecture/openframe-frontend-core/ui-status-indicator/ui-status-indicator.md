# Ui Status Indicator

The Ui Status Indicator module provides a compact, reusable status display for OpenFrame interfaces. It renders a colored dot beside a status label and can optionally make the complete indicator an external link. When the surrounding page is in a loading scope, it replaces the live indicator with a layout-preserving skeleton.

The module is implemented by `StatusIndicator` in the shared OpenFrame frontend library. The source file is [status-indicator.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/status-indicator.tsx).

## Module Scope

The Ui Status Indicator module contains one public component:

| Component | Responsibility |
| --- | --- |
| `StatusIndicator` | Displays a status dot and label, optionally wrapped in a new-tab link, or renders a loading skeleton when the loading scope is active. |

The module does not fetch data, own status state, perform navigation internally, or subscribe to a transport. Callers provide the already-resolved status, label, and optional destination.

## Architecture Overview

`StatusIndicator` is a presentation component assembled from shared frontend primitives. Its behavior is controlled by the loading-scope context and its visual output is built from shared size tokens, skeleton components, and the link shim.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> Indicator["StatusIndicator"]
    Indicator --> Loading["useLoadingScope"]
    Indicator --> Styles["DOT_SIZE.md And Utility Classes"]
    Indicator --> LinkShim["Next Link Shim"]
    Indicator --> Skeleton["StatusIndicatorSkeleton"]
    Skeleton --> Unified["UnifiedSkeleton"]
    Skeleton --> Text["TextLineSkeleton"]
```

The dependency names above describe the roles used by the implementation. The dot size comes from `styles/component-sizes`, loading primitives come from `ui/loading/unified-skeleton`, loading state comes from `ui/loading-scope`, and navigation uses the library's `next-link` embed shim.

## Public Component

### `StatusIndicator`

`StatusIndicator` accepts the following inputs:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `status` | `'success' \| 'pending' \| 'error' \| 'missing'` | Yes | Determines the dot and label color. |
| `label` | `string` | Yes | Text rendered beside the dot. |
| `href` | `string` | No | When truthy, makes the complete indicator an external link opened in a new tab. |

The props interface is local to the source module rather than exported as a separate public type. Consumers normally use the component's inferred call signature through the library package.

## Status Presentation

The component maps each supported status to a semantic ODS color token:

| Status | Dot token | Label token | Intended meaning |
| --- | --- | --- | --- |
| `success` | `bg-ods-success` | `text-ods-success` | The reported condition is healthy or complete. |
| `pending` | `bg-ods-warning` | `text-ods-warning` | The condition is still being evaluated or completed. |
| `error` | `bg-ods-error` | `text-ods-error` | The condition failed or is unhealthy. |
| `missing` | `bg-ods-warning` | `text-ods-warning` | Expected information or capability is unavailable. |

The implementation returns both background and text utility classes from one mapping, then splits the result into the dot class and label class. A defensive default maps unexpected values to muted text. With the declared TypeScript union, normal callers cannot pass an unexpected value without bypassing type checking.

```mermaid
flowchart LR
    Status["Status Value"] --> Resolve["Resolve Semantic Color"]
    Resolve --> Dot["Background Utility On Dot"]
    Resolve --> Label["Text Utility On Label"]
    Dot --> Render["Rendered Indicator"]
    Label --> Render
```

## Rendering Behavior

The component follows a short-circuit rendering sequence:

```mermaid
flowchart TD
    Start["Receive StatusIndicator Props"] --> Scope["Loading Scope Active?"]
    Scope -->|"Yes"| LoadingView["Render StatusIndicatorSkeleton"]
    Scope -->|"No"| Color["Resolve Dot And Label Colors"]
    Color --> Build["Build Dot And Label Row"]
    Build --> Destination["Href Provided?"]
    Destination -->|"Yes"| External["Wrap Row In New-Tab Link"]
    Destination -->|"No"| Plain["Return Row"]
    LoadingView --> Finish["Return UI"]
    External --> Finish
    Plain --> Finish
```

### Normal State

In the normal state, the component renders:

- A flex row with centered items and a small gap.
- A circular dot whose size is supplied by the shared medium dot-size token.
- A label using the shared `text-h6` typography utility.
- A semantic status color on both the dot and label.

The dot has no text of its own. The label is therefore the visible status description and should be meaningful without relying only on color.

### Linked State

When `href` is truthy, the row is wrapped with the library's `Link` shim and receives:

- `target="_blank"` to open the destination in a new tab.
- `rel="noopener noreferrer"` to prevent the new page from retaining an opener reference and to avoid sending the referrer.
- A pointer cursor and underline-on-hover styling.

The link wrapper surrounds the complete row, so the dot and label share one interactive target. An empty string is falsy and therefore behaves like no link.

### Loading State

`useLoadingScope()` is checked before status color resolution. If it reports an active loading scope, the component ignores the supplied status, label, and destination and renders `StatusIndicatorSkeleton` instead.

The skeleton preserves the indicator's horizontal geometry:

- `UnifiedSkeleton` renders a circular placeholder using the same dot-size class.
- `TextLineSkeleton` renders an `h6`-sized placeholder with a fixed width of `w-24`.
- The skeleton container uses the same row class as the live indicator.
- `aria-hidden` keeps decorative loading content out of the accessibility tree.

This allows a page-level loading state to reserve approximately the same space as the eventual status value without exposing stale status text.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as "Parent View"
    participant Indicator as "StatusIndicator"
    participant Scope as "Loading Scope"
    participant UI as "Rendered UI"

    Parent->>Indicator: "Pass status, label, and optional href"
    Indicator->>Scope: "Read loading scope"
    alt loading scope is active
        Scope-->>Indicator: "true"
        Indicator-->>UI: "Render circular and text skeletons"
    else loading scope is inactive
        Scope-->>Indicator: "false"
        Indicator-->>UI: "Render colored dot and label"
        opt href is provided
            Indicator-->>UI: "Wrap row as a new-tab link"
        end
    end
```

## Layout And Styling Contracts

The implementation defines two shared local class fragments:

| Class fragment | Contract |
| --- | --- |
| `ROW_CLASS` | `flex items-center gap-1.5`; used by both live and loading output so their alignment remains consistent. |
| `DOT_CLASS` | Shared medium dot size plus `rounded-full`; used by both the live dot and circular skeleton. |

The status mapping intentionally uses semantic ODS color utilities rather than hard-coded color values. This lets the host application's design system control the actual color while keeping status meaning consistent across surfaces.

## Data And Control Flow

The component has no asynchronous flow. Its complete input-to-output path is synchronous during render:

```mermaid
flowchart LR
    Props["Caller Props"] --> ScopeCheck["Read Loading Scope"]
    ScopeCheck --> SkeletonPath["Loading Skeleton"]
    ScopeCheck --> StatusPath["Status Mapping"]
    StatusPath --> Content["Dot And Label Content"]
    Content --> LinkCheck["Truthy Href?"]
    LinkCheck --> LinkedContent["External Link Row"]
    LinkCheck --> PlainContent["Plain Row"]
```

No status changes are produced by the module. If a status changes over time, the parent is responsible for re-rendering the component with new props.

## Accessibility Considerations

The component provides useful baseline behavior through its structure and link attributes:

- The label remains visible text rather than communicating state only through the dot color.
- The loading skeleton is marked `aria-hidden` because it is decorative placeholder content.
- A linked indicator uses `rel="noopener noreferrer"` with a new-tab target.
- Consumers should provide a label that explains the state in text, especially for `pending`, `error`, and `missing` states.
- The implementation does not add an explicit ARIA role, live region, or status announcement. A caller that needs dynamic announcements must provide that behavior at a higher level.

## Usage Pattern

A caller supplies a semantic status and a human-readable label. The optional destination should be used only when the status row should lead to a related page or record.

```tsx
<StatusIndicator status="success" label="Connected" />

<StatusIndicator
  status="pending"
  label="Waiting for agent"
  href="/devices/example"
/>
```

The examples show the component contract only. Destination ownership, route validity, and any data-loading logic remain responsibilities of the caller.

## Testing And Maintenance Guidance

When changing this module, verify the following behavior:

1. Each supported status maps to the intended dot and label token.
2. `success`, `pending`, `error`, and `missing` remain distinguishable in text and color.
3. A truthy `href` wraps the complete row and preserves the secure new-tab attributes.
4. No `href` produces a non-linked row.
5. An active loading scope renders the skeleton instead of live status content.
6. The live row and skeleton retain matching alignment and dot sizing.
7. Unexpected runtime status values remain muted rather than causing a render failure.
8. The skeleton remains hidden from assistive technology.

The most important maintenance constraint is consistency between the live indicator and its skeleton. Changes to row spacing or dot sizing should normally be applied through the shared class fragments so both rendering paths remain aligned.

## Runtime Dependencies

The Ui Status Indicator module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Its direct implementation dependencies are local modules within that library:

- `../../embed-shims/next-link` for link rendering.
- `../../styles/component-sizes` for `DOT_SIZE.md`.
- `../loading/unified-skeleton` for `UnifiedSkeleton` and `TextLineSkeleton`.
- `./loading-scope` for `useLoadingScope`.

The component itself does not depend on NATS, GraphQL, REST endpoints, or browser storage. Those concerns may exist in the parent feature that supplies its props, but they are outside this module's responsibility.

## Summary

Ui Status Indicator is a small presentation boundary between feature state and visual status feedback. It centralizes semantic status colors, keeps linked and unlinked status rows consistent, and provides a geometry-preserving loading representation. The component is intentionally stateless: callers resolve the status and destination, while the module handles rendering, loading substitution, and link safety.
