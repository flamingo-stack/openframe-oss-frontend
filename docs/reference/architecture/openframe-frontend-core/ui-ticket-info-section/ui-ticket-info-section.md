# Ui Ticket Info Section

The Ui Ticket Info Section module provides the compact ticket summary and expandable detail surface used by the OpenFrame frontend. It presents organization, assignee, device, and ticket status information in a responsive header, then optionally reveals creation metadata, markdown description content, attachments, tags, and notes.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. The source file is [ticket-info-section.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-info-section.tsx).

## Module Purpose

Ui Ticket Info Section is a presentation and interaction boundary for a ticket's high-value context. It deliberately keeps ticket operations in callbacks supplied by the host application:

- Assignment changes are delegated to `assigned.onAssign`.
- Status changes are delegated to `onStatusSelect`.
- Device navigation is delegated to `device.onClick`.
- Expansion is delegated to `onExpand`.
- Note creation, editing, and deletion are delegated to the note callbacks.

The module does not fetch ticket data, persist edits, or own routing. The parent supplies current values, available options, loading states, and mutation handlers.

## Architecture Overview

The component is a single composed surface. Its header uses shared identity, button, assignment, and status primitives. Its expanded body delegates specialized content to ticket detail, attachment, and notes components.

```mermaid
flowchart TD
    Host["Ticket Detail Host"] --> Info["TicketInfoSection"]
    Info --> Header["Summary Header"]
    Info --> Body["Expanded Detail Body"]
    Header --> Organization["Organization And Avatar"]
    Header --> Assignment["AssigneeDropdown"]
    Header --> Device["Device InfoCell"]
    Header --> Status["TicketStatusTag"]
    Header --> Expand["Expand Button"]
    Body --> Created["Created Metadata"]
    Body --> Description["SimpleMarkdownRenderer"]
    Body --> Attachments["TicketAttachmentsList"]
    Body --> Tags["Tag List"]
    Body --> Notes["TicketNotesSection"]
```

### Ownership Boundaries

| Responsibility | Owner |
| --- | --- |
| Ticket data and option loading | Parent application |
| Assignment and status mutations | Parent callbacks |
| Navigation to a device | Parent callback |
| Expansion state | Parent, through `expanded` and `onExpand` |
| Summary and detail layout | `TicketInfoSection` |
| Markdown presentation | `SimpleMarkdownRenderer` |
| Attachment presentation and download behavior | `TicketAttachmentsList` |
| Note presentation and note interactions | `TicketNotesSection` |
| Status option rendering and disabled-state explanation | `TicketStatusTag` |

## Component API

The exported `TicketInfoSectionProps` interface has two groups of inputs: summary-header inputs and expanded-detail inputs.

### Summary Header Props

| Prop | Shape | Behavior |
| --- | --- | --- |
| `organization` | `{ name: string; imageSrc?: string }` | Displays the organization name and avatar. Missing organization data renders `Unassigned` and uses `Org` as the avatar fallback. |
| `user` | `string` | Declared as part of the public props interface, but it is not read by the current component implementation. |
| `device` | `{ name: string; icon?: ReactNode; onClick?: () => void }` | Displays the device name and optional icon. When `onClick` exists, the value is rendered as a link-style button. |
| `status` | `string` | Supplies the status identifier to `TicketStatusTag`. |
| `statusLabel` | `string` | Overrides the visible status label, including custom status names. |
| `statusColor` | `string` | Supplies a custom hexadecimal status color. |
| `statusOptions` | `TicketStatusTagOption[]` | Turns the status tag into an inline status selector when options are available. |
| `onStatusSelect` | `(id: string) => void` | Receives the selected status identifier. |
| `isStatusPending` | `boolean` | Disables the status control while a status mutation is in flight. |
| `isStatusDisabled` | `boolean` | Keeps the status as a plain tag instead of allowing a transition. |
| `statusDisabledReason` | `string` | Provides the explanation shown for a disabled status control. |
| `onExpand` | `() => void` | Enables the expand or collapse button. If omitted, no expansion button is rendered. |
| `expanded` | `boolean` | Controls whether the detail body is mounted. Defaults to `false`. |
| `className` | `string` | Adds classes to the outer bordered container. |

### Expanded Detail Props

