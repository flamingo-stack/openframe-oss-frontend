# Actions Menu Trigger Ui

The Actions Menu Trigger Ui module provides the shared button used to open an actions menu. It is implemented by the `ActionsMenuTriggerButton` component in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The component standardizes the menu trigger's accessibility label, icon treatment, button sizing, visual state, ref forwarding, and customization points. It is intentionally independent from menu contents and menu loading behavior, allowing both an immediately available actions menu and an on-demand menu to present the same trigger while the menu is unavailable or loading.

## Module Scope

Actions Menu Trigger Ui contains two public TypeScript definitions:

- `ActionsMenuTriggerProps`, the prop contract for the trigger button.
- `ActionsMenuTriggerButton`, a ref-forwarding React button component.

The module does not define the actions menu, menu items, menu state, data fetching, or action execution. Its responsibility is limited to rendering the control that a host menu uses as its trigger.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository:

- Library: `@flamingo-stack/openframe-frontend-core`
- Pinned artifact: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Source file: [Actions Menu Trigger source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/actions-menu-trigger.tsx)

The source file is marked as a client module and imports the shared `Button` component and the generated `Ellipsis01Icon` icon from the same library.

## Architecture Overview

The module sits at the boundary between an actions-menu host and the shared design-system button. The menu host supplies trigger props and may provide a custom trigger glyph. The trigger component supplies the consistent button variant, icon size, accessibility label, and default styling.

```mermaid
flowchart LR
    HostMenu["Actions Menu Host"] -->|"Trigger Props"| Trigger["Actions Menu Trigger Button"]
    Trigger -->|"Renders"| Button["Shared Button"]
    Trigger -->|"Default Glyph"| Ellipsis["Ellipsis 01 Icon"]
    Trigger -->|"Ref Forwarding"| HostRef["Menu Trigger Ref"]
```

### Runtime Boundary

The component is assembled into the consuming application through the OpenFrame Frontend Core package. The local frontend repository therefore depends on the library's published component contract and does not need to duplicate the implementation.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] -->|"Consumes Pinned Package"| CorePackage["OpenFrame Frontend Core"]
    CorePackage --> TriggerModule["Actions Menu Trigger Ui"]
    TriggerModule --> SharedButton["Button Component"]
    TriggerModule --> GeneratedIcon["Generated Ellipsis Icon"]
```

## Component Contract

### Actions Menu Trigger Props

`ActionsMenuTriggerProps` extends the shared `ButtonProps` type while omitting `children`:

```typescript
export interface ActionsMenuTriggerProps extends Omit<ButtonProps, 'children'> {
  trigger?: React.ReactNode;
  triggerAriaLabel?: string;
  triggerClassName?: string;
}
```

This shape preserves the normal button configuration surface while preventing callers from supplying arbitrary button children. The component controls the button's content through the `leftIcon` prop instead.

| Prop | Type | Default | Purpose |
|---|---|---|---|
| `trigger` | `React.ReactNode` | Ellipsis 01 Icon | Replaces the default glyph with a caller-provided node. |
| `triggerAriaLabel` | `string` | `More actions` | Accessible name exposed on the rendered button. |
| `triggerClassName` | `string` | Module default class list | Replaces the module's default trigger styling. |
| Other button props | `ButtonProps` excluding `children` | Shared button defaults | Passes through supported button behavior and attributes. |
| `ref` | `Ref<HTMLButtonElement>` | None | Points to the underlying HTML button element. |

## Rendering Behavior

`ActionsMenuTriggerButton` is created with `React.forwardRef`, so the ref received from an actions-menu trigger can be attached directly to the underlying button. The component destructures its three module-specific props and forwards the remaining props to `Button`.

The rendered `Button` receives the following controlled values:

- `variant="outline"`
- `size="icon"`
- `aria-label={triggerAriaLabel}` with `More actions` as the fallback
- `leftIcon={trigger ?? <Ellipsis01Icon ... />}`
- A module-provided `className`, unless `triggerClassName` is supplied
- The forwarded ref

```mermaid
flowchart TD
    Start["Render Actions Menu Trigger Button"] --> Props["Read Trigger Props"]
    Props --> Label["Resolve Accessible Label"]
    Label --> Glyph["Resolve Custom Or Default Glyph"]
    Glyph --> Classes["Resolve Custom Or Default Classes"]
    Classes --> Forward["Forward Remaining Button Props And Ref"]
    Forward --> Output["Render Outline Icon Button"]
