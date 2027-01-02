# Ui Prefers Reduced Motion Hooks

The Ui Prefers Reduced Motion Hooks module provides React hooks for reading the visitor's operating-system or browser preference for reduced motion. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository.

The module exposes two related views of the same media query:

- `usePrefersReducedMotion()` returns a stable boolean for components that need a simple animation decision.
- `usePrefersReducedMotionState()` preserves the initial `undefined` state so components can distinguish “not checked yet” from “motion is allowed.”

Source implementation: [use-prefers-reduced-motion.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-prefers-reduced-motion.ts)

## Purpose and Scope

Ui Prefers Reduced Motion Hooks centralizes access to the CSS `prefers-reduced-motion` media feature. It keeps animation-aware components from directly managing `window.matchMedia`, while also preserving server-rendering and hydration safety through the underlying media-query hook.

The module does not define an animation system, choose transition durations, or persist a user preference. It reports the current environment preference. Animation and autoplay components remain responsible for deciding what to do with that report.

## Module Architecture

The module is a small adapter around the shared `useMediaQuery` hook. Both public hooks use the same query constant and therefore observe the same browser media-query subscription.

```mermaid
flowchart TD
    Consumer["Animation-aware component"] --> ReducedHook["Ui Prefers Reduced Motion Hooks"]
    ReducedHook --> BooleanHook["usePrefersReducedMotion"]
    ReducedHook --> StateHook["usePrefersReducedMotionState"]
    BooleanHook --> QueryHook["useMediaQuery"]
    StateHook --> QueryHook
    QueryHook --> Browser["window.matchMedia"]
    Browser --> Preference["prefers-reduced-motion: reduce"]
```

### Components

#### `PREFERS_REDUCED_MOTION_QUERY`

The module-level query constant is `(prefers-reduced-motion: reduce)`. Keeping the query in one place ensures both hooks and all consumers use the same accessibility signal.

#### `usePrefersReducedMotion`

`usePrefersReducedMotion()` has the signature `(): boolean`. It calls `useMediaQuery` with the reduced-motion query and converts every result other than `true` into `false`.

That conversion is intentional:

- Before the first client-side effect runs, `useMediaQuery` returns `undefined`, and this hook returns `false`.
- When the media query reports `false`, this hook returns `false`.
- When the visitor requests reduced motion, this hook returns `true`.

Use this hook when a component can safely treat the unresolved state as the normal-motion branch, or when it only needs a boolean value for rendering.

#### `usePrefersReducedMotionState`

`usePrefersReducedMotionState()` has the signature `(): boolean | undefined`. It returns the underlying media-query result without collapsing `undefined`.

The three states are:

| Result | Meaning |
| --- | --- |
| `undefined` | The client has not read the media query yet, or the environment cannot answer it. |
| `false` | The environment does not currently request reduced motion. |
| `true` | The visitor's environment requests reduced motion. |

Use this hook when starting an animation before the preference is known would be undesirable. A component can wait for `undefined` to resolve before selecting an animation path.

## Runtime Data Flow

The hooks do not read the preference during render. `useMediaQuery` initializes its state to `undefined`, then reads `window.matchMedia` from an isomorphic layout effect. This gives server rendering and the first client render the same initial value.

```mermaid
sequenceDiagram
    participant Component as "Consumer component"
    participant Hook as "Reduced-motion hook"
    participant Media as "useMediaQuery"
    participant Browser as "window.matchMedia"

    Component->>Hook: Render hook
    Hook->>Media: Evaluate reduced-motion query
    Media-->>Hook: undefined during initial render
    Hook-->>Component: Boolean or undefined
    Media->>Browser: Read query in layout effect
    Browser-->>Media: MediaQueryList and current match
    Media->>Media: Set current match
    Media-->>Hook: Updated preference
    Hook-->>Component: Re-render with resolved state
```

After the initial read, `useMediaQuery` registers a `change` listener on the returned `MediaQueryList`. If the visitor changes the operating-system or browser motion preference while the application is open, the listener updates the hook state and causes consumers to re-render.

```mermaid
flowchart LR
    Start["Hook mounted"] --> Initial["State is undefined"]
    Initial --> Support{"matchMedia available?"}
    Support -->|"No"| Unknown["Remain undefined in state hook"]
    Support -->|"Yes"| Read["Read current media-query match"]
    Read --> Update["Update hook state"]
    Update --> Listen["Subscribe to change events"]
    Listen --> Change{"Preference changes?"}
    Change -->|"Yes"| ReadAgain["Read MediaQueryList.matches"]
    ReadAgain --> Update
    Change -->|"No"| Listen
```

## Server Rendering and Hydration

The underlying `useMediaQuery` hook starts with `undefined` and performs browser-specific work only inside an isomorphic layout effect. This avoids directly accessing `window` during server rendering and keeps the initial server and client output aligned.

The two public hooks expose different policies for that unresolved value:

- `usePrefersReducedMotion()` returns `false` until the preference is available. This is convenient, but it means a consumer must not use the result alone to guarantee that no animation starts during the short unresolved period.
- `usePrefersReducedMotionState()` retains `undefined`. Consumers that must not start motion until the preference is known should explicitly gate the animation on a resolved result.

A conservative consumer can use the state hook as follows:

```typescript
const reducedMotion = usePrefersReducedMotionState();

const animationEnabled = reducedMotion === false;
const animationDisabled = reducedMotion === true;
const preferencePending = reducedMotion === undefined;
```

The exact loading behavior is a consumer decision. For example, a component may render a static layout while `preferencePending` is true rather than briefly starting an animation.

## Accessibility Behavior

The module follows the visitor's platform preference instead of introducing an application-specific toggle. This supports users who configure reduced motion at the operating-system or browser level, including users who may experience discomfort from transitions, parallax, autoplay, or other animated effects.

