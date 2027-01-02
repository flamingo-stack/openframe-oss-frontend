# Chat Mingo Chat Header

The Chat Mingo Chat Header module provides the top navigation bar for Mingo v2 chat surfaces. It is implemented by the OpenFrame OSS Library and consumed at runtime by the web application. The component presents the active chat title, ownership information, archive state, chat actions, host-provided actions, and panel controls in a consistent, accessible header.

## Source And Ownership

- **Implementation:** `MingoChatHeader` in the OpenFrame OSS Library.
- **Artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Runtime consumer:** the web application in OpenFrame OSS Frontend.
- **Source:** [mingo-chat-header.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-header.tsx)

The module is presentational. It does not fetch chat data, mutate a dialog directly, or own panel state. Hosts provide state and callbacks through `MingoChatHeaderProps` and receive user intent through those callbacks.

## Responsibilities

The Chat Mingo Chat Header is responsible for:

- Rendering a fixed-height, full-width header above a chat column.
- Supporting panel and page layouts through the `variant` prop.
- Supporting the standard page appearance and squeezed work-area column appearance through the `look` prop.
- Displaying a title, optional subtitle or metadata, and an optional owner avatar.
- Providing accessible controls for chat-list visibility, archive restoration, chat actions, custom host actions, panel collapse, and panel close.
- Switching the title cell into an inline rename field when `renaming` is enabled.
- Separating chat-specific menu items from additional host-provided menu items.
- Preserving the squeezed-column layout rules used by the work-area navigation shell.

It deliberately leaves state management to its caller. For example, `listOpen` controls the visual pressed state, while `onToggleList` performs the actual list visibility change.

## Architecture Overview

The module sits between a chat host and a small set of shared UI primitives from the OpenFrame OSS Library.

```mermaid
flowchart TD
    Host["Chat Host"] -->|"MingoChatHeaderProps"| Header["MingoChatHeader"]
    Header -->|"title and ownership"| TitleCell["Title Cell"]
    Header -->|"menuItems and extraMenuItems"| Actions["Actions Menu Dropdown"]
    Header -->|"renaming"| Rename["Chat Header Rename Field"]
    Header -->|"avatar data"| Avatar["Square Avatar"]
    Header -->|"callbacks"| Host
    Header -->|"layout classes"| Shell["Work Area Squeeze Rules"]
    Header -->|"button cells and icons"| Controls["Button and Icon Primitives"]
```

### Dependency Roles

| Dependency | Role in the Header |
| --- | --- |
| `cn` utility | Combines conditional layout and styling classes. |
| Generated icon components | Renders sidebar, menu, restore, collapse, and close glyphs. |
| Work-area squeeze constants | Keeps column headers sticky and determines which cells remain visible under constrained width. |
| `ActionsMenuDropdown` | Renders grouped chat and extra menu items behind the ellipsis control. |
| `Button` | Provides the cell-style interactive controls and their focus behavior. |
| `SquareAvatar` | Displays the chat owner with an image or name fallback. |
| `ChatHeaderRenameField` | Supplies the inline title-editing experience. |

## Rendered Layout

The header always renders as a horizontal, non-growing bar with a height of 14 spacing units in the library's utility scale. It uses `overflow-hidden` so title and metadata content truncate rather than expand the shell.

```mermaid
flowchart LR
    Start["Header Start"] --> List["Optional List Toggle"]
    List --> Main["Title and Context Cell"]
    Main --> Restore["Optional Unarchive Cell"]
    Restore --> Menu["Optional Chat Actions Cell"]
    Menu --> Custom["Host Action Cells"]
    Custom --> Collapse["Optional Collapse Cell"]
    Collapse --> Close["Optional Close Cell"]
```

The exact sequence depends on the variant and available callbacks:

- A panel may begin with the chat-list toggle.
- A page renders the title area first and never renders the list toggle, collapse button, or close button.
- An archived chat may render the restore button after the title area.
- The ellipsis menu appears only when at least one menu group contains items.
- Custom `actions` render after the menu and before panel-only controls.
- Collapse and close controls are panel-only and are rendered at the end of the bar.

## Layout Variants

### Panel Variant

`variant="panel"` is the default. It is intended for a chat displayed inside a panel alongside a chat list.

The panel layout can include:

- A list toggle at the start when `onToggleList` is supplied.
- A title on the first line and an owner subtitle on the second line.
- An owner avatar at the end of the title cell.
- An unarchive control.
- The chat actions menu.
- Host-provided action cells.
- Collapse and close controls when their callbacks are supplied.

The title uses the `text-h3` style and the subtitle uses the secondary text `text-h6` style. Both title and subtitle truncate when the available width is limited.

### Page Variant

`variant="page"` is intended for a chat that occupies the page and cannot be closed as a panel.

In this mode:

- The list toggle is never rendered, even if `onToggleList` is supplied.
- `onCollapse` and `onClose` are ignored by the rendering logic.
- The title and optional metadata share one horizontal title cell.
- Metadata is rendered as a space-separated sequence whose entries are prefixed with a middle dot.
- The owner avatar is not rendered in the default page title cell.

