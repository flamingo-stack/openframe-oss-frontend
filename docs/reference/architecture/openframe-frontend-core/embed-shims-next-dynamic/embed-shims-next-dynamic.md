# Embed Shims Next Dynamic

The Embed Shims Next Dynamic module provides a host-aware replacement for `next/dynamic`. It lets shared OpenFrame frontend code load components lazily in both Next.js applications and non-Next.js embedders such as Vite, Create React App, and esbuild-based hosts.

By default, the module uses `React.lazy`. A Next.js host can register the real `next/dynamic` implementation once during application initialization to retain Next.js behavior such as server-side rendering controls, loading components, and prefetch hints.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. [View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/embed-shims/next-dynamic.tsx).

## Purpose and Scope

The module isolates framework-specific dynamic-import behavior behind one stable API. Shared components can import the shim without requiring every host application to install or execute Next.js runtime code.

Its responsibilities are:

- Expose a `dynamic` function with a signature compatible with `next/dynamic`.
- Load components with `React.lazy` when no host implementation has been registered.
- Normalize loaders that return either a module object or a bare component.
- Delegate to a registered Next.js implementation when the host provides one.
- Preserve a single process-wide implementation selected during application startup.

The module does not implement its own loading indicator, retry policy, timeout handling, server rendering, or prefetching. Those behaviors belong to the registered Next.js implementation or to the surrounding application.

## Module Context

The module is a client module and is part of the frontend-core library's embed-shim layer. It is consumed through the library artifact pinned by this repository at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    SharedCode["Shared OpenFrame Code"] --> DynamicShim["Embed Shims Next Dynamic"]
    DynamicShim --> ReactLazy["React.lazy Fallback"]
    DynamicShim --> RegisteredNext["Registered next/dynamic"]
    ReactLazy --> NonNextHost["Vite, CRA, or esbuild Host"]
    RegisteredNext --> NextHost["Next.js Host"]
```

The shim is therefore an integration boundary rather than a feature-specific UI component. Its callers use one import path, while the host decides which lazy-loading engine is active.

## Core Component

### `dynamic`

`dynamic` is the module's default export. It accepts a loader and optional dynamic-loading options, then forwards both to the currently selected implementation.

Conceptually, its signature is:

```typescript
type DynamicLoader<P> = () => Promise<
  { default: ComponentType<P> } | ComponentType<P>
>;

type DynamicFn = <P extends object = Record<string, never>>(
  loader: DynamicLoader<P>,
  options?: DynamicOptions,
) => ComponentType<P>;
```

The returned value is a React component type. The generic parameter preserves the props expected by the lazily loaded component.

### `registerDynamic`

`registerDynamic` is the host-registration function exported by the module. It accepts a function with the `next/dynamic`-compatible signature and replaces the fallback implementation for all subsequent calls to `dynamic`.

Registration is intentionally simple:

- It stores the supplied function in module-level state.
- It does not invoke the function immediately.
- It does not validate that the function came from Next.js.
- A later registration replaces an earlier one, even though the documented integration contract is to call it once.

The one-time registration convention prevents inconsistent behavior when different parts of an application initialize the shim at different times.

## Architecture

The implementation has three layers:

1. **Public adapter** — the default `dynamic` export accepts the shared API and delegates to the active implementation.
2. **Fallback adapter** — `fallback` converts the loader into the module shape required by `React.lazy` and ignores dynamic options that React.lazy cannot interpret.
3. **Host adapter** — `registerDynamic` can replace the fallback with the real `next/dynamic` function supplied by a Next.js application.

```mermaid
flowchart TD
    Caller["Shared Component Caller"] --> Public["dynamic(loader, options)"]
    Public --> Implementation["Active DynamicFn"]
    Implementation --> Fallback["fallback"]
    Implementation --> NextImplementation["Registered next/dynamic"]
    Fallback --> Normalize["Normalize Loader Result"]
    Normalize --> Lazy["React.lazy"]
    Register["registerDynamic(nextDynamic)"] --> Implementation
