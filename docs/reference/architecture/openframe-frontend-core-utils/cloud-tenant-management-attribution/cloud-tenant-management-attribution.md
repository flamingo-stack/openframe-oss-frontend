# Cloud Tenant Management Attribution

The Cloud Tenant Management Attribution module is the form-boundary utility layer for assigning directory connection accounts to customers. It translates stored customer bindings and directory rules into the tenant form's state, converts edited form state back into the `updateDirectoryConnection` mutation input, detects whether a save would change persisted attribution, and maps API refusals back to fields that the form can display.

The module is implemented in `apps/web/src/app/(app)/cloud-tenant-management/components/tenant-form/attribution-helpers.ts`. It is intentionally plain TypeScript: the conversion and validation helpers do not require Relay or React at runtime, which keeps their behavior deterministic and straightforward to test.

## Responsibilities

Cloud Tenant Management Attribution owns four related responsibilities:

1. **Stored-state reading** — creates picker options and chooses the form's single-customer or shared-customer mode.
2. **Rule projection** — converts directory rule records into the form's rule shape while refusing to blindly re-submit rule kinds unknown to the current build.
3. **Mutation serialization** — converts form values into `DirectoryConnectionCustomerInput[]` for `updateDirectoryConnection`.
4. **Save and error semantics** — compares the serialized payloads for meaningful changes and translates GraphQL user-error field paths into `react-hook-form` field paths.

It does not fetch customers, issue mutations, render controls, or decide authorization. Those concerns remain with the tenant form, GraphQL fragments and mutations, and the presentation helpers that supply customer labels and inactive-state badges.

## Architecture Overview

The module sits between three representations of the same attribution data:

- **Stored directory data** includes organizations and persisted directory rules.
- **Form data** represents either one customer owning the whole directory or multiple customers owning selected rule values.
- **Mutation data** contains the normalized input accepted by `updateDirectoryConnection`.

```mermaid
flowchart LR
    StoredData["Stored Directory Customers"] --> Reader["readAttribution"]
    Reader --> FormState["Attribution Form Data"]
    FormState --> Serializer["attributionToInput"]
    Serializer --> MutationInput["Directory Connection Mutation Input"]
    MutationErrors["Mutation User Errors"] --> ErrorMapper["attributionFieldPath"]
    ErrorMapper --> FormErrors["Form Field Errors"]
    FormState --> ChangeCheck["attributionChanged"]
    StoredData --> PickerOptions["Picker Customer Options"]
    PickerOptions --> FormState
```

## Core Types

### Bound Customer

`BoundCustomer` is the minimum customer identity needed by the picker. It contains:

- `organizationId`, the stable customer identifier used by form values and mutation input.
- `organization`, the customer option data, including name, image, and status, or `null` when the organization document no longer exists.

A missing organization is not discarded. It is represented to the user as `Unknown customer`, allowing an existing binding to be reviewed and removed rather than silently disappearing.

### Stored Customer

`StoredCustomer` extends `BoundCustomer` with the connection's persisted `rules`. Its rules are sourced from the generated tenant connection GraphQL type and are the input to `readAttribution`.

### Picker Customer

`PickerCustomer` is a `CustomerOption` with an optional badge. `storedOption` builds this representation so that archived or deleted customers remain identifiable in the picker. The option uses the organization name and image when available, and falls back to `Unknown customer` when the organization record is absent.

### Stored Attribution

`StoredAttribution` packages the two values needed to initialize the form:

- `values`, an `AttributionFormData` object.
- `options`, a read-only map keyed by organization ID.

The option map is important for paginated pickers. It preserves the names of already-bound customers even when those customers are not present on the current page, including archived or deleted customers that a new selection cannot introduce.

## Attribution Modes

The form has two modes supplied by `ATTRIBUTION_MODE`:

- **Sole mode** stores one `soleCustomerId` and assigns that customer the whole directory with an `ALL` rule.
- **Shared mode** stores a list of customers, each with one or more rules. A rule may be `ALL` or a value-based rule such as a domain, group, or organizational unit.

The stored representation determines the initial mode using a deliberate normalization rule:

- No stored customer means a new sole-customer form with an empty customer ID.
- Exactly one customer with exactly one `ALL` rule means sole mode.
- Every other stored arrangement means shared mode.

That normalization makes the common “one customer owns the tenant” case simple for the form while preserving multi-customer attribution as an explicit rule list.

```mermaid
flowchart TD
    Start["Stored Customers"] --> HasCustomer{{"Any Customer?"}}
    HasCustomer -->|"No"| SoleEmpty["Sole Mode, Empty Selection"]
    HasCustomer -->|"Yes"| WholeDirectory{{"One Customer With One ALL Rule?"}}
    WholeDirectory -->|"Yes"| SoleSelected["Sole Mode, Selected Customer"]
    WholeDirectory -->|"No"| SharedMode["Shared Mode, Customer Rules"]
```

