# Info Hint Ui

The Info Hint Ui module provides a consistent, accessible information affordance for explaining configuration vocabulary in OpenFrame interfaces. It renders a compact information icon, displays a shared floating tooltip on hover, and exposes the same explanation to assistive technologies through a visually hidden description.

The module is implemented by the `InfoHint` component in the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Info Hint Ui addresses short, contextual explanations for terms that may be familiar to feature authors but unclear to operators. Typical terms include configuration vocabulary such as `judged`, `deterministic`, `observe`, or `error`.

The component deliberately remains a thin wrapper around the shared `FloatingTooltip` and `Button` components. It owns the information-icon presentation, accessible naming, event isolation, and description wiring, while shared tooltip behavior remains centralized in `FloatingTooltip`.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Feature or configuration row"] --> InfoHint["InfoHint component"]
    InfoHint --> Button["Shared Button"]
    InfoHint --> FloatingTooltip["Shared FloatingTooltip"]
    FloatingTooltip --> TooltipContent["Definition content"]
    InfoHint --> SrOnly["Visually hidden description"]
    SrOnly --> AssistiveTech["Assistive technology"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `InfoHint` | Coordinates the icon trigger, tooltip content, accessibility metadata, and event isolation. |
| `Button` | Supplies the interactive trigger with the transparent, inline-icon presentation. |
| `FloatingTooltip` | Provides shared hover, portal, placement, and tooltip behavior. |
| `Info` | Supplies the Lucide information glyph. |
| Visually hidden description | Makes the definition available through `aria-describedby` without relying on hover. |

## Public API

The module exports the `InfoHintProps` interface and the `InfoHint` component.

### `InfoHintProps`

| Property | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `children` | `ReactNode` | Yes | — | The definition or explanatory content displayed by the tooltip and exposed to assistive technology. |
| `label` | `string` | No | — | The term the hint describes. When provided, it produces the accessible name `About {label}`. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | No | `'top'` | The preferred side for the floating tooltip. |
| `className` | `string` | No | — | Additional classes applied to the outer inline-flex wrapper. |

`children` accepts `ReactNode`, so callers can provide plain text or richer React content. The content should remain concise enough to work as both tooltip content and an accessible description.

### Accessible Naming

The icon trigger is a button with one of two accessible names:

- `About {label}` when `label` is supplied.
- `More information` when no `label` is supplied.

This distinction prevents repeated generic controls from becoming ambiguous in a screen reader's control list. For example, a hint beside a setting named `Execution mode` should pass `label="Execution mode"` rather than relying on the generic fallback.

## Rendering and Interaction Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Hint as InfoHint
    participant Trigger as Button trigger
    participant Tooltip as FloatingTooltip
    participant AT as Assistive technology

    Consumer->>Hint: Provide children, label, side, and className
    Hint->>Hint: Generate a unique description id
    Hint->>Trigger: Set aria-label and aria-describedby
    Hint->>Tooltip: Provide content and preferred side
    Consumer->>Trigger: Hover over information icon
    Trigger->>Tooltip: Activate shared hover behavior
    Tooltip-->>Consumer: Render definition in floating tooltip
    AT->>Trigger: Inspect accessible name and description
    Trigger-->>AT: Return label plus visually hidden definition
```

### Tooltip Behavior

`InfoHint` passes the definition to `FloatingTooltip` as `content`, sets `as="span"`, and uses an inline-flex trigger class so the hint can sit inside compact rows and badge groups. The preferred side defaults to `top` but can be changed with `side`.

The component does not implement an independent tooltip system. Hover, portal, placement, and dismissal behavior are delegated to `FloatingTooltip`, keeping hint behavior aligned with the rest of the interface.

The tooltip is configured with the shared `text-h6` class and relies on `FloatingTooltip`'s shared `max-w-xs` sizing behavior. There is no per-instance width override in `InfoHint`.

## Event Isolation

The trigger calls `stopPropagation()` on click. This is important when a hint is placed inside another interactive surface, such as a row with checkbox-like behavior. Clicking the information icon should request more information without activating or toggling the containing row.

```mermaid
flowchart TD
    Click["User clicks information icon"] --> Stop["Stop click propagation"]
    Stop --> HintAction["Keep parent-row action unchanged"]
    Click --> Hover["User hovers information icon"]
    Hover --> TooltipOpen["Shared tooltip reveals definition"]
```

The component does not define a click action of its own. The click handler exists to prevent the event from being interpreted by an ancestor.

## Accessibility Model

Info Hint Ui uses two complementary channels:

1. **Visual interaction:** The information icon is rendered as a button and reveals the definition through the shared floating tooltip on hover.
2. **Assistive-technology description:** A unique id from React's `useId` is assigned to a visually hidden `span`. The button references it through `aria-describedby`, allowing assistive technology to read the definition without depending on the hover presentation.

```mermaid
flowchart LR
    Definition["children content"] --> TooltipContent["Floating tooltip content"]
    Definition --> HiddenCopy["Visually hidden copy"]
    HiddenCopy --> DescriptionId["Generated id"]
    DescriptionId --> Trigger["aria-describedby on button"]
    Trigger --> ScreenReader["Accessible description"]
```

The implementation comments note that `FloatingTooltip` composes hover, dismiss, and role behavior without a focus interaction. The hidden description therefore provides an important non-hover path for users who navigate with assistive technology.

### Accessibility Recommendations

- Provide `label` whenever the surrounding context does not make the subject obvious.
- Keep `children` meaningful when read without nearby visual context.
- Do not use the hint as the only place for critical actions or required status information; it is explanatory content, not an action control.
- Preserve the default button semantics and do not replace the trigger with a non-interactive element.

## Styling and Layout

The outer wrapper uses `inline-flex`, `shrink-0`, and `items-center` so the icon remains aligned with adjacent text, badges, or controls and does not compress unexpectedly.

The trigger uses the shared `Button` configuration:

- `variant="transparent"` keeps the hint visually lightweight.
- `size="icon-inline"` provides a compact target suitable for inline content.
- `text-ods-text-secondary` establishes the quiet default tone.
- `hover:text-ods-text-primary` increases emphasis on hover.
- The icon uses `h-3.5 w-3.5 shrink-0` sizing.

The implementation intentionally uses the button's `icon-inline` variant rather than composing a smaller local class stack. This keeps sizing governed by the shared button system and avoids per-call-site overrides.

## Usage Pattern

A typical usage places a hint beside a configuration label and supplies a subject-specific accessible label.

```tsx
<InfoHint label="Execution mode">
  Explains how the selected execution mode determines when this rule runs.
</InfoHint>
```

A different tooltip placement can be selected when the surrounding layout has limited space above the control.

```tsx
<InfoHint label="Retention policy" side="right">
  Defines how long completed records remain available.
</InfoHint>
```

The examples show the public component contract only. The implementation is provided by the OpenFrame OSS Library rather than a local component in this repository.

## Data and State Flow

Info Hint Ui is presentational and does not fetch data, maintain application state, or communicate with NATS or backend services. Its runtime inputs are the props supplied by the parent component and the shared interaction state managed by `FloatingTooltip`.

```mermaid
flowchart TD
    ParentState["Parent component state"] --> Props["InfoHint props"]
    Props --> Render["Icon trigger and hidden description"]
    Props --> Tooltip["FloatingTooltip content and side"]
    Tooltip --> HoverState["Shared hover state"]
    HoverState --> Presentation["Tooltip presentation"]
```

The definition itself is supplied by the caller. Any localization, conditional wording, or domain-specific formatting should be resolved before passing the content to `InfoHint`.

## Integration Context

The component belongs to the UI component layer of `@flamingo-stack/openframe-frontend-core`. In this repository's dependency graph, that package is consumed from the OpenFrame OSS Library at the pinned prerelease reference recorded for the frontend application.

The source implementation can be reviewed in the upstream library:

- [Info Hint implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/info-hint.tsx)

The implementation directly imports the shared `Button`, `FloatingTooltip`, class-merging utility, Lucide `Info` icon, and React's `useId`. Details of those shared modules should be maintained in their own component documentation rather than duplicated here.

## Extension and Maintenance Guidance

When changing Info Hint Ui:

1. Keep tooltip behavior delegated to `FloatingTooltip` instead of adding a second tooltip implementation.
2. Preserve the generated id and `aria-describedby` relationship.
3. Keep the accessible name specific when a subject label is available.
4. Retain click propagation isolation so nested interactive rows remain safe.
5. Preserve the compact `icon-inline` button variant unless the shared button API changes.
6. Keep tooltip sizing aligned with the shared default rather than adding one-off width caps.
7. If focus behavior is added to `FloatingTooltip`, reassess the hidden description and keyboard interaction together so the two access paths remain consistent.

## Limitations

- The component's visible reveal behavior is hover-oriented and is intentionally delegated to `FloatingTooltip`.
- It does not manage localization, asynchronous content, persistence, or analytics.
- It does not decide whether a term needs an explanation; the consuming feature supplies the hint and its content.
- It does not stop propagation for events other than the trigger's click event.

## Summary

Info Hint Ui standardizes contextual explanations across compact OpenFrame interfaces. Its small public API controls the explanation, accessible subject label, tooltip placement, and wrapper styling, while shared UI primitives provide the button and floating-tooltip infrastructure. The combination of a consistent inline icon, event isolation, and an `aria-describedby` description makes the component suitable for dense configuration screens without coupling it to feature-specific state or services.
