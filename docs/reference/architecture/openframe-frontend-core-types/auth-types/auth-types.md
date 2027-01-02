# Auth Types

The Auth Types module defines the shared TypeScript contracts for authentication state, signed-in users, single sign-on providers, and JSON Web Token claims. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame frontend application through its authentication context and related application services.

The module is intentionally limited to data shapes and function signatures. It does not implement login, logout, token validation, persistence, provider SDK integration, or authorization decisions.

## Module Location and Ownership

- **Source file:** `openframe-frontend-core/src/types/auth.ts`
- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Artifact version used by this repository:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Source:** [Auth type definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/auth.ts)

## Responsibilities

Auth Types provides four related contracts:

1. **Authentication lifecycle state** through `AuthStatus`.
2. **Supported SSO choices** through `SSOProvider`.
3. **The signed-in identity** through `AuthUser`.
4. **The authentication context API** through `AuthContextType`.
5. **JWT payload structure** through `JWTClaims`.

These contracts separate authentication state from the code that performs authentication. A UI component can render from `status`, `isLoading`, and `user` without knowing how a provider completes sign-in. Likewise, token-aware code can rely on standard JWT fields while preserving provider- or application-specific claims as unknown values.

## Architecture Overview

```mermaid
flowchart LR
    Provider["SSO Provider"] --> AuthRuntime["Authentication Runtime"]
    AuthRuntime --> AuthContext["AuthContextType"]
    AuthRuntime --> JWT["JWT Claims"]
    AuthContext --> User["AuthUser"]
    AuthContext --> UI["Frontend Consumers"]
    JWT --> User
```

The SSO provider and token runtime are external to this module. Auth Types describes the boundary between those runtime mechanisms and frontend consumers.

## Type Inventory

| Type | Kind | Purpose |
| --- | --- | --- |
| `AuthStatus` | String union | Represents whether authentication is still being resolved, has succeeded, or has failed to establish an authenticated session. |
| `SSOProvider` | String union | Restricts SSO initiation to the supported provider identifiers. |
| `AuthUser` | Interface | Describes the application-level identity exposed after authentication. |
| `AuthContextType` | Interface | Describes the authentication context state and lifecycle operations. |
| `JWTClaims` | Interface | Describes required standard JWT claims while allowing additional claims. |

## Authentication State Model

### AuthStatus

`AuthStatus` has three values:

- `loading`: authentication state is being initialized or refreshed and should not yet be treated as a final signed-out state.
- `authenticated`: a usable authenticated identity is available.
- `unauthenticated`: no authenticated identity is available.

The separate `isLoading` property on `AuthContextType` can represent loading behavior for the context API itself. Consumers should use the fields according to the context implementation rather than infer authentication state from the presence of a user alone.

```typescript
type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
```

### State Transitions

The type definitions do not enforce a state machine, but the intended lifecycle can be represented as follows:

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> authenticated: Session resolved
    loading --> unauthenticated: No session
    unauthenticated --> loading: Sign-in started
    loading --> authenticated: SSO completed
    authenticated --> loading: Session refresh or sign-out started
    authenticated --> unauthenticated: Sign-out completed
    loading --> unauthenticated: Sign-in failed
