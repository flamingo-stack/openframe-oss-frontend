# Settings Email To Ticket Hooks

The Settings Email To Ticket Hooks module coordinates asynchronous mailbox verification flows in the Email To Ticket settings experience. It provides React hooks for sending a forwarding test, monitoring provider sign-in checks, and exposing a mailbox status action while those operations are in progress.

The module is part of the OpenFrame OSS Frontend application and is implemented under `apps/web/src/app/(app)/settings/email-to-ticket/components`. It uses Relay for GraphQL mutations, fragments, and mailbox refreshes, while shared toast, session, enum, scalar, and presentation helpers supply user feedback and protocol-specific behavior.

## Module Scope

The module contains three documented component contracts:

| Component | Responsibility |
| --- | --- |
| `useForwardingTest` and `UseForwardingTestArgs` | Starts a mailbox forwarding test and polls the mailbox while the run is waiting. |
| `useSendAsSignInCheck` and `UseSendAsSignInCheckArgs` | Handles the return from provider sign-in, follows pending checks, and reports the outcome. |
| `useSignInAction` and `RunningAction` | Exposes the mailbox page's Sign In action and its running state. |

The implementation is split between forwarding and sign-in behavior, but both flows follow the same broad pattern: initiate or discover an asynchronous server operation, refresh the mailbox with a caller-supplied Relay query, stop when a terminal result is available, and communicate failures through the UI.

## Architecture Overview

```mermaid
flowchart TD
    MailboxPage["Mailbox Settings Page"] --> SignInAction["useSignInAction"]
    MailboxPage --> ForwardingTest["useForwardingTest"]
    SignInAction --> SendAsStart["useSendAsSignIn"]
    SignInAction --> SignInCheck["useSendAsSignInCheck"]
    ForwardingTest --> RunMutation["runForwardingTest Mutation"]
    RunMutation --> MailboxStore["Relay Mailbox Store"]
    SignInCheck --> MailboxStore
    ForwardingTest --> PollQuery["Caller Mailbox Poll Query"]
    SignInCheck --> PollQuery
    PollQuery --> MailboxStore
    MailboxStore --> MailboxPage
    ForwardingTest --> Toasts["Toast Feedback"]
    SignInCheck --> Toasts
    SendAsStart --> Provider["Email Provider"]
    Provider --> SignInCheck
```

### Integration Boundaries

- **Relay:** `useForwardingTest` commits `runForwardingTest`; both polling hooks use `fetchQuery` with `network-only` to obtain current mailbox state.
- **Mailbox fragments:** `useSendAsSignInCheck` reads the mailbox identifier, support address, provider, reply state, and Send As result. `useSignInAction` composes that fragment with mailbox actions.
- **Session polling:** Both polling loops consult `sessionPollsAllowed`. A paused or invalid session is not queried repeatedly; the loop waits and tries again later.
- **Presentation helpers:** Sign-in state and user-facing messages are delegated to the Send As presentation utilities. Forwarding errors are mapped through mailbox error utilities and Relay error-code handling.
- **UI feedback:** The hooks return state for controls and use the shared toast hook for failures, refusals, provider outcomes, and polling timeouts.

## Asynchronous Flow

```mermaid
flowchart LR
    Start["User Starts Operation"] --> Request["Mutation or Provider Sign-In"]
    Request --> Pending{{"Pending State?"}}
    Pending -->|"No"| Result["Render Terminal Result"]
    Pending -->|"Yes"| Session{{"Session Polls Allowed?"}}
    Session -->|"No"| Wait["Wait 3 Seconds"]
    Session -->|"Yes"| Refresh["Network-Only Mailbox Refresh"]
    Refresh --> Terminal{{"Terminal Result?"}}
    Terminal -->|"Yes"| Result
    Terminal -->|"No"| Limit{{"Polling Limit Reached?"}}
    Limit -->|"No"| Wait
    Limit -->|"Yes"| Timeout["Stop and Notify User"]
    Wait --> Session
```

The caller owns the mailbox query shape. This design lets a page refresh exactly the fields it renders while the hooks remain responsible for timing, cancellation, and operation-specific state transitions.

## Forwarding Test Behavior

`useForwardingTest` supports the mailbox actions commonly presented as Send Test Email, Send Again, and Check Forwarding. Its input contract is `UseForwardingTestArgs`:

- `mailboxId` identifies the mailbox sent to the GraphQL mutation and polling query.
- `pollQuery` is a caller-provided GraphQL query that accepts an `id` variable and spreads the mailbox fields needed by the page.
- `state` identifies whether the stored forwarding test is waiting.
- `deadlineAt` is the server-provided deadline for the current run.

### Starting A Run

The hook commits `runForwardingTest` with the mailbox identifier. The mutation returns the mailbox fragment and any mailbox-level user errors. A returned user error is converted to a mailbox-specific message and shown as a destructive toast.

A top-level Relay failure is handled separately. When the error includes `EMAIL_FORWARDING_TEST_SEND_FAILED`, the hook tells the user to verify the mailbox address and retry. Other failures use the general mailbox request error message.

The hook returns:

| Return value | Meaning |
| --- | --- |
| `run` | Starts a new forwarding test. |
| `isStarting` | Relay mutation state indicating that a start request is in progress. |
| `waiting` | Whether the stored mailbox run currently has `WAITING` state. |

### Polling And Cleanup

When `waiting` is true, the hook refreshes the caller's query every 3 seconds. It stops when the server changes the run state, the deadline grace period expires, or the component unmounts. The safety cap is based on the later of the server deadline and a 60-second local run window, plus 30 seconds of grace.

Each refresh is network-only so the hook does not mistake a stale Relay record for progress. Timers and active Relay subscriptions are cleared during effect cleanup, preventing updates from a disposed mailbox page.

