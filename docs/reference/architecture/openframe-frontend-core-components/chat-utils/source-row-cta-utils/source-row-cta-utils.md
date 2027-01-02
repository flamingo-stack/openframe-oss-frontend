# Source Row Cta Utils

## Overview

The Source Row Cta Utils module centralizes the interaction contract for source rows rendered near chat. It answers the question, “What does clicking this row do?” consistently across source chips, inline cards, and search-result rows.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its primary implementation is the `source-row-cta.ts` utility from the OpenFrame OSS Library:

- [Source Row CTA implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/source-row-cta.ts)
- [Fade Preview implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/fade-preview.tsx)
- [Feature Card implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/feature-card.tsx)

The module has two closely related responsibilities:

1. **Source-row decision logic** — resolve the source icon, destination URL, owning platform, Ask eligibility, and the `ChatRef` used by the Ask flow.
2. **Shared presentation primitives** — provide progressive disclosure and feature-card layouts that can host source-related content without each surface reimplementing layout behavior.

## Module Role in OpenFrame OSS Frontend

OpenFrame OSS Frontend is an application that consumes the OpenFrame OSS Library's frontend-core package. Source-row decisions therefore remain host-aware: the library supplies safe, deterministic behavior while the application can inject runtime URL composition and document-type mappings.

```mermaid
flowchart LR
    source_surface["Source Surface"] --> source_resolver["Source Row CTA Resolver"]
    source_resolver --> icon_registry["Icon Registry"]
    source_resolver --> url_composer["Host URL Composer"]
    source_resolver --> ask_flow["Ask Drill-in Flow"]
    source_resolver --> safe_href["Safe Href Filter"]
    source_resolver --> source_contract["SourceRowCTA Contract"]
    source_contract --> source_surface
    openframe_app["OpenFrame OSS Frontend"] --> frontend_core["Frontend Core Artifact"]
    frontend_core --> source_resolver
```

## Architecture Overview

The core resolver is intentionally a pure function. It performs no DOM access, network request, or logging. Each caller supplies a row and, optionally, host-specific context. The same input produces the same `SourceRowCTA` result regardless of whether the row originated in a chip, card, or search result.

```mermaid
flowchart TD
    row_input["SourceRowInput"] --> repo_resolution["Resolve Source Repository"]
    context["SourceRowContext"] --> repo_resolution
    repo_resolution --> icon_resolution["Resolve Icon and Label"]
    row_input --> url_resolution["Resolve and Sanitize URL"]
    context --> url_resolution
    row_input --> ask_resolution["Check Ask Eligibility"]
    repo_resolution --> chat_ref["Build ChatRef"]
    url_resolution --> chat_ref
    ask_resolution --> chat_ref
    icon_resolution --> result["SourceRowCTA"]
    url_resolution --> result
    ask_resolution --> result
    chat_ref --> result
```

## Core Contracts

### Source Row Input

`SourceRowInput` describes the source row supplied by a consuming surface:

- `sourceRepo` is the configured repository or table identifier used for icon lookup.
- `documentType` identifies the canonical document type used by the Ask flow.
- `id` is the row's primary-key value and is required for Ask eligibility.
- `title` is the display title copied into the resulting `ChatRef`.
- `externalUrl` is the server-resolved public destination, when one exists.
- `targetPlatform` identifies the platform owning the external destination.
- `path` carries an in-app route hint through the Ask flow for later inline-card rendering.

The row may omit `sourceRepo`. This is expected for inline cards that know the document type but do not know the originating table configuration.

### Source Row Context

`SourceRowContext` contains host-provided behavior:

- `tableIdForDocumentType` reverse-maps a document type to a source repository identifier.
- `composeContentUrl` applies the host's URL and platform-routing rules to a record.

The context is optional. When it is absent, the resolver can still provide a safe external URL, a fallback icon, and Ask metadata when the row contains an identifier and document type.

### Source Row CTA

`SourceRowCTA` is the normalized result returned to rendering surfaces:

| Field | Meaning |
| --- | --- |
| `icon` | React component for the source icon, always defined. |
| `iconLabel` | Human-readable icon label, normally the document type. |
| `href` | Safe destination URL, or `null` when no openable target exists. |
| `targetPlatform` | Destination-owning platform, or `null` when unavailable or unknown. |
| `askable` | Whether the row can enter the Ask drill-in flow. |
| `chatRef` | Prebuilt `ChatRef`, or `null` when the row is not askable. |

## Source Row Resolution Flow

`resolveSourceRowCTA` follows a stable sequence.

