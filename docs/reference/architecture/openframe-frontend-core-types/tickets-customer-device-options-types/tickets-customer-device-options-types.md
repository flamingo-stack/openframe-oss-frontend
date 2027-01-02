# Tickets Customer Device Options Types

The Tickets Customer Device Options Types module defines the state contract and orchestration for the Customer and Device autocomplete fields used by the ticket create and edit form. It combines organization and device option queries with debounced search, ticket or route-prefill defaults, and pinned selections that remain visible when pagination or a new search would otherwise remove them.

The module is implemented in `apps/web/src/app/(app)/tickets/components/create-edit/use-customer-device-options.ts`. Although the module is grouped with types, its primary export is the `useCustomerDeviceOptions` React hook, supported by the `CustomerDeviceOptionsInput` and generic `FieldOptions` interfaces.

## Responsibilities

The module has four closely related responsibilities:

- Establish the initial Customer field from the ticket being edited, or from a route prefill when no ticket organization exists.
- Establish the initial Device field from the ticket being edited, or from a route prefill when no ticket device exists.
- Debounce Customer and Device search input before passing it to the underlying organization and device option hooks.
- Preserve selected options in the returned lists and reset the Device field when a Customer is explicitly pinned.

It does not submit tickets, fetch records directly, or render controls. The consuming form supplies the returned `FieldOptions` objects to the appropriate autocomplete components.

## Module Context

The hook sits between the ticket form and the option-query hooks. The form owns the selected organization and device identifiers, while this module owns the transient search text and the selected-option pins needed to keep the UI stable.

```mermaid
flowchart LR
    TicketForm["Ticket Create or Edit Form"] --> OptionsHook["useCustomerDeviceOptions"]
    OptionsHook --> OrgOptions["useOrganizationOptions"]
    OptionsHook --> DeviceOptions["useDeviceOptions"]
    OptionsHook --> Debounce["useDebounce"]
    OptionsHook --> OptionPinning["withOption"]
    TicketForm --> TicketData["Ticket or Route Prefill"]
    TicketData --> OptionsHook
    OrgOptions --> Customers["Customer FieldOptions"]
    DeviceOptions --> Devices["Device FieldOptions"]
```

The option hooks and utility functions are imported from the ticket form and shared frontend-core areas. Their internal request and caching behavior is outside this module's contract; this module consumes their option arrays and loading flags.

## Public Types

### CustomerDeviceOptionsInput

`CustomerDeviceOptionsInput` is the input object accepted by `useCustomerDeviceOptions`:

```typescript
interface CustomerDeviceOptionsInput {
  organizationId: string | null | undefined;
  ticket: Ticket | undefined;
  prefill: TicketPrefill | undefined;
}
```

| Property | Type | Purpose |
| --- | --- | --- |
| `organizationId` | `string \| null \| undefined` | Organization whose devices should be queried. `null` and `undefined` are normalized before calling the device option hook. |
| `ticket` | `Ticket \| undefined` | Existing ticket data used to seed the Customer and Device fields during edit flows. |
| `prefill` | `TicketPrefill \| undefined` | Route-provided fallback values used when the ticket does not provide the corresponding relationship. |

`organizationId` is intentionally independent from the selected Customer object. It represents the organization context used by the Device query, while the customer field can still expose a pinned or initial option during a transition.

### FieldOptions

`FieldOptions<T>` is the generic field adapter returned for both autocomplete fields:

```typescript
export interface FieldOptions<T extends AutocompleteOption> {
  options: T[];
  isLoading: boolean;
  onSearch: (search: string) => void;
  pin: (option: T | null) => void;
}
```

| Property | Type | Behavior |
| --- | --- | --- |
| `options` | `T[]` | Current query results augmented with a pinned selection and the initial ticket or prefill option when applicable. |
| `isLoading` | `boolean` | Loading state forwarded from the corresponding option hook. |
| `onSearch` | `(search: string) => void` | Updates the field's local search text. The query receives the debounced value. |
| `pin` | `(option: T \| null) => void` | Records the selected option so it stays in `options` even if a later search no longer returns it. |

`T` must extend `AutocompleteOption`. The Customer field specializes the type with `AvatarOption`, adding organization image information where available. The Device field uses the base `AutocompleteOption` shape.

## Hook Contract

