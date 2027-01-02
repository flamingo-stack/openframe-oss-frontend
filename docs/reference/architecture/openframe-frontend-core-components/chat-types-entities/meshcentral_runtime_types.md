# MeshCentral Runtime Types

The MeshCentral Runtime Types module defines the TypeScript contracts and runtime-facing configuration objects used by OpenFrame's MeshCentral integration. It brings together device status data, remote-desktop display metadata, tunnel callbacks and state, desktop-session settings, and the device-store shapes that present MeshCentral-backed devices in the web application.

The module is primarily a boundary layer. It translates MeshCentral protocol and REST responses into stable application values while keeping UI state, transport state, and remote-desktop rendering concerns explicit.

## Module Scope

The module's core definitions are distributed across the following implementation areas:

- [MeshCentral API](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-api.ts) defines `MeshCentralDeviceInfo` and status/last-seen parsing helpers.
- [MeshCentral Desktop](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-desktop.ts) defines `DisplayInfo` and the desktop input contract used to render and control a remote session.
- [MeshCentral Tunnel](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-tunnel.ts) defines tunnel options, callbacks, states, and relay behavior.
- [Remote Settings](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/remote-settings.ts) defines display-quality settings and their wire-format adapter.
- [Devices Store](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/stores/devices-store.ts) defines the device entity and the filter/store state used by device views.

The module does not define a separate backend domain model. Instead, it provides the contracts needed to connect the MeshCentral REST and WebSocket edges to application state and remote-session UI components.

## Architecture Overview

```mermaid
flowchart TD
    Api["MeshCentral REST API"] --> Info["MeshCentralDeviceInfo"]
    Info --> Status["Status And Last Seen Parsers"]
    Status --> Device["Device Store Entity"]
    Relay["MeshCentral Relay WebSocket"] --> Tunnel["MeshTunnel"]
    Tunnel --> Desktop["MeshDesktop Runtime"]
    Desktop --> Display["DisplayInfo"]
    Settings["RemoteDesktopSettings"] --> Tunnel
    Settings --> Desktop
    Device --> Views["Device And Remote Session Views"]
    Desktop --> Views
```

At runtime, device metadata and remote-session transport are related but independent paths. A REST request supplies presence information for a device list or device detail view. A tunnel supplies live text, control, and binary desktop data after a remote session is opened. The desktop runtime consumes the binary stream and exposes display and input capabilities to the UI.

## Core Type Inventory

| Definition | Role | Primary Boundary |
| --- | --- | --- |
| `MeshCentralDeviceInfo` | MeshCentral device-status response shape | REST response to application status |
| `DisplayInfo` | Monitor geometry and primary-display metadata | Desktop protocol to display selector and renderer |
| `TunnelState` | Numeric tunnel lifecycle state | WebSocket manager to session UI |
| `TunnelOptions` | Optional terminal or tunnel negotiation values | Session setup to MeshCentral relay |
| `RemoteSettingsConfig` | User-selectable desktop quality and input settings | Settings UI to desktop transport |
| `RemoteDesktopSettings` | Converts settings into MeshCentral compression frames | Application settings to binary tunnel |
| `Device` | General device presentation model | Device data to Zustand store and UI |
| `DeviceFilter` | Device-list filtering criteria | Filter controls to derived selectors |
| `DevicesState` | Device collection, selection, loading, sorting, and actions | Zustand store to device views |

## Device Status Types

### `MeshCentralDeviceInfo`

`MeshCentralDeviceInfo` represents the accepted shape of the MeshCentral `deviceStatus` response:

| Property | Type | Meaning |
| --- | --- | --- |
| `nodeId` | `string` | MeshCentral node identifier |
| `online` | `boolean` | Whether the MeshCentral agent is currently connected |
| `lastConnectTime` | `number` | Unix timestamp in milliseconds for the last agent connection |
| `lastConnectAddr` | `string` | Address reported for the last connection |

