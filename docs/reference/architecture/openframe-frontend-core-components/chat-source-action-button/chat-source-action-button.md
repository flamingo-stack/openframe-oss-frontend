# Chat Source Action Button

The Chat Source Action Button module provides the shared action control used beside a chat record in compact card, source-row, and inline contexts. It renders an action supplied by the caller, rather than deciding what the action means. This keeps the action shown on a record card, source chip, or source row aligned with the record's menu action.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the OpenFrame OSS Frontend web application. Its implementation is in [`source-action-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/source-action-button.tsx).

## Purpose and Scope

The module has four responsibilities:

- Accept a record-specific action containing a label, icon, and callback.
- Render that action with one of three visual densities.
- Prevent the action click from activating a surrounding record or card click handler.
- Preserve the action's layout while the enclosing loading scope or explicit loading state is active.

The module intentionally does not create the action, choose its label, select its icon, or perform navigation. Those decisions remain with the caller, including the record action construction described in the source file as `recordDiscussAction`.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Record Card or Source Row"] --> Action["Card Discuss Action"]
    Action --> Source["Source Action Button"]
    Source --> Density["Density Style Map"]
    Source --> Footer["Footer Action"]
    Footer --> Button["Transparent Button"]
    Footer --> Loading["Loading Scope or Explicit Loading"]
    Loading --> Skeleton["Inert Skeleton Form"]
    Button --> Callback["Action run Callback"]
```

`SourceActionButton` is the public record-oriented component. `FooterAction` is the lower-level renderer shared by this module's source action and other card-footer actions, such as an Ask action or a video action. `CardDiscussAction` is the action contract passed into the renderer.

## Core Components

### Card Discuss Action

`CardDiscussAction` describes the behavior and presentation supplied by the caller:

| Property | Type | Description |
| --- | --- | --- |
| `label` | `string` | Visible action text when the selected density shows labels. |
| `icon` | `React.ReactNode` | Action icon supplied by the record action builder. |
| `run` | `() => void` | Callback invoked after a valid user click. |
| `disabled` | `boolean` | Optional state used while an action is in progress. |

The contract is deliberately small. It allows the same action definition to be reused by a record menu and by this button, avoiding divergent labels or behaviors between the two surfaces.

### Source Action Button

`SourceActionButton` accepts `SourceActionButtonProps` and either returns the rendered action or `null`:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `action` | `CardDiscussAction \| undefined` | None | The record action to render. No action produces no output. |
| `title` | `string` | Required | Record name used to construct the accessible label and browser title. |
| `density` | `SourceActionDensity` | `'inline'` | Selects the layout and visual treatment. |
| `className` | `string` | None | Additional classes appended to the selected density classes. |
| `loading` | `boolean` | `false` | Requests the loading-shaped, inert rendering. |

The accessible label is generated as `${action.label}: ${title || 'this item'}`. The same value is passed to both `aria-label` and the button title.

### Footer Action

`FooterAction` is the common presentational primitive. It accepts a label, icon, optional trailing icon, button sizing, accessibility properties, click handler, classes, and loading state. It renders a transparent `Button` in the normal state and a layout-preserving skeleton in the loading state.

`FooterAction` is also suitable for footer actions that are not record discussion actions. `SourceActionButton` adapts a `CardDiscussAction` into the `FooterAction` contract and supplies the density-specific styling.

### Card Footer Action Class

`CARD_FOOTER_ACTION_CLASS` defines the shared card-footer appearance:

- Automatic height and zero padding.
- Secondary text with reduced opacity by default.
- Primary text and full opacity on hover.
- Transparent hover background.
- Small, normal-weight footer typography.

The `card` density uses this constant so other card-footer actions can share the same visual language.

## Density Modes

The density map centralizes size, label visibility, icon size, and class names. Adding a new density requires adding one map entry rather than modifying the rendering path.

| Density | Button size | Label | Intended placement | Visual behavior |
| --- | --- | --- | --- | --- |
| `inline` | `icon` | Hidden | Compact inline source or chip context | Five-by-five icon control with accent-tinted hover background. |
| `card` | `small` | Visible | Card footer | Uses `CARD_FOOTER_ACTION_CLASS` and transparent hover treatment. |
| `list-row` | `small` | Visible | Source-strip or list row | Compact horizontal padding with a subtle accent-tinted hover background. |

All modes use the action icon at a three-by-three size. In `inline` mode, the icon is the complete button content. In the two labeled modes, the icon is rendered before the action label.

## Interaction and Event Semantics

The interaction path is intentionally small:

```mermaid
sequenceDiagram
    participant User as "User"
    participant Source as "Source Action Button"
    participant Footer as "Footer Action"
    participant Action as "Card Discuss Action"
    participant Record as "Record Container"
    User->>Source: "Click action"
    Source->>Source: "Prevent default and stop propagation"
    Source->>Action: "Check disabled"
    alt "Action is enabled"
        Source->>Action: "Invoke run()"
    else "Action is disabled"
        Source-->>User: "No callback"
    end
    Source-->>Record: "No surrounding click activation"
