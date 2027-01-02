# Chat Dialog Menu Items

The Chat Dialog Menu Items module centralizes the action list for a conversation's overflow menu. It provides a typed handler contract and a single menu-item factory so desktop headers, mobile headers, split headers, and conversation-history rows can present the same actions in the same order.

The module is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core`, which this application consumes at version `0.0.1124` from the configured package preview artifact. The implementation source is [`chat-dialog-menu-items.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-dialog-menu-items.tsx).

## Purpose And Scope

Chat Dialog Menu Items is a small composition boundary between chat surfaces and the shared actions-menu UI:

- It defines optional callbacks for chat-level actions.
- It converts configured callbacks into `ActionsMenuItem` objects.
- It preserves a canonical action order across all chat surfaces.
- It accepts host-specific items without taking ownership of their behavior.
- It always places the archive action after host-provided items when archiving is enabled.
- It omits actions whose handlers are not supplied.

The module does not render the menu container, open or close a popover, persist chat state, perform navigation, or call a backend directly. Those responsibilities remain with the caller and the surrounding chat, dialog-management, and actions-menu components.

## Module Architecture

The module has two public symbols: `ChatDialogMenuActions`, the input contract, and `chatDialogMenuItems`, the factory function. The implementation also exports `chatMenuIconClassName`, a shared presentation class for the action icons.

```mermaid
flowchart LR
    HostSurface["Chat Header Or History Row"] --> Factory["chatDialogMenuItems Factory"]
    Factory --> Contract["ChatDialogMenuActions"]
    Factory --> SharedItems["ActionsMenuItem Array"]
    SharedItems --> ActionsMenu["Shared Actions Menu UI"]
    Factory --> Icons["Generated Chat Menu Icons"]
    HostSurface --> Handlers["Host-Owned Action Handlers"]
    Handlers --> Factory
```

### Consumed And Produced Types

| Symbol | Kind | Role |
| --- | --- | --- |
| `ChatDialogMenuActions` | Interface | Collects optional action callbacks and host-provided menu items. |
| `chatDialogMenuItems` | Function | Builds and filters the ordered menu-item array. |
| `chatMenuIconClassName` | Constant | Applies the shared full-size, secondary-text icon styling. |
| `ActionsMenuItem` | Imported type | Describes each item consumed by the shared actions-menu UI. |

`ActionsMenuItem` is imported as a type from the library's shared actions-menu module. The factory relies on the type's `id`, `label`, `icon`, and `onClick` fields when creating built-in actions.

## Input Contract

`ChatDialogMenuActions` accepts four optional callbacks and one optional list of host-owned items.

| Property | Type | Default | Effect |
| --- | --- | --- | --- |
| `onCopyLink` | `() => void` | Unset | Adds `Copy Chat Link`. |
| `onRename` | `() => void` | Unset | Adds `Rename Chat`. |
| `onCompact` | `() => void` | Unset | Adds `Compact Chat Memory`. |
| `onArchive` | `() => void` | Unset | Adds `Archive Chat` as the final item. |
| `hostItems` | `readonly ActionsMenuItem[]` | `[]` | Inserts host-specific items immediately before `Archive Chat`. |

All callbacks are optional. A caller can therefore build a menu appropriate to its capabilities without passing disabled placeholders or adding filtering logic of its own.

## Built-In Menu Items

When their corresponding handlers are present, built-in actions are emitted in this order:

1. `Rename Chat`, with the stable identifier `rename` and `PenEditIcon`.
2. `Copy Chat Link`, with the stable identifier `copy-link` and `Link01HorizontalIcon`.
3. `Compact Chat Memory`, with the stable identifier `compact` and `PackageCheckIcon`.
4. Host-provided items, in the order supplied by the caller.
5. `Archive Chat`, with the stable identifier `archive` and `BoxArchiveIcon`.

The order is intentional. In particular, host items are not appended after archive, so `Archive Chat` remains the terminal destructive or lifecycle action whenever it is available.

