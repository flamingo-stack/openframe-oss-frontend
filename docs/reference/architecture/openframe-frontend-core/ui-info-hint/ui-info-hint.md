# Ui Info Hint

The Ui Info Hint module provides a consistent, accessible information affordance for configuration-heavy interfaces. It renders a compact information icon that opens a shared floating tooltip on hover while exposing the same definition to assistive technology through a visually hidden description.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame OSS Frontend application through the pinned preview package version documented in the repository ecosystem metadata.

## Purpose And Scope

Ui Info Hint answers the question “What does this term mean?” without requiring a user to leave the current workflow. It is intended for specialized vocabulary such as configuration states, evaluation modes, or policy terms that may be familiar to feature authors but unclear to technicians and administrators.

The module deliberately keeps presentation narrow and centralized:

- It fixes the trigger to the `Info` icon from `lucide-react`.
- It uses the shared `FloatingTooltip` component for hover, placement, dismissal, and portal behavior.
- It uses the shared `Button` component for the interactive trigger and its design-system sizing.
- It prevents clicks from bubbling into interactive parent rows.
- It gives the trigger an accessible name and connects it to a screen-reader-only description.
- It inherits the shared tooltip width rather than introducing a per-instance sizing override.

## Module Architecture

Ui Info Hint is a thin composition layer rather than an independent tooltip implementation. `InfoHint` owns the product-specific contract and trigger styling; shared UI primitives own interaction behavior and visual conventions.

```mermaid
flowchart LR
    Consumer["Configuration screen"] --> InfoHint["InfoHint"]
    InfoHint --> FloatingTooltip["FloatingTooltip"]
    InfoHint --> Button["Button"]
    InfoHint --> InfoIcon["Lucide Info icon"]
    InfoHint --> HiddenDescription["Screen-reader description"]
    FloatingTooltip --> TooltipContent["Definition content"]
```

### Component Responsibilities

| Component | Responsibility | Origin |
| --- | --- | --- |
| `InfoHint` | Coordinates the hint API, trigger, tooltip content, and accessible description | `@flamingo-stack/openframe-frontend-core` |
| `InfoHintProps` | Defines the content, label, placement, and class-name contract | `@flamingo-stack/openframe-frontend-core` |
| `FloatingTooltip` | Provides hover interaction, dismissal, semantic tooltip behavior, placement, and shared sizing | `@flamingo-stack/openframe-frontend-core` |
| `Button` | Supplies the design-system button primitive and the `icon-inline` size | `@flamingo-stack/openframe-frontend-core` |
| `Info` | Supplies the visual information glyph | `lucide-react` |
| `cn` | Merges the caller class name with the wrapper classes | `@flamingo-stack/openframe-frontend-core` |
| `useId` | Generates a stable identifier for the accessible description relationship | React |

