# Execute Navigation

## Overview

The Execute Navigation module is the shared navigation-execution primitive for OpenFrame chat and content surfaces. It turns a destination and navigation context into one of three outcomes: host-managed in-app navigation, host-managed or browser-managed new-tab navigation, or a normal browser navigation.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by applications in the OpenFrame OSS Frontend repository. Its source implementation is [execute-navigation.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/execute-navigation.ts).

The module deliberately separates three concerns:

1. **Destination construction** happens elsewhere, such as through `composeContentUrl`.
2. **New-tab policy** is resolved by `navLinkTarget`.
3. **Navigation execution** is centralized here.

This separation ensures that chat cards, chips, markdown links, buttons, page rows, and post-action redirects follow the same behavior.

## Responsibilities

The Execute Navigation module:

- Ignores empty destinations while treating the click as handled.
- Preserves native browser behavior for modifier clicks and non-primary mouse buttons.
- Decides whether a destination should open in a new tab.
- Uses the host runtime when a `ChatRuntime` is available.
- Falls back to browser APIs when no host runtime is mounted.
- Preserves foreign absolute URLs when a same-tab decision is made.
- Strips same-origin absolute URLs to an application-relative path.
- Handles same-page hash navigation through the shared hash-navigation primitive.
- Falls back to `window.location.assign` when the host does not accept navigation.

It does not build content URLs, decide the meaning of a destination, or provide a UI component.

## Module Position

The module belongs to the chat utility layer of the OpenFrame frontend core library. The application consumes that library through the pinned package source recorded for this repository. The library is an upstream dependency rather than code published by the frontend application itself.

```mermaid
flowchart LR
    Surface["Chat cards, chips, links, buttons, and rows"] --> Execute["Execute Navigation"]
    Execute --> Target["New-tab decision"]
    Execute --> Hash["Same-page hash navigation"]
    Execute --> Host["Host runtime navigation"]
    Execute --> Browser["Browser navigation"]
    Target --> Host
    Target --> Browser
```

## Architecture

### Execution Layers

The implementation has a small public API and one internal execution path:

- `executeNavigation` is the click-handler form. It understands mouse-button and modifier-key behavior and returns whether it handled the event.
- `executeNavigationImperative` is the non-event form for buttons, row handlers, and redirects.
- `executeNewTabNavigation` is the single new-tab operation used after the new-tab decision has been made.
- `runNavigation` is the internal common path used by both public entry points.
- `NavClickEvent` defines the minimal event surface required by the click form, allowing structural event objects without casting a full React mouse event.

```mermaid
flowchart TD
    Click["executeNavigation"] --> Guard["Empty href and native-click guards"]
    Guard --> Run["runNavigation"]
    Imperative["executeNavigationImperative"] --> Run
    Run --> Decision["navLinkTarget"]
    Decision --> NewTab["executeNewTabNavigation"]
    Decision --> SameTab["Same-tab target resolution"]
    SameTab --> Hash["navigateSamePageHash"]
    SameTab --> HostNav["runtime.navigation.navigate"]
    SameTab --> Location["window.location.assign"]
```

### Dependency Roles

| Dependency | Role in navigation execution |
| --- | --- |
| `ChatRuntime` | Optional host context containing navigation and external-opening capabilities. |
| `navLinkTarget` | Determines whether the destination is a new-tab target, using runtime, platform, host-route, and caller tab preferences. |
| `resolveExternalNavigation` | Opens an external destination through the host and absolutizes it where embed mode requires that behavior. |
| `stripSameOriginToPath` | Converts same-origin absolute URLs into paths suitable for in-app navigation. |
| `navigateSamePageHash` | Performs same-page hash navigation, including history mutation, hash-change notification, and anchored scrolling. |
| `STICKY_HEADER_OFFSET_PX` | Supplies the shared offset used when scrolling to a hash target. |
| `newTabFeatures` | Supplies the browser feature string for a fallback `window.open` call. |
| `isSameOriginAbsoluteHref` | Distinguishes same-origin absolute URLs from foreign absolute URLs. |

The module intentionally does not call `navLinkTarget` for the click-modifier guard. A structural `NavClickEvent` may omit `button`; an omitted button is treated as a primary click by this module.

## Public API

### `NavClickEvent`

`NavClickEvent` is the minimal event contract accepted by `executeNavigation`:

```typescript
interface NavClickEvent {
  preventDefault(): void
  button?: number
  metaKey?: boolean
  ctrlKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
}
```

The optional fields support both native mouse events and lightweight event-shaped objects supplied by chips, tiles, or other interactive surfaces.

### `ExecuteNavigationClickArgs`

The click form accepts:

```typescript
interface ExecuteNavigationClickArgs {
  event: NavClickEvent
  runtime: ChatRuntime | null | undefined
  href: string
  path?: string | null
  targetPlatform?: string | null
  hostRoute?: boolean
  openIn?: NavOpenIn
}
```