## Send As Sign-In Check Behavior

`useSendAsSignInCheck` manages the asynchronous provider authorization path for sending replies from the configured mailbox address. Its `UseSendAsSignInCheckArgs` contract accepts:

- `mailbox`, a Relay fragment reference that may be null while the mailbox is loading.
- `pollQuery`, the caller's mailbox query, also parameterized by `id`.
- `showsRefusal`, which determines whether a refused provider result is rendered by the card or reported through a toast.

The hook's fragment reads `id`, `supportAddress`, `provider`, `replyState`, and the nested `sendAsSignIn` result containing `outcome` and `account`.

### Return From The Provider

The hook reads the `emailSignIn` search parameter, translates it with `emailSignInReturnOf`, and removes it from the URL once the mailbox is available. A return message is shown only once per page instance. This avoids repeating a result after reloads or shared links.

The desktop shell has a special path: provider authentication runs in the system browser, so the page does not necessarily receive a return parameter. If an unresolved Send As attempt exists, the hook follows it directly from the mailbox state.

### Polling Rules

Pending checks are refreshed every 3 seconds. A page follows a returned pending attempt or an attempt already being checked for up to 120 seconds. An attempt open in the system browser is followed without this client-side two-minute cap because the server owns its expiry.

When an outcome is available, the hook emits the appropriate outcome message with provider, support address, and account context. If the two-minute client limit is reached first, it sets its internal give-up state and displays `CHECK_STILL_RUNNING` rather than continuing to issue requests.

The hook returns:

| Return value | Meaning |
| --- | --- |
| `awaiting` | The page is following a pending sign-in outcome. |
| `form` | The presentation state for the Send As card, or null while the mailbox is unavailable. |

Polling is cancelled on unmount, when the attempt settles, or when the hook no longer needs to follow the operation. As with forwarding tests, paused sessions do not trigger repeated network reads.

## Sign In Status Action

`useSignInAction` is the mailbox page adapter for the `MailboxAction.SIGN_IN` action. It reads mailbox `id` and `actions`, then composes `useSendAsSignIn` with `useSendAsSignInCheck`.

The action is available when the server advertises `MailboxAction.SIGN_IN` or when a sign-in check is already awaiting an outcome. This allows a page opened by the provider return flow to continue showing a running action even if the normal action list no longer includes Sign In.

The returned `RunningAction` contract contains:

- `onClick`, wired to the Send As sign-in starter.
- `running`, true while the sign-in request is starting or while the outcome is being followed.

If the mailbox is unavailable and no pending check needs to be shown, the hook returns `undefined`, allowing the page to omit the action entirely.

## State And Cancellation Model

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Starting: User action
    Starting --> Waiting: Server accepts request
    Starting --> Idle: Request rejected
    Waiting --> Polling: Mailbox reports pending
    Polling --> Polling: Refresh after 3 seconds
    Polling --> Succeeded: Terminal outcome
    Polling --> Failed: User error or request error
    Polling --> TimedOut: Client safety limit
    Polling --> Cancelled: Component unmounts
    Succeeded --> [*]
    Failed --> [*]
    TimedOut --> [*]
    Cancelled --> [*]
```

The hooks deliberately separate server state from local control state. The mailbox record is the source of truth for whether a run or sign-in has settled. Local state only tracks concerns such as whether a URL return was already announced, whether a timeout message was shown, and whether the current effect has been cancelled.

## Error And Feedback Handling

The module distinguishes several failure classes:

1. **Mutation user errors:** Returned in the GraphQL payload and converted to mailbox-specific text.
2. **Top-level forwarding send failure:** Identified by `EMAIL_FORWARDING_TEST_SEND_FAILED` and shown with an address-checking instruction.
3. **General request failures:** Passed through mailbox request error formatting.
4. **Provider outcomes:** Converted by Send As presentation helpers, including account and provider context.
5. **Client polling timeout:** Reported with `CHECK_STILL_RUNNING` while the server continues to own any still-open attempt.
6. **Session pause:** Not presented as an operation failure; polling is deferred until `sessionPollsAllowed` permits another request.

## Dependency Relationships

The module consumes the following application and shared-library capabilities:

- React effects, refs, state, and client-component execution.
- React Relay mutations, fragments, environments, tagged queries, and network-only fetches.
- Next.js navigation APIs for cleaning the provider return parameter.
- Shared OpenFrame Frontend Core toast behavior from `@flamingo-stack/openframe-frontend-core/hooks`.
- Local mailbox error, Send As presentation, scalar parsing, session polling, generated GraphQL types, and schema enums.

The module does not publish a separate package. It is application-local behavior within the OpenFrame OSS Frontend app. The repository's pinned shared frontend dependency is `@flamingo-stack/openframe-frontend-core` version `0.0.1124` from the configured package preview source.

## Source Files

The implementation files described by this document are:

- [Forwarding Test Hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/email-to-ticket/components/forwarding/use-forwarding-test.ts)
- [Send As Sign-In Check Hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/email-to-ticket/components/sign-in/use-send-as-sign-in-check.ts)
- [Sign-In Action Hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/email-to-ticket/components/sign-in/use-sign-in-action.ts)

## Maintenance Guidance

When changing these hooks, preserve the following invariants:

- Keep polling network-only and cancel timers and Relay subscriptions during cleanup.
- Do not poll while `sessionPollsAllowed()` is false.
- Treat mailbox state returned by the server as authoritative for completion.
- Keep provider return parameters one-shot by removing them from the URL after processing.
- Preserve the distinct user-error, top-level error, provider-outcome, and timeout feedback paths.
- Keep the caller-provided query contract compatible with an `id` variable and the fields required by the page.
