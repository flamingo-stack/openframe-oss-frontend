# Chat Context Menu Heading

The Chat Context Menu Heading module provides the non-interactive heading rendered above a group of context-menu rows. It displays a caller-provided label and, optionally, the number of rows in the group. The component is implemented in the OpenFrame OSS Library and is consumed at runtime by applications in OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

`ContextMenuHeading` is a small presentation component for the chat context-picker surface. Its responsibilities are to:

- Identify a group of context-menu rows with a stable DOM `id`.
- Render a flexible heading label supplied as a `ReactNode`.
- Render an optional item count when the caller provides one.
- Apply the standard OpenFrame spacing, typography, border, and text-color tokens.
- Add a separator above every heading except the first heading in a menu.

The component does not own menu state, filtering, keyboard navigation, selection, or data loading. Those concerns remain with the surrounding context-menu components, such as the context-items list, context-items search, active-row, and picker-popover components represented elsewhere in the module tree.

## Ownership and Source

The implementation belongs to the OpenFrame OSS Library rather than this application repository.

- **Export:** `ContextMenuHeading`
- **Library module:** `openframe-frontend-core/src/components/chat/context-menu-heading.tsx`
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source:** [Context Menu Heading implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-menu-heading.tsx)

The frontend pins the library through the package-prerelease reference recorded in the repository ecosystem metadata. Changes to the component should therefore be made and reviewed in the library source, then consumed by the frontend after its dependency is updated.

## Architecture Overview

The component sits between the context-menu composition layer and the shared class-name utility. The surrounding menu supplies semantic content and layout position; `ContextMenuHeading` translates those inputs into a styled, presentational group heading.

```mermaid
flowchart TD
    ContextPicker["Chat Context Picker"] --> ContextList["Context Items List"]
    ContextList --> Heading["Context Menu Heading"]
    ContextList --> Rows["Context Menu Rows"]
    Heading --> ClassNames["Shared cn Utility"]
    ClassNames --> Rendered["Styled Heading Element"]
    Rows --> RenderedMenu["Rendered Context Menu"]
    Rendered --> RenderedMenu
```

The component is part of the `chat` component family. It complements, rather than replaces, the components responsible for displaying rows, active-row state, searching, picking, and popover placement.

## Component Contract

### `ContextMenuHeading`

```tsx
ContextMenuHeading({
  id,
  label,
  count,
  first,
}: {
  id: string;
  label: ReactNode;
  count?: number;
  first?: boolean;
})
```

| Property | Type | Default | Description |
|---|---|---:|---|
| `id` | `string` | — | DOM identifier for the heading group. The surrounding row implementation can use this identifier when associating or locating the group. |
| `label` | `ReactNode` | — | Visible group label. Because it is a `ReactNode`, callers can provide plain text or composed React content. |
| `count` | `number` | `undefined` | Optional number displayed on the trailing side of the heading. A value of `0` is rendered because the implementation checks specifically for `undefined`. |
| `first` | `boolean` | `false` | Controls the top separator. The first heading omits the border; later headings receive a top border. |

The required `id` and `label` properties define the group identity and visible name. The optional properties only affect presentation and do not change the menu's data or selection model.

## Rendered Structure

The implementation returns a `div` with the following behavior:

- `id` is set to the caller-provided `id`.
- `role="presentation"` marks the wrapper as presentational rather than as an interactive menu item.
- The label is rendered in a leading `span`.
- The count is rendered in a trailing `span` only when `count` is not `undefined`.
- Flexbox alignment places the label and count at opposite ends of the row.

Conceptually, the output has this shape:

```text
Heading wrapper
├── Label span
└── Count span, when count is provided
```

The wrapper is not a button, link, selectable row, or focus target. Click handling and keyboard behavior therefore belong to the menu rows and their parent controls.

## Styling and Layout

The class list establishes the visual contract for the heading:

| Styling concern | Applied behavior |
|---|---|
| Layout | Uses a flex row and vertically centers its children. |
| Horizontal spacing | Applies the system medium spacing token on both sides. |
| Vertical spacing | Uses the system small token above and extra-extra-small token below. |
| Typography | Uses the OpenFrame H5 text style. |
| Base text color | Uses the secondary text color for the label. |
| Count color | Uses the tertiary text color to subordinate the count visually. |
| Section separation | Adds a top border for non-first headings. |
| Token composition | Uses `cn`, which combines conditional classes through `clsx` and merges conflicting Tailwind classes through `twMerge`. |

