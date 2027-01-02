# Remote Session Events Api Service Types

The Remote Session Events Api Service Types module defines the page-level contract and supporting behavior for reading the event timeline of a remote-session recording and reporting that a recording was played. It is implemented by `SessionEventsPage` in the web application and uses Relay GraphQL queries and mutations to communicate with the server.

The module is intentionally narrow: it selects the timeline event kinds displayed by the recording page, retrieves those events in cursor-paginated pages, converts Relay nodes into presentation-oriented timeline data, and records playback separately.

## Module Purpose

The Remote Session Events Api Service Types module supports two recording-page responsibilities:

1. **Timeline retrieval** — reads the session associated with a recording and returns the listed events in oldest-first presentation order.
2. **Playback reporting** — sends a `recordRecordingPlayed` mutation when a user plays the recording and exposes the server's `accepted` result as a boolean.

The module does not own timeline rendering, event-fragment definitions, recording playback, or the broader remote-access domain model. Those concerns remain with the recording-page components, Relay-generated types, and the remote-session event conversion utilities imported by the service.

## Architecture Overview

```mermaid
flowchart TD
    RecordingPage["Remote Session Recording Page"] --> Service["Session Events Api Service"]
    Service --> Query["Relay Events Query"]
    Service --> Mutation["Relay Played Mutation"]
    Query --> GraphQL["GraphQL Remote Session API"]
    Mutation --> GraphQL
    Query --> Normalize["toSessionTimelinePage"]
    Normalize --> Page["SessionEventsPage"]
    Mutation --> Accepted["accepted Boolean"]
```

At runtime, the service is an adapter between page-level code and the GraphQL API:

- Relay supplies `fetchQuery`, `graphql`, generated operation types, and the configured environment.
- The GraphQL query traverses from a recording to its session and then to the session's event connection.
- `toSessionTimelinePage` transforms event nodes into `SessionTimelineEvent` rows and derives `ViewerAtEnd` values.
- The service adds the next cursor from Relay's `pageInfo` and returns a stable `SessionEventsPage` shape.
- The playback mutation returns only the server's acceptance decision to its caller.

## Core Component

### Session Events Page

`SessionEventsPage` is the exported TypeScript interface for one page of displayable session events:

| Field | Type | Description |
| --- | --- | --- |
| `events` | `SessionTimelineEvent[]` | Timeline rows produced from the selected server events. |
| `viewersAtEnd` | `ViewerAtEnd[]` | Colleagues on the page who were still watching when the session ended. |
| `nextCursor` | `string \| null` | Cursor to pass to the next request, or `null` when the page is the last page. |

The interface deliberately separates `viewersAtEnd` from `events`. The conversion layer can use viewer join and leave events to identify people who remained at the end, while the page can render the special “Session ended” wording without forcing that derived information into a normal event row.

## GraphQL Operations

### Events Query

The service declares the `remoteSessionEventsApiServiceQuery` operation with these variables:

| Variable | Type | Purpose |
| --- | --- | --- |
| `recordingId` | `String!` | Identifies the recording whose session timeline should be read. |
| `types` | `[RemoteSessionEventType!]` | Restricts the event connection to the event types shown by the page. |
| `first` | `Int!` | Requests the page size. |
| `after` | `String` | Requests events after a previous cursor; `null` starts at the beginning. |

The selected response path is:

```text
remoteSessionRecording(recordingId)
└── session
    ├── technicianId
    └── events(types, first, after)
        ├── edges[].node
        └── pageInfo { hasNextPage, endCursor }
```

Each event node spreads the `sessionEvents_event` fragment. This keeps the event's Relay data requirements with the session-events presentation component while allowing the service to request the fragment without duplicating its field selection.

The query uses `network-only` fetching. A page request therefore bypasses cached results and reads the current session timeline from the server. This is important for recording pages where event history and viewer state may change while the page is open.

### Played Mutation

The `remoteSessionEventsApiServicePlayedMutation` operation accepts a required `sessionId` and calls `recordRecordingPlayed`. The mutation returns an `accepted` field. `recordRecordingPlayed` unwraps that field and returns `Promise<boolean>` rather than exposing the Relay payload to callers.

An accepted result indicates that the server took the playback report. The boolean is not presented as a local event insertion: playback reporting is a separate server-side action and the service does not append a synthetic timeline row.

## Listed Event Types

The service requests only event kinds intended to appear as rows or markers on the recording page:

- `STARTED`
- `INPUT_ENABLED`
- `INPUT_DISABLED`
- `REMOTE_CLIPBOARD_COPIED`
- `REMOTE_CLIPBOARD_PASTED`
- `SHORTCUT_SENT`
- `CTRL_ALT_DEL`
- `MONITOR_SWITCHED`
- `ENDED`
- `RECORDING_KEPT`
- `RECORDING_RELEASED`
- `VIEWER_JOINED`
- `VIEWER_LEFT`

The source comments explicitly exclude other timeline activity, including the request lifecycle, chat, host connection, and playback events. Filtering at the GraphQL request boundary reduces the payload and makes the service's contract match the page's design rather than treating the complete remote-session timeline as displayable.

## Pagination Behavior

The service uses a fixed `PAGE_SIZE` of 500. The value reflects the expected session size and the server's page ceiling: a usual session can be retrieved in one request, while larger sessions continue through the cursor contract.

