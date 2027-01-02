# Use Search Collapse Ui

The Use Search Collapse Ui module provides the focus and visibility state for a collapsible search bar. It is implemented by the `useSearchCollapse` React hook in the OpenFrame frontend core library and is consumed by applications that render a search field which becomes a magnifier until it is focused or contains a value.

The hook coordinates three concerns:

- Whether the search field is currently collapsed.
- How the search field expands and returns focus to its trigger.
- How focus transitions affect the field without hiding an active search or filter.

Source implementation: [use-search-collapse.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/use-search-collapse.ts)

## Module Role

Use Search Collapse Ui is a small UI-state adapter rather than a search engine. It does not perform filtering, change a query, manage search results, or persist state. The surrounding search component owns the input value and any chips or filters; the hook only receives whether the bar contains something and uses that information to decide whether it may collapse.

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact. In this repository, that artifact is consumed from the pinned package preview version `0.0.1124`.

```mermaid
flowchart LR
    SearchContainer["Search bar container"] --> Hook["useSearchCollapse"]
    SearchInput["Search input"] --> Hook
    Hook --> Visibility["Collapsed state"]
    Hook --> Trigger["Magnifier trigger ref"]
    Hook --> FocusHandlers["Container focus handlers"]
    Hook --> SearchContainer
```

## Public API

`useSearchCollapse` accepts one object with three properties:

| Property | Type | Meaning |
| --- | --- | --- |
| `collapsible` | `boolean` | Enables compact behavior. When false, the field is treated as permanently visible and focus handlers are not installed. |
| `holdsSomething` | `boolean` | Indicates that the bar contains text or a chip. A non-empty bar remains visible even after focus leaves it. |
| `inputRef` | `RefObject<HTMLInputElement \| null>` | Ref for the actual search input. Expansion focuses this element after the expanded state has rendered. |

The hook returns:

| Return value | Type or shape | Purpose |
| --- | --- | --- |
| `collapsed` | `boolean` | True only when the bar is collapsible, unfocused, and empty. |
| `triggerRef` | `RefObject<HTMLButtonElement \| null>` | Ref for the magnifier button that opens the field and receives focus when an empty field closes. |
| `expand` | `() => void` | Synchronously marks the field open, then focuses the input. |
| `collapseIfEmpty` | `() => boolean` | Attempts to close an empty collapsible bar. Returns true when the trigger successfully receives focus and false when the bar remains open. |
| `focusProps` | Object containing `onFocus` and `onBlur`, or `{}` | Props for the wrapper around the search bar and any content opened by it. Empty when the bar is not collapsible. |

## State Model

The hook stores only one piece of React state: `hasFocus`. It also creates one stable trigger ref. The externally supplied `holdsSomething` value is deliberately not copied into local state, so the parent remains the source of truth for query text and selected chips.

The returned `collapsed` value is derived as:

```text
collapsed = collapsible AND NOT hasFocus AND NOT holdsSomething
```

This means an empty field can collapse after focus leaves, while a field containing text or a chip stays visible. A non-collapsible field is never reported as collapsed.

```mermaid
stateDiagram-v2
    [*] --> Compact
    Compact --> Open : expand
    Open --> Open : focus enters wrapper
    Open --> Compact : empty blur leaves wrapper
    Open --> Retained : value or chip exists
    Retained --> Retained : focus leaves wrapper
    Retained --> Open : value or chip is cleared
    Compact --> Open : focus enters input
    Open --> Compact : collapseIfEmpty succeeds
    Open --> Open : collapseIfEmpty cannot focus trigger
```

The `Retained` state in the diagram is a derived UI condition rather than a separate hook state. It represents `holdsSomething === true` while the bar is not focused.

## Focus and Keyboard Behavior

### Expansion

`expand` performs two operations in a deliberate order:

1. `flushSync` sets `hasFocus` to true so React renders the expanded field immediately.
2. The hook focuses `inputRef.current`.

Rendering the expanded field before moving focus prevents focus from being sent to an element that is still hidden. The synchronous update also supports touch devices, where the keyboard should open as part of the user's tap rather than after an unrelated delayed render.

### Focus Entry

When `collapsible` is true, `focusProps.onFocus` is attached to the surrounding element. It opens the bar when focus enters anything other than the magnifier trigger. This distinction preserves keyboard navigation: tabbing past the trigger does not unexpectedly open the search field.

### Collapse on Blur

`focusProps.onBlur` closes the bar only when both conditions are true:

- The next focus target is outside the wrapper.
- The active element is not still the blurred target.

The second check protects against focus situations involving another window or overlay. A focus transition inside the wrapper does not close the field because `relatedTarget` remains contained by the current target.

### Escape and Trigger Focus

The hook itself does not listen for the Escape key. A search-input component can call `collapseIfEmpty` from its Escape handling. When closure is allowed, `collapse` synchronously marks the bar closed and focuses `triggerRef`. If the trigger becomes the active element, the operation succeeds. If it cannot take focus, the hook reopens the bar and returns `false`, preventing the UI from claiming that focus was successfully returned to the magnifier.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Magnifier trigger
    participant Hook as useSearchCollapse
    participant Input as Search input
    participant Wrapper as Search wrapper

    User->>Trigger: Activate magnifier
    Trigger->>Hook: expand()
    Hook->>Hook: flushSync(hasFocus = true)
    Hook->>Input: focus()
    Input-->>User: Expanded field receives focus
    User->>Input: Enter text or select a chip
    Input->>Hook: Parent updates holdsSomething
    Hook-->>Wrapper: collapsed becomes false
    User->>Wrapper: Move focus outside
    Wrapper->>Hook: onBlur(event)
    Hook->>Hook: Check relatedTarget and activeElement
    alt Bar is empty
        Hook-->>Wrapper: Clear hasFocus
        Wrapper-->>User: Return to compact magnifier
    else Bar holds text or a chip
        Hook-->>Wrapper: Keep bar visible
    end
