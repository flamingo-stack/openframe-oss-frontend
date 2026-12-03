# Devices

The Devices module is the device-management surface of OpenFrame. It presents the managed-device fleet, device detail views, installation and troubleshooting guidance, remote operations, logs, software and vulnerability inventory, incidents, remote sessions, recordings, and lifecycle actions.

The module is implemented primarily in `apps/web/src/app/(app)/devices`. It combines Relay for GraphQL-backed device and session data, TanStack Query for imperative and polling workflows, NATS for live remote-access events, and the OpenFrame Frontend Core package for shared UI, device filters, remote-session primitives, and recording helpers.

## Purpose and Responsibilities

The module is responsible for:

- Browsing and filtering devices with cursor pagination, table or tile presentation, URL-persisted state, and infinite scrolling where appropriate.
- Loading a unified `Device` model from the OpenFrame GraphQL device registry and enriching detail views with Fleet MDM and MeshCentral data.
- Generating platform-specific installation, registration, and uninstall commands.
- Determining whether remote shell, remote control, file management, reboot, scripting, and destructive actions are available.
- Providing device-scoped tabs for overview data, logs, software, vulnerabilities, and incidents.
- Running remote desktop sessions with approval policy enforcement, live watching, chat, event timelines, and recording playback.
- Managing remote files through MeshCentral with upload, download, copy, move, search, rename, and delete operations.
- Keeping destructive mutations and remote-session mutations consistent across cached lists, detail pages, counters, and related surfaces.

## Module Shape

The module has two closely related experiences:

1. **Fleet management** — the device list and device detail pages used to inspect, filter, enroll, troubleshoot, and operate devices.
2. **Remote access** — shell, desktop, files, live sessions, recordings, session chat, and session event history.

The device identifier used across these experiences is normally `machineId`. Detail routes and remote-access services use that identifier to resolve the device, organization, tool connections, and MeshCentral node.

## Architecture Overview

```mermaid
flowchart TD
    List["Devices list"] --> Params["URL filters and pagination"]
    Params --> RelayList["Relay device query"]
    RelayList --> DeviceRows["Device rows and cards"]
    Detail["Device detail"] --> DeviceQuery["Device detail query"]
    DeviceQuery --> Enrichment["Fleet and MeshCentral enrichment"]
    Enrichment --> Tabs["Overview and device tabs"]
    DeviceRows --> Actions["Device actions"]
    Tabs --> Actions
    Actions --> Remote["Remote operations"]
    Actions --> Mutations["Lifecycle mutations"]
    Remote --> Mesh["MeshCentral relays"]
    Remote --> Approval["Remote-access approval and policy"]
    Approval --> NATS["NATS notification events"]
    Tabs --> Logs["Logs, software, vulnerabilities, incidents"]
    Sessions["Remote sessions"] --> Recordings["Recordings and playback"]
    Sessions --> Chat["Session chat"]
```

## Data and State Boundaries

### Relay

Relay is the primary source for normalized GraphQL records. `useDevices` and `useDeviceList` read device pages and bounded picker lists. Device detail and the remote-session services use imperative Relay queries when the caller is a service or a TanStack Query function rather than a React component. Relay records are normalized as `Machine` records, allowing list rows, pickers, and schedule-related surfaces to share device identity.

### TanStack Query

TanStack Query owns workflows that are naturally cacheable, imperative, or polling-oriented:

- `useDeviceDetails` loads and periodically refreshes an enriched detail model.
- `useAllDevices` walks every cursor page for lookup-table consumers.
- Device deletion, force deletion, nickname updates, remote-session lists, recording details, live sessions, and recording storage use query mutations or queries.
- Organization options and tenant-wide session filter options are fetched through query functions.

Device mutations invalidate the central device query-key registry so list pages, detail views, pickers, facets, and counters do not retain stale lifecycle data.

### NATS

NATS notification subjects deliver low-latency remote-access decisions, session lifecycle events, viewer changes, and live-session end events. Polling remains available as a recovery path for missed events or unavailable WebSocket connections.

### OpenFrame Frontend Core

The `@flamingo-stack/openframe-frontend-core` package supplies shared actions menus, device filters, operating-system helpers, warning blocks, data tables, remote-session status presentation, chat-engine integration, NATS hooks, MeshCentral recording renderers, and file-manager primitives. The Devices module composes those capabilities rather than duplicating their lower-level implementations.

## Device List

### Query and Pagination

`useDevices` reads one cursor page with the device filter, server-side search, sort, and forward or backward cursor variables. The default ordering is connectivity descending so online devices appear first. A special `clientOutdated` sort puts devices with an outdated OpenFrame client first.