| Prop | Shape | Behavior |
| --- | --- | --- |
| `assigned` | Assignment state and callbacks | Replaces the static `Unassigned` display with `AssigneeDropdown`. Supports loading, pending, assignment, and server search states. |
| `createdAt` | `string` | Adds a created-date row when the expanded view is open. |
| `description` | `string` | Renders ticket content through `SimpleMarkdownRenderer`. |
| `attachments` | `TicketAttachment[]` | Displays a labeled attachment section when the array is non-empty. |
| `tags` | `string[]` | Displays outline tags when the array is non-empty. |
| `notes` | `TicketNote[]` | Supplies existing notes to the notes section. |
| `onAddNote` | `(text: string) => void` | Enables note creation and also causes the Notes section to render when notes are absent. |
| `onEditNote` | `(id: string, text: string) => void` | Handles edits initiated by the notes section. |
| `onDeleteNote` | `(id: string) => void` | Handles note deletion. |
| `isAddingNote` | `boolean` | Disables note input while note creation is pending. |

## Header Behavior

The header is a responsive grid. On smaller content widths it uses two columns; at the `content-lg` breakpoint it uses three equal information columns plus an action column.

1. The organization cell always renders. It uses `SquareAvatar` and an `InfoCell`.
2. The assignee cell renders `AssigneeDropdown` only when `assigned` is provided. Otherwise it shows a user icon and the `Unassigned` label.
3. The device cell always renders. Missing device data becomes `Unassigned`; a device click handler changes the value into a compact link-style button.
4. The status tag renders only when either `status` or `statusLabel` is truthy. This permits custom visible labels even when the raw status identifier is empty.
5. The expand button renders only when `onExpand` is provided. Its accessible label switches between `Expand` and `Collapse`, and its chevron rotates when `expanded` is true.

```mermaid
sequenceDiagram
    participant Host as "Ticket Detail Host"
    participant Section as "TicketInfoSection"
    participant Assignee as "AssigneeDropdown"
    participant Status as "TicketStatusTag"
    participant Notes as "TicketNotesSection"
    Host->>Section: "Provide ticket data and callbacks"
    Section->>Assignee: "Render when assigned is present"
    Section->>Status: "Render when status or statusLabel exists"
    Host->>Section: "Set expanded to true"
    Section->>Notes: "Render notes and note callbacks"
    Assignee-->>Host: "onAssign(userId or null)"
    Status-->>Host: "onStatusSelect(statusId)"
    Notes-->>Host: "onAddNote, onEditNote, or onDeleteNote"
```

## Expanded Content Flow

The expanded body is rendered only when `expanded` is true. The content is intentionally conditional so that sparse tickets do not show empty headings or placeholder panels.

```mermaid
flowchart TD
    ExpandState{{"Expanded?"}}
    ExpandState -->|"No"| HeaderOnly["Render Header Only"]
    ExpandState -->|"Yes"| DateCheck{{"createdAt provided?"}}
    DateCheck -->|"Yes"| DateRow["Render Created Row"]
    DateCheck -->|"No"| Content["Render Content Area"]
    DateRow --> Content
    Content --> DescriptionCheck{{"description provided?"}}
    DescriptionCheck -->|"Yes"| Markdown["Render Markdown Description"]
    DescriptionCheck -->|"No"| AttachmentCheck{{"attachments non-empty?"}}
    Markdown --> AttachmentCheck
    AttachmentCheck -->|"Yes"| AttachmentBlock["Render Attachments"]
    AttachmentCheck -->|"No"| TagCheck{{"tags non-empty?"}}
    AttachmentBlock --> TagCheck
    TagCheck -->|"Yes"| TagBlock["Render Tags"]
    TagCheck -->|"No"| NotesCheck{{"notes or onAddNote?"}}
    TagBlock --> NotesCheck
    NotesCheck -->|"Yes"| NotesBlock["Render Notes"]
    NotesCheck -->|"No"| Done["Finish Content Area"]
    NotesBlock --> Done
```

The order is stable:

1. **Created**: A separate metadata row with the supplied date string.
2. **Description**: Markdown or HTML-like ticket content passed to the shared simple markdown renderer. The component does not transform or validate the content itself.
3. **Attachments**: A `TicketDetailSection` labeled `Attachments`, containing the view-only `TicketAttachmentsList`.
4. **Tags**: A `TicketDetailSection` labeled `Tags`, with one outline `Tag` per string. The tag string is used as the React key.
5. **Notes**: A `TicketDetailSection` labeled `Notes`, rendered when either notes exist as an input or note creation is enabled through `onAddNote`.

