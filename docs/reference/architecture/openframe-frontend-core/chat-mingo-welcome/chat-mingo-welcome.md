# Chat Mingo Welcome

The Chat Mingo Welcome module is the empty-state and transition surface for Mingo chat. It presents a centered Mingo greeting for users without conversations, offers optional quick actions, advertises Guide mode when that action is available, and switches to conversation history for returning users.

The module is implemented by `MingoWelcome` in the OpenFrame OSS Library and is consumed at runtime by this repository's `apps/web` application through the `@flamingo-stack/openframe-frontend-core` package. The implementation is intentionally configurable: OpenFrame supplies the default copy and visual behavior, while hosts can override content, persistence, loading, retry, and Guide-mode integration.

Source implementation: [mingo-welcome.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-welcome.tsx)

## Purpose And Responsibilities

Chat Mingo Welcome owns the presentation logic for the top-level Mingo landing state. Its responsibilities are:

- Render the default greeting, Mingo identity mark, and explanatory subtitle.
- Replace the greeting with caller-supplied dialog history when conversations exist.
- Prevent a new-user layout from flashing while the first history page is loading.
- Present a retryable error state when dialog loading fails without cached content.
- Pin promotional content and quick-action chips above the chat input.
- Add the `Start Guide Chat` action when the host can switch the chat into Guide mode.
- Persist dismissal of the one-time onboarding promo in either local or session storage.
- Add scroll-edge fades to the greeting and history scroll regions.
- Preserve layout stability while quick actions are loading.

It does not fetch dialog history, retrieve quick actions, send chat prompts, or implement Guide mode itself. Those behaviors remain with the host and the supporting chat components.

## Architecture Overview

The component is a presentational coordinator. It combines host-owned state with reusable library components rather than owning a chat transport or dialog store.

```mermaid
flowchart TD
    Host["Mingo chat host"] --> Welcome["MingoWelcome"]
    Host --> History["Dialog history React node"]
    Welcome --> Greeting["Greeting and Mingo mark"]
    Welcome --> Promo["Dismissible onboarding promo"]
    Welcome --> Actions["Mingo quick-action wall"]
    Welcome --> HistoryComponent["Mingo chat history"]
    Welcome --> Loading["Loading scope and history skeleton"]
    Welcome --> Scroll["Scroll-fade overlays"]
    Welcome --> Storage["Local or session storage"]
    Actions --> Guide["Start Guide Chat callback"]
    Actions --> Prompt["Host-owned quick-action behavior"]
```

### Component Boundaries

| Component | Role in Chat Mingo Welcome |
| --- | --- |
| `MingoWelcome` | Resolves the user state and composes the visible regions. |
| `MingoWelcomePromo` | Describes the title and description of the optional onboarding notice. |
| `MingoWelcomeProps` | Defines content, state, persistence, callbacks, and layout inputs. |
| `MingoChatHistory` | Draws the first-page loading skeleton when history is unresolved and can be supplied by the host as returning-user content. |
| `MingoQuickActionWall` | Renders the pinned leading Guide chip and the host-provided quick actions. |
| `AgentMark` | Renders the Mingo identity mark using the configured agent identity. |
| `useLoadingScope` | Adds page- or subtree-level loading state to the explicit history loading flag. |
| `useIsHydrated` | Gates browser storage access so server rendering does not touch `window`. |
| `useScrollFade` and `ScrollFadeOverlay` | Indicate that scrollable content continues beyond the visible edge. |
| `Button` | Provides the retry and promo-dismiss controls. |

## Rendering Model

The root is a vertically oriented flex container with a minimum height of zero and flexible height. Its responsive container context is deliberately based on the panel rather than the viewport. This matters when Mingo is rendered in a drawer whose width differs from the browser window.

The visible layout has two conceptual regions:

1. **Main region:** greeting, history, skeleton, or load-error content.
2. **Pinned region:** onboarding promo and quick-action chips, kept above the chat input when the state is resolved.

