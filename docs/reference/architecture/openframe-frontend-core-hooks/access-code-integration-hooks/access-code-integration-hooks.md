# Access Code Integration Hooks

## Overview

The Access Code Integration Hooks module exposes the React hook `useAccessCodeIntegration` from the OpenFrame frontend core library. It adapts the standalone access-code client functions to a client-side React application by resolving endpoint configuration from `EndpointsRuntimeContext` and tracking request state for validation and consumption operations.

The hook is implemented in the upstream OpenFrame OSS Library rather than directly in this repository. OpenFrame OSS Frontend consumes that library as `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded in the repository ecosystem metadata.

Source implementation: [use-access-code-integration.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-access-code-integration.ts)

## Purpose and Scope

Access codes are commonly used to gate a registration or onboarding flow. This module provides the React-facing integration layer for three operations:

- **Validate** an email and access code without consuming the code.
- **Consume** an email and access code after the protected workflow succeeds.
- **Validate and consume** in one operation when the application does not need a separate registration step.

The hook deliberately does not own the access-code protocol. The standalone helpers in `utils/access-code-client` perform the underlying client work, while the hook supplies runtime endpoints and exposes loading indicators suitable for UI controls.

## Architecture

The module sits at the boundary between React components, runtime endpoint configuration, and the pure access-code client utilities.

```mermaid
flowchart TD
    Component["React Component"] --> Hook["useAccessCodeIntegration"]
    Hook --> Runtime["EndpointsRuntimeContext"]
    Runtime --> Endpoints["Access Code Endpoints"]
    Hook --> Validate["validateAccessCode"]
    Hook --> Consume["consumeAccessCode"]
    Hook --> Combined["validateAndConsumeAccessCode"]
    Validate --> Service["Configured Access Code Service"]
    Consume --> Service
    Combined --> Service
```

### Why the Hook Lives in the Client Bundle

The implementation is marked `'use client'` because it uses React state and the runtime endpoint context. Keeping it in the hooks layer prevents the context creation used by `EndpointsRuntimeContext` from being pulled into the server-safe utilities bundle. Applications that do not need React can use the standalone helpers directly and pass an endpoint object explicitly.

## Core Component

### `useAccessCodeIntegration`

`useAccessCodeIntegration()` takes no arguments. It calls `useRequiredEndpointsRuntime()` to obtain the mounted runtime configuration and selects its `accessCode` endpoint group.

The hook returns the following object:

| Member | Shape | Behavior |
| --- | --- | --- |
| `validate` | `(email: string, code: string) => Promise<AccessCodeValidationResponse>` | Sets validation state, delegates to `validateAccessCode`, and clears validation state when the promise settles. |
| `consume` | `(email: string, code: string) => Promise<AccessCodeConsumptionResponse>` | Sets consumption state, delegates to `consumeAccessCode`, and clears consumption state when the promise settles. |
| `validateAndConsume` | `(email: string, code: string) => Promise<AccessCodeConsumptionResponse>` | Sets both operation states, delegates to `validateAndConsumeAccessCode`, and clears both states when the promise settles. |
| `isValidating` | `boolean` | True while the hook's `validate` operation is awaiting its helper. |
| `isConsuming` | `boolean` | True while the hook's `consume` or `validateAndConsume` operation is awaiting its helper. |
| `isProcessing` | `boolean` | Convenience flag equal to `isValidating || isConsuming`. |

The response types and endpoint contract are defined by the upstream library. See the [access-code client source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/access-code-client.ts) and [access-code cohort types](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/access-code-cohorts.ts).

## Operation Flows

### Separate Validation and Consumption

This is the intended pattern when an access code should be consumed only after a subsequent registration or onboarding action succeeds.

```mermaid
sequenceDiagram
    participant UI as React Component
    participant Hook as Access Code Hook
    participant Client as Access Code Client
    participant Service as Access Code Service
    UI->>Hook: validate(email, code)
    Hook->>Hook: set isValidating to true
    Hook->>Client: validateAccessCode(email, code, endpoints)
    Client->>Service: Validate access code
    Service-->>Client: Validation response
    Client-->>Hook: Return validation result
    Hook->>Hook: set isValidating to false
    Hook-->>UI: Resolve validation result
    UI->>UI: Run registration or onboarding
    UI->>Hook: consume(email, code)
    Hook->>Hook: set isConsuming to true
    Hook->>Client: consumeAccessCode(email, code, endpoints)
    Client->>Service: Consume access code
    Service-->>Client: Consumption response
    Client-->>Hook: Return consumption result
    Hook->>Hook: set isConsuming to false
    Hook-->>UI: Resolve consumption result
