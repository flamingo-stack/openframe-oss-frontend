# Settings Email To Ticket

The Settings Email To Ticket module provides the presentation, validation, and action orchestration used to configure mailbox-based ticket intake. It translates mailbox and forwarding-test states into accessible UI copy, validates block-list edits before submission, and lets technicians discard or release held email into the ticket workflow.

The module is implemented as application code under `apps/web/src/app/(app)/settings/email-to-ticket`. Its core responsibilities are split between action hooks and pure utility modules. The utilities keep server-facing enum values, user-facing labels, validation messages, and recovery guidance in one place so the mailbox screens remain consistent.

## Module Scope

The module covers four related workflows:

- **Mailbox presentation:** provider descriptions, forwarding instructions, receiving status, reply status, and relative timestamps.
- **Forwarding verification:** test-button labels, test status tags, check results, failure explanations, and provider-specific remediation.
- **Block-list editing:** row modeling, duplicate detection, server-field mapping, and add/remove change calculation.
- **Held email review:** reason tags, filters, notices, discard actions, and release-to-ticket actions.
- **Send As sign-in:** callback parsing, sign-in card state, provider-specific labels, alerts, and completion toasts.

## Architecture Overview

The module is a presentation-and-orchestration layer between mailbox GraphQL data and the settings UI. It does not own the mailbox persistence model. Instead, it sends the server-defined mutations, interprets typed responses, marks affected lists for refresh, and exposes deterministic display helpers to components.

```mermaid
flowchart LR
    mailbox_data["Mailbox GraphQL Data"] --> presentation["Presentation Utilities"]
    forwarding_data["Forwarding Test Data"] --> presentation
    held_data["Held Email Data"] --> actions["Held Email Actions"]
    form_rows["Mailbox Form Rows"] --> block_logic["Block List Validation and Diff"]
    presentation --> settings_ui["Settings Email To Ticket UI"]
    block_logic --> settings_ui
    actions --> api["GraphQL and API Endpoints"]
    api --> refresh["List Refresh Signals"]
    refresh --> settings_ui
```

## Component Responsibilities

### Mailbox Presentation

`mailbox-presentation.ts` is the central mapping layer for mailbox configuration screens.

- `MailboxProviderPresentation` combines the provider label, provider mark, radio description, forwarding instructions, and optional external provider guide.
- `MAILBOX_PROVIDER_ORDER` fixes the radio order to Microsoft 365 followed by Google Workspace.
- `receivingStateTag` maps receiving states to labels and tag variants. A mailbox can be waiting for a test email, not receiving, or receiving.
- `receivingStateLine` produces list-row copy based on the last email and last completed test.
- `receivingStateDetailLine` produces detail-card copy based on the last completed test.
- `replyStateLine` explains when email replies are unavailable because the mailbox is not connected or its sign-in can no longer send.

The presentation tables use exhaustive enum records. This means adding a schema enum requires an explicit label and presentation decision at compile time. Runtime fallback behavior still prevents an unknown server value from crashing the page: unknown states receive a neutral label or variant.

### Forwarding Test Presentation

`forwarding-test-presentation.ts` converts a forwarding-test run into status and recovery copy.

The state mapping is:

| State | Tag | Button Behavior |
| --- | --- | --- |
| `IDLE` | No tag | `Send Test Email` |
| `WAITING` | `Waiting for the test email` | `Send Again` after a prior run |
| `PASSED` | `Forwarding works` | `Send Again` |
| `FAILED` | `Forwarding failed` | `Send Again` |

Each test can expose three ordered checks:

1. Test email sent.
2. Came back through forwarding.
3. Original sender kept.

`forwardingTestChecks` sorts checks into this contract order and converts server results into `passed`, `failed`, or `unknown`. Unknown check kinds remain visible with their raw kind so newer server data is not silently discarded.

Failure presentation distinguishes between the setup page and the mailbox page. The setup page can refer to numbered provider instructions already visible beside the alert. The mailbox page instead names the forwarding rule, destination address, spam folder, or provider administration setting that should be checked.

Known failure branches include:

- A forwarding bounce, including Microsoft 365 status `5.7.520`.
- A suppressed support address after an earlier bounce.
- A missing returned message.
- Google confirmation succeeding without a subsequent forwarded message.
- A forwarded message losing the original sender.
- A failure reason newer than the current schema, which falls back to generic forwarding guidance.

