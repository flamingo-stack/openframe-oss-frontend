# Access Code Client

The Access Code Client module provides framework-independent utilities for validating and consuming registration access codes. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by the OpenFrame frontend's web application.

The module deliberately keeps endpoint configuration outside the utility functions. Callers provide the validation and consumption URLs through `AccessCodeEndpoints`, which allows the same client logic to work across runtime environments without hardcoded routes.

## Purpose and Responsibilities

The Access Code Client supports three related operations:

- **Validation**: submit an email address and access code to determine whether registration may continue.
- **Consumption**: mark a previously accepted access code as used after registration succeeds.
- **Combined processing**: validate a code and consume it immediately when validation succeeds.

The utilities are pure, standalone asynchronous functions. They do not import React, manage component state, or resolve runtime context. This keeps them suitable for the server-safe utilities bundle and prevents React context initialization from being pulled into server-side rendering code.

## Module Architecture

```mermaid
flowchart TD
    Caller["Registration caller"] --> Client["Access Code Client"]
    Client --> Endpoints["AccessCodeEndpoints"]
    Endpoints --> ValidateUrl["Validation URL"]
    Endpoints --> ConsumeUrl["Consumption URL"]
    ValidateUrl --> ValidationApi["Access code validation API"]
    ConsumeUrl --> ConsumptionApi["Access code consumption API"]
    Client --> Responses["Normalized response objects"]
```

`AccessCodeEndpoints` is the boundary between application configuration and request behavior. The client never derives or hardcodes endpoint paths; each operation reads the appropriate URL from the supplied object.

## Runtime Integration

The frontend-core library also exposes a React-side integration hook, `useAccessCodeIntegration`, in a separate hooks module. That wrapper obtains the access-code URLs from the runtime endpoint context, delegates to the standalone functions, and exposes processing flags for UI state.

The relationship is:

```mermaid
flowchart LR
    Runtime["Endpoints runtime context"] --> Hook["React integration hook"]
    Hook --> Client["Access Code Client utilities"]
    Client --> Network["HTTP POST requests"]
    Network --> Api["Access code API"]
    Api --> Client
    Client --> Hook
```

Keeping the hook separate preserves the utility module's server-safe property. Applications that do not use React can call the utility functions directly and provide their own endpoint configuration.

## Endpoint Configuration

`AccessCodeEndpoints` defines the two URLs required by the client:

| Property | Used by | Purpose |
| --- | --- | --- |
| `validateUrl` | `validateAccessCode` | Receives validation requests. |
| `consumeUrl` | `consumeAccessCode` | Receives consumption requests. |

The endpoint interface does not specify route names, hostnames, authentication headers, or deployment-specific prefixes. Those concerns remain with the application runtime and the API gateway configuration.

## Request Contract

Both operations send an HTTP `POST` request with a JSON body containing the same two fields:

```json
{
  "email": "user@example.com",
  "code": "ABC123XY"
}
```

The request includes the `Content-Type: application/json` header. The utility does not add authorization headers or credentials explicitly; if an application requires them, the surrounding fetch environment or endpoint integration must provide the appropriate behavior.

## Public API

### `validateAccessCode`

```typescript
validateAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeValidationResponse>
```

`validateAccessCode` sends the email and code to `endpoints.validateUrl`.

On a successful HTTP response, it parses and returns the server JSON as an `AccessCodeValidationResponse`:

| Field | Type | Meaning |
| --- | --- | --- |
| `valid` | `boolean` | Whether the code is accepted for the supplied email address. |
| `message` | `string` | Optional user-facing or diagnostic message. |
| `cohort_name` | `string` | Optional name of the access-code cohort. |

If the response is not successful, the function attempts to parse the JSON error payload and uses its string `error` field when available. Otherwise, it falls back to `Validation request failed` or a lower-level failure message. Instead of rejecting, it returns a response with `valid: false` and an explanatory `message`.

### `consumeAccessCode`

```typescript
consumeAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeConsumptionResponse>
```

`consumeAccessCode` sends the email and code to `endpoints.consumeUrl`. Consumption is the state-changing operation: it marks the access code as used according to the server's rules.

Call this function only after registration has completed successfully. Calling it earlier can invalidate the code even if the rest of registration fails.

The result follows `AccessCodeConsumptionResponse`:

| Field | Type | Meaning |
| --- | --- | --- |
| `success` | `boolean` | Whether the consumption request completed successfully according to the API. |
| `consumed` | `boolean` | Whether the code was actually marked as consumed. |
| `message` | `string` | Optional success or failure message. |
| `cohort_name` | `string` | Optional name of the related cohort. |

For HTTP failures, malformed error responses, network errors, and other thrown failures, the function resolves with `success: false`, `consumed: false`, and a message. It does not propagate the exception to the caller.

### `validateAndConsumeAccessCode`

```typescript
validateAndConsumeAccessCode(
  email: string,
  code: string,
  endpoints: AccessCodeEndpoints,
): Promise<AccessCodeValidationResponse & { consumed?: boolean }>
```

This convenience function performs the two-step flow:

1. Call `validateAccessCode`.
2. Return immediately if validation is not valid.
3. Call `consumeAccessCode` when validation succeeds.
4. Combine the validation result with the consumption result.

When consumption succeeds, the returned message is rewritten as `Access granted for <cohort name>`. When consumption fails, the function preserves the consumption message when one exists and otherwise falls back to the validation message.

The combined result has the validation fields and an optional `consumed` field. If validation fails, `consumed` is absent because the consumption request is never attempted.

## Processing Flows

### Validation Only