```

When the button receives a mouse event, its handler prevents the browser default and stops propagation. This is important when the control is nested in a clickable card, source row, or record link. If `action.disabled` is true, the handler does not call `action.run()`.

The disabled state also appends `pointer-events-none` and reduced opacity to the class list. The callback guard remains important because it protects the behavior even if the event reaches the handler through a non-pointer path or a custom integration.

## Loading Behavior

Loading is supported in two ways:

1. The caller can pass `loading={true}` to `SourceActionButton`.
2. `FooterAction` can observe an active `useLoadingScope()` state from the surrounding UI.

In either case, `FooterAction` keeps the same button size and general content footprint but replaces the icon and label with skeleton bars. The loading representation is wrapped as inert and hidden from assistive technology, and the button cannot be focused or activated through the loading rendering.

```mermaid
flowchart TD
    Start["Render Footer Action"] --> Scope{{"Loading scope active?"}}
    Scope -->|"Yes"| Skeleton["Render inert skeleton button"]
    Scope -->|"No"| Explicit{{"Explicit loading true?"}}
    Explicit -->|"Yes"| Skeleton
    Explicit -->|"No"| Ready["Render transparent interactive button"]
    Skeleton --> Stable["Preserve loaded layout footprint"]
    Ready --> Stable
```

The loaded and loading forms use the same button size, which reduces layout shift while an action is being resolved.

## Component Interaction

```mermaid
flowchart LR
    RecordAction["Record Action Builder"] --> Contract["CardDiscussAction"]
    Contract --> Card["Card Density"]
    Contract --> Row["List Row Density"]
    Contract --> Inline["Inline Density"]
    Card --> Footer["Footer Action"]
    Row --> Footer
    Inline --> Footer
    Footer --> UI["UI Button Primitive"]
    Footer --> Scope["Loading Scope"]
    UI --> Click["User Interaction"]
    Click --> Run["CardDiscussAction.run"]
```

The three density modes share the same action object and rendering primitive. Only the presentation changes. This is the module's primary consistency guarantee: the location can change without changing the action semantics.

## Render and State Flow

```mermaid
flowchart TD
    Props["SourceActionButton Props"] --> Exists{{"Action exists?"}}
    Exists -->|"No"| Empty["Return null"]
    Exists -->|"Yes"| Label["Build accessible verb label"]
    Label --> Styles["Read density styles"]
    Styles --> Handler["Create guarded click handler"]
    Handler --> Footer["Render Footer Action"]
    Footer --> Busy{{"Loading?"}}
    Busy -->|"Yes"| Inert["Render skeleton and disable interaction"]
    Busy -->|"No"| Interactive["Render icon and optional label"]
    Interactive --> Disabled{{"Action disabled?"}}
    Disabled -->|"Yes"| Dimmed["Dim and block pointer interaction"]
    Disabled -->|"No"| Available["Allow guarded action click"]
