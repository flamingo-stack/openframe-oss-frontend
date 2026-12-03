# Hooks Ui Use Prefers Reduced Motion

The Hooks Ui Use Prefers Reduced Motion module provides React hooks for reading the browser's `prefers-reduced-motion` media preference. It gives OpenFrame UI code two access patterns: a stable boolean for ordinary conditional rendering, and a tri-state result for callers that must avoid starting motion until the browser preference has been resolved.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is in the library source file [`use-prefers-reduced-motion.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-prefers-reduced-motion.ts).

## Module Role

This is a small client-side accessibility hook. It does not define animations, durations, or visual styles. Instead, it translates the browser media query `(prefers-reduced-motion: reduce)` into React state so components can choose an appropriate motion policy.

The module is intentionally client-only because media-query matching is a browser concern. During server rendering and the initial client render, the stable hook returns `false`; the state-preserving hook returns `undefined` until the first client effect has read the media query.

## Architecture Overview

```mermaid
flowchart TD
    Browser["Browser Media Preference"] -->|"matches (prefers-reduced-motion: reduce)"| MediaQuery["useMediaQuery"]
    MediaQuery --> StableHook["usePrefersReducedMotion"]
    MediaQuery --> StateHook["usePrefersReducedMotionState"]
    StableHook --> MotionConsumer["Motion-Aware Component"]
    StateHook --> MotionGate["Motion Start Gate"]
    MotionGate --> MotionConsumer
```

### Package Boundary

The hooks run in the OpenFrame OSS Frontend application through an upstream library dependency:

| Layer | Responsibility |
| --- | --- |
| OpenFrame OSS Frontend | Consumes the published frontend-core package in its web application. |
| `@flamingo-stack/openframe-frontend-core` | Publishes the Hooks Ui Use Prefers Reduced Motion implementation. |
| Browser `matchMedia` behavior | Supplies the user's reduced-motion preference through the media query. |

The frontend-core package is consumed at the pinned package URL recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Core Components

### `usePrefersReducedMotion`

```typescript
function usePrefersReducedMotion(): boolean
```

This hook evaluates the reduced-motion media query and normalizes the unresolved state to `false`:

- `true` means the browser currently reports `prefers-reduced-motion: reduce`.
- `false` means the browser reports no reduced-motion preference, or the query has not been resolved yet.

Use this form when a component can safely treat the initial unresolved value as the default non-reduced-motion behavior, or when the component only needs a boolean for choosing styles or presentation.

Because `false` is returned before the first client effect, this hook keeps server-rendered markup and the first client render aligned. That avoids making the initial render depend on a browser-only value.

### `usePrefersReducedMotionState`

```typescript
function usePrefersReducedMotionState(): boolean | undefined
```

This hook exposes the same media query without collapsing the unresolved state:

- `undefined` means the browser preference has not been read yet.
- `true` means reduced motion is requested.
- `false` means reduced motion is not requested.

Use this form when starting an animation before the preference is known would be unsafe or inaccessible. A component can wait for a defined value before creating or starting motion.

## Query Resolution Flow

```mermaid
sequenceDiagram
    participant Component as "Motion-Aware Component"
    participant Hook as "Reduced Motion Hook"
    participant Query as "useMediaQuery"
    participant Browser as "Browser Media Query"
    Component->>Hook: Render hook
    Hook->>Query: Read reduced-motion query
    Query-->>Hook: undefined during initial render
    Hook-->>Component: false or undefined
    Query->>Browser: Read matchMedia result in client effect
    Browser-->>Query: Query match state
    Query-->>Hook: true or false
    Hook-->>Component: Resolved preference
```

The important distinction is the value returned during the first render. `usePrefersReducedMotion` deliberately converts that value to `false`; `usePrefersReducedMotionState` preserves `undefined` so callers can gate side effects and animation startup.

## Usage Patterns

### Choosing Between the Hooks

Use the stable boolean hook for a simple presentation decision:

```tsx
function StatusIcon() {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <span className={prefersReducedMotion ? 'motion-none' : 'motion-subtle'}>
      Status
    </span>
  );
}
```

Use the state-preserving hook when motion must not start until the preference is known:

```tsx
function AnimatedPanel() {
  const reducedMotion = usePrefersReducedMotionState();

  if (reducedMotion === undefined) {
    return <PanelPlaceholder />;
  }

  return <Panel animate={!reducedMotion} />;
}
```

The examples show the decision boundary only. The module does not provide `Panel`, `PanelPlaceholder`, CSS classes, or an animation engine; those remain responsibilities of the consuming component.

### Applying The Preference

