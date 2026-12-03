# Auth Stub

The Auth Stub module provides a small authentication compatibility layer for the OpenFrame frontend component library. It gives shared UI components a stable `useAuth` contract when an application has not connected a production authentication implementation, while allowing a host application to inject its own authentication hook at runtime.

The module is implemented in the [OpenFrame OSS Library `auth-stub.tsx` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/auth-stub.tsx). The frontend consumes it from the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

Auth Stub addresses two integration scenarios:

- **Standalone library usage:** shared components can render with a deterministic mock user without requiring an application-specific identity provider.
- **Host application usage:** the host can register a real authentication hook with `setRealAuthHook`, allowing library components to observe the host's authenticated user and loading state.

The module is deliberately narrow. It does not perform sign-in, sign-out, token acquisition, session persistence, authorization checks, or network requests. It only exposes an authentication-shaped value to consumers.

## Architecture Overview

Auth Stub has four runtime elements:

- `AuthStubUser` describes the minimum user shape understood by the library.
- `AuthContextType` defines the authentication state returned by the hook and provider.
- `setRealAuthHook` stores an optional host-owned authentication hook.
- `useAuth` selects the host result when it is usable, otherwise it returns a mock user.
- `AuthProvider` supplies a mock value through a React context provider for component-tree compatibility.

```mermaid
flowchart LR
    HostApp["Host Application"] -->|"setRealAuthHook"| Registry["Module-Level Auth Hook"]
    Registry --> AuthHook["useAuth"]
    AuthHook -->|"Usable real result"| RealState["Host Auth State"]
    AuthHook -->|"Missing, empty, or failing result"| MockState["Mock User State"]
    AuthProvider["AuthProvider"] -->|"React context value"| ComponentTree["Shared Component Tree"]
    AuthHook --> ComponentTree
```

## Public API

### `AuthStubUser`

`AuthStubUser` is the minimum user contract exposed by the module:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Required stable user identifier. |
| `name` | `string` | Optional display name. |
| Additional properties | `unknown` | Permitted so a host can pass through a richer user object. |

The implementation comments identify `id` and `name` as the fields read inside the library. The index signature allows host applications to preserve additional identity fields without requiring the stub to model them.

### `AuthContextType`

`AuthContextType` is the state contract returned by `useAuth` and accepted from a real authentication hook.

| Property | Type | Description |
| --- | --- | --- |
| `user` | `AuthStubUser \| null` | Current user, or `null` when no user is available in the contract. |
| `isLoading` | `boolean` | Whether authentication state is still being resolved. |

The fallback returned by the current implementation sets `isLoading` to `false` and provides the mock user.

### `setRealAuthHook`

```typescript
setRealAuthHook(authHook: () => AuthContextType): void
```

Registers the host application's authentication hook in a module-level variable. The registered function is called by `useAuth` during rendering. Calling this function again replaces the previously registered hook.

The function does not validate the hook at registration time. Validation occurs when `useAuth` invokes it.

### `useAuth`

```typescript
useAuth(): AuthContextType
```

Returns authentication state according to the following precedence:

1. Invoke the registered real authentication hook, if one exists.
2. Return its result only when the result is truthy and contains a truthy `user`.
3. If the hook throws, or returns no usable user, fall back to the mock user.

The fallback value is:

```typescript
{
  user: { id: 'mock-user-id', name: 'Mock User' },
  isLoading: false,
}
```

### `AuthProvider`

```tsx
<AuthProvider>{children}</AuthProvider>
```

`AuthProvider` renders a React context provider around its children. Its context value is always the mock user with `isLoading: false`.

The provider establishes a compatible React context boundary for consumers that expect an authentication provider in the component tree. The current `useAuth` implementation selects the registered hook or its own fallback and does not read the context value directly; therefore, adding `AuthProvider` alone does not replace the mock result with application authentication state.

## Authentication Resolution Flow

```mermaid
flowchart TD
    Start["Component Calls useAuth"] --> Registered{{"Real Hook Registered?"}}
    Registered -->|"No"| Fallback["Return Mock User"]
    Registered -->|"Yes"| Invoke["Invoke Registered Hook"]
    Invoke --> HookResult{{"Result Contains User?"}}
    HookResult -->|"Yes"| Real["Return Real Auth State"]
    HookResult -->|"No"| Fallback
    Invoke --> HookError["Hook Throws"]
    HookError --> Fallback
    Fallback --> Done["Expose AuthContextType"]
    Real --> Done
```

## Component Interaction

Shared components consume the module through the `useAuth` contract rather than depending on a particular authentication vendor. A component can use the returned user identity for display or attribution and can use `isLoading` to represent an authentication-dependent loading state.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Stub as Auth Stub
    participant UI as Shared Component
    Host->>Stub: Register real auth hook
    UI->>Stub: Call useAuth()
    Stub->>Host: Invoke registered hook
    Host-->>Stub: AuthContextType
    Stub-->>UI: Return real state when user exists
    UI->>UI: Render identity-aware content