```

The absence of an action is treated as a normal rendering case rather than an error. This allows cards and source rows to omit the control when a record has no applicable discussion or display action.

## Accessibility Characteristics

The module contributes the following accessibility behavior:

- The accessible name includes both the action verb and the record title, for example, `Ask: Laptop 42`.
- If the supplied title is empty, the accessible name falls back to `this item`.
- The browser `title` attribute uses the same descriptive text.
- Labeled densities expose the action label as button content.
- Inline density still exposes the action through `aria-label` even though it displays only the icon.
- Loading controls are marked hidden and inert, and are removed from keyboard tab order.
- An action marked disabled does not invoke its callback.

The component does not validate the supplied icon, label, or title. Callers are responsible for providing meaningful content and an action label that describes the operation.

## Styling and Extension Points

Styling is controlled by three layers:

1. `DENSITY_STYLES` selects the size, label visibility, icon size, and base classes.
2. `CARD_FOOTER_ACTION_CLASS` standardizes the card-footer treatment.
3. `className` lets a caller append additional classes without replacing the selected density style.

The action's disabled state appends its own interaction and opacity classes after the density classes. Loading adds `pointer-events-none` at the `FooterAction` layer. The resulting behavior is therefore consistent even when a caller supplies custom classes.

`FooterAction` also supports a `trailingIcon` and `ariaExpanded` property for broader footer-action use cases. `SourceActionButton` does not expose those properties because a record source action needs only the leading action icon and label.

## Dependency Boundaries

The module depends on shared frontend-core primitives:

- `cn` for class composition.
- `Button` for the transparent button foundation and size variants.
- `TextHold` for preserving label geometry in the loading form.
- `useLoadingScope` for inherited loading state.
- `SKELETON_SURFACE_CLASS` for the skeleton visual treatment.

It does not depend on a chat transport, NATS subscription, record fetch, or navigation service. The callback supplied in `CardDiscussAction.run` is the integration boundary to those behaviors.

```mermaid
flowchart TD
    SourceModule["Chat Source Action Button"] --> ClassNames["Class Composition"]
    SourceModule --> ButtonPrimitive["Button Primitive"]
    SourceModule --> LayoutHold["Text Hold"]
    SourceModule --> LoadingHook["Loading Scope Hook"]
    SourceModule --> SkeletonSurface["Skeleton Surface Class"]
    SourceModule --> CallerBehavior["Caller-Owned Action Behavior"]
```

## Integration Pattern

A caller constructs the record action and passes it to the component. The following example illustrates the contract without prescribing how the callback performs its work:

```tsx
const action = {
  label: 'Ask Mingo',
  icon: <AskIcon />,
  run: () => openDiscussion(record),
  disabled: isRunning,
};

<SourceActionButton
  action={action}
  title={record.name}
  density="card"
  loading={isLoading}
/>
```

The important integration rules are:

- Reuse the same action definition for the record menu and source action surfaces.
- Set `disabled` while the action's operation is running when repeated activation must be prevented.
- Pass a stable, human-readable record title for the accessible name.
- Select `inline`, `card`, or `list-row` based on the containing layout rather than changing the action object.
- Use `loading` when the action's visual form must remain in place before the action is ready.

## Failure and Edge Cases

| Condition | Result |
| --- | --- |
| `action` is `undefined` | `SourceActionButton` returns `null`. |
| `title` is empty | The accessible name and title use `this item`. |
| `action.disabled` is true | The control is visually dimmed, pointer interaction is blocked, and `run` is not called. |
| `loading` is true | An inert skeleton representation is rendered. |
| A loading scope is active | `FooterAction` renders its loading representation even when the explicit `loading` prop is false. |
| A click occurs inside a clickable record container | Default handling and propagation are stopped before the action callback is considered. |
| A custom `className` is supplied | It is appended to the selected density classes. |

## Maintenance Guidance

When changing this module, preserve the separation between action semantics and presentation:

- Add or modify action behavior in the caller that constructs `CardDiscussAction`.
- Add or modify layout variants in `DENSITY_STYLES`.
- Keep loading and loaded forms geometrically aligned.
- Preserve the event isolation around nested record containers.
- Update the accessibility label construction if the action naming model changes.
- Keep `FooterAction` generic enough for shared card-footer actions.

The authoritative implementation and inline design rationale are maintained in [`source-action-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/source-action-button.tsx).
