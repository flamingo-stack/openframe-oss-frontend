# Elapsed Hooks

The Elapsed Hooks module provides the chat elapsed-time display hook `useElapsed`. It turns a start timestamp, an optional end timestamp, and a running state into a formatted duration for a row that represents work in progress or completed work. The hook lives in the OpenFrame frontend core library and is consumed at runtime by the web application.

## Purpose And Scope

`useElapsed` answers a focused presentation question: **how long has this row been running, or how long did it run?** It does not accumulate time locally. Instead, it derives the duration from timestamps so that the value remains correct after the page is hidden and becomes current again when the page is visible.

The module is intentionally small:

- It accepts `startedAt`, `endedAt`, and `running` as inputs.
- It returns a formatted duration or `null` when there is no meaningful time range to display.
- It refreshes a running duration once per second while the document is visible.
- It stops refreshing while the document is hidden.
- It uses the final timestamp for completed work rather than continuing to tick.

## Architecture Overview

Elapsed Hooks is a presentation-layer adapter between chat row state and the shared duration formatter. The hook itself owns the clock refresh policy, while `formatElapsed` owns the string representation of the resulting millisecond interval.

```mermaid
flowchart LR
    RowState["Chat row state"] --> ElapsedHook["useElapsed hook"]
    BrowserClock["Browser clock"] --> ElapsedHook
    Visibility["Document visibility"] --> ElapsedHook
    ElapsedHook --> Formatter["formatElapsed"]
    Formatter --> Display["Elapsed duration display"]
```

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The current application consumes that artifact through the frontend core package.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library:

- [Elapsed Hooks source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-elapsed.ts)
- [Shared formatting source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/format.ts)

The module's public component is `useElapsed`. Its TypeScript signature is:

```typescript
useElapsed(
  startedAt: string | undefined,
  endedAt: string | undefined,
  running: boolean,
): string | null
```

## Inputs And Output

| Input or output | Type | Meaning |
|---|---|---|
| `startedAt` | `string \| undefined` | Start timestamp accepted by `Date.parse`. |
| `endedAt` | `string \| undefined` | Completion timestamp. When present, it is used as the duration endpoint. |
| `running` | `boolean` | Controls whether a live clock should tick. |
| Return value | `string \| null` | Formatted elapsed duration, or `null` when the time range is not displayable. |

The hook treats a row as having a missing time range when either of these conditions is true:

1. `startedAt` is absent.
2. The row is not running and `endedAt` is absent.

A running row therefore needs a start timestamp, while a completed row needs both a start and an end timestamp.

## Duration Calculation

The duration endpoint is selected as follows:

- If `endedAt` exists, the endpoint is `Date.parse(endedAt)`.
- Otherwise, the endpoint is the current `now` state, which is initialized from `Date.now()` and refreshed for visible running rows.

The resulting interval is computed as:

```text
endpoint - Date.parse(startedAt)
```

That millisecond interval is passed to `formatElapsed` from the shared frontend-core formatting utilities. The hook does not define the display units or formatting policy itself; keeping that responsibility in the formatter makes duration rendering consistent with other frontend consumers.

```mermaid
flowchart TD
    Inputs["Start, end, and running inputs"] --> HasRange{{"Usable time range?"}}
    HasRange -->|"No"| Empty["Return null"]
    HasRange -->|"Yes"| EndChoice{{"End timestamp present?"}}
    EndChoice -->|"Yes"| EndTime["Parse end timestamp"]
    EndChoice -->|"No"| CurrentTime["Use current clock value"]
    EndTime --> Difference["Subtract parsed start timestamp"]
    CurrentTime --> Difference
    Difference --> Format["Call formatElapsed"]
    Format --> Result["Return formatted duration"]
```

## Live Update Lifecycle

The hook only installs a timer when both of these conditions hold:

- `running` is `true`.
- `startedAt` is defined.

When the hook is ticking, it performs an immediate update, then listens for `visibilitychange` events. The visibility handler clears any existing interval before deciding whether to restart it. This makes the handler safe to call repeatedly and prevents multiple intervals from being left active.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> VisibleTicking: running and start timestamp available
    VisibleTicking --> HiddenPaused: document becomes hidden
    HiddenPaused --> VisibleTicking: document becomes visible
    VisibleTicking --> Idle: ticking conditions stop
    HiddenPaused --> Idle: ticking conditions stop
    Idle --> [*]
```

### Visible Running State

When the document is visible, the hook:

1. Clears the previous interval, if any.
2. Immediately stores `Date.now()` in state.
3. Starts a one-second interval that stores a fresh `Date.now()` value.

The immediate update is important when a row has been mounted before its work began. It avoids waiting for the first one-second interval before displaying the current duration.

### Hidden Document State

When `document.hidden` is true, the hook clears the interval and does not schedule another one. The duration is not incremented by counting missed ticks. When visibility returns, the hook immediately samples the browser clock, then resumes one-second updates. Because the value is calculated from the original start timestamp, it reflects the actual elapsed interval at resume time.

### Cleanup

The effect cleanup clears the active interval and removes the `visibilitychange` listener. Cleanup occurs when the hook is unmounted or when the `ticking` dependency changes so the hook no longer needs a live timer.

## Component Interaction

`useElapsed` coordinates three sources of information without changing any of them:

| Collaborator | Role in the interaction |
|---|---|
| Chat row state | Supplies lifecycle timestamps and the running flag. |
| Browser `Date` API | Provides the current wall-clock sample and parses ISO-like timestamp strings accepted by `Date.parse`. |
| Browser document visibility API | Pauses refresh work while the page is hidden and resumes it when visible. |
| `formatElapsed` | Converts the computed millisecond interval into the display string. |
| React state and effect hooks | Store the current clock sample and manage interval and event-listener lifetimes. |

```mermaid
sequenceDiagram
    participant Row as Chat row
    participant Hook as useElapsed
    participant Doc as Document
    participant Clock as Browser clock
    participant Format as formatElapsed
    Row->>Hook: Provide start, end, and running state
    Hook->>Clock: Read current time
    Hook->>Format: Format computed interval
    Format-->>Hook: Formatted duration
    Hook-->>Row: Return duration or null
    Hook->>Doc: Subscribe to visibilitychange
    Doc-->>Hook: Visibility changes
    Hook->>Clock: Refresh immediately when visible
    Hook->>Format: Format refreshed interval
    Format-->>Hook: Updated duration
