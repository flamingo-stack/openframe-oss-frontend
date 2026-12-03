# Utils Access Code Client

The Utils Access Code Client module provides framework-independent functions for validating and consuming registration access codes. It is distributed by the `@flamingo-stack/openframe-frontend-core` package and is used by this repository's web application through the OpenFrame frontend core artifact.

The module keeps endpoint URLs injectable, returns typed result objects instead of throwing request failures to callers, and remains free of React imports so it can be included in server-safe bundles.

## Module Source

The implementation is maintained in the OpenFrame OSS Library:

- [access-code-client.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/access-code-client.ts)

## Responsibilities

The Utils Access Code Client module has four public responsibilities:

1. Define the endpoint contract required by the client functions.
2. Submit an email and access code to the validation endpoint.
3. Submit an email and access code to the consumption endpoint after registration succeeds.
4. Orchestrate validation followed by consumption as one convenience operation.

It does not resolve URLs, render interface state, manage React context, or perform registration itself. Those concerns belong to the application integration layer and the separate `useAccessCodeIntegration` hook.

## Architecture Overview

The module is a small boundary between registration flows and access-code APIs. Callers provide endpoint URLs and user credentials, while the client handles request construction, response decoding, and normalized failure results.

```mermaid
flowchart LR
    Caller["Registration Flow"] --> Client["Utils Access Code Client"]
    Client --> Validate["Validation Endpoint"]
    Client --> Consume["Consumption Endpoint"]
    Client --> Types["Access Code Response Types"]
    Runtime["Endpoints Runtime"] --> Adapter["React Integration Hook"]
    Adapter --> Client
    Adapter --> Caller
```

The standalone utility layer is deliberately independent from the runtime endpoint provider. A React caller can use the integration hook, while a server-side, test, or non-React caller can invoke the utility functions directly with an `AccessCodeEndpoints` object.

## Public API

### AccessCodeEndpoints

`AccessCodeEndpoints` is the endpoint configuration contract:

```typescript
interface AccessCodeEndpoints {
  validateUrl: string;
  consumeUrl: string;
}
```

- `validateUrl` is the URL receiving validation requests.
- `consumeUrl` is the URL receiving consumption requests.

The utilities do not supply defaults and do not hardcode paths. This allows each application or embedded deployment to provide its own proxied or environment-specific URLs.

### validateAccessCode

```typescript
validateAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeValidationResponse>
```

The function sends a `POST` request to `endpoints.validateUrl` with a JSON body containing `email` and `code`.

A successful response is decoded as `AccessCodeValidationResponse`:

```typescript
interface AccessCodeValidationResponse {
  valid: boolean;
  message?: string;
  cohort_name?: string;
}
```

When `valid` is true, `cohort_name` can identify the cohort associated with the code. When validation fails, `message` can provide user-facing or diagnostic context.

If the request returns a non-success HTTP status, the function attempts to read the JSON error payload and uses the API error message when one is available. Network failures, malformed responses, and other caught failures are converted into a result with `valid: false`.

### consumeAccessCode

```typescript
consumeAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeConsumptionResponse>
```

The function sends a `POST` request to `endpoints.consumeUrl` with the same JSON fields as validation.

A successful response is decoded as `AccessCodeConsumptionResponse`:

```typescript
interface AccessCodeConsumptionResponse {
  success: boolean;
  consumed: boolean;
  message?: string;
  cohort_name?: string;
}
```

Consumption is a state-changing operation. It marks the access code as used and can prevent later use. Call it only after the associated registration has successfully completed, unless the application intentionally uses the combined operation for an atomic registration gate.

For caught failures, the function returns a normalized result with `success: false`, `consumed: false`, and an explanatory `message` when available.

### validateAndConsumeAccessCode

```typescript
validateAndConsumeAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeValidationResponse & { consumed?: boolean }>
```

This convenience function performs the following sequence:

1. Validate the email and code.
2. Return the validation result immediately if the code is invalid.
3. Consume the code if validation succeeds.
4. Merge validation data with the consumption outcome.

When consumption succeeds, the returned message is normalized to `Access granted for <cohort name>`. When consumption fails, the consumption message is preferred, with the original validation message used as a fallback.

Because validation and consumption are separate HTTP requests, this function is sequential rather than transactional. A valid code can still fail to consume, and callers must handle `valid: true` together with `consumed: false`.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Caller as Registration Flow
    participant Client as Access Code Client
    participant API as Access Code API

    Caller->>Client: validateAndConsume(email, code, endpoints)
    Client->>API: POST validateUrl with email and code
    API-->>Client: validation response
    alt code is invalid
        Client-->>Caller: valid false and message
    else code is valid
        Client->>API: POST consumeUrl with email and code
        API-->>Client: consumption response
        Client-->>Caller: validation data and consumed result
    end