```

If no host hook is registered, the interaction is shorter: the shared component calls `useAuth`, and Auth Stub returns the mock identity without contacting an external service.

## Data Flow And State Boundaries

Auth Stub has two distinct state paths:

- **Registration state:** the module-level `realUseAuth` reference holds the latest host hook. It is shared by all consumers in the JavaScript module instance.
- **Render state:** each `useAuth` call invokes the registered hook and returns its current result, or creates the fixed fallback object.
- **Context state:** `AuthProvider` passes a fixed mock value to React descendants through `AuthContext`.

```mermaid
flowchart TD
    Register["Host Calls setRealAuthHook"] --> ModuleState["realUseAuth Reference"]
    ModuleState --> Invoke["useAuth Invokes Hook"]
    Invoke --> HostValue["Host AuthContextType"]
    HostValue --> Selection{{"User Is Present?"}}
    Selection -->|"Yes"| ReturnedHost["Return Host Value"]
    Selection -->|"No"| ReturnedMock["Return Mock Value"]
    Provider["AuthProvider"] --> Context["AuthContext Provider"]
    Context --> Descendants["Provider Descendants"]
    ReturnedHost --> Consumer["Calling Consumer"]
    ReturnedMock --> Consumer
```

## Integration Guidance

### Connecting A Host Authentication System

A host application should pass a zero-argument function that returns the library-compatible state. The host may return a richer user object because `AuthStubUser` permits additional fields.

```typescript
import { setRealAuthHook } from '@flamingo-stack/openframe-frontend-core/components/auth-stub';

setRealAuthHook(() => {
  const user = getHostUser();

  return {
    user: user ? { ...user, id: user.id, name: user.name } : null,
    isLoading: getHostAuthLoadingState(),
  };
});
```

The exact import entry point should follow the package's published exports in the consuming application. The example shows the module identity and contract, not an assertion about an additional route or export path.

### Using The Hook In A Shared Component

```tsx
import { useAuth } from '@flamingo-stack/openframe-frontend-core/components/auth-stub';

export function IdentityLabel() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <span>Loading identity</span>;
  }

  return <span>{user?.name ?? user?.id ?? 'Unknown user'}</span>;
}
```

The `id` field should be treated as the stable identity key. The optional `name` field is suitable for display, but consumers should provide a fallback when it is absent.

### Provider Placement

Use `AuthProvider` when the host or a test harness requires an authentication-shaped React provider in the component tree. Do not assume that wrapping a tree with `AuthProvider` injects a production user: in the current implementation, the provider always supplies the mock value and `useAuth` does not consume `AuthContext`.

## Failure And Fallback Behavior

The fallback behavior is intentionally permissive:

| Condition | `useAuth` result |
| --- | --- |
| No real hook registered | Mock user, not loading |
| Real hook returns a user | The real hook result |
| Real hook returns a falsy result | Mock user, not loading |
| Real hook returns a result with no user | Mock user, not loading |
| Real hook throws | Mock user, not loading |

This behavior keeps UI-kit components renderable when the host authentication system is unavailable. It also means that an authentication hook failure is not surfaced to callers as an error and may appear as the mock identity instead.

## Security And Operational Considerations

- The mock identity is a rendering fallback, not proof of authentication.
- Components that protect data or privileged actions must enforce authorization through the host application or backend; `useAuth` must not be used as an access-control boundary.
- A real hook should avoid side effects during invocation and should follow React hook rules if it delegates to another hook.
- Because registration is module-global, applications should register the hook once during application setup and avoid changing it unpredictably during a render.
- Multiple independently bundled copies of the library can have separate module-level registrations. The host should ensure that the hook is registered against the same package instance consumed by its components.
- Exceptions from the real hook are swallowed by design. Hosts should log failures in their own authentication layer if diagnostic visibility is required.

## Testing Considerations

Tests can use the default fallback to render authentication-dependent UI without setting up a real identity provider. For host integration tests, register a deterministic hook with `setRealAuthHook` and verify both authenticated and fallback behavior.

Recommended cases include:

- Rendering with no registered hook.
- Returning a user with only the required `id`.
- Returning a user with a display `name` and extra fields.
- Returning `null` while authentication is unresolved or unavailable.
- Throwing from the registered hook and confirming that rendering falls back safely.
- Replacing a previously registered hook and confirming that later calls use the replacement.
- Rendering `AuthProvider` and confirming that its context boundary exposes the documented mock value.

## Module Dependencies And Consumers

The module directly depends on React's `createContext` and `ReactNode` type. It is part of the `@flamingo-stack/openframe-frontend-core` library consumed by this frontend repository at the pinned package preview version recorded for the repository: `0.0.977`.

At runtime, the module is assembled into shared OpenFrame UI components. The supplied component inventory specifically notes that the library reads the `id` and `name` fields for identity-aware UI such as the comment card. Other consumers should rely only on the documented `AuthStubUser` contract unless their own component contract explicitly requires additional fields.

## Design Summary

Auth Stub is an adapter seam rather than an authentication implementation. Its central design choice is to keep shared components independent from a host's identity provider while maintaining a predictable UI fallback. Production applications should register their real hook early, treat the mock user as non-authoritative, and enforce all security-sensitive decisions outside this module.
