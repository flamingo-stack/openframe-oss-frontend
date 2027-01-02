# Chat Nav Link Anchor Via Runtime

The Chat Nav Link Anchor Via Runtime module is the shared navigation boundary for links rendered inside OpenFrame chat and for host UI that participates in the same chat runtime. It provides one decision model for anchors, button-like link props, and imperative navigation. The module determines whether a destination should remain in the current tab or open in a new tab, delegates navigation to the active chat runtime, preserves the correct anchor attributes, and closes the chat panel only when same-tab navigation has been handled.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/nav-link-anchor-via-runtime.tsx). This repository's web application runs the module; the navigation policy and primitives live in the library.

## Responsibilities

- Expose `NavLinkAnchorViaRuntime`, a ref-forwarding anchor primitive.
- Expose `useNavLinkViaRuntime`, which returns the complete props needed by an anchor or another link-capable element.
- Expose `useNavigateViaRuntime`, which performs the same navigation decision for buttons, cards, redirects, and other non-anchor interactions.
- Expose `useNavLinkTarget`, which calculates the resolved destination and new-tab decision.
- Require an active `ChatRuntimeContext.Provider` rather than silently falling back when the runtime is absent.
- Apply the common `target` and `rel` policy through `newTabAnchorAttrs`.
- Coordinate same-tab navigation with `ChatPanelContext` by closing the chat panel after the runtime accepts the navigation.

## Architecture Overview

The module sits between UI link producers and the host-provided chat runtime. It does not implement routing itself. Instead, it combines runtime-aware policy, click interpretation, navigation execution, and panel lifecycle behavior.

```mermaid
flowchart LR
    Consumer["Chat markdown, source chip, card, host chrome"] --> Anchor["NavLinkAnchorViaRuntime"]
    Consumer --> LinkProps["useNavLinkViaRuntime"]
    Consumer --> Imperative["useNavigateViaRuntime"]
    Anchor --> LinkProps
    LinkProps --> Target["useNavLinkTarget"]
    Target --> Policy["navLinkTarget"]
    LinkProps --> Executor["executeNavigation"]
    Imperative --> ImperativeExecutor["executeNavigationImperative"]
    Policy --> Runtime["Required Chat Runtime"]
    Executor --> Runtime
    ImperativeExecutor --> Runtime
    LinkProps --> Panel["Chat Panel Context"]
    LinkProps --> AnchorAttrs["newTabAnchorAttrs"]
```

### Runtime Boundary

Every public hook calls `useRequiredChatRuntime`. Consequently, mounting this module outside a chat runtime provider is an intentional programming error and throws. This prevents a link from silently using a different routing behavior than the surrounding chat tree.

The runtime is expected to be available in both host and embed modes. A host can mount the runtime at application scope and identify the platform that owns a destination with `targetPlatform`.

### Navigation Policy Boundary

`useNavLinkTarget` delegates the decision to `navLinkTarget`. The decision receives the active runtime, destination, owning platform, and optional policy inputs:

- `openIn` represents an explicit caller request, such as an administrator preview that must open a new tab.
- `hostRoute` identifies a route owned by the host site. Host-owned routes can still be selected for new-tab behavior by the shared policy.
- `targetPlatform` names the platform that owns the destination.
- `href` is the destination supplied by the caller.

The hook returns a `NavLinkTarget` containing the resolved `href` and whether the destination is a new-tab target. The same decision is then reused for anchor attributes and click execution.

## Public API

### `NavLinkAnchorViaRuntime`

`NavLinkAnchorViaRuntime` is a ref-forwarding anchor component. It accepts a required `href`, optional runtime navigation metadata, ordinary anchor attributes, children, and a caller callback.

Its notable props are:

| Prop | Purpose |
| --- | --- |
| `href` | Destination string. Every rendered anchor has a link. |
| `path` | Optional route or path metadata passed to the navigation executor. |
| `targetPlatform` | Name of the platform that owns the destination. |
| `openIn` | Explicit tab choice that overrides the default decision when supplied. |
| `hostRoute` | Marks the destination as a route belonging to the host site. |
| `className` | Styling class passed to the rendered anchor. |
| `onClick` | Caller callback invoked before runtime navigation. Calling `preventDefault()` cancels navigation. |
| `aria-*`, `data-*`, `style`, `title`, and other anchor attributes | Passed through to the rendered anchor. |
| `ref` | Forwarded to the underlying anchor for primitives such as menu rows using `asChild`. |

The component deliberately owns `href`, `target`, and `onClick` so callers cannot accidentally replace the runtime navigation contract. It also excludes `children` and `className` from the inherited anchor attribute set and handles them explicitly.

### `useNavLinkTarget`

```typescript
useNavLinkTarget(
  href: string,
  targetPlatform?: string | null,
  options?: { openIn?: NavOpenIn; hostRoute?: boolean },
): NavLinkTarget
```

This hook exposes only the shared navigation decision. It is useful when a caller needs to inspect the resolved destination or new-tab state while still using the runtime's policy.

### `useNavLinkViaRuntime`

