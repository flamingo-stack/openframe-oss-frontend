# Agent Mark

The Agent Mark module provides the shared visual identity primitives for AI agents in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the web application through a stable agent slug rather than a caller-provided image or icon component.

The module exposes two rendering levels:

- `AgentMark` renders only the agent's identity icon, either a server-provided picture, a named library glyph, or an intentionally empty placeholder.
- `AgentAvatar` places an `AgentMark` inside a fixed-size circular frame and switches to a matching skeleton while identity data is loading.

The implementation is defined in [`agent-mark.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/agent-mark.tsx) in the OpenFrame OSS Library.

## Module Role

Agent Mark establishes one consistent presentation contract for AI agents such as Fae and Mingo. Callers provide an agent slug and, for avatars, a pixel size. Identity data determines the actual visual mark, allowing an updated server-side icon to propagate to every surface that uses the component.

The module is deliberately presentation-only. It does not fetch identities itself, manage agent state, or choose a page-specific fallback image. Those responsibilities belong to the identity and loading infrastructure imported by the component.

## Architecture Overview

The module is a thin composition layer over identity resolution, icon lookup, image rendering, sizing, class composition, and loading-state infrastructure.

```mermaid
flowchart LR
    Caller["Feature or Page"] --> AgentAvatar["AgentAvatar"]
    Caller --> AgentMark["AgentMark"]
    AgentAvatar --> LoadingScope["Loading Scope"]
    AgentAvatar --> AgentMark
    AgentMark --> Identity["useAgentIdentityIcon"]
    Identity --> Picture["Identity Picture URL"]
    Identity --> Glyph["Identity Glyph Name"]
    Picture --> Image["Image Shim"]
    Glyph --> IconLibrary["Icon Library Resolver"]
    AgentAvatar --> Skeleton["Unified Skeleton"]
    Image --> Visual["Agent Visual"]
    IconLibrary --> Visual
    Skeleton --> Visual
```

### Package And Runtime Context

OpenFrame OSS Frontend consumes the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The repository graph records the package reference as `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

At runtime, the frontend-core package assembles the Agent Mark module with the following collaborators:

| Collaborator | Responsibility | Used By |
| --- | --- | --- |
| `useAgentIdentityIcon` | Resolves the icon identity for an agent slug | `AgentMark` |
| `Image` from the image shim | Renders an identity picture using the host application's image integration | `AgentMark` |
| `fixedImageSlot` | Supplies the responsive image slot value for a mark | `AgentMark` |
| `cn` | Combines fixed and caller-supplied CSS classes | `AgentMark`, `AgentAvatar` |
| `resolveIcon` | Maps a named identity glyph to an icon component | `AgentMark` |
| `UnifiedSkeleton` | Renders the avatar loading placeholder | `AgentAvatar` |
| `useLoadingScope` | Indicates whether the surrounding page is in a loading scope | `AgentAvatar` |

## Public API

### AgentName

`AgentName` is the built-in union of product agents:

- `fae`
- `mingo`

The component props widen this type with `(string & {})`, so integrations can use additional server-defined agent slugs while retaining useful editor suggestions for the shipped agents.

### AgentMarkProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `agent` | `AgentName \| (string & {})` | Required | Slug of the AI agent whose identity icon should be rendered. |
| `className` | `string` | `''` | Sizing and positioning classes, such as `w-5 h-5`. |
| `color` | `string` | `AGENT_GLYPH_COLOR` | Color passed to a glyph. An identity-provided color takes precedence; picture marks ignore this value. |

`AgentMark` is decorative in all variants. It sets `aria-hidden` to `true` and gives the picture an empty alternative text because surrounding UI is responsible for naming the agent.

### AgentAvatarProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `agent` | `AgentName \| (string & {})` | Required | Slug of the AI agent to display. |
| `size` | `number` | Required | Width and height of the circular avatar frame in pixels. |
| `className` | `string` | `undefined` | Additional classes applied to the avatar frame. |
| `loading` | `boolean` | `false` | Forces the skeleton state while the agent identity is being read. |

`AgentAvatar` is the preferred API when an agent is shown as a speaker, actor, or named participant. It provides the same fixed frame for the loaded and loading states, preventing surrounding content from shifting.

## Rendering Behavior

### Agent Mark Resolution

`AgentMark` evaluates the identity returned by `useAgentIdentityIcon(agent)` in a strict order:

1. If the identity contains `url`, it renders a circular, overflow-hidden wrapper with the authenticated or resolved image source.
2. Otherwise, if the identity contains `name`, it resolves the named icon through the shared icon library and creates that component dynamically.
3. If neither value exists, it renders an empty, aria-hidden span using the caller's classes.

This ordering means a picture always wins over a glyph. The optional `color` prop is relevant only to the glyph branch; a picture is controlled by the identity image itself.

```mermaid
flowchart TD
    Start["Receive Agent Slug"] --> Resolve["Resolve Agent Identity"]
    Resolve --> HasUrl{{"Identity Has Picture URL?"}}
    HasUrl -->|"Yes"| RenderPicture["Render Circular Picture"]
    HasUrl -->|"No"| HasName{{"Identity Has Glyph Name?"}}
    HasName -->|"Yes"| ResolveGlyph["Resolve Named Library Icon"]
    ResolveGlyph --> RenderGlyph["Render Decorative Glyph"]
    HasName -->|"No"| Empty["Render Empty Fixed Slot"]
```

### Picture Rendering

The picture branch uses the host-compatible `Image` shim with these characteristics:

- `fill` allows the image to occupy the mark wrapper.
- `alt` is empty because the mark is decorative.
- `sizes` comes from `fixedImageSlot('mark')`.
- `AGENT_PICTURE_CLASS` supplies the shared picture styling.
- The wrapper uses `relative inline-block overflow-hidden rounded-full` so the source image is presented as a circle.

The source comment notes that the mark is at most 48 pixels on screen and that the 96-pixel image slot covers dense screens. The component therefore centralizes image sizing rather than requiring each caller to provide a responsive rule.

### Glyph Rendering

For a glyph identity, the component calls `resolveIcon(identity.name)` and passes the resulting component to `createElement`. It forwards:

- The caller's `className`.
- `aria-hidden: true`.
- The resolved `color` value.
- Any additional `identity.props`.

The glyph is therefore owned by the shared icon library. Agent Mark does not define duplicate icon artwork or reinterpret identity-specific properties.

### Empty Identity

When the server has not supplied a usable picture or glyph name, Agent Mark renders an empty span with the requested classes. This preserves the caller's box dimensions and avoids layout movement while identity records are still arriving. It is not an error state and does not display a generic fallback icon.

## Avatar Behavior

`AgentAvatar` adds the stable avatar contract around `AgentMark`.

The component checks two loading signals:

- `useLoadingScope()` reports that the surrounding page or region is loading.
- `loading` lets the immediate caller explicitly request a loading avatar.

If either signal is true, `AgentAvatar` renders `AgentAvatarSkeleton`. Otherwise it renders a circular frame with inline pixel dimensions and an `AgentMark` sized to `h-full w-full`.

```mermaid
flowchart TD
    Avatar["AgentAvatar"] --> Scope["Read Loading Scope"]
    Scope --> Loading{{"Scope Loading Or Explicit Loading?"}}
    Loading -->|"Yes"| AvatarSkeleton["AgentAvatarSkeleton"]
    Loading -->|"No"| Frame["Create Fixed Circular Frame"]
    Frame --> Mark["Render AgentMark At Full Size"]
    AvatarSkeleton --> SameFrame["Use Same Circular Frame And Size"]
```

### Stable Avatar Frame

The shared `AGENT_AVATAR_FRAME_CLASS` is `inline-flex shrink-0 overflow-hidden rounded-full`. Both the loaded avatar and its skeleton use this frame. The loaded branch adds `width: size` and `height: size` inline styles, while the skeleton receives the same dimensions through `width` and `height` props.

This design keeps the avatar's geometry stable across these transitions:

- Loading scope active to loading scope complete.
- Explicit `loading` true to false.
- Identity absent to glyph identity available.
- Identity absent to picture identity available.

## Component Interaction

The following sequence describes a typical loaded avatar request.

```mermaid
sequenceDiagram
    participant Surface as "Feature Surface"
    participant Avatar as "AgentAvatar"
    participant Scope as "Loading Scope"
    participant Identity as "Identity Resolver"
    participant Mark as "AgentMark"
    participant Icon as "Image Or Icon Library"
    Surface->>Avatar: "Pass agent slug and pixel size"
    Avatar->>Scope: "Read loading state"
    Scope-->>Avatar: "Return loading or ready"
    alt loading
        Avatar-->>Surface: "Render same-size skeleton"
    else ready
        Avatar->>Mark: "Render mark in fixed frame"
        Mark->>Identity: "Resolve identity icon"
        Identity-->>Mark: "Return picture URL, glyph name, or neither"
        Mark->>Icon: "Render selected visual"
        Icon-->>Surface: "Display stable agent avatar"
    end
```

## Layout And Accessibility Contract

### Layout Contract

Callers own the size of `AgentMark`; the component does not impose a default width or height. Callers own the pixel dimensions of `AgentAvatar` through the required `size` prop. This makes the two APIs suitable for dense rows, cards, command interfaces, logs, and larger conversational surfaces.

The implementation avoids layout instability by:

- Keeping an empty mark span when identity data is not yet available.
- Reusing the avatar frame class in both the loaded and skeleton branches.
- Applying the exact requested dimensions to both avatar states.
- Using `shrink-0` on the avatar frame so adjacent content does not compress it.

### Accessibility Contract

Agent marks and avatars are decorative visual identifiers, not accessible names. Both branches set `aria-hidden` on the mark, and picture marks use empty alternative text. A consuming surface should provide the agent's name in nearby visible or semantic content when that name is meaningful to the user.

The component does not add interactive behavior, focus management, keyboard handling, or announcements. Those concerns remain with the surrounding feature.

## Usage Guidance

### Use `AgentMark` When

- The surrounding UI already provides the agent's name.
- Only an icon-sized identity mark is needed.
- The caller controls the mark's dimensions through CSS classes.
- The component should preserve an empty slot while identity data is unavailable.

### Use `AgentAvatar` When

- The agent appears as a speaker, actor, owner, or named participant.
- A circular avatar frame is part of the visual contract.
- The UI needs a loading placeholder that cannot move adjacent content.
- The same agent identity should render consistently across multiple surfaces.

### Avoid

- Passing a caller-owned image URL to `AgentAvatar`; pass the agent slug instead.
- Adding a second fallback icon around `AgentMark`; the empty state is intentional.
- Treating the mark as an accessible label; provide naming context in the parent surface.
- Assuming every arbitrary slug has an identity. Unknown slugs render an empty mark until the server supplies a recognized icon identity.

## Process Summary

The module's complete runtime process is:

1. A feature supplies an agent slug.
2. `AgentAvatar` optionally checks page-level and explicit loading state.
3. If loading, the component displays a same-size `UnifiedSkeleton`.
4. When ready, `AgentAvatar` creates its fixed circular frame.
5. `AgentMark` resolves the slug through `useAgentIdentityIcon`.
6. A picture URL takes precedence over a glyph name.
7. A picture uses the image shim and shared image sizing; a glyph uses the shared icon resolver and identity props.
8. If no icon identity exists, an empty decorative slot is retained.

This keeps agent identity policy in one shared module while allowing every consuming feature to remain focused on its own layout and behavior.

## Maintenance Notes

When changing this module, preserve these invariants:

- Identity is selected by slug, not by caller-provided artwork.
- Picture identities take precedence over glyph identities.
- Unknown identities remain visually empty rather than receiving an invented fallback.
- `AgentMark` remains decorative and aria-hidden.
- The avatar skeleton and loaded avatar retain the same circular frame and dimensions.
- Glyph rendering continues to use the shared icon resolver so identity names remain aligned with the icon library.
- Image sizing continues to use the shared mark slot configuration.

The source implementation and its imported collaborators belong to the OpenFrame OSS Library; this frontend repository consumes the packaged module rather than duplicating its implementation.
