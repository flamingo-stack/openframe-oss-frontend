# Styles

## Purpose

The Styles sub-module supports consistent formatting and route-aware stylesheet delivery for Next.js applications. It combines a shared Prettier contract with types for stylesheet measurement, route style rendering, and Tailwind content discovery.

Sources:

- [prettier-config/index.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/prettier-config/index.js)
- [next-styles.d.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/scripts/next-styles.d.ts)
- [route-styles-client.mjs](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/scripts/route-styles-client.mjs)
- [style-sources.d.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/scripts/style-sources.d.ts)

## Style Architecture

```mermaid
flowchart LR
    App["Next.js application"] --> Sources["appStyleSources"]
    Sources --> Tailwind["Route-aware Tailwind content"]
    Tailwind --> RouteBuild["Route stylesheet build"]
    RouteBuild --> Server["Server route CSS"]
    RouteBuild --> Complete["Complete stylesheet"]
    Server --> RouteStyle["RouteStyle component"]
    Complete --> RouteStyle
    RouteStyle --> Document["HTML head and browser stylesheet"]
```

## Shared Prettier Configuration

`prettierConfig` establishes the formatting half of the frontend contract:

- 120-column print width.
- Two spaces, no tabs.
- Semicolons and single quotes in JavaScript and TypeScript.
- Trailing commas in all supported positions.
- No automatic parentheses around a single arrow parameter.
- LF line endings.
- Absolute resolution of `prettier-plugin-tailwindcss`.

The Tailwind plugin is configured to inspect `cn`, `cva`, `clsx`, and `twMerge`, plus shared class-bearing JSX properties such as `triggerClassName`, `contentClassName`, `rowClassName`, and `wrapperClassName`. Resolving the plugin from the config file prevents formatting from changing when Prettier is run from a subdirectory or hook process.

## Route Styles Types

### `MeasureStylesheetOptions`

Describes the inputs needed to measure an application stylesheet: project root, stylesheet input, Tailwind configuration path, and optional environment values. The measurement result includes minified CSS, raw byte count, and Brotli-compressed byte count.

### `withInlineStyles`

Types a Next configuration wrapper that enables Next’s inline CSS behavior. It supports both object configurations and configuration functions, including asynchronous functions.

### `withRouteStyles`

Types the complete route-aware configuration wrapper. It enables inline styles and allows the server build to carry route stylesheet data. Development and other builds can fall back to inline behavior alone.

### `fullSheetUrl` and `skewDeploymentId`

`fullSheetUrl` describes the address of a build’s complete stylesheet using build ID, asset prefix, base path, and optional deployment ID. `skewDeploymentId` describes how a skew-protected host can identify the deployment receiving the current build, returning `null` when there is no applicable deployment.

## RouteStyle Client Behavior

`RouteStyle` renders a style element keyed by the build and a loader script for the complete stylesheet. During server rendering it obtains a resolver from a process-wide registry and asks it for the CSS rules for the current pathname. During browser rendering it leaves the style content empty so React can preserve the server-rendered copy by its stable `href`.

```mermaid
sequenceDiagram
    participant Server as "Server render"
    participant Route as "RouteStyle"
    participant Browser as "Browser"
    participant Sheet as "Complete stylesheet"

    Server->>Route: Resolve rules for pathname
    Route-->>Browser: Render route CSS and loader metadata
    Browser->>Route: Hydrate with stable style address
    Route->>Sheet: Load complete sheet at low priority
    Sheet-->>Browser: Provide remaining route utilities
```

The client loader avoids duplicate full-sheet links. If a stylesheet from a previous deployment is unavailable, it asks the marker logic for a fallback live-build URL and retries once. If the server did not provide meaningful rules, the effect loads the complete sheet itself.

## Tailwind Source Discovery

`AppStyleSourcesOptions` describes how to discover the files imported by served routes for Tailwind content scanning. It supports an application directory, exclusions, an optional route module and export, aliases, and first-paint behavior.

`appStyleSources` returns the discovered source files. `withRouteStylesTailwind` wraps a Tailwind configuration so the root sheet does not independently generate utilities when route styles are responsible for them. `APP_TAILWIND_CONFIG` identifies where the application’s complete-sheet configuration is retained.

## Operational Considerations

- Keep the complete stylesheet as a fallback for client navigation and browser-rendered error shells.
- Preserve the stable build-specific style address so hydration does not discard server CSS.
- Use the measured Brotli size when evaluating stylesheet delivery cost.
- Disable embedded GraphQL formatting locally only when avoiding Prettier’s embedded-language churn is intentional.
