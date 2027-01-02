# Chat Nav Sidebar

The Chat Nav Sidebar module provides the reusable left rail for the Fae chat layout. It composes brand content, primary navigation actions, a captioned and independently scrollable chat list, and an optional pinned footer. The module is present in the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application.

The sidebar is intentionally a layout component: the host supplies the navigation items, chat rows, empty states, search controls, labels, and event handlers. It does not fetch dialogs, manage chat state, or decide what a selected row should do.

> Source implementation: [`chat-nav-sidebar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-nav-sidebar.tsx) in the OpenFrame OSS Library.

## Responsibilities

The module has three exported building blocks:

- `ChatNavSidebar`: the left-rail shell and layout coordinator.
- `ChatListItem`: a selectable chat row with title, subtitle, leading mark, trailing status, truncation handling, and loading presentation.
- `ChatListItemLoadingPage`: a repeated loading state for the first page of a chat list.

The module also exports the supporting `ChatNavSidebarItem` and `ChatNavSidebarProps` interfaces, the `ChatListItemProps` interface, and the `SKELETON_TITLE_WIDTHS` constant.

## Architecture Overview

```mermaid
flowchart TD
    Host["Chat host"] --> Sidebar["ChatNavSidebar"]
    Host --> Rows["ChatListItem rows"]
    Host --> Empty["Empty state or other list content"]
    Sidebar --> Brand["Logo area"]
    Sidebar --> Actions["Primary navigation actions"]
    Sidebar --> ListRegion["Caption, header, and scrolling list"]
    Sidebar --> Footer["Pinned footer"]
    Rows --> RowButton["Button row"]
    Rows --> LoadingRow["Loading row"]
    Rows --> Tooltip["Clipped-title tooltip"]
```

`ChatNavSidebar` owns the spatial relationship between regions. `ChatListItem` owns the visual and semantic behavior of an individual chat entry. The host owns data and interaction behavior.

## Component Relationships

```mermaid
flowchart LR
    Sidebar["ChatNavSidebar"] --> NavItem["ChatNavSidebarItem"]
    Sidebar --> Section["Section label and actions"]
    Sidebar --> Header["Optional list header"]
    Sidebar --> Content["Children"]
    Content --> ListItem["ChatListItem"]
    Content --> LoadingPage["ChatListItemLoadingPage"]
    LoadingPage --> ListItem
    ListItem --> Button["Button variant row"]
    ListItem --> Skeleton["Text and media skeletons"]
    ListItem --> Fade["Scroll fade"]
```

The component uses shared OpenFrame UI primitives rather than implementing button, tooltip, skeleton, or scroll-fade behavior locally:

- `Button` supplies row interaction styling and button semantics.
- `TextLineSkeleton` and `MediaSkeleton.Icon` supply loading placeholders.
- `FloatingTooltip` reveals a title when a loaded title is clipped.
- `useClippedLabelTooltip` determines whether the title is actually clipped.
- `useLoadingScope`, `LoadingItems`, and `loadingItemProps` support list loading states.
- `useScrollFade` and `edgeFadeMask` provide scroll-edge affordances.
- `cn` combines conditional class names.

## `ChatNavSidebar`

`ChatNavSidebar` is a ref-forwarding semantic `aside` that fills the available height, reserves a fixed-width left rail, and separates the footer from the main content with a border.

### Props

```typescript
interface ChatNavSidebarProps extends HTMLAttributes<HTMLElement> {
  logo?: ReactNode;
  items: ChatNavSidebarItem[];
  sectionLabel?: string;
  sectionActions?: ReactNode;
  listHeader?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}
```

| Prop | Required | Purpose |
| --- | --- | --- |
| `logo` | No | Brand row rendered at the top of the rail. |
| `items` | Yes | Primary actions such as creating a chat, opening an archive, or opening help. |
| `sectionLabel` | No | Caption displayed above the chat list. |
| `sectionActions` | No | Controls aligned with the section caption, such as filtering or search actions. |
| `listHeader` | No | Content pinned between the caption and the scrolling list, commonly a search field. |
| `children` | No | The list contents, usually `ChatListItem` rows or an empty state. |
| `footer` | No | Full-width content pinned below the list, above a divider. |
| inherited HTML attributes | No | Applied to the outer `aside`; `className` is merged with the default layout classes. |

### Layout Behavior

The sidebar is divided into two vertical regions:

1. The flexible main region contains the optional logo, primary action stack, section header, optional list header, and list viewport.
2. The optional footer is a non-shrinking region separated by a top border.

The list viewport has `min-h-0`, `flex-1`, and `overflow-y-auto`. This is important for nested flex layouts: the chat list can scroll without causing the logo, primary actions, caption, list header, or footer to scroll away.

The sidebar is rendered with a 296-pixel width and does not shrink. Consumers may add a `className` to extend or override its presentation.

### Navigation Item Rendering

Each `ChatNavSidebarItem` is mapped to an internal row button:

- `item.id` is used as the React key.
- `item.icon` is rendered in a 24-pixel icon box.
- `item.active` sets `aria-current="page"` and `data-state="active"`.
- `item.onClick` is passed to the button.
- `item.loading` disables the button and sets `aria-busy`.
- A loading item keeps its server-provided label in `aria-label` while its visible label becomes a skeleton.

The active navigation item uses accent-colored text and iconography. It does not receive a selected surface; the row remains visually link-like even when active.

## `ChatNavSidebarItem`

```typescript
interface ChatNavSidebarItem {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onClick?: () => void;
  loading?: boolean;
}
```

`ChatNavSidebarItem` describes only the primary navigation stack. It is not the data model for a chat conversation. Use `ChatListItemProps` for rows in the scrolling chat list.

## `ChatListItem`

`ChatListItem` is a ref-forwarding row button when loaded and an inert loading row while loading. It presents a title, optional subtitle, optional leading mark, and optional trailing status glyph.

### Props

```typescript
interface ChatListItemProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  title: ReactNode;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  active?: boolean;
  loading?: boolean;
  index?: number;
  size?: 'default' | 'compact';
}
```

| Prop | Required | Purpose |
| --- | --- | --- |
| `title` | Yes | Main chat label. It may be any React node, allowing composed labels. |
| `subtitle` | No | Secondary line, such as a ticket number. |
| `leading` | No | 16-pixel mark before the title. |
| `trailing` | No | 24-pixel status glyph at the row end. |
| `active` | No | Marks the chat currently open on screen. |
| `loading` | No | Switches the row to its inert skeleton presentation. |
| `index` | No | Selects a deterministic title skeleton width; defaults to `0`. |
| `size` | No | Uses the default 40-pixel row or the compact 32-pixel row. |
| inherited button attributes | No | Applied to the loaded `Button`, including event handlers and test attributes. |

### Loaded State

In the loaded state, the component renders a `Button` with `variant="row"` and `type="button"`:

- `active` sets `aria-current="true"` and `data-state="active"`.
- The active title uses accent text and the row receives the accent selection treatment.
- The inactive title uses primary text; the inactive subtitle uses secondary text.
- The title and subtitle truncate within the available width.
- The leading mark is retained before the title.
- The trailing content is placed in a fixed 24-pixel box.
- The forwarded ref points to the underlying button.

The default row uses an 18-pixel title treatment. The compact row uses a 32-pixel shell and a 14-pixel title treatment, intended for the three-column chat layout.

### Title Tooltips

The title is measured through `useClippedLabelTooltip`. `FloatingTooltip` is enabled only when the title is clipped, so a tooltip is not added for labels that already fit. The tooltip is disabled in the loading state because the visible title is replaced by a skeleton.

This preserves a compact row while still making long conversation names discoverable to pointer users.

### Loading State

Loading is enabled when either the component's `loading` prop or the surrounding `useLoadingScope()` returns true:

```text
loading = useLoadingScope() || loadingProp
```

While loading, the component renders an `aria-hidden` `div` instead of a button. The same row geometry is retained, but:

- The title becomes a `TextLineSkeleton`.
- The subtitle becomes a one-third-width skeleton when a subtitle was requested.
- The trailing glyph becomes a medium `MediaSkeleton.Icon` when trailing content was requested.
- The leading mark remains visible.
- Button interaction is removed because the row is inert.
- Loading metadata is added through `loadingItemProps`.

The title skeleton width is selected from `SKELETON_TITLE_WIDTHS` using `index modulo the number of widths`. This creates a stable, varied set of placeholder lengths rather than a column of identical bars.

## `ChatListItemLoadingPage`

`ChatListItemLoadingPage` generates a page of loading rows using `LoadingItems` and `ChatListItem`.

```typescript
function ChatListItemLoadingPage(options: {
  count: number;
  subtitle?: boolean;
  trailing?: boolean;
}): JSX.Element;
```

- `count` determines the number of placeholder rows.
- `subtitle` determines whether each placeholder includes a subtitle skeleton.
- `trailing` determines whether each placeholder includes a trailing icon skeleton.
- The generated row index is passed to `ChatListItem`, producing repeatable title-width variation.

This helper is appropriate for the initial page of a dialog list. It preserves the same row shape as loaded content, including optional secondary and status regions.

## Data Flow And Interaction

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Sidebar as ChatNavSidebar
    participant Row as ChatListItem
    participant User as User
    Host->>Sidebar: Provide items, list content, and footer
    Sidebar->>Row: Render chat row children
    User->>Row: Select a loaded row
    Row-->>Host: Invoke inherited onClick handler
    Host->>Sidebar: Update active item or active row
    User->>Sidebar: Scroll chat list
    Sidebar->>Sidebar: Update edge fade state
```

