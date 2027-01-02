# Chat Openframe Attachment Notes

## Overview

The Chat Openframe Attachment Notes module renders the status and validation messages beneath the OpenFrame composer attachment tray. It turns an `OpenFrameTraySummary` into a compact, accessible status region that explains why a send is blocked, which files were refused, which files will be omitted, and when sending can continue.

The component is implemented in the OpenFrame frontend core library and is consumed at runtime by this repository's web application. The source file is [`openframe-attachment-notes.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attachment-notes.tsx).

## Responsibilities

Chat Openframe Attachment Notes has a deliberately narrow presentation responsibility:

- Accept the already-derived attachment summary for the current composer tray.
- Render a general server notice before file-specific errors.
- Render one error line for each refused file, preserving the summary's order.
- Explain message file-limit and context-limit problems.
- Report upload or server-scanning progress.
- Report files that will be left out of the next message.
- Render nothing when there is no status to communicate.
- Expose the result as a polite live status region for assistive technologies.

It does not upload files, calculate token estimates, enforce limits, create messages, or decide which attachment state applies. Those responsibilities belong to the attachment state and utility layers that produce `OpenFrameTraySummary`.

## Package And Runtime Context

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. In this application, the artifact is consumed through the pinned package reference recorded for OpenFrame OSS Frontend. The component therefore sits at the UI boundary between attachment-state derivation and the OpenFrame composer.

The surrounding attachment feature includes the attachment button, counter, tile, tray, drop overlay, message attachment renderer, attachment hooks, and attachment utilities. Chat Openframe Attachment Notes complements those pieces by presenting non-tile status information rather than managing the attachment lifecycle.

## Architecture Overview

```mermaid
flowchart TD
    AttachmentState["Attachment state and validation"] --> Summary["OpenFrameTraySummary"]
    Summary --> Notes["OpenFrameAttachmentNotes"]
    Notes --> Notice["General notice"]
    Notes --> FileErrors["Per-file error notes"]
    Notes --> Limits["Message and context limits"]
    Notes --> Progress["Upload and scanning progress"]
    Notes --> Omitted["Files left out notice"]
    Notes --> LiveRegion["Polite accessible status region"]
```

The summary is the component's boundary. By the time data reaches Chat Openframe Attachment Notes, attachment rules have already been interpreted into display-ready strings and records.

## Component API

### OpenFrameAttachmentNotesProps

`OpenFrameAttachmentNotesProps` contains two properties:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `summary` | `OpenFrameTraySummary` | Yes | Derived counts, notices, and display messages for the current attachment tray. |
| `className` | `string` | No | Additional CSS classes merged with the component's default layout classes. |

### OpenFrameTraySummary Inputs

The component reads the following fields from `OpenFrameTraySummary`:

| Field | Type | Rendering Role |
| --- | --- | --- |
| `notice` | `string \| null` | General server refusal or send notice, rendered first. |
| `errorNotes` | `{ id: string; name: string; text: string }[]` | Refused-file messages rendered in tray order. |
| `overMessageLimitNote` | `string \| null` | Message file-limit explanation. |
| `overContextNote` | `string \| null` | Context-capacity explanation, including optional token estimates prepared upstream. |
| `pendingNote` | `string \| null` | Upload or server-scanning progress message. |
| `leftOutNote` | `string \| null` | Explanation that refused files will not be sent. |

The summary also contains counts and estimates such as `messageCount`, `chatCount`, `pendingCount`, `erroredCount`, `sendBlocked`, and `stagedTokens`. The notes component does not render those fields directly; they are used upstream to derive the display strings above.

## Rendering Order

The component renders messages in a stable order so the most important blocking reason appears first:

1. `notice`, when present.
2. Each entry in `errorNotes`, in array order.
3. `overMessageLimitNote`, when present.
4. `overContextNote`, when present.
5. `pendingNote`, when present.
6. `leftOutNote`, when present.

This ordering separates causes and consequences. A server refusal is shown before individual file details, hard limits appear before asynchronous progress, and the left-out summary appears last.

## Rendering And Styling

The component returns a vertical `div` with the following behavior:

- `role="status"` identifies the content as a status update.
- `aria-live="polite"` allows updates to be announced without interrupting the user's current interaction.
- `data-testid="openframe-attachment-notes"` provides a stable test hook.
- The default classes create a vertical layout with the design-system spacing token `--spacing-system-xxs` and the `text-h6` typography style.
- The optional `className` is merged through the shared `cn` utility.
- Error and blocking messages use the `text-ods-error` color.
- File names use `text-ods-text-primary` so the name remains visually distinct from its error text.
- Pending and omitted-file messages use `text-ods-text-secondary` because they are informational rather than direct errors.
- Notice and per-file paragraphs use `min-w-0` and `break-words` to prevent long file names or server messages from overflowing the composer.

Each message is a paragraph with reset margin classes. Refused-file rows use `note.id` as their React key, so the identifier supplied by the summary must be stable and unique among visible error notes.

## Data Flow

```mermaid
sequenceDiagram
    participant Picker as Attachment picker
    participant State as Attachment state
    participant Summary as Summary builder
    participant Notes as Notes component
    participant User as Composer user
    Picker->>State: Add, remove, upload, or scan files
    State->>Summary: Derive counts, limits, and display notes
    Summary->>Notes: Pass OpenFrameTraySummary
    Notes->>Notes: Check whether any note exists
    alt At least one note exists
        Notes-->>User: Render ordered status messages
    else No note exists
        Notes-->>User: Render no element
    end
```

The component is intentionally stateless. A change in upload state, server validation, file selection, or context estimation causes the owner to produce a new summary. React then re-renders the notes from that summary.

