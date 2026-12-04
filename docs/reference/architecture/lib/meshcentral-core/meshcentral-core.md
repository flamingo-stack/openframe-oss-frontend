# Meshcentral Core

## Overview

The Meshcentral Core module is the browser-side transport and protocol layer for interactive MeshCentral sessions. It connects OpenFrame to MeshCentral control and relay WebSockets, converts remote desktop frames into canvas updates, translates browser input into KVM commands, and exposes device status and session settings.

The module contains no page layout. Higher-level remote-session features compose its clients, tunnels, renderers, and callbacks.

## Architectural Role

Meshcentral Core sits between OpenFrame feature code and the MeshCentral gateway. A typical session has one control connection and one or more data relays. The control connection obtains cookies and announces relays; each relay carries a specific protocol such as desktop, terminal, or file transfer. The desktop consumer binds a relay to `MeshDesktop`, which parses frames and sends input.

The module consumes the repository API client, token store, and token-refresh manager. It connects to the tenant gateway rather than directly to an agent.

```mermaid
flowchart LR
    Feature["Remote Session Feature"] --> Control["MeshControlClient"]
    Control --> ControlSocket["Control WebSocket"]
    Control --> Relay["Relay Announcement"]
    Relay --> Tunnel["MeshTunnel"]
    Tunnel --> Desktop["MeshDesktop"]
    Desktop --> Canvas["Canvas Renderer"]
    Desktop --> Input["Keyboard and Mouse Input"]
    Tunnel --> File["File or Terminal Consumer"]
    Socket["WebSocketManager"] --> ControlSocket
    Socket --> Tunnel
    Gateway["MeshCentral Gateway"] --> ControlSocket
    Gateway --> Tunnel
```

## Session Lifecycle

```mermaid
sequenceDiagram
    participant Feature as "Remote Session Feature"
    participant Control as "Control Client"
    participant Tunnel as "Relay Tunnel"
    participant Agent as "MeshCentral Agent"

    Feature->>Control: Open control session
    Control->>Agent: Request authcookie through gateway
    Agent-->>Control: Return control and relay cookies
    Feature->>Tunnel: Start relay with node and protocol
    Tunnel->>Control: Request relay pairing
    Agent-->>Tunnel: Send relay handshake
    Tunnel-->>Feature: Report connected state
    Feature->>Tunnel: Send desktop or application data
    Tunnel-->>Feature: Deliver text, control, or binary data
    Feature->>Control: Close control session
    Feature->>Tunnel: Stop relay
```

## Component Responsibilities

### Device Status API

`MeshCentralDeviceInfo` models the response from `tools/meshcentral-server/api/deviceStatus`. `getMeshCentralDeviceInfo` URL-encodes the node identifier and returns `null` for transport errors, unsuccessful responses, absent data, or an array response. `parseMeshCentralDeviceStatus` converts valid information into `online` or `offline`; malformed and missing information is treated as offline. `parseMeshCentralLastSeen` formats the last connection timestamp only for an offline device.

This conservative failure policy prevents a failed status request from being presented as a confirmed online device.

### Control Client

`MeshControlClient` owns the long-lived control socket and its request registry. It:

- builds a control URL with optional auth-cookie and bearer-token authentication;
- requests and caches MeshCentral auth cookies;
- tracks active tunnels and re-announces them after a control reconnect;
- maps desktop and file relays to MeshCentral protocol numbers;
- sends power actions and correlates `poweraction` responses;
- sends and receives clipboard messages with bounded timeouts; and
- rejects pending requests when the socket disconnects or the client closes.

Desktop relays use protocol `2`. File relays use protocol `5` and advertise file usage. Relay announcements include the node, relay identifier, protocol, optional domain prefix, and effective relay cookie. The active-tunnel map is keyed by the stable tunnel key, so a relay can receive a new relay identifier after redial without becoming a duplicate logical tunnel.

### Relay Tunnel

