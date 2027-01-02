# Customers Utils

The Customers Utils module provides the type contracts and pure transformation functions used by the customer details and customer edit flows. It translates the legacy organization response shape into a stable customer view model, converts that view model into form-ready values, and builds the write payload expected by the organization update endpoint.

The module is intentionally side-effect free. Network requests, form state management, and validation remain in the surrounding customer hooks and pages. Customers Utils owns the boundary between those concerns: API-shaped organization data enters one side, display and form models pass through the middle, and a complete customer write request leaves the other side.

## Module Scope

Customers Utils contains two source files:

- `map-organization.ts` defines the raw organization response contracts, the customer view model, archive detection, and organization-to-customer mapping.
- `customer-form-mappers.ts` defines preserved server fields and the customer record, form, and write-payload transformations.

The module has no child sub-modules in the supplied module tree.

## Architecture Overview

```mermaid
flowchart LR
    ApiResponse["Legacy Organization Response"] --> Mapper["mapOrganization"]
    Mapper --> CustomerDetails["Customer Details View Model"]
    CustomerDetails --> RecordMapper["recordToForm"]
    CustomerDetails --> PreserveMapper["toPreservedFields"]
    RecordMapper --> FormData["Customer Form Data"]
    PreserveMapper --> Preserved["Preserved Customer Fields"]
    FormData --> WriteMapper["formToWriteInput"]
    Preserved --> WriteMapper
    WriteMapper --> WriteRequest["Create Customer Request"]
```

## Responsibilities

### Normalize Organization Data

`mapOrganization` converts the sparse, nullable `OrganizationNode` returned by the legacy GraphQL route into `CustomerDetails`. The mapper supplies UI-safe defaults for missing strings, numbers, flags, status, addresses, contacts, and timestamps.

### Preserve Fields Not Edited by the Form

`toPreservedFields` captures organization values that the customer form does not edit but the write endpoint still expects. These values include the category, employee count, monthly revenue, and contract dates. Keeping them separately prevents an edit to a name, address, or contact from accidentally clearing unrelated record data.

### Convert Records to Form State

`recordToForm` produces the values displayed by the edit form. It joins note entries into editable text, applies the mailing-address behavior expected by the UI, removes completely blank contacts, and creates one empty contact row when a record has no usable contacts.

### Build the Write Payload

`formToWriteInput` combines edited form data with preserved fields. It trims the name and website, omits blank optional text values, filters blank contact rows, expands address strings into the endpoint's address object, and mirrors the physical address when the mailing-address checkbox is selected.

### Identify Archived Customers

`isArchivedCustomer` provides a narrow status check for pages that can display or restore an archived customer while preventing directory operations that require an active record.

## Data Flow

```mermaid
flowchart TD
    OrganizationNode["Organization Node"] --> MapOrganization["Map Organization"]
    MapOrganization --> Details["Customer Details"]
    Details --> RecordToForm["Record To Form"]
    Details --> ToPreservedFields["To Preserved Fields"]
    RecordToForm --> Form["Editable Form Data"]
    ToPreservedFields --> Preserved["Read-Only Record Fields"]
    Form --> FormToWriteInput["Form To Write Input"]
    Preserved --> FormToWriteInput
    FormToWriteInput --> Request["Organization Write Request"]
```

## Core Contracts

### OrganizationNode

`OrganizationNode` is the local contract for the legacy `/api/graphql` organization node. It includes only the fields consumed by the mapper:

- Identity: `id` and `organizationId`.
- Profile: `name`, `category`, and `websiteUrl`.
- Commercial data: `numberOfEmployees`, `monthlyRevenue`, `contractStartDate`, and `contractEndDate`.
- Record metadata: `updatedAt`, `createdAt`, `isDefault`, `status`, and optional image data.
- Customer information: physical and mailing address nodes plus contact nodes.
- Notes: an optional string.

Most fields are nullable because the legacy response can omit values or return explicit nulls. The mapper, rather than each consumer, is responsible for normalizing those cases.

### OrganizationAddressNode

`OrganizationAddressNode` represents the structured address returned by the API. It supports street, locality, region, postal code, and country fields. The mapper renders present fields as a comma-separated display string and drops missing fields.

### OrganizationContactNode

`OrganizationContactNode` represents one API contact. Its name, title, email, and phone values are nullable at the response boundary. The mapper converts each value to a non-null string before passing it to the form and write layers.

### CustomerDetails

`CustomerDetails` is the normalized view model shared by customer details and edit pages. Important properties include:

- `name`, `industry`, and `website` as non-null display strings.
- Nullable numeric and contract fields for values that may not exist.
- Flattened `physicalAddress` and `mailingAddress` strings.
- The complete `contacts` array in API order.
- `notes` as a string array, even though the current organization node supplies one optional string.
- `status`, `isDefault`, and optional image metadata.

The contact list is intentionally complete. The update endpoint replaces `contactInformation` wholesale, so omitting an existing contact from this model can cause the next save to delete it.

### PreservedCustomerFields

`PreservedCustomerFields` carries values that are not edited in the customer form but are required or accepted by the write request:

- `category`
- `numberOfEmployees`
- `monthlyRevenue`
- `contractStartDate`
- `contractEndDate`

`DEFAULT_PRESERVED_FIELDS` supplies null numeric defaults for new or incomplete records. `toPreservedFields` converts contract timestamps to date-only ISO strings in `YYYY-MM-DD` form.

## Mapping Behavior

### Organization To Customer Details

`mapOrganization` applies the following normalization rules:

