# Ui Ticket Attachments List

The Ui Ticket Attachments List module provides a reusable, client-side presentation component for displaying files associated with a ticket. It renders attachments as a bordered list with optional thumbnails, file metadata, download actions, and delete actions. The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application.

Source implementation: [`ticket-attachments-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-attachments-list.tsx)

## Purpose and Scope

Ui Ticket Attachments List is a display-layer component for ticket-related files. Its responsibilities are deliberately narrow:

- Accept a normalized array of ticket attachments.
- Render each attachment in a consistent row layout.
- Prefer a supplied thumbnail when one is available.
- Fall back to a generic file icon when no thumbnail exists.
- Show the file name, file size, and optional source label.
- Expose optional download and delete callbacks through accessible icon buttons.
- Support a compact layout for in-message or conversation-feed rendering.
- Render nothing when the attachment collection is empty.

The component does not fetch files, upload files, generate thumbnails, or perform deletion and download itself. Those operations remain owned by the consuming feature, which supplies callbacks and presentation-ready data.

## Module Architecture

The module is a thin composition layer around shared UI primitives from the OpenFrame frontend core library.

```mermaid
flowchart TD
    Consumer["Ticket Surface"] --> List["TicketAttachmentsList"]
    List --> Row["Attachment Row"]
    Row --> Avatar["SquareAvatar"]
    Row --> FileIcon["FileIcon"]
    Row --> Button["Button"]
    List --> Styles["cn Utility"]
    Consumer --> Data["TicketAttachment Data"]
    Consumer --> Actions["Download and Delete Callbacks"]
```

### Runtime Ownership

The implementation is defined in the OpenFrame frontend core library rather than in the application repository. The application consumes that library through the pinned npm preview artifact shown in the repository ecosystem facts:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Source repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

The component therefore contributes reusable UI behavior to application surfaces such as ticket detail views and conversation messages without owning ticket-domain state.

## Public Data Model

### Ticket Attachment

`TicketAttachment` describes the data and actions required for one rendered row.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable React key for the attachment row. It should uniquely identify the attachment within the list. |
| `fileName` | `string` | Yes | Display name of the file. It is truncated visually when it exceeds the available width, while the full value remains available through the title attribute. |
| `fileSize` | `string` | Yes | Preformatted size text shown below the file name when non-empty. |
| `thumbnailSrc` | `string` | No | Image source used by `SquareAvatar` when a thumbnail is available. |
| `sourceLabel` | `string` | No | Additional origin text, such as `Added from chat`, displayed beside the file size. |
| `onDownload` | `() => void` | No | Callback that enables the download button for the attachment. |
| `onDelete` | `() => void` | No | Callback that enables the delete button for the attachment. |

The component treats `fileSize` and `sourceLabel` as presentation strings. Formatting, localization, authorization, and network behavior are expected to happen before the data reaches the list.

### Ticket Attachments List Props

`TicketAttachmentsListProps` controls the collection and overall presentation.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `attachments` | `TicketAttachment[]` | Required | Attachments to render, in the order supplied by the consumer. |
| `className` | `string` | None | Additional class names applied to the outer list container. |
| `size` | `'default' \| 'compact'` | `'default'` | Selects the roomier full-row layout or the reduced conversation-feed layout. |

## Rendering Behavior

The component follows a simple set of deterministic rendering rules.

```mermaid
flowchart TD
    Start["Receive Props"] --> Empty{{"Attachments Empty?"}}
    Empty -->|"Yes"| Nothing["Render Nothing"]
    Empty -->|"No"| Size["Resolve Size Mode"]
    Size --> Rows["Map Attachments to Rows"]
    Rows --> Thumb{{"Thumbnail Available?"}}
    Thumb -->|"Yes"| Image["Render SquareAvatar"]
    Thumb -->|"No"| Generic["Render Generic File Icon"]
    Image --> Meta["Render Name and Metadata"]
    Generic --> Meta
    Meta --> Delete{{"Delete Callback Set?"}}
    Delete -->|"Yes"| DeleteButton["Render Delete Button"]
    Delete -->|"No"| Download
    DeleteButton --> Download{{"Download Callback Set?"}}
    Download -->|"Yes"| DownloadButton["Render Download Button"]
    Download -->|"No"| Finish["Finish Row"]
    DownloadButton --> Finish
```

### Empty State

When `attachments.length` is zero, the component returns `null`. It does not render an empty container, placeholder message, or loading state. A parent component must provide any desired empty, loading, or error presentation.

### List Container

For a non-empty collection, the component renders one outer container with:

- Hidden overflow.
- Rounded corners.
- An OpenFrame border color.
- Any additional `className` supplied by the consumer.

Each attachment is rendered as a child row. Rows are separated by a bottom border except for the final row.

### Attachment Preview

The row chooses its leading visual based on `thumbnailSrc`:

1. When `thumbnailSrc` is truthy, `SquareAvatar` renders the thumbnail with the file name as its alternative text.
2. Otherwise, the component renders a bordered square containing `FileIcon`.

The preview uses the compact dimensions in compact mode and larger dimensions in the default mode.

### File Metadata

The file name is rendered as a single truncated line. The full name is assigned to the element title so users can inspect names that do not fit in the available width.

A second metadata line is rendered only when either `fileSize` or `sourceLabel` is truthy. Non-empty values are joined with a centered dot separator. This means the component avoids an empty metadata row while preserving both values when present.

### Action Buttons

Actions are conditional and independent:

- `onDelete` renders a danger-toned bare icon button before the download button.
- `onDownload` renders a bare icon button after the delete button.
- If neither callback is supplied, no action controls are rendered.

Both buttons use `type="button"` to avoid accidentally submitting a surrounding form. Their accessible names include the operation and the file name, for example, `Delete report.pdf` or `Download report.pdf`.

## Size Modes

The `size` prop controls spacing and visual density without changing the data or action model.

| Concern | Default | Compact |
| --- | --- | --- |
| Row spacing | Larger gap and padding | Reduced gap and padding |
| Preview | Medium-sized thumbnail or icon container | Small-sized thumbnail or icon container |
| File name typography | `text-h4` | `text-h5` |
| Intended surface | Ticket detail and other full-width layouts | In-message ticket conversation feed |

The compact mode is an explicit presentation choice. It does not alter callback behavior, ordering, metadata rules, or accessibility labels.

## Component Interaction Flow

The consuming surface owns the attachment state and passes action handlers into the list. The list invokes those handlers only after the user activates the corresponding button.

```mermaid
sequenceDiagram
    participant Surface as Ticket Surface
    participant List as Attachments List
    participant User as User
    participant Service as Ticket Action Service

    Surface->>List: Pass attachments and callbacks
    List-->>Surface: Render attachment rows
    User->>List: Select download or delete
    List->>Surface: Invoke attachment callback
    Surface->>Service: Perform authorized ticket action
    Service-->>Surface: Return action result
    Surface->>List: Re-render updated attachment data
```

This separation keeps the component reusable. The list has no knowledge of the underlying API, cache, mutation library, authorization policy, or notification system.

## Data and Action Flow

The component's data flow is unidirectional:

```mermaid
flowchart LR
    Source["Ticket Data Source"] --> Normalize["Consumer Normalization"]
    Normalize --> Props["TicketAttachment Props"]
    Props --> Render["Rendered Attachment List"]
    Render --> Interaction["User Interaction"]
    Interaction --> Callback["Consumer Callback"]
    Callback --> Mutation["Domain Mutation or Download"]
    Mutation --> Refresh["Updated Consumer State"]
    Refresh --> Props
```

The list itself is stateless. The attachment array supplied by the consumer is the source of truth for what is visible. To remove an attachment after deletion, the consumer must update that array and render the component again.

## Dependency Roles

The module imports a small set of shared primitives from the OpenFrame frontend core library.

| Dependency | Role in Ui Ticket Attachments List |
| --- | --- |
| `cn` | Combines base and conditional class names, including compact-mode and row-separator classes. |
| `Download02Icon` | Identifies the download action visually. |
| `FileIcon` | Provides the fallback visual when no thumbnail is available. |
| `TrashIcon` | Identifies the optional delete action visually. |
| `Button` | Supplies shared button behavior, variants, sizing, and interaction styling. |
| `SquareAvatar` | Displays attachment thumbnails in a consistent square presentation. |

These dependencies are presentation primitives. No external service, router, store, or ticket API is called by the component.

## Accessibility Characteristics

The component includes several accessibility-oriented behaviors:

- Thumbnail images receive the attachment file name as alternative text.
- Download and delete controls use explicit `aria-label` values containing the file name.
- Action controls are buttons rather than clickable non-interactive containers.
- Action controls use `type="button"`, preventing accidental form submission.
- File names remain available through a title value even when visually truncated.
- Decorative or non-semantic layout styling does not replace the action controls' accessible names.

Consumers should still ensure that callback failures are communicated elsewhere, that file names are safe for the application's rendering pipeline, and that the surrounding section supplies an appropriate heading when needed.

## Lifecycle and State Boundaries

Ui Ticket Attachments List is a pure render-and-delegate component from the application's perspective:

1. The consumer obtains or derives attachment data.
2. The consumer maps that data to `TicketAttachment` objects.
3. The list renders the current array.
4. A user activates an available action.
5. The list invokes the callback supplied for that attachment.
6. The consumer performs the operation and updates its own state.
7. The list reflects the new array on the next render.

There is no internal attachment state, optimistic update, loading indicator, retry logic, or error boundary in this module. Those concerns belong in the consuming ticket or conversation feature.

## Integration Guidance

When integrating the component:

- Provide stable, unique `id` values rather than array indexes.
- Keep the attachment order meaningful before passing the array.
- Supply already formatted file-size text if the application has a common formatting policy.
- Provide `thumbnailSrc` only when the source is available and appropriate for the current user.
- Supply `onDownload` only when the consumer can perform the download action.
- Supply `onDelete` only when the current user and ticket state permit deletion.
- Use `size="compact"` for dense in-message presentations and leave the default for roomier ticket surfaces.
- Update the parent attachment array after successful mutations so the rendered list remains consistent with domain state.

## Failure and Edge Cases

The implementation handles the following cases directly:

- **No attachments:** returns `null`.
- **No thumbnail:** displays the generic file icon.
- **No file size and no source label:** omits the metadata line.
- **Only a source label:** displays the source label without a leading separator.
- **Only a file size:** displays the file size without a trailing separator.
- **No actions:** renders no action controls.
- **Both actions:** renders delete first and download second.
- **Long file name:** truncates visually while retaining the full name in the title and action labels.

The component does not validate attachment IDs, file-name content, callback success, thumbnail reachability, or file authorization. Those validations must occur at the data and feature boundaries.

## Testing Considerations

Tests for consumers or the shared component should verify behavior rather than implementation classes. Useful scenarios include:

- Empty arrays produce no visible list.
- Multiple attachments render in input order.
- The final row has no separator.
- Thumbnail and fallback-file presentations are selected correctly.
- File size and source label combinations produce the expected metadata.
- Delete appears before download when both callbacks are present.
- Missing callbacks omit their corresponding buttons.
- Compact mode applies the reduced presentation while preserving content and actions.
- Action buttons expose file-specific accessible names.
- Activating an action invokes the callback for the correct attachment.

## Summary

Ui Ticket Attachments List is a focused shared UI primitive for presenting ticket files. It converts a consumer-owned attachment array into an accessible, responsive list of rows, while delegating file operations and state management to the surrounding feature. Its key extension points are the `TicketAttachment` data model, optional action callbacks, the thumbnail fallback, and the default-versus-compact layout mode.
