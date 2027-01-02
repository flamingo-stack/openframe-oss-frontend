# Contact Submission Hooks

The Contact Submission Hooks module provides the shared client-side workflow for sending contact-form messages. It packages endpoint resolution, JSON request construction, loading and success state, toast feedback, error normalization, optional success callbacks, and delayed post-submission navigation into a small React hook API.

The implementation belongs to the `openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by the web application. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-contact-submission.ts).

## Purpose and Scope

Contact Submission Hooks standardizes the behavior of contact forms across host and embedded experiences:

- Accepts a typed contact message with required identity and request fields.
- Preserves optional tracking, experiment, and future form fields.
- Resolves the contact endpoint through runtime context rather than hard-coding a URL.
- Sends the message as JSON using the shared content-fetch utility.
- Prevents duplicate submissions while a request is in flight.
- Reports success and failure through the shared toast system.
- Exposes success state for inline result rendering.
- Optionally invokes a caller callback and redirects after a short success delay.

The module does not render a form, validate field values, or define the server-side contact schema. Those responsibilities remain with the consuming form and the `/api/contact` contract in the host application.

## Architecture Overview

The module is a coordination layer between a contact form and shared runtime services. The form supplies message data and presentation options. The hook obtains the endpoint and toast dispatcher from React contexts, while the request helper delegates transport and error-message extraction to shared utilities.

```mermaid
flowchart TD
    Form["Contact Form"] --> Hook["useContactSubmission"]
    Hook --> Endpoint["Endpoints Runtime Context"]
    Hook --> Toast["Toast Hook"]
    Hook --> Request["postContactMessage"]
    Request --> Fetch["contentFetch"]
    Fetch --> ContactApi["Contact API"]
    Hook --> Redirect["useRedirectOnceSent"]
    Redirect --> ChatRuntime["Chat Runtime Context"]
    ChatRuntime --> Navigation["Imperative Navigation"]
