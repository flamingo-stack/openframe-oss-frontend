# Ui Portal Container

The Ui Portal Container module provides shared React context hooks for positioning Radix overlays within an application surface. It addresses two related but distinct concerns: where overlay content is mounted in the DOM and which laid-out element constrains overlay collision handling.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application. Its default behavior is intentionally backward-compatible: without a provider, overlays continue to portal to `document.body` and use the viewport as their collision boundary.

## Purpose And Scope

Ui Portal Container exists to keep menus, tooltips, and similar Radix-powered overlays visually associated with the surface that opened them. This is especially important for overlays inside high-z surfaces such as drawers or panels, where portaling directly to the document root can create stacking-context and z-index problems.

The module exposes:

- `PortalContainerContext`, which stores an optional DOM node used as the overlay portal target.
- `usePortalContainer`, which reads the active portal target.
- `CollisionBoundaryContext`, which stores an optional laid-out DOM element used as the overlay collision boundary.
- `useCollisionBoundary`, which reads the active collision boundary.
- `COLLISION_PADDING_PX`, the shared eight-pixel boundary gap.

The module does not render a provider or overlay itself. A parent integration is responsible for supplying the contexts and passing the hook results to the relevant Radix overlay primitives.

## Architecture Overview

The two contexts are deliberately independent. A portal target controls DOM placement and stacking context, while a collision boundary controls geometry and available space calculations.

```mermaid
flowchart TD
    Surface["Overlay Surface"] --> Provider["Application Provider"]
    Provider --> PortalContext["PortalContainerContext"]
    Provider --> BoundaryContext["CollisionBoundaryContext"]
    PortalContext --> PortalHook["usePortalContainer"]
    BoundaryContext --> BoundaryHook["useCollisionBoundary"]
    PortalHook --> RadixPortal["Radix Portal Target"]
    BoundaryHook --> RadixPositioning["Radix Collision Positioning"]
    RadixPortal --> Overlay["Dropdown, Tooltip, Or Menu"]
    RadixPositioning --> Overlay
```

## Component Relationships

### Portal Container Context

`PortalContainerContext` has the type `HTMLElement | null` and defaults to `null`. A non-null value identifies the DOM node into which Radix overlay content should be portaled. A null value means that the consuming Radix primitive should retain its normal fallback behavior and use `document.body`.

The intended target is a node inside the relevant surface. This allows the overlay to inherit the surface's stacking context, so it can use a local z-index rather than escalating its z-index to compete with content mounted at the document root.

### `usePortalContainer`

`usePortalContainer()` is a read-only hook around `PortalContainerContext`.

- Returns the active `HTMLElement` when a provider supplies one.
- Returns `null` when no provider is present or when the provider explicitly supplies null.
- Does not create, mount, or mutate a DOM element.
- Can be used by Radix portal integrations to set their container.

### Collision Boundary Context

`CollisionBoundaryContext` also has the type `HTMLElement | null` and defaults to `null`. A non-null value identifies the real, laid-out surface that Radix should use when deciding whether an overlay must flip or shift.

The collision boundary must be separate from the portal target. The intended portal target is a `display: contents` node, which has no layout box and therefore cannot be measured reliably. The collision boundary must instead be an element with layout geometry, such as a panel or drawer surface.

### `useCollisionBoundary`

`useCollisionBoundary()` reads the active collision boundary.

- Returns the configured surface element when a provider supplies one.
- Returns `null` when no provider is present.
- A null result preserves Radix's default viewport-based collision behavior.
- The returned element is used for flip, shift, and available-space calculations rather than for DOM mounting.

### `COLLISION_PADDING_PX`

`COLLISION_PADDING_PX` is set to `8`. Consumers can use this value when configuring overlay collision padding so that shifted content maintains the same gutter as the surrounding panel rather than sitting flush against its edge.

## Positioning And Stacking Model

Radix positions the relevant overlay content with a fixed positioning strategy. This means the overlay can escape ancestor `overflow: hidden` clipping even when its portal target is inside the surface. The portal target therefore affects stacking context and ownership, while fixed positioning preserves the ability to display content outside clipped descendants.

```mermaid
flowchart LR
    Root["Document Root"] --> Surface["Panel Or Drawer Surface"]
    Surface --> PortalTarget["Local Portal Target"]
    PortalTarget --> Overlay["Fixed Overlay"]
    Surface --> Boundary["Laid-Out Collision Boundary"]
    Boundary --> Geometry["Flip, Shift, And Available Height"]
    Overlay --> Stack["Local Stacking Context"]
```

This arrangement prevents two common failure modes:

1. An overlay mounted at `document.body` loses the local stacking context and requires unnecessarily large z-index values.
2. An overlay positioned against the viewport can flip or grow outside its owning panel, potentially covering unrelated application chrome such as the header.

## Overlay Interaction Flow

The expected integration flow is:

```mermaid
sequenceDiagram
    participant Surface as Overlay Surface
    participant Context as Context Provider
    participant Hook as Overlay Integration
    participant Radix as Radix Overlay
    participant Boundary as Surface Boundary
    Surface->>Context: Supply portal target and boundary
    Hook->>Context: Read usePortalContainer()
    Hook->>Context: Read useCollisionBoundary()
    Hook->>Radix: Configure portal container
    Hook->>Radix: Configure collision boundary
    Radix->>Boundary: Measure available space
    Boundary-->>Radix: Return surface geometry
    Radix-->>Surface: Render positioned overlay
```

