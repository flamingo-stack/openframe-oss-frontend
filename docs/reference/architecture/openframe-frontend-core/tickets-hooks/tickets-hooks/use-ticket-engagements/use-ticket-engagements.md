# Ticket Engagements Hook

The Ticket Engagements Hook, `useTicketEngagements`, loads the conversation timeline for one ticket. It is designed for an expanded ticket drawer, where notes, customer messages, authorship, and attachments are needed but would be unnecessarily expensive for the ticket list.

Its implementation is supplied by the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-ticket-engagements.ts).

## Public Contract

| Export | Purpose |
| --- | --- |
| `useTicketEngagements` | Fetches one ticket's timeline when enabled and identity is ready. |
| `TicketEngagement` | Describes one timeline item, author, timestamp, and attachments. |
| `TicketEngagementFile` | Describes an attachment associated with an engagement. |
| `UseTicketEngagementsReturn` | Exposes data, loading states, errors, and `refetch`. |

## Query Lifecycle

The hook receives an external ticket identifier and an optional `enabled` flag. It considers a ticket fetchable only when the caller enabled it, the identifier exists, and the identifier is not a temporary optimistic value. The query itself waits for a non-anonymous identity with an email address.

The query key is:

```text
["ticket-engagements", externalTicketId, identity]
```

The identity portion prevents data from one authenticated embedded session from being reused by another session.

## Freshness Strategy

Engagements use zero stale time and zero cache retention. A drawer open therefore reads current support-system truth rather than a retained timeline. Queries refetch on mount and window focus. There is no interval polling: the ticket live provider invalidates the ticket-specific query when a stream event arrives, and focus or mount refetches provide the no-stream fallback.

## Loading-State Semantics

The hook reports loading when a real ticket is fetchable but the timeline is not yet available. This includes the initial period while `useChatIdentity` resolves. That behavior is important because the identity hook begins with anonymous defaults: rendering the ticket body during that window would cause a body-to-skeleton-to-data blink when the query becomes enabled.

Background fetching does not replace existing engagement data with a skeleton. Optimistic placeholders and resolved anonymous viewers are not considered loading targets.

## Engagement Model

Each `TicketEngagement` includes:

- `id`, `body`, and `createdAt` for timeline rendering.
- `authorRole`, distinguishing customer-authored incoming messages from support-authored notes or outgoing messages.
- `authorId`, `authorName`, `authorEmail`, and `authorAvatarUrl` for identity and avatar presentation.
- `attachments`, each with identifier, name, URL, MIME type, and size.

The server resolves support authors through HubSpot ownership and the local profile directory. For current-user customer messages, the drawer can use live chat identity data when wire-level author fields are absent.

## Security Boundary

The request uses `embedAuthedFetch` and posts the external ticket identifier to the list-engagements endpoint. Ownership is enforced server-side with `ticketBelongsToCustomer` for self-scoped sources before notes are read. The client must not treat the ticket identifier as an authorization decision.

## Return Values

- `engagements` is an empty array until the response contains an engagement list.
- `isLoading` describes the first usable timeline load.
- `isFetching` includes background refetches.
- `error` contains the query error, if any.
- `refetch` starts an explicit refresh and intentionally returns no promise to the consumer.

## Integration Notes

The hook is complementary to the ticket list hook: list data identifies and summarizes tickets, while engagement data is fetched only for the selected ticket. The action hook invalidates the `ticket-engagements` query family after every successful update so replies, attachments, and status notes appear in the drawer.
