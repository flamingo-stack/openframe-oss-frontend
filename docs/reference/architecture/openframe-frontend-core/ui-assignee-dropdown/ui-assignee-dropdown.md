# Ui Assignee Dropdown

The Ui Assignee Dropdown module provides a reusable ticket-assignment control for OpenFrame interfaces. It is published by the OpenFrame frontend core library and consumed at runtime by applications such as `apps/web`. The module presents the same assignment model in two interaction styles: a default inline editor and a compact avatar-oriented control for dense surfaces such as ticket boards.

The module does not fetch users or persist assignments itself. The host supplies the current assignee and the available options, and receives assignment changes through `onAssign`. Optional server-side search support lets the host replace the option list as the user types.

## Source and Ownership

The implementation is `assignee-dropdown.tsx` in the `@flamingo-stack/openframe-frontend-core` artifact:

[View the Ui Assignee Dropdown source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/assignee-dropdown.tsx)

The OpenFrame OSS Frontend application consumes this library artifact at version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The module itself is therefore library-owned; application code supplies data, mutation handling, loading state, and any search debounce.

## Responsibilities

Ui Assignee Dropdown is responsible for:

- Choosing between the default and compact presentations.
- Rendering the current user's avatar, name, or deleted-user placeholder.
- Starting and ending the default presentation's edit mode.
- Ordering the current assignee first in the compact option list when that user is present.
- Translating a compact re-selection of the current assignee into an unassign operation.
- Forwarding raw search text to the host when server search is enabled.
- Keeping the existing option rows visible while a search request is loading, because loading is passed to the underlying picker controls.
- Preventing navigation and event bubbling when a compact trigger is intercepted.

It is not responsible for:

- Loading the user directory.
- Debouncing `onSearchChange`.
- Calling an assignment API.
- Deciding whether a user may be assigned.
- Managing ticket state after `onAssign` returns.

## Architecture Overview

The public `AssigneeDropdown` function is a presentation dispatcher. The default branch delegates to `DefaultAssigneeDropdown`, while the compact branch delegates to `CompactAssigneeDropdown`. Each branch uses shared option and assignee data but composes a different picker primitive.

```mermaid
flowchart TD
    Host["Ticket or board host"] --> AssigneeDropdown["AssigneeDropdown"]
    AssigneeDropdown --> VariantCheck{"variant is compact?"}
    VariantCheck -->|"yes"| Compact["CompactAssigneeDropdown"]
    VariantCheck -->|"no"| Default["DefaultAssigneeDropdown"]
    Compact --> SearchableSelect["SearchableSelect"]
    Default --> Autocomplete["Autocomplete"]
    Compact --> Avatar["SquareAvatar or DeletedUserAvatar"]
    Default --> Avatar
    SearchableSelect --> Assign["onAssign"]
    Autocomplete --> Assign
    SearchableSelect --> Search["onSearchChange"]
    Autocomplete --> Search
    Assign --> Host
    Search --> Host
```

### Library Dependencies

The module assembles several primitives from the same frontend core artifact:

| Dependency | Role in Ui Assignee Dropdown |
| --- | --- |
| `Autocomplete` | Editable default presentation with option rendering and selected-option fallback. |
| `SearchableSelect` | Compact dropdown with searchable, selectable rows. |
| `Button` | Default edit trigger, compact avatar trigger, and unassigned action. |
| `SquareAvatar` | Avatar rendering for active users and option rows. |
| `DeletedUserAvatar` | Red deleted-account representation with an accessible label. |
| `UserIcon`, `UserPlusIcon`, and `PenEditIcon` | Empty, assign, and edit affordances. |
| `cn` | Combines caller-provided classes with module layout classes. |

These dependencies are implementation details of the library component. Consumers should normally configure `AssigneeDropdownProps` rather than compose the primitives directly.

## Public Types

### `TicketAssigneeOption`

`TicketAssigneeOption` describes one selectable user:

```typescript
interface TicketAssigneeOption {
  value: string;
  label: string;
  imageUrl?: string;
}
```

- `value` is the identifier passed back to the host when selected.
- `label` is displayed in the picker and used as avatar fallback text.
- `imageUrl` is optional. When absent or unavailable, the avatar component can render a fallback based on the label.

### `AssigneeDropdownProps`