`useDevicesUrlParams` defines the list state in the URL. It supports search, lifecycle status, connectivity, agent version, operating system, organization, directory user links, directory sources, tags, sort, and view mode. A filter or search change resets the cursor in the same URL update, while changing between table and tile views preserves the current page.

`useGridInfiniteScroll` provides an Intersection Observer sentinel for grid surfaces that load the next page as the user approaches the end. Conventional table surfaces use cursor pagination and retain stale-page protection.

### Filter Semantics

Status and connectivity are intentionally separate. Lifecycle status describes states such as managed, pending, pending deletion, or deleted; connectivity describes whether the device is online now. Remote actions require both a managed lifecycle state and online connectivity.

Agent-version filtering is based on the server-provided `clientOutdated` verdict. The client does not compare version strings locally. `agentVersionNarrowing` coordinates status and version filters so the counts and rows describe the same population.

The v1 hooks retain the older list shape for tenants where `tenant-management-v2` is disabled. The v2 list additionally supports directory user and source columns. Both implementations preserve the same cursor and filter principles.

### Bounded and Unbounded Reads

`useDeviceList` is a bounded page, capped at 100 items, for pickers such as run-script and schedule assignment controls. `useAllDevices` intentionally walks the complete cursor chain for monitoring and lookup consumers. The latter protects against non-advancing cursors and empty pages that incorrectly claim a successor.

## Device Model and Enrichment

### Unified Device Model

`Device` is a flat application read model. It combines identifiers, naming, hardware, storage, network, operating-system data, lifecycle and connectivity state, agent versions, organization data, tags, tool connections, installed agents, Fleet metadata, directory fields, and compatibility aliases.

The model also distinguishes the source outcome of Fleet enrichment:

- `ok` means Fleet data was loaded.
- `skipped-pending` means the Fleet connection is still being established.
- `skipped-disconnected` means the connection is not live.
- `skipped-unsupported` means the installed operating-system version cannot use Fleet.
- `error` means the request failed, the host disappeared, or the connection identifier was invalid.

This distinction prevents a temporary collection problem from appearing as genuinely empty inventory.

### Detail Loading Flow

`useDeviceDetails` calls `fetchDeviceDetails`, which performs the following sequence:

1. Reads the primary GraphQL device node and unsupported-tool metadata.
2. Determines whether the Fleet connection is live and, if so, fetches the Fleet host by numeric tool identifier.
3. Determines whether MeshCentral is live and, if so, fetches and parses agent status and last-seen information.
4. Calls `createDevice` to merge GraphQL, Fleet, and MeshCentral data into the unified model.
5. Polls more quickly while a device is still connecting, then settles into a slower refresh interval.

```mermaid
sequenceDiagram
    participant Page as "Device detail"
    participant Query as "Device query layer"
    participant Fleet as "Fleet MDM"
    participant Mesh as "MeshCentral"
    participant Model as "Device model"
    Page->>Query: Load machine and unsupported tools
    Query->>Fleet: Fetch host when Fleet is live
    Fleet-->>Query: Host inventory or source outcome
    Query->>Mesh: Fetch status when MeshCentral is live
    Mesh-->>Query: Agent status and last seen
    Query->>Model: Merge node and tool data
    Model-->>Page: Enriched Device
```

## Device Actions and Lifecycle

`getDeviceActionAvailability` is the single availability decision point. It exposes enabled states and tool identifiers for remote shell, remote control, file management, scripts, reboot, display-name editing, deletion, and force deletion.

`useDeviceActionsMenu` turns that availability into shared menu items for table rows, detail headers, and ticket-related entry points. In detail context, destructive actions may navigate away after success. In table context, the row remains in place and the caller refreshes its data.

### Remote Action Requirements

Remote shell, remote control, file management, and reboot require a managed device that is online and has a live MeshCentral connection. Run Script requires a managed, online device. A device in the Trash is read-only for editing; a pending-deletion device exposes Force Delete instead of ordinary Delete.

On the mobile shell, Remote Control is omitted rather than merely disabled because the desktop canvas requires pointer, keyboard modifiers, and desktop interaction capabilities that the mobile shell does not provide.

### Delete and Force Delete

Delete schedules a remote uninstall through `/api/force/client/uninstall`. The device becomes `PENDING_DELETION`, moves to Trash, and the agent uninstalls when the device next comes online. Force Delete immediately marks the record `DELETED` without waiting for an uninstall acknowledgement; the record remains read-only in Trash.

Nickname updates use a Relay mutation and also invalidate device queries because some detail and lookup surfaces are supplied by TanStack Query.

