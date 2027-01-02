# Software Os Updates Device Hooks

The Software Os Updates Device Hooks module keeps a device detail view synchronized while an operating-system update or restart is in progress. It combines device-reported update state with commands initiated by the current browser tab, then schedules bounded polling so the interface can follow progress without requiring a page reload.

The module is implemented in [`use-device-os-updates-refresh.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/device/use-device-os-updates-refresh.ts). It contains two public state contracts, two timing constants, one state predicate, and one React hook.

## Responsibilities

Software Os Updates Device Hooks has four focused responsibilities:

- Represent whether device OS-update activity is currently underway.
- Detect activity from both update statuses and the device's reboot-pending report.
- Trigger periodic refetches while activity is underway.
- Continue refetching for a bounded period after a command from the current tab, even when the device has not reported the command yet.

It deliberately does not install updates, restart devices, fetch data directly, or interpret the full update payload. The caller supplies the `refetch` function and the derived activity state.

## Module Architecture

The hook sits between a device OS-update view and the existing application data layer. The view or its query layer owns the device read and supplies `refetch`. This module decides when that read should run.

```mermaid
flowchart TD
    DeviceView["Device OS Update View"] --> RefreshHook["useDeviceOsUpdatesRefresh"]
    RefreshHook --> SubscriptionGuard["useSubscriptionOpen"]
    RefreshHook --> SessionGate["sessionPollsAllowed"]
    RefreshHook --> DeviceQuery["Device Query Refetch"]
    DeviceQuery --> DeviceStore["Application Query Store"]
    DeviceStore --> DeviceView
    StatusData["OS Update Statuses"] --> ActivityPredicate["deviceOsUnderWay"]
    RebootData["Reboot Pending State"] --> ActivityPredicate
    ActivityPredicate --> RefreshHook
    CommandState["Last Command Timestamp"] --> RefreshHook
```

### Component Boundaries

| Component | Role | Key behavior |
| --- | --- | --- |
| `DeviceOsActivity` | Input shape for activity detection | Carries update statuses and the reboot-pending value. |
| `deviceOsUnderWay` | Pure activity predicate | Returns `true` for installing updates or an unresolved restart-pending state. |
| `DeviceOsRefresh` | Refresh-state contract | Carries a revision, the derived activity flag, and the last command timestamp. |
| `NO_REFRESH` | Initial refresh state | Represents no local revision, no active device work, and no command timestamp. |
| `useDeviceOsUpdatesRefresh` | Polling effect | Starts and cleans up a 15-second interval when polling is eligible. |
| `DEVICE_OS_POLL_MS` | Poll interval | Sets the interval to 15,000 milliseconds. |
| `AFTER_COMMAND_MS` | Post-command window | Sets the maximum post-command polling window to 600,000 milliseconds. |

## Public Contracts

### `DeviceOsActivity`

`DeviceOsActivity` is an internal input contract for `deviceOsUnderWay`:

- `statuses`: a read-only list of device OS-update status strings.
- `rebootPending`: a nullable or undefined reboot-pending value from the device report.

The status list is intentionally typed as strings because the predicate compares values against the generated `OsUpdateOnDeviceStatus` enum. The reboot-pending value is compared against `OsRebootPending.YES`.

### `DeviceOsRefresh`

`DeviceOsRefresh` describes the state used to decide whether the device should be read again:

- `revision`: a counter representing local query changes. The contract describes it as a query `fetchKey`, allowing a state update to force an immediate read.
- `underWay`: whether the device reports an update operation that has not finished.
- `commandSentAt`: the timestamp of the most recent command sent by the current tab, or `null` when no command is awaiting confirmation.

The module exports `NO_REFRESH` as the neutral value:

```typescript
const NO_REFRESH = {
  revision: 0,
  underWay: false,
  commandSentAt: null,
};
```

The `revision` value is part of the contract even though the refresh hook receives only `underWay` and `commandSentAt`. A surrounding query or state layer can use the revision to force an immediate read, while this hook handles ongoing interval-based reads.

## Activity Detection

`deviceOsUnderWay` is a pure function with no React or browser dependencies. It returns `true` when either of the following is true:

1. At least one device status is `OsUpdateOnDeviceStatus.INSTALLING`.
2. At least one device status is `OsUpdateOnDeviceStatus.RESTART_PENDING` while `rebootPending` is not `OsRebootPending.YES`.

The second condition accounts for two related reports that do not necessarily arrive together. The update status can say that a restart is pending before the device's own reboot-pending field catches up. Once the device reports `OsRebootPending.YES`, that particular combination is no longer considered underway.

```mermaid
flowchart TD
    ActivityInput["Statuses and Reboot Pending"] --> InstallingCheck{{"Installing status?"}}
    InstallingCheck -->|"Yes"| Active["Underway is true"]
    InstallingCheck -->|"No"| RestartCheck{{"Restart pending status?"}}
    RestartCheck -->|"No"| Inactive["Underway is false"]
    RestartCheck -->|"Yes"| RebootCheck{{"Reboot pending is YES?"}}
    RebootCheck -->|"No"| Active
    RebootCheck -->|"Yes"| Inactive
```

### Activity Examples

| Statuses | Reboot pending | Result | Reason |
| --- | --- | --- | --- |
| Empty list | Any value | `false` | No recognized active status exists. |
| `INSTALLING` | Any value | `true` | Installation is still underway. |
| `RESTART_PENDING` | `YES` | `false` | The device has caught up with the restart-pending report. |
| `RESTART_PENDING` | Not `YES` | `true` | The update report is ahead of the device reboot report. |
| Unrecognized status | Any value | `false` | Unknown statuses are ignored by this predicate. |
| `INSTALLING` and `RESTART_PENDING` | `YES` | `true` | The installing status independently keeps activity active. |

## Polling Lifecycle

`useDeviceOsUpdatesRefresh` installs a React effect whose dependencies are the subscription state, activity state, command timestamp, and the supplied `refetch` function. The effect creates an interval only when there is a reason to poll:

- The subscription must be open.
- Either `underWay` must be `true`, or `commandSentAt` must contain a timestamp.

When those conditions are not met, the effect returns without creating a timer.

```mermaid
sequenceDiagram
    participant View as Device View
    participant Hook as Refresh Hook
    participant Guard as Subscription Guard
    participant Timer as Poll Timer
    participant Query as Device Query

    View->>Hook: Provide refetch, underWay, commandSentAt
    Hook->>Guard: Read subscription state
    Guard-->>Hook: Subscription open or closed
    alt Subscription closed or no activity
        Hook-->>View: Do not create interval
    else Polling eligible
        Hook->>Timer: Create 15 second interval
        Timer->>Hook: Tick
        Hook->>Hook: Check command window, visibility, session
        Hook->>Query: Call refetch when allowed
        Query-->>View: Updated device state enters store
    end
```

### Timer Conditions

Each interval tick evaluates the following conditions in order:

1. **Post-command expiry:** If the device is not otherwise underway, a command timestamp exists, and more than `AFTER_COMMAND_MS` has elapsed, the interval clears itself and stops.
2. **Tab visibility:** If `document.visibilityState` is not `visible`, the read is skipped.
3. **Session health:** If `sessionPollsAllowed()` returns false, the read is skipped.
4. **Refetch:** Otherwise, the hook calls `refetch()` and deliberately consumes any rejection with `catch(() => undefined)`.

The interval remains alive through skipped visibility or session checks. A later tick can retry when the tab becomes visible or the session becomes eligible again.

```mermaid
flowchart TD
    Tick["Interval tick"] --> ExpiryCheck{{"Command-only polling expired?"}}
    ExpiryCheck -->|"Yes"| Stop["Clear interval"]
    ExpiryCheck -->|"No"| VisibleCheck{{"Tab is visible?"}}
    VisibleCheck -->|"No"| Skip["Skip this tick"]
    VisibleCheck -->|"Yes"| SessionCheck{{"Session polls allowed?"}}
    SessionCheck -->|"No"| Skip
    SessionCheck -->|"Yes"| Refetch["Call refetch"]
    Refetch --> Continue["Wait for next tick"]
    Skip --> Continue
```

## Command-Aware Refreshing

A command initiated by the current tab can reach the device asynchronously. The device may therefore still report its old state immediately after the user selects an action such as Install Now or Restart Now.

`commandSentAt` closes that timing gap. While the timestamp is present, the hook continues to poll for up to ten minutes, even if `underWay` is still false. This lets the UI observe the device writing down the command and transitioning into an update or restart state.

Once `underWay` becomes true, the normal activity-based polling path takes over. The ten-minute cutoff applies only when the device is not otherwise underway:

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> CommandWindow: commandSentAt is set
    CommandWindow --> CommandWindow: less than ten minutes and no activity
    CommandWindow --> Active: device reports activity
    CommandWindow --> Idle: ten minutes elapsed
    Active --> Active: device remains underway
    Active --> Idle: activity ends and no command window remains
```

The module does not itself clear `commandSentAt`; the surrounding state owner is responsible for updating that value as command state is acknowledged or replaced.

## Refetch and Store Interaction

The hook treats `refetch` as an asynchronous read supplied by its caller. It does not await the promise inside the timer callback and does not expose a loading or error state. A failed read is intentionally ignored for that tick so that the next interval can try again.

The expected data path is:

1. The device view or query layer derives `underWay` using the current device reports.
2. The caller renders or invokes `useDeviceOsUpdatesRefresh` with that state and its query-specific `refetch` function.
3. The hook schedules a read when subscription, command, and activity conditions permit it.
4. The query layer writes the response into its application store.
5. The view consumes the updated store state and may derive a new `underWay` value.
6. React re-runs the effect when the relevant inputs change, replacing the interval if necessary.

This design keeps transport and caching decisions outside the module while making the refresh policy reusable for device OS-update views.

## React Effect and Cleanup Behavior

The effect returns a cleanup function whenever it creates an interval. Cleanup calls `clearInterval(timer)` and therefore covers:

- Component unmounting.
- A change in subscription state.
- A change in `underWay`.
- A change in `commandSentAt`.
- A change in the `refetch` function identity.

When the effect re-runs, React cleans up the previous interval before applying the new effect. This prevents multiple polling timers from accumulating when device state transitions between idle, command-waiting, and active states.

## Timing and Resource Characteristics

| Setting | Value | Effect |
| --- | ---: | --- |
| `DEVICE_OS_POLL_MS` | 15,000 ms | At most one scheduled tick every 15 seconds per mounted eligible hook. |
| `AFTER_COMMAND_MS` | 600,000 ms | Command-only polling stops after ten minutes. |
| Visibility gate | Visible tab only | Background tabs do not issue scheduled reads. |
| Session gate | `sessionPollsAllowed()` | Unhealthy or disallowed sessions do not issue scheduled reads. |
| Error behavior | Ignore current rejection | A failed read does not terminate the timer. |

The implementation uses `setInterval`, so the callback may be delayed by browser scheduling or event-loop load. It does not attempt to compensate for delayed ticks or run an immediate read when the interval is created. Immediate reads can be initiated by the surrounding query or by the `revision` mechanism described in the refresh contract.

## Integration Guidance

A device OS-update screen should:

1. Obtain a stable query-specific `refetch` function.
2. Derive `underWay` from the latest statuses and reboot-pending value with `deviceOsUnderWay`.
3. Record the command timestamp when the current tab sends an install or restart command.
4. Pass those values to `useDeviceOsUpdatesRefresh`.
5. Allow the query/store layer to publish the refetched device state back to the view.
6. Avoid creating a second polling loop for the same device state unless it has a distinct, documented purpose.

A conceptual integration looks like this:

```typescript
const underWay = deviceOsUnderWay({
  statuses: device.osUpdateStatuses,
  rebootPending: device.rebootPending,
});

useDeviceOsUpdatesRefresh(refetchDevice, {
  underWay,
  commandSentAt,
});
```

The example describes the data contract rather than a complete screen implementation. The command handler, query hook, and store remain responsible for their own types and lifecycle.

## Operational Edge Cases

### Subscription Closes During Polling

When `useSubscriptionOpen` changes to false, the effect is re-evaluated and the active timer is cleaned up. No further scheduled reads occur until the subscription is open again.

### The Tab Is Hidden

A hidden tab keeps its interval but skips the read. Once the browser reports a visible state on a later tick, polling can continue without reconstructing the hook.

### Session Polling Is Temporarily Disallowed

`sessionPollsAllowed()` is evaluated for every tick. A temporary false result skips only that tick and does not clear the timer.

### A Read Fails

The rejection from `refetch()` is swallowed. The current view remains unchanged, and a later eligible tick attempts another read.

### Device State Arrives in Separate Reports

The combination of `RESTART_PENDING` and a reboot-pending value other than `YES` is treated as active. This avoids prematurely stopping polling during the period when the update status and device reboot report are temporarily inconsistent.

### Command Window Expires Before Device Activity Appears

If ten minutes pass while `underWay` remains false, the timer stops. The module assumes that the command-only observation window has ended; a later state transition must be handled by a new command timestamp or another refresh trigger.

## Testing Considerations

Tests for this module should cover both the pure predicate and the effect lifecycle.

### Predicate Tests

- Installing status returns true.
- Restart-pending status with reboot pending not equal to `YES` returns true.
- Restart-pending status with reboot pending equal to `YES` returns false when no installing status exists.
- Unknown and empty statuses return false.
- Installing remains true regardless of the reboot-pending value.

### Hook Tests

- A closed subscription creates no interval.
- No activity and no command timestamp creates no interval.
- Active work creates a 15-second interval.
- A command timestamp creates an interval even when `underWay` is false.
- Hidden tabs skip refetches.
- Disallowed sessions skip refetches.
- Refetch rejection does not throw from the interval callback or stop future ticks.
- Command-only polling clears the timer after the ten-minute threshold.
- Cleanup clears the interval when dependencies change or the component unmounts.
- The latest `underWay`, timestamp, and `refetch` values are used after effect re-evaluation.

## Summary

Software Os Updates Device Hooks provides a small refresh policy around device OS-update state. `deviceOsUnderWay` handles the cross-report state interpretation, while `useDeviceOsUpdatesRefresh` provides subscription-aware, visibility-aware, session-aware polling. The bounded post-command window ensures that commands are observable even before the device reports them, and interval cleanup keeps the policy safe for changing React lifecycles.
