# Menu And Search Presentation

The Menu And Search Presentation module provides two focused device-facing utilities for the OpenFrame web application. It builds consistent action-menu definitions for device views and converts free-form device-log search text into bounded `contains` and `excludes` filters.

The module is intentionally presentation-oriented. It does not execute remote actions or query logs. Instead, it supplies route-aware menu descriptors and validated search state to views that own rendering, navigation, and data fetching.

## Purpose and Scope

The module contains two complementary responsibilities:

- **Device action-menu construction:** `buildDeviceMenuItems` creates the standard entries for device details, remote shell, remote control, file management, and device logs.
- **Device-log search parsing:** `parseDeviceLogSearch` interprets quoted phrases, ordinary terms, and leading-minus exclusions while enforcing the limits expected by the device-log service.

The implementation lives in `apps/web/src/app/(app)/devices/utils/`:

- `device-menu-items.tsx` owns menu contracts, icons, route construction, disabled states, Windows shell variants, and optional new-tab actions.
- `device-log-search.ts` owns the search grammar, quote handling, term categorization, and validation errors.

## Position in the Device Utilities

Menu And Search Presentation is a child of the [Devices Utils Core](../devices-utils-core.md) module. It consumes action availability and application routes, then exposes UI-ready values for device screens.

```mermaid
flowchart LR
    DeviceView["Device View"] --> Availability["Device Action Availability"]
    DeviceView --> MenuBuilder["Menu And Search Presentation"]
    Availability --> MenuBuilder
    Routes["Application Routes"] --> MenuBuilder
    MenuBuilder --> MenuItems["Actions Menu Items"]
    LogText["Log Search Text"] --> SearchParser["Device Log Search Parser"]
    SearchParser --> LogFilters["Contains and Excludes Filters"]
    LogFilters --> LogQuery["Device Log Query"]
```

The module is a boundary between domain state and UI behavior:

| Input | Transformation | Output |
| --- | --- | --- |
| Device identifier and action availability | Build route-aware action descriptors | `DeviceMenuItems` |
| Operating-system presentation context | Select shell link or Windows submenu | Remote Shell menu item |
| Active remote-control session ID | Replace Remote Control with Watch live | Live-session menu item |
| Search-box text | Tokenize and classify terms | `DeviceLogSearch` |

## Architecture Overview

```mermaid
flowchart TD
    Context["Device Menu Context"] --> Build["buildDeviceMenuItems"]
    Build --> Shell["buildRemoteShellItem"]
    Build --> Details["Device Details"]
    Build --> Control["Remote Control or Watch live"]
    Build --> Files["Manage Files"]
    Build --> Logs["Device Logs"]
    Shell --> Windows["Windows CMD and PowerShell Submenu"]
    Shell --> Unix["Bash or Generic Remote Shell Link"]
    SearchText["User Search Text"] --> Parse["parseDeviceLogSearch"]
    Parse --> Terms["Contains and Excludes Arrays"]
    Parse --> Error["Limit Error or Null"]
```

The menu path is configuration-only: each item contains an identifier, label, icon, destination, and—where applicable—disabled and secondary new-tab behavior. The search path is also side-effect free: parsing never sends a request and returns an error instead of silently applying an incomplete filter set.

## Menu Construction

### Device Menu Context

`DeviceMenuItemContext` supplies the information needed to construct all menu entries:

| Property | Required | Role |
| --- | ---: | --- |
| `deviceId` | Yes | Canonical device or machine identifier used by route builders. |
| `availability` | Yes, nullable | Shared action readiness. A null value keeps remote actions disabled while the device is still loading. |
| `iconSize` | No | Size class for larger device-table icons. |
| `isWindows` | No | Selects Windows shell options, a Bash link, or the generic shell route. |
| `withNewTabAction` | No | Adds an open-in-new-tab icon action to supported entries. |
| `watchLiveSessionId` | No | Converts an available Remote Control entry into a Watch live entry. |

The nullable availability input is important. `null` is treated as insufficient evidence for a remote connection, so remote shell, remote control, and file-management actions remain disabled rather than risking a click race during device loading.

### Returned Menu Contract

`DeviceMenuItems` always contains five named entries:

| Property | Default label | Destination | Disabled policy |
| --- | --- | --- | --- |
| `deviceDetails` | Device Details | Device details route | Always available from this builder. |
| `remoteShell` | Remote Shell | Shell route, optionally with a shell type | Disabled unless `remoteShellEnabled` is true. |
| `remoteControl` | Remote Control or Watch live | Desktop route or active live-session route | Disabled unless `remoteControlEnabled` is true, unless it becomes Watch live. |
| `manageFiles` | Manage Files | File-manager route | Disabled unless `manageFilesEnabled` is true. |
| `deviceLogs` | Device Logs | Device details route with the `device-logs` tab | Always available from this builder. |

The builder is the single source of truth for these labels, item identifiers, icons, and href templates. Views can select only the entries they need without reconstructing route strings or duplicating availability logic.

### Device Details And Device Logs

