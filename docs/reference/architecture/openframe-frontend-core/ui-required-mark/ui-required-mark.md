# Ui Required Mark

The Ui Required Mark module provides the design-system visual indicator for required form fields. It exposes one presentational React component, `RequiredMark`, which renders an accent-colored asterisk after a field label while leaving required-state semantics to the associated form control.

The component is supplied by the OpenFrame Frontend Core library and consumed at runtime by applications in this repository.

## Module Purpose

Ui Required Mark separates visual presentation from accessibility semantics:

- The asterisk communicates required status visually.
- The `RequiredMark` component is hidden from assistive technologies with `aria-hidden`.
- The associated control remains responsible for `required` or `aria-required` semantics.
- The component centralizes the design-system accent class used for required-field marks.

This prevents the visual symbol from becoming a duplicated or misleading accessibility announcement.

## Architecture Overview

Ui Required Mark is intentionally small and has no local state, event handling, data fetching, or application-specific dependencies. It is a leaf UI component assembled from a semantic span and a design-system utility class.

```mermaid
flowchart LR
    FormLabel["Form label"] --> RequiredMark["RequiredMark component"]
    RequiredMark --> VisualSpan["Decorative accent asterisk"]
    FormControl["Form control"] --> RequiredSemantics["required or aria-required semantics"]
    AssistiveTech["Assistive technology"] --> RequiredSemantics
    AssistiveTech -.->|"aria-hidden excludes the mark"| VisualSpan
```

### Component Boundary

The component owns only the visual mark. A field wrapper, label, or form owns the label text and determines when the mark should be rendered. The form control owns validation semantics and must not rely on the asterisk alone.

```mermaid
flowchart TD
    Consumer["Field or form consumer"] --> Label["Label composition"]
    Consumer --> Control["Required form control"]
    Label --> RequiredMark["RequiredMark"]
    RequiredMark --> Accent["text-ods-accent styling"]
    Control --> Browser["Browser and accessibility semantics"]
```

## Core Component

### RequiredMark

`RequiredMark` is a zero-argument function component that returns a single decorative span containing an asterisk.

| Aspect | Behavior |
| --- | --- |
| Component kind | Stateless React function component |
| Input | No props |
| Output | One span containing `*` |
| Accessibility | The span has `aria-hidden` |
| Styling | The span uses `text-ods-accent` |
| Side effects | None |
| State | None |

The implementation is defined in the OpenFrame Frontend Core library source:

[RequiredMark source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/required-mark.tsx)

## Rendering Flow

The rendering path is synchronous and deterministic. A consumer places `RequiredMark` beside label content, React creates the span, and the design-system class supplies the accent color.

```mermaid
sequenceDiagram
    participant Consumer as Form consumer
    participant React as React renderer
    participant Mark as RequiredMark
    participant Browser as Browser
    Consumer->>React: Render label with RequiredMark
    React->>Mark: Invoke component
    Mark-->>React: Return decorative span with asterisk
    React->>Browser: Commit span and className
    Browser-->>Consumer: Display accent-colored mark
```

## Accessibility Model

The component follows a one-owner model for required-field semantics. The mark is visual decoration, so `aria-hidden` prevents assistive technology from treating the asterisk as an independently meaningful label fragment.

The control associated with the label should carry the semantic required state. Depending on the form implementation, that is normally expressed with the native `required` attribute or the equivalent `aria-required` state. The mark does not set either attribute and does not perform validation.

```mermaid
flowchart TD
    LabelText["Field label text"] --> AccessibleName["Accessible name"]
    RequiredMark["Decorative asterisk"] --> Hidden["aria-hidden"]
    Hidden --> NotAnnounced["Not announced independently"]
    Control["Associated control"] --> RequiredState["required or aria-required"]
    RequiredState --> RequiredAnnouncement["Required state announced by assistive technology"]
```

### Accessibility Invariants

Consumers should preserve these invariants:

