# Toaster Ui

The Toaster Ui module provides the application’s transient notification surface. It builds on the Sonner toast engine and supplies OpenFrame-styled toast cards for ordinary status messages and command-approval requests. The module owns presentation, lifecycle behavior, variant colors, dismissal, progress indication, command expansion, and approval callbacks while leaving toast placement and queue management to Sonner.

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository at version `0.0.1124` from the package preview registry. The source implementation is available in [`toaster.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/toaster.tsx).

## Purpose and Scope

Toaster Ui has two complementary responsibilities:

- Render an application-level `Toaster` host backed by Sonner.
- Expose imperative helpers and reusable cards for standard notifications and human approval prompts.

It is a client-side React module. Callers submit notification content and callbacks, while the module creates custom Sonner toasts and dismisses them when the user closes a toast or completes an approval decision.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Application Caller"] -->|"showToast or showCommandApprovalToast"| Helpers["Toast Helpers"]
    Helpers -->|"sonnerToast.custom"| Sonner["Sonner Toast Engine"]
    Sonner --> Host["Toaster Host"]
    Host --> Card["ToastCard"]
    Host --> Approval["CommandApprovalToast"]
    Card --> Header["ToastHeader"]
    Approval --> Header
    Approval --> Button["Button Controls"]
    Approval --> ToolIcon["ToolIcon"]
    Header --> Icons["Close and Chevron Icons"]
```

### Module Boundaries

| Boundary | Responsibility |
| --- | --- |
| Toaster Ui | Defines OpenFrame toast cards, variants, progress animation, approval behavior, and helper APIs. |
| Sonner | Owns toast registration, positioning, stacking, duration handling, and dismissal primitives. |
| OpenFrame UI dependencies | Supply buttons, tool icons, generated icons, class-name composition, and design-token classes. |
| Application caller | Chooses content, variant, duration, and approval callbacks. |

The module does not persist notifications, perform command execution, or decide whether a command is safe. For approval toasts, it only presents the request and invokes the callbacks supplied by the caller.

## Core Components and Exports

### `Toaster`

`Toaster` is the host component that must be rendered wherever the application wants Sonner notifications to appear. Its props are inherited from `ComponentProps<typeof SonnerToaster>`, so Sonner configuration remains available to callers.

Default host settings are:

- `position`: `bottom-right`
- `offset`: `24`
- `gap`: `8`
- `toastOptions.unstyled`: `true`
- `toastOptions.classNames.toast`: `w-full`

The component preserves caller-provided toast options and class names. It also injects the `toast-progress` keyframe animation used by `ToastHeader`.

### `ToastCard`

`ToastCard` is the standard notification presentation. It renders a status-region card with:

- A variant-colored status dot.
- An optional title.
- An optional description limited to three lines visually.
- An optional close button.
- A bottom progress bar when the toast has a finite positive duration.

The card is constrained to `368px` wide and falls back to the viewport width minus `32px` on smaller screens. Its default variant is `default`, its default duration is `4000` milliseconds, and it is dismissible by default.

### `CommandApprovalToast`

`CommandApprovalToast` is a persistent approval prompt for a command that requires a human decision. It extends the standard header with a collapsed command row and an expandable approval panel.

Its default behavior is intentionally different from `ToastCard`:

- Variant: `warning`
- Title: `Tech Required`
- Description: `Approval is required to execute the command.`
- Duration: `Infinity`
- Expanded state: collapsed unless `defaultExpanded` is true

The expanded panel can display the command, an optional tool icon, an optional approval description, and approve and reject controls. Both decision handlers dismiss the toast after invoking the corresponding optional callback.

### `ToastHeader`

`ToastHeader` is an internal shared renderer used by both card types. It centralizes title and description layout, variant coloring, close behavior, and duration progress. It is not exported as a public module API.

### `showToast`

`showToast` creates a custom Sonner toast containing `ToastCard`. It accepts either a string or `ShowToastOptions`:

- A string becomes the toast title.
- `variant` defaults to `default`.
- `duration` defaults to `4000` milliseconds.
- `dismissible` defaults to `true`.
- Remaining supported external toast options are forwarded to Sonner.

The helper returns the identifier returned by Sonner, allowing callers to coordinate with Sonner’s dismissal APIs when needed.

### `showCommandApprovalToast`

`showCommandApprovalToast` creates a custom Sonner toast containing `CommandApprovalToast`. It requires a `command` and accepts the approval presentation and callback options described below. Its default duration is `Infinity`, so the request remains visible until the user dismisses it or chooses approve or reject.

## Public Type Contracts

### Toast Variants

The supported `ToastVariant` values are:

| Variant | Intended meaning | Design-token color |
| --- | --- | --- |
| `default` | Neutral notification | `ods-text-secondary` |
| `success` | Completed or successful operation | `ods-success` |
| `warning` | Attention or approval required | `ods-warning` |
| `error` | Failed operation or problem | `ods-error` |
| `info` | Informational message | `ods-text-secondary` |

Both the status dot and progress bar use variant-to-class mappings. The source defines separate mappings for those two visual elements so they can evolve independently.

### `ToastCardProps`

| Property | Type | Default | Description |
| --- | --- | --- |
| `id` | `string \| number` | Required | Sonner toast identifier used for dismissal. |
| `variant` | `ToastVariant` | `default` | Visual and semantic notification variant. |
| `title` | `ReactNode` | — | Optional primary message. |
| `description` | `ReactNode` | — | Optional supporting message. |
| `duration` | `number` | `4000` | Duration used for progress display and Sonner lifecycle. |
| `dismissible` | `boolean` | `true` | Whether the close control is shown. |
| `className` | `string` | — | Additional card classes. |

### `CommandApprovalToastProps`

| Property | Type | Default | Description |
| --- | --- | --- |
| `id` | `string \| number` | Required | Sonner toast identifier. |
| `variant` | `ToastVariant` | `warning` | Header and progress variant. |
| `title` | `ReactNode` | `Tech Required` | Approval prompt title. |
| `description` | `ReactNode` | Approval message | Approval prompt description. |
| `command` | `string` | Required | Command shown in the expandable command row. |
| `toolType` | `ToolType` | — | Optional tool identity rendered with `ToolIcon`. |
| `approvalDescription` | `ReactNode` | — | Optional explanation shown in the expanded panel. |
| `approveLabel` | `string` | `Approve` | Label for the approval action. |
| `rejectLabel` | `string` | `Reject` | Label for the rejection action. |
| `onApprove` | `() => void` | — | Callback run before dismissal after approval. |
| `onReject` | `() => void` | — | Callback run before dismissal after rejection. |
| `duration` | `number` | `Infinity` | Toast lifetime. |
| `dismissible` | `boolean` | `true` | Whether the header close control is shown. |
| `defaultExpanded` | `boolean` | `false` | Initial visibility of command details and actions. |
| `className` | `string` | — | Additional card classes. |

### Helper Option Types

`ShowToastOptions` combines the module’s title, description, and variant fields with Sonner’s `ExternalToast` options, excluding Sonner’s original description type so the module can accept a `ReactNode` description.

`ShowCommandApprovalToastOptions` combines the command approval properties, excluding the generated `id`, with Sonner’s external options and the same description override. This lets callers provide Sonner metadata without constructing a card or knowing its generated identifier.

## Notification Data Flow

```mermaid
flowchart TD
    Start["Caller supplies message options"] --> Normalize["Normalize string or object options"]
    Normalize --> Select["Select standard or approval helper"]
    Select --> Register["Register custom toast with Sonner"]
    Register --> Generate["Sonner generates toast id"]
    Generate --> Render["Render card with generated id"]
    Render --> Visible["Toast is visible in Toaster host"]
    Visible --> Close["Close, timeout, approve, or reject"]
    Close --> Dismiss["Dismiss toast by id"]
    Close --> Callback{{"Approval callback?"}}
    Callback -->|"Yes"| Invoke["Invoke caller callback"]
    Callback -->|"No"| Finished["Notification lifecycle complete"]
    Invoke --> Finished
    Dismiss --> Finished
```

## Standard Toast Lifecycle

1. A caller invokes `showToast` with a string or options object.
2. The helper normalizes a string to `{ title: string }` and applies defaults.
3. The helper calls `sonnerToast.custom` with a renderer that receives the generated toast identifier.
4. The renderer creates `ToastCard`, passing the identifier into `ToastHeader`.
5. `ToastHeader` renders a progress bar only when the duration is finite and greater than zero.
6. Sonner expires the toast according to the configured duration, or the user closes it manually.

The close button calls `sonnerToast.dismiss(id)`. The card’s `role="status"` communicates that it is a status update to assistive technology without treating it as a modal interruption.

## Command Approval Flow

```mermaid
sequenceDiagram
    participant Caller as "Application Caller"
    participant Helper as "showCommandApprovalToast"
    participant Engine as "Sonner Engine"
    participant Prompt as "CommandApprovalToast"
    participant User as "Technician"

    Caller->>Helper: "Provide command and callbacks"
    Helper->>Engine: "Register custom approval toast"
    Engine-->>Prompt: "Provide generated toast id"
    Prompt-->>User: "Show collapsed command prompt"
    User->>Prompt: "Select Show Command"
    Prompt-->>User: "Reveal command and actions"
    alt "Approve"
        User->>Prompt: "Select Approve"
        Prompt->>Caller: "Invoke onApprove when provided"
        Prompt->>Engine: "Dismiss toast"
    else "Reject"
        User->>Prompt: "Select Reject"
        Prompt->>Caller: "Invoke onReject when provided"
        Prompt->>Engine: "Dismiss toast"
    else "Close"
        User->>Engine: "Dismiss toast"
    end
```

The approval flow does not execute the command itself. The callback is the integration point where the surrounding application can authorize execution, record the decision, or update another state store.

## Expansion and Accessibility Behavior

The command prompt uses a grid-row transition to animate between collapsed and expanded states. While collapsed, the details wrapper has zero available grid height and `aria-hidden` is true. The approval buttons also receive `tabIndex={-1}` in the collapsed state, preventing keyboard focus from entering hidden controls.

When the user selects `Show Command`:

- The component sets `expanded` to `true`.
- The command and optional tool icon become visible.
- The approval description and action buttons become available.
- The progress bar is hidden, preventing the approval prompt from visually counting down while its details are open.

The close button uses an explicit `aria-label` of `Close`. The expand control exposes `aria-expanded={false}` in the collapsed rendering; callers should preserve the component’s accessibility behavior when wrapping or restyling the card.

## Styling and Theming

The module uses utility classes and OpenFrame design-token classes rather than hard-coded color values. Important styling groups include:

- `bg-ods-card` and `bg-ods-bg` for card and page surfaces.
- `border-ods-border` for toast boundaries and separators.
- `text-ods-text-primary` and `text-ods-text-secondary` for typography hierarchy.
- `ods-success`, `ods-warning`, and `ods-error` for semantic states.
- `cn` for merging caller classes with the component’s defaults.

The progress bar is implemented as a bottom-aligned element with `transform-origin: left`. The injected `toast-progress` animation scales it from full width to zero over the configured duration.

## Dependency Relationships

```mermaid
flowchart TD
    ToasterUi["Toaster Ui"] --> SonnerPkg["Sonner package"]
    ToasterUi --> CnUtil["Class-name utility"]
    ToasterUi --> ButtonComp["Button component"]
    ToasterUi --> ToolIconComp["ToolIcon component"]
    ToasterUi --> IconSet["Generated icon components"]
    ToasterUi --> ToolTypes["ToolType definitions"]
    SonnerPkg --> Queue["Toast queue and lifecycle"]
    ButtonComp --> Actions["Close and approval actions"]
    ToolIconComp --> CommandContext["Command tool identity"]
    IconSet --> Controls["Close and expand affordances"]
```

The module is part of the frontend component library, while the application consumes the packaged library. The dependency is therefore a runtime and build-time boundary: applications import the component and helpers from the frontend core artifact rather than duplicating the toast implementation.

## Usage Pattern

Render the host once in the application’s client-side UI tree, then call a helper from an event handler or application workflow.

```tsx
import { Toaster, showCommandApprovalToast, showToast } from '@flamingo-stack/openframe-frontend-core'

export function NotificationHost() {
  return <Toaster />
}

export function notifySaved() {
  showToast({
    title: 'Settings saved',
    description: 'The updated settings are now active.',
    variant: 'success',
  })
}

export function requestCommandApproval(command: string) {
  showCommandApprovalToast({
    command,
    approvalDescription: 'Review the command before allowing execution.',
    onApprove: () => {
      // Delegate execution to the surrounding application workflow.
    },
    onReject: () => {
      // Record or display the rejection in the surrounding workflow.
    },
  })
}
```

The package export path in the example represents the frontend core artifact boundary. Confirm the consuming application’s configured export surface before adding a new import.

## Operational Considerations

### Duration and Persistence

Use finite durations for informational feedback and `Infinity` for decisions that require explicit human action. A non-positive duration or `Infinity` suppresses the progress bar, although Sonner still receives the duration value and controls the actual lifecycle.

### Dismissal Ordering

Approval handlers run before the toast is dismissed. If a callback throws, dismissal may not be reached because the handler calls the callback before `sonnerToast.dismiss(id)`. Approval callbacks should therefore be small and should delegate failure handling to the surrounding application workflow.

### Content Length

Titles are truncated to one line and descriptions are limited to three lines visually. Commands are truncated in the collapsed command row. Put critical context in the title or approval description rather than relying on the full command being visible without expansion.

### Rendering Context

The source begins with `'use client'` because it uses React state and Sonner’s browser-oriented toast API. The host and helper calls must therefore execute in a client-capable part of the application.

## Extension Guidance

When extending Toaster Ui:

1. Preserve Sonner’s generated `id` in custom card renderers so dismissal targets the correct toast.
2. Add new visual variants to the variant type and both color maps together.
3. Keep standard and approval card behavior separate because approval prompts have different duration and interaction requirements.
4. Preserve keyboard behavior when changing the collapsed approval panel.
5. Use OpenFrame design tokens instead of introducing one-off colors.
6. Keep command execution outside this presentation module and expose it through callbacks.

## Summary

Toaster Ui is the presentation and integration layer for transient OpenFrame notifications. `Toaster` configures the Sonner host, `ToastCard` renders ordinary status feedback, `CommandApprovalToast` renders persistent human-in-the-loop decisions, and the two helper functions provide the imperative entry points used by application workflows. The module keeps lifecycle coordination with Sonner while providing consistent OpenFrame styling, accessible status semantics, and explicit approval callback boundaries.