```mermaid
flowchart TD
    Root["MingoWelcome root"] --> Decision["Resolve visible main content"]
    Decision --> Provided["dialogHistory is provided"]
    Decision --> Error["loadError is true"]
    Decision --> LoadingState["History is loading"]
    Decision --> Empty["New-user greeting"]
    Provided --> MainHistory["Render supplied history"]
    Error --> ErrorPanel["Render error and optional retry"]
    LoadingState --> Skeleton["Render MingoChatHistory skeleton"]
    Empty --> GreetingPanel["Render greeting and identity"]
    MainHistory --> PinnedCheck["Resolve pinned region"]
    ErrorPanel --> HiddenPinned["Hide promo and actions"]
    Skeleton --> HiddenPinned
    GreetingPanel --> PinnedCheck
    PinnedCheck --> Pinned["Render promo and quick actions"]
    PinnedCheck --> NoPinned["Render no pinned region"]
```

## Rendering Precedence

The implementation uses a strict precedence order so that stale or incomplete data cannot be presented as an empty account:

1. **`dialogHistory` provided:** render it directly. This branch wins even if loading or error flags are also set. The supplied history is expected to own its scroll region.
2. **`loadError` true without supplied history:** render the error panel. This takes priority over loading and avoids advertising Guide mode when the dialog request actually failed.
3. **History loading:** render `MingoChatHistory` with an empty dialog array and its `loading` flag. The history component draws one page of skeleton rows.
4. **Resolved empty state:** render the greeting and Mingo mark.

The pinned region is visible when either dialog history is supplied or the component is in the resolved non-error, non-loading state. It is hidden while the first page is loading and while an uncached load error is shown.

## New-User And Returning-User States

### New User

A new user receives the default heading, subtitle, and an optional onboarding promo. If `onStartGuideChat` is supplied, the component prepends a yellow `Start Guide Chat` chip to the quick-action row and enables the default promo when no explicit promo is supplied.

### Returning User

When `hasExistingChats` is true, the onboarding promo is suppressed. The Guide chip, when enabled, changes to the muted `outline` variant. The host normally supplies `dialogHistory` so the history replaces the greeting and feature area while the quick-action row remains pinned below it.

The component does not infer `hasExistingChats` from the dialog list. The host is responsible for coordinating the history request and passing the resolved state.

## Public API

### `MingoWelcomePromo`

`MingoWelcomePromo` contains the content for the one-time notification:

- `title`: renderable title content.
- `description`: renderable explanatory content.

Both fields use `ReactNode`, allowing hosts to supply plain text or richer inline content.

### `MingoQuickAction`

Each quick action contains:

- `id`: stable React key.
- `label`: short chip label.
- `icon`: optional renderable icon.
- `variant`: optional `primary` or `outline` presentation.
- `onClick`: optional callback for host-owned behavior.
- `prompt`: optional full prompt. The host can use this instead of the short label when dispatching a chat request. If omitted, the label is the fallback prompt.

The component creates the leading Guide action itself when `onStartGuideChat` exists. That generated action is kept separate from `quickActions`, so it does not become part of the quick-action wall's `All` list.

### `MingoWelcomeProps`

| Prop | Default | Behavior |
| --- | --- | --- |
| `title` | `Hey, I'm Mingo` | Greeting heading override. |
| `subtitle` | OpenFrame technical-task copy | Greeting sub-line. |
| `promo` | Default promo when Guide mode is wired | Set to `null` to hide it, or provide custom content. |
| `promoStorageKey` | `mingo-welcome:promo-dismissed` | Storage key for dismissal. |
| `promoStorage` | `local` | Use `local` for cross-session persistence or `session` for tab-scoped persistence. |
| `quickActions` | Empty array | Host-provided actions shown after the leading Guide action. |
| `hasExistingChats` | `false` | Suppresses the promo and changes the Guide chip styling. |
| `dialogHistory` | Not provided | Returning-user content that replaces the greeting and grid. |
| `isLoadingHistory` | `false` | Indicates that the first dialog page is unresolved. |
| `historyPageSize` | `CHAT_HISTORY_PAGE_SIZE` downstream | Number of skeleton rows requested from `MingoChatHistory`. |
| `loadError` | `false` | Shows the retryable error state when no history content is supplied. |
| `onRetry` | Not provided | Adds the `Try again` button to the error state. |
| `onStartGuideChat` | Not provided | Enables the Guide chip and, by default, the Guide promo. |
| `quickActionsLoading` | `false` | Keeps the action row in its loading form when actions are not available yet. |
| `quickActionAccent` | Downstream default | Controls the quick-action row's own `All` glyph tint. |
| `className` | Empty string | Appends classes to the root element. |