## Decision Logic

The component uses a single empty-state guard. It returns `null` when all of the following are true:

- `notice` is absent.
- `errorNotes` is empty.
- `pendingNote` is absent.
- `leftOutNote` is absent.
- `overContextNote` is absent.
- `overMessageLimitNote` is absent.

When any one of these values is present, the status container is rendered. This prevents an empty status region from taking up space beneath the composer and avoids announcing an empty update to assistive technology.

```mermaid
flowchart TD
    Start["Receive summary"] --> HasNotice{{"Any notice or note?"}}
    HasNotice -->|"No"| Empty["Return null"]
    HasNotice -->|"Yes"| Render["Render status container"]
    Render --> General["Render general notice"]
    General --> Errors["Render refused-file notes"]
    Errors --> MessageLimit["Render message-limit note"]
    MessageLimit --> ContextLimit["Render context-limit note"]
    ContextLimit --> Pending["Render pending note"]
    Pending --> LeftOut["Render left-out note"]
```

## Message Categories

### General Notice

`notice` represents the server's explanation for a refused send when a more specific attachment tile does not already display that explanation. It is rendered before all other messages and uses the error color.

A common example is a statement that the files do not fit within the remaining chat context. The component does not construct or translate this text; it displays the supplied value.

### Refused-File Notes

Each `errorNotes` entry produces one paragraph. The file name is rendered in primary text, followed by the supplied explanation in error text. Typical explanations include a file-size refusal such as a file being larger than the supported limit.

The list is rendered with `map`, so the component supports any number of refused files and preserves the order chosen by the summary builder.

### Message File Limit

`overMessageLimitNote` explains that the staged message contains more files than the message is allowed to carry. This can occur when files returned from a failed send remain beside newer selections. The note tells the user that files must be removed before sending can proceed.

### Context Limit

`overContextNote` explains that the staged files require more model context than remains available. The upstream summary builder can include token estimates for profiles that expose them, such as Mingo, or provide a text-only explanation for profiles that do not, such as Fae.

### Pending Upload Or Scan

`pendingNote` communicates that sending is waiting for files to finish uploading or being scanned. The summary may distinguish ordinary upload progress from server scanning, but the notes component treats both as display-ready text.

### Files Left Out

`leftOutNote` communicates that refused files remain selected but will not be included in the outgoing message. It is rendered after the error and limit messages so the consequence is visible after the reasons.

## Relationship To Neighboring Attachment Components

The module tree identifies several neighboring components in the same chat attachment surface:

- The attachment button starts file selection.
- The attachment counter summarizes attachment counts.
- The attachment tile presents an individual staged file.
- The attachment tray arranges staged files and their controls.
- The drop overlay handles drag-and-drop presentation.
- The message attachments component renders attachments after they become part of a chat message.
- Attachment hooks manage staged files, previews, upload state, polling, and file intake.
- Attachment validation and view utilities derive the display summary consumed here.

Chat Openframe Attachment Notes should remain focused on status prose. Changes to selection, upload, removal, preview, or message rendering should be implemented in the corresponding neighboring layer, with this component receiving the resulting summary.

```mermaid
flowchart LR
    AddButton["Attach button"] --> Tray["Attachment tray"]
    DropOverlay["Drop overlay"] --> Tray
    Tray --> Tile["Attachment tiles"]
    Tray --> Notes["Attachment notes"]
    Hooks["Attachment hooks"] --> Tray
    Hooks --> Notes
    Validation["Validation and view utilities"] --> Notes
    Tray --> Composer["Chat composer"]
    Composer --> Message["Chat message attachments"]
```

## Accessibility Behavior

The status region is designed for incremental updates:

- `role="status"` communicates that the content is a non-interactive status message.
- `aria-live="polite"` avoids interrupting typing or other active work.
- The component is omitted entirely when there is no message.
- Text is rendered as normal paragraphs, preserving readable separation between multiple notices.
- Long messages and file names wrap rather than forcing horizontal overflow.

Because the component does not own focus or user actions, it should not be changed into an assertive alert without a product-level accessibility decision. Refusals and upload progress are important, but they are not necessarily urgent enough to interrupt the user's current task.

## Testing Considerations

Tests for this module should verify the observable contract rather than implementation details:

- No status element is rendered for an entirely empty summary.
- A general notice appears before all other message categories.
- Every refused-file note is rendered with its file name and text.
- Refused-file order matches the order of `errorNotes`.
- Message-limit and context-limit notes are both rendered when supplied.
- Pending and left-out notes use their respective supplied text.
- Multiple notes share the `openframe-attachment-notes` status container.
- The optional class name is present alongside the default classes.
- Long file names remain in the same paragraph as their corresponding error text.

A useful fixture should vary one summary field at a time, then include a combined summary to verify ordering. Since the component receives display-ready strings, tests should not duplicate the limit-calculation rules owned by the summary builder.

## Extension Guidance

When extending the component:

1. Add or update the summary field in the attachment view layer first.
2. Define the message's precedence relative to existing categories.
3. Decide whether the message is an error, blocking explanation, or informational status.
4. Preserve the empty-state guard so no empty live region is mounted.
5. Preserve stable keys for repeated file notes.
6. Keep user actions and state transitions outside this presentation component.
7. Update accessibility and rendering-order tests with the new category.

Avoid deriving counts, token estimates, file limits, or server status inside the component. Keeping those calculations upstream ensures that Mingo and Fae can provide different wording without coupling the renderer to profile-specific policy.

## Source Reference

- [OpenFrame Attachment Notes source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attachment-notes.tsx)
