# Ticket Types Use Device Primary User Menu

## Overview

The Ticket Types Use Device Primary User Menu module is a device-facing interaction layer in the OpenFrame web application. Despite its ticket-type grouping, the supplied components primarily implement device ownership, Windows MDM actions, disk-encryption presentation, remote-access selection, device-trash navigation, and incident or operational UI contracts.

The module combines Relay reads, feature-flag gates, subscription and session-health checks, RBAC requirements, polling, mutation-backed menus, and resilient presentation helpers. Its central device-page concern is the relationship between a device's primary user and its operational state:

- A device can be assigned a primary user, marked as spare, marked as shared, or remain unassigned.
- A primary-user menu exposes the valid state transitions and a removal action.
- Windows MDM adds Lock, How to Unlock, View Recovery Key, and Wipe actions.
- Disk Encryption and MDM banners present the same backend state in different device-page surfaces.
- Data that can change while a page remains open is polled only when the tab, session, subscription, and permissions allow it.

The module consumes the shared `@flamingo-stack/openframe-frontend-core` package for action menus, icons, UI primitives, feature helpers, hooks, and utilities. It also uses the repository's Relay schema, generated enum types, device hooks, permission gates, feature gates, routes, and toast infrastructure.

## Scope and Component Map

The supplied component set spans four related areas:

| Area | Main responsibility | Representative components |
| --- | --- | --- |
| Primary-user ownership | Read the device's primary user and build ownership actions | `DevicePrimaryUserMenu` |
| Windows MDM | Build device actions, live state, dialogs, banners, row-level state, and disk-encryption cards | `DeviceMdmMenu`, `MdmTabBannerState`, `MdmDiskEncryptionCard`, `DevicePage` |
| MDM presentation | Convert schema state into labels, menu entries, notices, warnings, and card rows | `MdmMenuItem`, `MdmMenuSource`, `MdmNotEnrolledNotice`, `MdmNotice`, `MdmBannerContext`, `MdmBannerSource`, `MdmTabBanner`, `SentCommand`, `DiskEncryptionCard`, `DiskEncryptionCardRow`, `DiskEncryptionCardSource` |
| Adjacent device and operational UI | Configure remote access, render customer-trash breadcrumbs, and provide incident, knowledge-base, logs, notifications, onboarding, and script contracts included in the ticket-type grouping | The remaining supplied interfaces and view components |

## Architecture Overview

```mermaid
flowchart TD
    DevicePage["Device page"] --> PrimaryUser["Primary-user menu"]
    DevicePage --> MdmMenu["Windows MDM menu"]
    DevicePage --> Encryption["Disk Encryption card"]
    DevicePage --> Banner["MDM tab banner"]
    DeviceRows["Device table rows"] --> RowState["Row MDM context"]
    RowState --> MdmMenu
    PrimaryUser --> Relay["Relay device reads"]
    MdmMenu --> Relay
    Encryption --> Relay
    Banner --> Relay
    Relay --> LastKnown["Last-known state"]
    LastKnown --> Polling["Visible-tab polling"]
    Polling --> Subscription["Subscription and session gates"]
    PrimaryUser --> Permissions["Devices RBAC"]
    MdmMenu --> Permissions
    Encryption --> Permissions
    Banner --> Permissions
    MdmMenu --> Dialogs["MDM dialogs and recovery-key dialog"]
    Banner --> Dialogs
```

The architecture deliberately separates state acquisition from presentation:

1. Relay operations fetch only the fields needed by the relevant surface.
2. `useLastKnown` preserves a valid prior answer during a later failed or incomplete read.
3. Presentation utilities translate backend enums and action availability into stable UI contracts.
4. Hooks add permissions, feature gates, subscription state, and polling behavior.
5. Menus and banners consume the presentation contracts rather than duplicating backend-state rules.

## Primary-User Ownership Flow

`DevicePrimaryUserMenu` is the module's core ownership hook. It returns both the menu items and the card value that the device page draws.

### Returned Contract

```text
DevicePrimaryUserMenu
├── items: ActionsMenuItem[]
└── card: DevicePrimaryUser | loading | unread | unanswered | null
```

The card state has distinct meanings:

- `null`: client identity is disabled, the device is absent, or the query is not applicable.
- `unanswered`: the client identity gate is still loading.
- `loading`: the primary-user query is active and has not produced an answer.
- `unread`: the query completed without a usable primary-user record.
- `DevicePrimaryUser`: the latest known ownership and machine-use state.

The hook asks for the device by `machineId`, checks that the returned record still belongs to the requested device, and preserves the last known answer if a later read fails. This prevents a previous device's user from appearing briefly on a newly opened device page.

