# Portal Container Ui

The Portal Container Ui module provides React context hooks that coordinate where Radix overlays are rendered and how those overlays remain constrained within the visual surface that owns them. It is a small infrastructure module in the OpenFrame frontend component library, but it addresses two related problems in layered interfaces: stacking-context isolation and collision-aware positioning.

The module is implemented in the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed by applications built from this repository. The implementation source is [`portal-container.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/portal-container.tsx).

## Module Scope

Portal Container Ui exposes two context readers and the contexts they read:

- `usePortalContainer()` returns the active DOM node to use as the portal target, or `null` when the default `document.body` behavior should be retained.
- `useCollisionBoundary()` returns the real layout element that Radix should use as its collision boundary, or `null` when the viewport should remain the boundary.
- `PortalContainerContext` stores the portal target.
- `CollisionBoundaryContext` stores the collision boundary.
- `COLLISION_PADDING_PX` defines the shared eight-pixel gap between an overlay and its collision boundary.

The supplied core-component inventory identifies the two hooks as the module's public usage surface. The contexts and padding constant are implementation-level exports in the same source file and explain how consumers configure the hooks.

## Architecture Overview

The module deliberately separates *where an overlay is mounted* from *where it is allowed to fit*. A portal target can be a `display: contents` node that participates in the desired stacking context but has no measurable box. A collision boundary must instead be a real, laid-out element that Radix can measure.

```mermaid
flowchart TD
    AppSurface["High-Z Surface"] --> PortalProvider["Portal Container Context"]
    AppSurface --> BoundaryProvider["Collision Boundary Context"]
    PortalProvider --> PortalHook["usePortalContainer()"]
    BoundaryProvider --> BoundaryHook["useCollisionBoundary()"]
    PortalHook --> RadixPortal["Radix Overlay Portal"]
    BoundaryHook --> RadixPositioner["Radix Overlay Positioning"]
    RadixPortal --> Overlay["Dropdown, Tooltip, or Menu"]
    RadixPositioner --> Overlay
```

### Design Responsibilities

| Concern | Module mechanism | Default behavior | Reason for overriding it |
| --- | --- | --- | --- |
| Mount location | `PortalContainerContext` and `usePortalContainer()` | `null`, which lets Radix use `document.body` | Keep overlay content inside a local stacking context, such as a chat drawer |
| Positioning boundary | `CollisionBoundaryContext` and `useCollisionBoundary()` | `null`, which lets Radix use the viewport | Keep flipping, shifting, and available-size calculations inside the owning panel |
| Boundary spacing | `COLLISION_PADDING_PX` | `8` pixels | Prevent a shifted overlay from sitting flush against a panel edge |

## Runtime Flow

An application establishes the contexts around the surface that owns an overlay. Overlay code reads each context independently. The portal target controls DOM placement and stacking behavior, while the collision boundary controls Radix's placement calculations.

```mermaid
sequenceDiagram
    participant Surface as "Owning Surface"
    participant Context as "React Contexts"
    participant Hook as "Overlay Hook or Component"
    participant Radix as "Radix Overlay"
    participant Browser as "Browser Layout"
    Surface->>Context: Provide portal target and boundary
    Hook->>Context: Read usePortalContainer()
    Context-->>Hook: Portal element or null
    Hook->>Context: Read useCollisionBoundary()
    Context-->>Hook: Boundary element or null
    Hook->>Radix: Pass container, boundary, and padding
    Radix->>Browser: Mount and measure overlay
    Browser-->>Radix: Stacking and collision geometry
    Radix-->>Surface: Render positioned overlay
```

## Portal Target Behavior

`usePortalContainer()` reads `PortalContainerContext` with React's `useContext`. When a provider supplies an element, a Radix portal can mount its content into that element rather than into `document.body`.

This is useful when a surface already owns a high stacking context. Mounting a menu or tooltip at the document root can lift it out of that context and force the overlay to use increasingly large z-index values. Mounting inside the surface allows ordinary local z-index values to work within the surface's existing stacking context.

The portal target does not need to be the same element used for measurements. In the intended pattern, it can be a `display: contents` node: this gives descendants a DOM insertion point while providing no visual box of its own.

```mermaid
flowchart LR
    Default["No Provider"] --> Body["Radix Mounts in document.body"]
    Provider["Portal Provider"] --> LocalTarget["Local Portal Target"]
    LocalTarget --> Stack["Surface Stacking Context"]
    Stack --> LocalOverlay["Overlay with Local Z-Index"]
```

### Default Compatibility

The context is initialized with `null`. As a result, surfaces that do not provide a portal target preserve Radix's normal behavior. This makes the module opt-in rather than requiring every application surface to configure a provider.

## Collision Boundary Behavior

`useCollisionBoundary()` reads `CollisionBoundaryContext`, which is independent of the portal context. A Radix overlay normally calculates available space relative to the viewport. Within a panel or drawer, that can produce a visually detached result: an overlay near the top of the panel may flip above the panel and cover an unrelated application header.

Supplying the panel element as the collision boundary keeps Radix's flip and shift decisions inside that panel. It also constrains the available dimensions used by menus and similar content. Consumers should use an element with a real layout box because Radix must measure its dimensions.

```mermaid
flowchart TD
    Trigger["Overlay Trigger"] --> Measure["Radix Measures Position"]
    Measure --> BoundaryChoice{{"Boundary Provided?"}}
    BoundaryChoice -->|"No"| Viewport["Use Viewport Geometry"]
    BoundaryChoice -->|"Yes"| Panel["Use Owning Panel Geometry"]
    Viewport --> Placement["Flip or Shift Within Viewport"]
    Panel --> PlacementPanel["Flip or Shift Within Panel"]
    Placement --> Render["Render Overlay"]
    PlacementPanel --> Render
```

The module defines `COLLISION_PADDING_PX` as `8`. Consumers can use this value when configuring Radix collision padding so the overlay maintains the same gutter as the panel rather than touching its edge.

## Provider Configuration Pattern

The source file exports the contexts, so an owning surface can provide its portal target and collision boundary directly. The following example shows the intended relationship. The exact Radix component and prop names vary by overlay primitive, but the values come from the two hooks.

```tsx
import {
  CollisionBoundaryContext,
  COLLISION_PADDING_PX,
  PortalContainerContext,
  useCollisionBoundary,
  usePortalContainer,
} from '@flamingo-stack/openframe-frontend-core'

function SurfaceOverlay() {
  const portalContainer = usePortalContainer()
  const collisionBoundary = useCollisionBoundary()

  return (
    <RadixMenuContent
      container={portalContainer ?? undefined}
      collisionBoundary={collisionBoundary ?? undefined}
      collisionPadding={COLLISION_PADDING_PX}
    />
  )
}

function Surface() {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const portalRef = useRef<HTMLDivElement>(null)

  return (
    <CollisionBoundaryContext.Provider value={surfaceRef.current}>
      <PortalContainerContext.Provider value={portalRef.current}>
        <div ref={surfaceRef}>
          <div ref={portalRef} />
          <SurfaceOverlay />
        </div>
      </PortalContainerContext.Provider>
    </CollisionBoundaryContext.Provider>
  )
}
```

In production code, refs are commonly initialized through a layout-aware wrapper so provider values are available after the target elements mount. The important invariant is that the portal target and boundary are DOM elements owned by the same visual surface, while remaining independent values.

## Component And Data Relationships

The module has no network transport, persistent state, asynchronous work, or domain data model. Its data is limited to references to DOM elements and one numeric layout constant.

```mermaid
classDiagram
    class PortalContainerContext {
        +HTMLElement or null value
        +default null
    }
    class CollisionBoundaryContext {
        +HTMLElement or null value
        +default null
    }
    class PortalContainerUiHooks {
        +usePortalContainer() HTMLElement or null
        +useCollisionBoundary() HTMLElement or null
    }
    class OverlaySurface {
        +portal target HTMLElement
        +collision boundary HTMLElement
    }
    class RadixOverlay {
        +container
        +collisionBoundary
        +collisionPadding
    }
    PortalContainerContext --> PortalContainerUiHooks : read by
    CollisionBoundaryContext --> PortalContainerUiHooks : read by
    OverlaySurface --> PortalContainerContext : provides
    OverlaySurface --> CollisionBoundaryContext : provides
    PortalContainerUiHooks --> RadixOverlay : configure
```

## Integration With The Frontend Library

Portal Container Ui belongs to the `components/ui` area of the OpenFrame OSS Library. The frontend application consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package artifact rather than reimplementing portal and collision policy in each application surface.

At runtime, the module is relevant to any component that uses Radix overlay primitives, including dropdown menus, tooltips, and related floating content. It does not itself render an overlay; it supplies the shared configuration needed by those components.

The dependency relationship is summarized below:

```mermaid
flowchart LR
    FrontendApp["OpenFrame Frontend Application"] --> CorePackage["openframe-frontend-core Package"]
    CorePackage --> PortalModule["Portal Container Ui"]
    PortalModule --> React["React Context API"]
    PortalModule --> RadixConsumers["Radix Overlay Consumers"]
```

## Operational Guidance

### Choosing A Portal Target

Use a local portal target when an overlay belongs to a surface with its own stacking context, such as a drawer, modal region, or embedded application panel. Leave the value `null` when the document-level portal is appropriate or when the surface has no stacking-context boundary to preserve.

### Choosing A Collision Boundary

Use the owning panel or surface element when an overlay must remain visually contained by that surface. Do not use a `display: contents` portal node as the collision boundary because it has no box for Radix to measure. Leave the value `null` when viewport-relative positioning is the desired behavior.

### Keeping The Values Independent

Do not assume that the portal target and collision boundary are interchangeable. A target answers “where is the overlay mounted?” The boundary answers “what geometry limits the overlay?” Keeping them separate is the central design decision of this module.

### Preserving The Gutter

Use `COLLISION_PADDING_PX` rather than duplicating the numeric value in individual consumers. This keeps overlay spacing consistent with the module's intended panel gutter.

## Edge Cases And Failure Modes

- **Missing provider:** The hook returns `null`, and the overlay falls back to Radix's document-level portal or viewport collision behavior.
- **Portal target is not mounted yet:** A provider may temporarily contain `null` during initial rendering. Consumers should tolerate this and allow the overlay to use its default until the target exists.
- **Boundary is not measurable:** A non-layout node cannot provide useful collision geometry. Supply a real panel or surface element instead.
- **Overlay escapes the owning surface:** This usually indicates that the collision boundary was omitted or that the boundary element does not represent the intended surface.
- **Overlay appears behind another surface:** This usually indicates that the overlay was mounted at the document root and is competing with a local stacking context. Supply a portal target inside the owning surface.
- **Overlay touches an edge:** Use the shared eight-pixel collision padding when configuring the Radix primitive.

## Testing Considerations

Tests for consumers of Portal Container Ui should verify both dimensions of behavior independently:

1. The overlay receives the local portal target and is mounted within the intended surface.
2. The overlay receives the owning surface as its collision boundary.
3. The shared collision padding is passed to the positioning primitive.
4. A surface without providers preserves the `null` fallback behavior.
5. The portal target can differ from the collision boundary without changing either hook's result.

Because the module only wraps React context reads, most behavioral testing belongs at the overlay consumer or surface-integration level. Unit tests for the hooks should focus on provider presence, default values, and reference identity.

## Public API Summary

| Export | Type | Purpose |
| --- | --- | --- |
| `PortalContainerContext` | `React.Context<HTMLElement \| null>` | Supplies the DOM insertion point for Radix portals |
| `usePortalContainer` | `() => HTMLElement \| null` | Reads the active portal insertion point |
| `CollisionBoundaryContext` | `React.Context<HTMLElement \| null>` | Supplies the element used for collision calculations |
| `useCollisionBoundary` | `() => HTMLElement \| null` | Reads the active collision boundary |
| `COLLISION_PADDING_PX` | `number` | Standard eight-pixel boundary gutter |

## Source Reference

The implementation, comments, and default semantics are maintained in the OpenFrame OSS Library source file [`openframe-frontend-core/src/components/ui/portal-container.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/portal-container.tsx).