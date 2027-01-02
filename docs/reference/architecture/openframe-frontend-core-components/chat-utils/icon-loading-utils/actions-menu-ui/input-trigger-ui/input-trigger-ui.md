# Input Trigger Ui

The Input Trigger Ui module provides an input-styled button for opening popup-based controls that are not native single-value selects. It is implemented by the reusable `InputTrigger` component from the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in the OpenFrame OSS Frontend ecosystem.

The component combines field-like presentation, optional leading and trailing icons, selected-value or placeholder rendering, invalid-state signaling, disabled-state styling, forwarded refs, and loading-scope behavior in a small composition-friendly API.

## Module Role

Input Trigger Ui sits at the boundary between form-field presentation and popup interaction:

- It looks like an input field but renders a button.
- It opens a non-`Select` control such as an actions menu, popover, or custom calendar through the caller's trigger wiring.
- It delegates the base field visuals and button behavior to the shared `Button` component.
- It delegates loading-value presentation to `FieldValueSkeleton` when the surrounding loading scope is active.
- It can be composed with a field wrapper for labels and validation messages.

It is intentionally not a general-purpose call-to-action button and is not the preferred control for a flat single-value selection list, where the documented alternatives are `Select` or `Autocomplete`.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Popup or Form Caller"] -->|"Provides props and trigger wiring"| InputTrigger["InputTrigger"]
    InputTrigger -->|"variant field"| Button["Shared Button"]
    InputTrigger -->|"Reads loading state"| LoadingScope["Loading Scope Context"]
    InputTrigger -->|"Loading value"| ValueSkeleton["FieldValueSkeleton"]
    InputTrigger -->|"Normal value"| ValueRenderer["Selected Label or Placeholder"]
    InputTrigger -->|"Optional adornments"| Icons["Start and End Icons"]
    Button -->|"Receives ref and button attributes"| TriggerSurface["Button Trigger Surface"]
```

The module contains one exported component and one exported props interface. The supporting UI primitives are supplied by the same frontend-core library rather than reimplemented locally.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `InputTrigger` | React component | Renders the input-styled button and switches between value content and loading skeleton content. |
| `InputTriggerProps` | TypeScript interface | Extends button attributes while defining labels, icons, and invalid-state inputs. |
| `Button` | Shared UI dependency | Supplies the button surface with the `field` variant and receives the forwarded ref. |
| `FieldValueSkeleton` | Shared UI dependency | Represents the field value while the loading scope is active. |
| `useLoadingScope` | Shared hook dependency | Reports whether the surrounding loading scope is active. |
| `cn` | Shared utility dependency | Merges conditional class names for the displayed value. |

## Public API

### Input Trigger Props

`InputTriggerProps` extends `ButtonHTMLAttributes<HTMLButtonElement>` while omitting the native `children` property. This prevents callers from replacing the component's controlled content layout. All other standard button attributes remain available, including accessibility attributes, event handlers, and data attributes.

| Prop | Type | Purpose |
| --- | --- | --- |
| `selectedLabel` | `ReactNode` | The selected value shown in the field area. `undefined`, `null`, and an empty string are treated as no selection. |
| `placeholder` | `string` | Text shown when `selectedLabel` is empty or absent. |
| `startIcon` | `ReactNode` | Optional leading adornment rendered before the value area. |
| `endIcon` | `ReactNode` | Optional trailing adornment rendered after the value area. |
| `invalid` | `boolean` | Adds the invalid-state data attribute when true. |
| `disabled` | `boolean` | Disables the button and changes the displayed value styling. |
| `className` | `string` | Additional classes passed to the shared button surface. |
| `ref` | `Ref<HTMLButtonElement>` | Forwarded to the underlying shared button. |

Because `children` is omitted from the public props, the component owns the internal arrangement of icons, value text, and loading state. The caller supplies the displayed value through `selectedLabel` instead.

## Rendering Model

The component always renders the shared `Button` with `variant="field"`, `type="button"`, the caller's disabled state, and any forwarded button attributes. It also sets `aria-busy` only while the loading scope is active and sets `data-invalid` only when `invalid` is true.

```mermaid
flowchart TD
    Start["Render InputTrigger"] --> EmptyCheck["Check selectedLabel"]
    EmptyCheck -->|"Undefined, null, or empty"| PlaceholderState["Use placeholder state"]
    EmptyCheck -->|"Any other React node"| SelectedState["Use selected value state"]
    PlaceholderState --> ScopeCheck["Read loading scope"]
    SelectedState --> ScopeCheck
    ScopeCheck -->|"Active"| Skeleton["Render FieldValueSkeleton"]
    ScopeCheck -->|"Inactive"| Text["Render value or placeholder text"]
    Skeleton --> Adornments["Render optional end icon"]
    Text --> Adornments
    Adornments --> Surface["Return field-styled button"]
