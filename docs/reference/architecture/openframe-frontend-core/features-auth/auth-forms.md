# Auth Forms

The Auth Forms module provides controlled React form components for OpenFrame authentication flows. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The components render form structure, field states, loading states, accessibility semantics, and authentication choices while leaving validation, network requests, navigation, and durable state to the host application.

## Module Scope

Auth Forms covers five user-facing flows:

- **LoginForm** — collects an email address, discovers organization-specific sign-in methods, and offers generic or tenant-specific SSO choices.
- **CreateOrganizationForm** — collects organization details, an optional email address, optional local-account credentials, consent, and optional SSO registration alternatives.
- **CompleteAccountForm** — collects personal details and credentials after organization selection, with optional SSO shortcuts and host-provided fields.
- **PasswordResetForm** — collects and confirms a replacement password, with cancel and return-to-login actions.
- **SsoJoinForm** — displays the identity and organization associated with a pending SSO join and gates account creation on terms acceptance.

All five components are presentational and controlled. Their consumers own field values and change handlers, validation messages, submission behavior, and navigation callbacks.

## Architecture Overview

```mermaid
flowchart TD
    Host["Authentication flow host"] --> Forms["Auth Forms"]
    Forms --> Login["LoginForm"]
    Forms --> CreateOrg["CreateOrganizationForm"]
    Forms --> Complete["CompleteAccountForm"]
    Forms --> Reset["PasswordResetForm"]
    Forms --> Join["SsoJoinForm"]
    Forms --> Shared["Shared auth primitives"]
    Shared --> Input["Input and Button"]
    Shared --> Sso["SSO provider buttons"]
    Shared --> Consent["Terms and legal links"]
    Shared --> Account["Account details fields"]
    Forms --> Deferred["Deferred validation display"]
    Host --> Services["Auth services and navigation"]
    Services --> Backend["Authentication backend"]
```

The module deliberately stops at the UI boundary. A form does not call an authentication API directly. Instead, it emits values through callbacks such as `onEmailChange`, `onSubmit`, `onSsoClick`, and `onBack`; the host interprets those events and coordinates the backend flow.

## Component Responsibilities

### Login Form

`LoginForm` is the email-first entry point. It renders an email field and can render a primary continuation action, generic SSO providers, or methods discovered for the organization associated with the entered address.

Important behavior includes:

- `email` is controlled by the consumer through `email` and `onEmailChange`.
- `onSubmitClick` is optional. When omitted, `onEmailEnter` can handle Enter in the email field.
- Enter uses the same disabled and submit gates as the visible action, and repeated key events are ignored.
- `useDeferredError` delays validation feedback while the user is typing; the deferred email error takes precedence over `emailStatus`.
- `tenantMethods` replaces the generic sign-in block with organization-specific methods. The built-in OpenFrame method is rendered first, followed by configured providers.
- `ssoEnabledProviders` can keep the provider layout visible while enabling only a subset of providers.
- `ssoProvidersLoading` preserves provider-button space while the host resolves available methods.
- Legal links render only when both `termsUrl` and `privacyPolicyUrl` are supplied.

The tenant distinction is important: generic providers resolve the organization from the identity asserted by the provider, while tenant methods represent credentials configured by a known organization.

### Create Organization Form

`CreateOrganizationForm` is the sign-up form for creating an organization. It supports both local-account registration and SSO registration paths.

The form can render:

- An editable email field, a read-only email field, or no email field when the provider already asserted the address.
- Organization name and domain fields, including a domain suffix and a host-provided `domainSlot` for availability suggestions.
- An optional account block containing first name, last name, password, and password confirmation. The block appears only when all four corresponding change handlers are supplied.
- Consumer-provided `children` between account details and consent.
- A terms checkbox using `TermsAgreementLabel`.
- Optional Back and Continue actions.
- Optional SSO provider alternatives below the primary action.

The component uses one disabled state for editable fields (`disabled || loading`) and an additional `submitDisabled` gate for the primary action. Enter submission checks both gates, so keyboard submission cannot bypass a disabled button. Informational email and domain statuses are shown only when their corresponding validation error is absent.

### Complete Account Form

`CompleteAccountForm` collects personal details and local credentials after the organization step. Its standard flow is:

1. Optional SSO provider shortcuts.
2. A divider separating SSO from local account creation.
3. `AccountDetailsFields` for first name, last name, password, and confirmation.
4. Optional host-provided fields.
5. Back and submit actions.

When no back callback is supplied, a spacer keeps the submit button aligned to the right half of the action row. Provider loading renders the provider-button layout even before the provider list is available. Enter in any account field submits only when fields are enabled and `submitDisabled` is false.

### Password Reset Form

`PasswordResetForm` handles replacement-password entry. It renders two password inputs, a Cancel action, and a Reset Password action. Both password fields use deferred validation, and Enter follows the same disabled and submit gates as the primary action.

`onBackToLogin` is optional because desktop layouts can place the return link in an outer authentication shell. When supplied, the form renders the link inside the card for tablet and mobile layouts. The component does not perform password policy validation or reset requests itself.

### SSO Join Form

`SsoJoinForm` is the final consent step before creating an account from a pending SSO identity. It presents a read-only identity summary containing:

- The provider name or email fallback.
- An optional provider avatar, with initials fallback.
- The target organization.
- Optional role tags.

The server-owned identity is intentionally not editable. `identityLoading` and the surrounding loading scope replace identity values with skeletons, while `loading` represents submit progress. The submit action remains disabled until `agreedToTerms` is true. Back navigation is always available through `onBack`.

## Shared State And Contracts

