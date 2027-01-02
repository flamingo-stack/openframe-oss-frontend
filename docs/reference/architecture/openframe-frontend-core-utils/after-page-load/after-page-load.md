# After Page Load

The After Page Load module provides a small browser scheduling utility for deferring non-critical work until the page has finished loading and the browser has an opportunity to become idle. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the OpenFrame OSS Frontend application through that package.

The module contains one public function, `afterPageLoad`. It is designed for work that should not compete with the initial render, hydration, or the browser's Largest Contentful Paint, such as starting a closed widget or initializing a tracker.

## Purpose and Scope

The After Page Load module coordinates three concerns:

- **Page readiness:** wait until the document reaches the `complete` state or until the browser emits the `load` event.
- **Idle scheduling:** use `requestIdleCallback` when available so deferred work runs during an idle period.
- **Bounded execution:** pass `maxWaitMs` as the idle callback timeout, while using a zero-delay timer as the compatibility fallback when idle callbacks are unavailable.

The module does not fetch data, manage application state, or expose a framework-specific hook. It schedules one caller-provided callback and returns a cancellation function.

## Package And Source Ownership

The implementation runs as library code from the OpenFrame OSS Library rather than being defined directly in this application. The frontend consumes the following pinned dependency:

| Package | Source Repository | Version |
| --- | --- | --- |
| `@flamingo-stack/openframe-frontend-core` | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |

Implementation source: [after-page-load.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/after-page-load.ts).

## Public API

### `afterPageLoad`

```typescript
function afterPageLoad(run: () => void, maxWaitMs = 2000): () => void
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `run` | `() => void` | Required | The callback to execute after page load and idle scheduling. |
| `maxWaitMs` | `number` | `2000` | The maximum idle wait supplied to `requestIdleCallback`. |

**Returns:** a function that cancels pending page-load and idle scheduling work.

The callback receives no arguments, and its return value is ignored. The utility does not return a promise and does not report callback errors.

## Architecture Overview

The module sits at the boundary between application code, browser lifecycle events, and browser scheduling APIs. The application supplies the work, while the utility selects the appropriate scheduling path for the current runtime.

```mermaid
flowchart LR
    AppCode["Application Code"] -->|"callback and optional timeout"| AfterPageLoad["afterPageLoad"]
    AfterPageLoad -->|"readiness"| Document["Document Ready State"]
    AfterPageLoad -->|"load fallback"| WindowLoad["Window load Event"]
    AfterPageLoad -->|"preferred scheduler"| IdleCallback["requestIdleCallback"]
    AfterPageLoad -->|"compatibility scheduler"| Timer["Zero Delay Timer"]
    IdleCallback -->|"execute"| DeferredWork["Deferred Work"]
    Timer -->|"execute"| DeferredWork
    AppCode -->|"cancel"| Cancel["Cancellation Function"]
    Cancel -->|"guards and clears"| AfterPageLoad
```

## Execution Flow

The scheduling sequence is intentionally staged. Page readiness is checked first, and idle scheduling begins only after readiness has been established.

```mermaid
flowchart TD
    Start["Call afterPageLoad"] --> BrowserCheck{{"Browser Runtime?"}}
    BrowserCheck -->|"No"| Noop["Return No-op Cancellation"]
    BrowserCheck -->|"Yes"| ReadyCheck{{"Document Is Complete?"}}
    ReadyCheck -->|"Yes"| Schedule["Schedule Idle Work"]
    ReadyCheck -->|"No"| Listen["Register One-Time load Listener"]
    Listen --> Loaded["Browser Emits load"]
    Loaded --> Schedule
    Schedule --> IdleCheck{{"requestIdleCallback Available?"}}
    IdleCheck -->|"Yes"| Idle["Request Idle Callback With Timeout"]
    IdleCheck -->|"No"| Fallback["Set Zero Delay Timer"]
    Idle --> Run["Run Callback"]
    Fallback --> Run
