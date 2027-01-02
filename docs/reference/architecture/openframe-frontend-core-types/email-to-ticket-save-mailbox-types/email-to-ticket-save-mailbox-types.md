# Email To Ticket Save Mailbox Types

The Email To Ticket Save Mailbox Types module defines the input contract for the mailbox-edit save workflow and documents the save orchestration implemented by `useSaveMailbox`. The workflow persists mailbox routing defaults first, then applies Block list changes, reports server-side refusals on the relevant form rows, and navigates to the mailbox details page only after a complete save.

The module is part of the Email To Ticket settings area of the OpenFrame OSS Frontend application. Its only indexed core type is `UseSaveMailboxArgs`, while the associated hook coordinates React Hook Form, Relay, routing, toast notifications, and local Block list helpers.

## Module Location

- **Source file:** [`use-save-mailbox.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/email-to-ticket/components/edit/use-save-mailbox.ts)
- **Primary contract:** `UseSaveMailboxArgs`
- **Primary implementation:** `useSaveMailbox`
- **Runtime boundary:** Relay mutation `updateMailbox`

## Responsibilities

Email To Ticket Save Mailbox Types supports a two-part mailbox save operation:

1. Accept the mailbox identifier, edit form instance, and Block list snapshot from the page.
2. Lock the operation while the mailbox is still loading by accepting a nullable mailbox identifier.
3. Convert routing defaults from form data into the `UpdateMailboxInput` shape.
4. Commit the mailbox update through Relay.
5. Stop and show an error when the request fails or the server returns a mailbox-level user error.
6. Save Block list additions and removals after the mailbox update succeeds.
7. Reflect accepted values and row-level refusals back into the form.
8. Mark the Block list as changed so a later details-page read refreshes its list page.
9. Show a success or partial-save notification.
10. Replace the current route with the mailbox details route only when the complete save succeeds.

The hook deliberately separates mailbox defaults from Block list persistence. A mailbox-level refusal prevents Block list work, whereas a Block list row refusal leaves the page open so the user can correct only the rejected rows.

## Contract

`UseSaveMailboxArgs` is the input contract for the save hook.

```typescript
interface UseSaveMailboxArgs {
  /** Null while the mailbox is read: Save is locked and does nothing. */
  mailboxId: string | null;
  form: UseFormReturn<MailboxSettingsFormData>;
  /** The Block list as read when the page opened. */
  storedEntries: readonly StoredBlockListEntry[];
}
```

### `mailboxId`

The mailbox identifier is nullable because the edit page can render before the mailbox has finished loading. The hook treats `null` as a no-op condition: calling `save` does not start a mutation. Once available, the identifier is sent as `mailboxId` in the Relay mutation input and is also used to construct the Block list mutation context and details-page route.

### `form`

The form is a React Hook Form instance parameterized by `MailboxSettingsFormData`. The hook reads submitted values from the save callback and writes server results back into the form:

- `blockList` is replaced with the accepted, normalized row set returned by the Block list save helper.
- Refused row values receive field errors at `blockList.<index>.value`.

The form instance is therefore both the input source and the presentation surface for row-level server validation.

### `storedEntries`

`storedEntries` is the immutable Block list snapshot captured when the edit page opened. The hook copies it into local state as `stored`, then passes the latest snapshot to each subsequent Block list save. This allows later saves to calculate changes relative to the last successful read or save instead of repeatedly comparing against the original page state.

## Architecture Overview

```mermaid
flowchart TD
    EditPage["Mailbox Edit Page"] -->|"form and stored entries"| SaveHook["useSaveMailbox"]
    SaveHook -->|"mailbox defaults"| Defaults["mailboxDefaultsValues"]
    Defaults -->|"UpdateMailboxInput"| Relay["Relay updateMailbox mutation"]
    SaveHook -->|"Block list delta"| BlockSave["saveBlockList"]
    BlockSave --> BlockMutations["useBlockListMutations"]
    SaveHook --> Form["React Hook Form"]
    SaveHook --> Toast["Toast Notifications"]
    SaveHook --> Router["Next.js Router"]
    SaveHook --> Refresh["emailBlockList refresh marker"]
    Relay -->|"mailbox and userErrors"| SaveHook
    BlockSave -->|"stored rows and row errors"| SaveHook
```

The hook is an orchestration layer rather than a data model. Form data, mutation results, and helper results remain separate, and the hook coordinates their order and user-visible outcomes.

## Save Sequence

```mermaid
sequenceDiagram
    participant Page as Edit Page
    participant Hook as Save Hook
    participant Relay as Relay Mutation
    participant Block as Block List Saver
    participant Form as Form State
    participant User as User Interface

    Page->>Hook: save submitted form data
    alt mailbox is not loaded
        Hook-->>Page: return without saving
    else mailbox is available
        Hook->>Relay: updateMailbox with mailbox defaults
        alt request error
            Relay-->>Hook: transport error
            Hook->>User: destructive error toast
        else mailbox user error
            Relay-->>Hook: userErrors
            Hook->>User: destructive mailbox error toast
        else mailbox defaults accepted
            Relay-->>Hook: updated mailbox
            Hook->>Block: save Block list difference
            Block-->>Hook: stored rows and row errors
            Hook->>Form: update rows and field errors
            alt Block list request error
                Hook->>User: destructive error toast
            else row refusals exist
                Hook->>User: warning partial-save toast
            else all values accepted
                Hook->>User: success toast
                Hook->>Page: replace with mailbox details route
            end
        end
    end
```

## Persistence Order

The persistence order is intentional:

1. **Mailbox defaults:** `mailboxDefaultsValues(input)` selects the routing defaults from the submitted form and combines them with `mailboxId`.
2. **Relay mutation:** `updateMailbox` returns the updated mailbox fragments and any `userErrors`.
3. **Block list:** Only an accepted mailbox update proceeds to `saveBlockList`.
4. **Client reconciliation:** The hook stores the returned server snapshot, updates form rows, and attaches row errors.
5. **Navigation:** The details route is used only when no Block list request error and no row-level refusals remain.

This ordering means a mailbox-level failure does not partially apply the Block list from the same submission. It also makes the details page read the mailbox values returned by the successful mutation before navigation.

## Relay Mutation Contract

The hook declares the following Relay mutation locally:

```graphql
mutation useSaveMailboxUpdateMutation($input: UpdateMailboxInput!) {
  updateMailbox(input: $input) {
    mailbox {
      id
      ...mailboxSummaryCard_mailbox
      ...editMailboxForm_mailbox
    }
    userErrors {
      ...mailboxErrors_userError
    }
  }
}
```

The mutation requests the mailbox fragments needed by the summary card and edit form. It also requests the structured user-error fragment used to create a readable mailbox-level error message.

The mutation input is assembled as follows:

```typescript
{
  input: {
    mailboxId,
    ...mailboxDefaultsValues(input),
  },
}
```

The hook does not expose the Relay environment or mutation result to its caller. It exposes a small UI-oriented API instead: `save` and `busy`.

## Returned API

`useSaveMailbox` returns:

```typescript
{
  save: (input: MailboxSettingsFormData) => void;
  busy: boolean;
}
```

### `save`

`save` is the form submission handler. It immediately returns when `mailboxId` is `null`. Otherwise, it commits the mailbox mutation and uses Relay callbacks to continue or report failure.

The callback behavior is:

- `onCompleted`: inspect the first mailbox user error; on success, begin Block list persistence.
- `onError`: convert the request error into a mailbox request message and show a destructive toast.

### `busy`

`busy` is true while either persistence phase is active:

```typescript
isUpdating || isSavingBlockList
```

`isUpdating` comes from Relay, and `isSavingBlockList` is controlled locally around the asynchronous Block list operation. Consumers can use this value to disable Save controls and prevent conflicting submissions during either phase.

## Block List Reconciliation

The Block list phase maintains two related states:

- `stored`: the server-side snapshot used as the baseline for calculating the next difference.
- `form.blockList`: the rows currently displayed and edited by the user.

After `saveBlockList` resolves, the hook:

1. Clears the local Block list busy state.
2. Marks `emailBlockList` as changed for a future details-page read.
3. Stores `result.stored` as the new baseline.
4. Replaces the form Block list with `result.rows`.
5. Assigns `SERVER_REFUSAL` errors to refused row values.

The distinction between `result.error` and `result.rowErrors` is important:

- `result.error` represents a Block list operation failure. The hook shows a destructive toast and does not navigate.
- `result.rowErrors` represents one or more refused values. Other changes may have been saved, so the hook shows a warning toast and leaves the page open with the refused rows marked.
- No error represents a complete save. The hook shows a success toast and replaces the route with the details page.

## Error Handling

The hook presents errors at two levels.

### Mailbox-Level Errors

A transport error from Relay is converted with `mailboxRequestErrorMessage`. A structured `userErrors` response is converted with `mailboxUserErrorMessage`. Both use the same destructive toast:

- **Title:** `Could not save the mailbox`
- **Description:** the converted error message
- **Variant:** destructive

Mailbox-level errors stop the workflow before Block list persistence begins.

### Block List Errors

A Block list operation error uses the same destructive mailbox toast. Row-level refusals use the partial-save toast helper and set a `SERVER_REFUSAL` field error on each refused row. This gives the user both a summary of what was saved and an inline location for each value that needs correction.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Ready: save with null mailboxId
    Ready --> UpdatingMailbox: save with loaded mailbox
    UpdatingMailbox --> MailboxFailed: request error or user error
    UpdatingMailbox --> SavingBlockList: mailbox update accepted
    SavingBlockList --> BlockListFailed: operation error
    SavingBlockList --> PartialSave: row refusals returned
    SavingBlockList --> Saved: all rows accepted
    PartialSave --> Ready: form shows refused rows
    MailboxFailed --> Ready: error toast shown
    BlockListFailed --> Ready: error toast shown
    Saved --> DetailsPage: success toast and route replacement
```

## Integration Boundaries

The module depends on the following application boundaries:

| Boundary | Role in the workflow |
| --- | --- |
| React Hook Form | Supplies `MailboxSettingsFormData` and receives normalized rows and row errors. |
| Relay | Commits `updateMailbox` and reports mailbox data or structured user errors. |
| Next.js navigation | Replaces the edit route with the mailbox details route after a complete save. |
| Toast system | Communicates destructive, warning, and success outcomes. |
| Block list helpers | Calculate and execute additions and removals against the mailbox. |
| List refresh marker | Records that the `emailBlockList` list should be read again. |

The hook also relies on mailbox form defaults and mailbox error-formatting helpers. Those helpers define the detailed field mapping and message presentation; this module coordinates when they are used rather than duplicating their logic.

## Operational Invariants

- A missing mailbox identifier never starts a mutation.
- Mailbox defaults are submitted before Block list changes.
- The first mailbox-level user error is treated as a save failure.
- A successful mailbox mutation is required before Block list persistence begins.
- The local Block list baseline advances to the server result after every completed Block list operation.
- Refused Block list values remain visible and receive field-level errors.
- A partial Block list save does not navigate away from the edit page.
- Navigation occurs only after all save phases complete without errors.
- The caller can treat `busy` as the aggregate persistence lock.

## Maintenance Guidance

When changing this module:

1. Preserve the mailbox-first, Block-list-second ordering unless the backend contract changes explicitly.
2. Keep `stored` synchronized with the server result so repeated saves compute differences from the latest known state.
3. Preserve the field path `blockList.<index>.value` when attaching row-level errors, because the form UI depends on that path for inline feedback.
4. Keep destructive failures distinct from partial saves; users need to know whether nothing further was saved or only particular rows were refused.
5. Update the Relay fragment selections if the summary card or edit form begins requiring additional mailbox fields.
6. Keep route replacement behind the complete-save condition so users are not redirected away from unresolved row errors.

## Summary

Email To Ticket Save Mailbox Types describes the contract and behavior for saving mailbox settings. `UseSaveMailboxArgs` supplies the mailbox identity, form state, and initial Block list snapshot. `useSaveMailbox` then coordinates a Relay mailbox update, a differential Block list save, form reconciliation, notifications, refresh invalidation, and conditional navigation. Its key design property is explicit partial-save handling: accepted settings remain applied, refused Block list rows stay editable and marked, and the user is redirected only after a fully successful save.