1. A missing name, category, or website becomes an empty string.
2. Employee count and monthly revenue remain numeric only when the response value is a number; otherwise they become `null`.
3. `updatedAt` takes precedence over `createdAt`; if both are absent, the current timestamp is used.
4. Missing addresses become empty strings. Present address fields are joined in this order: street 1, street 2, city, state, postal code, and country.
5. A missing or non-array contacts value becomes an empty list.
6. Each contact's nullable fields become empty strings.
7. A present notes string becomes a one-element array; absent notes become an empty array.
8. A missing default flag becomes `false`.
9. A missing status becomes `ACTIVE`.
10. Image URL and hash remain optional and nullable according to the source response.

### Customer Details To Form

`recordToForm` adapts the normalized view model to the edit form:

- Physical and mailing addresses default to empty strings.
- Mailing is considered the same as physical when mailing is empty or exactly equals physical.
- When mailing is the same as physical, the form's mailing value is set to the physical address so the disabled mailing input still displays a meaningful value.
- Completely blank contacts are removed.
- A customer with no usable contacts receives one `EMPTY_CONTACT_ROW`.
- Notes are joined with newline characters.

A contact is blank only when `contactName`, `title`, `phone`, and `email` are all empty. Partial contacts are retained and submitted.

### Form To Write Input

`formToWriteInput` creates the organization write request with these rules:

- The customer name is trimmed.
- The website is trimmed and omitted when blank.
- Notes are omitted when blank.
- Preserved category, employee count, revenue, and contract dates are copied into the request.
- Blank contact rows are filtered out.
- Physical and mailing strings become structured address objects with `street1` populated and all other address fields set to empty strings.
- When `mailingSameAsPhysical` is true, the physical address is used for both address objects.
- The checkbox value is sent as `mailingAddressSameAsPhysical`.

The mapper does not trim notes or address lines. This preserves the form's typed content while allowing the schema or caller to control validation and normalization for those fields.

## Address Handling

The module has two representations for addresses:

| Boundary | Representation | Purpose |
|---|---|---|
| Legacy API response | `OrganizationAddressNode` | Structured nullable fields from the organization query |
| Customer view model and form | String | Display and editing of a single address line |
| Write request | Address DTO | Endpoint-compatible object with `street1`, `street2`, city, state, postal code, and country |

The current form treats each address as one free-text line. Consequently, `formToWriteInput` stores the complete line in `street1` and emits empty values for the remaining structured fields. A future multi-field form can replace this behavior without changing the organization-to-view-model contract.

## Contact Round-Trip Semantics

Contacts require special care because the write endpoint replaces the complete contact-information object rather than merging individual contacts.

```mermaid
flowchart TD
    ResponseContacts["API Contact List"] --> NormalizeContacts["Normalize Nullable Fields"]
    NormalizeContacts --> DetailsContacts["Customer Details Contacts"]
    DetailsContacts --> FormContacts["Form Contact Rows"]
    FormContacts --> FilterContacts["Remove Fully Blank Rows"]
    FilterContacts --> ReplaceContacts["Replace Contact Information On Save"]
```

The safe round trip is:

1. Read every contact returned by the API.
2. Preserve the API order in `CustomerDetails.contacts`.
3. Remove only contacts that are fully blank for form presentation.
4. Let users edit retained contacts or fill the seeded empty row.
5. Filter blank rows before submitting.
6. Send the resulting list as the complete contact collection.

Consumers should not construct a partial contact list unless deleting the omitted contacts is intentional.

## Archived Customer Behavior

`isArchivedCustomer` returns true only when the supplied status is exactly `ARCHIVED`. It accepts `null`, making it safe for loading or absent customer states, and returns false for all other statuses. The helper does not mutate the customer or infer archival state from any other field.

## Invariants And Edge Cases

- Mapping is deterministic for the same input except when both source timestamps are absent, because the fallback timestamp uses the current time.
- Empty strings are used for display-oriented text fields, while nullable numbers and contract dates retain nullability where absence is meaningful.
- The form always has at least one contact row, but the write payload may contain zero contacts after blank-row filtering.
- A blank mailing address is interpreted as equal to the physical address during form initialization.
- Mailing-address equality is exact string equality after mapping; the utility does not normalize casing, whitespace, or address punctuation.
- Contract timestamps are converted through the JavaScript date parser before the date portion is selected. Invalid date strings are not explicitly rejected by this utility and should be validated upstream.
- Optional website and notes values are omitted rather than sent as empty strings, matching the endpoint's unchanged-field behavior described by the mapper.
- Address DTO fields are always present in write output, even when their values are empty.

## Integration Boundaries

Customers Utils sits between four application concerns:

1. The legacy organization query supplies `OrganizationNode`.
2. Customer page and form code consume `CustomerDetails`, `CustomerFormData`, and `PreservedCustomerFields`.
3. The customer creation or update hook supplies the request types and sends the result of `formToWriteInput`.
4. The organization write endpoint receives a complete payload, including preserved values and contact information.

The module does not perform fetching, mutation, navigation, validation, or persistence. Keeping these transformations pure makes them suitable for unit tests and prevents API response quirks from leaking into page components.

## Maintenance Guidance

When adding a field to the customer edit flow:

1. Add it to `OrganizationNode` if it is read from the legacy response.
2. Add the normalized representation to `CustomerDetails` when consumers need it outside the form.
3. Map it in `mapOrganization` with an explicit null or default policy.
4. Add it to `CustomerFormData` and `recordToForm` only when the form edits it.
5. Add it to `PreservedCustomerFields` and `toPreservedFields` when the form does not edit it but the endpoint requires it on writes.
6. Include it in `formToWriteInput` so saves do not discard it.
7. Preserve complete contact and address semantics when changing `contactInformation` behavior.

This sequence keeps the read model, form model, and write model aligned and makes data-loss risks visible during code review.
