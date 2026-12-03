# Auth Shells

The Auth Shells module provides reusable page-level layouts for OpenFrame authentication experiences. It is part of the `@flamingo-stack/openframe-frontend-core` artifact, consumed by the OpenFrame OSS Frontend and implemented in the OpenFrame OSS Library. The module contains three layout shells and shared authentication branding: a full responsive sign-in or sign-up shell, a compact single-card shell, an OpenFrame SSO shell, and the OpenFrame wordmark used by those layouts.

For the broader authentication feature set, see [Features Auth](features-auth.md). This document focuses on shell composition, responsive behavior, branding, host integration, and the boundaries between layout and authentication orchestration.

## Responsibilities

Auth Shells owns visual composition and layout behavior. It does not own authentication requests, routing, tenant discovery, form state, validation authority, OAuth, or SSO navigation.

The module is responsible for:

- Selecting a consistent page geometry for each authentication flow.
- Providing slots for tabs, cards, benefits, taglines, and desktop-only recovery actions.
- Applying OpenFrame design tokens and the stable `of-auth-shell` integration hook where applicable.
- Rendering OpenFrame and Flamingo attribution branding.
- Preserving usable layouts as forms grow, provider discovery results appear, or responsive breakpoints change.
- Allowing hosts to replace the default benefits panel or customize the shell class.

The host application remains responsible for supplying the `children` content and connecting user actions to authentication services.

## Package Ownership And Runtime Context

The source files are owned by the OpenFrame OSS Library repository and are assembled at runtime by host applications in the OpenFrame OSS Frontend. The frontend consumes the published package through the pinned package preview URL recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The source implementation is TypeScript React and uses the library's `cn` utility, branding components, ODS classes, and CSS custom properties. Each component is marked as a client component because its render tree participates in the client-side authentication experience.

```mermaid
flowchart LR
    Host["OpenFrame host page"] --> Package["openframe-frontend-core package"]
    Package --> Shells["Auth Shells"]
    Shells --> Layout["Responsive layout"]
    Shells --> Branding["OpenFrame and Flamingo branding"]
    Host --> Content["Auth form or card content"]
    Content --> Shells
    Host --> Services["Authentication and tenant services"]
    Services --> Host
```

## Component Inventory

| Component | Role | Primary content contract |
|---|---|---|
| `AuthShell` | Full authentication layout | Optional tabs, form content, benefits, trial length, and footer |
| `CompactAuthShell` | Single-column card layout | Required card content and optional tagline |
| `SsoAuthShell` | Centered OpenFrame SSO layout | Required centered card content |
| `OpenFrameWordmark` | Product identity mark | No props; renders the OpenFrame logo and wordmark |
| `PoweredByFlamingo` | Attribution mark | Optional compact sizing |

## Architecture Overview

The shells are intentionally thin composition components. A host selects a shell, passes a controlled form or card as `children`, and handles all business actions outside the layout.

```mermaid
flowchart TD
    Route["Authentication route"] --> Selection{"Choose flow layout"}
    Selection --> Full["AuthShell"]
    Selection --> Compact["CompactAuthShell"]
    Selection --> Sso["SsoAuthShell"]
    Full --> Tabs["Optional tabs"]
    Full --> Form["Host-provided form"]
    Full --> Benefits["Benefits panel"]
    Compact --> Tagline["Optional tagline"]
    Compact --> CompactCard["Host-provided card"]
    Sso --> SsoCard["Host-provided SSO card"]
    Full --> Attribution["PoweredByFlamingo"]
    Compact --> Attribution
    Sso --> Attribution
```

## AuthShell

`AuthShell` is the primary responsive layout for general sign-in, sign-up, and account-recovery pages. Its contract is `AuthShellProps`:

| Prop | Type | Behavior |
|---|---|---|
| `tabs` | `ReactNode`, optional | Renders above the form. The tab region is full width on narrow screens and capped at 320 pixels from the medium breakpoint. |
| `children` | `ReactNode` | Required main form content. |
| `benefits` | `ReactNode`, optional | Replaces the default `AuthBenefitsPanel`. The same resolved node is used in the narrow and desktop layouts. |
| `trialDays` | `number \| null`, optional | Passed to the default benefits panel so a host billing plan can influence trial messaging. |
| `footer` | `ReactNode`, optional | Renders only on desktop and is pinned toward the bottom-left of the form column. |
| `className` | `string`, optional | Adds host styling to the root element through `cn`. |

### Desktop Composition

At the large breakpoint and above, the shell becomes a full-height two-column layout:

- The left half contains tabs, the form, and an optional footer.
- The right half contains the OpenFrame wordmark, benefits content, and Flamingo attribution.
- The root uses `lg:h-screen` and `lg:overflow-hidden`; each column manages its own vertical scrolling.
- The form column is constrained to a 600-pixel maximum inner width.
- The footer is hidden until the large breakpoint and uses auto top margin when present, keeping it at the bottom of the form column.

The marketing column has a left border and card background, visually separating product messaging from the form surface.

### Narrow-Screen Composition

Below the large breakpoint, the marketing column is removed and the form column becomes a centered single-column sequence:

1. Optional tabs.
2. Host-provided form.
3. Benefits content.
4. Powered-by attribution.

The OpenFrame wordmark is intentionally not rendered in this narrow layout. The source comment documents this as a deliberate mobile behavior: a native mobile logo under the status bar was clipped inconsistently, so the narrow shell avoids duplicating that treatment.

### Stable Integration Hook

The root element includes `of-auth-shell`. Host applications can use this stable class for shell-level integration such as safe-area padding without depending on the internal utility-class structure. The hook is also used by `CompactAuthShell`.

```mermaid
flowchart LR
    AuthRoot["AuthShell root"] --> Desktop{"Large breakpoint?"}
    Desktop -->|"Yes"| FormColumn["Form column"]
    Desktop -->|"Yes"| MarketingColumn["Marketing column"]
    Desktop -->|"No"| NarrowColumn["Single stacked column"]
    FormColumn --> TabArea["Tabs"]
    FormColumn --> MainForm["Children"]
    FormColumn --> DesktopFooter["Optional footer"]
    MarketingColumn --> Wordmark["OpenFrameWordmark"]
    MarketingColumn --> DesktopBenefits["Benefits"]
    MarketingColumn --> DesktopAttribution["PoweredByFlamingo"]
    NarrowColumn --> NarrowTabs["Tabs"]
    NarrowColumn --> NarrowForm["Children"]
    NarrowColumn --> NarrowBenefits["Benefits"]
    NarrowColumn --> NarrowAttribution["PoweredByFlamingo"]
```

## CompactAuthShell

`CompactAuthShell` is intended for a single card without tabs or a marketing panel. Its contract is `CompactAuthShellProps`:

| Prop | Type | Behavior |
|---|---|---|
| `children` | `ReactNode` | Required card, such as a login form. |
| `tagline` | `ReactNode`, optional | Centered content below the wordmark. It defaults to two lines describing OpenFrame's MSP focus and open-source positioning. Pass `null` to omit it. |
| `className` | `string`, optional | Adds host styling to the root element. |

The layout uses a full-height flex column with an inner padded column. The wordmark appears first, followed by the optional tagline and a card constrained to 600 pixels. The compact Flamingo attribution is pushed to the bottom with `margin-top: auto`.

Unlike `SsoAuthShell`, the card is top-aligned within the content flow rather than vertically centered. This keeps the card stable when its internal height changes, for example when SSO discovery results appear below an email field.

The root also includes `of-auth-shell`. Keeping design padding on the inner column allows a host to add safe-area padding to the root without replacing the shell's own spacing.

## SsoAuthShell

`SsoAuthShell` is a centered single-column layout for OpenFrame identity-provider screens. Its `SsoAuthShellProps` contract contains:

| Prop | Type | Behavior |
|---|---|---|
| `children` | `ReactNode` | Required centered SSO card content. |
| `className` | `string`, optional | Adds host styling to the root element. |

The shell distributes three regions across the viewport:

1. OpenFrame wordmark at the top.
2. A centered content region with a 600-pixel maximum width.
3. Compact Flamingo attribution at the bottom.

Unlike `AuthShell`, it has no tabs, benefits panel, desktop split, or `of-auth-shell` root hook. This keeps OpenFrame SSO screens focused on the identity-provider card.

## Branding Components

### OpenFrameWordmark

`OpenFrameWordmark` combines the generated OpenFrame logo icon with the `OpenFrame` wordmark. It applies the accent color to the logo's secondary mark and the primary text color to the main logo and text. The component has no props, which keeps identity treatment consistent across all shells.

The wordmark is rendered by `AuthShell` only in the desktop marketing column. It is rendered at the top of both `CompactAuthShell` and `SsoAuthShell`.

### PoweredByFlamingo

`PoweredByFlamingo` renders the text `Powered by` and the Flamingo logo with explicit dimensions so the logo preserves its approximately 3.47:1 aspect ratio.

- Default mode uses a 56-by-16 logo on narrow screens and grows to approximately 83-by-24 from the medium breakpoint.
- Compact mode keeps the 56-by-16 treatment at every breakpoint.
- `AuthShell` uses the default mode in both its narrow and desktop regions.
- `CompactAuthShell` and `SsoAuthShell` use compact mode.

