# Customers Hooks Types

The Customers Hooks Types module defines the TypeScript contracts used by the customer-creation hook in the web application. It describes the customer contact and address payload, the optional organization metadata accepted by the create operation, and the minimal organization identity returned by the API.

The module is implemented alongside `useCreateCustomer` in [`apps/web/src/app/(app)/customers/hooks/use-create-customer.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/hooks/use-create-customer.ts). Although the module is cataloged under the shared types area, its contracts are local to the customer creation workflow and are consumed by that hook.

## Purpose and Scope

Customers Hooks Types provides five interfaces:

- `ContactPersonDto` models an individual contact.
- `AddressDto` models a physical or mailing address.
- `ContactInformationDto` combines contacts and both address forms.
- `CreateCustomerRequest` models the request body sent to the organization-create endpoint.
- `CreatedOrganization` models the successful response shape used by the hook.

The types intentionally remain structural and do not contain validation logic, serialization functions, API calls, or UI state. Runtime behavior belongs to `useCreateCustomer`.

## Architecture Overview

The types form a nested request contract. A customer request contains contact information; contact information contains a list of contact people and two addresses. The response contract is deliberately smaller because the create workflow only needs an organization identifier.

```mermaid
flowchart TD
    Request["CreateCustomerRequest"] --> ContactInfo["ContactInformationDto"]
    ContactInfo --> Contacts["ContactPersonDto[]"]
    ContactInfo --> Physical["AddressDto: physical address"]
    ContactInfo --> Mailing["AddressDto: mailing address"]
    Request --> Metadata["Customer metadata"]
    CreateHook["useCreateCustomer"] --> Request
    CreateHook --> Response["CreatedOrganization"]
```

## Type Contracts

### Contact Person

`ContactPersonDto` represents one person associated with a customer:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `contactName` | `string` | Yes | Person's name. |
| `title` | `string` | Yes | Person's role or title. |
| `phone` | `string` | Yes | Contact telephone number. |
| `email` | `string` | Yes | Contact email address. |

All fields are required at the type level. The interface does not specify formatting, normalization, or uniqueness rules for phone numbers or email addresses.

### Address

`AddressDto` is shared by both physical and mailing addresses:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `street1` | `string` | Yes | Primary street address line. |
| `street2` | `string` | No | Additional street or unit information. |
| `city` | `string` | No | City or locality. |
| `state` | `string` | No | State, province, or equivalent region. |
| `postalCode` | `string` | No | Postal or ZIP code. |
| `country` | `string` | No | Country name or code. |

`street1` is the only required address field. The type therefore supports partially completed or regionally variable addresses without introducing separate regional address types.

### Contact Information

`ContactInformationDto` groups the customer-facing contact data:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `contacts` | `ContactPersonDto[]` | Yes | One or more contact records as supplied by the caller. |
| `physicalAddress` | `AddressDto` | Yes | Physical or service address. |
| `mailingAddress` | `AddressDto` | Yes | Mailing address. |
| `mailingAddressSameAsPhysical` | `boolean` | Yes | Indicates whether the mailing address should be treated as the physical address. |

The boolean is retained even when both address objects are present. Consumers can use it to preserve the user's form choice or to let the backend determine whether the two addresses should be synchronized.

### Create Customer Request

`CreateCustomerRequest` is the request body passed to the API client:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Customer or organization name. |
| `category` | `string` | No | Customer category. |
| `numberOfEmployees` | `number \| null` | No | Employee count, when known. |
| `websiteUrl` | `string` | No | Customer website. |
| `notes` | `string` | No | Additional customer notes. |
| `contactInformation` | `ContactInformationDto` | Yes | Contact and address information. |
| `monthlyRevenue` | `number \| null` | No | Monthly revenue, when available. |
| `contractStartDate` | `string` | No | Contract start date in the representation selected by the caller. |
| `contractEndDate` | `string` | No | Contract end date in the representation selected by the caller. |

The optional numeric fields differ from the optional string fields: `numberOfEmployees` and `monthlyRevenue` explicitly allow `null`, while the optional strings allow omission but do not explicitly allow `null`.

### Created Organization

`CreatedOrganization` is a non-exported interface used internally by the hook when typing the API response:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `organizationId` | `string` | No | Organization identifier under the preferred response key. |
| `id` | `string` | No | Alternate identifier key supported by the caller. |

Both properties are optional because the current workflow supports either response shape. The hook returns the response data without converting the keys, so the consuming page is responsible for selecting the available identifier.

## Runtime Integration

The type definitions are coupled to three runtime services:

1. React Query supplies the query client used for cache and session invalidation.
2. `useCustomerLimit` determines whether the current user may be subject to a customer limit.
3. `apiClient` sends the typed request to `/api/organizations` and receives `CreatedOrganization`.

```mermaid
flowchart LR
    Form["Customer form"] --> Hook["useCreateCustomer"]
    Hook --> Limit["useCustomerLimit"]
    Hook --> Client["apiClient.post"]
    Client --> Endpoint["POST /api/organizations"]
    Endpoint --> Result["CreatedOrganization"]
    Result --> Caller["Customer page"]
    Hook --> Session["invalidateAuthSession"]
    Session --> QueryClient["React Query client"]
```

The type module does not own the form, limit policy, endpoint implementation, or session state. It supplies compile-time boundaries between those pieces.

## Create Flow

The hook exposes one operation, `createOrganization`. Its behavior is:

1. Receive a `CreateCustomerRequest`.
2. Send the request to `/api/organizations` through `apiClient.post`.
3. If the response is not successful, throw an `Error` using the API error when available, otherwise use the HTTP status.
4. If the current limit state is anything other than `every`, invalidate the authentication-session query.
5. Return the typed response data.

```mermaid
sequenceDiagram
    participant Caller as Customer page
    participant Hook as useCreateCustomer
    participant Limit as Customer limit hook
    participant API as Organizations API
    participant Session as Auth session cache
    Caller->>Hook: createOrganization(request)
    Hook->>API: POST /api/organizations
    alt response is unsuccessful
        API-->>Hook: error and status
        Hook-->>Caller: throw Error
    else response is successful
        API-->>Hook: CreatedOrganization
        Hook->>Limit: read mayBeLimited state
        alt current user may be limited
            Hook->>Session: invalidate auth session
        else current user is unlimited
            Hook-->>Caller: return response data
        end
        Hook-->>Caller: return response data
    end
```

The session invalidation is conditional and occurs after a successful create. The code comment explains the purpose: a newly created customer is assigned to a limited user, and the refreshed `/me` session reflects that assignment.

## Dependency Relationships

```mermaid
flowchart TD
    Types["Customers Hooks Types"] --> CreateHook["useCreateCustomer"]
    CreateHook --> ReactQuery["@tanstack/react-query"]
    CreateHook --> AuthHook["useAuthSession"]
    CreateHook --> LimitHook["useCustomerLimit"]
    CreateHook --> APIClient["apiClient"]
    APIClient --> OrganizationEndpoint["/api/organizations"]
```

The relationship is primarily one-way: the hook imports the runtime dependencies and uses the local interfaces to type the request and response. The interfaces do not import other customer-domain types.

## Error and State Semantics

### Request Failure

A non-OK response is converted into a thrown error. The message selection is:

1. `resp.error` when the API client provides an error message.
2. `Request failed with status ${resp.status}` when no API error is available.

This means callers should handle `createOrganization` as a rejecting asynchronous operation rather than relying on a failure value in the returned data.

### Session Refresh

The hook computes `mayBeLimited` as `useCustomerLimit() !== 'every'`. The following states therefore trigger session invalidation:

- A limited state.
- An unknown or not-yet-known state.

The latter is intentional according to the implementation comment: an additional `/me` read is acceptable when the limit state is not yet known.

### Successful Response

On success, the hook returns `resp.data` with the `CreatedOrganization` type. It does not:

- Normalize `id` and `organizationId` into one field.
- Update a customer list query directly.
- Validate the shape at runtime.
- Add defaults for missing optional fields.

Those responsibilities remain with the API client, caller, or a separate validation layer.

## Usage Example

The following example shows the shape expected by `createOrganization`. It is illustrative of the TypeScript contract and does not prescribe a date or address formatting policy.

```typescript
const request: CreateCustomerRequest = {
  name: 'Example Customer',
  numberOfEmployees: 25,
  websiteUrl: 'https://customer.example',
  contactInformation: {
    contacts: [
      {
        contactName: 'Alex Morgan',
        title: 'Operations Manager',
        phone: '+1 555 0100',
        email: 'alex.morgan@example.com',
      },
    ],
    physicalAddress: {
      street1: '100 Main Street',
      city: 'Austin',
      state: 'TX',
      postalCode: '78701',
      country: 'US',
    },
    mailingAddress: {
      street1: '100 Main Street',
      city: 'Austin',
      state: 'TX',
      postalCode: '78701',
      country: 'US',
    },
    mailingAddressSameAsPhysical: true,
  },
  monthlyRevenue: null,
};
```

The example uses only fields defined by `CreateCustomerRequest`; consumers may omit optional properties when they have no value.

## Maintenance Guidelines

When changing these contracts, preserve the boundary between data shape and runtime behavior:

- Add fields to the appropriate nested interface rather than flattening contact or address data into the top-level request.
- Decide explicitly whether new optional numeric fields should permit `null`.
- Keep `CreatedOrganization` aligned with all response keys supported by the customer creation flow.
- Update the API response typing if the endpoint begins returning a normalized shape.
- Revisit session invalidation if customer creation no longer affects the authenticated user's organization visibility or limit state.
- Keep validation and formatting rules in the form or validation layer unless the API contract itself requires a shared runtime validator.

## Source Reference

The authoritative implementation is [`use-create-customer.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/hooks/use-create-customer.ts). This file contains both the interfaces documented here and the `useCreateCustomer` runtime behavior.