```typescript
interface AssigneeDropdownProps {
  currentAssignee?: {
    id: string;
    name: string;
    avatarSrc?: string;
    deleted?: boolean;
  };
  options: TicketAssigneeOption[];
  isLoading?: boolean;
  isPending?: boolean;
  onAssign: (userId: string | null) => void;
  variant?: 'default' | 'compact';
  className?: string;
  onTriggerClick?: () => void;
  onSearchChange?: (query: string) => void;
}
```

| Property | Behavior |
| --- | --- |
| `currentAssignee` | Controls the selected user display. Omit it for an unassigned ticket. |
| `currentAssignee.deleted` | Renders a deleted-user avatar and error-colored name instead of a normal avatar. |
| `options` | Supplies selectable users. The component does not retrieve or locally filter server-search results. |
| `isLoading` | Passes loading state to `Autocomplete` or `SearchableSelect`. Existing rows remain available while loading. |
| `isPending` | Part of the public contract, but the shown implementation does not consume it. Hosts should not assume it disables the control without an outer integration. |
| `onAssign` | Receives a user ID for assignment or `null` for unassignment. The host owns persistence and error handling. |
| `variant` | Selects the default inline editor or compact avatar control. Omission means `default`. |
| `className` | Adds caller styling to the relevant trigger or presentation container. |
| `onTriggerClick` | In compact mode, replaces dropdown opening with a host callback, such as a takeover confirmation. |
| `onSearchChange` | Enables host-managed server search. The caller is expected to debounce requests. |

## Default Presentation

The default presentation is optimized for a ticket detail field:

1. With an assignee, it shows an avatar, the assignee name, an edit icon, and the `Assigned` status label.
2. Without an assignee, it shows an `Assign User` link and the `Assigned` status label.
3. Clicking the edit affordance changes the local `isEditing` state to `true`.
4. Edit mode replaces the read-only content with `Autocomplete`.
5. Selecting a value calls `onAssign` and immediately exits edit mode.

The default branch uses `renderOption` to display each user with a small round avatar and a truncated name. If server search is enabled and a current assignee exists, that assignee is supplied through `selectedOptions`. This prevents the field from displaying only a raw identifier when the current user is absent from the server's current search page.

```mermaid
stateDiagram-v2
    [*] --> Unassigned
    Unassigned --> Editing: click Assign User
    Assigned --> Editing: click edit affordance
    Editing --> Assigned: select user
    Editing --> Unassigned: select empty or clear value
    Assigned --> Assigned: display current user
```

The implementation preserves deleted assignees in the display. A deleted account uses `DeletedUserAvatar` and an accessible label in the form `Deleted user: name-or-id`; the name is shown with the error text color so the state is visible without relying only on the avatar.

## Compact Presentation

The compact presentation is optimized for board cards and other space-constrained surfaces:

- An assigned ticket renders a round avatar in a card-style button.
- An unassigned ticket renders a transparent add-user button with the `Assign user` accessible label.
- The dropdown is aligned to the end and uses a fixed width class of `w-72`.
- Options are converted to `SearchableSelectOption` values with avatar icons.
- If the current assignee appears in `options`, it is moved to the first position without changing the order of the remaining options.
- Selecting the current assignee again calls `onAssign(null)`, providing the compact unassign behavior.

When `onTriggerClick` is provided, the compact branch returns the plain trigger rather than mounting `SearchableSelect`. Its click handler calls `preventDefault`, stops propagation, and invokes the host callback. This is important when the control sits inside a board card that is itself a link: the takeover or confirmation action should not also navigate to the card.

```mermaid
flowchart TD
    Trigger["Compact trigger clicked"] --> Intercept{"onTriggerClick supplied?"}
    Intercept -->|"yes"| Suppress["Prevent default and stop propagation"]
    Suppress --> Callback["Call host trigger callback"]
    Intercept -->|"no"| Open["Open SearchableSelect"]
    Open --> Pick["Select user"]
    Pick --> Same{"Selected ID equals current ID?"}
    Same -->|"yes"| Clear["onAssign(null)"]
    Same -->|"no"| Set["onAssign(selected ID)"]
```

## Search and Loading Flow

`onSearchChange` makes either picker compatible with server-backed user search. The module forwards the raw query received from the underlying picker on each keystroke. Debouncing, request cancellation, pagination, and result replacement remain host responsibilities.

The picker also reports an empty query when it resets, including when it closes or when a selection clears the search. Hosts can use that signal to restore their unfiltered first page. While `isLoading` is true, the underlying controls retain the previous rows rather than requiring the module to implement a second cache.