```

### Default Values

When callers provide no overrides, the component behaves as follows:

1. The accessible label is `More actions`.
2. The glyph is `Ellipsis01Icon` with a size of `24` and the `text-ods-text-primary` class.
3. The button uses the `outline` variant and `icon` size.
4. The button receives the default classes `flex items-center justify-center border-ods-border bg-ods-card hover:bg-ods-bg-hover focus-visible:ring-0`.
5. Other supplied button props continue to be passed through.

### Custom Glyphs

The `trigger` prop accepts any React node. When it is truthy, it replaces the default ellipsis icon through the `leftIcon` property. The component does not transform or resize a custom node, so callers are responsible for choosing an appropriate visual treatment.

### Custom Styling

`triggerClassName` is selected with a fallback expression. A truthy custom class string replaces the entire module default class list rather than being merged with it. Consumers that override this prop should therefore include any layout, border, background, hover, and focus classes they still require.

## Component Interaction

The trigger is designed to work with a menu component that hands its trigger child the relevant props and ref. The menu remains responsible for opening and closing, positioning, focus management, and rendering menu items. Actions Menu Trigger Ui only renders the visual and accessible control.

```mermaid
sequenceDiagram
    participant Host as Actions Menu Host
    participant Trigger as Actions Menu Trigger Button
    participant Button as Shared Button
    participant User as User
    Host->>Trigger: Provide button props and ref
    Trigger->>Trigger: Resolve label, glyph, and classes
    Trigger->>Button: Render controlled button configuration
    Button-->>User: Display actions trigger
    User->>Button: Activate button
    Button-->>Host: Deliver forwarded button event
    Host-->>User: Open or manage the actions menu
```

The final menu-opening behavior is owned by the host. The trigger itself contains no event handler in the provided implementation and does not manage open state.

## Ref And Prop Forwarding

Ref forwarding is a core integration feature. The component accepts a ref for `HTMLButtonElement` and passes it to the shared `Button`. This enables a menu host to use the trigger as its actual DOM anchor rather than wrapping it in a second control.

All props remaining after `trigger`, `triggerAriaLabel`, and `triggerClassName` are spread onto `Button`. This preserves the shared button's standard capabilities, including button attributes and supported interaction props, while the module-owned values establish the trigger's baseline presentation.

Because the spread occurs before the explicit `ref`, `variant`, `size`, `aria-label`, `className`, and `leftIcon` values, those explicit values are authoritative for the trigger. Callers should use the module-specific props for the supported customization points instead of attempting to override the controlled values through pass-through props.

## Accessibility

The default ellipsis glyph is not sufficient as an accessible name by itself. The component therefore always supplies an `aria-label`, defaulting to `More actions`. Hosts should provide `triggerAriaLabel` when the action set has a more specific meaning, such as a record-specific or context-specific actions menu.

The ref is attached to the actual button, which supports menu integrations that need to return focus to the trigger or use it as the menu's positioning anchor. The component does not itself implement keyboard behavior or focus restoration; those responsibilities remain with the shared button and the menu host.

## Styling And Visual Consistency

The default presentation communicates a compact, secondary action control:

- `variant="outline"` supplies the shared outline-button semantics.
- `size="icon"` creates a square icon-oriented control.
- Flex alignment centers the glyph.
- ODS border and card tokens provide the default surface treatment.
- The hover background token communicates interactivity.
- `focus-visible:ring-0` removes the default visible ring from this component's class set; the consuming application should verify that its broader focus treatment remains sufficiently visible.

The default glyph uses the generated `Ellipsis01Icon` and the `text-ods-text-primary` token class. A custom glyph does not automatically inherit this class.

## State And Data Flow

Actions Menu Trigger Ui is stateless. It derives its output from props on each render and does not fetch data, subscribe to a service, or persist state.

```mermaid
flowchart LR
    Input["Host Props"] --> ResolveLabel["Resolve Aria Label"]
    Input --> ResolveGlyph["Resolve Glyph"]
    Input --> ResolveStyle["Resolve Trigger Classes"]
    Input --> PassThrough["Pass Through Button Props"]
    ResolveLabel --> Render["Rendered Button"]
    ResolveGlyph --> Render
    ResolveStyle --> Render
    PassThrough --> Render
    Ref["Host Ref"] --> Render
