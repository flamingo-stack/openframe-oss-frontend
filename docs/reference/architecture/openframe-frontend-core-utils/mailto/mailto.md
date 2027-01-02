# Mailto

The Mailto module provides a small, dependency-backed utility for constructing `mailto:` hyperlinks. It combines an optional recipient with optional subject and body parameters, encoding the query values exactly once before returning a URI suitable for an anchor destination or browser navigation.

The implementation is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by applications in this repository through that library.

## Purpose

The Mailto module standardizes email-link construction across the frontend. Its single public function, `mailtoHref`, handles three concerns:

- Builds the `mailto:` scheme and recipient portion.
- Omits optional query parameters that were not supplied.
- Percent-encodes query keys and values before appending them to the URI.

The module does not send email, validate mailbox addresses, contact an email service, or manage application state. It only produces a string for a caller to use.

## Public API

### `mailtoHref`

```typescript
mailtoHref({
  to?: string;
  subject?: string;
  body?: string;
}): string
```

`mailtoHref` accepts one object argument:

| Field | Type | Default | Behavior |
| --- | --- | --- | --- |
| `to` | `string` | `''` | Appended directly after `mailto:` as the recipient portion. |
| `subject` | `string` | `undefined` | Added as an encoded `subject` query parameter when provided. |
| `body` | `string` | `undefined` | Added as an encoded `body` query parameter when provided. |

An empty string is a valid supplied value for `subject` or `body`; it is retained as an empty query value. An omitted or `undefined` value is excluded from the query string.

## Architecture Overview

Mailto is a leaf utility in the shared frontend utility layer. Its behavior is intentionally composed from two lower-level helpers supplied by the same frontend-core library:

- `queryString` converts defined parameter values into `key=value` pairs using `encodeURIComponent`.
- `withQuery` appends `?` only when the generated query string is non-empty.

```mermaid
flowchart LR
    Caller["Frontend Caller"] --> Mailto["mailtoHref"]
    Mailto --> Query["queryString"]
    Mailto --> QueryJoin["withQuery"]
    Query --> Encoded["Encoded Query Parameters"]
    QueryJoin --> Href["mailto URI"]
```

The recipient is not passed through `queryString`; it forms the path supplied to `withQuery`. The subject and body are passed to `queryString` and therefore receive percent encoding.

## Construction Flow

The function follows a deterministic four-step process:

```mermaid
flowchart TD
    Start["Receive Mailto Options"] --> Defaults["Apply Empty Recipient Default"]
    Defaults --> Path["Build mailto Recipient Path"]
    Path --> Params["Collect Subject and Body"]
    Params --> Filter["Drop Undefined Values"]
    Filter --> Encode["Encode Keys and Values"]
    Encode --> Join["Append Query When Non-Empty"]
    Join --> Return["Return URI String"]
```

1. Destructure the options object and default `to` to an empty string.
2. Create the base path as `mailto:${to}`.
3. Pass `subject` and `body` to `queryString`.
4. Let `queryString` remove only `undefined` entries and encode the remaining keys and values.
5. Let `withQuery` append `?` plus the encoded query only when content exists.
6. Return the resulting string.

## Data Flow and Encoding

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Mailto as "mailtoHref"
    participant Query as "queryString"
    participant Joiner as "withQuery"
    Caller->>Mailto: options with recipient, subject, and body
    Mailto->>Query: subject and body parameters
    Query-->>Mailto: encoded query string or empty string
    Mailto->>Joiner: mailto path and query string
    Joiner-->>Mailto: URI with optional query
    Mailto-->>Caller: mailto URI
```

Encoding is applied to query keys and values through `encodeURIComponent`. This preserves spaces, punctuation, line breaks, and other body content as URI-safe sequences. Because the recipient is interpolated into the base path, callers should provide a recipient in the format expected by the `mailto:` URI scheme rather than assuming this utility will normalize or encode it.

For example, the following input produces a URI whose subject and body are encoded once:

```typescript
const href = mailtoHref({
  to: 'support@example.com',
  subject: 'Installation question',
  body: 'The agent needs attention.\n\nPlease reply when available.',
});
```

The resulting shape is equivalent to:

```text
mailto:support@example.com?subject=Installation%20question&body=The%20agent%20needs%20attention.%0A%0APlease%20reply%20when%20available.
```

The exact output follows the platform's `encodeURIComponent` behavior. In particular, the query parameters appear in the implementation's object order: `subject` first, then `body`.

## Behavior Matrix

| Input | Result shape | Notes |
| --- | --- | --- |
| `{}` | `mailto:` | No query delimiter is added. |
| `{ to: 'help@example.com' }` | `mailto:help@example.com` | Recipient only. |
| `{ subject: 'Question' }` | `mailto:?subject=Question` after encoding | An empty recipient is allowed. |
| `{ body: 'Line one' }` | `mailto:?body=Line%20one` after encoding | Only the body parameter is included. |
| `{ subject: '', body: '' }` | `mailto:?subject=&body=` | Empty strings are supplied values and are retained. |
| `{ subject: undefined, body: undefined }` | `mailto:` | Undefined values are omitted. |

## Integration Guidance

Use `mailtoHref` when a UI element needs to open the user's configured email client with prefilled content. Typical consumers can assign the returned string to an anchor destination or pass it to an existing navigation mechanism.

```typescript
const contactHref = mailtoHref({
  to: 'sales@example.com',
  subject: 'OpenFrame enquiry',
});
```

Callers should:

- Supply a complete recipient string when a recipient is required.
- Pass plain, unencoded subject and body text; the utility performs query encoding.
- Avoid pre-encoding subject or body values, which could result in double encoding.
- Treat the return value as a URI string rather than as a message-delivery result.
- Apply any product-specific accessibility, security, and external-navigation behavior at the component level.

## Dependency Responsibilities

### `queryString`

`mailtoHref` delegates query construction to `queryString`. That helper iterates over the parameter object, filters out entries whose value is `undefined`, encodes each key and value with `encodeURIComponent`, and joins the pairs with `&`. Mailto therefore inherits those omission and encoding rules.

### `withQuery`

`mailtoHref` delegates final assembly to `withQuery`. The helper appends `?${query}` only when the query string is truthy. This prevents a trailing question mark for recipient-only links and for calls with no optional fields.

## Boundaries and Non-Responsibilities

The Mailto module deliberately leaves the following concerns to callers or the browser:

- **Address validation:** It does not verify that `to` is a valid email address.
- **Recipient encoding:** It does not encode or normalize the recipient portion.
- **Client availability:** It does not guarantee that a mail application is installed or configured.
- **Delivery:** It does not submit, track, or confirm an email.
- **Escaping policy:** It does not add application-specific HTML escaping; consumers should use the returned URI in the appropriate framework or DOM property.
- **Fallback behavior:** It does not provide an HTTP, form, or support-ticket fallback if `mailto:` is unavailable.

## Testing Considerations

Tests for this module should focus on observable URI output and the boundaries between the three responsibilities:

1. Confirm that a recipient-only call returns a `mailto:` URI without a trailing `?`.
2. Confirm that subject and body are encoded, including spaces, punctuation, and line breaks.
3. Confirm that undefined fields are omitted.
4. Confirm that empty-string fields remain present as empty query values.
5. Confirm that subject precedes body in the generated query.
6. Confirm that the recipient is retained in the base `mailto:` portion.
7. Confirm that values are not encoded more than once by the utility itself.

## Source Reference

The implementation is maintained in the OpenFrame OSS Library:

- [`mailto.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/mailto.ts)

This repository consumes the published frontend-core artifact rather than defining a separate Mailto implementation.