The Device Details item uses `routes.devices.details(deviceId)`. Device Logs uses the same base route with `{ tab: 'device-logs' }`, keeping log navigation aligned with the device-details page rather than inventing a separate route family.

Both entries receive the optional new-tab action when `withNewTabAction` is enabled. Their primary action remains the normal href, while the secondary action opens that href in a new tab.

### Remote Shell Selection

Remote Shell has three presentation modes:

1. **Windows mode:** `isWindows === true` creates a submenu with `CMD` and `PowerShell` entries. Each child appends `shellType=cmd` or `shellType=powershell` to the remote-shell route.
2. **Explicit non-Windows mode:** `isWindows === false` creates a direct link with `shellType=bash`.
3. **Unspecified mode:** `isWindows === undefined` creates a direct link without a `shellType` parameter. This supports the smaller Tickets-style menu context.

The parent Remote Shell item is disabled when remote shell is unavailable. In Windows mode, the same disabled state is propagated to both submenu entries, preventing a submenu child from bypassing the parent policy.

```mermaid
flowchart TD
    ShellContext["isWindows Context"] --> WindowsCheck{{"Windows?"}}
    WindowsCheck -->|"Yes"| WindowsMenu["Remote Shell Submenu"]
    WindowsMenu --> Cmd["CMD with shellType=cmd"]
    WindowsMenu --> PowerShell["PowerShell with shellType=powershell"]
    WindowsCheck -->|"No"| NonWindowsCheck{{"Explicit false?"}}
    NonWindowsCheck -->|"Yes"| Bash["Direct Bash Link"]
    NonWindowsCheck -->|"No"| Generic["Direct Generic Shell Link"]
    Availability["remoteShellEnabled"] --> WindowsMenu
    Availability --> Bash
    Availability --> Generic
```

### Remote Control And Watch Live

Normally, Remote Control points to `routes.devices.remoteDesktop(deviceId)` and is disabled when `remoteControlEnabled` is false.

When `watchLiveSessionId` is present and remote control is not disabled, the builder changes the item to:

- `id: 'watch-live'`, exposed as `WATCH_LIVE_ITEM_ID`;
- label `Watch live`;
- a live-session route from `routes.devices.liveSession(watchLiveSessionId)`;
- an enabled item, because the action observes the session already held by another technician rather than attempting a competing connection.

This avoids presenting an action that would predictably be rejected as busy. If the device is not eligible for remote control, the normal disabled Remote Control item remains in place even when a session ID is supplied.

```mermaid
flowchart TD
    SessionId["watchLiveSessionId"] --> SessionCheck{{"Session ID and Remote Control Enabled?"}}
    SessionCheck -->|"Yes"| Watch["Watch live"]
    SessionCheck -->|"No"| RemoteControl["Remote Control"]
    RemoteControl --> DisabledCheck["remoteControlEnabled"]
```

### Icons And Disabled Styling

The menu uses shared icon components from the frontend-core package and `cn` for conditional class composition. `iconClass` applies the optional caller-provided size and gives enabled leading icons the secondary text color. Disabled icons omit the explicit color so the host menu control can provide the correct disabled tone.

The new-tab icon intentionally has no fixed size or color. The surrounding split-button or menu-row styles control those properties, allowing the icon to match the host component instead of imposing an inconsistent visual treatment.

### Optional New-Tab Actions

When `withNewTabAction` is true, `maybeNewTabAction` adds an `iconAction` with:

- an arrow-up-right icon;
- an accessible label such as `Open Device Details in new tab`;
- the same href as the primary item;
- `openInNewTab: true`;
- the same disabled state as the primary action.

Windows shell submenu entries receive their own labels and hrefs, so their accessible names identify the selected shell rather than only saying Remote Shell.

## Device-Log Search Parsing

### Search Contract

`DeviceLogSearch` returns three fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `contains` | `string[]` | Terms that log results must contain. |
| `excludes` | `string[]` | Terms that log results must not contain. |
| `error` | `string \| null` | Validation message. When non-null, callers should not apply the parsed filters. |

The parser supports a deliberately small grammar. A bare token is a contained term, a token beginning with `-` is an excluded term, and a double-quoted token preserves spaces inside a phrase.

Examples:

| Input | `contains` | `excludes` |
| --- | --- | --- |
| `failed timeout` | `failed`, `timeout` | empty |
| `"control channel" failed` | `control channel`, `failed` | empty |
| `failed -heartbeat` | `failed` | `heartbeat` |
| `"control channel" failed -heartbeat` | `control channel`, `failed` | `heartbeat` |

The tokenizer uses `/-?"[^"]*"|\S+/g`. It recognizes a quoted phrase only when the optional minus sign immediately precedes the opening quote. Unquoted punctuation remains part of its token because the parser does not normalize or interpret punctuation.

### Parsing Pipeline

