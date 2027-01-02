# Ticket Info Section Ui

Ticket Info Section Ui is a reusable ticket-summary component from the OpenFrame Frontend Core library. It presents the key ticket relationships and state in a compact header, then optionally exposes ticket metadata and collaboration content in an expanded panel.

The module is consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-info-section.tsx).

## Purpose and Responsibilities

Ticket Info Section Ui provides one composed presentation surface for:

- Organization identity, including an avatar or generated fallback.
- Current assignment, including optional inline assignee search and reassignment.
- The associated device, optionally rendered as an actionable link-like value.
- Ticket status, including custom labels, colors, inline status changes, pending state, and disabled-state explanations.
- Expand and collapse behavior for additional ticket information.
- Created date, description, file attachments, tags, and notes in the expanded view.

The component is intentionally presentation-oriented. It receives ticket data and event handlers from its caller and delegates specialized behavior to child components such as the assignee dropdown, status tag, attachment list, and notes section.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Ticket Detail Consumer"] --> TicketInfo["Ticket Info Section Ui"]
    TicketInfo --> Header["Ticket Summary Header"]
    TicketInfo --> Expanded["Expanded Ticket Content"]
    Header --> Organization["Organization Identity"]
    Header --> Assignee["Assignee Dropdown"]
    Header --> Device["Device Info Cell"]
    Header --> Status["Ticket Status Tag"]
    Header --> ExpandButton["Expand Button"]
    Expanded --> Created["Created Date"]
    Expanded --> Description["Simple Markdown Renderer"]
    Expanded --> Attachments["Ticket Attachments List"]
    Expanded --> Tags["Tag Collection"]
    Expanded --> Notes["Ticket Notes Section"]
```

The implementation lives in the `openframe-frontend-core` library rather than in application-specific ticket pages. The consuming application supplies the ticket model, available assignees and statuses, loading state, and mutation callbacks.

## Component Composition

The exported surface contains two core symbols:

| Symbol | Role |
| --- | --- |
| `TicketInfoSection` | Renders the ticket summary and optional expanded details. |
| `TicketInfoSectionProps` | Defines the data, display overrides, state flags, and callbacks required by the component. |

The component also defines a private `InfoCell` helper. `InfoCell` provides the shared value-and-label layout used for organization, device, and created-date fields. When an `onClick` callback is present, it renders the value as a compact link-style button; otherwise, it renders a truncated text value.

## Header Layout

The header is a bordered, rounded container with a card-colored background. Its responsive grid changes from a two-column layout to four logical columns at the `content-lg` breakpoint:

1. **Organization** — Uses `SquareAvatar` with the organization image, name, or an `Org` fallback. If the organization is absent, the value is `Unassigned`.
2. **Assigned** — Uses `AssigneeDropdown` when the `assigned` object is supplied. Without it, the component displays an unassigned state with `UserIcon`.
3. **Device** — Uses `InfoCell` with an optional device icon and click handler. Missing device data is displayed as `Unassigned`.
4. **Status and expansion** — Renders `TicketStatusTag` when either `status` or `statusLabel` exists, followed by an optional expand or collapse button.

```mermaid
flowchart LR
    Header["Header Row"] --> Org["Organization"]
    Header --> Assigned["Assigned"]
    Header --> Device["Device"]
    Header --> StatusArea["Status and Expansion"]
    Org --> Avatar["Square Avatar"]
    Assigned -->|"assigned supplied"| Dropdown["Assignee Dropdown"]
    Assigned -->|"assigned omitted"| Unassigned["Unassigned Placeholder"]
    Device -->|"onClick supplied"| DeviceAction["Link-Style Action"]
    Device -->|"onClick omitted"| DeviceText["Truncated Text"]
    StatusArea --> StatusTag["Ticket Status Tag"]
    StatusArea -->|"onExpand supplied"| Toggle["Expand or Collapse Button"]
```

## Expanded View

The expanded view is controlled by the `expanded` boolean. It is not rendered when `expanded` is false, even when detail props are present.

When expanded, the component renders up to two sections:

- **Created row** — Rendered only when `createdAt` is non-empty.
- **Content area** — Rendered for description, attachments, tags, and notes when their corresponding inputs contain content or callbacks.

Description is rendered directly through `SimpleMarkdownRenderer`. Attachments are view-only and are passed to `TicketAttachmentsList`. Tags are mapped to outline `Tag` components, using the tag text as the React key. Notes are wrapped in `TicketNotesSection` and can support add, edit, and delete operations.

```mermaid
flowchart TD
    ExpandedState{{"Expanded?"}}
    ExpandedState -->|"No"| HeaderOnly["Render Header Only"]
    ExpandedState -->|"Yes"| CreatedCheck{{"createdAt present?"}}
    CreatedCheck -->|"Yes"| CreatedRow["Render Created Row"]
    CreatedCheck -->|"No"| Content["Render Content Area"]
    CreatedRow --> Content
    Content --> DescriptionCheck{{"description present?"}}
    DescriptionCheck -->|"Yes"| Markdown["Render Markdown Description"]
    DescriptionCheck -->|"No"| AttachmentCheck{{"attachments not empty?"}}
    Markdown --> AttachmentCheck
    AttachmentCheck -->|"Yes"| AttachmentList["Render Attachment List"]
    AttachmentCheck -->|"No"| TagCheck{{"tags not empty?"}}
    AttachmentList --> TagCheck
    TagCheck -->|"Yes"| TagList["Render Outline Tags"]
    TagCheck -->|"No"| NotesCheck{{"notes or onAddNote present?"}}
    TagList --> NotesCheck
    NotesCheck -->|"Yes"| NotesSection["Render Notes Section"]
    NotesCheck -->|"No"| Finish["Finish Expanded Content"]
    NotesSection --> Finish
