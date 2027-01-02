# Settings Utils

## Purpose

The Settings Utils module provides the pure presentation, validation, comparison, and request-mapping logic used by workspace settings screens. It concentrates rules for access grants, API-key scope, default access presets, customer labels, and API-key lifecycle status so that forms and tables can share one consistent interpretation of backend data.

The module is intentionally UI-framework independent. Its functions accept plain values and return plain objects, strings, or booleans. Data fetching and mutation remain in neighboring settings hooks, while this module translates fetched state into form choices, display text, GraphQL-shaped input, and actionable status information.

## Module Location

The implementation is under `apps/web/src/app/(app)/settings/utils/` in the OpenFrame OSS Frontend application. The five source files have distinct responsibilities:

| Source file | Responsibility |
| --- | --- |
| `access-offer.ts` | Derives the roles and customer scope that a person may grant, validates changes to a form choice, compares choices, and maps a choice to an access input. |
| `access-words.ts` | Defines built-in role names and turns customer counts and readable names into stable display data. |
| `api-key-access.ts` | Resolves the effective role and customer scope of an API key, validates key-access choices, and maps choices to API-key requests. |
| `api-key-status.ts` | Presents enabled and disabled states and determines whether a key may be regenerated or deleted. |
| `default-access.ts` | Maps saved workspace access presets to their role and customer scope and checks whether the current user may assign them. |

## Architecture Overview

Settings pages supply current identity, customer, role, and key data through settings hooks. Settings Utils applies the access rules in a predictable pipeline:

```mermaid
flowchart TD
    SettingsHooks["Settings hooks and API-key records"] --> AccessInputs["Access choices and access records"]
    AccessInputs --> Offer["Access offer derivation"]
    Offer --> Validation["Choice validation and withdrawal checks"]
    Validation --> RequestMapping["GraphQL and API-key request mapping"]
    AccessInputs --> AccessView["Effective key-access view"]
    AccessView --> CustomerWords["Customer display words"]
    CustomerWords --> SettingsUI["Settings forms, tables, and summaries"]
    AccessInputs --> Status["API-key status rules"]
    Status --> SettingsUI
    Presets["Saved access preset"] --> PresetMapping["Preset presentation and permission check"]
    PresetMapping --> SettingsUI
```

The module has three principal boundaries:

1. **Access policy boundary**: `access-offer.ts` and `default-access.ts` express what a user can grant.
2. **Presentation boundary**: `access-words.ts`, `api-key-access.ts`, and `api-key-status.ts` turn normalized state into user-facing values.
3. **Request boundary**: `accessInput` and `accessRequest` convert selections into the shapes expected by the backend hooks.

## Access Grant Model

### Access Choices

`AccessChoice` represents an unfinished or completed access form:

- `role` is either a selected `GrantableRole` or `null` when no role has been chosen.
- `customers` is either a list of selected `CustomerOption` values or `null`.
- A `null` customer list is meaningful. It represents the broad scope implied by the selected role and offer, rather than an empty selection.

`AccessOffer` extends the grantable access returned by the settings grantable-access hook with `picksCustomers`. The flag records whether the current form is operating with customer scoping enabled.

### Deriving an Offer

`accessOffer(access, scopeOn)` removes choices that cannot be granted safely in the current context:

- Customer scope is considered usable only when it is enabled and the user has at least one customer.
- A user with access to every customer keeps the full role list.
- A customer-limited user receives only unlocked roles when customer scoping can name at least one customer.
- Locked roles are excluded for customer-limited access because they inherently represent every customer.
- The returned `picksCustomers` value preserves whether customer selection is enabled, even when no customer is currently available.

This prevents the form from offering a role whose effective scope would exceed the grantor's own authority.

### Resolving Customer Scope

The access helpers distinguish three concepts:

| Concept | Meaning |
| --- | --- |
| `null` customer choice | Every customer, when the role and offer permit it. |
| Empty customer list | No customer selected. This is invalid for requests that require at least one named customer. |
| Non-empty customer list | An explicit customer scope. |

`takesCustomers` returns `true` only when a role exists, the role is not locked, and customer picking is enabled. `chosenCustomers` then returns the selected customers, defaults to every customer for an unrestricted offer, or falls back to the grantor's available customers for a restricted offer.

### Handling Stale Form State

Access can change while a form is open. `withdrawnAccess` detects selections that are no longer grantable:

- It reports a role that disappeared from the current offer.
- It reports named customers that are no longer among the grantor's available customers.
- It returns field-specific messages so a form can place the error beside the affected control.

`accessProblems` in `api-key-access.ts` builds on this check and additionally rejects a customer-scoped choice with zero selected customers. An empty object means the choice is currently valid.

### Comparing and Mapping Choices

`sameChoice` compares roles by ID and compares customer selections as sets. Consequently, customer ordering does not make two otherwise identical choices different.

`accessInput` creates the input used for a person or invitation:

- The role is represented by `roleId`.
- An explicit customer scope is represented as `{ all: false, ids: [...] }`.
- Every-customer access omits the `customers` field.
- Organization IDs are converted to global IDs with the `Organization` type name before being sent to GraphQL.

