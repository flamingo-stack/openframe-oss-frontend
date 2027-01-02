# Remote Shell Status Types

The Remote Shell Status Types module defines the presentation contract and status rendering for a remote shell connection in the device bar. It converts a numeric MeshCentral tunnel state, connection-progress flag, and terminal failure flag into an accessible status label with a semantic color.

The module contains one public props interface, `RemoteShellStatusProps`, and one rendering component, `RemoteShellStatus`. Its tunnel-state dependency is the `TunnelState` union exported by the MeshCentral tunnel implementation.

## Module Location

The implementation is located at [`remote-shell-status.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/components/remote-shell/remote-shell-status.tsx).

The module is part of the device remote-shell area of the web application. It is a leaf presentation component: it does not open a tunnel, perform network I/O, mutate connection state, or manage retries.

## Responsibilities

Remote Shell Status Types has four focused responsibilities:

- Accept the current tunnel state through `RemoteShellStatusProps.state`.
- Accept an independent `connecting` flag for progress feedback.
- Allow `failed` to override the normal tunnel-state display.
- Render a status element with text and a design-system color class.

The component deliberately keeps connection orchestration outside the presentation layer. The caller owns tunnel lifecycle state and decides when dialing has stopped permanently.

## Architecture Overview

```mermaid
flowchart LR
    TunnelController["Tunnel Lifecycle Controller"] -->|"state"| StatusProps["RemoteShellStatusProps"]
    TunnelController -->|"connecting"| StatusProps
    TunnelController -->|"failed"| StatusProps
    TunnelState["TunnelState: 0, 1, 2, or 3"] --> StatusProps
    StatusProps --> RemoteShellStatus["RemoteShellStatus"]
    RemoteShellStatus --> StatusText["Status Text"]
    RemoteShellStatus --> StatusColor["ODS Text Color"]
    RemoteShellStatus --> AccessibleStatus["role=status"]
```

The component receives already-derived UI inputs and produces a single inline status element. `TunnelState` supplies the normal state label, while `failed` and `connecting` are independent display controls.

## Public Contract

### `RemoteShellStatusProps`

`RemoteShellStatusProps` is the input interface for `RemoteShellStatus`.

| Property | Type | Purpose |
| --- | --- | --- |
| `state` | `TunnelState` | Numeric tunnel lifecycle state used to select the normal status label. |
| `connecting` | `boolean` | Adds an ellipsis to indicate ongoing connection activity. |
| `failed` | `boolean` | Replaces the tunnel-state label with `Connection failed`. This flag has precedence over `state`. |

The `failed` property is documented in the source as meaning that nothing will dial any more. It therefore represents a terminal connection outcome from the perspective of this status display, rather than merely a transient tunnel state.

### `TunnelState`

`TunnelState` is the union type `0 | 1 | 2 | 3`, imported from the MeshCentral tunnel module. The component maps each value to a human-readable label:

| Value | Label |
| ---: | --- |
| `0` | `Idle` |
| `1` | `Connecting` |
| `2` | `Open` |
| `3` | `Connected` |

The numeric values are part of the imported contract. The component does not derive or validate them; TypeScript restricts callers to the declared union at compile time.

## Status Resolution

The display is resolved in a fixed precedence order:

1. If `failed` is `true`, render `Connection failed`.
2. Otherwise, select the label associated with `state`.
3. If `connecting` is `true`, append a Unicode ellipsis to the selected label.
4. Select the text color independently from the label.

```mermaid
flowchart TD
    Input["Remote Shell Status Inputs"] --> FailedCheck{{"Failed?"}}
    FailedCheck -->|"Yes"| FailedLabel["Connection failed"]
    FailedCheck -->|"No"| StateLookup["Look Up Tunnel State Label"]
    StateLookup --> ProgressCheck{{"Connecting?"}}
    FailedLabel --> ProgressCheck
    ProgressCheck -->|"Yes"| AppendEllipsis["Append Unicode Ellipsis"]
    ProgressCheck -->|"No"| RenderLabel["Render Resolved Label"]
    AppendEllipsis --> RenderLabel
```

The ellipsis is appended even when `failed` is true if the caller supplies both flags as true. This follows the component's implementation: failure controls the base text, while `connecting` controls suffix rendering independently. Callers should therefore avoid that contradictory combination unless the resulting `Connection failed…` display is intentional.

## Color Resolution

Text color follows a separate precedence order:

| Condition | CSS class | Meaning |
| --- | --- | --- |
| `failed === true` | `text-ods-error` | The remote shell cannot establish or continue its connection. |
| `failed === false` and `state === 3` | `text-ods-success` | The tunnel is connected. |
| All other cases | `text-ods-text-secondary` | The state is idle, connecting, open, or otherwise not the terminal connected state. |

```mermaid
flowchart TD
    ColorInput["failed and state"] --> FailedColor{{"Failed?"}}
    FailedColor -->|"Yes"| ErrorColor["text-ods-error"]
    FailedColor -->|"No"| ConnectedColor{{"State is 3?"}}
    ConnectedColor -->|"Yes"| SuccessColor["text-ods-success"]
    ConnectedColor -->|"No"| SecondaryColor["text-ods-text-secondary"]
```

Notably, only state `3` receives the success color. The `Open` state (`2`) still uses the secondary color, even though its label may describe a partially established tunnel condition.

## Rendered Output

The component renders one status element with these characteristics:

- Semantic `role="status"`, allowing assistive technologies to recognize the text as a status update.
- `text-h6` typography class.
- One of the three ODS color classes selected from the rules above.
- Text consisting of either the state label or `Connection failed`, optionally followed by an ellipsis.

Conceptually, the output has this shape:

```text
status element = status text + optional ellipsis
class          = text-h6 + resolved color class
```

The component does not expose event handlers, interactive controls, DOM refs, or loading callbacks. It is intended to be embedded in a device-bar layout rather than used as a connection controller.

## Interaction With Remote Shell Lifecycle

The following sequence describes the boundary between connection orchestration and status presentation:

```mermaid
sequenceDiagram
    participant Controller as Tunnel Controller
    participant Status as RemoteShellStatus
    participant User as Technician
    Controller->>Status: Provide state, connecting, and failed
    Status->>Status: Resolve failure before tunnel label
    Status->>Status: Add ellipsis when connecting is true
    Status-->>User: Announce rendered status through role=status
    Controller->>Status: Provide updated props after lifecycle change
    Status-->>User: Render the new status
```

The component is declarative. Each lifecycle update is represented by new props, and React re-renders the status text and class. No state is stored inside `RemoteShellStatus`.

## Example State Matrix

The following matrix captures the normal combinations of the three inputs. The last row illustrates the implementation's precedence when failure and progress are both enabled.

| `state` | `connecting` | `failed` | Display text | Color |
| ---: | :---: | :---: | --- | --- |
| `0` | `false` | `false` | `Idle` | `text-ods-text-secondary` |
| `1` | `true` | `false` | `Connecting…` | `text-ods-text-secondary` |
| `2` | `false` | `false` | `Open` | `text-ods-text-secondary` |
| `3` | `false` | `false` | `Connected` | `text-ods-success` |
| `3` | `true` | `false` | `Connected…` | `text-ods-success` |
| `0` | `false` | `true` | `Connection failed` | `text-ods-error` |
| `1` | `true` | `true` | `Connection failed…` | `text-ods-error` |

## Dependency Boundary

The module has one domain-type dependency visible in the provided implementation:

- `TunnelState` from `@/lib/meshcentral/meshcentral-tunnel`, which defines the allowed numeric states.

The component also relies on the application's existing ODS utility classes, including `text-h6`, `text-ods-error`, `text-ods-success`, and `text-ods-text-secondary`. These are styling contracts rather than runtime services.

```mermaid
flowchart TD
    MeshcentralTunnel["MeshCentral Tunnel Module"] -->|"TunnelState"| RemoteShellStatusModule["Remote Shell Status Types"]
    OdsStyles["ODS Typography and Color Classes"] --> RemoteShellStatusModule
    RemoteShellStatusModule --> DeviceBar["Device Bar UI"]
```

No API client, NATS subject, persistence layer, timer, or remote-session service is referenced by the component itself. Those concerns remain outside this module.

## Maintenance Guidance

When changing this module:

- Preserve the `failed` override unless the lifecycle contract changes intentionally.
- Keep `TunnelState` values synchronized with the MeshCentral tunnel definition. If the union gains a new value, add its label explicitly to `STATE_TEXT`.
- Treat state-label changes and color changes as user-facing behavior changes.
- Preserve `role="status"` so connection transitions remain discoverable to assistive technologies.
- Consider contradictory inputs such as `failed && connecting` when modifying suffix or precedence logic.
- Keep connection orchestration out of this component; use props for lifecycle information.

## Source Summary

The module's complete implementation is a small, deterministic presentation boundary:

```typescript
interface RemoteShellStatusProps {
  state: TunnelState;
  connecting: boolean;
  failed: boolean;
}

type TunnelState = 0 | 1 | 2 | 3;
```

The source of truth for the implementation is [`remote-shell-status.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/components/remote-shell/remote-shell-status.tsx).