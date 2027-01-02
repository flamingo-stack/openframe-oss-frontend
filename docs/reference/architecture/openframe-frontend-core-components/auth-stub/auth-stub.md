# Auth Stub

The Auth Stub module provides a small, host-overridable authentication boundary for the OpenFrame frontend component library. It gives reusable components a stable user shape and loading state without requiring the library to own an authentication implementation.

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its implementation is maintained in the [auth-stub source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/auth-stub.tsx).

## Purpose and Scope

Auth Stub addresses two runtime contexts:

- **Component-library and UI-kit usage:** Components can render with a deterministic mock identity when no host authentication system is installed.
- **Main-application usage:** A host can register its real authentication hook, allowing the same library components to use the host's authenticated user and loading state.

The module does not authenticate users, persist sessions, refresh tokens, or make network requests. It adapts authentication state that is already available in the host application.

## Exported API

| Export | Kind | Responsibility |
| --- | --- | --- |
| `AuthStubUser` | Interface | Minimal user contract exposed to library consumers. |
| `AuthContextType` | Interface | Authentication state contract containing `user` and `isLoading`. |
| `setRealAuthHook` | Function | Installs the host application's authentication hook. |
| `useAuth` | Hook | Returns real authentication state when usable, otherwise returns a mock user. |
| `AuthProvider` | Component | Provides a mock authentication value to descendants through React context. |

## Architecture Overview

Auth Stub is a compatibility layer between reusable components and an application-owned authentication system. The real hook is held in module scope, while the provider supplies a stable mock value for UI-kit rendering.

```mermaid
flowchart LR
    HostApp["OpenFrame Host Application"] -->|"setRealAuthHook"| Registry["Module-Level Auth Hook"]
    Consumer["Reusable Library Component"] -->|"useAuth()"| Hook["Auth Stub Hook"]
    Hook -->|"invoke when registered"| Registry
    Hook -->|"fallback when absent or unusable"| Mock["Mock User State"]
    Provider["AuthProvider"] -->|"React context value"| Descendants["Provider Descendants"]
    Library["OpenFrame Frontend Core"] --> Consumer
    Library --> Hook
```

### Runtime Ownership

The host owns the real authentication implementation. Auth Stub owns only:

1. The narrow type contract needed by library consumers.
2. Registration of the host hook.
3. Selection between real and fallback state.
4. The deterministic mock provider used by isolated component contexts.

This separation keeps authentication-specific dependencies out of the shared component library.

## Data Model

### `AuthStubUser`

`AuthStubUser` requires an `id` string and permits an optional `name`. Its index signature accepts additional host-specific fields:

- `id` is the stable identity value available to consumers.
- `name` is an optional display name.
- Additional properties are preserved at the type boundary as unknown values, allowing hosts to inject richer user objects.

The source comment identifies `id` and `name` as the fields read inside the library. Consumers should not assume that other properties are present or have a particular shape.

### `AuthContextType`

`AuthContextType` contains:

- `user`: an `AuthStubUser` or `null`.
- `isLoading`: a boolean indicating whether authentication state is loading.

The fallback returned by the current hook sets `user` to a mock user and `isLoading` to `false`.

## Component and Function Behavior

### `setRealAuthHook`

`setRealAuthHook` accepts a zero-argument function returning `AuthContextType` and stores it in the module-level `realUseAuth` reference.

Characteristics:

- Registration is imperative and process-local to the JavaScript module instance.
- Calling it replaces the previously registered hook.
- The function does not validate or invoke the hook during registration.
- The supplied hook is expected to follow React hook rules when it reads React state or other hooks; registration itself should occur during application setup rather than during a render.

### `useAuth`

`useAuth` follows this decision process:

1. If a real hook has been registered, invoke it.
2. If the invocation returns a value with a truthy `user`, return that entire authentication object.
3. If the real hook throws, suppress the error and continue to fallback behavior.
4. If no real hook is registered, the result is unusable, or the result has no user, return the mock state.

The current fallback is:

```typescript
{
  user: { id: 'mock-user-id', name: 'Mock User' },
  isLoading: false,
}
```

Because the fallback is unconditional after a failed or unauthenticated real-hook result, the current implementation does not expose a `null` user through `useAuth` in those cases.

### `AuthProvider`

`AuthProvider` renders its children inside `AuthContext.Provider` with the same mock user and non-loading state used by the hook fallback.

The shown implementation does not call `useContext(AuthContext)` inside `useAuth`; therefore, the hook's returned value is selected from the registered global hook or its fallback rather than from the provider value. The provider still establishes the module's context boundary for consumers that use the context directly or for future implementations that connect `useAuth` to the context.

## Authentication Resolution Flow

