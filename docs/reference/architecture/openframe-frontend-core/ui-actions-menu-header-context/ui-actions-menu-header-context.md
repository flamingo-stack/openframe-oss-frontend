# Ui Actions Menu Header Context

The Ui Actions Menu Header Context module provides a small React context and hook for controls that can render both in a page title bar and inside an `ActionsMenu` header row. It communicates one piece of layout state: whether the current render is inside an actions-menu header.

The module belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the OpenFrame OSS Frontend application. Its deliberately narrow scope allows a control to adapt its presentation without importing the complete actions-menu dropdown implementation.

## Purpose

The Ui Actions Menu Header Context module solves a presentation problem created by responsive action menus:

- A control may normally render with its own border, radius, and height when placed in a page title bar.
- The same control may be placed in an actions-menu header, where the menu row supplies the outer border and rounding.
- The control needs a reliable way to remove its own framing only in that embedded position.

The module does not render a menu, manage menu items, perform navigation, or own responsive-breakpoint logic. It only exposes the current header-row placement as a boolean value.

## Architecture Overview

The module is intentionally a leaf-level context dependency. An actions-menu implementation establishes the context value, while reusable controls read it through the exported hook.

```mermaid
flowchart LR
    Menu["Actions Menu Header"] -->|"provides true"| Context["Actions Menu Header Context"]
    Context --> Hook["useIsInActionsMenuHeader"]
    Hook --> Control["Reusable Header Control"]
    Control --> Layout["Flush Embedded Presentation"]
```

### Runtime Ownership

The source file is part of the OpenFrame OSS Library rather than application-specific frontend code. The frontend application receives it through the pinned `@flamingo-stack/openframe-frontend-core` package dependency.

The published library source is documented in the verified source file: [actions-menu-header-context.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu-header-context.ts).

## Public API

### `ActionsMenuHeaderContext`

`ActionsMenuHeaderContext` is a React context created with a default value of `false`.

Its value represents placement, not menu state:

| Value | Meaning |
| --- | --- |
| `false` | The consumer is not known to be inside an actions-menu header row. |
| `true` | The consumer is rendered inside an actions-menu header row and may use flush embedded styling. |

The default value makes the hook safe to use outside a provider. A control rendered in an ordinary page title bar therefore receives `false` unless an ancestor explicitly supplies another value.

### `useIsInActionsMenuHeader`

```typescript
useIsInActionsMenuHeader(): boolean
```

The hook reads the nearest `ActionsMenuHeaderContext` value with React's `useContext` and returns it unchanged.

Because the return value is a boolean, consumers can use it directly for conditional classes or component variants without translating menu state into another representation.

## Component Relationships

The module sits between the actions-menu header and reusable controls that can appear in more than one layout surface.

```mermaid
flowchart TD
    Provider["Actions Menu Header Provider"] --> State["Boolean Placement State"]
    State --> Reader["useIsInActionsMenuHeader"]
    Reader --> Variant["Control Style Variant"]
    Variant --> Normal["Normal Title Bar Frame"]
    Variant --> Flush["Flush Menu Header Frame"]
```

The provider and menu rendering remain outside this module. This separation keeps the context mechanism reusable and avoids coupling every control that reads the hook to the full dropdown stack.

## Rendering Flow

The expected render flow is:

1. An actions-menu header establishes the context value as `true` for its header subtree.
2. A reusable control calls `useIsInActionsMenuHeader` during render.
3. The hook returns the nearest context value.
4. The control selects its embedded, flush presentation when the value is `true`.
5. The same control selects its normal framing when the value is `false`.

```mermaid
sequenceDiagram
    participant Header as Actions Menu Header
    participant React as React Context
    participant Control as Reusable Control
    Header->>React: Provide header placement as true
    React-->>Control: Resolve useIsInActionsMenuHeader()
    Control->>Control: Select flush embedded styles
    Header-->>React: Render outside menu with default placement
    React-->>Control: Resolve header placement as false
    Control->>Control: Select normal title bar styles
```

## Styling Contract

The source documentation describes the actions-menu header as the framing surface. Controls adapted through this context should follow that contract when the hook returns `true`:

- Remove the control's independent border.
- Remove the control's independent corner radius.
- Use the menu header's fixed 40px row height rather than introducing a second frame.
- Preserve the inner 4px padding.
- Preserve any segment gap and segment-level radius required by the control.
- Allow the menu row to provide the outer border and rounding.

