# Icon Display

The Icon Display module provides the shared rendering path for entity icons across the OpenFrame frontend. It exposes the `EntityIcon` React component and the `EntityIconValue` input shape. The module is implemented by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application.

The component unifies three visual sources: uploaded images, agent identity assets, and named library glyphs. It also integrates with the shared loading scope so icon regions remain dimensionally stable while their data is loading.

## Purpose And Responsibilities

Icon Display is responsible for:

- Accepting a normalized icon value with an optional glyph name, image URL, and glyph properties.
- Resolving the correct visual representation using a deterministic precedence order.
- Rendering agent identity pictures and glyphs consistently with the rest of the application.
- Preserving the requested icon dimensions during loading and image rendering.
- Applying caller-provided classes and glyph properties without requiring each product surface to duplicate resolution logic.

It does not fetch icon data itself. The component receives icon values and delegates agent identity lookup and named-glyph resolution to shared library utilities.

## Architecture Overview

The module is a small presentation boundary around several shared services from the frontend-core library:

```mermaid
flowchart LR
    Consumer["Application Surface"] --> EntityIcon["EntityIcon"]
    EntityIcon --> Loading["Loading Scope"]
    EntityIcon --> Identity["Agent Identity Icon"]
    EntityIcon --> Resolver["Named Icon Resolver"]
    EntityIcon --> Image["Image Renderer"]
    Loading --> Skeleton["Unified Skeleton"]
    Identity --> Image
    Identity --> Resolver
```

`EntityIcon` is the only public rendering entry point in this module. It coordinates loading state, identity lookup, image rendering, and glyph resolution, while the supporting utilities remain implementation details of the shared library.

## Core Components

### EntityIconValue

`EntityIconValue` is the normalized input contract for an icon:

| Property | Type | Purpose |
| --- | --- | --- |
| `name` | `string \| null \| undefined` | A library glyph name or an agent slug. |
| `url` | `string \| null \| undefined` | An uploaded image URL. When present, it takes precedence over `name`. |
| `props` | `Record<string, unknown> \| null \| undefined` | Additional properties spread onto the resolved glyph, such as a color. |

The implementation expects one of `name` or `url` to normally be set, but the value itself is optional and nullable when passed to `EntityIcon`.

### EntityIcon

`EntityIcon` accepts the following props:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `icon` | `EntityIconValue \| null \| undefined` | — | Icon data to render. |
| `size` | `number` | `IMAGE_FIXED_PX.glyph` | Width and height used for images, skeletons, and glyphs. |
| `className` | `string \| undefined` | — | CSS classes applied to the rendered visual. |

The component returns a React element for every state. An absent or incomplete icon is resolved through the named-glyph path, allowing the shared resolver to select its fallback behavior.

## Resolution Order

The implementation deliberately resolves icon content in the following order:

1. **Loading scope**: if the component is inside an active loading scope, render a square `UnifiedSkeleton` with the requested size.
2. **Agent picture**: if no explicit URL was supplied and the identity lookup returns an agent picture, render that picture.
3. **Explicit image URL**: if `icon.url` is present, render that uploaded image and ignore the named glyph.
4. **Glyph**: resolve an agent identity glyph when available, otherwise resolve `icon.name` through `resolveIcon`.

The loading check occurs after identity lookup but before any visual output, so the loading placeholder always wins while the loading scope is active.

```mermaid
flowchart TD
    Start["Receive Icon Value"] --> Load["Loading Scope Active?"]
    Load -->|"Yes"| Placeholder["Render Sized Skeleton"]
    Load -->|"No"| ExplicitUrl["Explicit URL Present?"]
    ExplicitUrl -->|"No"| AgentPicture["Agent Identity Picture Available?"]
    AgentPicture -->|"Yes"| AgentImage["Render Agent Picture"]
    AgentPicture -->|"No"| Resolve["Resolve Identity Name or Icon Name"]
    ExplicitUrl -->|"Yes"| UploadedImage["Render Uploaded Image"]
    Resolve --> Glyph["Render Library Glyph"]
```

## Rendering Behavior

### Loading State

`useLoadingScope` determines whether the icon is still being read as part of a loading region. When it returns a truthy value, `EntityIcon` renders `UnifiedSkeleton` as a `span` with:

- `width` equal to `size`.
- `height` equal to `size`.
- `inline-block`, `shrink-0`, and rounded styling.
- The caller's `className` merged into the skeleton classes.

This prevents layout shifts and keeps icon slots stable while data is being resolved.

### Agent Identity Pictures

The component calls `useAgentIdentityIcon` with the icon name unless an explicit URL exists. This allows an agent slug to resolve to an identity record. If that record supplies a picture URL, the picture is rendered with:

- The requested `size` for both dimensions.
- `AGENT_PICTURE_CLASS`, which provides the shared agent-picture treatment.
- An empty alternative-text value because the icon is decorative in this rendering path.
- Image optimization disabled through the `unoptimized` flag.

An explicit `icon.url` prevents the agent identity lookup from using the URL as an agent name and takes precedence over an identity picture.

### Uploaded Images

An explicit URL is rendered as an image with the requested dimensions. The image uses `objectFit: 'contain'`, preserving the complete uploaded mark within the icon slot rather than cropping it. Image optimization is disabled, matching the agent-picture path.

### Named Glyphs

