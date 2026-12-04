# Product Demo Screen Loading

The Product Demo Screen Loading module defines the loading-time view used by the Product Demo Screen system while a product screen's code and fixture are being loaded. It currently provides a loading variant for the Devices screen, reusing the Devices screen view with its `loading` state rather than introducing a separate skeleton component.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application.

## Purpose And Scope

The Product Demo Screen Loading module has one focused responsibility:

- Map a product screen key to a lightweight loading component.
- Render the screen's own view in loading mode when that screen's lazy module has not arrived.
- Keep the loading map separate from the lazy screen loader registry.
- Avoid importing the screen implementation or its fixture into the loading path.

The separation preserves code-splitting boundaries: the Devices loading view is available without eagerly pulling in the full Devices screen module.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`screen-loading.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screen-loading.tsx)
- **Export:** `PRODUCT_SCREEN_LOADING`
- **Type relationship:** a partial record keyed by `ProductScreenKey`, with values of `ProductScreenComponent`

This module is not an application route or data-fetching service. It is a presentational registry used by the Product Demo Screen rendering flow.

## Architecture Overview

The Product Demo Screen system has two separate registries:

1. `PRODUCT_SCREEN_LOADERS` maps screen keys to lazy imports of complete screen modules.
2. `PRODUCT_SCREEN_LOADING` maps screen keys to lightweight loading views.

The loading registry imports `DevicesScreenView`, but does not import the complete Devices screen module or its fixture. This allows the full screen to remain in its own lazy chunk.

```mermaid
flowchart LR
    ProductScreen["Product Screen"] --> LoadingDecision["Loading Decision"]
    LoadingDecision -->|"Loading or screen unavailable"| LoadingRegistry["Product Screen Loading"]
    LoadingDecision -->|"Screen module loaded"| ScreenRegistry["Product Screen Loaders"]
    LoadingRegistry --> DevicesView["Devices Screen View"]
    DevicesView --> DevicesLoading["Devices View in Loading State"]
    ScreenRegistry --> DevicesModule["Devices Screen Module"]
    DevicesModule --> DevicesFixture["Devices Screen Fixture"]
```

## Core Export

### `PRODUCT_SCREEN_LOADING`

`PRODUCT_SCREEN_LOADING` is declared as:

```typescript
const PRODUCT_SCREEN_LOADING: Partial<Record<ProductScreenKey, ProductScreenComponent>>
```

Its partial shape is intentional. A screen may have a lazy loader without yet having a dedicated loading view. The available entry is:

| Screen Key | Loading Component | Loading Behavior |
| --- | --- | --- |
| `devices` | `DevicesScreenView` | Renders with `loading` enabled and forwards `compact` |

The component accepts the rendering context's `compact` value and returns the Devices view with `loading` set to `true`:

```tsx
({ compact = false }) => <DevicesScreenView compact={compact} loading />
```

The default ensures that the loading component remains usable when no compact presentation is requested.

## Runtime Rendering Flow

`ProductScreen` coordinates the loading state. It starts screen-code loading through `useScreenCode` and checks the loaded-screen registry. Until loading is complete, or when no screen component is available, it renders the screen-loading path inside `ProductScreenShell`.

```mermaid
flowchart TD
    Start["Product Screen Render"] --> Scope["Read Loading Scope"]
    Scope --> CodeLoad["Start or Continue Screen Code Loading"]
    CodeLoad --> Loaded["Screen Component Available?"]
    Loaded -->|"No"| LoadingLookup["Look Up Loading View"]
    Loaded -->|"Yes"| RenderScreen["Render Loaded Screen"]
    LoadingLookup --> DeviceMatch["Devices Loading Entry Exists?"]
    DeviceMatch -->|"Yes"| RenderLoading["Render Devices Screen View with Loading"]
    DeviceMatch -->|"No"| HoldFrame["Keep Product Screen Frame Box"]
    RenderLoading --> Shell["Product Screen Shell"]
    RenderScreen --> Shell
    HoldFrame --> Shell
