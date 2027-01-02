# Chat Context Picker

The Chat Context Picker module provides the context-selection experience for the chat composer. It lets a user open the composer `+` menu, choose an entity type, search that entity type, select multiple items, and review or remove the selected items as chips above the input.

The module is implemented in the OpenFrame frontend core library and is consumed by this repository's web application. The library owns the interaction model, accessibility behavior, popover navigation, selection plumbing, and chip presentation. The host application owns entity knowledge: it supplies the available entity types, searches for items, renders item rows, and decides what selected context means when a message is sent.

## Source And Ownership

- **Source file:** `openframe-frontend-core/src/components/chat/chat-context-picker.tsx`
- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-context-picker.tsx)
- **Runtime role:** A client-side React component used by the frontend application's chat composer
- **Primary neighboring modules:** chat context picker keyboard handling, context item search, context item rows, context picker popover, chat context item types, and chat attachment controls

## Responsibilities And Boundaries

### Responsibilities

The module is responsible for:

- Rendering the composer `+` trigger and its open, closed, disabled, and expanded states.
- Rendering the context menu's root, entity-type, and searchable item views.
- Navigating between views with mouse, keyboard, Escape, and Back controls.
- Keeping the active entity type and current item-search state synchronized with the open popover.
- Displaying selected items as checked rows in the item search.
- Enforcing the configured maximum number of selected items.
- Rendering selected context as removable or read-only chips.
- Supporting host-provided chip rendering and optional chip selection actions.

### Non-Responsibilities

The module deliberately does not:

- Fetch entities directly.
- Know whether an entity is a device, script, ticket, document, or another domain object.
- Define the network protocol used by a search resolver.
- Persist selected context.
- Construct the chat request or attach selected items to a sent message.
- Resolve live display names unless the host supplies a custom chip renderer.

This boundary allows the same picker UI to serve different applications and entity catalogs without embedding domain-specific logic in the shared library.

## Component Inventory

The file exports six public symbols grouped into three UI responsibilities.

| Symbol | Kind | Purpose |
| --- | --- | --- |
| `ChatComposerPlusMenu` | Component | Renders the composer `+` button and provides keyboard focus context to its dropdown. |
| `ChatComposerPlusMenuProps` | Interface | Defines trigger state, toggle behavior, disabled behavior, and the anchored dropdown. |
| `ChatContextPicker` | Component | Renders the three-view context popover and coordinates type and item selection. |
| `ChatContextPickerProps` | Interface | Defines configuration, selection state, callbacks, mention behavior, and styling. |
| `ChatContextChipStrip` | Component | Renders the selected context items as chips above the composer or in a sent message. |
| `ChatContextChipStripProps` | Interface | Defines chip items, removal, icons, host rendering, selection, and disabled behavior. |

## Architecture Overview

The picker is a controlled UI boundary. The host owns the selected-item collection and passes it into the picker. The picker sends item-toggle and close events back to the host, while the host configuration supplies entity types and item-resolution behavior.

```mermaid
flowchart LR
    HostApp["Host Chat Composer"] --> PlusMenu["ChatComposerPlusMenu"]
    HostApp --> Picker["ChatContextPicker"]
    HostApp --> Chips["ChatContextChipStrip"]
    Picker --> Keyboard["Picker Keyboard Hooks"]
    Picker --> Search["Context Items Search"]
    Picker --> Rows["Context Menu Rows"]
    Picker --> Popover["Context Picker Popover"]
    HostConfig["ChatContextPickerConfig"] --> Picker
    HostConfig --> Search
    Selected["Selected Context Items"] --> Picker
    Selected --> Chips
    Chips --> HostApp
    Picker --> HostApp
```

### Relationship To The Chat Composer

`ChatComposerPlusMenu` is intended to sit inside the chat input as a start adornment. Its wrapper is `relative`, allowing the supplied dropdown to anchor to the button rather than to the entire input row. The picker itself is positioned by `ContextPickerPopover` above the input, matching the placement used by composer suggestions.

