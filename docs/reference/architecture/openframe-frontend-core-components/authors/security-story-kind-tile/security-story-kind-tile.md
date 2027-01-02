# Security Story Kind Tile

The Security Story Kind Tile module provides the compact visual identifier used at the head of a security story card and in a story tab. It maps a `SecurityStoryKind` value to the corresponding security-story icon and accessible label, while presenting a rectangular skeleton whenever the component or its loading scope is pending.

The implementation is a client-side React component from the OpenFrame frontend core library. It is consumed by applications in this repository through the published `@flamingo-stack/openframe-frontend-core` artifact.

**Source:** [`security-story-kind-tile.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-kind-tile.tsx)

## Purpose And Responsibilities

Security Story Kind Tile has a deliberately narrow responsibility:

- Accept a typed `SecurityStoryKind` and an optional `loading` flag.
- Select the icon associated with the kind through `SECURITY_STORY_KIND_ICON`.
- Select the human-readable accessible name through `SECURITY_STORY_KIND_LABELS`.
- Render a consistently sized, bordered tile around the icon.
- Replace the icon tile with a rectangular `UnifiedSkeleton` while explicitly loading or while a parent loading scope is active.
- Preserve layout stability with a non-shrinking tile in card and tab layouts.

The component does not fetch data, transform story records, navigate, manage state, or decide which kind a story has. Those decisions belong to the surrounding security-story components and their data model.

## Module Position

The tile belongs to the shared security-story presentation layer in `openframe-frontend-core`. It is a leaf-level visual component: higher-level cards, tabs, grids, and detail views provide the story kind and loading state, while the tile composes shared sizing, styling, loading, icon, and copy contracts.

```mermaid
flowchart LR
    StoryData["Security Story Data"] --> ParentView["Story Card Or Tab"]
    ParentView --> KindTile["Security Story Kind Tile"]
    KindTile --> KindIcon["Security Story Kind Icon Map"]
    KindTile --> KindLabel["Security Story Kind Labels"]
    KindTile --> SizeTokens["Component Size Tokens"]
    KindTile --> LoadingScope["Loading Scope"]
    LoadingScope --> Skeleton["Unified Skeleton"]
```

## Architecture Overview

The implementation combines six concerns:

| Concern | Contract | Role In The Tile |
| --- | --- | --- |
| Input typing | `SecurityStoryKind` | Restricts the component to supported story kinds. |
| Icon selection | `SECURITY_STORY_KIND_ICON` | Resolves a kind to a React icon component. |
| Accessible copy | `SECURITY_STORY_KIND_LABELS` | Supplies the `aria-label` for the icon tile. |
| Sizing | `TILE_SIZE.xs`, `ICON_SIZE.sm` | Keeps the tile and icon aligned with the design system. |
| Loading behavior | `useLoadingScope`, `UnifiedSkeleton` | Provides local and inherited loading states. |
| Styling | `cn` and utility classes | Composes stable layout, border, spacing, and shape classes. |

```mermaid
flowchart TD
    Input["kind: SecurityStoryKind"] --> IconLookup["SECURITY_STORY_KIND_ICON[kind]"]
    Input --> LabelLookup["SECURITY_STORY_KIND_LABELS[kind]"]
    LoadingProp["loading prop"] --> LoadingDecision{{"Loading active?"}}
    Scope["useLoadingScope()"] --> LoadingDecision
    LoadingDecision -->|"Yes"| LoadingView["Unified Skeleton"]
    LoadingDecision -->|"No"| TileView["Bordered Icon Tile"]
    IconLookup --> TileView
    LabelLookup --> TileView
    TileView --> TileSize["TILE_SIZE.xs"]
    TileView --> IconSize["ICON_SIZE.sm"]
```

## Public API

### `SecurityStoryKindTile`

```typescript
SecurityStoryKindTile({
  kind: SecurityStoryKind,
  loading?: boolean,
}): JSX.Element
```

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `SecurityStoryKind` | Required | Selects the icon and accessible label. |
| `loading` | `boolean` | `false` | Forces the skeleton state for this tile. |

The component's props are expressed inline rather than through a separately exported props interface. Consumers therefore pass a valid security-story kind and may opt into an explicit loading presentation without supplying any additional configuration.

## Rendering Behavior

### Loaded State

When the component is not loading and no surrounding loading scope is active, it renders a `span` with:

- `role="img"`, identifying the visual tile as an image-like object to assistive technology.
- `aria-label={SECURITY_STORY_KIND_LABELS[kind]}`, exposing the kind without requiring the icon itself to carry text.
- A flex layout that centers the selected icon.
- `shrink-0`, preventing the tile from collapsing in dense cards or horizontal tabs.
- A rounded border using the design-system border token.
- The extra-small tile size from `TILE_SIZE.xs`.
- The small icon size from `ICON_SIZE.sm`.

The icon receives only its size class at this layer. Its visual color is inherited from surrounding text, matching the component's stated design intent that the tile has no independent color ground.

### Loading State

The component renders `UnifiedSkeleton` when either condition is true:

1. The explicit `loading` prop is `true`.
2. `useLoadingScope()` reports that the component is inside an active loading scope.

The skeleton uses the `rectangular` variant and the same small tile sizing class. It also retains `shrink-0` and `rounded-md`, which keeps the loading placeholder aligned with the eventual tile and avoids layout shifts.

```mermaid
flowchart TD
    Render["Render Security Story Kind Tile"] --> ReadScope["Read Loading Scope"]
    ReadScope --> CheckExplicit["Check loading prop"]
    CheckExplicit --> LoadingCheck{{"Scope active or prop true?"}}
    LoadingCheck -->|"Yes"| SkeletonState["Render Rectangular Skeleton"]
    LoadingCheck -->|"No"| ResolveKind["Resolve Icon And Label"]
    ResolveKind --> IconState["Render Accessible Bordered Tile"]
```

## Component Interaction

The component is intentionally passive. Its collaborators provide lookup data and visual primitives; none of them are called as a result of user interaction.

```mermaid
sequenceDiagram
    participant Parent as Story Card Or Tab
    participant Tile as Security Story Kind Tile
    participant Scope as Loading Scope
    participant Maps as Icon And Label Maps
    participant Skeleton as Unified Skeleton

    Parent->>Tile: Provide kind and optional loading
    Tile->>Scope: Read inherited loading state
    Scope-->>Tile: Return scope status
    alt Loading is active
        Tile->>Skeleton: Render rectangular placeholder
        Skeleton-->>Parent: Return stable tile-sized skeleton
    else Loading is inactive
        Tile->>Maps: Resolve icon and accessible label
        Maps-->>Tile: Return icon component and label
        Tile-->>Parent: Return bordered accessible tile
    end
```

## Data And Styling Flow

There is no network or storage flow in this module. The data path is a synchronous lookup from a typed kind to presentation metadata.

```mermaid
flowchart LR
    Kind["SecurityStoryKind"] --> IconMap["Icon Map"]
    Kind --> LabelMap["Label Map"]
    IconMap --> Icon["Icon Component"]
    LabelMap --> AccessibleName["ARIA Label"]
    Icon --> Tile["Tile Wrapper"]
    AccessibleName --> Tile
    Tile --> Layout["Centered Fixed-Size Presentation"]
```

The class composition is assembled with `cn`, allowing the component to use the shared utility-class convention without embedding a separate stylesheet. The resulting loaded tile uses the following conceptual style groups:

- **Layout:** `flex`, `items-center`, `justify-center`.
- **Sizing:** `shrink-0` and `TILE_SIZE.xs`.
- **Shape:** `rounded-md`.
- **Surface:** `border border-ods-border`.
- **Icon sizing:** `ICON_SIZE.sm`.

The loading branch uses the same layout-preserving size and shape concepts, but delegates the visual placeholder to `UnifiedSkeleton`.

## Accessibility

The loaded tile exposes the story kind through an accessible name sourced from the same centralized label map used by the security-story UI. This avoids relying on icon recognition alone and keeps labels consistent across the product.

Important accessibility characteristics include:

- The icon tile has an explicit `role="img"`.
- The label is derived from the semantic story kind rather than from a filename or component name.
- The loading branch does not expose a stale kind label while the visual content is intentionally unavailable.
- The fixed tile dimensions reduce movement for users who navigate by sight or screen magnification.

Consumers should provide a valid `SecurityStoryKind` and should not bypass the shared label and icon maps when adding new kinds. A new kind must be represented consistently in the security-story type, icon map, and label map before this component can render it correctly.

## Design Invariants

The following invariants are central to the module's behavior:

1. **Kind lookup is total for supported kinds.** Every accepted `SecurityStoryKind` must resolve to an icon and label.
2. **Loading takes precedence.** The skeleton branch is selected before icon lookup is used for rendering.
3. **Loaded and loading layouts are size-compatible.** Both branches use the extra-small tile size and do not shrink.
4. **The tile does not own story state.** It receives presentation inputs and emits no actions.
5. **Color remains contextual.** The icon inherits the surrounding text color instead of defining a tile-specific background.
6. **Accessibility follows the semantic kind.** The label map is the source of truth for the rendered accessible name.

## Integration Guidance

Use the component where a security-story card or tab needs a compact kind marker. The parent should:

1. Read or receive the story's `SecurityStoryKind`.
2. Pass that kind directly to `SecurityStoryKindTile`.
3. Pass `loading={true}` when the parent has a local loading condition that is not already represented by a loading scope.
4. Prefer the shared loading scope when a larger story surface is loading, so all child placeholders transition consistently.
5. Keep surrounding content from assuming that the icon itself carries visible text; the tile is a visual marker with an accessible label.

The component is suitable for repeated use in lists because it has no side effects and does not perform asynchronous work.

## Failure Modes And Maintenance Considerations

| Condition | Result | Maintenance Response |
| --- | --- | --- |
| A supported kind has no icon mapping | Icon resolution is incomplete and rendering may fail. | Add the kind to `SECURITY_STORY_KIND_ICON` and its tests before using it. |
| A supported kind has no label mapping | The accessible name is incomplete. | Add centralized copy to `SECURITY_STORY_KIND_LABELS`. |
| A parent forgets to pass a local loading flag | The tile still follows any active loading scope; otherwise it renders normally. | Establish a loading scope or pass `loading` explicitly for isolated loading. |
| Tile size tokens change | Loaded and placeholder dimensions change together only if both branches remain token-aligned. | Preserve the shared `TILE_SIZE.xs` usage in both branches. |
| Icon styling is changed locally | The visual marker can diverge from the security-story design language. | Keep icon sizing and color behavior delegated to shared tokens and inherited styles. |

## Testing Focus

Tests for this module should concentrate on observable behavior rather than implementation details:

- Each supported kind renders the expected icon component.
- Each supported kind exposes the expected label through `aria-label`.
- `loading={true}` renders the rectangular skeleton instead of the icon tile.
- An active loading scope renders the skeleton even when `loading` is omitted or false.
- The loaded tile contains the expected role and stable sizing classes.
- The loading and loaded branches preserve the same compact footprint.
- Unsupported or newly introduced kinds are caught by type checking or explicit mapping tests.

## Runtime Dependencies

The component is supplied by the OpenFrame frontend core library and is used by this repository's web applications. Its direct runtime dependencies are:

- `SecurityStoryKind` from the security-story type definitions.
- `cn` from shared class-name composition utilities.
- `SECURITY_STORY_KIND_LABELS` from centralized security-story copy.
- `UnifiedSkeleton` from the shared loading components.
- `useLoadingScope` from the loading-scope UI context.
- `SECURITY_STORY_KIND_ICON` from the security-story icon module.
- `ICON_SIZE` and `TILE_SIZE` from shared component-size tokens.

The repository ecosystem pins the frontend core package through the OpenFrame OSS Library preview artifact `@flamingo-stack/openframe-frontend-core` at `0.0.1124`. This module's source and its dependency implementations therefore live in that library, while the consuming application supplies the surrounding story surfaces.

## Summary

Security Story Kind Tile is a small but foundational presentation primitive for security-story interfaces. It turns a typed story kind into a consistently sized, accessible icon marker, and it uses the shared loading infrastructure to provide a stable placeholder during parent or local loading. By keeping lookup, sizing, copy, and loading behavior centralized, the module supports consistent story cards and tabs without coupling them to data fetching or navigation logic.
