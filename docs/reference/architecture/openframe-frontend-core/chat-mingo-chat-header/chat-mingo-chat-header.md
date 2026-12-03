# Chat Mingo Chat Header

The Chat Mingo Chat Header module provides the top navigation bar for Mingo v2 chat surfaces. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The component presents chat identity, optional owner information, chat actions, list and panel controls, rename behavior, and responsive work-area behavior without owning chat data or navigation state.

Source implementation: [mingo-chat-header.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-header.tsx)

## Purpose And Scope

`MingoChatHeader` is a controlled presentation component. Its host decides which controls are available and supplies callbacks for every state-changing interaction. The header then translates those inputs into a consistent 56-pixel toolbar with accessible buttons, optional menus, title editing, owner identity, and layout-specific styling.

The module supports three visual combinations:

- **Panel variant**: a chat displayed beside a chat list, potentially collapsible or closable.
- **Page variant with the default look**: a chat that is itself the page, with title metadata and no panel-only controls.
- **Page variant with the column look**: a chat column inside the work area, with a shell-style header, a separate avatar cell, and squeeze-aware behavior.

The module does not fetch dialogs, subscribe to chat streams, archive chats, or perform routing. Those responsibilities remain with the parent chat surface and its surrounding runtime.

## Architecture Overview

The implementation is a single React client component assembled from shared library primitives. It derives a small amount of display state from the props, creates menu groups, chooses the title renderer, and conditionally renders cells in a fixed order.

```mermaid
flowchart TD
    Host["Chat Surface Host"] --> Header["MingoChatHeader"]
    Header --> Title["Title Or Rename Field"]
    Header --> Identity["Owner Identity"]
    Header --> Menu["Actions Menu"]
    Header --> Controls["List, Collapse, Close, And Custom Actions"]
    Title --> Rename["ChatHeaderRenameField"]
    Identity --> Avatar["Square Avatar"]
    Menu --> MenuItems["ActionsMenuItem Groups"]
    Controls --> Buttons["Shared Button Cells"]
    Header --> Layout["Work-Area Squeeze Classes"]
```

### Library Ownership

The component belongs to the `@flamingo-stack/openframe-frontend-core` artifact, which this application consumes from the pinned package preview version recorded for the repository. The header therefore follows shared OpenFrame design tokens and interaction primitives rather than defining application-specific button, menu, or avatar implementations.

The principal library dependencies are:

| Dependency | Role |
| --- | --- |
| `ChatHeaderRenameField` | Provides focused, selected inline title editing and Enter, Escape, and blur semantics. |
| `ActionsMenuDropdown` | Renders the chat overflow menu and grouped menu items. |
| `ActionsMenuItem` | Defines menu item data, including labels, icons, callbacks, disabled states, and submenus. |
| `Button` | Supplies the cell-style interactive controls used throughout the header. |
| `SquareAvatar` | Displays the owner's image or name-based fallback. |
| `cn` | Combines conditional class names. |
| Generated icon components | Render the sidebar, overflow, restore, collapse, and close glyphs. |
| Work-area squeeze constants | Coordinate column headers with narrow or squeezed work-area layouts. |

## Component Contract

### `MingoChatHeader`

`MingoChatHeader` accepts `MingoChatHeaderProps` and returns a toolbar-like header containing only the controls enabled by the host. Defaults are applied during destructuring:

- `variant` defaults to `'panel'`.
- `look` defaults to `'default'`.
- `listOpen` defaults to `false`.
- `menuItems` and `extraMenuItems` default to empty arrays.
- `renaming` defaults to `false`.
- `actions` defaults to an empty array.

The component does not maintain chat title, list visibility, archive state, collapse state, or close state. Callback props are optional, so omission removes the corresponding control in most cases.

### `MingoChatHeaderAction`

A custom trailing action has the following shape:

| Field | Meaning |
| --- | --- |
| `id` | Stable React key for the action cell. |
| `label` | Accessible name and tooltip text. |
| `icon` | React content rendered inside the button. |
| `onClick` | Host callback invoked when the cell is activated. |

Custom actions are rendered after the restore button and overflow menu, in the order supplied by the host.

## Layout Variants

### Panel Variant

The panel variant is intended for a chat shown beside a list. It can render, from left to right:

1. A list toggle when `onToggleList` is supplied.
2. A title and optional owner subtitle.
3. An optional owner avatar in the title cell.
4. An optional restore button.
5. An optional overflow menu.
6. Any custom `actions`.
7. An optional collapse button.
8. An optional close button.

The list toggle exposes `aria-pressed={listOpen}` and changes its accessible name between `Show chat list` and `Hide chat list`. Collapse and close are panel-only controls and are never rendered by the page variant.

### Page Variant With Default Look

The default page look presents the title and optional metadata on one line. Metadata is supplied as `meta`, an array of nullable strings. Empty or whitespace-only entries are removed, and remaining entries are displayed with a `·` prefix.

The title area limits metadata to 60 percent of the available width and truncates overflowing content. The page variant intentionally excludes the list toggle, collapse control, and close control, even when their callbacks are supplied.

### Page Variant With Column Look

The column look is selected with `variant="page"` and `look="column"`. It is designed for a chat column inside a work-area shell:

- The title is rendered in shell body typography.
- Metadata and the panel subtitle are not rendered.
- The title occupies the flexible leading area.
- The owner avatar moves into its own 56-pixel cell and uses a 20-pixel glyph.
- Header glyphs use 20 pixels instead of the default 24 pixels.
- The header uses panel border and background tokens.
- Squeeze-aware classes hide or shrink nonessential cells when the column narrows.

The column look is a display mode of the page variant, not an independent `variant` value.

## Rendering And Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Chat Surface Host
    participant Header as MingoChatHeader
    participant Rename as Rename Field
    participant Menu as Actions Menu
    participant User as User
    Host->>Header: Pass title, layout, callbacks, and actions
    Header->>Header: Derive page, column, avatar, menu, and metadata state
    Header-->>User: Render header cells
    User->>Header: Activate a button or custom action
    Header-->>Host: Invoke the corresponding callback
    User->>Menu: Open overflow menu
    Menu-->>User: Show grouped chat and extra actions
    User->>Header: Enter rename mode
    Header->>Rename: Render selected title field
    Rename-->>Host: Submit on Enter or blur, cancel on Escape
```

### Title Rendering

The title is rendered in one of two forms:

- When `renaming` is false, it is a truncated paragraph styled according to the selected look.
- When `renaming` is true, it is replaced with `ChatHeaderRenameField`.

The rename field receives `initialValue={title}` and uses `key={title}`. That key ensures a later rename session is initialized from the latest title rather than from an earlier field instance. The header forwards the raw submitted value to `onRenameSubmit` and forwards cancellation to `onRenameCancel` when those callbacks exist.

While renaming, panel subtitles and page metadata are hidden so the title field has an unambiguous editing surface.

### Overflow Menu Grouping

The header combines two independently supplied arrays into menu groups:

1. `menuItems` becomes the first group and receives a separator when nonempty.
2. `extraMenuItems` becomes the following group when nonempty.

This separates actions about the current chat from additional host actions. If both arrays are empty, no overflow trigger is rendered. The menu trigger is labeled `Chat actions`, and its focus restoration is prevented through `onCloseAutoFocus` so the host surface can retain its intended focus behavior.

### Restore, Collapse, And Close

- `onRestore` adds an `Unarchive chat` button using the refresh icon.
- `onCollapse` adds a `Collapse chat` button using the right-arrow icon.
- `onClose` adds a `Close` button using the close icon.

Restore and overflow controls use squeeze-aware classes in the column look. Collapse and close retain fixed 56-pixel cells in the panel variant.

## Data Flow And State Ownership

```mermaid
flowchart LR
    Props["Header Props"] --> Derived["Derived Display State"]
    Derived --> Cells["Rendered Header Cells"]
    Cells --> Events["User Events"]
    Events --> Callbacks["Host Callbacks"]
    Callbacks --> HostState["Host-Owned Chat State"]
    HostState --> Props
    Props --> Cells