When the hook returns `false`, the control should retain its ordinary title-bar presentation. The context therefore changes framing only; it does not change the control's business behavior, labels, selection state, or event handlers.

## Data And State Flow

The module has no network, storage, or asynchronous state. Its only data flow is a synchronous React context lookup.

```mermaid
flowchart LR
    Default["Default false"] --> Lookup["React useContext Lookup"]
    ProviderValue["Nearest Provider Value"] --> Lookup
    Lookup --> Boolean["Boolean Result"]
    Boolean --> Consumer["Conditional Control Styling"]
```

If no provider is present, React returns the context's default `false` value. If nested providers are present, the nearest provider determines the result, following standard React context semantics.

## Bundle And Dependency Design

The context has a deliberately small dependency surface:

- React `createContext` creates the context.
- React `useContext` reads the context.
- No dropdown primitives, menu-item components, styling utilities, routing APIs, or data clients are imported.

Keeping the context in its own module prevents a control that only needs placement awareness from pulling the complete actions-menu dropdown stack into its bundle. This is especially useful when the control is rendered in regular page layouts where the menu itself is not otherwise needed.

## Usage Guidance

### Reading Placement State

A component can branch on the hook result and apply its existing normal or embedded variant.

```tsx
import { useIsInActionsMenuHeader } from '@flamingo-stack/openframe-frontend-core'

export function HeaderAwareControl() {
  const inActionsMenuHeader = useIsInActionsMenuHeader()
  const variant = inActionsMenuHeader ? 'flush' : 'framed'

  return <Control variant={variant} />
}
```

The example shows the state contract only. The concrete `Control` component and its styling API belong to the consuming feature and are not defined by this module.

### Providing Placement State

The actions-menu header should provide `true` around the controls that need to adapt. Ordinary page title bars should either omit the provider or provide `false`.

```tsx
<ActionsMenuHeaderContext.Provider value={true}>
  <HeaderAwareControl />
</ActionsMenuHeaderContext.Provider>
```

The provider should be scoped to the header subtree rather than placed globally. A narrow scope prevents unrelated controls elsewhere in the application from accidentally adopting menu-header framing.

## Accessibility Considerations

The module does not create interactive elements or alter keyboard behavior. Accessibility remains the responsibility of the consuming control and the actions-menu implementation.

When adapting a control for the flush variant, maintain the following properties:

- Keep the control's accessible name and role unchanged.
- Preserve visible and keyboard focus indicators.
- Do not use the context value as a substitute for disabled, expanded, selected, or busy state.
- Ensure the menu's own focus management remains responsible for menu navigation.

## Error Handling And Edge Cases

There are no explicit error paths in the hook. The main behavior for unusual placement cases follows React context rules:

- **No provider:** returns `false`.
- **Provider with `false`:** returns `false` and keeps normal framing.
- **Provider with `true`:** returns `true` and enables the embedded presentation.
- **Nested providers:** the nearest provider wins.
- **Provider value changes:** consumers re-render according to normal React context update behavior.

The hook does not validate whether the provider is physically located in a particular menu component. The boolean is a layout contract established by the provider.

## Testing Considerations

Tests for consumers should verify both layout modes:

1. Render the control without a provider and confirm the normal framed variant.
2. Render the control under a provider with `value={true}` and confirm the flush variant.
3. Render under `value={false}` when the consumer exposes an explicit provider boundary.
4. Verify that functional behavior, accessible naming, and focus behavior remain unchanged across variants.
5. If nested providers are relevant, verify that the nearest provider controls the result.

The context module itself is a thin wrapper around React primitives, so most meaningful tests belong with the controls that use the hook and with the actions-menu header that supplies the value.

## Maintenance Notes

When changing this module:

- Preserve `false` as the default so existing consumers remain safe outside an actions-menu header.
- Keep the return type boolean; consumers rely on a simple placement predicate.
- Avoid importing the full actions-menu implementation into this file.
- Keep the context scoped to presentation placement rather than adding menu commands or interaction state.
- Update consumer tests when changing the styling contract or provider boundary.

## Summary

Ui Actions Menu Header Context is a focused presentation-context module. `ActionsMenuHeaderContext` stores whether a subtree is in an actions-menu header, and `useIsInActionsMenuHeader` exposes that value to reusable controls. The default is `false`, the context has no asynchronous or external dependencies, and the main architectural benefit is keeping layout adaptation separate from the complete actions-menu dropdown stack.
