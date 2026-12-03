# Chat Openframe Drop Overlay

The Chat Openframe Drop Overlay module provides a small, reusable visual layer for file drag-and-drop interactions in OpenFrame chat surfaces. It renders only while a drag target is active, covering its containing zone with a dashed accent border and the default message “Drop files here.”

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications such as `apps/web`. Its implementation is intentionally presentation-focused: the component does not inspect files, manage drag events, validate attachments, or perform uploads. The host chat surface owns that behavior and controls the overlay through the `visible` prop.

## Module Scope

The module contains two public TypeScript symbols:

| Symbol | Kind | Responsibility |
|---|---|---|
| `OpenFrameDropOverlay` | React component | Conditionally renders the drag-and-drop visual overlay. |
| `OpenFrameDropOverlayProps` | TypeScript interface | Defines visibility and optional content customization. |

The implementation is a client component and returns no DOM when the overlay is not visible.

## Architecture Overview

The component sits at the presentation edge of a chat attachment flow. A parent composer or thread detects drag state and passes that state into the overlay. The overlay then renders inside the parent’s positioned zone; attachment intake and upload work remain outside this module.

```mermaid
flowchart LR
    Host["Chat composer or thread"] -->|"visible state"| Overlay["OpenFrameDropOverlay"]
    Host -->|"drag and drop handling"| Intake["Attachment intake and upload"]
    Overlay -->|"conditional visual layer"| Zone["Relative drop zone"]
    Intake -->|"accepted files"| Chat["Chat attachment workflow"]
```

### Dependency Boundaries

The component has a deliberately small dependency surface:

- React’s `ReactNode` type is used for the optional `children` prop.
- React rendering is used to return either `null` or one overlay element.
- OpenFrame design-system utility classes provide positioning, spacing, typography, color, border, and surface styling.
- No network client, attachment store, upload hook, drag event handler, or validation service is imported by the component.

```mermaid
flowchart TD
    React["React runtime"] --> Overlay["OpenFrameDropOverlay"]
    Types["OpenFrameDropOverlayProps"] --> Overlay
    Tokens["OpenFrame design-system classes"] --> Overlay
    Overlay --> Surface["Rendered overlay surface"]
    Events["Host drag state"] --> Parent["Parent chat surface"]
    Parent --> Overlay
```

## Component API

### OpenFrameDropOverlayProps

`OpenFrameDropOverlayProps` defines the complete public input contract.

| Property | Type | Required | Description |
|---|---|---:|---|
| `visible` | `boolean` | Yes | Determines whether the overlay is rendered. |
| `children` | `ReactNode` | No | Replaces the default “Drop files here” content when supplied. |

The `children` property is rendered as-is. This allows a host surface to provide localized text, richer guidance, or another React node without changing the overlay’s frame and placement behavior.

### OpenFrameDropOverlay

`OpenFrameDropOverlay` applies the following behavior:

1. If `visible` is `false`, it returns `null` and produces no overlay element.
2. If `visible` is `true`, it renders a single absolutely positioned container.
3. The container covers the entire containing block with `absolute inset-0`.
4. The container is placed above the underlying content with `z-10`.
5. The container ignores pointer input through `pointer-events-none`, allowing the host drop zone to continue receiving interaction.
6. The component uses the supplied `children`, or a styled default message when no children are supplied.

## Rendering Structure

When visible, the rendered structure is conceptually:

```text
Overlay container
├── aria-hidden
├── data-testid="openframe-drop-overlay"
├── absolute inset-0
├── z-10
├── dashed accent border
├── accent background surface
└── custom content or “Drop files here”
```

The implementation uses `aria-hidden` because the overlay is a transient visual treatment rather than an independent interactive control. The drag-and-drop zone and its accessible instructions remain responsibilities of the host surface.

## Styling And Layout

The overlay’s class list establishes the visual and spatial contract:

| Class or utility | Effect |
|---|---|
| `pointer-events-none` | Keeps the overlay from intercepting pointer events. |
| `absolute inset-0` | Fills the entire containing block. |
| `z-10` | Places the overlay above the covered content. |
| `flex flex-col items-center justify-center` | Centers content horizontally and vertically. |
| `gap-[var(--spacing-system-xxs)]` | Uses the system extra-extra-small spacing token between children. |
| `rounded-md` | Applies the standard medium corner radius. |
| `border border-dashed border-ods-accent` | Displays a one-pixel dashed accent-colored frame. |
| `bg-ods-bg` | Uses the OpenFrame design-system background surface. |
| `p-[var(--spacing-system-sf)]` | Applies the system spacing token for internal padding. |
| `text-center` | Centers text within the overlay. |
| `text-ods-text-primary text-h4` | Styles the default message with primary text color and heading level-four typography. |

