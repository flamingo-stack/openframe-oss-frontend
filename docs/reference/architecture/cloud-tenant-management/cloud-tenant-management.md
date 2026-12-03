# Cloud Tenant Management

Cloud Tenant Management is the web application module for connecting, authorizing, operating, editing, disconnecting, and deleting customer cloud-directory integrations. It presents a provider-neutral tenant experience while preserving provider-specific consent instructions, status interpretation, and end-of-connection guidance.

The module is implemented under `apps/web/src/app/(app)/cloud-tenant-management`. It uses React components, React Hook Form, Relay GraphQL queries and mutations, shared application route definitions, and presentation primitives from `@flamingo-stack/openframe-frontend-core`.

## Scope and Responsibilities

Cloud Tenant Management is responsible for:

- Showing directory connections and their current access state.
- Offering enabled providers in a stable product order.
- Collecting a provider, domain, display name, and customer-attribution configuration.
- Minting and presenting administrator-consent links.
- Checking whether a provider connection is readable after consent.
- Supporting reconnect, edit, pause or resume, disconnect, and delete flows.
- Translating directory rules, consent outcomes, provider errors, and customer status into operator-facing language.
- Preserving useful historical data as read-only when a connection is disconnected, while deleting connection data when the tenant is deleted.
- Supporting both the current tenant-management implementation and a legacy V1 implementation selected by a feature flag.

The module does not own provider authentication itself. It starts the provider consent process through the directory GraphQL API and renders the resulting link and status. Provider consoles complete the administrator action.

## Architecture Overview

The module is organized around a shared connection record and several page-specific islands. Relay fragments keep the record shape consistent across forms, detail cards, and mutation responses. Presentation utilities provide the stable boundary between backend enum values and UI copy.

```mermaid
flowchart TD
    List["Tenant List"] --> Banner["Consent Announcement Banner"]
    List --> Detail["Tenant Detail"]
    New["New Tenant Form"] --> Provider["Provider Field"]
    Edit["Edit Tenant Form"] --> Loader["Tenant Record Loader"]
    Reconnect["Reconnect Flow"] --> Consent["Consent Link Panel"]
    Detail --> Actions["Tenant Actions"]
    Provider --> Record["Directory Connection Record"]
    Loader --> Record
    Consent --> Record
    Record --> Relay["Relay GraphQL Store"]
    Relay --> Directory["Directory Provider API"]
    Detail --> Presentation["Tenant Presentation Utilities"]
    Consent --> Presentation
    Record --> Attribution["Customer Attribution Rules"]
    Attribution --> Relay
```

### Primary Data Flow

1. A page reads a directory connection or the deployment's enabled provider list with Relay.
2. The form helpers convert the connection into plain form values, consent state, and attribution values.
3. A user starts consent, edits fields, or changes attribution rules.
4. GraphQL mutations mint a consent link or update the connection.
5. Relay updates the shared connection fragments so list rows, detail content, and forms can reflect the same record.
6. Presentation helpers convert access state and consent outcomes into labels, tags, notices, and recovery instructions.

```mermaid
sequenceDiagram
    participant Operator
    participant Page as "Tenant Page"
    participant Relay
    participant API as "Directory API"
    participant Provider as "Provider Admin Console"

    Operator->>Page: Select provider or open a tenant
    Page->>Relay: Read connection and provider options
    Relay->>API: Query directory connection data
    API-->>Relay: Return connection, access, consent, and attribution data
    Relay-->>Page: Render form or detail state
    Operator->>Page: Start or open consent
    Page->>API: startDirectoryConsent
    API-->>Page: Return consent URL
    Page-->>Operator: Show link and provider instructions
    Operator->>Provider: Approve requested permissions
    Operator->>Page: Check Connection
    Page->>API: Probe directory access
    API-->>Page: Return access state and consent result
    Page-->>Operator: Show status, issues, or recovery guidance
```

## Tenant Lifecycle