### Resolve the Source Repository

The explicit `row.sourceRepo` value takes precedence. If it is absent, the resolver calls `ctx.tableIdForDocumentType` with `row.documentType`, when both are available. If neither path succeeds, the repository remains `null` and icon resolution uses the fallback icon.

This allows callers with different amounts of metadata to share one resolver:

- Source chips and search results commonly supply `sourceRepo` directly.
- Inline cards can supply `documentType` and let the host reverse-map it.

### Resolve the Icon and Label

The icon path is:

1. Map `sourceRepo` through the source-icon configuration.
2. Resolve the resulting icon name from the brand icon registry.
3. Fall back to `FileText` when no repository or icon mapping is available.
4. Use `documentType` as the icon label, or `Source` when no document type is present.

The fallback is deliberate: consumers can always render an icon and accessible label without branching on missing configuration.

### Resolve and Sanitize the Destination

When `externalUrl`, `composeContentUrl`, and `documentType` are all present, the resolver canonicalizes the document type before invoking the host composer. The composed result supplies both the final address and its owning platform.

When no composer is supplied, an existing `externalUrl` is used directly. In both cases, the final URL passes through `safeHref`. Unsafe or invalid values, including hostile `javascript:` and `data:` URLs, become `null` rather than reaching the DOM.

No URL is synthesized by the library itself. The server or host runtime remains responsible for deciding the record's address.

### Determine Ask Eligibility

The row is askable only when both values are non-empty after trimming the identifier:

- `id`
- `documentType`

If the row is askable, the resolver builds a `ChatRef` containing:

- the original `documentType`
- `sourceRepo`, when resolved
- the trimmed identifier
- the row title
- the safe URL, which may be `null`
- the resolved target platform
- `metadata.path`, when an in-app path was supplied

The path metadata preserves doc-tree routing when the Ask flow later renders an inline card. Without it, the downstream card could fall back to a same-tab full-page navigation.

```mermaid
flowchart TD
    start["Input Row"] --> has_repo{{"Has Source Repository?"}}
    has_repo -->|"Yes"| use_repo["Use Explicit Repository"]
    has_repo -->|"No"| map_type["Reverse-map Document Type"]
    use_repo --> icon["Resolve Brand Icon"]
    map_type --> icon
    icon --> has_url{{"Has External URL?"}}
    has_url -->|"No"| no_href["Keep Href Null"]
    has_url -->|"Yes"| compose{{"Has Host Composer and Document Type?"}}
    compose -->|"Yes"| compose_url["Compose Canonical URL"]
    compose -->|"No"| direct_url["Use External URL"]
    compose_url --> sanitize["Apply Safe Href"]
    direct_url --> sanitize
    no_href --> ask_check["Check Trimmed ID and Document Type"]
    sanitize --> ask_check
    ask_check -->|"Both Present"| build_ref["Build ChatRef"]
    ask_check -->|"Missing Value"| no_ref["Keep ChatRef Null"]
    build_ref --> finish["Return SourceRowCTA"]
    no_ref --> finish
```

## Public Functions and Types

### `sourceRowCtxFromRuntime`

Builds a `SourceRowContext` from a runtime object containing `composeContentUrl`. It standardizes context wiring at source-chip and inline-card call sites. The helper does not add a document-type table map because that mapping is host-specific.

### `resolveSourceRowCTA`

The main resolver. It accepts a `SourceRowInput` and optional `SourceRowContext`, then returns the complete `SourceRowCTA` contract. It is suitable for every source-row surface because it has no UI or side effects.

### `resolveSourceIcon`

A smaller icon-only convenience helper. It accepts either:

- an object containing `sourceRepo` and `documentType`, or
- a string treated as `documentType` for backward compatibility.

It returns `{ Icon, label }` and uses the same repository mapping and fallback rules as the full CTA resolver. It is useful when a surface needs the tracking-strip or dropdown icon but does not need navigation or Ask metadata.

### `SourceRowInput`

The input data contract for a row. All fields except `title` are optional because source surfaces may receive partial data.

### `SourceRowContext`

The host extension contract for URL composition and document-type reverse mapping.

### `SourceRowCTA`

The normalized output contract used by source-row renderers and Ask handlers.

## Supporting Presentation Components

The module tree also associates two reusable UI components with this area. They do not decide source-row actions, but they provide standardized presentation behavior for content surrounding source rows.

### Fade Preview

`FadePreview` progressively discloses long content. It can:

- clamp content to a collapsed height,
- apply a bottom fade mask,
- render a “Show more” and “Show less” toggle,
- collapse to a measured number of visible items,
- fill a parent grid cell, and
- preserve layout stability during loading and hydration.

Its fixed-height and item modes measure the DOM with layout effects and `ResizeObserver`. In item mode, hidden items are made inert while collapsed so they are removed from keyboard navigation and the accessibility tree. When no disclosure is needed, the component returns its children without adding a wrapper.

### Feature Card Grid

`FeatureCardGrid` renders feature-card items in responsive one-, two-, three-, or four-column layouts. It supports:

- icons, media, eyebrow labels, titles, subtitles, badges, content, and footers,
- responsive hairline borders,
- per-item backgrounds and border removal,
- loading skeletons with matching grid geometry, and
- content-aware vertical alignment through pinned footers.

When a loading scope is active and the item list is empty, the grid renders a skeleton shaped by `FeatureCardGridSkeletonShape`. This keeps the loading layout consistent with the loaded card grid.

## Interaction and Data Flow

```mermaid
sequenceDiagram
    participant Surface as "Source Surface"
    participant Resolver as "CTA Resolver"
    participant Composer as "Host URL Composer"
    participant Registry as "Icon Registry"
    participant Ask as "Ask Handler"

    Surface->>Resolver: Provide row and optional context
    Resolver->>Registry: Resolve repository icon
    Registry-->>Resolver: Icon component or fallback
    Resolver->>Composer: Compose canonical record URL when configured
    Composer-->>Resolver: Href and target platform
    Resolver->>Resolver: Sanitize final href
    Resolver-->>Surface: Return SourceRowCTA
    Surface->>Ask: Start Ask flow with chatRef
    Ask-->>Surface: Render follow-up card with path metadata
```

## Safety, Accessibility, and Reliability

### URL Safety

All resolved destinations are passed through `safeHref`. A missing or rejected URL becomes `null`, allowing the caller to render an Ask-only action instead of emitting an unsafe link.

### Stable Fallbacks

The resolver always returns an icon component. Missing source configuration falls back to `FileText`, and missing document-type labels fall back to `Source`. This minimizes conditional rendering and prevents incomplete row data from breaking a surface.

### Canonical Document Types

When composing URLs, the resolver uses the canonical content-reference type rather than blindly forwarding a rail-vocabulary alias. This keeps URL composition aligned with the canonical vocabulary used by list URL generation.

### Ask Flow Continuity

The `ChatRef` carries the safe URL, platform, source repository, title, identifier, and optional path. These values allow the Ask handler and subsequent inline-card rendering to preserve the same routing and destination decisions as the original row.

### Progressive Disclosure Accessibility

`FadePreview` exposes expansion state through `aria-expanded`, removes hidden item rows from interaction with `inert`, and avoids rendering an unnecessary clamp when all content is already visible. Its toggle can also be hidden and removed from the tab order when no disclosure is available.

## Usage Guidance

Use `resolveSourceRowCTA` when a surface needs any combination of source icon, destination, platform, or Ask behavior. Pass the richest row data available and provide host context when the application owns URL composition or document-type mapping.

Use `resolveSourceIcon` only when the surface needs an icon and label. Avoid duplicating source-icon lookup, fallback behavior, or document-type reverse mapping in individual components.

Keep URL composition in the host runtime. The resolver should receive the server-provided `externalUrl` and the host's `composeContentUrl` rule rather than constructing application routes locally.

For long source-adjacent sections, compose `FadePreview` instead of reimplementing height clamping, fade masks, measurement, or toggle behavior. For grouped feature content, use `FeatureCardGrid` so loading geometry and responsive border rules remain shared.

## Dependency Summary

```mermaid
flowchart LR
    app["OpenFrame OSS Frontend"] --> artifact["Frontend Core Artifact"]
    artifact --> cta["Source Row CTA"]
    cta --> content_type["Canonical Content Ref Type"]
    cta --> source_icons["Source Icon Mapping"]
    cta --> icon_registry["Icon Registry"]
    cta --> href_safety["Safe Href"]
    cta --> chat_ref_type["Chat Ref Type"]
    artifact --> fade["Fade Preview"]
    fade --> resize["Resize Observer"]
    fade --> mask["Edge Fade Mask"]
    artifact --> cards["Feature Card Grid"]
    cards --> skeleton["Loading Skeletons"]
    cards --> card["Card Primitive"]
```

The application-specific URL composer and document-type reverse map are injected at runtime. This keeps the library reusable while allowing each host to preserve its own navigation and routing policy.
