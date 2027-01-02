# Tickets Requester

The Tickets Requester module implements requester identity for ticket creation, ticket details, and ticket lists. It combines form state, customer-aware person selection, device-based suggestions, GraphQL reads, and requester removal into one boundary around the tickets experience.

The module is intentionally defensive about partial identity data. A requester can be a currently known contact, a removed contact represented only by stored name and phone data, or no requester at all. Optional requester fields are queried separately from the main ticket documents so an unavailable client-identity capability does not prevent the rest of a ticket page or list from rendering.

## Module Scope

The Tickets Requester module covers four closely related concerns:

- **Requester domain types and rules** — `PersonOption`, customer membership checks, prefill conversion, saved-requester presentation, and customer-change behavior.
- **Requester field behavior** — React Hook Form integration, identity-gate loading behavior, customer synchronization, and device/person suggestion callbacks.
- **Primary-user suggestions** — deterministic rules for suggesting devices for a person, suggesting a person for a device, warning about a person/device mismatch, and describing suggestions.
- **Requester GraphQL contracts** — ticket-level requester reads, ticket-list requester reads, open-ticket lookup, and unlink mutation contracts.

The supplied implementation is a utility-and-integration module rather than a standalone route. It is consumed by ticket creation and ticket presentation flows in the surrounding tickets application.

## Architecture Overview

```mermaid
flowchart LR
    TicketForm["New Ticket Form"] --> RequesterField["Requester Field"]
    RequesterField --> RequesterRules["Requester Form Rules"]
    RequesterField --> Suggestions["Primary User Suggestions"]
    RequesterField --> IdentityGate["Client Identity Gate"]
    RequesterRules --> PersonOptions["Person Options"]
    Suggestions --> DeviceAndPerson["Device and Person Context"]
    RequesterQuery["Requester GraphQL Contracts"] --> TicketDetails["Ticket Details"]
    RequesterQuery --> TicketList["Ticket List"]
    RequesterQuery --> OpenTickets["Requester Open Tickets"]
    RequesterQuery --> Unlink["Unlink Requester"]
    TicketDetails --> RequesterPresentation["Requester Presentation"]
    TicketList --> RequesterPresentation
    TicketForm --> TicketMutation["Ticket Creation"]
    RequesterRules --> TicketMutation
```

## Core Data Model

### Person Options

`PersonOption` is the view-model used by the requester picker. It contains:

- `value` — the person identifier used by the form.
- `label` — the display name shown in the picker.
- `description` — optional secondary text.
- `customers` — the organizations where the person may be selected.

The option deliberately carries customer membership because requester validity depends on the ticket customer. This allows the form to reject stale selections before submission rather than relying only on a backend error.

### Stored Requesters

`TicketRequesterPerson` is the API shape for the person associated with a ticket. It includes display name, job title, email, and typed phone numbers. Its `profileId` is nullable: when a contact has been removed, the ticket can retain the stored identity details without retaining a selectable profile.

`TicketRequester` groups the source and person information:

- `requesterSource` identifies how the requester was recorded, such as a technician pick or email sender.
- `requesterPerson` contains the person snapshot or is null.

A ticket with no requester has both values set to null.

## Requester Selection Rules

The requester form applies the following rules:

1. A person can be selected only when they belongs to the ticket's customer.
2. If a ticket has no customer and the selected person belongs to exactly one customer, that customer is copied onto the ticket.
3. If the customer changes, the requester is retained only if they belong to the new customer.
4. If the customer becomes absent, the current requester is not automatically removed by `requesterAfterCustomerChange`; the form can preserve the choice until a customer is selected again.
5. A prefilled requester is displayed immediately, even when the full person directory is not available yet.
6. A removed contact is displayed from the stored ticket snapshot, but its synthetic display value is not a selectable profile identifier.

```mermaid
flowchart TD
    Start["Requester Selected"] --> HasCustomer{{"Ticket Has Customer?"}}
    HasCustomer -->|"Yes"| CheckMembership["Check Person Customer Membership"]
    HasCustomer -->|"No"| OneCustomer{{"Person Has Exactly One Customer?"}}
    OneCustomer -->|"Yes"| SetCustomer["Set Ticket Customer"]
    OneCustomer -->|"No"| KeepCustomer["Leave Customer Unchanged"]
    SetCustomer --> UpdateDevice["Clear Device Unless Selection Keeps Device"]
    KeepCustomer --> UpdateDevice
    CheckMembership -->|"Valid"| SaveRequester["Save Requester"]
    CheckMembership -->|"Invalid"| ClearRequester["Clear Requester"]
    UpdateDevice --> SaveRequester
```

