# Device Hooks

The Device Hooks module is the client-side orchestration layer for device inventory, device details, device lifecycle actions, installation, logging, remote access, file management, and session recordings. It lives under `apps/web/src/app/(app)/devices/hooks` and exposes React hooks and supporting contracts to the Devices pages, device detail views, pickers, troubleshooting surfaces, and remote-session UI.

The module coordinates three data and transport styles:

- **Relay** for normalized GraphQL device records, paginated device lists, mutations, and directory gating.
- **TanStack Query** for imperative API reads, cursor walks, mutations, polling, cache invalidation, and data that is consumed as lookup state rather than rendered as a Relay connection.
- **NATS and MeshCentral transports** for remote-access decisions, live session events, remote screen streams, device file operations, and session chat.

The module does not represent a single backend service. It composes the shared device graph with Fleet MDM, MeshCentral, installer endpoints, remote-session services, and shared frontend-core hooks.

## Module Responsibilities

| Area | Main Hooks | Responsibility |
| --- | --- | --- |
| Fleet reads | `useDevices`, `useDeviceList`, `useAllDevices`, `useDeviceDetails` | Read bounded pages, picker options, the complete fleet, or an enriched device record. |
| URL and filter state | `useDevicesUrlParams`, `useDeviceLogFilters`, `useDeferredLogList` | Keep search, status, organization, tag, sort, time-window, and log state synchronized with the URL without over-fetching. |
| Device lifecycle | `useDeviceActions`, `useClearPrimaryUser` | Delete, force-delete, rename, and clear a device's primary user. |
| Enrollment | `useInstallCommand`, `useInstallerFiles` | Build safe enrollment commands and manage downloadable installers and public installer links. |
| Device logs | `useDeviceLogFilters`, `useDeferredLogList`, `useDeviceLogsLiveTail` | Build log filters, debounce expensive scans, and refresh the visible head of a log list. |
| Remote file management | `useMeshFileManager` | Connect to a MeshCentral file manager and expose navigation, transfer, search, clipboard, and selection actions. |
| Remote access | `useRemoteAccessApproval`, `useRemoteSession`, `useRemoteSessionWatch` | Request consent, follow session lifecycle, watch a live screen, and handle viewer updates. |
| Remote chat and recordings | `useRemoteSessionChat`, `useSessionRecordings`, `useTenantSessionRows`, `useTenantSessionFilterOptions` | Stream session chat, track unread end-user messages, manage recordings, and merge live sessions into tenant-wide rows. |
| Supporting lookups and gates | `useDeviceOrganizations`, `useHasOrganizations`, `useDirectoryGate` | Supply organization options and determine whether customer-directory features are available. |

## Architecture Overview

```mermaid
flowchart LR
    UI["Device Pages and Dialogs"] --> Hooks["Device Hooks"]
    Hooks --> Relay["Relay GraphQL Store"]
    Hooks --> Query["TanStack Query Cache"]
    Hooks --> Gateway["Tenant API Gateway"]
    Hooks --> Nats["NATS Notification Subjects"]
    Hooks --> Mesh["MeshCentral Relays"]
    Gateway --> Fleet["Fleet MDM"]
    Gateway --> Sessions["Remote Session Services"]
    Gateway --> Installer["Installer Services"]
    Relay --> DeviceStore["Normalized Machine Records"]
    Query --> DeviceCache["Device and Session Query Keys"]
```

## Data Flow And Cache Boundaries

A device can enter the module through several paths. The primary list and picker paths use Relay's normalized `Machine` records. Detail and whole-fleet paths use TanStack Query because they combine multiple services or need a cursor walk. Mutations deliberately update or invalidate both stores where necessary.