```

The active implementation is selected at runtime, not at build time. This avoids forcing non-Next hosts to resolve `next/dynamic` merely because shared code supports Next.js.

## Loading Behavior

### Non-Next Hosts

Without registration, the module starts with `fallback`. The fallback calls the supplied loader and passes its result to `React.lazy` after normalizing the result to an object containing a `default` export.

This supports both loader forms:

```typescript
const FromModule = dynamic(() => import('./from-module'));

const FromBareComponent = dynamic(async () => {
  return MyComponent;
});
```

The first form returns a module-like object. The second returns a component directly. The shim converts both into the `{ default: Component }` shape required by `React.lazy`.

A non-Next host must render the resulting component beneath a React `Suspense` boundary. The shim does not create that boundary itself.

### Next.js Hosts

A Next.js host may register its implementation during application initialization:

```typescript
import nextDynamic from 'next/dynamic';
import dynamic, {
  registerDynamic,
} from '@flamingo-stack/openframe-frontend-core/embed-shims';

registerDynamic(nextDynamic);

const DeferredPanel = dynamic(() => import('./DeferredPanel'), {
  loading: () => null,
  ssr: false,
});
```

After registration, calls to the shared `dynamic` export delegate to `next/dynamic`. The shim does not reinterpret the options, so Next.js owns the semantics of `loading`, `ssr`, `suspense`, prefetching, and server rendering.

## Loader Normalization

`React.lazy` requires a promise resolving to an object with a `default` component. Older or alternate `next/dynamic` call sites may return a bare component instead. The fallback handles both forms with the following decision:

```mermaid
flowchart TD
    Start["Invoke Loader"] --> Result["Loader Promise Resolves"]
    Result --> HasDefault{{"Has default export?"}}
    HasDefault -->|"Yes"| Module["Use Module As-Is"]
    HasDefault -->|"No"| Wrap["Wrap Component As default"]
    Module --> Lazy["Pass To React.lazy"]
    Wrap --> Lazy
    Lazy --> Component["Return Lazy Component"]
```

The check is based on whether the resolved value contains a `default` property. The fallback does not inspect component names, validate prop types at runtime, or transform named exports automatically.

## Options Contract

The shim declares the options commonly accepted by `next/dynamic`:

| Option | Meaning in the registered Next.js implementation | Meaning in the fallback |
| --- | --- | --- |
| `loading` | Provides a loading or error-state renderer according to Next.js semantics. | Ignored. The surrounding `Suspense` boundary controls the fallback UI. |
| `ssr` | Controls server-side rendering according to Next.js semantics. | Ignored because `React.lazy` is used in a client module. |
| `suspense` | Enables the corresponding Next.js suspense behavior. | Not interpreted directly. The returned lazy component still requires `Suspense`. |

The fallback accepts these fields for API compatibility, but its implementation deliberately passes no options to `React.lazy`.

## Runtime Process Flow

```mermaid
sequenceDiagram
    participant App as Host Application
    participant Shim as Embed Shims Next Dynamic
    participant Loader as Component Loader
    participant Runtime as React Runtime

    App->>Shim: Import dynamic
    App->>Shim: Optionally call registerDynamic
    App->>Shim: Call dynamic(loader, options)
    Shim->>Shim: Select active implementation
    alt Next.js implementation registered
        Shim->>Runtime: Delegate to next/dynamic
    else Fallback implementation active
        Shim->>Runtime: Create React.lazy loader
        Runtime->>Loader: Invoke loader when rendered
        Loader-->>Runtime: Module or component
        Runtime->>Runtime: Normalize to default export
    end
    Runtime-->>App: Render lazy component
```

For the fallback path, loading is deferred until React renders the lazy component. Creating the component with `dynamic` does not itself invoke the loader.

## Integration Guidance

### Registering in a Next.js Host

Register the real implementation as early as practical, before shared modules create dynamic components. Keep registration in one application-owned initialization module and call it once.

```typescript
import nextDynamic from 'next/dynamic';
import { registerDynamic } from '@flamingo-stack/openframe-frontend-core/embed-shims';

