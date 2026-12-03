# Features Auth

The Features Auth module is a reusable, presentational authentication toolkit from the `@flamingo-stack/openframe-frontend-core` package. It supplies responsive shells, controlled forms, identity-provider controls, account-creation flows, consent labels, and terminal states for OpenFrame sign-in and registration experiences.

The OpenFrame OSS Frontend consumes this library artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation documented here is therefore owned by the OpenFrame OSS Library and assembled by the frontend application's host screens.

## Responsibilities

Features Auth deliberately keeps orchestration outside the component library. Host applications own routing, authentication requests, tenant discovery, validation, field state, loading state, and navigation. The module owns the presentation contract and consistent interaction behavior:

- Responsive layouts for general authentication and OpenFrame SSO flows.
- Controlled email, organization, identity, password, and consent forms.
- Generic and tenant-specific SSO provider choices.
- Deferred validation display and keyboard-submit gates.
- Loading placeholders that preserve layout while providers or identity data are read.
- Branding, legal links, benefits, and recovery actions.
- Read-only terminal messaging when an authenticated identity has no account.

## Detailed Sub-module Documentation

The implementation is further documented in these verified sub-module references:

- [Auth Shells](auth-shells.md) — responsive shells, branding, and page-level composition.
- [Auth Forms](auth-forms.md) — controlled sign-in, sign-up, reset, SSO, and join flows.
- [Auth Primitives](auth-primitives.md) — shared fields, provider buttons, legal controls, and terminal actions.

## Architecture Overview

```mermaid
flowchart LR
    Host["Host authentication page"] --> Shell["Auth shell"]
    Shell --> Form["Controlled auth form"]
    Form --> Fields["Inputs and account fields"]
    Form --> Providers["SSO provider buttons"]
    Form --> Consent["Terms and policy controls"]
    Shell --> Benefits["Benefits and branding"]
    Form --> Callback["Host callbacks"]
    Callback --> AuthService["Authentication and tenant services"]
```

The module has three layers:

1. **Shells and branding** establish page geometry, responsive behavior, and product identity.
2. **Forms and flow controls** collect or display authentication data while exposing controlled callbacks.
3. **Shared primitives** provide provider buttons, account fields, dividers, legal links, consent labels, and terminal actions.

## Shells and Page Composition

### Auth Shell

`AuthShell` is the primary responsive layout. On large screens it creates a form column and a marketing column. The form column contains optional tabs, the host-provided form, and a desktop-only footer. The marketing column displays the OpenFrame wordmark, benefits panel, and Flamingo attribution. On smaller screens the columns collapse into a centered sequence of tabs, form, benefits, and attribution.

The root uses the stable `of-auth-shell` class. Hosts can use that hook for safe-area padding or other shell-level integration without coupling to internal layout classes. The optional `trialDays` value is passed to the default benefits panel so billing-plan information can appear without the shell owning billing logic.

### Compact Auth Shell

`CompactAuthShell` is a single-column layout for flows that need a wordmark, optional tagline, one card, and a compact attribution footer. It intentionally has no tabs or marketing panel. The card is top-aligned so changes in form height, such as SSO discovery results, do not move the form unexpectedly.

### SSO Auth Shell

`SsoAuthShell` is a centered single-column layout for OpenFrame's own identity-provider screens. It places the OpenFrame wordmark above the form card and compact Flamingo attribution below it. Unlike `AuthShell`, it does not render the marketing benefits panel.

```mermaid
flowchart TD
    Root["Authentication route"] --> Choice{"Flow type?"}
    Choice -->|"General sign-in or sign-up"| AuthShellNode["AuthShell"]
    Choice -->|"Compact card flow"| Compact["CompactAuthShell"]
    Choice -->|"OpenFrame SSO"| SsoShell["SsoAuthShell"]
    AuthShellNode --> MainForms["LoginForm or organization forms"]
    Compact --> CompactForm["Host-selected card"]
    SsoShell --> SsoForms["OpenFrame SSO forms or join form"]
```

