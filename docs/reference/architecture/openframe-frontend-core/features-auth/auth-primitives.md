# Auth Primitives

The Auth Primitives module provides the small, reusable interface elements shared by OpenFrame authentication screens. It standardizes account-detail entry, single sign-on provider selection, legal disclosures, navigation back to login, and the terminal state for an authenticated identity without an account.

The components are implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by applications built on that library. They are presentational and event-driven: parent authentication forms own state, validation, navigation, and authentication requests, while these primitives render values and report user actions through callbacks.

## Module Scope

The module contains seven client-side React components:

| Component | Primary Responsibility |
| --- | --- |
| `AccountDetailsFields` | Collects first name, last name, password, and password confirmation with shared validation-display behavior. |
| `SsoProviderButtons` | Renders configured SSO providers, loading placeholders, provider icons, optional availability restrictions, and organization tags. |
| `LabeledDivider` | Separates authentication methods with a centered label and horizontal rules. |
| `LegalLinks` | Displays Terms of Service and Privacy Policy links for screens without a consent checkbox. |
| `TermsAgreementLabel` | Renders the text label used beside a sign-up consent checkbox. |
| `BackToLoginLink` | Provides a compact, underlined action for returning to the login screen. |
| `NoAccountNotice` | Presents the terminal “no account found” state and a single route back to login. |