`MeshTunnel` wraps one `meshrelay.ashx` connection. It generates a fresh, lower-case alphanumeric nonce for every dial, optionally preserving an approval-related relay prefix. Its state values are:

| State | Meaning |
| --- | --- |
| `0` | Stopped or disconnected |
| `1` | Connecting or reconnecting |
| `2` | WebSocket open, MeshCentral handshake pending |
| `3` | Relay handshake complete and usable |

After the gateway replies with `c` or `cr`, the tunnel sends optional terminal settings, sends the selected protocol, and starts a ten-second round-trip-time control heartbeat. String payloads beginning with `~` are unwrapped, JSON control messages are routed to control callbacks, and binary payloads are delivered to `onBinaryData` when supplied.

A tunnel can refresh credentials before reconnecting, ask the control client to pair its new relay identifier, and stop redialling when `shouldReconnect` rejects a close event or attempts are exhausted.

### Shared WebSocket Management

`WebSocketManager` centralizes connection behavior for both control and relay sockets. It provides:

- states for disconnected, connecting, connected, reconnecting, and failed;
- configurable exponential backoff with jitter and a maximum attempt count;
- optional message queuing while a socket is unavailable;
- proactive access-token refresh before reconnect;
- online and visibility event handling;
- configurable heartbeats and stale-connection detection; and
- cleanup that removes browser listeners, timers, handlers, and sockets.

URL providers are evaluated when a connection is created. This is important for bearer mode because a reconnect receives the current token rather than a token captured at construction time.

## Desktop Rendering and Input

### Wire-Frame Parsing

`MeshDesktop.onBinaryFrame` accepts fragmented or combined binary frames. It buffers incomplete frames, supports the normal four-byte big-endian header, and supports the jumbo framing shim used for large messages. It recognizes:

| Command | Purpose |
| --- | --- |
| `3` | JPEG desktop tile with coordinates |
| `7` | Remote screen size |
| `11` | Display list response |
| `82` | Display location information |

Tile decoding is limited to three concurrent decodes and the pending tile queue is capped at 300 entries. If the queue is full, the oldest tile is discarded so a busy stream continues to make progress. An invalid frame size resets the accumulator instead of spinning on a zero-length frame.

### Canvas and Draw Scheduling

`TileDrawQueue` receives decoded `ImageBitmap` or image-element tiles and drains them on the next animation frame. It also schedules a timer fallback for hidden or occluded pages where animation frames may stop. Every drawn or discarded tile releases its bitmap and revokes any fallback object URL.

`MeshDesktop.waitForIdle` polls tile, decode, and draw-queue state with a safety timeout. This supports recording playback and seek operations without depending on `requestAnimationFrame`.

### Displays

`DisplayInfo` records display identifier, position, dimensions, and primary-display status. Display-list responses and display-location messages are merged because geometry may arrive separately from the list. The special all-displays identifier is not exposed as a selectable display.

A live viewer remembers the technician's selected display across relay changes, falls back to the primary display when necessary, pauses the stream while switching, requests a refresh, and then resumes. A watcher is intentionally passive: it follows the host-selected display and may only send pause, unpause, and refresh commands.

### Pointer and Keyboard Input

`MeshDesktop.attach` binds pointer listeners to a canvas and keyboard listeners to the window. Pointer coordinates are converted from the letterboxed canvas into remote desktop coordinates. Mouse buttons, double-clicks, wheel movement, swapped buttons, and inverted scrolling are encoded as big-endian KVM frames.

The implementation avoids leaving modifiers stuck on the remote host. It tracks pressed keys, reconciles modifier flags on later events, releases keys on window blur, and uses a safe Ctrl-plus-Windows-key release sequence for Meta keys. Typing targets are ignored so the remote viewer does not intercept normal local form input.

View-only mode suppresses all input. Watch mode suppresses every command except the explicitly allowed stream-control commands.

## Keyboard Protocol

`keyboardEventToVk` maps layout-aware letters and digits from the produced character, then falls back through physical codes, function keys, numpad keys, a static virtual-key table, and legacy `keyCode`. `isExtendedKey` marks arrows and the protocol's extended-key set.

