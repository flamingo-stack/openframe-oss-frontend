# Ui Markdown Simple Markdown Renderer

## Overview

The Ui Markdown Simple Markdown Renderer module provides the chat- and document-facing Markdown renderer used by applications consuming the OpenFrame frontend core library. It is intentionally a narrow public composition over the shared `MarkdownEngine`, rather than an independent rendering implementation.

The module exposes the engine's rendering contract while removing the two options that could widen the renderer's media and HTML policy: `extraAllowedHtmlTags` and `allowRemoteMedia`. This keeps callers from weakening the sanitizer through the simple renderer surface.

The implementation is provided by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core`, which this application consumes from the pinned package preview version recorded in the repository ecosystem metadata. The source implementation is available in [simple-markdown-renderer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/simple-markdown-renderer.tsx).

## Module Role

The module has one public type and one public value:

- `SimpleMarkdownRendererProps` narrows `MarkdownEngineProps` with an `Omit` type.
- `SimpleMarkdownRenderer` exposes `MarkdownEngine` through that narrowed type.

There is no wrapper component, additional render phase, local state, plugin registration, or second memoization layer. The alias preserves the engine's behavior and avoids allocating another React component boundary for each rendered chat segment.

## Architecture Overview

```mermaid
flowchart TD
    App["Application Consumer"] --> Simple["SimpleMarkdownRenderer"]
    Simple --> Engine["MarkdownEngine"]
    Engine --> Gate["Loading And Content Gate"]
    Gate --> Skeleton["Markdown Engine Skeleton"]
    Gate --> Impl["Markdown Engine Implementation"]
    Impl --> Plugins["Remark Plugins And Component Overrides"]
    Impl --> Sanitize["Markdown Sanitization"]
    Impl --> Output["Rendered Markdown Output"]
```

`SimpleMarkdownRenderer` is the public boundary for simple Markdown rendering. `MarkdownEngine` remains the execution owner. Its gate selects a skeleton when the component is loading, or when a loading scope is active and no content is available; otherwise it delegates to the full implementation.

## Public API

### SimpleMarkdownRendererProps

`SimpleMarkdownRendererProps` extends `MarkdownEngineProps` while omitting:

- `extraAllowedHtmlTags`, which would allow a caller to expand the HTML tag policy.
- `allowRemoteMedia`, which would allow a caller to change the remote-media policy.

All other engine properties remain available through the inherited type. Based on the provided implementation, this includes the engine's content, loading, skeleton, text-size, class-name, plugin, and component-override configuration. The exact property behavior is owned by `MarkdownEngine` and its implementation rather than by this module.

### SimpleMarkdownRenderer

`SimpleMarkdownRenderer` is assigned directly from `MarkdownEngine` and cast to `React.NamedExoticComponent<SimpleMarkdownRendererProps>`.

This assignment has two important consequences:

1. Runtime behavior is exactly the behavior of `MarkdownEngine`.
2. The public TypeScript surface prevents callers from passing the two intentionally restricted options.

The engine is already memoized. The module deliberately does not wrap it in another `memo`, avoiding an additional shallow comparison and an additional React fiber for each rendered segment.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Consumer as Application Consumer
    participant Renderer as SimpleMarkdownRenderer
    participant Engine as MarkdownEngine
    participant Gate as Engine Gate
    participant Body as Markdown Engine Implementation
    participant View as Rendered View
    Consumer->>Renderer: Pass MarkdownEngine-compatible props
    Renderer->>Engine: Reuse the memoized engine identity
    Engine->>Gate: Evaluate loading scope, loading flag, and content
    alt Loading or empty scoped content
        Gate-->>View: Render Markdown Engine Skeleton
    else Content is ready
        Gate->>Body: Render Markdown content
        Body-->>View: Return sanitized rendered output
    end
    View-->>Consumer: Display Markdown UI
```

The simple renderer does not transform content before the engine receives it. Consumers can continue to provide engine-supported `additionalRemarkPlugins` and `componentOverrides`, including chat-specific link or mention behavior, without the simple module reimplementing that composition.

## Loading Behavior

The shared engine performs the loading decision before rendering Markdown content:

- If `loading` is true, the engine renders `MarkdownEngineSkeleton`.
- If a loading scope is active and `content` is absent, the engine also renders the skeleton.
- Otherwise, the engine renders `MarkdownEngineImpl` with the supplied props.

Skeleton configuration is passed through from the renderer's inherited prop surface, including section count, line count, title, text size, and class name where supported by the engine contract.

```mermaid
flowchart TD
    Start["Receive Renderer Props"] --> Loading["Loading Flag Set"]
    Loading -->|"Yes"| Skeleton["Render Markdown Engine Skeleton"]
    Loading -->|"No"| Scope["Loading Scope Active And Content Missing"]
    Scope -->|"Yes"| Skeleton
    Scope -->|"No"| Content["Render Markdown Engine Implementation"]
```