```

The UI decides whether to proceed after validation. The hook does not automatically consume a code after a successful validation call.

### Combined Validation and Consumption

`validateAndConsume` is useful when the upstream client exposes an atomic or one-step workflow for the configured service. During this call, both `isValidating` and `isConsuming` are set to true, so `isProcessing` remains true for the complete operation.

```mermaid
flowchart TD
    Start["Call validateAndConsume"] --> SetFlags["Set validating and consuming flags"]
    SetFlags --> Delegate["Delegate to validateAndConsumeAccessCode"]
    Delegate --> Result{{"Operation settles"}}
    Result --> ClearFlags["Clear both flags in finally"]
    ClearFlags --> Return["Return helper result or propagate error"]
```

## State and Error Semantics

### Loading State

Each wrapper sets its corresponding state before awaiting the standalone helper and resets that state in a `finally` block. Consequently, state is cleared on both successful resolution and rejection. Consumers can use `isProcessing` to disable a submit button or show a single in-flight indicator for all supported operations.

The state is boolean-based rather than a request counter. If a caller starts overlapping calls of the same operation, the first call to settle can clear the flag while another call is still pending. Callers that require strict multi-request accounting should serialize access-code actions or maintain an additional request-counting layer.

### Missing Runtime Provider

`useRequiredEndpointsRuntime()` requires an `EndpointsRuntimeContext` provider. If the provider is not mounted, the hook throws while resolving the runtime configuration. Applications must mount the provider before rendering a component that calls `useAccessCodeIntegration`.

### Helper Failures

The hook does not catch, transform, or suppress errors from the standalone client helpers. A rejected helper promise is propagated to the caller after the relevant loading state has been reset. The consuming component should handle expected validation failures and unexpected transport or service errors according to its form and notification conventions.

## Usage Pattern

The following example shows the documented separation between validation, registration, and consumption. The registration function is application-specific and is included only to show where the hook fits into a UI flow.

```typescript
import { useAccessCodeIntegration } from '@flamingo-stack/openframe-frontend-core/hooks';

function RegistrationForm() {
  const { validate, consume, isProcessing } = useAccessCodeIntegration();

  const handleRegistration = async (email: string, accessCode: string) => {
    const validation = await validate(email, accessCode);

    if (!validation.valid) {
      return;
    }

    const registrationResult = await registerUser(email);

    if (registrationResult.success) {
      await consume(email, accessCode);
    }
  };

  return {
    handleRegistration,
    isProcessing,
  };
}
```

The import path shown above represents the library's public hook surface. Confirm the consuming application's configured package exports if its bundler uses a narrower subpath export.

## Integration Responsibilities

### Provider and Endpoint Configuration

The application integrating this module is responsible for supplying `EndpointsRuntimeContext` with the access-code endpoint configuration. The hook does not accept endpoint URLs as arguments and does not provide defaults.

### Form and Workflow Coordination

The caller is responsible for:

1. Collecting the email and access code values.
2. Calling `validate` or `validateAndConsume` at the appropriate point.
3. Interpreting the returned validation or consumption response.
4. Presenting validation feedback to the user.
5. Calling `consume` after a separate protected workflow succeeds.
6. Handling rejected promises from the client helpers.

### Stable References

The hook recreates the returned functions and object on each render. Consumers should not assume stable identities for `validate`, `consume`, `validateAndConsume`, or the returned object. If a downstream effect or memoized child requires stable references, wrap the relevant values with `useCallback` or `useMemo` at the call site, while ensuring its dependency list remains correct.

## Dependency Relationships

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["openframe-frontend-core"]
    Package --> Hook["useAccessCodeIntegration"]
    Hook --> Context["useRequiredEndpointsRuntime"]
    Hook --> Helpers["Access Code Client Helpers"]
    Helpers --> Contract["Access Code Endpoint Contract"]
    Hook --> React["React State"]
```

The module has a focused dependency surface:

- **React** supplies `useState` and the client-side execution model.
- **`EndpointsRuntimeContext`** supplies runtime access-code endpoints and enforces provider presence.
- **Access-code client helpers** perform validation and consumption through the configured endpoints.
- **Access-code response and endpoint types** describe the contract shared by the hook and its helpers.

## Maintenance Guidance

When changing this module:

- Preserve the `finally` cleanup behavior so loading indicators cannot remain stuck after a rejected request.
- Keep endpoint resolution in the runtime context rather than adding URL plumbing to every component.
- Keep pure request behavior in the standalone access-code client utilities so it remains usable outside React.
- Update the response and endpoint contracts together when the access-code service changes.
- Reassess the boolean loading flags if the UI begins supporting concurrent access-code requests.
- Maintain the client-only boundary because the hook depends on React state and context.

## Summary

Access Code Integration Hooks is a thin, client-side React adapter around the OpenFrame access-code client. It binds runtime endpoint configuration, exposes validation and consumption operations, and provides operation-aware loading flags. It intentionally leaves workflow policy, response presentation, error handling, and provider setup to the consuming application while keeping request mechanics in reusable standalone helpers.