```mermaid
flowchart TD
    Start["Receive Menu Configuration"] --> Rename{{"Rename Handler Set?"}}
    Rename -->|"Yes"| AddRename["Add Rename Chat"]
    Rename -->|"No"| Copy{{"Copy Link Handler Set?"}}
    AddRename --> Copy
    Copy -->|"Yes"| AddCopy["Add Copy Chat Link"]
    Copy -->|"No"| Compact{{"Compact Handler Set?"}}
    AddCopy --> Compact
    Compact -->|"Yes"| AddCompact["Add Compact Chat Memory"]
    Compact -->|"No"| Hosts["Insert Host Items"]
    AddCompact --> Hosts
    Hosts --> Archive{{"Archive Handler Set?"}}
    Archive -->|"Yes"| AddArchive["Add Archive Chat"]
    Archive -->|"No"| Filter["Filter Missing Items"]
    AddArchive --> Filter
    Filter --> Result["Return Ordered ActionsMenuItem Array"]
```

## Construction Algorithm

The factory uses a compact, predictable construction algorithm:

1. Destructure the input object and default `hostItems` to an empty array.
2. Build a temporary array containing either a complete built-in item or `undefined` for each missing callback.
3. Spread `hostItems` between the compact action and archive action.
4. Add the archive item only when `onArchive` is defined.
5. Filter out missing entries using a type predicate.
6. Return the resulting `ActionsMenuItem[]`.

The implementation does not mutate `hostItems`. It creates a new array, so callers can safely reuse their input list and retain control over host-item identity and ordering.

### Filtering Behavior

The final filter checks each candidate for truthiness and narrows the temporary union from `(ActionsMenuItem | undefined)[]` to `ActionsMenuItem[]`. Since absent callbacks produce `undefined` rather than partially populated menu objects, every returned item is actionable and structurally complete.

## Action And Data Flow

The factory is synchronous and has no asynchronous work. A host surface owns the actual callback implementations, while the module owns the translation from capabilities to menu descriptors.

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Factory as "Menu Item Factory"
    participant Menu as "Actions Menu"
    participant Callback as "Host Callback"

    Surface->>Factory: "Pass configured handlers and host items"
    Factory->>Factory: "Create ordered candidates"
    Factory->>Factory: "Remove undefined candidates"
    Factory-->>Surface: "Return ActionsMenuItem array"
    Surface->>Menu: "Render returned items"
    Menu->>Callback: "Invoke selected item onClick"
    Callback-->>Surface: "Apply rename, copy, compact, or archive behavior"
