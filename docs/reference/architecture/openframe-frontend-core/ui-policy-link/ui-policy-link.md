# Ui Policy Link

The Ui Policy Link module provides a small, reusable link component for policy destinations such as Terms of Service and Privacy notices embedded in consent or agreement copy. It standardizes visual treatment, opens policy pages in a separate tab, preserves the originating page, and prevents the surrounding consent control from being toggled when the link is activated.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application.

## Purpose and Scope

The Ui Policy Link module addresses a narrow interaction problem in consent interfaces:

- Render policy text as a consistently styled link.
- Support two presentation tones: an accent treatment for consent rows and a quieter secondary treatment for agreement copy.
- Open the destination in a new browser tab.
- Apply `noopener noreferrer` for safer cross-window navigation.
- Stop click propagation so a link inside a checkbox label does not change the checkbox state.

The component does not fetch policy content, resolve policy routes, manage consent state, or validate the destination URL. Those responsibilities remain with the calling application and the policy page.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `PolicyLink` | React component | Renders a styled, external-tab policy link that isolates its click from an ancestor control. |

The implementation is defined in [`policy-link.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/policy-link.tsx) in the OpenFrame frontend core library.

## Architecture Overview

Ui Policy Link is a presentation-level component at the boundary between application consent copy and the shared frontend UI library. The application supplies the destination, optional tone, and link content. The component delegates link behavior to the library's framework navigation shim and class-name utility.

```mermaid
flowchart LR
    App["Application Consent Copy"] --> PolicyLink["PolicyLink"]
    PolicyLink --> LinkShim["Next Link Shim"]
    PolicyLink --> ClassNames["Class Name Utility"]
    LinkShim --> Browser["Browser Navigation"]
    Browser --> PolicyPage["Policy Page"]
```

### Dependency Roles

| Dependency | Role in Ui Policy Link |
| --- | --- |
| React `ReactNode` type | Describes the arbitrary content rendered between the link boundaries. |
| `../../embed-shims/next-link` | Provides the shared link abstraction used for navigation. |
| `../../utils/cn` | Combines the selected tone class with the link's class name props. |
| Browser link behavior | Opens the destination in a new tab and applies the configured security relationship. |

## Public Interface

`PolicyLink` accepts a compact props object:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `href` | `string` | Required | Destination of the policy page. |
| `tone` | `'accent' \| 'secondary'` | `'accent'` | Selects the visual treatment. |
| `children` | `ReactNode` | Required | Visible policy label or composed link content. |

A conceptual usage shape is shown below. The example is illustrative and intentionally leaves route selection to the host application.

```tsx
<PolicyLink href="/privacy">Privacy Policy</PolicyLink>
```

The component also supports the quieter treatment:

```tsx
<PolicyLink href="/terms" tone="secondary">
  Terms of Service
</PolicyLink>
```

## Visual Behavior

The `tone` prop selects one of two fixed class bundles:

| Tone | Intended context | Behavior |
| --- | --- | --- |
| `accent` | Consent rows and prominent policy references | Uses the platform accent color, underline, underline offset, and a dimmed hover color. |
| `secondary` | Quiet sign-up agreement copy | Uses secondary text color and a plain underline without the accent hover treatment. |

The default is `accent`, which makes the component suitable for the common case without requiring an additional prop.

## Interaction Behavior

The component renders a link configured with the following interaction contract:

1. The browser opens `href` in a new tab because `target` is `_blank`.
2. `rel="noopener noreferrer"` limits access from the destination page to the originating window and omits referrer information according to browser behavior.
3. The click handler calls `stopPropagation()`.
4. Ancestor click handlers, including checkbox-label handlers, do not receive the link click.
5. The link's visible children remain independent from the surrounding consent control.

```mermaid
sequenceDiagram
    participant User
    participant PolicyLink
    participant Ancestor
    participant Browser
    participant PolicyPage
    User->>PolicyLink: Click policy text
    PolicyLink->>PolicyLink: Stop event propagation
    PolicyLink-->>Ancestor: No bubbling click
    PolicyLink->>Browser: Open href in a new tab
    Browser->>PolicyPage: Request policy destination
    PolicyPage-->>User: Display policy content
```

## Consent-Row Event Isolation

The most important behavioral detail is event isolation. A `PolicyLink` may appear inside text that is itself part of a clickable checkbox label. Without propagation control, clicking the policy text could also toggle the checkbox. The component prevents that side effect while preserving normal navigation.

```mermaid
flowchart TD
    Start["User clicks policy link"] --> Stop["PolicyLink stops propagation"]
    Stop --> Navigate["Browser opens policy destination"]
    Stop --> Ancestor["Ancestor consent control does not receive click"]
    Ancestor --> Stable["Checkbox state remains unchanged"]
```

This behavior deliberately separates two actions:

- **Read the policy:** activate the link and open the policy page.
- **Give consent:** activate the surrounding control itself.

## Rendering and Data Flow

Ui Policy Link is stateless. It does not retain local state or transform the policy destination. Data flows from the caller to the rendered link as follows:

```mermaid
flowchart TD
    Props["href, tone, children"] --> ToneLookup["Select tone class"]
    ToneLookup --> ClassMerge["Merge class names"]
    Props --> LinkAttributes["Build link attributes"]
    ClassMerge --> Render["Render PolicyLink"]
    LinkAttributes --> Render
    Render --> UserAction["User activates link"]
    UserAction --> Propagation["Stop propagation"]
    UserAction --> NewTab["Open destination in new tab"]
```

The component has no asynchronous path, loading state, error state, or retry behavior. If the policy destination is unavailable, the resulting navigation problem belongs to the destination page or the host application.

## Implementation Details

The implementation uses a client component declaration because the link needs a browser event handler. Its implementation can be summarized as follows:

- Declare the two tone class bundles in a constant map.
- Destructure `href`, `tone`, and `children`, assigning `accent` when `tone` is omitted.
- Pass the selected class bundle through `cn`.
- Render the shared `Link` abstraction with `_blank`, `noopener noreferrer`, and a propagation-stopping click handler.
- Render `children` unchanged as the link content.

The component does not add a wrapper element. This keeps it suitable for inline consent sentences and avoids changing the surrounding layout.

## Accessibility and Security Considerations

### Keyboard and Semantic Behavior

Because the component renders a link through the shared link abstraction, it retains native link semantics and can be reached through normal keyboard navigation. Callers should provide meaningful child text rather than relying on visual styling alone.

### New-Tab Disclosure

Opening a policy page in a new tab preserves the current form or sign-up flow. Applications should make the new-tab behavior understandable through surrounding copy or accessible labeling when the context requires it.

### Relationship Attributes

The `noopener noreferrer` relationship is applied together with `_blank`. This is a defensive default for links that open another browsing context and avoids coupling the policy page to the opener window.

### Click Isolation

The propagation-stopping handler protects the state of a parent consent control. It does not disable the link, prevent default navigation, or block keyboard activation.

## Integration Guidance

Use Ui Policy Link when:

- Policy text appears inline with a consent checkbox or agreement control.
- The policy destination should open without losing the current form state.
- The application wants shared accent or secondary policy-link styling.

Avoid using it as:

- A policy document renderer.
- A consent-state manager.
- A route validator.
- A generic button or action control.

Keep `children` concise and descriptive. Supply an application-owned `href` that points to the intended policy page, and choose `secondary` only when the surrounding copy should be visually quieter.

## Failure Modes and Troubleshooting

| Symptom | Likely cause | Investigation |
| --- | --- | --- |
| The checkbox toggles when policy text is clicked | A different link component is being used, or propagation control was removed | Confirm the rendered element uses `PolicyLink` and retains its click handler. |
| The link opens in the current tab | The shared link shim is not receiving the expected target attribute, or another wrapper intercepts navigation | Inspect the rendered link attributes and ancestor handlers. |
| The link has the wrong visual tone | The caller supplied the wrong `tone` value or overrides the class styling | Check the caller's props and resulting class list. |
| The policy destination is incorrect | The caller supplied an incorrect `href` | Verify the application route or URL; Ui Policy Link does not rewrite destinations. |
| The destination fails to load | The target policy page or network path is unavailable | Diagnose the destination independently of this presentation component. |

## Testing Considerations

Tests for Ui Policy Link should verify the observable contract rather than implementation details:

- The default tone uses the accent styling.
- The secondary tone uses the secondary styling.
- The supplied children are rendered as link content.
- The supplied `href` is preserved.
- The link has `_blank` and `noopener noreferrer` behavior.
- A click invokes `stopPropagation` and does not reach a parent consent handler.
- Keyboard activation remains available through native link semantics.

A useful integration test places the component inside a simulated checkbox label and verifies that activating the policy link does not change the checkbox state while still invoking link navigation.

## Runtime Relationships

At runtime, the application consumes Ui Policy Link from the shared frontend core artifact rather than defining a local copy. The module therefore inherits the library's navigation-shim and class-name utility conventions while exposing only the focused policy-link contract to application code.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Artifact["openframe-frontend-core"]
    Artifact --> Component["PolicyLink"]
    Component --> Consent["Consent Interface"]
    Component --> Destination["Terms or Privacy Page"]
```

## Summary

Ui Policy Link is a focused shared UI primitive for policy references in consent copy. Its value is the combination of consistent styling and safe event behavior: it opens policy content in a new tab, protects the opener context, and ensures that reading a policy does not accidentally change the surrounding consent state.