The exact classes are intentionally token-based rather than hard-coded pixel values. This allows the heading to follow the shared OpenFrame design system when spacing, typography, border, or color tokens change.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Parent as "Context Menu Parent"
    participant Heading as "Context Menu Heading"
    participant Utility as "cn Utility"
    participant Browser as "Browser DOM"
    Parent->>Heading: Pass id, label, optional count, and first
    Heading->>Utility: Merge base classes and conditional border class
    Utility-->>Heading: Return merged class string
    Heading->>Browser: Render presentational wrapper
    Heading->>Browser: Render label and optional count
```

The rendering path is synchronous and has no asynchronous work. The component recalculates its class string during rendering and emits markup based solely on its props.

## Conditional Behavior

### First Heading

When `first` is `true`, the component applies only the base layout and typography classes. This prevents the first group from showing a separator at the top of the menu.

### Subsequent Headings

When `first` is omitted or `false`, the component adds `border-t border-ods-border`. This visually separates the current group from the preceding group without introducing an interactive divider.

### Count Handling

The count is rendered when its value is anything other than `undefined`:

- `count={0}` renders `0`.
- A positive or negative number renders as supplied.
- Omitted `count` renders no count element.

The component does not format, pluralize, clamp, or calculate the value. Callers are responsible for supplying an appropriate number.

## Data and Control Flow

```mermaid
flowchart LR
    GroupData["Context Group Data"] --> Parent["Menu Composition"]
    Parent --> Props["Heading Props"]
    Props --> Conditional["Evaluate first and count"]
    Conditional --> Classes["Build Conditional Classes"]
    Conditional --> Content["Render Label and Count"]
    Classes --> Output["Presentational Group Heading"]
    Content --> Output
```

There is no local state and no callback prop. Updates occur when the parent renders the component with new props, such as a changed result count or a changed group label.

## Integration Pattern

A context-menu composition layer can render the component above the rows belonging to a group:

```tsx
<ContextMenuHeading
  id="recent-context"
  label="Recent"
  count={recentItems.length}
  first
/>
```

A later group can omit `first` to receive the section separator:

```tsx
<ContextMenuHeading
  id="saved-context"
  label="Saved"
  count={savedItems.length}
/>
```

These examples describe the component contract only. The parent remains responsible for obtaining `recentItems` or `savedItems`, rendering the associated rows, and implementing search or selection behavior.

## Accessibility Considerations

The wrapper intentionally uses `role="presentation"`, so it should not be treated as an interactive menu option. This is appropriate for a visual grouping element, but consumers should consider how the broader menu exposes group names to assistive technology.

When a group label needs to serve as an accessible heading or be referenced by a listbox/menu structure, the parent context-menu implementation must provide the appropriate semantic relationship. `ContextMenuHeading` itself does not add an ARIA heading role, `aria-labelledby`, or row association attributes.

The `id` is available for that surrounding composition logic, but the component does not automatically connect it to the rows it precedes.

## State and Lifecycle

`ContextMenuHeading` is stateless:

- It uses no React hooks.
- It performs no effects.
- It does not subscribe to context, network data, or storage.
- It does not manage focus, keyboard input, open state, or selection.
- It has no cleanup or lifecycle side effects.

This makes it safe to render repeatedly as search results, group membership, or menu visibility changes.

## Dependencies

### Direct Dependencies

- `ReactNode` from React: types the flexible `label` prop.
- `cn` from the shared OpenFrame utility module: merges base and conditional class names.

### Contextual Dependencies

The component is designed to be composed with the chat context-picker family, including list, search, active-row, row-content, and popover responsibilities. The module tree identifies these as neighboring modules, but `ContextMenuHeading` does not import their implementations directly in the provided source.

At runtime, the frontend also depends on the shared OpenFrame frontend-core artifact, while the visual tokens used by the class names are resolved by the application's styling system.

## Extension and Maintenance Guidance

When modifying this module:

1. Preserve the distinction between `count={0}` and an omitted count.
2. Keep `first` responsible only for the section separator unless the design contract explicitly changes.
3. Preserve the presentational nature of the wrapper unless the surrounding menu accessibility model is updated at the same time.
4. Prefer existing OpenFrame spacing, typography, border, and color tokens over new literal values.
5. Use the shared `cn` utility for conditional class composition.
6. Validate the component in a context menu containing multiple groups, an empty group, and a group whose count is zero.
7. Review the library source and dependency version used by the frontend when shipping changes, because this component is owned by the OpenFrame OSS Library.

## Summary

Chat Context Menu Heading is the visual grouping primitive for context-menu sections. It renders a label, an optional count, and a conditional separator while leaving data, interaction, accessibility relationships, and menu state to its parent components. Its small, stateless contract makes it reusable across context-menu layouts and keeps the presentation of grouped chat context items consistent with OpenFrame design tokens.
