# Chat Approval Batch Message

## Overview

The Chat Approval Batch Message module renders approval requests produced during an OpenFrame chat flow. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. A batch may contain one gated tool call or several calls that must be resolved together.

The module provides two presentation modes:

- **Admin mode** shows tool icons, command summaries, expandable arguments and results, policy-review details, escalation alerts, execution progress, explanations, and approval controls.
- **Client mode** shows only backend-generated human-readable titles, approval status, notices, and the approval controls. Commands, scripts, arguments, results, and execution icons are intentionally hidden.

The component is presentational. Its consumer supplies the batch data, current status, optional execution state, and callbacks that submit approval or rejection decisions.

## Architecture Overview

```mermaid
flowchart TD
    BatchData["Approval Batch Data"] --> Message["Approval Batch Message"]
    Message --> Loading["Loading State"]
    Message --> Admin["Admin Presentation"]
    Message --> Client["Client Presentation"]
    Admin --> Rows["Tool Call Rows"]
    Admin --> Footer["Explanation and Status Footer"]
    Admin --> Actions["Approval Batch Actions"]
    Client --> ClientTitles["Human Readable Titles"]
    Client --> ClientStatus["Status and Notices"]
    Client --> Actions
    Rows --> Policy["Policy Review and Escalation"]
    Rows --> Execution["Execution Status"]
    Actions --> Host["Chat Host Extensions"]
    Actions --> Decision["Approve or Reject Callback"]
```

## Package and Source

The primary implementation is the `approval-batch-message.tsx` file in the OpenFrame OSS Library. The application uses the published frontend-core artifact rather than defining this component locally.

[View the Approval Batch Message source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/approval-batch-message.tsx)

A related UI contract, `ReopenTicketModalProps`, is defined by the library's ticket modal component. It is included in this module's core component inventory but is not rendered by `ApprovalBatchMessage`.

[View the Reopen Ticket Modal source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/reopen-ticket-modal.tsx)

## Component Responsibilities

### Approval Batch Message

`ApprovalBatchMessage` is the top-level forwarded-ref component. It coordinates:

- Loading and loaded rendering.
- Admin and client variants.
- Batch-level expansion state, with at most one tool-call row expanded at a time.
- Approval input state supplied by host-specific editors.
- Confirmation-name input for destructive or server-marked operations.
- Approval, rejection, standing-rule, and execution-state presentation.
- Footer visibility and escalation-alert ownership.

The component treats `data: null` or an active loading scope as a loading state. Once data is available, it derives explanations, notices, editable calls, rule scopes, and confirmation requirements from the batch.

### Approval Batch Message Props

`ApprovalBatchMessageProps` extends HTML div attributes and includes the following important inputs:

| Prop | Purpose |
| --- | --- |
| `data` | `ApprovalBatchData`, or `null` while the batch is being read. |
| `status` | Approval lifecycle status. Defaults to `pending`. |
| `answerPending` | Keeps controls inert while the server processes a submitted answer. |
| `onApprove` | Receives the request ID and optional approval options. |
| `onReject` | Receives the request ID. |
| `maxBodyHeight` | Enables an internally scrolling admin body while keeping the footer visible. |
| `resolvedByName` | Names the user who resolved the request. |
| `approvedRuleScope` | Indicates whether an approval applies to the current chat or always. |
| `showExecutionStatus` | Controls per-tool execution icons. Defaults to `true`. |
| `variant` | Selects `admin` or `client`; defaults to `admin`. |
| `showFooterActions` | Lets a host own the action row while retaining explanation content. |
| `showEscalationAlerts` | Lets a host own policy escalation bands. Defaults to `true`. |

`assistantType` is accepted for renderer parity, but the implementation deliberately ignores it for styling. The visual mode is controlled by `variant`, so an administrator viewing a client-oriented dialog still receives the full admin block when requested.

### Approval Status Tag

`ApprovalStatusTag` maps approval outcomes to accessible status lines:

- `approving` → **Approving** with a working tone.
- `approved` → **Approved**, optionally including the resolver name.
- `cancelled` → **Canceled**.
- `rejected` → **Rejected**.
- `failed` → **Failed**.
- `unknown` → **Outcome unknown**.
- Any other value → no tag.

The `inlineResolver` option determines whether the resolver is included in the same pill or rendered as a separate muted label by the footer.

### Approval Waiting Line

`ApprovalWaitingLine` centralizes the pending copy, **Waiting for you**, and renders it using the waiting status-line tone. Keeping this phrase in one component ensures consistent wording across the loaded and loading presentations.

### Approval Foot Status

`ApprovalFootStatus` is a single atomic live region. It exposes the current approval state and notices with `role="status"` and `aria-atomic="true"`, allowing assistive technology to read a complete state change rather than isolated fragments.

For approved requests it can additionally show `for this chat` for a session rule or `always` for a persistent rule. Resolver names are shown beside the status unless inline resolver mode is selected.

### Reopen Ticket Modal Props

`ReopenTicketModalProps` describes a separate, presentational ticket-reopening dialog contract. It requires open/close handlers, ticket text, status options, assignee options, and an `onConfirm` callback. It supports loading and server-side assignee search, optional initial selections, and a capped optional reason. The modal validates that both status and assignee are selected before confirmation and trims the reason before passing it to the consumer.

It does not participate in the approval-batch rendering path and should be documented with the ticket modal that consumes it when ticket workflows are being described.

## Admin Rendering Flow

