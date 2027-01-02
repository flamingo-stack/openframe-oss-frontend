# Icon Loading Core

## Overview

The Icon Loading Core module provides name-based, on-demand icon resolution for OpenFrame frontend applications. It turns persisted icon data, platform names, provider identifiers, and social-link values into React icon components without importing the full icon catalog into the initial page bundle.

The module is implemented in the OpenFrame frontend core library and consumed by this repository's web applications. Its source is [`icon-loading.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-loading.tsx). The application consumes the `@flamingo-stack/openframe-frontend-core` artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The module supports two icon sources:

- The generated icon set, addressed by export names such as `ChartPieIcon`.
- Lucide, addressed by kebab-case names such as `message-circle`.

The central design constraint is that an icon is loaded by name only when it must be drawn. The name catalogs are loaded separately from the icon implementations, allowing the application to validate names without eagerly importing icon modules.

## Responsibilities

The Icon Loading Core module is responsible for:

- Validating generated-set and Lucide icon names.
- Creating stable React components for each requested icon key.
- Loading icon implementation modules asynchronously and only once per key at a time.
- Preserving server-rendered SVG markup during browser hydration.
- Rendering a size-preserving empty SVG while a browser-only icon load is in progress.
- Retrying failed icon loads after a 30-second suppression window.
- Resolving structured `IconRef` values into icon components.
- Applying size and multi-colour mark semantics without putting icon-specific properties on placeholder SVG elements.
- Resolving platform marks through a naming convention, with a universal globe and a house-mark fallback.

It is not an icon registry UI, an SVG renderer, or a data-fetching service. Callers provide icon names or icon-reference data; this module supplies the component that renders the chosen icon.

## Module Context

The module sits below the broader icon-loading utilities area in the frontend component library. Its immediate role is the implementation layer used by name-based icon selection. Related icon-library and icon-registry code supplies or consumes icon metadata, but this document does not assume separate documentation files for those modules.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["Icon Loading Core"]
    Core --> Names["Generated Names and Lucide Names"]
    Core --> Generated["Generated Icon Loader Table"]
    Core --> Lucide["Lucide Dynamic Loader Table"]
    Core --> Svg["React SVG Icon Component"]
