# Incidents

The Incidents module is the web application surface for investigating device and organization health signals. It presents incidents in current, snoozed, and archived views; transforms Relay records into UI-safe row and detail models; applies supported lifecycle transitions; and provides an assisted remediation entry point through Mingo.

The module is implemented under `apps/web/src/app/(app)/incidents`. Its five documented source files are:

- [`incidents-tabs.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/incidents/components/incidents-tabs.tsx), which defines tab metadata and the archive action.
- [`snooze-incident-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/incidents/components/snooze-incident-modal.tsx), which validates a snooze duration and returns an absolute resume time.
- [`use-fix-with-mingo.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/incidents/hooks/use-fix-with-mingo.ts), which prepares an incident-specific Mingo conversation.
- [`use-incident-transitions.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/incidents/hooks/use-incident-transitions.ts), which coordinates lifecycle mutations and feedback.
- [`incident-transform.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/incidents/utils/incident-transform.ts), which maps Relay fragment data into table and detail models.

## Purpose and Responsibilities

The Incidents module sits between the incident GraphQL layer and the application UI. Its responsibilities are deliberately separated:

1. **Navigation configuration** — describe each incident tab, its status set, icon, empty state, and whether resolved incidents can be archived from that view.
2. **Presentation modeling** — convert opaque Relay IDs, optional relationships, evidence rows, and future enum values into stable UI models.
3. **Lifecycle management** — expose one transition API over acknowledge, snooze, resolve, archive, and reopen mutations.
4. **Deferred remediation** — retrieve the server-generated prompt for an incident and stage it in Mingo without automatically sending a message.
5. **User feedback and concurrency protection** — provide optimistic updates, success and error toasts, and guards against duplicate actions.

## Architecture Overview

The module uses Relay fragments for reads and Relay mutations for writes. The page-level components consume `IncidentRow` or `Incident`; the transition hook mutates the corresponding Insight record, while the Mingo hook obtains a server prompt and hands a draft to the Mingo launcher.

```mermaid
flowchart LR
    Route["Incidents route"] --> Tabs["Incident tab configuration"]
    Tabs --> Statuses["Current, snoozed, or archived statuses"]
    Statuses --> RelayQuery["Relay incident fragments"]
    RelayQuery --> Transform["Incident transformation"]
    Transform --> Row["IncidentRow table model"]
    Transform --> Detail["Incident detail model"]
    Row --> Transitions["Incident transition hook"]
    Detail --> Transitions
    Transitions --> Mutations["GraphQL Insight mutations"]
    Mutations --> Record["Relay Insight record"]
    Row --> Mingo["Fix with Mingo"]
    Mingo --> Prompt["Incident prompt query"]
    Prompt --> Draft["Prefilled Mingo draft"]
```

## Tab Model and Navigation

`IncidentTabView` is the configuration contract for every Incidents tab. Each entry supplies:

- A display title and icon.
- A read-only list of `InsightStatus` values used to filter the tab.
- An `archiveResolved` flag controlling whether the header exposes the Archive Resolved action.
- A title and description for the empty state.

The three built-in views are:

| Tab | Status source | Archive resolved | Empty-state meaning |
| --- | --- | --- | --- |
| Current Incidents | `CURRENT_INCIDENT_STATUSES` | Yes | All monitored devices are clear. |
| Snoozed Incidents | `SNOOZED_INCIDENT_STATUSES` | No | No incidents are currently paused. |
| Archived Incidents | `ARCHIVED_INCIDENT_STATUSES` | No | No resolved incidents have been retained. |

`INCIDENTS_TABS` derives navigation items from `TAB_IDS.incidents`, so labels and icons remain synchronized with route-recognized tab IDs. `isIncidentsTab` is the type guard for values arriving as ordinary strings. `archiveResolvedAction` centralizes the header action's label, icon, callback, and outline presentation.

## Incident Data Model

### Table Rows

`IncidentRow` is the normalized contract used by list rows and shared action controls. It contains:

- `id`, the Relay global ID used for record updates.
- `insightId`, the stored raw ID used by the incident resolver and Mingo context references.
- `title`, `type`, `severity`, `status`, `snoozedUntil`, and `detectedAt`.
- `machineId`, `hasDevice`, `deviceName`, and `deviceType` for device display and routing.
- `organizationId` and `organizationName` for customer display and filtering.
- An optional `IncidentUser` assignee.

The distinction between `id` and `insightId` is important. Relay's opaque global handle is appropriate for Relay mutations, while downstream incident and context APIs expect the stored identifier. Keeping both prevents accidental use of the wrong identifier at integration boundaries.

### Incident Detail

`Incident` extends `IncidentRow` with detail-only fields:

- `description`, which may be absent.
- `interval`, the detecting query interval in seconds.
- `queryResult`, the optional osquery evidence table.
- `organizationImageUrl`, resolved from the organization's image URL and hash.

Evidence rows are normalized by `toQueryResultRow`. Primitive strings, numbers, and null values remain directly renderable. Nested objects and arrays are serialized as JSON text, preventing an evidence cell from rendering as an unhelpful object string.

### Assignees and Deleted Users

`IncidentUser` stores the raw user ID used by assignment and ownership operations, display name, optional avatar URL, and a `deleted` flag. `toIncidentUser` treats an unresolved user reference as a deleted employee and uses the shared deleted-employee label. This preserves assignment identity while making stale or removed accounts understandable in the UI.

## Relay Transformation Boundary

`toIncidentRow` and `toIncident` consume inline Relay fragment data rather than reaching into generated response shapes throughout the UI. Their mapping behavior is defensive:

- Missing machines remain visible using `machineId` as the fallback device name.
- A missing organization name becomes an empty string.
- Missing snooze timestamps normalize to `null`.
- Missing evidence remains `null`, preserving the difference between no evidence and an empty evidence collection.
- Unknown future status values remain present in rows. They render using their raw value but do not receive unsupported actions.

The transition lookup is similarly compatibility-conscious. `toTransitionTable` turns the server-provided `insightStatusTransitions` collection into a `from`-keyed lookup and filters destination values through `knownValues`. `transitionsFrom` returns an empty list when a source status is absent.

```mermaid
flowchart TD
    Fragment["Relay insight fragment"] --> Read["readInlineData"]
    Read --> RowMap["toIncidentRow"]
    RowMap --> Device["Resolve device name and device presence"]
    RowMap --> User["Resolve assignee summary"]
    RowMap --> RowModel["IncidentRow"]
    Read --> DetailMap["toIncident"]
    DetailMap --> Evidence["Normalize query evidence cells"]
    DetailMap --> Image["Resolve organization image"]
    DetailMap --> DetailModel["Incident"]
```

## Lifecycle Transitions

`useIncidentTransitions` presents a single `transition(target, status)` operation to both list menus and detail headers. The target only needs an incident ID and title, which keeps UI callers independent from mutation-specific payload shapes.

The supported paths are:

| Destination | Mutation | Behavior |
| --- | --- | --- |
| Acknowledged | `acknowledgeInsight` | Immediately commits an optimistic status update. |
| Resolved | `resolveInsight` | Immediately commits an optimistic status update. |
| Archived | `archiveInsight` | Immediately commits an optimistic status update. |
| New | `reopenInsight` | Reopens an incident with an optimistic status update. |
| Snoozed | `snoozeInsight` | Opens the duration modal first, then commits with `snoozedUntil`. |

All non-snooze transitions send `{ input: { id } }`. The snooze confirmation converts a JavaScript `Date` to the GraphQL instant representation. Every mutation supplies an optimistic response containing the target ID, destination status, and a cleared snooze timestamp; the confirmed snooze response restores the calculated timestamp.

### Feedback and Refreshing

The shared completion handler:

- Shows a success toast containing the transition action and incident title.
- Clears the snooze target.
- Calls the optional `onTransitioned` callback, allowing the page to refresh facet counts or other derived state.

Errors use `getRelayErrorMessage`, preserving useful backend transition and concurrent-modification details in a destructive toast. The hook exposes `isMutating` for disabling shared controls and `isSnoozing` for snooze-specific loading state.

```mermaid
flowchart TD
    Action["User chooses transition"] --> IsSnooze{{"Snooze?"}}
    IsSnooze -->|"No"| Commit["Commit selected Insight mutation"]
    IsSnooze -->|"Yes"| Store["Store snooze target"]
    Store --> Modal["Collect amount and unit"]
    Modal --> Until["Calculate resume Date"]
    Until --> Snooze["Commit snoozeInsight"]
    Commit --> Result["Relay payload updates record"]
    Snooze --> Result
    Result --> Success["Success toast and onTransitioned"]
    Commit --> Failure["Error toast"]
    Snooze --> Failure
```

## Snoozing Incidents

`SnoozeIncidentModal` owns the temporary amount and unit selection. Its default is one hour. The amount is parsed with `Number`, not `parseInt`, so fractional input such as `1.5` is rejected rather than silently truncated. A value is valid only when it is an integer between one and `SNOOZE_MAX_AMOUNT`, inclusive.

The modal delegates unit-specific date arithmetic to `snoozeUntil` and passes the resulting `Date` to `onConfirm`. This keeps UI validation separate from transition mutation formatting. The caller controls `open`, receives close events through `onOpenChange`, and may show a pending state while the snooze mutation is in flight.

The transition hook deliberately separates opening the modal from committing the mutation. Calling `transition(target, InsightStatus.SNOOZED)` stores `snoozeTarget`; calling `confirmSnooze(until)` performs the server mutation. `cancelSnooze` discards the pending target without changing the incident.

## Mingo-Assisted Remediation

`useFixWithMingo` supports two related actions through `mingoActionFor`:

- **Fix with Mingo** when no incident-specific session exists. It fetches a fresh prompt with `network-only`, builds a draft using the incident row, and stages that draft in the Mingo launcher. The draft is not sent automatically.
- **Open Mingo Session** when a session already exists. It opens the existing dialog by ID instead of creating another conversation.

The hook reports `pendingId` so the initiating row can display loading state. A ref-based `inFlightRef` is the actual duplicate-click guard because React state can be stale for two clicks in the same frame. The action is disabled when the Mingo dock is not mounted, when a row-level session lookup is still pending, or while another prompt is being prepared.

If the prompt query fails, the hook displays a destructive toast using the Relay error formatter. The `canOpenMingo` result comes from the Mingo launcher store, so the Incidents module does not need to know how the dock is mounted.

## Component Interaction Sequence

```mermaid
sequenceDiagram
    participant User
    participant Table as "Incident table"
    participant Transition as "Transition hook"
    participant Relay as "Relay mutation"
    participant API as "Insight API"
    participant Mingo as "Mingo launcher"

    User->>Table: Choose lifecycle action
    Table->>Transition: transition target and status
    alt status is snoozed
        Transition->>Table: Open snooze modal
        User->>Table: Confirm duration
        Table->>Transition: confirmSnooze resume time
        Transition->>Relay: Commit snoozeInsight
    else status is immediate
        Transition->>Relay: Commit selected mutation
    end
    Relay->>API: Update Insight
    API-->>Relay: Updated Insight payload
    Relay-->>Transition: Complete or error
    Transition-->>Table: Toast and derived-state refresh
    User->>Table: Choose Fix with Mingo
    Table->>Mingo: Fetch prompt and stage draft
    Mingo-->>User: Open prefilled conversation
```

## Integration Contracts

### GraphQL and Relay

The module depends on generated Insight fragments and mutations for the authoritative incident schema. Fragment readers define the data required by list and detail views. Mutation payloads rewrite the Insight record in Relay, allowing subscribers to re-render without a bespoke local cache.

### Shared Frontend Core

The module consumes shared frontend-core types and UI primitives for tab items, page actions, icons, modal controls, and query result rows. It also uses frontend-core's device-name helper and Mingo chat protocol types. Those shared facilities provide presentation and protocol contracts; incident-specific status policy, transformations, and mutation orchestration remain local to this module.

### Route and Status Configuration

Tab IDs are supplied by the application's route configuration, while status groups and transition labels are supplied by incident utility modules. The Incidents module therefore centralizes view composition without duplicating the status taxonomy.

## Operational Considerations

- **Unknown statuses:** Keep unknown rows visible, but do not offer actions that this build cannot prove are supported.
- **Stale relationships:** Treat unresolved devices and users as valid stale data, not as reasons to drop an incident.
- **Optimistic state:** Optimistic responses improve responsiveness, while completion callbacks refresh derived counts and error handlers explain rejected transitions.
- **Identifier boundaries:** Use Relay IDs for Relay operations and stored raw IDs for resolver, filter, route, and Mingo context integrations.
- **Mingo availability:** Do not offer a usable action while the Mingo dock is unavailable or a prompt request is already in flight.
- **Evidence rendering:** Serialize nested evidence values before passing them to the report table.

## Extension Guidance

When adding an incident status or lifecycle action:

1. Update the status taxonomy and transition labels used by the module.
2. Add the corresponding GraphQL mutation and generated Relay type.
3. Extend the switch in `useIncidentTransitions` with an optimistic payload and shared feedback handlers.
4. Decide whether the action belongs in each tab's `IncidentTabView` configuration.
5. Preserve unknown-value behavior in `IncidentRow` and transition-table mapping.
6. Add UI loading and error handling without bypassing the shared mutation hook.

When extending incident data, prefer adding fields to the appropriate Relay fragment and mapping them in `toIncidentRow` or `toIncident`. Keep list-only fields on `IncidentRow` and detail-only fields on `Incident` so table consumers do not depend on detail queries.