```

## Data and Interaction Flow

Ticket Info Section Ui follows a controlled-component pattern for all meaningful state transitions. The component does not mutate ticket data itself. Instead, it invokes callbacks supplied by the parent, allowing the parent to perform API or state-store work and then re-render the component with updated values.

```mermaid
sequenceDiagram
    participant Consumer as Ticket Detail Consumer
    participant Section as Ticket Info Section Ui
    participant Picker as Assignee Dropdown
    participant Status as Ticket Status Tag
    participant Notes as Ticket Notes Section
    Consumer->>Section: Provide ticket data and callbacks
    Section-->>Consumer: Render summary and optional details
    Consumer->>Section: Set expanded to true
    Section-->>Consumer: Render expanded ticket content
    Section->>Picker: Pass assignees and assignment handlers
    Picker->>Consumer: Call onAssign(userId or null)
    Consumer-->>Section: Re-render with new assignment state
    Section->>Status: Pass status options and pending state
    Status->>Consumer: Call onStatusSelect(statusId)
    Consumer-->>Section: Re-render with status result
    Section->>Notes: Pass note collection and note handlers
    Notes->>Consumer: Call add, edit, or delete callback
    Consumer-->>Section: Re-render with updated notes
```

## Props Reference

### Ticket Identity and Summary Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `organization` | `{ name: string; imageSrc?: string }` | Supplies organization name and optional avatar image. Missing data displays `Unassigned`. |
| `user` | `string` | Declared by the public props contract but not read by the current implementation. Callers should not rely on it affecting rendering. |
| `device` | `{ name: string; icon?: ReactNode; onClick?: () => void }` | Supplies device text, optional icon, and optional click behavior. |
| `status` | `string` | Supplies the underlying status value. A status or status label is required for the status tag to render. |
| `statusLabel` | `string` | Overrides the displayed status text, which is useful for custom status names. |
| `statusColor` | `string` | Supplies a custom hexadecimal status color. |
| `className` | `string` | Adds classes to the outer bordered container through the shared `cn` utility. |

### Status Interaction Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `statusOptions` | `TicketStatusTagOption[]` | Enables the status tag's inline option menu when supported by `TicketStatusTag`. |
| `onStatusSelect` | `(id: string) => void` | Receives the selected status identifier. |
| `isStatusPending` | `boolean` | Disables or indicates the status change while a transition is in flight. |
| `isStatusDisabled` | `boolean` | Forces the status to remain a plain tag instead of an interactive dropdown. |
| `statusDisabledReason` | `string` | Provides the tooltip explanation for a disabled status transition. |

### Expansion Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `onExpand` | `() => void` | Controls whether the expand or collapse button is rendered and receives toggle clicks. |
| `expanded` | `boolean` | Controls expanded content visibility. Defaults to `false`. |

The expand button has an accessible `aria-label` of `Expand` or `Collapse` and an `aria-expanded` value matching the `expanded` prop. Its chevron rotates 180 degrees while expanded.

### Assignment Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `assigned.currentAssignee` | `{ id: string; name: string; avatarSrc?: string; deleted?: boolean }` | Describes the currently assigned person. A deleted account can be represented with `deleted`. |
| `assigned.options` | `TicketAssigneeOption[]` | Supplies selectable assignee options. |
| `assigned.isLoading` | `boolean` | Passes loading state to the assignee picker. |
| `assigned.isPending` | `boolean` | Passes mutation-pending state to the assignee picker. |
| `assigned.onAssign` | `(userId: string \| null) => void` | Handles selecting a user or clearing the assignee. |
| `assigned.onSearchChange` | `(query: string) => void` | Optionally supports server-side search in the assignee picker. |

If `assigned` is omitted entirely, the header renders a static unassigned placeholder rather than an interactive picker.

### Expanded Content Props

| Prop | Type | Behavior |
| --- | --- | --- |
| `createdAt` | `string` | Adds the Created info row when non-empty. |
| `description` | `string` | Renders ticket markdown or HTML content through `SimpleMarkdownRenderer` when non-empty. |
| `attachments` | `TicketAttachment[]` | Renders the Attachments detail section only when the array contains items. |
| `tags` | `string[]` | Renders the Tags detail section only when the array contains items. |
| `notes` | `TicketNote[]` | Supplies existing notes to the notes section. |
| `onAddNote` | `(text: string) => void` | Enables note creation and causes the Notes section to render even when `notes` is absent. |
| `onEditNote` | `(id: string, text: string) => void` | Handles editing an existing note. |
| `onDeleteNote` | `(id: string) => void` | Handles deleting an existing note. |
| `isAddingNote` | `boolean` | Disables the note input while a note is being added. |

## Conditional Rendering Matrix

| Condition | Result |
| --- | --- |
| No `organization` | Organization value is `Unassigned`; avatar falls back to `Org`. |
| No `assigned` | Static unassigned assignment placeholder is shown. |
| No `device` | Device value is `Unassigned`. |
| Neither `status` nor `statusLabel` | No status tag is rendered. |
| No `onExpand` | No expand button is rendered, although `expanded` can still be passed by a caller. |
| `expanded` is false | Only the header row is rendered. |
| `createdAt` is empty | Created row is omitted. |
| `description` is empty | Markdown renderer is omitted. |
| `attachments` is absent or empty | Attachments section is omitted. |
| `tags` is absent or empty | Tags section is omitted. |
| Both `notes` and `onAddNote` are absent | Notes section is omitted. |
| `notes` is absent but `onAddNote` exists | Notes section renders with an empty note list. |

## Styling and Accessibility

The component uses the library's OpenFrame Design System utility classes and shared primitives rather than defining local styles. Important presentation characteristics include:

- A rounded, bordered outer container with overflow clipping.
- Card-colored header and background-colored expanded content.
- Responsive header columns at the `content-lg` breakpoint.
- Truncation for long organization, device, assignment, and created-date values.
- Consistent secondary text labels for each summary field.
- A button with `type="button"` for expansion, avoiding accidental form submission.
- Accessible expansion semantics through `aria-label` and `aria-expanded`.
- A title attribute on truncated values to preserve access to the full text on hover.

The component does not expose a loading skeleton of its own. Loading and pending behavior is delegated to `AssigneeDropdown` and `TicketStatusTag`, while note submission state is passed to `TicketNotesSection`.

## Integration Guidance

A parent ticket view should treat Ticket Info Section Ui as a controlled view:

1. Load ticket identity, assignment, status, description, attachments, tags, and notes.
2. Convert application-specific records into the component's prop shapes.
3. Provide mutation callbacks for assignment, status, and note operations.
4. Set `isPending` or `isAddingNote` while the relevant operation is active.
5. Update the supplied values after a successful operation so the rendered summary remains authoritative.
6. Provide `onExpand` and manage `expanded` in the parent when the section should be user-toggleable.

```mermaid
flowchart LR
    TicketData["Ticket Data"] --> Adapter["Parent View Adapter"]
    Adapter --> Props["Ticket Info Section Props"]
    Props --> View["Ticket Info Section Ui"]
    View -->|"assignment event"| AssignHandler["Assignment Handler"]
    View -->|"status event"| StatusHandler["Status Handler"]
    View -->|"note event"| NoteHandler["Note Handler"]
    AssignHandler --> Store["Application State or API"]
    StatusHandler --> Store
    NoteHandler --> Store
    Store --> TicketData