```

The generated icon implementation comes from the upstream OpenFrame frontend core library. The frontend application owns the rendering context, while the library owns the loader tables, resolution rules, caching, and platform-mark convention.

## Public API

### `iconFromSet`

`iconFromSet(exportName: string): IconComponent | undefined` resolves an export name in the generated icon set. It returns `undefined` when the name is absent from `ICON_SET_NAMES`. A valid name produces a stable, lazily loading component keyed as `set:<exportName>`.

Use this function when an icon is optional and a caller can provide its own fallback.

### `setIcon`

`setIcon(exportName: string): IconComponent` is the strict generated-set resolver. It delegates to `iconFromSet` and throws an error when the generated set has no matching name.

The error includes the requested export name, making invalid persisted configuration visible at the resolution boundary rather than silently rendering nothing.

### `lucideIcon`

`lucideIcon(name: string): IconComponent | undefined` resolves a Lucide icon by kebab-case name. It validates the name against `LUCIDE_ICON_NAMES` and returns `undefined` for unknown names.

Use this function when the absence of a Lucide icon is an expected condition.

### `iconOf`

`iconOf(ref: IconRef): IconComponent | null` resolves a structured icon reference. The reference can name either a generated-set icon or a Lucide icon:

- `set` selects a generated export name.
- `lucide` selects a Lucide kebab-case name.
- When both are present, the generated-set value is attempted first.
- `size` supplies a default size.
- `color`, `secondaryColor`, and `tertiaryColor` describe mark colours.
- `ownColor` preserves a mark's own colour instead of allowing the slot colour to tint it.
- `oneColor` applies one tint to all mark parts.

The resolved component is cached by the serialized reference. This means equivalent references reuse the same wrapper component.

### `requireIcon`

`requireIcon(ref: IconRef): IconComponent` is the strict form of `iconOf`. It throws when neither the requested generated-set icon nor the requested Lucide icon exists.

This is appropriate for tables whose entries are required to point to real icons. It is also the resolution boundary used by `NamedIcon` and `PlatformMark`.

### `NamedIcon`

`NamedIcon({ icon, ...props })` is the data-to-component bridge for callers that hold an `IconRef` rather than an imported component. It resolves the reference with `requireIcon` and renders the result with the supplied icon props.

This allows server-oriented code to keep icon selection as serializable data while the client-side icon component handles loading and hydration behavior.

### `sharedTable`

`sharedTable(fetchTable)` creates a promise-sharing wrapper around a loader-table fetch. The first request starts the fetch, and concurrent requests share that promise. If the fetch rejects, the cached promise is forgotten so a later request can try again.

The generated icon loader table and Lucide dynamic loader table each use this behavior independently.

### `platformMarkRef`

`platformMarkRef(platform: string): IconRef` converts a platform identifier into an icon reference using the platform-mark convention:

1. The platform name is normalized to an export stem.
2. `<Stem>MarkIcon` is preferred.
3. `<Stem>LogoIcon` is used when no mark exists.
4. The house mark is used when neither generated icon exists.
5. The special `universal` value resolves to the Lucide `globe` icon.

For example, `marketing-hub` becomes `MarketingHub`, while `openmsp` resolves against `OpenmspMarkIcon` and then `OpenmspLogoIcon`.

### `PlatformMark`

`PlatformMark({ platform, ...props })` renders a platform mark using `platformMarkRef`. It also supplies the platform through the `data-app-type` attribute so the icon can be rendered in the platform's palette.

The platform mark is therefore selected by convention and styled by platform identity, rather than requiring every platform to be manually registered in a separate table.

## Core Data Types

### `IconComponent`

`IconComponent` is a React component type using the generated icon loader props. Both generated-set icons and dynamically loaded Lucide icons are exposed through this common type.

### `MarkColors`

`MarkColors` contains the optional colour channels used by multi-part marks:

- `color`
- `secondaryColor`
- `tertiaryColor`

These values are handled by the resolved component wrapper and are not written onto the placeholder SVG while an icon is loading.

### `IconRef`

`IconRef` is the serializable description of an icon. It separates icon identity from rendering behavior. A typical reference contains one of `set` or `lucide`, and may also contain a default size, colour values, and tinting flags.

Keeping this structure as data is important for server-rendered records, database-backed icon names, platform metadata, and other values that cannot safely carry a React component instance.

## Loading Architecture

The loading system uses separate state maps for identity, completed modules, in-flight work, listeners, and failures.

```mermaid
flowchart TD
    Request["Icon Request"] --> Resolve["Resolve Name or IconRef"]
    Resolve --> Known["Check Name Catalog"]
    Known -->|"Known"| Component["Get Stable Icon Component"]
    Known -->|"Unknown"| Missing["Return Undefined or Throw"]
    Component --> Loaded["Check Loaded Module"]
    Loaded -->|"Loaded"| Draw["Render Loaded Icon"]
    Loaded -->|"Loading"| Placeholder["Render or Preserve SVG"]
    Loaded -->|"Not Started"| Table["Fetch Shared Loader Table"]
    Table --> Import["Import Named Icon Module"]
    Import --> Draw
    Import --> Failure["Record Failure for Retry Window"]
