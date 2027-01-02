# Take Over Ticket Modal Ui

The Take Over Ticket Modal Ui module provides the presentational confirmation dialog used when a technician takes a ticket from the AI assistant. It lets the consumer choose a target ticket status and technician, then reports the selection through a callback. The module does not perform the ticket mutation itself. Instead, the consuming application owns the transition, assignment, direct-chat activation, error handling, and any backend coordination.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`take-over-ticket-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/take-over-ticket-modal.tsx).

## Module Location and Scope

Within the supplied module tree, Take Over Ticket Modal Ui is a child of the shared frontend component library's UI component collection. Its core implementation is one client-side React module containing:

- The modal props and option contracts.
- The status and assignee option renderers.
- The avatar-enrichment helper for assignee options.
- The `TakeOverTicketModal` dialog component.

The module is intentionally presentational. The consumer supplies option data, ordering, initial selections, loading state, search behavior, and the confirmation callback.

## Responsibilities

### Responsibilities of the Module

The module:

1. Opens and closes a responsive modal through `ModalV2`.
2. Displays the ticket reference and explains the operational effect of taking over the ticket.
3. Presents a status autocomplete with a color swatch and selected-state check mark.
4. Presents an assignee autocomplete with a round avatar and selected-state check mark.
5. Supports server-side assignee search without locally filtering the supplied results.
6. Preserves the selected assignee's display data when a server search removes that option from the current result page.
7. Applies initial selections whenever the modal opens or the initial selection inputs change.
8. Prevents confirmation until both a status and an assignee are available.
9. Locks close and confirmation behavior while a confirmation is pending.
10. Reports a valid selection through `onConfirm`.

### Responsibilities of the Consumer

The consumer remains responsible for:

- Fetching and ordering statuses and assignable technicians.
- Deciding which statuses are allowed.
- Supplying a fallback status when no explicit initial status is given.
- Supplying the signed-in technician as `initialAssigneeId` when that is the desired default.
- Debouncing `onAssigneeSearchChange` before making a server request.
- Performing the status transition and assignment.
- Starting direct chat and stopping the AI assistant, or invoking an atomic backend mutation when available.
- Setting `isPending` during the mutation and resolving success or failure outside this component.

## Architecture Overview

The component sits between ticket-lifecycle data supplied by the application and reusable UI primitives supplied by the frontend core library.

```mermaid
flowchart TD
    Consumer["Ticket Lifecycle Consumer"] --> Props["Take Over Ticket Modal Props"]
    Props --> Modal["Take Over Ticket Modal Ui"]
    Modal --> StatusPicker["Status Autocomplete"]
    Modal --> AssigneePicker["Assigned Autocomplete"]
    Modal --> Footer["Responsive Modal Footer"]
    StatusPicker --> StatusRenderer["Status Option Renderer"]
    AssigneePicker --> AssigneeRenderer["Assignee Option Renderer"]
    AssigneePicker --> AvatarHelper["Assignee Avatar Helper"]
    Modal --> UIPrimitives["Modal, Button, Swatch, Avatar, Truncation"]
    Modal --> Confirm["onConfirm Selection"]
    Confirm --> Consumer
