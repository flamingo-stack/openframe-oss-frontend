# Join Community Button Ui

The Join Community Button Ui module provides the shared call-to-action for directing visitors to the OpenMSP Slack community. It is implemented by the `JoinCommunityButton` component in the OpenFrame frontend core library and consumed by applications through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The component standardizes the button label, Slack branding, accessibility text, visual variants, and destination selection while allowing the host application to place and size the button through the underlying button properties.

## Module Role

Join Community Button Ui is a small presentation module with one public component and one public props type:

- `JoinCommunityButton` renders the configured button.
- `JoinCommunityButtonProps` defines the host-facing API.

The implementation is supplied by [the OpenFrame frontend core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/join-community-button.tsx).

## Architecture Overview

The module is intentionally thin. It composes the shared `Button` component, obtains the default Slack destination from `getSlackCommunityJoinUrl`, and selects one of two Slack icon treatments based on the visual variant.

```mermaid
flowchart TD
    HostApp["Host application"] --> JoinButton["JoinCommunityButton"]
    JoinButton --> SharedButton["Shared Button"]
    JoinButton --> JoinUrl["getSlackCommunityJoinUrl"]
    JoinButton --> SlackLogo["SlackLogoIcon"]
    JoinButton --> SlackMono["SlackMonoIcon"]
    SharedButton --> Browser["Browser navigation"]
    Browser --> Slack["Slack community join address"]
```

### Runtime Ownership

The component belongs to the `@flamingo-stack/openframe-frontend-core` library rather than defining application-specific navigation or community state. In this repository, the application consumes that library at the pinned package URL recorded in the repository ecosystem metadata.

The module does not call an API, persist state, subscribe to events, or manage loading state. Its only runtime side effect is navigation when the rendered button is activated.

## Public API

### `JoinCommunityButton`

`JoinCommunityButton` accepts the shared `Button` properties except for the properties that this module controls:

- `leftIcon` is controlled so the correct Slack icon is always shown.
- `children` is controlled by `label`.
- `variant` is narrowed to the module's two supported choices.

The remaining button properties are forwarded to `Button`. This allows a host to supply normal button behavior and presentation options, including an explicit `href`.

### `JoinCommunityButtonProps`

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `label` | `string` | Required | Visible button copy and the base of the accessible label. |
| `variant` | `'outline' \| 'accent'` | `'outline'` | Selects the button appearance and Slack icon treatment. |
| `href` | Inherited from `ButtonProps` | Community URL | Overrides the default Slack community destination when supplied. |
| Other `ButtonProps` | Inherited | Depends on `Button` | Forwarded unchanged to the shared button implementation. |

The component always sets `aria-label` to `${label} on Slack`. Consequently, the accessible name explicitly identifies Slack even when the visible label is customized by the host.

## Rendering Behavior

The component renders a shared `Button` with four controlled values:

1. `variant` is passed through, defaulting to `outline`.
2. `href` uses the host-provided value when present; otherwise it calls `getSlackCommunityJoinUrl()`.
3. `leftIcon` is selected from the visual variant.
4. `aria-label` is derived from `label`.

The visible content is exactly `label`. The component does not change the copy between loading and loaded states because it has no internal loading state and uses static content.

```mermaid
flowchart LR
    Props["Component props"] --> VariantCheck{{"Variant supplied?"}}
    VariantCheck -->|"No"| Outline["Use outline"]
    VariantCheck -->|"Yes"| Variant["Use supplied variant"]
    Outline --> IconCheck{{"Accent variant?"}}
    Variant --> IconCheck
    IconCheck -->|"No"| BrandIcon["Use SlackLogoIcon"]
    IconCheck -->|"Yes"| MonoIcon["Use SlackMonoIcon"]
    Props --> HrefCheck{{"Custom href supplied?"}}
    HrefCheck -->|"Yes"| CustomHref["Use custom href"]
    HrefCheck -->|"No"| DefaultHref["Resolve community join URL"]
    BrandIcon --> Render["Render shared Button"]
    MonoIcon --> Render
    CustomHref --> Render
    DefaultHref --> Render
```

## Visual Variants

### Outline

`outline` is the default. It uses `SlackLogoIcon` and is intended for use on a page's existing surface. The icon uses the shared icon size class `h-5 w-5 md:h-6 md:w-6`.

### Accent

`accent` is intended for a primary page action. It uses `SlackMonoIcon` and applies `text-ods-text-on-accent` so the mark remains legible against the accent button surface. It uses the same responsive icon dimensions as the outline variant.

The variant also controls the icon choice, not only the button styling. Consumers should use the variant that matches the surrounding surface rather than supplying a separate icon, because `leftIcon` is deliberately excluded from the public props.

## Destination Resolution

When `href` is omitted, the component calls `getSlackCommunityJoinUrl`. That utility reads the `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL` environment variable.

The resolution order is:

1. Use the explicit `href` passed to `JoinCommunityButton`.
2. Otherwise read `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL`.
3. If the environment variable is absent, log a warning and use the built-in OpenMSP Slack invite address.