```

The only conditional decisions in the implementation are:

- Use `triggerAriaLabel` when supplied, otherwise use `More actions`.
- Use `trigger` when supplied, otherwise render the default ellipsis icon.
- Use `triggerClassName` when truthy, otherwise use the module default class list.

## Process Flow For Common Integrations

### Standard Trigger

```mermaid
flowchart TD
    Configure["Host Configures Menu"] --> RenderDefault["Render Trigger Without Overrides"]
    RenderDefault --> DefaultLabel["Use More Actions Label"]
    DefaultLabel --> DefaultGlyph["Use Ellipsis 01 Icon"]
    DefaultGlyph --> DefaultStyle["Use Outline Icon Button Styling"]
    DefaultStyle --> Ready["Trigger Ready For Menu Host"]
```

### Customized Trigger

```mermaid
flowchart TD
    ConfigureCustom["Host Provides Custom Trigger Props"] --> CustomLabel["Use Custom Aria Label When Provided"]
    CustomLabel --> CustomGlyph["Use Custom Trigger Node When Provided"]
    CustomGlyph --> CustomStyle["Use Custom Trigger Class Name When Provided"]
    CustomStyle --> ForwardProps["Forward Remaining Button Props And Ref"]
    ForwardProps --> CustomReady["Render Customized Trigger"]
```

### On-Demand Menu Compatibility

The source documentation describes this component as a standalone trigger so an on-demand actions menu can render the same button while its dropdown is loading. The trigger does not load the menu or know whether the menu is already mounted. That separation keeps the loading representation visually consistent without coupling the button to a particular menu-loading implementation.

```mermaid
flowchart LR
    Host["Menu Host"] --> TriggerOnDemand["Actions Menu Trigger Button"]
    Host --> Loader["On-Demand Menu Loader"]
    TriggerOnDemand --> StableSurface["Stable Trigger Surface"]
    Loader --> Dropdown["Actions Menu Dropdown"]
    StableSurface --> Dropdown
```

## Usage Pattern

The following example illustrates the supported contract without assuming a particular menu implementation:

```tsx
import { ActionsMenuTriggerButton } from '@flamingo-stack/openframe-frontend-core';

function RecordActionsTrigger() {
  return (
    <ActionsMenuTriggerButton
      triggerAriaLabel="Open record actions"
      title="More actions"
      onClick={() => {
        // The host menu opens here or handles the event through its trigger contract.
      }}
    />
  );
}
```

A host that provides a custom glyph or styling can use the module-specific props:

```tsx
<ActionsMenuTriggerButton
  triggerAriaLabel="Open device actions"
  trigger={<span aria-hidden="true">⋮</span>}
  triggerClassName="flex items-center justify-center rounded border border-ods-border bg-ods-card"
/>
```

The examples show the component contract only. Menu state, menu placement, action definitions, and action execution must be implemented by the consuming menu host.

## Design Constraints

- Do not pass `children` as the trigger content; `ActionsMenuTriggerProps` intentionally omits it.
- Use `triggerAriaLabel` to describe the actions available in the current context.
- Treat `triggerClassName` as a replacement for the default class list, not an additive class extension.
- Keep menu state and menu item behavior outside this module.
- Preserve the forwarded button ref when integrating with a menu that needs an anchor or focus-return target.
- When using a custom glyph, ensure it has suitable size and contrast because the module only applies the default icon styling to its own fallback glyph.

## Error And Edge-Case Considerations

The implementation has no explicit error state because it performs no asynchronous work and has no external data dependencies. Integration concerns are primarily contract-related:

- An empty or otherwise unsuitable custom `triggerAriaLabel` can make the control inaccessible even though an `aria-label` attribute is present.
- A custom class string can remove the default focus, hover, border, or alignment styling.
- A custom trigger node can be visually inconsistent if it does not provide its own size or accessible handling.
- Menu behavior will not occur unless the host attaches the appropriate event and trigger behavior through the forwarded props and ref.

## Testing Considerations

Tests for this module should verify the observable contract:

1. The component renders a button through the shared `Button` implementation.
2. The default accessible name is `More actions`.
3. A supplied `triggerAriaLabel` replaces the default label.
4. The default ellipsis glyph is used when `trigger` is absent.
5. A supplied `trigger` replaces the default glyph.
6. The default class list is used when `triggerClassName` is absent.
7. A supplied `triggerClassName` replaces the default class list.
8. The `outline` variant and `icon` size are applied.
9. Additional button props are forwarded.
10. A ref resolves to the underlying HTML button element.

## Summary

Actions Menu Trigger Ui is a small, reusable presentation boundary for actions menus. `ActionsMenuTriggerButton` provides a consistent outline icon button with an accessible default label, an ellipsis fallback glyph, configurable label and styling, and direct ref access to the underlying button. It deliberately leaves opening behavior, menu state, loading, positioning, and action execution to the consuming menu implementation while ensuring that different menu hosts can share the same trigger experience.