The implementation source is available in [`info-hint.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/info-hint.tsx).

## Public API

### `InfoHintProps`

`InfoHintProps` contains the following fields:

| Property | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `children` | `ReactNode` | Yes | — | Definition rendered inside the floating tooltip and repeated in the accessible description. |
| `label` | `string` | No | — | Term the hint is about. When present, the trigger name becomes `About ${label}`. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | No | `'top'` | Preferred tooltip placement passed to `FloatingTooltip`. |
| `className` | `string` | No | — | Additional classes applied to the outer inline-flex wrapper. |

### `InfoHint`

`InfoHint` accepts `InfoHintProps` and returns an inline, non-growing hint control. Its visible trigger is a transparent, inline-sized button containing a 14-pixel information icon.

A representative usage pattern is:

```tsx
<InfoHint label="Execution mode" side="right">
  Explains how the selected execution mode evaluates this rule.
</InfoHint>
```

The example shows the component contract without prescribing the text or placement used by a particular screen.

## Rendering And Interaction Flow

The component renders a wrapper, a tooltip trigger, and a hidden description. The definition is supplied to two destinations: the tooltip for sighted pointer users and the hidden span for assistive technology.

```mermaid
sequenceDiagram
    participant User as User
    participant Hint as InfoHint
    participant Tooltip as FloatingTooltip
    participant Trigger as Button
    participant Assistive as Assistive technology
    User->>Hint: Render with definition
    Hint->>Tooltip: Pass definition and side
    Hint->>Trigger: Set aria-label and aria-describedby
    Hint->>Assistive: Expose hidden definition
    User->>Trigger: Hover icon
    Trigger->>Tooltip: Open shared tooltip
    Tooltip-->>User: Show definition
    User->>Trigger: Click icon
    Trigger-->>Hint: Stop propagation
    Hint-->>User: Preserve parent-row state
```

### Render Lifecycle

1. React calls `useId` to create `describedById` for the current render tree.
2. The outer `span` receives the fixed inline-flex layout and any caller-supplied classes through `cn`.
3. `children` is passed to `FloatingTooltip` as `content`.
4. `side` is passed through unchanged, with `top` selected when omitted.
5. `FloatingTooltip` renders the trigger as a `span` and applies the shared tooltip class, including the common maximum width.
6. The transparent `Button` renders the `Info` icon and receives the accessible attributes.
7. A second `span` with `sr-only` contains the same `children` and is referenced by `aria-describedby`.

### Hover Behavior

The visible tooltip is intentionally hover-driven because `FloatingTooltip` owns the shared hover, dismissal, role, portal, and placement behavior. Ui Info Hint does not implement a second tooltip state machine and does not add focus behavior locally.

Because hover alone is insufficient for keyboard and assistive-technology users, the trigger is paired with the hidden description. The accessible name remains useful even when no tooltip is visually open.

## Accessibility Model

Ui Info Hint combines an explicit trigger name with an explicit description relationship:

- With `label`, the button is announced as `About <label>`.
- Without `label`, the fallback name is `More information`.
- `aria-describedby` points to a unique, visually hidden span containing the definition.
- The definition is not dependent on pointer hover for assistive-technology users.
- The trigger is a real button, so it participates in normal keyboard navigation.
- The button's click handler stops propagation so the hint can be embedded inside clickable or selectable rows without activating the row.

```mermaid
flowchart TD
    Trigger["Info button"] --> Name["Accessible name"]
    Trigger --> Description["aria-describedby"]
    Description --> HiddenText["Visually hidden definition"]
    Trigger --> HoverSurface["Hover tooltip"]
    HoverSurface --> VisibleDefinition["Visible definition"]
```

### Naming Guidance

Use `label` whenever the surrounding interface contains more than one hint or when the term being defined is not obvious from the immediate context. This prevents multiple controls from being announced with the same generic name.

Keep `children` concise and explanatory. It should define the term or describe the configuration consequence, rather than repeat the field label.

## Event Containment

The trigger calls `stopPropagation()` on click. This is important for rows that use delegated interaction, including rows acting as checkboxes or other selectable controls. The hint remains independently usable without changing the row's selection state.

```mermaid
flowchart TD
    Click["Click information button"] --> Stop["Stop event propagation"]
    Stop --> HintAction["Do not toggle parent row"]
    ParentClick["Click elsewhere in row"] --> RowAction["Run row interaction"]
```

The handler does not cancel the button's default behavior; it only prevents the event from reaching ancestors. Parent components should therefore continue to provide their normal row semantics and keyboard handling.

## Layout And Styling Conventions

The component applies the following fixed conventions:

- The outer wrapper uses `inline-flex`, `shrink-0`, and `items-center` so the hint remains aligned with adjacent labels or badges.
- The tooltip trigger uses the same inline-flex and shrink behavior.
- The button uses `variant="transparent"` and `size="icon-inline"` rather than assembling equivalent classes at each call site.
- The icon uses `h-3.5 w-3.5 shrink-0`, keeping the affordance compact in dense rows.
- The button uses secondary text by default and primary text on hover.
- The tooltip uses the shared `text-h6` class and the shared `FloatingTooltip` maximum width.
- `className` customizes the outer wrapper only; it does not replace the trigger's house styling.

These choices make hints visually consistent across configuration screens and avoid a collection of slightly different tooltip buttons.

## Placement And Content

Use `side` to express the preferred placement relative to the icon:

- `top` is the default and works well for labels in ordinary horizontal layouts.
- `right` is useful in left-aligned forms when the tooltip should avoid covering the field.
- `bottom` can help when the hint is near the top edge of a panel.
- `left` can help when the hint is near the right edge of a panel.

The final placement may still be adjusted by `FloatingTooltip` to avoid viewport collisions. Consumers should provide readable content that remains useful regardless of minor placement changes.

## Dependency And Data Flow

Ui Info Hint has no network calls, persistent state, or domain data transformations. Its data flow is local and unidirectional: the caller supplies React content and optional presentation hints, and the component forwards or derives the values needed by shared primitives.

```mermaid
flowchart LR
    Props["InfoHintProps"] --> Content["children definition"]
    Props --> Placement["side"]
    Props --> Label["label"]
    Props --> Wrapper["className"]
    Content --> Tooltip["FloatingTooltip content"]
    Content --> A11y["Hidden accessible copy"]
    Placement --> Tooltip
    Label --> AriaName["aria-label"]
    Wrapper --> Outer["Outer wrapper"]
```

### Runtime Dependencies

The module assembles the following runtime pieces:

- React client rendering, `ReactNode`, and `useId`.
- `lucide-react` for the `Info` icon.
- The library's `cn` utility for class composition.
- The library's `Button` primitive for trigger semantics and sizing.
- The library's `FloatingTooltip` primitive for tooltip behavior.

There is no module-specific configuration, environment variable, API endpoint, store, or subscription.

## Integration Guidance

### Recommended Usage

Use Ui Info Hint beside a label, badge, or compact status where the user needs an inline explanation without leaving the page. Supply a specific `label` and a definition that explains the operational meaning of the term.

```tsx
<InfoHint label="Deterministic" side="top">
  Produces the same result for the same inputs, without relying on random selection.
</InfoHint>
```

### Avoid These Patterns

- Do not recreate the information icon with a custom button and tooltip.
- Do not pass a generic label when several hints appear in the same region.
- Do not make the definition depend on hover-only wording that is unavailable to assistive technology.
- Do not add a second click or hover state around `InfoHint`; the shared tooltip owns that behavior.
- Do not override the compact icon sizing at each call site.
- Do not use the hint as a substitute for a complete workflow explanation or help page when substantial instruction is required.

## Testing Considerations

Tests and reviews for consumers should verify behavior rather than implementation details:

1. The supplied definition is available to the tooltip content.
2. The default placement is `top`, and each supported `side` value is forwarded correctly.
3. A supplied label produces the `About <label>` accessible name.
4. An omitted label produces `More information`.
5. The `aria-describedby` target exists and contains the definition.
6. Clicking the trigger does not activate an interactive ancestor.
7. Additional wrapper classes are preserved.
8. The compact trigger remains usable inside dense rows and badges.

Since hover and placement are implemented by `FloatingTooltip`, interaction tests should avoid duplicating the shared primitive's internal positioning assumptions. Focus consumer tests on the Ui Info Hint contract and on integration with the parent row.

## Operational Characteristics

| Concern | Behavior |
| --- | --- |
| State | No module-owned persistent or asynchronous state |
| Network activity | None |
| Storage | None |
| Accessibility | Explicit name plus hidden definition via `aria-describedby` |
| Interaction | Hover tooltip, button semantics, click propagation containment |
| Layout | Inline, shrink-to-content, compact icon trigger |
| Content sizing | Shared tooltip maximum width from `FloatingTooltip` |
| Error handling | Delegated to React rendering and shared UI primitives |

## Summary

Ui Info Hint standardizes the smallest useful explanation affordance in OpenFrame interfaces. It keeps tooltip behavior in the shared `FloatingTooltip`, keeps trigger semantics in the shared `Button`, and adds the accessibility and event-containment details required for use inside dense interactive configuration rows. Its small API makes the correct pattern easy to reuse without creating one-off visual or interaction variants.