`useCustomerDeviceOptions` returns two field adapters:

```typescript
type CustomerDeviceOptions = {
  customers: FieldOptions<AvatarOption>;
  devices: FieldOptions<AutocompleteOption>;
};
```

The returned structure gives the form a consistent interface while keeping Customer-specific avatar data separate from Device options.

### Customer Field

The Customer adapter is built from `useOrganizationOptions` with the debounced Customer search. Its options are composed in this order conceptually:

1. Organization query results.
2. The currently pinned Customer, if one exists.
3. The ticket-derived or prefill-derived starting Customer, if one exists.
4. Duplicate suppression and list insertion performed by `withOption`.

Calling `customers.onSearch` updates only the Customer search state. Calling `customers.pin` stores the new Customer, clears the pinned Device, and clears the Device search text. This enforces the relationship that a Device selection belongs to the currently selected Customer.

### Device Field

The Device adapter is built from `useDeviceOptions` with the normalized organization identifier and debounced Device search. Its options are composed from:

1. Device query results.
2. The currently pinned Device, if one exists.
3. The ticket-derived or prefill-derived starting Device, if one exists.
4. Duplicate suppression and list insertion performed by `withOption`.

Calling `devices.onSearch` updates the Device search state. Calling `devices.pin` stores the selected Device without changing Customer state.

## Initial Value Resolution

The private `startCustomer` and `startDevice` helpers implement a ticket-first, prefill-second precedence rule.

### Customer Precedence

The Customer value is resolved as follows:

1. If the ticket has `organizationId`, use it.
2. Use `organizationName` as the label when available; otherwise use the organization identifier.
3. Resolve the organization image with `getFullImageUrl` using the ticket image URL and hash.
4. If the ticket has no organization identifier but the prefill has one, use the prefill identifier and name.
5. Otherwise return `null`.

The ticket image is only available on the ticket-derived path. A prefill Customer contains an identifier and label but no image URL in this helper.

### Device Precedence

The Device value is resolved as follows:

1. If the ticket has `deviceId`, use it.
2. Derive the ticket label with `getTicketDeviceName`, falling back to the device identifier.
3. If the ticket has no device identifier but the prefill has one, use the prefill identifier and device name.
4. Otherwise return `null`.

```mermaid
flowchart TD
    Start["Resolve Initial Field Value"] --> TicketValue{{"Ticket value exists?"}}
    TicketValue -->|"Yes"| TicketOption["Build option from ticket"]
    TicketValue -->|"No"| PrefillValue{{"Prefill value exists?"}}
    PrefillValue -->|"Yes"| PrefillOption["Build option from prefill"]
    PrefillValue -->|"No"| EmptyOption["Return null"]
    TicketOption --> KeepVisible["Pass through withOption"]
    PrefillOption --> KeepVisible
    EmptyOption --> KeepVisible
```

## Search And Pinning Flow

Search text is held locally for each field. The hook applies a 300 millisecond debounce independently to Customer and Device searches. This limits rapid query churn while preserving immediate input updates for the field controls.

```mermaid
sequenceDiagram
    participant Form as Ticket Form
    participant Hook as Options Hook
    participant Debounce as Debounce
    participant Query as Option Query
    participant List as Field Options
    Form->>Hook: onSearch(search text)
    Hook->>Debounce: debounce for 300 milliseconds
    Debounce-->>Hook: stabilized search text
    Hook->>Query: request matching options
    Query-->>Hook: options and loading state
    Hook->>List: merge results with pinned and initial options
    List-->>Form: render options and isLoading
    Form->>Hook: pin selected Customer
    Hook->>Hook: store Customer and clear Device selection
    Hook->>Hook: clear Device search text
    Hook->>List: recompute Customer and Device options
```

## State Model

The hook maintains four pieces of local state:

| State | Initial value | Updated by | Used for |
| --- | --- | --- | --- |
| `customerSearch` | Empty string | `customers.onSearch` | Debounced organization lookup. |
| `deviceSearch` | Empty string | `devices.onSearch` and Customer pinning | Debounced device lookup. |
| `pickedCustomer` | `null` | `customers.pin` | Keeps the selected Customer visible. |
| `pickedDevice` | `null` | `devices.pin` and Customer pinning | Keeps the selected Device visible and is cleared when Customer changes. |