```

The component is implemented in the upstream OpenFrame OSS Library rather than in the application repository. OpenFrame OSS Frontend consumes that library artifact and composes the component with its ticket data and mutation flows.

## Public Contracts

### `TakeOverStatusOption`

A status option extends the shared `AutocompleteOption` contract with a required `color` string. The value identifies the status, the label is displayed to the user, and the color is used by both the field adornment and each dropdown row.

### `TakeOverAssigneeOption`

An assignee option extends `AutocompleteOption` with an optional `imageUrl`. The URL is expected to be fully resolved before it reaches the component. The label is used as the visible technician name, avatar alternative text, and avatar fallback content.

### `TakeOverTicketSelection`

The confirmation payload contains two identifiers:

| Field | Meaning |
| --- | --- |
| `statusId` | The selected target ticket status identifier. |
| `assigneeId` | The selected technician identifier. |

### `TakeOverTicketModalProps`

| Prop | Type | Behavior |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the modal is visible. |
| `onClose` | `() => void` | Closes the modal when it is not pending. |
| `ticketRef` | `string` | Ticket reference highlighted in the explanatory copy. |
| `statusOptions` | `TakeOverStatusOption[]` | Allowed statuses, in consumer-defined display order. |
| `assigneeOptions` | `TakeOverAssigneeOption[]` | Assignable technicians, in consumer-defined display order. |
| `assigneesLoading` | `boolean` | Shows loading state in the assignee picker. |
| `initialStatusId` | `string \| null` | Seeds the status selection. If absent, the first status option is used for the effective selection. |
| `initialAssigneeId` | `string \| null` | Seeds the assignee selection. There is no assignee fallback inside the module. |
| `isPending` | `boolean` | Locks the modal close path and displays confirmation loading. Defaults to `false`. |
| `onAssigneeSearchChange` | `(query: string) => void` | Receives the raw assignee search query on each keystroke and an empty string when the picker resets. |
| `initialAssigneeOption` | `TakeOverAssigneeOption` | Supplies display data for an initially selected assignee that is not in the current server result page. |
| `onConfirm` | `(selection: TakeOverTicketSelection) => void` | Receives the validated status and assignee identifiers. |

## Selection State and Defaults

The modal maintains local `statusId` and `assigneeId` state. Both are initialized from the corresponding initial props.

The effective status is computed as follows:

1. Use the local status selection when it is non-null.
2. Otherwise use the first item in `statusOptions`.
3. Otherwise treat the status as unavailable.

The assignee has no equivalent first-row fallback. Confirmation therefore requires an explicit assignee identifier.

When the modal opens, or when any of `isOpen`, `initialStatusId`, or `initialAssigneeId` changes, the component re-seeds its local selections. The implementation performs this adjustment during rendering instead of in an effect so the opening frame does not briefly show the previous session's selections when `ModalV2` remains mounted while closed.

```mermaid
flowchart TD
    Open["Modal Opens Or Initial Inputs Change"] --> Seed["Seed Local Status And Assignee"]
    Seed --> StatusCheck{{"Explicit Status Exists?"}}
    StatusCheck -->|"Yes"| ExplicitStatus["Use Initial Or Current Status"]
    StatusCheck -->|"No"| FirstStatus["Use First Status Option"]
    ExplicitStatus --> Ready["Compute Effective Selection"]
    FirstStatus --> Ready
    Ready --> AssigneeCheck{{"Assignee Selected?"}}
    AssigneeCheck -->|"Yes"| Confirmable["Confirmation Can Proceed"]
    AssigneeCheck -->|"No"| Blocked["Confirmation Remains Disabled"]
