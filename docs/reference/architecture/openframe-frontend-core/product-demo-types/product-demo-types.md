# Product Demo Types

The Product Demo Types module defines the shared TypeScript contract for product-demo screens. It is a small, type-only boundary in the OpenFrame frontend core library: screen implementations receive a compact-rendering hint, while the registry can treat every screen as a component with the same props shape.

The module is implemented in [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/types.ts) in the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend consumes that artifact through the pinned package-preview version recorded for the application.

## Purpose and Scope

Product Demo Types is a contract module rather than a rendered UI feature. It establishes:

- `ProductScreenViewProps`, the props accepted by every product-demo screen.
- `ProductScreenComponent`, the component type used for registry entries and screen loaders.
- A stable hand-off between product-demo orchestration and individual screen implementations.

The module does not fetch data, select routes, render a screen, manage state, or define the available screen keys. Those responsibilities belong to the surrounding product-demo modules, including the screen registry, screen-key definitions, loading configuration, screen implementations, and product-screen container.

## Module Position in the Product Demo System

The type contract sits between the screen registry and concrete screens. The registry can load or select a screen without knowing its implementation details, and the selected screen can rely on the same optional `compact` input.

```mermaid
flowchart LR
    Registry["Product Demo Registry"] -->|"selects a screen component"| Contract["Product Demo Types"]
    Contract -->|"ProductScreenComponent"| Screen["Product Demo Screen"]
    Screen -->|"renders inside"| Container["Product Demo Product Screen"]
    Keys["Product Demo Screen Keys"] -->|"identifies screen"| Registry
    Loading["Product Demo Screen Loading"] -->|"supports loading state"| Container
```

The contract is supplied by the shared library and consumed by the frontend application. The application does not need to duplicate the interface in each screen module.

```mermaid
flowchart TD
    Library["OpenFrame Frontend Core Library"] -->|"exports shared types"| App["OpenFrame OSS Frontend"]
    App -->|"uses in product-demo assembly"| Registry["Registry and Screen Loaders"]
    Registry -->|"passes compact hint"| View["Product Screen View"]
```

## Core Types

### `ProductScreenViewProps`

`ProductScreenViewProps` is the props interface for a product-demo screen view.

```typescript
export interface ProductScreenViewProps {
  compact?: boolean;
}
```

The `compact` property is optional. When provided, it indicates that the screen should use a narrower presentation, such as fewer columns or hidden secondary panels. Because the property is optional, a screen can support the default presentation without requiring callers to pass a value.

The interface intentionally contains only presentation context. It does not prescribe screen data, event handlers, navigation callbacks, or loading state. Screen-specific inputs remain the responsibility of the screen implementation and its surrounding composition layer.

### `ProductScreenComponent`

`ProductScreenComponent` is a React component type alias parameterized by `ProductScreenViewProps`.

```typescript
export type ProductScreenComponent = ComponentType<ProductScreenViewProps>;
```

This alias allows a registry or loader map to represent heterogeneous screen implementations with one common type. Each implementation may be a function component or another React component type accepted by `ComponentType`, provided that it accepts the shared props contract.

## Rendering Contract

A product-demo screen follows this conceptual flow:

```mermaid
flowchart TD
    Start["Product Demo Request"] --> Identify["Identify Screen"]
    Identify --> Load["Resolve Screen Component"]
    Load --> Props["Build ProductScreenViewProps"]
    Props --> Compact{{"Compact mode?"}}
    Compact -->|"yes"| Narrow["Render narrow view"]
    Compact -->|"no or omitted"| Standard["Render standard view"]
    Narrow --> Complete["Screen output"]
    Standard --> Complete
```

The type module participates at the component boundary represented by `Build ProductScreenViewProps` and `Resolve Screen Component`. It does not itself perform identification, loading, or rendering.

## Component Interaction

The registry-facing interaction can be summarized as follows:

```mermaid
sequenceDiagram
    participant Host as Product Demo Host
    participant Registry as Product Demo Registry
    participant View as Product Screen Component
    Host->>Registry: Request a product-demo screen
    Registry-->>Host: Resolve a ProductScreenComponent
    Host->>View: Render with optional compact prop
    View-->>Host: Render screen-specific product view
```

The important invariant is that the host can invoke every registered view through the same props shape. A screen that does not need compact behavior can ignore the optional property, while a responsive screen can use it to reduce its layout.

## API Reference

