# Chat Source Action Button

The Chat Source Action Button module provides the shared action control used beside chat record sources. It renders a record action such as **Ask Mingo** or **Display** in the footer of a chat card or in a source-list row, while keeping the action definition consistent with the record's overflow menu.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application. It is a presentation and interaction layer: it does not fetch data, create chat turns, resolve destinations, or decide which action a record supports.

Source implementation: [source-action-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/source-action-button.tsx)

## Purpose And Scope

The Chat Source Action Button centralizes four concerns:

- Exposing a common action shape through `CardDiscussAction`.
- Rendering the action at one of three visual densities.
- Preventing a source-row click from also activating the parent card or link.
- Preserving the loaded button's geometry while the surrounding chat surface is loading.

The module intentionally leaves action ownership to its caller. The caller creates the action, including its label, icon, and `run` callback, and passes it to `SourceActionButton`.

## Architecture Overview

The module has a small rendering pipeline. `SourceActionButton` adapts a record action into the generic `FooterAction` renderer. `FooterAction` applies loading behavior and delegates the visible control to the shared `Button` component.

```mermaid
flowchart TD
    RecordAction["Record action from the caller"] --> SourceButton["SourceActionButton"]
    SourceButton --> DensityMap["DENSITY_STYLES"]
    SourceButton --> EventGuard["Prevent default and stop propagation"]
    SourceButton --> Footer["FooterAction"]
    Footer --> LoadingScope["Loading scope or explicit loading"]
    LoadingScope --> Skeleton["Inert skeleton button"]
    LoadingScope --> Loaded["Loaded transparent button"]
    Loaded --> SharedButton["Shared Button"]
    Skeleton --> SharedButton
```

### Module Boundary

The module is deliberately UI-focused. Its inputs and outputs are summarized below.

| Concern | Responsibility | Owner |
|---|---|---|
| Action selection | Decide whether a record has an action and what it does | Caller, commonly the record-card dispatch layer |
| Action presentation | Render the label, icon, density, and loading state | Chat Source Action Button |
| Chat execution | Start an Ask Mingo or Display operation | `CardDiscussAction.run` implementation |
| Parent interaction | Avoid activating the enclosing card or source row | `SourceActionButton` event handler |
| Loading coordination | Indicate that the action is unavailable while work runs | `useLoadingScope`, `loading`, and `disabled` |
| Base control behavior | Provide button semantics and visual primitives | Shared `Button` component |

## Core Components

### `CardDiscussAction`

`CardDiscussAction` is the action contract accepted by the source button and shared by related record surfaces.

| Property | Type | Description |
|---|---|---|
| `label` | `string` | Visible action verb, such as an Ask or Display label. |
| `icon` | `React.ReactNode` | Icon rendered before the label in labelled densities or alone in inline density. |
| `run` | `() => void` | Callback invoked after the button event is accepted. |
| `disabled` | `boolean` | Optional state used while a turn is running or the action cannot be used. |

The contract is intentionally independent of a specific record type. This lets a card, chip, and source row reuse the same action object and prevents their labels or behavior from drifting apart.

### `SourceActionButton`

`SourceActionButton` is the public component for record-source actions.

| Property | Type | Default | Description |
|---|---|---|---|
| `action` | `CardDiscussAction \| undefined` | None | Action to render. When absent, the component renders nothing. |
| `title` | `string` | Required | Record name used to construct the accessible label and tooltip title. |
| `density` | `'inline' \| 'card' \| 'list-row'` | `'inline'` | Selects the layout and styling preset. |
| `className` | `string` | None | Additional classes appended to the selected density classes. |
| `loading` | `boolean` | `false` | Forces the action into its skeleton representation. |

The component builds the accessible action name as:

```text
{action.label}: {title}
```

If `title` is an empty string, it uses `this item` as the fallback record description.

### `FooterAction`

`FooterAction` is the lower-level renderer used by `SourceActionButton` and other card-footer actions. It accepts a label, icon, optional trailing icon, button sizing, event callback, accessibility attributes, and loading state.

It has two rendering modes:

1. **Loading mode**: activated when `useLoadingScope()` is true or `loading` is true. The control is represented by inert skeleton bars and cannot receive focus.
2. **Loaded mode**: renders the supplied icon and label through a transparent shared button.

`FooterAction` is useful when a caller needs the same footer treatment for an action that is not represented by `CardDiscussAction`, such as a video action with a trailing indicator.

### `CARD_FOOTER_ACTION_CLASS`

`CARD_FOOTER_ACTION_CLASS` is the shared style preset for card-footer actions. It produces a compact transparent action with secondary text, reduced opacity at rest, and stronger text and opacity on hover. The preset is also used by the `card` density so the Ask, Display, and related footer actions have one visual treatment.

## Density Modes

All density-specific behavior is centralized in `DENSITY_STYLES`. Adding a new density requires a new entry in that map rather than a new render branch.

| Density | Size | Label | Intended surface | Interaction treatment |
|---|---|---:|---|---|
| `inline` | Icon | Hidden | Compact source or citation context | 20 by 20-style icon control with accent hover surface |
| `card` | Small | Shown | Chat-card footer | Transparent footer action with secondary text |
| `list-row` | Small | Shown | Source strip or list row | Compact padded action with a subtle accent hover surface |

The icon wrapper applies the density-specific icon dimensions while preserving the icon's own contents. In `inline` mode, the icon is rendered as the complete button content. In the other modes, it is supplied as the leading icon and the action label is rendered as button text.

## Interaction Flow

The action button is designed to sit inside another interactive surface. Its click handler therefore protects the action from the parent surface before invoking the action callback.

```mermaid
sequenceDiagram
    participant User
    participant Button as SourceActionButton
    participant Parent as Parent card or source row
    participant Action as CardDiscussAction
    User->>Button: Click action
    Button->>Parent: Prevent default and stop propagation
    Button->>Action: Check disabled state
    alt Action is enabled
        Button->>Action: Run callback
        Action-->>User: Caller-owned operation begins
    else Action is disabled
        Button-->>User: No operation
    end
```

The handler always calls `preventDefault()` and `stopPropagation()`. It then checks `action.disabled` before calling `action.run()`. The component also adds `pointer-events-none` and reduced opacity when the action is disabled, so the visual state and callback guard agree.

## Loading Behavior

Loading is handled at two levels:

- `loading` is an explicit prop on `SourceActionButton` or `FooterAction`.
- `useLoadingScope()` allows a surrounding loading scope to switch the action into loading mode without every caller passing a prop.

The loading representation deliberately preserves the loaded button's footprint:

- The button keeps the selected `small` or `icon` size.
- The leading icon becomes a skeleton mark when a label is shown.
- The trailing icon becomes a skeleton mark when present.
- The label becomes `TextHold` content when labels are shown.
- The wrapper is `aria-hidden`, inert, and removed from keyboard navigation with `tabIndex={-1}`.
- `pointer-events-none` prevents interaction during loading.

This avoids layout shifts in cards and source rows while a chat turn or related operation is in progress.

```mermaid
flowchart LR
    Start["Render action"] --> Scope["Loading scope active?"]
    Scope -->|"Yes"| Skeleton["Use inert skeleton controls"]
    Scope -->|"No"| Explicit["Explicit loading prop?"]
    Explicit -->|"Yes"| Skeleton
    Explicit -->|"No"| Ready["Use live icon, label, and callback"]
    Skeleton --> Stable["Keep loaded button geometry"]
    Ready --> Stable
```

## Accessibility Behavior

The module supplies an action-specific accessible name rather than exposing only the generic verb. For example, a caller-provided label and record title become a name equivalent to `Ask: Device outage`.

Important accessibility details include:

- The loaded button receives both `aria-label` and `title` from the same `verbLabel` value.
- Icon-only inline actions remain understandable through the generated accessible label.
- Loading controls are hidden from assistive technology with `aria-hidden` and are inert.
- Disabled actions do not invoke their callback even if an event reaches the handler.
- Parent click behavior is suppressed so keyboard or pointer activation targets the action rather than the containing record surface.

The component does not generate a new label from the icon or infer semantics from the record title. Callers should provide a meaningful `action.label` and `title`.

## Dependency Relationships

