# Chat Openframe Attachment Notes

The Chat Openframe Attachment Notes module renders the explanatory status messages beneath the OpenFrame composer attachment tray. It translates an `OpenFrameTraySummary` into a compact, accessible status region that explains why sending is blocked, which files were refused, what exceeds a limit, and when sending becomes available again.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application. The package version recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose And Scope

`OpenFrameAttachmentNotes` is a presentation component. It does not upload files, calculate limits, poll scan status, or decide whether a send is valid. Those responsibilities are completed upstream and represented by the `OpenFrameTraySummary` value supplied through the component's `summary` prop.

The component is responsible for:

- Suppressing the notes region when there is no message to display.
- Showing a server-level refusal before file-level errors.
- Showing one refused-file note per error, in the order supplied.
- Showing message-limit and context-limit explanations.
- Showing pending-upload or pending-scan status.
- Showing the number of refused files left out of the next message.
- Providing a polite live region for assistive technology.
- Applying optional caller styling without changing the component's semantic structure.

## Architecture Overview

The component sits at the display edge of the attachment flow. Attachment selection, upload, scanning, validation, and summary construction happen before rendering. The notes component consumes only the resulting summary and emits ordinary paragraph content.

```mermaid
flowchart LR
    Composer["OpenFrame Composer"] --> Tray["Attachment Tray"]
    Tray --> Summary["OpenFrameTraySummary"]
    Summary --> Notes["OpenFrameAttachmentNotes"]
    Notes --> Status["Polite Status Region"]
    Summary --> Send["Send Availability"]
```

### Runtime Context

The shared library supplies the component and its attachment-domain types. The application supplies the summary at runtime, normally alongside the attachment tray and composer controls. The notes component has no direct dependency on a network client or storage layer.

```mermaid
flowchart TD
    Library["OpenFrame Frontend Core Library"] --> Component["OpenFrameAttachmentNotes"]
    Application["Web Application"] --> Props["summary and className"]
    Props --> Component
    Component --> Markup["Status Markup"]
    Markup --> User["Technician or Client"]
```

## Core Components

### OpenFrameAttachmentNotes

`OpenFrameAttachmentNotes` is a client-side React component that renders the notes container and its messages.

Its behavior is deliberately deterministic:

1. Destructure the display fields from `summary`.
2. Return `null` when every display field is empty.
3. Render a `div` with `role="status"` and `aria-live="polite"`.
4. Render messages in a fixed semantic order.
5. Use the supplied `className` as an additional class on the container.

The component does not mutate the summary and does not maintain local state.

### OpenFrameAttachmentNotesProps

The public props interface contains two fields:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `summary` | `OpenFrameTraySummary` | Yes | Aggregated attachment status and explanatory copy. |
| `className` | `string` | No | Additional classes applied to the outer status container. |

The summary type comes from the shared attachment-view utilities in `openframe-frontend-core`.

## Summary Contract

`OpenFrameTraySummary` supplies both counts and preformatted notes. The notes component uses the following fields:

| Field | Type | Used By The Component |
| --- | --- | --- |
| `notice` | `string \| null` | Server-level refusal shown first. |
| `errorNotes` | `{ id: string; name: string; text: string }[]` | One paragraph for each refused file. |
| `overMessageLimitNote` | `string \| null` | Message file-limit explanation. |
| `overContextNote` | `string \| null` | Remaining-context explanation. |
| `pendingNote` | `string \| null` | Uploading or scanning progress explanation. |
| `leftOutNote` | `string \| null` | Refused files that will not be sent. |

The summary also contains operational fields such as `messageCount`, `chatCount`, `counter`, `pendingCount`, `erroredCount`, `sendBlocked`, and `stagedTokens`. Those fields are useful to the surrounding attachment experience but are not read directly by `OpenFrameAttachmentNotes`.

### Summary Construction And Presentation

The separation between summary construction and presentation keeps policy decisions out of the rendering component.

```mermaid
flowchart TD
    Files["Staged Attachment Items"] --> Validation["Validation and Server Results"]
    Validation --> Counts["Counts and Token Estimates"]
    Counts --> Copy["Preformatted Notes"]
    Copy --> Summary["OpenFrameTraySummary"]
    Summary --> Notes["OpenFrameAttachmentNotes"]
    Notes --> Paragraphs["Status Paragraphs"]
```

## Rendering Order

When multiple conditions are present, the component preserves this order:

1. `notice`
2. Each entry in `errorNotes`
3. `overMessageLimitNote`
4. `overContextNote`
5. `pendingNote`
6. `leftOutNote`

This ordering places the most direct server refusal first, followed by file-specific reasons, blocking limits, transient progress, and finally the consequence that refused files will be excluded.

The order is implemented by separate conditional expressions rather than by sorting or deduplicating values. Callers should therefore provide `errorNotes` in the intended tray order and use stable, unique `id` values.

## Message Presentation

### Server Notice

The `notice` paragraph uses the error text color and wraps long content with `break-words`. It is intended for a refusal that applies to the send as a whole, such as files not fitting the remaining chat context.

### File Error Notes

Each `errorNotes` entry becomes a paragraph. The file name is rendered in the primary text color, while the explanatory text uses the error color. The entry's `id` is used as the React key.

This produces a readable pattern such as:

```text
report.pdf Larger than 20 MB
```

The component does not generate or escape the note text itself; upstream code owns the copy and data normalization.

### Limit Notes

`overMessageLimitNote` and `overContextNote` are rendered as error paragraphs. They communicate blocking conditions that require the user to remove or change attachments before sending.

### Pending Note

`pendingNote` uses the secondary text color rather than the error color. It can describe an upload that is still in progress or a server-side scan that is still running.

### Left-Out Note