```mermaid
flowchart LR
    State["Host-owned form state"] --> Values["Controlled values"]
    Values --> Fields["Input and checkbox controls"]
    Fields --> Changes["Change callbacks"]
    Changes --> State
    State --> Validation["Validation and status props"]
    Validation --> Errors["Deferred errors and status text"]
    Fields --> Submit["Submit and navigation callbacks"]
    Submit --> State
    State --> Loading["Loading and disabled props"]
    Loading --> Fields
```

### Controlled Values

Each form receives its current values as props and reports edits through callbacks. This keeps authentication state, server responses, and route transitions outside the reusable UI layer.

### Validation And Status

Validation is supplied through the `errors` object. Login, organization creation, and password reset defer field errors with `useDeferredError`, exposing them after blur or a typing pause. Login and organization creation also support non-error statuses such as warning, success, and muted messages.

The components do not infer business validity. `submitDisabled` and provider-specific disabled props allow the host to decide when an action is safe.

### Loading And Disabled Behavior

`disabled` disables the form broadly, while `loading` generally disables fields and displays a loading state on the primary action. Submit-specific flags disable only submission so that consumers can keep fields editable while validation is incomplete. SSO controls have their own gates where the flow needs to wait for discovery or validation.

## Authentication Flow Relationships

```mermaid
sequenceDiagram
    participant User
    participant Host
    participant Form
    participant Auth as Authentication service
    User->>Form: Enter email or account details
    Form-->>Host: Change callback
    Host->>Auth: Validate, discover, or submit
    Auth-->>Host: Status, errors, or next-step data
    Host-->>Form: Controlled values and UI state
    User->>Form: Select provider or submit
    Form-->>Host: Action callback
    Host->>Auth: Start authentication transition
    Auth-->>Host: Result or pending identity
    Host-->>Form: Updated flow state
```

The form components are safe to reuse across multiple authentication journeys because the host controls which step follows each callback. For example, a successful organization submission can transition to `CompleteAccountForm`, while a provider response can transition to `SsoJoinForm` without either component knowing the route or transport mechanism.

## Dependencies

The components assemble shared primitives from the same frontend-core library:

- `Input` and `Button` provide field and action rendering.
- `AccountDetailsFields` centralizes personal-detail and credential fields.
- `SsoProviderButtons` renders provider actions and loading placeholders.
- `LabeledDivider` separates local and provider-based authentication choices.
- `TermsAgreementLabel`, `LegalLinks`, and `BackToLoginLink` provide consent and navigation affordances.
- `CheckboxBlock`, `FieldWrapper`, `TextLineSkeleton`, `SquareAvatar`, `Tag`, and `useLoadingScope` support consent, read-only, and loading states.
- `useDeferredError` controls when validation feedback becomes visible.
- `cn` combines the shared card styles with consumer-supplied classes.
- `accentSentenceMarks` applies the shared heading treatment.

The module consumes the pinned `@flamingo-stack/openframe-frontend-core` artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation source is maintained in the [frontend-core library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth).

## Data And Interaction Details

### Provider Discovery

Login supports a two-stage provider presentation. Generic providers can render before an email is entered. Once the host resolves an organization, `tenantMethods` renders that organization's methods as a distinct block. Loading and enabled-provider props let the host preserve layout while discovery is in progress and prevent premature clicks.

### Consent

Organization creation and SSO joining use a controlled checkbox. The form displays the supplied legal URLs but does not record consent independently. The host receives the checkbox state and decides whether submission is allowed. Login uses a quiet legal-links row instead because it has no consent checkbox.

### Read-Only Identity And Email

Read-only values communicate information that came from an earlier step or a trusted provider. `CreateOrganizationForm` can show an asserted email without allowing edits. `SsoJoinForm` goes further by displaying the pending identity and organization as non-editable context, ensuring that the user can cancel rather than alter server-owned data.

### Responsive Actions

Action rows use flexible, full-width buttons. Login aligns its primary continuation action to the right on wider screens, while reset, sign-up, account completion, and SSO join flows keep paired actions side by side. `PasswordResetForm` moves its Back to Login link into the card on smaller screens when the host supplies it.

## Accessibility And Resilience

- Inputs expose semantic labels through the shared `Input` primitive.
- Status and notice content is rendered near the relevant field or action; login notices use a status role.
- Provider choices are grouped with a sign-in-methods label in the login flow.
- Keyboard Enter handling mirrors visible-button disabled gates.
- Loading states preserve layout with skeletons and provider placeholders rather than abruptly removing controls.
- Motion-sensitive users are respected by the login transition class, which disables animation under reduced-motion preferences.
- Consent copy is allowed to wrap so legal text remains readable on narrow screens.

## Extension Guidelines

When adding a new authentication flow or extending an existing one:

1. Keep values and actions controlled by the host.
2. Add explicit props for loading, disabled, validation, and submit gating rather than embedding service calls.
3. Make keyboard submission use the same gates as the visible action.
4. Reuse existing auth primitives for provider buttons, account fields, consent, and navigation.
5. Preserve read-only treatment for values asserted by a server or identity provider.
6. Keep provider discovery and authentication transport in the consuming application.
7. Use consumer-provided children or slots for deployment-specific fields instead of coupling the shared component to one application.

## Source Reference

The five implementations are in the `features/auth` area of the `openframe-oss-lib` repository:

- [Login Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/login-form.tsx)
- [Create Organization Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/create-organization-form.tsx)
- [Complete Account Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/complete-account-form.tsx)
- [Password Reset Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/password-reset-form.tsx)
- [SSO Join Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/sso-join-form.tsx)