```mermaid
flowchart TD
    Filter["URL Filters and Page State"] --> ListQuery["Relay Device List Query"]
    ListQuery --> Machine["Machine Records"]
    Machine --> ListRows["Device List Rows"]
    Filter --> PickerQuery["Bounded Picker Query"]
    PickerQuery --> Machine
    DetailKey["Device Id and Permission Gates"] --> DetailQuery["TanStack Detail Query"]
    DetailQuery --> Node["GraphQL Device Node"]
    DetailQuery --> FleetData["Fleet Host Data"]
    DetailQuery --> MeshData["MeshCentral Device Info"]
    Node --> Mapper["createDevice"]
    FleetData --> Mapper
    MeshData --> Mapper
    Mapper --> DetailView["Unified Device Detail"]
    Mutation["Device Mutation"] --> Invalidate["Invalidate Device Queries"]
    Invalidate --> DeviceCache["Lists, Details, Pickers, Counters"]
    Mutation --> Machine
```

## Device Inventory Reads

### `useDevices`

[`useDevices`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-devices.ts) reads one page of the main Devices list, customer-device tabs, or Trash. It accepts a `DeviceFilterInput`, search text, a device sort, and cursor variables. The query selects the shared device fragment plus list-specific directory fields, unread notification counts, and the outdated-client flag.

Important behavior:

- The hook suspends during the initial read and variable changes.
- Cursor variables are passed directly to GraphQL so a URL-linked page is reproduced exactly.
- `useDeviceEpoch` and `useRetryKey` participate in the Relay `fetchKey`; a mutation or retry therefore rereads the page instead of relying on a stale in-place row.
- The result includes `devices`, `filteredCount`, `pageInfo`, `rowCount`, and a silent `refetch` function.
- `directoryListedMachineToDevice` maps the normalized records to the view model used by list rows.

### `useDeviceList`

[`useDeviceList`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-list.ts) is a bounded picker query. It defaults to `DEVICE_LIST_LIMIT` of 100 and returns `devices` plus `filteredCount`. It is intended for assignment and run/test-script pickers, not for browsing the complete fleet.

The caller controls whether the hook is mounted. Because the hook suspends and has no `enabled` option, modal and picker components should place it under a Suspense boundary only while the picker is open.

### `useAllDevices`

[`useAllDevices`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-all-devices.ts) walks all device pages with `fetchAllDevices` and stores the resulting lookup through TanStack Query. It is designed for monitoring tables that need every device keyed by Fleet host id, rather than a user-facing page of rows. The underlying fetch still executes the Relay document, so returned machines can land in the normalized Relay store.

The hook supports an optional device filter and `enabled` flag, uses a 30-second stale time, and returns an empty array while data is unavailable.

### `useDeviceDetails`

[`useDeviceDetails`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-details.ts) reads and composes the device detail record. `fetchDeviceDetails` performs these steps:

1. Fetch the primary GraphQL node and unsupported-tool information in parallel.
2. Decide whether Fleet MDM can be read based on tool state, support, permissions, and the `fleet` option.
3. Fetch Fleet host data when a valid numeric Fleet host id is available.
4. Fetch MeshCentral device information only for a live MeshCentral connection and when the `mesh` option is allowed.
5. Map all sources through `createDevice` into the unified `Device` model.

`createDevice` normalizes hardware, memory, storage, network addresses, operating-system fields, installed software, batteries, policies, users, organizations, tags, tool connections, Fleet labels, policy counts, geolocation, end-user emails, and reference ids. It filters private addresses when deriving the public IP and preserves source information such as `ok`, `error`, `skipped-pending`, `skipped-disconnected`, `skipped-unsupported`, or `skipped-no-access`.

The hook uses permission gates to decide whether Fleet and MeshCentral reads are allowed. It preserves previously loaded data during refreshes, distinguishes an initial error from a refresh error, retries refused reads through `retryUnlessRefused`, and polls every five seconds while a device is still connecting, then every ten seconds when stable.

## URL State, Filtering, And Pagination

### `useDevicesUrlParams`

[`useDevicesUrlParams`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-devices-url-params.ts) is the shared URL state model for the Devices list, Trash, and customer-device tabs. Its schema includes search, statuses, connectivity, agent version, operating-system types, organizations, directory user links, directory sources, tags, sort, and view mode.

The hook:

- Debounces server-side search by 500 milliseconds.
- Converts tag selections from `key:value` display values to API tag values.
- Applies status scope rules so a status that is not offered by a surface cannot silently narrow that surface.
- Separates explicit status selections from default query statuses.
- Builds the main filters and the related outdated-client facet filters.
- Resets cursor keys in the same URL write when narrowing changes.
- Keeps table and tile view changes independent from cursor resets.
- Provides filter handlers, tag removal, clear-all behavior, and a parsed sort.