## Reading Stored Attribution

### `storedOption`

`storedOption` creates the picker-safe option for a bound customer:

1. Calls `inactiveCustomerBadge` with the organization's status.
2. Uses the organization ID as the option ID.
3. Uses the organization's name and image when present.
4. Falls back to `UNKNOWN_CUSTOMER` and a `null` image when the organization record is missing.
5. Adds a badge only when the presentation helper returns one.

This preserves the distinction between an active customer, an inactive customer, and a deleted or unavailable customer without embedding presentation policy in the attribution conversion logic.

### `readAttribution`

`readAttribution` first constructs an option map for every stored customer. It then reads the stored rules:

- In sole mode, it returns the selected organization ID and an empty shared-customer list.
- In shared mode, it maps every stored customer and every stored rule into the form shape.
- A rule kind is passed through only when `knownValue` recognizes it in `DirectoryRuleKind`; an unknown kind becomes an empty form value.
- Rule values retain their IDs, last-known names, and deleted flags.

Unknown rule kinds are therefore visible as an unselected form value rather than being sent back to the server without the current build understanding them. This is a compatibility and safety boundary when persisted data is newer than the frontend.

## Rule Semantics

### Whole-Directory Rules

`isWholeDirectory` recognizes the canonical whole-directory state only when the rule list contains exactly one rule and that rule has kind `DirectoryRuleKind.ALL`. A customer with additional rules is not treated as sole ownership by this predicate.

### Rule Values

`toFormRule` retains each value's:

- Stable `id`, used when serializing the mutation.
- `lastKnownName`, exposed as the form-facing name and allowed to be `null`.
- `deleted` marker, so the form can explain or remove stale selections.

The helper does not resolve names or fetch missing values. It carries the persisted snapshot into the form and leaves display and selection behavior to the form controls.

### Duplicate Value Exclusion

`valuesClaimedElsewhere` returns the IDs claimed by every rule of the requested kind except the rule currently being edited. It excludes the current customer and rule by index, and it ignores rules of different kinds.

This supports picker filtering without conflating different rule namespaces. For example, the same ID can be considered independently across different rule kinds, while a value already used by another rule of the same kind is excluded. The helper does not mutate the form and does not report whether the current rule itself is valid.

```mermaid
flowchart LR
    Customers["All Form Customers"] --> SameKind["Rules With Requested Kind"]
    SameKind --> ExcludeCurrent["Exclude Current Customer And Rule"]
    ExcludeCurrent --> CollectIds["Collect Value IDs"]
    CollectIds --> ClaimedSet["Read-Only Claimed ID Set"]
```

## Serializing Form Values

`attributionToInput` produces the complete customer list that `updateDirectoryConnection` should receive.

### Sole Mode

Sole mode always serializes one customer with one whole-directory rule:

```typescript
[
  {
    organizationId: values.soleCustomerId,
    rules: [{ kind: DirectoryRuleKind.ALL }],
  },
]
```

The helper does not add client-side special handling for an empty ID. Form validation is responsible for preventing an invalid save, while this function remains a direct representation of the selected form state.

### Shared Mode

Shared mode maps each form customer and flattens its rules:

- An empty rule kind is omitted.
- An `ALL` rule is serialized without values.
- Any other recognized rule kind includes the selected value IDs.

The result is a new array and does not mutate the form's customer or rule objects. Display-only value names and flags are intentionally excluded from mutation input.

```mermaid
sequenceDiagram
    participant Form as Form State
    participant Helper as Attribution Helper
    participant API as Update Directory Connection
    Form->>Helper: attributionToInput(values)
    alt Sole mode
        Helper->>Helper: Create one ALL rule
    else Shared mode
        Helper->>Helper: Omit empty kinds and map value IDs
    end
    Helper-->>API: DirectoryConnectionCustomerInput list
```

## Change Detection

`attributionChanged` compares the JSON representations of the serialized form and stored values:

```typescript
JSON.stringify(attributionToInput(values)) !==
  JSON.stringify(attributionToInput(stored))
```

Comparing serialized mutation input rather than raw form state has several intentional effects:

- Switching modes and then returning to the same effective attribution is not a change.
- Display-only names do not count as changes.
- Empty rule kinds do not count because they are omitted from the payload.
- The comparison uses the same shape that would be sent to the API.

The comparison is order-sensitive. Callers should preserve the form's customer and rule ordering when order is meaningful to the surrounding form state. This helper does not sort, deduplicate, or canonicalize the serialized arrays.

