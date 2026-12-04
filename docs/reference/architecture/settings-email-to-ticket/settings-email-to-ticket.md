# Settings Email To Ticket

## Purpose

The Settings Email To Ticket module configures and operates mailbox-based ticket intake for OpenFrame. It gives technicians and administrators a single settings experience for connecting mailbox identities, configuring ticket-routing defaults, validating forwarding, reviewing held messages, and maintaining sender block lists.

The module is a client-side Next.js and React Relay feature. It coordinates GraphQL reads and mutations with local form state, cursor-based tables, URL-backed pagination, and shared OpenFrame UI primitives. The module does not itself deliver email or create tickets on receipt. Instead, it presents the mailbox state maintained by the backend and invokes the mailbox, held-email, and forwarding-test contracts.

## Scope and Responsibilities

The module is responsible for:

- Presenting supported mailbox providers and validating a support address before mailbox setup.
- Displaying mailbox receiving and reply state using exhaustive presentation tables.
- Editing default customer, ticket status, and assignee values used for tickets created from the mailbox.
- Managing the mailbox sender block list, including incremental additions and removals.
- Listing held emails that could not become tickets and filtering them by one hold reason at a time.
- Discarding held emails or creating tickets from them after choosing a customer and optional requester.
- Starting forwarding tests and polling while a test is waiting for the forwarded message.
- Disconnecting a mailbox while preserving existing tickets, conversations, and held messages.
- Keeping related views synchronized through list-refresh epochs after mutations.

The module relies on shared components from `@flamingo-stack/openframe-frontend-core` for page layouts, dialogs, tables, loading boundaries, icons, hooks, autocomplete controls, and presentation utilities. It also uses shared application utilities for routes, Relay IDs, API requests, pagination, errors, and session-aware polling.

## Architecture Overview

```mermaid
flowchart TD
    SettingsPage["Settings Email To Ticket pages"] --> MailboxFrame["Mailbox page frame"]
    MailboxFrame --> NewMailbox["New mailbox setup"]
    MailboxFrame --> Details["Mailbox details"]
    MailboxFrame --> Edit["Edit mailbox"]
    Details --> Forwarding["Forwarding test"]
    Details --> HeldList["Tickets on Hold"]
    Details --> BlockList["Block list"]
    Edit --> Defaults["Routing defaults"]
    Edit --> BlockEditor["Block list editor"]
    HeldList --> HeldActions["Discard or create ticket"]
    NewMailbox --> MailboxApi["Mailbox GraphQL contract"]
    Details --> MailboxApi
    Edit --> MailboxApi
    Forwarding --> MailboxApi
    HeldActions --> MailboxApi
    HeldActions --> ChatGraphql["Chat GraphQL release endpoint"]
    Defaults --> SharedUi["OpenFrame frontend core UI"]
    BlockList --> SharedUi
    HeldList --> SharedUi
```

## User-Facing Areas

### Mailbox Setup

`IdentityFields` renders the provider choice and mailbox address input. Provider choices are derived from `MAILBOX_PROVIDER_ORDER`, currently Microsoft 365 followed by Google Workspace. The address uses a trim-and-email Zod schema for client-side syntax validation; the backend remains responsible for normalization and authoritative validation.

Provider-specific forwarding instructions, provider marks, guide URLs, and radio descriptions are centralized in `mailbox-presentation`. Keeping these decisions in one exhaustive table prevents individual screens from drifting when provider enum values change.

### Mailbox Details

`MailboxDetailView` reads a mailbox by ID and composes the summary card, 30-day statistics, detail tabs, disconnect action, edit action, and conditional forwarding action. An unknown, foreign, or disconnected mailbox is rendered as not found. A mailbox with no `setUpAt` is treated as unfinished setup and redirected to the new-mailbox flow.

The forwarding action is available when the backend advertises `CHECK_FORWARDING`, or while an existing test is starting or waiting. The page uses `store-and-network` reads and a retry key so the mailbox card reflects the forwarding test's updated receiving state.

### Mailbox Editing

`EditMailboxForm` combines routing defaults with the stored block list. The form uses `mailboxSettingsSchema` and keeps selected customer and status options available even when those records are not in the first picker result page.

The three routing defaults are submitted as a complete replacement through `updateMailbox`:

- `defaultOrganizationId` selects the default customer.
- `defaultStatusId` selects the default ticket status.
- `defaultAssigneeId` selects the default technician.

A null default has defined backend behavior: no default customer, Tech Required for status, and Unassigned for assignee. The block list is saved separately after the routing mutation succeeds.

### Tickets on Hold

`HeldEmailsTable` lists messages that reached a mailbox but did not become tickets. It supports optional mailbox scoping, text search, one-reason filtering, cursor pagination, stale-cursor recovery, loading placeholders, and refresh after an action.

Each row can expose:

- The sender, preferring the real sender extracted from a hand-forward over the envelope address.
- The subject, or `(no subject)` when the message has no subject.
- The mailbox address when the table is rendered across mailboxes.
- The hold reason and its presentation tag.
- A suggested person and customer when directory matching found one.
- Whether creating a ticket is allowed.