```typescript
useNavLinkViaRuntime(input: NavLinkViaRuntimeInput): NavLinkViaRuntimeProps | null
```

The hook returns:

- `href`, resolved by the navigation policy.
- `target`, set to `_blank` when the policy selects a new tab.
- `rel`, selected by `newTabAnchorAttrs`.
- `onClick`, a handler that runs caller logic and then delegates navigation.

The hook has an overload that narrows the return type to non-null when the input type guarantees a string `href`. With a nullish `href`, it returns `null`, allowing a caller to render no link.

### `useNavigateViaRuntime`

```typescript
useNavigateViaRuntime(): (input: NavigateViaRuntimeInput) => void
```

This hook is the imperative counterpart to the anchor primitive. It accepts a destination, optional path and platform metadata, an explicit tab choice, and an optional modifier-event description.

Use it for interactions where there is no anchor element, including a button action, a card click, or a redirect after a save. It calls `executeNavigationImperative` with the same runtime and destination policy used by anchors.

## Anchor Navigation Flow

The anchor path performs one policy decision and installs one click handler. Caller behavior runs first, which preserves the host's ability to cancel navigation.

```mermaid
flowchart TD
    Start["Anchor rendered"] --> Resolve["Resolve href and tab policy"]
    Resolve --> Click["User clicks anchor"]
    Click --> Caller["Run caller onClick"]
    Caller --> Cancel{"Default prevented?"}
    Cancel -->|"Yes"| Stop["Stop"]
    Cancel -->|"No"| Execute["Call executeNavigation"]
    Execute --> Handled{"Navigation handled?"}
    Handled -->|"No"| Done["Leave browser behavior unchanged"]
    Handled -->|"Yes, new tab"| Keep["Keep chat panel open"]
    Handled -->|"Yes, same tab"| Close["Close chat panel"]
```

The panel closes only when both conditions hold:

1. `executeNavigation` reports that it handled the click.
2. The resolved destination is not a new-tab destination.

This prevents the current chat panel from disappearing while a new tab is being opened. It also avoids closing the panel for clicks that the executor did not handle.

## Imperative Navigation Flow

The imperative hook mirrors browser link behavior when it receives a modifier or middle-click description. Because a button does not give the browser an anchor to follow, the hook explicitly requests a new-tab navigation for primary-button modifier clicks and middle clicks.

```mermaid
flowchart TD
    Invoke["Call navigate(input)"] --> HasHref{"href present?"}
    HasHref -->|"No"| Ignore["Return without navigation"]
    HasHref -->|"Yes"| HasModifier{"modifierEvent present?"}
    HasModifier -->|"No"| Normal["executeNavigationImperative with policy"]
    HasModifier -->|"Yes"| Modifier["Check isModifierClick"]
    Modifier -->|"No"| Normal
    Modifier -->|"Yes"| Button{"Button is primary or middle?"}
    Button -->|"No, such as right click"| IgnoreClick["Return without navigation"]
    Button -->|"Yes"| NewTab["Imperatively open as new tab"]
```

A right-click-like event does not navigate. A missing `href` also does not navigate. These guards make imperative behavior explicit instead of relying on browser anchor semantics that are not present for a button or card.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as "Chat or host view"
    participant Anchor as "NavLinkAnchorViaRuntime"
    participant Hook as "useNavLinkViaRuntime"
    participant Policy as "navLinkTarget"
    participant Runtime as "Chat runtime"
    participant Executor as "executeNavigation"
    participant Panel as "Chat panel"
    View->>Anchor: "Render destination and metadata"
    Anchor->>Hook: "Build link props"
    Hook->>Runtime: "Read required runtime"
    Hook->>Policy: "Resolve href and tab target"
    Policy-->>Hook: "Resolved href and isNewTab"
    Hook-->>Anchor: "href, target, rel, onClick"
    View->>Anchor: "User activates link"
    Anchor->>Hook: "Invoke click handler"
    Hook->>Executor: "Execute runtime-aware navigation"
    Executor->>Runtime: "Route or open destination"
    Runtime-->>Executor: "Handled result"
    Executor-->>Hook: "Return handled state"
    Hook->>Panel: "Close only for handled same-tab navigation"