### `isPersonAt`

`isPersonAt` checks whether a person option lists the supplied organization. An absent organization is never treated as a valid customer context. Prefilled labels with no customer metadata therefore cannot accidentally pass the membership check.

### `requesterAfterCustomerChange`

`requesterAfterCustomerChange` preserves a requester when the person remains at the newly selected customer. It returns null when the person is no longer valid for that customer. This mirrors the backend constraint that a requester outside the ticket's customer must not be submitted.

### `customerOfPickedPerson`

`customerOfPickedPerson` provides the single-customer auto-fill behavior used when a person is chosen before a ticket customer. It does not override an existing customer and does not guess when the person belongs to multiple customers.

### Prefill and Saved Identity

`requesterOfPrefill` converts route-level ticket prefill data into a `PersonOption`. It uses the supplied requester name when available and falls back to the identifier for a stable label.

`savedRequester` converts the ticket requester snapshot into a picker-compatible display option. A missing profile is represented with a non-selectable placeholder value while the stored requester name remains visible.

## Requester Field Integration

`RequesterField` is the React integration point. It connects the requester domain rules to React Hook Form and the requester picker components.

### Form State

`useRequesterPick` maintains the selected person object separately from the form's `requesterId` value. The form value remains the source of truth for whether the field is unset, explicitly set to no requester, or populated. The local person state supplies the label and customer metadata needed to render and validate the selection.

The three observable states are:

- `undefined` requester identifier — nothing has been chosen yet.
- `null` requester identifier — the user explicitly chose no requester.
- A non-empty identifier — a requester is selected and the local option supplies its display data.

Calling `pick` updates both the local option and the form value, then clears the field error. Calling `afterCustomerChange` clears an invalid requester by setting the form value back to `undefined`.

### Identity Gate and Loading Behavior

The field uses `useClientIdentityGate` to avoid issuing or rendering identity-dependent UI when the capability is unavailable. When the gate is off, the field renders nothing. While the gate is loading, the field renders only when a prefilled requester already exists, preserving the form's layout for a page opened for a specific person.

When the gate is loading and the field remains visible, `LoadingWhen` communicates that requester data is being loaded. Once the gate is on, the field renders both the picker and the suggestion row.

### Customer and Device Coordination

Selecting a person can set the ticket customer when the person belongs to exactly one customer. A normal person selection clears the device because the ticket's device may no longer agree with the new customer. A person selected from a device suggestion uses `keepDevice`, preserving the device that caused the suggestion.

Selecting a suggested device writes its identifier to the form and pins its label through the parent callback. The field delegates the actual device and person rendering to `RequesterSuggestions`, keeping form synchronization in this module's integration boundary.

## Primary-User Suggestions

The primary-user suggestion helpers model the relationship between a ticket requester and a device without performing their own data access. They rely on data already obtained from the person profile or device record.

### Device Suggestions for a Person

`devicesToSuggest` returns devices that belong to the selected organization only when:

- no device is currently selected, and
- a ticket organization exists.

It returns no suggestions when a device is already picked or the ticket has no customer. This prevents the field from proposing devices from an ambiguous customer context.

### Person Suggestion for a Device

`personToSuggest` returns the device's primary user unless the device is shared. A shared device intentionally produces no person suggestion because it has no single requester implied by ownership.

### Mismatch Warning

`mismatchWarning` compares the selected requester with a device's primary user. It returns a warning when they differ, but it never blocks ticket creation. It returns no warning when the device is shared, has no primary user, has no requester, or already matches the requester.

This distinction is important: the primary user is a useful signal, not an authorization constraint.

### Suggestion Copy

`devicesSuggestionLine` turns a device collection into concise helper text. It distinguishes a single device from multiple devices and returns no copy for an empty collection.

```mermaid
flowchart TD
    DevicePicked["Device Picked"] --> Shared{{"Shared Device?"}}
    Shared -->|"Yes"| NoPerson["Suggest Nobody"]
    Shared -->|"No"| HasPrimary{{"Has Primary User?"}}
    HasPrimary -->|"No"| NoPerson
    HasPrimary -->|"Yes"| SuggestPerson["Suggest Primary User"]
    SuggestPerson --> RequesterPicked{{"Requester Already Picked?"}}
    RequesterPicked -->|"No"| OfferPerson["Offer Person Suggestion"]
    RequesterPicked -->|"Yes"| Compare["Compare Requester and Primary User"]
    Compare -->|"Different"| Warn["Show Non-blocking Warning"]
    Compare -->|"Same"| NoWarning["Show No Warning"]
```

## GraphQL Contracts