```

## Process Flows

### Running Row

```mermaid
flowchart TD
    Start["Hook renders"] --> CheckStart{{"Start timestamp defined?"}}
    CheckStart -->|"No"| ReturnNull["Return null"]
    CheckStart -->|"Yes"| CheckRunning{{"Running?"}}
    CheckRunning -->|"No"| CheckEnd{{"End timestamp defined?"}}
    CheckRunning -->|"Yes"| Install["Install visibility-aware ticking"]
    Install --> Visible{{"Document visible?"}}
    Visible -->|"Yes"| Sample["Sample Date.now"]
    Visible -->|"No"| Pause["Keep interval cleared"]
    Sample --> Calculate["Calculate current duration"]
    Calculate --> Display["Return formatted duration"]
    Pause --> Resume{{"Becomes visible?"}}
    Resume -->|"Yes"| Sample
    Resume -->|"No"| Pause
    CheckEnd -->|"No"| ReturnNull
    CheckEnd -->|"Yes"| Completed["Calculate completed duration"]
    Completed --> Display
```

### Completed Row

A completed row does not need a timer. Once `endedAt` is available and `running` is false, the hook calculates the interval from the parsed end timestamp to the parsed start timestamp. The returned value remains stable unless the input props change.

If `endedAt` is present while `running` is still true, the implementation gives precedence to `endedAt` for calculation, while the `running` flag still controls whether the effect remains eligible to tick. Callers should normally provide lifecycle-consistent values so that a completed timestamp and running state describe the same phase.

## React Effect And State Behavior

The hook uses one state value and one effect:

- `now` is initialized lazily with `Date.now()`.
- The effect is keyed by `ticking`, where `ticking` is `running && startedAt !== undefined`.
- The effect does nothing when `ticking` is false.
- The effect owns both the interval and the document event listener.
- The returned display value is derived during render from the latest state and inputs.

The effect does not depend directly on the timestamp strings or the running flag. Instead, those values are reduced to the boolean `ticking` for lifecycle management. The timestamps still participate in the render-time calculation, so a changed end timestamp is reflected in the returned value even though it does not by itself recreate the timer.

## Usage Guidance

Use `useElapsed` for a UI value that represents a chat operation's elapsed or completed duration. A typical caller should pass the row's lifecycle timestamps directly and render the result only when it is non-null.

```typescript
const elapsed = useElapsed(row.startedAt, row.endedAt, row.running);

if (elapsed === null) {
  return null;
}

return elapsed;
```

The example keeps rendering policy outside the hook. The hook supplies a display-ready string, while the caller decides whether to place it in a status line, activity row, or other chat surface.

## Operational Considerations

### Visibility And Resource Use

The one-second interval exists only for a running row while the document is visible. Hidden tabs do not continue to wake the timer, reducing unnecessary work. Resuming from a hidden state is accurate because the hook recalculates from the original start timestamp rather than adding one-second increments.

### Timestamp Requirements

Callers should provide parseable timestamp strings. The hook delegates parsing to `Date.parse` and does not expose a separate parsing error state. Missing timestamps are handled explicitly by returning `null` for the conditions described in [Inputs And Output](#inputs-and-output).

### Stable Completion Values

Once an end timestamp is provided, the calculation uses that timestamp rather than the current clock. This prevents a completed row from continuing to grow while it remains mounted.

### Testing Focus

Tests or reviews of this module should verify:

- Missing start timestamps return `null`.
- A non-running row without an end timestamp returns `null`.
- A running row with a start timestamp refreshes immediately and every second while visible.
- Visibility changes clear and recreate the interval as appropriate.
- Hidden documents do not keep an active interval.
- Cleanup removes the visibility listener and clears the interval.
- Completed rows use `endedAt` and do not depend on ongoing clock ticks.
- The computed interval is delegated to `formatElapsed`.

## Dependency Summary

| Dependency | Direction | Purpose |
|---|---|---|
| React `useEffect` | External runtime | Manages timer and visibility-listener lifecycle. |
| React `useState` | External runtime | Stores the latest browser-clock sample. |
| Browser `Date` API | Platform | Samples and parses timestamps. |
| Browser `document` visibility API | Platform | Pauses and resumes live updates. |
| `formatElapsed` | OpenFrame frontend core utility | Formats milliseconds for presentation. |

The module has no network, storage, NATS, or server-side dependencies. Its runtime behavior is local to the mounted React component and the browser environment.

## Summary

Elapsed Hooks provides a small, visibility-aware elapsed-time abstraction for chat rows. It derives time from timestamps, uses a one-second live refresh only when needed, pauses work while the page is hidden, and delegates final formatting to the shared frontend-core utility. This separation keeps lifecycle timing accurate while allowing the broader frontend to control how the resulting duration is displayed.