Because the overlay is absolutely positioned, the host should place it inside the drop zone it is intended to cover and establish the appropriate containing block, normally with a relative positioning context. The component does not create or manage that parent context itself.

## Interaction And Data Flow

The host surface owns the drag lifecycle. The overlay is a pure projection of that lifecycle:

```mermaid
sequenceDiagram
    participant User as "User"
    participant Host as "Chat drop zone"
    participant Overlay as "OpenFrameDropOverlay"
    participant Intake as "Attachment handling"
    User->>Host: "Drags files over the chat zone"
    Host->>Overlay: "Passes visible=true"
    Overlay-->>User: "Shows the drop frame and guidance"
    User->>Host: "Drops files or leaves the zone"
    Host->>Overlay: "Passes visible=false"
    Overlay-->>Host: "Returns null"
    Host->>Intake: "Processes the drop independently"
```

The overlay does not receive a drop callback and does not receive a file list. Consequently, rendering it does not imply that a file was accepted, rejected, uploaded, or attached. Those states must be represented by the surrounding chat attachment workflow.

## Custom Content

The default content is suitable for a basic drop affordance. A caller can provide custom content through `children` when the surface needs different copy or additional visual guidance.

```tsx
<OpenFrameDropOverlay visible={isDragging}>
  <span className="text-ods-text-primary text-h4">Release to attach files</span>
</OpenFrameDropOverlay>
```

The custom content changes only the content inside the overlay. Visibility, full-zone coverage, stacking, pointer behavior, border, background, and alignment remain controlled by the component.

## Typical Composition

A chat composer or thread can compose the overlay with its own drag-state and attachment logic:

```tsx
<div className="relative">
  <ChatComposer />
  <OpenFrameDropOverlay visible={isDraggingFiles} />
</div>
```

This example illustrates the layout relationship rather than prescribing a specific chat implementation. The parent supplies the drag state, and the overlay covers the parent’s positioned area while remaining transparent to pointer events.

```mermaid
flowchart TD
    Drag["Host detects file drag"] --> State["Host derives isDraggingFiles"]
    State --> Visible["visible=true"]
    Visible --> Render["Overlay covers positioned zone"]
    DragEnd["Drag ends or leaves zone"] --> Hidden["visible=false"]
    Hidden --> Null["Overlay returns null"]
    Drop["Drop event"] --> Upload["Host attachment workflow"]
    Render -.-> Drop
```

## Accessibility Considerations

The overlay is marked `aria-hidden`, so assistive technologies should not treat its transient text as a separate accessible announcement. This is appropriate when the host drop zone already owns the accessible name, instructions, and file input semantics.

When integrating the component, the host should provide accessible interaction independently, including:

- A meaningful accessible name for the attachment or drop zone.
- Keyboard access to file selection where applicable.
- An accessible indication of whether file dragging is currently supported or active.
- Error and success feedback for validation and upload outcomes.

The overlay itself is not a replacement for those semantics because it has no event handlers, focus behavior, or upload state.

## Testing Surface

The visible overlay has the stable test identifier `openframe-drop-overlay` through `data-testid`. Tests can use it to verify the host’s drag-state integration without relying on styling details.

Recommended behavioral checks are:

| Scenario | Expected result |
|---|---|
| `visible={false}` | No element with `data-testid="openframe-drop-overlay"` is rendered. |
| `visible={true}` without children | The overlay renders the default “Drop files here” message. |
| `visible={true}` with children | The supplied content appears instead of the default message. |
| Overlay is visible over a drop zone | The overlay covers the zone and does not intercept pointer events. |

These checks validate the component contract. File acceptance, upload progress, and attachment persistence should be tested in the owning chat or attachment modules.

## Operational Characteristics

- **Rendering:** Synchronous and conditional; no asynchronous work is performed.
- **State ownership:** External. The parent controls `visible`.
- **Side effects:** None.
- **Network behavior:** None.
- **File behavior:** None. Files are neither read nor transformed.
- **Unmount behavior:** The element is removed immediately when `visible` becomes `false`.
- **Customization:** Content can be replaced through `children`; the frame and layout remain fixed by the component implementation.

## Source And Artifact

The implementation is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source file is maintained in the OpenFrame OSS Library repository:

[OpenFrame Drop Overlay source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-drop-overlay.tsx)

The frontend consumes the package through the pinned preview artifact recorded for this repository: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Design Summary

Chat Openframe Drop Overlay is intentionally a thin visual boundary around an existing drag-and-drop target. Its key design decisions are:

- Externalize drag state so the component can be used by composers and threads.
- Render nothing when inactive to avoid an unnecessary overlay in the normal chat layout.
- Make the overlay pointer-transparent so it does not disrupt host event handling.
- Cover only the parent’s positioned zone rather than the entire page.
- Keep default copy simple while allowing replacement content.
- Keep attachment processing outside the component so validation, upload, and error handling remain in the appropriate feature layer.
