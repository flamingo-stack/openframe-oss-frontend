# Execute Navigation Utils

## Purpose

The Execute Navigation Utils module is the shared navigation-execution boundary in `@flamingo-stack/openframe-frontend-core`. It turns a destination, runtime context, and optional click information into one consistent navigation outcome for chat cards, chips, markdown links, buttons, page rows, and post-action redirects.

The module deliberately separates **where a link points** from **how navigation is executed**:

- Link-target policy, including same-tab versus new-tab behavior, is delegated to `navLinkTarget` and related anchor helpers.
- Navigation execution is centralized in `executeNavigation` and `executeNavigationImperative`.
- A mounted `ChatRuntime` can perform in-app navigation or host-managed external opening.
- Without a runtime, the browser remains the fallback executor.

The implementation is supplied by the OpenFrame OSS Library and is consumed by applications in this repository. The primary source is [`execute-navigation.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/execute-navigation.ts).

## Module Position

Execute Navigation Utils is a child of the `chat-utils` area in the OpenFrame frontend component library. It sits alongside navigation-resolution and anchor-policy utilities rather than implementing a router of its own.

```mermaid
flowchart LR
    Caller["Chat card, chip, markdown link, button, or row"] --> Click["executeNavigation"]
    Caller --> Imperative["executeNavigationImperative"]
    Click --> Decision["Navigation decision"]
    Imperative --> Decision
    Decision --> Policy["navLinkTarget and address helpers"]
    Policy --> SamePage["Same-page hash navigation"]
    Policy --> Runtime["Chat runtime navigation"]
    Policy --> NewTab["Host external opener or browser new tab"]
    Runtime --> Browser["Browser fallback"]
    SamePage --> Browser
```

## Responsibilities

### Centralize Navigation Execution

Every supported surface can use the same behavior instead of independently deciding whether to call a router, open a new tab, or assign `window.location`. This prevents differences between a card click, a row click, and an imperative redirect.

### Preserve Native Browser Clicks

Modified clicks and non-primary mouse buttons are intentionally not handled. Returning `false` lets the browser preserve expected behavior such as opening an anchor in a new tab, opening a context menu, or using a middle-click.

### Support Host Runtime Navigation

When `ChatRuntime` is available, same-tab navigation is offered to `runtime.navigation.navigate`. A host can therefore swap a mounted document viewer or perform an in-app transition without forcing a full browser navigation.

### Handle Embedded and Cross-Origin Destinations

The module understands host routes, document-tree paths, target platforms, same-origin absolute URLs, and foreign-origin URLs. Same-origin addresses can be reduced to an internal path, while a foreign-origin address is retained as an absolute URL when it must remain in the current tab.

### Make Hash Navigation Observable

Same-page hash destinations are routed through `navigateSamePageHash`. This updates the URL, dispatches the expected hash-change behavior, and supports sticky-header-aware scrolling before ordinary runtime navigation is attempted.

## Public API

### `NavClickEvent`

`NavClickEvent` is a deliberately small structural event contract. It contains the event operations and properties required by the navigation primitive without requiring callers to cast every chip, tile, or synthetic event to `React.MouseEvent`.

Relevant fields include:

- `preventDefault()` to stop the browser's default navigation when the library handles the click.
- `target` to detect whether an anchor already owns a new-tab action.
- `button` to distinguish primary, secondary, and auxiliary mouse buttons.
- `metaKey`, `ctrlKey`, `shiftKey`, and `altKey` for modified-click detection.

### `ExecuteNavigationClickArgs`

This argument type supports the click-handler form:

- `event`: the structural click event.
- `runtime`: a `ChatRuntime`, `null`, or `undefined`.
- `href`: the destination address.
- `path`: an optional document-tree path for mounted document viewers.
- `targetPlatform`: an optional platform hint used by host navigation.
- `hostRoute`: indicates that the host's URL composer produced a route belonging to the host.
- `openIn`: the caller's explicit tab policy.

### `ExecuteNavigationImperativeArgs`

This argument type supports buttons, list rows, and post-action redirects. It carries the same destination and runtime fields as the click form, plus `clickedForNewTab`. That flag represents a user action that requested a new tab, such as a modifier or middle click on a non-anchor surface; it is distinct from the destination's own `openIn` policy.

### `executeNavigation`

`executeNavigation` returns a boolean suitable for an anchor or interactive surface's click handler:

- `true` means the library handled the action, including an empty destination no-op or an anchor that will open its own new tab.
- `false` means the browser should handle a modified or non-primary click natively.

For a handled ordinary click, the function prevents the default event and delegates to the common execution path.

### `executeNavigationImperative`

`executeNavigationImperative` executes the same decision tree without an event. It is the correct entry point for controls that do not have an anchor event, including buttons, page rows, and redirects after an action completes.

### `executeNewTabNavigation`

`executeNewTabNavigation` is the single new-tab executor. With a runtime, it delegates to `resolveExternalNavigation`, which can absolutize an address in embed mode and use the host's `openExternal` behavior. Without a runtime, it calls `window.open` with `_blank` and the features calculated by `newTabFeatures`.

## Navigation Decision Flow

The common internal path is `runNavigation`. It first asks the anchor-policy helpers for the destination's resolved behavior, then chooses new-tab, same-page hash, host-runtime, or browser navigation.

```mermaid
flowchart TD
    Start["Navigation request"] --> Empty{{"Empty href?"}}
    Empty -->|"Yes"| Noop["Prevent default and report handled"]
    Empty -->|"No"| ClickForm{{"Click form?"}}
    ClickForm -->|"Yes"| Native{{"Modified or non-primary click?"}}
    Native -->|"Yes"| NativeBrowser["Return false and let browser act"]
    Native -->|"No"| Target["Resolve navLinkTarget"]
    ClickForm -->|"No"| Target
    Target --> Anchor{{"Anchor already opens exact new-tab address?"}}
    Anchor -->|"Yes"| AnchorOwned["Return true, browser owns tab opening"]
    Anchor -->|"No"| NewTab{{"New-tab decision?"}}
    NewTab -->|"Yes"| OpenExternal["Host openExternal or window.open"]
    NewTab -->|"No"| Address["Resolve link address"]
    Address --> Foreign{{"Foreign-origin current-tab href?"}}
    Foreign -->|"Yes"| Preserve["Keep absolute href"]
    Foreign -->|"No"| Strip["Strip same-origin origin"]
    Preserve --> Hash{{"Same-page hash target?"}}
    Strip --> Hash
    Hash -->|"Yes"| HashNav["navigateSamePageHash"]
    Hash -->|"No"| Host{{"Host runtime navigation accepts target?"}}
    Host -->|"Yes"| HostNav["runtime.navigation.navigate"]
    Host -->|"No"| Assign["window.location.assign"]
```

## Click Form Behavior

The click form has three important guarantees:

1. An empty `href` is a handled no-op. It prevents the default event and returns `true`.
2. A defined `button` value other than `0`, or any modifier key, returns `false` without calling `preventDefault`.
3. A primary unmodified click is prevented and sent through the shared execution path.

An omitted `button` is treated as a primary click. This is intentional because structural events from chip and tile surfaces may not provide a button value. It also avoids the stricter behavior of unrelated modifier predicates that treat an undefined button as non-primary.

## New-Tab Semantics

The module distinguishes the destination's tab policy from the user's click gesture.

### Destination Requests a New Tab

When `navLinkTarget` returns `isNewTab`, the module normally opens the resolved address through `executeNewTabNavigation`.

There is one optimization: if the click occurred on an anchor with `target="_blank"`, and that anchor's absolute address exactly matches the address the library would open, the browser owns the operation. The handler returns `true` without calling `preventDefault`. This is more reliable than calling `window.open` in environments that block script-opened tabs.

The anchor optimization is disabled when the runtime supplies `openExternal`, because the host owns external-tab behavior. It also requires exact address equality, including the address transformation used by embedded runtimes.

### The User Clicked for a New Tab

`clickedForNewTab` is used by the imperative form when the surface is not itself an anchor. It forces the common path into `executeNewTabNavigation` while preserving the destination address as written. It does not alter the link's own `openIn` policy.

## Same-Tab and Cross-Origin Behavior

For same-tab navigation, the implementation computes the final link address and then chooses the target passed to the host or browser:

- A foreign absolute `http` or `https` URL remains absolute. Stripping its origin would incorrectly place a foreign path on the application's origin.
- A same-origin absolute URL is reduced to a path so the host can perform an in-app soft navigation.
- A host route remains eligible for the host runtime's route handling.
- If the runtime's `navigate` function is missing or declines the target, `window.location.assign` performs the browser fallback.

The host receives the resolved `href`, optional document `path`, and optional `targetPlatform`. This allows a host to replace a mounted document viewer while retaining enough information for platform-specific navigation.

## Same-Page Hash Navigation

Hash handling occurs after address normalization and before host-router navigation. If the target contains a hash, `navigateSamePageHash` is given the target and the sticky-header offset.

This ordering matters because a router push commonly uses `pushState`, which does not itself emit a `hashchange` event. The shared hash primitive performs the URL update and synthetic event behavior needed by hash-bound listeners, and it supports anchoring-proof scrolling. If the destination is actually a different pathname or search target, the primitive returns `false`; normal runtime or browser navigation then handles the new page, where the hash can be read during initial rendering.

## Runtime and Browser Boundaries

```mermaid
sequenceDiagram
    participant Surface as "Interactive surface"
    participant Execute as "Execute Navigation Utils"
    participant Policy as "Anchor policy helpers"
    participant Runtime as "Chat runtime"
    participant Browser as "Browser"

    Surface->>Execute: Navigation request
    Execute->>Policy: Resolve address and tab policy
    Policy-->>Execute: Destination decision
    alt New-tab destination
        Execute->>Runtime: Resolve external navigation
        Runtime-->>Browser: Host opener or browser tab
    else Same-page hash
        Execute->>Browser: Update hash and scroll
    else Same-tab destination
        Execute->>Runtime: navigate href, path, platform
        Runtime-->>Execute: Accepted or declined
        Execute->>Browser: Assign target when declined
    end
```

A missing runtime is not an error. It means the surface is outside `ChatRuntimeContext`, so the module uses browser navigation. This makes the primitive usable in standalone and non-chat contexts while allowing chat hosts to provide richer routing.

## Integration Surfaces

### Highlight Cards

`HighlightCard`, `HighlightCardGrid`, and their prop types are present in the module's component neighborhood because highlight-card surfaces can be hosted by callers that need the shared navigation primitive. The cards themselves are presentational: they calculate responsive highlight widths from the category text, render the category and description, and apply responsive grid and border classes. They do not implement navigation in the supplied component.

Source: [`highlight-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/highlight-card.tsx).