```

### Runtime Dependencies

| Dependency | Role | Behavior |
| --- | --- | --- |
| Endpoints runtime context | Supplies `contactUrl` | Throws when no required endpoint provider is mounted. |
| Chat runtime context | Supplies navigation runtime state | Used only when a success redirect is configured. |
| Toast hook | Presents success and failure feedback | Success uses the `success` variant, failure uses the `destructive` variant. |
| Content-fetch utility | Performs the HTTP request | Supports host and embedded endpoint routing. |
| API error utility | Converts a failed response body into visitor-facing text | Falls back to a module-defined message when the server gives no usable reason. |
| Navigation utility | Executes delayed navigation | Receives same-tab behavior and relative-route information. |

## Core Components

### Contact Message

`ContactMessage` is the input contract for `submit`. It requires the following fields:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Name supplied by the visitor. |
| `email` | `string` | Yes | Visitor email address. |
| `helpCategory` | `string` | Yes | Category or reason for the contact request. |
| `message` | `string` | Yes | Main request text. |
| `linkedin_url` | `string` | No | Optional LinkedIn URL. |
| `companySize` | `string` | No | Optional company-size value. |
| `referralSource` | `string` | No | Optional acquisition or referral source. |
| `rdt_cid` | `string` | No | Optional Reddit campaign identifier. |
| Additional keys | `unknown` | No | Tracking metadata, A/B values, or future form fields. |

The permissive index signature allows callers to forward extra data. The server-side Zod schema remains authoritative: fields not accepted by that schema may be discarded by the API.

### `postContactMessage`

`postContactMessage(contactUrl, formData, userId?)` is the low-level asynchronous request function. It:

1. Adds `user_id` to the serialized payload when a user identifier is available. The property is included in the object even when the argument is absent.
2. Sends a `POST` request to the supplied URL.
3. Sets `Content-Type` to `application/json`.
4. Serializes the contact message with `JSON.stringify`.
5. Resolves without reading the response body when the response status is successful.
6. Reads and parses the response body only when `response.ok` is false.
7. Converts a failed response into an `Error` using the server message when available.
8. Converts transport or connection failures into a stable connection error.

Not consuming the success body is intentional. A successful response with an empty body must remain a successful submission rather than being misclassified as a parsing failure.

### `contactSentToast`

`contactSentToast(more?)` creates the success toast configuration:

- Title: `Message sent!`
- Default description: `Thank you! Your message has been sent successfully.`
- Custom description: the standard thank-you text followed by the supplied `more` text.
- Variant: `success`

This helper keeps success wording consistent while allowing a host to append contextual instructions.

### `useRedirectOnceSent`

`useRedirectOnceSent(sent, href?)` schedules navigation when both conditions are true:

- `sent` is true.
- `href` is provided.

The delay is 1,500 milliseconds, allowing the visitor to see the success toast before navigation. The effect cleans up its timer when dependencies change or the component unmounts, preventing stale redirects.

Relative URLs are marked as host routes and replace the current page in every mode, including embedded forms. Absolute URLs follow the navigation utility's normal same-tab rule.

### `useContactSubmission`

`useContactSubmission(options?)` is the primary integration point. It returns an immutable tuple-like object containing:

| Return member | Type | Description |
| --- | --- | --- |
| `submit` | `(formData: ContactMessage) => Promise<void>` | Submits a contact message and rethrows failures after showing an error toast. |
| `isSubmitting` | `boolean` | True while the request is in flight. |
| `isSuccess` | `boolean` | True after a request completes successfully. |
| `setIsSuccess` | React state setter | Allows the consuming form to reset or override success presentation state. |

The hook accepts these options:

| Option | Type | Description |
| --- | --- | --- |
| `userId` | `string` | Optional authenticated or known visitor identifier forwarded as `user_id`. |
| `successRedirectUrl` | `string` | Optional URL used by `useRedirectOnceSent` after success. |
| `successToastMessage` | `string` | Optional text appended to the standard success toast. |
| `onSuccess` | `() => void` | Optional callback invoked after success state becomes true. |

## Submission Lifecycle

```mermaid
flowchart TD
    Start["Form Calls submit"] --> Guard{{"Already Submitting?"}}
    Guard -->|"Yes"| Stop["Return Without Sending"]
    Guard -->|"No"| Loading["Set isSubmitting to true"]
    Loading --> Post["POST JSON to contactUrl"]
    Post --> Result{{"Response Successful?"}}
    Result -->|"Yes"| Success["Set isSuccess to true"]
    Success --> NotifySuccess["Show Success Toast"]
    NotifySuccess --> Callback["Invoke onSuccess When Configured"]
    Callback --> RedirectCheck{{"Redirect URL Provided?"}}
    RedirectCheck -->|"Yes"| Delay["Wait 1.5 Seconds"]
    Delay --> Navigate["Navigate in Same Tab"]
    RedirectCheck -->|"No"| Finish["Clear isSubmitting"]
    Navigate --> Finish
    Result -->|"No"| Failure["Normalize API Error"]
    Failure --> NotifyFailure["Show Destructive Toast"]
    NotifyFailure --> Rethrow["Rethrow Error to Caller"]
    Rethrow --> Finish
```

## Request and Error Flow

```mermaid
sequenceDiagram
    participant Form as Contact Form
    participant Hook as useContactSubmission
    participant Request as postContactMessage
    participant Fetch as contentFetch
    participant API as Contact API
    participant Toast as Toast System

    Form->>Hook: submit(formData)
    Hook->>Hook: Check isSubmitting
    Hook->>Request: postContactMessage(contactUrl, formData, userId)
    Request->>Fetch: POST JSON request
    Fetch->>API: Send contact payload
    alt Successful response
        API-->>Fetch: 2xx response
        Fetch-->>Request: Response with ok true
        Request-->>Hook: Resolve without reading body
        Hook->>Toast: Show success toast
        Hook-->>Form: Resolve and expose success state
    else Failed response
        API-->>Fetch: Non-2xx response
        Fetch-->>Request: Response with error body
        Request-->>Hook: Throw normalized API error
        Hook->>Toast: Show destructive error toast
        Hook-->>Form: Rethrow error for caller handling
    else Connection failure
        Fetch-->>Request: Transport exception
        Request-->>Hook: Throw connection error
        Hook->>Toast: Show destructive error toast
        Hook-->>Form: Rethrow error for caller handling
    end