```

## Component Integration

The hook is designed for a wrapper, a trigger button, and an input. The parent component should:

1. Create an input ref and pass it to the hook.
2. Attach `triggerRef` to the magnifier button.
3. Spread `focusProps` onto the wrapper that contains the trigger and expanded search UI.
4. Use `collapsed` to choose the compact presentation.
5. Call `expand` from the magnifier button.
6. Call `collapseIfEmpty` when an empty search input handles Escape or another explicit close action.
7. Compute `holdsSomething` from the actual query and chip state.

The following example shows the integration contract. Component markup and styling are intentionally omitted so the hook can be used with the application's existing search-input implementation.

```tsx
import { useRef } from 'react';
import { useSearchCollapse } from 'openframe-frontend-core';

export function SearchBar({ query, hasFilter, onQueryChange }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const holdsSomething = query.length > 0 || hasFilter;
  const search = useSearchCollapse({
    collapsible: true,
    holdsSomething,
    inputRef,
  });

  return (
    <div {...search.focusProps} data-collapsed={search.collapsed}>
      <button ref={search.triggerRef} onClick={search.expand} aria-label="Search" />
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !holdsSomething) {
            search.collapseIfEmpty();
          }
        }}
      />
    </div>
  );
}
```

The import name in an application may differ according to its package-export configuration. The behavior and hook contract shown above are based on the source implementation.

## Process Rules

### When the Bar Collapses

A bar collapses only when `collapsible` is true, `hasFocus` is false, and `holdsSomething` is false. Consequently:

- A wide-layout search bar can pass `collapsible: false` and remain visible.
- A focused empty search remains expanded.
- A search with entered text remains expanded after blur.
- A search with a selected chip remains expanded after blur.
- Clearing the last value permits the next focus exit to collapse the bar.

### When an Explicit Close Fails

The close operation is defensive. It first renders the compact state, then focuses the trigger. If the trigger cannot become active, the hook restores the open state. Consumers can use the boolean result of `collapseIfEmpty` when they need to coordinate additional keyboard or overlay behavior.

```mermaid
flowchart TD
    Start["Close request"] --> IsAllowed{"Collapsible and empty?"}
    IsAllowed -->|"No"| StayOpen["Keep current presentation"]
    IsAllowed -->|"Yes"| RenderClosed["Synchronously set hasFocus to false"]
    RenderClosed --> FocusTrigger["Focus magnifier trigger"]
    FocusTrigger --> TriggerActive{"Trigger is active element?"}
    TriggerActive -->|"Yes"| Closed["Return true and stay compact"]
    TriggerActive -->|"No"| RestoreOpen["Restore hasFocus to true"]
    RestoreOpen --> Failed["Return false and stay open"]
```

## Dependency Boundary

The implementation has a deliberately narrow dependency surface:

- React supplies `useRef`, `useState`, `FocusEvent`, and `RefObject`.
- React DOM supplies `flushSync` for the render-before-focus guarantee.
- The parent search component supplies the input ref and the `holdsSomething` decision.
- The browser focus model supplies `document.activeElement`, `relatedTarget`, and element focus behavior.

It does not depend on search-result APIs, URL state, NATS, authentication, or data-fetching services. Search-result rendering and query management therefore remain outside this module.

```mermaid
flowchart TD
    React["React hooks and types"] --> SearchHook["useSearchCollapse"]
    ReactDom["React DOM flushSync"] --> SearchHook
    Browser["Browser focus state"] --> SearchHook
    Parent["Parent search component"] -->|"inputRef and holdsSomething"| SearchHook
    SearchHook -->|"collapsed, refs, handlers"| Parent
```

## Accessibility Considerations

The hook preserves a logical keyboard path between the magnifier and the input:

- Activating the magnifier opens the field and moves focus into it.
- Tabbing past the magnifier does not force the field open.
- Closing an empty field attempts to return focus to the magnifier.
- A non-empty search is not hidden merely because focus moved elsewhere.

The parent component remains responsible for accessible names, button semantics, input labels, focus-visible styling, chip announcements, and communicating result updates. The hook does not provide ARIA attributes or announce state changes.

## Testing Guidance

Tests for an integration should cover the following observable behavior:

| Scenario | Expected result |
| --- | --- |
| Non-collapsible bar | `collapsed` is false and `focusProps` is empty. |
| Collapsible empty bar on initial render | `collapsed` is true. |
| Calling `expand` | The bar opens and the input receives focus. |
| Focus enters the input or wrapper | The bar opens. |
| Focus moves within the wrapper | The bar stays open. |
| Empty bar loses focus to an external target | The bar collapses. |
| Bar contains text or a chip and loses focus | The bar stays visible. |
| Empty bar closes and trigger can focus | `collapseIfEmpty` returns true and focus returns to the trigger. |
| Empty bar closes but trigger cannot focus | `collapseIfEmpty` returns false and the bar reopens. |
| Tabbing from the trigger without entering the field | The focus handler does not open the bar solely because the trigger lost focus. |

When testing focus transitions, use real or suitably modeled DOM focus behavior so `document.activeElement`, `relatedTarget`, and containment checks behave like they do in the browser.

## Maintenance Notes

The central invariant is that an active search must not be hidden. Changes to collapse logic should preserve the relationship between `holdsSomething`, focus ownership, and trigger focus. In particular, avoid replacing the synchronous state updates with delayed updates unless the focus behavior has been revalidated on both keyboard and touch devices.

The module's implementation is currently one hook, `useSearchCollapse`, with no child modules. Related search inputs, filters, and result components may consume its return values, but they own their own query and result behavior.