A failed DMARC check is discard-only. Other actionable held emails can be released through `ReleaseHeldEmailDialog`.

### Block List

`BlockListTable` shows one mailbox's stored entries, newest first, with forward-only cursor pagination. It is read-only on the details page; additions, removals, and edits occur in Edit Mailbox.

Each row can contain the blocked value, entry kind, the number of messages dropped during the last 30 days, and the user who added the entry. A removed user is represented as null rather than causing the row to fail.

## Data and Mutation Flows

### Edit Mailbox Save Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as "Edit Mailbox form"
    participant Relay as "Relay mutation"
    participant API as "Mailbox API"
    participant Block as "Block list saver"
    participant Lists as "List refresh state"

    User->>Form: Submit routing defaults and block rows
    Form->>Relay: updateMailbox with complete defaults
    Relay->>API: Persist mailbox defaults
    API-->>Relay: Mailbox or user error
    Relay-->>Form: Continue only when defaults succeed
    Form->>Block: Compare stored entries with form rows
    Block->>API: Remove changed and deleted entries first
    Block->>API: Add new entries one at a time
    API-->>Block: Entry or row-specific refusal
    Block-->>Form: Stored entries, rows, and errors
    Form->>Lists: Mark emailBlockList changed
    Form-->>User: Stay for row errors or navigate to details
```

The ordering is deliberate. Removals happen before additions so changing a value does not collide with a duplicate server entry. A failed removal stops the operation before additions. A refused addition is recorded against its form row while later additions continue. The form retains the successful server state so the next save compares against reality rather than the original page snapshot.

### Forwarding Test Flow

```mermaid
flowchart TD
    Start["User starts forwarding test"] --> Run["runForwardingTest mutation"]
    Run --> Refused{{"Mutation refused?"}}
    Refused -->|"yes"| ShowError["Show send error"]
    Refused -->|"no"| Waiting["Mailbox test is waiting"]
    Waiting --> Poll["Poll mailbox query every 3 seconds"]
    Poll --> Allowed{{"Session polling allowed?"}}
    Allowed -->|"no"| Delay["Wait and retry later"]
    Delay --> Poll
    Allowed -->|"yes"| Read["Read current test state"]
    Read --> Finished{{"Finished or deadline passed?"}}
    Finished -->|"no"| Poll
    Finished -->|"yes"| Present["Present passed or failed result"]
```

The polling hook stops when the run leaves `WAITING`, its deadline plus grace period is reached, or the component unmounts. It avoids network polling while the session is paused. A missing deadline receives a one-minute fallback window plus grace time.

### Held Email Resolution Flow

```mermaid
flowchart TD
    Held["Held email row"] --> Choice{{"Technician chooses action"}}
    Choice --> Discard["Discard held email"]
    Choice --> Create["Open Create Ticket dialog"]
    Create --> Customer["Choose customer"]
    Customer --> Requester["Optionally choose requester"]
    Requester --> Release["Release held email"]
    Discard --> Queue["Mark held email list changed"]
    Release --> Ticket["Create ticket through chat GraphQL"]
    Ticket --> Queue
    Queue --> Refresh["Refresh all held-email views"]