registerDynamic(nextDynamic);
```

The registration function must be compatible with the declared `DynamicFn` signature. The shim does not adapt incompatible function signatures.

### Using in a Non-Next Host

Use the default export normally and provide a `Suspense` boundary at an appropriate application or feature boundary.

```tsx
import { Suspense } from 'react';
import dynamic from '@flamingo-stack/openframe-frontend-core/embed-shims';

const SettingsPanel = dynamic(() => import('./SettingsPanel'));

export function SettingsRoute() {
  return (
    <Suspense fallback={<p>Loading settings...</p>}>
      <SettingsPanel />
    </Suspense>
  );
}
```

The client-module directive ensures that the shim is evaluated in a client-compatible context. Host applications remain responsible for their own bundler and rendering configuration.

## Component Interaction Rules

The following rules describe the expected interaction between callers, the shim, and the host runtime:

1. Callers should depend on the shim rather than importing `next/dynamic` directly when the same code must run in multiple hosts.
2. Next.js applications should register their implementation before invoking shared dynamic component factories.
3. Non-Next applications must supply a `Suspense` boundary.
4. Callers should not rely on `loading` or `ssr` behavior when running on the fallback path.
5. Loaders should resolve to either a component or a module containing a default component.
6. Registration should be centralized and performed once during application startup.

## Failure Modes and Troubleshooting

### The Component Does Not Render in a Non-Next Host

Check that the component is under a `Suspense` boundary. `React.lazy` suspends while the loader is pending, and the shim does not provide an implicit boundary.

### The `loading` Option Has No Effect

This is expected when registration has not occurred. The fallback ignores `loading`; put the desired fallback UI in the host's `Suspense` boundary or register the real Next.js implementation.

### A Bare Component Loader Fails With `React.lazy`

The fallback supports a bare component result, but the loader must resolve to the component itself rather than an unrelated value. If the loader returns a named-export module, convert it to a default export in the loader:

```typescript
const Panel = dynamic(() =>
  import('./panels').then(module => ({ default: module.Panel })),
);
```

### Next.js-Specific Behavior Is Missing

Confirm that `registerDynamic(nextDynamic)` executes before shared code creates the dynamic component. Also verify that the registered function is the actual default export from `next/dynamic` and matches the expected call signature.

## Testing Considerations

Tests should cover the two supported runtime configurations:

- **Fallback configuration:** verify that a loader is lazy, that module-shaped results work, that bare component results are wrapped, and that rendering requires `Suspense`.
- **Registered configuration:** register a test double with the `DynamicFn` shape and verify that calls to `dynamic` delegate to it with the original loader and options.

Because the implementation stores the active function in module-level state, tests that register an implementation should isolate module state or restore the fallback between cases. Avoid allowing one test's registration to affect another test file.

## Dependency and Ownership Summary

| Concern | Responsibility | Source |
| --- | --- | --- |
| Public dynamic-loading API | `dynamic` and `registerDynamic` | `openframe-oss-lib` frontend-core embed shim |
| Default lazy loading | `React.lazy` | React runtime |
| Next.js loading semantics | Registered `next/dynamic` implementation | Next.js host application |
| Suspense fallback UI | Host component tree | Calling application |
| Package delivery | `@flamingo-stack/openframe-frontend-core` version `0.0.977` | OpenFrame OSS Library package preview |

## Maintenance Notes

Changes to this module should preserve compatibility with both loader result shapes and should avoid importing `next/dynamic` directly into the shared library. Any expansion of the options interface should be evaluated against both paths: the registered implementation can honor new options, while the fallback may need to document that those options remain intentionally ignored.

The most important invariant is that shared code remains portable: Next.js hosts can opt into framework-native behavior, while other hosts continue to function with only React and an explicit `Suspense` boundary.