Consumers should use the result to select an accessible motion policy rather than merely hide visual state:

1. Avoid starting entrance, looping, parallax, or attention-seeking motion when reduced motion is requested.
2. Prefer an immediate state change, opacity change, or other low-motion alternative where appropriate.
3. Preserve information and interaction affordances when animation is removed.
4. Keep the reduced-motion decision local to the component or animation controller that owns the motion.

The hook reports a preference. It does not override explicit product behavior, replace CSS media-query rules, or automatically cancel an animation that has already started.

## State And Timing Semantics

```mermaid
stateDiagram-v2
    [*] --> Unknown
    Unknown --> ReducedMotion: "Browser reports reduce"
    Unknown --> FullMotion: "Browser reports no reduce"
    ReducedMotion --> ReducedMotion: "Preference remains reduce"
    FullMotion --> FullMotion: "Preference remains unchanged"
    ReducedMotion --> FullMotion: "Media query changes"
    FullMotion --> ReducedMotion: "Media query changes"
```

The `Unknown` state is observable only through `usePrefersReducedMotionState`. The stable hook maps both `Unknown` and `FullMotion` to `false`, so it is convenient but cannot distinguish “not yet resolved” from “reduced motion is not requested.”

The underlying media-query hook is also responsible for reacting to browser preference changes after initialization. Consumers should therefore treat the result as reactive state, not as a one-time capability check.

## Integration Guidance

### Server Rendering And Hydration

The module is marked with the client directive and is designed to keep the first server and client render consistent. Do not read `window.matchMedia` directly in a render path around these hooks. Doing so can reintroduce hydration differences that this module is intended to avoid.

### Animation Startup

Use `usePrefersReducedMotionState` when an animation is created or started from an effect. Check for `undefined` first, then configure the animation according to the resolved boolean. This prevents an animation from briefly starting with full motion before the preference is available.

### CSS And JavaScript Coordination

CSS media queries can provide a baseline reduced-motion policy, while these hooks support JavaScript-controlled motion such as timelines, carousels, and imperative transitions. When both are used, keep their behavior consistent so a JavaScript animation does not re-enable motion that CSS has disabled.

### Preference Changes

A user can change accessibility settings while the application is open. Components should respond to subsequent hook updates by stopping, simplifying, or reconfiguring motion where the owning animation system supports it. Avoid caching the initial result outside React state.

## Dependency Relationship

The module depends directly on the sibling `useMediaQuery` implementation in the same frontend-core library. The reduced-motion module contributes the query constant and two semantic wrappers; media-query subscription and browser-listener mechanics belong to the lower-level hook.

```mermaid
flowchart LR
    QueryConstant["PREFERS_REDUCED_MOTION_QUERY"] --> MediaQueryHook["useMediaQuery"]
    MediaQueryHook --> BooleanAdapter["Boolean Adapter"]
    MediaQueryHook --> TriStateAdapter["Tri-State Adapter"]
    BooleanAdapter --> BooleanResult["boolean"]
    TriStateAdapter --> TriStateResult["boolean or undefined"]
```

The module tree also places this hook beside related UI hooks such as motion timelines, autoplay, and media-query helpers. Those modules are separate consumers and are not required by the implementation shown here.

## Testing Considerations

Tests for consumers should cover both the unresolved and resolved states:

- The stable hook returns `false` before the media query has been read.
- The state-preserving hook returns `undefined` before resolution.
- A matching query produces `true` from both hooks after resolution.
- A non-matching query produces `false` from both hooks after resolution.
- A media-query change updates the rendered motion policy.
- Motion is not started while the state-preserving hook returns `undefined`.

Tests should mock the lower-level media-query or `matchMedia` boundary rather than depending on a real operating-system accessibility setting. This keeps the result deterministic and makes the initial-resolution behavior explicit.

## Operational Constraints

- The hook is intended for React client components.
- It returns a preference signal only; it does not animate, pause, or style components itself.
- `false` from `usePrefersReducedMotion` does not prove that the browser has completed query resolution.
- `undefined` from `usePrefersReducedMotionState` is a normal initialization state, not an error.
- The implementation is shared library code, so application behavior depends on the frontend-core package version consumed by the web application.

## Summary

Hooks Ui Use Prefers Reduced Motion centralizes access to the browser's reduced-motion preference while preserving server-rendering safety. Choose `usePrefersReducedMotion` for a simple boolean policy and `usePrefersReducedMotionState` when motion must remain gated until the browser preference is known. The module's only runtime dependency is the shared `useMediaQuery` hook from `@flamingo-stack/openframe-frontend-core`.
