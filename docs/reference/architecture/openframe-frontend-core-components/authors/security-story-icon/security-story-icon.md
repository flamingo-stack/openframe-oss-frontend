# Security Story Icon

The Security Story Icon module provides the canonical fallback icon for a security story when the story's associated software does not have a logo. It maps each `SecurityStoryKind` value to a generated library icon and renders that icon inside a consistently sized, accessible avatar tile.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-icon.tsx).

## Purpose and Scope

Security Story Icon has two responsibilities:

1. Associate every supported security-story kind with an icon component.
2. Render the selected icon in a styled tile with an accessible label and a caller-selected avatar size.

It does not fetch story data, determine the story kind, render software logos, or handle user interaction. Callers provide a valid `SecurityStoryKind` and may optionally select an `AvatarSize`.

## Public API

### `SECURITY_STORY_KIND_ICON`

`SECURITY_STORY_KIND_ICON` is a `Record<SecurityStoryKind, ComponentType<{ className?: string }>>`. It is the single mapping between domain-level story kinds and generated icon components.

| Security Story Kind | Icon Component | Meaning Represented |
| --- | --- | --- |
| `weakness` | `BugIcon` | A software or system weakness |
| `ransomware` | `FileLockIcon` | A ransomware event or threat |
| `supplier_breach` | `BuildingsIcon` | A breach involving a supplier or external organization |
| `malicious_update` | `PackageXmarkIcon` | A malicious or compromised software update |
| `scam` | `MessageExclamationIcon` | A scam or deceptive communication |

The mapping is exported so other code can reuse the canonical kind-to-icon relationship without duplicating conditional logic.

### `SecurityStoryIcon`

`SecurityStoryIcon` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `SecurityStoryKind` | Required | Selects the icon and accessible label. |
| `size` | `AvatarSize` | `'sm'` | Selects the avatar tile dimensions through `AVATAR_SIZE`. |

The component returns a typography `Span` configured as an image-like visual element. The span receives the accessible name associated with the selected kind and contains the mapped icon component.

## Architecture Overview

The module is a small presentation adapter between security-story domain types, icon assets, shared sizing tokens, copy, and the rendered UI tile.

```mermaid
flowchart LR
    StoryKind["Security Story Kind"] --> KindMap["SECURITY_STORY_KIND_ICON"]
    KindMap --> IconComponent["Generated Icon Component"]
    SizeProp["Avatar Size"] --> SizeToken["AVATAR_SIZE Token"]
    KindProp["kind Prop"] --> LabelMap["SECURITY_STORY_KIND_LABELS"]
    IconComponent --> StoryIcon["Security Story Icon"]
    SizeToken --> StoryIcon
    LabelMap --> StoryIcon
    StoryIcon --> AvatarTile["Accessible Avatar Tile"]
```

### Dependency Responsibilities

| Dependency | Responsibility in Security Story Icon |
| --- | --- |
| `ComponentType` from React | Types the icon-component registry. |
| `AVATAR_SIZE` and `AvatarSize` | Supplies the supported size type and CSS class for the tile dimensions. |
| `SecurityStoryKind` | Defines the domain keys accepted by the icon registry and component. |
| `cn` | Combines the base tile classes with the size-specific class. |
| `SECURITY_STORY_KIND_LABELS` | Supplies the accessible label for each story kind. |
| Generated icon components | Provide the visual glyph for each story kind. |
| `Span` | Provides the semantic and typography wrapper used for the tile. |

## Component Interaction

The component resolves the icon and label from the same `kind` value. This keeps the visible glyph and accessibility text synchronized: changing the kind changes both outputs together.

```mermaid
sequenceDiagram
    participant Caller
    participant SecurityStoryIcon
    participant KindMap as "Kind Icon Registry"
    participant LabelMap as "Kind Label Registry"
    participant Span
    participant Icon as "Generated Icon"
    Caller->>SecurityStoryIcon: Provide kind and optional size
    SecurityStoryIcon->>KindMap: Resolve icon for kind
    KindMap-->>SecurityStoryIcon: Return icon component
    SecurityStoryIcon->>LabelMap: Resolve accessible label for kind
    LabelMap-->>SecurityStoryIcon: Return label
    SecurityStoryIcon->>Span: Build tile with label and size class
    SecurityStoryIcon->>Icon: Render glyph with h-3/5 and w-3/5
    Span-->>Caller: Return accessible icon tile
```

## Rendering Flow

The rendering path is deterministic and has no asynchronous work:

1. The caller supplies a `kind` and optionally a `size`.
2. `SECURITY_STORY_KIND_ICON[kind]` selects the icon component.
3. `SECURITY_STORY_KIND_LABELS[kind]` supplies the `aria-label` value.
4. `AVATAR_SIZE[size]` supplies the tile-size class.
5. `cn` combines the size class with the base layout and visual classes.
6. The selected icon is rendered at three-fifths of the tile's height and width.

```mermaid
flowchart TD
    Start["Receive kind and size"] --> ResolveIcon["Resolve icon from kind"]
    ResolveIcon --> ResolveLabel["Resolve accessible label"]
    ResolveLabel --> ResolveSize["Resolve avatar size class"]
    ResolveSize --> ComposeClasses["Compose tile classes"]
    ComposeClasses --> RenderTile["Render Span tile"]
    RenderTile --> RenderGlyph["Render selected icon"]
    RenderGlyph --> Finish["Return Security Story Icon"]
```

## Visual and Accessibility Contract

The outer `Span` establishes the shared tile treatment:

- `role="img"` exposes the complete tile as an image-like element.
- `aria-label={SECURITY_STORY_KIND_LABELS[kind]}` gives assistive technology a human-readable story-kind description.
- `flex`, `items-center`, and `justify-center` center the glyph.
- `shrink-0` prevents the tile from collapsing in flexible layouts.
- `rounded-md` gives the tile rounded corners.
- `border border-ods-border` applies the OpenFrame design-system border.
- `bg-ods-bg` applies the design-system background color.
- `AVATAR_SIZE[size]` applies the requested dimensions.

The nested icon receives `h-3/5 w-3/5`, preserving proportional whitespace around the glyph regardless of the selected avatar size. The icon itself does not receive a separate accessible label because the containing span owns the semantic label for the combined visual.

## Supported Story-Kind Matrix

The registry is exhaustive for the `SecurityStoryKind` values represented by this module. The visual treatment is intentionally based on the kind rather than on a software vendor or logo.

```mermaid
flowchart TD
    Kind["Security Story Kind"] --> Weakness["weakness"]
    Kind --> Ransomware["ransomware"]
    Kind --> SupplierBreach["supplier_breach"]
    Kind --> MaliciousUpdate["malicious_update"]
    Kind --> Scam["scam"]
    Weakness --> Bug["Bug Icon"]
    Ransomware --> FileLock["File Lock Icon"]
    SupplierBreach --> Buildings["Buildings Icon"]
    MaliciousUpdate --> PackageXmark["Package Xmark Icon"]
    Scam --> MessageExclamation["Message Exclamation Icon"]
```

## Integration Guidance

Use `SecurityStoryIcon` when a security-story card, header, list row, or detail surface needs the story-kind fallback visual. Pass the story's domain kind directly rather than recreating the mapping in the caller.

```tsx
import { SecurityStoryIcon } from '.../security-story-icon';

<SecurityStoryIcon kind={story.kind} size="sm" />
```

The import path in the example is illustrative. Use the package's established export surface in the consuming application rather than assuming a local relative path.

For a different visual size, provide another supported `AvatarSize` value. The component controls the tile's dimensions while keeping the icon's relative scale and alignment consistent.

## Failure and Change Considerations

- **Unsupported kind:** The component expects `kind` to satisfy `SecurityStoryKind`. An invalid runtime value can produce an undefined icon or label, so callers should validate external data before rendering.
- **New story kind:** Add the new kind to the domain type, the icon registry, and the kind-label registry together. This preserves type completeness, visual coverage, and accessibility coverage.
- **Icon replacement:** Replace the icon component in `SECURITY_STORY_KIND_ICON` rather than adding kind-specific branches to `SecurityStoryIcon`.
- **Sizing changes:** Update the shared `AVATAR_SIZE` token when the design system changes avatar dimensions. Avoid hard-coding dimensions in this component.
- **Label changes:** Update `SECURITY_STORY_KIND_LABELS` when product language or accessibility copy changes. The component intentionally delegates copy ownership to the shared utility.

## Testing and Review Checklist

When changing this module, verify:

- Every `SecurityStoryKind` still resolves to an icon.
- Every supported kind still resolves to an accessible label.
- The selected `AvatarSize` applies the expected tile dimensions.
- The icon remains centered and visually subordinate to the tile.
- The `role="img"` and `aria-label` behavior remains intact.
- The component works in both compact story cards and larger story-detail contexts.
- Generated icon imports remain available from the icon library.

## Runtime Characteristics

Security Story Icon is a pure synchronous React presentation component:

- It performs no network requests.
- It has no internal state or effects.
- It does not modify story data.
- Its output is determined by `kind` and `size`.
- Its only variable visual asset is the icon selected from the registry.

This makes it safe to reuse across security-story surfaces wherever a consistent kind-based fallback icon is required.