```

## Dependency Boundaries

Ticket Info Section Ui is a composition layer. The current implementation imports and coordinates these library primitives:

- `cn` for class-name composition.
- `Chevron02DownIcon` and `UserIcon` for summary and interaction affordances.
- `AssigneeDropdown` for assignment selection and search.
- `Button` for device actions and expansion controls.
- `SimpleMarkdownRenderer` for ticket descriptions.
- `SquareAvatar` for organization identity.
- `Tag` for ticket labels.
- `TicketAttachmentsList` for attachment presentation.
- `TicketDetailSection` for expanded content section framing.
- `TicketNotesSection` for note display and note mutations.
- `TicketStatusTag` for status display and inline status transitions.

These dependencies establish a clear boundary: Ticket Info Section Ui decides when each part is visible and how data is wired, while the imported primitives own their specialized rendering and interaction details.

## Operational Considerations

- **Status transitions:** Set `isStatusPending` during an asynchronous status update and use `isStatusDisabled` when policy or workflow rules prohibit the transition.
- **Assignment changes:** Pass `null` to `onAssign` when the user clears the assignment. Use `onSearchChange` for large option sets that require server-side lookup.
- **Deleted assignees:** Preserve the `deleted` flag in `currentAssignee` so the assignee control can distinguish deleted accounts from active users.
- **Description safety:** Descriptions are delegated to `SimpleMarkdownRenderer`; callers should supply content according to that renderer's supported and sanitized input contract.
- **Long values:** Organization, device, assignment, and date values are intentionally truncated in the compact layout. The component provides title attributes for several plain-value cells.
- **Stable tag keys:** Tags use their text as keys. If duplicate tag labels are possible, the parent should normalize them before passing the list.

## Source and Ownership

Ticket Info Section Ui is supplied by the `@flamingo-stack/openframe-frontend-core` dependency used by OpenFrame OSS Frontend. The frontend repository consumes the library artifact; the implementation and its neighboring ticket UI primitives are maintained in the OpenFrame OSS Library repository.
