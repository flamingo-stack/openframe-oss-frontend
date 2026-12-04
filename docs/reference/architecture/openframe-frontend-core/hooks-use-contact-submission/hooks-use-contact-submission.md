# Hooks Use Contact Submission

The Hooks Use Contact Submission module provides the shared React hook for sending contact-form data to the configured contact endpoint. It owns submission state, prevents concurrent submissions, formats success and failure notifications, and optionally performs a delayed redirect or invokes a success callback.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications in the OpenFrame frontend stack. The verified source is [`use-contact-submission.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-contact-submission.ts).

## Purpose And Scope

The Hooks Use Contact Submission module is an orchestration hook rather than a form-rendering component. It deliberately leaves field rendering, client-side form validation, and application-specific form layout to its caller. Its responsibilities are:

- Accepting contact form data and optional submission behavior.
- Resolving the contact endpoint from the endpoint runtime context.
- Sending a JSON `POST` request through the content-aware fetch adapter.
- Adding the optional authenticated user identifier as `user_id`.
- Tracking whether a request is in progress and whether the latest submission succeeded.
- Converting API failures into user-facing error messages.
- Showing success and failure toast notifications.
- Redirecting after a successful submission when a destination is configured.
- Calling an optional `onSuccess` callback after success.

## Position In The Runtime

The hook belongs to the frontend-core library, while the endpoint and navigation behavior are supplied by runtime providers mounted by the consuming application. This keeps the contact form portable between a normal hub page and an embedded application.

```mermaid
flowchart LR
    Form["Contact Form"] --> Hook["useContactSubmission"]
    Hook --> Endpoints["Endpoints Runtime"]
    Hook --> Fetch["contentFetch"]
    Fetch --> ContactApi["POST contact endpoint"]
    Hook --> Toast["Toast System"]
    Hook --> Runtime["Chat Runtime"]
    Runtime --> Navigation["Imperative Navigation"]
```

The endpoint provider is mandatory. The chat runtime is optional at the hook boundary, but it is passed to the navigation helper when a redirect is requested. The consuming application is responsible for providing the runtime contexts appropriate to its deployment mode.

## Core Component

### `useContactSubmission`

`useContactSubmission` is a React hook with two input surfaces:

1. An options object supplied when the hook is initialized.
2. A `formData` object supplied to the returned `submit` function.

It returns a stable result object containing the submission function and state controls:

| Return value | Meaning |
| --- | --- |
| `submit` | Asynchronous function that posts contact data. It resolves after a successful response and rethrows failures after displaying a failure toast. |
| `isSubmitting` | `true` while a submission request is active. |
| `isSuccess` | `true` after a successful response has been accepted. |
| `setIsSuccess` | State setter exposed so a caller can reset or otherwise control the success state. |

The return object is declared with `as const`, preserving literal tuple-like property inference for TypeScript consumers.

## Configuration Options

The hook accepts an optional `ContactSubmissionOptions` object.

| Option | Type | Behavior |
| --- | --- | --- |
| `userId` | `string` | Added to the request body as `user_id`. It is included even when the value is absent, in which case the serialized property is omitted by JSON serialization. |
| `successRedirectUrl` | `string` | Enables a redirect 1.5 seconds after success. Relative destinations are treated as host-owned routes; absolute destinations follow the shared navigation rules. |
| `successToastMessage` | `string` | Appended to the default success message. |
| `onSuccess` | `() => void` | Invoked from an effect after `isSuccess` becomes `true`. |

An empty options object is valid. In that case the hook still submits to the configured contact endpoint and displays the default success or failure toast, but it does not redirect or invoke a callback.

## Form Data Contract

The `submit` function accepts a `ContactFormData` object. The required fields are:

| Field | Type | Description |
| --- | --- | --- |
| `name` | `string` | Contact name. |
| `email` | `string` | Contact email address. |
| `helpCategory` | `string` | Category describing the requested help. |
| `message` | `string` | Message content. |

The following optional fields are explicitly modeled:

| Field | Type | Description |
| --- | --- | --- |
| `linkedin_url` | `string` | LinkedIn profile URL. |
| `companySize` | `string` | Company-size selection. |
| `referralSource` | `string` | Referral or acquisition source. |
| `rdt_cid` | `string` | Tracking identifier. |

The interface also has an index signature, `[key: string]: unknown`, so callers can spread tracking metadata, experiment variants, and future form-specific fields into the request. The API schema remains authoritative: fields not accepted by the API are discarded there. This means the client interface should remain aligned with the server-side contact schema when required fields or optional fields change.

## Submission Lifecycle

The request lifecycle is intentionally small and synchronous from the caller's perspective: the caller invokes `submit`, observes `isSubmitting`, and handles a resolved or rejected promise.

```mermaid
flowchart TD
    Start["Caller invokes submit"] --> Guard{{"Already submitting?"}}
    Guard -->|"Yes"| Return["Return without a request"]
    Guard -->|"No"| Busy["Set isSubmitting to true"]
    Busy --> Build["Merge form data and user_id"]
    Build --> Request["POST JSON to contactUrl"]
    Request --> Status{{"Response is OK?"}}
    Status -->|"No"| ReadError["Read failure JSON when available"]
    ReadError --> Throw["Create API error and throw"]
    Throw --> FailureToast["Show destructive failure toast"]
    FailureToast --> Rethrow["Rethrow to caller"]
    Status -->|"Yes"| Success["Set isSuccess to true"]
    Success --> SuccessToast["Show success toast"]
    SuccessToast --> Finish["Resolve submission"]
    Rethrow --> Finally["Set isSubmitting to false"]
    Finish --> Finally
```

### Request Construction

The hook calls `contentFetch` with:

- The `contactUrl` supplied by `useRequiredEndpointsRuntime`.
- Method `POST`.
- `Content-Type: application/json`.
- A JSON body containing all supplied form fields and `user_id`.

The hook does not directly construct a URL. This is important for embedded deployments, where the endpoint may be a proxied path rather than the hub's default URL.

### Duplicate Submission Guard

Before starting a request, `submit` checks `isSubmitting`. If it is already `true`, the function returns immediately and does not issue another request. The guard is intended to protect against repeated clicks or repeated form events while the current request is pending.

The state is set to `true` before the network call and is reset to `false` in `finally`, so both successful and failed requests release the submitting state.

### Success Handling

Any response for which `response.ok` is `true` is treated as successful. The hook does not parse the success body. This permits APIs that return an empty body or a successful non-JSON response without turning an otherwise successful delivery into a client-side error.

On success, the hook:

1. Sets `isSuccess` to `true`.
2. Builds a success description.
3. Displays a success toast titled `Message sent!`.
4. Resolves the `submit` promise.
5. Allows the success effects to perform the configured callback and redirect.

The default description is `Thank you! Your message has been sent successfully.`. When `successToastMessage` is supplied, the description becomes `Thank you! Your message has been sent. ` followed by the supplied text.

### Failure Handling

For a non-OK response, the hook attempts to parse JSON. If parsing succeeds, `apiErrorMessage` extracts a useful API error when one is present; otherwise it falls back to `Failed to submit contact form`.

The catch block then:

- Uses the caught `Error.message` when the thrown value is an `Error`.
- Otherwise uses `Something went wrong. Please try again.`.
- Displays a destructive toast titled `Failed to send message`.
- Rethrows the original error so the form can perform additional handling, logging, or field-level state changes.

The failure body is read only on failure. A successful response body is intentionally left untouched.

## Success Effects

Success side effects are implemented with separate `useEffect` calls so they are driven by state rather than being embedded in the request's success branch.

### Redirect Effect

The redirect effect runs only when both `isSuccess` and `successRedirectUrl` are truthy. It schedules navigation after 1,500 milliseconds and clears the timer during cleanup.

The redirect call uses `executeNavigationImperative` with:

- The current chat runtime.
- The configured URL as `href`.
- `openIn: 'same-tab'`.
- `hostRoute: isRelativeHref(successRedirectUrl)`.

`isRelativeHref` identifies URLs without a scheme-relative or absolute protocol prefix. The hook therefore marks relative destinations as host-owned routes, while absolute URLs are passed through the shared navigation policy.

```mermaid
sequenceDiagram
    participant Caller as "Form Caller"
    participant Hook as "useContactSubmission"
    participant API as "Contact Endpoint"
    participant Toast as "Toast System"
    participant Nav as "Navigation Runtime"
    Caller->>Hook: "submit(formData)"
    Hook->>API: "POST JSON request"
    API-->>Hook: "OK response"
    Hook->>Toast: "Show success toast"
    Hook-->>Caller: "Resolve submit promise"
    Note over Hook: "After 1500 milliseconds, redirect effect runs when configured"
    Hook->>Nav: "Navigate in same tab"
```

The timer cleanup prevents a redirect from firing after the component has unmounted or after the effect dependencies have changed.

### Success Callback Effect

When `onSuccess` is supplied, a second effect invokes it after `isSuccess` becomes `true`. The callback is not awaited and its return value is ignored. Because the effect depends on both `isSuccess` and `onSuccess`, replacing the callback while success remains true can cause the replacement callback to run.

## Runtime Dependencies

The module depends on shared frontend-core services rather than application-specific implementations.

| Dependency | Role in this module |
| --- | --- |
| `useState` | Stores `isSubmitting` and `isSuccess`. |
| `useCallback` | Memoizes `submit` according to its runtime dependencies. |
| `useEffect` | Runs delayed navigation and the success callback. |
| `useToast` | Provides success and destructive toast notifications. |
| `useRequiredEndpointsRuntime` | Supplies `contactUrl` and throws when the endpoint provider is missing. |
| `useChatRuntime` | Supplies the navigation runtime, if one is mounted. |
| `contentFetch` | Uses ordinary `fetch` by default and can use an embedded authentication adapter when configured. |
| `apiErrorMessage` | Converts an unknown error payload into a user-facing message. |
| `executeNavigationImperative` | Applies the shared navigation behavior for redirects. |
| `isRelativeHref` | Classifies redirect destinations as relative or absolute. |

The endpoint runtime is a hard dependency. Mounting the hook without an `EndpointsRuntimeContext.Provider` causes `useRequiredEndpointsRuntime` to throw immediately. This is preferable to silently posting to an unknown endpoint.

## Authentication And Embedded Applications

`contentFetch` abstracts the difference between ordinary and embedded requests. When no embed authentication adapter is registered, it delegates to the browser's `fetch`. When an adapter is present, it routes the request through the embedded authenticated-fetch path.

This allows the same hook to operate in multiple modes:

```mermaid
flowchart TD
    Hook["useContactSubmission"] --> ContentFetch["contentFetch"]
    ContentFetch --> Adapter{{"Embed auth adapter registered?"}}
    Adapter -->|"No"| BrowserFetch["Browser fetch"]
    Adapter -->|"Yes"| AuthenticatedFetch["Embedded authenticated fetch"]
    BrowserFetch --> Endpoint["Configured contact endpoint"]
    AuthenticatedFetch --> Endpoint
```

The hook itself does not manage tokens, refresh behavior, or credential storage. Those concerns belong to the fetch adapter and runtime configuration.

## State And Reuse Semantics

Several details matter when integrating the hook:

- `isSubmitting` starts as `false` and returns to `false` after every attempted request.
- `isSuccess` starts as `false` and becomes `true` after any `response.ok` result.
- A new submission does not automatically reset `isSuccess` to `false` before sending.
- The exposed `setIsSuccess` setter allows a caller to reset success state before reusing the form.
- A duplicate invocation while submitting is ignored and returns without issuing a request.
- The hook's `submit` callback depends on `isSubmitting`, `toast`, `userId`, `successToastMessage`, and `contactUrl`. Changes to these values produce a new callback.
- `successRedirectUrl` and `runtime` are intentionally handled by the redirect effect rather than by the request callback.

For a reusable form, reset `isSuccess` when the form is reopened or when a new independent submission flow begins. If a redirect is configured, reset or unmount the form according to the application's navigation model so the delayed effect does not represent an obsolete submission.

## Integration Pattern

A caller generally follows this pattern:

1. Mount the required endpoint runtime provider above the form.
2. Optionally mount the chat runtime provider if redirect navigation needs runtime-aware behavior.
3. Call `useContactSubmission` in the form component.
4. Pass validated form values to `submit` from the form submit handler.
5. Disable the submit control while `isSubmitting` is `true`.
6. Use `isSuccess` to render confirmation state or trigger caller-specific UI.
7. Catch the rejected promise when the form needs custom failure behavior.

```typescript
const { submit, isSubmitting, isSuccess, setIsSuccess } = useContactSubmission({
  userId,
  successRedirectUrl: '/thank-you',
  successToastMessage: 'We will be in touch shortly.',
  onSuccess: () => setFormComplete(true),
});

async function handleSubmit(values: ContactFormData) {
  await submit(values);
}
```

The example shows the public usage shape. The caller remains responsible for defining or importing its own `ContactFormData` type, validating the values, and rendering the form.

## Error And Recovery Guidance

When a request fails, the hook provides immediate feedback through a destructive toast and preserves the rejected promise for caller-specific recovery. A caller can use that rejection to keep the form open, focus an invalid field, or record an application-level metric.

Recommended integration behavior:

- Keep entered values available after a failure so the user can retry.
- Use `isSubmitting` to prevent repeated requests while a request is pending.
- Avoid displaying a second generic error notification unless the product requires it, because the hook already displays one.
- Provide an endpoint runtime provider in tests and Storybook; otherwise hook initialization throws.
- Mock `contentFetch` or the configured endpoint for deterministic request and response tests.
- Test both non-JSON failure responses and successful empty-body responses, because the hook treats them differently by design.

## Testing Considerations

The observable behavior can be tested without rendering a concrete contact-form component. Useful scenarios include:

| Scenario | Expected behavior |
| --- | --- |
| Successful JSON response | Success state becomes true, success toast is shown, and the promise resolves. |
| Successful empty response | Success state becomes true and no success-body parsing error occurs. |
| Non-OK JSON response with an error | Failure toast uses the API error message and the promise rejects. |
| Non-OK non-JSON response | Failure toast uses the fallback message and the promise rejects. |
| Non-`Error` thrown value | Failure toast uses the generic retry message and the original value is rethrown. |
| Second submit while pending | No second request is sent. |
| Configured redirect | Same-tab navigation occurs after 1,500 milliseconds. |
| Unmount before redirect | The timer is cleared and navigation does not fire from the disposed effect. |
| Configured success callback | Callback runs after success. |
| Missing endpoint provider | Hook setup throws the endpoint-runtime provider error. |

Tests should assert that the request body contains the original fields plus `user_id`, and that extra index-signature fields are forwarded unchanged to the fetch layer.

## Architectural Boundaries

The Hooks Use Contact Submission module does not:

- Render inputs, labels, validation messages, or submit buttons.
- Validate email addresses or category values locally.
- Decide which extra fields the API persists.
- Parse successful response payloads.
- Manage authentication credentials.
- Choose the endpoint URL itself.
- Implement navigation policy independently of the shared navigation utility.

These boundaries keep the hook focused on submission orchestration and allow the same implementation to serve hub and embedded contexts. The source implementation and its library-level dependencies are maintained in the OpenFrame frontend-core library linked above.
