# Policy Link Ui

The Policy Link Ui module provides a focused, reusable link for policy references embedded in consent copy. It is implemented by the `PolicyLink` component in the OpenFrame Frontend Core library and is consumed by applications built from this frontend repository.

The component standardizes three behaviors that are important in consent interfaces:

- Policy destinations open in a separate browser tab.
- The new tab is protected with `noopener noreferrer`.
- Clicking the policy link does not bubble to a surrounding checkbox or label.

## Module Ownership And Source

Policy Link Ui is supplied by the `@flamingo-stack/openframe-frontend-core` artifact rather than being implemented directly in this application repository. The pinned artifact is consumed from the OpenFrame OSS Library preview package at version `0.0.1124`.

The verified implementation is available in the [Policy Link Ui source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/policy-link.tsx).

## Purpose And Scope

Policy Link Ui is intentionally small and presentation-oriented. It does not fetch policy content, resolve routes, manage consent state, or decide which policy URL should be used. The caller supplies the destination and visible link content through component properties.

Its primary integration context is consent copy, such as Terms of Service and Privacy Policy references placed near a form control. The component keeps navigation behavior separate from the state behavior of the surrounding form control.

## Architecture Overview

The module consists of one client-side React component and two library-level dependencies:

- `PolicyLink` owns the public properties, tone selection, link attributes, and click-event handling.
- The `next-link` embed shim supplies the application-compatible link implementation.
- `cn` combines the selected tone class with any class composition behavior provided by the shared utility.

```mermaid
flowchart LR
    Consumer["Consent Form Consumer"] --> PolicyLink["PolicyLink Component"]
    PolicyLink --> LinkShim["Next Link Embed Shim"]
    PolicyLink --> ClassUtil["cn Class Utility"]
    PolicyLink --> Browser["Browser Navigation"]
    LinkShim --> Browser
```

The component is marked as a client component, so its click handler is available at runtime in the browser. The policy page itself remains outside the component's responsibility.

## Public API

`PolicyLink` accepts the following properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `href` | `string` | None | Destination of the policy page. This value is passed to the shared link implementation. |
| `tone` | `'accent' \| 'secondary'` | `'accent'` | Selects the visual treatment for the link. |
| `children` | `ReactNode` | None | Visible link content, including text or other React content. |

The component does not expose a checkbox value, checked state, form callback, routing callback, or custom click callback. Those concerns remain with the consuming form.

## Tone Variants

The `tone` property maps to a fixed set of utility classes:

| Tone | Visual intent | Applied classes |
| --- | --- | --- |
| `accent` | Consent rows where the policy link should use the accent color. | `text-ods-accent underline underline-offset-2 hover:text-ods-accent/80` |
| `secondary` | Quiet agreement copy where the link should use secondary text. | `text-ods-text-secondary underline` |

The class map is internal and immutable at the type level. Unsupported tone values are excluded by the TypeScript property type.

## Rendering And Interaction Flow

When rendered, `PolicyLink` selects the class string for the requested tone, passes the destination and children to the shared link shim, and adds safe external-tab behavior. On activation, the event is stopped before it can reach a parent control.

```mermaid
sequenceDiagram
    participant FormActor as Consent Form
    participant PolicyActor as PolicyLink
    participant ShimActor as Link Embed Shim
    participant BrowserActor as Browser
    FormActor->>PolicyActor: Render href, tone, and children
    PolicyActor->>PolicyActor: Select tone class
    PolicyActor->>ShimActor: Render link with target and rel
    FormActor->>PolicyActor: User clicks policy text
    PolicyActor->>PolicyActor: Stop event propagation
    PolicyActor->>BrowserActor: Open policy destination in a new tab
```

The event propagation rule is particularly important when the link is nested inside a label or another clickable consent row. The parent can continue to own checkbox state without treating policy navigation as consent selection.

## Navigation And Security Behavior

The rendered link applies the following attributes:

- `target="_blank"` requests a new browsing context for the policy page.
- `rel="noopener noreferrer"` prevents the opened page from receiving the opener reference and omits referrer information from the navigation request.
- `onClick={e => e.stopPropagation()}` prevents the click from reaching parent handlers.

The component does not validate or sanitize `href`. Consumers are responsible for passing an approved policy destination, whether it is an internal application route, an external legal page, or an embed-compatible URL.

## Data And State Flow

Policy Link Ui has no local state and no asynchronous data flow. Its data path is a direct pass-through from the consumer to the rendered link.

```mermaid
flowchart TD
    Input["Consumer Props"] --> Validate["TypeScript Shape Check"]
    Validate --> Tone["Choose Accent Or Secondary Class"]
    Validate --> Destination["Pass href To Link Shim"]
    Validate --> Content["Pass children To Link Shim"]
    Tone --> Render["Render Policy Link"]
    Destination --> Render
    Content --> Render
    Render --> Interaction["Handle Browser Click"]
    Interaction --> Stop["Stop Parent Propagation"]
    Stop --> NewTab["Navigate In New Tab"]
```

Because no state is stored, rerendering is driven entirely by the parent. A change to `href`, `tone`, or `children` produces the corresponding new rendered link without a synchronization step.