The module does not perform navigation itself. A host callback receives the row interaction and can coordinate dialog selection with the surrounding chat engine, history list, or application router.

## Loading And Selection State Flow

```mermaid
flowchart TD
    Input["Row props and loading scope"] --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| Inert["Render inert skeleton row"]
    LoadingCheck -->|"No"| ActiveCheck{{"Active?"}}
    ActiveCheck -->|"Yes"| Selected["Render accent-selected button row"]
    ActiveCheck -->|"No"| Normal["Render normal button row"]
    Inert --> Preserve["Preserve row geometry"]
    Selected --> Click["Host handles selection"]
    Normal --> Click
```

The selected state and loading state are mutually exclusive in the rendered output: loading takes precedence and prevents a row from acting as a button. The host can still pass `active` while data is loading, but the loading presentation is what the user sees.

## Accessibility Behavior

The module provides several built-in accessibility behaviors:

- The outer shell uses the semantic `aside` element.
- Primary actions are grouped in a semantic `nav` element.
- Loaded rows use real buttons with `type="button"`.
- Active primary actions expose `aria-current="page"`.
- Active chat rows expose `aria-current="true"`.
- Loading navigation rows retain their labels through `aria-label` and expose `aria-busy`.
- Loading chat rows are marked `aria-hidden` because they are placeholders rather than interactive content.
- Truncated chat titles can be exposed through a tooltip when pointer interaction is available.