```

The transitions are descriptive rather than executable. Runtime code remains responsible for deciding when to update the context.

## SSO Provider Contract

### SSOProvider

`SSOProvider` is a closed union of provider identifiers:

```typescript
type SSOProvider = 'google' | 'slack' | 'microsoft';
```

This union gives callers compile-time protection against unsupported provider names. It also gives the implementation a stable dispatch key for selecting the provider-specific sign-in flow.

A provider-specific implementation can use the value as a discriminant:

```typescript
async function startSignIn(provider: SSOProvider): Promise<void> {
  switch (provider) {
    case 'google':
      // Start Google authentication.
      return;
    case 'slack':
      // Start Slack authentication.
      return;
    case 'microsoft':
      // Start Microsoft authentication.
      return;
  }
}
```

The type does not describe provider configuration, redirect URLs, scopes, OAuth state, or error payloads. Those concerns belong to the authentication implementation.

## Authenticated User Contract

### AuthUser

`AuthUser` is the normalized identity exposed to the rest of the frontend:

```typescript
interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  provider: string;
}
```

#### Fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the authenticated user. |
| `email` | `string` | Yes | User email address. |
| `name` | `string` | Yes | Display name used by frontend consumers. |
| `avatar_url` | `string` | No | Optional URL for the user's avatar. |
| `provider` | `string` | Yes | Provider identifier associated with the authenticated identity. |

`provider` is deliberately typed as `string` on the normalized user object, while sign-in accepts the narrower `SSOProvider` union. This allows an identity to preserve provider values from integrations or persisted sessions that may not be constrained to the currently supported sign-in entry points. Consumers should not assume that every `provider` value can be passed back to `signInWithSSO` without checking it.

The optional `avatar_url` field requires presentation code to provide a fallback when no avatar is available. The contract does not guarantee that the URL is reachable or that it belongs to a particular image provider.

## Authentication Context Contract

### AuthContextType

`AuthContextType` defines the state and operations normally exposed through an authentication context:

```typescript
interface AuthContextType {
  user: AuthUser | null;
  status: AuthStatus;
  isLoading: boolean;
  signInWithSSO: (provider: SSOProvider) => Promise<void>;
  signOut: () => Promise<void>;
}
```

#### State Properties

- `user` is either a normalized `AuthUser` or `null`. A null value means no user is currently exposed by the context; consumers should interpret it together with `status` during initialization.
- `status` communicates the high-level authentication lifecycle state.
- `isLoading` provides an explicit boolean for loading indicators and interaction guards.

#### Operations

- `signInWithSSO(provider)` starts authentication for one of the supported SSO providers and resolves when the operation completes according to the implementation.
- `signOut()` starts the sign-out operation and resolves when the implementation considers the operation complete.

Neither operation specifies an error type. Implementations may reject the returned promise, so callers that need user-facing error handling should handle promise rejection at the call site or in the context implementation.

## Context Interaction Flow

```mermaid
sequenceDiagram
    participant View as Frontend View
    participant Context as AuthContextType
    participant Runtime as Authentication Runtime
    participant Provider as SSO Provider
    View->>Context: Read user, status, and isLoading
    alt User starts SSO sign-in
        View->>Context: signInWithSSO(provider)
        Context->>Runtime: Start provider flow
        Runtime->>Provider: Authenticate user
        Provider-->>Runtime: Identity and token
        Runtime-->>Context: Update user and status
        Context-->>View: Resolve sign-in promise
    else User signs out
        View->>Context: signOut()
        Context->>Runtime: Clear authenticated session
        Runtime-->>Context: Update user and status
        Context-->>View: Resolve sign-out promise
    end
```

The sequence illustrates the contract boundary. The context exposes stable operations to views, while the runtime owns provider communication and session handling.

## JWT Claims Contract

### JWTClaims

`JWTClaims` describes the standard claims required by the frontend's token-facing code:

```typescript
interface JWTClaims {
  sub: string;
  email: string;
  aud: string;
  exp: number;
  iat: number;
  iss: string;
  /** Custom claims — narrow at the point of use. */
  [key: string]: unknown;
}
```

#### Required Standard Claims

| Claim | Type | Meaning |
| --- | --- | --- |
| `sub` | `string` | Subject identifier, normally the authenticated principal. |
| `email` | `string` | Email associated with the token subject. |
| `aud` | `string` | Intended audience for the token. |
| `exp` | `number` | Expiration time represented as a numeric timestamp. |
| `iat` | `number` | Issued-at time represented as a numeric timestamp. |
| `iss` | `string` | Issuer identifier. |

The index signature permits additional claims but types them as `unknown`. This is a deliberate safety boundary: code must narrow a custom claim before using it as a string, number, boolean, object, or array.

```typescript
function getOrganizationId(claims: JWTClaims): string | undefined {
  const value = claims.organization_id;
  return typeof value === 'string' ? value : undefined;
}
```

`JWTClaims` describes the shape of decoded data; it does not validate a token's signature, issuer, audience, expiration, or provenance. Those checks must be performed by trusted authentication infrastructure before claims are used for security-sensitive decisions.

## Token And User Data Flow

```mermaid
flowchart TD
    Token["Encoded JWT"] --> Decoder["Trusted Token Decoder"]
    Decoder --> Claims["JWTClaims"]
    Claims --> Identity["Normalized AuthUser"]
    Identity --> Context["AuthContextType.user"]
    Context --> Consumer["Frontend Consumer"]
    Decoder --> Checks["Signature and Claim Checks"]
    Checks --> Decision{{"Session Valid?"}}
    Decision -->|"Yes"| Context
    Decision -->|"No"| SignedOut["Unauthenticated State"]
