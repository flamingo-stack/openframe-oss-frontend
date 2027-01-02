# Vendor Tag Components

The Vendor Tag Components module provides compact, consistent labels for vendor classifications, pricing models, platform capabilities, OpenFrame lifecycle states, and selection provenance. It is implemented by the OpenFrame Frontend Core artifact and consumed at runtime by the web application.

The module has two public components:

- `VendorTag`, the complete tag component rendered by product interfaces.
- `VendorClassificationIcon`, the classification-aware icon renderer used by `VendorTag` and available to other consumers.

It also exports `VendorTagProps`, the TypeScript contract for `VendorTag`.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source file: [`vendor-tag.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/vendor-tag.tsx)
- Runtime consumer noted by the component metadata: `apps/web`

The component combines shared vendor-classification data, shared icon resolution, unified loading skeletons, and OpenFrame design-system utility classes.

## Responsibilities

Vendor Tag Components centralizes several presentation decisions that would otherwise be duplicated across vendor cards and related views:

1. It maps a finite `type` value to a label and icon.
2. It derives classification labels and icons from shared vendor-classification configuration.
3. It applies consistent small and medium tag dimensions.
4. It provides a loading representation when the surrounding loading scope is active.
5. It supports hidden-but-layout-preserving rendering through the `hidden` prop.
6. It accepts a host-provided accent color for accent classification tiles.

The module is presentational. It does not fetch vendor data, mutate state, resolve routes, or perform network operations.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Vendor Card Or View"] --> VendorTag["VendorTag"]
    VendorTag --> TypeMapping["Type Mapping"]
    TypeMapping --> ClassificationTag["Classification Tag"]
    ClassificationTag --> ClassificationConfig["Vendor Classification Configuration"]
    ClassificationTag --> ClassificationIcon["VendorClassificationIcon"]
    ClassificationIcon --> IconResolver["Shared Icon Resolver"]
    VendorTag --> LoadingScope["Loading Scope Context"]
    LoadingScope --> Skeleton["Vendor Tag Skeleton"]
    VendorTag --> DesignTokens["OpenFrame Design Tokens"]
```

`VendorTag` is the orchestration boundary. Its single internal `getTagContent` switch handles fixed tag types and delegates classification-driven types to `classificationTag`. `VendorClassificationIcon` then resolves configured icon names on demand instead of importing each classification icon directly.

## Public API

### `VendorTagProps`

`VendorTagProps` defines the inputs accepted by `VendorTag`:

| Property | Type | Default | Description |
|---|---|---:|---|
| `type` | Literal union | Required | Determines the tag category, label, and icon treatment. |
| `text` | `string` | None | Overrides the default label for supported types. For `classification`, it supplies the classification value. |
| `className` | `string` | `''` | Adds classes to the tag frame. |
| `size` | `'sm' \| 'md'` | `'md'` | Selects compact or regular padding. |
| `hidden` | `boolean` | `false` | Applies invisibility while preserving the tag's layout space. |
| `accentColor` | `string` | None | Overrides the accent tile background for accent classification icons. |

The `type` union is:

- Classification and commercial model: `open-source`, `commercial`, `free`, `freemium`, `paid`, `enterprise`, `recommended`, `classification`.
- Selection and OpenFrame lifecycle: `ai`, `manual`, `openframe_selected`, `openframe_connect`, `openframe_shipped`, `placeholder`.
- Platform capabilities: `api`, `data`, `k8s`, `secured`.

### `VendorTag`

`VendorTag` returns a bordered, non-wrapping tag with an optional icon and a semibold label. The frame uses a shared border and background, while the selected size controls horizontal and vertical padding:

| Size | Padding |
|---|---|
| `sm` | `px-2 py-1` |
| `md` | `px-2.5 py-1.5` |

The label uses the `text-h5` type step. The tag's content is generated at render time from `type`, `text`, and the shared classification configuration.

### `VendorClassificationIcon`

`VendorClassificationIcon` accepts:

| Property | Type | Description |
|---|---|---|
| `classification` | `string` | The server-provided classification key. |
| `accentColor` | `string` | Optional host accent used for an accent license tile. |
| `className` | `string` | Additional classes on the icon or its license tile. |

If the classification is absent from the shared configuration or has no icon, the component renders nothing. This makes unknown or newly introduced classification values safe to display without producing a broken icon.

## Type Mapping

The following table describes the built-in behavior of each `VendorTag` type.

| Type | Default label | Icon treatment | Text treatment |
|---|---|---|---|
| `placeholder` | `Placeholder` | Sparkles icon in a neutral box | Primary text |
| `ai` | `AI Selected` | Sparkles icon in a neutral box | Primary text |
| `manual` | `Manually Selected` | Hand icon in a neutral box | Secondary text |
| `open-source` | Classification-derived | Configuration-derived | Configuration-derived |
| `commercial` | Classification-derived | Configuration-derived | Configuration-derived |
| `api` | `API` | Plug icon in a neutral box | Primary text |
| `data` | `Data` | Database icon in a neutral box | Primary text |
| `k8s` | `K8s` | Boxes icon in a neutral box | Primary text |
| `secured` | `Secured` | Shield-check icon in a neutral box | Primary text |
| `free` | `Free` | Accent dollar marker | Primary text |
| `freemium` | `Freemium` | Accent dollar marker | Primary text |
| `paid` | `Paid` | Dollar-sign icon in a neutral box | Primary text |
| `enterprise` | `Enterprise` | Accent `E` marker | Primary text |
| `recommended` | `Recommended` | Accent star marker | Primary text |
| `classification` | Classification-derived | Configuration-derived | Configuration-derived |
| `openframe_selected` | Configuration-derived | Configuration-derived | Configuration-derived |
| `openframe_connect` | Configuration-derived | Configuration-derived | Configuration-derived |
| `openframe_shipped` | Configuration-derived | Configuration-derived | Configuration-derived |

When a fixed-label type receives `text`, the supplied value replaces its default label. The icon remains associated with the type.

## Classification Resolution

Classification-aware rendering follows a server-value-to-copy pipeline:

```mermaid
flowchart LR
    ServerValue["Server Classification Value"] --> Lookup["vendorClassificationCopy"]
    Lookup -->|"Configured"| Copy["Label, Word, Group, Icon Config"]
    Lookup -->|"Unknown"| Fallback["formatClassification"]
    Copy --> Label["Display Label"]
    Copy --> IconName["Configured Icon Name"]
    Copy --> Group["Classification Group"]
    IconName --> Resolver["resolveIcon"]
    Resolver --> Icon["Rendered Icon"]
```

The `vendorClassificationCopy` helper returns configuration only for recognized values. For recognized OpenFrame values, `classificationTag` prefers the configuration's one-word `word`; otherwise it uses the configured `label`. If no configuration exists, `formatClassification` supplies a formatted fallback label.

Lifecycle classifications receive `text-ods-warning` text. This visual distinction communicates lifecycle state without changing the shared tag frame.

### Icon Groups And Tones

`VendorClassificationIcon` treats configured icons according to their group:

- License icons render inside a `h-4 w-4` rounded tile. Accent license icons use `bg-ods-accent` or the optional `accentColor`; neutral license icons use `bg-ods-border`.
- OpenFrame icons render without a tile at size 16.
- Other non-license icons render without a tile at size 12.
- Accent, neutral, and warning tones map to the corresponding OpenFrame text tokens.

The icon name comes from configuration and is passed to the shared resolver. The component therefore supports lazy, centralized icon registration and avoids a direct import for every possible vendor icon.

## Rendering And Loading Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer View
    participant Tag as VendorTag
    participant Scope as Loading Scope
    participant Config as Classification Config
    participant Icons as Shared Icon Resolver
    Consumer->>Tag: Render type, text, size, and optional accent
    Tag->>Scope: Read loading state
    alt Loading scope is active
        Scope-->>Tag: true
        Tag-->>Consumer: Vendor tag skeleton
    else Loading scope is inactive
        Scope-->>Tag: false
        Tag->>Config: Resolve classification when required
        Config-->>Tag: Label, group, tone, and icon metadata
        Tag->>Icons: Resolve configured icon name
        Icons-->>Tag: Icon component
        Tag-->>Consumer: Bordered tag with icon and label
    end
```

`useLoadingScope` reads the nearest loading context. When it returns `true`, `VendorTag` immediately returns `VendorTagSkeleton` and does not render the normal type-specific content. The skeleton mirrors the production frame, size, icon footprint, and label type step:

- `MediaSkeleton.Icon` represents the icon area.
- `TextLineSkeleton` represents a label with a fixed width of `w-16`.
- `aria-hidden` keeps the visual placeholder out of the accessibility tree.

The `hidden` prop is applied to both the loaded tag and its skeleton through `invisible`, so switching between loading and loaded states does not unexpectedly change layout occupancy.

## Styling Contract

The component relies on OpenFrame design tokens and utility classes rather than inline layout styles. The shared frame is:

- `flex items-center`
- `gap-1.5`
- `whitespace-nowrap`
- `rounded`
- `border border-ods-border`
- `bg-ods-bg`

Text is semibold and uses the `text-h5` typography step. Most labels use `text-ods-text-primary`; manually selected tags use `text-ods-text-secondary`; lifecycle classifications use `text-ods-warning`.

The only dynamic inline style is the optional `accentColor` applied to an accent license tile. It is intentionally limited to the tile background so the host can coordinate a vendor card's hover accent without changing the component's other design tokens.

## Data Flow By Use Case

### Fixed Capability Or Selection Tag

1. A consumer supplies a fixed `type`, such as `api`, `secured`, `ai`, or `manual`.
2. `VendorTag` selects the corresponding built-in label and Lucide icon or marker.
3. Optional `text` replaces the default label.
4. The component renders the shared frame and label.

### Vendor Classification Tag

1. A consumer supplies `open-source`, `commercial`, `classification`, or an OpenFrame lifecycle type.
2. `VendorTag` passes the classification value to `classificationTag`.
3. `vendorClassificationCopy` returns the configured copy and icon metadata when recognized.
4. `VendorClassificationIcon` resolves the configured icon by name.
5. The component renders the configured label, icon, and any lifecycle warning color.
6. Unknown values remain renderable through a formatted text fallback and no classification icon.

### Loading Tag

1. A parent loading scope indicates that vendor data is being read.
2. `useLoadingScope` returns `true`.
3. `VendorTag` returns the internal skeleton instead of resolving type content.
4. The skeleton preserves the selected size and any hidden layout state.
5. Once the scope clears, the normal tag is rendered from the current props.

## Usage Guidance

Use `VendorTag` when the UI needs a compact vendor status, classification, capability, pricing, or selection label. Prefer the semantic `type` value over manually reproducing the icon and color conventions.

```tsx
<VendorTag type="open-source" accentColor={vendorAccent} />
<VendorTag type="secured" text="Verified" size="sm" />
<VendorTag type="manual" />
```

For a classification whose server value is not represented by one of the specialized `type` values, use `classification` and pass the classification key through `text`.

```tsx
<VendorTag type="classification" text={vendor.classification} />
```

The snippets illustrate the component contract. The consuming application should import the component through the OpenFrame Frontend Core package's supported public entry point rather than relying on the upstream source-file path.

## Extension And Maintenance Considerations

- Add new classification metadata to the shared vendor-classification configuration so labels, groups, tones, and icons remain data-driven.
- Add a new fixed tag type to `VendorTagProps` and the `getTagContent` switch together; the union alone does not create rendering behavior.
- Reuse the shared icon resolver for configuration-driven icons instead of importing individual icons into this module.
- Keep the skeleton frame and label sizing synchronized with the loaded tag when changing dimensions or typography.
- Preserve the unknown-classification fallback so server additions do not cause blank or crashing vendor cards.
- Treat `accentColor` as an optional presentation override and retain token-based defaults for hosts that do not provide one.

## Operational Boundaries

Vendor Tag Components does not own:

- Vendor classification definitions or server validation.
- Vendor data retrieval or caching.
- Loading-scope lifecycle management.
- Icon registration and the complete icon catalog.
- Application navigation, interaction handlers, or analytics.

Those concerns remain in the shared classification utilities, loading infrastructure, icon registry, and consuming views. This separation keeps the module deterministic and makes it safe to reuse in different vendor-oriented interfaces.

## Summary

Vendor Tag Components is a small presentation layer with a broad consistency role. `VendorTag` converts vendor-related semantic types into uniform labels, icons, sizing, colors, and loading states. `VendorClassificationIcon` keeps configured classification icon behavior centralized and lazy. Together they provide a stable UI contract while allowing classification metadata and host accent colors to evolve independently of the tag frame.