`encodeKeyEvent` emits the six-byte `MNG_KVM_KEY` frame. `encodeUnicodeKey` emits the seven-byte Unicode frame for characters that can be typed directly. AltGraph input is treated as text rather than a Ctrl-plus-Alt shortcut, and held Ctrl or Alt keys are released before the Unicode character is sent.

`comboToSequence` converts a shortcut string into key-down events followed by reverse-order key-up events. `isSecureAttentionCombo` recognizes exactly Ctrl-plus-Alt-plus-Delete, regardless of modifier order, so the shortcut is emitted as the dedicated secure-attention command rather than ordinary injected keys.

## Remote Desktop Settings

`RemoteDesktopSettings` serializes `RemoteSettingsConfig` through a structural `SettingsTransport`, allowing any compatible tunnel to receive settings without coupling the settings module to `MeshTunnel`.

The compression command contains JPEG encoding, quality, scaling, and frame interval. Defaults are balanced quality at 50 percent, 100 percent scaling, medium frame rate, normal mouse buttons, local keyboard mapping, and normal scroll direction.

| Setting | Supported values |
| --- | --- |
| Quality | 10, 20, 40, 50, 60, 80, or 100 |
| Scaling | 25, 50, 75, 100, 125, 150, or 200 percent |
| Frame rate | 30, 20, 10, 5, or 2 frames per second |

`estimateBandwidth` provides a relative kilobytes-per-second estimate based on quality, scaling, and frame interval. It is a planning signal rather than a network measurement.

## Authentication and Failure Handling

Control and relay URLs can carry a gateway auth cookie and, when bearer mode is active, an access token. The control client deliberately requests a server-issued auth cookie rather than placing additional URL arguments into the request. The shared WebSocket manager refreshes bearer credentials before reconnect when configured to do so.

Failure behavior is intentionally bounded:

- REST failures return `null` and are interpreted conservatively.
- Control requests reject on disconnect or timeout.
- Clipboard failures resolve to `false` or `null`.
- Power actions reject with the server result or a timeout error.
- Relay close events can trigger redial, while exhausted retries report failure.
- Desktop decoding and drawing errors drop the affected frame rather than terminating the session.
- Closing a client clears timers, pending requests, active tunnels, browser listeners, and socket references.

## Integration Guidance

A desktop integration normally follows this order:

1. Create a `MeshControlClient` with the available auth cookie, or rely on bearer mode.
2. Open the control session and obtain auth cookies.
3. Create a `MeshTunnel` for the target node with desktop protocol `2`.
4. Register `onRequestPairing` so the control client announces the tunnel.
5. Create `MeshDesktop`, attach its canvas, and use the tunnel's binary callback as the desktop frame input.
6. Call `beginStream` and configure settings through `RemoteDesktopSettings`.
7. Forward desktop-generated binary commands through `MeshTunnel.sendBinary`.
8. On teardown, stop the tunnel, detach the desktop, forget the tunnel in the control client, and close the control client when no relays remain.

For file transfer, use protocol `5` and the file usage marker, then connect the tunnel to the Meshcentral file-management module. For recordings, use `MeshDesktop.attachRenderOnly` so recorded frames can be rendered without registering live input handlers.

## Source Components

The implementation is in the following verified files:

- `apps/web/src/lib/meshcentral/meshcentral-api.ts`
- `apps/web/src/lib/meshcentral/meshcentral-control.ts`
- `apps/web/src/lib/meshcentral/meshcentral-desktop.ts`
- `apps/web/src/lib/meshcentral/meshcentral-keys.ts`
- `apps/web/src/lib/meshcentral/meshcentral-tile-draw-queue.ts`
- `apps/web/src/lib/meshcentral/meshcentral-tunnel.ts`
- `apps/web/src/lib/meshcentral/remote-settings.ts`
- `apps/web/src/lib/meshcentral/websocket-manager.ts`