The API helper requests `tools/meshcentral-server/api/deviceStatus?id={nodeId}` through the application's `apiClient`. It returns `null` for transport failures, unsuccessful responses, missing data, arrays, or other non-object response values. This makes the response boundary intentionally conservative: callers do not receive an unchecked primitive or array as device information.

### Status Normalization

`parseMeshCentralDeviceStatus` converts nullable device information into the two-state value `'online' | 'offline'`. Null and malformed values become `'offline'`, which is the safe display behavior when presence cannot be established.

`parseMeshCentralLastSeen` returns a formatted timestamp only when the device is offline and has a truthy `lastConnectTime`. It returns `null` for online devices, absent information, malformed values, and devices without a usable last connection time.

```mermaid
flowchart TD
    Request["Request Device Status"] --> Response["REST Response"]
    Response --> Valid{"Valid Object?"}
    Valid -->|"No"| Unknown["Return Null"]
    Valid -->|"Yes"| Info["MeshCentralDeviceInfo"]
    Info --> Online{"online Is True?"}
    Online -->|"Yes"| Present["Status Online, Last Seen Null"]
    Online -->|"No"| Offline["Status Offline"]
    Offline --> Time{"lastConnectTime Exists?"}
    Time -->|"Yes"| LastSeen["Format Last Seen"]
    Time -->|"No"| NoLastSeen["Last Seen Null"]
```

### Mapping Into `Device`

The `Device` interface is the application-facing device model. It is broader than the MeshCentral response and can hold platform-level attributes such as device type, tags, operating-system details, location, and metrics. A MeshCentral integration can use the normalized status and last-seen values to populate:

- `id` from the node identifier.
- `status` from the normalized online/offline result.
- `lastSeen` from a formatted timestamp or an integration-defined empty representation.
- `name`, `type`, and optional metadata from the broader device record.

The type does not require every device to be MeshCentral-backed. This allows the same device store to contain desktop, laptop, server, mobile, IoT, and unknown device types.

## Remote Desktop Display Types

### `DisplayInfo`

`DisplayInfo` describes one remote monitor:

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | MeshCentral display identifier |
| `x` | `number` | Horizontal position in the virtual desktop |
| `y` | `number` | Vertical position in the virtual desktop |
| `w` | `number` | Display width |
| `h` | `number` | Display height |
| `primary` | `boolean` | Whether the display is the primary monitor |

Coordinates can be negative because a monitor may be positioned left of or above the primary monitor. The desktop runtime derives `primary` from a display located at `(0, 0)` when processing display-location information.

The display protocol supplies monitor data in two stages:

1. A display-list response supplies display identifiers and the currently selected display.
2. A display-location response supplies geometry and allows the runtime to merge positions, dimensions, and primary-display information into the existing list.

The special `0xffff` value represents MeshCentral's combined all-displays view. The runtime recognizes this value but does not expose it as a selectable `DisplayInfo`. The technician therefore selects an individual display rather than the combined stream.

### Display Selection Lifecycle

A normal desktop session remembers the technician's requested display and reapplies it after a relay reconnect or a fresh agent stream. If the requested display is no longer listed, the runtime falls back to the primary display and then to the first listed display.

A watch session behaves differently. A watcher follows the display selected by the host and does not send display-switch commands. This prevents a viewer from changing the display being controlled by the active session.

```mermaid
sequenceDiagram
    participant UI as Display Selector
    participant Desktop as MeshDesktop
    participant Agent as MeshCentral Agent
    UI->>Desktop: Request Display List
    Desktop->>Agent: Display List Command
    Agent-->>Desktop: Display IDs And Selected ID
    Desktop->>Agent: Display Location Request Or Update
    Agent-->>Desktop: Display Geometry
    Desktop-->>UI: DisplayInfo Array And Current Display
    UI->>Desktop: Switch Display
    Desktop->>Agent: Pause, Switch, Unpause, Refresh
    Agent-->>Desktop: New Frames
```

## Desktop Input Contract

