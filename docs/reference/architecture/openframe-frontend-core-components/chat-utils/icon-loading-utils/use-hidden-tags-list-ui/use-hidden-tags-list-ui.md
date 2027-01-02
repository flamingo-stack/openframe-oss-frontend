# Use Hidden Tags List Ui

The Use Hidden Tags List Ui module provides the interaction state for a tag field's hidden-tags popup. It is implemented by the `useHiddenTagsList` React hook in the OpenFrame Frontend Core library and is consumed at runtime by applications such as `apps/web` in OpenFrame OSS Frontend.

The hook coordinates three concerns:

- Whether the hidden-tags list is open.
- Whether a pointer or focus transition should close the list.
- How Escape closes the list and restores focus to the `+N` trigger.

The module does not render markup, manage tag data, perform network requests, or decide how the popup is styled. It supplies state, refs, and event behavior to the surrounding tag-field components.

## Source And Ownership

The implementation comes from the OpenFrame Frontend Core library rather than this application's source tree:

- Library: `@flamingo-stack/openframe-frontend-core`
- Source file: [`use-hidden-tags-list.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/use-hidden-tags-list.ts)
- Exported symbol: `useHiddenTagsList`
- Runtime consumer noted by the component metadata: `apps/web`

The library dependency is pinned by OpenFrame OSS Frontend to `@flamingo-stack/openframe-frontend-core@0.0.1124` through the package preview registry.

## Purpose And Responsibilities

A compact tag field can display a subset of its tags and expose the remaining tags through a `+N` badge or button. The popup needs behavior that is slightly more nuanced than a generic outside-click handler:

1. Clicking outside both the `+N` button and the popup closes the list.
2. Moving focus to a control outside the whole field closes the list.
3. Moving focus among the field and popup keeps the list open.
4. Pressing Escape closes the list and returns focus to the `+N` button.
5. Global listeners exist only while the list is open and are removed when it closes or unmounts.

This behavior prevents an abandoned popup from consuming the Escape key intended for a subsequently opened dialog and preserves keyboard continuity for users navigating the list with Tab.

## Module Architecture

The hook sits between a tag-field container, its `+N` trigger, and the hidden-tags popup. Rendering remains the responsibility of the caller.

```mermaid
flowchart TD
    TagField["Tag field container"] --> Hook["useHiddenTagsList hook"]
    Badge["+N trigger button"] --> Hook
    Hook --> State["isOpen state"]
    Hook --> ListRef["listRef popup ref"]
    Hook --> Escape["onEscape callback"]
    Hook --> List["Hidden-tags popup"]
    Hook --> Focus["Focus restoration"]
    Document["Document pointer and focus events"] --> Hook
```

The hook accepts references to the field and trigger supplied by the caller, creates a reference for the popup, and returns the state and callbacks needed to connect those elements.

## Public Contract

The hook accepts one object argument:

| Property | Type | Role |
| --- | --- | --- |
| `fieldRef` | `RefObject<HTMLElement \| null>` | Ref for the box surrounding the field and its hidden-tags list. |
| `badgeRef` | `RefObject<HTMLButtonElement \| null>` | Ref for the `+N` trigger button. |

It returns:

| Property | Shape | Role |
| --- | --- | --- |
| `isOpen` | `boolean` | Current visibility state for the hidden-tags list. |
| `setIsOpen` | React state setter | Allows the caller to open or close the list, commonly from the `+N` trigger. |
| `listRef` | `RefObject<HTMLDivElement \| null>` | Ref that must be attached to the popup container. |
| `onEscape` | `() => void` | Closes the list and focuses the `+N` trigger. |

The returned setter is intentionally exposed rather than replaced by a specialized toggle callback. This lets the rendering component decide how the trigger opens the list while the hook owns dismissal and focus restoration.

## Component Relationships

```mermaid
flowchart LR
    Field["Field wrapper"] --> FieldRef["fieldRef"]
    Trigger["+N button"] --> BadgeRef["badgeRef"]
    Popup["Hidden-tags popup"] --> ListRef["listRef"]
    FieldRef --> Hook["useHiddenTagsList"]
    BadgeRef --> Hook
    ListRef --> Hook
    Hook --> OpenState["isOpen"]
    OpenState --> Popup
    EscapeKey["Escape from popup"] --> OnEscape["onEscape"]
    OnEscape --> BadgeRef
```

The three refs define different boundaries:

- `fieldRef` represents the complete field context. It is used for focus containment decisions.
- `badgeRef` identifies the control that opened the list and receives focus after Escape.
- `listRef` identifies the popup itself for pointer containment checks.

## State And Effect Lifecycle

`isOpen` starts as `false`. The caller can set it to `true` when the `+N` trigger is activated. Once open, an effect registers document-level `mousedown` and `focusin` listeners. When `isOpen` becomes false, the effect returns without registering listeners. React also invokes the cleanup function when the effect is re-run or the component unmounts.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: setIsOpen(true)
    Open --> Closed: outside mousedown
    Open --> Closed: focus leaves field
    Open --> Closed: onEscape
    Closed --> [*]
```

The effect depends on `isOpen`, `fieldRef`, and `badgeRef`. In normal React usage, the refs are stable objects, while `isOpen` controls whether the document listeners are active.

## Pointer Dismissal Flow

The `mousedown` listener checks the event target against both the trigger and popup. The list remains open when the pointer is inside either region. Any other target closes it.

```mermaid
flowchart TD
    MouseDown["mousedown occurs"] --> Target["Read event target"]
    Target --> InBadge{{"Inside +N button?"}}
    InBadge -->|"Yes"| KeepOpen["Keep list open"]
    InBadge -->|"No"| InList{{"Inside popup?"}}
    InList -->|"Yes"| KeepOpen
    InList -->|"No"| Close["setIsOpen(false)"]
```

The containment checks use `Node.contains`, so descendants of the trigger or popup also count as inside. The implementation listens to `mousedown`, not `click`, which allows dismissal to occur at the earlier pointer phase.

## Focus Dismissal Flow

The `focusin` listener closes the list only when focus moves outside the field boundary. Focus can therefore move from the text box to popup controls without dismissing the popup.

```mermaid
flowchart TD
    FocusIn["focusin occurs"] --> Target["Read focused target"]
    Target --> Field["Read fieldRef.current"]
    Field --> HasField{{"Field exists?"}}
    HasField -->|"No"| Keep["No focus-based close"]
    HasField -->|"Yes"| Inside{{"Field contains target or target contains field?"}}
    Inside -->|"Yes"| Keep
    Inside -->|"No"| Close["setIsOpen(false)"]
```

The second containment direction, `target.contains(field)`, handles focus targets that contain the field. This accommodates browser and dialog focus behavior described by the hook's source comment, including cases where focus lands on a surrounding dialog panel while the field remains part of that panel.

## Escape And Focus Restoration

The caller connects the popup's Escape handling to `onEscape`. The callback performs two operations in order:

1. Calls `focus()` on the current `badgeRef`, if the trigger is mounted.
2. Sets `isOpen` to `false`.

```mermaid
sequenceDiagram
    participant User as User
    participant Popup as Hidden-tags popup
    participant Hook as useHiddenTagsList
    participant Trigger as +N trigger
    User->>Popup: Press Escape
    Popup->>Hook: Call onEscape
    Hook->>Trigger: focus()
    Hook->>Hook: setIsOpen(false)
    Hook-->>Popup: Caller re-renders closed state
```

Optional chaining makes this safe if the trigger is temporarily absent during unmount or conditional rendering. When present, restoring focus gives keyboard users a predictable return point.

## Representative Integration

The following example shows the expected wiring pattern. It is illustrative; the hook does not prescribe the popup component, styling, tag model, or trigger label.

```tsx
'use client';

import { useRef } from 'react';
import { useHiddenTagsList } from '@flamingo-stack/openframe-frontend-core';

export function TagsField() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const { isOpen, setIsOpen, listRef, onEscape } = useHiddenTagsList({
    fieldRef,
    badgeRef,
  });

  return (
    <div ref={fieldRef}>
      <button
        ref={badgeRef}
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        +3
      </button>

      {isOpen && (
        <div ref={listRef} role="listbox" onKeyDown={(event) => {
          if (event.key === 'Escape') onEscape();
        }}>
          {/* Render hidden tags here. */}
        </div>
      )}
    </div>
  );
}
```

A production integration should ensure that the `fieldRef` actually encloses the relevant field context, `badgeRef` is attached to the visible trigger, and `listRef` is attached to the popup container. The popup's accessibility semantics and keyboard navigation remain the responsibility of the integrating component.

## Data And Side Effects

The module has no data model and no external I/O.

| Concern | Behavior |
| --- | --- |
| Persistent data | None. |
| Network requests | None. |
| Storage | None. |
| Rendered elements | None; the hook returns data and callbacks only. |
| React state | One boolean, `isOpen`. |
| DOM refs | One internal popup ref plus the two caller-provided refs. |
| Global listeners | `mousedown` and `focusin`, active only while open. |
| Focus side effect | `onEscape` focuses the trigger when it exists. |

## Edge Cases And Design Notes

### Missing Field Or Trigger Elements

The listener guards `fieldRef.current` before performing focus containment checks. The Escape callback also guards `badgeRef.current` before calling `focus()`. This supports conditional rendering and unmount transitions without throwing.

### Focus Inside The Field

Focus moving between controls inside the field does not close the list. This is important when Tab moves through the text input and then into actions rendered in the hidden-tags popup.

### Focus Outside The Field

Focus moving to an unrelated control closes the list. This prevents a popup left behind by keyboard navigation from interfering with another interaction, especially a dialog that may use Escape for its own dismissal.

### Pointer Events On Popup Descendants

The popup check uses `listRef.current?.contains(target)`, so clicking a child button, tag, or nested element is treated as an inside click.

### Listener Cleanup

The effect removes both document listeners using the same function references that were registered. This prevents stale listeners from accumulating across open and close cycles.

### Refs Are Not Ownership Boundaries

The hook does not create or assign `fieldRef` or `badgeRef`; callers own those refs. The popup ref is created by the hook and must be attached by the caller for pointer dismissal to work correctly.

## Failure Modes To Check During Integration

- The popup opens but `listRef` is not attached: clicks inside the popup are mistaken for outside clicks.
- `badgeRef` points at a wrapper rather than the actual button: focus restoration may fail or point to the wrong element.
- `fieldRef` excludes part of the field: valid focus transitions can close the popup unexpectedly.
- The popup does not route Escape to `onEscape`: the list will not close through the hook's focus-restoring path.
- A caller replaces the returned `setIsOpen` behavior with independent state: pointer and focus dismissal can become visually inconsistent with the rendered popup.

## Scope Summary

Use Hidden Tags List Ui is a small, focused interaction hook. Its main value is the coordination of pointer containment, focus containment, and Escape focus restoration around a `+N` hidden-tags trigger. It should remain paired with the tag-field and popup components that render the UI, while tag data, filtering, visual presentation, and accessibility labeling are handled by those surrounding components.
