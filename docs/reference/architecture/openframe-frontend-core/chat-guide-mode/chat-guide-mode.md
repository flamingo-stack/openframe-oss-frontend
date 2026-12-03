# Chat Guide Mode

The Chat Guide Mode module provides a compact, read-only mode indicator for the OpenFrame chat experience. Its primary component, `GuideModeBanner`, renders an accent banner beneath the chat header and communicates two things to the user:

- The current conversation is a temporary guide session.
- Mingo can answer how-to questions and explain configuration, but does not operate devices, run scripts, or perform actions.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

## Purpose and Scope

Chat Guide Mode is a presentation-layer component rather than a chat transport or permission system. It does not create conversations, send messages, inspect device state, execute tools, or enforce authorization. Instead, it makes the current chat mode visible and gives users an immediate explanation through an optional tooltip.

The component is intentionally small and self-contained:

1. It renders a full-width, fixed-height banner.
2. It displays a compass icon and an uppercase mode label.
3. It optionally displays a question-circle help control.
4. It reveals explanatory copy through a tooltip when the help control is activated or hovered according to the shared tooltip implementation.

## Architecture Overview

`GuideModeBanner` is a reusable React client component. It composes shared design-system utilities and controls from the OpenFrame frontend core library.

```mermaid
flowchart LR
    App["Web Application"] --> Banner["GuideModeBanner"]
    Banner --> Classes["cn class utility"]
    Banner --> Compass["CompassIcon"]
    Banner --> Help["QuestionCircleIcon"]
    Banner --> Button["Button"]
    Banner --> Tooltip["Tooltip primitives"]
    Banner --> Tokens["ODS design tokens"]
```