Consumers should provide meaningful `label` and `title` values, ensure icons do not become the only accessible name, and keep `onClick` behavior consistent with the active state supplied to the components.

## Styling And Theming

The implementation relies on OpenFrame design tokens and shared row styles:

- The rail uses the ODS background and border tokens.
- Navigation icons use secondary text or accent text based on active state.
- Chat selection uses the accent tone and accent tint, allowing tenant branding to recolor the selected row.
- The compact variant adds a smaller shell and an accent-tint selected surface.
- Skeletons use the shared loading primitives so loading rows align with other list components.
- The scroll viewport uses an edge fade mask only when content is available above or below the current scroll position.

Consumers should prefer `className` extensions and supplied content slots over duplicating the rail layout. If a host needs a different data source or selection policy, it should keep that logic outside this module.

## Scroll Behavior

`useScrollFade` returns a scroll ref, top and bottom fade flags, and an update function. The component attaches these to the list viewport:

1. The list viewport receives the hook's `scrollRef`.
2. Scrolling calls `updateFade`.
3. The resulting flags configure `edgeFadeMask`.
4. The mask uses `LIST_FADE_PX` at the top and bottom only when the corresponding edge has more content.

The footer is outside the scroll viewport, so it remains pinned while the chat list moves.

## Integration Guidance

A typical host composition supplies the shell content and keeps dialog state in the host application:

```tsx
<ChatNavSidebar
  logo={logo}
  items={navigationItems}
  sectionLabel="Your Current Chats"
  sectionActions={sectionActions}
  listHeader={searchField}
  footer={organizationCard}
>
  {dialogs.map((dialog, index) => (
    <ChatListItem
      key={dialog.id}
      title={dialog.title}
      subtitle={dialog.ticketNumber}
      leading={dialog.leading}
      trailing={dialog.statusGlyph}
      active={dialog.id === activeDialogId}
      index={index}
      onClick={() => openDialog(dialog.id)}
    />
  ))}
</ChatNavSidebar>
```

For an initial loading state, render `ChatListItemLoadingPage` with the same structural options as the eventual rows. For an empty result, pass an empty-state component as `children`; the sidebar does not impose a particular empty-state design.

## Operational Boundaries

The Chat Nav Sidebar module does not own:

- Dialog fetching, pagination, or caching.
- Chat transport, NATS subscriptions, SSE processing, or message rendering.
- Route construction or navigation.
- Archive, rename, delete, or search actions.
- Authentication, authorization, or tenant selection.
- Persistence of the selected chat.

Those concerns belong to the host and the surrounding chat components. This boundary keeps the sidebar reusable across chat surfaces while allowing each application to supply its own data and interaction policy.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep the list viewport independently scrollable inside the flexible column.
- Keep the footer outside the scrolling region.
- Keep loading rows inert and visually aligned with loaded rows.
- Preserve accessible labels when visible labels are replaced with skeletons.
- Keep active state represented through `aria-current` and the existing data attributes.
- Keep title truncation and conditional tooltip behavior together so compact layouts remain usable.
- Use the shared OpenFrame primitives for buttons, skeletons, loading scopes, and scroll fades rather than introducing parallel implementations.
