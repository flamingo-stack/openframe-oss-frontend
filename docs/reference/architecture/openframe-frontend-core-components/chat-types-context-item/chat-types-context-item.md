# Chat Types Context Item

The Chat Types Context Item module defines the type contracts for the chat composer's entity-context picker. It separates the reusable picker experience from application-specific data fetching: the frontend library owns the picker shell, selection state presentation, and selected-item chips, while the host application supplies entity types, searchable records, icons, and data-loading behavior.

The module is transport-neutral and can support multiple chat modes, including Guide and Mingo. The picker remains inactive until a host provides a `ChatContextPickerConfig` to the embeddable chat integration.

## Purpose and Scope

The Chat Types Context Item module provides the shared contracts needed to:

- Describe selectable entity categories such as devices, scripts, or tickets.
- Represent concrete records selected for inclusion in a chat request.
- Pass search, selection, pagination, and toggle state from the picker to host-rendered item lists.
- Configure the picker shell and its optional file-upload action.
- Preserve backend-specific entity discriminators and record-link markers without coupling the library to application data sources.

The module contains types only. It does not fetch records, render entity-specific rows, decide which entity types are available, or define a transport protocol for sending messages.

## Module Location and Ownership

The definitions are implemented by the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

Source file: [`context-item.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/context-item.types.ts)

The ownership boundary is intentional:

- **Library:** picker menu, entity-type navigation, search input, suspense and error presentation, selection chips, and selection-state plumbing.
- **Host application:** record fetching, pagination strategy, entity-specific rendering, icons, backend vocabulary, and optional file-upload behavior.

## Architecture Overview

```mermaid
flowchart LR
    HostConfig["Host ChatContextPickerConfig"] --> PickerShell["Library Picker Shell"]
    HostTypes["ChatContextEntityType[]"] --> PickerShell
    PickerShell --> Search["Search and Active Type"]
    Search --> RenderItems["Host renderItems"]
    RenderItems --> HostData["Host Data Hooks"]
    HostData --> ItemList["Context Items List"]
    ItemList --> Selection["Selected Item State"]
    Selection --> Chips["Selected Item Chips"]
    Selection --> Send["sendMessage with contextItems"]
    Send --> Payload["Chat Message Payload"]
```

The library invokes `renderItems` for the currently active entity type. The host uses the supplied arguments to fetch and render records, then calls `onToggle` when a user selects or deselects a record. The resulting `ChatContextItem` values are forwarded with the outgoing message.

## Core Types

### ChatContextEntityType

`ChatContextEntityType` describes one category in the picker's first-level menu.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `string` | Yes | Backend discriminator echoed onto every selected item of this category, such as `DEVICE` or `SCRIPT`. |
| `label` | `string` | Yes | Human-readable title shown in the entity-type row, such as `Device`. |
| `icon` | `ReactNode` | No | Host-supplied leading icon. The library does not prescribe application-specific entity iconography. |
| `marker` | `string` | No | Backend record-link type used for a committed `record://` link. If omitted, the composer derives it by lowercasing `type`. |

The `type` value is the stable discriminator used by the picker and by the message payload. The optional `marker` exists because a backend record-link vocabulary may differ from the display or payload discriminator.

### ChatContextItem

`ChatContextItem` represents one concrete record that can be searched, selected, displayed as a chip, and included in a sent message.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `string` | Yes | Entity discriminator matching a `ChatContextEntityType.type` value. |
| `id` | `string` | Yes | Stable backend identifier sent in the chat payload. |
| `label` | `string` | Yes | Primary display text for the list row and selected-item chip. |
| `description` | `string` | No | Secondary row text such as an email address, path, or status. |

A record's identity is treated as the combination of its type and ID. The picker exposes that identity to renderers as a key in the form `${type}:${id}`.

### PickedRecord

`PickedRecord` extends the shared `ChatPlaybookOption` contract and optionally associates a playbook choice with a `ChatContextItem`. It is used when a selected record is also the host item supplied to a playbook command or form.

The optional `item` property allows the same playbook option to carry a concrete context record without requiring every playbook option to be an entity-context item.

### ContextItemsRenderArgs

`ContextItemsRenderArgs` is the argument object passed to `ChatContextPickerConfig.renderItems` for the active entity category.

| Property | Type | Description |
| --- | --- | --- |
| `type` | `string` | Active entity discriminator, for example `DEVICE`. |
| `query` | `string` | Debounced search text. An empty string means an unfiltered list. |
| `selectedKeys` | `Set<string>` | Currently selected keys in `${type}:${id}` form. Renderers use this to show checked state. |
| `onToggle` | `(item: ChatContextItem) => void` | Callback that adds or removes an item from the selection. |
| `atLimit` | `boolean` | Indicates that the selection cap has been reached. Non-selected rows should be disabled when true. |
| `pageSize` | `number` | Optional number of records read at once. It is absent for the picker's own page and may be supplied for a form field that reads more records. |

The host renderer should treat these arguments as the complete interaction contract. It should not recreate picker navigation or selection-limit logic outside the callback and state values supplied by the library.

### ChatContextPickerConfig

`ChatContextPickerConfig` enables and configures the context picker.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `entityTypes` | `ChatContextEntityType[]` | Yes | Entity categories shown in display order. |
| `renderItems` | `(args: ContextItemsRenderArgs) => ReactNode` | Yes | Host renderer for the active category's records. It may suspend while data loads. |
| `maxItems` | `number` | No | Maximum number of selectable records. The default is 10. |
| `onUploadFile` | `() => void` | No | Callback for an optional `Upload File` action in the plus menu. |

Supplying the configuration turns on the composer trigger, the `@`-mention flow, the picker dropdown, and selected-item chips. Omitting it leaves the picker inert.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Composer
    participant Picker
    participant Host
    participant Chat
    User->>Composer: Open plus menu or @ mention flow
    Composer->>Picker: Open context picker
    Picker->>Host: renderItems with type and query
    Host-->>Picker: Render records for active type
    User->>Picker: Toggle a record
    Picker->>Host: onToggle with ChatContextItem
    Host-->>Picker: Updated selectedKeys and limit state
    Picker-->>Composer: Render selected item chips
    User->>Composer: Send message
    Composer->>Chat: sendMessage with contextItems
```

The host's data source is deliberately outside this flow. It may use REST, GraphQL, TanStack Query, Relay, or another application hook strategy. The type contract only requires that the host convert results into `ChatContextItem` values and render them as nodes.

## Selection and Identity Rules

### Type Matching

Every `ChatContextItem.type` should match one of the configured `ChatContextEntityType.type` values. This keeps the selected item associated with the correct entity category and ensures that the picker can compute a stable selection key.

### Stable Keys

Selection keys use the conceptual format `${type}:${id}`. Because IDs can repeat across entity categories, both components are required for identity. Renderers should use the provided `selectedKeys` set rather than maintaining a second source of truth for checked state.

### Selection Limits

`maxItems` controls the total selection cap. The library exposes the derived `atLimit` flag to the active item renderer. When the cap is reached, the host should leave already selected rows interactive so users can remove them, while disabling non-selected rows.

### Display Text

Use `label` for the primary row and chip text. Use `description` for useful secondary context, such as a device path or ticket status. The library does not infer either value from backend records.

### Record-Link Markers

The optional `marker` is separate from `type`. For example, a host may expose a `DEVICE` discriminator while using `device` as the record-link marker. If no marker is supplied, the composer falls back to the lowercased discriminator.

## Data-Ownership Boundary

```mermaid
flowchart TD
    Config["ChatContextPickerConfig"] --> Types["Entity Type Menu"]
    Config --> Shell["Picker Navigation and Search Shell"]
    Config --> Render["renderItems Callback"]
    Render --> Fetch["Host Fetches Records"]
    Fetch --> Normalize["Host Maps Records to ChatContextItem"]
    Normalize --> Rows["Host Renders Item Rows"]
    Rows --> Toggle["onToggle"]
    Toggle --> State["Library Selection State"]
    State --> Message["Outgoing Message contextItems"]
```

This division keeps the reusable library independent of application-specific entity APIs. Adding a new entity category generally requires only a new `ChatContextEntityType` entry and a host renderer that maps its records into the shared item shape.

## Integration Guidance

1. Build the entity-type list in the order users should see it.
2. Use backend discriminator values in `type`, not display labels.
3. Provide `marker` when the backend record-link vocabulary does not equal the lowercased discriminator.
4. Implement `renderItems` as a type-aware renderer that uses `query`, `selectedKeys`, `onToggle`, and `atLimit`.
5. Convert fetched records into stable `ChatContextItem` objects before rendering them.
6. Keep record fetching and pagination in the host layer.
7. Configure `maxItems` when the default limit of 10 is not appropriate.
8. Provide `onUploadFile` only when the host can complete the upload flow.

A conceptual configuration has this shape:

```typescript
const contextPicker = {
  entityTypes: [
    { type: 'DEVICE', label: 'Device', marker: 'device' },
    { type: 'SCRIPT', label: 'Script', marker: 'script' },
  ],
  maxItems: 10,
  renderItems: ({ type, query, selectedKeys, onToggle, atLimit }) => {
    // Fetch records for type and query in the host application.
    // Render each result as a ChatContextItem and call onToggle on selection.
    return null;
  },
  onUploadFile: () => {
    // Open the host application's upload flow.
  },
};
```

The example is illustrative rather than a complete component implementation. The host must return actual rendered rows or another React node from `renderItems`.

## Loading and Error Behavior

The picker invokes the host renderer inside library-managed suspense and error-boundary chrome. Consequently:

- A host renderer may suspend during its initial data load.
- The library supplies the loading skeleton for the picker area.
- Host data hooks should surface errors in a way compatible with the surrounding error boundary.
- The host does not need to duplicate picker-level loading, back-navigation, or error UI.

This behavior allows each entity type to use its own data source while presenting a consistent picker experience.

## Relationship to the Chat Composer

The context picker is an input enhancement for the composer rather than a separate transport. Once selected, the items are forwarded through the existing send operation as `contextItems`. The same selected values can also be displayed on the sent user bubble, allowing the conversation to retain visible context about the records supplied to the assistant.

The module does not define the complete chat request or message schema. It supplies the item values consumed by those broader chat contracts.

## Design Constraints

- **No transport coupling:** The types do not assume REST, GraphQL, NATS, SSE, or WebSocket delivery.
- **No entity-specific dependencies:** Icons and record-fetching logic remain host-owned.
- **Composable rendering:** `renderItems` returns `ReactNode`, so hosts can use the shared list component or a compatible custom renderer.
- **Stable backend identity:** Type and ID are preserved for payloads and selection keys.
- **Progressive enablement:** The picker is disabled by omission of its configuration.
- **Shared selection semantics:** The library owns selection plumbing while the host owns row content and data retrieval.

## Testing Considerations

Tests for integrations using this module should cover:

- Entity types appear in the configured order.
- The active type and debounced query reach `renderItems`.
- Selected rows are identified by the `${type}:${id}` key.
- Toggling a row adds and removes the corresponding `ChatContextItem`.
- Non-selected rows become disabled at `maxItems`, while selected rows remain removable.
- Optional icons and descriptions render without changing selection behavior.
- A custom `marker` is used for record links, with lowercased `type` as the fallback.
- Omitting `contextPicker` does not expose an active picker.
- The optional upload action is present only when `onUploadFile` is supplied.
- Selected context items are included in the outgoing message and displayed on the user bubble.

## Summary

Chat Types Context Item is the shared contract layer for entity-aware chat context selection. It defines the entity categories, concrete selected records, host rendering arguments, playbook record association, and picker configuration needed to connect a reusable composer UI to application-owned data. Its principal architectural decision is to keep picker behavior in the library while leaving data access and entity presentation with the host application.