```mermaid
flowchart TD
    Start["Component calls useAuth()"] --> Registered{{"Real hook registered?"}}
    Registered -->|"No"| Fallback["Return mock user and isLoading false"]
    Registered -->|"Yes"| Invoke["Invoke the registered hook"]
    Invoke --> Throws{{"Hook throws?"}}
    Throws -->|"Yes"| Fallback
    Throws -->|"No"| HasUser{{"Returned value has a user?"}}
    HasUser -->|"Yes"| Real["Return real authentication state"]
    HasUser -->|"No"| Fallback
```

## Integration Sequence

A host application typically registers its authentication hook before library components call `useAuth`. After registration, each component invocation delegates to the host hook and receives the host's complete state when a user is available.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Stub as Auth Stub Module
    participant Component as Library Component
    Host->>Stub: Register host auth hook
    Component->>Stub: Call useAuth()
    Stub->>Host: Invoke registered hook
    Host-->>Stub: Return AuthContextType
    alt User is available
        Stub-->>Component: Return real auth state
    else User is absent or hook fails
        Stub-->>Component: Return mock user state
    end
```

## Dependency Relationships

The module has a deliberately small direct dependency surface:

- **React:** supplies `createContext` and the `ReactNode` type.
- **Host authentication hook:** supplied indirectly through `setRealAuthHook`; the module does not import a host-specific authentication package.
- **OpenFrame Frontend Core consumers:** use the exported hook and types from the shared library artifact.

```mermaid
flowchart TD
    React["React Context and Types"] --> AuthStub["Auth Stub"]
    HostAuth["Host Authentication Implementation"] -->|"registered function"| AuthStub
    AuthStub --> CoreComponents["OpenFrame Frontend Core Components"]
    CoreComponents --> FrontendApp["OpenFrame OSS Frontend Application"]
```

The OpenFrame OSS Frontend repository consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview version recorded for the application. The Auth Stub source itself is owned by the OpenFrame OSS Library repository, so changes to its implementation should be coordinated with the artifact version consumed by the application.

## Usage Pattern

The following example illustrates the intended host integration. The real hook implementation is application-specific; the example only shows the registration boundary.

```typescript
import { setRealAuthHook, useAuth } from '@flamingo-stack/openframe-frontend-core';

setRealAuthHook(() => hostAuth.useAuth());

function AccountLabel() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return 'Loading account';
  }

  return user?.name ?? user?.id ?? 'Unknown account';
}
```

When the library is rendered without a host authentication integration, the component receives the deterministic mock identity instead:

```typescript
import { AuthProvider, useAuth } from '@flamingo-stack/openframe-frontend-core';

function PreviewUser() {
  const { user } = useAuth();
  return user?.name ?? 'No user';
}

function Preview() {
  return (
    <AuthProvider>
      <PreviewUser />
    </AuthProvider>
  );
}
```

The provider example documents the public composition boundary. In the current source, `useAuth` itself resolves through the registered hook or its fallback and does not read the context value.

## State and Failure Semantics

| Situation | `useAuth` result |
| --- | --- |
| No hook registered | Mock user, `isLoading: false` |
| Hook returns a user | The hook's complete `AuthContextType` |
| Hook returns no user | Mock user, `isLoading: false` |
| Hook throws | Mock user, `isLoading: false` |
| Hook returns a custom user object | Complete returned state, including extra user fields |

The error catch is intentionally broad and silent. This prevents an authentication integration failure from crashing library UI, but it can also hide configuration or runtime errors. Hosts should validate their hook independently and add application-level diagnostics if silent fallback would be unsafe.

## Security Considerations

Auth Stub is not an authorization boundary. In particular:

- The mock identity must not be treated as proof of authentication.
- Components that perform privileged actions must use host-side authorization checks and should not rely only on the presence of `user`.
- The module stores the registered hook in memory; it does not persist credentials or tokens.
- Additional user fields are typed as `unknown`; consumers should validate fields before using them.
- Silent fallback can make an integration appear authenticated in development or isolated previews, so production wiring should be tested explicitly.

## Testing and Verification Guidance

Tests or host-level checks should cover:

1. Default behavior without a registered hook returns the documented mock identity.
2. A registered hook returning a real user is used as the source of truth.
3. The complete real authentication object, including `isLoading`, is preserved.
4. A hook that throws falls back without propagating the exception.
5. A hook returning no user follows the current mock fallback behavior.
6. Calling `setRealAuthHook` again replaces the previous integration.
7. Components tolerate optional `name` and use `id` as the required identity field.

## Operational Notes and Limitations

- Registration is global to the module instance, not scoped to a React subtree or provider instance.
- Multiple independently mounted applications sharing one module instance can overwrite one another's registered hook.
- There is no unregister or reset function in the current API.
- The provider always supplies the mock value and does not accept an authentication value as a prop.
- The hook checks for a user before returning real state, so a legitimate loading or signed-out state from the real hook is replaced by the mock state when `user` is absent.
- The module is marked `'use client'`, so it is intended for client-side component execution.

## Source Reference

- [Auth Stub implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/auth-stub.tsx)