## State And Data Flow

The component's state is derived from three sources:

- **Host state:** dialog history, loading status, errors, callbacks, and quick-action data.
- **Loading context:** `useLoadingScope()` contributes a page-level loading signal.
- **Browser state:** hydration status and the configured storage object determine whether the promo was dismissed.

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Welcome as MingoWelcome
    participant Storage as Browser storage
    participant Wall as Quick-action wall
    participant History as Chat history
    Host->>Welcome: Provide props and loading state
    Welcome->>Welcome: Resolve history precedence
    alt First page loading
        Welcome->>History: Render empty dialogs with loading enabled
        History-->>Welcome: Render skeleton rows
    else Load error without cached history
        Welcome->>Welcome: Render retry panel
    else Resolved empty or returning state
        Welcome->>Storage: Read dismissal after hydration
        Welcome->>Wall: Render pinned promo and actions
    end
    Host->>Welcome: Click Guide or retry
    Welcome->>Host: Invoke supplied callback
```

## Promo Dismissal And Hydration

The promo has two dismissal layers:

1. `dismissedThisSession`, an in-memory state flag that hides the notice immediately after the close control is clicked.
2. A persisted value of `1` under `promoStorageKey`, stored in either `window.localStorage` or `window.sessionStorage`.

Storage access is gated by `useIsHydrated`. The server render and the initial hydration render do not access `window`, which keeps the component safe for server rendering. Once hydration is available, the component reads storage during memoized derivation and removes the promo on the next render if it was previously dismissed.

Storage failures are intentionally non-fatal. Private browsing restrictions, blocked cookies, or unavailable storage are caught. In that case the promo remains visible until dismissed in memory, and the rest of the welcome surface continues to operate.

The resolved promo follows this order:

- Existing chats always resolve to no promo.
- An explicit `promo` value, including `null`, is respected.
- An omitted promo uses the OpenFrame default only when `onStartGuideChat` is available.
- Without a Guide callback, the default promo is suppressed because it would point to no action.

## Loading, Error, And Retry Behavior

### Loading

`historyLoading` is true when either `useLoadingScope()` or `isLoadingHistory` is true. The component passes an empty, immutable dialog array to `MingoChatHistory` with `loading` enabled. This preserves the expected history height and prevents a new-user greeting from flashing before the first page resolves.

`quickActionsLoading` affects only the quick-action wall. The loading form is enabled only when no quick actions have arrived, so already available actions are not replaced by a skeleton.

### Error

`loadError` is evaluated before `historyLoading` unless `dialogHistory` is supplied. The error panel contains:

- An alert icon.
- A concise failure heading.
- A connection-oriented explanation.
- A `Try again` outline button when `onRetry` is available.

If no retry callback is supplied, the component still explains the failure but renders no inert control.

### Retry

Retry behavior is delegated completely to `onRetry`. The component does not restart a request, clear caches, or alter loading flags itself. The host should update the relevant props after retrying so the component can move from the error branch to loading or resolved content.

## Scroll And Layout Behavior

The greeting region is independently scrollable and uses a flex-growing content area to center the Mingo identity and greeting while keeping the lower content anchored. Its scroll container uses overscroll containment.

`useScrollFade` tracks whether content is hidden above or below the scroll viewport. `ScrollFadeOverlay` then renders a 48-pixel edge gradient only in the direction where more content exists. The same affordance is used by `MingoChatHistory` when the host supplies that component as dialog history.

The promo and quick-action wall are outside the greeting scroll region. They therefore remain pinned above the chat input instead of scrolling away with the greeting. The root uses a container query context so the promo's leading down arrow appears at the panel's wide breakpoint rather than at a viewport-wide breakpoint.

## Guide Action Semantics

`onStartGuideChat` is the integration boundary for Guide mode:

- If absent, the generated Guide action is omitted and the default promo is disabled.
- If present, the generated action is inserted before host actions.
- The generated action uses the stable identifier `start-guide-chat`.
- New users receive the `primary` variant.
- Returning users receive the `outline` variant.
- Clicking the action invokes the callback supplied by the host.

The action does not itself change chat mode or send a message. The host callback must perform that transition.

## Accessibility And Interaction Notes

- The Mingo mark is rendered as decorative content with an empty accessible label through `AgentMark`.
- The promo dismissal control exposes the accessible name `Dismiss`.
- The retry control uses the visible label `Try again`.
- Quick-action accessibility and keyboard behavior are delegated to `MingoQuickActionWall` and its child action components.
- The error state remains understandable when no retry callback is available because its explanatory text is rendered independently of the button.

## Integration Guidance

A host integrating Chat Mingo Welcome should:

1. Fetch or subscribe to the first dialog page outside the component.
2. Pass `isLoadingHistory` while the first page is unresolved.
3. Pass `loadError` when the request fails and no cached history is usable.
4. Pass `dialogHistory` after the returning-user history surface is ready.
5. Set `hasExistingChats` from the resolved account state rather than from a transient loading response.
6. Provide `onStartGuideChat` only when the host can switch to Guide mode.
7. Supply stable quick-action identifiers and use `prompt` for the full request text when the chip label is abbreviated.
8. Provide `onRetry` if the host can safely repeat the dialog-list request.
9. Choose `promoStorage: 'session'` when dismissal should be limited to the current tab, otherwise use the default local persistence.
10. Keep the chat input outside the component so the pinned region can remain immediately above it.

## Failure Modes And Safeguards

| Condition | Result |
| --- | --- |
| Storage is unavailable or throws | Promo persistence is skipped, but in-memory dismissal still works. |
| Dialog request fails with no cached content | Error and optional retry are shown instead of a misleading new-user state. |
| Dialog request is still pending | History skeleton is shown and pinned content is hidden. |
| Guide callback is missing | Guide chip and default Guide promo are suppressed. |
| Existing chats are present | Promo is suppressed and the Guide chip becomes outlined. |
| Explicit `dialogHistory` is supplied with loading or error flags | Supplied history wins and is rendered directly. |
| Quick actions have not arrived | The wall can reserve its loading shape when `quickActionsLoading` is true. |
| Panel is narrow | Promo arrow remains hidden until the panel-wide container breakpoint is reached. |

## Dependency And Ownership Summary

Chat Mingo Welcome is a UI module of the OpenFrame OSS Library rather than a standalone data service. Its runtime dependency path is:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe frontend core package"]
    Package --> Welcome["MingoWelcome"]
    Welcome --> ChatHistory["MingoChatHistory"]
    Welcome --> QuickWall["MingoQuickActionWall"]
    Welcome --> SharedUi["Shared loading and scroll UI"]
    Welcome --> HostState["Host callbacks and dialog state"]
```