## Authentication Forms

### Login Form

`LoginForm` is an email-first sign-in experience. The host controls the email value and can provide an email status, a longer notice, a primary Continue action, or an Enter-key lookup callback. Provider choices can be generic or tenant-specific.

When tenant discovery resolves an organization, `tenantMethods` replaces the generic methods as one visual block. OpenFrame's built-in provider is shown first when enabled, and configured organization providers receive an optional organization tag. Generic providers can be selectively enabled with `ssoEnabledProviders`; `ssoDisabled` still disables the complete provider set.

Terms and Privacy links are rendered only when both URLs are supplied. This keeps legal navigation available on login screens that do not have a consent checkbox.

### Create Organization Form

`CreateOrganizationForm` is the sign-up form for organization creation. It collects email when the flow needs it, organization name, domain, and terms agreement. Email may be read-only when an earlier step or an SSO provider fixed the address. The form can also render the shared name-and-password block when all four account-detail handlers are supplied.

The form supports domain suffixes, domain availability status, suggested-domain content, extra host fields, an optional back action, and SSO registration alternatives. Validation messages are deferred while typing and surfaced through the shared deferred-error behavior. Enter follows the same disabled and submit-validation gates as the visible button.

### Complete Account Form

`CompleteAccountForm` is the shared account-completion card used by sign-up and invitation acceptance flows. It offers optional SSO shortcuts, the shared account-details block, consumer-provided fields, and optional back and submit actions. It is controlled and does not decide whether the account is valid or how it is created.

### OpenFrame SSO Forms

`OpenFrameSsoLoginForm` collects OpenFrame SSO email and password, with a forgot-password action and a Continue action. `OpenFrameSsoSignUpForm` adds first name, last name, password, and confirmation fields, and can lock the email after verification. Both forms share deferred field errors and submit on Enter only when the form is not disabled and submission is not blocked.

### Password Reset Form

`PasswordResetForm` collects and confirms a new password. It exposes Cancel, Reset Password, and an optional Back to Login action. The back link is shown inside the card on narrow screens; desktop hosts are expected to place the same action in the `AuthShell` footer.

### SSO Join Form

`SsoJoinForm` is the consent gate before an SSO identity joins an organization. It displays the server-asserted identity, organization, optional avatar, and role tags as read-only information. It disables the action while identity data is loading and prevents account creation until terms are accepted. The host remains responsible for loading the identity and performing the join navigation.

### No Account Notice

`NoAccountNotice` is a terminal state for surfaces that must not offer self-service account creation. It explains that the organization administrator must provide an invitation and offers only a Back to Login action.

## Shared Interaction Primitives

### Account Details Fields

`AccountDetailsFields` centralizes first name, last name, password, and confirmation inputs. It applies the same deferred-error behavior to every field and supports stacked or paired layouts. The paired layout keeps names together and passwords together, including on narrow widths where a breakpoint-based approach would otherwise stack the fields too early.

### SSO Provider Buttons

`SsoProviderButtons` supports `openframe`, `google`, `microsoft`, and `apple`. Provider metadata supplies the display name and lazily loaded logo. Buttons can be disabled globally, restricted to an enabled subset, tagged with the organization that configured them, or replaced by layout-preserving skeleton buttons while providers are loading.

### Divider, Legal, and Consent Components

`LabeledDivider` separates authentication methods with a centered label. `LegalLinks` renders Terms of Service and Privacy Policy links for screens without an explicit consent control. `TermsAgreementLabel` supplies the shared consent sentence and supports a custom suffix for invitation or join flows. `BackToLoginLink` standardizes the underlined recovery-navigation action.

### Branding and Benefits

`OpenFrameWordmark` renders the OpenFrame logo and wordmark. `PoweredByFlamingo` renders the attribution mark and supports compact sizing. `AuthBenefitsPanel` is a presentational marketing panel with overridable title, description, benefits, trial length, and learn-more destination. Its default learn-more destination is `https://www.flamingo.run/`.

## Data and State Flow