```

The important maps are:

- `icons`: one stable component per icon key, ensuring repeated resolution returns the same component identity.
- `loadedIcons`: the loaded implementation component for each key.
- `iconLoads`: in-flight promises, preventing duplicate requests for the same icon.
- `iconListeners`: subscribers notified when a module arrives.
- `iconFailures`: timestamps for failed icon loads, preventing a render loop from immediately retrying the same failure.
- `refIcons`: resolved components, including wrapped components for non-default `IconRef` behavior.

## Server And Browser Rendering

The module deliberately behaves differently on the server and in the browser.

```mermaid
sequenceDiagram
    participant Server as Server Renderer
    participant Icon as Icon Component
    participant Browser as Browser
    participant Loader as Dynamic Loader

    Server->>Icon: Render named icon
    Icon->>Loader: Load implementation for server output
    Loader-->>Icon: Return icon module
    Icon-->>Server: Emit complete SVG markup
    Server-->>Browser: Stream HTML
    Browser->>Icon: Hydrate existing SVG
    Icon->>Icon: Detect existing child markup
    Icon-->>Browser: Preserve server-rendered SVG
    Browser->>Icon: Render a new or changed icon
    Icon-->>Browser: Emit size-preserving empty SVG
    Icon->>Loader: Start client-side load
    Loader-->>Icon: Notify subscribers
    Icon-->>Browser: Replace placeholder with loaded icon
```

### Server Behavior

On the server, `loadedOnDemand` renders through a `React.lazy` component. Streaming rendering can wait for the icon module, resulting in complete SVG markup in the server output.

A host using synchronous `renderToString` must have previously rendered the icon or provide its own `Suspense` boundary, because the icon implementation is still lazy on the server.

### Browser Hydration Behavior

In the browser, the component checks whether its SVG already contains child markup. If server-rendered paths are present, the component leaves them in place and does not immediately load the module. This avoids throwing away useful server output and prevents unnecessary duplicate drawing during hydration.

When an icon is first rendered in the browser, the module is not suspended. Instead, the component renders an empty SVG with the requested or default dimensions. Once the module arrives, `useSyncExternalStore` observes the per-icon loaded state and causes the component to render the actual icon.

This non-suspending strategy keeps surrounding content stable and avoids delaying hydration of unrelated page content.

### Prop Changes

The component records the props used for its first browser-side draw. If the SVG has no server markup, or if a later render changes the drawing props, the component requests the icon module. The `sameProps` helper compares prop keys with `Object.is` so a changed icon configuration can trigger loading without repeatedly requesting an unchanged icon.

## Loader Tables And Bundle Size

The generated-set and Lucide loader tables are not imported with the module itself. They are fetched through separate dynamic imports:

- The generated table maps export names to generated icon loaders.
- The Lucide table maps kebab-case names to Lucide dynamic imports.

The lightweight name sets are imported eagerly because they answer whether a name is known. The larger loader tables are fetched only when a valid icon must be loaded. The generated icon catalog is intentionally treated as large, so this separation prevents a page from paying for every possible icon when it draws only a small subset.

Each loader table is wrapped by `sharedTable`, which gives all icons from that source one shared table request. A successful table fetch is reused. A failed table fetch is discarded so a later icon request can retry the table rather than permanently inheriting an old rejection.

## Failure Handling And Retry Policy

Icon loading has two distinct failure cases:

1. The name is not in the known name set. This is detected synchronously and returns `undefined`, or throws when the strict API is used.
2. The name is known but the implementation module fails to load. This is recorded in `iconFailures`.

A failed implementation load is suppressed for `ICON_RETRY_AFTER_MS`, which is 30,000 milliseconds. During this interval, repeated renders do not create a new request. After the interval expires, a later render can retry the icon.

The failure map prevents a broken network response or unavailable chunk from creating a request on every render, while still allowing recovery without a full page reload.

## Icon Reference Resolution And Colour Semantics

`iconOf` first resolves the icon identity and then decides whether a wrapper component is necessary. A reference that has no custom size, colours, or tint flags can use the resolved icon component directly.

A wrapper is created when the reference contains presentation behavior. The wrapper:

- Applies the reference's default size only when the caller did not provide a size.
- Preserves the caller's class name.
- Uses the caller's colour unless `ownColor` requires the mark's colour to win.
- Uses one tint for all parts when `oneColor` is enabled.
- Passes multi-part colours to the loaded icon rather than assigning them to a placeholder SVG.
- Avoids forwarding stored icon-specific fields as arbitrary SVG attributes when the mark owns its own parts.

This separation is useful for vendor and platform marks, where a mark may have several independently coloured paths but still needs to respect the visual context in which it is displayed.

## Platform Mark Convention

Platform marks do not require a central platform registry. The platform string is converted into the export naming style used by the generated icon set.

```mermaid
flowchart TD
    Platform["Platform Name"] --> Special["Is Universal?"]
    Special -->|"Yes"| Globe["Lucide Globe"]
    Special -->|"No"| Stem["Build PascalCase Stem"]
    Stem --> Mark["Try StemMarkIcon"]
    Mark -->|"Found"| PlatformIcon["Use Platform Mark"]
    Mark -->|"Missing"| Logo["Try StemLogoIcon"]
    Logo -->|"Found"| PlatformIcon
    Logo -->|"Missing"| House["Use Flamingo House Mark"]
    PlatformIcon --> Palette["Set data-app-type"]
    House --> Palette
