# Tool Icon

The Tool Icon module provides a small, reusable React component for rendering a tool's monochrome brand mark. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by applications in the OpenFrame OSS Frontend ecosystem.

The module does not maintain a hard-coded icon catalog. Instead, it derives an icon name from the tool identifier, resolves that name through the shared icon library, caches the result, and renders the resolved icon component with the requested size and CSS class.

## Module Scope

| Item | Details |
| --- | --- |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Module source | [`tool-icon.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tool-icon.tsx) |
| Core components | `ToolIcon`, `ToolIconProps` |
| Rendering model | React functional component using a dynamically resolved icon component |
| Default size | `16` |
| Missing icon behavior | Returns `null` |

The package is an upstream dependency of OpenFrame OSS Frontend. The frontend consumes the package through the pinned preview artifact recorded in the repository ecosystem metadata.

## Responsibilities

The Tool Icon module has four focused responsibilities:

1. Accept a typed tool identifier and presentation options.
2. Convert the identifier from an underscore-separated tool type into candidate icon names.
3. Resolve the first matching `-logo-grey` icon through the shared icon library.
4. Render the icon with `createElement`, or render nothing when no matching mark exists.

It deliberately does not define the icon artwork, import individual icon components, or maintain a separate list of supported tools.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["OpenFrame UI Consumer"] --> ToolIcon["ToolIcon"]
    ToolIcon --> Resolver["toolIcon resolver"]
    Resolver --> Candidates["Generated logo candidates"]
    Candidates --> FindIcon["findIcon"]
    FindIcon --> IconSet["Shared icon set"]
    ToolIcon --> Render["React createElement"]
    IconSet --> Render
    Render --> Output["Grey currentColor mark or null"]
```

The component is a presentation boundary around the shared icon resolver. The resolver owns lookup and caching, while `ToolIcon` owns the React-facing props and final rendering.

## Core Components

### ToolIconProps

`ToolIconProps` describes the public component contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `toolType` | `ToolType` | Required | Tool identifier used to derive the icon name. |
| `size` | `number` | `16` | Size passed to the resolved icon component. |
| `className` | `string` | `undefined` | Optional CSS class passed to the resolved icon component. |

`ToolType` is supplied by the shared tool type definitions. The current value set includes `FLEET_MDM`, `MESHCENTRAL`, `AUTHENTIK`, `OPENFRAME`, `OPENFRAME_CHAT`, `OPENFRAME_CLIENT`, `OPENFRAME_RMM`, `OSQUERY`, `SYSTEM`, `MICROSOFT_365`, and `GOOGLE_WORKSPACE`.

The shared tool definitions also provide human-readable labels, but `ToolIcon` does not use those labels. Icon resolution is based on the enum-style identifier in `toolType`.

### ToolIcon

`ToolIcon` is a typed React function component with the following behavior:

1. It applies a default size of `16` when `size` is omitted.
2. It calls the internal resolver with `toolType`.
3. If a component is found, it invokes `createElement` with the resolved icon, `size`, and `className`.
4. If resolution returns `null`, it returns `null` and produces no placeholder markup.
5. It exposes the React display name `ToolIcon` for debugging and component inspection.

The icon component is created by the shared icon set rather than by Tool Icon itself. This keeps the module small and allows icon assets to be added to the shared set without changing this component.

## Icon Resolution Algorithm

The internal `toolIcon` function resolves icons by convention. Given a tool type, it:

1. Checks the module-level `TOOL_ICONS` cache.
2. Converts the identifier to lowercase.
3. Splits it on underscores and removes empty segments.
4. Joins the longest prefix with hyphens and appends `-logo-grey`.
5. Calls `findIcon` for the candidate.
6. If the candidate is missing, removes one trailing word and tries again.
7. Stores the resulting component or `null` in the cache.
8. Returns the cached result on subsequent renders.

For example, `OPENFRAME_CHAT` produces candidates in this order:

```text
openframe-chat-logo-grey
openframe-logo-grey
```

This longest-prefix strategy lets product-specific tools use the most specific available product mark and gracefully fall back to the parent product mark. The same strategy applies to identifiers such as `OPENFRAME_CLIENT` and `OPENFRAME_RMM`.

```mermaid
flowchart TD
    Start["Receive tool type"] --> Cache["Check TOOL_ICONS cache"]
    Cache -->|"Hit"| Cached["Return cached icon or null"]
    Cache -->|"Miss"| Normalize["Lowercase and split on underscores"]
    Normalize --> Candidate["Build longest-prefix logo candidate"]
    Candidate --> Lookup["Call findIcon"]
    Lookup -->|"Found"| Store["Cache icon component"]
    Lookup -->|"Missing and words remain"| Shorten["Remove one trailing word"]
    Shorten --> Candidate
    Lookup -->|"Missing and no words remain"| StoreNull["Cache null"]
    Store --> Render["Render resolved icon"]
    StoreNull --> Empty["Render nothing"]
    Cached --> Done["Finish"]
    Render --> Done
    Empty --> Done
```

## Naming Convention

Each resolved mark follows the shared icon-set convention `<tool>-logo-grey`. The grey variant is intended to use `currentColor`, so a group of tool marks can inherit the color of its surrounding text or row.

The resolver does not enumerate supported tools. A tool becomes drawable when an icon with the expected name is present in the shared icon set. Consequently:

- Adding a new tool type does not require editing `tool-icon.tsx` if its icon follows the naming convention.
- A tool type without a matching icon produces no mark.
- `SYSTEM` is explicitly documented as having no mark, so it normally resolves to `null` unless a matching icon is later added.
- Product-part tools first try their complete identifier and then progressively shorter prefixes.

## Render And Data Flow

```mermaid
sequenceDiagram
    participant Caller as UI Consumer
    participant Component as ToolIcon
    participant Cache as TOOL_ICONS Cache
    participant Library as Icon Library
    participant Icon as Resolved Icon
    Caller->>Component: Render with toolType, size, className
    Component->>Cache: Look up toolType
    alt Cache hit
        Cache-->>Component: Icon component or null
    else Cache miss
        Component->>Library: Resolve longest-prefix logo name
        Library-->>Component: Icon component or null
        Component->>Cache: Store result
    end
    alt Icon exists
        Component->>Icon: createElement with size and className
        Icon-->>Caller: Render currentColor logo mark
    else Icon missing
        Component-->>Caller: Render null
    end
```

## Dependency Relationships

### Shared Tool Types

`ToolIconProps` imports `ToolType` from the shared tool type definitions. This gives callers compile-time protection against arbitrary tool identifiers and keeps the component aligned with the platform's tool vocabulary.

The tool type definitions also expose `ToolTypeValues` and `toolLabels`. Those values are useful to callers when constructing tool records or visible labels, but the Tool Icon implementation only requires the `ToolType` type.

### Icon Library

The module imports `findIcon` from the shared chat icon utilities. `findIcon` accepts an icon name, resolves it through the icon-reference and icon-loading infrastructure, and returns either an `IconComponent` or `null`.

The icon component type is used only at the boundary between the resolver and React. Tool Icon does not know whether the underlying mark is implemented as an imported SVG component, a lazily loaded icon, or another supported icon-set representation.

```mermaid
flowchart TD
    Props["ToolIconProps"] --> Type["ToolType"]
    Resolver["toolIcon"] --> Find["findIcon"]
    Find --> Ref["Icon reference resolution"]
    Ref --> Loading["Icon loading infrastructure"]
    Loading --> Component["IconComponent"]
    Component --> React["createElement"]
```

## Caching Behavior

`TOOL_ICONS` is a module-level `Map<string, IconComponent | null>`. It caches both successful resolutions and misses.

Caching a successful lookup prevents repeated icon-library resolution for the same tool type. Caching `null` is equally important: an unsupported or intentionally markless tool is not repeatedly looked up on every render.

The cache key is the original `toolType` string, while candidate generation is performed only on a cache miss. The cache is process-local to the JavaScript module instance; it is not persisted to storage and has no invalidation API.

## Usage Pattern

A consumer supplies a valid tool type and can override the presentation defaults:

```tsx
<ToolIcon toolType="OPENFRAME_CHAT" />
<ToolIcon toolType="FLEET_MDM" size={20} className="text-muted" />
```

The examples show the component contract rather than a separate wrapper API. Consumers should use the shared `ToolType` values instead of inventing identifiers, because resolution depends on the identifier's underscore-separated words.

## Failure And Edge-Case Behavior

| Situation | Result |
| --- | --- |
| A matching full tool logo exists | The full `<tool>-logo-grey` mark is rendered. |
| A full product-tool logo is absent but a parent logo exists | The resolver falls back to the longest matching parent prefix. |
| No candidate exists | `ToolIcon` returns `null`. |
| The tool identifier contains repeated or leading underscores | Empty words are filtered before candidate generation. |
| `size` is omitted | The resolved icon receives size `16`. |
| `className` is omitted | The resolved icon receives no class name value. |
| The same tool is rendered repeatedly | The cached component or `null` is reused. |

No fallback glyph, text label, warning, or exception is generated by the component when an icon cannot be found. Callers that require a visible fallback must compose one outside Tool Icon.

## Maintenance Guidance

When adding or changing a tool:

1. Add or update the shared `ToolType` definition and its label where appropriate.
2. Add the corresponding shared icon-set mark using the `<tool>-logo-grey` naming convention.
3. For product-part tools, verify that the most specific name and intended parent fallback are both correct.
4. Keep icon lookup name-based rather than importing an icon directly into Tool Icon.
5. Preserve the `null` behavior for tools that intentionally have no mark.

The primary implementation reference is the upstream [`tool-icon.tsx` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tool-icon.tsx).