The `DesktopInputHandlers` structural contract describes capabilities that a desktop UI may invoke without depending on the complete `MeshDesktop` implementation. Its operations include:

- Attaching and detaching a canvas.
- Enabling view-only mode.
- Sending secure attention or named key combinations.
- Requesting a refresh or display list.
- Switching displays.
- Reading display metadata.
- Observing display-list changes.
- Observing the first rendered frame.
- Beginning a stream pairing.
- Installing a copy, cut, and paste interceptor.

This contract separates the UI's needs from the protocol implementation. A recording player or test double can implement only the relevant behavior, while the live desktop implementation handles protocol encoding, tile decoding, input cleanup, and relay transitions.

### Input Safety Semantics

The desktop runtime maintains pressed-key state so key-up events can be sent even when browser focus changes. On window blur or focus entering a typing target, it releases tracked keys to avoid leaving modifiers pressed on the remote host. It also:

- Ignores remote input while view-only mode is enabled.
- Avoids forwarding events originating from normal text inputs.
- Handles dead keys without sending stray virtual-key events.
- Supports Unicode input when a remote keyboard map is not forced.
- Recognizes AltGr so Ctrl and Alt are not accidentally left active for a typed character.
- Intercepts clipboard shortcuts when a clipboard handler is installed.
- Sends Ctrl+Alt+Delete through its dedicated protocol command.
- Supports swapped mouse buttons and inverted scroll direction.

## Tunnel Types And Lifecycle

### `TunnelState`

`TunnelState` is a numeric union with the following meanings:

| Value | Meaning |
| --- | --- |
| `0` | Stopped or disconnected |
| `1` | Connecting or reconnecting |
| `2` | WebSocket open, handshake not yet complete |
| `3` | Connected and MeshCentral handshake complete |

`MeshTunnel` maps the more detailed `WebSocketManager` states into this compact public state. The `isConnected` method returns `true` only for state `3`, because an open socket is not sufficient until the MeshCentral relay handshake has completed.

### `TunnelOptions`

`TunnelOptions` contains optional negotiation values:

- `cols` and `rows` configure terminal dimensions for terminal-oriented tunnels.
- `requireLogin` requests login behavior where supported.

The same tunnel abstraction can carry terminal or desktop traffic. Desktop-specific compression is sent separately by `RemoteDesktopSettings` rather than being embedded in this option type.

### Tunnel Callback Contract

The tunnel callback shape covers the transport's externally observable events:

| Callback | Purpose |
| --- | --- |
| `onData` | Receives text or binary data when no more specific handler is used |
| `onConsoleMessage` | Receives the agent's status line or a clear signal |
| `onStateChange` | Reports a `TunnelState` and stable tunnel key |
| `onBinaryData` | Receives binary desktop or protocol data |
| `onCtrlMessage` | Receives parsed control-channel objects |
| `onRequestPairing` | Requests control-plane pairing for the current relay ID |
| `getAuthCookie` | Supplies a current authentication cookie before dialing |
| `onBeforeReconnect` | Allows session preparation before a redial |
| `onFailed` | Reports that redialing has permanently stopped |

The tunnel's `key` remains stable across redials, while the relay ID changes for each dial. The relay ID is a random 12-character lower-case alphanumeric nonce, optionally prefixed for approval-bound sessions. This distinction lets application state continue to identify one logical tunnel while each physical relay pairing remains unique.

### Tunnel Handshake Flow

```mermaid
flowchart TD
    Start["Start MeshTunnel"] --> Dial["Build Relay WebSocket URL"]
    Dial --> Connecting["State Connecting"]
    Connecting --> Open["WebSocket Open"]
    Open --> Pair["Request Control Pairing"]
    Pair --> Handshake{"Receive c Or cr?"}
    Handshake -->|"No"| Wait["Ignore Non Handshake Data"]
    Wait --> Handshake
    Handshake -->|"Yes"| Options["Send Optional Tunnel Options"]
    Options --> Protocol["Send Protocol Number"]
    Protocol --> Connected["State Connected"]
    Connected --> Traffic["Handle Text, Control, And Binary Traffic"]
    Traffic --> Close{"Relay Closed?"}
    Close -->|"Reconnect"| Dial
    Close -->|"Stop Or Fail"| Stopped["State Stopped"]
```

