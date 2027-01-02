# Chat Context Menu Active Row

The Chat Context Menu Active Row module provides the keyboard-navigable row used by chat context pickers and other field-controlled menus. It renders a non-focusable menu item whose owning field retains focus while keyboard navigation changes the active row. Selecting the row with Enter or Space invokes the supplied callback.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is run by this repository's `apps/web` application. The source file is [`context-menu-active-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-menu-active-row.tsx).

## Purpose and Scope

Chat Context Menu Active Row solves a specific interaction problem: a combobox-like field needs to move through menu rows without moving DOM focus into each row. The field can maintain focus, update its active descendant, and activate the selected row while this component supplies the row's visual and semantic state.

The module is intentionally presentational. It does not own selection state, keyboard index state, filtering, focus management, or data loading. Callers provide the active state and event handlers through `ContextMenuActiveRowProps`.

## Architecture Overview

The module has one public component and one public props interface. It combines shared styling, shared row content, and local interaction behavior.

```mermaid
flowchart TD
    Consumer["Chat Context Consumer"] -->|"props"| ActiveRow["ContextMenuActiveRow"]
    ActiveRow -->|"cn"| ClassNames["Shared Class Name Utility"]
    ActiveRow -->|"BUTTON_KIND_CLASS.row"| RowStyle["Shared Row Style"]
    ActiveRow -->|"content props"| RowContent["ContextRowContent"]
    ActiveRow -->|"click and keyboard callbacks"| Consumer
```

### Component Responsibilities

| Component or Type | Responsibility |
| --- | --- |
| `ContextMenuActiveRowProps` | Defines identity, active-state, content, action, and pointer/click callbacks. |
| `ContextMenuActiveRow` | Renders the semantic row, exposes active state, and translates keyboard activation into `onClick`. |
| `ContextRowContent` | Renders the icon, label, description, and trailing content supplied by the row. |
| `cn` | Combines the shared row style with the component's pointer cursor class. |
| `BUTTON_KIND_CLASS.row` | Provides the common visual treatment for a button-like row. |

## Props Contract

`ContextMenuActiveRowProps` contains the following contract:

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Sets the row identifier. The owning field can reference it with `aria-activedescendant`. |
| `active` | `boolean` | Yes | Controls the active visual and semantic state. |
| `groupId` | `string` | No | Is assigned to `aria-describedby` so the row is associated with its group identifier. |
| `icon` | `ReactNode` | No | Content rendered before the label. |
| `label` | `ReactNode` | Yes | Primary row content. |
| `description` | `ReactNode` | No | Secondary explanatory content. |
| `trailing` | `ReactNode` | No | Default trailing content. |
| `actions` | `ReactNode` | No | Row-owned controls or actions. When present, it replaces `trailing`. |
| `onClick` | `() => void` | Yes | Executes when the row is clicked or activated with Enter or Space. |
| `onPointerMove` | `() => void` | No | Lets the caller synchronize active state with pointer movement. |

The `actions ?? trailing` expression gives `actions` precedence only when it is provided. An intentionally empty value can therefore be used to control whether the default trailing content is retained according to the caller's React value.

## Rendered Semantics

The component renders a `div` with the following behavior:

- `id` identifies the row for active-descendant navigation.
- `role="menuitem"` exposes the row as a menu item to assistive technology.
- `tabIndex={-1}` keeps the row out of the normal tab sequence.
- `aria-current="true"` is present only while `active` is true.
- `aria-describedby` receives `groupId` when a group identifier is provided.
- `data-state="active"` is present only while `active` is true.
- The shared row style and `cursor-pointer` class are combined through `cn`.
- `ContextRowContent` always receives `loading={false}`.

The focus model is deliberately different from a menu whose items receive focus directly. The containing field remains focused, and the active row is represented through the row `id` and the container's active-descendant mechanism.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Field as "Context Field"
    participant Row as "ContextMenuActiveRow"
    participant Content as "ContextRowContent"
    participant Handler as "Consumer Handler"
    Field->>Row: "Render with active state"
    Row->>Content: "Pass visual content and trailing value"
    Field->>Row: "Pointer moves over row"
    Row->>Handler: "Invoke onPointerMove when supplied"
    Field->>Row: "Click, Enter, or Space"
    Row->>Row: "Check event target and key"
    Row->>Handler: "Invoke onClick"
```

## Event Handling

### Pointer Movement

`onPointerMove` is attached directly to the row. The component does not update `active` itself. A parent can use this callback to set the active item when a pointer passes over the row.

### Pointer Click

`onClick` is attached directly to the row and is invoked by the browser for a normal click. The component does not inspect or transform the click event.

### Keyboard Activation

The row listens for `keydown` events and activates only when all of the following are true:

1. The event target is the row itself, rather than a descendant control.
2. The key is `Enter` or Space, represented by `' '`.

For a qualifying event, the component prevents the browser's default behavior and calls `onClick`. Events originating from a child action are ignored by this handler so that row-level keyboard activation does not interfere with controls rendered in the trailing area.

```mermaid
flowchart TD
    KeyEvent["Keydown on row or descendant"] --> TargetCheck{{"Target is row itself?"}}
    TargetCheck -->|"No"| Ignore["Ignore event"]
    TargetCheck -->|"Yes"| KeyCheck{{"Enter or Space?"}}
    KeyCheck -->|"No"| Ignore
    KeyCheck -->|"Yes"| Prevent["Prevent default behavior"]
    Prevent --> Activate["Call onClick"]