```mermaid
flowchart TD
    test_run["Forwarding Test Run"] --> state["Read Test State"]
    state --> idle["Idle: no tag"]
    state --> waiting["Waiting: test email pending"]
    state --> passed["Passed: forwarding works"]
    state --> failed["Failed: build failure copy"]
    failed --> reason["Failure Reason"]
    reason --> bounce["Bounce and Delivery Report"]
    reason --> arrival["Nothing Arrived"]
    reason --> sender["Original Sender Lost"]
    reason --> google["Google Confirmation Without Email"]
    bounce --> context["Setup or Mailbox Context"]
    arrival --> context
    sender --> context
    google --> context
```

### Block-List Rows And Validation

`block-list-rows.ts` defines the form and stored-entry boundary.

- `StoredBlockListEntry` represents an entry returned by the server, including its stable identifier.
- `BlockListRow` represents a form row and optionally retains the stored entry from which it originated.
- `senderOf` trims surrounding whitespace and compares values case-insensitively.
- `blockListRowValue` trims the value sent for a row.
- `blockListValues` removes blank rows before submission.
- `keepsStoredEntry` determines whether a row still represents its original stored entry.
- `blockListDuplicates` identifies duplicate rows while distinguishing a duplicate of a stored entry from a duplicate of a newly entered row.
- `blockListRowsSchema` integrates duplicate detection with Zod validation.
- `blockListRowOfField` maps a server field such as `blockList.2` back to the visible row, accounting for blank rows omitted from the request.
- `blockListRowsOf` reconstructs editable rows from stored entries, preserving the server’s newest-first order.

The form intentionally performs only the comparisons it owns. The server remains authoritative for rules such as invisible characters, non-ASCII domains, and other value constraints. A server refusal is retained as a server error until the row is edited.

### Block-List Change Calculation

`block-list-changes.ts` calculates the minimal add/remove operations needed to save the form.

`blockListChanges` compares normalized senders in the stored entries with normalized senders in the current rows. It returns:

- `remove`: stored entries no longer represented by a row, including entries edited into another value.
- `add`: new values that are not already stored, with the source row index.
- `replaces`: an optional reference to the stored entry replaced by an edited row.

This prevents duplicate server operations when rows are reordered or when a new row is edited to match an entry that is already being removed.

```mermaid
flowchart TD
    stored["Stored Block List Entries"] --> compare["Normalize Sender Values"]
    rows["Current Form Rows"] --> compare
    compare --> remove["Entries Missing From Rows"]
    compare --> add["Values Not Already Stored"]
    rows --> validate["Drop Blanks and Detect Duplicates"]
    validate --> submit["Mailbox Save Operations"]
    remove --> submit
    add --> submit
```

### Held Email Presentation

`held-email-presentation.ts` defines how email that did not become a ticket is explained to technicians.

`heldEmailReasonTag` maps the supported reasons to error tags:

- Unknown sender.
- No customer.
- Forwarded by hand.
- Failed DMARC.
- Unverified sender.
- Scan failed.
- Loop.

`heldEmailReasonHint` adds detailed guidance where the reason alone is insufficient. For example, unverified sender explains that the message may not have arrived through Microsoft 365 or Google Workspace, while scan failure warns that encrypted or macro-enabled attachments may not be inspectable.

`HELD_REASON_FILTER_OPTIONS` provides a stable filter order. `heldEmailsNotice` creates the count-based notice shown above the mailbox list and ticket board. `heldEmailErrorMessage` translates known server error codes into actionable copy and recognizes archived customers returned through the organization-not-found code.

A failed DMARC check is discard-only. Other held messages may be released when the technician provides the required customer and, where needed, requester account.

### Held Email Actions

`use-held-email-actions.ts` owns the two state-changing actions for held email:

- `discard(heldEmailId)` uses the Relay mutation and resolves to `true` only when the API accepts the discard.
- `release(input)` posts the release mutation through the shared API client and returns either `null` on success or a structured `HeldEmailActionError` on refusal.

`ReleaseInput` contains:

- `heldEmailId`, the held message identifier.
- `organizationId`, the customer that should receive the ticket.
- `requesterAccountId`, the directory account to record as requester, or `null` when the sender address is used.

Both actions normalize user errors through `heldEmailErrorMessage`. Gone errors, such as an already-resolved or expired held message, mark the `heldEmails` list as changed so every queue view can reread. Successful discard and release also mark that list. Release additionally reads the resulting ticket so the success toast can distinguish a new ticket from an email added to an existing ticket.

The hook exposes `discarding` and `releasing` flags so the UI can disable duplicate submissions and show pending state independently for the two actions.