## Interaction And State Model

Ui Ticket Info Section is controlled rather than stateful. The only local default is `expanded = false`; the component does not call `useState` or maintain independent copies of assignment, status, notes, or ticket content.

### Assignment

When `assigned` is present, its fields are passed directly to `AssigneeDropdown`. The parent controls the current assignee, available options, loading state, pending state, assignment callback, and optional server-side search callback. The callback accepts a user identifier or `null`, allowing both assignment and unassignment.

### Status

`TicketStatusTag` receives the raw status, optional display label, optional color, options, pending state, disabled state, and disabled reason. This allows the host to distinguish:

- A normal static status tag.
- An inline status changer with selectable options.
- A pending status mutation.
- A locked status transition, such as one blocked by an approval workflow.

### Notes

The notes section is a delegated editor surface. Ui Ticket Info Section forwards note callbacks without interpreting note content. `isAddingNote` is also forwarded so the nested editor can prevent duplicate submissions during an in-flight add operation.

## Styling And Accessibility

The outer surface uses a rounded border and clips overflowing content. The header and expanded content use separate background and border treatments to establish a visual hierarchy.

Accessibility-related behavior includes:

- The expand control uses a descriptive `aria-label`.
- The expand control exposes its state with `aria-expanded`.
- Organization, device, and status values use truncation and titles where appropriate to preserve layout while exposing the full value on hover.
- Device navigation uses a button rather than a non-functional text element when `device.onClick` is provided.
- Status and assignment controls inherit their keyboard and pending-state behavior from their dedicated child components.

## Dependency Map

The module depends on shared primitives from the frontend core artifact rather than implementing those concerns locally.

| Dependency | Role |
| --- | --- |
| `cn` | Combines the outer class list and conditional chevron rotation class. |
| `Chevron02DownIcon` | Indicates expandable state. |
| `UserIcon` | Identifies the unassigned fallback cell. |
| `AssigneeDropdown` | Displays and changes the assigned user. |
| `Button` | Provides device links and the expand control. |
| `SimpleMarkdownRenderer` | Presents the ticket description. |
| `SquareAvatar` | Presents organization identity and fallback text. |
| `Tag` | Presents ticket labels. |
| `TicketAttachmentsList` | Presents downloadable ticket attachments. |
| `TicketDetailSection` | Adds consistent labels around attachments, tags, and notes. |
| `TicketNotesSection` | Presents and edits ticket notes. |
| `TicketStatusTag` | Presents status and optional status transitions. |

```mermaid
flowchart LR
    Artifact["openframe-frontend-core Artifact"] --> Section["TicketInfoSection"]
    Section --> Identity["Identity Primitives"]
    Section --> TicketControls["Assignment And Status Controls"]
    Section --> DetailPrimitives["Ticket Detail Primitives"]
    Identity --> Avatar["SquareAvatar"]
    Identity --> Icons["Icons"]
    TicketControls --> Assignee["AssigneeDropdown"]
    TicketControls --> Status["TicketStatusTag"]
    DetailPrimitives --> Markdown["SimpleMarkdownRenderer"]
    DetailPrimitives --> Files["TicketAttachmentsList"]
    DetailPrimitives --> Notes["TicketNotesSection"]
```

## Maintenance Considerations

- Keep the component controlled. New mutations should normally be exposed as callbacks instead of adding local persistence or network behavior.
- Preserve conditional rendering for optional sections so empty ticket fields do not produce empty labeled panels.
- If the `user` prop is intended to appear in the header, its rendering behavior must be added deliberately; currently it is part of the type contract but is not destructured or displayed.
- Changes to assignment, status, attachment, note, or markdown behavior should be made in the corresponding shared child component when the behavior is reusable across ticket surfaces.
- The frontend application receives this component through the pinned frontend-core dependency, so source changes in the library must be published and consumed at the appropriate artifact revision before they appear here.

## Source Reference

- [Ticket Info Section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-info-section.tsx) — defines `TicketInfoSection` and `TicketInfoSectionProps`.