```

## Rendered User Interface

### Modal Header and Description

The modal uses `ModalV2`, `ModalV2Header`, and `ModalV2Title`. Its title is `Take Over Ticket`. The body identifies the ticket using the supplied `ticketRef` and explains that:

- The ticket moves to the selected status.
- The ticket is assigned to the selected technician.
- A direct chat with the user starts.
- The AI assistant stops working on the ticket.

The modal is left-aligned and constrained to a maximum desktop width of 600 pixels through its class configuration.

### Status Picker

The status picker is an `Autocomplete` configured with:

- Label: `Status`.
- Placeholder: `Select Status`.
- The effective status identifier as its value.
- A leading `ColorSwatch` for the selected status.
- `renderTicketStatusOption` for dropdown rows.

Each status row displays the status color, a truncated label, and a check icon when selected. The consumer controls the status order and can group custom statuses before other statuses.

### Assignee Picker

The assignee picker is another `Autocomplete` configured with:

- Label: `Assigned`.
- Placeholder: `Select Technician`.
- The local assignee identifier as its value.
- The result of `withTicketAssigneeAvatars(assigneeOptions)` as its options.
- `assigneesLoading` as its loading state.
- `onAssigneeSearchChange` as its search callback.
- `initialAssigneeOption`, avatar-enriched, as `selectedOptions` when provided.
- `renderTicketAssigneeOption` for dropdown rows.

Each assignee row displays a round `SquareAvatar`, a truncated technician name, and a check icon for the selected row.

### Responsive Footer

The footer uses `ModalV2Footer` and changes its actions by viewport:

- On mobile, it shows an outline `Cancel` button and the accent `Take Over` button.
- On desktop, the cancel button is hidden, leaving the modal close control and the accent `Take Over` button.
- The confirmation button shows loading while `isPending` is true.
- The confirmation button is disabled when no effective status or assignee is available.

## Assignee Search and Selection Preservation

Assignee search is designed for server-backed option lists. When `onAssigneeSearchChange` is supplied, the module forwards the raw query on every keystroke. The caller is expected to debounce the callback. The component does not locally filter `assigneeOptions`.

The callback also receives an empty string when the picker resets, including after a selection, when the picker closes, or when its clear action is used. While `assigneesLoading` is true, the autocomplete can continue displaying the previous rows according to the shared autocomplete behavior.

A server search can remove the selected technician from the current result page. To avoid displaying a raw identifier or losing the avatar, `initialAssigneeOption` is passed separately through `selectedOptions`. This preserves the selected option's label and avatar for display without changing which identifier is selected.

```mermaid
sequenceDiagram
    participant User
    participant Modal as Take Over Ticket Modal Ui
    participant Consumer
    participant Server

    User->>Modal: Type technician query
    Modal->>Consumer: onAssigneeSearchChange(raw query)
    Consumer->>Server: Debounced technician search
    Server-->>Consumer: Matching assignee options
    Consumer-->>Modal: Updated assigneeOptions and loading state
    Modal-->>User: Render current rows with avatars
    User->>Modal: Choose technician
    Modal->>Consumer: onAssigneeSearchChange(empty query)
    Modal-->>User: Keep selected label and avatar available
```

## Confirmation Flow

Confirmation is handled by `handleConfirm`. The handler exits without calling the consumer when:

- No effective status exists.
- No assignee is selected.
- A confirmation is already pending.

Otherwise, it invokes `onConfirm` with the effective status identifier and selected assignee identifier. The component does not await the callback and does not interpret its result.

```mermaid
flowchart TD
    Click["Technician Clicks Take Over"] --> Validate["Validate Effective Status And Assignee"]
    Validate --> Missing{{"Required Selection Missing?"}}
    Missing -->|"Yes"| Stop["Do Nothing"]
    Missing -->|"No"| Pending{{"Confirmation Pending?"}}
    Pending -->|"Yes"| Stop
    Pending -->|"No"| Emit["Call onConfirm With Selection"]
    Emit --> ConsumerWork["Consumer Performs Ticket Mutation"]
    ConsumerWork --> State["Consumer Updates isPending And Modal State"]
```

The modal passes `isPending ? () => {} : onClose` to `ModalV2`. This prevents close requests while the mutation is in flight. The mobile cancel button is also disabled during the pending state. The confirmation button is visually loading during the same period.

## Reusable Helpers

### `renderTicketStatusOption`

`renderTicketStatusOption` renders a status option consistently for ticket lifecycle dialogs. It reads `label` and `color`, displays a color swatch and truncated label, and conditionally renders a 20-pixel accent check icon.

The comment in the source identifies this renderer as shared by Take Over and Reopen ticket flows. It is exported so those flows can use the same visual contract without duplicating row markup.

### `renderTicketAssigneeOption`

`renderTicketAssigneeOption` renders an assignee row with a round small `SquareAvatar`. It uses `imageUrl` as the image source and `label` as both alternative text and fallback content. It also truncates the label and adds the selected-state check icon.

### `withTicketAssigneeAvatars`

`withTicketAssigneeAvatars` maps an option list to a new list. Each returned option retains its original fields and receives an `icon` containing the matching round avatar. The helper is used for the main assignee options and for the optional `initialAssigneeOption` passed as a selected option.

The helper returns a new array and does not mutate the caller's options.

## Dependency Relationships

The direct implementation dependencies are UI primitives and React state:

| Dependency | Role In This Module |
| --- | --- |
| React `useState` | Stores status, assignee, and reseeding metadata. |
| `Autocomplete` | Provides searchable status and assignee selection controls. |
| `AutocompleteOption` | Supplies the shared option shape extended by module-specific fields. |
| `Button` | Provides cancel and confirmation actions. |
| `ColorSwatch` | Displays status color in the field and option rows. |
| `ModalV2` family | Provides modal shell, header, title, and footer. |
| `SquareAvatar` | Displays technician avatars with fallback content. |
| `TruncateText` | Prevents long status and technician labels from disrupting row layout. |
| `CheckIcon` | Marks the selected option. |

The module does not directly depend on ticket APIs, ticket hooks, NATS, or backend mutation services. Those concerns enter through the props and callbacks supplied by the consumer.

## Data Flow Summary

```mermaid
flowchart LR
    TicketData["Ticket And Technician Data"] --> Consumer["Application Consumer"]
    Consumer --> Options["Status And Assignee Options"]
    Consumer --> Defaults["Initial Selections"]
    Options --> Modal["Take Over Ticket Modal Ui"]
    Defaults --> Modal
    Modal --> Search["Assignee Search Callback"]
    Search --> Consumer
    Modal --> Selection["Status And Assignee Selection"]
    Selection --> Confirm["onConfirm"]
    Confirm --> Mutation["Application Mutation And Mode Switch"]
    Mutation --> Pending["isPending"]
    Pending --> Modal