## Security Boundary

The simple renderer is intentionally less configurable than the underlying engine. Hiding `extraAllowedHtmlTags` and `allowRemoteMedia` is a compile-time API restriction that prevents simple-renderer callers from widening two sensitive policies.

The underlying library also provides a sanitization subsystem. Its effective schema builds a case-insensitive tag set, adds controlled SVG attributes, restricts SVG-only elements to an SVG ancestor, removes unsafe form-related wildcard attributes, and permits the `record` protocol for supported record links. These details belong to the shared Markdown implementation, but they explain why the simple renderer does not expose an escape hatch for arbitrary HTML or remote media.

```mermaid
flowchart LR
    Markdown["Markdown Content"] --> Parse["Parse Markdown"]
    Parse --> Sanitize["Apply Shared Sanitization Policy"]
    Sanitize --> Components["Apply Standard Components And Overrides"]
    Components --> SafeOutput["Render UI Output"]
    Caller["Simple Renderer Caller"] -.->|"Cannot widen through public props"| Sanitize
```

The TypeScript omission is not a replacement for runtime sanitization. It is an API-level guard that makes the safer policy the default for consumers of this module.

## Extension Points

### Remark Plugins

Consumers can layer `additionalRemarkPlugins` through the inherited engine props. This preserves the established composition used by chat content, such as plugins that recognize card links or mention links.

Plugins should remain compatible with the engine's sanitization and rendering model. A plugin may enrich the Markdown tree, but it should not be treated as permission to emit unsafe HTML or bypass the renderer's output policy.

### Component Overrides

Consumers can supply `componentOverrides` through the inherited engine props. Overrides are the supported way to customize how selected Markdown elements appear in a host surface while still using the common engine.

The simple renderer does not merge, replace, or inspect overrides. It passes them to the engine exactly as part of the shared prop contract.

### Remote Media And Additional HTML

The simple renderer does not expose `allowRemoteMedia` or `extraAllowedHtmlTags`. Consumers that require a different trust model should use the appropriate richer renderer or a separately governed integration rather than attempting to widen this module's type.

## Relationship To Nearby Markdown Capabilities

The supplied module tree identifies several neighboring capabilities in the same OpenFrame frontend core library:

- The Markdown engine owns the shared loading gate and rendering implementation.
- Base Markdown components provide standard element renderers and rendering helpers.
- Markdown sanitization defines the allowed tags, attributes, protocols, and unsafe-content handling.
- Heading ID utilities support stable heading anchors.
- Mermaid rendering handles diagram output and external-media notices.
- Rich Markdown rendering adds richer runtime and link-resolution concerns beyond this simple surface.
- Streaming utilities support incremental Markdown content, but streaming is not implemented by this alias itself.

These capabilities are related through the shared engine, not through child files generated by this module. No unverified local documentation links are included.

## Performance Characteristics

The module has a deliberately minimal runtime footprint:

- It reuses the engine's existing `memo` result.
- It adds no component function, state, effect, or context provider.
- It adds no second shallow comparison.
- It preserves the engine's existing loading short circuit.

The remaining rendering cost comes from the shared engine, Markdown parsing, plugins, sanitization, component rendering, and any caller-provided overrides.

## Integration Guidance

Use `SimpleMarkdownRenderer` when the host surface needs the standard Markdown engine behavior with the simple renderer's restricted security policy.

A typical integration supplies content and optional engine-supported presentation or composition props:

```tsx
import { SimpleMarkdownRenderer } from '@flamingo-stack/openframe-frontend-core';

export function MessageBody({ content }: { content: string }) {
  return (
    <SimpleMarkdownRenderer
      content={content}
      className="message-markdown"
    />
  );
}
```

The example intentionally does not pass `allowRemoteMedia` or `extraAllowedHtmlTags`, because those properties are not part of `SimpleMarkdownRendererProps`.

## Maintenance Notes

When changing this module, preserve the following invariants:

1. Keep the display contract narrower than `MarkdownEngineProps` for the two restricted options.
2. Keep the export as an alias unless a deliberate architectural change requires a wrapper.
3. Do not add a second `memo` layer around the already memoized engine.
4. Preserve support for additional remark plugins and component overrides.
5. Keep security claims aligned with the shared sanitizer and engine implementation.
6. Update the external source reference if the library source location or commit changes.

## Source And Ownership

The implementation documented here is owned by the OpenFrame OSS Library repository and consumed by applications in OpenFrame OSS Frontend. The source file header identifies the library source and commit used for this module. The frontend repository publishes the `openframe_console` application artifact and consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview dependency recorded in the repository ecosystem metadata.