## Enrollment and Installation

`useInstallCommand` and `device-command-utils` generate commands for Windows, macOS, and Linux. The command includes the tenant gateway, organization, enrollment key, optional log key, optional enrolling user, tags, remote-access mode, and a fresh download machine identifier.

The generated flow supports:

- Script installation, with a downloaded and unpacked client bundle.
- Package-manager installation followed by an `openframe-client auth` registration command.
- Uninstallation using the same platform-aware download step.
- Local-development mode when the tenant host resolves to localhost.
- Hydration-safe command generation for browser and native shells.

`AdminPrivilegesWarning` explains the required Windows administrator or Unix `sudo` privileges. `AntivirusWarning` shows platform-specific exclusion paths, and `DoctorModeWarning` exposes a copyable diagnostic command for devices that remain pending or do not appear.

## Device Detail Tabs

### Overview

`OverviewTab` combines the device information section, tags, and a device-scoped logs table. A `refresh` URL parameter triggers a delayed log refresh, which is used after script dispatch so the newly generated log lines can appear.

### Device Logs

The device log surface is composed of a toolbar, grouped rows, a details drawer, URL-backed filters, and a live tail.

`useDeviceLogFilters` supports:

- Debounced text search with quoted phrases and excluded terms prefixed by `-`.
- Up to five included and five excluded terms, each no longer than 256 characters.
- Log-level chips.
- Last hour, last 24 hours, last seven days, or a custom range.
- Custom ranges limited to 30 days.
- Reset and refresh operations that preserve the surrounding page's URL state.

`useDeferredLogList` separates immediate control feedback from the debounced query. `useDeviceLogsLiveTail` refreshes the list head every five seconds while enabled, visible, unlocked, and scrolled to the top, and retries after 30 seconds following a failure.

`DeviceLogRow` normalizes the Relay fragment into a durable `DeviceLogEntry`. `DeviceLogDrawer` displays the message, severity, timestamps, hostname, occurrence count, device card, and copy action.

### Software and Vulnerabilities

`DeviceSoftwareTable` and `DeviceVulnerabilitiesTable` reuse the Software module's table renderers while narrowing their GraphQL connections by `machineId`. Both use their own loading and stale-cursor boundaries, server-side search, cursor paging, and empty-state callbacks. The vulnerabilities table stores a device-specific column-layout preference.

The detail enrichment path also maps Fleet software, vulnerabilities, batteries, users, and policies into the unified `Device` model when the Fleet-backed experience is active.

### Incidents

`IncidentsTab` delegates rendering to the Incidents module's table and applies a server-side machine filter. It avoids issuing a query until the device machine identifier is available and provides an explicit empty state when no incidents exist.

## Remote Operations

### Remote Shell

`RemoteShellDeviceBar` identifies the target device, shows the connection state, and exposes Disconnect. Device menu construction adds a Windows CMD or PowerShell choice and a Bash shell parameter for Unix-like devices.

### File Management

`useMeshFileManager` owns a MeshCentral file manager and control client. It provides directory navigation, search, folder creation, deletion, rename, upload, download, cancellation, copy, move, clipboard state, selection, and retry. It uses a 15-second connection timeout, protects against React Strict Mode duplicate instances, sanitizes paths, reports transfer progress, and refreshes the current directory after mutations.

The file-manager confirmation and new-folder modals add destructive confirmation, pending states, and keyboard Enter handling for accessible keyboard workflows.

### Remote Desktop Controls

The remote desktop action configuration supports shortcuts, wake, sleep, reboot, shutdown, input control, and clipboard sharing. Shortcut definitions are stored as `modifier+key` combinations, normalized before persistence, and converted into session actions. The secure-attention sequence is reported as its own `CTRL_ALT_DEL` action.

`useAutoHideToolbar` manages the desktop overlay toolbar. It initially shows the toolbar, hides it after inactivity, reveals it after dwelling in a 12-pixel top hot zone, and keeps it visible while menus, settings, focus, or unread chat hold it open.

## Remote Access Approval and Policy

Remote desktop access is governed by a tenant default, an optional organization override, and an optional device override. The effective mode is resolved server-side from device to organization to tenant. Supported modes are:

- **Approval Required** — the end user approves each session.
- **Notify Only** — the user is notified and can chat or end the session, but no approval is required.
- **Silent Access** — no prompt or indicator is shown and the user cannot end the session.
- **Deny Access** — Remote Control is blocked; shell and file management remain unaffected.

`RemoteAccessPolicyApiService` reads and writes policies through GraphQL. `useDeviceActionsMenu` applies the effective device mode to Remote Control while leaving shell and file actions available.

