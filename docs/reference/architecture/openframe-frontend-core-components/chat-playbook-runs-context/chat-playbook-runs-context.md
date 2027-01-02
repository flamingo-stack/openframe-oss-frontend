# Chat Playbook Runs Context

The Chat Playbook Runs Context module provides the React context boundary used to expose playbook-run liveness to chat features. It is a small library module from the OpenFrame OSS Library, consumed at runtime by this repository's web application.

Its public API has two parts:

- `PlaybookRunsProvider`, the provider component exported from the context.
- `usePlaybookLiveness`, a hook that reads the liveness value for one playbook plan.

The implementation is intentionally narrow: it stores a mapping of plan identifiers to playbook-run liveness values and performs a lookup for the requested plan identifier. It does not fetch data, mutate runs, or render UI.

## Source And Ownership

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact rather than directly in this application repository. The source file is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-runs-context.ts).

The application consumes the library artifact through the frontend dependency recorded for OpenFrame OSS Frontend. The module therefore acts as an integration boundary: playbook-run state is assembled by the surrounding chat/playbook logic, while this context makes that state available to descendant components without prop drilling.

## Responsibilities

Chat Playbook Runs Context has the following responsibilities:

1. Define a React context whose value is a `PlaybookRuns` mapping.
2. Provide an empty mapping as the default context value.
3. Export the context provider so a chat subtree can supply current run state.
4. Expose a plan-scoped hook that returns the liveness associated with a plan identifier.
5. Preserve the distinction between a known liveness value and an absent plan entry by returning `undefined` when no mapping entry exists.

The module deliberately leaves these responsibilities outside its boundary:

- Loading or refreshing playbook runs.
- Determining how liveness is computed.
- Starting, stopping, or retrying a playbook.
- Rendering progress, errors, or step state.
- Choosing the source of truth for the `PlaybookRuns` mapping.

## Architecture Overview

The context sits between the state-producing playbook/chat layer and UI components that need to know whether a plan's run is live or otherwise active. The provider receives the complete mapping, and consumers request only the plan-specific value they need.

```mermaid
flowchart LR
    Producer["Chat or playbook state producer"] -->|"PlaybookRuns mapping"| Provider["PlaybookRunsProvider"]
    Provider --> Context["React context"]
    Context --> Hook["usePlaybookLiveness(planId)"]
    Hook --> Consumer["Chat playbook consumer"]
```

The provider is the context's exported `Provider` member. The hook is the read-only access path used by descendants. No separate service, cache, transport, or reducer is declared in this module.

## Core Components

### Playbook Runs Provider

`PlaybookRunsProvider` is an alias for the provider associated with the module's private `PlaybookRunsContext`. It accepts a `PlaybookRuns` value and makes that value available to all descendant consumers through React context.

The context is initialized with an empty object. This means a consumer can be rendered without an enclosing provider and still receive no plan-specific liveness rather than causing a missing-context failure.

### Use Playbook Liveness

`usePlaybookLiveness(planId: string): PlaybookRunLiveness | undefined` is a one-key selector over the context value.

Its behavior is equivalent to the following conceptual lookup:

```typescript
const runs = useContext(PlaybookRunsContext)
const liveness = runs[planId]
```

The hook returns:

- The `PlaybookRunLiveness` value stored under `planId`, when that key exists.
- `undefined`, when the key is absent or when the context is using its empty default mapping.

The hook does not normalize the identifier, inspect a run's steps, or infer a status. Callers should therefore provide the plan identifier in the same form used as the mapping key by the provider.

## Data Flow

The data flow is synchronous and follows the React context lifecycle:

```mermaid
flowchart TD
    Input["Current playbook run state"] --> Mapping["PlaybookRuns keyed by plan identifier"]
    Mapping --> Provider["PlaybookRunsProvider value"]
    Provider --> Descendants["Descendant chat components"]
    Descendants --> Hook["usePlaybookLiveness(planId)"]
    Hook --> Lookup["Lookup by plan identifier"]
    Lookup --> Result["PlaybookRunLiveness or undefined"]
```

When the provider value changes, React context propagation causes consumers using `usePlaybookLiveness` to observe the corresponding value on the next render. The module itself does not schedule updates; updates come from the parent that supplies the mapping.

## Component Interaction

The provider and hook form a simple read path:

```mermaid
sequenceDiagram
    participant Producer as State Producer
    participant Provider as PlaybookRunsProvider
    participant Consumer as Chat Consumer
    Producer->>Provider: Supplies PlaybookRuns mapping
    Consumer->>Consumer: Renders inside provider subtree
    Consumer->>Provider: Calls usePlaybookLiveness(planId)
    Provider-->>Consumer: Returns mapped liveness or undefined
    Producer->>Provider: Supplies a newer mapping when run state changes
    Provider-->>Consumer: Context update triggers a new lookup
```

The producer and consumer are intentionally decoupled. A consumer does not need to know how run state was acquired, and the producer does not need to pass a liveness prop through every intermediate component.

## Provider Placement

Place `PlaybookRunsProvider` above every component that calls `usePlaybookLiveness`. The provider should receive the current `PlaybookRuns` mapping from the state owner responsible for playbook-run orchestration.

A conceptual composition looks like this:

```tsx
<PlaybookRunsProvider value={playbookRuns}>
  <PlaybookConversation />
</PlaybookRunsProvider>
```

The example illustrates provider placement only. The source module does not prescribe the name, storage mechanism, or lifecycle of `playbookRuns`.

## Lookup Lifecycle

```mermaid
stateDiagram-v2
    [*] --> NoProvider
    NoProvider --> NoProvider: "Context uses empty mapping"
    NoProvider --> ProviderReady: "Provider supplies mapping"
    ProviderReady --> PlanMissing: "Requested plan is absent"
    ProviderReady --> PlanKnown: "Requested plan is present"
    PlanMissing --> PlanKnown: "Provider mapping gains plan"
    PlanKnown --> PlanMissing: "Provider mapping removes plan"
    PlanKnown --> PlanKnown: "Provider updates plan liveness"
```

This lifecycle describes context lookup outcomes, not the lifecycle of the underlying playbook execution. Execution transitions, step progress, and termination semantics belong to the producer and the `PlaybookRunLiveness` type.

## Type Boundaries

The module imports two types from neighboring library code:

- `PlaybookRuns` defines the shape of the context mapping.
- `PlaybookRunLiveness` defines the value returned for an individual plan.

Only the mapping operation is implemented here. The module treats both types as contracts and does not construct, validate, or transform their values. This keeps the context compatible with whichever playbook orchestration layer supplies the mapping.

## Error And Empty-State Behavior

The default context value is `{}`. Consequently, rendering a consumer outside a provider produces `undefined` for every plan identifier. This is a safe empty-state behavior, but it can also conceal an incorrectly placed provider if a caller expects a value to be present.

Consumers should distinguish between:

- `undefined`, meaning no liveness was available for the requested key.
- A `PlaybookRunLiveness` value, meaning the provider supplied a value for that key.

Because the module does not define an error channel, transport failures and stale data must be represented or handled by the upstream state producer and its consumers.

## Performance Characteristics

The hook performs one React context read and one property lookup. It has no asynchronous work and no internal state. Its practical update scope is determined by React context identity: when the provider value changes, all consumers of this context may re-render, even if a particular plan's value is unchanged.

If a higher-level state owner updates run data frequently, it should manage mapping identity and provider placement appropriately. Such optimization is outside this module's implementation.

## Testing Considerations

Tests for this module should focus on the observable context contract:

1. Render a consumer under `PlaybookRunsProvider` with a mapping containing a plan identifier and verify that the hook returns that entry.
2. Request a plan identifier that is not present and verify that the result is `undefined`.
3. Render without a provider and verify that the empty default mapping also produces `undefined`.
4. Change the provider value and verify that the consumer observes the new value on re-render.
5. Confirm that the hook returns the supplied value without changing or reconstructing it.

Tests should not attribute fetching, liveness calculation, or playbook execution behavior to this module because none of those behaviors are implemented here.

## Operational Notes

For maintainers integrating this module:

- Keep provider placement close to the chat/playbook subtree that owns the relevant run mapping.
- Use the exact plan identifier used by the `PlaybookRuns` producer as the hook argument.
- Treat `undefined` as an absent mapping entry, not as a liveness state defined by this module.
- Keep run acquisition and refresh logic outside the context file.
- When changing the imported mapping or liveness types, review all producers and consumers of the context contract.

## Summary

Chat Playbook Runs Context is a lightweight React context adapter. `PlaybookRunsProvider` supplies a plan-keyed `PlaybookRuns` mapping, while `usePlaybookLiveness` selects the `PlaybookRunLiveness` value for one plan. Its empty default makes unprovided context safe, and its narrow scope keeps orchestration, transport, and presentation concerns in the surrounding chat and playbook modules.