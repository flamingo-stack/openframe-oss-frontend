# Icon Loading

The Icon Loading module provides the client-side runtime for resolving named icons into React components without bundling every icon into the initial page payload. It belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend and is implemented in [`icon-loading.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/icon-loading.tsx).

The module supports two icon sources:

- The generated icon set, addressed by export names such as `ChartPieIcon`.
- Lucide, addressed by kebab-case names such as `message-circle`.

It also defines the data-oriented `IconRef` contract and the platform-mark convention used when an icon represents an operating platform or integration.

## Purpose and Scope

Icon Loading is the leaf runtime behind name-driven icon rendering. A database value, platform name, provider name, or social-link configuration can remain plain data until a component is ready to draw it. At that point, the module validates the name, creates a stable component for it, and loads the corresponding icon module on demand.

The design has four important goals:

1. Keep the generated icon-loader tables out of the initial bundle.
2. Preserve server-rendered SVG markup during browser hydration.
3. Deduplicate icon components, table imports, and in-flight icon loads.
4. Provide predictable fallback and retry behavior when a requested icon is unavailable or a dynamic import fails.

The module does not decide which icon name should be used for a business concept. That responsibility belongs to the icon-library, icon-refs, and icon-registry utilities. Icon Loading consumes the result of those decisions.

## Architectural Position

The OpenFrame OSS Frontend application consumes Icon Loading through the `@flamingo-stack/openframe-frontend-core` artifact. The implementation is a client module, while server-facing callers can represent an icon as `IconRef` data and render it through `NamedIcon`.

```mermaid
flowchart LR
    Data["Database or platform data"] --> Ref["IconRef"]
    Ref --> Named["NamedIcon"]
    Named --> Resolve["iconOf and requireIcon"]
    Resolve --> Source["Generated set or Lucide"]
    Source --> Loader["Icon Loading"]
    Loader --> Svg["React SVG component"]
    Library["icon-library, icon-refs, icon-registry"] --> Ref
    App["OpenFrame OSS Frontend"] --> Library
    App --> Named
```

### Module Boundaries

| Boundary | Responsibility | Relationship to Icon Loading |
| --- | --- | --- |
| Generated icon names | Exposes the known generated export names and Lucide names | Provides synchronous membership checks through `ICON_SET_NAMES` and `LUCIDE_ICON_NAMES` |
| Generated icon loaders | Maps generated export names to dynamic import functions | Loaded only when a generated icon is actually requested in the browser or server render |
| Lucide dynamic imports | Maps Lucide kebab-case names to dynamic import functions | Loaded only when a Lucide icon is actually requested |
| Icon Library | Resolves broad icon choices and brand names | Supplies names or references to the loading layer |
| Icon Refs | Normalizes icon identity and aliases | Supplies `IconRef` values consumed by `iconOf` and `NamedIcon` |
| Icon Registry | Provides dynamic registry lookup | Complements the loading layer for registry-oriented consumers |
| UI components | Draw the resulting component | Pass normal SVG and icon props to the resolved component |

The generated icon-loader source is owned by the OpenFrame OSS Library rather than this application repository. The frontend receives it through the pinned package URL recorded for the application dependency: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Core Types and Components

### `MarkColors`

`MarkColors` describes optional colors for multi-part marks:

- `color` is the primary color.
- `secondaryColor` is the secondary-part color.
- `tertiaryColor` is the tertiary-part color.

These properties are accepted as icon data and are translated into the loaded component's props. They are not placed on the placeholder SVG as ordinary SVG attributes.

### `PlatformMark`

`PlatformMark` is the React component for rendering a platform's mark. It obtains the mark through `platformMarkRef`, requires the resulting icon, and adds `data-app-type` with the supplied platform name. The attribute lets the mark render within the platform palette.

### `IconRef`

`IconRef` is the serializable description of an icon. It can contain:

| Property | Meaning |
| --- | --- |
| `set` | Export name in the generated icon set, such as `OpenmspLogoIcon` |
| `lucide` | Kebab-case name in Lucide, such as `megaphone` |
| `size` | Default size for the reference |
| `color` | Primary or stored mark color |
| `secondaryColor` | Secondary mark color |
| `tertiaryColor` | Tertiary mark color |
| `ownColor` | Keeps the mark's stored color instead of tinting it from the caller |
| `oneColor` | Applies one resolved color to every mark part |

A reference normally names one source. When both `set` and `lucide` are present, the generated set is attempted first and Lucide is used as the fallback source.

### `IconComponent`

`IconComponent` is the component type returned by the loading APIs. It combines the generated icon props with SVG properties and supports the optional mark-color props.

### Public Resolution Functions

| Function | Result | Behavior |
| --- | --- | --- |
| `iconFromSet(exportName)` | `IconComponent` or `undefined` | Returns a generated-set component only when the name is present in `ICON_SET_NAMES` |
| `setIcon(exportName)` | `IconComponent` | Strict generated-set lookup; throws when the name is not known |
| `lucideIcon(name)` | `IconComponent` or `undefined` | Returns a Lucide component only when the kebab-case name is present in `LUCIDE_ICON_NAMES` |
| `iconOf(ref)` | `IconComponent` or `null` | Resolves an `IconRef`, memoizes the result, and applies reference-specific color and size behavior |
| `requireIcon(ref)` | `IconComponent` | Strict `IconRef` lookup; throws when no source contains the requested icon |
| `platformMarkRef(platform)` | `IconRef` | Applies the platform mark convention or returns the house-mark fallback |
| `sharedTable(fetchTable)` | Shared table loader | Deduplicates table fetches and forgets failed table requests so a later request can retry |
| `PlatformMark(props)` | React element | Renders the required platform mark with `data-app-type` |
| `NamedIcon(props)` | React element | Resolves an `IconRef` and creates the selected icon component |

## Resolution and Loading Flow

The resolution path separates name validation from module loading. The name sets are imported synchronously because they contain only names. The larger loader tables are dynamically imported and shared.

```mermaid
flowchart TD
    Start["Icon name or IconRef"] --> Check["Check known name set"]
    Check -->|"Unknown"| Missing["Return undefined or throw"]
    Check -->|"Known"| Cache["Check component cache"]
    Cache -->|"Cached"| Component["Return stable component"]
    Cache -->|"Not cached"| Create["Create on-demand component"]
    Create --> Table["Fetch shared loader table"]
    Table --> Loader["Select icon loader by name"]
    Loader --> Import["Dynamic import icon module"]
    Import --> Loaded["Store loaded component"]
    Loaded --> Notify["Notify listeners"]
    Notify --> Component
```

### Generated Set Lookup

`iconFromSet` first checks `ICON_SET_NAMES`. If the export name is absent, it returns `undefined` without importing the generated loader table. If present, it calls `loadedOnDemand` with a `set:` cache key and a loader derived from the shared generated-set table.

`setIcon` wraps that optional operation in a strict API. It throws an error containing the missing export name, which is appropriate for code paths whose tables are expected to be complete.

### Lucide Lookup

`lucideIcon` follows the same pattern using `LUCIDE_ICON_NAMES`, a `lucide:` cache key, and the shared `lucide-react/dynamicIconImports` table. The public name is Lucide's kebab-case name, not a React export name.

### `IconRef` Lookup

`iconOf` serializes the reference as its memoization key. It first tries the generated set when `ref.set` is present, then Lucide when `ref.lucide` is present. A missing result is memoized as `null`, so repeated invalid references do not repeatedly construct lookup state.

When the reference has no size, color, or mark-specific options, `iconOf` returns the source component directly. Otherwise it creates a small wrapper component that:

- Applies the reference's default size only when the caller has not supplied one.
- Preserves a mark's own color when `ownColor` is enabled.
- Uses one tint for all parts when `oneColor` is enabled.
- Passes multi-part colors to the loaded mark component.
- Preserves the caller's component props for ordinary icons.

## Server Rendering and Hydration

The loading component intentionally behaves differently on the server and in the browser.

```mermaid
sequenceDiagram
    participant Server as Server render
    participant Icon as On-demand icon
    participant Browser as Browser hydration
    participant Cache as Icon cache
    Server->>Icon: Render named icon
    Icon->>Icon: Use lazy loader for server rendering
    Icon-->>Server: Complete SVG markup
    Server-->>Browser: Stream HTML with SVG
    Browser->>Icon: Hydrate existing SVG
    Icon->>Icon: Inspect existing child nodes
    Icon-->>Browser: Keep server markup when props are unchanged
    Browser->>Icon: Render icon first in browser or change props
    Icon->>Cache: Start deduplicated dynamic import
    Cache-->>Icon: Publish loaded component
    Icon-->>Browser: Replace empty placeholder with loaded icon
```

On the server, `loadedOnDemand` uses `lazy(loader)` so a streaming render can wait for the icon module and emit the complete SVG. In the browser:

- An icon already drawn by the server keeps its existing SVG children when its props are unchanged.
- A browser-first icon receives an empty SVG with the requested size until its module arrives.
- A prop change causes the module to load if the icon was not already loaded.
- The placeholder uses `suppressHydrationWarning` and an empty `dangerouslySetInnerHTML` value to preserve the server/browser markup boundary.

This avoids making an icon's loading state suspend the surrounding page. In particular, placing the icon inside a broader `Suspense` boundary would risk delaying hydration and discarding server-rendered markup.

## Caching, Deduplication, and Retry

The module maintains separate maps for separate concerns:

| Cache | Key | Purpose |
| --- | --- | --- |
| `icons` | `set:name` or `lucide:name` | Ensures every name returns one stable on-demand component |
| `loadedIcons` | Same icon key | Stores the loaded React component |
| `iconLoads` | Same icon key | Prevents duplicate in-flight icon imports |
| `iconListeners` | Same icon key | Redraws mounted placeholders after loading completes |
| `iconFailures` | Same icon key | Suppresses immediate repeated retries after failure |
| `refIcons` | JSON representation of `IconRef` | Reuses resolved components and wrappers for equivalent references |

An icon import failure is recorded for 30 seconds. During that interval, another render does not immediately issue the same request. After the interval, a later render can retry. The failed promise is removed from `iconLoads` in `finally`, so it does not permanently block recovery.

Loader tables use `sharedTable`. The first caller starts the table import and all concurrent callers share its promise. If the table import rejects, the stored promise is forgotten, allowing a later icon request to try the table import again. This is different from an icon-specific failure: a failed table fetch should not poison all future icons from that source.

## Platform Mark Convention

`platformMarkRef` derives a generated export name from the platform value:

1. The special platform `universal` maps to the Lucide `globe` icon.
2. Other platform values are split on non-alphanumeric characters.
3. Each part is converted to title-case and concatenated into a stem.
4. The module checks the generated export name `<stem>MarkIcon` first.
5. If no mark exists, it checks the generated export name `<stem>LogoIcon`.
6. If neither exists, it returns the Flamingo house mark with the primary accent color.

For example, `marketing-hub` produces the stem `MarketingHub`, and `tmcg` can resolve to `TmcgMarkIcon`. A new platform therefore needs a generated `<name>-mark.svg` or `<name>-logo.svg` asset to receive a dedicated mark; otherwise the house mark is used.

```mermaid
flowchart TD
    Platform["Platform name"] --> Universal{"Is universal?"}
    Universal -->|"Yes"| Globe["Lucide globe"]
    Universal -->|"No"| Stem["Create export stem"]
    Stem --> Mark{"StemMarkIcon exists?"}
    Mark -->|"Yes"| MarkRef["Generated mark reference"]
    Mark -->|"No"| Logo{"StemLogoIcon exists?"}
    Logo -->|"Yes"| LogoRef["Generated logo reference"]
    Logo -->|"No"| House["Flamingo house mark"]
    MarkRef --> Palette["Platform palette"]
    LogoRef --> Palette
    Globe --> Palette
    House --> Palette
```

`PlatformMark` is the canonical platform rendering path. It adds `data-app-type` so the selected platform palette can apply regardless of where the mark is displayed. A platform mark's own colors are kept as mark data rather than being treated as ordinary SVG attributes.

## Error and Fallback Semantics

The API intentionally offers both optional and strict variants:

- Use `iconFromSet` or `lucideIcon` when an unknown name is an expected possibility. They return `undefined` without throwing.
- Use `setIcon` when the generated set must contain the name. It throws immediately for an unknown export.
- Use `iconOf` when an `IconRef` may be absent or incomplete. It returns `null` when neither source resolves the reference.
- Use `requireIcon` when the reference is required. It throws an error containing the missing set or Lucide name.
- If a known name is missing from the dynamically imported table, the table adapter returns a component that renders nothing. This protects against a consumer whose runtime icon package is older than its name list.
- If a dynamic import fails, the icon remains unresolved until a later render occurs after the retry window.

These behaviors distinguish configuration errors from transient loading failures and from optional display data.

## Typical Usage Patterns

### Render a Named Reference

```tsx
import { NamedIcon } from '@flamingo-stack/openframe-frontend-core/chat/utils/icon-loading';

export function ProviderIcon() {
  return <NamedIcon icon={{ set: 'OpenmspLogoIcon', size: 20 }} aria-hidden="true" />;
}
```

### Resolve an Optional Icon

```tsx
import { lucideIcon } from '@flamingo-stack/openframe-frontend-core/chat/utils/icon-loading';

const Icon = lucideIcon('message-circle');

export function MessageGlyph() {
  return Icon ? <Icon size={18} aria-hidden="true" /> : null;
}
```

### Render a Platform Mark

```tsx
import { PlatformMark } from '@flamingo-stack/openframe-frontend-core/chat/utils/icon-loading';

export function PlatformBadge() {
  return <PlatformMark platform="marketing-hub" size={24} aria-hidden="true" />;
}
```

These import paths illustrate the library module location. Consumers should use the package export surface configured by their application rather than importing the source file directly when a package alias is available.

## Performance Characteristics

Icon Loading keeps the initial path small by importing only icon names initially. The generated and Lucide loader tables are loaded on demand, and each table is fetched once per runtime unless its fetch fails. Individual icon modules are also requested once at a time and cached after arrival.

The browser-first placeholder has the requested size, defaulting to 24 pixels when no size is supplied. This reserves the icon's layout space while the module arrives and reduces visual movement around the icon.

The trade-off is that a first-time browser-only icon can briefly be an empty SVG. Server-rendered icons generally avoid that visual gap because their complete SVG markup is streamed before hydration.

## Maintenance Guidance

When adding or changing icon behavior:

1. Keep name validation in the generated name sets or the icon-reference layer; do not import a large loader table merely to check whether a name exists.
2. Preserve the `set:` and `lucide:` key namespaces so identically named icons from different sources do not collide.
3. Keep dynamic imports behind `sharedTable` so concurrent requests share one table promise.
4. Preserve the 30-second icon failure suppression unless the product requires a different retry policy.
5. Do not add browser-only loading behavior that suspends the surrounding page during hydration.
6. Use `IconRef` for persisted or server-produced icon choices instead of passing component references through data boundaries.
7. Use `PlatformMark` for platform identities so palette metadata and house-mark fallback remain consistent.
8. When adding a generated mark, ensure its generated export name follows the ``<stem>MarkIcon`` or ``<stem>LogoIcon`` convention.

## Summary

Icon Loading is a demand-driven icon runtime for OpenFrame's shared frontend library. It validates names using lightweight registries, dynamically imports only the selected icon source, preserves server-rendered SVG during hydration, and centralizes mark color and platform fallback rules. Its optional and strict APIs let callers choose between graceful absence and explicit configuration errors, while its caches and retry controls keep icon rendering stable and efficient.