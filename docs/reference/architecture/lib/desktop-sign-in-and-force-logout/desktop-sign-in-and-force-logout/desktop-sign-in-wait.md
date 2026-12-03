# Desktop Sign-In Wait

The Desktop Sign-In Wait module provides the browser-side coordination state for desktop sign-in flows. It records the browser login destination, optionally associates the flow with an email address, exposes a deadline, and lets authentication screens subscribe to changes without coupling the state to a React component.

The module is implemented in [`apps/web/src/lib/desktop-sign-in-wait.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/desktop-sign-in-wait.ts). It contains one public interface, one timeout constant, and four public functions.

## Purpose And Scope

Desktop sign-in begins in the desktop shell but is completed in the user's browser. The Desktop Sign-In Wait module bridges those two contexts:

- The desktop-facing login code publishes a pending browser sign-in.
- Authentication screens read the pending value and replace the normal form with a waiting experience.
- UI code subscribes to the module so it can re-render when a wait starts or ends.
- The caller receives an end function that can safely clear only the wait it started.

The module deliberately does not render UI, open tabs, perform authentication, or communicate with the desktop shell. Those responsibilities remain with callers such as `nativeLogin`, authentication screens, and the shell integration.

## Architecture Overview

The implementation is a small observable module store. A single module-level value represents the active wait, while a `Set` stores change listeners.

```mermaid
flowchart TD
    NativeLogin["Desktop browser sign-in caller"] --> Begin["beginDesktopSignInWait"]
    Begin --> Store["Module-level current wait"]
    Store --> Getter["getDesktopSignInWait"]
    Store --> Publish["publish"]
    Publish --> Listeners["Listener set"]
    Listeners --> AuthScreens["Authentication screens"]
    AuthScreens --> Getter
    Begin --> Ender["Wait-specific end function"]
    Ender --> Publish
```

The state is intentionally outside component state. A wait can outlive the screen that initiated it, and `nativeLogin` is not itself a component. This makes the wait available to whichever authentication screen is currently mounted.

## Core Data Model

### Desktop Sign In Wait

`DesktopSignInWait` describes one active browser sign-in attempt:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `loginUrl` | `string` | Yes | Browser URL for the sign-in flow. Opening it again starts the same flow in a new tab. |
| `email` | `string` | No | The user's email when it is known before browser authentication begins. |
| `deadline` | `number` | Yes | Epoch time in milliseconds at which the desktop shell gives up waiting. |

The object is retained by reference. That identity is important because the end function compares the active value with the exact object it started.

### Login Timeout

`DESKTOP_LOGIN_TIMEOUT_MS` is the shared web-side representation of the shell's `LOGIN_TIMEOUT` and is set to five minutes:

```typescript
export const DESKTOP_LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
```

The constant documents and centralizes the expected timeout duration. The source comment notes that a web test reads the shell timeout from the desktop implementation, so changes to either side should remain synchronized.

## Public API

### `subscribeDesktopSignInWait`

```typescript
subscribeDesktopSignInWait(listener: () => void): () => void
```

Registers a listener and returns an unsubscribe function. Registration does not immediately invoke the listener; the listener is called when `publish` changes the current wait.

The returned function removes the same listener from the `Set`. Repeated unsubscription is harmless because `Set.delete` is idempotent.

### `getDesktopSignInWait`

```typescript
getDesktopSignInWait(): DesktopSignInWait | null
```

Returns the active wait or `null` when no browser sign-in is pending. Consumers use this as the synchronous snapshot for their current render or state adapter.

### `beginDesktopSignInWait`

```typescript
beginDesktopSignInWait(wait: DesktopSignInWait): () => void
```

Publishes a wait immediately and returns a function that ends that specific wait. Starting a new wait supersedes any previous wait. Calling the older end function afterward has no effect if a newer wait is active.

### Internal `publish`

```typescript
publish(next: DesktopSignInWait | null): void
```

Updates the module-level value and invokes every registered listener synchronously. It is private to the module so all changes pass through the same notification path.

## State Lifecycle

A normal flow has four stages:

1. A caller creates a `DesktopSignInWait` object with a login URL and deadline.
2. `beginDesktopSignInWait` stores it and notifies authentication screens.
3. The waiting screen reads the object and may use the URL, email, and deadline to present status or offer another browser launch.
4. The returned end function clears the state when that exact wait finishes.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Waiting: beginDesktopSignInWait
    Waiting --> Idle: matching end function
    Waiting --> Waiting: newer wait supersedes current wait
    Waiting --> Waiting: older end function ignored
    Idle --> [*]
```

The state machine has no explicit timeout worker. The module stores the deadline; a caller is responsible for deciding when the shell has given up and invoking the returned end function or otherwise publishing the terminal state through the surrounding integration.

## Component Interaction

The following sequence shows the separation between the sign-in initiator, the module store, and the authentication UI.

```mermaid
sequenceDiagram
    participant Login as Native login
    participant Store as Desktop Sign In Wait store
    participant Screen as Authentication screen
    Login->>Store: beginDesktopSignInWait(wait)
    Store->>Screen: notify registered listener
    Screen->>Store: getDesktopSignInWait()
    Store-->>Screen: active wait
    Screen-->>Login: render waiting experience
    Login->>Store: end wait
    Store->>Screen: notify registered listener
    Screen->>Store: getDesktopSignInWait()
    Store-->>Screen: null
```

The notification carries no payload. Listeners are expected to call `getDesktopSignInWait` after notification to obtain the latest snapshot.

## Supersession And Race Protection

The most important behavioral guarantee is that ending one sign-in cannot accidentally clear a newer sign-in. Consider two attempts, A and B:

```mermaid
flowchart TD
    StartA["Start wait A"] --> ActiveA["Current is A"]
    ActiveA --> StartB["Start wait B"]
    StartB --> ActiveB["Current is B"]
    ActiveB --> EndA["End function for A runs"]
    EndA --> Guard["current === A?"]
    Guard -->|"No"| KeepB["Keep B active"]
    ActiveB --> EndB["End function for B runs"]
    EndB --> GuardB["current === B?"]
    GuardB -->|"Yes"| Clear["Publish null"]
```

`beginDesktopSignInWait` closes over the `wait` object supplied for that invocation. Its returned function executes `publish(null)` only when `current === wait`. Therefore:

- A stale completion callback from an older attempt cannot remove a newer screen.
- The identity check also prevents an old shell response from changing current UI state.
- The caller should keep and invoke the end function associated with each individual attempt rather than attempting to clear the module indirectly.

## Notification Semantics

The listener collection uses a `Set`:

- Registering the same function more than once still produces one stored entry.
- Publishing iterates over the listeners synchronously.
- A listener can unsubscribe through the function returned by `subscribeDesktopSignInWait`.
- The module does not catch listener exceptions, so a consumer should keep its callback small and safe.
- The module does not queue or replay notifications. A newly subscribed listener must call `getDesktopSignInWait` to obtain the current state.

These semantics make the store suitable for an external-store adapter or a small component hook while keeping the module independent of a UI framework.

## Data Flow And Ownership

```mermaid
flowchart LR
    Shell["Desktop shell"] -->|"login URL and deadline"| Login["Browser sign-in caller"]
    Login -->|"DesktopSignInWait"| Store["Module store"]
    Store -->|"snapshot"| UI["Authentication screen"]
    UI -->|"reopen loginUrl"| Browser["Browser tab"]
    Shell -->|"completion or timeout"| End["Attempt end callback"]
    End --> Store
```

The module owns only the in-memory snapshot and listener lifecycle. The surrounding system owns:

- Constructing the login URL.
- Opening or reopening a browser tab.
- Determining when the desktop shell has completed or abandoned the flow.
- Rendering the waiting state.
- Persisting authentication state, if applicable.

No state is persisted to local storage, cookies, or a server by this module. Reloading the web application resets `current` to `null` because the store is initialized in memory.

## Error And Edge-Case Behavior

### Empty State

Before any wait begins, and after a matching end function clears one, `getDesktopSignInWait()` returns `null`. Consumers should treat this as the normal sign-in form or authenticated-flow state rather than as an error.

### Repeated End Calls

Calling the same end function multiple times is safe. The first call clears the matching wait; subsequent calls fail the identity check because `current` is already `null`.

### Ending An Older Wait

If a newer wait has replaced the original, ending the original is a no-op. This is intentional race protection, not an error condition.

### Unsubscribe After Cleanup

Unsubscribing a listener that has already been removed is safe. Consumers should still unsubscribe when their screen unmounts to avoid retaining callbacks unnecessarily.

### Invalid Values

The module provides TypeScript types but does not perform runtime validation. Callers are responsible for supplying a usable URL, a meaningful epoch-millisecond deadline, and an optional email in the expected format.

## Testing Considerations

Tests for this module should verify observable behavior rather than private implementation details:

1. The initial snapshot is `null`.
2. Beginning a wait makes the exact object available through `getDesktopSignInWait`.
3. Beginning a wait notifies registered listeners.
4. Unsubscribing prevents later notifications.
5. The matching end function clears the wait and notifies listeners.
6. Repeated end calls do not produce unintended state changes.
7. Starting wait B after wait A causes A's end function to leave B active.
8. The timeout constant remains aligned with the desktop shell's configured login timeout.

A test that needs to inspect notifications should read the current snapshot inside the callback, because callbacks receive no arguments.

## Integration Guidance

When integrating a new desktop sign-in entry point:

1. Build a complete `DesktopSignInWait` value.
2. Call `beginDesktopSignInWait` before or as the browser flow starts.
3. Retain the returned end function with the same attempt.
4. Invoke that function when the attempt completes or is abandoned.
5. Ensure a newer attempt can supersede an older one without sharing cleanup callbacks.
6. Let the authentication UI subscribe and read the snapshot instead of importing component state from the initiating caller.

When changing the timeout, update the shell's `LOGIN_TIMEOUT` and the web constant together, then update the related test coverage. The module itself should remain focused on state publication and identity-safe cleanup.

## Summary

Desktop Sign-In Wait is a minimal synchronization boundary between desktop-shell sign-in attempts and browser authentication screens. Its module-level store keeps the wait independent of component lifetime, its listener API supports reactive screens, and its identity-based cleanup prevents stale sign-in attempts from clearing newer ones. The module stores coordination data only; browser navigation, timeout decisions, authentication, and presentation belong to its callers.