```mermaid
flowchart LR
    Text["Search Box Text"] --> Match["Tokenize Terms"]
    Match --> Sign["Check Leading Minus"]
    Sign --> Quotes["Strip One Pair of Quotes"]
    Quotes --> EmptyCheck{{"Empty Term?"}}
    EmptyCheck -->|"Yes"| Skip["Ignore Token"]
    EmptyCheck -->|"No"| Bucket["Append to Contains or Excludes"]
    Bucket --> Limits["Validate Length and Count"]
    Limits --> Result["DeviceLogSearch Result"]
```

For each token, `parseDeviceLogSearch`:

1. Detects whether the token begins with `-`.
2. Removes the leading minus before quote processing.
3. Removes one leading and one trailing double quote when present.
4. Ignores the token if the resulting term is empty.
5. Appends the term to `excludes` when it was negated, otherwise to `contains`.
6. Computes a limit error from the completed arrays.

Order is preserved within each array, which keeps the parsed result predictable for callers and tests.

### Validation Limits

The service contract permits at most five terms in each category and 256 characters per term. The parser enforces those limits locally:

- A term longer than 256 characters returns `Search terms are limited to 256 characters.`
- More than five contained terms or more than five excluded terms returns `Use up to 5 search terms and 5 excluded terms.`
- A term that violates the length limit takes precedence over the count error because length is checked first.

The parser still returns the arrays when an error exists, but the `error` field explicitly tells callers that `contains` and `excludes` are not to be applied. This makes invalid state visible without silently sending a partial query.

```mermaid
flowchart TD
    Parsed["Parsed Terms"] --> Length{{"Any Term Longer Than 256?"}}
    Length -->|"Yes"| LengthError["Return Length Error"]
    Length -->|"No"| Count{{"More Than 5 in Either Bucket?"}}
    Count -->|"Yes"| CountError["Return Count Error"]
    Count -->|"No"| Valid["Return error = null"]
```

### Quote And Empty-Term Behavior

`stripQuotes` removes only a quote at the beginning and a quote at the end. It does not perform escaping, nested-quote parsing, or whitespace normalization. A quoted empty token such as `""` is ignored after stripping. A bare `-` is also ignored because removing its sign leaves an empty term.

An unmatched quote is treated literally enough to remain a non-empty token. The parser does not reject malformed quoting; it only applies the supported token pattern and service limits.

## End-To-End Interaction

The following flow shows how the two utilities are normally used by a device screen. Menu construction and search parsing remain independent: one prepares navigation controls, while the other prepares query filters.

```mermaid
sequenceDiagram
    participant View as Device View
    participant Policy as Availability Policy
    participant Menu as Menu Builder
    participant Search as Search Parser
    participant Service as Device Log Service
    View->>Policy: Resolve device action availability
    View->>Menu: Build menu context
    Menu-->>View: Return device menu items
    View->>Search: Parse search-box text
    Search-->>View: Return contains, excludes, and error
    alt Search result has no error
        View->>Service: Request logs with parsed filters
        Service-->>View: Return matching logs
    else Search result has an error
        View-->>View: Display validation message and skip filter request
    end
```

## Consumer Guidance

- Use `buildDeviceMenuItems` rather than recreating action labels, routes, or icon actions in each device view.
- Pass the shared availability result through unchanged. A null result should remain null until the caller has enough device state to evaluate it.
- Treat the returned menu objects as descriptors. The builder does not perform navigation or remote-control work.
- Use `watchLiveSessionId` only when the session identifier belongs to the device currently represented by the menu.
- Keep `withNewTabAction` consistent with the host menu component so primary and secondary actions do not present conflicting disabled states.
- Call `parseDeviceLogSearch` on the current input and honor `error` before adding `contains` or `excludes` to a service request.
- Do not duplicate the five-term or 256-character limits in a separate query builder. If the service contract changes, update this parser and its consumer-facing validation together.

## Failure-Safety Properties

The module favors safe presentation when state is incomplete or an action could be misleading:

- Null availability disables remote operations.
- Disabled menu items retain disabled new-tab actions.
- An active technician session changes an eligible Remote Control action into Watch live instead of offering a competing connection.
- Windows shell children inherit the parent Remote Shell disabled state.
- Overlong and excessive search terms produce an explicit error.
- Parsed filters are not implicitly considered valid merely because arrays were returned.
- Empty quoted terms and a bare minus do not produce empty service filters.

## Maintenance Guide

When adding a device action, extend `DeviceMenuItems`, add its route and availability mapping in `buildDeviceMenuItems`, and decide whether it needs a new-tab action. Keep labels, item IDs, and href templates centralized here so device tables and ticket views do not drift.

When changing remote-shell behavior, preserve the distinction between Windows submenu entries, explicit Bash links, and the generic route used when platform information is unavailable. If the availability contract changes, verify that both the primary item and any secondary icon action use the same disabled decision.

When changing log-search syntax, update the tokenizer, quote behavior, limit validation, and user-facing error messages together. Confirm that callers stop applying filters when `error` is non-null.

## Source References

- [Device menu items implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-menu-items.tsx)
- [Device log search implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-log-search.ts)
