# Types Auth

The Types Auth module defines the shared TypeScript contracts for authentication state, authenticated users, single sign-on providers, and JSON Web Token claims. It is a type-only boundary supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the OpenFrame frontend application.

The module does not perform authentication, persist sessions, decode tokens, or call an identity provider. Instead, it gives authentication providers, route guards, API clients, and user-facing components a consistent vocabulary for representing identity and session state.

## Module At a Glance

| Aspect | Details |
| --- | --- |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Source file | `src/types/auth.ts` |
| Consuming application | OpenFrame OSS Frontend `apps/web` |
| Primary concern | Authentication state and identity contracts |
| Runtime behavior | None; the module contains TypeScript types only |
| Supported SSO providers | Google, Slack, and Microsoft |
| User roles | `user` and `super_admin` |

The source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/auth.ts).

## Architecture Overview

Types Auth sits between authentication implementations and the rest of the frontend. Providers implement the operations described by `AuthContextType`; application surfaces read the resulting `AuthUser` and `AuthStatus`; token-processing code can represent validated claims through `JWTClaims`.

```mermaid
flowchart LR
    IdentityProvider["Identity Provider"] --> AuthAdapter["Authentication Adapter"]
    AuthAdapter --> AuthContext["Auth Context"]
    AuthContext --> AuthUser["AuthUser"]
    AuthContext --> AuthStatus["AuthStatus"]
    AuthContext --> RouteGuard["Route Guard"]
    AuthContext --> UserInterface["Authenticated User Interface"]
    TokenService["Token Service"] --> JWTClaims["JWTClaims"]
    JWTClaims --> AuthAdapter
```

The module is intentionally declarative. The identity provider and adapter are responsible for authentication mechanics, while this module standardizes the values exposed to application code.

## Exported Contracts

The file declares three exported interfaces and three supporting string unions:

- `AuthUser` describes the application-level identity of a signed-in person.
- `AuthContextType` describes the state and actions exposed by an authentication context.
- `JWTClaims` describes the standard and application-specific claims carried by a token.
- `UserRole` restricts application roles to `user` and `super_admin`.
- `AuthStatus` models loading, authenticated, and unauthenticated states.
- `SSOProvider` restricts sign-in requests to Google, Slack, and Microsoft.

## AuthUser

`AuthUser` is the normalized user representation used by the frontend after authentication succeeds.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the user. |
| `email` | `string` | Yes | User email address. |
| `name` | `string` | Yes | Display name. |
| `avatar_url` | `string` | No | Optional avatar URL. |
| `role` | `UserRole` | Yes | Application authorization role. |
| `provider` | `string` | Yes | Provider associated with the authenticated identity. |

`provider` is intentionally broader than `SSOProvider`. This allows the normalized user record to preserve provider values that may originate from integrations or server-side identity metadata, while sign-in initiation remains limited to the supported `SSOProvider` union.

## AuthContextType

`AuthContextType` is the contract for an authentication context exposed to React components or other application consumers.

| Field | Type | Meaning |
| --- | --- | --- |
| `user` | `AuthUser \| null` | The current user, or `null` when no user is available. |
| `status` | `AuthStatus` | Current authentication lifecycle state. |
| `isLoading` | `boolean` | Whether authentication state is still being resolved. |
| `isSuperAdmin` | `boolean` | Convenience flag for super-administrator checks. |
| `signInWithSSO` | `(provider: SSOProvider) => Promise<void>` | Starts sign-in through a supported SSO provider. |
| `signOut` | `() => Promise<void>` | Ends the current authenticated session. |

The context exposes both `status` and `isLoading`. Consumers should treat `status` as the semantic state machine and use `isLoading` for presentation or compatibility with components that need a direct loading flag. The `isSuperAdmin` flag is a derived convenience value and should remain consistent with the authenticated user's `role`.

## Authentication State Model

`AuthStatus` provides three mutually exclusive states:

- `loading`: the application is resolving the current session.
- `authenticated`: a valid authenticated user is available.
- `unauthenticated`: no authenticated user is available.

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> authenticated: Session resolved
    loading --> unauthenticated: No valid session
    authenticated --> unauthenticated: Sign out
    unauthenticated --> loading: Start sign in
    loading --> loading: Refresh session
    authenticated --> loading: Revalidate session
```

A typical consumer should avoid treating `user` being temporarily `null` during `loading` as proof that the session is absent. Route protection and authenticated content should wait for the state to leave `loading` before deciding whether access is allowed.

## JWTClaims

`JWTClaims` models the claims that authentication infrastructure expects to read from a JSON Web Token.

| Claim | Type | Required | Meaning |
| --- | --- | --- | --- |
| `sub` | `string` | Yes | Subject identifier, normally the user identifier. |
| `email` | `string` | Yes | Email associated with the token subject. |
| `user_role` | `UserRole` | No | Optional role claim. |
| `aud` | `string` | Yes | Intended audience. |
| `exp` | `number` | Yes | Expiration time, represented as a numeric timestamp. |
| `iat` | `number` | Yes | Issued-at time, represented as a numeric timestamp. |
| `iss` | `string` | Yes | Issuer identifier. |
| Additional claims | `unknown` | No | Provider- or application-specific claims. |

The index signature permits additional claims but deliberately types them as `unknown`. Code that reads a custom claim must validate or narrow it at the point of use rather than assuming an arbitrary runtime shape.

## Sign-In Flow

The module describes the contract for sign-in but leaves provider-specific behavior to the authentication implementation.

```mermaid
sequenceDiagram
    participant User as User
    participant UI as Sign-In UI
    participant Context as Auth Context
    participant SSO as SSO Provider
    participant Session as Session Store
    User->>UI: Selects an SSO provider
    UI->>Context: signInWithSSO(provider)
    Context->>SSO: Start provider authentication
    SSO-->>Context: Return identity and token
    Context->>Session: Resolve and store session
    Context-->>UI: status authenticated and user
    UI-->>User: Render authenticated experience