The hooks report preference only. Consumers should still ensure that reduced-motion behavior is meaningful:

- Remove or shorten nonessential transitions when the result is `true`.
- Avoid starting autoplay or looping movement when reduced motion is requested.
- Preserve information and task completion flows even when animation is removed.
- Do not use the hook as a substitute for keyboard, focus, contrast, or screen-reader accessibility.

## Relationship to Other Runtime Components

The module belongs to the UI hooks portion of `@flamingo-stack/openframe-frontend-core`. Its direct dependency is `useMediaQuery`, which owns browser integration and listener cleanup.

The code graph identifies these consumers in the library:

- `useEasedGrowth` uses `usePrefersReducedMotion` when deciding how to animate growth.
- `PlaybookPinnedStep` uses `usePrefersReducedMotion` as part of its presentation behavior.
- `useAutoplay` uses `usePrefersReducedMotionState`, allowing autoplay logic to distinguish an unresolved preference from an explicit preference.

Those consumers should remain responsible for their own animation policy. Ui Prefers Reduced Motion Hooks should remain a focused preference adapter rather than absorbing component-specific behavior.

## Dependency and Ownership Boundaries

```mermaid
flowchart TD
    App["OpenFrame application"] --> Package["OpenFrame Frontend Core package"]
    Package --> Reduced["Ui Prefers Reduced Motion Hooks"]
    Reduced --> Media["useMediaQuery"]
    Media --> Layout["useIsomorphicLayoutEffect"]
    Media --> ReactState["React state"]
    Media --> MatchMedia["Browser matchMedia API"]
```

- **Application layer:** Chooses how animations, autoplay, and transitions respond to the returned value.
- **Ui Prefers Reduced Motion Hooks:** Defines the standard query and the boolean versus tri-state public APIs.
- **`useMediaQuery`:** Performs the media-query read, state update, subscription, and cleanup.
- **Browser platform:** Supplies the current `prefers-reduced-motion` result and change notifications.

The module is supplied by the pinned OpenFrame Frontend Core dependency consumed by this repository. It is not an application-local implementation and does not publish a separate artifact from the frontend application.

## Usage Guidance

### Use the Boolean Hook for Simple Branching

Use `usePrefersReducedMotion()` when a component has a straightforward reduced-motion branch and treating the initial unresolved value as `false` is acceptable.

```typescript
const prefersReducedMotion = usePrefersReducedMotion();

const transitionClass = prefersReducedMotion
  ? 'transition-none'
  : 'transition-transform';
```

The class names in this example are illustrative. Consumers should use the styling conventions available in their application.

### Use the State Hook Before Starting Motion

Use `usePrefersReducedMotionState()` when an animation must not begin until the environment preference is known.

```typescript
const reducedMotion = usePrefersReducedMotionState();

if (reducedMotion === undefined) {
  return <StaticPlaceholder />;
}

return reducedMotion ? <StaticContent /> : <AnimatedContent />;
```

This pattern avoids interpreting “not checked yet” as permission to start motion.

### Do Not Assume the Result Is Static

The result can change while the component is mounted. Animation-aware components should use the hook result reactively rather than reading it once and caching the value outside React state.

## Edge Cases and Failure Modes

### Environments Without `matchMedia`

If `window.matchMedia` is unavailable, `useMediaQuery` does not attempt a browser query and remains `undefined`. Consequently:

- `usePrefersReducedMotion()` returns `false`.
- `usePrefersReducedMotionState()` remains `undefined`.

This behavior supports non-browser environments and test environments such as a DOM shim that does not implement `matchMedia`. Consumers using the state hook should avoid waiting forever without a fallback policy when running in such an environment.

### Preference Changes at Runtime

The media-query listener updates the result when the browser reports a change. A consumer that changes animation behavior based on the hook should handle the resulting re-render without assuming that the initial preference remains constant.

### Effect Cleanup

When the hook unmounts or its query changes, `useMediaQuery` removes its `change` listener from the `MediaQueryList`. The reduced-motion module itself does not own a separate subscription, so it inherits that cleanup behavior.

## Testing Considerations

Tests for consumers should cover the three observable states of `usePrefersReducedMotionState()` and the two boolean outcomes of `usePrefersReducedMotion()`:

1. Render before the media query has been resolved.
2. Resolve the query to `matches: true` and verify reduced-motion behavior.
3. Resolve the query to `matches: false` and verify normal-motion behavior.
4. Trigger a media-query change event and verify the component updates.
5. Run in an environment without `matchMedia` and verify the consumer's fallback policy.
6. Unmount the consumer and verify that subsequent media-query events do not update it.

When mocking the browser API, the mock should provide the `matches` value and the event-listener methods expected by `useMediaQuery`. Tests should also avoid asserting that the preference is known synchronously on the first render.

## API Summary

| Export | Signature | Return contract | Primary use |
| --- | --- | --- | --- |
| `usePrefersReducedMotion` | `()` | `boolean` | Simple reduced-motion branching where unresolved state can be treated as `false`. |
| `usePrefersReducedMotionState` | `()` | `boolean \| undefined` | Animation gating that must distinguish pending, allowed, and reduced-motion states. |
| `PREFERS_REDUCED_MOTION_QUERY` | Constant | `'(prefers-reduced-motion: reduce)'` | Shared media-query definition used by both hooks. |

## Maintenance Notes

Keep the following invariants intact when modifying the module:

- Both hooks must use the same reduced-motion query.
- The boolean hook must preserve its documented `false` fallback for `undefined`.
- The state hook must preserve `undefined` until the underlying media query has answered.
- Browser access should remain delegated to `useMediaQuery` rather than occurring during render.
- Consumer-specific animation policies should remain outside this module.