The module is complementary to the chat attachment controls. File uploads remain an optional root-menu action, while entity context is represented by selected context items and chips. The supplied component does not merge file attachments and entity context into one data model.

## Configuration And Data Contracts

The component imports `ChatContextEntityType`, `ChatContextItem`, and `ChatContextPickerConfig` from the chat context-item type definitions. The implementation reveals the following contract expectations.

### Entity Types

Each configured entity type must provide a stable `type` identifier and a user-facing `label`. It may also provide an icon used by the type list. The type identifier is used to open the item search and is part of the selection key.

The type list is filtered locally when an `@` mention query is present. Filtering is case-insensitive and matches the query against the type label.

### Context Items

A selected item must expose at least:

- `type`, identifying its entity category
- `id`, identifying the entity within that category
- `label`, providing the default chip text

The module derives the stable selection key as `type:id`. This means two items with the same ID in different entity types remain distinct, while the same entity cannot be represented twice in the selected-key set.

### Search Resolver

The picker delegates item lookup to the host configuration through the search behavior used by `ContextItemsSearch`. The documented source comment describes the resolver shape as `config.search(type, query, signal)`. The resolver is therefore expected to accept an entity type, a query string, and an abort signal, and to return the host's item results in the form expected by the shared search component.

The library does not interpret the returned entity beyond selection identity and the host-supplied item renderer.

### Selection Limit

The default maximum is exported as `CHAT_CONTEXT_ITEMS_DEFAULT_MAX` and is set to `10`. A host can override this with `config.maxItems`.

The picker computes `atLimit` from the number of selected items. That flag is passed to the item-search view, which is responsible for preventing additional selection when the limit is reached. Removing an item through the chip strip is host-controlled and can make room for another selection.

## View State And Navigation

The picker uses three internal views:

| View | Contents | Entry conditions |
| --- | --- | --- |
| `root` | Optional `Upload File` action and `Assign Item` action | Normal open, or return from the type list. |
| `types` | Back control plus configured entity types | Assign Item, or an `@` mention open. |
| `items` | Back control plus searchable items for the active type | Selecting an entity type. |

```mermaid
stateDiagram-v2
    [*] --> Root
    Root --> Types: Assign Item
    Root --> Types: Mention open
    Types --> Root: Back
    Types --> Items: Select entity type
    Items --> Types: Back or Escape
    Types --> [*]: Escape on normal open
    Root --> [*]: Escape or outside click
    Items --> [*]: Close or outside click
```

### Open And Close Reset

When `open` changes, the picker resets its view, active type, and item-search state. A normal open starts at `root`. An open associated with a non-null `mentionQuery` starts at `types`, because the mention interaction has already expressed the intent to choose an entity type.

The reset intentionally captures the mention query at the moment the open or close transition occurs. The implementation keeps the latest query in a ref rather than using it as an effect dependency. This prevents every mention keystroke from resetting an already-drilled-in item view.

### Mention-Driven Entry

If an `@` query begins while the picker is still on the root view, the component transitions to the type view during rendering. This avoids painting the root menu for one frame before showing the filtered type list.

Only the type list is filtered by `mentionQuery`. Once a type is opened, the query is consumed as an entry condition and the item-search component owns the item query.

### Escape Behavior

Escape is level-aware:

1. From the item view, it returns to the type view.
2. From the type view of a normal open, it returns to the root view.
3. From the type view opened by an `@` mention, it closes the picker.
4. From the root view, it closes the picker.

Closing calls `onClose` with the current item-search query. This allows the host to preserve, interpret, or clear the query according to its composer behavior.

## User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Plus Menu
    participant Picker as Context Picker
    participant Search as Item Search
    participant Host as Host Application

    User->>Trigger: Click or press Enter, Space, or Down
    Trigger->>Picker: Toggle open state
    Picker-->>User: Show root context menu
    User->>Picker: Choose Assign Item
    Picker-->>User: Show filtered entity types
    User->>Picker: Choose an entity type
    Picker->>Search: Start search for the active type
    Search->>Host: Resolve items with type, query, and signal
    Host-->>Search: Return matching items
    Search-->>User: Show searchable item rows
    User->>Search: Toggle an item
    Search->>Host: Call onToggleItem with the item
    Host-->>Picker: Re-render selected items
    Picker-->>User: Show selected state and chip