```

### Loading Versus Loaded State

The loading view is not a generic page-level skeleton. It is the screen's own view configured for loading. For Devices, this means the same structural panel can establish the correct product-demo frame while its data and complete screen code are unavailable.

Once the screen module is present, `ProductScreen` renders the loaded screen component instead of the loading entry. The loading map therefore affects the transitional state only; it does not replace the loaded screen implementation.

## Devices Loading View

`DevicesScreenView` renders a full-height Devices surface and delegates the main content to `DevicesPanelView`. In loading mode, it passes `loading={true}` to that panel while retaining the Devices screen's normal layout decisions, including:

- Compact-mode column suppression.
- Table and grid layout configuration.
- The Devices panel surface and spacing.
- The demo fleet search row-size behavior.

This approach keeps the loading representation aligned with the eventual Devices screen rather than creating a visually unrelated placeholder.

```mermaid
sequenceDiagram
    participant PS as Product Screen
    participant SL as Screen Loading Registry
    participant DV as Devices Screen View
    participant DP as Devices Panel View

    PS->>SL: Request loading view for devices
    SL-->>PS: Return Devices Screen View wrapper
    PS->>DV: Pass compact and loading true
    DV->>DP: Render panel with loading state
    DP-->>DV: Render Devices loading surface
    DV-->>PS: Return loading view for the product frame
```

## Dependency Boundaries

### Product Screen Key

The registry is keyed by `ProductScreenKey`, which provides the screen-key contract shared by the Product Demo Screen system. The loading map is partial so that the key universe can grow independently from loading-view coverage.

### Product Screen Component

The value type is `ProductScreenComponent`, the component contract used by Product Demo screens. The Devices loading wrapper follows that contract by accepting the screen presentation props and forwarding the relevant `compact` setting.

### Devices Screen View

`DevicesScreenView` is the only direct screen-view dependency in this module. Importing the view instead of the full Devices screen keeps the loading path narrow and prevents the complete screen module and fixture from being loaded prematurely.

### Product Screen Loader Registry

`PRODUCT_SCREEN_LOADERS` remains responsible for lazy-loading complete screen modules such as Devices, Policies, Logs, Knowledge, Scripts, and other product-demo screens. `PRODUCT_SCREEN_LOADING` does not duplicate or alter those lazy imports.

## Code-Splitting And Performance

The module's import boundary is a key design constraint:

- The loading registry imports a view-only component.
- The complete screen module remains behind `PRODUCT_SCREEN_LOADERS`.
- Screen fixtures are not imported by the loading registry.
- The browser can display a stable loading surface while the screen-specific chunk is fetched.

```mermaid
flowchart TD
    Request["Product Demo Screen Requested"] --> LoadingChunk["Loading Registry and View Chunk"]
    Request --> LazyBoundary["Lazy Screen Boundary"]
    LoadingChunk --> ImmediateFrame["Immediate Product Frame"]
    LazyBoundary --> ScreenChunk["Complete Screen and Fixture Chunk"]
    ScreenChunk --> LoadedSurface["Loaded Product Screen"]
    ImmediateFrame --> Replace["Replace Loading View When Ready"]
    LoadedSurface --> Replace
```

## Behavior For Unmapped Screens

Because `PRODUCT_SCREEN_LOADING` is a partial record, callers must support a missing loading entry. The documented Product Screen behavior is to keep the frame's box when a screen has no loading entry yet. This gives newly registered screens a safe transitional layout while their dedicated loading view is added.

A missing entry does not mean that the screen has no lazy loader. Loader coverage and loading-view coverage are intentionally independent.

## Extension Guidelines

When adding a loading view for another product-demo screen:

1. Use the existing `ProductScreenKey` value.
2. Prefer importing that screen's view-only component rather than its complete screen module.
3. Render the view in its supported loading state when one exists.
4. Forward `compact` and any other presentation-only props required by `ProductScreenComponent`.
5. Keep fixtures and data-loading logic out of `screen-loading.tsx`.
6. Add the entry to `PRODUCT_SCREEN_LOADING` without changing `PRODUCT_SCREEN_LOADERS` unless the complete screen's lazy-loading behavior also needs to change.

If a screen has no view-level loading state, retaining the frame is preferable to inventing a second visual representation that can drift from the loaded screen.

## Operational Considerations

The module has no network calls, timers, persistent state, or error handling of its own. Loading, module caching, and screen replacement are controlled by the surrounding Product Demo Screen implementation. Troubleshooting should therefore distinguish between:

- A missing loading entry, which produces frame-only behavior.
- A failure to load the complete screen chunk.
- A loading-state problem inside the screen view or its panel.
- A fixture or data problem that occurs after the complete screen has loaded.

## Summary

Product Demo Screen Loading is a small but important boundary in the Product Demo Screen architecture. `PRODUCT_SCREEN_LOADING` supplies a screen-specific transitional view for Devices, while `PRODUCT_SCREEN_LOADERS` remains responsible for fetching complete screen modules. Reusing `DevicesScreenView` with `loading` enabled preserves layout fidelity, and keeping the two registries separate preserves lazy-chunk ownership and limits initial loading work.
