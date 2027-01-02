# Mingo Tour Types

The Mingo Tour Types module defines the public TypeScript contracts for the Mingo Getting Started tour and implements the hook that coordinates its lifecycle. It connects the tour UI to the host chat state, onboarding persistence, navigation, analytics, feature flags, and the optional Fae client assistant.

The module is implemented in [`use-mingo-tour.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/mingo/tour/use-mingo-tour.tsx). Although the module is named for its types, its principal runtime export is `useMingoTour`; the `MingoTourInput` and `MingoTour` interfaces describe the boundary between that hook and the Mingo shell.

## Purpose and Scope

Mingo Tour Types supports an onboarding tour that runs inside Mingo's conversation composer. It is responsible for:

- Establishing which conversation owns the tour.
- Creating and recording the shared `Welcome to OpenFrame` conversation when onboarding starts.
- Adding a local greeting to the conversation after the message history is fully loaded.
- Rendering the Getting Started block above the composer while the conversation is visible.
- Routing each tour action to its destination and sending its prompt through the supplied chat state.
- Recording completed steps, finishing onboarding, or skipping onboarding.
- Preserving correct behavior across reloads, multiple devices, archived conversations, and delayed conversation creation.

The hook does not own the underlying chat transport, conversation store, onboarding API, or tour-step catalogue. Those are supplied through the input contract or imported application services.

## Module Position

Mingo Tour Types sits in the web application's Mingo tour area. It consumes shared frontend-core chat state and hooks, while coordinating application-local onboarding and navigation services.

```mermaid
flowchart LR
    Shell["Mingo-first shell"] --> Hook["useMingoTour"]
    Hook --> Chat["UnifiedChatState"]
    Hook --> Onboarding["Onboarding mutations and store"]
    Hook --> TourSteps["Tour steps and prompts"]
    Hook --> Navigation["Router and opened section"]
    Hook --> Block["Getting Started block"]
    Hook --> Greeting["Local tour greeting"]
    Hook --> Analytics["Dashboard activity analytics"]
    Hook --> Fae["Optional Fae client assistant"]
```

## Public Contracts

### `MingoTourInput`

`MingoTourInput` is the host-provided contract for mounting the tour hook.

| Field | Type | Role |
| --- | --- | --- |
| `state` | `UnifiedChatState` | Current Mingo conversation state, including the active dialog, messages, loading state, message sender, and archive operation. |
| `createNamedDialog` | `(title: string) => Promise<string \| null>` | Creates an empty named conversation and opens it, returning its identifier when successful. |
| `dialogNotFound` | `boolean` | Indicates that the currently open conversation was not found for the viewer. |
| `dialogCreatedAt` | `string \| null \| undefined` | Server creation timestamp used to date the injected greeting. |
| `onStepOpened` | `(href: string) => void` | Optional callback invoked when a step opens its destination section. |
| `onScreen` | `boolean` | Indicates whether the conversation is currently visible on screen rather than merely present behind the page. |
| `onClose` | `() => void` | Optional host callback for closing the visible conversation. |
| `held` | `boolean` | Prevents actions while a restored conversation is not yet known to exist. |

`dialogCreatedAt`, `onScreen`, `onClose`, and `held` are optional to keep the host integration compatible with different Mingo surfaces. The hook supplies defaults of `null`, `false`, `undefined`, and `false` respectively.

### `MingoTour`

The hook returns the decorated chat state and an optional React node to place above the composer.

| Field | Type | Meaning |
| --- | --- | --- |
| `state` | `UnifiedChatState` | The supplied state, potentially with the tour greeting prepended and archive behavior decorated. |
| `aboveComposer` | `ReactNode` | The Getting Started block and skip confirmation dialog when the tour should be shown; otherwise `null`. |

The returned state remains compatible with the host chat shell. Consumers render `aboveComposer` in the composer dock and continue rendering `state` through the normal Mingo chat path.

## Core State Model

The hook derives four important identities:

1. **Onboarding status** — onboarding is in progress when a user exists and is neither completed nor skipped.
2. **Recorded dialog** — the server-side `tourDialogId` identifies the conversation shared across the user's devices.
3. **Created dialog** — `createdDialogId` temporarily holds a conversation created locally before the server mutation finishes.
4. **Active dialog** — the tour is active only when onboarding is in progress and either a recorded dialog or a local handoff exists.

The local candidate prevents duplicate conversation creation while the server-side record is still in flight. If the remembered conversation is reported missing while active, it is treated as gone and a replacement conversation can be created and recorded.

```mermaid
stateDiagram-v2
    [*] --> NotStarted
    NotStarted --> CreatingConversation: Start with Mingo handoff
    CreatingConversation --> Active: Conversation created and recorded
    Active --> Active: Step prompt sent
    Active --> Finished: Finish tour
    Active --> Skipped: Skip confirmed
    Active --> Aside: Close tour block
    Aside --> Active: Continue or conversation visible
    Active --> Recreating: Recorded dialog missing
    Recreating --> Active: Replacement recorded
    Finished --> [*]
    Skipped --> [*]
```

## Conversation Lifecycle

### Starting the Tour

The hook reads onboarding state from `useOnboardingStore` and a local handoff marker from `useTourState`. The tour is considered active when the user has started onboarding and either the server already knows the tour dialog or the current device has a handoff marker.

When no dialog identifier is available, an effect calls `createNamedDialog` with `TOUR_DIALOG_TITLE`. A `creatingRef` guards the asynchronous operation so a rerender cannot create a second conversation. A successful result is stored locally and passed to `setTourDialogInBackground`, making the same conversation discoverable on the user's other devices.

A failed creation is not retried in a render loop. It can be attempted again after a later mount or lifecycle pass.

### Restoring or Replacing a Conversation

A restored conversation may be unresolved while the host reloads. The `held` input disables actions during that period. If the active dialog is confirmed missing, the hook clears its effective dialog identity and allows creation of a replacement.

This distinction is important: a missing remembered conversation is not treated as a completed tour. The replacement is recorded in place of the missing conversation, allowing onboarding to continue.

### Showing the Getting Started Block

The block is shown only when:

- A valid tour dialog exists.
- That dialog is the active conversation in the supplied chat state.
- The conversation is on screen, or it has not been set aside with the block's close control.

Closing the block calls `useGettingStartedAside` and then the host's `onClose` callback. The conversation behaves like an ordinary chat that has been set aside: the block is not displayed over unrelated pages, but it becomes available again when the conversation is visible.

## Greeting Injection

The hook injects a local assistant message at the head of the tour conversation. The greeting is added only when:

- The active conversation is the tour conversation.
- The message history has no older pages remaining.
- The greeting's dialog identity matches the active dialog.

Waiting for `hasMoreMessages` to become false prevents the greeting from appearing in the middle of a history page. The generated message has a stable identifier based on the dialog identifier, assistant role, the computed start timestamp, and text returned by `tourGreeting(firstName)`.

The timestamp uses the best available source in this order:

1. `dialogCreatedAt` from the server.
2. The local tour handoff's `startedAt` value.
3. A timestamp captured when the hook instance mounted.

The greeting remains available after completion or skipping because the recorded tour conversation can still be revisited. It also prevents a tour that ended before any chip was used from appearing empty after being unarchived.

## Step and Action Flow

Tour definitions are supplied by the tour-step catalogue through `tourSteps({ softwareManagement })`. The `software-management` feature flag changes the second Devices action: it can describe installed software and vulnerabilities when enabled, or disk space when disabled.

Each `TourStep` contains a backend-facing `userStep`, display metadata, actions, and optionally an Fae action. Each `TourAction` provides a label, destination, icon, and either a static prompt or a device-dependent prompt. Device-dependent actions are offered only after a `TourDevice` has resolved the first device's record link and name.

```mermaid
sequenceDiagram
    participant User
    participant Block as Getting Started block
    participant Hook as useMingoTour
    participant Chat as Mingo chat state
    participant Page as Destination section
    participant API as Onboarding API

    User->>Block: Select step chip
    Block->>Hook: onAction(step, action, device)
    Hook->>Page: Navigate to action href
    Hook->>Chat: sendMessage(prompt)
    Chat-->>Hook: Send result
    alt Send succeeds
        Hook->>API: Complete backend user step
    else Send fails or is refused
        Hook-->>Block: Keep step incomplete
    end
```

The action handler applies these guards:

- `held` returns false without sending anything.
- `isLoading` shows a `Mingo is busy` toast and returns false.
- A missing device-dependent prompt returns false.
- Otherwise, the destination is pushed first, `onStepOpened` is notified, and the prompt is sent through `sendMessage`.

A step is marked complete only after the message send succeeds. Existing server-completed steps are not submitted again. This ensures that navigation or a failed send does not falsely advance onboarding.

## Completion, Skipping, and Archiving

### Completing the Tour

The Getting Started block's finish action calls `completeUserInBackground`. Completion changes the onboarding progress record, which causes the block to disappear on this device. The same server state also allows another device or tab to remove its remembered Getting Started view through the `ended` effect.

### Skipping the Tour

Skip is a two-stage operation:

1. The block opens a warning `ConfirmDialog`.
2. Confirmation calls `skipUser`.

On a successful skip, the dialog closes and `trackDashboardActivity` records `SKIP_ONBOARDING_MINGO`. A pending mutation keeps the confirmation dialog in its pending state. If the mutation fails, the dialog remains available rather than silently ending the tour.

### Archiving the Tour Conversation

The returned state wraps `archiveDialog`. It always awaits the original archive operation. If the archived identifier is the active tour dialog, it then calls `skipUserInBackground`, treating archiving as setting the tour aside by ending its current onboarding presentation. Reset Onboarding can later restore the onboarding flow.

## Component Interaction

```mermaid
flowchart TD
    Input["MingoTourInput"] --> Hook["useMingoTour"]
    Store["Onboarding store"] --> Status["Progress status"]
    Handoff["Tour handoff state"] --> Status
    Status --> Dialog["Dialog identity"]
    Dialog --> Creation["Create or restore conversation"]
    State["UnifiedChatState"] --> Dialog
    State --> Greeting["Greeting eligibility"]
    Steps["tourSteps and feature flag"] --> Block["Getting Started block"]
    Dialog --> Block
    Done["Completed backend steps"] --> Block
    Block --> Action["Action handler"]
    Action --> Send["sendMessage"]
    Action --> Navigate["Router navigation"]
    Send --> Complete["Complete step"]
    Block --> Finish["Complete onboarding"]
    Block --> Skip["Confirm and skip"]
    Hook --> Output["Decorated state and aboveComposer"]
```

## Dependency Contracts

### Shared Chat State

`UnifiedChatState` supplies the active dialog identifier, messages, pagination state, loading state, message sender, and archive function. The hook treats this state as the source of truth for whether the tour conversation is currently open.

### Onboarding Services

`useOnboardingMutations` supplies background operations for recording the tour dialog, completing a step, completing the user, skipping the user, and skipping in response to an archive. `useOnboardingStore` supplies the current progress record, including completion state, skip state, recorded dialog identifier, and completed steps.

### Tour-Step Definitions

The step catalogue supplies `TourAction`, `TourDevice`, `TourStep`, and `TourStepOptions` contracts. The hook consumes the catalogue through `tourSteps`, `tourPrompt`, and `tourGreeting`; it does not duplicate step labels, routes, prompts, or backend step identifiers.

### Host and Platform Services

The hook also integrates with:

- `useRouter` for opening the section associated with an action.
- `useToast` for the busy-state feedback.
- `useAuthStore` for the user's first name, identifier, and greeting lifecycle.
- `useFeatureFlag` for software-management-specific wording.
- `canOpenFaeApp` and `openFaeApp` for the optional Fae action.
- Dashboard analytics for recording a confirmed skip.

## Edge Cases and Invariants

- **No user record:** onboarding is inactive and no conversation is created.
- **Completed or skipped user:** the block is removed and remembered Getting Started layout state is cleared.
- **Conversation creation in flight:** `creatingRef` prevents duplicate creation.
- **Conversation not found:** the remembered identity is replaced rather than treated as finished.
- **History still loading:** the greeting is withheld until older messages are loaded.
- **Mingo is answering:** actions are rejected with a toast and remain incomplete.
- **Restoration unresolved:** `held` disables chips and the block's busy state matches the locked composer.
- **Device-dependent action without a device:** no prompt is sent.
- **Failed message send:** no backend step completion is recorded.
- **Closed block:** the conversation can remain open without showing the block over every page.
- **Remote completion or skip:** local remembered Getting Started view state is cleared.

## Maintenance Guidance

When changing this module:

1. Preserve the `MingoTourInput` boundary so hosts can continue supplying their own chat and dialog lifecycle.
2. Keep conversation creation idempotent across rerenders and delayed server recording.
3. Do not mark a step complete before `sendMessage` confirms success.
4. Keep the greeting conditional on complete history loading so it remains the first message.
5. Treat server onboarding state as authoritative for completion, skip, and cross-device behavior.
6. Keep user-facing step content and device-specific prompt construction in the tour-step definitions rather than duplicating it here.
7. Preserve the archive wrapper's ordering: archive first, then update onboarding state.
8. Keep Markdown and source links aligned with the repository path `flamingo-stack/openframe-oss-frontend`.

## Summary

Mingo Tour Types is the lifecycle adapter between Mingo's chat shell and the Getting Started onboarding experience. Its contracts define a small, host-controlled API, while `useMingoTour` supplies the coordination needed for a resilient tour: one shared conversation, a stable local greeting, guarded prompt delivery, server-backed progress, cross-device cleanup, and explicit handling for close, skip, finish, archive, and restore scenarios.