```

## State and Concurrency Behavior

The hook uses two independent pieces of state:

- `isSubmitting` tracks the request lifecycle. It is set before the request and cleared in `finally`, so it is reset for both success and failure.
- `isSuccess` is set only after `postContactMessage` resolves. It remains true until the consumer calls `setIsSuccess` or the hook instance is recreated.

The submission callback checks `isSubmitting` before starting work. Calls made while the current render observes an active submission return immediately, which prevents ordinary duplicate clicks from creating another request. The callback is memoized with its runtime and presentation dependencies, so it uses the current endpoint, user identifier, and toast message.

## Error Semantics

There are three user-visible failure categories:

| Condition | Message source | Default behavior |
| --- | --- | --- |
| Fetch or transport throws | Module constant | `We could not send your message. Check your connection and try again.` |
| Server returns a non-2xx response with a usable error | API response through `apiErrorMessage` | The server-provided message is shown. |
| Server returns a non-2xx response without a usable error | Module constant | `We could not send your message. Please try again.` |
| Unexpected non-`Error` throw | Inline fallback in the hook | `Something went wrong. Please try again.` |

After showing the failure toast, `submit` rethrows the original error. This permits a consuming form to set field-level state, record analytics, or keep its own error boundary behavior without losing the standardized visitor notification.

## Integration Guidance

A consuming component should:

1. Mount the required endpoints runtime provider before calling the hook.
2. Supply the contact endpoint through that provider rather than embedding a URL in the form.
3. Perform field-level validation before calling `submit`.
4. Disable the form's submit action while `isSubmitting` is true.
5. Use `isSuccess` to switch to an inline confirmation state when no redirect is configured.
6. Use `setIsSuccess(false)` when the form needs to return to an editable state.
7. Treat the rejected `submit` promise as actionable, because the hook deliberately rethrows errors.
8. Configure `successRedirectUrl` only when leaving the current page is part of the host's intended flow.

A minimal integration shape is:

```typescript
const { submit, isSubmitting, isSuccess } = useContactSubmission({
  userId,
  successToastMessage: 'We will be in touch shortly.',
  onSuccess: recordContactSubmission,
});

await submit({
  name,
  email,
  helpCategory,
  message,
  referralSource,
});
```

The example assumes that validation and the required runtime providers are already configured by the consuming application.

## Embedded and Host Behavior

The endpoint is injected through the endpoints runtime context. This allows the same hook implementation to work in two environments:

- A host application can provide its normal contact API endpoint.
- An embedded application can provide a proxied contact path appropriate for its embedding boundary.

Navigation also distinguishes relative and absolute URLs. Relative success routes are treated as routes owned by the host and are replaced in the current tab. Absolute URLs are passed through the shared navigation policy with explicit same-tab behavior.

## Operational Considerations

- The request payload can contain attribution and campaign metadata, so callers should avoid adding secrets or unnecessary personal data.
- The API schema, not the TypeScript index signature, determines which extra fields are persisted.
- A successful response is considered complete based on HTTP status only; the response body is intentionally ignored.
- A redirect timer is canceled when the hook unmounts or its redirect inputs change.
- Toast rendering depends on the consuming application's toast provider being mounted.
- Endpoint resolution depends on the required endpoints provider; missing provider configuration is a setup error rather than a submission failure handled by `submit`.

## Source Reference

The implementation and inline API-contract notes are maintained in the OpenFrame OSS Library:

- [use-contact-submission.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-contact-submission.ts)