## Component Responsibilities

### Responsibilities Of Policy Link Ui

- Provide a consistent policy-link presentation.
- Select between the accent and secondary visual tones.
- Forward policy content and destination values to the shared link implementation.
- Open policy content in a separate tab.
- Prevent policy-link clicks from toggling an enclosing consent control.
- Apply the link security attributes required for a new-tab navigation.

### Responsibilities Of The Consumer

- Choose and validate the policy destination.
- Supply meaningful link text or content.
- Place the component in the appropriate consent or agreement copy.
- Own checkbox state, form validation, submission, and consent persistence.
- Decide whether the accent or secondary tone fits the surrounding interface.

### Responsibilities Outside The Module

- The linked policy page owns legal content and page-level navigation.
- The application routing layer owns route resolution through the link shim.
- Shared styling tokens own the meaning and appearance of `text-ods-accent` and `text-ods-text-secondary`.

## Usage Pattern

A consumer can place the component in consent text while keeping checkbox behavior in the surrounding form. The link content is supplied as the component's child content.

```tsx
import { PolicyLink } from '@flamingo-stack/openframe-frontend-core'

function ConsentCopy() {
  return (
    <label>
      <input type="checkbox" name="consent" />
      I agree to the <PolicyLink href="/terms">Terms of Service</PolicyLink> and{' '}
      <PolicyLink href="/privacy" tone="secondary">
        Privacy Policy
      </PolicyLink>
      .
    </label>
  )
}
```

The example demonstrates the intended interaction boundary: the label owns consent selection, while each policy link opens its destination without propagating the click back to the label.

## Process Flow

```mermaid
flowchart TD
    Start["Consent Copy Is Rendered"] --> Props["Consumer Supplies href, tone, and children"]
    Props --> Classes["PolicyLink Selects Tone Classes"]
    Classes --> Link["Shared Link Shim Receives Link Props"]
    Link --> Idle["Link Is Available To The User"]
    Idle --> Click{{"User Clicks Policy Link?"}}
    Click -->|"No"| Idle
    Click -->|"Yes"| Stop["Stop Event Propagation"]
    Stop --> Secure["Use New Tab And Safe rel Attributes"]
    Secure --> Policy["Browser Opens Policy Destination"]
    Policy --> Parent["Consent Control Remains Unchanged"]
```

## Integration Considerations

### Link Placement

Place Policy Link Ui around the policy name or phrase that users are expected to activate. Avoid using it as a replacement for the entire consent control because the component is designed to be a link inside agreement copy, not a form-control abstraction.

### Destination Selection

Pass a stable, approved URL in `href`. The component does not determine whether a destination is safe or whether it should be opened in the same tab. Its contract always uses a new tab, so destinations should be suitable for that browsing behavior.

### Tone Selection

Use `accent` when the policy reference should be visually prominent in a consent row. Use `secondary` when the surrounding agreement sentence is already visually emphasized and the policy reference should remain quieter.

### Nested Interaction

Keep the component's propagation behavior intact when placing it inside labels, clickable cards, or other consent containers. Replacing the component with a generic link can reintroduce accidental toggling of parent controls.

## Testing And Verification Guidance

Tests or manual verification for consumers should cover the following observable behavior:

1. The supplied children are visible as the link content.
2. The supplied `href` reaches the rendered link.
3. The default tone applies the accent classes.
4. The secondary tone applies the secondary text class.
5. The link requests a new tab.
6. The link includes `noopener noreferrer`.
7. Clicking the link does not invoke a parent click handler or toggle a surrounding checkbox.
8. Changing the consumer's `href`, `tone`, or children updates the rendered output.

The component itself has no data loading, state transitions, timers, subscriptions, or error states to verify.

## Failure Modes And Boundaries

| Situation | Result | Owner |
| --- | --- | --- |
| `href` is omitted | TypeScript reports an invalid component call. | Consumer code and type checker |
| Unsupported `tone` is supplied | TypeScript rejects the value; runtime behavior is not intended for unsupported tones. | Consumer code and type checker |
| Invalid or unapproved URL is supplied | The link can navigate to that value because URL validation is outside the component. | Consumer and application policy |
| Link is nested in a checkbox label | The link click is stopped and should not toggle the checkbox. | Policy Link Ui |
| Policy page fails to load | The destination page or network is responsible; Policy Link Ui does not provide fallback content. | Destination and platform |

## Maintenance Notes

Changes to Policy Link Ui should preserve the component's narrow contract unless the consuming form architecture is deliberately being changed. In particular:

- Preserve `target="_blank"` and `rel="noopener noreferrer"` together.
- Preserve click propagation prevention for links inside consent controls.
- Keep tone names aligned with the public TypeScript type and class map.
- Prefer shared link and class utilities over duplicating navigation or class-composition logic.
- Update consumers and verification coverage if a new tone or interaction mode is introduced.

## Summary

Policy Link Ui is a small boundary component with a specific responsibility: render policy references consistently and safely inside consent copy. It delegates route handling to the shared link shim, delegates class composition to the shared utility, and deliberately leaves consent state and policy content to its consumers and destinations.
