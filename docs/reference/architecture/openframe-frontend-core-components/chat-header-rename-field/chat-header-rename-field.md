# Chat Header Rename Field

The Chat Header Rename Field module provides the inline title editor used when a chat header switches from display mode to rename mode. It is a small, controlled-input boundary: the component owns the temporary text and interaction lifecycle, while the host decides how to persist, validate, or interpret the submitted title.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is in the [Chat Header Rename Field source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-header-rename-field.tsx).

## Purpose and Scope

Chat Header Rename Field is responsible for the interaction details of inline chat renaming:

- Presents the current chat title in an editable input.
- Focuses the input and selects its existing text when mounted.
- Updates local draft text as the user types.
- Submits on Enter or when focus leaves the field.
- Cancels on Escape.
- Ignores Enter while an input method editor is composing a candidate value.
- Guarantees that only the first terminal action invokes a callback.
- Leaves empty-title and unchanged-title policy to the host application.

The component does not perform persistence, asynchronous validation, title normalization, routing, toast display, or error rendering. Those behaviors belong to the component that provides `onSubmit` and `onCancel`.

## Architecture Overview

Chat Header Rename Field is a leaf presentation component from the OpenFrame OSS Library. The chat header owns the mode transition and supplies the initial title and terminal callbacks. The field owns only the transient draft and the settled state.

```mermaid
flowchart TD
    Header["Chat Header"] -->|"initialValue"| RenameField["Chat Header Rename Field"]
    Header -->|"onSubmit"| RenamePolicy["Host Rename Policy"]
    Header -->|"onCancel"| RenamePolicy
    RenameField -->|"draft title"| Input["Native Input"]
    RenamePolicy --> Persistence["Host Persistence or State Update"]
    RenameField -->|"cn utility"| Styling["OpenFrame Styling Utility"]
```

The component is used by `MingoChatHeader` in the library. The header renders the rename field as part of its title-editing path and is responsible for unmounting it after either callback settles the interaction.

## Core Components

### Chat Header Rename Field

`ChatHeaderRenameField` is a client-side React function component with the following signature:

```typescript
function ChatHeaderRenameField(
  props: ChatHeaderRenameFieldProps,
): JSX.Element
```

The component renders one native input. It initializes local state from `initialValue`, creates a ref for the input element, and creates a second ref used as a one-way terminal-state guard.

### Chat Header Rename Field Props

```typescript
interface ChatHeaderRenameFieldProps {
  initialValue: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
  className?: string;
}
```

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `initialValue` | `string` | Yes | Initial draft and title text selected after mount. |
| `onSubmit` | `(value: string) => void` | Yes | Called with the raw draft when Enter is accepted or the input loses focus. |
| `onCancel` | `() => void` | Yes | Called when Escape is accepted. |
| `className` | `string` | No | Appended to the component's built-in class list through `cn`. |

The callbacks receive no built-in trimming or equality filtering. The host decides whether an empty string, whitespace-only value, or unchanged value should be saved, ignored, or rejected.

## State and Refs

The component has three pieces of interaction state:

1. **Draft value** — `useState(initialValue)` stores the text currently shown by the input.
2. **Input element reference** — `useRef<HTMLInputElement>(null)` lets the mount effect focus and select the native input.
3. **Settled guard** — `useRef(false)` records whether submission or cancellation has already happened.

The settled guard is intentionally not React state. It changes synchronously without causing a render and remains available to event handlers during the short interval in which unmounting can produce a blur event.

```mermaid
flowchart LR
    Mount["Mount"] --> Initialize["Draft = initialValue"]
    Initialize --> Focus["Focus and select input"]
    Focus --> Editing["Editing"]
    Editing --> Decision{{"Terminal event?"}}
    Decision -->|"Enter or blur"| Submit["Mark settled and call onSubmit"]
    Decision -->|"Escape"| Cancel["Mark settled and call onCancel"]
    Submit --> Unmount["Host unmounts field"]
    Cancel --> Unmount
    Unmount --> Ignore["Any later blur is ignored"]
```

## Interaction Behavior

### Mount and Selection

A mount-only effect reads the input reference, focuses the input with `preventScroll: true`, and selects all existing text. This makes the common rename workflow immediate: typing replaces the current title instead of appending to it.

If the ref is unavailable, the effect exits without throwing. The component still renders and remains usable through ordinary pointer and keyboard interaction.

### Text Editing

The input is controlled by the component's `value` state. Every change event replaces the draft with the native input's current value. No transformation is applied.

```mermaid
sequenceDiagram
    participant User
    participant Input as Native Input
    participant Field as Chat Header Rename Field
    participant Host as Header Host
    User->>Input: Type title text
    Input->>Field: onChange(next value)
    Field->>Field: Update draft state
    User->>Input: Press Enter, Escape, or move focus
    Field->>Host: Invoke the first applicable terminal callback
    Host->>Field: Unmount rename field
```

### Enter Submission

When the input receives Enter, the component first checks `e.nativeEvent.isComposing`. If composition is active, the event is ignored so an input method editor can commit its candidate text without accidentally submitting the rename.

For a non-composing Enter event, the component prevents the browser's default behavior and calls `settle(true)`. If the interaction has not already settled, `settle` marks it settled and invokes `onSubmit(value)`.

### Escape Cancellation

Escape is treated as a local cancellation action. The component prevents the default behavior, stops propagation, and calls `settle(false)`.

Stopping propagation is important when an ancestor also assigns meaning to Escape, such as navigating back or closing a surrounding panel. The rename field consumes the key before that ancestor can handle it.

### Blur Submission