```

Discard uses the Relay mailbox API mutation. Release uses the raw chat GraphQL endpoint because that operation creates the ticket in the AI-agent service. Both actions distinguish ordinary refusals from gone-row conditions such as expiration or concurrent resolution.

## Core Component Responsibilities

### Shared Page Composition

`MailboxPageFrame` provides the common page layout for new, detail, and edit views. It supplies safe back navigation to the email-to-ticket list and renders title-bar actions. `SAVE_MAILBOX_ACTION` starts disabled and is replaced with the form's submit behavior when the edit page has a mailbox and is not busy.

### Presentation and Enum Safety

`mailbox-presentation` owns provider labels, provider guidance, receiving-state tags, receiving-state detail lines, and reply-state explanations. `forwarding-test-presentation` owns test state labels and failure explanations, including SMTP bounce details and provider-specific forwarding failures. `held-email-presentation` owns hold-reason tags, filter options, notices, and actionable error copy.

These tables use exhaustive enum records and a `presentationFor` lookup. Known schema values receive designed copy; an unknown runtime value receives a safe fallback instead of crashing the page. The exhaustive records also make generated-enum changes visible during type checking.

### Relay Row Adapters

`toBlockListEntryRow` and `toHeldEmailRow` convert inline Relay fragments into stable table models. This isolates Relay's generated data shape from table columns and action handlers. Both row models provide an ID accessor for stable table keys.

The held-email adapter also normalizes nullable directory information and exposes `heldEmailSender` and `heldEmailSubject` so presentation rules are shared by the table and dialog.

### Cursor Pagination and Refresh

The block-list and held-email tables use shared cursor pagination with URL-backed variables. A page is read using `first` and `after`; the cursor is not hidden in a Relay connection, so a copied URL continues to identify the same page.

`StaleCursorBoundary` drops a cursor and returns to the first page if the server rejects it. `useDeferredQuery` keeps the visible page stable while new variables are being read. `usePagedTable` supplies navigation and refetch behavior. `useListRefreshEpoch` forces affected lists to read again after mutations made by the current or another view.

### Loading and Error Boundaries

Each table has its own loading boundary. While a page is loading, placeholder rows are rendered without issuing an extra query from the loading scope. Detail pages use a live loading boundary and preserve the page frame while mailbox data is unavailable. Request and user errors are converted to mailbox-specific messages before being shown in toasts or inline alerts.

## State Semantics

### Receiving State

The receiving presentation distinguishes:

- `Receiving`: the mailbox has successfully received mail.
- `Waiting for the test email`: a forwarding test is active.
- `Not receiving`: forwarding has not worked or has not yet been verified.

The list and details views use different supporting lines. Lists emphasize the last email or relative test time; details emphasize the last completed test and its formatted timestamp.

### Reply State

A connected reply state has no warning line. A not-connected state tells the operator to sign in to reply from the mailbox. A cannot-send state explains that sign-in stopped working and must be restored. Disconnecting a connected mailbox also signs the mailbox out so it can no longer send replies as that identity.

### Held Email Reasons

The supported reasons are Unknown sender, No customer, Failed DMARC, Forwarded by hand, and Loop. The API accepts one reason in the table query. Selecting all reasons is represented as no reason filter, while selecting one reason replaces the previous selection.

A held row can disappear because it expired, another operator resolved it, or it was removed. Gone conditions trigger a list refresh; recoverable validation errors remain visible in the dialog so the technician can correct the customer or requester.

## Backend Contracts Used by the Module

The code references these operations and fields:

| Area | Operation or query | Purpose |
| --- | --- | --- |
| Mailbox details | `mailbox(id:)` | Reads identity, setup state, forwarding state, statistics, and actions. |
| Mailbox setup and editing | `updateMailbox` | Replaces the three routing defaults. |
| Mailbox disconnect | `disconnectMailbox` | Removes the mailbox record while retaining tickets and held emails. |
| Block list | `emailBlockList` | Reads paged block-list entries. |
| Held email queue | `heldEmails` | Reads paged, searchable, reason-filtered held messages. |
| Held email discard | `discardHeldEmail` | Permanently removes a held message without creating a ticket. |
| Forwarding test | `runForwardingTest` | Sends the test message and starts a server-side run. |
| Held email release | `releaseHeldEmail` | Creates a ticket from a held message through the chat GraphQL endpoint. |

The implementation treats backend user errors as first-class results. It does not assume that a successful transport response means the requested business action succeeded.

## Operational Considerations

- Forwarding must be disabled at the provider after disconnect. Otherwise copies continue arriving at OpenFrame and are deleted on arrival because the mailbox no longer creates tickets.
- Existing tickets, conversations, and held emails are intentionally retained on disconnect.
- Block-list changes are incremental and may partially succeed. The UI preserves successful changes and identifies refused additions by row.
- Release and discard are race-safe from the UI perspective: a row resolved elsewhere is treated as gone and the queue is refreshed.
- Polling is bounded and session-aware, preventing an inactive or invalid session from generating uncontrolled requests.
- Provider guide URLs and forwarding guidance are centralized in the mailbox presentation utility, so changes to provider workflows should be made there.

## Maintenance Guide

When changing this module:

1. Update the appropriate Relay fragment and row adapter together so table models remain stable.
2. Add enum copy and a fallback when introducing a new provider, receiving state, reply state, forwarding-test state, or held-email reason.
3. Preserve URL pager prefixes when adding another list to a mailbox details page.
4. Keep list-refresh keys aligned with the list query names: `emailBlockList` and `heldEmails`.
5. Preserve removal-before-addition ordering in block-list saves.
6. Keep release and discard error handling distinct because release uses the chat GraphQL endpoint while discard uses the mailbox API mutation.
7. Use the shared page frame and loading boundaries rather than creating page-specific navigation or loading behavior.
8. Validate any user-visible provider instructions against the provider's current forwarding workflow before changing the centralized copy.

## Source Layout

The module is organized by responsibility under `apps/web/src/app/(app)/settings/email-to-ticket/`:

- `components/new/` contains mailbox identity and setup controls.
- `components/details/` contains mailbox summary, statistics, tabs, forwarding action, and disconnect behavior.
- `components/edit/` contains the edit form, save orchestration, and block-list mutations.
- `components/form/` contains routing-default schemas and form fields.
- `components/forwarding/` contains forwarding-test execution and polling.
- `components/held/` contains the held-email table, resolution dialog, and actions.
- `components/block-list/` contains the paged read-only block-list table.
- `components/shared/` contains the reusable mailbox page frame.
- `utils/` contains row models, enum presentation, block-list diffing, and error copy.