```mermaid
flowchart TD
    Start["Button activation"] --> ExplicitHref{{"Explicit href supplied?"}}
    ExplicitHref -->|"Yes"| NavigateCustom["Navigate to explicit href"]
    ExplicitHref -->|"No"| ReadEnv["Read NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL"]
    ReadEnv --> EnvPresent{{"Environment value present?"}}
    EnvPresent -->|"Yes"| NavigateConfigured["Navigate to configured community URL"]
    EnvPresent -->|"No"| Warn["Log configuration warning"]
    Warn --> Fallback["Use built-in OpenMSP Slack invite URL"]
    Fallback --> NavigateFallback["Navigate to fallback URL"]
```

The fallback is `https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA`. Deployments that need a different community destination should configure `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL` or pass a deliberate `href` at the call site.

## Interaction Flow

Join Community Button Ui does not perform an asynchronous join operation. It presents a link-capable button and delegates navigation to the shared `Button` implementation and the browser.

```mermaid
sequenceDiagram
    participant Visitor
    participant JoinButton as JoinCommunityButton
    participant Resolver as URL resolver
    participant Button as Shared Button
    participant Slack as Slack
    Visitor->>JoinButton: Activate button
    JoinButton->>Resolver: Resolve destination when href is absent
    Resolver-->>JoinButton: Configured or fallback URL
    JoinButton->>Button: Render link-capable button
    Button-->>Visitor: Begin browser navigation
    Visitor->>Slack: Open community join address
```

The URL is resolved during rendering when no explicit `href` is provided. Activation itself is handled by the shared button and browser navigation behavior. No join confirmation, authentication exchange, or success callback is implemented by this module.

## Accessibility and Content Contract

- The accessible name is always `${label} on Slack`, making the destination recognizable to assistive technology.
- The visible label is supplied by the host, so applications can use context-appropriate wording such as `Join Community` without changing the component implementation.
- The Slack icon is decorative support for the action and is selected internally to preserve consistent branding.
- Consumers should provide a meaningful, non-empty `label` because it becomes both visible content and part of the accessible name.

## Styling Contract

The module owns only the responsive size of its Slack icon:

- Small and default viewport sizes: `h-5 w-5`.
- Medium and larger viewport sizes: `md:h-6 md:w-6`.
- Accent variant: adds `text-ods-text-on-accent` to the monochrome icon.

All other button surface, spacing, focus, disabled, and interaction styling comes from the shared `Button` component and the forwarded `ButtonProps`. This separation keeps the community action visually consistent with other buttons in the host application.

## Configuration and Integration Guidance

### Environment Configuration

Set `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL` when the deployment needs a community URL other than the built-in OpenMSP invite address. Because the variable is public by convention, it is appropriate for a browser-visible destination and must not contain credentials or private tokens.

```bash
NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL=https://join.slack.com/t/example/shared_invite/example
```

The example value above is illustrative configuration syntax; deployments should provide their verified community address.

### Explicit Link Override

Pass `href` when a particular placement needs a destination different from the configured global community URL. The explicit link takes precedence over environment configuration.

```tsx
<JoinCommunityButton label="Join Community" href="https://join.slack.com/t/openmsp/shared_invite/example" />
```

Use a verified destination in application code. The component does not validate, rewrite, or sanitize the supplied `href` beyond delegating it to `Button`.

### Placement

The component is suitable for a community widget footer, an About page, or a primary page action. The host controls placement and the remaining shared button properties; the module should not be duplicated merely to change copy or visual context.

## Failure Modes and Operational Considerations

| Condition | Result |
| --- | --- |
| `label` is omitted at the type-checking boundary | TypeScript callers fail the props contract; untyped callers may produce unusable visible and accessible text. |
| `variant` is omitted | The component uses `outline` and `SlackLogoIcon`. |
| `href` is omitted and the environment variable exists | The configured URL is used. |
| `href` and the environment variable are both absent | A warning is logged and the built-in OpenMSP invite URL is used. |
| A custom `href` is invalid or unavailable | Navigation behavior is determined by the browser and the shared `Button`; this module does not provide error UI. |
| Slack is unavailable | The button still renders and attempts navigation; availability feedback is outside this module. |

## Testing Considerations

Tests for this module should focus on observable contracts rather than implementation details:

- Verify the default `outline` variant renders the Slack logo icon path.
- Verify the `accent` variant renders the monochrome icon path and accent text class.
- Verify the visible `label` is rendered.
- Verify `aria-label` is `${label} on Slack`.
- Verify an explicit `href` takes precedence over the configured default.
- Verify the configured environment URL is used when no explicit `href` is provided.
- Verify the fallback URL and warning behavior when the environment variable is absent.
- Verify ordinary `ButtonProps` are forwarded to the shared button.

## Summary

Join Community Button Ui is a reusable, stateless Slack community call-to-action. `JoinCommunityButton` centralizes branding and accessibility, supports outline and accent contexts, and resolves its destination through an explicit `href`, a public environment setting, or a safe built-in OpenMSP fallback. Navigation, button interaction behavior, and broader layout remain responsibilities of the shared button and the host application.
