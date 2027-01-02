# Icons Types

The Icons Types module defines the shared TypeScript contract for SVG-based icon components in the OpenFrame frontend. It contains one public interface, `IconProps`, supplied by the OpenFrame OSS Library and consumed by frontend applications through the `@flamingo-stack/openframe-frontend-core` package.

The module is intentionally small: it does not render icons, select an icon library, or provide icon assets. Instead, it standardizes the props that icon components may accept while preserving the native React SVG property model.

## Module Overview

| Item | Details |
| --- | --- |
| Owning package | `@flamingo-stack/openframe-frontend-core` |
| Source module | `openframe-frontend-core/src/types/icons.ts` |
| Public type | `IconProps` |
| Implementation language | TypeScript |
| Runtime behavior | None; the module exports a type-only contract |
| Primary consumer | OpenFrame frontend applications |
| Dependency | React `SVGProps` for `SVGSVGElement` |

The source implementation is maintained in the [OpenFrame OSS Library icons type definition](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/icons.ts).

## Architecture Overview

Icons Types sits at the boundary between React's native SVG properties and application-specific icon conventions. The shared interface is published by the frontend core library and imported by icon components elsewhere in the consuming application.

```mermaid
flowchart LR
    ReactTypes["React SVGProps<SVGSVGElement>"] --> IconProps["IconProps"]
    IconProps --> IconComponents["SVG Icon Components"]
    CorePackage["OpenFrame Frontend Core Package"] --> IconProps
    FrontendApp["OpenFrame Frontend Application"] --> CorePackage
    FrontendApp --> IconComponents
```

The module has no child modules in the supplied module tree. Its only core component is `IconProps`.

## Core Component: IconProps

`IconProps` is an interface for props accepted by an SVG icon component.

```typescript
import type { SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  className?: string;
  size?: number;
  color?: string;
}
```

### Inherited SVG Properties

The interface extends `SVGProps<SVGSVGElement>`, so an icon component can retain the standard React and SVG attribute surface, including properties such as event handlers, accessibility attributes, identifiers, inline styles, and SVG presentation attributes.

The inheritance is wrapped in `Omit<...>` to remove `width` and `height` from the inherited contract. This prevents those two dimensions from being supplied through the native SVG prop names in the type definition and leaves `size` as the module's shared dimension-oriented prop.

### Icon-Specific Properties

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `className` | `string` | Yes | Adds a CSS class name to the rendered icon when the consuming component forwards it. |
| `size` | `number` | Yes | Provides a numeric size convention for an icon component. The interface does not define a default or conversion strategy. |
| `color` | `string` | Yes | Provides a color value for an icon component. The interface does not prescribe whether it is applied to a fill, stroke, CSS property, or another rendering mechanism. |

`className` is explicitly listed even though React SVG props also expose class-related typing. Its presence documents the common icon-component surface directly and gives consumers a stable, easy-to-discover property name.

## Type Composition

The effective contract is composed in three layers:

```mermaid
flowchart TD
    NativeProps["React SVG props for SVGSVGElement"] --> RemoveDimensions["Remove width and height"]
    RemoveDimensions --> SharedProps["Shared SVG icon props"]
    SharedProps --> AddClassName["Add className"]
    AddClassName --> AddSize["Add size"]
    AddSize --> AddColor["Add color"]
    AddColor --> IconPropsNode["IconProps"]
```

This composition preserves broad SVG compatibility without allowing the module to define a second, incompatible SVG attribute model.

## Component Interaction

The interface participates in icon rendering through the consuming component. `IconProps` itself does not create an SVG element or decide how values are applied. A component may use the contract to accept native SVG props, interpret `size`, interpret `color`, and forward supported attributes to its SVG output.

```mermaid
sequenceDiagram
    participant Consumer as "Icon component consumer"
    participant Component as "SVG icon component"
    participant Contract as "IconProps"
    participant Browser as "Browser SVG renderer"
    Consumer->>Component: Pass icon props
    Component->>Contract: Type-check props during compilation
    Component->>Component: Interpret component-specific size and color behavior
    Component->>Browser: Render SVG attributes and paths
```

