# Chat Header Search Field

The Chat Header Search Field is a client-side React component from the OpenFrame Frontend Core library. It replaces a chat header title area with an inline, full-height search control when chat search is opened. The component owns the input text and animation lifecycle, while the host owns the search query and server-side dialog-list refetching.

The implementation is provided by [`chat-header-search-field.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-header-search-field.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

## Purpose and Responsibilities

The Chat Header Search Field has five primary responsibilities:

- Render an inline search affordance in the chat header rather than adding a separate search bar to the conversation list.
- Keep the current text locally for responsive typing.
- Emit changed search terms after a 300 millisecond debounce.
- Flush an empty search term immediately when the user presses Escape or blurs an empty field.
- Coordinate its leave animation with the parent so the host is notified only after the animation completes, or after a timeout fallback.

The component deliberately does not filter chats locally. `onSearchChange` is the boundary between the presentation component and the host-owned search and data-fetching logic.

## Module Position

The component belongs to the chat component family in OpenFrame Frontend Core. It is used by a chat header or another host that controls whether the search field is mounted. The consuming application is OpenFrame OSS Frontend, which runs the component from the published OpenFrame Frontend Core library.

```mermaid
flowchart LR
    User["Chat user"] --> Header["Chat header host"]
    Header --> Field["Chat Header Search Field"]
    Field --> Core["OpenFrame Frontend Core"]
    Field -->|"debounced query"| Host["Host search state"]
    Host -->|"server-side refetch"| Dialogs["Chat dialog list"]
    Header -->|"collapse callback"| Field
```

## Public API

### ChatHeaderSearchFieldProps

`ChatHeaderSearchFieldProps` defines the host integration contract.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `initialValue` | `string` | `''` | Seeds the local input state when the component mounts. It is intended to represent the current server-side search term. |
| `onSearchChange` | `(query: string) => void` | Required | Receives a changed search term after debouncing, or immediately when the search is cleared by Escape or an empty-field blur. |
| `onCollapse` | `() => void` | Optional | Tells the host that the field can be unmounted after its leave animation finishes. |
| `autoFocus` | `boolean` | `true` | Controls whether the input receives focus when mounted. |
| `className` | `string` | None | Additional classes appended to the root element, for example to customize the open animation. |

### ChatHeaderSearchField

`ChatHeaderSearchField` renders the following visible elements:

- A 24-pixel `SearchIcon` with secondary text styling.
- A borderless text input with the placeholder `Search for Chats`.
- An accessible input label of `Search chats`.

The root is a flexible row that can occupy the available title-area width. The input is disabled while the field is leaving, preventing edits during the interval between collapse initiation and unmount.

## Internal State and Timing

The component maintains four pieces of behavior-critical state:

1. `value` stores the immediate input value and is updated on every input change.
2. `debounced` is the 300 millisecond debounced form of `value`, supplied by the shared `useDebounce` hook.
3. `exiting` records whether the leave animation has started.
4. `collapsedRef` prevents duplicate calls to `onCollapse` if both the animation event and timeout fallback occur.

`lastEmitted` stores the most recent term delivered to the host. The debounce effect compares the current debounced value with this marker, suppressing duplicate callbacks.

```mermaid
flowchart TD
    Mount["Mount with initial value"] --> Local["Store value locally"]
    Local --> Type["User types or deletes"]
    Type --> Debounce["Wait 300 milliseconds"]
    Debounce --> Compare{{"Term changed?"}}
    Compare -->|"Yes"| Emit["Call onSearchChange"]
    Compare -->|"No"| Idle["Keep current host query"]
    Emit --> Idle
    Idle --> Escape["Escape or empty blur"]
    Escape --> Clear["Clear and flush empty term"]
    Clear --> Exit["Start leave animation"]
    Exit --> Complete["Animation end or 240 millisecond fallback"]
    Complete --> Collapse["Call onCollapse once"]
```

## Search Emission Semantics

### Normal Typing

For ordinary typing and deletion, the component waits for the debounced value to settle. It then calls `onSearchChange` only if the settled term differs from `lastEmitted`.

This makes typing responsive without issuing a callback for every keystroke. The component does not trim the query before emitting it; the value passed to `onSearchChange` is the debounced input value.

### Escape

When the input receives an Escape key event, the component:

1. Prevents the browser's default Escape behavior.
2. Clears the local value.
3. Records the empty string as the last emitted value.
4. Calls `onSearchChange('')` synchronously.
5. Starts the leave animation.

Recording the empty value prevents the pending debounce effect from issuing a second empty-query callback before unmounting.

### Blur

On blur, the component checks the current value after trimming whitespace:

- If the trimmed value is empty and the last emitted query is not already empty, it synchronously emits `onSearchChange('')` and begins collapsing.
- If the field contains a non-empty query, it remains open so the filtered state stays visible.
- If the field is already empty and the host query is already empty, it begins collapsing without emitting a redundant callback.

### Collapse During a Pending Debounce

Once `exiting` becomes true, the debounce effect stops emitting. This is important when a user types a query and presses Escape before the 300 millisecond delay: the stale typed query cannot be emitted while the field is leaving.

## Animation and Unmount Coordination

The field is expected to remain mounted during its leave animation. Calling `onCollapse` immediately would allow the parent to remove it before the visual transition completed, so the component separates collapse initiation from collapse completion.

```mermaid
stateDiagram-v2
    [*] --> Entering
    Entering --> Active: "Mounted and enter animation runs"
    Active --> Active: "Input changes"
    Active --> Exiting: "Escape or empty blur"
    Exiting --> Collapsed: "Root animationend"
    Exiting --> Collapsed: "240 millisecond fallback"
    Collapsed --> [*]: "onCollapse allows unmount"
```

The root animation handler finishes the collapse only when both conditions are true:

- The event target is the root itself, which ignores child animation events from the search icon.
- `exiting` is true, which ignores the enter animation.

A 240 millisecond timeout provides a fallback when `animationend` does not fire, such as when reduced-motion behavior or animation utilities prevent the expected event. The `collapsedRef` guard makes the completion operation idempotent.

The open transition uses an enter, fade-in, and slide-in-from-right effect. The leave transition disables pointer events and uses an exit, fade-out, and slide-out-to-right effect while retaining the final frame until unmount.

## Component Interaction

The component's direct interactions are intentionally narrow. Shared library utilities provide debouncing, class composition, and the icon; the host supplies query ownership and lifecycle callbacks.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Field as "Chat Header Search Field"
    participant Debounce as "useDebounce"
    participant Host as "Header host"
    participant Data as "Dialog-list data source"

    User->>Field: "Type search text"
    Field->>Debounce: "Track value"
    Debounce-->>Field: "Settled value after 300 milliseconds"
    Field->>Host: "onSearchChange(query)"
    Host->>Data: "Refetch dialogs server-side"
    Data-->>Host: "Filtered dialog list"
    User->>Field: "Press Escape or blur empty field"
    Field->>Host: "onSearchChange('') immediately"
    Field->>Field: "Play leave animation"
    Field->>Host: "onCollapse after animation or fallback"
```

## Rendering and Accessibility Details

- The component is a client component and uses React state, refs, effects, and callbacks.
- The input is a native text input with `type="text"`.
- `autoFocus` defaults to true because the field is expected to mount in response to an explicit search action.
- The input exposes the accessible label `Search chats`.
- The visual placeholder is `Search for Chats`.
- The input receives `focus:outline-none` styling while retaining the surrounding header affordance.
- The search icon is decorative in the layout and is not used as the input's interaction target.
- The field is disabled during exit, and the root ignores pointer events during its leave transition.

## Integration Guidance

A host integrating the Chat Header Search Field should:

1. Mount it when the chat-header search mode is opened.
2. Pass the current server-side query through `initialValue` when the field is mounted.
3. Store or otherwise own the query received from `onSearchChange`.
4. Refetch or update the chat dialog list in response to that callback; do not expect local filtering from the component.
5. Remove the field in response to `onCollapse`, after the component has completed its exit lifecycle.
6. Preserve a non-empty search mode on blur so users can continue viewing the filtered result.
7. Avoid treating `onSearchChange` as a per-keystroke event; normal input changes are debounced.

The component does not define a search endpoint, dialog-list query shape, loading state, error state, pagination policy, or result rendering. Those concerns remain with the host and its chat-history or dialog-list integration.

## Data and Control Flow Summary

```mermaid
flowchart TD
    Input["Native text input"] --> Value["Local value state"]
    Value --> Shared["Shared useDebounce hook"]
    Shared --> Guard["Compare with last emitted term"]
    Guard --> Callback["onSearchChange callback"]
    Callback --> Query["Host-owned query"]
    Query --> Refetch["Server-side dialog-list refetch"]
    Escape["Escape or empty blur"] --> Immediate["Immediate empty-term callback"]
    Immediate --> Query
    Escape --> Exiting["Exiting state"]
    Exiting --> Animation["Root leave animation"]
    Animation --> Finish["onCollapse once"]
    Exiting --> Timeout["240 millisecond fallback"]
    Timeout --> Finish
```

## Failure Modes and Edge Cases

| Situation | Component behavior | Host implication |
| --- | --- | --- |
| User types quickly | Emits only after the value has been stable for 300 milliseconds. | Treat the callback as a debounced server-query request. |
| User presses Escape before debounce completes | Immediately emits an empty query and suppresses later stale emission. | Clear the server-side filter promptly. |
| User deletes the query and immediately blurs | Immediately emits the empty query during blur handling. | Do not rely on the debounce effect to reset the filter. |
| User blurs with a non-empty query | Keeps the field open. | The active filtered state remains available. |
| `animationend` is not delivered | Completes collapse after 240 milliseconds. | The field should still eventually unmount. |
| Root and child animation events bubble | Only the root's own event can complete collapse. | Child icon animations cannot prematurely trigger unmount. |
| Completion paths race | `collapsedRef` allows only one collapse callback. | `onCollapse` can be treated as a one-time lifecycle signal. |
| `onCollapse` is not provided | The field still enters its exit state, but no parent callback is fired. | A host that controls mounting should normally provide the callback. |

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- The input is seeded from `initialValue` on mount.
- `autoFocus` defaults to enabled and can be disabled.
- Normal changes are emitted after the debounce interval, not immediately.
- Repeated settled values do not produce duplicate callbacks.
- Escape clears and emits an empty query synchronously.
- Escape followed by a pending debounce does not emit the stale query.
- Empty blur clears a previously active query synchronously.
- Non-empty blur does not collapse the field.
- The field becomes disabled while exiting.
- Root animation completion invokes `onCollapse` once.
- A child animation event does not invoke `onCollapse`.
- The timeout fallback invokes `onCollapse` when no animation event arrives.

## Dependencies and Ownership

The implementation is assembled from the OpenFrame Frontend Core library and uses:

- React hooks for local state, lifecycle effects, refs, and stable callbacks.
- The shared `useDebounce` hook for delayed query emission.
- The shared `cn` utility for composing the root class list.
- The generated `SearchIcon` component for the header affordance.

OpenFrame OSS Frontend consumes this functionality through the pinned OpenFrame Frontend Core package. The component source and its exact implementation are maintained in the OpenFrame OSS Library repository, not duplicated in the application repository.

## Source Reference

- [Chat Header Search Field implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-header-search-field.tsx)
