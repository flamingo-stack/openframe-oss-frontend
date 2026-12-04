# Build And Delivery Scripts

The Build And Delivery Scripts module provides the build-time and delivery-time helpers used by the OpenFrame OSS Frontend application. The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by `apps/web` through the pinned package snapshot recorded in this repository's dependency graph.

Its responsibilities are deliberately operational rather than user-facing:

- Generate per-icon dynamic loaders and compact icon-name registries.
- Inline or route-load CSS in a Next.js application without losing styles during client navigation or deployment skew.
- Discover the source files that contribute to a package build.
- Stamp built package copies so local snapshots can be compared with the source checkout that produced them.

The module contains 10 core components across five source files. The JavaScript files contain executable build or browser-runtime behavior; the declaration files publish the TypeScript contracts used by the application configuration.

## Module Position

Build And Delivery Scripts is a child of the repository's ESLint Configuration And Scripts area. It is not a page or feature module. Instead, it supports the application build and the generated assets used by feature modules such as icon rendering and route styling.

The implementation comes from the OpenFrame OSS Library repository at the pinned package snapshot `@flamingo-stack/openframe-frontend-core@0.0.977`. The library source is assembled into the frontend application's build and runtime tooling; it is not reimplemented locally in this repository.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend apps/web"] -->|"consumes pinned npm artifact"| Core["OpenFrame Frontend Core"]
    Core --> Icons["Icon Generation"]
    Core --> Styles["Next.js Route Styles"]
    Core --> Stamps["Source Stamps"]
    Icons --> Assets["Generated Icon Assets"]
    Styles --> Browser["Browser Stylesheets"]
    Stamps --> Packages["Built Package Copies"]
```

## Responsibilities At A Glance

| Area | Components | Primary Outcome |
| --- | --- | --- |
| Icon generation | `listGeneratedIcons`, `listLucideNames`, `renderIconLoaders`, `renderIconNames`, `writeIconLoaders` | Generated icon modules are loaded individually instead of shipping the complete icon set to every page. |
| Stylesheet typing and configuration | `MeasureStylesheetOptions`, `AppStyleSourcesOptions` | Next.js configuration can measure stylesheets and identify the files imported by served routes. |
| Route-style delivery | `RouteStyle` | Server-rendered route CSS and the complete stylesheet remain available across hydration, navigation, and deployment changes. |
| Source identity | `sourceStamp`, `builtStamp` | A built package can be checked against the exact source and build configuration that produced it. |

## Architecture Overview

The module has three cooperating pipelines. The icon pipeline reads generated category indexes and writes generated TypeScript tables. The style pipeline connects build configuration, server rendering, and browser loading. The source-stamp pipeline fingerprints build inputs and persists the result in the package distribution.

```mermaid
flowchart TD
    Inputs["Source Trees And Build Configuration"] --> IconPipeline["Icon Generation Pipeline"]
    Inputs --> StylePipeline["Style Delivery Pipeline"]
    Inputs --> StampPipeline["Source Stamp Pipeline"]
    IconPipeline --> IconSet["Generated Icon Set"]
    IconPipeline --> LoaderTable["Per-Icon Loader Table"]
    IconPipeline --> NameTable["Icon Name Sets"]
    StylePipeline --> RouteSheet["Route CSS"]
    StylePipeline --> CompleteSheet["Complete CSS"]
    StampPipeline --> StampFile["dist/source-stamp.json"]
    LoaderTable --> AppRuntime["Application Runtime"]
    NameTable --> AppRuntime
    RouteSheet --> AppRuntime
    CompleteSheet --> AppRuntime
