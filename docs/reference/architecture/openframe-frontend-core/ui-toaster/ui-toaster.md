# Ui Toaster

The Ui Toaster module provides the application's transient notification surface. It wraps Sonner with OpenFrame-styled toast cards, exposes convenience functions for creating notifications, and supplies a specialized approval workflow for commands that require technician confirmation.

The module is implemented in the shared OpenFrame Frontend Core library and consumed by this repository's `apps/web` application. Source: [toaster.tsx in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/toaster.tsx).

## Responsibilities

Ui Toaster has four primary responsibilities:

- Render a Sonner notification host with consistent placement, spacing, and unstyled content handling.
- Render standard status notifications through `ToastCard`.
- Render command approval requests through `CommandApprovalToast`.
- Translate simple or structured calls to `showToast` and `showCommandApprovalToast` into Sonner custom toasts.

It does not perform persistence, server communication, command execution, or approval authorization. Approval callbacks are supplied by the caller.

## Architecture Overview

The module is a presentation and orchestration boundary between application code, Sonner's toast lifecycle, and the shared design system.

```mermaid
flowchart LR
    App["Application code"] --> Show["showToast or showCommandApprovalToast"]
    Show --> Sonner["Sonner toast manager"]
    Sonner --> Host["Toaster"]
    Host --> Card["ToastCard"]
    Host --> Approval["CommandApprovalToast"]
    Card --> Header["ToastHeader"]
    Approval --> Header
    Approval --> Tool["ToolIcon"]
    Card --> Button["Button and icon primitives"]
    Approval --> Button
```

The internal `ToastHeader` is shared by both visible toast types. It provides the variant indicator, title, description, dismiss action, and optional progress animation. `ToastHeader` is not exported as part of the module's public API.

## Module Components

### Toaster

`Toaster` is the host component that mounts Sonner's notification region.

Default host configuration:

| Option | Default | Purpose |
| --- | --- | --- |
| `position` | `bottom-right` | Places the notification stack in the lower-right viewport corner. |
| `offset` | `24` | Adds viewport offset around the stack. |
| `gap` | `8` | Separates adjacent toasts. |
| `toastOptions.unstyled` | `true` | Allows the module's cards to provide their own visual treatment. |
| `toastOptions.classNames.toast` | `w-full` | Makes each Sonner wrapper fill the available toast width. |

`Toaster` accepts all properties supported by Sonner through `ToasterProps`, which is derived from `ComponentProps<typeof SonnerToaster>`. Caller-provided toast class names are preserved and merged after the module's default toast class.

The host also installs the `toast-progress` keyframe used by toast headers. The animation scales the progress bar from full width to zero over the configured duration.

### ToastCard

`ToastCard` is the standard notification surface. It renders a status region with:

- A variant-colored dot.
- An optional title, truncated to one line.
- An optional description, limited to three lines.
- An optional close button.
- A duration-based progress bar when the duration is finite and greater than zero.

The card is responsive: its nominal width is 368 pixels, while its maximum width is the viewport width minus 32 pixels.

#### ToastCard properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string \| number` | Required | Sonner toast identifier used for dismissal. |
| `variant` | `ToastVariant` | `default` | Selects the status dot and progress color. |
| `title` | `ReactNode` | Not set | Primary notification content. |
| `description` | `ReactNode` | Not set | Secondary notification content. |
| `duration` | `number` | `4000` | Lifetime in milliseconds. `Infinity` disables the progress bar. |
| `dismissible` | `boolean` | `true` | Controls whether the close button is displayed. |
| `className` | `string` | Not set | Additional card classes. |

### CommandApprovalToast

`CommandApprovalToast` is a persistent approval surface for a command. It starts collapsed so the user sees the request without immediately exposing the full command. Selecting **Show Command** expands the card and reveals:

1. The command text.
2. An optional tool icon.
3. Optional approval guidance.
4. Approve and reject actions.

The default variant is `warning`, the default title is `Tech Required`, and the default description is `Approval is required to execute the command.` Its default duration is `Infinity`, preventing automatic expiry while a decision is pending.

When the user approves or rejects, the component invokes the corresponding optional callback and then dismisses its own Sonner toast. Dismissal also remains available through the close button when `dismissible` is enabled.

#### CommandApprovalToast properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string \| number` | Required | Sonner toast identifier. |
| `variant` | `ToastVariant` | `warning` | Status styling for the header. |
| `title` | `ReactNode` | `Tech Required` | Approval title. |
| `description` | `ReactNode` | Approval-required message | Approval summary. |
| `command` | `string` | Required | Command shown after expansion. |
| `toolType` | `ToolType` | Not set | Optional tool identity rendered by `ToolIcon`. |
| `approvalDescription` | `ReactNode` | Not set | Additional approval context. |
| `approveLabel` | `string` | `Approve` | Approve button label. |
| `rejectLabel` | `string` | `Reject` | Reject button label. |
| `onApprove` | `() => void` | Not set | Callback invoked before dismissal on approval. |
| `onReject` | `() => void` | Not set | Callback invoked before dismissal on rejection. |
| `duration` | `number` | `Infinity` | Toast lifetime while pending. |
| `dismissible` | `boolean` | `true` | Enables the close button. |
| `defaultExpanded` | `boolean` | `false` | Opens the command details initially. |
| `className` | `string` | Not set | Additional card classes. |

