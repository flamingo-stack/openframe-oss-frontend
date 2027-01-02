# Toggle Ui

The Toggle Ui module provides a reusable, client-side toggle control for OpenFrame frontend applications. It wraps Radix UI's toggle primitive with the project's visual tokens, variant styling, size presets, keyboard and focus states, and ref forwarding.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is [toggle.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/toggle.tsx).

## Purpose And Scope

Toggle Ui is intended for controls that represent a persistent binary state, such as selected options, display preferences, or form choice chips. It is deliberately a presentation-level component: state ownership, persistence, and business actions remain with the consuming screen.

The module exports:

- `Toggle`, a ref-forwarding React component based on `TogglePrimitive.Root`.
- `toggleVariants`, the class-variance-authority definition used to derive visual classes.
- `TOGGLE_SIZE_CLASS`, the shared size-to-class mapping used by the toggle variants and toggle skeletons.

## Architecture Overview

The component has a thin composition boundary. Radix owns the toggle interaction and state attributes, class-variance-authority resolves the supported visual variants, and the local `cn` utility merges generated classes with caller-provided classes.

```mermaid
flowchart LR
    Consumer["Feature Component"] -->|"props and children"| Toggle["Toggle"]
    Toggle -->|"forwards ref and props"| Radix["Radix Toggle Root"]
    Toggle -->|"variant and size"| Variants["toggleVariants"]
    Variants -->|"uses"| SizeMap["TOGGLE_SIZE_CLASS"]
    Variants -->|"class merge"| Cn["cn Utility"]
    Cn --> Styled["Resolved className"]
    Styled --> Radix
    Radix --> Rendered["Accessible toggle control"]
```

### Package And Source Ownership

Toggle Ui is not implemented in the application repository itself. It is assembled from the OpenFrame frontend core library and made available to consuming applications through the library artifact:

- **Library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source:** `openframe-frontend-core/src/components/ui/toggle.tsx`
- **Application role:** consumes the library component from its frontend package

The component also depends on the Radix toggle primitive, class-variance-authority, React's ref and prop types, and the library's `cn` utility.

## Component Composition

### Toggle Component

`Toggle` is created with `forwardRef`. Its ref type is inferred from `TogglePrimitive.Root`, so callers can interact with the underlying toggle element without the wrapper changing the element contract.

The component separates styling props from primitive props:

1. `className`, `variant`, and `size` are consumed by the wrapper.
2. The remaining props are spread onto `TogglePrimitive.Root`.
3. `toggleVariants` produces the base, variant, size, and caller class names.
4. `cn` merges those classes into the primitive's `className`.

The wrapper sets `displayName` to the primitive's display name, preserving useful names in React tooling.

### Toggle Size Class Map

`TOGGLE_SIZE_CLASS` is a readonly mapping with three supported sizes:

| Size | Classes | Intended Use |
| --- | --- | --- |
| `default` | `h-10 px-3` | Standard toggle controls |
| `sm` | `h-9 px-2.5` | Compact controls and dense layouts |
| `lg` | `h-11 px-5` | Prominent controls |

The mapping is exported so related toggle visuals, including skeletons, can stay dimensionally consistent with the interactive component.

### Variant Styling

`toggleVariants` uses class-variance-authority to combine a common base with a visual variant and size.

| Variant | Behavior |
| --- | --- |
| `default` | Transparent surface with the shared hover, focus, disabled, and selected-state behavior |
| `outline` | Adds a border and changes hover styling toward the accent surface |
| `choice` | Presents a bordered choice chip and preserves an accent treatment when an already-selected choice is hovered |

The default variant is `default`, and the default size is also `default`. Consumers can override either through props.

## Styling And Interaction States

The shared base classes provide the following behavior:

- Inline-flex layout centers the toggle content horizontally and vertically.
- Rounded corners and the `text-h6` typography token establish the common shape and text scale.
- Hover changes the background and primary text tokens.
- Visible keyboard focus uses the ODS focus ring with an offset.
- Disabled toggles do not accept pointer events and render at reduced opacity.
- Radix's `data-state=on` attribute applies the accent background and on-accent text colors.
- The outline and choice variants add a border using the ODS border token.

Radix supplies the state attribute used by the CSS selectors. The styling layer therefore reacts to the primitive's state without duplicating toggle state logic.

## State And Data Flow

Toggle Ui does not maintain application state in the wrapper. A consumer may use the primitive's controlled or uncontrolled behavior through the props accepted by `TogglePrimitive.Root`.

```mermaid
flowchart TD
    Parent["Parent State"] -->|"pressed and onPressedChange"| Toggle["Toggle"]
    Toggle --> Primitive["Radix Toggle Root"]
    Primitive -->|"data-state=on or off"| Classes["State-aware classes"]
    Primitive -->|"user interaction"| Callback["onPressedChange callback"]
    Callback --> Parent
    Classes --> Surface["Rendered visual state"]
```

