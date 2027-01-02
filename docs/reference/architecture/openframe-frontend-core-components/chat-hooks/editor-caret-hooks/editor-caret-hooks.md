# Editor Caret Hooks

The Editor Caret Hooks module preserves and restores the text caret for the chat composer’s `contenteditable` editor. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository’s web application at runtime.

Unlike a textarea, a `contenteditable` element can lose its selection when it blurs. Focus caused by a picker, keyboard navigation, code-driven interaction, or closing a slash-command list may then place the browser caret at the beginning of the editor. This module records the most recent valid selection and restores it when focus returns through a non-pointer interaction.

## Module Contents

The module consists of one interface, one standalone DOM helper, and one React hook:

| Component | Role |
| --- | --- |
| `EditorCaret` | Public API returned by `useEditorCaret`. |
| `placeCaretAtEnd` | Places a collapsed selection at the end of an editor, before a trailing line-placeholder break. |
| `useEditorCaret` | Tracks the editor selection, distinguishes pointer focus from programmatic focus, and restores the saved caret. |

The implementation is defined in [`use-editor-caret.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-editor-caret.ts) in the OpenFrame OSS Library.

## Architectural Role

Editor Caret Hooks sits at the boundary between React lifecycle management and browser selection APIs. The consuming composer supplies a `RefObject` for its editable `div`, while the hook owns the transient caret state and event callbacks. It does not store editor text, render UI, or communicate with a server.

```mermaid
flowchart LR
    Composer["Chat Composer"] -->|"editor ref and handlers"| CaretHook["useEditorCaret"]
    CaretHook -->|"selection reads and writes"| BrowserSelection["Window Selection API"]
    CaretHook -->|"DOM containment checks"| EditorDom["Contenteditable Editor"]
    CaretHook -->|"focus and pointer callbacks"| Composer
    CaretHook -->|"fallback placement"| EndHelper["placeCaretAtEnd"]
```

The hook is part of the chat component library rather than an application-specific editor implementation. Its dependency edge is therefore one-way: the application integrates the public hook API, while the hook depends only on React and browser DOM selection primitives.

## Public API

### `EditorCaret`

`EditorCaret` exposes four callbacks:

- `rememberCaret()` captures the current selection if it belongs to the editor.
- `onFocus()` handles editor focus and decides whether to preserve the browser’s pointer-selected position or restore the saved position.
- `onPointerDown()` marks the next focus as pointer-originated.
- `onPointerUp()` clears the pointer-origin marker after the pointer interaction.

The API is intentionally event-oriented. A composer can attach the callbacks to the corresponding editor events without exposing the internal `Range` or selection state to the rest of the UI.

### `useEditorCaret(editorRef)`

The hook accepts a `RefObject<HTMLDivElement | null>` pointing to the `contenteditable` editor and returns an `EditorCaret` object.

```typescript
const editorRef = useRef<HTMLDivElement>(null);
const { rememberCaret, onFocus, onPointerDown, onPointerUp } = useEditorCaret(editorRef);
```

The hook is client-only because it uses React effects and browser globals such as `window`, `document`, `Range`, and `Selection`.

## State Model

The hook maintains two mutable references:

- `caretRef` stores a cloned `Range`, or `null` when no valid caret has been recorded.
- `pointerFocusRef` records whether focus is associated with the current pointer interaction.

These values use React refs rather than state so selection changes do not trigger component re-renders. The saved range remains an implementation detail and is replaced whenever the active editor selection changes.

```mermaid
classDiagram
    class EditorCaret {
        +rememberCaret() void
        +onFocus() void
        +onPointerDown() void
        +onPointerUp() void
    }
    class useEditorCaret {
        -caretRef Range or null
        -pointerFocusRef boolean
        +editorRef RefObject
        +return EditorCaret
    }
    class placeCaretAtEnd {
        +el HTMLElement
        +return void
    }
    useEditorCaret --> EditorCaret : returns
    useEditorCaret --> placeCaretAtEnd : fallback
    useEditorCaret ..> Range : clones and restores
```

## Caret Capture

`rememberCaret` performs these checks before saving a range:

1. The editor ref must resolve to an element.
2. `window.getSelection()` must be available.
3. The selection must contain at least one range.
4. The selection’s anchor node must be inside the editor.

When all checks pass, the hook clones the active range and stores the clone. Cloning is important because the browser can mutate the live selection object after the event completes. The containment check prevents unrelated selections elsewhere in the document from becoming the composer’s saved caret.

The hook invokes `rememberCaret` in two situations:

- On every document `selectionchange` event while the editor is the active element.
- When the composer explicitly calls it after the editor’s content has been rebuilt or during blur handling.

## Focus And Pointer Behavior

The browser should control the caret when the user clicks or taps inside the editor. A pointer-originated focus already has the position selected by that interaction, so restoring an older range would override the user’s choice.

For focus that is not pointer-originated, the hook restores the most recently saved range. Restoration is deferred with `queueMicrotask`, allowing the browser to finish its own focus processing first. The callback then verifies that the editor is still the active element before changing the selection.

```mermaid
flowchart TD
    Focus["Editor receives focus"] --> PointerFlag{{"Pointer focus?"}}
    PointerFlag -->|"Yes"| KeepBrowser["Keep browser-selected caret"]
    PointerFlag -->|"No"| Defer["Queue microtask"]
    Defer --> StillActive{{"Editor still active?"}}
    StillActive -->|"No"| Skip["Leave selection unchanged"]
    StillActive -->|"Yes"| SavedRange{{"Saved range is inside editor?"}}
    SavedRange -->|"Yes"| Restore["Restore cloned range"]
    SavedRange -->|"No"| End["Place caret at editor end"]
```

The pointer marker is set on pointer down and cleared on pointer up. The focus callback also clears it when it observes pointer focus. This keeps a click-driven focus distinct from focus caused by keyboard navigation, a picker closing, a command action, or another programmatic operation.

## End Placement Fallback

`placeCaretAtEnd` creates a range covering the editor’s contents, then collapses it to the end. If the final child is a `BR`, it moves the range end before that node first. This prevents the fallback caret from landing after the editor’s trailing line placeholder.

The helper then replaces the document selection with the collapsed range. It exits safely when `window.getSelection()` is unavailable, which makes the function harmless in environments where browser selection APIs cannot be used.

```mermaid
sequenceDiagram
    participant Composer as Chat Composer
    participant Hook as Editor Caret Hook
    participant DOM as Browser DOM
    participant Selection as Selection API

    Composer->>Hook: Call rememberCaret after content rebuild
    Hook->>DOM: Read editor ref and active selection
    DOM-->>Hook: Selection range
    Hook->>Hook: Verify range anchor is inside editor
    Hook->>Hook: Clone and store range
    Composer->>Hook: Receive non-pointer focus
    Hook->>Hook: Queue restoration microtask
    Hook->>DOM: Verify editor remains active
    Hook->>Selection: Restore saved range or end fallback
```

## Lifecycle And Cleanup

On mount, the hook registers a document-level `selectionchange` listener. The listener only records a selection when the editor is the active element. The effect removes the listener on unmount, preventing stale callbacks from retaining the editor ref or updating a disposed component.

The effect depends on the editor ref and the memoized `rememberCaret` callback. The event handlers are memoized with `useCallback`, so consumers can safely use them in JSX or dependency arrays without creating a new function on every render.

## Integration Flow

A typical integration follows this event flow:

1. The composer creates a ref for its editable `div`.
2. It passes that ref to `useEditorCaret`.
3. It attaches the returned pointer callbacks and focus callback to the editor.
4. As the user edits, document selection changes update the saved range.
5. If the editor loses focus because of a picker, slash command, or code-driven action, the latest valid range remains in `caretRef`.
6. When focus returns without a pointer interaction, the hook restores the saved range.
7. If the saved range no longer belongs to the editor because its DOM was rebuilt, the hook places the caret at the end instead.

```mermaid
flowchart TD
    Start["User edits composer"] --> SelectionChange["Selection changes"]
    SelectionChange --> ActiveEditor{{"Editor is active?"}}
    ActiveEditor -->|"Yes"| Save["Clone and save range"]
    ActiveEditor -->|"No"| Ignore["Ignore unrelated selection"]
    Save --> Blur["Editor loses focus"]
    Blur --> ExternalAction["Picker, command, Tab, or code action"]
    ExternalAction --> FocusBack["Editor receives focus"]
    FocusBack --> PointerOrigin{{"Focus came from pointer?"}}
    PointerOrigin -->|"Yes"| UserPosition["Preserve clicked position"]
    PointerOrigin -->|"No"| ValidateSaved["Validate saved range"]
    ValidateSaved -->|"Valid"| RestoreSaved["Restore saved caret"]
    ValidateSaved -->|"Invalid"| Fallback["Place caret before trailing BR or at end"]
```

## Boundary Conditions And Invariants

### Selection Belongs To The Editor

Only selections whose anchor node is contained by the editor are saved. This protects the composer from capturing a selection made in another control or browser surface.

### Saved Range Must Remain Attached

Before restoration, both the saved range’s start and end containers must still be descendants of the current editor element. Re-rendering or replacing editor content can detach nodes, so the hook falls back to end placement when either boundary is no longer valid.

### Pointer Selection Has Priority

A direct pointer interaction is treated as authoritative. The hook does not replace that position with the previously saved range.

### Programmatic Focus Restores Context

Non-pointer focus restores the last known editor position after the browser completes its default focus behavior. This is the central guarantee of the module.

### No Selection Means No Capture

If the browser has no selection or no range, `rememberCaret` does nothing. The existing saved caret is not overwritten by an invalid observation.

## Failure Handling

The module fails closed rather than throwing for common unavailable-state conditions:

- Missing editor ref: capture and restore return without modifying selection.
- Missing browser selection: capture and restore return safely.
- Empty selection: capture preserves the previous saved range.
- Detached saved range: restoration uses `placeCaretAtEnd`.
- Focus moved elsewhere before the microtask runs: restoration is skipped.

These behaviors are particularly important around asynchronous UI transitions, where the editor may be replaced or focus may move between the focus event and the queued restoration callback.

## Usage Considerations

- Attach pointer handlers to the same interactive editor surface whose focus is managed by the hook.
- Call `rememberCaret` after code that rebuilds editor content if the current selection is still valid.
- Preserve the editor element when possible; replacing it invalidates saved DOM containers and causes the safe end fallback.
- Do not treat the returned callbacks as text editing operations. They manage selection only; the composer remains responsible for content, input events, command handling, and submission.
- Keep the hook on the client side because the browser selection API does not exist during server rendering.

## Dependency And Ownership Summary

| Concern | Implementation |
| --- | --- |
| React integration | `useRef`, `useCallback`, and `useEffect` from React |
| Editor reference | `RefObject<HTMLDivElement | null>` supplied by the consumer |
| Caret representation | Browser `Range` cloned from the active `Selection` |
| Selection access | `window.getSelection()` and `document` |
| Fallback placement | `placeCaretAtEnd` |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend web application |

Editor Caret Hooks is a focused client-side utility: it has no network endpoint, persistence layer, application store, or external service dependency. Its observable effect is limited to preserving and restoring the browser selection within the supplied contenteditable editor.