A directory connection moves through several distinct states. `connectedAt` records whether consent has completed at least once. A nullable `consentUrl` means that there is no outstanding link; it can represent a link that was never minted, expired, was consumed, or was replaced. Readability is determined by the latest access probe, not only by the presence of a connection record.

```mermaid
stateDiagram-v2
    [*] --> New
    New --> ConsentLinkIssued: Start consent
    ConsentLinkIssued --> ConsentLinkIssued: Reconnect or replace link
    ConsentLinkIssued --> Connected: Provider consent succeeds
    ConsentLinkIssued --> ConsentFailed: Provider rejects or fails
    ConsentFailed --> ConsentLinkIssued: Reconnect
    Connected --> Paused: Pause sync
    Paused --> Connected: Resume sync
    Connected --> ReconnectRequired: Consent revoked or incomplete
    ReconnectRequired --> ConsentLinkIssued: Reconnect
    Connected --> Disconnected: Disconnect
    Paused --> Disconnected: Disconnect
    Disconnected --> ConsentLinkIssued: Reconnect
    Disconnected --> Deleted: Delete connection
    Deleted --> [*]
```

## Component Areas

### Consent and Reauthorization

The consent area provides the provider-neutral hand-off card and provider-specific dispatch point.

- [`consent-block.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/consent/consent-block.tsx) exposes the `ConsentBlock` seam. It renders a loading panel before the provider is known, dispatches Microsoft 365 to its specialized panel, and uses the generic panel for other providers.
- [`consent-link-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/consent/consent-link-panel.tsx) renders provider instructions, the read-only consent URL, copy and open actions, the connection probe button, loading feedback, result tags, and failure guidance. Its modes are `new`, `reconnect`, and `details`.
- [`use-start-consent.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/consent/use-start-consent.ts) runs `startDirectoryConsent`. It prevents duplicate automatic minting during React Strict Mode, gates automatic minting on subscription availability, reports Relay or user errors through a toast, and returns `mint`, `isMinting`, and `mintFailed`.

The generic panel deliberately allows the probe without a URL. This supports a revoked tenant whose previous link was consumed: the operator can check again after the administrator has completed a newly issued consent flow.

### Shared Page Shell And Detail Presentation

- [`tenant-page-shell.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/shared/tenant-page-shell.tsx) supplies page padding and places a content error boundary inside the padded region. Its `resetKey` allows a new record selection to clear an error from the previous record.
- [`tenant-detail-view.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-detail/tenant-detail-view.tsx) is a lightweight detail island. It intentionally does not own a full page layout because the record name is the detail title.
- [`tenant-detail-title.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-detail/tenant-detail-title.tsx) renders the record title, safe back navigation, action buttons, menu actions, and loading skeletons.
- [`tenant-notice.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-detail/tenant-notice.tsx) renders neutral tenant facts as accessible status notices.

### Tenant Actions

[`tenant-detail-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-detail/tenant-detail-actions.tsx) derives the detail-page menu from the last access probe and sync state:

- A readable tenant can be paused or resumed, reconnected, disconnected, or deleted.
- A tenant that is not readable can be reconnected or deleted.
- Pause and resume controls are disabled while their mutation is busy.
- Reconnect and edit are route-backed actions using the application's central route definitions.

This keeps action availability aligned with the definition of `isReadable`, rather than treating every existing connection as operational.

### Record Loading and Form Initialization

[`tenant-record-loader.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-edit/tenant-record-loader.tsx) is the edit-page data island. It reads the connection with `store-and-network`, renders an identity-card loading state inside Suspense, maps missing records to an explicit `missing` state, and passes a stable record object to the form owner. A layout effect lets the form seed before the cached record is painted.

The loader deliberately does not write form state. This separation keeps Relay reading, identity-card rendering, and React Hook Form ownership independent.

### Provider Selection

[`provider-field.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-form/provider-field.tsx) queries `directoryConnectionOptions.providers`, filters the result through the known `PROVIDER_ORDER`, and renders provider-specific labels and descriptions. It supports:

- A disabled loading radio group before provider data arrives.
- A warning when the deployment offers no known provider.
- Locked provider selection for an existing connection.
- Reporting the offered providers to the parent form.
- Excluding backend values unknown to the current build instead of rendering unsupported choices.

The provider presentation currently covers Microsoft 365 and Google Workspace, with a neutral fallback for unknown runtime values.

### Form Record And Attribution Mapping

[`tenant-form-helpers.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-form/tenant-form-helpers.ts) is the shared form-model boundary. Its inline Relay fragment selects the connection fields required by new, edit, connect, and reconnect flows. It maps:

- Provider, domain, and name into form values.
- `connectedAt` into a boolean `connected` flag.
- Nullable consent URLs into a consistent `null` representation.
- Bound customers and directory rules into attribution form data.

It also computes changed editable fields and restores a currently bound customer into picker options even when the paged customer list does not contain it yet.

[`attribution-helpers.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-form/attribution-helpers.ts) handles customer ownership and rule conversion. One customer with an `ALL` rule becomes the sole-customer mode. Multiple customers become shared attribution rules. Archived or deleted customers remain editable as existing bindings but cannot be selected as new bindings. Unknown rule kinds are not sent back blindly.

Attribution changes are compared using the serialized mutation input. Consequently, display-name changes, or switching modes and returning to the original effective input, do not create a write.

### Save Integration

[`use-save-integration.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-form/use-save-integration.ts) owns the `updateDirectoryConnection` mutation and the shared submit behavior.

The save path:

1. Computes changed connection fields.
2. Adds the complete customer rule set only when attribution changed.
3. Validates the primary form and optional attribution form together.
4. Prevents concurrent submits.
5. Places field-level GraphQL user errors on attribution fields where possible.
6. Shows a destructive toast and scrolls to the first invalid field for rejected submissions.
7. Calls the success callback without issuing a mutation when there is nothing to save.

This input minimization is important because omitting `customers` preserves stored customers that the current form cannot send back.

### Disconnect and Delete Semantics

[`end-connection-copy.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-end/end-connection-copy.ts) centralizes the copy and impact summaries for disconnect and delete pages.

Disconnect stops reading and writing but keeps previously read users, groups, licenses, device records and links, settings, and write history as read-only. Delete removes the connection, imported records, licenses, device records or links, and attribution rules, while retaining the audit trail. The module explicitly distinguishes deleting a customer directory from offboarding one user from a customer.

Provider-specific instructions explain how a customer's administrator should remove access in Microsoft Entra or Google Workspace. Unknown providers receive a neutral instruction to remove OpenFrame's access in the provider admin console.

### Consent Announcement Banner

[`consent-announcement-banner.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/tenant-list/consent-announcement-banner.tsx) shows a tenant-wide reauthorization notice when the backend exposes `directoryConsentAnnouncement`. It is restricted to administrators, treats the banner as optional content, and isolates query failures inside a section-level error boundary so a failed notice does not break the tenant list.

A dismissal triggers a refresh of the announcement query. A null query result, rather than the dismissal response alone, is authoritative for whether the banner should disappear.

### Presentation And Provider Semantics

[`tenant-presentation.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/utils/tenant-presentation.ts) is the module's presentation table and compatibility boundary.

It provides:

- Readability checks for `READ_ONLY`, `WRITE_AVAILABLE`, and `WRITE_ENABLED`.
- Human-readable hints for disconnected, unauthorized, and revoked access.
- Pause descriptions and connection result tags.
- Provider labels, logos, consent instructions, directory identifier labels, and authorization descriptions.
- Consent outcome alerts for denied, wrong-domain, sign-in, administrator, tenant, expired, partial, and provider-error states.
- Consent issue tags, provider error-code normalization, Microsoft AADSTS lookup URLs, and copyable support reports.
- Capability, license-filter, rule-kind, and rule-value labels.
- Deleted-value and inactive-customer labels.
- Attribution summaries and formatted consent timestamps.