### `useDeviceLogFilters`

[`useDeviceLogFilters`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-log-filters.ts) owns the log search, log levels, time presets, custom dates, URL serialization, and query filter construction. It deliberately namespaces parameters under `log*` so a device log table cannot collide with another table on the same page.

The hook distinguishes the user's pending intent from the committed URL. This lets filter controls update immediately while the list retains its current rows until the next query completes. Search waits 500 milliseconds before writing to the URL because each search can scan a complete Loki time window. A reset writes all log defaults in one URL update.

The returned `filter` contains time bounds and optional level, inclusion, and exclusion terms. `anchor` fixes the meaning of relative windows for one list visit. A closed custom range sets `rangeClosed`, preventing a live tail from requesting data that cannot grow.

### `useDeferredLogList`

[`useDeferredLogList`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-deferred-log-list.ts) adds a stable identity and a 300-millisecond debounce to a log list. Multiple rapid filter changes become one request. It returns the last stable list during the wait and marks the result pending both while waiting and while the deferred query is in flight.

### `useGridInfiniteScroll`

[`useGridInfiniteScroll`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-grid-infinite-scroll.ts) observes a sentinel with a 200-pixel root margin. It requests the next page only when enabled, another page exists, and no page fetch is already in progress.

## Device Mutations And Enrollment

### `useDeviceActions`

[`useDeviceActions`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-actions.ts) exposes three device actions:

- `deleteDevice` posts to `/api/force/client/uninstall`, moving the device to pending deletion. The agent uninstalls the next time it comes online.
- `forceDeleteDevice` patches `/api/devices/{deviceId}` with `DELETED`, leaving a read-only record in Trash without waiting for agent uninstall.
- `updateNickname` commits a Relay mutation and clears the nickname when the trimmed value is empty.

All successful mutations invalidate the device query registry so lists, details, pickers, facets, and counters converge. Relay's mutation payload also updates normalized machine records for Relay-fed surfaces. The hook reports operation state and converts failures into destructive toasts. Delete helpers resolve to `true` or `false` so confirmation dialogs can close without treating an already-toasted failure as an unhandled rejection.

### `useClearPrimaryUser`

[`useClearPrimaryUser`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-clear-primary-user.ts) commits `clearMachinePrimaryUser`. On success it refreshes the affected profile when the caller knows the person id and marks the directory user list as changed. User errors are converted to a presentation message; transport errors use the shared Relay error formatter.

### `useInstallCommand`

[`useInstallCommand`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-install-command.ts) builds the enrollment and registration commands for a selected organization and operating system. It adds tags, remote-access mode arguments, the tenant host, registration secret, log key, machine id, and optionally the current user id.

The hook is hydration-safe:

- Browser commands use the current tenant host.
- Native shells use the configured tenant host rather than the shell's `localhost` origin.
- The server snapshot is stable and corrected after hydration.
- Commands are not considered ready until the registration secret is loaded.
- Placeholder values preserve command-box geometry while the secret is loading but are never exposed as usable commands.
- Reinstall commands omit `userId` so the device keeps its existing association.

It returns install and register commands, loading placeholders, secret status, a retry action, a native `AgentInstallRequest`, and a machine-id rotation function.

### `useInstallerFiles`

[`useInstallerFiles`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-installer-files.ts) manages customer-scoped installer artifacts:

- `useActiveInstallerFiles` reads the count of working files and links.
- `useDownloadInstaller` downloads a fresh platform-specific installer as a blob and saves it locally.
- `useCreateInstallerLink` creates a new public install link.
- `useRevokeAllInstallerFiles` invalidates all files and links for the customer without changing enrolled devices.

Each create operation generates a fresh install code. Responses are validated for a file name or link before being accepted, unavailable-tenant errors are forwarded to the caller, and active-file counts are invalidated after every settled mutation.

## Device Logs And Live Refresh

### `useDeviceLogsLiveTail`