When no image is selected, the component calls `resolveIcon` with the agent identity name, the supplied icon name, or `undefined`. The resolver supplies the glyph component. The requested `size` and caller `className` are passed to that glyph.

For agent identities, the component also supplies `AGENT_GLYPH_COLOR`. Identity properties and explicit icon properties are then spread onto the glyph. Explicit icon properties are applied last, so a caller's `icon.props` can override identity properties when both provide the same key.

## Property Precedence

There are two separate precedence rules:

### Visual Source Precedence

```text
Loading placeholder > explicit image URL > agent picture > agent glyph > named library glyph
```

The source order is slightly implemented as two checks after loading: an agent picture is considered only when no explicit URL exists, and an explicit URL is then rendered when present. The resulting behavior still gives an explicit URL priority over all agent and glyph output.

### Glyph Property Precedence

For a resolved glyph, properties are applied in this order:

```text
Resolved glyph defaults < agent color < identity props < icon props
```

The explicit icon properties therefore have the final word for overlapping glyph properties. The `className` is passed as a direct component prop, while `props` is spread into the glyph's remaining properties.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Application Surface
    participant Icon as EntityIcon
    participant Scope as Loading Scope
    participant Agent as Agent Identity Hook
    participant Resolver as Icon Resolver
    participant Renderer as Image or Glyph Renderer
    Surface->>Icon: Pass icon, size, and className
    Icon->>Agent: Resolve agent identity when no explicit URL exists
    Icon->>Scope: Read loading state
    alt loading is active
        Scope-->>Icon: Loading scope is active
        Icon->>Renderer: Render sized skeleton
    else loading is inactive
        Scope-->>Icon: Loading scope is inactive
        alt image source is selected
            Icon->>Renderer: Render agent or uploaded image
        else glyph source is selected
            Icon->>Resolver: Resolve identity name or icon name
            Resolver-->>Icon: Return glyph component
            Icon->>Renderer: Render sized glyph with properties
        end
    end
```

## Data Flow By Input Type

| Input | Identity Lookup | Rendered Result | Important Styling |
| --- | --- | --- | --- |
| `icon.url` only | Called with no name | Uploaded image | `object-fit: contain` |
| Agent slug in `icon.name` | Called with the slug | Agent picture, or agent glyph | Agent picture class or agent glyph color |
| Library glyph name in `icon.name` | Lookup may return no identity | Resolved library glyph | Caller class and glyph properties |
| Empty or missing icon | Lookup receives no usable name | Resolver-selected fallback glyph | Requested size and caller class |
| Any input inside a loading scope | Lookup occurs, but output is suppressed | Sized skeleton | Layout-preserving skeleton classes |

## Integration Guidance

Use `EntityIcon` when a surface needs to display an entity, agent, announcement, or quick-action icon. Pass the icon value through without recreating source-selection logic in the consuming component.

```tsx
import { EntityIcon } from '@flamingo-stack/openframe-frontend-core';

<EntityIcon
  icon={{
    name: 'agent-slug-or-glyph-name',
    props: { color: 'currentColor' },
  }}
  size={20}
  className="shrink-0"
/>
```

For an uploaded image, provide `url` in the value. Do not manually choose between an image and a glyph at the call site; the shared component already defines that precedence.

```tsx
<EntityIcon
  icon={{ url: uploadedIconUrl }}
  size={24}
  className="rounded-md"
/>
```

The import path and exported surface are supplied by the pinned `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The implementation source is available in the [frontend-core icon display source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/icon-display.tsx).

## Accessibility And Semantics

The current implementation supplies an empty `alt` value for both agent pictures and uploaded images. This marks those images as decorative to assistive technologies. If an icon conveys information that is not already represented by adjacent text, the consuming surface should provide that meaning through surrounding accessible text or an accessible label on the interactive element that owns the icon.

The loading placeholder is rendered as a `span`; it is a visual loading region rather than an interactive control. Interaction and labeling remain responsibilities of the parent surface.

## Performance And Layout Characteristics

- Images use fixed width and height derived from `size`, giving the browser a stable icon box.
- The loading skeleton uses the same dimensions as the eventual icon.
- Images are marked `unoptimized`, so the component does not add an image-optimization transformation to these URLs.
- Glyph selection is centralized through `resolveIcon`, avoiding repeated per-surface lookup maps.
- Agent identity resolution is skipped as an input lookup when an explicit image URL is supplied as the icon value.

## Testing Considerations

Tests for this module should verify the observable precedence contract rather than implementation details:

- A loading scope renders a square skeleton and does not render the final image or glyph.
- An explicit URL renders an image even when `name` is also present.
- An agent slug with an identity picture renders the identity picture.
- An agent slug without a picture renders its identity glyph and applies the agent glyph color.
- A regular glyph name resolves through the shared icon resolver.
- `icon.props` override overlapping identity glyph properties.
- `size` is applied consistently to skeletons, images, and glyphs.
- `className` is preserved for each rendered output path.

## Dependency Summary

The module is part of the `openframe-frontend-core` library rather than a local application feature. Its direct implementation dependencies are:

- The shared Next image shim for image output.
- Shared image sizing constants for the default glyph size.
- The class-name merge utility for skeleton and image classes.
- Agent identity hooks and presentation constants.
- The named icon resolver used for library glyphs.
- The unified skeleton and loading-scope utilities.

Together, these dependencies make Icon Display a reusable presentation boundary: application surfaces provide normalized data, while the shared library owns identity, glyph, loading, and image behavior.
