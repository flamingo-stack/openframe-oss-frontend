# Chat Openframe Attach Button

The Chat Openframe Attach Button is a small, reusable control for the OpenFrame chat composer. It presents a single accent-colored plus button that lets the host composer start its file-attachment flow. The component intentionally does not open a picker, manage selected files, upload data, or construct chat messages itself. Instead, it invokes a required callback supplied by the parent.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application.

## Purpose and Scope

The Chat Openframe Attach Button provides a consistent entry point for attaching a file from the chat input area.

Its responsibilities are limited to:

- Rendering a compact, icon-sized button.
- Showing a plus icon as the attachment affordance.
- Exposing accessible text through an ARIA label and a browser tooltip.
- Forwarding the user's click to the parent through `onClick`.
- Preventing interaction when `disabled` is true.
- Preserving its position in a compact control row with the `shrink-0` class.

The component does not define the attachment lifecycle. File selection, validation, previews, upload status, limits, and message serialization belong to the surrounding chat attachment and composer layers.

## Source and Ownership

- **Source artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`openframe-attach-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attach-button.tsx)
- **Runtime consumer:** This repository's `apps/web` application
- **Client boundary:** The source file begins with `'use client'`, so the control is intended for a client-rendered React tree where event handlers can execute.

## Architecture Overview

The Chat Openframe Attach Button is a presentational boundary between the chat composer and the attachment workflow. The composer owns the workflow and passes a command-like callback into the button. The button owns only the visual and interaction details of that command.

```mermaid
flowchart LR
    Composer["OpenFrame Chat Composer"] -->|"onClick callback"| AttachButton["Chat Openframe Attach Button"]
    AttachButton -->|"renders"| ButtonPrimitive["Shared Button Primitive"]
    AttachButton -->|"renders"| PlusIcon["Plus Icon"]
    AttachButton -->|"invokes"| Composer
    Composer -->|"starts"| AttachmentFlow["File Attachment Flow"]
```

This arrangement keeps the button independent from the transport and storage mechanisms used by the rest of the chat system. A parent can connect the callback to a native file input, an attachment picker hook, or another established composer action without changing the button component.

## Component API

### OpenFrameAttachButtonProps

`OpenFrameAttachButtonProps` defines the complete public API:

| Property | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `onClick` | `() => void` | Yes | None | Callback invoked when the enabled button is clicked. |
| `disabled` | `boolean` | No | `false` | Disables the button and prevents the user from starting the attachment action. |

The callback has no arguments and returns no value. The component does not inspect or transform a result from the callback.

### OpenFrameAttachButton

`OpenFrameAttachButton` accepts the properties above and renders the shared `Button` with the following configuration:

| Configuration | Value | Intent |
| --- | --- | --- |
| `variant` | `bare` | Keeps the control visually lightweight within the composer. |
| `data-tone` | `accent` | Applies the accent tone used by the shared design system. |
| `size` | `icon-sm` | Produces a compact icon control. |
| `type` | `button` | Prevents accidental form submission when rendered inside a form. |
| `aria-label` | `Attach a file` | Provides an accessible name for assistive technology. |
| `title` | `Attach a file` | Provides a native hover tooltip. |
| `disabled` | `disabled` prop | Mirrors the caller's interaction state. |
| `className` | `shrink-0` | Prevents the button from collapsing in a flex layout. |
| Child | `PlusIcon` | Communicates the add or attach action visually. |

## Interaction Flow

The component's interaction is intentionally synchronous and one-way: a user click becomes a callback invocation. Any asynchronous work begins outside this component.

```mermaid
sequenceDiagram
    participant User as User
    participant Button as Chat Openframe Attach Button
    participant Composer as Chat Composer
    participant Flow as Attachment Flow

    User->>Button: Click plus button
    Button->>Composer: Invoke onClick()
    Composer->>Flow: Start file selection or attachment action
    Flow-->>Composer: Resolve selection and attachment state
    Composer-->>Button: Re-render with current disabled state
```

When `disabled` is true, the shared button receives the disabled attribute. The browser and the button primitive suppress the normal click interaction, so the attachment callback is not expected to run.

## Rendering and Layout

The rendered control has three layers:

1. **Chat Openframe Attach Button:** Defines the attachment-specific API and accessible copy.
2. **Shared Button primitive:** Applies the `bare`, `accent`, and `icon-sm` presentation and native button behavior.
3. **Plus Icon:** Supplies the visual glyph inside the button.

The `type="button"` setting is important when the control is placed in a composer that uses a form element. It makes the attachment action independent from message submission. The `shrink-0` class makes the button retain its intended width when neighboring composer content grows or wraps.

## State Model

The component has one local presentation state supplied by its caller: whether it is disabled.

```mermaid
stateDiagram-v2
    [*] --> Enabled
    Enabled --> Enabled: "Render and accept click"
    Enabled --> Disabled: "disabled becomes true"
    Disabled --> Disabled: "Render without interaction"
    Disabled --> Enabled: "disabled becomes false"
    Enabled --> [*]
    Disabled --> [*]
