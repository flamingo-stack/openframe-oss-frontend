# User Editing

The User Editing area turns one live directory response into a safe, provider-aware form. It prevents blind writes, limits the mutation to changed fields, and explains why fields are locked.

## Loading A Record

`EditUserRecordLoader` queries `directoryUser` and reads the inline `editUser_person` fragment. It exposes loading, missing, and ready states to the page. A layout effect resolves the state before paint so the form owner can seed its values without allowing the loader to perform the write.

The record contains the account identity, provider source, customer claims, read-only reasons, editable provider fields, manager option, normalized phone target, and form values. The `liveRead` flag indicates whether provider details were returned.

## Validation

`editUserSchema` mirrors backend bounds:

- First name, last name, and department allow up to 64 characters.
- Job title and office location allow up to 128 characters.
- Phone allows up to 64 characters.
- Usage location is normalized to uppercase and must be a two-letter country code when set.
- Leaving date may be null.

Usage location cannot be cleared after it has been set because the provider rejects an empty value while licenses exist.

## Locking Rules

A provider field is locked when the account has no customer claim, the live provider read is missing, or the provider did not list the field in `editableFields`. OpenFrame-created users expose only phone and leaving date. Google Workspace does not expose the Microsoft-specific office and usage location fields.

An account with a deprovisioned read-only reason receives a specific deprovisioned explanation. Otherwise the form explains missing customer scope, directory read-only state, provider ownership, or a failed live read.

## Phone Normalization

The form presents one logical phone field. The source is tracked as mobile, business, or local, and writes return to that source. For business numbers, the edited number is placed first while other business numbers are preserved. This avoids dropping provider values that the form does not display.

## Minimal Update Construction

`toUpdateInput` compares normalized submitted values with the stored record. It sends only changed fields and omits locked fields. Empty strings clear supported text fields; manager and leaving date use null to clear. A customer claim supplies the required organization ID. When no field changed, the function returns null and no mutation should be issued.

Microsoft display names receive a derived update only when the stored display name exactly matched the old first-and-last name. A manually customized display name is preserved.

```mermaid
flowchart TD
    Record["Live EditUserRecord"] --> Lock["Determine field capability"]
    Record --> Seed["Seed normalized form"]
    Seed --> Validate["Validate and normalize values"]
    Validate --> Diff["Compare with stored values"]
    Lock --> Diff
    Diff --> Empty["No changes"]
    Diff --> Input["Minimal UpdateDirectoryUserInput"]
    Input --> Save["Directory mutation"]
```

## Error Mapping

`formFieldOfInput` maps provider mutation field names such as `managerId`, `businessPhones`, and `mobilePhone` back to the single form field users see. Unknown fields and derived `displayName` errors do not claim a form control.

## Maintenance Notes

Treat provider metadata as authoritative. Never seed an editable provider value from a list response, and never send untouched or locked values back to the provider. When adding a field, update the fragment, record conversion, schema, locking map, input conversion, and error-field map together.
