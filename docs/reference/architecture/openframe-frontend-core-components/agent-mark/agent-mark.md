# Agent Mark

The Agent Mark module provides the shared visual identity for OpenFrame AI agents. It exposes a mark for an agent's configured icon and an avatar that places that mark in a fixed, circular frame. The module does not own agent artwork or choose a hard-coded picture. Instead, it reads the agent identity supplied by the host application and renders either the configured image, the configured icon-library glyph, or an empty placeholder while identity data is unavailable.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is defined in [`agent-mark.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/agent-mark.tsx).

## Purpose and Responsibilities

Agent Mark centralizes how AI agents appear across the product:

- `AgentMark` renders only the identity icon for an agent.
- `AgentAvatar` wraps that mark in a consistently sized, circular avatar frame.
- The identity provider remains the source of truth for an agent's uploaded picture, glyph name, and glyph properties.
- Loading states preserve the avatar's dimensions with a round skeleton, preventing layout shifts.
- Unknown or not-yet-loaded identities render an empty box at the caller's requested size rather than inventing an icon.

The module currently documents the shipped agent names `fae` and `mingo`, while its public props also accept other string slugs. This allows the server to introduce an identity-backed agent without requiring the component's prop type to be rewritten.

## Architecture Overview

Agent Mark is a presentation boundary between an agent slug and the identity data used to render it. `AgentMark` delegates identity lookup to `useAgentIdentityIcon`, then selects an image or glyph representation. `AgentAvatar` adds sizing and loading behavior around that mark.

```mermaid
flowchart LR
    Caller["Product Surface"] --> Avatar["AgentAvatar"]
    Avatar --> Scope["Loading Scope"]
    Scope --> Skeleton["Round Skeleton"]
    Avatar --> Mark["AgentMark"]
    Mark --> Identity["useAgentIdentityIcon"]
    Identity --> Picture["Identity Picture URL"]
    Identity --> Glyph["Identity Glyph Name and Props"]
    Picture --> Image["Next Image Shim"]
    Glyph --> Resolver["Icon Library Resolver"]
    Resolver --> Icon["Resolved Glyph Component"]
```

### Runtime Dependencies

The source file assembles the following library capabilities:

| Dependency | Responsibility in Agent Mark |
|---|---|
| `useAgentIdentityIcon` | Reads the icon information associated with an agent slug. |
| `AGENT_GLYPH_COLOR` | Supplies the default glyph color when the caller does not provide one. |
| `AGENT_PICTURE_CLASS` | Applies the shared styling used for agent pictures. |
| `Image` from the image shim | Displays a configured identity URL in a filled image slot. |
| `fixedImageSlot` | Computes the responsive `sizes` value for the mark image. |
| `cn` | Combines caller classes with the component's frame classes. |
| `resolveIcon` | Resolves an identity glyph name to a component from the icon library. |
| `UnifiedSkeleton` | Renders the avatar's loading placeholder. |
| `useLoadingScope` | Indicates that the surrounding page or surface is still loading. |

These dependencies are consumed from the OpenFrame frontend core library. Agent Mark itself does not fetch identity data, persist agent configuration, or communicate with NATS or an API directly.

## Public Types

### `AgentName`

The source defines `AgentName` as the union of the shipped slugs `fae` and `mingo`. Component props widen that type with `(string & {})`, so callers may also pass an arbitrary string slug while retaining useful editor completion for the known agents.

### `AgentMarkProps`

| Property | Type | Default | Description |
|---|---|---|---|
| `agent` | `AgentName \| (string & {})` | Required | Slug of the agent whose identity icon should be drawn. |
| `className` | `string` | `''` | Sizing and positioning classes applied to the rendered mark. |
| `color` | `string` | `AGENT_GLYPH_COLOR` | Color supplied to a glyph when the identity does not override it. Pictures ignore this property. |

### `AgentAvatarProps`

| Property | Type | Default | Description |
|---|---|---|---|
| `agent` | `AgentName \| (string & {})` | Required | Slug of the agent to display. |
| `size` | `number` | Required | Width and height of the avatar in pixels. |
| `className` | `string` | `undefined` | Additional classes for the avatar frame. |
| `loading` | `boolean` | `false` | Forces the skeleton state while the agent identity record is being read. |