[`useDeviceLogsLiveTail`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-logs-live-tail.ts) reloads the head of a log list at the configured interval when the list is enabled, at the top, visible, and subscription access is open. It allows one request at a time. A failed reload retries after 30 seconds, and the returned `failed` flag applies only to the active list identity.

The hook pauses while the document is hidden and resumes immediately when visibility returns. It unsubscribes the active request and removes the visibility listener during cleanup.

## Organizations And Directory Availability

### `useDeviceOrganizations` And `useHasOrganizations`

[`useDeviceOrganizations`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-device-organizations.ts) queries up to the requested number of organizations through `/api/graphql`, then maps nodes into dropdown options with image metadata. It uses Suspense and an `organizations/options` query key so organization cache invalidation is shared with other organization surfaces.

[`useHasOrganizations`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-has-organizations.ts) performs the smaller existence query used by the Devices empty state. While loading, its result is undefined, preventing an incorrect no-customer flash. When no organization exists, the Devices page can disable enrollment and direct the user to create a customer first.

### `useDirectoryGate`

[`useDirectoryGate`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-directory-gate.ts) determines whether directory-backed customer data should appear on device surfaces. It requires SaaS mode, the tenant-management phase-two gate, the cloud-tenant view permission, and at least one directory connection whose last sync status is `SUCCESS` or `ERROR`.

The gate distinguishes a loading answer, an off answer, and a counted answer. A failed count is treated as off so directory failure does not remove the device's local-account functionality or break the page.

## MeshCentral File Management

[`useMeshFileManager`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-mesh-file-manager.ts) adapts `MeshCentralFileManager` and `MeshControlClient` to a React state interface. It creates one active manager per device and connection mode, which protects against duplicate initialization under React Strict Mode.

The hook exposes:

- Connection, loading, search, upload, and download state.
- Directory navigation and folder creation.
- File deletion, rename, copy, move, upload, download, and cancellation.
- Search start and cancellation.
- Selection and select-all controls.
- Copy and cut clipboard state with paste and clear operations.
- A generic `handleFileAction` adapter for file-manager toolbar actions.
- A retry action that tears down the failed control client and creates a new connection.

Connections time out after 15 seconds at the hook boundary. File paths are sanitized before navigation, only one upload is allowed at a time, transfers report progress, and every user-visible failure is converted into a toast. Cleanup cancels initialization, disconnects the file manager, closes the control client, and clears transfer progress.

## Remote Access Approval And Session Lifecycle

### Approval State Machine

[`useRemoteAccessApproval`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-remote-access-approval.ts) manages technician consent for a desktop session. The state flow is:

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> requesting: requestAccess
    requesting --> awaiting: request accepted
    requesting --> busy: live request or session
    requesting --> unreachable: device unreachable
    requesting --> error: other create failure
    awaiting --> approved: decision push or poll
    awaiting --> denied: decision push or poll
    awaiting --> timed_out: expiry or timeout
    awaiting --> idle: cancel
    approved --> idle: reset
    denied --> idle: reset
    timed_out --> idle: reset
    busy --> idle: reset
    unreachable --> idle: reset
    error --> idle: reset
