# Types Icons

The Types Icons module defines the shared prop contract for React SVG icon components in OpenFrame Frontend Core. It provides a small, reusable interface that standardizes optional CSS classes, numeric sizing, color overrides, and the native SVG attributes supported by React.

The module is type-only infrastructure: it does not render an icon, register an icon set, or perform runtime styling. Icon components elsewhere in the shared library can implement or extend `IconProps` to expose a consistent API while retaining the normal React SVG attribute surface.

## Purpose and Scope

Types Icons exists to provide one canonical shape for SVG icon component props. Its responsibilities are limited to:

- Reusing React's `SVGProps<SVGSVGElement>` type for standard SVG attributes and event handlers.
- Omitting `width` and `height` from the inherited props so icon sizing can be expressed through the module's `size` property.
- Allowing an optional `className` for CSS utility classes or component-specific styling.
- Allowing an optional numeric `size` for a component's width and height policy.
- Allowing an optional `color` override for icons that map color to SVG presentation attributes.

It intentionally does not define a default size, a default color, an SVG path, an icon registry, or a rendering implementation.

## Module Location and Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is:

[`src/types/icons.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/icons.ts)

The module contains one exported interface, `IconProps`.

## Architecture Overview

Types Icons sits at the boundary between React's SVG typing system and concrete icon components. Consumers provide the shared props to an icon component, and that component is responsible for translating the contract into an SVG element.

```mermaid
flowchart LR
    ReactTypes["React SVG Props"] --> IconProps["IconProps"]
    IconProps --> IconComponent["Concrete Icon Component"]
    IconComponent --> SvgElement["SVG Element"]
    Consumer["Application Consumer"] --> IconComponent
```

The interface is deliberately low-level. Higher-level icon behavior, such as icon selection, lazy loading, entity-specific imagery, or platform branding, belongs to the consuming component or to the relevant icon utility.

## Core API

### `IconProps`

`IconProps` extends `SVGProps<SVGSVGElement>` while omitting the inherited `width` and `height` properties.

```typescript
import type { SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  className?: string;
  size?: number;
  color?: string;
}
```

#### Inherited SVG Properties

Because `IconProps` derives from React's SVG prop type, an icon component can accept the standard SVG surface, including attributes and handlers such as:

- `aria-label`, `role`, and other accessibility attributes.
- `fill`, `stroke`, `strokeWidth`, `viewBox`, and related SVG attributes.
- `style`, `id`, `data-*`, and `aria-*` attributes.
- Pointer, mouse, keyboard, focus, and other React event handlers.
- Standard React `ref`-compatible attributes when the consuming component exposes them through its own component type.

The exact accepted attributes remain governed by the installed React type definitions.

#### `className`

`className` is an optional CSS class string. Consumers commonly use it to apply shared icon sizing, color, layout, focus, or state styles. The interface does not prescribe a class naming convention or merge behavior.

#### `size`

`size` is an optional number intended to provide a single logical dimension for an icon. A concrete icon component may apply it to both SVG dimensions, use it in a CSS style, or map it to a design-system size token.

`IconProps` does not assign a default value and does not enforce a minimum, maximum, or unit conversion. Components should document or implement those policies explicitly.

#### `color`

`color` is an optional string for a component-level color override. A concrete icon may pass it to the SVG `color` attribute, use it for `fill` or `stroke`, or ignore it when the icon has a fixed visual treatment. The interface does not constrain the string to a particular color format.

## Type Relationships

The relationship between the module's custom properties and the inherited React type can be summarized as follows:

```mermaid
classDiagram
    class SVGProps {
        <<React type>>
        +standard SVG attributes
        +React event handlers
        +width
        +height
    }
    class IconProps {
        +className optional
        +size number optional
        +color string optional
        -width omitted
        -height omitted
    }
    SVGProps <|-- IconProps
```

The `width` and `height` omission is an intentional design constraint. It prevents callers from supplying two independent dimensions through the shared contract and leaves `size` as the preferred component-level sizing input.

## Data Flow at Runtime

The interface itself is erased during compilation. Runtime behavior begins in the consuming icon component. A typical component receives `IconProps`, chooses defaults, and forwards selected properties to its SVG output.

```mermaid
flowchart TD
    Input["Caller supplies icon props"] --> TypeCheck["TypeScript checks IconProps"]
    TypeCheck --> Component["Icon component resolves defaults"]
    Component --> Attributes["Component maps className, size, color, and SVG props"]
    Attributes --> Render["React renders SVG"]
```

This means `size` and `color` have no runtime effect unless the consuming component reads them. Passing either property to a component that does not use it is a component-level behavior issue, not a failure of Types Icons.

## Component Interaction Pattern

A concrete icon component typically separates the shared contract from its fixed vector content. The example below is illustrative and shows the intended prop flow without defining an icon in this module.

```tsx
import type { IconProps } from 'openframe-frontend-core';

export function ExampleIcon({
  className,
  color,
  size = 16,
  ...svgProps
}: IconProps) {
  return (
    <svg
      {...svgProps}
      className={className}
      color={color}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden={svgProps['aria-label'] ? undefined : true}
    >
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z" fill="currentColor" />
    </svg>
  );
}
```

The import path in this example is representative of a package-level consumer. Applications should use the export path exposed by the installed `@flamingo-stack/openframe-frontend-core` version.

## Design Constraints

### One-Dimensional Sizing Contract

`width` and `height` are omitted from the inherited type, while `size` is numeric and singular. This encourages square icon usage and gives components one place to apply sizing defaults.

If an icon requires a non-square aspect ratio, that behavior should be expressed by the concrete component's own props or implementation rather than by changing the shared contract implicitly.

### Presentation Is Consumer-Owned

The interface describes inputs, not presentation semantics. It does not decide whether `color` controls `fill`, `stroke`, CSS `color`, or a theme token. Components should use a consistent policy within their icon family.

### SVG Compatibility Is Preserved

The interface does not replace React's SVG props. It narrows only the two independently sized dimensions and adds the shared icon conveniences. This keeps accessibility, testing hooks, event handlers, and SVG presentation attributes available to consumers.

## Usage Guidance

When defining a new SVG icon component:

1. Accept `IconProps` or a compatible extension of it.
2. Choose and document a default `size` if the component needs one.
3. Apply `size` consistently to the rendered SVG dimensions or the component's sizing mechanism.
4. Decide whether `color` should drive `currentColor`, `fill`, `stroke`, or a theme-specific value.
5. Forward supported SVG props instead of silently dropping accessibility and interaction attributes.
6. Preserve caller-provided `className` when composing additional classes.
7. Use an appropriate `viewBox` and ensure the vector content scales correctly with the selected size.
8. Add accessible naming through `aria-label` or surrounding semantic context when the icon conveys information.

## Testing Considerations

Types Icons has no runtime logic and therefore does not require behavioral tests by itself. Tests for consuming components should verify the contract's observable effects where relevant:

- The default size is applied when `size` is absent.
- A supplied `size` affects both rendered dimensions when the icon is intended to be square.
- A supplied `color` reaches the chosen SVG or CSS presentation mechanism.
- `className` is preserved alongside component-specific classes.
- SVG attributes such as `aria-label`, `data-testid`, and event handlers are forwarded as intended.
- The icon remains accessible when used as a meaningful visual label and hidden from assistive technology when purely decorative.

## Dependency and Integration Context

Types Icons depends directly on React's `SVGProps` type and is distributed as part of the shared OpenFrame Frontend Core library. It does not call APIs, access application state, subscribe to NATS, or depend on GraphQL data.

```mermaid
flowchart LR
    React["React type definitions"] --> SharedLibrary["OpenFrame Frontend Core"]
    SharedLibrary --> Frontend["OpenFrame Frontend application"]
    Frontend --> IconConsumers["Concrete icon consumers"]
    IconConsumers --> Browser["Rendered SVG output"]
```

The module is therefore a compile-time compatibility layer shared by presentation components rather than an independently executing feature.

## Maintenance Notes

Changes to `IconProps` affect every icon component that consumes the interface. Before modifying the contract, review:

- Whether removing or renaming a property would break public icon APIs.
- Whether a new property should be shared by all icons or remain component-specific.
- Whether changes preserve React SVG accessibility and event attributes.
- Whether the `width` and `height` omission still matches the sizing policy.
- Whether the published Frontend Core artifact and its consuming applications remain type-compatible.

The source implementation is intentionally small; its impact is broad because it establishes a common type boundary for the icon surface across the shared library.
