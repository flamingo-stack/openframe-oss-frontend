# Features Card Hit Layer

The Features Card Hit Layer module provides a shared, full-card interaction surface for media and feature cards. It separates the invisible click target from the visible card content, allowing labels, media controls, and overlays to remain independently positioned while the entire card remains clickable.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application in this repository. Its implementation is the [`card-hit-layer.tsx` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/card-hit-layer.tsx) in the OpenFrame OSS Library.

## Module Scope

The module contains two exported TypeScript symbols:

- `CardHitLayer`: the full-bleed anchor or button rendered over a positioned card.
- `CardHitLayerProps`: the input contract for accessibility, navigation, event handling, styling, and marquee clones.

It does not render card content, media, labels, playback controls, or navigation destinations by itself. The host card owns those concerns and supplies the stacking and pointer-event rules needed to coordinate the hit layer with visible overlays.

## Architecture Overview

`CardHitLayer` is a small adapter around the application's shared link and button primitives. It chooses an anchor when `href` is present and a button otherwise, then applies the same full-bleed geometry and accessibility behavior to both variants.

```mermaid
flowchart TD
    HostCard["Positioned Media Card"] --> HitLayer["CardHitLayer"]
    HitLayer --> Destination["Link When href Exists"]
    HitLayer --> Action["Button When href Is Absent"]
    HostCard --> VisibleContent["Visible Media, Labels, And Controls"]
    HitLayer --> SharedClasses["Full-Bleed Base Classes"]
    HitLayer --> FocusState["Keyboard Focus Ring"]
    HostCard --> HostClasses["Host Stacking And Pointer Gating"]
```

The host card must establish a positioning context, normally by positioning the card relative to its parent. The layer then uses absolute positioning and full width and height to cover that card. Visible labels and controls are placed above it through host-provided stacking classes.

## Component Responsibilities

### CardHitLayer

`CardHitLayer` is a client-side React component with the following behavior:

1. It derives an accessibility configuration from `decorative`.
2. It renders the shared `Link` primitive when `href` is truthy.
3. It renders the shared `Button` primitive when `href` is absent or null.
4. It combines the module's base hit-layer classes with the host's `className` using the shared `cn` utility.
5. It forwards click and pointer-down handlers to the selected interactive primitive.

The component intentionally has no visible children. Its accessible name is supplied through `label` rather than visible content.

### CardHitLayerProps

| Property | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Accessible name for a normal hit layer. Required because the layer has no content. |
| `href` | `string \| null \| undefined` | Selects link behavior when a destination is provided. |
| `onClick` | `(event: React.MouseEvent) => void \| undefined` | Handles activation for either the link or button variant. |
| `onPointerDown` | `(event: React.PointerEvent) => void \| undefined` | Runs before activation, including synchronous media-stop guards. |
| `className` | `string \| undefined` | Supplies host-controlled stacking, pointer gating, and other contextual classes. |
| `decorative` | `boolean \| undefined` | Marks marquee loop clones as hidden from assistive technology and removes them from keyboard navigation. Defaults to `false`. |

## Rendering And Interaction Model

The component has two destination modes. Both modes share event forwarding and full-card geometry, but they use different semantics.

```mermaid
flowchart TD
    Start["CardHitLayer Receives Props"] --> CheckHref{{"Is href Provided?"}}
    CheckHref -->|"Yes"| LinkMode["Render Shared Link"]
    CheckHref -->|"No"| ButtonMode["Render Shared Button"]
    LinkMode --> LinkA11y["Apply aria-label Or Decorative Attributes"]
    ButtonMode --> ButtonA11y["Apply aria-label Or Decorative Attributes"]
    LinkA11y --> LinkEvents["Forward Pointer And Click Events"]
    ButtonA11y --> ButtonEvents["Forward Pointer And Click Events"]
    LinkEvents --> Cover["Cover Positioned Parent"]
    ButtonEvents --> Cover
```

### Link Mode

When `href` is truthy, the component renders the shared `Link` primitive from the embed navigation shims. This preserves link semantics for cards that navigate to another location. The destination is passed directly to `Link`, while `onClick`, `onPointerDown`, and the composed class name are forwarded.

### Button Mode

When `href` is missing or null, the component renders the shared `Button` primitive with `variant="card"` and `type="button"`. This mode is appropriate when activation is handled by the host, such as opening a media experience or triggering an in-place action.

Using `type="button"` prevents the card action from implicitly submitting a surrounding form.

## Geometry And Layering

The base class set establishes an invisible but interactive surface:

- `absolute`, `inset-0`, `h-full`, and `w-full` stretch the layer over the positioned parent.
- `block` keeps the anchor's layout behavior predictable.
- `appearance-none`, `border-0`, `bg-transparent`, and `p-0` remove browser chrome.
- `focus-visible` classes provide an inset focus ring using the ODS focus token.

The base classes do not define the pointer cursor or host-specific stacking. The component deliberately leaves those decisions to shared ODS styles and the consuming card. The host can add classes such as a higher stacking level or touch-specific pointer-event gating through `className`.

```mermaid
flowchart TD
    Parent["Positioned Card Parent"] --> Layer["Absolute Full-Bleed Hit Layer"]
    Layer --> BaseGeometry["Inset Zero, Full Width, Full Height"]
    Layer --> TransparentSurface["Transparent Surface Without Browser Chrome"]
    Layer --> FocusRing["Visible Focus Ring On Keyboard Focus"]
    Overlay["Labels And Media Controls"] --> Above["Host Places Overlays Above Layer"]
    Parent --> Overlay
```

## Accessibility Behavior

A normal hit layer receives `aria-label={label}`. Since the interactive element has no visible text content, `label` is the source of its accessible name and should describe the action or destination represented by the card.

