# Fleet Api Client

The Fleet Api Client module is the web application's typed transport boundary for Fleet MDM. It builds tenant-aware Fleet HTTP and WebSocket URLs, delegates requests to the shared API client, and exposes operations for policies, queries, hosts, assignments, teams, labels, counts, and packs.

Source: [Fleet API client implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/fleet-api-client.ts)

## Purpose And Scope

Fleet Api Client centralizes Fleet-specific transport behavior for device and monitoring features. It is responsible for:

- Resolving Fleet's HTTP and WebSocket proxy bases from the current tenant host.
- Normalizing relative and absolute Fleet paths.
- Encoding query parameters and JSON request bodies.
- Providing typed resource methods and shared response envelopes.
- Generating a SockJS-compatible URL for Fleet query results.

It does not own UI state, caching, polling, policy evaluation, query result processing, or WebSocket lifecycle management.

## Architecture Overview

```mermaid
flowchart TD
    Features["Devices and Monitoring Features"] --> Fleet["Fleet Api Client"]
    Runtime["Runtime Tenant Configuration"] --> Fleet
    Fleet --> Urls["Fleet URL Construction"]
    Fleet --> Shared["Shared API Client"]
    Shared --> Auth["Authentication and Session Gates"]
    Shared --> Fetch["Browser Fetch"]
    Fetch --> Server["Fleet MDM Server"]
    Fleet --> Socket["WebSocket Result URL"]
    Socket --> Server
```

`FleetApiClient` is instantiated once as `fleetApiClient`. Every HTTP method delegates to `apiClient`, so authentication, session coordination, timeout handling, token refresh, JSON parsing, and error normalization remain consistent with the rest of the application.

## URL Construction And Request Flow

The constructor reads `runtimeEnv.tenantHostUrl()` and derives these bases:

- HTTP: `tenantHost/tools/fleetmdm-server`
- WebSocket: `tenantHost/ws/tools/fleetmdm-server`

If no tenant host is configured, the bases are relative paths. The shared API client can then apply its own tenant and authentication behavior. `buildFleetUrl` leaves absolute `http` and `https` URLs unchanged; all other paths receive a leading slash before being appended to the HTTP base.

```mermaid
sequenceDiagram
    participant Caller as "Feature Caller"
    participant Fleet as "Fleet Api Client"
    participant Shared as "Shared API Client"
    participant Server as "Fleet Server"
    Caller->>Fleet: "Invoke resource method"
    Fleet->>Fleet: "Build path and serialize parameters"
    Fleet->>Shared: "Delegate request"
    Shared->>Shared: "Apply gates, headers, and auth"
    Shared->>Server: "Send HTTP request"
    Server-->>Shared: "JSON response or error"
    Shared-->>Fleet: "ApiResponse<T>"
    Fleet-->>Caller: "Typed result"
```

## Public Types

### PolicyHost

`PolicyHost` is the compact assignment representation returned by policy and query host endpoints.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `number` | Fleet host identifier. |
| `hostname` | `string` | Hostname displayed in an assignment list. |

### FleetLabel

`FleetLabel` describes a Fleet label.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `number` | Label identifier. |
| `name` | `string` | Label name. |
| `description` | `string` | Label description. |
| `label_type` | `string` | Fleet label type. |
| `label_membership_type` | `string` | Fleet membership behavior. |

### Host

`Host` is the list-oriented host shape returned by `getHosts`. It contains identity, platform, state, network, hardware, and lifecycle data.

| Group | Fields |
| --- | --- |
| Identity | `id`, `uuid`, `hostname`, `computer_name`, `display_name` |
| Platform | `platform`, `os_version`, `agent_version` |
| State | `status`, `seen_time`, `last_seen` |
| Network and hardware | `primary_ip`, `hardware_model`, `hardware_serial` |
| Lifecycle | `created_at`, `updated_at` |

The optional fields are `agent_version`, `last_seen`, `created_at`, and `updated_at`. The detail method `getHost` returns `FleetHostResponse`, whose payload is shaped as `{ host: FleetHost }` by the devices feature types. List and detail payloads should not be assumed to be identical.

### ApiResponse

All methods return `ApiResponse<T>` from the shared API client:

| Field | Meaning |
| --- | --- |
| `ok` | Whether the operation succeeded. |
| `status` | HTTP status, or `0` for network, timeout, or cancellation failures. |
| `data` | Parsed response body when available. |
| `error` | Normalized error message when the operation fails. |

The module also re-exports `ApiRequestOptions`, `ApiResponse`, `Policy`, `Query`, `QueryReportParams`, and `QueryReportResponse` for consumers of its public API.

## Generic HTTP Methods

| Method | Behavior |
| --- | --- |
| `request(path, options)` | Builds the Fleet URL and delegates to `apiClient.request`. |
| `get(path, options)` | Sends a `GET`. |
| `post(path, body, options)` | Sends a `POST` with a JSON body when the body is truthy. |
| `put(path, body, options)` | Sends a `PUT` with a JSON body when the body is truthy. |
| `patch(path, body, options)` | Sends a `PATCH` with a JSON body when the body is truthy. |
| `delete(path, options)` | Sends a `DELETE`. |

`ApiRequestOptions` includes standard request initialization fields plus shared controls for authentication, session gating, headers, and timeouts.

## Policy Operations

Policy resource methods use the latest Fleet API. Policy host assignments and policy counts use version one endpoints.

| Method | Endpoint | Result |
| --- | --- | --- |
| `getPolicies(params)` | `GET /api/latest/fleet/policies` | `{ policies: Policy[] }` |
| `getPolicy(policyId)` | `GET /api/latest/fleet/policies/{policyId}` | `{ policy: Policy }` |
| `createPolicy(policyData)` | `POST /api/latest/fleet/policies` | `{ policy: Policy }` |
| `updatePolicy(policyId, policyData)` | `PATCH /api/latest/fleet/policies/{policyId}` | `{ policy: Policy }` |
| `deletePolicy(policyId)` | `POST /api/latest/fleet/policies/delete` | Sends `{ ids: [policyId] }`. |
| `runPolicyOnHost(policyId, hostId)` | `POST /api/latest/fleet/policies/{policyId}/run` | Untyped execution response. |
| `getPoliciesCount(params)` | `GET /api/v1/fleet/policies/count` | `{ count: number }` |

Policy listing accepts `team_id` and `query`. Creation and update support name, SQL query, description, resolution, team, platform, criticality, and calendar-event settings. Update data is partial.

## Policy Host Assignments

| Method | Endpoint | Request or result |
| --- | --- | --- |
| `getPolicyHosts(policyId, params)` | `GET /api/v1/fleet/policies/{policyId}/hosts` | Paged `{ hosts, meta }`. |
| `addHostsToPolicy(policyId, hostIds)` | `POST /api/v1/fleet/policies/{policyId}/hosts` | Sends `{ host_ids }`; returns `{ added }`. |
| `removeHostsFromPolicy(policyId, hostIds)` | `DELETE /api/v1/fleet/policies/{policyId}/hosts` | Sends `{ host_ids }`; returns `{ removed }`. |
| `replacePolicyHosts(policyId, hostIds)` | `PUT /api/v1/fleet/policies/{policyId}/hosts` | Replaces the assignment set. |

`getPolicyHosts` supports `page` and `per_page`. Its metadata reports whether previous or next results exist.

## Query Operations

Queries are reusable osquery definitions and use the latest Fleet API.

| Method | Endpoint | Result |
| --- | --- | --- |
| `getQueries(params)` | `GET /api/latest/fleet/queries` | `{ queries: Query[] }` |
| `getQuery(queryId)` | `GET /api/latest/fleet/queries/{queryId}` | `Query` |
| `createQuery(queryData)` | `POST /api/latest/fleet/queries` | `Query` |
| `updateQuery(queryId, queryData)` | `PATCH /api/latest/fleet/queries/{queryId}` | `Query` |
| `deleteQuery(queryId)` | `DELETE /api/latest/fleet/queries/id/{queryId}` | Empty response. |
| `runQuery(queryId, params)` | `POST /api/latest/fleet/queries/{queryId}/run` | Untyped execution response. |
| `runLiveQuery(params)` | `POST /api/latest/fleet/queries/run` | Campaign identity and timestamps. |
| `getQueryReport(queryId, params)` | `GET /api/latest/fleet/queries/{queryId}/report` | `QueryReportResponse` |
| `getQueriesCount(params)` | `GET /api/latest/fleet/queries` with `per_page=1` | `{ count: number }` |

