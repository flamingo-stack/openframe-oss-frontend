# Monitoring Live Campaign Types

The Monitoring Live Campaign Types module documents the type contracts and runtime state exposed by the `useLiveCampaign` React hook. The hook coordinates Fleet live-query creation, SockJS-framed WebSocket streaming, result normalization, host-level accounting, timeout handling, and terminal status reporting for monitoring query tests.

The implementation is located in [`use-live-campaign.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/hooks/use-live-campaign.ts).

## Purpose and Scope

Monitoring Live Campaign Types is a type-focused view of a stateful campaign runner. Its contracts allow monitoring screens to:

- Start a SQL query against selected Fleet hosts or the dynamic “All Hosts” label.
- Observe campaign totals, connection state, campaign status, and elapsed-run start time.
- Render successful query rows, host errors, and hosts that returned no rows.
- Cancel a running test and distinguish cancellation, timeout, connection failure, and server-reported completion.
- Resolve display names through the caller’s device registry while retaining Fleet’s name as a fallback.

The module is not a query editor, policy manager, or result-table component. It owns the orchestration boundary between the monitoring UI, the application API, Fleet, and the live WebSocket stream.

## Architectural Position

The hook uses application-owned clients and shared contracts rather than exposing transport details to its callers. Fleet campaign creation is performed through `fleetApiClient`; the Fleet API token is obtained through the application GraphQL endpoint; and streamed rows are represented using the shared `QueryResultRow` contract.

```mermaid
flowchart LR
    MonitoringView["Monitoring UI"] --> LiveHook["useLiveCampaign Hook"]
    LiveHook --> TokenQuery["React Query Token Lookup"]
    TokenQuery --> GraphQL["Application GraphQL API"]
    LiveHook --> FleetHttp["Fleet HTTP Client"]
    FleetHttp --> Campaign["Fleet Live Campaign"]
    LiveHook --> SockJS["SockJS-Framed WebSocket"]
    SockJS --> FleetStream["Fleet Campaign Stream"]
    LiveHook --> SharedTypes["Shared QueryResultRow and Stop Reason Types"]
```

### Runtime Dependencies

| Dependency | Role in the module |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` | Supplies `QueryResultRow`, `TestRunStopReason`, and the shared `useToast` hook. |
| `@tanstack/react-query` | Fetches and indefinitely caches the Fleet API token under `FLEET_API_TOKEN_QUERY_KEY`. |
| `apiClient` | Calls `/api/graphql` to locate the Fleet MDM integration and extract its API key. |
| `fleetApiClient` | Retrieves labels, creates live queries, and supplies the SockJS endpoint. |
| `pluralize` | Produces the campaign-limit toast description. |
| Token-store utilities | Add a bearer access token to the WebSocket URL when bearer authentication mode is active. |

The repository ecosystem identifies `@flamingo-stack/openframe-frontend-core` as an upstream npm dependency. The hook also participates in the repository’s frontend application; it does not publish a separate runtime artifact.

## Type Contracts

### Campaign Error

`CampaignError` describes a host-level failure reported in a result message:

| Field | Type | Meaning |
| --- | --- | --- |
| `host_id` | `number` | Fleet host identifier. |
| `host_display_name` | `string` | Resolved display name used by the UI. |
| `osquery_version` | `string` | Fleet-reported osquery version, when available. |
| `error` | `string` | Error detail, or a compatibility fallback when Fleet does not provide details. |

### Campaign Empty Result

`CampaignEmptyResult` records a host that completed without returning any rows. It contains `host_id` and the resolved `host_display_name`. Empty results are kept separately so the UI can distinguish “responded with no matches” from “failed to execute.”

### Campaign Totals

`CampaignTotals` represents the aggregate counters sent by Fleet:

| Field | Type | Meaning |
| --- | --- | --- |
| `count` | `number` | Total hosts in the campaign target set. |
| `online` | `number` | Hosts currently online according to Fleet. |
| `offline` | `number` | Hosts currently offline according to Fleet. |
| `missing_in_action` | `number` | Hosts Fleet cannot currently account for. |

Missing fields in a totals message are normalized to zero before being stored.

### Campaign Message

`CampaignMessage` is the internal envelope received after SockJS decoding. Its `type` is one of `totals`, `result`, `status`, or `error`. The `data` object is intentionally sparse because each message type supplies a different subset:

- `totals` supplies aggregate host counters.
- `result` supplies an optional host, optional error, and optional row array.
- `status` supplies `pending` or `finished`.
- `error` supplies an error payload at runtime.

This discriminant is used by `handleCampaignMessage` to update only the state relevant to the message.

### Use Live Campaign Options

`UseLiveCampaignOptions` currently exposes one optional callback:

```typescript
hostName?: (host: { id: number; fleetName: string }) => string
```

The callback lets the device registry provide a canonical name, such as a nickname. If it is absent or returns no usable value, the hook uses Fleet’s `display_name`; if Fleet also omits that field, it uses `Unknown`.

### Use Live Campaign Return

The hook returns the following public contract:

| Member | Type | Description |
| --- | --- | --- |
| `startCampaign` | `(sql: string, hostIds: number[]) => Promise<boolean>` | Validates input, creates a Fleet campaign, opens streaming, and reports setup success. |
| `stopCampaign` | `() => void` | User-initiated cancellation. |
| `stopReason` | `TestRunStopReason \| null` | Terminal reason; null while idle or before a run ends. |
| `isRunning` | `boolean` | Whether the hook considers a campaign active. |
| `startedAt` | `Date \| null` | Time at which Fleet campaign creation succeeded and streaming setup began. |
| `results` | `QueryResultRow[]` | Flattened successful rows, each augmented with `host_display_name`. |
| `errors` | `CampaignError[]` | Host-level errors. |
| `emptyResults` | `CampaignEmptyResult[]` | Hosts that returned zero rows. |
| `totals` | `CampaignTotals \| null` | Latest Fleet aggregate counters. |
| `hostsResponded` | `number` | Count of hosts that returned one or more rows. |
| `hostsFailed` | `number` | Count of hosts that returned an error. |
| `connectionState` | `disconnected \| connecting \| connected` | Native WebSocket/SockJS connection state. |
| `campaignStatus` | `'' \| pending \| finished` | Latest campaign status, or empty before a status message arrives. |

## State Model

The hook maintains independent state for transport, campaign lifecycle, result categories, and counters. `stopReason` is deliberately separate from `campaignStatus`: a finished server status means successful completion, while a dropped connection or timeout must not be presented as success.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Connecting: startCampaign succeeds
    Connecting --> Running: SockJS open frame
    Running --> Running: totals or result message
    Running --> Completed: status finished
    Running --> Canceled: stopCampaign
    Running --> TimedOut: five minute timeout
    Running --> Failed: socket closes unexpectedly
    Connecting --> Failed: setup or connection failure
    Completed --> Idle: cleanup
    Canceled --> Idle: cleanup
    TimedOut --> Idle: cleanup
    Failed --> Idle: cleanup
```

The public `campaignStatus` may be `pending` while `isRunning` is true and becomes `finished` in every terminal transition handled by `finishCampaign`. The hook does not expose a separate public “idle” status; an empty campaign status and `isRunning === false` represent the pre-run state.

## Campaign Start Flow

`startCampaign` performs validation before mutating the active run:

1. Reject blank SQL and show a destructive toast.
2. Reject a missing Fleet API token and show a retry message.
3. Clear prior results, counters, connection state, timestamps, and stop reason.
4. Build target selection from explicit `hostIds`, or resolve the cached dynamic All Hosts label when no hosts were supplied.
5. Call `fleetApiClient.runLiveQuery` with the SQL, a null query ID, and the selected hosts, labels, and teams.
6. Store the returned campaign ID, mark the run as started, and record `startedAt`.
7. Convert the Fleet SockJS HTTP URL to a WebSocket URL.
8. Add a URL-encoded development bearer token when bearer authentication mode is enabled.
9. Open the native WebSocket and install frame, error, close, and timeout handlers.
10. Return `true` once campaign creation and socket setup have been initiated. A later stream failure is reported through state and `stopReason`, not through a rejected promise.

```mermaid
flowchart TD
    Start["startCampaign SQL and host IDs"] --> ValidateSQL{"SQL present?"}
    ValidateSQL -->|"No"| RejectSQL["Toast validation error"]
    ValidateSQL -->|"Yes"| ValidateToken{"Fleet token available?"}
    ValidateToken -->|"No"| RejectToken["Toast token error"]
    ValidateToken -->|"Yes"| Reset["Reset previous run state"]
    Reset --> SelectTargets{"Host IDs supplied?"}
    SelectTargets -->|"Yes"| ExplicitHosts["Use explicit host selection"]
    SelectTargets -->|"No"| AllHosts["Resolve cached All Hosts label"]
    ExplicitHosts --> Create["Create Fleet live campaign"]
    AllHosts --> Create
    Create --> CampaignOK{"Campaign created?"}
    CampaignOK -->|"No"| SetupFailure["Finish with error and toast"]
    CampaignOK -->|"Yes"| OpenSocket["Open SockJS-framed WebSocket"]
    OpenSocket --> ReturnTrue["Return true"]
```

## Streaming Protocol

The native WebSocket carries SockJS frames. The parser examines the first character of each raw frame:

| Prefix | Frame | Behavior |
| --- | --- | --- |
| `o` | Open | Mark the connection connected, authenticate, and select the campaign. |
| `a` | Array data | Parse each nested JSON string as a `CampaignMessage`. |
| `h` | Heartbeat | Ignore while keeping the connection alive. |
| `c` | Close | Parse close information when possible and close the socket. |
| Other or malformed input | Invalid | Ignore by returning null from the parser. |

Before parsing, the hook drops a raw frame if it exactly matches the previous frame. This prevents duplicate processing of repeated transport data. After the SockJS open frame, it sends two encoded messages in order:

1. An `auth` message containing the Fleet API token.
2. A `select_campaign` message containing the created campaign ID.

```mermaid
sequenceDiagram
    participant View as Monitoring UI
    participant Hook as useLiveCampaign
    participant Fleet as Fleet HTTP API
    participant Socket as SockJS WebSocket

    View->>Hook: startCampaign(sql, hostIds)
    Hook->>Fleet: runLiveQuery(query, selected)
    Fleet-->>Hook: campaign ID
    Hook->>Socket: Open WebSocket
    Socket-->>Hook: o open frame
    Hook->>Socket: auth with Fleet token
    Hook->>Socket: select_campaign with campaign ID
    Socket-->>Hook: a data frame
    Hook->>Hook: Parse and dispatch messages
    Hook-->>View: Update totals, rows, errors, and status
    Socket-->>Hook: a status finished frame
    Hook-->>View: Set completed stop reason
```

## Message Handling and Result Semantics

### Totals Messages

A totals message replaces the previous `totals` value. Every counter uses zero as its default, so consumers can render a complete object even when Fleet omits an individual counter.

### Result Messages

A result message follows one of two paths:

- If `data.error` is non-null, the hook appends a `CampaignError`, increments `hostsFailed`, and does not add result rows.
- Otherwise, it maps each returned row into a `QueryResultRow` and adds `host_display_name` to the row. A host with no rows is also appended to `emptyResults`; a host with one or more rows increments `hostsResponded`.

The hook preserves arrival order by appending to each array. It does not deduplicate individual rows, merge rows by host, or sort the result set.

### Status Messages

A `pending` status updates `campaignStatus` while the run continues. A `finished` status invokes `finishCampaign('completed')`, which closes the transport and publishes a terminal completed state.

### Error Messages

An error message produces a destructive toast. It does not itself invoke `finishCampaign`; the transport may continue unless a timeout, close event, or another terminal path ends the run.

## Limits, Timeouts, and Terminal Reasons

Two constants bound a run:

- `CAMPAIGN_LIMIT` is `250,000`. The hook counts successful result rows plus host errors and stops when the combined count reaches the limit.
- `CAMPAIGN_TIMEOUT_MS` is five minutes. If the same campaign is still active when the timer fires, the hook shows a timeout toast and finishes with `timeout`.

All terminal paths use `finishCampaign` so cleanup and state transitions remain consistent:

| Event | Stop reason | UI interpretation |
| --- | --- | --- |
| Fleet sends `status: finished` | `completed` | Normal server-reported completion. |
| User presses cancel | `canceled` | Intentional user stop. |
| Five-minute timer fires | `timeout` | The campaign exceeded its allowed run time. |
| Setup exception or unexpected socket close | `error` | The outcome is unknown or setup failed. |

Cleanup clears the timeout, closes the WebSocket, resets frame and response counters, and clears the campaign ID. The close handler checks the campaign ID before reporting an error, which prevents a socket closed during normal cleanup from being mistaken for an unexpected failure.

## Authentication and Target Selection

The Fleet API token is loaded with a GraphQL query for the `fleetmdm` integrated tool. The query searches by tool type and accepts either `FLEET_MDM` or the `fleetmdm-server` identifier. React Query uses an infinite stale time, so the token lookup is reused for the lifetime of the client cache.

When the caller supplies host IDs, the hook sends them as `selected.hosts` and leaves labels and teams empty. When no host IDs are supplied, it performs one label lookup and caches the first dynamic label whose name contains `all`, case-insensitively. Failure to find that label aborts campaign creation.

Authentication has two layers:

- The Fleet token is sent in the SockJS `auth` message after the server’s open frame.
- In bearer authentication mode, the application access token is also appended to the WebSocket URL as an encoded `authorization` query parameter.

## Integration Guidance

A monitoring screen using this module should:

1. Disable or guard the start action while a run is active.
2. Render `connectionState` separately from `campaignStatus`; a connected socket does not mean the campaign has finished.
3. Render `errors` and `emptyResults` as distinct outcomes.
4. Use `hostsResponded` and `hostsFailed` for host-level progress, and `results.length` for row-level output.
5. Treat any non-null `stopReason` as terminal context and avoid inferring success from `campaignStatus` alone.
6. Provide `hostName` when the application has a canonical device name that should take precedence over Fleet’s display name.
7. Clear or replace previous results only by starting a new campaign; the hook performs that reset at the beginning of `startCampaign`.

## Operational Considerations

- The hook is client-only and depends on browser `WebSocket` behavior.
- Unmounting the owning component closes the socket and cancels the timeout.
- State updates are guarded by `isMountedRef`, preventing updates after unmount.
- The module-level All Hosts label cache is shared by hook instances in the browser session. It is not invalidated by this hook.
- A host returning an empty row array is not counted in `hostsResponded`; consumers should use `emptyResults` when presenting complete host coverage.
- The campaign limit is row-oriented for successful responses but error-oriented for failed responses, because each host error increments the same combined limit counter.
- WebSocket error events show a toast, while the close event determines the terminal state when the server has not already reported completion.

## Related Monitoring Contracts

The module’s direct neighboring contracts include monitoring check mutations, query creation and update data, policy operations, and device-row representations. Those contracts are listed in the broader module tree, but no additional documentation files are generated by this module run. Refer to the corresponding source modules for their authoritative definitions rather than relying on inferred links.

## Source Reference

- [`apps/web/src/app/(app)/monitoring/hooks/use-live-campaign.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/hooks/use-live-campaign.ts)