```

## Active-State Rendering

The `active` prop is the single source of truth for the row's state. When it is true, the component:

- sets `aria-current` to `true`;
- sets `data-state` to `active`; and
- allows shared row styles to render the active or hovered appearance defined by the design system.

When it is false, both conditional attributes are omitted rather than rendered with false-like string values. This keeps the DOM state concise and leaves styling selectors such as `[data-state="active"]` unambiguous.

## Content and Action Precedence

The row delegates its internal layout to `ContextRowContent`. The delegation keeps this module focused on row semantics and interaction while the shared content component controls the arrangement of the icon, label, description, and trailing region.

The trailing region is selected as follows:

```text
trailing content = actions when actions is provided, otherwise trailing
```

This supports two common row forms:

- informational rows with a passive `trailing` value; and
- interactive rows with row-owned `actions` at the trailing edge.

Because the root is not a tab stop and descendants may contain controls, the target check in the keyboard handler is important. It prevents a key event from a nested action from activating the entire row.

## Data and Control Flow

```mermaid
flowchart LR
    State["Parent Active State"] --> Props["ContextMenuActiveRowProps"]
    Props --> Identity["id and groupId"]
    Props --> Active["active"]
    Props --> Presentation["icon, label, description, trailing, actions"]
    Props --> Events["onClick and onPointerMove"]
    Identity --> Dom["Semantic row DOM"]
    Active --> Dom
    Presentation --> Content["ContextRowContent"]
    Events --> Dom
    Dom -->|"user interaction"| Callbacks["Parent callbacks"]
    Callbacks --> State
```

## Usage Pattern

A parent typically renders the component for each item in a filtered context menu, tracks the active item separately, and keeps focus on its input or combobox field.

```tsx
<ContextMenuActiveRow
  id={item.id}
  active={item.id === activeId}
  groupId={sectionId}
  icon={item.icon}
  label={item.label}
  description={item.description}
  trailing={item.trailing}
  actions={item.actions}
  onClick={() => selectItem(item)}
  onPointerMove={() => setActiveId(item.id)}
/>
```

The example illustrates the component contract rather than prescribing a particular state-management implementation. The owning field is responsible for assigning the active row identifier to its own accessibility state and for updating `activeId`.

## Integration Boundaries

### Upstream Consumer

The immediate consumer supplies the row's data and controls. In the module tree, this component sits beside the chat context item list, context item search, context row content, context menu heading, and context picker popover modules. Those modules define the surrounding menu, search, grouping, and picker behavior; Chat Context Menu Active Row supplies the individual active row primitive.

### Shared UI Dependencies

The component depends on shared library primitives rather than application-specific state:

- `cn` from the library utility layer for class composition;
- `BUTTON_KIND_CLASS.row` from the library button styles; and
- `ContextRowContent` from the chat component layer for row presentation.

### Runtime Library

The implementation comes from the `@flamingo-stack/openframe-frontend-core` artifact, which this frontend consumes at the pinned package URL recorded in the repository ecosystem metadata. The source link above points to the library repository because the component is not defined in this frontend repository.

## Accessibility Considerations

- Keep the containing field focused while changing the active row.
- Ensure each rendered row has a unique `id` if the field uses active-descendant navigation.
- Provide a meaningful `label`; add `description` when the label alone is insufficient.
- Supply `groupId` when the row needs an association with a section identifier.
- Keep nested actions operable independently. The component intentionally ignores descendant keydown events at the row level.
- Treat `onClick` as the canonical selection operation so pointer and keyboard activation produce the same result.

## Maintenance Notes

- Do not move focus to the row without revisiting the active-descendant design and keyboard handler assumptions.
- Preserve the `event.target !== event.currentTarget` guard when changing keyboard behavior, because row actions can contain interactive descendants.
- Preserve the Enter and Space handling together unless the surrounding accessibility contract changes.
- Keep active state controlled by the parent. Adding internal active state would create competing sources of truth with the owning field.
- If loading presentation is required, coordinate the change with `ContextRowContent`; this component currently always passes `loading={false}`.
- If trailing content semantics change, update the `actions` precedence contract and its callers together.

## Summary

Chat Context Menu Active Row is a small, controlled accessibility primitive for chat context menus. It renders a styled `menuitem` that remains out of the tab order, exposes controlled active state, delegates content layout to `ContextRowContent`, and turns direct Enter or Space key presses into the same selection callback used by clicks. Its parent owns focus, navigation state, filtering, and selection effects, while the component provides the stable row-level contract.