Query listing supports team and text filters, ordering, page size, and page number. The implementation checks `page !== undefined`, preserving page zero instead of silently falling back to Fleet's default page.

### Query Execution Modes

`runQuery` starts a saved query for optional host, label, or team selections. `runLiveQuery` accepts SQL text and a `selected` object containing host, label, and team identifiers. It may also reference an existing query identifier.

`getQueryReport` supports ordering and returns a query identifier, a clipping indicator, and result rows. The result-row shape is provided by the imported monitoring query types.

## Query Host Assignments

| Method | Endpoint | Request or result |
| --- | --- | --- |
| `getQueryHosts(queryId, params)` | `GET /api/v1/fleet/queries/{queryId}/hosts` | Paged `{ hosts, meta }`. |
| `addHostsToQuery(queryId, hostIds)` | `POST /api/v1/fleet/queries/{queryId}/hosts` | Sends `{ host_ids }`; returns `{ added }`. |
| `removeHostsFromQuery(queryId, hostIds)` | `DELETE /api/v1/fleet/queries/{queryId}/hosts` | Sends `{ host_ids }`; returns `{ removed }`. |
| `replaceQueryHosts(queryId, hostIds)` | `PUT /api/v1/fleet/queries/{queryId}/hosts` | Replaces the assignment set. |

## Host Operations

| Method | Endpoint | Result or behavior |
| --- | --- | --- |
| `getHosts(params)` | `GET /api/latest/fleet/hosts` | `{ hosts: Host[] }` |
| `getHost(hostId, options)` | `GET /api/latest/fleet/hosts/{hostId}` | `FleetHostResponse` |
| `getHostPolicies(hostId)` | `GET /api/latest/fleet/hosts/{hostId}/policies` | `Policy[]` |
| `getHostQueries(hostId)` | `GET /api/latest/fleet/hosts/{hostId}/queries` | `HostQueriesResponse` |
| `getHostsCount(params)` | `GET /api/v1/fleet/hosts/count` | `{ count: number }` |

Host listing supports filters for team, text, status, policy, policy response, ordering, pagination, `disable_failing_policies`, and `device_mapping`.

`getHost` supports `excludeSoftware`. When enabled, it adds `exclude_software=true`, omitting installed software and nested CVE data from the detail payload. This reduces both response size and Fleet's work for a request whose consumer does not need software inventory.

## Teams, Labels, And Packs

### Teams

- `getTeams` calls `GET /api/latest/fleet/teams` and returns an untyped array.
- `getTeam(teamId)` calls `GET /api/latest/fleet/teams/{teamId}` and returns an untyped object.

Team responses remain `unknown` because this module does not define a stable team model.

### Labels

- `getLabels` calls `GET /api/latest/fleet/labels` and returns `{ labels: FleetLabel[] }`.
- `getLabel(labelId)` calls `GET /api/latest/fleet/labels/{labelId}` and returns `{ label: FleetLabel }`.
- `createLabel(data)` calls `POST /api/latest/fleet/labels` with a name and description.
- `deleteLabel(id)` calls `DELETE /api/latest/fleet/labels/id/{id}`.

### Packs

- `getPacks` calls `GET /api/latest/fleet/packs` and returns an untyped array.
- `getPack(packId)` calls `GET /api/latest/fleet/packs/{packId}` and returns an untyped object.

## Counts And Pagination

The module uses two count strategies:

1. Policies and hosts call dedicated version-one count endpoints.
2. Queries call the list endpoint with `per_page=1`, read its top-level `count`, and fall back to the returned query-array length if `count` is absent.

If the query count request fails, the method preserves the original status and error in a failed `ApiResponse`. Most optional numeric filters use truthiness checks, so callers should use positive identifiers and page sizes. Assignment pagination and query page selection use explicit `undefined` checks where zero is meaningful.

## WebSocket Result URL

`getBaseUrl` returns the HTTP Fleet base and `getWsBaseUrl` returns the WebSocket base. `getSockJsUrl` produces this path shape:

```text
/ws/tools/fleetmdm-server/api/v1/fleet/results/{serverId}/{sessionId}/websocket
```

