# Hooks Ui Use Throttle

The Hooks Ui Use Throttle module provides a React hook for limiting how frequently a changing value is published to consuming components. It belongs to the UI hooks portion of the OpenFrame frontend core library and is consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The module contains one public component, `useThrottle`. It keeps the most recently accepted value immediately available, then schedules later values so updates occur no more often than the configured interval.

## Module Overview

| Item | Details |
| --- | --- |
| Public component | `useThrottle<T>` |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `src/hooks/ui/use-throttle.ts` |
| Runtime model | Client-side React hook |
| Default interval | `200` milliseconds |
| State managed | Current throttled value and timestamp of the last accepted update |
| External side effect | A cancellable `setTimeout` when an update is not yet eligible |

The implementation is intentionally small: React state exposes the throttled value, a ref stores timing information without causing renders, and an effect coordinates immediate or delayed updates.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["React component"] --> Hook["useThrottle<T>"]
    Hook --> State["Throttled value state"]
    Hook --> Clock["Mounted timestamp and last update ref"]
    Hook --> Effect["Update effect"]
    Effect --> Decision{"Interval elapsed?"}
    Decision -->|"Yes"| Immediate["Accept value immediately"]
    Decision -->|"No"| Timer["Schedule timeout"]
    Timer --> Immediate
    Immediate --> State
```

### Responsibilities

- **Consumer:** Supplies a value and an optional interval, then renders the returned value.
- **`useThrottle`:** Coordinates eligibility checks and returns the latest accepted value.
- **State:** Stores the value visible to the consumer and triggers a render when it changes.
- **Timing ref:** Tracks the timestamp of the last accepted update without creating a render loop.
- **Effect:** Runs when the input value or interval changes and owns timeout cleanup.
- **Timeout:** Delays an update until the remaining interval has elapsed.

## Public API

### `useThrottle<T>`

```typescript
function useThrottle<T>(value: T, limit?: number): T
```

#### Parameters

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `T` | — | The value whose publication should be rate-limited. The generic type can be a primitive, object, array, or application-specific value. |
| `limit` | `number` | `200` | Minimum interval between accepted updates, in milliseconds. |

#### Return Value

The hook returns a value of type `T`. On the first render, that value is the input `value`. Afterward, it changes only when the hook accepts an update immediately or a scheduled timeout fires.

## Update Semantics

The hook uses a leading-value initialization followed by interval-based throttling:

1. Initialize the returned state from the input `value`.
2. Capture the mount timestamp once with a lazy state initializer.
3. Initialize the last-update timestamp from that mount timestamp.
4. When `value` or `limit` changes, calculate elapsed time from the last accepted update.
5. If elapsed time is at least `limit`, publish the new value immediately.
6. Otherwise, schedule a timeout for the remaining duration.
7. When the timeout fires, publish the value captured by that effect and record the current timestamp.
8. If dependencies change before the timeout fires, cancel the old timeout before scheduling the replacement effect.

The hook therefore preserves the latest eligible update rather than emitting every input change. A value that changes repeatedly during a pending interval is represented by the latest effect and its timeout after React performs the relevant cleanup and setup cycle.

## Timing Flow

```mermaid
sequenceDiagram
    participant Consumer as React component
    participant Hook as useThrottle
    participant Timer as Browser timer
    Consumer->>Hook: Render with value and limit
    Hook-->>Consumer: Return current throttled value
    Hook->>Hook: Calculate elapsed time
    alt Interval has elapsed
        Hook->>Hook: Store value and current timestamp
        Hook-->>Consumer: Render with accepted value
    else Interval is still active
        Hook->>Timer: Schedule remaining delay
        Timer-->>Hook: Timeout callback fires
        Hook->>Hook: Store value and current timestamp
        Hook-->>Consumer: Render with accepted value
    end
```

## Internal State And Lifecycle

### Throttled Value State

`useState<T>(value)` gives the hook a stable initial result. This means consumers do not wait for an effect or a timer before seeing the initial input. Later calls to `setThrottledValue` are the only mechanism that changes the published value.

### Mount Timestamp

The mount timestamp is created with `useState(() => Date.now())`. The lazy initializer runs once for the hook instance. This is deliberate: using `useRef(Date.now())` would evaluate `Date.now()` during every render even though only the first ref value would be retained.

### Last-Update Ref

`lastUpdated` is a ref initialized to the mount timestamp. It is mutable timing metadata, not renderable UI state. Updating it does not cause a component render, which keeps timing bookkeeping separate from the published value.

### Effect And Cleanup

The effect depends on both `value` and `limit`. It owns any timer it creates and returns a cleanup function that calls `clearTimeout`. This prevents an obsolete callback from updating state after the input or interval has changed, and it also releases the timer when the component unmounts.

## Process Flow

```mermaid
flowchart TD
    Start["Effect starts"] --> Read["Read current time"]
    Read --> Elapsed["Compute elapsed time"]
    Elapsed --> Eligible{"Elapsed time meets limit?"}
    Eligible -->|"Yes"| Commit["Set throttled value"]
    Commit --> Stamp["Record current time"]
    Stamp --> Finish["Effect finishes"]
    Eligible -->|"No"| Delay["Compute remaining delay"]
    Delay --> Schedule["Create timeout"]
    Schedule --> Cleanup["Cleanup clears timeout if needed"]
    Schedule --> Fire["Timeout callback runs"]
    Fire --> Commit