1. Keep the required state on the form control rather than on `RequiredMark`.
2. Keep the mark visually adjacent to the label text.
3. Do not use the asterisk as the only indication of required status when the form provides other user-facing guidance.
4. Do not remove `aria-hidden` from the mark unless the accessibility contract is deliberately redesigned.

## Styling Contract

`RequiredMark` uses the `text-ods-accent` class, which delegates color selection to the OpenFrame design system. The component does not define inline styles, color values, spacing, typography, or theme-specific logic.

This keeps visual consistency centralized. Theme changes should be made through the design-system token or class implementation rather than by changing each form consumer.

```mermaid
flowchart LR
    RequiredMark["RequiredMark"] --> ClassName["text-ods-accent"]
    ClassName --> DesignTokens["OpenFrame design-system tokens"]
    DesignTokens --> Theme["Active application theme"]
    Theme --> Asterisk["Rendered accent color"]
```

## Integration Guidance

Use `RequiredMark` when a label needs the standard visual required indicator. The surrounding consumer should render it conditionally based on the same required configuration used to mark the control.

Conceptually, label composition follows this structure:

```tsx
<label>
  <span>Display name</span>
  <RequiredMark />
</label>
```

The example shows placement only. The actual control should separately carry its required semantics, and the application should follow its existing label and form-control composition conventions.

### Consumer Responsibilities

A consumer integrating Ui Required Mark is responsible for:

- Deciding whether the field is required.
- Rendering the component only when required status should be shown.
- Associating the label with its control.
- Applying `required` or `aria-required` to the control as appropriate.
- Providing any additional required-field explanation needed by the form.

### Component Responsibilities

Ui Required Mark is responsible for:

- Rendering the standard asterisk glyph.
- Applying the design-system accent styling.
- Preventing duplicate assistive-technology announcements.

It does not validate input, manage focus, announce errors, or communicate required state to the browser.

## Dependency And Runtime Context

The module has a single direct runtime dependency: the styling contract represented by the `text-ods-accent` class. It does not call hooks, APIs, stores, routers, or external services.

The component is part of the published `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Because it is a leaf component, its runtime behavior is independent of the broader application modules listed in the module tree.

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend application"] --> Core["@flamingo-stack/openframe-frontend-core"]
    Core --> RequiredMark["RequiredMark"]
    RequiredMark --> CSS["text-ods-accent design-system class"]
    RequiredMark -.->|"No network or application-state dependency"| Runtime["Local render only"]
```

## Failure Modes And Maintenance Notes

### Missing Required Semantics

If a consumer renders the asterisk without marking the control as required, users of assistive technology may not receive the required-state information. The fix belongs in the consumer and its control configuration, not in `RequiredMark`.

### Incorrect Accessibility Exposure

Removing `aria-hidden` can cause the decorative glyph to be announced or included in the accessible name unexpectedly. Preserve the current attribute unless the component is intentionally changed from a purely visual indicator.

### Styling Regression

If the asterisk loses its accent color, verify the design-system implementation of `text-ods-accent` and the active theme before adding local styles. Local overrides would weaken the shared styling contract.

### Label Placement Regression

The component should remain adjacent to the visible label content. Placing it far from the label or inside unrelated interactive content can make the visual relationship ambiguous.

## Testing Considerations

The module has no supplied test component and no internal stateful behavior. Focused verification should cover the public rendering contract:

- The component renders one visible asterisk glyph.
- The rendered element includes `aria-hidden`.
- The rendered element includes `text-ods-accent`.
- The component accepts no required inputs.
- Required semantics remain on the associated control in an integration test.

Integration tests are more valuable than isolated visual assertions for confirming that a required label and its control remain correctly associated.

## Summary

Ui Required Mark is a small, reusable design-system primitive for displaying required-field status. `RequiredMark` renders an accent-colored asterisk as decorative content and deliberately delegates accessibility semantics to the associated form control. Its narrow contract makes it safe to reuse across fields, wrappers, and forms while keeping styling and required-state behavior consistent.