## Benefits Resolution

`AuthShell` resolves benefits once before rendering:

```text
benefitsNode = benefits ?? AuthBenefitsPanel(trialDays)
```

This produces two important guarantees:

- A host-provided benefits node is reused in both responsive presentations rather than being duplicated or independently configured.
- When no override is supplied, the default benefits panel receives the host-provided `trialDays` value.

The shell does not interpret the trial length or perform billing lookups. It only forwards the value to the presentational benefits component.

```mermaid
flowchart TD
    Input["AuthShell props"] --> Override{"Custom benefits supplied?"}
    Override -->|"Yes"| Custom["Use host benefits node"]
    Override -->|"No"| Default["Create AuthBenefitsPanel"]
    Trial["trialDays"] --> Default
    Custom --> Narrow["Narrow benefits region"]
    Custom --> Desktop["Desktop marketing region"]
    Default --> Narrow
    Default --> Desktop
```

## Host Integration Model

The shells do not know how a user signs in or creates an account. A typical integration follows this sequence:

1. The route identifies the authentication experience.
2. The host chooses the shell that matches the experience.
3. The host renders a controlled form or card through `children`.
4. The form invokes host callbacks for changes, submission, provider selection, recovery, or navigation.
5. The host calls authentication or tenant services and updates the form props.
6. The shell continues to provide stable layout while content, loading state, and errors change.

```mermaid
sequenceDiagram
    participant User
    participant Shell as "Auth shell"
    participant Form as "Host form"
    participant Host as "Host controller"
    participant Service as "Auth service"

    Host->>Shell: Select layout and pass children
    Shell->>Form: Render form slot
    User->>Form: Enter credentials or choose provider
    Form->>Host: Invoke controlled callback
    Host->>Service: Start validation or authentication
    Service-->>Host: Return status or next step
    Host->>Form: Update values, errors, or loading state
    Form-->>Shell: Preserve content slot
    Shell-->>User: Maintain responsive page layout
```

## Responsive And Layout Contracts

The following contracts are important when embedding the shells:

- Use a 600-pixel maximum content width as the expected form and card geometry.
- Expect `AuthShell` to scroll its columns independently on large screens rather than scrolling the entire two-column root.
- Do not rely on the OpenFrame wordmark being present in the narrow `AuthShell` layout.
- Put desktop-only recovery navigation in `AuthShell`'s `footer` slot when it should remain outside the form card.
- Use `CompactAuthShell` when card height can change and the card should remain top-aligned.
- Use `SsoAuthShell` when the card should participate in a three-region, top-and-bottom centered composition.
- Prefer the stable `of-auth-shell` hook over internal utility classes for host-level safe-area or shell styling.
- Preserve the supplied ODS and spacing tokens when extending the layout so the shell remains consistent with the rest of the authentication feature.

## Accessibility And Interaction Boundaries

Auth Shells provides structure, not field semantics. The supplied `children` content must provide accessible labels, keyboard behavior, focus management, error descriptions, and submit-state feedback. Hosts should also ensure that loading or disabled states are communicated by the form components they pass into the shell.

The shell itself supports predictable reading order:

- `AuthShell` presents tabs before the form on narrow screens and keeps the form column first on large screens.
- Benefits and attribution follow the form on narrow screens.
- The desktop marketing content is separated from the form by a border and is not interleaved with form controls.
- Compact and SSO layouts keep branding, card content, and attribution in a simple vertical order.

## Extension Guidance

When adding a new authentication page:

1. Choose `AuthShell` for the complete responsive experience with optional benefits and tabs.
2. Choose `CompactAuthShell` for a focused card with an optional explanatory tagline.
3. Choose `SsoAuthShell` for a focused OpenFrame SSO card without marketing content.
4. Pass the form as `children` instead of adding authentication logic to a shell.
5. Use `benefits` only when the host needs to replace the default benefits presentation.
6. Use `footer` for desktop-only actions that should remain outside the main form content.
7. Use `className` for host-level visual adjustments while retaining the shell's structural classes.
8. Keep navigation and service calls in the host controller.

## Source Components

The implementation is provided by the OpenFrame OSS Library. The following source links are verified from the component headers:

- [`AuthShell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/auth-shell.tsx)
- [`CompactAuthShell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/compact-auth-shell.tsx)
- [`SsoAuthShell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/sso-auth-shell.tsx)
- [`OpenFrameWordmark` and `PoweredByFlamingo`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth/auth-branding.tsx)