`leftOutNote` also uses the secondary text color. It explains that refused files remain staged but will not be included in the next message.

## Empty-State Behavior

The component returns `null` when all of the following are absent:

- `notice`
- Any `errorNotes`
- `pendingNote`
- `leftOutNote`
- `overContextNote`
- `overMessageLimitNote`

This avoids an empty status container and prevents unnecessary live-region announcements. An empty `errorNotes` array is treated as no file-level message.

```mermaid
flowchart TD
    Start["Receive Summary"] --> HasText{{"Any Note Present?"}}
    HasText -->|"No"| Hidden["Render Nothing"]
    HasText -->|"Yes"| Region["Render Status Region"]
    Region --> Ordered["Render Notes in Fixed Order"]
```

## Accessibility Behavior

The outer container uses:

- `role="status"` to identify the content as a status message.
- `aria-live="polite"` so updates are announced without interrupting an active interaction.
- `data-testid="openframe-attachment-notes"` for reliable automated test selection.

Each note is a paragraph, preserving a simple reading order. File-specific entries keep the file name and reason in the same paragraph, which lets assistive technology announce the relationship naturally.

The component does not add an accessible name because the status role is intended to announce its changing content. It also does not render an assertive live region; upload and validation feedback should not interrupt the user.

## Styling And Layout

The outer element combines the optional caller class with a base layout through the shared `cn` utility. Its base classes provide:

- A vertical flex layout.
- A small, design-token-based gap between messages.
- The `text-h6` typography treatment.

Error messages use `text-ods-error`. Pending and left-out messages use `text-ods-text-secondary`. File names inside error notes use `text-ods-text-primary`.

The individual paragraphs reset default margins with `m-0`, allow narrow layouts with `min-w-0`, and wrap long words with `break-words` where appropriate. The limit, pending, and left-out notes intentionally use the narrower class set defined by the implementation.

## Component Interaction

The notes component is typically placed after or beneath the attachment tray. The tray presents individual files, while the notes explain aggregate conditions that are not fully represented by a tile.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Composer as "OpenFrame Composer"
    participant Summary as "Attachment Summary"
    participant Notes as "Attachment Notes"
    User->>Composer: "Selects or sends files"
    Composer->>Summary: "Collects validation and upload state"
    Summary-->>Composer: "Returns OpenFrameTraySummary"
    Composer->>Notes: "Passes summary"
    Notes-->>User: "Announces current attachment status"
```

## State Coverage

The component supports these observable combinations:

| State | Visible Output |
| --- | --- |
| No notes | Nothing is mounted. |
| Server refusal only | One error-colored notice. |
| Refused files | One error paragraph per refused file. |
| Message file limit exceeded | An error-colored message-limit note. |
| Context limit exceeded | An error-colored context note. |
| Files uploading or scanning | A secondary-colored pending note. |
| Refused files remain staged | A secondary-colored left-out note. |
| Multiple conditions | All present notes, rendered in the documented order. |

The component does not infer precedence by itself. If several fields are present, they all render; the fixed order is the only coordination performed here.

## Integration Guidance

When integrating the component:

1. Build or obtain an `OpenFrameTraySummary` from the attachment-view layer.
2. Pass the same summary used to determine send availability so the explanation matches the control state.
3. Preserve stable `id` values for entries in `errorNotes`.
4. Keep user-facing text in the summary builder or profile-specific logic, not in the presentation component.
5. Mount the component near the attachment tray so status updates are visually and semantically associated with the files.
6. Avoid adding a second live region for the same conditions unless the surrounding composer has a distinct accessibility purpose.

A minimal usage shape is:

```tsx
<OpenFrameAttachmentNotes summary={summary} className="optional-layout-class" />
```

The component is intentionally suitable for both Mingo and Fae attachment experiences because profile-specific wording and token-estimate policy are resolved before the summary reaches it.

## Error Handling And Boundary Conditions

The component assumes that `summary` is a valid object and that `errorNotes` is an array. It does not catch rendering errors or repair malformed entries. In particular:

- A missing or unstable `id` can cause React key warnings.
- Empty strings are treated as absent by the conditional checks.
- Whitespace-only strings are still truthy and will render.
- Duplicate error entries are not removed.
- Long file names and note text rely on the supplied wrapping classes.
- The component does not display numeric counts unless those counts have already been formatted into one of the note fields.

## Testing Considerations

Tests should verify behavior through the public props and stable test identifier rather than implementation details.

Recommended cases include:

- A completely empty summary renders no notes container.
- A notice renders first.
- Multiple file errors preserve input order and display each file name.
- Message-limit and context-limit notes appear after file errors.
- Pending and left-out notes appear after blocking error notes.
- Error notes use error presentation while pending and left-out notes use secondary presentation.
- The container exposes `role="status"` and `aria-live="polite"`.
- The supplied `className` is preserved on the outer container.
- Long text remains in the DOM as one readable paragraph and can wrap.

## Dependency And Ownership

The implementation source is maintained in the shared OpenFrame frontend library:

[OpenFrame Attachment Notes Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-attachment-notes.tsx)

The source file defines both `OpenFrameAttachmentNotes` and `OpenFrameAttachmentNotesProps`. It imports the shared `cn` utility and the `OpenFrameTraySummary` type from the shared attachment-view utility. This repository consumes the compiled library artifact; changes to component behavior should therefore be coordinated with the library version used by the application.

## Design Summary

Chat Openframe Attachment Notes is a thin, deterministic presentation boundary for attachment feedback. The attachment system computes state and copy, the composer passes the resulting summary, and this component exposes that information in a stable visual and accessible order. Its small API, null-on-empty behavior, and lack of local state make it easy to reuse across OpenFrame chat surfaces while keeping upload and validation policy in the layers that own those concerns.
