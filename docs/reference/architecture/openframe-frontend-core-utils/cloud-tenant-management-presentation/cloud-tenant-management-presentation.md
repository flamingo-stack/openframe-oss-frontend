# Cloud Tenant Management Presentation

The Cloud Tenant Management Presentation module is the presentation boundary for directory connections, consent attempts, provider selection, customer attribution, scopes, and rule configuration. It converts schema-facing values and backend state into stable labels, status tags, alert copy, provider instructions, and support-ready text for the Cloud Tenant Management screens.

The module is implemented in [`tenant-presentation.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/utils/tenant-presentation.ts). It is a utility module rather than a React component: consumers call its functions to keep page rendering, connection details, consent diagnostics, and rule editors consistent.

## Purpose and Responsibilities

Cloud Tenant Management Presentation centralizes decisions that would otherwise be duplicated across the tenant list, tenant details page, consent flow, and customer-binding UI:

- Defines what counts as a readable directory connection.
- Distinguishes a failed connection check from a grant that is still being applied.
- Produces human-readable access hints, result tags, and sync-paused descriptions.
- Turns consent outcomes and consent issue kinds into actionable alerts and status tags.
- Formats a consent issue into support-ticket text while preserving the wire timestamp in UTC.
- Supplies provider-specific copy, logos, labels, and consent instructions.
- Labels directory capabilities, licence filters, and customer-matching rule kinds.
- Handles deleted rule values, inactive customers, unknown providers, and unknown enum values safely.
- Presents attribution counts and connection timestamps for details views.

The module deliberately separates presentation from data fetching and mutation. It does not initiate consent, probe a directory, update a tenant, or persist state.

## Architecture Overview

The module sits between generated schema values and UI components. It relies on shared presentation primitives for provider identity, access-state tags, attribution wording, exhaustive lookup, and date formatting.

```mermaid
flowchart LR
    Schema["Generated directory enums"] --> Presentation["Cloud Tenant Management Presentation"]
    Backend["Tenant and consent response data"] --> Presentation
    Core["OpenFrame frontend core"] --> Presentation
    DateUtils["Application date utilities"] --> Presentation
    Presentation --> TenantList["Tenant list views"]
    Presentation --> Details["Tenant details views"]
    Presentation --> Consent["Consent and reconnect UI"]
    Presentation --> Rules["Attribution rule editor"]
    Presentation --> Support["Support issue details"]
```

### Dependency Roles

| Dependency | Role in this module |
| --- | --- |
| `DirectoryAccessState`, `DirectoryCapability`, `DirectoryConsentIssueKind`, `DirectoryConsentOutcome`, `DirectoryIntuneState`, `DirectoryLicenseFilter`, `DirectoryProvider`, and `DirectoryRuleKind` | Generated schema enums used as the source of truth for known backend values. |
| `accessStateTag` | Supplies the shared access-state label and variant, including the fallback for an unknown state. |
| `providerMark` and `ProviderLogo` | Supply provider display identity and the provider logo used by provider controls. |
| `unattributedLabel` | Keeps attribution wording consistent with the tenant list. |
| `presentationFor` | Performs safe lookups when the runtime receives a plain string or a newer backend value. |
| `formatDate`, `formatTimeWithSeconds`, and `toValidDate` | Validate and format connection and consent timestamps. |
| `Instant` | Types pause timestamps supplied by the GraphQL scalar layer. |

The package dependency on `@flamingo-stack/openframe-frontend-core` is pinned in the repository ecosystem to `0.0.1124` through the package preview URL. The utility itself is application code in the OpenFrame OSS Frontend repository.

## Enum Coverage and Forward Compatibility

Known enum-to-copy tables use TypeScript `satisfies Record<Enum, ...>`. This creates a compile-time coverage check: when schema generation adds an enum member, the corresponding presentation table must be updated before the build can type-check.

Runtime lookups still accept `string` values because a backend can be ahead of the frontend schema. `presentationFor` returns the known entry when available. When it is not available, this module generally preserves the raw value or uses a neutral fallback rather than throwing:

- Unknown access states use the shared access-state tag label.
- Unknown consent issue kinds become grey tags labeled with the raw kind.
- Unknown providers keep their raw name and use neutral provider copy.
- Unknown capabilities, licence filters, and rule kinds keep their raw names.
- Unknown consent outcomes are treated as having no recognized outcome and fall back to the connection-state message.

```mermaid
flowchart TD
    Input["Plain string from runtime"] --> Lookup{"Known presentation entry?"}
    Lookup -->|"Yes"| Known["Use mapped label, copy, or tag"]
    Lookup -->|"No"| Fallback["Preserve raw value or use neutral fallback"]
    Known --> UI["Render UI presentation"]
    Fallback --> UI
```

The `ListTablesCoverSchema` type also documents a cross-package contract: the list's access-state and provider tables must cover the same generated schema enums as this module. This is a type-level integration guard, not a runtime operation.

## Connection State Presentation

### Readable States

`isReadable` defines the product meaning of a connected directory. A connection is readable when its state is one of:

- `READ_ONLY`
- `WRITE_AVAILABLE`
- `WRITE_ENABLED`

The function returns `false` for `null`, `undefined`, and every other string. The definition is intentionally based on whether the last probe actually read the directory, not merely whether credentials exist.

`isFailedCheck` builds on that definition. It reports failure when the state is not readable and is not `PENDING`. A pending grant is therefore not treated as a failure because the provider may still be applying access without user action.

| State category | `isReadable` | `isFailedCheck` | User-facing meaning |
| --- | ---: | ---: | --- |
| Readable access | `true` | `false` | The directory can be read. |
| Pending access | `false` | `false` | The provider is still applying the grant. |
| Disconnected, not authorised, or revoked | `false` | `true` | Someone must reconnect or complete consent. |
| Unknown value | `false` | `true` | Treat as unavailable and use a safe fallback label. |

### Access Hints and Check Tags

`accessStateHint` maps known non-readable states to action-oriented copy. For example, disconnected access asks the customer's administrator to open the consent link, while a revoked grant asks the operator to generate a new link. Unknown states use the shared access-state label.

`checkResultTag` returns a success tag labeled `Connected and readable` for every readable state. Other states retain the shared `accessStateTag` result, ensuring that the check result and tenant list use the same vocabulary.

```mermaid
flowchart TD
    Check["Connection check result"] --> Readable{"Readable state?"}
    Readable -->|"Yes"| Connected["Connected and readable, success tag"]
    Readable -->|"No"| Pending{"Pending grant?"}
    Pending -->|"Yes"| Applying["Show provider is applying access"]
    Pending -->|"No"| Action["Show state hint and required action"]
```

### Paused Synchronisation

`isSyncPaused` returns `true` only when synchronization is disabled while the directory remains readable. A disconnected connection is not described as paused because it is unavailable rather than intentionally paused.

`syncPausedDescription` creates the optional sentence shown for a paused connection:

- With an actor and timestamp: `Paused by ... on ...`.
- With only an actor: `Paused by ...`.
- With only a valid timestamp: `Paused on ...`.
- With neither: `null`.

The timestamp is parsed through `toValidDate` and displayed with `formatDate`.

## Consent Attempt and Alert Handling

The consent layer represents the most important state transition in this module. A `ConsentAttempt` contains the provider outcome, declined permission tiers, unfinished tiers, and whether issue records exist. `consentAlert` combines that attempt with the current readable and pending state.

```mermaid
flowchart TD
    Attempt["Consent attempt or no attempt"] --> Current["Current readable and pending state"]
    Current --> Present["consentAlert"]
    Present --> Missing["No attempt: generic or pending connection alert"]
    Present --> Partial["PARTIAL: limited-access message"]
    Present --> Connected["CONNECTED: no alert, or warning when issues remain"]
    Present --> Failed["Recognized failure: error and reconnect guidance"]
    Present --> Unknown["Unknown outcome: safe connection fallback"]
```

### No Attempt

When there is no recorded attempt:

- A readable tenant produces no alert.
- An unreadable tenant produces a warning saying that the tenant is not connected.
- An unreadable pending tenant receives the more precise message that Microsoft is applying access and data will appear after completion.

### Partial Consent

`PARTIAL` always produces a warning. Its message is assembled from two lists:

1. `deniedTiers`, which identifies permissions the administrator declined.
2. `unfinishedTiers`, which identifies consent screens that were not completed.

Both lists produce a combined message when populated. An unfinished tier adds the instruction to use Reconnect and approve every screen. A declined tier explains that Reconnect can be used if that data is needed. If neither list is populated, the module uses a generic limited-access message.

### Connected Consent

A clean `CONNECTED` outcome is quiet when the tenant is readable. If the outcome is connected but the issue card still contains issues, the module emits a warning that some permissions are not active yet. If the tenant is not readable, the generic or pending connection alert remains in place; this prevents a recorded consent outcome from claiming that data is already available.

### Failed Consent

Known failed outcomes become error alerts with provider-specific guidance. The mapping covers denied consent, wrong domain, incomplete Microsoft sign-in, insufficient administrator role, wrong tenant, missing consent, provider error, and expired links. The domain is interpolated when available and otherwise defaults to `the customer's domain`.

A newer outcome unknown to the current build is treated conservatively as an unrecognized result and falls back to the connection-state message rather than exposing an incomplete or misleading error.

## Consent Issue Diagnostics

### Issue Tags

`consentIssueTag` maps issue kinds to status tags:

| Issue kind | Tag | Variant |
| --- | --- | --- |
| Provider error | `provider error` with the provider label prefixed | Error |
| Permissions pending | `Pending` | Grey |
| Not finished | `Not finished` | Warning |
| Unknown kind | Raw kind | Grey |

The provider label comes from `providerPresentation`, so provider names remain consistent with provider pickers and details pages.

### Error Codes and Lookup URLs

`consentIssueCode` hides the backend sentinel value `unknown` and returns `null` for absent codes. Real codes pass through unchanged.

`providerErrorLookupUrl` currently recognizes Microsoft `AADSTS` codes. It extracts the numeric suffix and creates the Microsoft error lookup URL. Google OAuth tokens and malformed or non-AADSTS codes return `null` because the module does not claim that a public lookup page exists for them.

### Copying an Issue Report

`consentIssueReport` creates newline-separated support text in a stable order:

1. Provider
2. Domain
3. Tier
4. Error code
5. Correlation ID
6. Time in UTC
7. Message

Empty values are omitted. The provider is normalized to its display label. The timestamp is deliberately not localized: support can correlate the original wire time across systems.

```text
Provider: Microsoft 365
Domain: customer.example
Tier: Users
Error code: AADSTS65001
Correlation ID: 7f5c...
Time (UTC): 2026-01-12T10:20:30Z
Message: Administrator consent is required.
```

## Provider Presentation

`providerPresentation` combines two sources:

- `providerMark(provider)` supplies the provider label and logo.
- `PROVIDER_COPY` supplies copy specific to Microsoft 365 and Google Workspace.

For an unknown provider, the raw provider name and neutral copy are retained. This keeps the UI diagnosable if a backend introduces a provider before the frontend is upgraded.

The provider picker uses `PROVIDER_ORDER`, which places Microsoft 365 before Google Workspace.

| Provider | Administrator | Consent action | Directory identifier |
| --- | --- | --- | --- |
| Microsoft 365 | Global Administrator | One Entra admin-consent action | Directory (tenant) ID |
| Google Workspace | Super Admin | Google admin consent followed by verification | Google customer ID |

Provider presentation also supplies:

- Radio descriptions.
- New-consent instructions.
- Reapproval instructions.
- The provider-specific open-link label.
- The `Authorised by` details-row text.

The Google copy intentionally mirrors the Microsoft flow structure while using Super Admin terminology, as indicated by the source comments.

## Scopes, Licences, and Matching Rules

### Scope Labels

`capabilityLabels` maps capabilities to the labels shown under scopes held. The declaration order is preserved, and unknown capabilities are retained as raw strings.

`scopesHeldLabels` adds `Intune` when the Intune state is `AVAILABLE`. Intune is represented as an additional visible scope even though its permission is hidden under the Devices capability in the base consent model.

### Licence Filters

`licenseFilterLabel` maps the licence funnel values to:

- `Has unused seats`
- `No purchased total`
- `Not read yet`

Unknown values remain visible rather than disappearing from the filter UI.

### Rule Kinds

`ruleKindLabel` maps rule kinds to `All accounts`, `Domain`, `Group`, and `Org unit`. `ruleKindPlural` produces the sentence-friendly plural by lowercasing the label and appending `s`.

`ruleKindsFor` applies provider-specific editor rules:

- Microsoft 365 offers Domain and Group.
- Google Workspace offers Domain, Group, and Org unit.

`ALL` is intentionally excluded from the returned editor choices. Whole-directory ownership is a separate mode, not a matching rule beside other customer rules.

```mermaid
flowchart LR
    Provider["Selected provider"] --> RuleOptions["ruleKindsFor"]
    RuleOptions --> Microsoft["Microsoft 365: Domain, Group"]
    RuleOptions --> Google["Google Workspace: Domain, Group, Org unit"]
```

### Deleted Values

Directory groups and org units may be removed after a rule has stored their identifiers. The module keeps those values visible so operators can remove or repair them:

- `deletedLabel` appends `(deleted)`.
- `ruleValueLabel` prefers the retained name, then falls back to the identifier, and applies the deleted suffix when needed.
- `deletedValuesBadge` returns no badge for zero deleted values, a singular badge for one, and a plural badge for larger counts.

This behavior communicates that a deleted value no longer claims users while preserving the rule record for editing.

## Customer Attribution

### Customer State

`UNKNOWN_CUSTOMER` is the fallback label for a bound customer whose organization document is missing.

`inactiveCustomerBadge` classifies a bound organization as follows:

- Missing organization or `DELETED` status: `Deleted`.
- Missing status or `ACTIVE`: no badge.
- Any other status: `Archived`.

A missing organization is treated as deleted because the binding cannot resolve to an active customer. The function does not remove the binding or mutate the organization.

### Attribution Summary

`attributionSummary` converts the unattributed-user count into the same wording used by the list's Customers cell through `unattributedLabel`:

- `null` until the first sync supplies a count.
- A non-empty unattributed result becomes warning-colored.
- A zero-attribution result becomes `Fully attributed` without a warning.

The `users` count is passed through so shared wording can include the total when appropriate.

```mermaid
flowchart TD
    Counts["Unattributed and total user counts"] --> Available{"Unattributed count available?"}
    Available -->|"No"| Loading["Return null"]
    Available -->|"Yes"| Word["Use shared unattributedLabel"]
    Word --> Warning{"Text describes unattributed users?"}
    Warning -->|"Yes"| Alert["Return text with warning true"]
    Warning -->|"No"| Complete["Return Fully attributed with warning false"]
```

## Date Presentation

`formatConnectedAt` validates an ISO timestamp and returns a two-part value containing:

- `date`, formatted with `formatDate`.
- `time`, formatted with `formatTimeWithSeconds`.

Invalid, absent, or otherwise unusable timestamps return `null`. The split shape supports the details view's two-tone date and time display without forcing consumers to parse dates themselves.

The same validation-first approach is used by `syncPausedDescription` and by the UTC-preserving consent issue report path.

## Process Flows

### Tenant Connection Check

```mermaid
sequenceDiagram
    participant Operator
    participant View
    participant Presentation
    participant Backend
    Operator->>View: Select Check Connection
    View->>Backend: Probe directory access
    Backend-->>View: Return access state
    View->>Presentation: Call checkResultTag and accessStateHint
    Presentation-->>View: Return tag and actionable copy
    View-->>Operator: Render connection result
```

### Consent Reconnection

```mermaid
sequenceDiagram
    participant Admin
    participant Operator
    participant View
    participant Presentation
    participant Provider
    Operator->>View: Start consent or reconnect
    View->>Presentation: Read providerPresentation
    Presentation-->>View: Return provider instructions and open label
    View-->>Admin: Show consent link guidance
    Admin->>Provider: Approve or decline permissions
    Provider-->>View: Return consent outcome and issue data
    View->>Presentation: Call consentAlert and consentIssueTag
    Presentation-->>View: Return alert and diagnostic tags
    View-->>Operator: Show next action or completed state
```

## Usage Guidance

1. Keep backend and generated enum values in their native form until they reach this module.
2. Use `isReadable` instead of checking one access state manually; it is the product-wide definition of connected and readable.
3. Use `consentAlert` for the main consent message so pending grants, partial approvals, and failed attempts do not drift between views.
4. Use `providerPresentation` for provider names, logos, consent instructions, and action labels.
5. Use `consentIssueReport` for support copy rather than rebuilding a diagnostics string in a component.
6. Preserve unknown runtime strings when rendering extensible enum values.
7. Treat returned strings and tags as presentation output. This module does not authorize actions or prove that an operation succeeded.

## Testing and Change Considerations

The most important behavior to test when changing this module is the boundary between states:

- Every readable access state is successful and not failed.
- Pending access is not a failed check.
- A readable tenant with no consent attempt has no alert.
- A connected outcome with unresolved issues produces a warning.
- Partial consent distinguishes declined and unfinished tiers.
- Unknown enum values render safely.
- Invalid timestamps return `null`.
- Deleted rule values remain identifiable.
- Microsoft `AADSTS` codes produce lookup URLs, while unrelated codes do not.
- Consent reports omit empty fields and retain UTC time text.

When generated enums change, update the relevant `satisfies Record<...>` table and review provider or schema coverage. When product copy changes, update the centralized mapping rather than adding one-off strings in view components.

## Source Reference

- [Cloud Tenant Management Presentation source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/utils/tenant-presentation.ts)