## Component Behavior

### Agent Mark

`AgentMark` has three mutually exclusive rendering branches:

1. **Picture identity**: when the identity contains a `url`, it renders a relatively positioned, inline-block circular span with overflow clipped. The image fills that slot, uses an empty alt value, and is marked decorative with `aria-hidden` on the wrapper.
2. **Glyph identity**: when the identity contains a `name`, it resolves that name through the shared icon library and creates the resulting component. The caller's class, the resolved color, and any identity-provided props are passed to the glyph. The glyph is decorative.
3. **No known icon**: when the identity is missing or has neither a URL nor a name, it renders an empty decorative span with the caller's classes. The empty slot preserves the caller's layout box without showing a fallback picture.

The picture branch takes precedence over the glyph branch. Therefore, an identity containing both a URL and a glyph name displays the picture.

```mermaid
flowchart TD
    Start["AgentMark receives agent slug"] --> Read["Read identity icon"]
    Read --> HasUrl{{"Identity has URL?"}}
    HasUrl -->|"Yes"| RenderPicture["Render circular filled image"]
    HasUrl -->|"No"| HasName{{"Identity has glyph name?"}}
    HasName -->|"Yes"| Resolve["Resolve icon component"]
    Resolve --> RenderGlyph["Render decorative glyph"]
    HasName -->|"No"| RenderEmpty["Render empty decorative slot"]
```

### Agent Avatar

`AgentAvatar` is the standard agent picture for surfaces that show an agent speaking, acting, or being named. It owns the outer frame and delegates the actual identity icon to `AgentMark`.

The frame uses an inline-flex layout, prevents shrinking, clips overflow, and rounds the shape. When not loading, it applies the requested pixel value to both `width` and `height`, then renders `AgentMark` with full-width and full-height classes.

The loading switch is deliberately centralized:

- If `useLoadingScope()` reports an active loading scope, the skeleton is rendered.
- If the explicit `loading` prop is `true`, the skeleton is rendered.
- Otherwise, the avatar frame contains the configured `AgentMark`.

The skeleton uses the same round frame class and the same `size` for width and height. This keeps the loading and loaded states as one stable layout box.

```mermaid
stateDiagram-v2
    [*] --> LoadingCheck
    LoadingCheck --> Skeleton: "Loading scope active or loading is true"
    LoadingCheck --> LoadedAvatar: "No loading condition"
    Skeleton --> [*]
    LoadedAvatar --> AgentMark: "Render full-size mark"
    AgentMark --> Picture: "Identity has URL"
    AgentMark --> Glyph: "Identity has glyph name"
    AgentMark --> Empty: "Identity has no icon"
    Picture --> [*]
    Glyph --> [*]
    Empty --> [*]
```

## Data and Rendering Flow

The component receives only an agent slug and presentation options. Identity information is resolved by the shared identity hook, not supplied as an image URL by each caller. This ensures that a configured identity change propagates consistently to every surface using `AgentAvatar` or `AgentMark`.

```mermaid
sequenceDiagram
    participant Surface as "Product Surface"
    participant Avatar as "AgentAvatar"
    participant Scope as "Loading Scope"
    participant Mark as "AgentMark"
    participant Identity as "Identity Hook"
    participant Renderer as "Image or Icon Renderer"

    Surface->>Avatar: "Provide agent slug and size"
    Avatar->>Scope: "Check loading scope"
    alt loading state
        Scope-->>Avatar: "Loading"
        Avatar-->>Surface: "Render same-size round skeleton"
    else loaded state
        Scope-->>Avatar: "Not loading"
        Avatar->>Mark: "Render full-size mark"
        Mark->>Identity: "Read icon for agent slug"
        alt picture identity
            Identity-->>Mark: "Return URL"
            Mark->>Renderer: "Render filled image"
        else glyph identity
            Identity-->>Mark: "Return name and props"
            Mark->>Renderer: "Resolve and render glyph"
        else missing icon
            Identity-->>Mark: "Return no icon"
            Mark-->>Surface: "Render empty stable slot"
        end
        Renderer-->>Surface: "Display agent mark"
    end
```

## Identity Representation

