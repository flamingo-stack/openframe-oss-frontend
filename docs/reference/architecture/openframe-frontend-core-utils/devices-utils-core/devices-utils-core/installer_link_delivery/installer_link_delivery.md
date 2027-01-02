# Installer Link Delivery

## Purpose

`sendInstallerLink` sends one previously created installer link through the GraphQL mailbox mutation and classifies the result as `SENT`, `NOT_SENT`, or `UNCONFIRMED`.

## Request Contract

The input contains the installer `link`, recipient `to`, and opaque `mailboxId`. The utility posts `sendInstallerLink` to the shared GraphQL endpoint and requests delivery state, failure reason, and structured user errors.

## Outcome Rules

- User errors take precedence and return `NOT_SENT` with the server message.
- `SENT` returns confirmed success.
- `FAILED` returns `NOT_SENT`, using the server reason or a generic failure message.
- Known pre-mutation refusals such as HTTP 4xx other than 408, `FORBIDDEN`, `INVALID_ID`, and `ValidationError` return `NOT_SENT`.
- Timeouts and unclassified transport failures return `UNCONFIRMED`, because the email may already have left the system.

Problem categories identify corrective action: `address`, `mailbox`, or `link`. Unknown errors remain unclassified rather than receiving guessed advice.

## Flow

```mermaid
flowchart TD
    Input["Link, recipient, mailbox"] --> Mutation["GraphQL mutation"]
    Mutation --> UserError{{"User error?"}}
    UserError -->|"Yes"| NotSent["NOT_SENT"]
    UserError -->|"No"| Delivery["Delivery state"]
    Delivery --> Sent{{"SENT?"}}
    Sent -->|"Yes"| Confirmed["SENT"]
    Sent -->|"No"| Failed{{"FAILED?"}}
    Failed -->|"Yes"| NotSent
    Failed -->|"No"| Unconfirmed["UNCONFIRMED"]
```

## Retry Safety

Callers must not automatically retry `UNCONFIRMED`; they should verify with the client first. The utility performs no internal retry and treats a missing response as ambiguous unless the server proves the mutation never ran.

## Source

[Implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/send-installer-link.ts)