```

### Value And Placeholder Resolution

The component computes `isPlaceholder` when `selectedLabel` is `undefined`, `null`, or `''`. In the normal, non-loading state:

- Placeholder text is rendered when `isPlaceholder` is true.
- The selected React node is rendered otherwise.
- The value area is flexible and truncates overflowing content.
- Placeholder text uses the secondary text color.
- Disabled values use the disabled text color.
- A string selected value becomes the element title, allowing the full value to remain discoverable when the visible text is truncated.
- A placeholder becomes the title while the component is in placeholder state.
- Non-string selected nodes do not receive a synthesized title.

The selected value is not transformed or serialized. It can therefore be a string or another React node, while the title behavior is deliberately limited to strings and placeholder text.

## Loading Behavior

`InputTrigger` reads the nearest loading state through `useLoadingScope`. When the scope is active, the component keeps the field box and optional icons visible but replaces the value or placeholder region with `FieldValueSkeleton`.

This creates a stable loading layout:

1. The button remains the field-shaped trigger surface.
2. The leading icon remains in place if provided.
3. The value area becomes a skeleton bar.
4. The trailing icon remains in place if provided.
5. `aria-busy` is set to true for assistive technology and automation that inspect the trigger state.

```mermaid
sequenceDiagram
    participant Parent as "Parent Form or Popup"
    participant Trigger as "InputTrigger"
    participant Scope as "Loading Scope"
    participant Skeleton as "FieldValueSkeleton"
    Parent->>Trigger: "Render with selectedLabel or placeholder"
    Trigger->>Scope: "Read current loading state"
    alt "Loading scope is active"
        Scope-->>Trigger: "true"
        Trigger->>Skeleton: "Render value skeleton"
        Trigger-->>Parent: "Field button with aria-busy"
    else "Loading scope is inactive"
        Scope-->>Trigger: "false"
        Trigger-->>Parent: "Field button with value or placeholder"
    end
```

## Popup Trigger Integration

The component is designed to be the child of a trigger mechanism that can adopt an existing button, including Radix-style `asChild` trigger composition. The forwarded `HTMLButtonElement` ref is important to that integration because the popup library or caller can retain access to the actual trigger element.

The component itself does not open a popup, manage popup state, or select values. Those responsibilities stay with the caller. A typical interaction therefore has this shape:

```mermaid
flowchart LR
    User["User Activates Field"] --> Trigger["InputTrigger"]
    Trigger --> PopupTrigger["Caller Popup Trigger Wiring"]
    PopupTrigger --> Popup["Menu, Popover, or Calendar"]
    Popup --> Selection["Caller Selection State"]
    Selection -->|"Pass selectedLabel"| Trigger
