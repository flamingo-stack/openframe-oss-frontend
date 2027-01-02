# Incidents Settings

## Overview

The Incidents Settings module provides the shared data model and mutation actions for configuring incident response behavior at two scopes:

- **Tenant defaults**, represented by a null `organizationId`.
- **Customer-specific settings**, represented by a customer organization ID.

The module currently contains two focused TypeScript files under `apps/web/src/app/(app)/incidents/incident-settings/`:

- `incident-settings-fields.ts` defines the Relay inline fragment, normalized settings value types, and the conversion from Relay data to UI-facing values.
- `use-incident-settings-actions.ts` defines the client-side mutation hook for saving response-time settings, saving automatic ticket settings, and restoring customer sections to tenant defaults.

The module does not render a page by itself. Instead, it supplies a stable settings contract and actions to the tenant settings page, customer tab, and any other Incident Settings surface.

## Responsibilities

The module is responsible for:

1. Reading the `IncidentSettings` GraphQL object through Relay inline data.
2. Converting generated enum values into known application enum values.
3. Representing inheritance from tenant defaults separately from customer-owned configuration.
4. Saving each settings section as an atomic mutation.
5. Re-linking mutation responses into the correct Relay root field because `IncidentSettings` has no object ID.
6. Providing success and error feedback through the shared toast mechanism.
7. Allowing customer-level sections to be reset independently.

It deliberately leaves presentation, field controls, labels, and routing to the consumers of the module.

## Architecture Overview

The module is a small adapter between GraphQL, Relay's normalized store, and settings UI consumers.

```mermaid
flowchart LR
    Consumer["Tenant or customer settings UI"] --> Fields["incident-settings-fields.ts"]
    Consumer --> Actions["use-incident-settings-actions.ts"]
    Fields --> Fragment["Relay inline fragment"]
    Fragment --> Incident["IncidentSettings GraphQL object"]
    Actions --> Response["Response times mutation"]
    Actions --> Tickets["Ticket settings mutation"]
    Actions --> Reset["Section reset mutation"]
    Response --> Link["Relay root-field relinking"]
    Tickets --> Link
    Reset --> Link
    Link --> Store["Relay store"]
    Store --> Consumer
```

### Component Boundaries

| Component | File | Responsibility |
|---|---|---|
| `incidentSettingsFieldsFragment` | `incident-settings-fields.ts` | Declares the inline GraphQL selection used by settings queries and mutation payloads. |
| `AcknowledgementLasts` | `incident-settings-fields.ts` | Describes one acknowledgement timeout entry by severity. |
| `IncidentSettingsValues` | `incident-settings-fields.ts` | Defines the normalized settings shape consumed by UI code. |
| `toIncidentSettings` | `incident-settings-fields.ts` | Converts Relay inline data into `IncidentSettingsValues`. |
| `useIncidentSettingsActions` | `use-incident-settings-actions.ts` | Exposes save, reset, and aggregate loading actions for one settings scope. |
| `Done` | `use-incident-settings-actions.ts` | Defines the optional completion callback used after either successful or failed mutations. |
| `linkAnswer` | `use-incident-settings-actions.ts` | Places a mutation response into the relevant Relay root field. |

## Settings Data Model

### Settings Scope

`IncidentSettingsValues.organizationId` identifies the scope represented by the value:

- `null` means the tenant-level defaults.
- A non-null raw `Organization.organizationId` means one customer's settings.

Each configurable section also exposes an `own` flag:

- `responseTimes.own` is true when the customer stores its own response-time section.
- `tickets.own` is true when the customer stores its own ticket section.
- Tenant defaults always expose `own` as false.

This separates the value currently shown from the question of where that value comes from. A customer can therefore display effective settings while still offering a restore-defaults action for an inherited section.

### Response Times

The `responseTimes` section contains `lasts`, an ordered list of acknowledgement durations:

- `severity` is an `InsightSeverity` enum value.
- `minutes` is a number of minutes or `null`.
- A null `minutes` value means acknowledgement for that severity never expires.
- Entries are expected to be ordered from most severe to least severe by the settings source.

The module preserves nullability when mapping the GraphQL response. It does not manufacture a default timeout or reinterpret a null duration.

### Automatic Ticket Creation