### Machine-Use Rules

The menu uses `MachineUse` and `FreeMachineUse` to constrain available actions:

| Current state | Offered mark actions |
| --- | --- |
| `PRIMARY_USER` | None; the menu offers Remove Primary User instead |
| `SPARE` | Mark as Shared |
| `SHARED` | Mark as Spare |
| `UNASSIGNED` | Mark as Spare and Mark as Shared |

Removing a primary user clears the current person identified by the latest card answer and changes the device into a spare. The success toast includes the person's name when available. Mutating actions are disabled while setting the machine use or clearing the primary user, preventing an old read from overwriting a newly committed state.

Every ownership action requires `DEVICES_MANAGE`. Archived or decommissioned devices expose no ownership menu items because the backend treats them as gone.

### Polling and Concurrency Protection

The primary user is polled every 10 seconds, matching the device-details read cadence. Polling occurs only when all of the following hold:

- The client identity gate is on.
- A device is present and is not currently being changed.
- The query is not loading.
- The subscription is open.
- The browser tab is visible.
- Session polling is allowed.

A failed refresh does not erase the last known ownership answer. This favors continuity while still retrying on the next interval.

## Windows MDM Architecture

Windows MDM state is shared across the device header, MDM tab, Security tab, and device rows. The state comes from `DeviceMdm`, while presentation helpers keep the rules consistent across surfaces.

```mermaid
flowchart LR
    Machine["Machine"] --> MdmRecord["DeviceMdm"]
    MdmRecord --> MenuSource["MdmMenuSource"]
    MdmRecord --> BannerSource["MdmBannerSource"]
    MdmRecord --> EncryptionSource["DiskEncryptionCardSource"]
    MenuSource --> MenuItems["MDM menu items"]
    BannerSource --> TabBanner["MDM tab banner"]
    EncryptionSource --> EncryptionCard["Disk Encryption card"]
    MenuItems --> Actions["Lock, Unlock, Recovery Key, Wipe"]
    TabBanner --> Actions
    EncryptionCard --> RecoveryKey["Audited recovery-key reveal"]
```

### `DeviceMdmMenu` and `useMdmMenu`

`useDeviceMdmMenu` obtains live MDM state and delegates menu construction to `useMdmMenu`. The menu order is:

1. Lock Device, or How to Unlock when unlocking is available.
2. View Recovery Key.
3. Wipe Device.

The menu omits actions that the backend does not return. An unavailable action remains visible when the backend supplies it, but is disabled and receives a reason such as:

- The device is not encrypted yet.
- Commands cannot reach a locked device.
- The device has been wiped.
- The action is already pending.
- The device runs Windows Server, where the action is unavailable.

Each item requires `DEVICES_MANAGE`. Wipe uses the error tone when enabled; other enabled actions use the secondary text tone. Recovery-key reveal is separately disabled while its audited reveal request is in flight.

The hook also returns `commandsBlockedReason`. It is non-null for `LOCKED` and `WIPED`, because Remote Shell, Remote Control, Manage Files, Run Script, and Reboot cannot reach those machines. A pending Lock or Wipe does not block commands before the device reports the resulting state.

### Live MDM Reads

`useDeviceMdmSource` enables its Relay operation only when:

- The `windows-mdm` gate is on.
- The device exists, has a machine ID, and is a Windows device.

`useLiveDeviceMdmSource` adds a 10-second polling loop. It also detects a status that returns to the previous value after a command response and triggers an immediate reread. This addresses a race in which a stale `device` record can land after a Lock or Wipe mutation. Pending lock and wipe states do not trigger this rollback reread.

The same source can be supplied by a device table. `useRowMdm` performs one `nodes` query for the visible Windows machines, maps the results by `machineId`, adds `mdmStatus` to each row, and exposes the result through `RowMdmContext`. The row menu can therefore use the same `useMdmMenu` presentation logic without adding MDM fields to the main device-list operation.

## MDM Status and Notice Presentation

The presentation layer treats `DeviceMdm.status` as the authoritative derived state. It does not reconstruct status from enrollment, lock, and wipe fields.

### Card Status

The MDM card displays:

- `ENROLLED`, `LOCK_PENDING`, and `WIPE_PENDING` as Enrolled.
- `LOCKED` as Locked.
- `WIPED` as Wiped.
- Enrollment, unsupported, other-MDM, leaving, and removed states as an empty-state condition.

Unknown values fall back to their backend string, allowing newer server values to remain legible.

### Enrollment and Support Notices

