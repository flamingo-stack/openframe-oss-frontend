# Ui Is Hydrated Hooks

The Ui Is Hydrated Hooks module provides a single React hook, `useIsHydrated`, for safely separating server-rendered output from browser-only behavior. It is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend applications.

The hook returns `false` during server rendering and hydration, then returns `true` on the first client render after hydration. This makes it suitable for UI that depends on browser APIs, persisted preferences, or values that must not be included in server-rendered HTML.

## Module Scope

| Item | Details |
| --- | --- |
| Export | `useIsHydrated` |
| Signature | `(): boolean` |
| Source package | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/hooks/ui/use-is-hydrated.ts` |
| Client boundary | The module is marked with the React client directive |
| State ownership | No component-owned state and no mutable store |
| Subscription behavior | A stable no-op subscription |

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-is-hydrated.ts)

## Purpose and Responsibilities

Ui Is Hydrated Hooks addresses a specific rendering boundary:

- Keep browser-only values out of server-rendered HTML.
- Prevent hydration mismatches caused by reading `window`, `document`, `localStorage`, media preferences, or other client-only inputs too early.
- Expose a reusable boolean gate rather than requiring each component to implement its own mounted state.
- Avoid the synchronous state update inside an effect that can trigger React Compiler or `react-hooks/set-state-in-effect` diagnostics.
- Preserve immediate client-only rendering when there is no server-rendering pass.

The hook does not fetch data, persist state, listen for browser events, or determine whether application data is ready. It only reports whether the React render has crossed the server-to-hydrated-client boundary.

## Architecture Overview

The implementation adapts React's external-store synchronization mechanism to a constant store. The store never changes and has no subscribers, but it supplies different snapshots for server and client rendering.

```mermaid
flowchart LR
    Consumer["React component"] --> Hook["useIsHydrated"]
    Hook --> Sync["useSyncExternalStore"]
    Sync --> Server["getServerSnapshot returns false"]
    Sync --> Client["getSnapshot returns true"]
    Sync --> Subscribe["Stable no-op subscribe"]
    Server --> SSR["Server render and hydration output"]
    Client --> Browser["Post-hydration browser render"]
```

### Implementation Elements

| Element | Role |
| --- | --- |
| `subscribe` | Returns a no-op cleanup function. Because it is defined at module scope, its identity remains stable between renders. |
| `getSnapshot` | Returns `true` for the client snapshot. |
| `getServerSnapshot` | Returns `false` for server rendering and hydration-compatible server snapshots. |
| `useSyncExternalStore` | Coordinates the server snapshot, client snapshot, and transition after hydration. |
| `useIsHydrated` | Exposes the synchronized boolean to consuming components. |

## Rendering Lifecycle

During SSR, React uses `getServerSnapshot`, so the hook returns `false`. During hydration, React keeps that server-compatible value while it reconciles the existing HTML. After hydration, React reads `getSnapshot`, observes that the value is `true`, and performs the required client render.

```mermaid
sequenceDiagram
    participant Server as Server renderer
    participant React as React runtime
    participant Hook as useIsHydrated
    participant UI as Consumer UI
    Server->>React: Render component tree
    React->>Hook: Read server snapshot
    Hook-->>React: false
    React-->>Server: Produce hydration-safe HTML
    React->>Hook: Reconcile during hydration
    Hook-->>React: false
    React->>Hook: Read client snapshot after hydration
    Hook-->>React: true
    React->>UI: Re-render browser-only branch
```

## Data Flow and State Model

The hook has no mutable application state. Its result is derived entirely from which snapshot React requests.

```mermaid
flowchart TD
    Start["React requests a snapshot"] --> Decision{{"Is React rendering server output or hydration?"}}
    Decision -->|"Yes"| FalseValue["Return false"]
    Decision -->|"No"| TrueValue["Return true"]
    FalseValue --> SafeMarkup["Render SSR-safe markup"]
    TrueValue --> BrowserBranch["Enable browser-only behavior"]
```

The expected value sequence is:

| Render context | Result | Intended use |
| --- | --- | --- |
| Server render | `false` | Render deterministic, SSR-safe markup. |
| Hydration render | `false` | Match the HTML produced by the server. |
| First client render after hydration | `true` | Read browser-only APIs or show client-only UI. |
| Client-only render without SSR | `true` on the first render | Avoid an unnecessary mounted-state flash when hydration is not involved. |

## Public API

### `useIsHydrated`

```tsx
import { useIsHydrated } from '@flamingo-stack/openframe-frontend-core'

