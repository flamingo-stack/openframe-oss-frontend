# Chat Context Memory Bar

The Chat Context Memory Bar is the ambient context strip displayed at the top of the chat composer. It summarizes entities remembered from the host application's navigation history and provides an optional menu for reviewing or removing those entities. The component is implemented in the OpenFrame frontend core library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The component deliberately owns presentation and interaction chrome only. The host supplies remembered items, removal behavior, optional leading content, icon resolution, and the disabled state.

## Source And Ownership

- **Library:** OpenFrame OSS Library, `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`chat-context-memory-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-context-memory-bar.tsx)
- **Primary component:** `ChatContextMemoryBar`
- **Public props type:** `ChatContextMemoryBarProps`
- **Runtime role:** Client-side React component used by the chat composer
- **Current frontend dependency:** `@flamingo-stack/openframe-frontend-core` from the pinned package preview version recorded for OpenFrame OSS Frontend

## Purpose And Scope

The Chat Context Memory Bar answers a narrow UI question: which entities are currently remembered as ambient context for the conversation?

It is distinct from the active context-selection UI:

- **Ambient memory:** Items passed to `ChatContextMemoryBar` by the host. They represent remembered or recently viewed entities and are shown in a compact summary row.
- **Assigned context:** Items selected for the message being composed. The related context picker and chip strip handle that active selection.

This separation lets the composer communicate both persistent conversational context and per-message context without conflating their lifecycles.

## Architecture Overview

The component is a presentational boundary between host state and composer UI. It does not fetch memory, persist memory, infer entity types, or remove items itself. Instead, it renders the host-provided state and calls the host callback when a user requests removal.

```mermaid
flowchart LR
    HostState["Host context memory state"] --> Props["ChatContextMemoryBar props"]
    Props --> Bar["ChatContextMemoryBar"]
    Bar --> Summary["Summary row"]
    Bar --> Menu["Remembered context menu"]
    Bar --> Icons["Host icon resolver"]
    Menu --> Remove["Host removal callback"]
    Remove --> HostState
```

### Component Responsibilities

| Responsibility | Owner | Behavior |
|---|---|---|
| Store remembered entities | Host application | Supplies `items` and updates them after changes |
| Render the strip | `ChatContextMemoryBar` | Displays a summary, loading form, or nothing |
| Resolve entity glyphs | Host through `resolveIcon` | Provides the same visual language used by the context picker |
| Remove an entity | Host through `onRemove` | Receives the selected `ChatContextItem` |
| Track menu visibility | `ChatContextMemoryBar` | Keeps local `open` state |
| Close on outside interaction | `ChatContextMemoryBar` | Uses capture-phase mouse and touch listeners while open |
| Apply disabled behavior | `ChatContextMemoryBar` | Disables individual remove controls when requested |

## Component Contract

### `ChatContextMemoryBarProps`

| Prop | Type | Default | Description |
|---|---|---:|---|
| `items` | `ChatContextItem[]` | Required | Remembered entities, expected in most-recent-first order. An empty array normally removes the bar from the layout. |
| `onRemove` | `(item: ChatContextItem) => void` | Optional | Called when a menu row's remove control is activated. If omitted, the menu is read-only. |
| `resolveIcon` | `(item: ChatContextItem) => ReactNode` | Optional | Resolves the lead glyph for an item. The composer can pass the entity-type icon map used by related context UI. |
| `disabled` | `boolean` | `false` | Disables remove controls, useful while a message is streaming or another host operation is in progress. |
| `leading` | `ReactNode` | Optional | Host-owned content placed at the start of the strip, such as a continue-chat control. It can keep the strip visible without remembered items. |
| `pending` | `boolean` | `false` | Requests the fixed-height loading form when a record is being read and no remembered items are available yet. |
| `className` | `string` | Optional | Additional classes applied to the strip container. |

### `ChatContextItem`

The remembered item type is defined by the frontend core context-item types. The bar uses the following fields:

| Field | Type | Use In This Component |
|---|---|---|
| `type` | `string` | Combined with `id` to create the React list key. |
| `id` | `string` | Combined with `type` to identify the item within the rendered list. |
| `label` | `string` | Displayed in the summary menu and used in accessible labels. |
| `description` | `string` | Part of the shared context-item type, but not rendered by this bar. |

The internal item key is formed as `type:id`. Therefore, the host should provide stable type and identifier values and should not supply duplicate pairs in `items`.