```

## Icon Generation Pipeline

The icon generator creates the lookup data required by the application's name-based icon resolver. It treats each generated category index as the authority for the icon set, rather than maintaining a second hand-written inventory.

### Discovering Generated Icons

`listGeneratedIcons` scans the generated icon directory, keeps directory entries that represent categories, sorts the categories, and reads each category's `index.ts`. Every line must match the expected re-export form. Each exported name is filtered through the `Icon` naming convention so adjacent constants, such as path data, are not mistaken for components.

The result is a sorted list of objects containing an icon export name and a relative module path. Strict parsing is useful here: malformed generated exports fail the build instead of silently producing an incomplete loader table.

`listLucideNames` obtains the installed Lucide React dynamic import table through Node's module loader and returns its keys in sorted order. This keeps the generated Lucide name registry aligned with the installed dependency rather than with a manually copied list.

### Rendering Loader Tables

`renderIconLoaders` converts the discovered icon list into a generated `ICON_LOADERS` record. Each record value is a function that dynamically imports one module and returns that module's named icon export as the default component. The generated output also declares the shared loader prop shape: optional size, class name, and color values.

This design changes the cost of name-based icon rendering from importing the complete icon set to loading only the icons a page actually draws. The generated file is intentionally marked as generated and should not be edited by hand.

```mermaid
flowchart TD
    CategoryIndexes["Generated Category Indexes"] --> ListIcons["listGeneratedIcons"]
    LucidePackage["Installed Lucide Import Table"] --> ListLucide["listLucideNames"]
    ListIcons --> RenderLoaders["renderIconLoaders"]
    ListIcons --> RenderNames["renderIconNames"]
    ListLucide --> RenderNames
    RenderLoaders --> LoaderFile["icon-loaders.ts"]
    RenderNames --> NamesFile["icon-names.ts"]
    LoaderFile --> LazyImport["Load One Icon Module"]
    NamesFile --> NameCheck["Check Whether A Name Exists"]
```

### Writing Generated Outputs

`writeIconLoaders` runs both discovery functions, writes `icon-loaders.ts` and `icon-names.ts` into the generated icon directory, and returns the number of generated icon loaders. When the module is invoked directly, its command-line entry point prints that count after generation.

The generated names file contains two registries:

- `ICON_SET_NAMES`, containing the export names represented by the generated icon loader table.
- `LUCIDE_ICON_NAMES`, containing the kebab-case names exposed by Lucide's dynamic import table.

Keeping names separate from loader functions makes existence checks relatively small. The larger dynamic import tables can then be fetched when the first named icon is actually rendered.

## Stylesheet Configuration And Measurement

The declaration file `next-styles.d.ts` describes the application-facing stylesheet helpers. These declarations are the contract for implementation code in the package and allow the frontend's Next.js configuration to remain type-safe.

### Inline And Route Styles

`withInlineStyles` augments a Next.js configuration with the experimental inline CSS setting. It supports both a direct configuration object and a configuration function, including asynchronous configuration functions.

`withRouteStyles` builds on that behavior. It enables inline styles and, when the specialized style build is active, makes per-route stylesheet data available to the server bundle. Other builds and development mode retain the inline-style behavior without requiring route-style output.

`RouteStyle` is the client-facing component that consumes this server-produced route information. Its server and browser behavior is intentionally different:

1. During server rendering, it obtains a resolver registered by the server-side route-style implementation.
2. It resolves CSS for the current pathname, or for the complete stylesheet when requested.
3. It emits a stable style identity based on the build and route-style namespace.
4. It emits a low-priority loader for the complete stylesheet.
5. During hydration and client navigation, it avoids duplicating the complete sheet already present in the document.

### Measuring Stylesheets

`MeasureStylesheetOptions` describes the inputs required by `measureStylesheet`: the project root, stylesheet input, Next.js configuration path, and optional environment variables. The measurement result includes the resolved CSS plus raw and Brotli-compressed byte counts. This allows build checks or reporting to compare the delivered stylesheet size using the same stylesheet that the application build produces.

### Identifying Style Sources

`AppStyleSourcesOptions` configures `appStyleSources`, which returns the files imported by the application's served routes for Tailwind content discovery. The options support an application directory, exclusions, an optional route resolver, aliases, and a first-paint mode.

`withRouteStylesTailwind` marks a Tailwind configuration for route-style builds. In that mode, route sheets carry their own utilities while the root sheet avoids generating duplicate utilities. `APP_TAILWIND_CONFIG` identifies where the application-specific configuration is retained.

```mermaid
flowchart LR
    NextConfig["Next.js Configuration"] --> InlineConfig["withInlineStyles"]
    NextConfig --> RouteConfig["withRouteStyles"]
    RouteConfig --> ServerBuild["Server Route-Style Build"]
    Sources["Served Route Imports"] --> AppSources["appStyleSources"]
    AppSources --> Tailwind["Tailwind Content Inputs"]
    Tailwind --> RouteSheets["Per-Route Stylesheets"]
    ServerBuild --> RouteSheets
    RouteSheets --> RouteStyle["RouteStyle"]
    RouteStyle --> InitialHTML["Server-Rendered HTML"]
    RouteStyle --> Navigation["Client Navigation"]
    RouteStyle --> Complete["Complete Stylesheet"]
