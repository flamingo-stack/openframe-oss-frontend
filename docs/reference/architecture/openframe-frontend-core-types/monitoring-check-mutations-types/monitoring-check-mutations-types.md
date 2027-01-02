# Monitoring Check Mutations Types

The Monitoring Check Mutations Types module defines the options contract used by the monitoring checks mutation hook. Its single exported type, `WriteOptions`, standardizes success feedback and completion behavior for saving, resetting, and deleting check overrides.

The type is declared in [`use-check-mutations.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/checks/hooks/use-check-mutations.ts). The module is part of the Monitoring checks feature in the OpenFrame OSS Frontend application and is consumed by mutation orchestration rather than rendered directly.

## Purpose and Scope

Monitoring check mutations can update a check setting, reset a setting at a selected scope, or remove all overrides for a check. Each operation needs the same user-facing completion contract:

- A required success title.
- An optional success description, which defaults to the next-run note in the mutation hook.
- An optional callback for work that should happen after a successful write.

`WriteOptions` keeps these concerns separate from GraphQL variables and from the check-setting draft model. Callers provide presentation and lifecycle options while the hook supplies the mutation-specific input and error handling.

## Exported Contract

### WriteOptions

`WriteOptions` is an interface with three fields:

| Field | Type | Required | Behavior |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Success toast title. |
| `description` | `string` | No | Success toast description. Defaults to the hook's `NEXT_RUN_NOTE` value when omitted. |
| `onDone` | `() => void` | No | Callback invoked after the success toast is issued. |

The interface does not contain a check identifier, scope, or setting value. Those values belong to the mutation methods and the check transformation utilities. This separation makes the same options contract reusable across update, reset, and override-reset actions.

## Architecture Overview

The type sits at the boundary between feature actions and mutation side effects. The hook receives `WriteOptions`, combines them with the selected check and scope, and delegates to Relay. On completion, it refreshes the relevant records, displays a success toast, and invokes `onDone` when provided.

```mermaid
flowchart LR
    Caller["Checks UI or action"] --> Options["WriteOptions"]
    Options --> Hook["useCheckMutations"]
    Hook --> Relay["Relay mutation"]
    Relay --> Completion["Completion handler"]
    Completion --> Refresh["Network refresh"]
    Completion --> Toast["Success toast"]
    Completion --> Callback["Optional onDone callback"]
```

## Mutation Context

`WriteOptions` supports three operations exposed by `useCheckMutations`:

| Operation | Purpose | Uses `WriteOptions` |
| --- | --- | --- |
| `save` | Updates a non-empty check-setting draft, or delegates to `reset` when the draft is empty. | Yes |
| `reset` | Resets the check setting for a selected scope. | Yes |
| `deleteAllOverrides` | Removes all overrides for a check. | Yes |

The options object does not determine which operation runs. The caller selects the operation and passes the same completion configuration to it.

## Data Flow

The following flow describes how the options contract participates in a write. The hook creates mutation variables from the check, scope, and draft where applicable. The options are retained for completion handling rather than serialized into GraphQL input.

```mermaid
flowchart TD
    Start["Caller chooses a check action"] --> Input["Check, scope, draft, and WriteOptions"]
    Input --> Decision{{"Is the draft empty?"}}
    Decision -->|"Yes"| Reset["Reset check setting"]
    Decision -->|"No"| Update["Update check setting"]
    Input --> Overrides["Delete all overrides"]
    Reset --> Commit["Commit Relay mutation"]
    Update --> Commit
    Overrides --> Commit
    Commit --> Success{{"Mutation succeeds?"}}
    Success -->|"Yes"| ReRead["Refresh check and list data"]
    ReRead --> Notify["Show success toast"]
    Notify --> Done["Invoke onDone when provided"]
    Success -->|"No"| Error["Show destructive error toast"]
```

## Completion Semantics

### Success Path

When a mutation completes successfully, the hook performs these actions in order:

1. It starts a network-only refresh for the check and the global checks list.
2. It displays a success toast using `title` and `description`.
3. It invokes `onDone` when the callback was supplied.

The refresh is important because an override can change the effective answer for a customer, tag, or device. Re-reading the check and list allows the Relay store to update the check page, exception data, and list rows from server data.

If `description` is omitted, the hook uses its `NEXT_RUN_NOTE` default. Supplying `description` lets a caller replace that default without changing mutation behavior.

### Error Path

Mutation errors do not invoke `onDone`. Instead, the hook displays a destructive toast with:

- The title `Error`.
- A description produced by the shared Relay error-message helper.
- A fallback message of `Couldn't save the check` when no more specific message is available.

`WriteOptions` therefore describes successful completion only. Error presentation is centralized in the mutation hook and is not customizable through this interface.

## Relationship to Check Drafts and Scopes

The mutation hook also receives a `CheckSettingDraft`, whose shape is:

- `enabled: boolean | null`
- `parameters: Readonly<Record<string, number>>`

A draft is converted into update input when it contains data. An empty draft is treated as a reset because the update mutation rejects an empty setting. Scope data is converted separately into mutation input, so `WriteOptions` remains independent of whether the write applies globally or to an override scope.

This division creates three clear responsibilities:

| Responsibility | Owner |
| --- | --- |
| Describe the setting being written | Check-setting draft and transformation utilities |
| Identify the check and scope | Mutation method arguments and scope transformation utilities |
| Describe success feedback and post-success work | `WriteOptions` |

## Usage Pattern

The source hook uses `WriteOptions` as the type of the options argument for each write method. A caller supplies a title and may override the description or provide a completion callback.

```typescript
const options: WriteOptions = {
  title: 'Check updated',
  description: 'The check will run on its next scheduled cycle.',
  onDone: () => closeEditor(),
};

save(checkId, scope, draft, options);
```

The example demonstrates the contract only. The actual mutation method also requires the check identifier, selected scope, and, for `save`, the check-setting draft.

## Design Characteristics

### Consistent User Feedback

All check writes use the same success and error handling path. A caller does not need to know how Relay mutations, refresh queries, or error normalization work in order to provide appropriate success copy.

### Optional Lifecycle Hook

`onDone` is intentionally optional. Actions that need no follow-up work can omit it, while editors and dialogs can use it to close, reset local state, or advance their workflow after the server accepts the write.

### No Mutation Payload Leakage

The options object contains no GraphQL input fields. This prevents UI-facing toast metadata from becoming part of the API contract and keeps the type stable if mutation input shapes change.

### Safe Default Description

The default description communicates that the saved check is evaluated during a future run. Callers can provide more specific copy when the surrounding workflow needs it.

## Operational Considerations

- Use a clear, action-oriented `title` because it is displayed directly in the success toast.
- Provide `description` only when the default next-run message is insufficient or inaccurate for the action.
- Keep `onDone` limited to local follow-up work. Server synchronization is handled by the mutation hook's refresh query.
- Do not use `WriteOptions` as a replacement for mutation input types. Check identifiers, scopes, and drafts must remain separate arguments.
- Treat the absence of `onDone` as a valid no-op completion path.

## Source Summary

| Item | Location |
| --- | --- |
| `WriteOptions` | [`apps/web/src/app/(app)/monitoring/checks/hooks/use-check-mutations.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/checks/hooks/use-check-mutations.ts) |
| Mutation orchestration | [`use-check-mutations.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/checks/hooks/use-check-mutations.ts) |

This module is a small type boundary, but it provides the common contract that keeps all Monitoring check writes consistent from the user's perspective.