`mdmNotice` explains why OpenFrame does not enroll a device:

- Windows Home cannot enroll in MDM.
- Windows Server cannot use profiles, disk encryption, Lock, or Wipe.
- Another MDM manages the device.
- macOS MDM is not yet available through this presentation set.

`enrollmentFailedNotice` creates the MDM-tab error message and preserves the enrollment reason supplied by Windows when one exists.

## MDM Tab Banner

`useMdmTabBanner` reads the banner fields only when the tab is active, a machine ID exists, and the Windows MDM gate is on. It returns a stable `MdmTabBannerState`:

- `enabled`: whether the banner applies.
- `loading`: whether the gate or first read is pending.
- `banner`: an `AttentionAlert` or null.
- `lastCheckInAt`: the device's last check-in.
- `enrollmentError`: the Windows enrollment reason.
- `refetch`: a refresh callback when a read is active.
- `dialogs`: Lock, Unlock, and Wipe dialogs.

Banner precedence is explicit:

1. Wiped.
2. Wipe sent.
3. Locked.
4. Lock sent.
5. Wipe failed.
6. Lock failed.
7. No banner.

A wiped device can offer Delete Device when permitted. A locked device can offer How to Unlock when that action is available. Failed lock and wipe operations can offer Try Again.

The device identity is checked before drawing a late response, and `useLastKnown` keeps a prior valid record during a transient failure. This lets the banner remain stable when the device page changes tabs or briefly loses connectivity.

## Disk Encryption Card

`diskEncryptionCard` converts the backend's disk-encryption contract into rows, alerts, and actions. `useDiskEncryptionCard` supplies this presentation only for a Windows device while the Windows MDM gate is on. Otherwise, the Security tab keeps its normal device-reported encryption row.

### Applicability

The card is absent when:

- There is no device or the device is not Windows.
- Windows MDM is disabled.
- No MDM record contains disk-encryption data.
- The device is not managed, unless it was already wiped.

The card describes the system drive as `C:` when the backend does not provide a drive name. It does not imply that OpenFrame encrypts every drive; the presentation explicitly identifies the system drive only.

### Row Construction

The card always starts with Status and Drive. It adds key-related rows when a recovery key is stored or expected:

- Protectors.
- Key ID.
- Stored.

It then adds Required by, optionally Last viewed, and finally Recovery key when the backend says the key can be viewed.

Status tone rules include:

- Encrypted: success.
- Failed or not encrypted: error.
- Pending, verifying, or other transitional states: neutral.
- A wiped device: Not reported since the wipe.

A stored key on a wiped device is labeled as an old key and accompanied by a neutral alert explaining that it no longer opens the drive. Failed BitLocker startup uses an error alert and includes the backend error when available. A key expected but not yet received tells the technician that the device will send it at the next check-in.

Recovery-key reveal requires `DEVICES_MANAGE`, is presented through a requirement tooltip, and triggers a reread after the audited reveal completes so Last viewed information can update.

## Shared Loading, Failure, and Freshness Patterns

Across the module, the following patterns are intentional:

### Non-Suspending Reads

Device state hooks use `useNonSuspendingQuery` so menus and cards can draw their surrounding layout while data arrives. The result distinguishes loading, unread, disabled, and known states rather than hiding the entire page behind a single boundary.

### Last-Known State

`useLastKnown` prevents a failed refresh from replacing a useful displayed state with an empty one. Every reader still validates `machineId` before accepting a response, preventing cross-device leakage when navigation changes quickly.

### Polling Discipline

Polling is not unconditional. It is gated by visibility, session health or session polling permission, an open subscription, and the relevant feature and permission gates. Timers are cleaned up on unmount.

### Mutation Locking

Ownership changes, MDM dialogs, recovery-key reveals, and other modal actions disable the relevant controls while a mutation is pending. This prevents duplicate audit records and prevents an earlier read from restoring stale state after a mutation.

### Feature Compatibility

Several operations are isolated because older backends may reject a field or fragment. Device-row MDM fields, optional incident fields, and feature-flagged operations are queried separately so an unsupported field does not take down an unrelated list or page.

## Adjacent Contracts Included in the Module

The ticket-type grouping also contains adjacent UI contracts. They are not part of the primary-user state machine, but they follow the same module conventions.

### Remote Access Permission

`RemoteAccessPermissionSelectProps` defines the new-device selector. It supports Customer Default and explicit remote-access choices. Installer-created devices remain on Customer Default and disable the selector while keeping its layout stable. The displayed Customer Default label can resolve after the customer's mode is read.