```

## `ChatComposerPlusMenu`

`ChatComposerPlusMenu` is the trigger component for the context workflow.

### Props

- `onToggle`: Required callback used to open or close the picker.
- `open`: Controls expanded state and the accent state of the trigger. Defaults to `false`.
- `disabled`: Prevents interaction, which is useful while a message is streaming. Defaults to `false`.
- `dropdown`: React content rendered beside the button and anchored to the trigger wrapper.

### Accessibility And Keyboard Behavior

The component renders a button with:

- Accessible name `Add context`.
- `aria-expanded` reflecting the `open` prop.
- A `title` matching the accessible name.
- `data-context-trigger`, allowing the popover's outside-click logic to ignore the trigger during toggle handling.

`usePlusMenuTrigger` supplies pointer and keyboard handlers. The intended menu-button behavior is:

- Enter, Space, or Down opens the menu and focuses its first row.
- Up opens the menu and focuses its last row.
- Mouse activation focuses the first row.
- Touch activation leaves focus in the message box.
- Escape closes an open menu.

The component provides the trigger's focus handler through `PlusMenuFocusContext`, so the dropdown can coordinate focus without coupling the trigger to a particular menu implementation.

## `ChatContextPicker`

`ChatContextPicker` is a controlled popover whose internal navigation state is local, while selection remains external.

### Props

- `open`: When `false`, the component returns `null` and renders no popover.
- `config`: Supplies entity types, item search, item rendering, optional upload behavior, and an optional selection limit.
- `selectedItems`: Current selected context items, used to calculate checked states and the selection limit.
- `onToggleItem`: Host callback invoked when an item is selected or deselected.
- `onClose`: Host callback invoked for Escape, outside click, or close actions. It receives the current item-search query.
- `mentionQuery`: Optional mention-trigger query used to enter and filter the type view.
- `className`: Additional popover styling.

### Root View

The root view is an ARIA menu labeled `Add context`. It renders:

- `Upload File`, only when `config.onUploadFile` is provided.
- `Assign Item`, which enters the type view.

The upload action is executed through `leave`, allowing the keyboard helper to complete menu-exit behavior before invoking the host callback.

### Type View

The type view is an ARIA menu labeled `Context types`. It contains a pinned Back row and a scrollable list of configured entity types. When a mention query is present, the list contains only types whose labels include the lowercased, trimmed query.

An empty filtered result displays `No matching types` rather than an empty menu.

### Item View

The item view contains a pinned Back row followed by `ContextItemsSearch`. The active entity type is passed to the search component together with:

- The shared search controller from `useItemsSearch`.
- The host's `renderItems` function.
- A `Set` of selected `type:id` keys.
- The host's item-toggle callback.
- The calculated `atLimit` flag.

Opening a type clears any previous search state. Returning to the type list also clears the item-search state.

### Popover Measurement And Outside Clicks

`ContextPickerPopover` receives `measureKey={view}` so it can remeasure or adapt its layout when the picker changes levels. The picker passes the same root ref to the popover and keyboard hook, keeping focus and outside-click boundaries aligned.

The close callback captures the current search query at the time of closing. Because the picker resets search state on open and close, the next opening starts without stale item-search data.

## `ChatContextChipStrip`

`ChatContextChipStrip` presents selected context above the input and can also be reused for a sent user message as a read-only strip.

### Rendering Rules

- Returns `null` when `items` is empty, so an empty selection has no layout footprint.
- Renders one chip per item with a stable `type:id` React key.
- Uses the item label as the default visible text.
- Optionally renders an entity icon through `resolveIcon`.
- Wraps chips onto multiple rows.
- Uses the shared ODS card, border, text, and typography tokens.
- Truncates long labels while retaining the full label in a tooltip when the chip is not selectable.

### Removal And Disabled State

When `onRemove` is supplied, each default chip gets a separate remove button labeled `Remove <item label>`. When `disabled` is true, both chip selection and removal controls are disabled.

When `onRemove` is omitted, the strip is read-only. This is the intended mode for rendering context on a sent message bubble.

### Host-Rendered Chips

`renderItem` can replace the default pill for individual items. A non-null host node is rendered as-is, and the library does not wrap it with a remove affordance. This is intended for host-controlled, self-fetching or read-only entity chips whose display name or chrome is not available in the generic `ChatContextItem` label.

Because host-rendered chips replace the full default chip, the host is responsible for any visual treatment, accessibility, selection behavior, and removal affordance it wants to provide.

### Chip Selection

`onSelect` turns the default chip's icon and label into a button. This supports workflows such as asking the assistant about the page or record represented by the chip. The remove control remains a separate button when `onRemove` is also supplied.

`selectHint` is prepended to the item label for the selection button's tooltip and accessible name. For example, a hint of `Ask about` produces an accessible name equivalent to `Ask about: <item label>`.

## Selection And Data Flow

```mermaid
flowchart TD
    Trigger["Plus Trigger"] --> Root["Root Menu"]
    Root --> Types["Entity Type List"]
    Types --> Items["Searchable Item List"]
    Items --> Resolver["Host Search Resolver"]
    Resolver --> Items
    Items --> Toggle["onToggleItem"]
    Toggle --> HostState["Host Selected Items State"]
    HostState --> Items
    HostState --> Chips["Context Chip Strip"]
    Chips --> Remove["onRemove"]
    Remove --> HostState
    HostState --> Send["Host Chat Send Logic"]