```mermaid
sequenceDiagram
    participant Technician
    participant HeldUI as "Held Email UI"
    participant Hook as "Held Email Actions"
    participant API as "Mailbox API"
    participant Refresh as "List Refresh"

    Technician->>HeldUI: Choose discard or create ticket
    HeldUI->>Hook: Invoke action
    Hook->>API: Submit mutation
    API-->>Hook: Success or user error
    alt success
        Hook->>Refresh: Mark heldEmails changed
        Hook-->>HeldUI: Success toast
    else row is gone
        Hook->>Refresh: Mark heldEmails changed
        Hook-->>HeldUI: Destructive toast and close flow
    else actionable refusal
        Hook-->>HeldUI: Field or dialog error
    end
```

### Send As Sign-In

`send-as-presentation.ts` models the send-only provider sign-in flow.

- `EMAIL_SIGN_IN_PARAM` identifies the callback query parameter.
- `emailSignInReturnOf` accepts only known callback outcomes.
- `withoutEmailSignIn` removes the callback result while preserving other search parameters.
- `sendAsCardForm` chooses `sign-in`, `checking`, `granted`, or `denied` based on reply state, stored account, pending callback, and the last outcome.
- `signInLabel` names the provider without exposing the provider’s longer administrative name in the button.
- `grantedAlert`, `deniedAlert`, and `checkingAlert` provide contextual card messages.
- `returnToast` handles callback outcomes such as cancellation, expiry, and generic failure.
- `outcomeToast` handles the eventual server-side check, including a refused Send As permission.

The sign-in is deliberately send-only. A granted state means replies can leave through the mailbox; it does not imply that the mailbox’s receiving configuration changed.

```mermaid
stateDiagram-v2
    [*] --> SignIn
    SignIn --> Checking: callback pending or account stored
    Checking --> Granted: Send As granted
    Checking --> Denied: Send As refused
    Checking --> SignIn: expired or failed
    Denied --> SignIn: sign in again
    Granted --> [*]
```

## Data And Error Boundaries

The module has several explicit boundaries:

| Boundary | Module Behavior |
| --- | --- |
| Schema enums to UI | Exhaustive presentation tables with neutral runtime fallback for unknown values |
| GraphQL user errors to UI | Known codes become actionable copy, unknown codes retain the server message |
| Form rows to API values | Blank rows are dropped and sender comparisons are normalized |
| Server field paths to form rows | `blockList.<index>` is translated back through the submitted nonblank values |
| Held email action to queue | Successful or gone outcomes mark `heldEmails` as changed |
| Provider callback to mailbox page | Known callback values become toasts; pending remains silent while checking continues |

The imported shared frontend libraries supply common UI tags, provider marks, relative time formatting, toast behavior, and presentation-map helpers. The application module remains responsible for domain-specific mailbox copy and server contract interpretation.

## Operational Flow

A typical mailbox setup and ticket-intake path is:

1. A technician selects Microsoft 365 or Google Workspace.
2. The UI displays provider-specific forwarding instructions and the support address.
3. The technician sends a forwarding test.
4. The test status and ordered checks are rendered through the forwarding presentation helpers.
5. If forwarding succeeds, incoming email is represented as receiving; if it fails, the contextual failure copy identifies the next check.
6. A message that cannot safely become a ticket enters the held-email queue with a reason tag.
7. The technician either discards it or selects the customer and requester needed to release it.
8. The action hook refreshes held-email views and reports whether a ticket was created or an existing ticket was updated.

## Maintenance Guidance

When the backend adds an enum value or error code:

1. Add the value to the relevant exhaustive presentation table.
2. Decide whether it changes filtering, status color, button behavior, or recovery instructions.
3. Add a safe runtime fallback where server data may arrive before generated schema types.
4. Verify that list-refresh behavior still covers rows that disappear as a result of the new outcome.
5. Keep provider-specific copy in the corresponding presentation module rather than duplicating it in page components.

When changing block-list behavior, preserve the distinction between normalized comparison values and submitted values. Normalization is for duplicate detection and identity comparison; trimming is for the value sent to the server; server validation remains authoritative for all other rules.

## Source Components

The documentation is based on these module components:

- `components/held/use-held-email-actions.ts`
- `utils/block-list-changes.ts`
- `utils/block-list-rows.ts`
- `utils/forwarding-test-presentation.ts`
- `utils/held-email-presentation.ts`
- `utils/mailbox-presentation.ts`
- `utils/send-as-presentation.ts`