```

## Runtime Behavior

### Server-Side Rendering

When `window` is unavailable, `afterPageLoad` immediately returns a no-op cancellation function. It does not inspect `document`, register listeners, or attempt to execute the callback. This makes the utility safe to call from code that may be evaluated during server-side rendering.

The callback therefore runs only in a browser context. Callers that require server-side work must perform that work separately rather than relying on this utility.

### Already-Loaded Documents

If `document.readyState` is `complete` when the function is called, the utility proceeds directly to idle scheduling. This supports code that mounts after the page's `load` event has already fired.

### Documents Still Loading

For any other ready state, the utility registers `whenIdle` on `window`'s `load` event with `{ once: true }`. The listener is removed when cancellation occurs, and the browser also removes it automatically after the first event.

### Idle Scheduling

If `requestIdleCallback` exists, the utility schedules the callback with:

```typescript
window.requestIdleCallback(run, { timeout: maxWaitMs })
```

The timeout prevents the callback from waiting indefinitely on a page that remains busy. The browser may run the callback earlier when it finds idle time.

If `requestIdleCallback` is unavailable, the utility uses `setTimeout(run, 0)`. This fallback preserves the post-load deferral behavior but does not provide an idle-period guarantee or a `maxWaitMs` deadline.

## Cancellation And Lifecycle

The returned function is the module's lifecycle control. Calling it:

1. Sets an internal cancellation flag.
2. Removes the pending `load` listener.
3. Cancels a pending idle callback when `cancelIdleCallback` is available.
4. Clears a pending fallback timer.

The cancellation flag is checked before idle scheduling begins. This prevents a `load` event that races with cancellation from scheduling new work.

```mermaid
sequenceDiagram
    participant Caller
    participant Utility as AfterPageLoad
    participant Browser
    participant Work as Deferred Work
    Caller->>Utility: afterPageLoad(run, maxWaitMs)
    Utility->>Browser: Check document readiness
    alt document is complete
        Utility->>Browser: Request idle callback or timer
    else document is loading
        Utility->>Browser: Register one-time load listener
        Browser-->>Utility: load event
        Utility->>Browser: Request idle callback or timer
    end
    alt cancellation happens first
        Caller->>Utility: invoke cancellation
        Utility->>Browser: Remove listener and clear pending handle
        Browser-->>Work: Do not run callback
    else scheduled work becomes due
        Browser-->>Work: Invoke run
    end
```

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `afterPageLoad` | Owns readiness detection, scheduler selection, timeout configuration, and cancellation. |
| `whenIdle` | Bridges the page-load event to the selected scheduler and refuses to schedule after cancellation. |
| `requestIdleCallback` | Preferred browser scheduler for non-urgent work, with a bounded timeout. |
| `setTimeout` | Compatibility fallback for browsers without idle-callback support. |
| `cancelIdleCallback` | Cancels a pending idle callback when the browser provides the API. |
| `load` event | Readiness signal used when the document is not already complete. |

## Recommended Usage

Use the function for work that is useful but not required for the first visible page state.

```typescript
import { afterPageLoad } from "@flamingo-stack/openframe-frontend-core";

const cancel = afterPageLoad(() => {
  startClosedWidget();
}, 3000);

// Call cancel during teardown if the owning view can unmount before execution.
cancel();
```

A typical component should retain the returned cancellation function and invoke it during cleanup. The callback should also tolerate the application state changing between registration and execution because page loading and idle scheduling are asynchronous.

## Non-Goals And Constraints

- **Not a promise:** callers cannot `await` completion directly.
- **Not a repeated scheduler:** the callback is registered for one execution path and is not intentionally recurring.
- **Not a strict deadline in fallback mode:** `maxWaitMs` is passed to `requestIdleCallback`, but the `setTimeout(run, 0)` fallback does not use it.
- **Not a task queue:** multiple calls create independent scheduling and cancellation state.
- **Not an error boundary:** exceptions thrown by `run` propagate according to the browser's normal callback behavior.
- **Not a guarantee of post-paint execution:** the utility waits for `load` and then requests idle work, but browser scheduling details can vary.

## Performance Characteristics

The utility protects initial page work by keeping non-critical initialization out of the synchronous call path. Its performance behavior depends on the browser state:

- On a complete document with an idle callback API, the callback waits for an idle period or the configured timeout.
- On a loading document, the callback cannot be scheduled until the `load` event fires.
- On browsers without idle callbacks, the callback is queued with a zero-delay timer after readiness.
- Cancellation avoids retaining the page-load listener and prevents pending scheduled work from running where the relevant cancellation API is available.

The default two-second timeout is a bounded compromise: it allows the page to settle while avoiding indefinite postponement on continuously busy pages.

## Testing Considerations

Tests should cover the observable contract rather than browser-specific implementation details:

1. Calling the function without `window` returns a callable no-op cancellation and does not run `run`.
2. A complete document schedules work immediately through the idle path or timer fallback.
3. A loading document waits for the `load` event.
4. The `load` listener is registered as one-time work.
5. `requestIdleCallback` receives the callback and `{ timeout: maxWaitMs }`.
6. The fallback uses a zero-delay timer when idle callbacks are absent.
7. Cancellation before `load` prevents scheduling.
8. Cancellation after scheduling calls the relevant cancellation or timer-clear operation.
9. Cancelling more than once is safe.
10. The callback is not invoked after successful cancellation.

The library source includes a focused test file at `openframe-frontend-core/src/utils/__tests__/after-page-load.test.ts`. The implementation source and tests belong to the OpenFrame OSS Library dependency, so changes to the scheduling contract should be made and reviewed there before updating the frontend dependency version.

## Summary

After Page Load is a browser-safe, dependency-light scheduling boundary for non-critical frontend work. It waits for page readiness, prefers idle-time execution with a bounded timeout, falls back to a zero-delay timer, and exposes cancellation for component teardown. Its only public API is `afterPageLoad`, implemented in the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend applications through `@flamingo-stack/openframe-frontend-core`.
