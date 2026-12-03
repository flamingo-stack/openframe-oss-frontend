# Chat Nav Link Anchor Via Runtime

The Chat Nav Link Anchor Via Runtime module provides runtime-aware navigation primitives for links rendered by chat surfaces. It centralizes destination resolution, same-tab versus new-tab behavior, anchor attributes, modifier-click handling, and chat-panel cleanup behind one contract.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. Its source is [nav-link-anchor-via-runtime.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/nav-link-anchor-via-runtime.tsx).

## Purpose And Scope

Chat content can contain ordinary Markdown links, source-chip drill-ins, inline references, buttons that behave like links, and card-level click actions. These surfaces must make the same navigation decision even though some render an anchor and others navigate imperatively.

Chat Nav Link Anchor Via Runtime addresses that consistency problem by:

- Reading the required chat runtime rather than silently using a fallback.
- Resolving the effective destination with `navLinkTarget`.
- Selecting same-tab or new-tab behavior using the runtime, the destination platform, and an optional explicit `openIn` value.
- Supplying `target` and `rel` values through `newTabAnchorAttrs`.
- Routing anchor clicks through `executeNavigation`.
- Routing non-anchor actions through `executeNavigationImperative`.
- Treating modifier clicks and middle clicks on non-anchor controls as new-tab requests.
- Closing the chat panel only after a handled same-tab navigation.
- Preserving the chat panel when navigation opens a new tab.

The module is a navigation adapter, not a router implementation. The actual route execution and host-specific navigation policy remain in the runtime and shared navigation utilities.

## Architectural Position

The module sits between chat-rendered UI and the host application's navigation runtime. The host supplies the runtime at application scope, while the module adapts both anchor-based and imperative interactions to the same navigation policy.

```mermaid
flowchart LR
    ChatSurface["Chat-rendered surface"] --> AnchorHook["useNavLinkViaRuntime"]
    ChatSurface --> ImperativeHook["useNavigateViaRuntime"]
    AnchorHook --> TargetRule["navLinkTarget"]
    TargetRule --> Runtime["Required Chat Runtime"]
    AnchorHook --> AnchorAttrs["newTabAnchorAttrs"]
    AnchorHook --> AnchorExecutor["executeNavigation"]
    ImperativeHook --> ClickRule["isModifierClick"]
    ImperativeHook --> TabExecutor["executeNewTabNavigation"]
    ImperativeHook --> ImperativeExecutor["executeNavigationImperative"]
    AnchorExecutor --> HostNav["Host Navigation Policy"]
    TabExecutor --> HostNav
    ImperativeExecutor --> HostNav
    AnchorHook --> Panel["Chat Panel Context"]
    Panel --> Close["Close Chat On Same-Tab Navigation"]
```

### Runtime Requirement

All module hooks call `useRequiredChatRuntime`. A missing `ChatRuntimeContext.Provider` is treated as a programming error and causes the required runtime lookup to throw. This deliberate failure prevents a chat link from silently navigating with incomplete policy or host configuration.

The expected arrangement is:

```mermaid
flowchart TD
    HostApp["Host Application"] --> RuntimeProvider["Chat Runtime Provider"]
    RuntimeProvider --> ChatTree["Chat Component Tree"]
    ChatTree --> RuntimeLink["Chat Nav Link Anchor Via Runtime"]
    RuntimeLink --> RuntimePolicy["Runtime Navigation Policy"]
```

The runtime is expected in both host and embedded modes. A host can also mount the runtime app-wide so the same component can be used by site chrome, page content, and calls to action.

## Core Components

### `NavLinkAnchorViaRuntime`

`NavLinkAnchorViaRuntime` is a ref-forwarding anchor component. It accepts a required `href`, optional destination metadata, ordinary anchor attributes, children, and a caller callback. Internally it obtains link props from `useNavLinkViaRuntime` and renders one anchor.

Ref forwarding allows primitives that need the underlying element to wrap the component, including menu rows using an `asChild` pattern.

The component deliberately excludes several native anchor props from its public input and owns them centrally:

- `href` is resolved by the runtime-aware navigation policy.
- `target` is derived from the new-tab decision.
- `onClick` runs through the module's pre-navigation contract.
- `className` and `children` are accepted explicitly so callers can style and populate the anchor.

Other anchor attributes, including `aria-*`, `title`, `data-*`, `style`, and caller-provided `rel`, are forwarded.

### `useNavLinkTarget`

`useNavLinkTarget` exposes the destination decision without creating an event handler. It calls `navLinkTarget` with the required runtime, the requested `href`, the optional `targetPlatform`, and `{ openIn }`.

It returns a `NavLinkTarget`, which includes the resolved `href` and whether the link should open in a new tab. This is useful when a caller needs to inspect or coordinate the same decision used by the anchor hook.

### `useNavLinkViaRuntime`

`useNavLinkViaRuntime` produces anchor-shaped props:

- `href`: the resolved destination.
- `target`: `_blank` when the navigation is a new-tab navigation.
- `rel`: the policy-selected `NewTabRel` value when applicable.
- `onClick`: a handler that runs the caller callback and then executes navigation.

It has two TypeScript overloads. An input whose `href` is known to be a string returns `NavLinkViaRuntimeProps`; an input that permits `null` or `undefined` returns `NavLinkViaRuntimeProps | null`. A missing destination therefore lets the caller render no link.

The hook is intended for elements that are not necessarily bare anchors, such as a button's `linkProps`. This keeps the navigation decision and click behavior identical between custom controls and `NavLinkAnchorViaRuntime`.

### `useNavigateViaRuntime`

`useNavigateViaRuntime` returns an imperative navigation function for buttons, card clicks, redirects after saves, and other non-anchor actions. It accepts a `NavigateViaRuntimeInput` value and returns nothing.

The function ignores a missing or empty `href`. Otherwise it distinguishes between modifier-driven tab behavior and ordinary navigation:

- A modifier or middle click with button `0` or `1` calls `executeNewTabNavigation`.
- A right-click does not navigate.
- An ordinary invocation calls `executeNavigationImperative`, preserving `path`, `targetPlatform`, and `openIn`.

### Public Input Types

| Type | Role | Important fields |
| --- | --- | --- |
| `NavLinkAnchorViaRuntimeProps` | Props for the ref-forwarding anchor | `href`, `path`, `targetPlatform`, `openIn`, `children`, `onClick`, and forwarded anchor attributes |
| `NavLinkViaRuntimeInput` | Input to the anchor-props hook | Nullable `href`, destination metadata, and an optional pre-navigation callback |
| `NavLinkViaRuntimeProps` | Returned props for a link-like element | Resolved `href`, optional `_blank` target, optional `rel`, and `onClick` |
| `NavigateViaRuntimeInput` | Input to imperative navigation | Nullable `href`, destination metadata, and an optional modifier-click description |

## Navigation Decision Flow

The destination platform identifies which platform owns the link. The optional `openIn` value represents an explicit caller preference, such as an administrator preview that must open a new tab. When `openIn` is absent, the configured navigation rule decides.

The new-tab policy is described in the implementation as a layered decision: an embed rule, the host runtime's `runtime.navigation.decideNewTab` when supplied, or the library rule. The resulting decision is then shared by the anchor and imperative APIs.

```mermaid
flowchart TD
    Start["Navigation Request"] --> HasHref{{"Destination Present?"}}
    HasHref -->|"No"| NoLink["Return No Link Or Stop"]
    HasHref -->|"Yes"| Decide["Resolve navLinkTarget"]
    Decide --> Explicit{{"Explicit openIn?"}}
    Explicit -->|"Yes"| ExplicitDecision["Use Explicit Tab Choice"]
    Explicit -->|"No"| RuntimeDecision["Use Runtime Or Library Rule"]
    ExplicitDecision --> Resolved["Resolved Href And Tab Decision"]
    RuntimeDecision --> Resolved
    Resolved --> Attributes["Build Target And Rel"]
    Resolved --> Execute["Execute Navigation"]
```

