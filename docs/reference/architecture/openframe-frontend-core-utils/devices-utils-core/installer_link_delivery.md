# Installer Link Delivery

The Installer Link Delivery module sends a previously generated device-installer link to an email address through the GraphQL chat API. It is a small, contract-focused utility: it constructs one `sendInstallerLink` mutation request, interprets the server response, and converts transport, GraphQL, user-error, and delivery-state outcomes into a stable result for the calling UI or AI-agent workflow.

The module does not create or revoke installer links, validate customer ownership, select a mailbox, or retry delivery. Those responsibilities belong to the caller and the services behind the API.

## Responsibilities

The Installer Link Delivery module is responsible for:

- Accepting an installer link, recipient address, and opaque mailbox identifier.
- Posting the `sendInstallerLink` mutation to the shared GraphQL endpoint.
- Preserving server-provided refusal messages for display.
- Classifying common refusal causes as an address, mailbox, or link problem.
- Distinguishing confirmed delivery from confirmed non-delivery.
- Treating ambiguous responses as `UNCONFIRMED` so callers do not blindly resend an email that may already have left the system.

The module is intentionally one-shot. Every invocation represents one email attempt.

## Position in the Application

The source file is part of the device utility layer under the web application. It depends on shared ticket API constants, GraphQL error classification, and the application API client.

```mermaid
flowchart LR
    Caller["Device Workflow or AI Agent"] --> Send["sendInstallerLink"]
    Send --> Client["Shared API Client"]
    Send --> Endpoint["GraphQL API Endpoint"]
    Endpoint --> Mutation["sendInstallerLink Mutation"]
    Mutation --> Mailbox["Mailbox Delivery Service"]
    Mailbox --> Email["Recipient Email"]
    Send --> Outcome["Installer Link Email Outcome"]
```

### Source Location