The implementation uses shared primitives from the same frontend-core artifact:

- `cn` combines class names.
- `Button` provides the transparent button surface, size variants, icon slots, and button semantics.
- `TextHold` preserves label geometry during loading.
- `useLoadingScope` reads the surrounding loading state.
- `SKELETON_SURFACE_CLASS` supplies the skeleton visual treatment.

The action itself commonly originates in the chat entity-card dispatch layer, where the same record action can be used by a menu, card, chip, or row. The Chat Source Action Button does not import or construct that dispatch logic; it consumes the resulting `CardDiscussAction` contract.

```mermaid
flowchart TD
    Dispatch["Record action dispatch"] --> Contract["CardDiscussAction"]
    Contract --> Card["Card footer action"]
    Contract --> Chip["Record chip action"]
    Contract --> Source["Chat Source Action Button"]
    Source --> Button["Shared Button primitive"]
    Source --> Loading["Loading and skeleton primitives"]
```

The frontend application receives this functionality through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact recorded for OpenFrame OSS Frontend. The source file belongs to the OpenFrame OSS Library repository; changes to the implementation should therefore be reviewed and released there before updating the consuming application dependency.

## Typical Usage Pattern

A caller supplies the already-resolved record action and chooses a density appropriate to the surface.

```tsx
<SourceActionButton
  action={recordDiscussAction}
  title={record.title}
  density="card"
/>
```

An icon-only source control can use the default density:

```tsx
<SourceActionButton
  action={recordDiscussAction}
  title={record.title}
/>
```

When the surrounding operation is loading, the caller can request the stable skeleton form explicitly:

```tsx
<SourceActionButton
  action={recordDiscussAction}
  title={record.title}
  density="list-row"
  loading
/>
```

These examples show the component contract only. The action construction, record shape, and operation performed by `run` remain application-specific.

## State And Edge Cases

### Missing Action

When `action` is `undefined`, `SourceActionButton` returns `null`. No empty button, spacing element, or placeholder is emitted. This allows callers to render the component unconditionally for records that may not support discussion or display actions.

### Empty Title

An empty title does not produce an incomplete accessible name. The component falls back to `this item`, resulting in a label such as `Display: this item`.

### Disabled Action

A disabled action is visually muted and has pointer events disabled. The event handler also checks `disabled` before invoking `run`, providing a second protection against accidental execution.

### Parent Links And Cards

Because the control may be nested inside a clickable card or source row, the event handler prevents the browser's default action and stops propagation. This ensures that activating the action does not also navigate to or select the record.

### Invalid Density

The public type restricts `density` to the three entries in `DENSITY_STYLES`. TypeScript callers therefore receive compile-time protection against an unsupported density. Runtime callers should still pass one of the documented values.

## Extension Guidance

When changing this module:

1. Keep action selection outside the component. Do not add record-type checks or destination resolution here.
2. Add visual variants to `DENSITY_STYLES` rather than branching in the render path.
3. Preserve the loaded and loading geometry for every density.
4. Keep the generated accessible name tied to both the action label and record title.
5. Retain both the event guard and the disabled callback guard for nested interactive surfaces.
6. Reuse the shared button and loading primitives so card actions remain visually consistent.
7. If an action needs different business behavior, change the supplied `CardDiscussAction.run` callback rather than teaching the button about that behavior.

## Testing Considerations

Tests for the module should verify behavior rather than implementation details:

- No element is rendered when `action` is absent.
- Each density renders the expected label visibility and button sizing.
- The generated accessible name includes the action label and record title.
- An empty title uses the `this item` fallback.
- A click prevents default behavior and stops propagation.
- An enabled action invokes `run` once.
- A disabled action does not invoke `run`.
- Explicit loading produces an inert skeleton representation.
- An active loading scope produces the same loading representation.
- Loading controls are not keyboard-focusable or exposed as live actions.
- Additional classes are appended without replacing the density preset.

## Summary

Chat Source Action Button is the shared, presentation-only bridge between a record's resolved chat action and the compact controls shown in chat cards and source rows. Its central design guarantees that the same action object drives related surfaces, while density presets, event isolation, and stable loading placeholders provide consistent interaction and layout behavior.