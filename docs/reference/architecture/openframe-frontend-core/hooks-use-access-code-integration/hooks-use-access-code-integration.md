# Hooks Use Access Code Integration

## Overview

The Hooks Use Access Code Integration module provides the React-facing access-code workflow used by OpenFrame frontend applications. It exposes a single client-side hook, `useAccessCodeIntegration`, that binds access-code endpoint URLs from `EndpointsRuntimeContext` and delegates network work to the pure access-code client utilities in `@flamingo-stack/openframe-frontend-core`.

The module keeps React concerns separate from request logic:

- The hook owns React state for validation and consumption requests.
- The standalone access-code client owns HTTP requests, response parsing, and failure normalization.
- The endpoint runtime context supplies deployment-specific URLs.
- Access-code response types describe validation, consumption, and cohort information.

The hook is implemented in the upstream OpenFrame Frontend Core library consumed by this repository at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Responsibilities

The module has four primary responsibilities:

1. Resolve the configured access-code endpoints from the nearest required runtime provider.
2. Expose separate validation, consumption, and combined operations to React callers.
3. Track whether validation or consumption is currently in flight.
4. Guarantee that loading flags are reset when an operation completes or fails.

It does not define endpoint URLs, persist access codes, render forms, or decide what application action should follow a successful validation. Those responsibilities remain with the runtime provider, the access-code client, and the consuming feature respectively.

## Architecture Overview

```mermaid
flowchart LR
    App["React Application"] --> Hook["useAccessCodeIntegration"]
    Hook --> Runtime["EndpointsRuntimeContext"]
    Runtime --> Endpoints["Access-Code Endpoints"]
    Hook --> Client["Access-Code Client Utilities"]
    Client --> Http["POST Validation or Consumption Request"]
    Client --> Response["Normalized Access-Code Response"]
    Response --> Hook
    Hook --> App
```

### Component Responsibilities

| Component | Responsibility | Source |
|---|---|---|
| `useAccessCodeIntegration` | Binds runtime endpoints and exposes operation state | [OpenFrame Frontend Core hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-access-code-integration.ts) |
| `useRequiredEndpointsRuntime` | Retrieves the required runtime configuration and throws when no provider exists | OpenFrame Frontend Core context module |
| `validateAccessCode` | Sends a validation request and returns a normalized validation response | OpenFrame Frontend Core access-code client |
| `consumeAccessCode` | Sends a consumption request and returns a normalized consumption response | OpenFrame Frontend Core access-code client |
| `validateAndConsumeAccessCode` | Validates first, then consumes only when validation succeeds | OpenFrame Frontend Core access-code client |
| Access-code response types | Describe validity, consumption, messages, and cohort names | OpenFrame Frontend Core access-code types |

## Runtime Integration

`useAccessCodeIntegration` calls `useRequiredEndpointsRuntime` on every render. The required hook reads `EndpointsRuntimeContext` and returns the runtime configuration. If the application has not mounted an `EndpointsRuntimeContext.Provider`, the context hook throws an error explaining that the application must mount an appropriate provider.

The access-code endpoint group is read from `runtime.accessCode`. The integration hook does not construct, transform, or infer URLs. This allows the same hook to operate with hub, embedded, test, and Storybook runtime configurations as long as each supplies the expected endpoint object.

```mermaid
flowchart TD
    Render["Component Renders"] --> ReadContext["Read EndpointsRuntimeContext"]
    ReadContext --> ProviderPresent{"Provider Present?"}
    ProviderPresent -->|"No"| Throw["Throw Configuration Error"]
    ProviderPresent -->|"Yes"| ReadAccessCode["Read runtime.accessCode"]
    ReadAccessCode --> Expose["Expose Hook Operations and State"]
```

### Provider Requirement

A component using the hook must render below an endpoint runtime provider. This requirement applies in all environments:

- Production applications must mount the provider as part of their application runtime tree.
- Embedded applications must provide URLs appropriate for their proxy or host environment.
- Tests and Storybook stories must provide a mocked endpoint runtime.

The hook intentionally fails fast when this contract is not met instead of silently producing unusable requests.

## Public Hook Contract

The hook returns a new object on each render containing three asynchronous operations and three state fields:

| Member | Shape | Description |
|---|---|---|
| `validate` | `(email: string, code: string) => Promise<AccessCodeValidationResponse>` | Validates an access code without consuming it. |
| `consume` | `(email: string, code: string) => Promise<AccessCodeConsumptionResponse>` | Consumes an access code. |
| `validateAndConsume` | `(email: string, code: string) => Promise<AccessCodeValidationResponse & { consumed?: boolean }>` | Validates first and consumes only after a valid response. |
| `isValidating` | `boolean` | `true` while a validation operation is in flight. |
| `isConsuming` | `boolean` | `true` while a consumption operation is in flight. |
| `isProcessing` | `boolean` | `isValidating || isConsuming`; useful for disabling a shared action. |