```

The state loop is intentionally external:

- The host owns whether a list is open and passes `listOpen`.
- The host owns whether the title is in rename mode and passes `renaming`.
- The host owns archive status and supplies `onRestore` when unarchive is permitted.
- The host decides whether the panel can collapse or close by supplying those callbacks.
- The host owns menu item behavior; the header only groups and displays the items.

The only derived state held during rendering is presentational: page and column flags, icon size, cell classes, avatar availability, menu groups, and filtered metadata.

## Responsive Work-Area Behavior

The column look integrates with the shared work-area squeeze contract. The header applies a sticky header class so that, in a squeezed chat column, the visible header remains attached to the column's visible start while the chat content can move horizontally.

Cells are classified as follows:

- **Kept cells**: custom actions retain their cell identity but may shrink and lose horizontal padding under squeeze.
- **Folded cells**: restore and overflow cells are hidden when the column has no room.
- **Fixed panel cells**: panel list, collapse, and close controls remain 56 pixels wide.
- **Flexible title cell**: the title uses `min-w-0` and truncation so it yields space before fixed controls in the normal panel layout.

```mermaid
flowchart TD
    Wide["Wide Chat Column"] --> TitleWide["Title And Optional Avatar"]
    Narrow["Squeezed Chat Column"] --> Sticky["Sticky Visible Header"]
    Sticky --> Shrink["Custom Action Cells Shrink"]
    Sticky --> Hide["Restore And Overflow Cells Hide"]
    Sticky --> TitleNarrow["Title Truncates"]
```

## Accessibility Behavior

The header assigns explicit accessible names to icon-only controls:

- `Show chat list` or `Hide chat list`
- `Unarchive chat`
- `Chat actions`
- The supplied custom action label
- `Collapse chat`
- `Close`

The list toggle additionally exposes its state through `aria-pressed`. Custom action labels are also assigned to the HTML title attribute to provide a pointer tooltip. Owner avatars receive `alt` and `title` values when an owner name is available; when only an image URL exists, the image remains identifiable through the supplied URL-backed avatar component behavior.

The rename field uses the accessible label `Chat name`, focuses itself, and selects its current value when mounted. Escape is stopped from propagating so the page or panel does not interpret the rename cancellation as a separate back or close action.

## Display Rules And Edge Cases

| Condition | Result |
| --- | --- |
| `variant` omitted | Uses the panel layout. |
| `variant="page"` with panel callbacks | Panel-only list, collapse, and close controls remain hidden. |
| `look="column"` without `variant="page"` | Column styling is not activated because the column look is page-only. |
| Avatar object is null or has neither name nor URL | No avatar is rendered. |
| Avatar has only a name | The name is used for fallback, alternative text, and title. |
| Avatar has only a URL | The image is rendered without a name fallback. |
| Metadata contains null, undefined, empty, or whitespace-only values | Those entries are omitted. |
| Both menu arrays are empty | No overflow menu trigger is rendered. |
| `renaming` is true without rename callbacks | The field still renders, but submitted or canceled values have no host effect. |
| `onRestore` is supplied in any variant | The restore button is rendered, including page layouts. |
| `actions` contains duplicate IDs | React key uniqueness is the host's responsibility. |

## Integration Guidance

A host integrating the component should:

1. Pass the current chat title and the desired `variant` and `look`.
2. Supply only callbacks for controls that are valid in the current surface.
3. Keep `listOpen`, `renaming`, and chat title state synchronized with callback results.
4. Provide stable IDs and accessible labels for custom actions.
5. Keep chat-specific actions in `menuItems` and host or surface actions in `extraMenuItems`.
6. Pass owner data only when a meaningful name or image exists.
7. Handle rename persistence outside the header, including validation, optimistic updates, and failure reporting.
8. Use the page column look only inside a work-area layout that provides the squeeze data attributes expected by the shared classes.

## Testing Considerations

Tests for this module should focus on observable behavior rather than internal class construction:

- The default render is the panel variant.
- Page rendering omits list, collapse, and close controls.
- Column rendering uses separate avatar behavior and hides page metadata.
- Empty menu inputs do not create an overflow trigger.
- Menu groups preserve the chat-action and extra-action separation.
- Metadata filters empty values and prefixes each displayed part with a middle dot.
- Rename mode renders the rename field and suppresses subtitle or metadata text.
- List state is reflected through the accessible name and `aria-pressed`.
- Restore, custom, collapse, and close callbacks fire from their respective controls.
- Squeezed layouts apply the expected hide and shrink behavior to nonessential cells.

## Operational Boundaries

The Chat Mingo Chat Header module is intentionally free of network and persistence concerns. It does not directly depend on NATS, GraphQL, chat streaming, archive APIs, or routing. Those systems may be used by the host callbacks, but the header only exposes the interaction points needed to connect them.

This boundary makes the component reusable across the Mingo chat panel, full-page chat, and work-area chat-column presentations while keeping business operations in the surrounding application and shared chat infrastructure.