## Rendering States

The component has three top-level rendering outcomes.

### Empty State

When `items` is empty, `leading` is absent, and `pending` is false, the component returns no UI. This prevents an unused composer strip from consuming vertical space.

### Pending State

When `items` is empty, `leading` is absent, and `pending` is true, the component renders a loading strip. The loading form includes:

- The same bordered, padded strip box used by the loaded state.
- A text-line skeleton in place of the item count.
- An invisible ellipsis button that preserves the trigger's footprint.
- `aria-hidden` because the skeleton is structural feedback rather than a remembered-context control.

This preserves the bar's height while a record is being read, reducing layout movement when the remembered item arrives.

### Loaded Or Host-Control State

When remembered items exist, the component renders the summary and ellipsis trigger. When only `leading` exists, it renders the leading host content without a memory summary or trigger. When both are present, the leading content appears first, followed by the summary and trigger.

```mermaid
flowchart TD
    Start["Receive props"] --> HasItems{{"Items available?"}}
    HasItems -->|"Yes"| Loaded["Render summary and optional menu trigger"]
    HasItems -->|"No"| HasLeading{{"Leading content available?"}}
    HasLeading -->|"Yes"| LeadingOnly["Render leading content"]
    HasLeading -->|"No"| IsPending{{"Pending?"}}
    IsPending -->|"Yes"| Loading["Render fixed-height loading strip"]
    IsPending -->|"No"| Empty["Render nothing"]
```

## Layout And Visual Behavior

The strip uses a shared layout class named `MEMORY_STRIP_CLASS`. Its visual responsibilities are:

- Horizontal flex alignment for the leading content, summary, and trigger.
- Small design-token spacing and padding.
- A bottom border separating the strip from the composer content.
- The base OpenFrame background rather than the Mingo surface background.
- Relative positioning so the menu can be anchored above the strip.

The summary uses container-aware text variants:

- In a sufficiently wide container: `N recently viewed item(s) in context`.
- In a narrow container: `N item(s) in context`.

The singular form is used for one item; the plural form is used for all other counts. The summary is truncated rather than allowed to expand the composer horizontally.

The remembered-context menu is positioned above the strip and aligned to its right edge. It has a constrained height, a viewport-relative height cap, a maximum width for small screens, scrolling with overscroll containment, a card background, a border, rounded corners, and a shadow. Its dimensions are intentionally aligned with the context picker's popover family.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Bar as Chat Context Memory Bar
    participant Host as Host State

    User->>Bar: Activate remembered-context trigger
    Bar->>Bar: Toggle menu visibility
    User->>Bar: Select a remove control
    Bar->>Host: Call onRemove with the selected item
    Host->>Bar: Re-render with updated items
    Bar->>Bar: Close menu if the last item was removed
```

### Opening And Closing The Menu

- The ellipsis trigger toggles the local `open` state.
- The trigger exposes `aria-expanded` so assistive technology can observe menu visibility.
- Pressing `Escape` while the menu is open closes it and prevents the default event.
- A `mousedown` or `touchstart` outside the root closes the menu.
- Outside listeners are registered only while the menu is open.
- The listeners run in the capture phase. This is important because the composer can live inside a resizable drawer or a `contentEditable` area where an ancestor may stop event propagation during bubbling.
- The root contains both the trigger and menu, so interaction inside the component does not count as an outside press.

### Removing Items

Each remembered row is a non-interactive list item containing an optional icon, the item label, and an optional remove button. The row itself is not a button; only the remove control performs an action. This avoids nesting the remove button inside another button.

If `onRemove` is omitted, the menu remains a read-only list. If `disabled` is true, the remove controls remain visible but cannot be activated.

When a removal causes the final item to disappear, the component closes the menu during render before the trigger can be unmounted. This avoids leaving a stale popover visible for an extra committed frame.

## Data And Event Flow

```mermaid
flowchart TD
    Navigation["User navigates to an entity"] --> HostMemory["Host updates remembered items"]
    HostMemory --> Render["Render Chat Context Memory Bar"]
    Render --> Summary["Show item count"]
    Render --> Trigger["Show ellipsis trigger"]
    Trigger --> Menu["Show remembered entities"]
    Menu --> RemoveButton["User activates remove control"]
    RemoveButton --> Callback["Invoke onRemove(item)"]
    Callback --> HostMemory
    HostMemory --> Composer["Composer uses updated memory for future messages"]
