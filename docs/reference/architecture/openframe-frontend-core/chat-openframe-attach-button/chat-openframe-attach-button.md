# Chat Openframe Attach Button

The Chat Openframe Attach Button is a small, reusable client-side control for the Fae composer in OpenFrame. It presents a single accent-styled plus button that invokes a caller-provided file-picker action. The component deliberately contains no file-selection, upload, validation, or attachment-state logic; those responsibilities remain with the surrounding composer and attachment hooks.

The component is published by the OpenFrame OSS Library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose and Scope

The Chat Openframe Attach Button provides the user-facing trigger for attaching a file to a chat message. Its responsibilities are limited to:

- Rendering a compact, icon-only button.
- Exposing an accessible name and tooltip through `aria-label` and `title`.
- Calling `onClick` when the user activates the control.
- Preventing activation when `disabled` is true.
- Preserving its compact layout with a non-shrinking class.

The component does not:

- Open a file picker directly.
- Create or inspect a `File` object.
- Apply accepted-file or size constraints.
- Upload files or poll upload status.
- Render attachment previews or chips.
- Manage composer text or message submission.

## Source and Ownership

The implementation is defined in the OpenFrame OSS Library source file [`openframe-attach-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-attach-button.tsx). The source file identifies the control as a client component and describes it as Fae's one-click attach button in the OpenFrame composer's input.

This frontend consumes the library artifact at the pinned package reference recorded for the repository:

```text
@flamingo-stack/openframe-frontend-core@https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977
```

## Architecture Overview

The Chat Openframe Attach Button is a presentation boundary between the chat composer and the attachment workflow. The composer owns the action supplied through `onClick`; the button only renders that action as an accessible UI control.

```mermaid
flowchart LR
    Composer["Chat Composer"] -->|"onClick callback"| AttachButton["Chat Openframe Attach Button"]
    AttachButton -->|"click event"| FilePicker["File Picker Workflow"]
    FilePicker --> AttachmentState["Attachment State and Upload Handling"]
    AttachmentState --> PreviewSurface["Attachment Preview Surface"]
    AttachButton --> ButtonPrimitive["Button Primitive"]
    AttachButton --> PlusIcon["Plus Icon"]
```

The component is assembled from two library-level visual dependencies:

- **Button Primitive**: supplies the underlying button behavior and styling contract.
- **Plus Icon**: supplies the visual plus glyph.

The button does not call the file picker itself. Instead, the consuming composer decides what the callback does. In a typical integration, that callback is connected to a hidden file input or an attachment workflow managed by the surrounding chat system.

## Component API

### `OpenFrameAttachButtonProps`

`OpenFrameAttachButtonProps` defines the public input contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `onClick` | `() => void` | Required | Callback invoked when the button is activated. |
| `disabled` | `boolean` | `false` | Disables the button and prevents user activation when true. |

The callback has no event parameter. This keeps the button independent of the DOM event shape and lets the parent decide whether activation should open a picker, focus an input, or perform another attachment-related action.

### `OpenFrameAttachButton`

`OpenFrameAttachButton` accepts `OpenFrameAttachButtonProps` and renders a `Button` with the following fixed configuration:

| Configuration | Value | Purpose |
| --- | --- | --- |
| Variant | `bare` | Presents the control without a standard filled button surface. |
| Tone | `accent` | Applies the accent visual treatment. |
| Size | `icon-sm` | Uses the compact icon-button size. |
| Type | `button` | Prevents accidental form submission when rendered inside a form. |
| Accessible label | `Attach a file` | Announces the action to assistive technology. |
| Title | `Attach a file` | Provides a native hover label. |
| Disabled state | `disabled` prop | Mirrors the caller's availability state. |
| Click handler | `onClick` prop | Delegates activation to the caller. |
| Layout class | `shrink-0` | Keeps the control from collapsing in a constrained composer row. |

## Interaction and Data Flow

The control has no internal state. Every interaction flows outward to the parent callback.

```mermaid
sequenceDiagram
    participant User
    participant Button as Chat Openframe Attach Button
    participant Composer
    participant Picker as File Picker Workflow
    participant Uploads as Attachment State and Upload Handling

    User->>Button: Activates attach control
    Button->>Composer: Calls onClick()
    Composer->>Picker: Opens or focuses file-selection workflow
    Picker-->>Composer: Returns selected file intent
    Composer->>Uploads: Passes selected files to attachment handling
    Uploads-->>Composer: Updates attachment state
    Composer-->>User: Renders updated composer state
```

The button itself ends its work after calling `onClick`. Any subsequent behavior, including selecting multiple files, rejecting invalid files, uploading content, retrying failures, or displaying previews, belongs to the consumer and its attachment subsystem.

## Rendering Contract

The implementation renders one `Button` element containing one `PlusIcon`. The resulting control is:

- **Icon-only**: the visible affordance is the plus glyph.
- **Explicitly actionable**: `type="button"` makes the control safe inside forms.
- **Accessible**: the action is named as “Attach a file” rather than relying on the icon alone.
- **Conditionally unavailable**: the `disabled` prop is passed through to the button primitive.
- **Composer-friendly**: `size="icon-sm"` and `shrink-0` support a compact, stable input toolbar.

The source does not define custom loading, error, focus, or hover state. Those states are therefore governed by the shared `Button` primitive and the browser's native disabled behavior.

## Process Flows

### Enabled Activation

```mermaid
flowchart TD
    Start["User sees enabled attach button"] --> Activate["User activates button"]
    Activate --> Callback["Invoke onClick callback"]
    Callback --> Open["Parent opens file picker workflow"]
    Open --> Select["User selects file or files"]
    Select --> Handle["Parent handles attachment state"]
    Handle --> Render["Composer renders attachment feedback"]
```

### Disabled State

```mermaid
flowchart TD
    Disabled["Parent sets disabled to true"] --> RenderDisabled["Button renders disabled"]
    RenderDisabled --> NoActivation["User activation does not invoke attachment callback"]
    NoActivation --> ParentControl["Parent controls when the button becomes available"]
```

## Integration Example

The parent should provide the attachment workflow and pass a stable callback to the component. The example below shows the boundary without assuming a particular file-input implementation.

```tsx
import { OpenFrameAttachButton } from '@flamingo-stack/openframe-frontend-core';

export function ChatComposerAttachControl() {
  const openFilePicker = () => {
    // The surrounding composer owns the file-picker and upload workflow.
  };

  return (
    <OpenFrameAttachButton
      onClick={openFilePicker}
      disabled={false}
    />
  );
}
```

The parent should set `disabled` whenever attachment activation is unavailable, such as while the composer is locked or while an application-specific attachment policy prevents new selections. The component does not infer those conditions.

## Relationship to the Chat Attachment System

The Chat Openframe Attach Button is the entry point, not the attachment system itself. The module tree identifies neighboring library capabilities for attachment bars, attachment hooks, attachment profiles, previews, uploads, trays, and drop overlays. Those capabilities can be composed around this button by the consuming chat surface, but they are not implemented by this component.

A conceptual separation of responsibilities is:

```mermaid
flowchart TD
    Trigger["Chat Openframe Attach Button"] --> Intake["Attachment Intake"]
    Intake --> Validation["Attachment Validation"]
    Validation --> Upload["Attachment Upload"]
    Upload --> Status["Attachment Status"]
    Status --> Preview["Attachment Preview"]
    Preview --> Message["Message Composer and Submission"]
```

This separation keeps the button easy to reuse and prevents UI-trigger concerns from becoming coupled to transport or attachment policy details.

## Accessibility and Form Behavior

The component includes several deliberate accessibility and interaction choices:

- `aria-label="Attach a file"` gives the icon-only control a meaningful accessible name.
- `title="Attach a file"` provides a browser tooltip for pointer users.
- `type="button"` prevents activation from submitting a surrounding form.
- The `disabled` property communicates unavailable state through the button primitive.
- The visual plus icon is supplemental; the accessible name carries the action meaning.

Consumers should preserve these semantics when wrapping or replacing the component. If the surrounding workflow has additional constraints, those constraints should be reflected through `disabled` and, where necessary, adjacent explanatory UI rather than by removing the accessible name.

## State and Error Boundaries

The component has no internal state machine and does not expose an error callback. Its state boundary is intentionally small:

| Concern | Owner |
| --- | --- |
| Whether the control is enabled | Parent via `disabled` |
| What activation means | Parent via `onClick` |
| File selection | Parent attachment workflow |
| File validation | Attachment workflow |
| Upload progress and retry | Attachment workflow |
| Preview and removal | Composer or attachment presentation components |
| Button visual states | Shared `Button` primitive |

If a file picker or upload operation fails, the parent must surface that failure. No error is swallowed or transformed by `OpenFrameAttachButton` because the component only invokes the callback and renders the control.

## Testing Considerations

Tests for consumers of the Chat Openframe Attach Button should verify the public contract rather than implementation details:

1. The control is discoverable by the accessible name “Attach a file”.
2. Activating the enabled control invokes the supplied callback once.
3. A disabled control does not invoke the callback through normal user interaction.
4. Rendering inside a form does not submit the form when the control is activated.
5. The parent correctly connects the callback to its file-picker or attachment workflow.
6. Parent-controlled unavailable states are reflected through the `disabled` prop.

The component itself should remain a thin rendering unit. Tests should not assume that it creates a file input, performs uploads, or owns attachment data because none of those behaviors are part of its implementation contract.

## Dependency Summary

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["OpenFrame Frontend Core Package"]
    Package --> Component["OpenFrame Attach Button"]
    Component --> Button["Shared Button Primitive"]
    Component --> Icon["Generated Plus Icon"]
    Component --> Callback["Consumer onClick Callback"]
    Callback --> Workflow["Application Attachment Workflow"]
```

The repository consumes the component from the OpenFrame OSS Library artifact rather than defining a local copy. Changes to the component's API or behavior should therefore be coordinated with the library package version used by the application.

## Maintenance Guidance

When changing the Chat Openframe Attach Button:

- Keep the display name and accessible action aligned with the actual behavior.
- Preserve `type="button"` unless form submission is explicitly intended.
- Keep file handling outside the component unless the component's public contract is intentionally expanded.
- Preserve the `disabled` pass-through so parents retain control over availability.
- Update consuming composer tests when changing the callback or disabled-state contract.
- Treat the OpenFrame OSS Library source as the implementation authority for this module.