`useRemoteAccessApproval` models the technician-side request state machine:

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Requesting: request access
    Requesting --> Awaiting: request accepted
    Requesting --> Approved: instant approval
    Requesting --> Denied: policy denial
    Requesting --> Busy: active request or session
    Requesting --> Unreachable: device unreachable
    Awaiting --> Approved: decision event or poll
    Awaiting --> Denied: decision event or poll
    Awaiting --> TimedOut: timeout event or poll
    Awaiting --> Idle: cancel and revoke
    Approved --> [*]
    Denied --> Idle: reset
    TimedOut --> Idle: reset
    Busy --> Idle: reset
    Unreachable --> Idle: reset
```

Decisions arrive on the technician's notification subject through NATS, with a two-second GraphQL status poll as fallback. An approved request produces a session whose relay identifier is prefixed with the request identifier, protocol number, and per-tunnel nonce.

## Remote Session Lifecycle

`useRemoteSession` discovers the session created after approval, merges started and ended lifecycle events, polls while active, and ends the technician's session when the page is left. It uses a keepalive mutation on `pagehide` and a deferred unmount end to avoid duplicate termination during React Strict Mode replay.

`RemoteAccessSessionProvider` makes the request identifier, session record, ended state, end callback, and retry callback available to mounted session surfaces.

`useRemoteSessionWatch` implements view-only Watch Live:

1. Requests a short-lived watch grant.
2. Creates a MeshCentral desktop tunnel with the grant's node and relay prefix.
3. Draws the stream into a canvas without enabling control.
4. Renews admission every ten seconds and before reconnects.
5. Updates viewers from notification events.
6. Stops permanently when the session ends or after three failed dials, exposing Retry for the latter.

`SessionHost` and the viewer utilities ensure the host appears once, additional viewers are deduplicated, and the signed-in technician is marked as “you”.

## Remote Sessions, Recordings, and Chat

### Session Lists

`useSessionRecordings` loads a device's session history. `remoteSessionColumns` renders session date, status, employee, duration, size, expiry, and open/delete actions. The shared status rules ensure that processing, failed, expired, deleted, kept, and live sessions behave consistently in device and tenant-wide lists.

A session can open when it has a ready recording or is live under Watch Live. It can be deleted only when it is not running, processing, or kept. Recordings nearing expiry are marked as expiring within seven days. Expired and deleted recordings are muted and cannot be opened.

`tenantSessionColumns` extends the same table with device and customer columns. Server-side filters represent device, customer, expiry state, date range, and sort direction. Single-value customer and expiry funnels retain only their latest pick.

### Recording Retention

Recording states are `none`, `processing`, `ready`, `failed`, `expired`, and `deleted`. A Keep operation moves a recording into the retained allowance and prevents automatic deletion. Release makes it eligible for expiration again after the applicable grace period. Delete removes the entire session and its recording data without restore.

`useSessionRecordings` and the recording mutations invalidate session lists, recording detail, event timelines, and storage usage so retention changes are immediately reflected.

### Playback

`useRecordingPlayer` owns one `McrecPlayer` instance and supports playback, pause, seeking, time-based seeking, frame stepping, and speeds of 0.5x, 1x, 2x, and 4x. It loads recording segments oldest first, begins playback from the first available segment, appends later segments, and counts failed segment fetches. Protocol 2 uses a desktop canvas renderer; protocol 1 uses a read-only terminal renderer backed by xterm.

A generation token prevents an older asynchronous load from feeding a newer player state. The recording timeline maps server wall-clock event times onto playback offsets, including reconnect gaps removed from the playback track.

### Session Events

`remoteSessionEventsApiService` requests the listed event types and maps them to user-facing timeline rows. `session-events` handles session start and end, input control, clipboard transfers, shortcuts, monitor changes, Keep and Release actions, and colleague viewer joins and leaves.

The host's own viewer events are suppressed. Colleagues who remain connected when the session ends are folded into the Session Ended detail rather than displayed as separate Viewer Left rows. Playback markers use decoded recording timing when available and server-provided offsets before decoding completes.

### Session Chat

Remote-session chat uses the shared OpenFrame chat engine in direct client-chat mode. The live hook combines persisted history with a JetStream live tail, falls back to ten-second history refreshes when the feed is unavailable, filters out system and assistant messages, and suppresses failed sends so a retry does not create duplicate visible rows.

The chat remains active while the panel is closed so new end-user messages can set the unread marker. Seen state is tracked by stream position or timestamp rather than only by message count, which remains correct when history pages are re-read.

Recording pages use `RemoteSessionChatApiService` to read a read-only transcript. The service reverses the newest-first history response and retains only participant lines.

## Cross-Module Dependencies

The Devices module intentionally reuses adjacent module capabilities rather than duplicating them:

- The Software module supplies device-scoped software and vulnerability table renderers.
- The Incidents module supplies the device-filtered incidents table.
- The Logs page supplies the shared logs table and log-detail presentation.
- The Scripts module supplies script selection, configuration, execution, and execution result concepts used by Run Script.
- The Tickets module supplies ticket lookup and the shared direct-chat service used by remote-session chat.
- The Assignments and Monitoring areas consume the Devices module's bounded and full-fleet device reads.
- The OpenFrame Frontend Core package supplies shared device filters, actions menus, remote-session controls, chat, NATS hooks, and recording/file-manager primitives.

## Operational Invariants

Maintainers should preserve these invariants when extending the module:

1. Use `machineId` as the canonical device identifier for device-scoped APIs and routes.
2. Keep lifecycle status separate from current connectivity.
3. Do not enable remote actions from stale tool identifiers; require a live tool connection.
4. Treat Fleet source outcomes as meaningful state, not as equivalent to an empty Fleet response.
5. Invalidate every cache family that can expose a device mutation.
6. Keep session row rules shared between device and tenant-wide session tables.
7. Use event delivery for responsiveness, but retain polling or refetch fallback for missed events.
8. Do not allow stale asynchronous recording loads or session attempts to update a newer surface.
9. Keep destructive operations explicit: device deletion is final, session deletion is irreversible, and recording Keep changes retention rather than merely changing presentation.
10. Keep mobile-shell behavior explicit: omit unsupported desktop controls instead of exposing actions that cannot be operated safely.

## Troubleshooting Guide

### A Device Is Pending or Missing

Use the platform-specific administrator warning, then run the platform doctor command. Check whether the device is still pending, whether Fleet is skipped because of connection state or OS support, and whether MeshCentral has a live connection.

### A Remote Action Is Disabled

Check lifecycle status, connectivity, and the relevant tool connection state. A device can have an agent identifier while still being disconnected, and stale identifiers must not open a tunnel.

### Logs Do Not Update

Confirm that the range is still open, Auto-Update is enabled, the browser tab is visible, the list is scrolled to the top, and the subscription lock is open. A manual Refresh resets the list anchor and requests the current head.

### A Recording Will Not Open

A processing, failed, expired, deleted, or no-recording session has no playable page. For a ready recording, check that at least one segment has a download URL and that the recording storage request succeeds. A segment fetch failure is isolated; playback reports how many segments failed and only fails completely when none can be loaded.

### Watch Live Stops

The watch path stops when the server reports the session ended, the feature is disabled, the session is not found, or repeated dials fail. Retry starts a new admission and tunnel attempt; it does not reuse an expired grant.

## Component Inventory

The supplied core components are concentrated in these areas:

- **Fleet and presentation:** `AdminPrivilegesWarningProps`, `AntivirusWarningProps`, `DoctorModeWarningProps`, `DeviceIdentityProps`, `DeviceDetailsButtonProps`, and `DeviceActionsDropdownProps`.
- **Remote sessions:** `RemoteAccessSessionContextValue`, `RemoteSessionColumnsOptions`, `TenantSessionColumnsOptions`, `TenantSessionRow`, `TenantSessionsParams`, `RecordingTicket`, `SessionTimelineEvent`, `ViewerAtEnd`, `LiveRows`, `SessionHost`, `UseRecordingPlayerResult`, and the session status helpers.
- **Remote tools:** `RemoteShellDeviceBarProps`, `ActionHandlers`, `RemoteShortcut`, `AutoHideToolbar`, and `UseMeshFileManagerReturn`.
- **Scripts and logs:** `RunScriptModalProps`, `ScriptRunningModalProps`, `DeviceLogEntry`, `DeviceLogDrawerProps`, and `DeviceLogsToolbarProps`.
- **Inventory tabs:** `DeviceSoftwareTableProps`, `DeviceVulnerabilitiesTableProps`, `IncidentsTabProps`, and `OverviewTabProps`.
- **Data access:** device list, all-device, detail, organization, session, recording, remote-access policy, and remote-access approval hooks and services.
- **Read models:** `Device`, `FleetHost`, `RemoteAccessRequest`, `RemoteSession`, `RecordingSummary`, `RecordingDetail`, `LiveSessionDetail`, and their supporting policy, chat, event, and storage types.

This inventory is intentionally grouped by responsibility. The implementation files remain the authoritative source for exact prop signatures, GraphQL selections, route construction, and generated schema types.