```

## New-Tab and Referrer Policy

`newTabAnchorAttrs` translates the policy result into browser-facing anchor attributes. A new-tab result receives `target="_blank"` and a `rel` value selected according to the destination platform and ownership rules.

The source contract describes two cases:

- A new-tab link to one of the organization's own sites keeps the `Referer` for cross-domain analytics.
- Other new-tab destinations receive `noreferrer`.

Callers should not manually replace these values. Doing so can make the visible tab behavior disagree with the runtime executor or weaken the shared referrer policy.

## Host and Embed Usage Model

The module is chat-specific, but the host may use it for its own chrome, including a site header, footer, or call-to-action link. In that arrangement:

1. The host mounts the chat runtime provider at application scope.
2. The host supplies `targetPlatform` for destinations owned by another platform.
3. The host sets `hostRoute` for routes owned by the host site.
4. The host may supply ordinary anchor attributes and a caller `onClick`.
5. The caller callback runs first and can cancel the shared navigation with `preventDefault()`.

The same contract applies in embed mode. The runtime provider must still be present; the module does not switch to a fallback router when embedded.

## Data and Control Contracts

### `NavLinkViaRuntimeInput`

This input describes a link whose destination may be absent. `href` accepts a string, `null`, or `undefined`; nullish values cause `useNavLinkViaRuntime` to return `null`. A string destination always produces link props.

`path` is optional metadata for the executor and is distinct from `href`. `targetPlatform`, `openIn`, and `hostRoute` participate in the destination decision. `onClick` is the caller-owned pre-navigation callback.

### `NavLinkViaRuntimeProps`

This result is intentionally small and composable. It contains only the values needed by an anchor-like element: resolved `href`, optional `_blank` target, optional new-tab `rel`, and a click handler.

This lets a `Button`, menu item, or card primitive spread the same link props without rendering an actual anchor.

### `NavigateViaRuntimeInput`

This input supports code-driven navigation. It permits a nullish destination, optional route metadata, platform ownership, explicit tab selection, and a serializable subset of mouse-event fields for modifier-click handling.

The `modifierEvent` shape includes `button`, `metaKey`, `ctrlKey`, `shiftKey`, and `altKey`. It is intentionally data-only so callers can pass event information across component boundaries without passing a complete browser event object.

## Error and Edge-Case Behavior

- **Missing runtime:** `useRequiredChatRuntime` throws. This is intentional and identifies an invalid component tree.
- **Nullish hook destination:** `useNavLinkViaRuntime` returns `null`; callers can omit the link UI.
- **Nullish imperative destination:** `useNavigateViaRuntime` returns without invoking the executor.
- **Caller cancellation:** If the anchor caller calls `preventDefault()`, the shared executor is not called.
- **Unhandled anchor click:** The panel is not closed when `executeNavigation` returns a falsey handled result.
- **New-tab anchor click:** The panel remains open after a handled new-tab navigation.
- **Modifier or middle click on an imperative control:** The hook requests a new-tab navigation for primary or middle button input.
- **Right-click-like imperative input:** The hook performs no navigation.
- **Ref forwarding:** The underlying anchor remains accessible to a parent primitive that needs its DOM node.

## Dependency Map

```mermaid
flowchart TD
    Module["Chat Nav Link Anchor Via Runtime"] --> RuntimeContext["Required Chat Runtime Context"]
    Module --> PanelContext["Chat Panel Context"]
    Module --> Resolution["Chat Navigation Resolution"]
    Module --> Execution["Execute Navigation"]
    Module --> AnchorPolicy["Navigation Anchor Properties"]
    Module --> Referrer["New-Tab Referrer Policy"]
    Resolution --> TargetDecision["navLinkTarget"]
    AnchorPolicy --> TargetDecision
    AnchorPolicy --> AnchorAttrs["newTabAnchorAttrs"]
    Execution --> ImperativeExecution["executeNavigationImperative"]
```

The module's direct dependencies are policy and execution helpers rather than application-specific page components. This keeps navigation behavior consistent across markdown links, source-chip drill-ins, inline references, cards, and host-owned controls.

## Integration Guidance

### Prefer the Anchor Primitive for Real Links

Use `NavLinkAnchorViaRuntime` when the UI is semantically a link and needs browser features such as focus behavior, copy-link actions, or modifier-click handling. Pass through accessibility and data attributes rather than reimplementing them in a wrapper.

### Prefer Link Props for Link-Capable Components

Use `useNavLinkViaRuntime` when a design-system button, menu row, or card accepts `linkProps`. This preserves one target decision and one click handler for the non-anchor element.

### Prefer Imperative Navigation for Actions

Use `useNavigateViaRuntime` when activation is represented by a button or a state transition rather than a link. If the interaction originated as a mouse event, pass the relevant modifier-event fields so new-tab intent is preserved.

### Do Not Bypass the Runtime

Avoid direct calls to a router, `window.open`, or a manually assembled `target` and `rel` pair for destinations rendered in the chat experience. Bypassing this module can skip platform ownership rules, panel lifecycle handling, referrer policy, or embed-aware navigation.

## Verification Checklist

When changing this module or a caller, verify the following:

- The component is rendered below a `ChatRuntimeContext.Provider`.
- A nullish destination produces no link where the hook overload permits it.
- Caller `onClick` executes before runtime navigation.
- `preventDefault()` prevents runtime navigation.
- Same-tab handled navigation closes the chat panel.
- New-tab handled navigation leaves the chat panel open.
- `target` and `rel` match the shared policy.
- Modifier and middle clicks on imperative controls open a new tab.
- Right-click-like imperative input does not navigate.
- Forwarded refs point to the rendered anchor.
- Host-owned routes and cross-platform destinations provide the correct `hostRoute` and `targetPlatform` metadata.

## Source Reference

The authoritative implementation is the library source file used by this application:

- [nav-link-anchor-via-runtime.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/nav-link-anchor-via-runtime.tsx)

The module is published through the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. Its runtime behavior therefore follows the library source and the host application's provider configuration together.