The `tickets` section contains `minSeverity`:

- An `InsightSeverity` value means incidents at that severity or above can open a ticket automatically, according to the server's interpretation of the configured threshold.
- `null` means no incident severity automatically opens a ticket.

The module stores the effective value and the ownership flag together so consumers can distinguish an inherited null from a customer-owned null.

## GraphQL Selection and Normalization

The inline fragment selects the following server fields:

- `organizationId`
- `responseTimes.source`
- `responseTimes.acknowledgementLasts.severity`
- `responseTimes.acknowledgementLasts.minutes`
- `tickets.source`
- `tickets.autoTicketMinSeverity`

`toIncidentSettings` reads the fragment with Relay's `readInlineData`. It then performs three normalization steps:

1. Converts a missing organization ID to `null`.
2. Converts `IncidentSettingsSource.OWN` into the section-level `own` boolean.
3. Filters unknown `InsightSeverity` values with `knownValue` rather than exposing an enum value that this build cannot label or render.

This filtering is intentional. A server can add a severity before the current frontend build knows how to display it, and the module avoids creating an unlabeled UI row in that situation.

```mermaid
flowchart TD
    GraphQL["IncidentSettings response"] --> Read["readInlineData"]
    Read --> Scope["Normalize organizationId"]
    Read --> Source["Map source to own"]
    Read --> Severity["Validate known severity"]
    Severity --> Filter["Drop unknown severity entries"]
    Scope --> Values["IncidentSettingsValues"]
    Source --> Values
    Filter --> Values
```

## Mutation Actions

`useIncidentSettingsActions(organizationId, customerName)` creates three Relay mutation committers and returns four public values:

- `saveResponseTimes`
- `saveTickets`
- `restoreDefaults`
- `isSaving`

Every mutation response spreads `incidentSettingsFields_settings`, so the server returns the complete effective settings for the scope after the change.

### Saving Response Times

`saveResponseTimes` accepts acknowledgement entries and a success title. It sends:

- `organizationId`, which is null for tenant defaults.
- `acknowledgementLasts`, mapped from the UI-facing `AcknowledgementLasts` entries.

The mutation is `updateIncidentResponseTimes` and uses `IncidentResponseTimesInput`.

A customer's first save of this section makes the section customer-owned, as described by the hook's contract. The hook does not decide ownership locally; it sends the input and uses the server's returned `IncidentSettings` object as the authoritative result.

### Saving Ticket Settings

`saveTickets` accepts an `InsightSeverity | null` threshold and a success title. It sends:

- `organizationId`, which is null for tenant defaults.
- `autoTicketMinSeverity`, including null when automatic ticket creation should be disabled.

The mutation is `updateIncidentTicketSettings` and uses `IncidentTicketSettingsInput`.

### Restoring Defaults

`restoreDefaults` is available only for a customer scope. When `organizationId` is null, it returns without committing a mutation.

For a customer, the hook maps the UI section ID to the generated `IncidentSettingsSection` enum:

| UI section ID | GraphQL section |
|---|---|
| `responseTimes` | `IncidentSettingsSection.RESPONSE_TIMES` |
| `tickets` | `IncidentSettingsSection.TICKETS` |

It then calls `resetOrganizationIncidentSettingsSection` with the customer organization ID. Resetting drops the customer's override for that section, allowing the effective value to come from tenant defaults again.

## Relay Store Integration

### Why Explicit Relinking Is Required

`IncidentSettings` has no ID field that Relay can use to identify and merge a mutation response with the record read by a page. The module therefore links each mutation payload into the appropriate root field manually.

`linkAnswer` receives the mutation payload field name and the scope organization ID:

- For tenant defaults, it sets the root `incidentSettings` linked record.
- For customer settings, it sets `organizationIncidentSettings` with `{ organizationId }`.

This ensures the next render reads the mutation answer through the same root field that originally supplied the settings.

```mermaid
flowchart TD
    Commit["Mutation commit"] --> Payload["Mutation payload"]
    Payload --> RootField["Read mutation root field"]
    RootField --> TenantCheck{{"Tenant scope?"}}
    TenantCheck -->|"Yes"| TenantRoot["Link root incidentSettings"]
    TenantCheck -->|"No"| CustomerRoot["Link root organizationIncidentSettings by organizationId"]
    TenantRoot --> Updated["Updated settings read by page"]
    CustomerRoot --> Updated
```