```

## Integration Guidance

A typical integration should follow this order:

1. Derive the allowed statuses and assignable technicians from the ticket context.
2. Order those arrays according to the product experience, such as custom statuses first or the signed-in technician first.
3. Pass the ticket reference and initial identifiers to the modal.
4. Pass `initialAssigneeOption` when the selected technician may be absent from a server-paginated or filtered result list.
5. Debounce server requests made from `onAssigneeSearchChange`.
6. Set `isPending` before invoking the take-over mutation.
7. In `onConfirm`, perform the assignment and status transition, then activate direct mode and stop AI processing according to the application's ticket workflow.
8. Close or update the modal after the consumer has determined that the operation succeeded.

The component's design comments explicitly allow either a coordinated status transition plus assignment or an atomic backend mutation once such a mutation is available.

## Edge Cases and Invariants

- An empty `statusOptions` array leaves the effective status empty and disables confirmation.
- An absent `initialStatusId` selects the first status option for display and confirmation.
- An absent `initialAssigneeId` does not automatically select the first technician.
- `initialAssigneeOption` affects display only; `initialAssigneeId` remains the source of the selected identifier.
- A pending confirmation cannot be canceled through the modal close path.
- The confirmation handler independently checks `isPending`, so programmatic or stale click events cannot emit a duplicate confirmation.
- Status and assignee option arrays are supplied by the consumer and are not reordered by the module.
- Assignee search results are not locally filtered when server search is enabled.
- Option renderers use truncation so long labels remain within the available row width.
- The modal uses local state and does not expose a controlled selection API after opening; the consumer controls reseeding through the initial props and controls completion through `isPending` and `onClose`.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- The title, ticket reference, and take-over explanation render when the modal is open.
- The first status is used when no initial status is provided.
- The explicit initial status and assignee are restored each time the modal opens.
- Confirmation is disabled or ignored when required selections are absent.
- `onConfirm` receives the expected `statusId` and `assigneeId`.
- `onConfirm` is not called while `isPending` is true.
- Close and mobile cancel actions are unavailable during a pending confirmation.
- Status rows show their color and selected check mark.
- Assignee rows show image avatars, fallback labels, truncation, and selected check marks.
- Assignee search receives raw keystrokes and reset notifications.
- A selected assignee remains readable when that option is removed from the current server result list.
- The mobile footer shows Cancel while the desktop footer hides it.

## Operational Boundary

Take Over Ticket Modal Ui is a reusable interaction boundary, not a ticket workflow engine. It gathers and validates the two identifiers required for a takeover, presents the consequences clearly, and delegates all domain-side effects to the consuming application. Keeping that boundary explicit allows the same modal to work with different ticket APIs, server-search implementations, authorization models, and mutation strategies without embedding those concerns in the shared UI library.