```

The house mark uses the primary accent colour. A platform with a generated mark is rendered with its platform identity through `data-app-type`, allowing palette rules to apply consistently wherever that mark appears.

The `universal` scope is intentionally not treated as a platform. It is represented by a globe icon instead.

## Component Interaction

```mermaid
classDiagram
    class IconRef {
        +string set
        +string lucide
        +number size
        +string color
        +boolean ownColor
        +boolean oneColor
    }
    class IconComponent {
        <<React Component>>
    }
    class IconLoadingCore {
        +iconFromSet(name)
        +setIcon(name)
        +lucideIcon(name)
        +iconOf(ref)
        +requireIcon(ref)
        +platformMarkRef(platform)
    }
    class NamedIcon {
        +icon: IconRef
    }
    class PlatformMark {
        +platform: string
    }
    IconLoadingCore --> IconComponent : creates and caches
    IconLoadingCore --> IconRef : resolves
    NamedIcon --> IconLoadingCore : requires
    PlatformMark --> IconLoadingCore : resolves platform mark
```

`NamedIcon` is the general data-driven entry point. `PlatformMark` is the convention-driven entry point. Both use strict resolution because their contract is that a renderable icon must be available. Optional callers can use `iconFromSet` or `lucideIcon` directly and decide how to handle `undefined`.

## Usage Patterns

### Optional Generated Icon

Use the optional resolver when a missing icon is acceptable and the caller has a fallback.

```typescript
const Icon = iconFromSet(record.iconName);

return Icon ? <Icon size={20} /> : <FallbackIcon size={20} />;
```

### Required Structured Icon

Use `NamedIcon` when the caller stores icon identity as data.

```typescript
const icon = {
  set: 'OpenmspLogoIcon',
  size: 20,
};

return <NamedIcon icon={icon} className="platform-mark" />;
```

### Platform Mark

Use `PlatformMark` instead of reconstructing generated export names in application code.

```typescript
return <PlatformMark platform="marketing-hub" size={24} />;
```

The examples illustrate the public contracts. Actual icon names must exist in the generated name set or the corresponding Lucide name set.

## Operational Considerations

- Keep icon identity serializable. Store a set export name, a Lucide name, or an `IconRef`; do not store a React component in records or server data.
- Prefer the optional APIs when data can be stale or user-configurable.
- Prefer `requireIcon` and `NamedIcon` for controlled tables whose entries are required to be valid.
- Add a generated mark using the expected `<platform>-mark.svg` convention when a new platform needs a dedicated mark.
- Do not import the generated loader table directly into application code. The module's dynamic loading and shared-table behavior are part of its bundle-size and retry guarantees.
- Treat a known name with a failed implementation load as a recoverable runtime failure, not as proof that the name is invalid.
- Preserve `data-app-type` behavior for platform marks so palette selection remains consistent.

## Summary

The Icon Loading Core module is a client-aware icon resolution layer that combines static name validation, dynamic implementation loading, stable component identity, hydration-safe placeholders, retry suppression, structured icon references, and convention-based platform marks. Its primary benefit is that application data can name an icon without forcing every icon implementation into the initial bundle or requiring server code to know how the icon is loaded.