```mermaid
sequenceDiagram
    participant User
    participant Picker as Picker control
    participant Host as Host search handler
    participant Service as User directory service

    User->>Picker: Type query
    Picker->>Host: onSearchChange(raw query)
    Host->>Service: Debounced server request
    Service-->>Host: Matching assignee options
    Host-->>Picker: Render updated options
    User->>Picker: Pick user or close picker
    Picker->>Host: onSearchChange(empty query)
    Host->>Service: Restore unfiltered first page
```

A current assignee can remain visible even when the server result does not contain that user. In the default branch this is handled with `selectedOptions`; in the compact branch the selected trigger is rendered from `currentAssignee` and the option list is only reordered when a matching option exists.

## Data and Event Flow

The host owns the authoritative assignment state. A typical lifecycle is:

1. The host loads a ticket and maps its assignee to `currentAssignee`.
2. The host supplies the available directory rows as `options`.
3. The component renders the appropriate presentation.
4. A user selects, clears, or re-selects an assignee.
5. The component emits `onAssign` with a user ID or `null`.
6. The host persists the change and re-renders with the resulting `currentAssignee`.

```mermaid
flowchart LR
    Ticket["Ticket state"] --> Props["currentAssignee and options"]
    Props --> Control["Ui Assignee Dropdown"]
    Control --> Event["onAssign(user ID or null)"]
    Event --> Mutation["Host assignment mutation"]
    Mutation --> Updated["Updated ticket state"]
    Updated --> Props
    Query["User search query"] --> SearchEvent["onSearchChange"]
    SearchEvent --> Directory["Host user search"]
    Directory --> Props
```

## Accessibility and Interaction Details

The component includes explicit labels for compact controls:

- `Change assignee` when an active assignee avatar is shown.
- `Assign user` when no assignee is present.
- `Deleted user: ...` for deleted-account avatars.

Default names are truncated visually but retain a `title` attribute in the relevant text elements. Compact options use the option label as avatar alternative text and fallback content. Consumers should continue to provide meaningful names and should preserve stable IDs in `value` and `currentAssignee.id`.

The compact intercepted trigger deliberately suppresses both browser default behavior and parent click handling. This behavior should be retained when embedding the control in a clickable card or row.

## Integration Guidance

Use the default variant for ticket detail layouts where the assignee name and status should remain visible. Use the compact variant for board cards, table rows, or other locations where an avatar is the primary representation.

A host integration should:

- Pass the same identifier format through `TicketAssigneeOption.value` and `currentAssignee.id`.
- Keep `currentAssignee` synchronized with the persisted ticket after `onAssign`.
- Treat `null` as an explicit unassignment request.
- Provide a stable `options` array during loading so existing choices remain visible.
- Debounce server requests outside the component when using `onSearchChange`.
- Restore the initial user page when the search callback receives an empty string.
- Provide `onTriggerClick` only when compact trigger interception is required.
- Decide independently how to represent mutation pending, because `isPending` is declared but unused in the supplied implementation.

## Failure and Edge Cases

- **Current user missing from options:** The default presentation still renders the current user through `selectedOptions`; compact mode still renders the current avatar, but it cannot move the user to the option list unless the user is present in `options`.
- **Deleted current user:** The component does not offer a special mutation path. It only changes the visual representation; the host still controls subsequent assignment or unassignment.
- **Empty option result:** The pickers display `No users found` in compact mode and rely on the `Autocomplete` empty-state behavior in default mode.
- **Search race conditions:** The module does not identify or cancel stale requests. The host must ensure that late responses do not overwrite newer query results.
- **Pending mutations:** `isPending` is not read by either internal branch in this version, so disabling or visually marking a pending mutation must be handled by the surrounding application if required.
- **Nested clickable surfaces:** Use `onTriggerClick` in compact mode when opening another flow should not activate a parent link.

## Maintenance Notes

Changes to this module should preserve the distinction between display state and assignment state. `currentAssignee` is the source for the selected display, while `options` is the source for selectable directory results. In particular, avoid assuming that a server-search response contains the current assignee, and avoid moving server-search or persistence concerns into this presentational component unless its public contract is updated.

The component is part of the upstream OpenFrame frontend core library. Changes to its implementation or exported types should be reviewed against all consumers of `@flamingo-stack/openframe-frontend-core`, then released through the library artifact consumed by OpenFrame OSS Frontend.