The operation functions and returned object are not memoized. If a caller places one of the functions or the returned object in a dependency array, the caller should wrap the relevant value with `useCallback` or `useMemo`, or structure the effect so that changing function identity is not significant.

## Operation Semantics

### Validation

`validate(email, code)` sets `isValidating` to `true`, delegates to `validateAccessCode`, and resets the flag in a `finally` block. The underlying client sends a JSON `POST` request to the configured validation URL with the email and code.

Validation returns an object with this shape:

```typescript
interface AccessCodeValidationResponse {
  valid: boolean;
  message?: string;
  cohort_name?: string;
}
```

A valid response can identify the cohort associated with the code. An invalid response can provide a user-facing or diagnostic message.

### Consumption

`consume(email, code)` sets `isConsuming` to `true`, delegates to `consumeAccessCode`, and resets the flag in a `finally` block. The underlying client sends a JSON `POST` request to the configured consumption URL.

Consumption returns an object with this shape:

```typescript
interface AccessCodeConsumptionResponse {
  success: boolean;
  consumed: boolean;
  message?: string;
  cohort_name?: string;
}
```

The `success` and `consumed` fields are distinct. A caller should use the response contract rather than assuming that a completed HTTP request means that the code was consumed.

### Validate And Consume

`validateAndConsume(email, code)` sets both `isValidating` and `isConsuming` to `true` before delegating to `validateAndConsumeAccessCode`. The underlying utility performs the operations sequentially:

1. Send the validation request.
2. Return immediately when validation is not valid.
3. Send the consumption request when validation succeeds.
4. Combine validation and consumption information into the final response.

The combined operation resets both flags in its `finally` block, regardless of whether validation fails, consumption fails, or the client throws unexpectedly.

```mermaid
sequenceDiagram
    participant View as React View
    participant Hook as Access-Code Hook
    participant Client as Access-Code Client
    participant API as Access-Code API
    View->>Hook: validateAndConsume(email, code)
    Hook->>Client: validateAndConsumeAccessCode(...)
    Client->>API: POST validation request
    API-->>Client: validation response
    alt code is invalid
        Client-->>Hook: valid false
        Hook-->>View: validation result
    else code is valid
        Client->>API: POST consumption request
        API-->>Client: consumption response
        Client-->>Hook: validation and consumption result
        Hook-->>View: combined result
    end
```

## Loading-State Model

The hook uses independent state variables for validation and consumption:

- `validate` changes only `isValidating`.
- `consume` changes only `isConsuming`.
- `validateAndConsume` changes both flags for the duration of the combined operation.
- `isProcessing` is derived rather than stored, preventing disagreement between the aggregate flag and its constituent flags.

The `finally` blocks are important. They ensure that rejected promises and normalized client failures do not leave the interface permanently disabled or displaying a stale loading indicator.

A shared submit button can use `isProcessing`:

```tsx
const { validate, isProcessing } = useAccessCodeIntegration();

async function handleSubmit() {
  const result = await validate(email, accessCode);
  if (!result.valid) {
    setError(result.message ?? 'The access code is not valid.');
    return;
  }

  await continueRegistration();
}

return (
  <button type="button" disabled={isProcessing} onClick={handleSubmit}>
    Continue
  </button>
);
```

## Request And Error Behavior

The hook delegates error handling to the pure client utilities. Those utilities:

- Send `Content-Type: application/json`.
- Serialize `{ email, code }` as the request body.
- Parse successful JSON responses into the relevant response type.
- Convert non-success HTTP responses into response objects with failure fields.
- Convert network and parsing failures into normalized failure responses.

Validation failures are represented as `valid: false`. Consumption failures are represented as `success: false` and `consumed: false`. Therefore, most callers can handle expected access-code failures through returned values rather than a surrounding `try`/`catch`.

The runtime-provider error is different: it is a configuration error raised synchronously by `useRequiredEndpointsRuntime` when the hook is mounted outside the provider tree. That error should be fixed in application composition or test setup.

## Data And Endpoint Flow

