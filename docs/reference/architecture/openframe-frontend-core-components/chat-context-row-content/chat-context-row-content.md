# Chat Context Row Content

The Chat Context Row Content module provides the shared visual content for rows in the chat context menus. It is implemented in the OpenFrame frontend core library and is consumed by the frontend application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module centralizes the row layout for an optional icon, a primary label, an optional description, an optional trailing element, and a loading state. Its main component deliberately renders only row content, without adding a surrounding row or interactive behavior. Parent components remain responsible for accessibility roles, selection state, keyboard handling, and menu actions.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-row-content.tsx)

## Module Role

Chat Context Row Content is a presentational building block in the chat context-picker surface. The module tree places it beside the context item list, active-row, heading, and picker-popover components. The shared component is used by row-level components such as `ContextMenuRow` and `ContextMenuActiveRow`, which decide whether a row is loading and supply the content to display.

The component has three important design responsibilities:

- Keep icon, label, description, and trailing content aligned consistently across context-menu rows.
- Preserve the row's label shape while replacing the label with an inherited text skeleton during loading.
- Apply the same typography, truncation, color, and responsive icon sizing to every consumer.

It does not fetch context records, interpret entity types, manage selection, or perform navigation.

## Architecture Overview

```mermaid
flowchart LR
    ContextPicker["Chat Context Picker"] --> ContextRows["Context Menu Rows"]
    ContextRows --> ContextRowContent["Context Row Content"]
    ContextRowContent --> IconSlot["Optional Icon"]
    ContextRowContent --> LabelSlot["Label and Description"]
    ContextRowContent --> TrailingSlot["Optional Trailing Content"]
    ContextRowContent --> Skeleton["Text Line Skeleton"]
```

The component sits between row orchestration and row presentation. A parent row supplies the content and loading decision, while Chat Context Row Content standardizes how that decision is drawn.

## Core Components

### `ContextRowContent`

`ContextRowContent` is a React function component with the following props:

| Prop | Type | Required | Behavior |
|---|---|---:|---|
| `icon` | `ReactNode` | No | Renders in a fixed, shrink-resistant icon slot when not `null` or `undefined`. |
| `label` | `ReactNode` | Yes | Renders as the primary row text, or as a skeleton while loading. |
| `description` | `ReactNode` | No | Renders below the label only when present and the row is not loading. |
| `trailing` | `ReactNode` | No | Renders after the label content only when the row is not loading. |
| `loading` | `boolean` | Yes | Controls skeleton rendering and suppresses secondary and trailing content. |

The return value is a fragment containing the supplied row parts. Because there is no wrapper element around the full result, the parent row controls the outer flex or grid layout.

### `CONTEXT_ICON_CLASS`

`CONTEXT_ICON_CLASS` defines the icon slot styling:

- Uses a flex container centered on both axes.
- Prevents the icon from shrinking.
- Uses a compact size on small screens and a larger size from the medium breakpoint onward.
- Applies the secondary text color.
- Resizes nested SVG icons to match the responsive slot size.

### Label and Description Classes

The implementation also defines shared styles for the text portions of the row:

- `CONTEXT_LABEL_CLASS` makes the label grow into available space, truncate overflowing text, use the primary text color, and apply the row's heading typography.
- `CONTEXT_DESCRIPTION_CLASS` truncates the secondary line and applies secondary text styling.

The label span receives a `title` attribute only when `label` is a string. This preserves a useful hover value for truncated plain-text labels without attempting to derive a title from arbitrary React content.

## Rendering Behavior

The rendering behavior can be summarized as follows:

```mermaid
flowchart TD
    Start["Receive Row Props"] --> IconCheck{{"Icon Provided?"}}
    IconCheck -->|"Yes"| RenderIcon["Render Icon Slot"]
    IconCheck -->|"No"| LoadingCheck{{"Loading?"}}
    RenderIcon --> LoadingCheck
    LoadingCheck -->|"Yes"| RenderSkeleton["Render Half Width Label Skeleton"]
    LoadingCheck -->|"No"| DescriptionCheck{{"Description Provided?"}}
    DescriptionCheck -->|"Yes"| RenderTwoLines["Render Label and Description"]
    DescriptionCheck -->|"No"| RenderLabel["Render Label Only"]
    RenderSkeleton --> EndState["Return Row Content Fragment"]
    RenderTwoLines --> Trailing["Render Trailing Content"]
    RenderLabel --> Trailing
    Trailing --> EndState
```

### Normal State

When `loading` is `false`:

1. The icon is rendered if supplied.
2. The label is rendered as the primary line.
3. If a description is supplied, the label and description are grouped in a vertical flex container.
4. The trailing content is rendered if supplied.