```mermaid
flowchart LR
    FormChoice["AccessChoice"] --> Scope["chosenCustomers"]
    OfferState["AccessOffer"] --> Scope
    Scope -->|"null means every customer"| GlobalScope["Omitted customer input"]
    Scope -->|"selected customers"| ExplicitScope["Organization global IDs"]
    FormChoice --> RoleCheck["withdrawnAccess"]
    OfferState --> RoleCheck
    RoleCheck --> Problems["Field-level access problems"]
    GlobalScope --> AccessInput["Person or invitation input"]
    ExplicitScope --> AccessInput
```

## Customer Display Words

`CustomersInWords` is the shared presentation shape for customer scope:

- `customers` contains the headline text, such as `Every customer`, one readable customer name, a count, or a no-customers message.
- `customerNames` contains readable names sorted with locale-aware comparison.
- `unnamedCustomers` counts customers whose names are not available to the viewer.

`ALL_CUSTOMERS` is the canonical every-customer value. `customersInWords` preserves the total count while exposing only names the caller is allowed to read. This is important for API-key summaries: an inaccessible organization ID must never be displayed as a raw identifier.

`namesUnder` supplies a secondary line only when more than one customer name is available. With zero or one name, the headline already communicates the useful information and no secondary line is returned.

The module also centralizes the built-in role labels:

- `Admin`
- `Technician`
- `Read-only`

The Owner role is deliberately not included as a normal assignable built-in role. It is transferred rather than granted through ordinary person or key access choices.

## API-Key Access

### Effective Role Semantics

An API key can either carry its own role or follow the signed-in owner's role:

- A key without `roleId` follows the owner. Its displayed role is derived from the owner's access.
- A key that follows an Owner acts as `Admin`; keys do not act as Owner.
- Known built-in role IDs use the canonical built-in labels.
- Unknown role IDs are resolved from `AccessNames.roles`, allowing custom roles to remain displayable.

`ownKeyRoleName` performs the owner-role conversion, while `isBuiltInRole` identifies IDs recognized by the key-role map.

### Effective Customer Scope

`keyAccessView` returns a `KeyAccessView` that combines role text with `CustomersInWords`:

- Owner-following keys use the owner's current customer scope.
- A key with no customer payload or with `customers.all` set uses `ALL_CUSTOMERS`.
- A key with explicit organization IDs resolves names through `AccessNames.customers`.
- Unreadable customer names contribute to `unnamedCustomers` but are not substituted with IDs.
- `isNaming` remains true while names are loading or when one or more required names are unavailable.

`keyRoleText` appends `(follows yours)` when the key inherits its owner's role. This makes the dynamic nature of such a key visible in the settings UI.

### API-Key Request Mapping

`accessRequest` maps a valid selection to the `NewApiKey` fields used by the API-key hook:

- No selected role produces an empty request, because an unconfigured key follows its owner.
- A role produces `roleId`.
- An explicit customer list produces `{ all: false, organizationIds: [...] }`.
- Every-customer scope omits the customer field.

Unlike `accessInput`, this mapping preserves the raw organization IDs required by the API-key hook's request contract.

## API-Key Lifecycle Status

`apiKeyStatus` evaluates `disabledReason` before `enabled`. This ordering matters because an expired key may still carry `enabled: true` while being unusable.

| Condition | Label | Variant |
| --- | --- | --- |
| Known expired key | `EXPIRED` | `warning` |
| Owner access reduced | `ACCESS REDUCED` | `error` |
| Owner removed | `OWNER REMOVED` | `error` |
| Unknown disabled reason | `DISABLED` | `error` |
| Enabled without a disabled reason | `ACTIVE` | `success` |
| Disabled without a system reason | `INACTIVE` | `grey` |

`isDisabledBySystem` treats any non-null disabled reason as system-disabled. `canRegenerate` allows regeneration for ordinary keys and expired keys, but refuses regeneration after owner access was reduced or the owner was removed. `canDelete` allows deletion once a key is inactive or system-disabled.

`disabledExplanation` returns explanatory copy for system-disabled keys. Expiration includes the formatted expiry date and explains that regeneration creates a new secret. Access reduction and owner removal explain that the system disabled the key permanently through the shared `KEY_DISABLED_BY_SYSTEM` message. A key without a disabled reason returns `null`.

```mermaid
flowchart TD
    KeyRecord["API-key record"] --> ReasonCheck{{"Disabled reason present?"}}
    ReasonCheck -->|"No"| EnabledCheck{{"Enabled?"}}
    EnabledCheck -->|"Yes"| Active["ACTIVE"]
    EnabledCheck -->|"No"| Inactive["INACTIVE"]
    ReasonCheck -->|"Yes"| ReasonType{{"Known reason?"}}
    ReasonType -->|"Expired"| Expired["EXPIRED and regenerable"]
    ReasonType -->|"Access reduced"| Reduced["ACCESS REDUCED and locked"]
    ReasonType -->|"Owner removed"| Removed["OWNER REMOVED and locked"]
    ReasonType -->|"Unknown"| Disabled["DISABLED and locked"]
```

