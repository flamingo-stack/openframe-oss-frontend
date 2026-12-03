# Utils After Page Load

The Utils After Page Load module provides a small browser-side scheduling helper for work that should run after the page has completed loading and the browser has an opportunity to become idle. It is designed for non-critical work, such as initializing closed widgets or starting analytics, without competing with the first paint or application hydration.

The module is supplied by the OpenFrame Frontend Core library and consumed by the OpenFrame OSS Frontend application through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Module Scope

The module contains one public utility:

- `afterPageLoad` — schedules a callback after page load and browser idle time, with a maximum wait and cancellation support.

Source implementation: [after-page-load.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/after-page-load.ts) in the OpenFrame OSS Library.

## Architecture Overview

Utils After Page Load is a platform utility rather than a React component or application service. It checks whether it is running in a browser, waits for the document's load milestone when necessary, and then selects the best available scheduling mechanism.

```mermaid
flowchart TD
    Caller["Application caller"] --> Utility["afterPageLoad utility"]
    Utility --> Environment["Browser environment check"]
    Environment --> Ready["Document already complete"]
    Environment --> Loading["Document still loading"]
    Loading --> LoadEvent["One-time load listener"]
    Ready --> IdleSelection["Idle scheduling selection"]
    LoadEvent --> IdleSelection
    IdleSelection --> IdleCallback["requestIdleCallback"]
    IdleSelection --> TimeoutFallback["setTimeout fallback"]
    IdleCallback --> Work["Deferred callback"]
    TimeoutFallback --> Work
    Caller --> Cancel["Cancellation function"]
    Cancel --> Cleanup["Remove listener and cancel pending work"]
```

### Ownership And Runtime Location

The implementation belongs to the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. In this repository, it is a consumed library capability rather than a locally owned application file. The package is pinned to the package preview reference recorded for OpenFrame OSS Frontend:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The helper runs in the browser when invoked by an application. It does not perform network requests, read application state, or depend on NATS or GraphQL.

## Public API

### `afterPageLoad`

```typescript
function afterPageLoad(run: () => void, maxWaitMs?: number): () => void
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `run` | `() => void` | Required | Callback executed after the page-load and idle scheduling conditions are satisfied. |
| `maxWaitMs` | `number` | `2000` | Maximum delay supplied to the idle scheduler. It bounds how long the callback may wait for browser idle time when idle-callback support exists. |

The return value is a cancellation function. Calling it prevents the callback from being scheduled or from taking effect if it has not yet run, and releases pending listener or timer resources.

## Execution Lifecycle

The function has four main phases:

1. **Environment guard** — when `window` is unavailable, such as during server-side rendering, the function returns a no-op cancellation function and does not access browser APIs.
2. **Load coordination** — if `document.readyState` is already `complete`, scheduling begins immediately. Otherwise, the utility registers a one-time `load` listener.
3. **Idle scheduling** — after load, the utility uses `requestIdleCallback` when available and passes `maxWaitMs` as its timeout. Browsers without that API use a zero-delay timer instead.
4. **Cancellation and cleanup** — the returned function marks the operation as cancelled, removes the load listener, cancels an idle callback when possible, and clears a fallback timer when one exists.

```mermaid
stateDiagram-v2
    [*] --> Guarding
    Guarding --> Noop: "No window"
    Guarding --> Inspecting: "Browser available"
    Inspecting --> WaitingForLoad: "Document is not complete"
    Inspecting --> Scheduling: "Document is complete"
    WaitingForLoad --> Scheduling: "Load event"
    Scheduling --> IdleWait: "Idle callback supported"
    Scheduling --> TimerWait: "Idle callback unavailable"
    IdleWait --> Executing: "Idle period or timeout"
    TimerWait --> Executing: "Timer fires"
    WaitingForLoad --> Cancelled: "Cancellation"
    IdleWait --> Cancelled: "Cancellation"
    TimerWait --> Cancelled: "Cancellation"
    Noop --> [*]
    Executing --> [*]
    Cancelled --> [*]
```

## Scheduling And Fallback Behavior

### Browser Environment Guard

The first check is `typeof window === 'undefined'`. This keeps the utility safe to import or call from server-rendered code. In that case, no callback is run and the returned function has no effect.

This guard is important because the implementation also relies on `document`, `window.addEventListener`, and browser scheduling APIs. Those values are only read after the browser environment has been established.

### Load State Handling

When the document is already complete, the utility invokes its internal scheduling step immediately. This avoids waiting for an event that has already occurred.

When the document is still loading, the utility registers `whenIdle` on the `load` event with `{ once: true }`. The callback therefore waits until the browser has completed page loading before entering the idle scheduling phase.

### Preferred Idle Scheduling

If `requestIdleCallback` exists, `afterPageLoad` passes the callback and an options object containing `timeout: maxWaitMs`. This allows the browser to defer work until it is idle while still ensuring that a continuously busy page does not postpone the work indefinitely.

The implementation stores the returned idle handle so the cancellation function can call `cancelIdleCallback` when the browser provides it.

### Timer Fallback

Some browsers do not expose `requestIdleCallback`. In that case, the utility uses `setTimeout(run, 0)` after the page-load condition is met. This fallback does not provide true idle-period scheduling, but it still moves non-critical work out of the current execution turn and preserves compatibility with browsers lacking the idle callback API.

```mermaid
flowchart LR
    Load["Page load condition met"] --> Supports["Idle callback available?"]
    Supports -->|"Yes"| Request["requestIdleCallback with timeout"]
    Supports -->|"No"| Timer["setTimeout with zero delay"]
    Request --> Run["Run deferred work"]
    Timer --> Run
    Request -.->|"Cancellation"| CancelIdle["cancelIdleCallback"]
    Timer -.->|"Cancellation"| ClearTimer["clearTimeout"]