A description causes the text group to use `min-w-0` and `flex-1`, allowing both lines to participate correctly in truncation within a constrained row.

### Loading State

When `loading` is `true`:

- The label is replaced with `TextLineSkeleton`.
- The skeleton inherits the label's typography through `type="inherit"` and renders as a `span`.
- The skeleton uses `w-1/2`, so it occupies half of the available label width.
- The description is not rendered.
- The trailing content is not rendered.
- The icon is still rendered when supplied.

This produces a stable row shape while avoiding stale or partially loaded secondary and trailing information.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Context Menu Row
    participant Content as Context Row Content
    participant Skeleton as Text Line Skeleton
    Parent->>Content: Provide icon, label, description, trailing, loading
    Content->>Content: Render optional icon slot
    alt Loading state
        Content->>Skeleton: Render inherited span skeleton
        Content-->>Parent: Return icon and skeleton content
    else Ready state
        Content->>Content: Render label and optional description
        Content->>Content: Render optional trailing content
        Content-->>Parent: Return complete row content
    end
```

The parent row owns the state decision. Chat Context Row Content is deterministic for a given prop set and has no internal state or side effects.

## Layout and Styling Contract

The component relies on the parent row to provide the outer layout context. Its own layout contract is expressed through utility classes:

- The icon slot is fixed-size and `shrink-0`, so text does not compress the icon.
- The label is `flex-1`, allowing it to consume remaining space.
- Text content uses truncation classes rather than wrapping indefinitely.
- A description changes the text area into a two-line vertical group.
- The trailing element is emitted after the text area and is absent during loading.
- Responsive icon sizing is handled at the medium breakpoint without changing the component API.

The fragment return is intentional. Adding a wrapper here would change the flex-item structure expected by the consuming row components and could interfere with spacing, truncation, or trailing controls.

## Data Flow

Chat Context Row Content does not transform domain data. Context records and display metadata are resolved upstream, then passed into the component as renderable React nodes. The data flow is therefore presentation-oriented:

```mermaid
flowchart TD
    ContextData["Selected or Searchable Context Data"] --> ParentRow["Context Menu Row"]
    ParentRow --> RowProps["Renderable Row Props"]
    RowProps --> ContentComponent["Context Row Content"]
    ContentComponent --> VisualSlots["Icon, Text, Description, Trailing"]
    VisualSlots --> MenuSurface["Chat Context Menu Surface"]
```

This separation allows parent rows to support different context entity types while reusing one consistent visual composition.

## Integration Guidance

Use `ContextRowContent` when a chat context row needs the common icon and text treatment. Pass already-formatted content rather than making the component responsible for domain-specific formatting.

Recommended integration pattern:

- Let the parent row determine whether the item is loading.
- Pass the row's icon independently so it can remain visible during loading when appropriate.
- Pass a string label when a browser title for truncated text is useful.
- Pass a description only when it is meaningful in the ready state.
- Pass trailing controls or metadata only when they should be hidden during loading.
- Keep event handlers, selection state, focus management, and menu semantics in the parent row.

The component can also accept arbitrary React nodes for `label`, `description`, and `trailing`, but only string labels receive automatic title text.

## Loading and Accessibility Considerations

The loading skeleton is rendered as a `span` and inherits the label typography, which preserves the surrounding row's visual hierarchy. The component itself does not add ARIA attributes, status text, or interactive semantics. Those concerns must be implemented by the parent row or menu surface, especially when loading represents an unavailable or pending context item.

Because the icon and trailing content are arbitrary nodes, consumers should ensure that any interactive trailing element has an accessible name and that decorative icons are marked appropriately in the consuming context.

## Dependency Boundaries

The module has a small implementation boundary:

- **React** supplies `ReactNode` for flexible slot content.
- **Unified skeleton loading** supplies `TextLineSkeleton` for the label placeholder.
- **Context menu row components** supply state and content.
- **Chat context picker components** provide the surrounding menu and interaction model.

It has no direct network, storage, routing, or state-management responsibilities. Runtime context data and selection behavior belong to the broader chat context-picker and chat protocol layers.

## Operational Summary

| Concern | Owner |
|---|---|
| Context data retrieval | Upstream chat context and search layers |
| Item selection and menu behavior | Context row and picker components |
| Loading decision | Parent row component |
| Row content composition | Chat Context Row Content |
| Skeleton rendering | Unified skeleton component |
| Navigation or action execution | Consuming row or application layer |

## Source Reference

The authoritative implementation is the `context-row-content.tsx` file in the OpenFrame OSS Library. This frontend repository runs the module through the pinned `@flamingo-stack/openframe-frontend-core` dependency rather than defining the component locally.