```

## Route-Style Browser Behavior

`RouteStyle` protects the application from several stylesheet failure modes:

- A server-rendered page receives the CSS for its route before paint.
- The complete stylesheet is loaded after the document reaches the browser, without blocking initial paint.
- A client navigation does not repeatedly insert the same style block because every page uses the same build-scoped style identity.
- A browser-rendered error page can load the complete stylesheet when no server-rendered route rules exist.
- If a stylesheet belongs to an older deployment and fails to load, the loader can request the fallback address for the live deployment.

The component detects placeholder content before deciding that server rules exist. This prevents a build-time placeholder from suppressing the complete stylesheet and leaving the application without utility styles.

```mermaid
sequenceDiagram
    participant Server as Server Render
    participant Route as RouteStyle
    participant Document as Browser Document
    participant Sheet as Complete Stylesheet
    Server->>Route: Resolve CSS for pathname
    Route->>Document: Emit route style and low-priority loader
    Document->>Sheet: Load complete sheet after HTML reaches browser
    Route->>Route: Check existing sheet during hydration
    Route->>Document: Reuse stable build-scoped style identity
    Document->>Sheet: Load complete sheet after client navigation when needed
    Sheet-->>Document: Provide remaining route utilities
```

## Source-Stamp Pipeline

The source-stamp script gives a built package a content identity. It hashes every file under `src/` and the build configuration files that exist at the package root:

- `package.json`
- `tsup.config.ts`
- `tailwind.config.ts`
- `tsconfig.json`
- `tsconfig.declarations.json`

Paths are normalized relative to the package root and sorted before hashing. Each file contributes its path and a SHA-256 digest of its contents. This makes the stamp sensitive to uncommitted edits and content changes while avoiding reliance on file timestamps or Git metadata.

`sourceStamp` computes the fingerprint for a package root, defaulting to the package containing the script. `builtStamp` reads `dist/source-stamp.json` from a package copy and returns its stored stamp, or `null` when the file is missing, malformed, or has no usable stamp.

When invoked with the `write` argument, the script creates the distribution directory as needed and writes the current stamp to `dist/source-stamp.json`. Without that argument, it prints the computed stamp instead.

```mermaid
flowchart TD
    PackageSources["src Files"] --> Fingerprint["sourceStamp"]
    BuildConfig["Build Configuration Files"] --> Fingerprint
    Fingerprint --> Stamp["SHA-256 Source Fingerprint"]
    Stamp --> WriteStamp["Write dist/source-stamp.json"]
    BuiltCopy["Built Package Copy"] --> ReadStamp["builtStamp"]
    ReadStamp --> Compare["Compare Built Copy With Checkout"]
    Stamp --> Compare
    Compare --> Fresh["Use Snapshot When Stamps Match"]
    Compare --> Rebuild["Rebuild Snapshot When Stamps Differ"]