An agent identity may describe either an uploaded picture or an icon-library glyph:

| Identity data | Rendered result | Color behavior |
|---|---|---|
| `url` | Square image cropped into a circle by the mark wrapper | The `color` prop has no effect. |
| `name` with optional `props` | Dynamically resolved icon component | The caller's color is used unless identity props replace it. |
| Neither `url` nor `name` | Empty decorative span | No visible color is rendered. |

For pictures, the source passes the URL to the shared image shim with `fill` enabled and `sizes` computed by `fixedImageSlot('mark')`. The source comment indicates that the mark is expected to be at most 48 pixels on screen and that the image-size table provides a 96-pixel box for dense displays.

For glyphs, `resolveIcon(identity.name)` chooses the icon component. `createElement` then instantiates that component rather than defining an agent-specific icon locally. The identity's optional props are spread into the glyph after the default `color`, which means an identity-specific prop can take precedence over the caller's color.

## Accessibility and Layout Guarantees

- All mark and avatar representations are decorative and use `aria-hidden` rather than announcing an icon to assistive technology.
- Picture images use an empty alt value because the agent's accessible name belongs to the surrounding UI, not to the decorative mark.
- The caller controls the mark's dimensions through `className` and the avatar's dimensions through `size`.
- The loading skeleton and loaded avatar share the same frame geometry.
- An unresolved identity does not introduce a fallback graphic or change surrounding layout; it leaves an empty slot in the requested box.
- The picture wrapper clips the image and rounds it, while the avatar adds the canonical outer frame for all mark types.

## Integration Pattern

Use `AgentAvatar` when the agent is represented as a person-like participant in a row, card, command surface, activity view, or conversation. Pass the agent slug and the desired pixel size; do not pass a picture URL directly.

Use `AgentMark` when the surrounding component already owns the box or when the icon must participate in an existing icon row. Supply a sizing class such as `w-5 h-5` and optionally a glyph color that should match adjacent icons. The color option is meaningful only for glyph identities.

Conceptually, the two usage levels are:

```tsx
<AgentAvatar agent="mingo" size={32} loading={isLoading} />

<AgentMark agent="fae" className="h-5 w-5" color="currentColor" />
```

The component does not define `isLoading`; that value represents the caller's own loading state. The surrounding loading scope is managed by the host application and is also honored automatically by `AgentAvatar`.

## Failure and Edge Cases

### Identity Is Still Loading

When the surrounding loading scope is active, or when the caller sets `loading`, `AgentAvatar` does not attempt to render the identity. It displays the round skeleton at the requested size. This prevents a partially resolved identity from changing the layout during loading.

### Identity Has No Icon

If the identity hook returns no URL and no glyph name, `AgentMark` renders an empty span. This is intentional: the component does not ship agent-specific fallback artwork and does not guess which glyph should represent an unknown agent.

### Identity Has Both a URL and a Glyph

The URL wins because the picture branch is evaluated first. The glyph is ignored for that render.

### Unknown Agent Slug

The prop type permits an arbitrary string slug, but rendering still depends on the identity provider knowing that slug. An unknown slug therefore follows the no-icon branch until an identity is supplied.

### Explicit and Scoped Loading

Either loading mechanism is sufficient to display the skeleton. `useLoadingScope()` is checked together with the explicit `loading` prop, so a caller does not need to coordinate both mechanisms to preserve the avatar frame.

## Design Constraints

Agent Mark intentionally keeps product identity configuration outside the component:

- Do not add hard-coded agent pictures to this component.
- Do not duplicate identity lookup in callers.
- Do not make callers select between image and glyph renderers.
- Keep the avatar skeleton and loaded frame geometrically identical.
- Preserve decorative semantics unless a surrounding component separately supplies the agent's accessible label.
- Treat the server-backed identity as authoritative for the icon and its properties.

## Summary

Agent Mark is a small but system-wide identity primitive. `AgentMark` converts an agent slug into the identity's configured picture or glyph, while `AgentAvatar` provides the stable circular frame and loading behavior expected wherever an AI agent appears. By delegating identity resolution and icon selection to shared frontend-core services, the module keeps agent presentation consistent across the OpenFrame frontend without coupling callers to image URLs, icon names, or loading implementation details.