The requester query module defines isolated GraphQL documents and TypeScript response shapes for requester-specific reads.

### Ticket Detail Requester

`GET_TICKET_REQUESTER_QUERY` reads requester data for a single ticket, including:

- ticket identifiers and organization identifier,
- requester source,
- profile identifier,
- display name and job title,
- email,
- phone numbers and phone types.

The query is intentionally separate from the main ticket query. The module comments document that the identity fields are available only when the client identity capability is enabled and that a query requesting an unsupported field can fail as a whole.

### Ticket List Requesters

`GET_TICKET_ROW_REQUESTERS_QUERY` accepts global ticket identifiers and uses a node lookup to retrieve the compact requester projection needed by ticket-list rows. It requests only the ticket identifier, requester source, and requester profile/display name.

The list can therefore continue to display its ordinary rows if the supplemental requester read is unavailable. Requester enrichment is additive rather than a prerequisite for list rendering.

### Open Tickets for a Requester

`GET_REQUESTER_OPEN_TICKETS_QUERY` filters tickets by requester identifiers and optional status identifiers. It returns ticket number, title, and a filtered count, with sorting and page size supplied by variables. The expected presentation order is newest board position first.

This query supports the Requester section's “Also open” view without loading the entire ticket representation for each related ticket.

### Unlinking a Requester

`UNLINK_TICKET_REQUESTER_MUTATION` clears the requester for a ticket using `TicketIdInput`. The response includes the ticket identifier and structured user errors.

A successful unlink is idempotent for a ticket that already has no requester. A requester refusal is represented through `userErrors`, including an optional code, field path, and human-readable message.

```mermaid
sequenceDiagram
    participant UI as "Ticket UI"
    participant Gate as "Identity Gate"
    participant Graph as "Chat GraphQL"
    participant Form as "Ticket Form"

    UI->>Gate: Check client identity capability
    Gate-->>UI: Capability state
    UI->>Graph: Read ticket requester or row requesters
    Graph-->>UI: Requester snapshot
    UI->>Form: Convert snapshot to display option
    Form-->>UI: Render requester state
    UI->>Graph: Read open tickets for requester
    Graph-->>UI: Related open tickets
    UI->>Graph: Unlink requester when requested
    Graph-->>UI: Ticket result and user errors
```

## Failure and Compatibility Behavior

The module is designed for mixed backend capability states:

- Identity-dependent fields are gated rather than assumed to exist everywhere.
- Ticket-list requester data is a supplemental read, so failure should not remove the base list.
- A removed contact remains readable through stored identity fields even though it is no longer selectable.
- Device/requester disagreement produces a warning only.
- Shared devices do not infer a person.
- Customer changes clear invalid requester selections before submission.
- GraphQL user errors are returned as structured data instead of being treated as transport-level success.

The query module also documents a gateway compatibility constraint: its variables must not use a key named `profileId`. Callers should pass the declared `personIds` and `ids` variables exactly as defined by the operations.

## Integration With the Wider Tickets System

The module depends on adjacent ticket infrastructure for the surrounding form, generated schema enums, route prefill data, client-identity gating, requester picker presentation, and GraphQL transport. Its own responsibility is to define the requester-specific state and contracts; ticket creation, device data loading, and final mutation orchestration remain outside this module.

At runtime, the principal flow is:

1. A ticket form receives an optional requester prefill.
2. The requester field checks the identity gate and watches customer and device form values.
3. A user selects a requester, a device, or an offered primary-user suggestion.
4. Customer membership and device relationships update the form or produce a non-blocking warning.
5. Ticket detail and list surfaces read requester snapshots through supplemental GraphQL operations.
6. The requester section can load related open tickets or unlink the requester through dedicated operations.

## Maintenance Guidance

When changing this module:

- Keep `PersonOption` compatible with the picker and customer-membership rules.
- Preserve the distinction between `undefined`, `null`, and a populated requester identifier.
- Keep shared-device behavior free of inferred person suggestions.
- Treat requester/device mismatch as advisory unless the product contract explicitly changes.
- Update the isolated GraphQL response types and documents together.
- Preserve the separate-read behavior for optional identity fields.
- Use the generated `MachineUse` and `PhoneType` values rather than duplicating enum strings.
- Add or update tests for customer transitions, prefilled requesters, removed contacts, shared devices, and partial identity capability.

## Summary

Tickets Requester is the identity boundary for ticket workflows. Its form rules keep requester selections aligned with customers, its suggestion helpers use device primary-user relationships without over-constraining ticket creation, and its isolated GraphQL contracts enrich ticket details and lists while remaining compatible with deployments that do not expose identity fields.