- `href` is the destination to execute.
- `runtime` is the optional host navigation context.
- `path` is an optional document-tree path for hosts that replace a mounted document viewer in place.
- `targetPlatform` identifies the destination platform for host routing and external-opening decisions.
- `hostRoute` indicates that the host URL composer returned a route belonging to the host application.
- `openIn` carries the caller's explicit tab preference.

The function returns `true` when it calls `preventDefault` and executes or intentionally suppresses navigation. It returns `false` when the browser should handle the click natively.

### `ExecuteNavigationImperativeArgs`

The imperative form has the same destination and runtime fields without an event:

```typescript
interface ExecuteNavigationImperativeArgs {
  runtime: ChatRuntime | null | undefined
  href: string
  path?: string | null
  targetPlatform?: string | null
  hostRoute?: boolean
  openIn?: NavOpenIn
}
```

It returns `void` because there is no native click event whose handling status needs to be reported.

## Navigation Decision Tree

```mermaid
flowchart TD
    Start["Navigation request"] --> Empty{{"href is empty?"}}
    Empty -->|"yes"| Handled["Prevent default and report handled"]
    Empty -->|"no"| ClickForm{{"Click form?"}}
    ClickForm -->|"yes"| Native{{"Modifier or non-primary click?"}}
    ClickForm -->|"no"| Target
    Native -->|"yes"| NativeBrowser["Return false and let browser act"]
    Native -->|"no"| Target["Evaluate navLinkTarget"]
    Target --> NewTab{{"isNewTab?"}}
    NewTab -->|"yes"| Open["Open through host or browser"]
    NewTab -->|"no"| Resolve["Resolve same-tab target"]
    Resolve --> Hash{{"Same-page hash target?"}}
    Hash -->|"yes"| HashNav["navigateSamePageHash"]
    Hash -->|"no"| Host{{"Host accepts navigation?"}}
    Host -->|"yes"| HostRoute["runtime.navigation.navigate"]
    Host -->|"no"| Assign["window.location.assign"]
```

## Click-Handler Execution

`executeNavigation` performs the following steps:

1. If `href` is empty, it calls `preventDefault` and returns `true`. This avoids leaving an empty anchor to the browser while consistently reporting that the surface handled the request.
2. If `button` is present and is not `0`, it returns `false`.
3. If any modifier key is pressed, it returns `false`.
4. For a primary, unmodified click, it calls `preventDefault`.
5. It delegates the destination to the shared internal execution path.
6. It returns `true`.

Returning `false` for modifier and non-primary clicks is important. It preserves browser behavior such as opening an anchor in a new tab, opening a context-menu action, or opening a new window with a modifier.

### Undefined Mouse Buttons

An omitted `button` is not treated as a non-primary click. This is intentional because lightweight event objects from chips and tiles may provide only `preventDefault` and modifier flags. Such events are treated as primary clicks unless a supplied button explicitly indicates otherwise.

## New-Tab Navigation

`executeNewTabNavigation` is the only operation that opens a new tab. It has two modes:

- With a runtime, it calls `resolveExternalNavigation(...).open()`. The host can therefore apply platform-specific behavior and embed-mode URL handling.
- Without a runtime, it calls `window.open(href, '_blank', newTabFeatures(href, targetPlatform))`.

The browser fallback centralizes the new-tab feature and referrer policy instead of allowing individual surfaces to create their own `window.open` behavior.

```mermaid
flowchart LR
    NewTabRequest["New-tab request"] --> Runtime{{"ChatRuntime available?"}}
    Runtime -->|"yes"| External["resolveExternalNavigation.open"]
    Runtime -->|"no"| Window["window.open with newTabFeatures"]
```

## Same-Tab Navigation

When `navLinkTarget` returns `isNewTab: false`, `runNavigation` resolves the target before handing it to the host:

1. A foreign absolute HTTP or HTTPS URL remains whole. Stripping its origin would incorrectly turn a foreign route into a path on the OpenFrame origin.
2. A same-origin absolute URL is reduced to an application-relative path through `stripSameOriginToPath`.
3. A same-page hash target is offered to `navigateSamePageHash` first.
4. If the hash helper does not handle the target, the host runtime receives the navigation request.
5. If no host navigation handler accepts the request, the browser navigates with `window.location.assign`.

The host receives the original `href`, optional `path`, and optional `targetPlatform`, while the browser fallback receives the resolved `target`.

## Same-Page Hash Handling

Same-page hashes need special treatment because a host router commonly uses `pushState`. The HTML platform does not emit a `hashchange` event for a `pushState` call. As a result, URL-hash-bound behavior such as FAQ expansion and `useScrollToHash` could fail to react after a soft navigation.

`navigateSamePageHash` addresses this by performing the shared same-page operation, including:

- The URL update.
- A synthetic hash-change notification.
- Scrolling with `STICKY_HEADER_OFFSET_PX` as the header offset.

The helper returns `false` for a cross-page target, allowing normal host navigation to mount the new page and read the hash during initial rendering.