```

The `signInWithSSO` method resolves to `void` because the context communicates the resulting identity through state. Consumers should observe the context rather than depending on a user object returned from the sign-in call.

## Sign-Out Flow

Sign-out is similarly represented as an asynchronous action. The implementation should invalidate or remove the session and then publish the unauthenticated state.

```mermaid
flowchart TD
    Start["User Requests Sign Out"] --> Context["Auth Context signOut"]
    Context --> Provider["Invalidate Provider Session"]
    Provider --> Clear["Clear Local Auth State"]
    Clear --> Unauthenticated["Set Status to Unauthenticated"]
    Unauthenticated --> PublicSurface["Render Public or Sign-In Surface"]
```

## Component Interaction

The principal interaction is a one-way flow from authentication infrastructure into application consumers, with actions flowing back through the context.

```mermaid
flowchart TD
    Context["AuthContextType"] --> UserState["user: AuthUser or null"]
    Context --> StatusState["status: AuthStatus"]
    Context --> LoadingState["isLoading"]
    Context --> AdminState["isSuperAdmin"]
    SignIn["signInWithSSO"] --> Context
    SignOut["signOut"] --> Context
    UserState --> Header["Account and Navigation UI"]
    UserState --> Profile["User Profile Surfaces"]
    StatusState --> Guard["Route Protection"]
    LoadingState --> LoadingView["Loading View"]
    AdminState --> AdminFeatures["Administrator Features"]
    JWT["JWTClaims"] --> TokenValidation["Token Validation"]
    TokenValidation --> Context
```

## Usage Guidance

### Consuming Authentication State

Consumers should branch on `status` before rendering protected content:

```typescript
function AuthenticatedArea({ auth }: { auth: AuthContextType }) {
  if (auth.status === 'loading') {
    return <LoadingView />
  }

  if (auth.status === 'unauthenticated') {
    return <SignInView />
  }

  return <UserHome user={auth.user} />
}
```

When the status is `authenticated`, application code should still handle the nullable `user` field defensively because the interface permits `user` to be `null` and runtime state can change during session revalidation.

### Starting SSO Sign-In

Pass only values accepted by `SSOProvider`:

```typescript
await auth.signInWithSSO('google')
await auth.signInWithSSO('slack')
await auth.signInWithSSO('microsoft')
```

Do not bypass the union with unchecked user input. If a provider value comes from a URL, form, or remote configuration, validate it before calling `signInWithSSO`.

### Reading Custom JWT Claims

Custom claims require explicit narrowing:

```typescript
function tenantIdFromClaims(claims: JWTClaims): string | undefined {
  const tenantId = claims.tenant_id
  return typeof tenantId === 'string' ? tenantId : undefined
}
```

Standard claims such as `sub`, `aud`, `exp`, `iat`, and `iss` are typed, but callers remain responsible for validating token authenticity, issuer, audience, and expiration before trusting them.

## Security And Validation Considerations

Types Auth improves compile-time consistency but does not provide runtime security guarantees.

- Validate token signatures and standard claims before using `JWTClaims` for authorization.
- Treat `JWTClaims` custom properties as untrusted until narrowed.
- Do not use `email` alone as a stable identity key; use `sub` or the normalized `AuthUser.id` according to the application's identity rules.
- Derive administrative access from trusted authorization state. The `isSuperAdmin` flag should not be treated as proof of privilege if it can be supplied by an untrusted client.
- Keep provider-specific tokens and secrets out of `AuthUser`; the interface contains identity metadata, not credentials.
- Handle `loading` explicitly to avoid flashing protected content or incorrectly redirecting users during session restoration.

## Maintenance Notes

Changes to this module can affect authentication providers, route guards, navigation, account surfaces, and token-processing code across the frontend. When changing a field or union:

1. Search for all consumers of the affected exported type.
2. Update the authentication adapter and context implementation first.
3. Verify loading, sign-in, session refresh, and sign-out transitions.
4. Review authorization behavior for `role`, `user_role`, and `isSuperAdmin`.
5. Confirm that custom JWT claims remain narrowed at their use sites.

Because the module is published by `@flamingo-stack/openframe-frontend-core`, changes may also affect other applications that consume the library. Keep the contracts backward-compatible where possible and document any provider or claim migration.

## Summary

Types Auth is the shared compile-time boundary for OpenFrame authentication. `AuthUser` represents the normalized identity, `AuthContextType` exposes authentication state and actions, and `JWTClaims` describes the trusted-token shape while preserving safety for custom claims. Authentication implementations provide the runtime behavior; this module ensures that the rest of the application interacts with that behavior consistently.