```

The module therefore has two distinct phases:

- **Configuration phase:** `chatDialogMenuItems` maps supplied capabilities to menu descriptors.
- **Interaction phase:** the consuming menu invokes the selected descriptor's `onClick` callback. That callback is supplied by the host and is outside this module's implementation.

## Host Item Extension Point

`hostItems` allows an application or embedding surface to add actions that are specific to its own chat integration. These items are inserted after the shared `Compact Chat Memory` item and before the shared `Archive Chat` item.

This placement provides a stable contract:

- Shared actions remain consistent across hosts.
- Host-specific actions can be inserted without forking the shared factory.
- Archive remains last when enabled.
- Host items can use any valid `ActionsMenuItem` shape, including their own identifiers, labels, icons, and handlers.

Because `hostItems` is typed as `readonly`, the factory communicates that it consumes the list rather than modifying it. The spread operation copies its entries into the newly constructed result.

## Icon And Presentation Policy

Each built-in item uses a generated icon from `../icons-v2-generated`:

| Action | Icon |
| --- | --- |
| Rename Chat | `PenEditIcon` |
| Copy Chat Link | `Link01HorizontalIcon` |
| Compact Chat Memory | `PackageCheckIcon` |
| Archive Chat | `BoxArchiveIcon` |

All built-in icons receive `chatMenuIconClassName`, whose value is `h-full w-full text-ods-text-secondary`. This keeps icon sizing and secondary text color consistent while leaving menu layout and interaction styling to the shared actions-menu component.

The module does not customize icon behavior for individual actions. A host-provided item is responsible for supplying its own icon and presentation details.

## Integration Responsibilities

### Responsibilities Of A Chat Surface

A header or history row that consumes this factory must:

- Decide which actions are supported in the current state.
- Provide callback implementations for supported actions.
- Provide any host-specific `ActionsMenuItem` entries.
- Pass the returned array to the shared actions-menu component.
- Manage menu visibility, focus, keyboard behavior, and dismissal.
- Handle errors or asynchronous state changes caused by callbacks.

### Responsibilities Of This Module

Chat Dialog Menu Items is responsible for:

- Defining the shared callback vocabulary.
- Defining stable built-in item identifiers and labels.
- Constructing the canonical item order.
- Attaching the correct icon to each built-in action.
- Omitting unsupported actions.
- Preserving host-item ordering and placing host items before archive.

### Responsibilities Of The Actions Menu

The consuming actions-menu UI is responsible for interpreting `ActionsMenuItem` descriptors, rendering the menu, exposing accessible interaction behavior, and invoking `onClick` when the user selects an action.

## Representative Usage

The following example illustrates the intended integration pattern. The callback bodies belong to the host surface and are intentionally abbreviated.

```typescript
const items = chatDialogMenuItems({
  onRename: () => openRenameDialog(dialogId),
  onCopyLink: () => copyDialogLink(dialogId),
  onCompact: canCompact
    ? () => compactDialogMemory(dialogId)
    : undefined,
  onArchive: () => archiveDialog(dialogId),
  hostItems: additionalChatItems,
});
```

A host that only supports renaming and archiving receives exactly those two built-in items, in their canonical positions:

```typescript
const items = chatDialogMenuItems({
  onRename: () => openRenameDialog(dialogId),
  onArchive: () => archiveDialog(dialogId),
});
```

The factory does not require callers to pass `null`, disabled objects, or placeholder callbacks for unavailable actions.

## Invariants And Edge Cases

- **No handlers:** If all callbacks are absent and `hostItems` is empty, the result is an empty array.
- **Host items only:** Host items are returned in their supplied order when no built-in handlers are present.
- **Archive without other actions:** `Archive Chat` is returned as the sole built-in item and remains last.
- **Missing archive handler:** Host items become the end of the list because no archive item is added.
- **Empty host list:** The default empty list makes `hostItems` optional without changing the ordering algorithm.
- **Callback identity:** The exact callback reference supplied by the host becomes the item's `onClick` handler.
- **Stable identifiers:** Built-in identifiers are fixed and should not be changed casually because consumers may use them for testing, analytics, or menu state.
- **Synchronous construction:** Building the list does not await or trigger a callback; effects occur only when a consuming menu invokes an item.

## Maintenance Guidance

When adding a new shared action:

1. Extend `ChatDialogMenuActions` with an optional callback.
2. Decide its canonical position relative to rename, copy, compact, host items, and archive.
3. Add a stable identifier, user-facing label, and generated icon.
4. Preserve the `undefined` candidate plus final type-guard filtering pattern.
5. Confirm that every chat surface consuming the factory can support the new action safely.
6. Keep archive last unless the product contract explicitly changes.

When changing labels, identifiers, or icon assignments, treat the change as a cross-surface behavior change. The factory exists specifically to prevent the desktop header, mobile header, split header, and history rows from drifting apart.

## Dependency Context

At runtime, this application uses the factory from the OpenFrame OSS Library artifact rather than defining a separate local implementation. The immediate implementation dependencies are narrow:

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Module["Chat Dialog Menu Items"]
    Module --> ActionType["ActionsMenuItem Type"]
    Module --> GeneratedIcons["Generated Icon Components"]
    Module --> Callbacks["Host Chat Callbacks"]
    Module --> MenuData["Ordered Menu Item Array"]
    MenuData --> ChatSurfaces["Chat Headers And History Rows"]
```

The broader chat engine, dialog history, and modal layers may provide the callback implementations, but they are not called by this factory. Keeping that boundary explicit makes the module reusable across chat surfaces and prevents UI composition from being coupled to dialog transport or persistence details.

## Summary

Chat Dialog Menu Items is the canonical menu-definition layer for per-conversation actions. Its small API turns optional host capabilities into a filtered, typed, consistently ordered list of menu descriptors. Built-in actions use shared labels, identifiers, and icons, while `hostItems` provides a controlled extension point before archive. The module deliberately leaves rendering, state management, navigation, and side effects to its callers and the shared actions-menu infrastructure.