### Hover Dropdowns

`HoverDropdown` is a generic presentation component that can render rows with links, buttons, and optional secondary actions. Its `renderAnchor` slot is the integration point for navigation-aware callers. Chat consumers can provide an anchor renderer backed by runtime-aware navigation, forwarding `href`, `targetPlatform`, and `path` to `executeNavigation`.

The dropdown itself does not impose a navigation policy. It renders a supplied anchor renderer for rows with `href`, a button for rows with `onClick`, or a non-interactive label when neither is provided. Secondary actions stop propagation and remain independent from the primary row action.

Source: [`hover-dropdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hover-dropdown.tsx).

## Correct Usage Guidance

Use `executeNavigation` when the caller has an anchor-like click event and wants to preserve native modified-click behavior.

Use `executeNavigationImperative` when the caller is a button, row, menu action, or completion callback without an anchor event.

Pass the document `path` when the destination is a document-tree reference and the host can replace a mounted document viewer. Pass `targetPlatform` when the runtime needs platform-specific destination handling. Pass `hostRoute` only when the host URL composer explicitly returned a route owned by the host.

Do not duplicate new-tab logic in individual cards or dropdowns. Route new-tab behavior through the shared primitive so host external opening, embed URL absolutization, and browser fallback remain consistent.

Do not prevent default for modifier or auxiliary clicks unless the surface is deliberately replacing native browser behavior. Returning `false` from the click form is part of the module's contract.

## Edge Cases and Invariants

- Empty destinations never invoke the runtime or browser.
- An omitted mouse `button` is considered primary by the click form.
- Non-primary and modified clicks remain native browser actions.
- The browser owns a matching `_blank` anchor when no host external opener supersedes it.
- Foreign-origin same-tab URLs retain their origin.
- Same-origin absolute URLs can become internal paths.
- Same-page hashes are processed before router navigation.
- Cross-page hashes fall through to host or browser navigation.
- A missing runtime uses browser behavior rather than throwing.
- A runtime navigation method that does not accept a target falls back to `window.location.assign`.
- The only library path that opens a new tab is `executeNewTabNavigation`.

## Dependency Boundaries

The module relies on these neighboring library responsibilities:

- `navLinkTarget`, `linkAddress`, `newTabAddress`, and `docPathFor` decide address and tab-policy details.
- `resolveExternalNavigation` handles runtime-aware external destinations and embed-mode absolutization.
- `stripSameOriginToPath` normalizes same-origin absolute addresses.
- `navigateSamePageHash` owns hash updates, event notification, and sticky-header-aware scrolling.
- `newTabFeatures` supplies browser new-tab features.
- `ChatRuntime` provides optional host navigation and external opening capabilities.

These helpers are intentionally not reimplemented by Execute Navigation Utils. The module is an execution coordinator, not a second URL-policy layer.

## Source And Ownership

The navigation implementation and the adjacent UI components documented here belong to the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository's web application. The pinned artifact reference recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

For implementation-level changes, consult the source links above and preserve the distinction between destination policy, click handling, runtime navigation, and browser fallback.