```

The key architectural property is that item selection is controlled by the host:

1. The picker derives selected keys from `selectedItems`.
2. The item search uses those keys to show selected or checked rows.
3. A row interaction calls `onToggleItem`.
4. The host updates its selected-items state.
5. React re-renders both the picker and chip strip from the new state.
6. The host later decides how selected items are serialized into the chat request.

## Dependency Roles

The supplied file composes several neighboring shared components and utilities.

| Dependency | Role In The Module |
| --- | --- |
| `cn` | Combines conditional class names for the trigger, popover, and chips. |
| `usePickerKeyboard` | Handles level-aware keyboard navigation, focus entry, Escape, and leaving the menu. |
| `usePlusMenuTrigger` | Implements menu-button pointer and keyboard behavior for the `+` trigger. |
| `PlusMenuFocusContext` | Shares trigger focus behavior with the dropdown. |
| `ContextMenuRow` | Renders root actions and entity-type rows consistently. |
| `ContextItemsSearch` | Renders the active type's searchable, selectable items. |
| `useItemsSearch` | Owns current item-query state and search lifecycle controls. |
| `ContextPickerPopover` | Provides popover positioning, close handling, measurement, and the shared root boundary. |
| `ChatContextEntityType` | Describes selectable entity categories. |
| `ChatContextItem` | Describes selectable entities and their labels. |
| `ChatContextPickerConfig` | Connects the generic UI to host search, rendering, entity types, upload behavior, and limits. |
| ODS icon and button components | Provide the visual language and accessible controls for actions. |

## Accessibility Considerations

The implementation includes several deliberate accessibility behaviors:

- The trigger has an explicit accessible name and expanded state.
- Root and type menus have labels describing their current purpose.
- Back controls are actual buttons and remain available at nested levels.
- Selected-item removal buttons include item-specific accessible names.
- Selectable chips expose a clear action name when `selectHint` is configured.
- Keyboard navigation is delegated to a dedicated hook rather than being limited to pointer input.
- The picker distinguishes normal opens from mention-triggered opens so Escape behaves predictably.
- Disabled state is passed through to trigger, chip selection, and removal controls.

Hosts supplying custom `renderItems` and `renderItem` implementations should preserve equivalent names, roles, focus behavior, and selected-state communication.

## Lifecycle And Edge Cases

### Empty Configuration

If no entity types match a mention query, the type view displays `No matching types`. If file upload is not configured, the root view contains only `Assign Item`.

### Selection At The Limit

The picker does not silently discard a selection when the limit is reached. It reports the state through `atLimit` to the item-search view, which should prevent further additions while still allowing existing items to be inspected or removed.

### Stale Search Prevention

Opening a type and returning to the type list both call `clear()`. Closing also resets the picker through the open-state effect. This prevents a previous query or result set from leaking into a later type selection.

### Close During Item Search

`onClose` receives the current item query. A host can use that value for mention/composer integration, analytics, or restoration. The picker itself does not decide how the value should be used.

### Host-Provided Chip Renderer

A custom chip renderer takes complete ownership of that chip's output. Hosts must not assume that `onRemove` or `onSelect` will be applied automatically to custom-rendered nodes.

### Streaming Or Busy Composer

The trigger accepts `disabled`, allowing the host to prevent opening the picker while a response is streaming or while the composer is otherwise unavailable. Chip controls have their own disabled propagation for the same purpose.

## Integration Guidance

A host integration should follow this sequence:

1. Maintain selected `ChatContextItem` values in host state.
2. Build a `ChatContextPickerConfig` with entity types and a cancellable search resolver.
3. Render `ChatContextPicker` as the dropdown passed to `ChatComposerPlusMenu`.
4. Pass the same selected-item state to both the picker and `ChatContextChipStrip`.
5. Implement `onToggleItem` as an immutable add-or-remove operation keyed by `type:id`.
6. Render the chip strip above the composer and provide `onRemove` for editable composer state.
7. Serialize selected context in the host's send pipeline, rather than in the shared UI component.
8. Optionally provide `renderItems`, `resolveIcon`, `renderItem`, or `onSelect` when the host needs richer entity presentation.

A conceptual integration shape is shown below. It is illustrative rather than an API copy and should be adapted to the host application's actual state and configuration types.

```tsx
<ChatComposerPlusMenu
  open={pickerOpen}
  onToggle={() => setPickerOpen(current => !current)}
  disabled={isStreaming}
  dropdown={
    <ChatContextPicker
      open={pickerOpen}
      config={contextConfig}
      selectedItems={selectedItems}
      onToggleItem={toggleContextItem}
      onClose={query => {
        setPickerOpen(false)
        handleContextPickerClose(query)
      }}
      mentionQuery={mentionQuery}
    />
  }