```

There is no internal loading state, selected-file state, upload state, error state, or focus state in the component implementation. Those states may still exist in the parent attachment workflow and can be reflected by changing `disabled` or by surrounding UI.

## Data and Control Flow Boundaries

The control carries no file data. Its only data boundary is the boolean `disabled` property, and its only control boundary is the zero-argument `onClick` callback.

```mermaid
flowchart TD
    ParentState["Composer Attachment State"] -->|"derives disabled"| AttachButton["Chat Openframe Attach Button"]
    UserAction["User Click"] --> AttachButton
    AttachButton -->|"calls onClick()"| ParentCommand["Parent Attachment Command"]
    ParentCommand --> Picker["Picker or Intake Layer"]
    Picker --> Validation["Validation and Upload Layers"]
    Validation --> ComposerState["Updated Composer State"]
    ComposerState --> ParentState
```

The picker, validation, upload, preview, and message layers are shown as external boundaries rather than implementation details of this module. The button is deliberately unaware of their concrete APIs.

## Integration Guidance

A parent integration should provide a stable callback that starts the existing attachment workflow and should derive `disabled` from the workflow's current ability to accept a new file.

```tsx
<OpenFrameAttachButton
  onClick={openFilePicker}
  disabled={isUploading || isAttachmentLimitReached}
/>
```

The example illustrates the contract only: the names and state policy belong to the consuming composer. The callback should not be omitted because `onClick` is required by the public interface.

### Recommended Integration Responsibilities

The consuming composer should:

- Own the file input or picker mechanism.
- Decide whether another attachment can be accepted.
- Validate file type, size, and count according to product policy.
- Coordinate previews and upload progress.
- Report failures through the surrounding chat UI.
- Keep the callback compatible with the zero-argument `() => void` contract.

The button should remain a thin control rather than becoming a second attachment manager.

## Accessibility Behavior

The component includes two user-facing labels with the same meaning:

- `aria-label="Attach a file"` gives the icon-only button an accessible name.
- `title="Attach a file"` gives sighted mouse users a native tooltip.

Because the control uses a real button primitive and `type="button"`, keyboard activation and form behavior are delegated to the shared button implementation and browser semantics. The disabled state is also passed to that primitive instead of being simulated only with styling.

## Dependency Relationships

The module depends on two UI building blocks from the frontend core artifact:

- A shared `Button` primitive for semantics, variants, sizing, disabled behavior, and styling hooks.
- A generated `PlusIcon` for the visible add affordance.

It has no direct dependency on NATS, chat transport, attachment storage, upload services, or message schemas. Those systems may be reached by the parent callback, but they are not coupled to this component's API.

```mermaid
flowchart TD
    AttachButton["Chat Openframe Attach Button"] --> Button["Shared Button Primitive"]
    AttachButton --> Icon["Generated Plus Icon"]
    Parent["Chat Composer"] --> AttachButton
    Parent --> AttachmentSubsystem["Attachment Subsystem"]
    AttachmentSubsystem --> ChatState["Composer and Message State"]
```

## Failure and Edge-Case Considerations

- **Missing callback:** TypeScript callers are required to provide `onClick`; omitting it is an integration error.
- **Disabled interaction:** The component passes `disabled` directly to the button primitive. The parent should use this state whenever starting a new attachment is not allowed.
- **Form placement:** `type="button"` prevents the control from submitting the composer form.
- **Rapid clicks:** The button itself does not debounce or serialize callback invocations. If the workflow must reject repeated starts, the parent should disable the control or guard the callback.
- **Upload failures:** No upload or error handling occurs here. The attachment subsystem owns recovery and user feedback.
- **Unsupported files:** File validation is outside this component and should happen in the picker or intake layer.

## Testing Considerations

Tests for the Chat Openframe Attach Button should verify the observable contract rather than implementation details:

1. The button renders with the accessible name `Attach a file`.
2. The plus icon is rendered inside the control.
3. Clicking an enabled button invokes `onClick` exactly once for the interaction.
4. A disabled button does not invoke `onClick` through normal user interaction.
5. The rendered button has `type="button"` so it does not submit a containing form.
6. The component passes the expected compact, bare, accent presentation to the shared button primitive.
7. The button remains non-shrinking when placed in a flex-based composer row.

The attachment picker, upload pipeline, and message serialization should be tested separately at their owning boundaries. This separation keeps button tests small and avoids coupling them to transport or file-system behavior.

## Operational Summary

The Chat Openframe Attach Button is a deliberately narrow UI adapter:

- The parent owns attachment behavior.
- The button owns presentation and click forwarding.
- `onClick` is the command boundary.
- `disabled` is the availability boundary.
- The shared button primitive owns common button semantics and visual variants.
- The plus icon communicates the action without embedding workflow logic.

This design allows the same control to be placed in different OpenFrame composer contexts while keeping file intake and chat state management in the appropriate surrounding modules.