```

The hook uses the technician's notification subject for fast NATS delivery and polls every two seconds as a fallback. It ignores events for other request ids, coalesces stale asynchronous outcomes with an attempt generation, and revokes an open request on cancellation on a best-effort basis.

### `useRemoteSession`

[`useRemoteSession`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-remote-session.ts) adopts the session created after approval. It retries the initial lookup five times at one-second intervals to cover the approval-to-record race, then follows the session with NATS events and five-second polling.

A session ends when an end event arrives, polling reports an ended record, or the technician calls `endSession`. Page hide uses the unload endpoint, while unmount ends the session after a short tick to avoid React Strict Mode's development replay. The hook guards the backend end call so it is sent at most once.

### `useRemoteSessionWatch`

[`useRemoteSessionWatch`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-remote-session-watch.ts) implements view-only screen watching. It obtains a watch grant, opens a MeshCentral desktop tunnel using protocol 2, renders frames into an attached canvas, and renews admission every ten seconds. The admission is renewed again before redials so a hidden tab can recover safely.

The hook tracks viewers, display, and resolution. It stops permanently when the session ends or watch access is disabled, and stops after three failed redials with a retry affordance. NATS events update viewer lists and end the watch when the session is over.

### `useRemoteSessionChat`

[`useRemoteSessionChat`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-remote-session-chat.ts) configures the shared frontend-core chat engine for the session's direct client-chat dialog. Persisted history comes from GraphQL and live messages come from a JetStream tail. The engine handles replay, redelivery suppression, optimistic sends, and the technician's own echo.

The hook filters the engine thread into end-user and technician lines, suppresses failed sends, polls history every ten seconds until the live feed is subscribed, and tracks the latest seen end-user stream position and timestamp. It therefore exposes an `hasUnread` marker even while the chat panel is closed, without counting the initial history page as unread.

## Session Recording Hooks And Tenant-Wide Rows

### `useSessionRecordings`

[`useSessionRecordings`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-session-recordings.ts) supplies recording lists, recording detail, live-session detail, recording storage status, deletion, keep, and release mutations.

Polling is paused or stopped according to session state. A missing recording or session is treated as an answer rather than an endlessly retryable transport failure. Deletion removes stale cached details and updates the relevant list immediately before invalidation. Keep and Release invalidate the session list, storage summary, recording detail, and session events so storage and event views agree.

### `useTenantSessionFilterOptions`

[`useTenantSessionFilterOptions`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-tenant-session-filter-options.ts) builds tenant-wide Remote Sessions filter options from the visible default device statuses and organization options. Device labels use the shared device-name helper and are sorted for the funnel. The hook can be disabled by a loading scope.

### `useTenantSessionRows`

[`useTenantSessionRows`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/use-tenant-session-rows.ts) merges the server page with polled live rows on the first page of the tenant-wide session list. It adds sessions that started since the page read, preserves a previously polled row long enough for an ended session to appear, and triggers one page refresh per observed ended session. Recording-state filters disable live polling because running sessions cannot match those filters.

```mermaid
sequenceDiagram
    participant Page as "Session Page"
    participant Rows as "Tenant Session Rows"
    participant Poll as "Live Session Poll"
    participant Server as "Session API"

    Page->>Rows: Provide current page and filter
    Rows->>Poll: Poll first page scope
    Poll->>Server: Read running sessions
    Server-->>Poll: Current live rows
    Poll-->>Rows: Merge live rows
    Rows-->>Page: Rows and adjusted total
    Server-->>Rows: Later page refresh
    Rows-->>Page: Remove sessions no longer live
```

## Operational Invariants

1. **A list mutation invalidates all relevant device surfaces.** Device query keys centralize this rule; a new device cache must be added to the invalidation path.
2. **Relay and TanStack Query are complementary stores.** Relay owns normalized GraphQL machine records, while TanStack Query owns composed reads, cursor walks, imperative requests, and polling state.
3. **Permission refusal is not always a page failure.** Fleet and MeshCentral detail enrichment can be omitted when access is unavailable, preserving the primary device record.
4. **Live transports always have a fallback or a bounded failure mode.** NATS-backed flows poll or resync, remote watches stop after bounded redials, and file connections time out.
5. **URL intent must remain responsive.** Device and log controls update immediately, while expensive queries are deferred and existing rows remain visible until replacement data arrives.
6. **Cleanup is part of correctness.** Effects disconnect sockets, unsubscribe streams, clear timers, cancel transfers, and prevent stale asynchronous callbacks from mutating a newer device or session.

## Extension Guidance

When adding a device hook:

- Choose Relay when the data is a normalized GraphQL record shared by many views.
- Choose TanStack Query when the hook composes services, performs imperative work, walks pages, or owns a polling lifecycle.
- Reuse `deviceQueryKeys` for every device-related query and extend centralized invalidation for new caches.
- Preserve permission gates and distinguish an unavailable enrichment source from a missing device.
- Keep URL schemas and reset behavior in the URL hook rather than duplicating parsing in page components.
- Make effect cleanup explicit for NATS subscriptions, timers, browser visibility listeners, MeshCentral clients, and pending mutations.
- Treat live updates as advisory and retain a polling or resync path where the product contract requires continuity.