Enum tables use exhaustive `satisfies Record<...>` declarations. Runtime values are still read through a safe presentation lookup so a backend that is ahead of the frontend produces a neutral fallback rather than a crash.

## Provider Behavior

| Provider | Administrator | Consent Model | Provider-Specific Recovery |
| --- | --- | --- | --- |
| Microsoft 365 | Global Administrator or Privileged Role Administrator | Entra admin consent | Reconnect and complete sign-in and every requested approval screen |
| Google Workspace | Super Admin | Google OAuth and admin consent | Reconnect and approve the requested permissions, then verify the directory read |

Google Workspace supports domain, group, and organizational-unit attribution rules. Microsoft 365 supports domain and group rules. Whole-directory ownership is represented by the sole-customer mode, not as a rule beside shared customers.

## Legacy V1 Implementation

The `components/v1` tree preserves the pre-feature-flag implementation while tenant-management V2 is disabled. The V1 files mirror the main provider field, detail view, detail title, record loader, and form-helper responsibilities:

- [`tenant-detail-title-v1.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/v1/tenant-detail/tenant-detail-title-v1.tsx) uses icon-button actions rather than the current menu-primary presentation.
- [`tenant-detail-view-v1.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/v1/tenant-detail/tenant-detail-view-v1.tsx) supplies the legacy detail actions.
- [`tenant-record-loader-v1.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/v1/tenant-edit/tenant-record-loader-v1.tsx) loads the older single-organization record shape.
- [`provider-field-v1.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/v1/tenant-form/provider-field-v1.tsx) retains the same provider discovery and loading behavior against the V1 generated query.
- [`tenant-form-helpers-v1.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/cloud-tenant-management/components/v1/tenant-form/tenant-form-helpers-v1.ts) maps the legacy `organizationId` model and retains V1 invalid-submit feedback.

These files are compatibility code, not a second conceptual lifecycle. The current implementation adds multi-customer attribution, richer consent state, provider-specific details, and more granular save behavior.

## Error, Loading, and Compatibility Rules

- Suspense loading scopes render stable skeletons or disabled controls without issuing reads from loading placeholders.
- Query boundaries are placed at the smallest useful island: a failed announcement is a strip, while a failed tenant page is contained within its page shell.
- Relay queries use retry keys so a user can retry a failed read without changing the route.
- Unknown backend enum values use neutral labels or raw values where safe, while exhaustive compile-time tables make known enum expansion visible during development.
- Consent-link opening uses the same window in application web views and a new window in normal browser contexts.
- A consent URL is inert when absent, but the connection probe remains available.
- Mutations surface backend user errors separately from transport failures.

## External Dependencies

Cloud Tenant Management consumes the frontend core package for shared UI, icons, loading primitives, provider marks, access-state tags, and hooks. It uses Relay for GraphQL data access, React Hook Form for form state, and the application's shared route and error-handling utilities. The repository ecosystem records the frontend core dependency as `@flamingo-stack/openframe-frontend-core` at the pinned package-preview version used by this application.

The module is part of the OpenFrame OSS Frontend application, which also consumes the Rust NATS client for other application capabilities. Those dependencies are not directly used by the tenant-management components described here.

## Maintenance Guidance

When adding a provider or directory enum value:

1. Add the generated schema value.
2. Add its provider or enum presentation entry.
3. Add provider-specific consent and end-connection copy.
4. Decide which attribution rules it supports.
5. Update the shared and V1 compatibility surfaces if the feature flag still exposes V1.
6. Verify unknown-value fallbacks, loading states, user-error field paths, and delete or disconnect impact text.

When changing the connection fragment, update every mutation response that spreads the fragment. The form, list, and detail views intentionally share the Relay record so a successful write updates all of them consistently.