```

## Usage Pattern

A component can use the hook to derive a render-friendly value from a high-frequency input. The example below uses a numeric value, but the generic type is inferred for any value type.

```tsx
import { useThrottle } from '@flamingo-stack/openframe-frontend-core/hooks/ui/use-throttle';

function ProgressPreview({ progress }: { progress: number }) {
  const visibleProgress = useThrottle(progress, 100);

  return <span>{visibleProgress}%</span>;
}
```

The import path shown above describes the source module identity. Applications should use the package export path configured by their application build and package version when the library exposes a different public entry point.

## Example Behavior

Assume a limit of `200` milliseconds:

| Event | Hook action | Returned value |
| --- | --- | --- |
| Initial render with `A` | Initialize state and timing metadata | `A` |
| Input changes to `B` before the interval is eligible | Schedule a timeout | `A` |
| Input changes again before the timeout | Clean up the previous timeout and schedule according to the new effect | `A` |
| Remaining delay expires | Accept the effect's value and update the timestamp | Latest scheduled value |
| Input changes after the interval | Accept immediately | New input value |

The exact callback timing is subject to browser timer scheduling and React effect timing. The interval is a minimum eligibility window, not a guarantee of exact wall-clock delivery.

## Dependency Relationships

Hooks Ui Use Throttle is a leaf-level UI utility within the supplied module tree. Its implementation depends directly on React primitives and does not depend on application services, network clients, stores, routing, or other OpenFrame modules.

```mermaid
flowchart TD
    React["React useState, useEffect, useRef"] --> Throttle["Hooks Ui Use Throttle"]
    Throttle --> Apps["Applications using OpenFrame frontend core"]
    Throttle -.-> Services["No direct service or data dependency"]
```

The module is part of the `openframe-frontend-core` library, which this repository consumes at the pinned package URL recorded for the frontend ecosystem. The source implementation is maintained in the library repository: [use-throttle.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-throttle.ts).

## Correctness Considerations

### Timer Cancellation

Every delayed update has a corresponding cleanup function. This is important when a component changes its input rapidly or unmounts. Consumers should not add a second timer around the hook unless they intentionally want two independent scheduling policies.

### Stable Timing Metadata

The mount timestamp is created lazily, and the last accepted timestamp is held in a ref. This avoids unnecessary render-time clock reads and prevents timing bookkeeping from becoming part of the rendered state.

### Generic Values

The hook does not compare values for equality. The effect is driven by React dependency behavior for `value` and `limit`. For objects and arrays, passing a new reference can trigger the effect even when the contents are equivalent; callers should provide stable references when that distinction matters.

### Interval Changes

Changing `limit` reruns the effect. The new limit is evaluated against the timestamp of the last accepted update. A smaller interval can make the current value immediately eligible, while a larger interval can create a new timeout.

### Client-Side Execution

The source file is marked as a client module because the hook uses React effects and browser timers. It should be used in a client-capable component boundary rather than in server-only code.

## Testing Guidance

Tests for consumers or the library should use fake timers where possible and cover the observable contract:

- The initial return value equals the initial input.
- An eligible update is published without waiting for a timeout.
- An ineligible update is held until the remaining delay expires.
- A pending timer is cleared when dependencies change.
- A pending timer is cleared when the component unmounts.
- A custom interval is honored.
- The default interval is `200` milliseconds.
- Generic values such as objects remain type-safe and are returned unchanged when accepted.

When asserting time-sensitive behavior, advance the clock and flush the relevant React effects rather than relying on real-time sleeps.

## Performance Characteristics

The hook performs constant-time bookkeeping for each effect run and creates at most one timeout for the current effect. The timestamp ref avoids state updates for internal clock tracking. The main performance benefit is behavioral: consumers can avoid rendering or processing every high-frequency input change, provided they render the throttled result instead of the raw value.

## Operational Boundaries

Hooks Ui Use Throttle is a local scheduling utility. It does not:

- debounce input until activity stops;
- cancel or abort network requests;
- batch multiple values into a collection;
- persist values across component instances;
- coordinate throttling across multiple consumers; or
- guarantee a fixed number of updates per second.

Use a different abstraction when the requirement is request cancellation, trailing-only debounce behavior, shared global rate limiting, or event-stream backpressure.

## Maintenance Notes

Changes to this module should preserve the following invariants:

1. The initial input is available immediately.
2. Accepted updates use the configured millisecond interval.
3. Timers are always cleaned up by the effect that created them.
4. Timing metadata does not trigger renders by itself.
5. The hook remains generic over the input value type.
6. Client-only behavior remains explicit.
