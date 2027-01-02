# Ui Throttle Hooks

The Ui Throttle Hooks module provides the `useThrottle` React hook used to limit how frequently a changing value is exposed to the user interface. It belongs to the OpenFrame Frontend Core library and is consumed at runtime by the web application in OpenFrame OSS Frontend.

The module contains one core component, `useThrottle`, implemented in the OpenFrame OSS Library:

- [Source: `use-throttle.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-throttle.ts)

## Purpose and Scope

`useThrottle` separates a rapidly changing input value from the value returned to a component. It returns the current value immediately at hook initialisation, then allows updates no more frequently than the configured interval, expressed in milliseconds.

This is useful for UI work driven by high-frequency changes, such as resize observations, pointer movement, scrolling, or rapidly changing input state. The hook does not discard the most recent value permanently. When an update is deferred, it schedules a timer for the remaining interval and publishes the value captured by that effect when the timer fires.

## Module Architecture

The module is a small adapter over React state, effects, refs, and timers. The OpenFrame OSS Frontend application receives the reusable hook through the OpenFrame Frontend Core library rather than implementing throttling locally.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend web application"] --> Core["OpenFrame Frontend Core library"]
    Core --> Hook["useThrottle hook"]
    Hook --> State["Throttled value state"]
    Hook --> Clock["Timestamp ref"]
    Hook --> Timer["Browser timeout"]
    React["React hooks"] --> Hook
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useThrottle` | Coordinates the input value, elapsed-time calculation, state update, and deferred timer. |
| React `useState` | Stores the published value and lazily captures the mount timestamp. |
| React `useRef` | Keeps the timestamp of the last published update without causing renders. |
| React `useEffect` | Re-evaluates throttling when `value` or `limit` changes and owns timer cleanup. |
| `setTimeout` | Defers a value update until the remaining throttle interval has elapsed. |

## Public API

### `useThrottle`

```typescript
function useThrottle<T>(value: T, limit?: number): T
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `T` | None | The value whose updates should be rate-limited. The generic type is preserved in the returned value. |
| `limit` | `number` | `200` | The throttle interval in milliseconds. |

The return value has the same type as `value` and represents the latest value that the hook has published.

## Internal State Model

The hook maintains three pieces of timing and value state:

1. `throttledValue` is React state initialised from the input `value`. This makes the hook return a usable value on its first render.
2. `mountedAt` is captured with a lazy `useState` initializer. The initializer runs once for the component instance, avoiding a clock read on every render.
3. `lastUpdated` is a ref initialised from `mountedAt`. Updating this ref records timing information without triggering another render.

The lazy timestamp is intentional. Passing `Date.now()` directly as the argument to `useRef` would evaluate the clock during every render, even though React would retain only the first ref value.

## Update Algorithm

When `value` or `limit` changes, the effect reads the current time and calculates the elapsed time since the last published update.

```mermaid
flowchart TD
    Start["value or limit changes"] --> ReadClock["Read current time"]
    ReadClock --> Calculate["Calculate elapsed time"]
    Calculate --> Enough{{"Elapsed time meets limit?"}}
    Enough -->|"Yes"| PublishNow["Publish value immediately"]
    PublishNow --> RecordNow["Record current timestamp"]
    Enough -->|"No"| CalculateDelay["Calculate remaining delay"]
    CalculateDelay --> Schedule["Schedule timeout"]
    Schedule --> PublishLater["Publish captured value when timer fires"]
    PublishLater --> RecordLater["Record timer timestamp"]
    Schedule --> Cleanup["Clear timer on effect cleanup"]
```

### Immediate Update Path

If `elapsed` is greater than or equal to `limit`, the hook:

1. Calls `setThrottledValue(value)`.
2. Records the current time in `lastUpdated.current`.
3. Returns without creating a timeout.

React may batch the state update according to normal React scheduling behavior. The throttling decision itself is based on the timestamp, not on the number of renders.

### Deferred Update Path

If the interval has not elapsed, the hook computes `limit - elapsed` and creates a timeout for that remaining duration. When the callback runs, it publishes the effect's `value` and updates `lastUpdated.current` with a fresh timestamp.

The effect cleanup clears the timeout. This prevents a timer created by an obsolete effect from continuing after a later `value` or `limit` change has caused the effect to be replaced.

## Data Flow

```mermaid
sequenceDiagram
    participant Component as "React component"
    participant Hook as "useThrottle"
    participant Clock as "Timestamp ref"
    participant Timer as "Timeout"
    Component->>Hook: Render with value and limit
    Hook-->>Component: Return published value
    Hook->>Clock: Read last update timestamp
    Hook->>Hook: Compute elapsed time
    alt interval elapsed
        Hook->>Hook: Publish value immediately
        Hook->>Clock: Store current timestamp
    else interval remains
        Hook->>Timer: Schedule remaining delay
        Timer->>Hook: Invoke callback
        Hook->>Hook: Publish captured value
        Hook->>Clock: Store callback timestamp
    end
```

## Lifecycle and Cleanup

The effect depends on both `value` and `limit`:

```typescript
useEffect(() => {
  // Evaluate the elapsed interval and update immediately or later.
}, [value, limit]);
```

When either dependency changes, React runs the previous effect's cleanup before applying the next effect. If the previous effect created a timeout, `clearTimeout` cancels it. If the previous effect updated immediately, its cleanup has no timer to cancel.

This lifecycle behavior gives the hook the following properties:

- A timer is active only while its corresponding effect remains current.
- Changing the interval recalculates the remaining delay using the new limit.
- Changing the input value replaces the pending effect and its timer.
- The timestamp ref survives renders but remains local to the hook instance.

## Usage Pattern

A component can use the hook with a primitive or object value. The returned type follows the input type through the generic parameter.

```tsx
import { useThrottle } from '@flamingo-stack/openframe-frontend-core'

function SearchResults({ query }: { query: string }) {
  const throttledQuery = useThrottle(query, 300)

  // Use throttledQuery for work that should not react to every keystroke.
  return <div>{throttledQuery}</div>
}
```

The example uses the package supplied by the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes the library's frontend core artifact at the pinned prerelease version recorded for this repository.

## Timing Semantics

The implementation uses a leading-value initialization and timestamp-based scheduling:

- The first returned value is the input value supplied during the initial render.
- Subsequent effects publish immediately when their observed elapsed time reaches the limit.
- Otherwise, the effect schedules one timer for the calculated remainder.
- The timer callback publishes the value captured by that effect and records the callback time.
- A later render can replace that timer before it runs, because effect cleanup clears it.

The hook is therefore a throttle for a returned value, not a debounce utility. It does not wait for input activity to stop before publishing. It attempts to publish at interval boundaries while reacting to dependency changes.

## Edge Conditions

- With the default `limit`, updates use a 200 millisecond interval.
- A limit of zero satisfies the immediate-update condition because elapsed time is non-negative.
- A negative limit also satisfies the same condition. Callers should provide a non-negative duration when a conventional throttle interval is required.
- Timer precision and scheduling are subject to the browser's event loop. The timeout establishes the earliest intended deferred update, not a hard real-time guarantee.
- The hook is client-side code and must run in a React client environment because its implementation uses React hooks and browser timers.

## Integration Boundaries

The module has a narrow dependency boundary:

```mermaid
flowchart TD
    Input["Component input value"] --> Hook["useThrottle"]
    Limit["Throttle limit in milliseconds"] --> Hook
    Hook --> Output["Published value"]
    Hook --> ReactState["React state update"]
    Hook --> Browser["Browser timer scheduling"]
```

It does not perform network requests, mutate shared stores, access application configuration, or depend on OpenFrame domain types. Its role is presentation-layer timing: components decide which value to pass and what work should consume the throttled result.

## Testing and Maintenance Considerations

Tests for consumers or for the hook itself should cover the observable contract rather than implementation details:

1. The initial result equals the initial input.
2. An update after the interval is published without an unnecessary deferred timer.
3. An update before the interval is delayed by the remaining duration.
4. A pending timer is cancelled when dependencies change or the component unmounts.
5. The generic value type is preserved for strings, numbers, objects, and other supported values.
6. Zero-duration behavior is immediate.

Fake timers can make delayed-update and cleanup scenarios deterministic. When asserting timestamps, account for the fact that the timer callback records a new `Date.now()` value rather than reusing the original effect timestamp.

## Source and Ownership

The implementation is owned by the OpenFrame OSS Library and assembled into this application's runtime through the `@flamingo-stack/openframe-frontend-core` dependency. The source file is version-pinned in the link above, which should be used when reviewing behavior changes or comparing this documentation with the implementation.
