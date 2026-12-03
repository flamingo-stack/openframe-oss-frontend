# Hooks Ui Use Is Hydrated

The Hooks Ui Use Is Hydrated module provides a small React hook that tells a component when it is safe to render browser-dependent content after server-side rendering and hydration. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The hook returns `false` during server rendering and hydration, then returns `true` from the first client render after hydration. This makes it a rendering gate for browser-only APIs, persisted preferences, and values that cannot be represented consistently in server-generated HTML.

## Module Scope

| Item | Details |
| --- | --- |
| Module | Hooks Ui Use Is Hydrated |
| Primary component | `useIsHydrated` |
| Source library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `src/hooks/ui/use-is-hydrated.ts` |
| Runtime context | React client components |
| External mechanism | React `useSyncExternalStore` |
| State exposed | A boolean hydration flag |

The implementation is a library hook rather than an application feature. It has no network calls, storage access, timers, DOM subscriptions, or configurable options.

## Architecture Overview

The module is intentionally composed of one public hook and three module-level functions supplied to React's external-store API:

```mermaid
flowchart TD
    Component["Client Component"] --> Hook["useIsHydrated"]
    Hook --> StoreApi["useSyncExternalStore"]
    StoreApi --> Subscribe["subscribe: no-op"]
    StoreApi --> ClientSnapshot["getSnapshot: true"]
    StoreApi --> ServerSnapshot["getServerSnapshot: false"]
    StoreApi --> Result["Hydration Boolean"]
```

### Components And Responsibilities

| Component | Responsibility |
| --- | --- |
| `useIsHydrated` | Exposes the hydration status as a boolean hook result. |
| `subscribe` | Satisfies the external-store contract without registering listeners. It returns an unsubscribe function that does nothing. |
| `getSnapshot` | Returns `true` for the client snapshot. |
| `getServerSnapshot` | Returns `false` for server rendering and the hydration snapshot. |
| React `useSyncExternalStore` | Coordinates the server snapshot, hydration comparison, and client re-read. |

The store is constant and module-scoped. Keeping the callbacks outside the hook prevents each render from creating new callback identities and ensures that consumers cannot replace the subscription behavior by passing fresh closures.

## Hydration Lifecycle

The hook deliberately exposes different snapshots at different stages. React uses the server snapshot while producing SSR HTML, then compares it with the client snapshot as hydration completes.

```mermaid
sequenceDiagram
    participant Server as Server Renderer
    participant React as React Runtime
    participant Hook as useIsHydrated
    participant Component as Client Component
    Server->>React: Render component for SSR
    React->>Hook: Read getServerSnapshot()
    Hook-->>React: false
    React-->>Component: Render hydration-safe branch
    React->>Hook: Read getServerSnapshot() during hydration
    Hook-->>React: false
    React->>Hook: Re-read getSnapshot() after hydration
    Hook-->>React: true
    React-->>Component: Re-render browser-dependent branch
```

The server and hydration result are stable and deterministic. After hydration, React sees that the client snapshot differs and performs the required render so the component can reveal browser-only content.

## Rendering States

| Rendering stage | Snapshot used | Hook result | Intended behavior |
| --- | --- | --- | --- |
| Server render | `getServerSnapshot` | `false` | Produce deterministic SSR HTML without browser-only values. |
| Hydration render | `getServerSnapshot` | `false` | Match the server markup and avoid hydration mismatches. |
| First post-hydration client render | `getSnapshot` | `true` | Permit browser APIs and client-only UI. |
| Client-only render without SSR | `getSnapshot` | `true` | Render the client-ready branch immediately; no hydration flash is required. |

The distinction between hydration and client-only rendering is important. The hook does not impose an unnecessary delayed effect when an application is rendered entirely on the client.

## Data Flow

There is no mutable application data flow. The value is derived entirely from which snapshot React requests:

```mermaid
flowchart LR
    Request["React Render Request"] --> Decision{{"SSR or Hydration?"}}
    Decision -->|"Yes"| ServerValue["getServerSnapshot returns false"]
    Decision -->|"No"| ClientValue["getSnapshot returns true"]
    ServerValue --> HookValue["useIsHydrated result"]
    ClientValue --> HookValue
    HookValue --> Gate["Component rendering gate"]
```

The no-op subscription means that no event can independently change the value. The transition occurs because React moves from the server snapshot to the client snapshot as part of its normal hydration protocol.

## Public API

### `useIsHydrated`

```typescript
function useIsHydrated(): boolean
```

Returns whether the current render is eligible to use browser-only behavior.

#### Return Value

- `false` during server rendering and while React is hydrating.
- `true` from the first client render after hydration.
- `true` on the first render when the component is rendered without SSR.

#### Options