The server identifier is an unbiased random integer from zero through 998, formatted as three digits. Rejection sampling avoids modulo bias. The session identifier uses browser cryptographic randomness, base-36 encoding, padding, and an eight-character limit.

```mermaid
flowchart TD
    Start["Request live result URL"] --> ServerId["Generate unbiased server identifier"]
    ServerId --> SessionId["Generate cryptographic session identifier"]
    SessionId --> Compose["Compose Fleet WebSocket path"]
    Compose --> Consumer["Caller opens the result connection"]
```

The method only generates an address. It does not open a socket, authenticate a socket, or consume result messages.

## Error And Authentication Behavior

Fleet Api Client inherits the shared API client's request pipeline. The delegated client:

- Adds JSON and client-identity headers.
- Includes cookies and, where configured, bearer authentication.
- Waits for session and subscription gates unless request options opt out.
- Refreshes an expired token once and retries the request.
- Distinguishes transient refresh failures from authentication failures.
- Converts HTTP, timeout, cancellation, and network failures into `ApiResponse` values.
- Parses JSON when the response declares a JSON content type.

Callers should inspect `ok` before using `data`. A status of `0` indicates a transport-level failure rather than an HTTP response. Ordinary Fleet HTTP failures are returned as response objects rather than thrown by this module.

## Typical Usage

```typescript
import { fleetApiClient } from '@/lib/fleet-api-client';

const response = await fleetApiClient.getHosts({
  status: 'online',
  policy_response: 'failing',
  page: 0,
});

if (!response.ok) {
  console.error(response.error);
} else {
  console.log(response.data?.hosts);
}
```

For writes, use a resource-specific method such as `createPolicy` or `addHostsToQuery`, or pass a JSON-serializable body to a generic HTTP method.

## Component Responsibilities

```mermaid
classDiagram
    class FleetApiClient {
        -string baseUrl
        -string wsBaseUrl
        +request(path, options)
        +get(path, options)
        +post(path, body, options)
        +put(path, body, options)
        +patch(path, body, options)
        +delete(path, options)
        +getPolicies(params)
        +getQueries(params)
        +getHosts(params)
        +getSockJsUrl()
    }
    class ApiClient {
        +request(path, options)
        +get(path, options)
        +post(path, body, options)
        +put(path, body, options)
        +patch(path, body, options)
        +delete(path, options)
    }
    class RuntimeEnvironment {
        +tenantHostUrl()
    }
    FleetApiClient --> ApiClient : delegates HTTP requests
    FleetApiClient --> RuntimeEnvironment : reads tenant host
    FleetApiClient ..> PolicyHost : returns assignments
    FleetApiClient ..> FleetLabel : returns labels
    FleetApiClient ..> Host : returns host lists
```

This division keeps Fleet resource semantics in Fleet Api Client while leaving authentication, session coordination, and low-level fetch concerns in the shared API client.

## Maintenance Guidance

When extending this module:

1. Keep Fleet path construction inside `FleetApiClient` so callers do not duplicate tenant and proxy prefixes.
2. Reuse `ApiResponse<T>` and `apiClient`; do not add independent authentication or refresh logic.
3. Add or import a response type when a payload is stable. Use `unknown` only for intentionally unmodeled payloads.
4. Preserve explicit `undefined` checks for pagination values where zero is meaningful.
5. Document API-version differences because the module currently uses both `api/latest` and `api/v1` routes.
6. Keep heavy host detail data opt-in where possible by using `excludeSoftware` for summary views.
7. Keep URL generation separate from socket lifecycle management.

## Limitations And Assumptions

- Team, pack, and some execution responses are intentionally untyped.
- The browser must provide `crypto.getRandomValues` for SockJS URL generation.
- The client does not cache responses or coordinate concurrent resource operations.
- Compatibility depends on Fleet accepting the documented version-one and latest endpoint forms.
- Callers must explicitly handle failed response objects.

## Summary

Fleet Api Client provides one tenant-aware, authenticated boundary for Fleet MDM traffic. It covers the operational lifecycle of policies, queries, hosts, assignments, labels, teams, packs, counts, and live-query result URLs while relying on the shared API client for consistent authentication and failure semantics.