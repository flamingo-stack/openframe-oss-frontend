# Product Demo Registry

The Product Demo Registry is the lazy-loading boundary for the product-demo experience in `@flamingo-stack/openframe-frontend-core`. It maps every supported `ProductScreenKey` to an asynchronous loader for that screen's default `ProductScreenComponent`.

The registry keeps screen implementations out of the initial bundle. Each screen is loaded through a separate dynamic import, allowing the host application to request only the demonstration view it needs. The registry is defined in the shared OpenFrame frontend library and is consumed at runtime by applications such as `apps/web` in this repository.

## Module Scope

The module contains one exported value:

| Symbol | Role |
| --- | --- |
| `PRODUCT_SCREEN_LOADERS` | A type-safe record from `ProductScreenKey` values to asynchronous screen loaders. |

The implementation is maintained in the [Product Demo Registry source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/registry.ts).

## Architectural Role

The Product Demo Registry sits between screen selection and screen rendering. Screen keys and component contracts define what can be requested; the registry defines how the corresponding implementation is loaded; individual screen modules provide the actual demonstration views.

```mermaid
flowchart LR
    HostApp["Host Application"] --> ScreenSelection["Product Screen Selection"]
    ScreenSelection --> Registry["PRODUCT_SCREEN_LOADERS"]
    Registry --> Loader["Asynchronous Screen Loader"]
    Loader --> ScreenModule["Product Demo Screen Module"]
    ScreenModule --> ScreenComponent["Product Screen Component"]
    ScreenComponent --> Fixture["Product Demo Fixture"]
```

The registry does not render screens itself and does not contain screen-specific presentation logic. Its responsibility is to provide a stable, type-checked lookup table for loading those implementations.

## Dependencies And Contracts

### Product Screen Keys

`ProductScreenKey` is imported from the sibling `screen-keys` module. It is the key space for the registry. Because `PRODUCT_SCREEN_LOADERS` is declared as `Record<ProductScreenKey, ProductScreenLoader>`, TypeScript checks that every supported key has a loader and that no loader has an invalid key.

This makes the registry an explicit completeness contract: adding a new product screen key requires adding its loader here before the library can compile successfully.

### Product Screen Component

`ProductScreenComponent` is imported from the sibling `types` module. Every loader must resolve to an object with a `default` export whose value satisfies that component contract:

```typescript
type ProductScreenLoader = () => Promise<{
  default: ProductScreenComponent
}>;
```

The contract is intentionally narrow. The registry does not prescribe how a screen obtains data or presents its fixture; it only requires that the dynamically imported module expose a compatible default component.

### Screen Modules

The loader targets are the product-demo screen modules listed in the registry. Their implementations are maintained by the shared frontend library and include views for remote sessions, software updates, devices, policies, cloud tenants, tickets, logs, knowledge, and scripts.

The source comment documents the intended composition: each screen is the product's own view rendered with a fixture from the product-demo fixture set. The registry therefore connects reusable product views with deterministic demonstration data without duplicating that screen logic in the host application.

## Registered Screens

The following table is the complete mapping in `PRODUCT_SCREEN_LOADERS`.

| Product Screen Key | Dynamic Import Target | Demonstration Area |
| --- | --- | --- |
| `remote-session` | `./screens/remote-session` | Remote session experience |
| `software-update` | `./screens/software-update` | Software update experience |
| `devices` | `./screens/devices` | Device management experience |
| `policies` | `./screens/policies` | Policy management experience |
| `cloud-tenants` | `./screens/cloud-tenants` | Cloud tenant experience |
| `tickets-board` | `./screens/tickets-board` | Ticket board experience |
| `logs` | `./screens/logs` | Log viewing experience |
| `knowledge` | `./screens/knowledge` | Knowledge experience |
| `scripts` | `./screens/scripts` | Script management experience |

The import paths are relative to the registry source file. Each import is expressed as a function rather than executed while the registry module is initialized.

## Loading Flow

A typical loading sequence is:

```mermaid
sequenceDiagram
    participant App as Host Application
    participant Registry as Product Demo Registry
    participant Bundler as Module Bundler
    participant Screen as Screen Module
    App->>Registry: Select a ProductScreenKey
    Registry-->>App: Return the matching loader
    App->>Bundler: Invoke the loader
    Bundler->>Screen: Fetch the screen chunk
    Screen-->>Bundler: Resolve the default component
    Bundler-->>App: Return the module namespace
    App->>App: Render the ProductScreenComponent
```