For new-tab links to one of the product's own sites, the shared `newTabRel` policy preserves the `Referer` for cross-domain analytics. Other new-tab destinations receive `noreferrer`. The module delegates this decision to `newTabAnchorAttrs`; callers should not duplicate it.

## Anchor Click Processing

`useNavLinkViaRuntime` installs a single click handler for the resolved link. The ordering is important:

1. Run the caller's optional `onClick` callback.
2. Stop immediately if the callback called `preventDefault()`.
3. Call `executeNavigation` with the runtime, resolved `href`, `path`, `targetPlatform`, and `openIn`.
4. If navigation was handled as a same-tab navigation, close the chat panel when a panel context and `closeChat` function are available.
5. Leave the panel open for new-tab navigation.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Anchor as "Runtime Anchor"
    participant Caller as "Caller onClick"
    participant Executor as "executeNavigation"
    participant Panel as "Chat Panel"
    participant Destination as "Destination"
    User->>Anchor: "Click link"
    Anchor->>Caller: "Run callback first"
    alt "Callback prevents default"
        Caller-->>Anchor: "defaultPrevented"
        Anchor-->>User: "No navigation"
    else "Navigation allowed"
        Anchor->>Executor: "Execute resolved destination"
        Executor-->>Anchor: "Handled and tab decision"
        alt "Same-tab navigation"
            Anchor->>Panel: "Close chat panel"
            Executor->>Destination: "Navigate in current tab"
        else "New-tab navigation"
            Executor->>Destination: "Open destination in new tab"
            Note over Panel: "Chat panel remains open"
        end
    end
```

The executor's handled result is significant: the chat panel is closed only when the navigation system confirms that it handled the event. A click that was not handled does not automatically close the panel.

## Imperative Navigation Processing

Non-anchor controls use `useNavigateViaRuntime` so a card or button follows the same destination policy as an anchor. The optional `modifierEvent` models the part of a mouse event needed to preserve link-like behavior.

```mermaid
flowchart TD
    Action["Button Or Card Action"] --> HasTarget{{"Href Present?"}}
    HasTarget -->|"No"| Stop["Return"]
    HasTarget -->|"Yes"| Modifier{{"Modifier Event?"}}
    Modifier -->|"No"| Imperative["executeNavigationImperative"]
    Modifier -->|"Yes"| ModifierRule["isModifierClick"]
    ModifierRule -->|"Not A Modifier Click"| Imperative
    ModifierRule -->|"Modifier Or Middle Click"| ButtonKind{{"Button 0 Or 1?"}}
    ButtonKind -->|"No"| NoAction["Do Not Navigate"]
    ButtonKind -->|"Yes"| NewTab["executeNewTabNavigation"]
```

This behavior matters because a non-anchor element has no browser-native link behavior to fall back on. The hook explicitly opens a new tab for primary-button modifier clicks and middle clicks, while avoiding navigation for right-clicks.

## Data And Control Flow

The module carries two categories of data:

- Destination data: `href`, optional `path`, and the owning `targetPlatform`.
- Interaction policy: optional `openIn`, caller event handling, and optional modifier-event fields.

The resolved `href` is used for the rendered anchor and for execution. The original navigation metadata remains available to the executor so host-specific route handling can use it.

```mermaid
flowchart LR
    Input["Caller Input"] --> Destination["Href, Path, Target Platform"]
    Input --> Interaction["Open In, Click Callback, Modifier Event"]
    Destination --> Resolution["Runtime-Aware Resolution"]
    Interaction --> Resolution
    Resolution --> AnchorOutput["Anchor Props"]
    Resolution --> ClickOutput["Navigation Handler"]
    ClickOutput --> SameTab["Same-Tab Executor"]
    ClickOutput --> NewTab["New-Tab Executor"]
    SameTab --> PanelClose["Optional Panel Close"]
```

## Integration Guidance

### Rendering A Chat Link

Use `NavLinkAnchorViaRuntime` when the UI should be a normal anchor and needs a forwarded ref.

```tsx
<NavLinkAnchorViaRuntime
  href="/tickets/123"
  path="/tickets/123"
  targetPlatform="openframe"
  aria-label="Open ticket"
>
  Open ticket