```

The individual functions use the same request shape:

```json
{
  "email": "user@example.com",
  "code": "ABC123XY"
}
```

Every request sets `Content-Type: application/json`. No authorization header is added by this utility; authentication, proxying, cookies, and other transport concerns are expected to be established by the hosting application or endpoint configuration.

## Error Handling Model

The client follows a result-oriented error model:

- HTTP failures are detected with `response.ok`.
- The response body is parsed defensively with a JSON fallback.
- API-provided error text is preferred when present.
- Exceptions are caught inside each public operation.
- Callers receive a typed failure result rather than a rejected promise for ordinary request failures.

Validation failures are represented by `valid: false`. Consumption failures are represented by `success: false` and `consumed: false`. The combined operation can therefore return a partially successful state: validation may be true while consumption is false.

This design keeps form and registration components simple, but callers should still distinguish between an invalid code, an unavailable endpoint, and a failed consumption attempt by inspecting the returned flags and message.

## React Integration Boundary

The standalone functions are wrapped by `useAccessCodeIntegration` for React applications. The hook obtains `runtime.accessCode` from the required endpoints runtime and exposes:

```typescript
{
  validate,
  consume,
  validateAndConsume,
  isValidating,
  isConsuming,
  isProcessing,
}
```

The hook adds lifecycle state but does not replace the utility behavior:

- `validate` toggles `isValidating` while validation is pending.
- `consume` toggles `isConsuming` while consumption is pending.
- `validateAndConsume` toggles both flags for the complete flow.
- `isProcessing` is true whenever either operation is active.

The hook requires an endpoints runtime provider. Calling it outside that provider throws a configuration error. Direct utility calls do not have this React provider requirement.

```mermaid
flowchart TD
    Form["Registration Form"] --> Hook["useAccessCodeIntegration"]
    Hook --> Provider["Endpoints Runtime Provider"]
    Hook --> Functions["Standalone Client Functions"]
    Functions --> API["Configured Access Code API"]
    Functions --> Result["Typed Result"]
    Result --> Hook
    Hook --> Form
```

## Server-Safe Design

The implementation intentionally contains no React imports. This is important because the utility is included in the server-safe `utils/index` bundle. React context initialization belongs to the integration layer and must not be pulled into the server bundle through a module-top-level dependency.

Use the standalone functions when code must run in a server-safe or non-React environment. Use the hook only inside a React tree that has been configured with the required endpoints runtime.

## Recommended Usage Patterns

### Validate Before Registration

Use `validateAccessCode` when registration should remain a separate step from code consumption. This allows the interface to confirm eligibility before creating an account.

```typescript
const validation = await validateAccessCode(email, code, endpoints);

if (!validation.valid) {
  showError(validation.message ?? 'The access code is not valid.');
  return;
}

continueRegistration(validation.cohort_name);
```

After registration succeeds, call `consumeAccessCode` with the same email and code.

### Complete The Flow In One Step

Use `validateAndConsumeAccessCode` when the registration gate should validate and consume immediately:

```typescript
const result = await validateAndConsumeAccessCode(email, code, endpoints);

if (result.valid && result.consumed) {
  completeRegistration(result.cohort_name);
  return;
}

showError(result.message ?? 'The access code could not be applied.');
```

Always check both flags. A valid result alone does not confirm that the code was consumed.

### React Form Integration

Use `useAccessCodeIntegration` when the form needs loading state for disabling controls or showing progress. The hook is responsible for resolving endpoint configuration and maintaining operation state; the underlying response flags remain the source of truth for success.

## Operational Considerations

### Endpoint Configuration

Provide both endpoint URLs explicitly for direct calls. Do not duplicate endpoint paths in individual components. Centralizing them in runtime configuration supports hosted applications, embedded applications, tests, and local environments without changing the client implementation.

### Code Consumption Timing

Consumption changes server-side state. Do not call `consumeAccessCode` merely to preview a code, validate a form field repeatedly, or render an eligibility indicator. Use `validateAccessCode` for non-destructive checks.

### Retry Behavior

The utilities do not retry requests. Retrying a validation request is generally safe from the client perspective, but retrying consumption requires application-level care because the operation changes code state and the server may have processed a request before the client observed a failure.

### Sensitive Inputs

Access codes should be treated as sensitive registration credentials. Avoid logging the raw code, avoid placing it in diagnostic messages, and use secure transport and server-side controls appropriate to the deployment.

## Dependency Relationships

The module depends on two pieces of the OpenFrame frontend core type and utility surface:

- Access-code response interfaces define the validation and consumption result shapes.
- The shared API error helper extracts a useful error message from failed API payloads and supplies a fallback when the payload is not descriptive.

The module is consumed by application code through the frontend core package version pinned by this repository. The endpoint runtime and React hook are integration concerns; the core client functions remain independently callable.

## Testing Guidance

Tests for this module should mock `fetch` and verify the observable contract:

1. Validation uses `POST`, JSON content type, the configured validation URL, and the expected request body.
2. Consumption uses the configured consumption URL and the same request body shape.
3. Non-success responses use API error text when available.
4. Network and parsing failures return normalized failure objects.
5. Invalid validation prevents the combined operation from attempting consumption.
6. Valid validation followed by successful consumption returns `consumed: true`.
7. Valid validation followed by failed consumption preserves the validation fields and reports the consumption failure.
8. The standalone utility can be imported without a React runtime.

## Summary

The Utils Access Code Client module is a deliberately small, injectable HTTP client for access-code registration flows. Its pure functions separate transport and result normalization from UI concerns, while `useAccessCodeIntegration` supplies the React-specific endpoint binding and processing state. The central implementation rule is to validate non-destructively and consume only at the intended registration milestone, while checking both validation and consumption outcomes in combined flows.
