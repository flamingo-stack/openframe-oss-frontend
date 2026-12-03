# Features Loading Provider

The Features Loading Provider module supplies application-wide loading state and a thin page-load progress indicator. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame frontend application. The module exposes a provider for React composition and a hook for descendants that need to start or stop the indicator.

Source implementation: [`loading-provider.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/loading-provider.tsx)

## Purpose And Responsibilities

The Features Loading Provider has two closely related responsibilities:

- Own the application-level `isLoading` state.
- Render a fixed progress bar that gives users feedback while a page or operation is loading.

The provider deliberately keeps the progress bar's animation state private. Consumers only control a boolean loading signal through `useLoading`; they do not manage progress percentages, timers, or completion animation.

The module does not fetch data, determine whether a request has succeeded, or coordinate a particular router or API client. The caller is responsible for deciding when loading starts and ends.

## Module Architecture

The module is a small React context boundary with a presentation component nested inside it. `LoadingProvider` creates the context value and renders `LoadingBar`; `useLoading` reads the value from descendants. `LoadingBar` translates the boolean state into a progress value and delegates visual rendering to the shared `Progress` component.

```mermaid
flowchart TD
    App["Application Root"] --> Provider["LoadingProvider"]
    Provider --> Context["LoadingContext"]
    Provider --> Bar["LoadingBar"]
    Provider --> Children["Application Children"]
    Children --> Hook["useLoading"]
    Hook --> Context
    Bar --> Progress["Shared Progress Component"]
```

The provider is marked as a client component, so the context and its stateful progress behavior execute in the browser. It can still wrap the application tree as part of the application's client-side composition.

## Core Components

### LoadingProvider

`LoadingProvider` is the public context provider. It accepts a React `children` tree and initializes loading as inactive.

Its behavior is:

1. Initialize `isLoading` to `false`.
2. Memoize `{ isLoading, setIsLoading }` with `isLoading` as the dependency.
3. Provide that value through `LoadingContext`.
4. Render `LoadingBar` above the application children.
5. Preserve the child tree as the consumer-facing content below the indicator.

The memoized context value is important because the provider wraps the whole application. The value object changes only when `isLoading` changes, rather than on every progress-timer update inside `LoadingBar`. This avoids turning each progress tick into a context update for the entire descendant tree.

### useLoading

`useLoading` is the public hook for reading and changing loading state. It returns an object with:

| Member | Type | Description |
| --- | --- | --- |
| `isLoading` | `boolean` | Whether an operation is currently loading. |
| `setIsLoading` | `(loading: boolean) => void` | Starts or stops the loading indicator. |

The hook enforces provider placement. If it is called outside `LoadingProvider`, it throws `useLoading must be used within a LoadingProvider`. This turns an invalid composition into an immediate, actionable failure instead of silently using an unrelated default state.

### LoadingBar

`LoadingBar` is an internal component. It receives only the `isLoading` boolean and manages three private pieces of state:

- `wasLoading`: the previous loading mode used to detect transitions.
- `crept`: the current in-progress percentage, beginning at `10`.
- `finishing`: whether the bar is displaying its short completion phase.

It renders the shared `Progress` component only while there is visible progress. The indicator is fixed to the top of the viewport, spans the full width, and uses a high stacking order so it remains visible above page content.

## Loading Lifecycle

A loading cycle has three visible phases:

1. **Idle**: no progress is rendered.
2. **Active**: progress begins at 10% and approaches, but does not exceed, 90%.
3. **Finishing**: when loading ends, the bar jumps to 100% and remains visible for 500 milliseconds before disappearing.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Active: setIsLoading(true)
    Active --> Active: timer tick every 200 ms
    Active --> Finishing: setIsLoading(false)
    Finishing --> Idle: 500 ms timeout
    Idle --> Idle: setIsLoading(false)
```

The completion phase is intentionally separate from the active phase. A request can finish at any point, including before the bar has approached 90%; the user still sees a complete transition rather than an abrupt disappearance.

## Progress Behavior

When `isLoading` becomes `true`, the component resets `crept` to 10%. While loading remains active, a 200-millisecond interval updates the value using an asymptotic step toward 90%:

```text
next = previous + (90 - previous) * 0.1
```

This produces a progressively slower creep. The value approaches 90% without reaching a completion state while the operation is unresolved. The interval stops when loading ends or when the component unmounts.

When `isLoading` becomes `false` after an active cycle, `finishing` becomes `true`, the displayed progress becomes 100%, and a 500-millisecond timeout clears the finishing state. If the provider is already idle, no completion animation is started.

## Request And Rendering Flow

The loading provider does not observe requests directly. A feature or page calls the hook around its own asynchronous work. The following flow describes the module's contract with its consumers.

```mermaid
sequenceDiagram
    participant Consumer as "Feature Consumer"
    participant Hook as "useLoading"
    participant Provider as "LoadingProvider"
    participant Bar as "LoadingBar"
    participant View as "Progress View"
    Consumer->>Hook: setIsLoading(true)
    Hook->>Provider: update context state
    Provider->>Bar: pass isLoading true
    Bar->>View: render 10% bar
    loop every 200 ms while loading
        Bar->>View: update progress toward 90%
    end
    Consumer->>Hook: setIsLoading(false)
    Hook->>Provider: update context state
    Provider->>Bar: pass isLoading false
    Bar->>View: render 100% completion state
    Bar->>View: remove bar after 500 ms
```

A consumer should stop loading in both successful and failed completion paths. The provider has no error-specific state, so leaving the flag enabled will keep the bar in its creeping state until the consumer clears it.

## State Transition Details

The transition detection is performed during rendering by comparing `wasLoading` with the incoming `isLoading` value. When the values differ, the component synchronizes its transition state:

| Transition | State Updates | Visible Result |
| --- | --- | --- |
| `false` to `true` | `wasLoading = true`, `finishing = false`, `crept = 10` | A new bar starts at 10%. |
| `true` to `false` | `wasLoading = false`, `finishing = true` | The bar completes to 100%. |
| `false` to `false` | No transition | Nothing is rendered. |
| `true` to `true` | No transition | The interval continues creeping toward 90%. |

The effects own only time-based work. The loading effect creates and cleans up the progress interval, while the finishing effect creates and cleans up the 500-millisecond completion timeout. Cleanup prevents timers from surviving unmounts or stale loading phases.

## Rendering And Styling

The shared `Progress` component receives:

- `value`: the calculated progress percentage.
- `className`: fixed positioning at the top of the viewport, full width, 1-pixel-style height, no rounded corners, transparent track, and a high z-index.
- `indicatorClassName`: a white indicator with a 300-millisecond ease-in-out transition.

The bar is omitted entirely when the calculated progress is zero or less. This avoids leaving an empty layout element in the document during idle periods.

## Integration Contract

Place `LoadingProvider` high enough in the client-side component tree to cover every component that may call `useLoading`. A typical integration has the provider render the application shell and route content as descendants.

Consumers follow this general pattern:

```typescript
const { setIsLoading } = useLoading();

async function runOperation() {
  setIsLoading(true);
  try {
    await performOperation();
  } finally {
    setIsLoading(false);
  }
}
```

The `finally` block is recommended because the provider models activity, not success. It guarantees that the completion animation also runs when the operation rejects.

## Dependency Boundary

The Features Loading Provider is part of the `@flamingo-stack/openframe-frontend-core` artifact, which this repository consumes through the pinned package URL recorded in the repository ecosystem metadata. Its direct rendering dependency is the library's shared `Progress` UI component at `../ui/progress` relative to the source file.

The module has no direct dependency on an API service, router, NATS client, feature-flag store, or request cache. Those systems may call `setIsLoading` from their consuming features, but they remain outside this module's implementation boundary.

```mermaid
flowchart LR
    Consumer["Application Feature"] --> Hook["useLoading"]
    Hook --> Provider["LoadingProvider"]
    Provider --> Bar["LoadingBar"]
    Bar --> Progress["Shared Progress UI"]
    Provider -.-> State["React Context State"]
```

## Edge Cases And Operational Considerations

- **Hook outside the provider**: throws immediately with a clear error message.
- **Loading ends before the first interval tick**: the bar still completes from its current value, normally 10%.
- **Loading starts again during finishing**: the new active transition resets progress to 10% and clears the finishing mode; effect cleanup prevents the old completion timeout from controlling the new cycle.
- **Loading remains active indefinitely**: progress approaches 90% and stays there, accurately signaling unfinished work without falsely indicating completion.
- **Repeated `setIsLoading(true)` calls**: once active, repeated assignments to the same boolean do not represent a new transition; the current creep cycle continues.
- **Unmount during loading or finishing**: interval and timeout cleanup prevents orphaned timers.
- **Concurrent operations**: the API exposes one boolean rather than a counter or token. Callers coordinating multiple operations must ensure that one operation does not set the shared flag to `false` while another is still active.
- **Accessibility**: the visual progress semantics and any announcements are delegated to the shared `Progress` component. Changes to accessibility behavior should be reviewed in that component as well as here.

## Testing Guidance

Tests for this module should verify the public contract and time-based transitions:

1. Render a consumer within `LoadingProvider` and confirm that `useLoading` initially returns `isLoading: false`.
2. Toggle loading to `true` and verify that the progress indicator appears at 10%.
3. Advance fake timers by 200 milliseconds and verify that progress increases but remains at or below 90%.
4. Toggle loading to `false` and verify that the indicator reaches 100%.
5. Advance the completion timer by 500 milliseconds and verify that the indicator is removed.
6. Render a hook without the provider and verify the documented error.
7. Unmount during active and finishing phases and verify that timers are cleaned up.
8. Exercise rejection paths in consumers to ensure their `finally` logic clears the shared loading state.

Because the progress interval and completion timeout are internal implementation details, tests should primarily assert observable rendering and the provider-hook contract rather than depend on an exact sequence of intermediate percentages.

## Maintenance Notes

When changing this module, preserve the following invariants unless the public contract is intentionally revised:

- `useLoading` must remain provider-scoped and fail clearly outside the provider.
- The context value should remain memoized on `isLoading`, so progress ticks do not cause unrelated descendants to re-render through context.
- Active progress must not claim completion before the loading signal ends.
- All interval and timeout effects must retain cleanup behavior.
- The completion transition should remain visible long enough to communicate that loading ended.