The input calls `settle(true)` on blur. Blur therefore submits the current raw draft, including an empty or unchanged value. The host callback is the policy boundary for deciding what that value means.

### Idempotent Settlement

`settle` returns immediately when `settledRef.current` is already true. This protects the component from duplicate terminal actions, especially the following sequence:

1. The user presses Escape.
2. `onCancel` causes the header to remove the field.
3. Removing the focused input causes a blur event.
4. The blur handler runs after cancellation.
5. The settled guard prevents an unintended second submission.

The same guard also prevents repeated callbacks from multiple terminal events occurring close together.

## Event and Data Flow

```mermaid
flowchart TD
    Start["Mounted title editor"] --> Draft["Input displays draft value"]
    Draft --> Change["onChange updates draft"]
    Change --> Draft
    Draft --> Key{{"Keyboard event"}}
    Key -->|"Composing Enter"| Draft
    Key -->|"Non-composing Enter"| Save["settle true"]
    Key -->|"Escape"| Abort["settle false"]
    Draft --> Blur["Input loses focus"]
    Blur --> Save
    Save --> Guard{{"Already settled?"}}
    Abort --> Guard
    Guard -->|"Yes"| Done["No callback"]
    Guard -->|"No"| Mark["Set settled ref"]
    Mark --> Route{{"Save or cancel?"}}
    Route -->|"Save"| Submit["onSubmit raw value"]
    Route -->|"Cancel"| Cancel["onCancel"]
```

## Rendering and Styling

The rendered element is a single native `input` with these notable properties:

- `ref` connects the element to the focus-and-selection effect.
- `value` reflects the local draft.
- `aria-label="Chat name"` provides an accessible name when no visible label is present.
- `onChange`, `onKeyDown`, and `onBlur` implement the interaction contract.
- `className` combines built-in classes with the optional caller-provided classes using the library's `cn` utility.

The built-in classes establish a compact, full-width header field with an accent border, themed background and text colors, rounded corners, horizontal padding, and an H3 text scale. `min-w-0` allows the field to shrink inside constrained header layouts, while `outline-none` leaves the visible focus treatment to the component's border and surrounding design system.

## Integration Contract

The host should mount Chat Header Rename Field only while the chat title is in rename mode and unmount it after either callback. A typical integration supplies the currently displayed title and delegates policy to a host handler.

```tsx
<ChatHeaderRenameField
  initialValue={chatTitle}
  onSubmit={draft => {
    // Validate, normalize, persist, or ignore the raw draft here.
    finishRename(draft)
  }}
  onCancel={() => {
    finishRenameWithoutSaving()
  }}
/>
```

The example shows the contract only. Persistence and validation behavior are not part of Chat Header Rename Field and must be implemented by the host.

## Process Invariants

The following invariants are useful when changing or testing the component:

- The displayed input value is always the current local draft.
- The initial title is selected only after the component mounts.
- A composing Enter never submits through the keyboard handler.
- A non-composing Enter submits at most once.
- Escape cancels at most once and does not bubble to ancestor handlers.
- Blur submits at most once.
- A blur caused by cancellation cannot convert the cancellation into a submission.
- The callback receives the raw input value without automatic trimming or comparison.
- The host remains responsible for unmounting the field and applying title policy.

## Accessibility and International Input Considerations

The explicit `aria-label` gives the input an accessible name of “Chat name” even when the surrounding header presents the field without a separate visible label. Focus is placed in the field automatically, and selecting the existing text reduces the number of keystrokes needed for replacement.

The `isComposing` check protects users entering text through IMEs. Without it, Enter used to accept a composition candidate could also trigger a rename submission before the intended text-entry operation is complete.

## Testing Guidance

No test files are associated with the component in the available code graph. Tests for the host integration should cover the component contract and the interaction edge cases below:

| Scenario | Expected result |
| --- | --- |
| Mount with a title | Input is focused and its text is selected. |
| Type text | The input displays the updated draft. |
| Press non-composing Enter | `onSubmit` receives the current raw draft. |
| Press composing Enter | Neither callback is invoked by that key event. |
| Press Escape | `onCancel` is invoked and the event does not reach the ancestor handler. |
| Blur the field | `onSubmit` receives the current raw draft. |
| Press Escape, then trigger blur | Only `onCancel` is invoked. |
| Submit, then trigger another terminal event | Only the first submission is observed. |
| Submit an empty or unchanged title | The host applies its own policy. |
| Pass `className` | Caller classes are combined with the default styling classes. |

## Dependencies and Ownership

Chat Header Rename Field is defined in the OpenFrame OSS Library and consumed as part of the frontend-core artifact. Its direct implementation dependencies are:

- React `useEffect`, `useRef`, and `useState` for lifecycle, element access, draft state, and settlement protection.
- The library `cn` utility for composing default and caller-provided class names.
- The browser's native input events for change, keyboard, focus, blur, and IME composition state.

The available graph identifies `MingoChatHeader` as a caller of Chat Header Rename Field. The frontend application consumes the frontend-core package but does not add persistence behavior inside this leaf component.

## Change Considerations

When modifying Chat Header Rename Field, preserve the separation between interaction mechanics and host policy:

1. Keep raw-value delivery unless the public contract is intentionally changed.
2. Retain the settlement guard when changing terminal event handling.
3. Preserve the composing-key check for IME users.
4. Keep Escape propagation local to the rename field.
5. Treat changes to prop names or callback semantics as public API changes for the frontend-core package.
6. Update host-level tests when changing mount and unmount timing because blur behavior depends on that lifecycle.

For broader chat-header behavior, consult the owning `MingoChatHeader` implementation in the OpenFrame OSS Library alongside this module's source.