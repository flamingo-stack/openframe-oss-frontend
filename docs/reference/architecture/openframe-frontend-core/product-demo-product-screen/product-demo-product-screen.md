# Product Demo Product Screen

The Product Demo Product Screen module provides the lazy-loaded viewport used to present one of the product-demo application screens. It combines a stable loading experience, registry-driven screen selection, responsive scaling, accessibility metadata, and a shared visual frame. The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

Source implementation: [`product-screen.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/product-screen.tsx).

## Purpose And Scope

`ProductScreen` is the public entry point. Given a `ProductScreenKey`, it:

- Starts downloading the selected screen only after the component is mounted outside a loading scope.
- Reuses a screen component after it has arrived, including when the same screen is shown again during the page lifetime.
- Keeps the loading view in the same frame while code is downloaded, avoiding a loading-state teardown and remount.
- Renders either a full or compact screen variant.
- Supplies a registry label, a stable height, and a screen-specific layout width to `ProductScreenFrame`.
- Lets the frame scale wide product layouts into narrower host cards without forcing those screens into an unreadable narrow layout.

The module does not fetch business data itself. Its responsibility is screen selection, code loading, presentation framing, and loading coordination. The individual screen modules provide the fixture-backed product views.

## Module Architecture

The module has a small orchestration layer around two registries and a shared frame. The registry maps keys to dynamic imports; the loading registry provides an optional screen-specific placeholder; and the frame owns measurement, scaling, clipping, and presentation semantics.

```mermaid
flowchart LR
    Host["Product Demo Host"] --> ProductScreen["ProductScreen"]
    ProductScreen --> LoadingScope["Loading Scope"]
    ProductScreen --> LoaderRegistry["Screen Loader Registry"]
    LoaderRegistry --> ScreenModule["Selected Product Screen Module"]
    ProductScreen --> Shell["Product Screen Shell"]
    Shell --> Frame["Product Screen Frame"]
    LoadingScope --> LoadingRegistry["Screen Loading Registry"]
    LoadingRegistry --> LoadingView["Screen Loading View or Skeleton"]
    Frame --> RenderedScreen["Measured, Scaled, and Cropped Screen"]
```

### Core Components

#### `ProductScreen`

`ProductScreen` is the exported orchestration component. It reads the ambient loading state with `useLoadingScope`, requests code through `useScreenCode`, looks up the arrived component in `LOADED_SCREENS`, and chooses between `ScreenLoading` and the loaded screen.

The component creates a screen element with `createElement` only after the module has arrived. This keeps dynamic module resolution out of render-time side effects and allows the loading tree to remain stable while the import is pending.

#### `ProductScreenProps`

`ProductScreenProps` extends the frame properties except for `children`, `label`, and `height`, which the module controls or derives. Its module-specific inputs are:

| Property | Type | Description |
| --- | --- | --- |
| `screen` | `ProductScreenKey` | Registry key for the screen to display. |
| `compact` | `boolean` | Requests a narrow rendering with fewer columns or hidden secondary panels. |
| `label` | `string` | Optional override for the registry-provided accessible label. |
| `height` | `number \| string` | Optional override for the frame height. Numbers represent pixels. |
| `designWidth` | `number` | Optional preferred layout width, subject to screen-specific minimums. |
| `appType` | `string` | Optional frame accent identity inherited from the frame API. |
| `scaleFrom` | `number` | Optional threshold inherited from the frame API. |
| `fade` | `boolean` | Controls the bottom fade inherited from the frame API. |
| `className` | `string` | Additional frame classes. |

#### `ProductScreenShell`

`ProductScreenShell` is the internal adapter between the public component and `ProductScreenFrame`. It computes the frame height and effective layout width, then passes the same geometry to both the loading state and the eventual screen.

The standard height is `PRODUCT_SCREEN_HEIGHT`, which is `440` pixels. Compact screens use `PRODUCT_SCREEN_COMPACT_HEIGHT`, which is `300` pixels. A caller can override either value with `height`.

#### `ScreenLoading`

`ScreenLoading` always renders inside a bare `LoadingScope`. If `PRODUCT_SCREEN_LOADING` contains a loader for the selected key, that view is used. Otherwise, the module falls back to `UnifiedSkeleton` with full width and height.

The current screen-specific loading implementation is the Devices loading view, rendered through `DevicesScreenView` with `loading` enabled. This makes the loading shape match the eventual screen more closely than a generic skeleton.

## Screen Registry

The loader registry currently supports nine screen keys:

| Screen key | Default label | Dynamic module |
| --- | --- | --- |
| `remote-session` | Remote desktop session | Remote session screen |
| `software-update` | Update software | Software update screen |
| `devices` | Devices | Devices screen |
| `policies` | Policies | Policies screen |
| `cloud-tenants` | Cloud tenants | Cloud tenants screen |
| `tickets-board` | Ticket board | Tickets board screen |
| `logs` | Logs with a log open | Logs screen |
| `knowledge` | Knowledge base | Knowledge screen |
| `scripts` | Script library and schedules | Scripts screen |

The registry is keyed by `ProductScreenKey`, so a screen cannot be selected without corresponding loader coverage at the type level. Labels are maintained separately in `PRODUCT_SCREEN_LABELS`; `PRODUCT_SCREEN_OPTIONS` derives selector-friendly `{ value, label }` entries from those labels.

```mermaid
flowchart TD
    ScreenKey["Product Screen Key"] --> Loader["PRODUCT_SCREEN_LOADERS"]
    ScreenKey --> Label["PRODUCT_SCREEN_LABELS"]
    Label --> Options["PRODUCT_SCREEN_OPTIONS"]
    Loader --> Import["Dynamic Import"]
    Import --> Component["Screen Component"]
    Component --> Frame["Product Screen Frame"]
```

## Loading Lifecycle

The loading lifecycle is deliberately separate from React Suspense. `useScreenCode` starts the dynamic import in an effect when `fetch` is true. The fetch flag is `!loading`, so a page-level loading scope does not initiate screen downloads.

When the import resolves, the default export is stored in the module-level `LOADED_SCREENS` map. The local `arrived` state is only a render signal; the map is the lifetime cache. If the component unmounts before the import resolves, the `live` flag prevents a state update on the unmounted instance, while the module can still remain available in the cache for later use.

```mermaid
stateDiagram-v2
    [*] --> LoadingScopeDetected
    LoadingScopeDetected --> LoadingView: loading scope active
    LoadingScopeDetected --> ImportStarted: outside loading scope
    ImportStarted --> LoadingView: frame renders loading state
    ImportStarted --> ScreenCached: import resolves
    ScreenCached --> LoadedView: component re-renders
    LoadedView --> LoadedView: same key shown again
    ImportStarted --> ScreenCached: component unmounts before update
```

### Loading Invariants

The implementation preserves several important visual invariants:

1. A screen in a page-level loading scope fetches no screen code.
2. The frame remains mounted while the screen code is downloading.
3. The loading view and the loaded view use the same frame height and effective layout width.
4. The Devices screen uses its own loading representation; all other keys currently use the shared unified skeleton unless another loading entry is added.
5. A previously loaded screen is rendered immediately from `LOADED_SCREENS` without starting another import.

## Layout And Scaling

The module distinguishes between the host frame width and the screen's design width. This is important for dense product screens: shrinking their internal layout can make tables, drawers, forms, or schedule controls unreadable.

### Standard Layout Widths

For non-compact screens, the shell applies these minimum design widths:

| Screen key | Minimum layout width | Reason captured in the implementation |
| --- | ---: | --- |
| `devices` | `1120` | Keeps the customer column readable. |
| `logs` | `1360` | Leaves room for the log grid and its open drawer. |
| `software-update` | `1400` | Keeps package, schedule, and device controls together. |
| `scripts` | `1400` | Keeps schedule name, timing, and repeat controls on one row. |

If a caller provides `designWidth`, the shell uses the larger of that width and the screen minimum. Other standard screens use the caller's width, or the frame's default when no width is supplied.

### Compact Layout Widths

Compact rendering generally leaves the layout width to the frame. `remote-session` is the exception: it uses a `380` pixel compact layout width and sets `scaleFrom` to `0`, allowing the wide control bar to be scaled into a smaller card rather than falling into an unsuitable narrower layout.

### Frame Behavior

`ProductScreenFrame` measures its container with `ResizeObserver`. Below the design width and at or above the scale threshold, it applies a CSS scale and expands the internal height proportionally so the cropped frame represents the same product surface. At or above the design width, the screen renders natively.

The frame also keeps the unscaled screen as the containing block for positioned action bars, provides portal and collision contexts, applies `role="img"` with the supplied label, and optionally fades the cropped bottom edge.

```mermaid
flowchart TD
    HostWidth["Host Frame Width"] --> Measure["ResizeObserver Measurement"]
    Measure --> Decision{{"Below Design Width?"}}
    Decision -->|"Yes and at or above scale threshold"| Scaled["Scale Design Layout"]
    Decision -->|"No"| Native["Render at Native Width"]
    Scaled --> Crop["Crop to Frame Height"]
    Native --> Crop
    Crop --> Output["Product Demo Surface"]
```

## Rendering Flow

The complete render path is:

1. The host supplies a screen key and optional frame configuration.
2. `ProductScreen` reads the nearest loading scope.
3. `useScreenCode` skips fetching for page loading states or cached keys.
4. `ProductScreenShell` computes height and layout width.
5. `ProductScreenFrame` mounts the stable frame and measures its width.
6. While code is unavailable, `ScreenLoading` renders the screen-specific loader or `UnifiedSkeleton`.
7. The selected dynamic import resolves and is cached.
8. The component re-renders and creates the selected screen with `{ compact }`.
9. The frame renders the loaded screen at native or scaled geometry.

```mermaid
sequenceDiagram
    participant Host as Host
    participant Product as ProductScreen
    participant Registry as Loader Registry
    participant Frame as Product Screen Frame
    participant Screen as Loaded Screen
    Host->>Product: Provide screen and frame props
    Product->>Product: Read loading scope
    Product->>Frame: Mount stable frame and loading view
    Product->>Registry: Request selected module when allowed
    Registry-->>Product: Resolve default screen component
    Product->>Product: Cache component and signal arrival
    Product->>Screen: Render selected screen with compact flag
    Frame->>Frame: Measure and scale or render natively
```

## Accessibility And Presentation

The frame exposes the supplied label through `aria-label` on a `role="img"` container. The screen content itself is marked inert and hidden from assistive technology because the frame represents the product screenshot-like surface as one labeled visual unit.

Labels default to the human-readable values in `PRODUCT_SCREEN_LABELS`, including contextual labels such as “Logs with a log open” and “Script library and schedules.” Consumers should override `label` only when the surrounding context requires a more specific description.

The frame's optional bottom fade is decorative and hidden with `aria-hidden`. The loading and loaded states share the same outer geometry, reducing layout shift and preventing an intermediate narrow or unscaled screen from appearing during hydration or measurement.

## Integration Guidance

Use `ProductScreen` when a product-demo surface should be selected by key and loaded on demand. Prefer the registry key rather than importing a screen directly so code splitting, loading behavior, labels, and layout constraints remain centralized.

A typical integration supplies the key and, when needed, compact presentation or explicit geometry:

```tsx
<ProductScreen
  screen="devices"
  compact={false}
  designWidth={1120}
  height={440}
/>
```

When adding a new screen, update the related product-demo registries together:

1. Add a `ProductScreenKey` value.
2. Add a dynamic loader to `PRODUCT_SCREEN_LOADERS`.
3. Add a human-readable entry to `PRODUCT_SCREEN_LABELS`.
4. Add a screen-specific loading component to `PRODUCT_SCREEN_LOADING` when a generic skeleton is insufficient.
5. Add minimum or compact layout width constraints only when the screen has a documented readability requirement.
6. Ensure the screen accepts `ProductScreenViewProps`, particularly the optional `compact` flag.

## Operational Considerations

- **Caching:** `LOADED_SCREENS` is module-level and lasts for the lifetime of the page JavaScript context. It is not a persistent browser cache and is not shared across tabs.
- **Cancellation:** The effect cleanup prevents stale React state updates. It does not cancel the underlying JavaScript module request.
- **Error handling:** The shown loader path does not define an explicit import-error boundary. Hosts that need failure recovery should provide an appropriate surrounding error boundary or extend the loading orchestration.
- **Responsive behavior:** Screen-specific minimum widths are intentional. Removing them can make a screen appear responsive while reducing the readability of its core controls.
- **Loading scopes:** The distinction between a page loading scope and a frame loading scope is intentional: page loading must remain network-neutral, while the frame can present a consistent visual loading state.

## Related Library Components

The module assembles these capabilities from the same frontend-core artifact:

- `ProductScreenFrame` supplies measurement, scaling, clipping, portal hosting, collision boundaries, and accessible frame presentation.
- `LoadingScope` and `useLoadingScope` coordinate page-level and frame-level loading behavior.
- `UnifiedSkeleton` supplies the fallback loading surface.
- Product-demo screen modules supply the actual fixture-backed views selected by the registry.
- Product-demo screen keys, labels, and options provide the typed selection vocabulary.

The implementation source for the module and its documented orchestration is [available in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/product-screen.tsx).