```

This separation keeps the component reusable across different popup implementations while preserving consistent field visuals.

## Accessibility And State Signaling

The component relies on native button semantics rather than rendering an input element. Consumers should therefore provide an accessible name through a visible label, an associated field wrapper, or an appropriate accessible attribute supplied through the inherited button props.

State-related behavior implemented by the component includes:

- `type="button"` prevents accidental form submission when the trigger is placed inside a form.
- `disabled` is passed to the shared button and changes the value text to the disabled color.
- `aria-busy` is present only during loading-scope rendering.
- `data-invalid` is present only when the `invalid` prop is true, allowing the shared styling system or surrounding CSS to identify the invalid state.
- The visible value is truncated without discarding its full string value from the title attribute.

The component does not generate an error message, label, popup description, or selection announcement. Those concerns belong to the composition around the trigger.

## Styling And Layout

The shared `Button` receives the `field` variant, establishing the input-like surface. Inside that surface:

- Icons use a non-shrinking flex container and secondary text color.
- The value region uses `min-w-0`, `flex-1`, `truncate`, and left alignment so it can shrink alongside icons.
- Disabled values use `text-ods-text-disabled`.
- Placeholder values and icons use `text-ods-text-secondary`.
- Conditional value classes are merged with `cn`, avoiding duplicate or conflicting utility classes.

The implementation does not define a standalone stylesheet or hard-code popup positioning. Layout and popup placement remain concerns of the shared button system and the caller's popup primitive.

## Data And Control Flow

```mermaid
flowchart TD
    Props["InputTriggerProps"] --> Attributes["Inherited Button Attributes"]
    Props --> Content["Label, Placeholder, and Icons"]
    Loading["Loading Scope Context"] --> Decision{{"Loading active?"}}
    Content --> Decision
    Decision -->|"Yes"| LoadingValue["FieldValueSkeleton"]
    Decision -->|"No"| ResolvedValue["Selected Label or Placeholder"]
    Attributes --> ButtonSurface["Button variant field"]
    LoadingValue --> ButtonSurface
    ResolvedValue --> ButtonSurface
    ButtonSurface --> State["aria-busy and data-invalid signaling"]
    State --> Result["Input-styled button trigger"]
```

No network request, persistence operation, or domain-state mutation occurs in this module. It is a presentational and interaction-boundary component; data fetching and selection state are supplied by the parent.

## Usage Guidance

Use Input Trigger Ui when:

- A control needs to look like a form input while opening a custom popup.
- The popup is an actions menu, popover, custom date calendar, or another non-native selection surface.
- A selected label and optional icons should remain aligned with other field controls.
- The trigger must participate in an `asChild` composition and expose its button ref.
- A loading scope should replace only the value region with a skeleton while preserving the field shell.

Do not use it when:

- The control is a page-level call to action; use the shared `Button` component.
- The interaction is a simple flat single-value selection; use `Select` or `Autocomplete`.
- The caller needs arbitrary children in the field; `children` is intentionally not part of the props contract.
- The component itself is expected to own popup state or data fetching.

## Dependency Boundaries

The implementation is sourced from the OpenFrame OSS Library and consumed through the pinned frontend-core artifact used by OpenFrame OSS Frontend. Its direct implementation dependencies are:

- `cn` for class-name composition.
- `Button` for the field-styled button surface.
- `FieldValueSkeleton` for loading-state value presentation.
- `useLoadingScope` for inherited loading state.
- React's `forwardRef` and DOM button attribute types.

The source implementation is available in the [OpenFrame OSS Library input-trigger source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/input-trigger.tsx).

## Operational Considerations

- Keep `selectedLabel` stable and meaningful so the field communicates the current selection.
- Supply a useful `placeholder` when no selection exists; the component does not invent fallback copy.
- Use `invalid` together with the surrounding form validation presentation. The flag adds state signaling but does not render validation text.
- Preserve the forwarded ref when integrating with a popup trigger library.
- Prefer string labels when truncated values should be available through the generated title attribute.
- Keep loading-scope ownership outside the component. The trigger observes the scope and renders the appropriate value treatment but does not start or stop loading.

## Summary

Input Trigger Ui is a focused, reusable field-trigger primitive. It provides a consistent input-like button for popup interactions, keeps popup and selection ownership with the caller, supports composition through a forwarded button ref, and preserves a stable visual shell during loading. Its small API deliberately separates presentation concerns from form labeling, validation messaging, popup behavior, and data management.