/>

<ChatContextChipStrip
  items={selectedItems}
  onRemove={removeContextItem}
  resolveIcon={iconForContextItem}
  disabled={isStreaming}
/>
```

## Testing Priorities

Tests for this module should cover behavior rather than implementation details.

### Trigger Tests

- Toggle behavior for click, Enter, Space, Down, and Up.
- Correct `aria-expanded` value.
- Disabled trigger behavior.
- Focus differences between mouse, keyboard, and touch activation.

### Picker Navigation Tests

- Root to type-list navigation through Assign Item.
- Type-list filtering by trimmed, case-insensitive mention query.
- Type selection and active-type propagation to search.
- Back navigation from items to types and from types to root.
- Escape behavior for normal and mention-triggered opens.
- Outside click and close callback behavior.
- Search clearing between active types and open sessions.

### Selection Tests

- Selected keys are derived from `type:id`.
- Selecting and deselecting an item calls the host callback.
- Duplicate IDs across different types remain distinct.
- The configured maximum is passed to the item-search view.
- The default maximum is `10`.

### Chip Tests

- Empty items render no strip.
- Default labels and optional icons render correctly.
- Removal buttons use item-specific accessible names.
- Read-only mode omits removal controls.
- Custom host rendering replaces the default chip.
- `onSelect` creates a separate selectable control from removal.
- Disabled state reaches selection and removal controls.

## Operational Summary

Chat Context Picker is a generic, host-driven context-selection layer for the chat composer. Its three exported components divide responsibilities cleanly: the plus menu starts the workflow, the picker navigates and searches, and the chip strip communicates the resulting selection. The shared library supplies predictable UI and keyboard behavior, while the host application remains authoritative for entity resolution, selected-item state, domain rendering, and message serialization.