After the handshake, text beginning with `~` is delivered without the prefix. JSON messages on the MeshCentral control channel are parsed for console messages, ping/pong handling, and general control callbacks. Binary messages go to `onBinaryData` when supplied, which is the path used by the desktop renderer.

## Remote Desktop Settings

### `RemoteSettingsConfig`

`RemoteSettingsConfig` defines the user-controlled desktop settings:

| Property | Type | Meaning |
| --- | --- | --- |
| `quality` | `number` | JPEG quality percentage from the supported quality options |
| `scaling` | `number` | MeshCentral scaling value, where `1024` represents 100% |
| `frameRate` | String union | One of `smooth`, `fast`, `medium`, `slow`, or `very slow` |
| `swapMouseButtons` | `boolean` | Reverses primary and secondary mouse mapping |
| `useRemoteKeyboardMap` | `boolean` | Disables Unicode-first keyboard handling |
| `invertScrollDirection` | `boolean` | Reverses wheel direction before encoding |

`DEFAULT_SETTINGS` uses balanced JPEG quality, 100% scaling, medium frame rate, and normal mouse, keyboard, and scroll behavior.

### Supported Option Tables

Quality values are percentages: 10, 20, 40, 50, 60, 80, and 100. Scaling values use MeshCentral's fixed-point convention: 256 is 25%, 512 is 50%, 768 is 75%, and 1024 is 100%, with larger values supporting 125%, 150%, and 200%.

Frame-rate labels map to frame timers as follows:

| Label | Value | Frame Timer |
| --- | --- | --- |
| Smooth | `smooth` | 33 ms |
| Fast | `fast` | 50 ms |
| Medium | `medium` | 100 ms |
| Slow | `slow` | 200 ms |
| Very Slow | `very slow` | 500 ms |

### Applying Settings

`RemoteDesktopSettings` depends on a structural `SettingsTransport` containing only `sendBinary(data)`. `MeshTunnel` satisfies this shape, but the settings module intentionally does not import the tunnel class. This keeps configuration reusable and makes testing simpler.

`applySettings` encodes a ten-byte big-endian compression command:

1. Command `0x0005` identifies compression settings.
2. The message size is `0x000a`.
3. JPEG is selected as the image encoding.
4. The configured quality is written as one byte.
5. Scaling is written as a big-endian unsigned 16-bit value.
6. The selected frame-rate timer is written as a big-endian unsigned 16-bit value.

If no transport has been attached, the method warns and leaves the current settings unchanged. On success, it copies the applied settings so later calls to `getSettings` and `estimateBandwidth` reflect the active configuration.

The bandwidth estimate is a relative approximation based on a 100 KB/s baseline multiplied by quality, scaling, and frames-per-second factors. It is useful for comparing settings, not for capacity planning or billing.

## Device Store Types

### `Device`

`Device` is the normalized application entity used by device views and selectors. Its required fields are:

- `id`, `name`, and `type` for identity and classification.
- `status` for `online`, `offline`, `idle`, or `error`.
- `lastSeen` for display and sorting.

Optional fields include agent and operating-system information, IP address, location, tags, and CPU, memory, disk, and network-latency metrics.

### `DeviceFilter`

`DeviceFilter` supports optional filtering by:

- One or more statuses.
- One or more device types.
- One or more tags.
- A case-insensitive search query against name, IP address, and location.

Tag filtering uses any-match semantics: a device is retained when it contains at least one requested tag.

### `DevicesState`

`DevicesState` combines collection state with UI coordination state:

- `devices` contains the complete device list.
- `selectedDevice` contains the active device or `null`.
- `filter` stores current filtering criteria.
- `sortBy` selects name, last seen, status, or type.
- `sortOrder` selects ascending or descending order.
- `isLoading`, `error`, and `lastFetch` expose fetch lifecycle information.
- Store actions mutate, select, filter, sort, refresh, or reset the state.

The Zustand store uses Immer, so action implementations mutate draft state while preserving immutable updates for consumers. `selectFilteredDevices` copies the device list, applies filters, and sorts the result without changing the stored collection. `selectDeviceStats` derives total, online, offline, idle, and error counts.

## End-To-End Runtime Flow

```mermaid
flowchart LR
    DeviceId["MeshCentral Node ID"] --> Rest["Device Status Request"]
    Rest --> Normalize["Normalize Status And Last Seen"]
    Normalize --> Store["DevicesState"]
    Store --> Select["Select Device"]
    Select --> Tunnel["Create MeshTunnel"]
    Tunnel --> Pairing["Pair Relay With Agent"]
    Pairing --> Desktop["Attach MeshDesktop"]
    Settings["Remote Settings"] --> Desktop
    Desktop --> Frames["Decode Screen Size And JPEG Tiles"]
    Frames --> Canvas["Render Canvas"]
    Canvas --> Input["Encode Mouse And Keyboard Input"]
    Input --> Tunnel
```

The major transitions are:

1. A node identifier is used to obtain device status.
2. The REST result is normalized into application status and last-seen values.
3. The device store exposes the device to list and detail views.
4. A selected device creates a tunnel with authentication and pairing callbacks.
5. Once the relay handshake completes, binary desktop frames are passed to the desktop runtime.
6. The desktop runtime parses screen-size, tile, display-list, and display-location commands.
7. Remote settings encode compression changes through the same binary transport.
8. Canvas input is translated into MeshCentral mouse and keyboard frames and sent through the tunnel.

## Failure And Recovery Semantics

The contracts encode several deliberate fallback behaviors:

- Failed or malformed REST status responses become `null`, then normalize to offline.
- Missing last-connect information produces no last-seen value.
- Tunnel reconnects receive a new relay ID, while the logical tunnel key remains stable.
- A relay that cannot reconnect eventually reports `onFailed` and enters stopped state.
- A desktop pairing clears partial frame-buffer state before reading the next stream.
- An oversized or misaligned frame buffer is discarded rather than allowing an infinite parse loop.
- Tile decoding is bounded by a three-worker concurrency limit and a 300-entry queue; the oldest tile is dropped when the queue is full.
- Desktop input sends are fire-and-forget and swallow socket-send errors so a transient relay failure does not break browser event handlers.
- View-only and watch modes prevent commands that would change the remote host.
- Device-store errors stop the loading state, while a reset restores the initial collection and UI state.

## Integration Guidance

When adding a consumer of this module:

1. Treat `MeshCentralDeviceInfo` as untrusted boundary data and use the parser helpers for display status.
2. Use `DisplayInfo` rather than duplicating monitor geometry shapes in UI code.
3. Consider tunnel state `3` the only fully usable state for session traffic.
4. Attach binary handlers before starting a desktop stream so early frames are not lost.
5. Use `RemoteDesktopSettings` through its `sendBinary` structural transport instead of constructing compression frames in UI components.
6. Preserve view-only and watch semantics when exposing input or display-switch controls.
7. Use `selectFilteredDevices` and `selectDeviceStats` for derived device-list behavior rather than mutating store collections in components.
8. Keep REST presence state and live tunnel state separate: a device can be listed as online while a session relay is connecting, and a relay can close without changing the device's persisted metadata immediately.

## Source References

- [MeshCentral API Source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-api.ts)
- [MeshCentral Desktop Source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-desktop.ts)
- [MeshCentral Tunnel Source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/meshcentral-tunnel.ts)
- [Remote Settings Source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/remote-settings.ts)
- [Devices Store Source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/stores/devices-store.ts)