The sequence describes the type boundary rather than a runtime call to `IconProps`. Interfaces are erased from the emitted JavaScript, so the contract affects development and compilation but does not execute in the browser.

## Data Flow

The data flow for an icon prop begins with a caller and ends at the consuming component's SVG output. The exact mapping of `size`, `color`, and inherited properties is component-specific and is not defined by this module.

```mermaid
flowchart LR
    Caller["Application caller"] --> PropsObject["Icon props object"]
    PropsObject --> TypeCheck["TypeScript IconProps check"]
    TypeCheck --> ComponentLogic["Icon component logic"]
    ComponentLogic --> SvgOutput["SVG output"]
    SvgOutput --> VisualIcon["Rendered icon"]
```

### Data Flow Guarantees

The module guarantees the following at the type level:

- A value typed as `IconProps` can contain React SVG properties for an `SVGSVGElement`, except for `width` and `height`.
- `className`, `size`, and `color` are recognized optional properties.
- No property is required by the interface.
- No default value, validation rule, accessibility policy, or rendering behavior is encoded.

## Usage Contract

An icon component can use `IconProps` as its public props type. The following example shows the contract boundary without assuming a particular icon implementation or rendering convention:

```typescript
import type { IconProps } from '@flamingo-stack/openframe-frontend-core';

type IconComponent = (props: IconProps) => unknown;

const acceptsIconProps: IconComponent = (props) => {
  const { className, color, size } = props;

  // The component decides how these values are applied to its SVG output.
  return { className, color, size };
};
```

When implementing a concrete icon component, the implementation should define how `size` and `color` map to SVG attributes or styles. It should also decide which inherited SVG props are forwarded. Those decisions belong to the concrete component, not to Icons Types.

## Dependency and Packaging Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The dependency is pinned through a package preview version in the repository's frontend dependency graph. Icons Types therefore acts as a shared library contract rather than an application-local definition.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["@flamingo-stack/openframe-frontend-core"]
    CorePackage --> IconsModule["Icons Types module"]
    IconsModule --> React["React SVG type definitions"]
    Frontend --> Consumers["Concrete icon consumers"]
    Consumers --> IconsModule
```

The module does not publish a separate artifact and has no independently documented runtime endpoint, storage boundary, or network interaction.

## Design Considerations

### Dimension Control

`width` and `height` are omitted from the inherited SVG props. Consumers should use the component's `size` convention when the concrete icon supports it. Because `size` is optional and numeric, the interface does not enforce a particular default size or unit conversion.

### Color Semantics

`color` is represented as a string to allow the consuming component to accept a CSS-compatible or application-defined color value. Icons Types does not require a specific SVG strategy such as `fill`, `stroke`, `currentColor`, or inline style.

### Native SVG Compatibility

Extending `SVGProps<SVGSVGElement>` keeps the contract aligned with React's SVG typing. This avoids restricting icon components to only the three shared properties and allows consumers to use standard SVG and React attributes where the concrete component forwards them.

### Accessibility

Because the interface inherits React SVG properties, consumers can type standard accessibility-related SVG props. The interface does not make any accessibility property mandatory. Individual icon components and their callers remain responsible for choosing an appropriate accessible name, hidden state, or surrounding label.

## Maintenance Guidance

Changes to `IconProps` affect every consumer that imports the shared type. Before changing the contract:

1. Check concrete icon components for reliance on `size`, `color`, or `className`.
2. Preserve the relationship with `SVGProps<SVGSVGElement>` unless a deliberate compatibility change is intended.
3. Reconsider the implications of adding `width` or `height`, because their omission is the current dimension policy.
4. Keep rendering behavior out of the shared type unless the behavior is truly common to all icon consumers.
5. Validate the OpenFrame OSS Library package and the consuming frontend together when changing exported props.

## Summary

Icons Types provides a single, reusable `IconProps` interface. It combines React's SVG prop contract with optional `className`, `size`, and `color` properties, while excluding `width` and `height` from the inherited type. The result is a lightweight compile-time boundary that lets OpenFrame icon components share a consistent API without coupling the shared type to a specific icon renderer or asset library.