All forms are controlled components. A typical host flow looks like this:

```mermaid
sequenceDiagram
    participant User
    participant Form as "Auth form"
    participant Host as "Host page"
    participant Service as "Auth or tenant service"

    User->>Form: Enter email
    Form->>Host: onEmailChange(value)
    Host->>Service: Resolve tenant or validate email
    Service-->>Host: Status, providers, or tenant methods
    Host->>Form: Updated props
    User->>Form: Select provider or submit
    Form->>Host: onSsoClick or onSubmit()
    Host->>Service: Start authentication action
    Service-->>Host: Result or navigation state
    Host->>Form: loading, disabled, errors, or next flow
```

Important state contracts:

- `loading` disables fields and activates the primary button's loading state.
- `disabled` disables the form surface without implying that a request is in progress.
- `submitDisabled` blocks only the primary submit action while fields can remain editable.
- Error objects are supplied by the host; field components defer when those errors become visible.
- Provider loading renders skeletons with the same count and column geometry as the eventual buttons.
- `identityLoading` in `SsoJoinForm` keeps the identity row and consent flow structurally stable while data arrives.

## Validation and Keyboard Behavior

The forms use the library's `useDeferredError` hook so validation messages do not change on every keystroke. Field errors are connected to blur handlers and current values. Hosts should continue to validate on the server or in the page controller; the components do not treat visual error timing as validation authority.

Enter-key behavior is intentionally aligned with button behavior:

- Login uses the submit callback when present; otherwise it invokes the email lookup callback.
- Create Organization and Complete Account submit only when fields are active and submission is enabled.
- OpenFrame SSO and password reset forms use the same active-field and submit gates.
- Login ignores repeated Enter key events to avoid duplicate lookup or submit calls.

## Loading, Accessibility, and Responsive Design

Loading states preserve the eventual layout instead of replacing forms with unrelated spinners. Provider skeletons are marked as non-interactive, identity rows use type-appropriate text bars, and notices use status semantics where applicable. The host should preserve accessible labels and provide meaningful error strings through the documented props.

Cards use the shared OpenFrame design tokens such as `--spacing-system-*`, `--color-*`, and ODS text and surface classes. The forms remain full width within a maximum 600-pixel content column. Button rows intentionally use equal flexible columns for paired actions, while the login primary action becomes right-aligned from the medium breakpoint upward.

## Integration Guidance

1. Choose a shell based on the flow: `AuthShell` for the full sign-in/sign-up experience, `CompactAuthShell` for a single card, or `SsoAuthShell` for OpenFrame SSO.
2. Keep field values in the host page and pass change handlers to the selected form.
3. Pass validation, loading, and disabled state from the host controller.
4. Resolve tenant methods outside the form and provide them through `tenantMethods`.
5. Provide real legal URLs rather than relying on the component defaults for production consent flows.
6. Use `onBackToLogin`, `onBack`, `onCancel`, and `onForgotPassword` to connect navigation without embedding routes in the library.
7. Keep provider callbacks responsible for starting the actual OAuth or SSO request.

## Source Components

The source implementation is in the OpenFrame OSS Library at the following verified paths:

- [Account details fields](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/account-details-fields.tsx)
- [Auth benefits panel](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/auth-benefits-panel.tsx)
- [Auth branding](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/auth-branding.tsx)
- [Auth shell](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/auth-shell.tsx)
- [Compact auth shell](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/compact-auth-shell.tsx)
- [Login form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/login-form.tsx)
- [Create organization form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/create-organization-form.tsx)
- [Complete account form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/complete-account-form.tsx)
- [OpenFrame SSO forms](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/openframe-sso-login-form.tsx)
- [OpenFrame SSO sign-up form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/openframe-sso-signup-form.tsx)
- [Password reset form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/password-reset-form.tsx)
- [SSO join form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/sso-join-form.tsx)
- [SSO provider buttons](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/sso-providers.tsx)
- [Legal and consent primitives](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/terms-agreement-label.tsx)