```

The bar itself does not send messages or alter the outgoing chat payload. Its role ends after it reports a removal request to the host. The host remains responsible for making the updated memory available to the rest of the chat system.

## Accessibility And Semantics

The implementation provides the following semantics:

- The strip has a stable `data-testid` value of `chat-context-memory-strip` in both loaded and pending forms.
- The menu uses `role="list"` and `aria-label="Remembered context"`.
- Each entity row uses `role="listitem"`.
- The menu trigger has the accessible name `Show remembered context`, a matching title, and an `aria-expanded` state.
- Each remove control names the entity it removes, using the pattern `Remove {label} from context`.
- The pending skeleton is hidden from assistive technology with `aria-hidden`.
- Escape handling is attached to the strip root so keyboard dismissal works while focus remains within the component.

The host should provide meaningful, non-empty item labels because those labels are the primary visible text and are included in accessible removal names.

## Integration Guidance

A host integrating the component should:

1. Maintain the remembered item collection outside the bar.
2. Pass items in the desired display order, normally most-recent-first.
3. Implement `onRemove` by updating the host memory state and any message-context state derived from it.
4. Pass the same entity icon resolver used by the context picker when visual consistency is required.
5. Set `disabled` while removal would conflict with a streaming or otherwise locked composer state.
6. Set `pending` only while the host is waiting for the record that will populate memory, and stop setting it once items arrive.
7. Use `leading` for host controls that belong in the same strip but are not remembered entities.

A minimal conceptual integration is:

```tsx
<ChatContextMemoryBar
  items={rememberedItems}
  onRemove={removeRememberedItem}
  resolveIcon={resolveContextIcon}
  disabled={isStreaming}
  pending={isRecordLoading}
/>
```

The exact state-management and icon-resolution implementations belong to the host application and are not part of this component's contract.

## Relationship To Nearby Chat Components

The module tree places the Chat Context Memory Bar alongside the chat composer and context picker components. Their concerns are complementary:

- **Chat Composer:** Provides the editing surface and message submission boundary. The memory bar is intended to sit above that input.
- **Chat Context Picker:** Handles active context selection and the assigned context chip strip. The memory bar uses related row and icon styling but represents a different source of context.
- **Context Items List:** Supplies the shared row presentation class used by remembered rows.
- **Context Row Content:** Supplies shared icon and label styling conventions.
- **Chat Context Item Types:** Defines the item shape consumed by the bar.
- **Chat Stream And Chat Engine:** Manage conversation transport and streaming elsewhere in the chat system; the memory bar only exposes host state and removal intent to those higher-level systems.

These relationships describe component boundaries from the provided module tree and source. They do not imply that the bar directly imports or controls the chat transport.

## Testing Considerations

Tests for this component should cover the externally observable contract:

- Empty `items` with no `leading` and no `pending` renders no strip.
- Empty `items` with `pending` renders the loading strip and preserves trigger space.
- Empty `items` with `leading` renders the leading control without a memory trigger.
- One item uses the singular summary; multiple items use the plural summary.
- Narrow containers use the compact summary wording.
- The trigger toggles `aria-expanded` and menu visibility.
- Escape closes an open menu.
- A mouse or touch interaction outside the root closes the menu.
- Interactions inside the root do not close the menu through the outside handler.
- `resolveIcon` is called for each rendered item when provided.
- Omitting `onRemove` produces a read-only list.
- Activating a remove control calls `onRemove` with the original item.
- `disabled` prevents removal controls from activating.
- Removing the final item closes the menu before the bar disappears.
- Duplicate `type:id` values are avoided by the host because that pair is the component's list key.

## Operational Notes And Limitations

- The component is client-only and uses React state, effects, refs, and event listeners.
- Memory persistence and synchronization are intentionally outside the component.
- The optional `description` field on `ChatContextItem` is not displayed by this bar.
- The bar does not itself indicate whether a remembered item is stale, unavailable, or unauthorized; the host controls the supplied collection and labels.
- The menu is limited to the current `items` prop. There is no internal pagination or search behavior.
- The component renders no permanent footprint when it has no content to show.

## Summary

Chat Context Memory Bar is a small but important composer boundary: it makes ambient conversational context visible without turning that context into an active per-message selection. Its local responsibilities are rendering, menu visibility, dismissal, responsive summary text, and accessible removal controls. Its host-facing contract keeps memory ownership, persistence, icon semantics, and chat payload behavior in the application that embeds it.