The expanded state is local component state. While expanded, the progress bar is hidden and the action buttons are keyboard-focusable. While collapsed, the action buttons are removed from the tab sequence with `tabIndex={-1}`.

### ToastHeader

`ToastHeader` is the shared, private header used by both card types. It accepts a toast ID, variant, title, description, duration, dismissibility, class name, and progress visibility.

Its visual behavior is centralized through two variant maps:

- `dotColorByVariant` maps each `ToastVariant` to the status dot class.
- `progressColorByVariant` maps each `ToastVariant` to the progress bar class.

The supported variants are `default`, `success`, `warning`, `error`, and `info`. In the current implementation, `default` and `info` use the secondary text color, while `success`, `warning`, and `error` use their corresponding semantic color tokens.

## Public Types and Helpers

### ToastVariant

`ToastVariant` is a string union containing:

```typescript
'default' | 'success' | 'warning' | 'error' | 'info'
```

### ToastCardProps

`ToastCardProps` describes the standard card API. The `id` is required because the card owns its dismiss action and must identify itself to Sonner.

### CommandApprovalToastProps

`CommandApprovalToastProps` describes the approval card API, including command content, optional tool metadata, action labels, callbacks, and expansion behavior.

### ShowToastOptions

`ShowToastOptions` extends Sonner's `ExternalToast` options while replacing Sonner's description type with `ReactNode` support. It adds:

- `title?: ReactNode`
- `description?: ReactNode`
- `variant?: ToastVariant`

All remaining Sonner options are forwarded to the toast manager.

### ShowCommandApprovalToastOptions

`ShowCommandApprovalToastOptions` combines Sonner's external options with `CommandApprovalToastProps` except for the generated `id`. The caller supplies the approval payload, while Sonner supplies the ID when the custom toast is created.

### progressColorByVariant

`progressColorByVariant` is an exported record from `ToastVariant` to design-system background classes. It is useful when code needs to align custom progress styling with the standard toast variants.

## Toast Creation Flow

Standard notifications are created with `showToast`. The function accepts either a string or an options object. A string is normalized to a title-only notification.

```mermaid
flowchart TD
    Start["Caller invokes showToast"] --> Normalize["Normalize string or options"]
    Normalize --> Defaults["Apply variant, duration, and dismissible defaults"]
    Defaults --> Custom["Create Sonner custom toast"]
    Custom --> Id["Sonner supplies toast ID"]
    Id --> Card["Render ToastCard"]
    Card --> Auto["Auto-dismiss after duration"]
    Card --> Manual["Dismiss from close button"]
```

The current standard defaults are `variant: 'default'`, `duration: 4000`, and `dismissible: true`. The helper passes these values both to the rendered card and to Sonner so visual progress and manager lifecycle remain aligned.

## Command Approval Flow

Approval notifications are created with `showCommandApprovalToast`. The helper preserves the caller's content and callbacks, defaults to an infinite duration, and creates a Sonner custom toast.

```mermaid
sequenceDiagram
    participant Caller
    participant Helper as showCommandApprovalToast
    participant Sonner
    participant Card as CommandApprovalToast
    Caller->>Helper: Provide command and callbacks
    Helper->>Sonner: Create custom toast
    Sonner->>Card: Render with generated ID
    Card-->>Caller: Display collapsed approval request
    Caller->>Card: Select Show Command
    Card-->>Caller: Display command and actions
    alt Approve
        Caller->>Card: Select Approve
        Card->>Caller: Invoke onApprove
        Card->>Sonner: Dismiss generated ID
    else Reject
        Caller->>Card: Select Reject
        Card->>Caller: Invoke onReject
        Card->>Sonner: Dismiss generated ID
    end
```

The helper does not decide whether a command is safe or valid. It only presents the decision and reports the user's choice through callbacks.

## Dependencies

```mermaid
flowchart LR
    ToasterModule["Ui Toaster"] --> SonnerDep["Sonner"]
    ToasterModule --> ReactDep["React state and nodes"]
    ToasterModule --> ButtonDep["Shared Button"]
    ToasterModule --> IconDep["Chevron and Xmark icons"]
    ToasterModule --> ToolDep["ToolIcon"]
    ToasterModule --> TypeDep["ToolType"]
    ToasterModule --> StyleDep["cn and ODS classes"]
```