The component is defined in the upstream library source file [`guide-mode-banner.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/guide-mode-banner.tsx). The source file is part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by this repository.

## Component Inventory

| Component or type | Responsibility |
| --- | --- |
| `GuideModeBanner` | Renders the guide-mode strip, label, iconography, and optional help tooltip. |
| `GuideModeBannerProps` | Defines the customization surface for the label, tooltip, and additional classes. |
| `CompassIcon` | Communicates orientation, exploration, and guidance at the leading edge of the banner. |
| `QuestionCircleIcon` | Identifies the control that explains the mode. |
| `Button` | Provides the accessible, inline help trigger using the shared button styles. |
| `TooltipProvider` | Configures tooltip behavior for the help control. |
| `Tooltip`, `TooltipTrigger`, and `TooltipContent` | Connect the help button to its explanatory content. |
| `cn` | Merges the component's default classes with an optional caller-supplied class name. |

## Public API

### `GuideModeBannerProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `ReactNode` | `Guide Mode Chat` | Text or renderable content shown in the banner. The `text-h5` style uppercases the visible label. |
| `tooltip` | `ReactNode \| null` | A read-only-mode explanation | Content shown in the help tooltip. Passing `null` removes the help icon and its trigger. |
| `className` | `string` | None | Additional classes merged with the banner's default classes. |

Both `label` and `tooltip` accept `ReactNode`, so callers can provide plain text or composed content. The component does not transform the label value itself; visual uppercasing is provided by the applied typography class.

## Rendered Structure

The banner is rendered as a horizontal strip with the following logical order:

1. A compass icon.
2. A flexible, truncated label.
3. An optional help button containing a question-circle icon.

```mermaid
flowchart TD
    Root["Full-width accent banner"] --> CompassNode["Compass icon"]
    Root --> LabelNode["Flexible truncated label"]
    Root --> TooltipDecision{{"Tooltip provided?"}}
    TooltipDecision -->|"No"| NoHelp["No help control"]
    TooltipDecision -->|"Yes"| HelpButton["Inline help button"]
    HelpButton --> Question["Question-circle icon"]
    HelpButton --> HelpContent["Explanatory tooltip"]
```

The root element uses `flex`, `items-center`, and `gap` classes to align its contents. `w-full`, `h-8`, and `shrink-0` make it a stable strip that occupies the available width without collapsing vertically. The label uses `flex-1 truncate` so long custom labels do not displace the help control.

## Default User Experience

When rendered without props, the component presents a yellow ODS accent strip with:

- A 16-pixel compass icon.
- The label `Guide Mode Chat` rendered using the shared `text-h5` typography style.
- A 16-pixel question-circle icon.
- A tooltip explaining that the session is for exploring OpenFrame and configuration guidance only.

The default tooltip explicitly states that Mingo answers how-to questions and guides configuration, while avoiding device changes, script execution, and other actions. This establishes the expected interaction boundary for the session without claiming that the banner itself enforces that boundary.

## Interaction Flow

The help control is only rendered when `tooltip` is not `null`. An empty string or another renderable value still creates the control; only `null` suppresses it.

```mermaid
sequenceDiagram
    participant User as User
    participant Banner as GuideModeBanner
    participant Trigger as Help button
    participant Tooltip as Tooltip content
    User->>Banner: Opens a guide-mode chat
    Banner->>Banner: Renders label and compass icon
    alt Tooltip is provided
        Banner->>Trigger: Renders accessible help control
        User->>Trigger: Hovers or focuses the control
        Trigger->>Tooltip: Opens explanatory content
        Tooltip-->>User: Shows guide-mode limitations
    else Tooltip is null
        Banner->>Banner: Omits help control
    end
```

`TooltipProvider` is instantiated with `delayDuration={0}`, so the component requests immediate tooltip behavior. The trigger is rendered through `Button` with `variant="bare"`, `size="icon-inline"`, and `type="button"`, preventing it from behaving as a form submission control.

## Accessibility Behavior

The component includes several accessibility-oriented details:

- The help trigger has the explicit accessible name `About Guide Mode` through `aria-label`.
- The trigger is a semantic button rather than a clickable generic element.
- The icon is decorative in the interaction model because the button supplies the accessible name.
- Tooltip content is associated with the trigger through the shared tooltip primitives.
- The label is allowed to truncate visually while remaining available as the rendered text content.

Consumers should preserve the help button when users need an explanation of guide-mode limitations. If a custom integration hides the tooltip by passing `null`, the banner still communicates the mode through its label and compass icon, but it no longer provides the explanatory affordance.

## Styling and Theming

The component uses ODS utility tokens rather than hard-coded color values:

| Token or class | Role |
| --- | --- |
| `bg-ods-accent` | Accent background for the full banner. |
| `text-ods-text-on-accent` | Foreground color for icons and text against the accent background. |
| `--spacing-system-xs` | Horizontal content gap. |
| `--spacing-system-m` | Horizontal padding. |
| `--spacing-system-xsf` | Vertical padding. |
| `text-h5` | Label typography, including uppercase presentation. |
| `text-h6` | Tooltip typography. |

The optional `className` is merged with the default root classes using `cn`. This allows a consumer to add layout or integration-specific styling while retaining the component's baseline structure. Because class precedence depends on the class-merging utility and the supplied class list, consumers should avoid overriding the semantic dimensions unless the surrounding chat layout requires it.

## Data and State Flow

Chat Guide Mode has no internal React state, network calls, or persistence. Its behavior is entirely determined by props supplied by the parent chat surface.

```mermaid
flowchart TD
    Parent["Parent chat surface"] --> Props["label, tooltip, className"]
    Props --> Render["GuideModeBanner render"]
    Render --> Visual["Accent banner and label"]
    Render --> Optional{{"tooltip is not null?"}}
    Optional -->|"Yes"| Trigger["Help trigger and tooltip"]
    Optional -->|"No"| Hidden["Help affordance omitted"]
    Render --> NoNetwork["No network or chat-state update"]
```

The module therefore does not determine whether a conversation is actually read-only. The application or chat orchestration layer must select this component in the appropriate guide-mode context and separately configure the session's capabilities.

## Integration Responsibilities

A consuming chat surface is responsible for:

- Rendering `GuideModeBanner` in the intended position, described by the component as below the chat header.
- Choosing when a conversation is a guide-mode session.
- Supplying a custom label or tooltip when product copy differs from the defaults.
- Enforcing read-only capabilities outside this visual component.
- Ensuring the surrounding layout permits the banner to remain visible and full width.

The banner itself does not expose callbacks, commands, navigation handlers, or capability controls. There is no verified route or endpoint associated with this module.

## Process and Failure Considerations

### Tooltip Disabled

Passing `tooltip={null}` is the supported way to remove the help affordance. The banner continues to render its mode label and compass icon.

### Long Labels

The label container uses truncation. Long labels remain within the banner's available width and do not push the help control outside the row.

### Custom Content

Because `label` and `tooltip` are renderable nodes, callers can provide richer content. Custom content should remain concise and accessible, especially inside the tooltip's constrained maximum width of 280 pixels.

### Action Enforcement

The banner is not a security boundary. A caller must not treat its presence as proof that device, script, or tool actions are blocked. Capability restrictions belong to the chat runtime and backend policy layers.

## Testing Guidance

Tests for consumers or the upstream component should verify the observable contract:

1. The default label is rendered.
2. The compass icon is present.
3. The default help trigger exposes the name `About Guide Mode`.
4. The default explanatory tooltip is available through the help trigger.
5. A custom `label` replaces the default label.
6. A custom `tooltip` replaces the default tooltip.
7. `tooltip={null}` removes the help trigger.
8. A custom `className` is applied to the root banner.
9. Long labels remain visually constrained by truncation.
10. The help control is a button with `type="button"`.

These checks should focus on rendered behavior and accessibility rather than implementation-specific class ordering.

## Maintenance Notes

When changing this module, preserve the following invariants unless the product contract is intentionally revised:

- Keep the guide-mode label understandable without opening the tooltip.
- Keep the tooltip explicit about the read-only nature of the experience.
- Preserve an accessible name for the help control.
- Keep tooltip content optional through `null`.
- Avoid adding action handlers to the banner unless the module's scope is expanded deliberately.
- Use the shared ODS tokens and UI primitives so the banner remains consistent with the rest of the chat interface.

The implementation is maintained in the upstream OpenFrame frontend core library, while this repository consumes the published artifact in its web application. Changes to the component's API or visual contract should therefore be coordinated with the library version used by the application.