The query hooks receive `useDebounce(customerSearch, 300)` and `useDebounce(deviceSearch, 300)`. A missing organization identifier is converted to `undefined` for `useDeviceOptions` with `organizationId ?? undefined`.

## Component Interaction

```mermaid
flowchart TD
    Input["Customer or Device Input"] --> SearchHandler["onSearch"]
    SearchHandler --> SearchState["Local Search State"]
    SearchState --> DebouncedState["300 Millisecond Debounced Search"]
    DebouncedState --> OrganizationQuery["Organization Option Query"]
    DebouncedState --> DeviceQuery["Device Option Query"]
    CustomerPin["Customer pin"] --> CustomerState["pickedCustomer"]
    CustomerPin --> ClearDevice["Clear pickedDevice and deviceSearch"]
    DevicePin["Device pin"] --> DeviceState["pickedDevice"]
    OrganizationQuery --> CustomerMerge["Customer withOption Merge"]
    DeviceQuery --> DeviceMerge["Device withOption Merge"]
    CustomerState --> CustomerMerge
    DeviceState --> DeviceMerge
    ClearDevice --> DeviceMerge
    InitialCustomer["startCustomer"] --> CustomerMerge
    InitialDevice["startDevice"] --> DeviceMerge
    CustomerMerge --> CustomerOutput["customers FieldOptions"]
    DeviceMerge --> DeviceOutput["devices FieldOptions"]
```

This separation means the query result can change independently from the selected value. `withOption` is used to make the selected or initial value available to the field even when it is not present on the current query page.

## Data And Relationship Invariants

The module encodes several invariants important to the ticket form:

- Customer options are `AvatarOption` values, so a ticket-derived organization can carry an image URL and image hash resolution result.
- Device options are scoped by the supplied `organizationId`.
- Selecting a new Customer invalidates the currently pinned Device and clears the Device search term.
- A selected value is not lost merely because a later search result does not contain it.
- Existing ticket values take precedence over route-prefill values.
- Missing identifiers produce `null` starting values rather than partially constructed options.
- Loading indicators come from the option hooks and are not synthesized from local search state.

## Typical Usage

A ticket form can pass the returned adapters to two autocomplete controls:

```typescript
const { customers, devices } = useCustomerDeviceOptions({
  organizationId,
  ticket,
  prefill,
});

// Conceptual field wiring:
// Customer: options={customers.options}, loading={customers.isLoading}
//           onSearch={customers.onSearch}, onChange={customers.pin}
// Device:   options={devices.options}, loading={devices.isLoading}
//           onSearch={devices.onSearch}, onChange={devices.pin}
```

The exact rendering component and value-submission logic are owned by the consuming ticket form. This module supplies field data and interaction callbacks rather than JSX.

## Operational Considerations

### Organization Changes

A Customer pin clears the local Device selection and search state immediately. The consuming form should also update the `organizationId` input used by the hook so that subsequent Device queries are scoped to the newly selected Customer.

### Edit Forms

When editing a ticket, the ticket's organization and device are injected into the option arrays even if the current query does not return them. This supports rendering an existing relationship before a user searches or when the selected record is outside the current result page.

### Prefilled Create Forms

For a create form opened with route-prefill data, the prefill provides the initial Customer and Device only when the corresponding ticket values are absent. The Customer prefill does not add an avatar image because the prefill helper only has organization identity and display-name data.

### Loading And Search UX

The 300 millisecond debounce is part of the hook's behavior and applies independently to both fields. Consumers should use the returned `isLoading` values for query feedback and should avoid duplicating debounce logic around the returned callbacks.

## Source Components

The module's core components are defined in `apps/web/src/app/(app)/tickets/components/create-edit/use-customer-device-options.ts`:

- `CustomerDeviceOptionsInput` — input contract for organization scope, ticket data, and route prefill.
- `FieldOptions<T>` — generic autocomplete field contract.
- `useCustomerDeviceOptions` — hook that coordinates search, option queries, initial values, and pinning.
- `startCustomer` — private ticket-first Customer option resolver.
- `startDevice` — private ticket-first Device option resolver.

The implementation depends on the ticket option hooks, ticket and route types, ticket device-name formatting, image URL normalization, and the `withOption` list-preservation utility. Those dependencies remain separate so this module can focus on coordinating the two related form fields.