1. The host application chooses a valid `ProductScreenKey`.
2. It looks up the matching entry in `PRODUCT_SCREEN_LOADERS`.
3. It invokes the loader function.
4. The bundler resolves the corresponding dynamic import and loads that screen's chunk.
5. The module resolves with a `default` export implementing `ProductScreenComponent`.
6. The host application renders the resolved component.

The registry itself does not define the selection mechanism, loading state, error boundary, or rendering wrapper. Those concerns belong to the caller and to the surrounding product-demo modules.

## Code Splitting Behavior

Each registry entry uses a dynamic `import()` expression. This gives the build system a natural code-splitting boundary and follows the module's documented one-chunk-per-screen design.

This arrangement provides several practical properties:

- The initial product-demo bundle does not need to eagerly include every screen implementation.
- A screen is fetched when its loader is invoked.
- Screen implementations remain independently maintainable.
- The registry remains small and declarative.
- The key-to-loader relationship is visible in one place.

The exact chunk names, caching policy, preload strategy, and failure behavior are determined by the consuming application's bundler and runtime integration; they are not configured by this module.

## Type Safety And Completeness

The registry uses two complementary compile-time checks:

1. `Record<ProductScreenKey, ProductScreenLoader>` requires a loader for every valid screen key.
2. `ProductScreenLoader` requires each imported module to expose a compatible default component.

Consequently, a change to the product-demo screen catalog should be treated as a coordinated change across the screen-key definitions, the registry, and the target screen module. A missing registry entry should fail type checking rather than silently producing an unavailable screen at runtime.

## Extension Procedure

To add a new product-demo screen:

1. Define or extend the valid key in the product-demo screen-key module.
2. Implement the screen module with a default export compatible with `ProductScreenComponent`.
3. Add a matching property to `PRODUCT_SCREEN_LOADERS`.
4. Use a relative dynamic import path that points to the new screen module.
5. Run the library's type checking and product-demo tests.
6. Verify that the consuming application can invoke the loader and render the resolved component.

For a screen removal, reverse the process: remove its registry entry only after the key and its consumers have been removed or migrated. Because the registry is a complete record, leaving the key in place without a loader should be surfaced by compilation.

## Operational Considerations

### Loading States

Invoking a loader returns a promise. The caller must provide the loading experience while that promise is pending. The module tree includes a separate Product Demo Screen Loading module, but the registry does not import or apply that loading configuration itself.

### Errors

Dynamic import failures are promise rejections. The host application is responsible for handling network failures, unavailable chunks, and module evaluation errors. The registry does not catch or transform loader errors.

### Fixture Isolation

The registry points to screen modules, while the shared product-demo implementation supplies fixture-backed demonstrations. Keeping those concerns separate allows screen presentation to remain aligned with the product UI while demo data remains controlled for repeatable showcases and tests.

### Versioning

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library through the pinned package URL recorded in the repository ecosystem metadata. Changes to the registry source therefore arrive through the shared library artifact rather than through a local implementation in this repository.

## Relationship To Nearby Product Demo Modules

The Product Demo Registry is part of a larger product-demo subsystem in the shared frontend library:

- The Product Demo Screen Keys module defines the supported key values and their display metadata.
- The Product Demo Types module defines the `ProductScreenComponent` contract.
- The Product Demo Screens module contains the dynamically imported screen implementations.
- The Product Demo Screen Loading module contains loading-related configuration used by the surrounding experience.
- The Product Demo Product Screen module provides the common product-screen composition used by screen views.
- The Product Demo Cast module supplies demonstration identities and organization context where required by a screen.

These relationships are architectural boundaries inferred from the named components and the registry's imports. The registry directly imports only the screen-key type and product-screen component type; the other modules participate through the loaded screen implementations or through the consuming product-demo flow.

## Testing And Maintenance Guidance

Changes to this module should be checked against the following invariants:

- Every valid `ProductScreenKey` has exactly one loader.
- Every loader points to the intended relative screen module.
- Every target module has a compatible default export.
- Loader functions remain lazy and are not replaced with eager imports.
- The mapping remains readable enough to audit during screen additions or removals.
- The host application's loading and error states still cover the promise returned by each loader.

The registry has no own state, network calls, or side effects beyond resolving a requested dynamic import. Tests should therefore focus on mapping completeness, import targets, default-export compatibility, and integration with the component that consumes the loader result.

## Summary

The Product Demo Registry is a small but important integration point. It converts a type-safe product screen key into a lazy, independently bundled screen component. Its `Record` declaration makes the screen catalog complete at compile time, while its dynamic imports keep the product-demo experience modular and reduce unnecessary initial loading.
