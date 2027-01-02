# Chat Context Picker Keyboard

The Chat Context Picker Keyboard module provides the keyboard-accessibility and focus-management behavior for the chat composer context picker. It is implemented in the OpenFrame Frontend Core library and consumed by the composer’s plus-menu trigger and context-picker surfaces.

The module contains two public hooks:

- `usePlusMenuTrigger`, which manages the `+` button and coordinates focus with the picker.
- `usePickerKeyboard`, which manages row navigation, nested-level transitions, Escape behavior, and focus restoration inside the picker.

The implementation follows the WAI-ARIA menu-button interaction model. It deliberately keeps keyboard behavior separate from the visual components that render the trigger and picker.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The verified source is [`chat-context-picker-keyboard.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-context-picker-keyboard.ts) in the OpenFrame OSS Library.

The OpenFrame OSS Frontend application consumes the frontend-core package through the pinned package preview version recorded in the repository ecosystem metadata. The module itself does not publish an endpoint or perform network I/O; it operates entirely on DOM focus, React state transitions, and callbacks supplied by its host components.

## Responsibilities

The module has four closely related responsibilities:

1. **Trigger keyboard behavior** — open and close the picker from the `+` button and interpret Enter, Space, Arrow Down, Arrow Up, and Escape.
2. **Picker row navigation** — move among enabled menu rows, options, and context rows with wrapping, Home, and End behavior.
3. **Nested picker navigation** — move focus to the first row after a user enters another picker level and allow Escape to return to the previous level.
4. **Focus restoration** — return focus to the `+` button when an interaction inside the picker closes it, while preserving message-box focus for mention-triggered and touch-triggered opens.

It does not render controls, decide which context records are available, or implement the picker’s search and selection logic. Those concerns remain in the host components.

## Architecture Overview

The trigger and picker communicate through `PlusMenuFocusContext`. The trigger owns the button ref and records the requested opening position. The picker registers a callback that can focus its rows and consumes the opening request after the picker has rendered.

```mermaid
flowchart LR
    Composer["Chat Composer"] --> Trigger["ChatComposerPlusMenu"]
    Trigger --> TriggerHook["usePlusMenuTrigger"]
    TriggerHook --> Context["PlusMenuFocusContext"]
    Context --> PickerHook["usePickerKeyboard"]
    PickerHook --> Picker["ChatContextPicker"]
    PickerHook --> Rows["Enabled Picker Rows"]
    TriggerHook --> Button["Plus Button Focus"]
    PickerHook --> Button
```

The code graph identifies `ChatComposerPlusMenu` as a caller of `usePlusMenuTrigger`. `ChatContextPicker` and `RecordPicker` call `usePickerKeyboard`, allowing the same keyboard contract to serve both the general context picker and record-selection flows. Because the available repository graph is partial, the absence of additional callers should not be interpreted as proof that no other consumer exists.

## Focus Coordination

`PlusMenuFocusContext` is a context whose value is either a `PlusMenuFocus` coordinator or `null`. A picker rendered without the `+` trigger can therefore use `usePickerKeyboard` without requiring a trigger-specific parent.

The coordinator exposes three operations:

| Operation | Purpose |
| --- | --- |
| `takeOpenFocus()` | Returns the pending opening position once, then clears it. The result is `first`, `last`, or `null`. |
| `registerFocusRow(focusRow)` | Lets the open picker provide a callback for focusing its first or last enabled row. Returns an unregister function. |
| `focusTrigger()` | Restores focus to the trigger button with `preventScroll: true`. |

The one-shot nature of `takeOpenFocus()` prevents a stale trigger request from affecting a later open. When the picker is closed without consuming a request, the picker explicitly drains it.

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Plus Button
    participant TriggerHook as Trigger Hook
    participant PickerHook as Picker Hook
    participant Rows as Picker Rows

    User->>Trigger: Press Arrow Down or Enter
    Trigger->>TriggerHook: Record first-row request
    TriggerHook->>PickerHook: Toggle picker open
    PickerHook->>TriggerHook: Consume pending focus request
    PickerHook->>Rows: Focus first enabled row
    User->>Rows: Press Escape
    PickerHook->>PickerHook: Try goBack()
    PickerHook->>Trigger: Restore focus when closing
```

## `usePlusMenuTrigger`

### Signature

```typescript
usePlusMenuTrigger(open: boolean, onToggle: () => void)
```

The hook returns:

| Return value | Description |
| --- | --- |
| `ref` | A ref for the trigger `HTMLButtonElement`. |
| `focus` | The `PlusMenuFocusContext` value to provide around the picker. |
| `onPointerDown` | Records the pointer type so touch can be distinguished from mouse input. |
| `onClick` | Determines the opening focus policy and invokes `onToggle`. |
| `onKeyDown` | Handles Escape and directional opening or delegation while the menu is open. |

### Opening Behavior

The hook stores a pending `OpenFocus` value in a ref. The value is consumed by the picker after the open state commits:

- Enter or Space opens with the first row requested through the button click path.
- Arrow Down opens with the first row.
- Arrow Up opens with the last row.
- A mouse click opens with the first row.
- A touch click opens without moving focus from the message box, so the on-screen keyboard remains visible.
- A click that closes an already-open menu does not request a new opening focus.

The implementation identifies keyboard-generated clicks through `event.detail === 0`. Touch behavior is identified from the pointer type captured during `onPointerDown`.

### Behavior While Open

When the menu is already open, Arrow Down and Arrow Up do not toggle it. Instead, the hook prevents the browser’s default behavior and invokes the registered picker focus callback with `first` or `last`. Escape prevents the default action and closes the menu through `onToggle`.

The callback is held in a ref, which means the trigger can delegate focus without requiring a new event handler or coupling itself to the picker’s rendered rows.

## `usePickerKeyboard`

### Options

```typescript
interface PickerKeyboardOptions {
  rootRef: RefObject<HTMLDivElement | null>;
  open: boolean;
  view: string;
  selfFocusing: boolean;
  openedByMention: () => boolean;
  goBack: () => boolean;
  onClose: () => void;
}
```

The hook returns:

| Return value | Description |
| --- | --- |
| `onKeyDown` | Keyboard handler for the picker root. |
| `enterLevel(change)` | Marks a user-driven level change before executing `change`. |
| `leave(action)` | Runs an internal close action and restores trigger focus when appropriate. |

### Row Discovery And Filtering

The hook derives navigable rows from the picker root using `menuRows` and the shared `MENU_ROW_KEYS` mapping. It considers these selectors:

- `[role="menuitem"]`
- `[role="option"]`
- `[data-context-row]`

Every selector excludes disabled, `aria-disabled="true"`, and `aria-hidden="true"` rows. Consequently, selection-limit rows remain visible when rendered but can never receive keyboard focus.

The first-row operation intentionally skips a row marked with `data-context-row="back"`. This makes the first focus target the current level’s own content rather than its Back control. The last-row operation targets the last enabled row.

### Opening And Level Changes

The picker tracks whether it was previously open and whether a level change was initiated from inside the menu:

1. On the first open, it consumes the trigger’s pending focus request.
2. If the menu was opened by an `@` mention filter, it does not move focus into a picker row; typing remains in the message box.
3. If `enterLevel` initiated a view change and the destination is not `selfFocusing`, the first row of the new level receives focus after rendering.
4. A self-focusing level, such as an item-search level, is left to focus its own field.
5. When the menu closes, any unconsumed trigger request is discarded.

`openedByMention` is supplied as a callback over stable state rather than as a changing query value. This is important because the mention query changes as the user types, while the opening decision must be read only during the open transition.

### Navigation Keys

The root handler supports the keys represented by `MENU_ROW_KEYS`:

| Key | Result |
| --- | --- |
| Arrow Down | Move to the next enabled row, wrapping to the beginning. |
| Arrow Up | Move to the previous enabled row, wrapping to the end. |
| Home | Focus the first enabled row. |
| End | Focus the last enabled row. |

If focus is not currently on a discovered row, navigation starts at the first row for forward movement and the last row for backward movement. The handler prevents the browser default once it has a navigable row set.

Home and End are deliberately not intercepted when the event target is an `HTMLInputElement`. In a search field, those keys must continue to move the text caret rather than changing the active menu row.

### Escape And Closing

Escape is always claimed by the picker handler with `preventDefault()`:

1. The hook marks the next transition as an internal navigation attempt.
2. It calls `goBack()`.
3. If `goBack()` returns `true`, the picker moves to its previous level and focus follows the level-change rules.
4. If `goBack()` returns `false`, the hook clears the pending level transition and calls `leave(onClose)`.
5. `leave` restores focus to the `+` trigger only when focus was inside the picker before the close action.

This distinction lets an outer panel or sheet respond to Escape only when the picker did not handle it. It also avoids moving focus when the host closes the picker because of an outside click or another external state change.

```mermaid
flowchart TD
    Key["Picker key event"] --> Escape{{"Escape?"}}
    Escape -->|"No"| Movement["Resolve navigation key"]
    Escape -->|"Yes"| Back["Call goBack()"]
    Back --> Previous{{"Previous level exists?"}}
    Previous -->|"Yes"| First["Enter previous level and focus first row"]
    Previous -->|"No"| Close["Close picker"]
    Close --> Inside{{"Focus was inside picker?"}}
    Inside -->|"Yes"| Trigger["Focus plus trigger"]
    Inside -->|"No"| Host["Leave focus unchanged"]
    Movement --> Rows["Find enabled rows"]
    Rows --> Input{{"Home or End in input?"}}
    Input -->|"Yes"| Caret["Keep input caret behavior"]
    Input -->|"No"| Navigate["Move and wrap among rows"]
```

## Interaction Flows

### Opening From The Trigger

```mermaid
flowchart TD
    Start["User activates plus button"] --> InputType{{"Keyboard, mouse, or touch?"}}
    InputType -->|"Arrow Down"| FirstRequest["Request first row"]
    InputType -->|"Arrow Up"| LastRequest["Request last row"]
    InputType -->|"Enter or Space"| ClickRequest["Request first row"]
    InputType -->|"Mouse click"| MouseRequest["Request first row"]
    InputType -->|"Touch tap"| NoRequest["Keep message-box focus"]
    FirstRequest --> Open["Toggle picker open"]
    LastRequest --> Open
    ClickRequest --> Open
    MouseRequest --> Open
    NoRequest --> Open
    Open --> Commit["Picker open state commits"]
    Commit --> Consume["Picker consumes one-shot request"]
    Consume --> Focus["Focus first or last row when requested"]
```

### Nested-Level Movement

```mermaid
flowchart TD
    Row["User activates a picker row"] --> Enter["Call enterLevel(change)"]
    Enter --> Mark["Mark focus for next level"]
    Mark --> Change["Run supplied view change"]
    Change --> Render["New level renders"]
    Render --> Self{{"Destination self-focuses?"}}
    Self -->|"Yes"| Field["Destination controls its own field focus"]
    Self -->|"No"| First["Focus first enabled row"]
```

## Integration Contract

A host component integrating the module should provide the following arrangement:

1. Attach the returned `ref`, pointer handler, click handler, and key handler from `usePlusMenuTrigger` to the `+` button.
2. Provide the returned `focus` value through `PlusMenuFocusContext` around the picker.
3. Pass a stable picker root ref to `usePickerKeyboard`.
4. Ensure navigable rows are rendered inside that root and use the expected roles or `data-context-row` marker.
5. Call `enterLevel` around user-driven transitions into another picker level.
6. Implement `goBack` so it returns `true` only when it actually moved to a previous level.
7. Use `leave` for closes initiated inside the picker, such as Escape or an upload action.
8. Keep search inputs as real `HTMLInputElement` targets if they should retain native Home and End caret behavior.

The hook does not require a trigger context. If `PlusMenuFocusContext` is `null`, picker navigation still works locally, but opening and closing cannot hand focus to a `+` button.

## Accessibility And Focus Guarantees

The module’s key accessibility guarantees are:

- Disabled or hidden rows are excluded from keyboard navigation.
- Focus does not land on the Back row when a level first opens.
- Arrow navigation wraps within the currently rendered level.
- Home and End provide direct positional navigation.
- Search-field caret navigation is preserved.
- Escape is consumed at the picker level before an outer panel can close.
- Escape returns to the previous level before closing the entire picker.
- Internal closes restore focus to the trigger instead of the document body.
- Touch opening preserves message-box focus and therefore supports mobile keyboard input.
- Focus calls use `preventScroll: true`, avoiding unexpected page movement during menu navigation.

## State And Lifecycle Details

The implementation stores interaction state in refs rather than React state because these values coordinate focus across render commits and should not themselves trigger rendering:

- `openFocus` stores the trigger’s one-shot opening request.
- `focusRow` stores the picker’s currently registered first/last-row callback.
- `pointerType` distinguishes touch from non-touch activation.
- `focusNextLevel` records whether the next view change came from inside the picker.
- `wasOpen` detects the open transition.

The picker registers its row-focus callback only while open and unregisters it when closed or when the context changes. This prevents a stale picker instance from receiving directional focus requests.

## Dependencies And Boundaries

The module’s direct implementation dependencies are small:

- React context and hooks: `createContext`, `useCallback`, `useContext`, `useEffect`, `useMemo`, `useRef`.
- React event and ref types for button, pointer, keyboard, and picker-root integration.
- The frontend-core `menuRows` helper and `MENU_ROW_KEYS` mapping from `menu-row-keys`.
- DOM APIs for `document.activeElement`, `HTMLInputElement`, element containment, and focus.

It does not depend on NATS, chat transport, record APIs, or persistence. Those systems may supply the picker’s data elsewhere in the application, but this module only governs interaction with the already-rendered picker.

## Testing Considerations

The code-graph snapshot identifies no test files for either public hook. The following interaction cases should therefore be covered by host-level or component-level tests when modifying this module:

- Enter, Space, Arrow Down, and Arrow Up opening behavior.
- Mouse versus touch opening focus behavior.
- Escape closing an open trigger and restoring focus.
- Arrow navigation wrapping across enabled rows.
- Home and End navigation.
- Skipping disabled, aria-disabled, and aria-hidden rows.
- Excluding the Back row from first-row focus.
- Preserving Home and End in search inputs.
- Escape returning through nested levels before closing.
- Mention-triggered opens leaving focus in the message box.
- Internal versus external closes and their different focus effects.
- Registration and cleanup of the picker focus callback.

## Summary

Chat Context Picker Keyboard is the interaction layer that makes the composer’s context picker predictable and accessible without coupling keyboard rules to picker rendering. `usePlusMenuTrigger` establishes the opening and trigger-focus contract, while `usePickerKeyboard` applies that contract to enabled rows, nested levels, search fields, and close behavior. Together they provide consistent keyboard navigation for the chat context picker and record-picker consumers supplied by OpenFrame Frontend Core.