```mermaid
flowchart TD
    Start["Request recording page"] --> Fetch["Fetch up to 500 listed events"]
    Fetch --> SessionCheck{{"Session exists?"}}
    SessionCheck -->|"No"| Empty["Return empty events, viewers, and null cursor"]
    SessionCheck -->|"Yes"| Convert["Convert event nodes to timeline page"]
    Convert --> More{{"hasNextPage?"}}
    More -->|"No"| Last["Return nextCursor = null"]
    More -->|"Yes"| Cursor["Return endCursor as nextCursor"]
    Cursor --> Next["Caller requests the next page with after"]
    Next --> Fetch
    Last --> Done["Page is complete"]
    Empty --> Done
```

`fetchSessionEventsPage(recordingId, after)` accepts `after` as `string | null` and passes it directly to the query. After the response is normalized:

- `nextCursor` is the connection's `endCursor` only when `hasNextPage` is true.
- A missing `endCursor` is converted to `null` even if the server reports another page.
- The final page always returns `null`.

This makes the caller's loop straightforward: request the initial page with `null`, append `events`, and continue only while `nextCursor` is non-null.

## Data Transformation

The server returns Relay connection edges. The service maps each edge to its node and delegates interpretation to `toSessionTimelinePage`:

```mermaid
sequenceDiagram
    participant Page as Recording Page
    participant Service as Session Events Service
    participant Relay as Relay Environment
    participant API as GraphQL API
    participant Mapper as Timeline Mapper

    Page->>Service: fetchSessionEventsPage(recordingId, after)
    Service->>Relay: fetchQuery(network-only)
    Relay->>API: events query with recording, types, first, after
    API-->>Relay: session, event edges, pageInfo
    Relay-->>Service: typed query result
    Service->>Mapper: map nodes with technicianId
    Mapper-->>Service: events and viewersAtEnd
    Service-->>Page: SessionEventsPage with nextCursor
```

The service passes `session.technicianId` to the mapper. This supports the rule that a technician watching their own session from another tab is not treated as a viewer. The mapper therefore receives the identity needed to distinguish the host from other participants while deriving `viewersAtEnd`.

## Empty and Missing Data Handling

If the response does not contain a recording session, the service returns a valid empty page:

```typescript
{
  events: [],
  viewersAtEnd: [],
  nextCursor: null,
}
```

This covers a missing recording, a recording without an accessible session, or a response where the optional Relay data is absent. Callers do not need a separate null check before rendering an empty state or deciding that pagination is complete.

The service does not catch or rewrite Relay network, GraphQL, or mutation errors. Those failures continue to reject the returned promise so the caller can apply the page's error and retry behavior. The empty-page fallback is reserved for an absent session in an otherwise resolved query result.

## Public Operations

### `fetchSessionEventsPage`

```typescript
fetchSessionEventsPage(
  recordingId: string,
  after: string | null,
): Promise<SessionEventsPage>
```

Use this operation to load one page of the recording's listed session events. It performs a network-only Relay query, normalizes the response, and returns pagination metadata.

### `recordRecordingPlayed`

```typescript
recordRecordingPlayed(sessionId: string): Promise<boolean>
```

Use this operation after a recording play action when the page needs to report consumption to the server. The returned boolean is the GraphQL mutation's `accepted` value.

## Process Flows

### Loading the Timeline

1. The recording page supplies a recording identifier and either `null` or a previously returned cursor.
2. The service requests the selected event types with `first: 500`.
3. Relay executes the query against the configured environment with `network-only` policy.
4. If the session is absent, the service returns an empty `SessionEventsPage`.
5. Otherwise, the service extracts event nodes from connection edges.
6. The service passes the nodes and technician identifier to `toSessionTimelinePage`.
7. The service combines the mapped rows and derived viewers with cursor metadata.
8. The page renders the returned rows and requests another page only when `nextCursor` is non-null.

### Reporting Playback

1. The page calls `recordRecordingPlayed` with the session identifier.
2. The service commits `recordRecordingPlayed(sessionId)` through `commitMutationPromise`.
3. The server returns `accepted`.
4. The service resolves with that value as a boolean.
5. The caller decides whether the report was accepted; no local timeline event is created by this module.

## Dependencies and Boundaries

| Dependency | Role in this module |
| --- | --- |
| `react-relay` | Executes the query and constructs typed GraphQL operations. |
| Relay generated operation types | Type-check the query result and mutation payload. |
| `RemoteSessionEventType` | Supplies the server enum values used by the display filter. |
| `getRelayEnvironment` | Provides the configured Relay environment for network reads. |
| `commitMutationPromise` | Converts the played mutation into a promise-based call. |
| `SessionTimelineEvent` | Describes normalized event rows returned by the timeline mapper. |
| `ViewerAtEnd` | Describes viewers derived from the normalized page. |
| `toSessionTimelinePage` | Converts event nodes and technician identity into page-ready data. |
| `sessionEvents_event` fragment | Defines the event fields required by the session-events presentation layer. |

The service owns orchestration and API shaping, not the definitions of these imported presentation and transport types. Changes to the event fragment or timeline mapper can affect the runtime shape of `SessionTimelineEvent` and `ViewerAtEnd`, while changes to the GraphQL schema can affect Relay-generated operation types and enum members.

## Design Characteristics

- **Server-authoritative data:** timeline pages are always fetched from the network.
- **Display-oriented filtering:** only events designed for the recording page are requested.
- **Cursor-safe pagination:** the service exposes a nullable cursor rather than Relay's full `pageInfo` object.
- **Host-aware viewer derivation:** the technician identifier prevents self-viewing from being counted as an external viewer.
- **Stable empty result:** missing session data becomes an empty page contract.
- **Separated side effect:** playback reporting is an explicit mutation and is not mixed into timeline retrieval.
- **Typed boundary:** generated Relay operation types and explicit return interfaces keep API details from leaking into page callers.

## Source Reference

The implementation is located in [`remote-session-events-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-events-api-service.ts).