```mermaid
flowchart TD
    Start["Render Approval Batch Message"] --> Scope{{"Loading scope or no data?"}}
    Scope -->|"Yes"| Loading["Render Approval Batch Loading"]
    Scope -->|"No"| Derive["Derive explanations, notices, inputs, and rules"]
    Derive --> Rows["Render one Tool Call Row per call"]
    Rows --> Expand{{"Row expanded?"}}
    Expand -->|"Yes"| Details["Show host details, arguments, policy rows, and result"]
    Expand -->|"No"| Header["Show command summary and chevron"]
    Details --> Footer["Render explanations and footer"]
    Header --> Footer
    Footer --> Pending{{"Pending or answer pending?"}}
    Pending -->|"Yes"| Controls["Render input slots and Approve or Reject"]
    Pending -->|"No"| Status["Render resolved status and notices"]
```

### Tool Call Rows

`ToolCallRow` is admin-only. It selects a tool type, obtains host-specific details through `useChatHostExtensions`, and falls back to generic command and argument rendering when the host does not handle the tool.

The row header is always actionable and exposes `aria-expanded`. Its expandable body may contain:

- Host-rendered details.
- Non-sensitive arguments.
- Policy-review rows.
- A completed execution result.

Arguments used for command bodies or confirmation fields are excluded from the generic argument list. Null, undefined, and empty-string values are also omitted.

### Execution Status

The execution icon is derived from both the batch status and per-call execution state:

- Pending escalations show a warning icon.
- Approved or approving calls without a terminal result show a dots loader.
- Executing calls show a dots loader.
- Successful completed calls show a green check.
- Failed calls show a red cross.
- Unknown outcomes avoid displaying a failure icon unless the execution explicitly reports failure.
- A failed batch without an execution record does not imply that a call ran or failed.

Notifications can disable these icons with `showExecutionStatus={false}` because notifications may not have live execution state.

## Client Rendering Flow

The client variant intentionally reduces disclosure. It extracts each call's explanation, falling back to its title, and renders those strings as plain text. It never renders command previews, scripts, arguments, result bodies, expansion controls, tool icons, or execution icons.

```mermaid
sequenceDiagram
    participant Host as "Chat Host"
    participant Message as "Approval Batch Message"
    participant User as "Client User"
    participant Server as "Approval Server"

    Host->>Message: Provide batch data and pending status
    Message->>User: Show title, Waiting for you, and actions
    User->>Message: Select Approve or Reject
    Message->>Server: Invoke supplied approval callback
    Server-->>Host: Return approval outcome
    Host->>Message: Update status and resolver details
    Message->>User: Show resolved status and notices
```

## Approval Controls and State

The action row is delegated to `ApprovalBatchActions`. The message supplies the request ID, editable calls, collected input values, available standing-approval scopes, confirmation names, processing state, and callbacks.

Controls remain visible while `status` is `pending` or `answerPending` is true. During `answerPending`, the controls are inert so a second click cannot move the request while the server outcome is unresolved. Host-owned surfaces can set `showFooterActions` to `false`; the message still supports explanations and status content without duplicating the host's action row.

Calls handled by a host approval editor receive an `ApprovalInputSlot`. Approval is disabled until the editor reports the required input. Calls that require a name confirmation receive an `ApprovalConfirmationField`; the typed name is passed through the action component rather than directly submitted by the message.

## Notices and Explanation Text

The message keeps two kinds of explanatory text separate:

1. **Call explanations** are rendered as footer bullets in admin mode and as client-facing titles in client mode.
2. **Execution notices** are derived from refused or unknown outcomes. The result text is shown without markdown record-link syntax, and when several distinct notices exist, relevant call titles are prefixed to preserve attribution.

Record links in explanations are converted to their visible link text before being placed in the plain-text card. This prevents raw `record://` URLs from appearing in the approval footer.

## Accessibility and Disclosure Guarantees

- The approval footer is one atomic live region.
- Pending status uses a stable waiting phrase mounted with the card.
- Row buttons expose their expanded state through `aria-expanded`.
- Failure and completion icons include accessible labels; decorative escalation icons are hidden from assistive technology because the escalation band supplies the words.
- Client mode is a disclosure boundary: operational commands and outputs are not rendered.
- Loading controls are visual placeholders with `aria-hidden`, preventing skeleton text from being announced as real approval content.

## Integration Notes

The module depends on shared frontend-core contracts for approval batch data, tool-call execution state, policy review, chat host extensions, and approval options. Runtime transport and persistence remain outside this component. The surrounding chat engine and stream-processing layers provide the batch and later update its status; this component only renders the supplied snapshot and invokes callbacks.

The repository consumes the frontend-core package at the pinned preview version recorded by the ecosystem metadata:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

For deployment and chat transport behavior, refer to the owning application and platform documentation rather than assuming this presentational component owns those concerns.

## Testing and Maintenance Guidance

When changing this module, verify at least these scenarios:

- Null data and loading-scope rendering in both variants.
- Pending, approving, approved, rejected, canceled, failed, and unknown statuses.
- A multi-call batch with one expanded row.
- Refused and unknown execution notices, including duplicate result text.
- Host-rendered tool details versus generic arguments and results.
- Policy escalation visibility and host-owned escalation rendering.
- `answerPending` preventing duplicate decisions.
- Session and persistent approval rule labels.
- Destructive confirmation-name requirements.
- Client disclosure: no command, argument, result, or execution detail leaks into the client card.
- Screen-reader announcements for status changes and labeled result icons.