All seven components are exported from the authentication feature area of the upstream library. Their source files are linked in the [Source Files](#source-files) section.

## Architectural Role

Auth Primitives sit below authentication forms and shells. They do not perform authentication, route transitions, API calls, or persistence. Instead, they define stable visual and interaction contracts that allow multiple flows to use the same controls without duplicating their behavior.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> AuthShells["Authentication Shells"]
    AuthShells --> AuthForms["Authentication Forms"]
    AuthForms --> Primitives["Auth Primitives"]
    Primitives --> Ui["Shared UI Components"]
    Primitives --> Hooks["Shared UI Hooks"]
    AuthForms --> AuthState["Form State and Validation"]
    AuthForms --> AuthActions["Authentication and Navigation Actions"]
    Primitives -.-> AuthState
    Primitives -.-> AuthActions
```

The solid relationships show rendering dependencies. The dotted relationships show callback and value boundaries: forms provide state and actions, but the primitives do not own those concerns.

## Component Relationships

The components divide into four functional groups:

```mermaid
flowchart LR
    Entry["Account Entry"] --> Account["AccountDetailsFields"]
    Providers["Identity Providers"] --> Sso["SsoProviderButtons"]
    Disclosure["Legal Disclosure"] --> Legal["LegalLinks"]
    Disclosure --> Agreement["TermsAgreementLabel"]
    Navigation["Authentication Navigation"] --> Back["BackToLoginLink"]
    Navigation --> NoAccount["NoAccountNotice"]
    Separation["Flow Separation"] --> Divider["LabeledDivider"]
```

`AccountDetailsFields` and `SsoProviderButtons` are the most behavior-rich primitives. The remaining components are focused composition elements that keep copy, spacing, links, and navigation affordances consistent across screens.

## Account Details Fields

`AccountDetailsFields` renders the four fields commonly required when an account is created or completed:

- First name, using the shared `Input` component.
- Last name, using the shared `Input` component.
- Password, using the shared `PasswordInput` component.
- Confirm password, using the shared `PasswordInput` component.

The component accepts controlled values and change callbacks for every field. Optional field errors are passed through `useDeferredError`, so the displayed error and blur behavior are coordinated consistently for all four fields. A parent can disable the entire group and can provide one keyboard handler for every input.

### Layout Modes

The default `stacked` layout returns each field in sequence. The `paired` layout renders names in one two-column grid and passwords in a second two-column grid. The pairing is unconditional; it is not gated by a responsive breakpoint.

```mermaid
flowchart TD
    Form["Account-Creating Form"] --> Values["Controlled Field Values"]
    Form --> Errors["Field Error Map"]
    Values --> Details["AccountDetailsFields"]
    Errors --> Deferred["useDeferredError Per Field"]
    Deferred --> InputState["Displayed Error and Blur State"]
    Details --> First["First Name Input"]
    Details --> Last["Last Name Input"]
    Details --> Password["Password Input"]
    Details --> Confirm["Confirm Password Input"]
    First --> Form
    Last --> Form
    Password --> Form
    Confirm --> Form
```

### `AccountDetailsFieldsProps`

| Property | Type | Description |
| --- | --- | --- |
| `firstName` | `string` | Controlled first-name value. |
| `lastName` | `string` | Controlled last-name value. |
| `password` | `string` | Controlled password value. |
| `confirmPassword` | `string` | Controlled confirmation value. |
| `onFirstNameChange` | `(value: string) => void` | Receives the new first-name value. |
| `onLastNameChange` | `(value: string) => void` | Receives the new last-name value. |
| `onPasswordChange` | `(value: string) => void` | Receives the new password value. |
| `onConfirmPasswordChange` | `(value: string) => void` | Receives the new confirmation value. |
| `errors` | Optional field error object | Supplies errors for the four fields. |
| `disabled` | `boolean`, default `false` | Disables all rendered inputs. |
| `onKeyDown` | Optional keyboard handler | Receives key events from every rendered input. |
| `layout` | `'stacked' \| 'paired'`, default `'stacked'` | Selects the field arrangement. |

The component does not validate passwords or names itself. It displays the error strings supplied by its parent and reports edits back to that parent.

## Single Sign-On Provider Buttons

`SsoProviderButtons` renders a vertical set of full-width outline buttons for the supported providers:

- `openframe`
- `google`
- `microsoft`
- `apple`

Provider metadata maps each provider to a display name and a lazily requested icon. The `providers` array controls order and visibility. The optional `enabledProviders` array allows a form to show all discovered providers while making only a subset actionable. The top-level `disabled` property takes precedence and disables every button.

A provider click invokes `onSsoClick` with the provider identifier. The component does not start an OAuth flow; the containing form supplies that behavior.

### Loading And Organization Context

When the surrounding loading scope is active, or when the `loading` property is true, the component renders interactive skeleton buttons instead of provider buttons. The skeleton count is the number of configured providers, or three when no providers are supplied. The normal provider list is not rendered during loading.

The optional `tag` appears as a truncated status badge on every provider button. This supports tenant- or organization-specific identity providers without changing the provider action label.

```mermaid
sequenceDiagram
    participant Form as "Auth Form"
    participant Buttons as "SsoProviderButtons"
    participant Scope as "Loading Scope"
    participant User as "User"

    Form->>Buttons: "Pass providers and optional restrictions"
    Buttons->>Scope: "Read loading state"
    alt Loading
        Scope-->>Buttons: "Loading is active"
        Buttons-->>User: "Render provider skeletons"
    else Ready
        Scope-->>Buttons: "Loading is inactive"
        Buttons-->>User: "Render enabled and disabled buttons"
        User->>Buttons: "Click provider"
        Buttons->>Form: "onSsoClick(provider)"
        Form-->>User: "Start the owning sign-in flow"
    end
```

### `SsoProviderButtonsProps`

| Property | Type | Description |
| --- | --- | --- |
| `providers` | `AuthSsoProvider[]` | Providers to render, in display order. |
| `onSsoClick` | Optional callback | Receives the selected provider. |
| `actionLabel` | `string`, default `Continue with` | Prefix used in each button label. |
| `disabled` | `boolean`, default `false` | Disables every provider button. |
| `enabledProviders` | Optional `AuthSsoProvider[]` | Providers that remain clickable when the list is present. |
| `tag` | Optional `string` | Organization or tenant label shown on every button. |
| `loading` | Optional `boolean` | Forces the loading skeleton state. |

The exported `PROVIDER_META` map is the source of provider display names and icon definitions. The exported `SSO_PROVIDERS_SKELETON_COUNT` constant documents the fallback skeleton count of three.

## Legal And Consent Primitives

### `LabeledDivider`

`LabeledDivider` renders a centered label between two flexible one-pixel rules. It is useful for separating password authentication from SSO or for dividing alternative authentication paths. It accepts only the visible `label` string and has no interaction.

### `LegalLinks`

`LegalLinks` renders centered secondary-tone links for Terms of Service and Privacy Policy, separated by a decorative bullet. It is intended for authentication screens where the legal links are not carried by a consent checkbox, such as a login or email step.

The component requires explicit `termsUrl` and `privacyPolicyUrl` values and delegates link rendering to the shared `PolicyLink` component.

### `TermsAgreementLabel`

`TermsAgreementLabel` renders the inline label for a sign-up consent checkbox. It links the words “Terms” and “Privacy Policy” independently and appends a configurable suffix. The default suffix is ` by signing up.`.

The URL props default to `#`, which keeps the component renderable when a parent has not supplied destinations. Production forms should provide real policy URLs so the rendered links are meaningful.

```mermaid
flowchart LR
    AuthCard["Authentication Card"] --> Divider["LabeledDivider"]
    AuthCard --> Legal["LegalLinks"]
    Signup["Sign-Up Consent Row"] --> Agreement["TermsAgreementLabel"]
    Legal --> Policy["PolicyLink"]
    Agreement --> Policy
```

## Authentication Navigation Primitives

### `BackToLoginLink`

`BackToLoginLink` wraps the shared `Button` in link styling and exposes an `onClick` callback. It defaults to the visible label “Back to Login,” while callers may supply a custom label and class name. It is a button rather than a navigation link because the owning authentication flow decides whether returning to login means changing local state, navigating, or clearing an in-progress flow.

### `NoAccountNotice`

`NoAccountNotice` is a full-screen terminal surface for an identity that authenticated but does not have an OpenFrame account. It displays:

1. A configurable title, defaulting to “No account found.”
2. A configurable explanation, defaulting to an administrator-invitation message.
3. One full-width outline button that calls `onBackToLogin`.

The component intentionally exposes no account-creation action. Its contract communicates that account provisioning is controlled by an organization administrator and that the only available recovery path on this surface is returning to login.

```mermaid
stateDiagram-v2
    [*] --> Authentication
    Authentication --> NoAccount: "Identity has no account"
    NoAccount --> Authentication: "Back to Login"
    Authentication --> SignedIn: "Account is available"
    SignedIn --> [*]
```

## Shared Dependencies

The module composes primitives from the same frontend library rather than implementing lower-level behavior itself.

| Dependency | Used By | Role |
| --- | --- | --- |
| `Input` | `AccountDetailsFields` | Text field rendering and input events. |
| `PasswordInput` | `AccountDetailsFields` | Password field rendering and input events. |
| `useDeferredError` | `AccountDetailsFields` | Coordinates error visibility and blur behavior. |
| `Button` | `SsoProviderButtons`, `BackToLoginLink`, `NoAccountNotice` | Shared button variants, sizing, disabled state, and interaction styling. |
| `requireIcon` | `SsoProviderButtons` | Resolves provider marks by icon name. |
| `InteractiveSkeleton` and `LoadingItems` | `SsoProviderButtons` | Loading-state button placeholders. |
| `useLoadingScope` | `SsoProviderButtons` | Reads ambient loading state. |
| `StatusBadge` | `SsoProviderButtons` | Displays an optional provider organization tag. |
| `PolicyLink` | `LegalLinks`, `TermsAgreementLabel` | Applies shared policy-link presentation. |
| `cn` and `accentSentenceMarks` | `NoAccountNotice` | Merges caller classes and applies heading accent treatment. |

These dependencies are implementation details of the upstream library artifact. Applications should generally consume the Auth Primitives through the library's public component exports rather than importing internal UI dependencies directly.

## Data And Event Flow

The primitives use controlled data flow. Values, error messages, provider availability, and URLs enter from a parent. User edits and actions leave through callbacks.

```mermaid
flowchart TD
    Parent["Authentication Parent"] --> Props["Values, Errors, URLs, and Flags"]
    Props --> Fields["AccountDetailsFields"]
    Props --> Providers["SsoProviderButtons"]
    Props --> LegalParts["Legal and Navigation Primitives"]
    Fields --> Changes["Field Change Callbacks"]
    Providers --> ProviderAction["Provider Selection Callback"]
    LegalParts --> NavigationAction["Back-to-Login Callback"]
    Changes --> Parent
    ProviderAction --> Parent
    NavigationAction --> Parent
    Parent --> Services["Validation, Authentication, or Navigation Services"]
```

No component in this module stores authentication credentials beyond the controlled values it receives during rendering. The parent remains responsible for submission timing, server communication, error construction, and lifecycle decisions.

## Integration Guidance

- Use `AccountDetailsFields` when multiple account-creation or account-completion flows need the same four fields and error timing.
- Keep field state in the parent and pass a separate change callback for each field.
- Pass server- or form-level validation messages through `errors`; do not duplicate field markup to implement a different layout.
- Use `SsoProviderButtons` with an explicit provider order so the form controls the visual sequence.
- Use `enabledProviders` for discovered tenant capabilities and `disabled` for whole-form submission or request locks.
- Render `LegalLinks` when there is no checkbox label carrying the policy links; use `TermsAgreementLabel` beside a consent checkbox.
- Pass verified policy destinations to legal components rather than relying on the default placeholder URLs.
- Use `NoAccountNotice` only when account creation is intentionally unavailable on that surface.
- Treat callbacks as the boundary to authentication and navigation logic. These primitives should remain free of API and router concerns.

## Accessibility And Presentation Notes

- Provider buttons are real buttons with `type="button"`, preventing accidental form submission.
- The no-account action is also a real button and is full width for a clear recovery target.
- The divider rules and legal-link bullet are decorative; the bullet is explicitly hidden from assistive technology.
- Disabled provider buttons remain rendered, making unavailable providers discoverable while preventing interaction.
- Loading provider skeletons are marked as hidden decorative content and preserve the expected button-column geometry.
- `AccountDetailsFields` forwards one optional keyboard handler to every field, allowing the parent to implement consistent keyboard behavior.
- The paired account layout is designed for the component's approved width assumptions and should not be replaced with an arbitrary breakpoint without checking the authentication card design.

## Source Files

The Auth Primitives implementation is supplied by `@flamingo-stack/openframe-frontend-core` at the pinned package snapshot used by this repository.

- [`AccountDetailsFields`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/account-details-fields.tsx)
- [`SsoProviderButtons`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/sso-providers.tsx)
- [`LabeledDivider`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/labeled-divider.tsx)
- [`LegalLinks`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/legal-links.tsx)
- [`TermsAgreementLabel`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/terms-agreement-label.tsx)
- [`BackToLoginLink`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/back-to-login-link.tsx)
- [`NoAccountNotice`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/no-account-notice.tsx)

## Summary

Auth Primitives provide the consistent visual and interaction vocabulary for authentication flows. They keep form state, authentication services, policy destinations, and navigation decisions in their parent screens while centralizing field behavior, provider presentation, legal copy, and recovery states in reusable components.