</NavLinkAnchorViaRuntime>
```

The example illustrates the component contract. The destination platform name must match the platform naming conventions understood by the host runtime.

### Supplying Link Props To Another Component

Use `useNavLinkViaRuntime` when a button or UI primitive accepts link-like props rather than rendering this component directly.

```tsx
const linkProps = useNavLinkViaRuntime({
  href: destination,
  targetPlatform: "openframe",
  openIn: "new-tab",
  onClick: handleBeforeNavigate,
});

return linkProps ? <Button {...linkProps}>Open destination</Button> : null;
```

The hook's returned `onClick` should be passed through unchanged so the caller callback, prevent-default behavior, executor, and panel lifecycle remain consistent.

### Navigating From A Card Or Button

Use `useNavigateViaRuntime` for an action that is not represented by an anchor.

```tsx
const navigate = useNavigateViaRuntime();

function openDetails() {
  navigate({
    href: detailsHref,
    path: detailsPath,
    targetPlatform: "openframe",
  });
}
```

When forwarding a click event into an imperative action, pass only the supported modifier-event fields. The hook intentionally does not accept the complete browser event object.

## Behavioral Guarantees And Edge Cases

- **Missing runtime:** mounting the module outside the required chat runtime throws instead of silently falling back.
- **Missing anchor destination:** `useNavLinkViaRuntime` returns `null` for `null` or `undefined` `href`.
- **Empty imperative destination:** `useNavigateViaRuntime` returns without navigating for a falsy `href`.
- **Caller cancellation:** a caller's anchor callback runs first. Calling `preventDefault()` cancels the module navigation.
- **Same-tab panel lifecycle:** the panel closes only after a handled same-tab navigation and only when a closable chat panel is present.
- **New-tab panel lifecycle:** the panel remains open while the new tab loads.
- **Modifier clicks:** anchor behavior is delegated to the browser and executor; non-anchor behavior is modeled explicitly through `modifierEvent`.
- **Right-clicks on non-anchor controls:** no navigation occurs.
- **Ref support:** the anchor component forwards its ref to the underlying HTML anchor.
- **Attribute policy:** new-tab `target` and `rel` are generated centrally; ordinary accessibility and data attributes remain available to callers.

## Dependency Responsibilities

| Dependency | Responsibility in this module |
| --- | --- |
| `useRequiredChatRuntime` | Provides the mandatory host and embed navigation runtime |
| `useChatPanel` | Provides optional chat-panel cleanup after same-tab navigation |
| `navLinkTarget` | Resolves the effective destination and new-tab decision |
| `newTabAnchorAttrs` | Converts the tab decision into anchor `target` and `rel` attributes |
| `isModifierClick` | Classifies modifier and middle-click input for imperative actions |
| `executeNavigation` | Executes an anchor click through the shared navigation path |
| `executeNavigationImperative` | Executes ordinary non-anchor navigation |
| `executeNewTabNavigation` | Executes explicit new-tab navigation for non-anchor actions |

These utilities are part of the same OpenFrame OSS Library artifact. The frontend application consumes that artifact at the pinned package reference recorded for this repository: `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Testing Considerations

Tests for this module should verify observable contracts rather than implementation details:

1. A link resolves through the runtime-aware target policy.
2. Explicit `openIn` values override the default decision where the policy specifies they should.
3. Caller `onClick` runs before navigation.
4. `preventDefault()` prevents the executor from running.
5. Same-tab handled navigation closes the panel.
6. New-tab navigation leaves the panel open and exposes the expected anchor attributes.
7. A nullable `href` produces `null` from `useNavLinkViaRuntime`.
8. Imperative modifier and middle clicks use the new-tab executor.
9. Right-clicks and missing destinations do not navigate.
10. The ref reaches the rendered anchor.

## Maintenance Notes

When changing this module, preserve the single-decision principle: the anchor component, link-props hook, and imperative hook should continue to derive behavior from the same runtime-aware policy. Changes to new-tab rules, cross-domain `rel` behavior, or panel cleanup should be made in the shared utilities or runtime contract when the behavior is intended to apply to other chat navigation surfaces as well.
