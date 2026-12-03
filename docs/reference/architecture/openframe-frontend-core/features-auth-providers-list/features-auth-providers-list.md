# Features Auth Providers List

The Features Auth Providers List module provides a reusable client-side interface for presenting configured single sign-on providers. It filters unavailable providers, renders each remaining provider through the shared `ProviderButton` component, and delegates authentication to the consuming application through an asynchronous callback.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is used by applications in this repository at runtime. The implementation source is [auth-providers-list.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/auth-providers-list.tsx).

## Purpose And Scope

Features Auth Providers List is a presentation and event-delegation component rather than an authentication client. It is responsible for:

- Accepting the current SSO provider configuration.
- Returning no UI when no providers are supplied.
- Hiding providers whose `enabled` flag is false.
- Rendering provider-specific buttons in a vertical or horizontal arrangement.
- Optionally displaying a divider and customizable divider text.
- Disabling provider actions while the parent reports a loading state.
- Catching and logging errors from the parent-provided authentication callback.

The module does not perform OAuth or SSO negotiation, obtain tokens, redirect users, or persist authentication state. Those responsibilities remain with the callback supplied by the consuming application.

## Module Architecture

The module has one public component and one public configuration shape. `AuthProvidersList` owns list-level presentation and error isolation, while `ProviderButton` owns provider-specific button rendering and click-state behavior.

```mermaid
flowchart TD
    App["Consuming Application"] -->|"enabledProviders and callback"| List["AuthProvidersList"]
    List -->|"enabled provider"| Button["ProviderButton"]
    Button -->|"user click"| List
    List -->|"onProviderClick(provider)"| App
    App -->|"authentication result"| List
```

### Public Components And Types

#### `AuthProvidersList`

`AuthProvidersList` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `enabledProviders` | `SSOConfigStatus[]` | Required | Provider configuration entries to inspect and render. |
| `onProviderClick` | `(provider: string) => Promise<void>` | Required | Application-owned authentication action invoked for the selected provider. |
| `loading` | `boolean` | `false` | Disables all provider buttons and forwards the loading state to each button. |
| `showDivider` | `boolean` | `true` | Controls whether the divider above the provider list is shown. |
| `dividerText` | `string` | `or` | Text displayed inside the divider. |
| `orientation` | `'vertical' \| 'horizontal'` | `vertical` | Selects stacked or inline provider layout. |

#### `SSOConfigStatus`

`SSOConfigStatus` describes one configured provider:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `provider` | `string` | Yes | Provider identifier passed to the button and callback. |
| `enabled` | `boolean` | Yes | Determines whether the entry is rendered. |
| `clientId` | `string` | No | Optional client identifier carried with configuration data; this component does not consume it. |

The implementation narrows the provider identifier at the `ProviderButton` boundary to the supported provider names `microsoft`, `google`, `slack`, `github`, and `apple`. The input type remains a general string, so callers should provide identifiers supported by `ProviderButton` configuration.

## Rendering And Filtering Flow

The component performs an early empty-state check, then renders optional divider content followed by enabled providers. Filtering happens at render time, so changes to the input list or to an entry's `enabled` value are reflected on the next render.

```mermaid
flowchart TD
    Start["Render AuthProvidersList"] --> HasEntries{{"Any configuration entries?"}}
    HasEntries -->|"No"| Empty["Return null"]
    HasEntries -->|"Yes"| Divider{{"Show divider?"}}
    Divider -->|"Yes"| RenderDivider["Render divider text"]
    Divider -->|"No"| Filter["Filter entries by enabled"]
    RenderDivider --> Filter
    Filter --> HasEnabled{{"Any enabled entries?"}}
    HasEnabled -->|"No"| NoButtons["Render container without provider buttons"]
    HasEnabled -->|"Yes"| Layout["Select vertical or horizontal layout"]
    Layout --> Buttons["Render ProviderButton for each enabled entry"]
```

An important distinction is that the empty-state check tests the original array, not the filtered result. Consequently, an array containing only disabled entries still produces the outer container and, when enabled, the divider, but no provider buttons.

## Interaction And Error Handling

A provider button invokes the list's internal `handleProviderClick` function. That function awaits the consumer callback and catches rejected promises so an authentication failure does not escape as an unhandled rejection from the list component. The error is logged with the provider identifier for diagnosis.

```mermaid
sequenceDiagram
    participant User as User
    participant Button as ProviderButton
    participant List as AuthProvidersList
    participant App as Consuming Application
    User->>Button: Select provider
    Button->>Button: Prevent default and stop propagation
    Button->>List: Invoke wrapped click handler
    List->>App: Await onProviderClick(provider)
    alt authentication succeeds
        App-->>List: Resolve promise
        List-->>Button: Complete action
    else authentication fails
        App-->>List: Reject promise
        List->>List: Log provider error
        List-->>Button: Complete action without throw
    end
```