### `ProductScreenViewProps.compact`

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `compact` | `boolean` | No | Requests the narrow screen presentation, described by the source contract as fewer columns and hidden secondary panels. |

No default value is assigned by this module. Consumers determine whether the property is omitted, set to `true`, or set to `false`.

### `ProductScreenComponent`

| Item | Definition |
| --- | --- |
| Type | `ComponentType<ProductScreenViewProps>` |
| Input | A React component receiving optional `compact` props |
| Role | Common type for product-demo screen implementations and registry entries |

## Usage Pattern

A concrete screen can implement the contract with a function component:

```typescript
import type {
  ProductScreenComponent,
  ProductScreenViewProps,
} from '@flamingo-stack/openframe-frontend-core';

const ExampleScreen: ProductScreenComponent = ({ compact }) => {
  const columns = compact ? 1 : 3;

  return renderProductView({
    columns,
    showSecondaryPanels: !compact,
  });
};
```

A registry can then store the component under a screen key without introducing a screen-specific prop type:

```typescript
const screenLoaders: Record<string, () => Promise<ProductScreenComponent>> = {
  example: async () => ExampleScreen,
};
```

The exact registry shape and loading strategy are outside this module. The examples show the intended type relationship: the registry deals in `ProductScreenComponent` values, and each view consumes `ProductScreenViewProps`.

## Design Characteristics

### Small, Shared Boundary

The module keeps the cross-screen contract deliberately narrow. This limits coupling between the product-demo shell and individual views and allows screen implementations to evolve their internal data and layout independently.

### Optional Presentation Hint

`compact` is optional because compact rendering is a mode, not required screen data. Callers can preserve the normal view by omitting the property, while containers that need a constrained layout can opt in explicitly.

### Type-Only Responsibility

The file imports `ComponentType` as a type and defines only TypeScript declarations. It has no runtime side effects and does not add a rendered component, network request, or state store to the application bundle.

### Registry Compatibility

The component alias gives registry code a single vocabulary for all product-demo screens. This is especially useful when screens are loaded dynamically or when multiple screen implementations are assembled behind one product-demo surface.

## Dependencies and Consumers

The module has one direct source-level dependency:

- React's `ComponentType`, imported as a type.

At the artifact level, the OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core`. The Product Demo Types module is part of that library artifact and is therefore available to application code that assembles product-demo screens.

The surrounding product-demo area contains the following conceptual consumers and collaborators:

- **Product Demo Registry**: maps or loads screen implementations.
- **Product Demo Screen Keys**: identifies supported screen variants and their labels.
- **Product Demo Screen Loading**: supplies loading behavior for screen transitions.
- **Product Demo Screens**: provides concrete views such as devices, tickets, logs, policies, software updates, and remote sessions.
- **Product Demo Product Screen**: provides the higher-level product-screen composition surface.
- **Product Demo Cast**: supplies demo-specific people and organization context where a screen needs representative actors.

These modules are listed here as architectural neighbors only; this document does not assume documentation files for them exist.

## Runtime and Error Considerations

Because the module contains declarations only, it cannot validate runtime props or prevent a caller from passing an incorrect JavaScript value after compilation. Runtime behavior is determined by the consuming screen.

Implementations should treat `compact` as a layout hint:

- `true` should select the screen's narrow presentation.
- `false` should select the normal presentation when the implementation distinguishes the two values.
- `undefined` should normally behave like the default presentation unless the screen documents another policy.

The shared contract does not require a particular visual layout, breakpoint strategy, accessibility behavior, or data model. Those concerns remain local to each screen and its composition layer.

## Maintenance Guidance

When changing this module:

1. Preserve the optional nature of `compact` unless all screen callers can be migrated together.
2. Prefer adding a broadly applicable presentation concern only when every product-demo screen can support it.
3. Keep screen-specific data out of the shared props interface; pass it through screen-specific composition or fixtures instead.
4. Update registry and screen implementations when changing `ProductScreenComponent` because the alias defines the common type accepted by those integrations.
5. Validate both standard and compact presentations in the concrete screens that consume the contract.

## Summary

Product Demo Types is the shared compile-time contract for product-demo views. `ProductScreenViewProps` communicates the optional compact presentation mode, and `ProductScreenComponent` gives registries and loaders a consistent React component type. The module intentionally remains independent of routing, data fetching, loading UI, and screen-specific behavior, making it a stable boundary for the broader product-demo system.