- **React** supplies `ReactNode`, component props, and local expansion state.
- **Sonner** supplies the notification manager, custom toast creation, dismissal, positioning, and lifecycle handling.
- **Button** supplies the close, expand, approve, and reject controls.
- **Chevron02DownIcon** communicates the collapsed-to-expanded command action.
- **XmarkIcon** provides the close affordance.
- **ToolIcon** optionally identifies the tool associated with a command.
- **ToolType** constrains command tool metadata.
- **`cn`** combines conditional class names.
- **ODS classes** provide semantic colors, borders, surfaces, spacing, and typography.

The module is supplied by the pinned `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The repository ecosystem records the dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Rendering and Accessibility Behavior

- Both visible card types use `role="status"`, allowing assistive technologies to treat them as status updates.
- The close control has the accessible name `Close`.
- The command text has a title attribute so truncated content remains inspectable on hover.
- Title and description text receive title attributes when they are strings and are visually truncated to avoid unbounded toast growth.
- The expanded command region uses `aria-hidden={!expanded}`.
- Approval buttons are excluded from keyboard navigation while the command region is collapsed.
- The expand control exposes `aria-expanded={false}` in the collapsed rendering. The expanded rendering removes that control and exposes the action buttons.
- A caller can disable dismissal, but should only do so when another clear completion or recovery path is available.

## Lifecycle and Timing

The lifecycle differs by notification type:

| Notification | Default duration | Progress behavior | Completion behavior |
| --- | ---: | --- | --- |
| `ToastCard` | 4,000 ms | Visible for finite positive durations | Sonner dismisses automatically or the user closes it. |
| `CommandApprovalToast` | Infinite | Visible while collapsed when duration is finite, hidden while expanded | User action invokes a callback and dismisses the toast. |

A progress bar is omitted when the duration is `Infinity`, zero, or negative. For an approval toast, expansion also hides the progress bar so the user can review the command without a visible countdown.

## Usage Patterns

Mount one `Toaster` host near the application shell, then use the helper functions from event handlers or application services.

```tsx
import {
  Toaster,
  showCommandApprovalToast,
  showToast,
} from '@flamingo-stack/openframe-frontend-core'

export function AppShell() {
  return (
    <>
      <ApplicationRoutes />
      <Toaster />
    </>
  )
}

export function reportSaved() {
  showToast({
    title: 'Saved',
    description: 'The changes were saved successfully.',
    variant: 'success',
  })
}

export function requestCommandApproval(command: string) {
  return showCommandApprovalToast({
    command,
    toolType: 'shell',
    approvalDescription: 'Review the command before it runs.',
    onApprove: () => approveCommand(command),
    onReject: () => rejectCommand(command),
  })
}
```

The exact `ToolType` literal must match the type definition used by the consuming application. The example illustrates the integration shape; callers should use only tool values supported by their build.

## Operational Guidance

### Choosing a notification type

Use `showToast` for completed actions, warnings, errors, informational updates, and other messages that do not require an immediate decision. Use `showCommandApprovalToast` when execution must pause for an explicit approve or reject action.

### Choosing a duration

Use the default duration for short-lived feedback. Use `Infinity` for work that cannot safely disappear before the user responds, especially approval requests. If a finite duration is used for an approval request, expanding the toast stops the visual progress indicator, but the Sonner lifecycle duration remains the caller's responsibility.

### Handling callbacks

Callbacks should be fast and should delegate asynchronous work to the appropriate application service. The component dismisses the toast immediately after invoking the callback; it does not wait for a promise and does not display callback failures.

### Avoiding notification overload

Because Sonner manages a stack, callers should avoid emitting repeated toasts for the same state transition. Prefer one meaningful status update per user action and keep descriptions concise enough to remain useful within the card's truncation limits.

## Testing Considerations

Tests for integrations with Ui Toaster should verify:

- The application renders one `Toaster` host.
- A string passed to `showToast` becomes the card title.
- Each variant produces the intended status styling.
- Finite durations show a progress bar and infinite duration does not.
- The close button dismisses the matching toast ID.
- Approval toasts begin collapsed by default and reveal the command when expanded.
- Approve and reject invoke the correct callback and dismiss the toast.
- Approval controls are not keyboard-focusable before expansion.
- Optional `toolType` and `approvalDescription` render only when supplied.

The source file is part of the shared library, so component-level tests and Sonner integration tests should be maintained with the library artifact. Application tests should focus on the caller's event handling and callback behavior.

## Limitations and Extension Points

- The module currently supports five fixed variants and maps them directly to ODS utility classes.
- `ToastHeader` is private; adding a new shared header behavior requires changing the library implementation rather than composing the private component externally.
- Approval handling is callback-based and does not encode authorization, retry, loading, or failure states.
- The toast manager is client-side. The module begins with `'use client'` and should not be rendered as a server-only component.
- Custom card content is not exposed through `showToast`; callers needing a different presentation should use Sonner's supported APIs or extend the shared library deliberately.

## Source Reference

- [OpenFrame Frontend Core `toaster.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/toaster.tsx)