The list-level wrapper is complemented by `ProviderButton`, which also guards against clicks while disabled or loading. When loading is controlled externally, the list passes the same `loading` value to every button. When it is not controlled, `ProviderButton` manages its own transient loading state around the callback.

## Layout Behavior

The provider list uses a shared spacing container and changes only the arrangement of provider buttons:

- **Vertical orientation:** buttons are stacked with vertical spacing.
- **Horizontal orientation:** buttons are placed in a flex row with a gap.
- **Divider:** a horizontal border is positioned behind centered divider text when `showDivider` is true.
- **Loading:** each button is disabled and displays its loading presentation while `loading` is true.

The component does not define provider-specific labels or icons. Those are resolved by `ProviderButton` from its provider configuration. This separation keeps the list focused on composition and allows the button component to own provider branding and accessibility labeling.

## Dependency Relationships

```mermaid
flowchart LR
    Config["SSOConfigStatus[]"] --> List["AuthProvidersList"]
    Callback["Async authentication callback"] --> List
    List --> Filter["Enabled-provider filtering"]
    List --> Divider["Optional divider"]
    List --> Button["ProviderButton"]
    Button --> ConfigMap["Provider configuration"]
    Button --> UiButton["Shared Button primitive"]
    Button --> Callback
```

The direct implementation dependency is `ProviderButton`, imported from the sibling feature component in the OpenFrame OSS Library. `AuthProvidersList` does not directly depend on a network client, authentication SDK, router, token store, or application-specific state manager.

## State And Ownership

State ownership is intentionally split between the list and its caller:

1. The consuming application owns the provider configuration and decides which providers are enabled.
2. The consuming application owns the authentication operation passed through `onProviderClick`.
3. `AuthProvidersList` owns only the wrapper behavior needed to catch callback errors.
4. `ProviderButton` owns transient internal loading when the caller does not provide a controlled loading state.
5. When `loading` is provided, the consuming application is the source of truth for the loading state of all buttons.

This model supports both a single shared authentication request state and provider-specific authentication logic implemented by the caller.

## Runtime Process

The following process summarizes the normal lifecycle:

1. The parent obtains or computes SSO provider configuration.
2. The parent renders `AuthProvidersList` with the configuration and an authentication callback.
3. The component returns `null` if the configuration array is empty.
4. Otherwise, it filters out disabled entries and creates one `ProviderButton` per enabled provider.
5. A user selects a provider button.
6. `ProviderButton` prevents duplicate or disallowed clicks based on its disabled and loading state.
7. The list invokes `onProviderClick` with the provider identifier.
8. The parent performs the provider-specific sign-in flow.
9. A rejected callback is caught and logged by the list wrapper; the component does not expose an error state or display a toast itself.

## Usage Pattern

The application supplies the authentication behavior rather than expecting the component to know how a provider works:

```tsx
<AuthProvidersList
  enabledProviders={providers}
  loading={isSigningIn}
  onProviderClick={async provider => {
    await startSignIn(provider);
  }}
/>
```

The example shows the integration boundary only. The actual `startSignIn` implementation is application-specific and should handle redirects, popup flows, errors, and authentication state according to the host application.

## Operational Considerations

### Provider Identifiers

Provider identifiers are used as React keys and are passed unchanged to the callback. They should be stable and unique within the list. Duplicate identifiers can produce unstable list rendering and ambiguous callback behavior.

### Disabled Configuration

The component filters disabled entries during rendering. If the caller needs to communicate why a provider is unavailable, that explanation must be provided by the surrounding screen; this component renders no disabled-provider status row.

### Loading And Duplicate Actions

Use the controlled `loading` prop when one authentication operation should block all provider buttons. If independent provider operations are required, the parent must coordinate that behavior because the list exposes one shared loading flag.

### Error Reporting

The component logs callback failures with `console.error` but does not surface them in the UI. Applications requiring user-facing feedback should catch or report failures within their authentication layer or provide a surrounding error presentation.

## Testing And Maintenance Guidance

Tests or manual verification for this module should cover:

- Empty provider arrays returning no rendered output.
- A mix of enabled and disabled providers rendering only enabled entries.
- Divider visibility and custom divider text.
- Both layout orientations.
- The callback receiving the selected provider identifier.
- Loading disabling all buttons and presenting loading text through `ProviderButton`.
- Rejected callbacks being logged without escaping the list's click handler.
- Stable keys when multiple providers are rendered.

When changing supported provider identifiers, update the provider configuration and the narrowing at the `ProviderButton` boundary together. When changing authentication UX or failure presentation, decide whether the change belongs in the application callback, `AuthProvidersList`, or `ProviderButton` so responsibilities remain separated.

## Summary

Features Auth Providers List is a thin, reusable composition layer for SSO entry points. It converts provider configuration into a responsive provider-button group, manages list-level loading and callback error isolation, and leaves authentication execution to the consuming application. Its primary runtime dependency is `ProviderButton`, while the host application remains responsible for identity-provider integration and authentication state.