```mermaid
sequenceDiagram
    participant Surface as Navigation Surface
    participant Execute as Execute Navigation
    participant Hash as Same-page Hash Helper
    participant Runtime as Host Runtime
    participant Browser as Browser
    Surface->>Execute: Request same-tab navigation
    Execute->>Hash: Try target with hash
    alt Same-page target
        Hash-->>Execute: Handled
        Hash->>Browser: Update hash and scroll
    else Cross-page target
        Hash-->>Execute: Not handled
        Execute->>Runtime: navigate href, path, targetPlatform
        Runtime-->>Execute: Accepted or declined
        Execute->>Browser: Assign target if declined
    end
```

## Runtime and Browser Fallbacks

`runtime` is nullable by design. A surface may be rendered outside a mounted `ChatRuntimeContext`, in which case no host navigation service exists.

| Situation | Same-tab result | New-tab result |
| --- | --- | --- |
| Runtime exists and accepts the operation | Host-managed navigation | Host-managed external opening |
| Runtime exists but does not accept same-tab navigation | `window.location.assign` | Not applicable because the host external opener is used |
| Runtime is absent | `window.location.assign` | `window.open` with shared features |

This fallback model allows the library to operate in both embedded host applications and standalone browser contexts.

## Navigation Inputs and Semantics

### `href`

`href` is the primary destination. Empty values are safe no-ops in the click form. Absolute same-origin URLs are normalized for in-app navigation, while foreign absolute URLs retain their origin.

### `path`

`path` is supplemental host metadata. It can identify a document-tree location when a host swaps a mounted document viewer without changing the surrounding application shell. It is passed to `runtime.navigation.navigate` and is not used by the browser fallback.

### `targetPlatform`

`targetPlatform` gives host navigation and external-opening logic platform context. It is passed through without being interpreted by this module.

### `hostRoute`

`hostRoute` tells `navLinkTarget` that the URL composer produced a route owned by the host. It participates in the new-tab decision and is not independently inspected by the execution code.

### `openIn`

`openIn` is the caller's explicit tab preference. The final decision remains centralized in `navLinkTarget`, so callers do not bypass the shared navigation policy.

## Usage Patterns

### Anchor or Card Click

Use the click form when the surface has an event and should preserve native modifier behavior:

```typescript
function onDestinationClick(event: NavClickEvent): boolean {
  return executeNavigation({
    event,
    runtime,
    href,
    path,
    targetPlatform,
    hostRoute,
    openIn,
  })
}
```

A caller can spread or return the boolean result from its anchor click handler according to the host UI framework's event conventions.

### Button or Row Action

Use the imperative form when the interaction is not an anchor click:

```typescript
function openDestination(): void {
  executeNavigationImperative({
    runtime,
    href,
    path,
    targetPlatform,
    hostRoute,
    openIn,
  })
}
```

This form is appropriate for action buttons, list rows, and redirects after an operation completes.

### Direct New-Tab Request

Use `executeNewTabNavigation` only when the caller already has a new-tab action to perform, such as a non-anchor row action that responds to a modifier click. It should not be used to duplicate the normal new-tab decision logic.

## Invariants and Edge Cases

- **Empty destination:** Click-form calls prevent the browser default and return `true`; imperative calls proceed through the shared path only when given a destination.
- **Primary click:** A click with `button` equal to `0`, or with no `button` field, is eligible for application navigation.
- **Modifier click:** Meta, Control, Shift, and Alt clicks return `false` so the browser retains native behavior.
- **Non-primary click:** Any explicitly supplied button other than `0` returns `false`.
- **Foreign origin:** A foreign absolute HTTP or HTTPS destination is not reduced to a local path, even if the final policy chooses same-tab navigation.
- **Same-origin absolute URL:** It is normalized to a path before same-tab fallback handling.
- **Hash navigation:** Same-page hashes use the shared hash primitive before runtime routing.
- **Cross-page hash navigation:** The hash helper declines it, allowing the host to mount the new page and process the hash normally.
- **Missing runtime:** Browser APIs provide the fallback behavior.
- **Host refusal:** If `runtime.navigation.navigate` is missing or returns a falsy value, `window.location.assign` performs the navigation.

## Maintenance Guidance

When changing this module:

1. Keep new-tab decisions in `navLinkTarget` rather than introducing caller-specific tab logic.
2. Keep all new-tab opening in `executeNewTabNavigation` so host and browser behavior remain consistent.
3. Preserve the distinction between same-origin and foreign absolute URLs.
4. Preserve the same-page hash path before host routing.
5. Do not treat an undefined mouse button as non-primary in the structural click contract.
6. Pass host metadata through without duplicating platform-specific interpretation.
7. Preserve the runtime-null fallback so the library remains usable without a mounted chat runtime.

## Summary

Execute Navigation provides one consistent execution boundary for OpenFrame destinations. It combines native-click compatibility, centralized tab policy, host-aware navigation, foreign-origin safety, same-page hash support, and browser fallbacks. Consumers should construct or obtain a destination using their surrounding feature logic, then route the action through `executeNavigation` or `executeNavigationImperative` rather than implementing navigation behavior locally.
