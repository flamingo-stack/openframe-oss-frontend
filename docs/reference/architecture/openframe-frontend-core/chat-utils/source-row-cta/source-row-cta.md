# Source Row Cta

The Source Row Cta module is the shared decision layer for chat-adjacent source rows. It answers one question consistently across source chips, inline cards, and search-result rows: what icon should represent the source, where should the row navigate, and can the user ask about it?

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in the OpenFrame OSS Frontend repository. Its implementation is the library file [`source-row-cta.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/source-row-cta.ts).

## Purpose And Scope

Source rows can originate from different surfaces and can represent different kinds of content. Some rows have a public or platform-owned URL, while document-table rows are addressed through an in-app tree path. Some callers know the source repository identifier, while inline cards may know only the document type. The Source Row Cta module normalizes these differences into one `SourceRowCTA` result.

The module deliberately remains a pure library utility:

- It performs no DOM work, network requests, or logging.
- It does not construct application routes itself.
- It delegates URL composition to the host runtime through `composeContentUrl`.
- It sanitizes the final URL before returning it to a renderer.
- It creates the `ChatRef` needed by an Ask drill-in when both an identifier and document type are present.

## Architectural Position

The module sits between chat source data and presentation surfaces. It consumes source-row fields plus host routing context, then returns a presentation-ready icon and navigation contract.

```mermaid
flowchart LR
    Data["Source Row Data"] --> Resolver["Source Row Cta Resolver"]
    Runtime["Host Runtime Context"] --> Resolver
    Resolver --> Icon["Icon And Accessibility Label"]
    Resolver --> Link["Safe Destination And Platform"]
    Resolver --> Ask["Ask Eligibility And Chat Reference"]
    Icon --> Surfaces["Source Chips, Inline Cards, Search Results"]
    Link --> Surfaces
    Ask --> Surfaces
```

The module belongs to the chat utility layer of the shared frontend library. It relies on shared icon, content-reference, document-path, source-grouping, and URL-safety utilities rather than duplicating those policies locally.

## Module Components

The module exports three data contracts and three operational helpers.

| Component | Kind | Responsibility |
| --- | --- | --- |
| `SourceRowInput` | Interface | Describes the source row supplied by a caller. |
| `SourceRowContext` | Interface | Supplies optional host-specific table lookup and URL-composition behavior. |
| `SourceRowCTA` | Interface | Describes the normalized icon, link, platform, and Ask contract. |
| `sourceRowCtxFromRuntime` | Function | Adapts a runtime object into a `SourceRowContext`. |
| `resolveSourceRowCTA` | Function | Resolves the complete CTA contract for a row. |
| `resolveSourceIcon` | Function | Resolves only the source icon and label for lightweight consumers. |

## Input Contract

`SourceRowInput` contains the row data needed for icon selection, navigation, and Ask eligibility.

| Field | Meaning | Effect |
| --- | --- | --- |
| `sourceRepo` | `RagTableConfig.id`, such as `blog-posts`. | Drives source icon lookup when present. |
| `documentType` | The configured content type, such as `blog_post`. | Drives canonical URL vocabulary and Ask reference type. |
| `id` | The row primary-key value. | Required, after trimming, for Ask eligibility. |
| `title` | Display title for the row. | Copied into the generated `ChatRef`. |
| `externalUrl` | Resolved URL for rows with a viewer. | Used as record input to the host composer or as a fallback without a composer. |
| `targetPlatform` | Platform owning the external destination. | Passed to the host composer and returned with the destination. |
| `path` | In-app navigator path for a document row. | Sanitized and passed as the composer slug when no external URL is present. |

All fields except `title` are optional because different surfaces provide different subsets of source metadata.

## Context Contract

`SourceRowContext` lets the host supply application-specific knowledge without moving routing policy into the shared library.

### Document-Type Reverse Lookup

`tableIdForDocumentType` maps a document type back to a table identifier. This is useful for inline cards, which may know `ref.type` but not the source repository. If the mapping is absent or misses, icon selection falls back to the default `FileText` icon.

### Content URL Composition

`composeContentUrl` is the host's single address rule. The resolver passes it:

- A canonicalized content type from `canonicalContentRefType`.
- The trimmed row identifier.
- A sanitized document path as `slug` when the row is a document-table row.
- The row's external URL and target platform when available.

The host decides whether the destination is an in-app relative URL, a URL on another platform, or no destination at all. The library does not infer a route from the document type and identifier.

## Output Contract

`resolveSourceRowCTA` returns a `SourceRowCTA` object.

| Field | Meaning |
| --- | --- |
| `icon` | A React component for the source icon. It is always defined and defaults to `FileText`. |
| `iconLabel` | Human-readable label for the icon. It uses `documentType` when available, otherwise `Source`. |
| `href` | A safe destination URL, or `null` when the row cannot be opened. |
| `targetPlatform` | The platform owning the destination, or `null` when there is no openable target. |
| `askable` | `true` only when the trimmed identifier and document type are both non-empty. |
| `chatRef` | A prebuilt `ChatRef` for Ask, or `null` when the row is not askable. |

## Resolution Flow

The resolver follows a fixed sequence so every surface gets the same result for the same row and context.

```mermaid
flowchart TD
    Start["Receive Source Row And Context"] --> Repo["Resolve Source Repository"]
    Repo --> Icon["Resolve Source Icon And Label"]
    Icon --> Kind{{"Document Table Row?"}}
    Kind -->|"Yes"| Path["Sanitize In-App Path"]
    Kind -->|"No"| Record["Use External URL Input"]
    Path --> Compose{{"Host Composer Available?"}}
    Record --> Compose
    Compose -->|"Yes"| Host["Compose Canonical Content URL"]
    Compose -->|"No"| Fallback["Use Safe External URL"]
    Host --> Safe["Apply URL Safety Check"]
    Fallback --> Safe
    Safe --> Ask["Check Trimmed Id And Document Type"]
    Ask --> Result["Return Source Row Cta Contract"]
```

### 1. Resolve The Source Repository

The resolver prefers `row.sourceRepo`. If it is absent, it calls `ctx.tableIdForDocumentType` with `row.documentType` when both are available. If no mapping is available, it uses `null`.

This makes the resolver compatible with both source chips and inline cards without requiring each caller to reconstruct the same reverse lookup.

### 2. Resolve The Icon

The internal icon helper maps the source repository through `getSourceIconName`, then resolves the resulting icon name with `resolveIcon` using the brand variant. When no icon name resolves, the result is the `FileText` icon. The label is the document type or the generic label `Source`.

The same icon policy is used by `resolveSourceIcon`, which is intended for consumers that do not need navigation or Ask metadata.

### 3. Select The Addressing Strategy

A row is treated as a document row when its `documentType` is included in `DOC_TABLE_TYPES`. Document rows use their sanitized `path` as the composer slug when they do not have an `externalUrl`. All other rows use `externalUrl` as their record address.

When the host supplies `composeContentUrl`, the resolver calls it only when a document type and an address input are available. The document type is first normalized with `canonicalContentRefType` so host configuration matches the canonical content vocabulary.

### 4. Apply URL Safety

The composed URL, or the direct external URL fallback, is passed through `safeHref`. Unsafe values such as `javascript:` or `data:` are converted to no destination. This protects the DOM boundary from hostile or malformed retrieval data.

### 5. Determine Ask Eligibility

The resolver trims `row.id` and stores the result as `idValue`. Ask is enabled only when `idValue` and `row.documentType` are both truthy. The resulting `ChatRef` contains the type, optional source repository, identifier, title, resolved URL, and target platform.

If the row has a path, the path is preserved in `chatRef.metadata.path`. This allows a later inline card created from the Ask reference to retain the same document-tree routing behavior as the original source row.

## URL And Ask Interaction

Navigation and Ask are independent outcomes. A row can be askable without having a clickable destination, because the Ask contract requires only an identifier and document type. Conversely, a row can have a safe `href` but not be askable when either of those fields is missing.

```mermaid
flowchart LR
    Row["Source Row"] --> Address["Address Resolution"]
    Row --> Identity["Identity Check"]
    Address --> Href["Href Or Null"]
    Identity --> Askable["Askable Or Not Askable"]
    Identity --> Ref["ChatRef Or Null"]
```

The `url` stored in `ChatRef` is the already-resolved `href`, so downstream Ask handling can preserve the same destination decision made for the source row.

## Helper Behavior

### `sourceRowCtxFromRuntime`

This adapter accepts a runtime object with an optional `composeContentUrl` function and returns a `SourceRowContext`. It centralizes the wiring used at source-chip and inline-card call sites. It does not add a table reverse map because the runtime adapter only receives the composer in this contract.

### `resolveSourceRowCTA`

This is the complete, pure resolver. It is appropriate when a surface needs the icon, open action, platform ownership, and Ask action together.

Its default context is empty, so callers can safely invoke it without host services. In that mode, a row with an `externalUrl` can still use that URL after safety filtering, while a document row without a composer does not receive a path-derived link.

### `resolveSourceIcon`

This convenience helper returns `{ Icon, label }`. It accepts either the object form containing `sourceRepo` and `documentType`, or a string treated as a document type for backward compatibility. Empty input returns `FileText` and `Source`.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Resolver as "Source Row Cta"
    participant Mapping as "Source Icon And Table Maps"
    participant Composer as "Host URL Composer"
    participant Safety as "URL Safety Utility"
    Surface->>Resolver: "Provide row and context"
    Resolver->>Mapping: "Resolve repository and icon"
    Mapping-->>Resolver: "Icon component and label"
    Resolver->>Composer: "Compose canonical destination"
    Composer-->>Resolver: "Href and target platform"
    Resolver->>Safety: "Validate final href"
    Safety-->>Resolver: "Safe href or null"
    Resolver-->>Surface: "CTA contract and optional ChatRef"
```

## Dependency Responsibilities

The module composes existing library policies rather than owning them.

| Dependency | Responsibility in this module |
| --- | --- |
| `getSourceIconName` | Maps source repository identifiers to icon names. |
| `resolveIcon` | Converts an icon name into a React component, preferring the configured brand set before the design set. |
| `DOC_TABLE_TYPES` | Identifies rows addressed by document-tree paths. |
| `sanitizeDocPath` | Sanitizes an in-app document path before it reaches URL composition. |
| `canonicalContentRefType` | Normalizes document types for host content URL configuration. |
| `safeHref` | Rejects unsafe final URLs. |
| `ComposeContentUrl` | Defines the host-provided URL composition contract. |
| `ChatRef` | Defines the reference consumed by Ask and subsequent chat surfaces. |

The upstream artifact is pinned by this application to the package preview version `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Usage Pattern

A surface that needs the full contract should provide the row and the host composer through the runtime adapter or directly through `SourceRowContext`.

```typescript
const context = sourceRowCtxFromRuntime(runtime);
const cta = resolveSourceRowCTA(row, context);

if (cta.href) {
  // Render the source row's open action with cta.href.
}

if (cta.askable && cta.chatRef) {
  // Enable the Ask action with cta.chatRef.
}
```

A lightweight icon-only consumer can use the backward-compatible string form:

```typescript
const source = resolveSourceIcon(documentType);
// source.Icon is the icon component and source.label is its accessible label.
```

These examples show the contract shape only. The host surface remains responsible for rendering, click handling, and deciding whether navigation opens in the current view or another context.

## Edge Cases And Invariants

- Missing `sourceRepo` does not prevent icon resolution when the host can reverse-map `documentType`.
- A reverse-map miss produces the `FileText` fallback rather than an undefined icon.
- Missing `composeContentUrl` does not prevent a safe `externalUrl` fallback for record rows.
- A document path is not used as a link without a host composer.
- An unsafe composed or external URL becomes `null`.
- `targetPlatform` is `null` when there is no openable destination; otherwise it comes from the composer or the row fallback.
- Whitespace-only identifiers are not Askable.
- `chatRef` is `null` whenever the row is not Askable.
- A source row can be Askable even when `href` is `null`.
- The original `path`, when provided, is retained in `ChatRef.metadata` for later routing decisions.

## Maintenance Guidance

Changes to this module affect multiple chat-adjacent surfaces. Preserve the following boundaries when modifying it:

1. Keep URL construction in the host composer instead of adding route heuristics to the library.
2. Sanitize URLs after composition and before returning them to renderers.
3. Keep icon selection centralized through the source icon map and icon registry.
4. Preserve the distinction between document-tree addressing and external-record addressing.
5. Keep Ask eligibility based on the actual trimmed identifier and document type.
6. Preserve path metadata in `ChatRef` so follow-up cards do not lose document-tree routing.
7. Keep the resolver pure; hosts that need tracing or logging should wrap it externally.

## Summary

The Source Row Cta module provides a stable, host-aware contract for source-row interactions. It unifies icon selection, safe URL resolution, platform ownership, and Ask references while leaving application routing and rendering decisions to the host. This makes source chips, inline cards, and search results behave consistently even when their source metadata differs.