Empty metadata entries are removed. A value is considered empty when it is absent or contains only whitespace. While renaming, metadata is temporarily hidden so that the rename field has the full title-cell context.

### Page Column Look

`variant="page"` combined with `look="column"` renders the work-area chat-column shell.

The column look differs from the default page look in several ways:

- The title uses the shell body typography rather than the page heading typography.
- The title is placed in the shell's body area with system spacing.
- The owner's avatar moves into a dedicated cell separated by a panel border.
- Icons use a 20-pixel glyph size instead of the default 24-pixel size.
- The panel surface and panel border tokens are used for the chrome.
- Squeezed work-area classes control sticky positioning, truncation, and cell visibility.

The column title is the only content in its main cell. The avatar, restore control, menu, custom actions, and host controls occupy separate cells when their inputs are supplied.

## Public API

### `MingoChatHeader`

`MingoChatHeader` is a React component that accepts `MingoChatHeaderProps` and renders the complete header bar.

```tsx
<MingoChatHeader
  variant="panel"
  title="Investigate device alert"
  subtitle="Mingo"
  avatar={{ name: "Mingo" }}
  listOpen={true}
  onToggleList={toggleList}
  onCollapse={collapseChat}
  onClose={closeChat}
/>
```

The component defaults `variant` to `panel`, `look` to `default`, `listOpen` to `false`, the menu arrays to empty arrays, `renaming` to `false`, and `actions` to an empty array.

### `MingoChatHeaderProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `variant` | `'panel' \| 'page'` | Selects panel or page rendering. Defaults to `'panel'`. |
| `look` | `'default' \| 'column'` | Selects the page appearance. The column look applies only when `variant` is `'page'`. |
| `title` | `string` | Required chat title. Also seeds the rename field. |
| `subtitle` | `string \| null` | Optional panel-only second line, normally the chat owner. |
| `meta` | `ReadonlyArray<string \| null \| undefined>` | Optional page metadata. Blank entries are skipped and remaining entries receive `·` prefixes. |
| `avatar` | `{ name?: string \| null; avatarUrl?: string \| null } \| null` | Optional owner identity. A name or URL is required for the avatar to render. |
| `onToggleList` | `() => void` | Enables and handles the panel list toggle. |
| `listOpen` | `boolean` | Sets `aria-pressed` and selects `Show chat list` or `Hide chat list`. |
| `menuItems` | `ActionsMenuItem[]` | Chat-specific entries in the ellipsis menu. |
| `extraMenuItems` | `ActionsMenuItem[]` | Additional host entries rendered as a second menu group. |
| `onRestore` | `() => void` | Enables the `Unarchive chat` control. |
| `onCollapse` | `() => void` | Enables the panel-only `Collapse chat` control. |
| `onClose` | `() => void` | Enables the panel-only `Close` control. |
| `renaming` | `boolean` | Replaces the title with `ChatHeaderRenameField`. |
| `onRenameSubmit` | `(title: string) => void` | Receives the raw submitted rename value. |
| `onRenameCancel` | `() => void` | Receives Escape or another cancellation event from the rename field. |
| `actions` | `ReadonlyArray<MingoChatHeaderAction>` | Adds host-defined icon cells after the menu. |

### `MingoChatHeaderAction`

Each custom action has the following shape:

| Property | Type | Behavior |
| --- | --- | --- |
| `id` | `string` | Stable React key for the action cell. |
| `label` | `string` | Accessible name and tooltip text. It is assigned to both `aria-label` and `title`. |
| `icon` | `ReactNode` | Visual content rendered inside the button cell. |
| `onClick` | `() => void` | Invoked when the action is activated. |

Custom actions are intentionally generic. The host can use them for operations such as opening the chat in another surface or navigating back to a page, without coupling the header to those behaviors.

## Interaction Flows

### Opening And Closing A Panel

```mermaid
sequenceDiagram
    participant User
    participant Header as ChatHeader
    participant Host
    participant Panel
    User->>Header: Activates list, collapse, or close control
    Header->>Host: Invokes the corresponding callback
    Host->>Panel: Updates panel and list state
    Panel-->>Header: Re-renders with new props
```

The header does not infer whether a panel can close. A close button exists only when the host supplies `onClose`. Similarly, collapse exists only when `onCollapse` is supplied.

### Renaming A Chat

```mermaid
sequenceDiagram
    participant User
    participant Header as ChatHeader
    participant Field as RenameField
    participant Host
    User->>Header: Opens rename state
    Header->>Field: Renders field with current title
    Field-->>User: Selects the initial title value
    User->>Field: Submits or cancels
    Field->>Header: Emits value or cancellation
    Header->>Host: Invokes onRenameSubmit or onRenameCancel
    Host-->>Header: Re-renders with title and renaming state
```

The rename field receives `key={title}`. When the host supplies a changed title and later opens renaming again, React remounts the field with the new title as its initial value. The header forwards submitted text without trimming or otherwise transforming it.

### Choosing Chat Actions

The component constructs menu groups in this order:

1. `menuItems`, when non-empty, as a group with a separator.
2. `extraMenuItems`, when non-empty, as a following group.

If both arrays are empty, no ellipsis control is rendered. This prevents an inactive chat-actions affordance from appearing in headers that have no available menu operations.

## Accessibility Behavior

The header uses explicit labels for its interactive controls:

- The list toggle alternates between `Show chat list` and `Hide chat list` and exposes `aria-pressed` using `listOpen`.
- The menu trigger exposes `Chat actions`.
- The restore control exposes `Unarchive chat`.
- Custom actions use their supplied `label` for both the accessible name and tooltip.
- The collapse control exposes `Collapse chat`.
- The close control exposes `Close`.
- Owner avatars receive `alt` and `title` values when an owner name is available.

The actions menu prevents automatic focus restoration on close through its `onCloseAutoFocus` handler. This keeps focus behavior under the host and menu primitives' control rather than forcing focus back to the cell trigger in every layout.

## State And Data Ownership

The header is controlled by props:

```mermaid
flowchart TD
    State["Chat and Panel State"] -->|"title, owner, archive state"| Header["MingoChatHeader"]
    State -->|"listOpen and callbacks"| Header
    User["User Input"] --> Header
    Header -->|"intent callbacks"| State
    State -->|"updated props"| Header
```

The component owns only derived render decisions, including:

- Whether it is in page or column mode.
- Which glyph size and cell classes to use.
- Whether an avatar has enough data to render.
- Which non-empty menu groups to construct.
- Which metadata entries survive filtering.
- Whether the title is text or a rename field.

The host owns persistence and business behavior, including renaming the dialog, changing archive status, opening or closing the panel, changing list visibility, and handling custom actions.

## Responsive And Squeezed-Column Behavior

The column look integrates with the work-area squeeze constants imported from the library:

- `SQUEEZED_STICKY_HEADER` keeps the header aligned with the visible start of a horizontally squeezed chat column.
- `SQUEEZED_KEPT_CELL` marks custom cells that should retain their width while space remains constrained.
- `SQUEEZED_HIDDEN` marks cells that may wait for available room, including the avatar, restore control, and menu.
- `COLUMN_HEADER_CELL` supplies the standard column cell width.

The title itself uses `min-w-0` and `truncate`, allowing controls to preserve their intended cell geometry without causing horizontal overflow. This behavior is especially important when a work-area host places the chat beside other columns.

## Rendering Rules And Edge Cases

- An avatar renders only when `avatar` exists and at least one of `avatar.name` or `avatar.avatarUrl` is truthy.
- An avatar URL is passed as the image source when available; otherwise `SquareAvatar` can use the name fallback.
- `subtitle` is hidden while renaming and is not rendered for the page variant.
- Page metadata is hidden while renaming and is filtered for missing or whitespace-only values.
- `onToggleList` has no effect on page rendering because the list control is panel-only.
- `onCollapse` and `onClose` have no effect on page rendering because those controls are panel-only.
- `onRestore` is not restricted to a particular variant and may render in either panel or page mode.
- The menu is absent when both menu arrays are empty.
- Custom actions are rendered in the order supplied by the host.
- Action identifiers are used as React keys, so hosts should provide stable, unique IDs within a header.
- The component uses client-side rendering because it imports interactive controls and handles user events.

## Integration Guidance

When integrating the Chat Mingo Chat Header:

1. Provide a stable `title` and update it after a successful rename.
2. Pass `listOpen` from the same state that controls the adjacent chat list so the toggle accurately reports its state.
3. Supply `onClose` only when the surrounding surface can actually close.
4. Keep `menuItems` focused on operations for the active chat and use `extraMenuItems` for host-level or contextual operations.
5. Give every custom action a stable `id` and a concise, user-facing `label`.
6. Provide an owner name when possible so avatar fallback and accessible labeling remain useful when an image is unavailable.
7. Use `look="column"` only with `variant="page"` when the header is mounted in a squeezed work-area chat column.

## Testing Considerations

A useful test matrix should cover:

- Default panel rendering with no optional callbacks.
- Panel rendering with list toggle, subtitle, owner avatar, restore, menu, custom actions, collapse, and close controls.
- Page rendering proving that list, collapse, and close controls are omitted.
- Page metadata filtering for null, undefined, empty, and whitespace-only entries.
- Column rendering with a dedicated avatar cell and 20-pixel icon size.
- Menu grouping when only one or both menu arrays are populated.
- Rename mode, including submit, cancel, hidden subtitle or metadata, and title changes between rename sessions.
- Accessible labels and `aria-pressed` changes as `listOpen` changes.
- Narrow column behavior and the presence of squeeze-related classes on the header and cells.

## Summary

The Chat Mingo Chat Header is a controlled, reusable navigation shell for Mingo chat. It adapts one component to panel, page, and squeezed-column contexts while keeping business state in the host. Its primary design guarantees are predictable control ordering, deliberate omission of unavailable actions, accessible labels for every interactive cell, and compatibility with the OpenFrame work-area squeeze layout.