The form can use a false result to leave the stored customer set untouched by omitting the customer update from a larger mutation. The helper itself does not construct or execute that larger mutation.

## Mapping API Refusals to Fields

`TenantUserError` aliases the generated `updateDirectoryConnection.userErrors` item type. `attributionFieldPath` converts the API's field path into a `FieldPath<AttributionFormData>` when the form owns a corresponding field.

### Sole Mode Mapping

The form represents the single customer's organization as `soleCustomerId`, while the API may identify it as `customers[0].organizationId`. In sole mode, that API path maps to `soleCustomerId`. Other paths are rejected because the sole-mode form does not draw them.

### Shared Mode Mapping

Shared-mode paths are normalized from bracket notation to dot notation. For example, a value-level path such as `customers[1].rules[0].values[2]` is reduced to the rule's values field. The accepted shapes are:

- `customers.<index>.organizationId`
- `customers.<index>.rules.<index>.kind`
- `customers.<index>.rules.<index>.values`

Any other path returns `null`, including an empty path, a path for a field not rendered by the form, or a path with an unsupported structure. Returning `null` lets the caller keep non-field errors at a form-level or general error surface instead of assigning them to an unrelated control.

```mermaid
flowchart TD
    Error["API User Error Field"] --> Present{{"Field Present?"}}
    Present -->|"No"| General["No Field Mapping"]
    Present -->|"Yes"| Mode{{"Sole Mode?"}}
    Mode -->|"Yes"| SolePath{{"Is customers[0].organizationId?"}}
    SolePath -->|"Yes"| SoleField["soleCustomerId"]
    SolePath -->|"No"| General
    Mode -->|"No"| Normalize["Convert Brackets To Dots"]
    Normalize --> Collapse["Collapse One Value Index"]
    Collapse --> Validate{{"Matches Form Shape?"}}
    Validate -->|"Yes"| SharedField["Shared Form Field"]
    Validate -->|"No"| General
```

## Dependency Boundaries

The module depends on the following contracts:

| Dependency | Role |
|---|---|
| Generated tenant connection fragment type | Supplies the stored customer and rule record shape. |
| Generated save mutation types | Supplies mutation input types and the `TenantUserError` shape. |
| `DirectoryRuleKind` | Defines the known rule-kind values and the `ALL` whole-directory rule. |
| `CustomerOption` | Defines the base picker option shape. |
| `knownValue` | Safely recognizes enum values while reading persisted data. |
| `inactiveCustomerBadge` and `UNKNOWN_CUSTOMER` | Provide customer status presentation and the missing-organization fallback. |
| `attribution.types` | Defines form values, attribution modes, customers, and rules. |
| `react-hook-form` `FieldPath` | Constrains mapped error paths to fields in the form data. |

The presentation dependency is intentionally narrow. Customer labeling belongs to the tenant presentation utilities, while attribution helpers only preserve enough information for the picker and form to make that presentation possible.

## Invariants And Edge Cases

- A missing organization document remains represented as a bound customer with the `Unknown customer` label.
- Archived and deleted customers remain in stored options so existing bindings can be edited or removed, but this module does not bind them anew.
- Exactly one `ALL` rule is the only stored state normalized to sole mode.
- Unknown persisted rule kinds are converted to an empty form kind and are not serialized back by `attributionToInput` unless the user selects a known kind.
- Rule value names are informational; only value IDs are sent to the mutation.
- `valuesClaimedElsewhere` scopes conflicts by rule kind and excludes the rule being edited.
- `attributionFieldPath` returns `null` for errors that cannot be safely assigned to a visible form field.
- `attributionChanged` compares effective mutation input, not incidental form metadata.
- These helpers do not perform network requests, mutate inputs, sort values, or deduplicate customers.

## Typical Form Lifecycle

1. The tenant form reads stored directory customers from its GraphQL connection fragment.
2. It calls `readAttribution` to obtain initial form values and picker options.
3. While selecting rule values, it calls `valuesClaimedElsewhere` to exclude same-kind values already used by another rule.
4. On save, it calls `attributionChanged` against the stored form snapshot.
5. If attribution changed, it calls `attributionToInput` and places the resulting customer list in the directory connection update.
6. If the API returns refusals, the form passes each error field to `attributionFieldPath` and assigns mapped errors to the returned field when non-null.

This lifecycle keeps persistence, form interaction, and error presentation aligned without requiring the helper module to know how the surrounding tenant form renders or submits its controls.

## Source Location

The implementation is located at `apps/web/src/app/(app)/cloud-tenant-management/components/tenant-form/attribution-helpers.ts` in the OpenFrame OSS Frontend repository. The module contains the three public data interfaces, the stored-state reader, the duplicate-value helper, the mutation serializer, the change detector, and the API error-path mapper described above.