### Device Trash Breadcrumbs

`CustomerTrashCrumbsProps` renders customer-aware breadcrumbs as Customers / customer / Trash. It reads the customer name separately, draws a loading crumb while the name is unresolved or offline, and omits the customer level when the customer cannot be read.

### Incident Views and Actions

The incident components provide shared contracts for:

- Incident details and grouped-incident headers.
- Status transitions, acknowledgement, snoozing, resolving, archiving, and reopening.
- Device-specific incident tables with filters and cursor pagination.
- Affected-entity tables that can represent devices, users, or cloud tenants.
- MDM-like action menus with RBAC requirements on incident actions.
- Customer email, insurance-report download, and activity-refresh flows.

These views use the same principles as the device menus: isolate optional reads, preserve visible content during refresh, mark list state stale after mutations, and surface backend errors through toasts or local error sections.

### Knowledge Base Views

The knowledge-base contracts cover folder trees, article assignment, article editing, archive and restore flows, attachment uploads, durable inline images, and folder navigation. They use Relay fragments for colocated row data, temporary attachment IDs before save, explicit assignment targets, and list-refresh markers after mutations.

### Logs, Notifications, Onboarding, and Scripts

The remaining supplied contracts cover:

- Cursor-paged logs with filters, date ranges, layout-aware columns, and detail drawers.
- Notification tables with live-event refresh coalescing and row actions.
- Onboarding accordion steps, completion banners, booking promotion, and scheduling.
- Script and schedule tables, device targeting, execution history, and test-execution monitoring.

They share the module's loading-scope discipline, stale-cursor handling, local pending state, and explicit empty-state presentation.

## End-to-End Device Interaction

```mermaid
sequenceDiagram
    participant Tech as "Technician"
    participant Page as "Device page"
    participant Gate as "Feature and permission gates"
    participant API as "Relay API"
    participant Menu as "Menu presentation"
    participant Toast as "Toast feedback"

    Tech->>Page: Open device
    Page->>Gate: Read identity, MDM and RBAC gates
    Gate-->>Page: Gate results
    Page->>API: Read primary user and MDM fields
    API-->>Page: Device state
    Page->>Menu: Map state to cards, banners and actions
    Menu-->>Tech: Render available actions
    Tech->>Menu: Choose mark, remove, lock, unlock or wipe
    Menu->>API: Commit guarded mutation
    API-->>Menu: Mutation result or error
    Menu->>Toast: Report success or failure
    Menu->>API: Refetch affected state
    API-->>Page: Updated last-known state
```

## Operational Invariants

Maintainers should preserve these invariants when extending the module:

1. Never draw a primary user or MDM record for a different `machineId` than the current page.
2. Keep backend state mapping in presentation utilities rather than duplicating enum logic in views.
3. Do not poll hidden tabs or unhealthy sessions.
4. Keep actions disabled during their own mutation and audited reveal flows.
5. Treat `useLastKnown` as continuity, not as proof that a new read succeeded.
6. Keep optional or version-sensitive GraphQL fields in isolated operations.
7. Use the relevant RBAC requirement on every action that changes device, MDM, incident, or knowledge-base state.
8. Preserve the existing device row and card while a refresh is pending or fails.
9. Ensure dialogs and timers clean up when the page or tab unmounts.
10. Keep loading forms structurally compatible with the loaded surface so late data does not cause avoidable layout shifts.

## Source Locations

The primary implementation is in the repository's device and MDM sources:

- `apps/web/src/app/(app)/devices/hooks/use-device-primary-user-menu.tsx`
- `apps/web/src/app/(app)/devices/mdm/hooks/use-device-mdm-menu.tsx`
- `apps/web/src/app/(app)/devices/mdm/hooks/use-disk-encryption-card.tsx`
- `apps/web/src/app/(app)/devices/mdm/hooks/use-mdm-tab-banner.tsx`
- `apps/web/src/app/(app)/devices/mdm/hooks/use-row-mdm.ts`
- `apps/web/src/app/(app)/devices/mdm/utils/disk-encryption-card.ts`
- `apps/web/src/app/(app)/devices/mdm/utils/mdm-presentation.ts`
- `apps/web/src/app/(app)/devices/mdm/utils/mdm-tab-banner.ts`

The repository publishes `openframe_console` version `0.1.0` and consumes `@flamingo-stack/openframe-frontend-core` from the pinned OpenFrame OSS Library package, `openframe_common` version `v0.0.77`, and `async_nats` version `0.53.1`. The module's supplied web components primarily use the frontend-core package at runtime for shared presentation and interaction primitives.