The frontend package is consumed from the OpenFrame OSS Library artifact version recorded by the repository ecosystem metadata. The source file and supporting components therefore evolve in the library repository, while this repository's application supplies the runtime callbacks, dialog state, and chat-mode integration.

## Testing Considerations

Tests for an integration should cover the state boundaries rather than implementation details:

- Default greeting and subtitle rendering.
- Explicit title and subtitle overrides.
- Guide action presence only when `onStartGuideChat` is supplied.
- Primary versus outline Guide styling for new and returning users.
- Promo defaulting, explicit replacement, and explicit `null` suppression.
- Promo dismissal using local storage and session storage.
- Storage exceptions without a component crash.
- Supplied history taking precedence over loading and error flags.
- Error taking precedence over loading when no history is supplied.
- Retry button presence only when `onRetry` exists.
- History skeleton rendering during first-page loading.
- Quick-action loading state before actions arrive.
- Pinned content remaining outside the greeting scroll region.
- Scroll fades appearing only when content is hidden above or below the viewport.

## Operational Summary

Chat Mingo Welcome is the boundary between the host's dialog lifecycle and Mingo's empty-state presentation. It makes the new-versus-returning decision visible without owning data fetching, prevents misleading intermediate states, keeps Guide onboarding discoverable, and preserves a stable chat layout while asynchronous history and quick actions settle.