When no provider is present, the hooks return null. The overlay then follows the standard Radix defaults: mounting at `document.body` and colliding against the viewport.

## Data And State Model

The module has no server state, persistence, event bus, or asynchronous work. Its state consists of two optional references:

| Value | Type | Default | Meaning |
| --- | --- | --- | --- |
| Portal container | `HTMLElement \| null` | `null` | DOM node used as the Radix portal target |
| Collision boundary | `HTMLElement \| null` | `null` | Laid-out element used for Radix collision calculations |
| Collision padding | `number` | `8` | Pixel gap maintained between an overlay and its boundary |

Because the contexts store element references, the provider should be placed where the owning surface is stable and should update its references when the surface lifecycle requires it. The hooks themselves do not perform element lookup or lifecycle management.

## Integration Guidance

### Choosing The Portal Target

Choose a node that belongs to the visual surface containing the overlay. The target should provide the desired stacking-context relationship. It may be a dedicated local portal node, including a `display: contents` node when the integration needs a mount point without adding a layout box.

Do not use the portal target as the collision boundary unless it is also a real, laid-out element. The module's design assumes these roles can require different nodes.

### Choosing The Collision Boundary

Choose the panel, drawer, or other surface whose visible area should contain the overlay. The element must have measurable layout geometry. Supplying the owning surface allows Radix to keep flip and shift decisions inside that surface and allows content sizing variables, such as available height, to reflect the surface rather than the viewport.

### Applying Collision Padding

Use `COLLISION_PADDING_PX` when configuring Radix collision padding. Keeping the value centralized avoids inconsistent edge gutters across menus and other overlays that share the same surface.

### Preserving Default Behavior

Provider installation is optional. A surface that does not need local overlay behavior can omit the provider entirely. Consumers must also preserve the null case rather than replacing it with an assumed global element, because null is the module's compatibility signal for Radix defaults.

## Example Integration Shape

The following example illustrates the relationship between the contexts and an overlay integration. It is intentionally framework-neutral about the surrounding provider component and uses pseudocode-style TypeScript names rather than documenting an unverified application API.

```typescript
function SurfaceOverlayIntegration() {
  const portalContainer = usePortalContainer()
  const collisionBoundary = useCollisionBoundary()

  return renderRadixOverlay({
    container: portalContainer,
    collisionBoundary,
    collisionPadding: COLLISION_PADDING_PX,
  })
}
```

The important contract is that the portal container is passed to the portal or content mounting layer, while the collision boundary is passed to the positioning layer. Combining them into one value would undermine the reason the contexts are separate.

## Failure Modes And Diagnostics

### Overlay Appears Behind The Owning Surface

The overlay may be mounted at the document root and therefore outside the surface's stacking context. Check whether a provider supplies the intended local portal target and whether the Radix integration actually passes the hook result to its portal component.

### Overlay Escapes The Panel

The overlay may still be using the viewport as its collision boundary. Check that the owning panel is supplied through `CollisionBoundaryContext` and that the integration passes `useCollisionBoundary()` to the Radix positioning primitive.

### Overlay Is Clipped

Fixed positioning is expected to let Radix overlays escape ancestor overflow clipping. If clipping remains, inspect the selected portal target and the overlay primitive's positioning configuration. The hooks only provide references; they do not override CSS or Radix configuration.

### Boundary Measurement Is Missing

A `display: contents` target cannot provide a layout box. Use a separate, visible or otherwise laid-out panel element for the collision boundary. This is a design constraint, not an error handled by the hooks.

## Testing Considerations

Tests for integrations using Ui Portal Container should verify both configured and default paths:

- With a provider, `usePortalContainer()` returns the supplied element.
- Without a provider, `usePortalContainer()` returns null.
- With a provider, `useCollisionBoundary()` returns the supplied laid-out surface.
- Without a provider, `useCollisionBoundary()` returns null.
- The portal target and collision boundary may be different elements.
- `COLLISION_PADDING_PX` remains `8`.
- The consuming Radix primitive receives the portal target and collision boundary in the correct configuration locations.
- Overlay behavior remains safe when the owning surface is nested in a high-z-index drawer or panel.

Since the module is a client-side React module, integration tests should render hooks beneath the relevant contexts and use actual or representative `HTMLElement` instances. Positioning and stacking behavior may additionally require browser-based tests because jsdom does not reproduce layout, stacking contexts, or fixed-position collision calculations.

## Dependency And Ownership Context

Ui Portal Container is part of the `@flamingo-stack/openframe-frontend-core` artifact, which this application consumes at the pinned package preview version recorded for the repository. The implementation is located in the shared library rather than in the application repository.

Source implementation: [portal-container.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/portal-container.tsx)

## Summary

Ui Portal Container is a small infrastructure module with a focused contract:

- Use `usePortalContainer()` to control where Radix overlay content is mounted.
- Use `useCollisionBoundary()` to control the surface against which Radix positions and sizes that content.
- Keep the two values independent because a portal target may not have measurable layout geometry.
- Use `COLLISION_PADDING_PX` for a consistent eight-pixel edge gutter.
- Preserve null defaults to retain standard Radix behavior outside configured surfaces.