### Mutation Response Invariant

The module treats every successful mutation response as the complete settings state for the affected scope. Callers should discard the transient form state or pending draft once the mutation settles and use the linked Relay data as the displayed source of truth.

## Feedback and Loading Behavior

The hook uses `useToast` for user-visible mutation feedback and `getRelayErrorMessage` for normalized error descriptions.

On success, the feedback handler:

1. Shows a success toast with the caller-provided title.
2. Uses the current scope as the toast description: the customer name when available, otherwise `This customer`, or `Tenant defaults`.
3. Calls `onSettled`, if supplied.

On failure, it:

1. Shows a destructive `Error` toast.
2. Uses the Relay error message, falling back to `Failed to save the Incident Settings`.
3. Calls `onSettled`, if supplied.

`isSaving` is true while any response-time save, ticket save, or reset mutation is active. Consumers can use this aggregate flag to disable the settings surface or show a shared pending state.

The `onSettled` callback runs for both successful and failed requests. This lets a caller clear a local interaction state without duplicating success and error handling.

## End-To-End Flow

```mermaid
sequenceDiagram
    participant UI as "Settings UI"
    participant Hook as "Incident Settings actions"
    participant Relay as "Relay"
    participant API as "GraphQL API"
    participant Store as "Relay store"

    UI->>Hook: Edit one section
    UI->>Hook: Save response times or ticket settings
    Hook->>Relay: Commit mutation with organizationId
    Relay->>API: Send mutation input
    API-->>Relay: Return complete IncidentSettings payload
    Relay->>Hook: Run linkAnswer updater
    Hook->>Store: Link payload to scope root field
    Store-->>UI: Re-render effective settings
    Hook-->>UI: Show success or error toast
    Hook-->>UI: Invoke onSettled
```

## Integration Guidance

### Choosing A Scope

Pass `null` for `organizationId` when editing tenant defaults. Pass the customer's raw organization ID when editing customer settings. Do not use the display name as the scope identifier; `customerName` is only used to make toast descriptions more useful.

### Rendering Ownership Controls

Use the section-level `own` flags to decide whether a customer section is inherited or overridden. Do not infer ownership from the effective values, because a customer-owned section can legitimately contain null or otherwise default-looking values.

### Handling Unknown Severities

Consumers should render the normalized `lasts` array returned by `toIncidentSettings`. They should not assume that every server entry is present, because unknown severity values are intentionally omitted.

### Reset Controls

Only expose restore-defaults controls for customer settings. The hook already guards the tenant-default case, but disabling the control in the UI makes the scope behavior clear to users.

### Pending State

Use `isSaving` for section-level or page-level pending behavior. If a consumer needs to know which section is being saved, it should track that presentation detail separately; the module intentionally exposes one aggregate flag.

## Error And Consistency Considerations

- The Relay updater exits safely when a mutation root field is absent.
- A mutation error still invokes `onSettled`, preventing a caller from remaining indefinitely in a local pending state.
- The server response, rather than optimistic local assumptions, determines ownership and effective values after a save or reset.
- Enum values are narrowed through `knownValue`, reducing the risk of rendering unsupported server data.
- Reset is not attempted for tenant defaults because there is no parent scope from which tenant defaults could inherit.

## Maintenance Notes

When adding a new Incident Settings section:

1. Extend the section ID-to-GraphQL enum map in `use-incident-settings-actions.ts`.
2. Add the section's fields to `incidentSettingsFieldsFragment`.
3. Add the corresponding normalized value shape and conversion logic in `toIncidentSettings`.
4. Add a dedicated mutation action and updater link if the section has independent save semantics.
5. Preserve the complete-payload invariant so mutation answers can replace the scope's root settings record.
6. Update the ownership and reset behavior consistently for tenant and customer scopes.

When adding a new severity on the server, update the generated enum and the UI label mapping before expecting it to appear in this module. Until then, `knownValue` will omit the value from normalized output.

## Source Files

- `apps/web/src/app/(app)/incidents/incident-settings/incident-settings-fields.ts`
- `apps/web/src/app/(app)/incidents/incident-settings/use-incident-settings-actions.ts`