The implementation is located at [`apps/web/src/app/(app)/devices/utils/send-installer-link.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/send-installer-link.ts).

## Public Contract

### Input

`sendInstallerLink` accepts a `SendInstallerLinkInput` object with three required fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `link` | `string` | The installer URL returned by `POST /api/installer/links`. |
| `to` | `string` | The recipient address. The API permits an address that is not a customer contact. |
| `mailboxId` | `string` | The opaque identifier of the mailbox used to send the message. |

The function does not transform or locally validate these values. They are sent as the `input` variable of the GraphQL mutation.

### Output

The function resolves to one of three outcome shapes:

| State | Meaning | Safe caller behavior |
| --- | --- | --- |
| `SENT` | The delivery service explicitly confirmed sending. | Report success. |
| `NOT_SENT` | The server established that the message was not sent. | Show `reason`, then correct `problem` when present or allow a retry when appropriate. |
| `UNCONFIRMED` | The request outcome is ambiguous. The email may have been sent. | Tell the operator to verify with the client before retrying. |

The `NOT_SENT` result contains a `reason` and an optional `problem`:

- `address`: the recipient field was rejected.
- `mailbox`: the mailbox is missing, unavailable, or not permitted to send.
- `link`: the installer link was revoked or its customer no longer exists.
- `null`: the module knows delivery failed but cannot map the failure to a corrective input change.

## GraphQL Request

The utility sends one mutation to `API_ENDPOINTS.GRAPHQL` through `apiClient.post`.

```graphql
mutation SendInstallerLink($input: SendInstallerLinkInput!) {
  sendInstallerLink(input: $input) {
    delivery {
      state
      failureReason
    }
    userErrors {
      code
      message
      field
    }
  }
}
```

The response is expected to contain either a `sendInstallerLink` payload or errors from the GraphQL transport layer. A payload can contain both a delivery object and user errors according to the declared response contract, but the implementation gives the first user error precedence.

## Processing Flow

The result classification is ordered deliberately. Refusals are evaluated before delivery state, and ambiguous situations are evaluated last.

```mermaid
flowchart TD
    Start["Receive Input"] --> Request["POST GraphQL Mutation"]
    Request --> Payload["Read Mutation Payload"]
    Payload --> HasRefusal{{"User Error Present?"}}
    HasRefusal -->|"Yes"| Refused["Return NOT_SENT with Refusal Message"]
    HasRefusal -->|"No"| Delivery["Read Delivery State"]
    Delivery --> Sent{{"State is SENT?"}}
    Sent -->|"Yes"| Confirmed["Return SENT"]
    Sent -->|"No"| Failed{{"State is FAILED?"}}
    Failed -->|"Yes"| FailedResult["Return NOT_SENT with Failure Reason"]
    Failed -->|"No"| NeverRan{{"Known Pre-Mutation Refusal?"}}
    NeverRan -->|"Yes"| NeverRanResult["Return NOT_SENT with Transport or GraphQL Reason"]
    NeverRan -->|"No"| Unconfirmed["Return UNCONFIRMED"]
```

### Classification Rules

1. **User error present**
   - Return `NOT_SENT` immediately.
   - Use the server's `message` as the user-facing reason.
   - Derive `problem` from the error field or code.

2. **Delivery state is `SENT`**
   - Return `SENT`.
   - No failure reason is required.

3. **Delivery state is `FAILED`**
   - Return `NOT_SENT`.
   - Use `failureReason` when supplied; otherwise use `The email could not be sent. Try again.`
   - The problem is `null` because a delivery failure does not identify a caller-correctable input.

4. **No delivery payload and the request is known not to have run**
   - Return `NOT_SENT`.
   - Prefer the first GraphQL error message, then the API client's error, then the generic failure message.

5. **All remaining cases**
   - Return `UNCONFIRMED`.
   - Use the delivery failure reason if one exists; otherwise use `The server did not confirm it. Check with the client before sending it again.`

## Refusal Mapping

The `problemOf` helper maps structured user errors into caller guidance.

| Evidence | Problem |
| --- | --- |
| `field` includes `to` | `address` |
| Code is `INSTALLER_LINK_NOT_FOUND` | `link` |
| Code is `EMAIL_REPLY_NOT_AVAILABLE` | `mailbox` |
| Code is `EMAIL_REPLY_NO_MAILBOX` | `mailbox` |
| Code is `EMAIL_REPLY_MAILBOX_NOT_ALLOWED` | `mailbox` |
| Anything else | `null` |

Field-based address detection takes precedence over code-based mapping. Unknown codes remain unclassified rather than being guessed.

## Transport and GraphQL Semantics

The `neverRan` helper answers a narrow question: whether the request is known to have been refused before the mutation could send anything.

A response is treated as known pre-mutation refusal when either condition is true:

- The HTTP response is unsuccessful with a status from 400 through 499, excluding `408`.
- The first GraphQL error has one of these classifications: `FORBIDDEN`, `INVALID_ID`, or `ValidationError`.

A `408` is deliberately excluded. The federation router can return a timeout after losing track of a send, so the timeout does not prove that no email was sent. Likewise, an error without a recognized code is not proof of non-delivery.

This distinction protects against duplicate emails. Only an explicit user refusal, a known pre-mutation refusal, or a `FAILED` delivery state yields `NOT_SENT`. A missing payload after an uncertain transport failure yields `UNCONFIRMED`.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Utility as Installer Link Delivery
    participant API as GraphQL API
    participant Mail as Mailbox Delivery
    Caller->>Utility: sendInstallerLink(input)
    Utility->>API: POST sendInstallerLink mutation
    API->>Mail: Attempt one email delivery
    Mail-->>API: Delivery state or failure
    API-->>Utility: Payload, user error, or transport error
    Utility-->>Caller: SENT, NOT_SENT, or UNCONFIRMED
```

## Implementation Components

### `SEND_INSTALLER_LINK_MUTATION`

The mutation string declares the minimum response fields needed for classification: delivery state, delivery failure reason, and structured user errors.

### `SendInstallerLinkInput`

The input contract documents the provenance and semantics of the three values. In particular, `link` is expected to come from the installer-link creation endpoint, while `mailboxId` is an opaque server-owned identifier.

### `SendInstallerLinkPayload`

The payload models a nullable delivery result and a list of user errors. A null delivery is meaningful: it can indicate a refusal before the mutation ran or an ambiguous response that must not be treated as successful.

### `problemOf`

This helper translates server error details into a small set of actionable categories. It intentionally returns `null` for unrecognized errors so the UI does not present misleading remediation advice.

### `neverRan`

This helper combines HTTP status and GraphQL error classification. It does not infer delivery from an absent payload alone.

### `sendInstallerLink`

This is the only exported function. It performs the request and applies the outcome precedence described above.

## Integration Guidance

Callers should treat the returned state as a delivery decision, not as a generic request-success flag.

- For `SENT`, display a success confirmation.
- For `NOT_SENT`, display `reason`. If `problem` is `address`, request a corrected address. If it is `mailbox`, select or repair an eligible mailbox. If it is `link`, generate or obtain a current installer link before trying again.
- For `UNCONFIRMED`, do not automatically retry. Ask the operator to verify with the client first because the original message may have been delivered.

The caller should also avoid logging the installer link or treating it as a harmless identifier. The link is an operational credential-like artifact for installing an agent and should be handled as sensitive data.

## Failure Scenarios

| Scenario | Returned result | Rationale |
| --- | --- | --- |
| GraphQL user error for the recipient field | `NOT_SENT`, `problem: address` | The server rejected the address before delivery. |
| Mailbox is unavailable or not allowed | `NOT_SENT`, `problem: mailbox` | The caller can correct mailbox selection or configuration. |
| Installer link is not found | `NOT_SENT`, `problem: link` | The link must be replaced or regenerated. |
| Delivery service returns `FAILED` without a reason | `NOT_SENT`, generic reason | Delivery was explicitly unsuccessful. |
| Forbidden request | `NOT_SENT` | The request was rejected before the mutation could send. |
| Request timeout with no definitive payload | `UNCONFIRMED` | A timeout does not prove that sending did not occur. |
| Unknown transport error with no recognized refusal code | `UNCONFIRMED` | The module cannot establish non-delivery. |
| Delivery state is `SENT` | `SENT` | The service explicitly confirmed sending. |

## Testing Considerations

Tests for the module should verify both the returned state and the explanatory fields. The most important cases are:

1. A successful payload returns `SENT`.
2. Each mailbox refusal code returns `NOT_SENT` with `problem: mailbox`.
3. A `to` field error returns `problem: address`, including when the error also has an otherwise unknown code.
4. `INSTALLER_LINK_NOT_FOUND` returns `problem: link`.
5. An explicit `FAILED` delivery uses `failureReason` and falls back to the generic message when it is null.
6. A recognized pre-mutation HTTP refusal returns `NOT_SENT`.
7. `FORBIDDEN`, `INVALID_ID`, and `ValidationError` GraphQL classifications return `NOT_SENT`.
8. A `408` response returns `UNCONFIRMED` when it does not include a definitive refusal.
9. An unclassified GraphQL or client error without proof that the mutation did not run returns `UNCONFIRMED`.
10. A response with no delivery and no error information uses the generic unconfirmed message.
11. A user error takes precedence over any delivery object in the payload.
12. The request contains the GraphQL endpoint, mutation text, and input variables without rewriting the supplied values.

## Operational Invariants

- One function call sends at most one mutation request and does not retry internally.
- `SENT` is returned only for an explicit `SENT` delivery state.
- `NOT_SENT` is returned only when non-delivery is established by a refusal, a known pre-mutation rejection, or an explicit `FAILED` state.
- Ambiguous outcomes remain `UNCONFIRMED`.
- Server messages are preserved where available so the caller can explain the result accurately.
- Error categorization is conservative; unknown errors do not receive a guessed remediation category.

## Maintenance Notes

Changes to the server's mutation schema, GraphQL error classifications, mailbox refusal codes, or delivery-state values should be reflected in this module and its tests together. In particular, adding a new refusal code should be accompanied by a decision about whether it maps to `address`, `mailbox`, `link`, or no corrective problem.

When changing timeout or transport handling, preserve the duplicate-send protection provided by `UNCONFIRMED`. A transport failure must not be converted to `NOT_SENT` unless the application can prove the mutation was rejected before delivery began.