## Default Access Presets

`default-access.ts` translates the generated `AccessPreset` enum into a small presentation model, `PresetAccess`:

- `ADMIN_ALL_CUSTOMERS` gives Admin access to every customer.
- `TECHNICIAN_ALL_CUSTOMERS` gives Technician access to every customer.
- `TECHNICIAN_NO_CUSTOMERS` gives Technician access with no customers initially.
- `READ_ONLY_ALL_CUSTOMERS` gives Read-only access to every customer.

`ACCESS_PRESETS` exposes the enum values in declaration order for selectors. `presetAccess` returns the known presentation or `undefined` for a value this build does not understand. This makes the mapping tolerant of a newer backend enum value.

`newPeopleAccess` applies the saved preset when it applies to the current context. When it does not apply, it falls back to Admin with every customer, matching the module's safe default behavior.

`mayGive` checks whether the grantor can assign the preset:

1. The grantor must possess the preset's role.
2. If the preset grants every customer, the grantor must itself have every-customer access.
3. A customer-limited grantor may give a no-customer preset because that does not exceed the grantor's scope.

## Data and Dependency Boundaries

The module consumes local settings contracts and shared application utilities:

- `use-grantable-access` supplies `GrantableAccess`, `GrantableRole`, `CustomerOption`, and the current grantor scope.
- `use-api-keys` supplies API-key records, creation input shapes, disabled-reason values, and the system-disabled explanation.
- Relay ID helpers provide global-ID conversion and raw organization-ID extraction.
- Shared formatting and presentation helpers provide pluralization, empty-value handling, date formatting, and exhaustive enum mapping.
- The generated schema enum supplies the supported default-access preset values.

At runtime, this frontend uses the pinned OpenFrame frontend core artifact and shared Rust/common dependencies recorded by the repository's ecosystem metadata. Settings Utils itself does not publish an independent package and contains no direct network or persistence layer.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. **Never widen access during presentation**: derived offers and preset checks must not grant more than the current user's access.
2. **Treat `null` deliberately**: in access inputs, omitted customer scope means every customer; it does not mean no customers.
3. **Use IDs for equality, not labels**: role IDs and customer values are the stable identity fields.
4. **Do not expose unreadable identifiers**: missing customer names should increase `unnamedCustomers`, not appear as raw IDs.
5. **Check disabled reasons before enabled state**: system-disabled keys have precedence over the record's enabled flag.
6. **Keep role semantics consistent**: an Owner's API key acts as Admin, and an owner-following key must remain visibly distinct from a key with a fixed role.
7. **Keep request shapes separate**: person or invitation inputs use global organization IDs, while API-key requests use the API-key hook's raw organization-ID shape.

## Typical Data Flow

A settings form generally follows this sequence:

1. Load grantable roles and customers through the settings hook.
2. Call `accessOffer` with the current customer-scope toggle.
3. Store an `AccessChoice` as the user changes role and customers.
4. Call `accessProblems` before enabling submission.
5. Re-evaluate `withdrawnAccess` if the grantor's access changes while the form is open.
6. Map the accepted choice with `accessInput` or `accessRequest`, depending on the feature.
7. Render summaries through `customersInWords`, `keyAccessView`, and `apiKeyStatus`.

```mermaid
sequenceDiagram
    participant Hook as "Settings hook"
    participant Form as "Settings form"
    participant Utils as "Settings Utils"
    participant API as "Backend request"

    Hook->>Form: Load roles, customers, and current access
    Form->>Utils: Derive accessOffer
    Utils-->>Form: Available roles and scope rules
    Form->>Utils: Validate AccessChoice
    Utils-->>Form: Field errors or valid result
    Form->>Utils: Map accepted choice
    Utils-->>Form: Request payload
    Form->>API: Submit access or API-key mutation
    API-->>Form: Updated record
    Form->>Utils: Build display words and status
    Utils-->>Form: Summary values for rendering
```

## Testing Considerations

Tests for this module should emphasize boundary cases rather than only common UI paths:

- A customer-limited user with no customers receives no grantable role that requires customer naming.
- Locked roles never accept a customer-specific selection.
- Reordering selected customers does not change `sameChoice`.
- A stale role or customer is reported by the correct field in `withdrawnAccess`.
- Missing customer names are counted but never rendered as identifiers.
- Owner-following keys track the current owner role and customer scope.
- An expired key takes precedence over `enabled: true` and can be regenerated.
- Unknown disabled reasons degrade to `DISABLED` and remain non-regenerable.
- Unsupported access presets return `undefined` rather than producing an unsafe presentation.
- A customer-limited grantor cannot assign an every-customer preset.

## Summary

Settings Utils is the policy-and-presentation layer for workspace access settings. It keeps role scope, customer scope, API-key inheritance, default access, and key lifecycle behavior aligned across forms and summaries. Its pure helpers make state transitions explicit, preserve backend distinctions such as omitted versus empty customer scope, and provide a single place to enforce least-privilege behavior in the settings UI.