The hook accepts no arguments. Configuration belongs at the consuming component's rendering boundary rather than in this module.

## Usage Pattern

Use the hook to keep server output deterministic and defer browser-dependent values until the client is ready:

```tsx
function PreferencesSurface() {
  const hydrated = useIsHydrated();

  if (!hydrated) {
    return <PreferencesPlaceholder />;
  }

  return <Preferences value={window.localStorage.getItem('preferences')} />;
}
```

The browser-only read is placed in the `hydrated` branch so it is not evaluated during SSR or the hydration render. The placeholder should preserve an appropriate layout shape where visual stability matters.

### Suitable Use Cases

Use the hook when rendering depends on:

- `window`, `document`, `navigator`, media-query state, or other browser globals.
- Values read from `localStorage`, `sessionStorage`, cookies that are only available client-side, or other persisted browser state.
- Client-only layout measurements or APIs that require mounted DOM nodes.
- UI whose initial server representation must not differ from the hydration representation.

### Unsuitable Use Cases

Do not use the hook as a general data-loading signal or as a replacement for application state. It does not indicate that an API request, image, font, NATS connection, or other asynchronous operation has completed. It only indicates that the render has crossed the SSR hydration boundary.

## Why `useSyncExternalStore` Is Used

A common alternative is a state flag initialized to `false` and changed to `true` inside an effect. This module uses `useSyncExternalStore` instead:

1. React receives an explicit server snapshot of `false`.
2. React receives a client snapshot of `true`.
3. React compares the snapshots during hydration.
4. React schedules the required client render when they differ.
5. No component-owned state or synchronous state update inside an effect is required.

This preserves the intended extra render needed for hydration safety while avoiding the `useState(false)` plus `useEffect` pattern that can be reported by React Compiler hooks rules as a state update in an effect.

## Invariants And Design Constraints

- The server snapshot must remain `false` so SSR output is deterministic.
- The client snapshot must remain `true` so the browser-ready branch is available immediately after hydration.
- The subscription must remain a no-op because the value has no external mutable source.
- The callbacks should remain module-level and stable across renders.
- The hook must remain a client-compatible module because it is intended for React client components.
- Browser-only expressions should remain behind the returned boolean gate; calling the hook alone does not make an unsafe expression safe if that expression is evaluated before the branch.

## Failure Modes And Troubleshooting

### Hydration Mismatch Persists

Check that browser-dependent values are not read while constructing props, state initializers, or module-level constants before the `hydrated` branch is evaluated. The hook can gate rendering, but it cannot undo a browser API access that already happened.

### Content Does Not Appear Immediately

The expected behavior is one server-compatible render followed by a client-ready render. If content depends on additional asynchronous data, combine `useIsHydrated` with that data's loading and error states rather than treating hydration as readiness for the data.

### Layout Shifts After Hydration

Render a placeholder with the same approximate dimensions as the client-only content. The hook controls correctness and hydration safety; it does not provide skeleton styling or layout reservation.

### Client-Only Pages Render a Placeholder

When there is no SSR pass, `getSnapshot` returns `true` on the first render. If a placeholder still appears, inspect the rendering environment and confirm that the component is not being pre-rendered or that a separate loading condition is not controlling the UI.

## Testing Considerations

Tests should cover the observable contract rather than the implementation details of React's store protocol:

- Server-oriented rendering produces the `false` branch.
- Hydrated client rendering produces the `true` branch.
- Browser-only content is not evaluated in the server branch.
- The hook accepts no arguments and returns a boolean.
- Repeated renders do not require a subscription callback or cleanup side effect.

When testing a component that uses this hook, keep the browser-only operation inside the ready branch. This makes the test meaningful and prevents the test itself from accidentally accessing browser globals during the server-oriented render.

## Integration And Dependency Boundaries

The application consumes this implementation from the OpenFrame Frontend Core library. The dependency boundary is therefore:

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["openframe-frontend-core artifact"]
    Package --> Hook["Hooks Ui Use Is Hydrated"]
    Hook --> React["React useSyncExternalStore"]
```

The hook has no dependency on OpenFrame domain APIs, GraphQL, NATS, authentication, storage adapters, or routing. Those concerns belong to consumers and should be documented by their respective modules.

## Source Reference

The implementation is maintained in the OpenFrame OSS library:

[View `use-is-hydrated.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-is-hydrated.ts)

## Summary

Hooks Ui Use Is Hydrated is a deterministic SSR and hydration boundary for React UI. It maps the server snapshot to `false`, the post-hydration client snapshot to `true`, and uses React's external-store protocol rather than component-owned effect state. Consumers can use it to safely defer browser-only rendering without introducing hydration mismatches or an avoidable client-only delay.