```mermaid
sequenceDiagram
    participant Caller as Registration caller
    participant Client as Access Code Client
    participant API as Validation API
    Caller->>Client: validateAccessCode(email, code, endpoints)
    Client->>API: POST JSON to validateUrl
    API-->>Client: Validation response or HTTP error
    Client-->>Caller: AccessCodeValidationResponse
```

### Consumption Only

```mermaid
sequenceDiagram
    participant Caller as Registration caller
    participant Client as Access Code Client
    participant API as Consumption API
    Caller->>Client: consumeAccessCode(email, code, endpoints)
    Client->>API: POST JSON to consumeUrl
    API-->>Client: Consumption response or HTTP error
    Client-->>Caller: AccessCodeConsumptionResponse
```

### Combined Registration Flow

```mermaid
flowchart TD
    Start["Registration submits email and code"] --> Validate["Validate access code"]
    Validate --> IsValid{{"Code valid?"}}
    IsValid -->|"No"| ValidationFailure["Return validation failure"]
    IsValid -->|"Yes"| Consume["Consume access code"]
    Consume --> IsConsumed{{"Code consumed?"}}
    IsConsumed -->|"Yes"| Granted["Return access granted result"]
    IsConsumed -->|"No"| ConsumptionFailure["Return consumption failure"]
```

## Error Handling

The module uses a resolve-with-result error model rather than exposing request exceptions to callers.

| Failure point | `validateAccessCode` result | `consumeAccessCode` result |
| --- | --- | --- |
| Non-OK HTTP response | `valid: false` and an error message | `success: false`, `consumed: false`, and an error message |
| JSON error payload with a string `error` field | Uses that field as the message | Uses that field as the message |
| Invalid or unavailable error JSON | Uses the request fallback message | Uses the request fallback message |
| Network or unexpected thrown error | `valid: false` and the thrown error message when available | `success: false`, `consumed: false`, and the thrown error message when available |

This design makes the functions convenient for form flows, but callers must inspect the returned flags. A fulfilled promise does not imply that validation or consumption succeeded.

## State and Side Effects

The standalone functions have a small, explicit side-effect boundary:

- They perform one or two network requests through `fetch`.
- They do not mutate local storage or in-memory application state.
- They do not retain the email address or access code.
- `validateAndConsumeAccessCode` can cause a server-side state change because it invokes consumption after validation.
- The server remains authoritative for validity, cohort membership, and whether a code has already been consumed.

The separate React integration hook adds transient UI state. It exposes `isValidating`, `isConsuming`, and `isProcessing`, but those flags are not part of the standalone client API.

## Recommended Usage

### Validate Before Registration

Use validation when the user needs feedback before completing registration:

```typescript
const result = await validateAccessCode(email, code, endpoints);

if (!result.valid) {
  showError(result.message ?? 'The access code is not valid.');
  return;
}

continueToRegistration(result.cohort_name);
```

### Consume After Registration Succeeds

Use consumption after the account or registration transaction has completed:

```typescript
const result = await consumeAccessCode(email, code, endpoints);

if (!result.consumed) {
  showError(result.message ?? 'The access code could not be consumed.');
  return;
}

showSuccess('Registration completed.');
```

### Use the Combined Helper

Use the combined operation when validation and consumption are intentionally one application step:

```typescript
const result = await validateAndConsumeAccessCode(email, code, endpoints);

if (result.valid && result.consumed) {
  showSuccess(result.message ?? 'Access granted.');
} else {
  showError(result.message ?? 'The access code could not be accepted.');
}
```

## Integration Considerations

### Endpoint Resolution

Provide environment-specific URLs through `AccessCodeEndpoints`. Do not duplicate endpoint path construction in each form or component. The React integration hook resolves these values from the runtime endpoint context, while non-React callers can construct the object directly.

### Registration Ordering

Choose the operation based on the desired lifecycle:

- Use validation before registration to provide early feedback without consuming the code.
- Use consumption after successful registration to avoid burning a code during an incomplete form flow.
- Use `validateAndConsumeAccessCode` only when the application intentionally treats validation and consumption as one immediate operation.

### Response Inspection

Always inspect `valid` for validation and `consumed` for consumption. For the combined operation, inspect both fields because validation can succeed while consumption fails.

### User-Facing Messages

The API may provide a message, but callers should provide a fallback for missing messages. Treat messages as displayable guidance rather than as a substitute for the boolean result fields.

### Server-Safe Imports

Keep server-side imports pointed at the standalone utility entry point. Do not add React context creation or other browser-only initialization to this utility module; doing so can make server rendering fail when the utilities bundle is loaded.

## Dependency Boundaries

```mermaid
flowchart TD
    AccessClient["Access Code Client"] --> ResponseTypes["Access code response types"]
    AccessClient --> ErrorHelper["API error message helper"]
    AccessClient --> BrowserFetch["Fetch API"]
    IntegrationHook["React integration hook"] --> AccessClient
    IntegrationHook --> RuntimeContext["Endpoints runtime context"]
```

The module depends on:

- Access-code response types for the validation and consumption result shapes.
- A shared API error-message helper to extract useful messages from failed JSON responses.
- The platform `fetch` API for HTTP requests.

It does not depend on React or on the runtime endpoint context directly. The implementation is part of the OpenFrame OSS Library source file [`access-code-client.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/access-code-client.ts).

## Operational Checklist

When integrating the Access Code Client:

1. Supply both `validateUrl` and `consumeUrl`.
2. Send the same email and code values through the registration flow.
3. Inspect response flags rather than relying only on promise fulfillment.
4. Consume only after registration succeeds unless the combined flow is intentional.
5. Provide user-facing fallbacks for optional messages.
6. Keep endpoint resolution in application configuration or the runtime integration layer.
7. Preserve the utility module's React-free, server-safe boundary.