```

The diagram distinguishes decoding from validation. `JWTClaims` is a TypeScript contract and must not be treated as proof that a token is valid.

## Component Relationships

```mermaid
classDiagram
    class AuthContextType {
        +AuthUser user
        +AuthStatus status
        +boolean isLoading
        +signInWithSSO(provider) Promise~void~
        +signOut() Promise~void~
    }
    class AuthUser {
        +string id
        +string email
        +string name
        +string avatar_url
        +string provider
    }
    class JWTClaims {
        +string sub
        +string email
        +string aud
        +number exp
        +number iat
        +string iss
        +unknown customClaims
    }
    AuthContextType "1" --> "0..1" AuthUser : exposes
    JWTClaims ..> AuthUser : can normalize into
    AuthContextType ..> AuthStatus : uses
    AuthContextType ..> SSOProvider : accepts
```

## Integration Guidance

### Reading Authentication State

Consumers should use the context as a cohesive object rather than checking only `user`:

```typescript
function describeSession(auth: AuthContextType): string {
  if (auth.status === 'loading' || auth.isLoading) {
    return 'Checking session';
  }

  if (auth.status === 'authenticated' && auth.user) {
    return `Signed in as ${auth.user.name}`;
  }

  return 'Signed out';
}
```

The example treats loading as a distinct state and requires both an authenticated status and a user before rendering authenticated identity details.

### Starting SSO

Pass only values accepted by `SSOProvider`:

```typescript
async function signIn(auth: AuthContextType): Promise<void> {
  await auth.signInWithSSO('google');
}
```

The context implementation determines whether the operation opens a redirect, launches a popup, or uses another provider-specific mechanism.

### Signing Out

Sign-out is asynchronous and should be awaited when subsequent navigation or cleanup depends on session removal:

```typescript
async function handleSignOut(auth: AuthContextType): Promise<void> {
  await auth.signOut();
}
```

The type does not promise a particular navigation result or local-storage behavior after sign-out.

## Security And Correctness Considerations

- Do not use `JWTClaims` alone to authorize actions. Verify token authenticity and relevant claims in trusted infrastructure.
- Treat custom claims as `unknown` until their runtime shape has been checked.
- Do not expose tokens through `AuthUser`; the normalized user contract contains identity metadata, not credential material.
- Do not assume `avatar_url` is present, safe to render without URL policy checks, or permanently available.
- Handle rejected `signInWithSSO` and `signOut` promises.
- Keep the distinction between authentication and authorization. These types identify a user and expose session state, but they do not define roles, permissions, organizations, or access policies.
- Treat `provider` on `AuthUser` as descriptive text. The narrower `SSOProvider` type applies to the sign-in operation, not necessarily to every persisted or externally supplied identity.

## Testing Considerations

Tests around an implementation using Auth Types should cover:

- Initial `loading` state before session resolution.
- Transition to `authenticated` with a populated `AuthUser`.
- Transition to `unauthenticated` with `user` set to `null`.
- Each supported `SSOProvider` value.
- Rejected sign-in and sign-out promises.
- Missing `avatar_url` handling.
- Runtime narrowing of custom JWT claims.
- Expired, incorrectly issued, or incorrectly targeted tokens at the validation boundary.

The module itself contains declarations only, so behavioral tests belong to the authentication context, provider adapters, token validation layer, and consuming UI.

## Summary

Auth Types is the shared authentication vocabulary for the OpenFrame frontend. `AuthStatus` and `AuthContextType` describe session lifecycle and operations, `SSOProvider` constrains supported sign-in entry points, `AuthUser` provides a normalized identity, and `JWTClaims` models decoded token data while preserving type safety for custom claims. The module defines boundaries and expectations; authentication behavior and security validation remain responsibilities of the surrounding runtime.