export function ExamplePanel() {
  const isHydrated = useIsHydrated()

  if (!isHydrated) {
    return <PanelPlaceholder />
  }

  return <ClientAwarePanel />
}
```

The function accepts no arguments and returns a boolean. Consumers should call it at the top level of a React component or another custom hook, following the Rules of Hooks. The return value should control rendering or client-only work; it should not be treated as a signal that network requests or unrelated application state have completed.

## Common Usage Patterns

### Browser-Only APIs

Use the hook before accessing APIs that do not exist during SSR.

```tsx
function CurrentViewport() {
  const isHydrated = useIsHydrated()

  if (!isHydrated) {
    return <span>Preparing viewport information</span>
  }

  return <ViewportDetails />
}
```

The browser-only component should perform its own guarded access. The hook establishes the render boundary; it does not polyfill browser globals.

### Persisted Preferences

Use the hook when a preference comes from `localStorage`, `document`, or another client-side persistence mechanism.

```tsx
function ThemePreferencePreview() {
  const isHydrated = useIsHydrated()

  if (!isHydrated) {
    return <ThemePreviewSkeleton />
  }

  return <StoredThemePreview />
}
```

This prevents the server from rendering one preference while the browser immediately renders another during hydration.

### Client-Only Branches

A consumer can keep the server branch stable and replace it after hydration.

```tsx
function NavigationEnhancements() {
  const isHydrated = useIsHydrated()

  return (
    <NavigationShell>
      {isHydrated ? <InteractiveNavigation /> : <NavigationFallback />}
    </NavigationShell>
  )
}
```

Prefer a structurally compatible fallback when layout stability matters. Avoid using the hook to hide content that is safe and useful in SSR; the hook is intended for content or behavior that genuinely depends on the browser.

## Component Interaction

The library's recorded consumers use the hook across UI concerns such as navigation, theme behavior, forms, scheduling, trust-center content, and client-only controls. These consumers all follow the same interaction model: obtain the boolean, preserve an SSR-safe branch, and enable browser-dependent behavior only after hydration.

```mermaid
flowchart TD
    Hook["useIsHydrated"] --> Navigation["Navigation components"]
    Hook --> Theme["Theme provider behavior"]
    Hook --> Forms["Client-aware forms"]
    Hook --> Scheduling["Meeting and scheduling UI"]
    Hook --> Content["Trust center and content UI"]
    Navigation --> SSRBoundary["SSR-safe fallback"]
    Theme --> SSRBoundary
    Forms --> SSRBoundary
    Scheduling --> SSRBoundary
    Content --> SSRBoundary
    SSRBoundary --> HydratedBehavior["Browser-only behavior after hydration"]
```

Known library consumers include `AppLayoutWorkArea`, `NavigationSidebar`, `SlidingSidebar`, `useThemeToggle`, `useRoadmapVoting`, `ProxyCredentialsPanel`, `ScheduleScriptPickerCard`, `WaitlistForm`, `TrustCenterPage`, and `HubSpotMeetingScheduler`. The code graph is partial, so this list is representative rather than an exhaustive inventory of every consumer.

## Why `useSyncExternalStore` Is Used

A common alternative is a local flag initialized to `false` and changed to `true` inside an empty effect. Ui Is Hydrated Hooks intentionally avoids that pattern:

1. The effect-based approach owns mutable state in every consumer.
2. It requires a synchronous state update from an effect to trigger the post-mount render.
3. That shape can be reported by React Compiler-related lint rules.
4. `useSyncExternalStore` already defines the server snapshot and client snapshot contract needed for hydration-safe rendering.

Here, the external store is intentionally constant. React's synchronization behavior is used only to move from the server snapshot to the client snapshot at the correct lifecycle point.

## Process Flow

```mermaid
flowchart TD
    Render["Consumer renders"] --> Read["useSyncExternalStore reads snapshot"]
    Read --> ServerCheck{{"Hydration-compatible render?"}}
    ServerCheck -->|"Yes"| ReturnFalse["Return false"]
    ServerCheck -->|"No"| ReturnTrue["Return true"]
    ReturnFalse --> Fallback["Keep SSR-safe fallback"]
    ReturnTrue --> ClientUI["Render client-aware UI"]
    Fallback --> Hydrate["React completes hydration"]
    Hydrate --> ReRead["React re-reads client snapshot"]
    ReRead --> ClientUI
```

## Integration Guidance

- Call the hook unconditionally. Do not call it only inside a browser check or conditional branch.
- Keep the server and hydration branch deterministic. It must not depend on a value that is unavailable on the server.
- Put browser API reads behind the `true` branch or in client-only logic that is itself guarded.
- Use a stable fallback to reduce layout shifts where possible.
- Do not use the result as a loading indicator for API data, authentication, or application initialization.
- Do not add a second `useEffect` solely to convert the returned value into another mounted flag.
- Keep the import from the published frontend-core package so applications use the library's shared implementation.

## Testing Considerations

Tests should cover behavior at the rendering boundary rather than implementation details of the no-op store:

- The server-rendered branch is safe without `window`, `document`, or storage APIs.
- The hydration-compatible branch does not produce markup that depends on client-only state.
- The client branch becomes available after hydration.
- A client-only render can use the `true` snapshot immediately.
- Consumer output remains stable enough to avoid avoidable hydration warnings.

When testing a consumer, mock or provide browser APIs only in the test case that exercises the hydrated branch. This verifies that the consumer is actually using the hook as a boundary instead of accidentally reading browser state during SSR.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| Hydration warning | Client-only value is rendered before the hydrated branch | Move the value behind `isHydrated` and make the fallback deterministic. |
| Browser API exception during SSR | The API is read before the hook gate | Guard the read or defer it to client-only logic. |
| Visible content flash | The fallback differs substantially from the hydrated UI | Use a layout-compatible placeholder or render shared content in both branches. |
| Value never becomes available | The consumer conditionally calls the hook or masks its result | Call the hook unconditionally and inspect the render branch. |
| Unexpected loading state in a client-only app | The code assumes every render has an SSR phase | Remember that the hook returns `true` immediately when no hydration pass exists. |

## Dependency and Delivery Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from OpenFrame OSS Library. Ui Is Hydrated Hooks therefore runs as library code inside the consuming application's React tree; it is not a standalone service and has no network, storage, or NATS dependency of its own.

The module's only runtime dependency shown in the implementation is React's `useSyncExternalStore`. Its behavior is governed by React's rendering mode and the presence or absence of an SSR hydration pass.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Hook["Ui Is Hydrated Hooks"]
    Hook --> React["React useSyncExternalStore"]
    Hook --> ConsumerUI["SSR and browser UI branches"]
```

## Source Reference

The implementation and its inline rationale are maintained in the OpenFrame OSS Library source file:

- [use-is-hydrated.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-is-hydrated.ts)

No additional module documentation links are included here because no sibling or parent documentation files were provided or generated in this run.