```mermaid
flowchart TD
    Input["Email and Access Code"] --> HookOperation["Hook Operation"]
    HookOperation --> EndpointSelection["Select Runtime Endpoint"]
    EndpointSelection --> Request["POST JSON Request"]
    Request --> Server["Access-Code Service"]
    Server --> Validity["Validity, Consumption, Message, Cohort"]
    Validity --> ClientNormalization["Client Response Normalization"]
    ClientNormalization --> Caller["Feature-Level Decision"]
    Caller --> Registration["Continue Registration or Show Error"]
```

The module does not define what registration, onboarding, invitation acceptance, or cohort entitlement means. The feature that calls the hook must interpret the result and decide whether to continue its workflow.

## Recommended Usage Pattern

Use validation when the application needs to inspect a code before committing a one-time action. Use consumption only when the application is ready to mark the code as used. Use the combined operation when validation and consumption must be performed as one client workflow.

```tsx
function AccessCodeRegistration() {
  const { validate, consume, isProcessing } = useAccessCodeIntegration();

  const handleRegistration = async (formData: {
    email: string;
    accessCode: string;
  }) => {
    const validation = await validate(formData.email, formData.accessCode);

    if (!validation.valid) {
      showError(validation.message ?? 'Access code validation failed.');
      return;
    }

    const registration = await registerUser(formData);

    if (registration.success) {
      const consumption = await consume(formData.email, formData.accessCode);
      if (!consumption.consumed) {
        showError(consumption.message ?? 'Access code could not be consumed.');
      }
    }
  };

  return <RegistrationForm disabled={isProcessing} onSubmit={handleRegistration} />;
}
```

The two-step pattern is appropriate when registration must succeed before consumption. The combined pattern is appropriate when the application intentionally wants the client library to validate and consume in sequence without an intervening feature-level step.

## Concurrency Considerations

The hook tracks whether operations are active, but it does not serialize calls or reject duplicate calls. Applications should use `isProcessing` to disable actions that must be single-flight, especially submit buttons and invitation acceptance controls.

Because the flags are booleans rather than counters, overlapping calls of the same operation should be avoided by the caller. If multiple independent operations are intentionally allowed, the caller should provide its own coordination strategy and should not treat a single hook flag as a complete request-counting mechanism.

The hook also does not cancel requests when a component unmounts. Callers that need cancellation or lifecycle-specific cleanup should add that behavior around the client layer or at the feature boundary.

## Testing Guidance

Tests should cover both runtime wiring and operation state transitions.

### Provider Setup

Render the hook below an `EndpointsRuntimeContext.Provider` containing mocked access-code endpoint URLs. Also test the missing-provider case to verify that the required runtime contract is enforced.

### Operation Tests

Mock the access-code client or the network boundary and verify that:

- `validate` calls the validation path with the supplied email and code.
- `consume` calls the consumption path with the supplied email and code.
- `validateAndConsume` does not consume an invalid code.
- `validateAndConsume` consumes a valid code after validation.
- `isValidating` is true during validation and false afterward.
- `isConsuming` is true during consumption and false afterward.
- `isProcessing` is true whenever either operation is active.
- Failure paths reset all relevant flags.

### Response Assertions

Assert on response fields rather than HTTP implementation details at the feature level. In particular:

- Validation uses `valid`.
- Consumption uses both `success` and `consumed` as appropriate.
- Combined workflows may inspect `valid`, `consumed`, `message`, and `cohort_name`.

## Dependency Boundaries

The module belongs to the client bundle because it imports React and uses a context hook. The pure access-code helpers remain available from the library's utility surface and accept an endpoint object explicitly. This separation prevents client-only context machinery from being pulled into server-safe utility bundles.

```mermaid
flowchart LR
    ServerSafe["Server-Safe Utility Consumers"] --> PureClient["Pure Access-Code Client"]
    ReactApp["React Client Components"] --> IntegrationHook["Integration Hook"]
    IntegrationHook --> RuntimeContext["Runtime Endpoint Context"]
    IntegrationHook --> PureClient
```

This boundary is useful for testing, server-safe imports, and applications that already manage endpoint configuration outside React.

## Maintenance Notes

When changing this module:

- Preserve the required-provider failure behavior unless the runtime contract changes deliberately.
- Keep loading flags in `finally` blocks so all completion paths reset state.
- Keep `isProcessing` derived from the two specific flags.
- Update the response documentation if access-code response types change.
- Avoid assuming that a successful HTTP response means a code was consumed.
- Document any change to function identity behavior if memoization is introduced.
- Keep endpoint resolution in the runtime context rather than reconstructing URLs in the hook.

## Source References

- [Hook implementation in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-access-code-integration.ts)
- [OpenFrame Frontend Core package consumed by this repository](https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977)