```

## Cancellation Semantics

The returned cancellation function is part of the utility's contract and should be retained when the caller may unmount, navigate, or otherwise invalidate the deferred work.

Cancellation performs the following operations:

- Sets an internal `cancelled` flag.
- Removes the `load` listener, whether or not the load event has fired.
- Cancels the pending idle callback when an idle handle exists and cancellation is supported.
- Clears the fallback timer when a timer exists.

The internal `whenIdle` function checks the cancellation flag before scheduling the callback. This prevents a cancellation that occurs before the load event from creating new deferred work.

Cancellation does not attempt to interrupt a callback that has already begun executing. As with other JavaScript callbacks, callers should make the callback itself safe if it can outlive a component or route.

## Data And Control Flow

The utility has no business-data flow. Its inputs are a callback and a scheduling bound; its outputs are browser scheduling side effects and a cleanup function.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Utility as "afterPageLoad"
    participant Document as "Document"
    participant Browser as "Browser scheduler"
    participant Work as "Deferred work"
    Caller->>Utility: "Provide callback and optional max wait"
    Utility->>Document: "Read readyState"
    alt document is complete
        Utility->>Browser: "Request idle callback or timer"
    else document is still loading
        Utility->>Document: "Register one-time load listener"
        Document-->>Utility: "Dispatch load"
        Utility->>Browser: "Request idle callback or timer"
    end
    Browser-->>Work: "Invoke callback"
    Caller->>Utility: "Optionally invoke cancellation"
    Utility->>Browser: "Cancel pending scheduled work"
```

## Usage Guidance

Use `afterPageLoad` for work that is useful but not required for the first visible page state. Suitable examples include:

- Starting a widget that initially renders closed.
- Initializing passive tracking after the primary interface is usable.
- Preparing secondary integrations that do not affect the initial route.
- Performing browser-only enhancement after hydration.

Do not use it for work required to render the initial page, establish authentication before protected content can display, or complete a user action that is already in progress. Deferring those operations can create visible delays or inconsistent state.

A typical browser-side usage pattern is:

```typescript
const cancel = afterPageLoad(() => {
  initializeClosedWidget()
})

// Call cancel if the owning route or component becomes invalid before execution.
cancel()
```

The example demonstrates the lifecycle contract only. The utility itself does not provide `initializeClosedWidget`; callers supply their own callback.

## Performance Considerations

The module is intended to protect the critical rendering path. Running non-essential work after load and during idle time reduces competition with first paint and hydration, which is especially relevant on constrained mobile devices.

The default two-second bound is a compromise between deferring optional work and preventing indefinite starvation. Callers may supply another value when the work has a different urgency, but a shorter bound increases the chance that the work competes with post-load activity, while a longer bound delays integrations on busy pages.

The fallback timer should be understood as a compatibility mechanism, not an equivalent implementation of browser idle scheduling. It waits for the next timer turn rather than waiting for an idle period.

## Error And Reliability Boundaries

`afterPageLoad` does not wrap `run` in a `try`/`catch` block. Exceptions thrown by the caller's callback therefore follow the normal browser execution behavior for the selected scheduling mechanism. If the deferred operation can fail independently, the caller is responsible for handling that failure.

The utility also does not deduplicate callbacks. Each invocation creates its own load listener or scheduled task. Callers that need at-most-once behavior across multiple owners must provide that coordination externally.

## Testing Considerations

Tests for this module should cover the observable scheduling contract rather than browser implementation details alone:

- Calling the function without a browser global returns a no-op cancellation function.
- A complete document schedules work without waiting for a load event.
- An incomplete document waits for a one-time load event.
- `requestIdleCallback` receives the callback and the configured timeout.
- The timer fallback runs when idle-callback support is absent.
- Cancellation prevents work scheduled after load from being created.
- Cancellation clears an existing timer or idle callback.
- The callback is not invoked after cancellation while it is still pending.

When testing the fallback path, fake timers can make the zero-delay timer deterministic. When testing the preferred path, provide controlled implementations of `requestIdleCallback` and `cancelIdleCallback` so the test can assert handle registration and cleanup.

## Integration Boundaries

Utils After Page Load is intentionally isolated from the rest of the OpenFrame application:

- **Application callers** provide the deferred callback and decide whether cancellation is needed.
- **The browser document** supplies the page-load lifecycle signal.
- **The browser scheduler** provides idle execution or the timer fallback.
- **OpenFrame Frontend Core** owns and publishes the implementation.
- **OpenFrame OSS Frontend** consumes the library artifact; no additional local service or route is introduced by this module.

This separation keeps page-load policy reusable across application surfaces without coupling it to routing, authentication, data fetching, or UI state.