This flow keeps responsibilities separated:

- The parent decides what the state means and whether it should be persisted.
- Radix handles the interaction contract and exposes the current state through its primitive behavior.
- Toggle Ui translates the state into the application's visual language.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Toggle as Toggle Ui
    participant Radix as Radix Toggle Root
    participant Parent as Parent Component
    User->>Toggle: Activate with pointer or keyboard
    Toggle->>Radix: Forward the interaction
    Radix->>Parent: Invoke state change callback when supplied
    Parent-->>Radix: Provide updated controlled state when applicable
    Radix-->>Toggle: Expose the current state attribute
    Toggle-->>User: Render selected or unselected styling
```

The exact state-management mode is selected by the consumer. In uncontrolled usage, the primitive manages its own pressed state. In controlled usage, the parent remains the source of truth.

## API Surface

### `Toggle`

`Toggle` accepts the props of `TogglePrimitive.Root` plus the styling props inferred from `toggleVariants`:

| Prop | Type Or Source | Description |
| --- | --- | --- |
| `variant` | `default \| outline \| choice` | Selects the visual treatment |
| `size` | `default \| sm \| lg` | Selects the height and horizontal padding |
| `className` | React class name | Adds or overrides classes through `cn` |
| Primitive props | Radix toggle root props | Supply content, accessibility attributes, pressed-state behavior, event handlers, and other supported root options |
| `ref` | Ref to the Radix root element | Provides access to the underlying toggle element |

The component's prop type is derived rather than re-declared, which keeps it aligned with the installed Radix primitive.

### `toggleVariants`

`toggleVariants` is the class-variance-authority factory used internally by `Toggle`. It is also exported for callers that need to reproduce the same class selection in related UI, such as a loading placeholder or a custom wrapper.

### `TOGGLE_SIZE_CLASS`

`TOGGLE_SIZE_CLASS` is a readonly object. Its values are the canonical height and horizontal padding classes for each supported toggle size.

## Accessibility Considerations

Toggle Ui inherits the interaction and accessibility behavior of Radix Toggle Root. Consumers should still provide meaningful visible text or an accessible name, especially when the control contains only an icon.

The styling contract supports accessible interaction by:

- retaining a visible `focus-visible` ring for keyboard users;
- keeping disabled controls non-interactive through pointer-event and opacity styles; and
- exposing selected styling through the primitive's state attribute rather than color alone in the component logic.

Applications should verify contrast and accessible naming in the context where the toggle is used. The module does not infer labels, descriptions, or application-specific state semantics.

## Usage Pattern

A consumer supplies content and, when needed, a selected-state handler. The following example illustrates the public shape without prescribing how application state is stored.

```tsx
import { Toggle } from '@flamingo-stack/openframe-frontend-core'

export function ViewModeToggle() {
  return (
    <Toggle
      aria-label="Toggle compact view"
      size="sm"
      variant="outline"
    >
      Compact
    </Toggle>
  )
}
```

For a controlled toggle, connect the primitive's pressed-state props to the parent state:

```tsx
import { useState } from 'react'
import { Toggle } from '@flamingo-stack/openframe-frontend-core'

export function ChoiceToggle() {
  const [pressed, setPressed] = useState(false)

  return (
    <Toggle
      aria-label="Toggle preferred choice"
      pressed={pressed}
      variant="choice"
      onPressedChange={setPressed}
    >
      Preferred
    </Toggle>
  )
}
```

## Process Flow For Style Resolution

```mermaid
flowchart TD
    Start["Consumer renders Toggle"] --> Extract["Extract className, variant, and size"]
    Extract --> Defaults["Apply default variant and size when absent"]
    Defaults --> Select["Select variant and size classes"]
    Select --> Merge["Merge classes with cn"]
    Merge --> Forward["Forward resolved className and remaining props"]
    Forward --> Root["Render Radix Toggle Root"]
    Root --> State["Apply state-aware selectors"]
    State --> Output["Render final control"]
```

## Maintenance Guidance

When changing Toggle Ui:

1. Keep `TOGGLE_SIZE_CLASS` as the single source for toggle dimensions.
2. Preserve the Radix root prop and ref contract unless a deliberate API change is required.
3. Add new visual variants through `toggleVariants` rather than duplicating conditional class logic in the component.
4. Preserve the focus-visible and disabled states when adjusting the base class list.
5. Check both selected and unselected states for every variant, especially the `choice` variant's selected-hover behavior.
6. Keep the source and artifact documentation aligned with the implementation in the OpenFrame OSS Library.

## Summary

Toggle Ui is a small styling adapter around Radix Toggle Root. Its main responsibilities are to standardize toggle dimensions, visual variants, state-aware colors, focus treatment, disabled behavior, and class composition while leaving state ownership and application semantics to consuming components.
