# Route Guard

The Route Guard module provides a client-side boundary for pages that must be available only in the current OpenFrame application mode. It reads the active pathname, delegates the allow-or-deny decision to the application-mode policy, and either renders its children or displays a restricted-access state.

The implementation is a Next.js client component in [`apps/web/src/components/route-guard.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/route-guard.tsx). Its primary responsibility is presentation and enforcement at the component boundary; route policy remains in `isRouteAllowedInCurrentMode` from the application-mode library.

## Purpose and Scope

Route Guard is intended for static-export and multi-mode deployments where the same frontend can run as different application variants. It prevents a page from rendering when its pathname is not valid for the active mode, while preserving access to framework resources and explicitly shared routes handled by the policy function.

The module does not authenticate users, load tenant data, or perform a server-side redirect. It makes a synchronous render decision from the current pathname and returns a simple access-restricted view when the policy rejects that pathname.

## Public API

The module exposes one component and one props contract:

```typescript
interface RouteGuardProps {
  children: React.ReactNode;
}

export function RouteGuard({ children }: RouteGuardProps): React.ReactNode;
```

| Element | Type | Responsibility |
| --- | --- | --- |
| `RouteGuardProps.children` | `React.ReactNode` | Content to render when the current route is allowed. |
| `RouteGuard` | Client component | Reads the pathname, evaluates the route policy, and renders content or the restricted state. |

There are no configuration props for mode, fallback content, or redirect destination. Those concerns are intentionally centralized in the application-mode policy and the fixed fallback presentation.

## Architecture Overview

Route Guard sits between Next.js navigation state and the page tree. `usePathname` supplies the current pathname, while `isRouteAllowedInCurrentMode` evaluates it against runtime mode and shell state.

```mermaid
flowchart TD
    RuntimeEnv["Runtime application mode"] --> Policy["isRouteAllowedInCurrentMode"]
    ShellState["Native shell state"] --> Policy
    NextRouter["Next.js pathname"] --> RouteGuard["Route Guard"]
    Policy --> RouteGuard
    RouteGuard --> Decision{{"Route allowed?"}}
    Decision -->|"Yes"| Children["Protected page content"]
    Decision -->|"No"| Restricted["Access restricted view"]
```

The component itself is deliberately small. The application-mode policy owns route exceptions and mode-specific rules, which keeps route knowledge out of the visual wrapper.

## Request And Render Flow

The following sequence describes what happens during a render and after pathname changes:

```mermaid
sequenceDiagram
    participant Router as Next.js Router
    participant Guard as Route Guard
    participant Policy as Application Mode Policy
    participant Page as Child Page
    Router->>Guard: Provide current pathname
    Guard->>Policy: Check pathname against current mode
    Policy-->>Guard: Return allowed or denied
    alt Route is allowed
        Guard->>Page: Render children
    else Route is denied
        Guard-->>Router: Render restricted-access state
    end
```

Because `usePathname` is reactive, navigation to another pathname causes the guard to evaluate the policy again. The child tree is therefore rendered only while the current pathname remains allowed.

## Route Policy

The policy function supplied by the application-mode library currently applies the following ordered checks. Ordering matters because some routes are exceptions to otherwise restrictive modes.

| Policy stage | Behavior |
| --- | --- |
| Framework and static resources | Allows paths beginning with `/_next`, `/static`, `/favicon`, `/assets`, or `/icons`. |
| Account deletion | Allows the configured account-deletion route in every mode, including signed-out access. |
| Mobile shell download page | Denies the configured application-download route when running in the mobile shell. |
| Shared SaaS mode | Allows only `/auth` routes and the root path `/`. |
| Architecture settings | Denies `/settings/architecture` outside OSS tenant mode. |
| Tenant SaaS mode | Blocks `/auth` routes in the ordinary app shell, but permits them in the native app shell so they can act as the sign-in entry point. |
| Default | Allows the pathname when no more-specific rule rejects it. |

The route constants are owned by the application-mode library rather than duplicated in Route Guard. This lets the policy cover both direct deep links and restored browser history while keeping the component independent of route naming details.

## Application Modes

The policy uses the runtime application mode and shell context to distinguish deployment variants:

```mermaid
flowchart LR
    Pathname["Current pathname"] --> Exceptions["Shared and resource exceptions"]
    Exceptions --> SharedMode{{"SaaS shared mode?"}}
    SharedMode -->|"Yes"| SharedRoutes["Allow root or auth routes"]
    SharedMode -->|"No"| Architecture["Check architecture settings"]
    Architecture --> TenantMode{{"SaaS tenant mode?"}}
    TenantMode -->|"Yes"| NativeShell{{"Native app shell?"}}
    NativeShell -->|"Yes"| TenantAuth["Allow native auth entry"]
    NativeShell -->|"No"| TenantRoutes["Allow non-auth routes"]
    TenantMode -->|"No"| Default["Allow by default"]
```

The mobile-shell download restriction is evaluated before the general mode rules. The architecture-settings restriction is evaluated before the tenant-mode branch. These placements ensure that the most specific restrictions win.

## Allowed And Denied Rendering

When the pathname is allowed, Route Guard returns the child content without adding a layout wrapper:

```tsx
return <>{children}</>;
```

When the pathname is denied, it renders a full-viewport message with the following user-facing copy:

- Heading: `Access restricted`
- Body: `You don't have access to this page.`

The fallback uses the application design tokens `bg-ods-bg`, `text-ods-text-primary`, and `text-ods-text-secondary`. It is centered vertically and horizontally and does not expose policy details to the user.

```mermaid
stateDiagram-v2
    [*] --> Evaluating
    Evaluating --> RenderingChildren: Path allowed
    Evaluating --> RestrictedState: Path denied
    RenderingChildren --> Evaluating: Pathname changes
    RestrictedState --> Evaluating: Pathname changes
```

## Integration Boundary

Route Guard depends on two runtime-facing Next.js capabilities:

1. `usePathname` from `next/navigation`, which provides the current client-side pathname.
2. `isRouteAllowedInCurrentMode` from the application-mode library, which evaluates the pathname using runtime mode and shell information.

The module has no direct dependency on API clients, authentication stores, GraphQL queries, or tenant records. Authentication-related behavior is represented only through the route policy's handling of `/auth` paths and native shell entry points.

## Security And Behavior Considerations

Route Guard is a client-side rendering guard, not an authorization boundary. Sensitive APIs and server-side resources must enforce authorization independently. A denied route here prevents the page UI from rendering, but it must not be treated as a substitute for backend access control.

The policy deliberately allows static resources and framework internals so that a restricted page can still render its fallback state. The account-deletion exception is also intentional: it must remain reachable without an account, including after an administrator removes a user or a user loses access credentials.

When adding a route-sensitive rule, update the application-mode policy rather than adding pathname logic to the component. Preserve the order of broad mode checks and narrow exceptions, and consider both direct navigation and restored-history deep links.

## Testing Guidance

Tests for Route Guard should verify the observable render result for representative pathname and mode combinations:

- An allowed route renders the supplied child content.
- A denied route renders `Access restricted` and does not render the child content.
- Framework and static-resource paths remain allowed.
- The shared SaaS mode permits the root and authentication paths but rejects unrelated application paths.
- Architecture settings are rejected outside OSS tenant mode.
- Tenant SaaS authentication paths are allowed only for the native app shell.
- The mobile shell rejects the application-download route.
- Navigation to a changed pathname causes the decision to be reevaluated.

Keep policy-specific cases close to the application-mode policy tests when possible; keep Route Guard tests focused on pathname consumption and allowed-versus-denied rendering.

## Maintenance Notes

- Keep the component as a presentation boundary and avoid duplicating route constants.
- Treat the application-mode policy as the source of truth for mode-specific access.
- Preserve the client directive because pathname access uses a client-side Next.js hook.
- Use the existing design tokens and restricted-access copy unless the product-wide error-state design changes.
- Recheck native and mobile shell behavior whenever a new authentication or download route is introduced.

## Source Reference

- [Route Guard implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/route-guard.tsx)