```

## Component Reference

### `generate-icon-loaders.mjs`

- `listGeneratedIcons`: Reads category indexes and returns sorted generated icon names and paths.
- `listLucideNames`: Reads Lucide's installed dynamic import table and returns sorted names.
- `renderIconLoaders`: Produces the per-icon dynamic loader source.
- `renderIconNames`: Produces the generated icon and Lucide name registries.
- `writeIconLoaders`: Writes both generated TypeScript files and returns the loader count.

Source: [`generate-icon-loaders.mjs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/scripts/generate-icon-loaders.mjs)

### `next-styles.d.ts`

- `MeasureStylesheetOptions`: Type contract for stylesheet measurement inputs.
- `withInlineStyles`: Adds inline CSS behavior to a Next.js configuration.
- `measureStylesheet`: Measures resolved CSS and reports raw and Brotli sizes.
- `resolveImports`: Resolves stylesheet imports to absolute package-aware paths.
- `withRouteStyles`: Adds route-style build behavior while preserving inline styles elsewhere.
- `fullSheetUrl`: Computes the complete stylesheet address for a build and optional deployment.
- `skewDeploymentId`: Determines the deployment selected by a skew-protected host.

Source: [`next-styles.d.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/scripts/next-styles.d.ts)

### `route-styles-client.mjs`

- `RouteStyle`: Coordinates server-rendered route CSS, hydration, client navigation, and complete-sheet fallback loading.

Source: [`route-styles-client.mjs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/scripts/route-styles-client.mjs)

### `source-stamp.mjs`

- `sourceStamp`: Computes a deterministic content fingerprint for source and build inputs.
- `builtStamp`: Reads the fingerprint embedded in a built package copy.

Source: [`source-stamp.mjs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/scripts/source-stamp.mjs)

### `style-sources.d.ts`

- `AppStyleSourcesOptions`: Type contract for route-import and Tailwind source discovery.
- `appStyleSources`: Lists files imported by served application routes.
- `withRouteStylesTailwind`: Configures Tailwind for route-owned utility sheets.
- `APP_TAILWIND_CONFIG`: Symbol used to retain the application's own Tailwind configuration.

Source: [`style-sources.d.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/scripts/style-sources.d.ts)

## Operational Invariants

The following invariants are important when changing or consuming this module:

1. Generated icon loaders must be derived from category indexes so a loader cannot reference an icon absent from the generated set.
2. Generated outputs must remain generated; changes belong in the generator or the source icon set, not in `icon-loaders.ts` or `icon-names.ts`.
3. The route-style server implementation must register the resolver before `RouteStyle` renders on the server. Otherwise, the component fails rather than silently rendering a page without utilities.
4. The complete stylesheet must remain available as a fallback for client-rendered pages and deployment-skew failures.
5. Source stamps must include both source files and build configuration because either affects the resulting package.
6. A missing built stamp means “unknown,” not “fresh.” Consumers should rebuild or otherwise handle the unstampable copy explicitly.

## Change And Validation Guidance

When modifying this module or its consumers:

- Regenerate icon outputs after changing generated categories, icon exports, or the installed Lucide version.
- Verify that the generated name registries and loader table describe the same icon set.
- Exercise server rendering, hydration, client navigation, and a browser-rendered error path when changing route-style behavior.
- Check both raw and Brotli stylesheet measurements when changing Tailwind sources or route-style configuration.
- Verify that a source edit, build-configuration edit, and missing `dist/source-stamp.json` each produce the expected stamp behavior.
- Preserve the pinned `@flamingo-stack/openframe-frontend-core` package relationship unless the dependency is intentionally upgraded.

## Summary

Build And Delivery Scripts is the operational boundary between source modules and the assets delivered by the OpenFrame OSS Frontend. It keeps icon loading granular, makes route CSS available at the right time, and gives built package copies a verifiable source identity. Together, these mechanisms improve startup behavior, stylesheet reliability, and the reproducibility of local package development without adding feature-specific logic to the application.