A decorative layer is intended for a duplicate card rendered by a marquee loop. In that mode, the component applies `aria-hidden` and `tabIndex={-1}`. The duplicate remains available for pointer interaction and retains the pointer affordance supplied by the host styling, but it does not create a second announcement or keyboard stop for the same visible content.

The focus ring is retained for normal layers. It is inset so that focus remains visible within the card boundary without requiring visible button or link content.

## Event Handling And Media Coordination

The component forwards two event hooks:

- `onPointerDown` runs before the click and is suitable for stopping media synchronously. This supports guards against a short audio or playback blip when a user activates a card.
- `onClick` performs the host's activation behavior or participates in link navigation.

The component does not start or stop media itself. It only preserves the event ordering and gives the host a stable full-card target on which to implement that behavior.

```mermaid
sequenceDiagram
    participant User
    participant Layer as CardHitLayer
    participant Host as Host Card
    participant Media as Media Controller
    User->>Layer: Presses or clicks card
    Layer->>Host: Calls onPointerDown
    Host->>Media: Stops active media synchronously
    Layer->>Host: Calls onClick
    Host->>Media: Performs card action when needed
    Layer-->>User: Navigates or activates card
```

## Marquee Clone Handling

Cards displayed in a marquee can have a loop clone so the strip appears continuous. Without a hit layer on the clone, the visible duplicate would not provide the same pointer cursor or click behavior as the original. With `decorative=true`, the clone receives the same interaction surface while remaining outside the accessibility tree and tab order.

This gives the host two independent guarantees:

- Pointer interaction stays consistent across the original and cloned visual copies.
- Assistive technology does not encounter duplicate links or actions for the same content.

The component does not decide whether a card is a clone. The marquee or card host must set `decorative` explicitly.

## Dependency Relationships

The implementation has a narrow dependency surface:

| Dependency | Role |
| --- | --- |
| Shared embed link shim | Supplies the link primitive used for destinations while allowing the host application to control navigation integration. |
| Shared `cn` utility | Merges the fixed base class set with host-provided classes. |
| Shared `Button` primitive | Supplies button semantics and the card button variant for action-only cards. |
| ODS interaction styles | Supplies the pointer cursor convention referenced by the component and the focus token used by the focus ring. |

The module is part of the `@flamingo-stack/openframe-frontend-core` package, which this repository consumes from the OpenFrame OSS Library. It has no API, GraphQL, NATS, storage, or server-side data dependencies.

```mermaid
flowchart LR
    CorePackage["OpenFrame Frontend Core Package"] --> HitLayer["Features Card Hit Layer"]
    HitLayer --> LinkShim["Embed Link Shim"]
    HitLayer --> ClassMerge["Class Merge Utility"]
    HitLayer --> Button["Shared Button Primitive"]
    HitLayer -.-> OdsStyles["ODS Interaction Styles"]
    HitLayer --> WebApp["Web Application Card Hosts"]
```

## Typical Host Integration

A host should render the component inside a positioned card and keep visible controls in a higher layer. The exact stacking and pointer gating rules are host-specific, so they should be supplied through `className` rather than encoded in this shared component.

```tsx
<CardHitLayer
  label="Open the walkthrough"
  href="/walkthrough"
  className="z-20"
  onPointerDown={stopMedia}
/>
```

For an action-only card, omit `href` and provide an activation handler:

```tsx
<CardHitLayer
  label="Play the video"
  onPointerDown={stopMedia}
  onClick={openPlayer}
  className="z-20"
/>
```

For a marquee clone, retain the hit surface without adding a second accessible control:

```tsx
<CardHitLayer
  label="Open the featured video"
  href="/videos/featured"
  decorative
  className="z-20"
/>
```

These examples show the component contract; the surrounding card must provide the positioned parent and must ensure that visible controls are layered above the hit target when they need independent interaction.

## Lifecycle And State Boundaries

`CardHitLayer` is stateless. It does not maintain navigation state, playback state, clone state, focus state, or loading state. React re-renders it when its props change, and the host owns all stateful behavior.

The boundary can be summarized as follows:

| Concern | Owner |
| --- | --- |
| Destination selection | `CardHitLayer` based on `href` presence |
| Card geometry | `CardHitLayer` base classes |
| Stacking order | Host through `className` |
| Touch or hover gating | Host through `className` and event behavior |
| Media lifecycle | Host callbacks and media components |
| Accessible naming | Host through `label` |
| Duplicate suppression | Host through `decorative` |
| Navigation implementation | Shared link shim and host application |

## Testing And Maintenance Considerations

When changing this module, verify both rendering branches and the host integration contract:

1. A truthy `href` renders a link-like element with the destination and forwarded events.
2. A missing or null `href` renders a button-like element with `type="button"`.
3. Both branches cover the full positioned parent.
4. Normal layers expose the supplied accessible label.
5. Decorative layers are excluded from the accessibility tree and tab order.
6. `onPointerDown` runs independently of `onClick` so media can be stopped before activation.
7. Host classes remain effective for stacking and touch or hover gating.
8. Keyboard focus remains visible on normal interactive layers.
9. Marquee clones retain pointer interaction without duplicating keyboard navigation.

The most important maintenance rule is to keep the hit surface contentless. Adding visible labels or controls as children would make the element content-sized and would reintroduce the layout and click-coverage problems this module centralizes.

## Summary

Features Card Hit Layer standardizes full-card interaction for media and feature cards. It provides one predictable surface for navigation or actions, preserves accessible naming and keyboard focus, forwards early media-stop events, and supports interactive marquee clones without duplicate accessibility announcements. Card hosts remain responsible for visible content, stacking, pointer gating, and media behavior, keeping this shared primitive small and consistent across the application.
