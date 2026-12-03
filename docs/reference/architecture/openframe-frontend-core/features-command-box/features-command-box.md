# Features Command Box

The Features Command Box module provides a reusable, presentation-ready component for displaying shell commands and the actions associated with them. It is implemented in the shared OpenFrame frontend core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The component combines command typography, optional copy support, responsive action buttons, truncation, fixed-height previews, and loading-state parity in one layout. This keeps command-oriented interfaces visually consistent while allowing each caller to provide its own command text and behavior.

## Module Scope

The module contains two public TypeScript contracts and one exported React component:

| Component | Role |
| --- | --- |
| `CommandBoxAction` | Describes a primary or secondary action button. |
| `CommandBoxProps` | Configures command content, layout, actions, copying, truncation, and loading behavior. |
| `CommandBox` | Renders the command box and selects the loaded or skeleton presentation. |

The implementation is supplied by the OpenFrame OSS Library source file [`command-box.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/command-box.tsx).

## Architecture Overview

The module is a focused UI composition layer. It owns command-box layout and presentation, while shared controls provide interaction semantics, sizing, loading visuals, and expandable overflow behavior.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> CommandBox["CommandBox"]
    CommandBox --> Props["CommandBoxProps"]
    Props --> Actions["CommandBoxAction"]
    CommandBox --> Loaded["Loaded Command Layout"]
    CommandBox --> Skeleton["CommandBoxSkeleton"]
    Loaded --> Button["Shared Button"]
    Loaded --> Fade["FadePreview"]
    Loaded --> Copy["Copy Icon Button"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    Skeleton --> Button
    Skeleton --> Copy
```

## Responsibilities

The Features Command Box module is responsible for:

- Rendering a command in a monospace `text-code` style.
- Optionally rendering a title above the command frame.
- Providing a corner copy button when `onCopy` is supplied.
- Rendering secondary and primary actions in a predictable order.
- Applying default action variants while permitting per-action overrides.
- Supporting either line clamping or a fixed-height, expandable preview.
- Preserving the command-box geometry while content is loading.
- Keeping action labels and icons visible in the loading skeleton.
- Adapting action buttons from a vertical stack to a horizontal row at the content breakpoint.

It does not execute commands, copy text automatically, fetch command content, or define navigation. Callers supply those behaviors through callbacks.

## Public Contracts

### Command Box Action

`CommandBoxAction` describes an action button rendered inside the command frame.

| Property | Type | Behavior |
| --- | --- | --- |
| `label` | `string` | Visible button text. |
| `onClick` | `() => void` | Callback invoked when the action is activated. |
| `variant` | `'accent' \| 'outline' \| 'transparent' \| 'destructive'` | Optional button visual treatment. Defaults depend on the action position. |
| `icon` | `React.ReactNode` | Optional icon rendered before the label. |
| `disabled` | `boolean` | Prevents interaction when true. |
| `loading` | `boolean` | Delegates loading presentation to the shared button. |

The type is intentionally behavior-neutral. A caller can use an action to copy a command, run it on a device, open a related workflow, or trigger another application-specific operation.

### Command Box Props

`CommandBoxProps` controls the complete presentation.

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `command` | `string` | Required | Text displayed in the command area. |
| `title` | `string` | None | Heading displayed above the framed command. |
| `primaryAction` | `CommandBoxAction` | None | Rightmost action on larger layouts and the primary visual action. |
| `secondaryAction` | `CommandBoxAction` | None | Action rendered before the primary action. |
| `className` | `string` | None | Additional classes for the outer container. |
| `commandClassName` | `string` | None | Additional classes for command text. |
| `maxLines` | `number` | `0` | Maximum visible lines when fixed-height mode is not enabled. Zero means unlimited. |
| `visibleLines` | `number` | None | Fixed command-area height in code-text lines. Positive values enable expandable fade-preview mode. |
| `onCopy` | `() => void` | None | Enables the top-right copy icon button. |
| `copyAriaLabel` | `string` | `'Copy command'` | Accessible label for the copy button. |
| `loading` | `boolean` | `false` | Forces the loading skeleton presentation. |

## Rendering Modes

### Loaded Mode

When neither `loading` nor the surrounding loading scope is active, `CommandBox` renders the command itself. The outer layout contains an optional title and a bordered command frame. The command text uses break-all behavior so long tokens do not force horizontal overflow.

When `onCopy` is present, the command and copy control share a flex row. The command receives flexible width and the copy control occupies a dedicated slot sized to one code-text line. This keeps the copy icon aligned with the beginning of the command while maintaining even frame padding.

### Loading Mode

The component switches to `CommandBoxSkeleton` when either `loading` is true or `useLoadingScope()` reports an active loading scope. The skeleton deliberately reuses the loaded layout constants:

- The title remains real text when provided.
- Action labels and icons remain visible.
- The command is replaced with a code-style text skeleton.
- The copy affordance is represented by a non-interactive icon surface.
- The entire skeleton is marked `aria-hidden` and `inert`.

This produces stable geometry without exposing placeholder controls to assistive technology or keyboard navigation.

```mermaid
flowchart TD
    Start["Render CommandBox"] --> Scope["Loading Scope Active?"]
    Scope -->|"Yes"| Skeleton["Render CommandBoxSkeleton"]
    Scope -->|"No"| Prop["loading Prop True?"]
    Prop -->|"Yes"| Skeleton
    Prop -->|"No"| Fixed["Positive visibleLines?"]
    Fixed -->|"Yes"| Expandable["Render FadePreview"]
    Fixed -->|"No"| Clamp["Apply Optional Line Clamp"]
    Expandable --> Frame["Render Actions And Copy"]
    Clamp --> Frame
    Skeleton --> End["Stable Command Box Surface"]
    Frame --> End
```

## Overflow And Height Behavior

The component has two mutually exclusive content strategies.

### Line-Clamp Mode

Line-clamp mode is used when `visibleLines` is absent or not positive. If `maxLines` is greater than zero, the component selects a statically declared Tailwind class from `lineClampClasses` for values one through six. Static class names are used because dynamically constructed Tailwind classes may not be included during build-time scanning.

If `maxLines` is zero, the command is rendered without a clamp. Values outside the static mapping do not receive a line-clamp class, so callers should use the supported one-through-six range when truncation is required.

### Fixed-Height Preview Mode

A positive `visibleLines` value takes precedence over `maxLines`. The command area height is calculated from the shared code-text line-height token:

```text
fixed height = visibleLines × var(--font-line-space-h6-caption)
```

The command is wrapped in `FadePreview`, which fades content beyond the fixed area and provides a `Show all` or `Show less` toggle. The implementation intentionally does not create an inner scrolling region. This allows the page itself to continue receiving wheel input and prevents a nested command scroller from trapping pointer scrolling.

The expanded state is not reset for each command update. That is important for live templates whose text changes while a user is typing: the content can be remeasured without collapsing an already expanded preview and causing layout jumps.

## Action Layout And Defaults

Actions are rendered only when at least one action is supplied. Secondary actions appear before primary actions in the DOM and visually. If a variant is omitted:

- A secondary action defaults to `outline`.
- A primary action defaults to `accent`.

Both action buttons use the shared button component, pass through the configured icon, disabled state, and loading state, and use full width below the content breakpoint. At the `content-md` breakpoint they become width-to-content controls aligned to the end of the row.

```mermaid
flowchart LR
    Frame["Command Frame"] --> Secondary["Secondary Action"]
    Secondary --> Primary["Primary Action"]
    Frame --> CopyButton["Optional Copy Button"]
    Secondary -->|"outline by default"| ButtonSystem["Shared Button System"]
    Primary -->|"accent by default"| ButtonSystem
```

## Copy Interaction

Copy support is opt-in. Supplying `onCopy` causes the component to:

1. Render the `Copy02Icon` in a small bare icon button.
2. Set the button type to `button` so it does not submit an enclosing form.
3. Invoke the caller-provided callback on activation.
4. Use `copyAriaLabel`, defaulting to `Copy command`, for accessible naming.

The component does not read from the `command` value inside the copy handler and does not call the Clipboard API itself. A caller that needs clipboard behavior must implement it in `onCopy`, including any success feedback or error handling.

## Styling And Design Tokens

The module centralizes its layout classes in named constants:

| Constant | Purpose |
| --- | --- |
| `COMMAND_BOX_CLASS` | Outer vertical stack and spacing. |
| `COMMAND_BOX_TITLE_CLASS` | Title color and heading scale. |
| `COMMAND_BOX_FRAME_CLASS` | Rounded border, background, and padding. |
| `COMMAND_BOX_COPY_ROW_CLASS` | Command-and-copy horizontal arrangement. |
| `COMMAND_BOX_COPY_SLOT_CLASS` | Copy-button alignment and code-line sizing. |
| `COMMAND_BOX_ACTIONS_CLASS` | Action spacing and responsive alignment. |
| `COMMAND_BOX_ACTION_CLASS` | Responsive button width. |

The implementation uses shared design primitives rather than hard-coded visual values for important typography and height calculations. `TEXT_LINES_HEIGHT[1]` sizes the copy slot, while the fixed-height calculation uses the code-text line-height CSS variable.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant CmdBox as CommandBox
    participant Scope as Loading Scope
    participant Preview as FadePreview
    participant Button as Shared Button
    Caller->>CmdBox: Provide command and props
    CmdBox->>Scope: Read loading state
    alt Loading is active
        Scope-->>CmdBox: Loading
        CmdBox-->>Caller: Render stable skeleton
    else Content is ready
        Scope-->>CmdBox: Ready
        alt Fixed height requested
            CmdBox->>Preview: Render command with fixed height
            Preview-->>Caller: Show faded overflow and toggle
        else Flexible height
            CmdBox-->>Caller: Render command with optional clamp
        end
        CmdBox->>Button: Bind action callbacks
        Button-->>Caller: Invoke supplied action
    end
```

## Integration Guidance

Use the Features Command Box when a feature needs to present a command together with one or more actions. Recommended integration practices are:

- Keep command execution and clipboard logic in the consuming feature.
- Supply an explicit `copyAriaLabel` when the command context is not obvious.
- Use `visibleLines` for lists of command boxes that must align vertically.
- Use `maxLines` for simple, variable-height content where an expand control is not needed.
- Provide stable action labels during loading so the skeleton reflects the final layout.
- Use `primaryAction` for the dominant workflow and `secondaryAction` for supporting work.
- Treat the command as untrusted display text and do not imply that rendering it executes it.

A conceptual usage shape is shown below. The callback implementations are intentionally left to the consuming feature.

```tsx
<CommandBox
  title="Device Add Command"
  command={commandText}
  visibleLines={3}
  onCopy={handleCopy}
  primaryAction={{
    label: 'Copy Command',
    onClick: handleCopy,
    icon: <CopyIcon />,
  }}
  secondaryAction={{
    label: 'Run on Current Machine',
    onClick: handleRun,
    variant: 'outline',
  }}
/>
```

## Accessibility And Interaction Notes

- The copy button has an accessible label and is a real button element.
- Action callbacks are delegated to shared buttons, preserving their keyboard and disabled-state behavior.
- Loading skeleton controls are removed from the accessibility and interaction tree with `aria-hidden` and `inert`.
- The command text wraps at arbitrary characters to avoid horizontal overflow.
- Fixed-height mode uses a visible text toggle instead of an embedded scrollbar.
- The copy icon remains available independently of truncation; the callback can operate on the complete command supplied by the caller.

## Testing Considerations

Tests for consumers or the shared component should cover:

1. Rendering a command with no title or actions.
2. Rendering title, primary action, and secondary action in the documented order.
3. Default variants and explicit variant overrides.
4. Disabled and loading action states.
5. Copy-button presence, accessible labeling, and callback invocation.
6. `maxLines` behavior for supported clamp values.
7. `visibleLines` taking precedence over `maxLines`.
8. `Show all` and `Show less` behavior for overflowing fixed-height content.
9. Loading-scope and explicit `loading` behavior.
10. Skeleton accessibility isolation and layout parity.
11. Responsive action classes and long-command wrapping.

## Dependency Summary

The Features Command Box is a shared-library component with no feature-specific data dependency. Its direct presentation dependencies are:

- `TEXT_LINES_HEIGHT` for code-line sizing.
- `cn` for class composition.
- `Copy02Icon` for the copy affordance.
- `TextLineSkeleton` for loading content.
- `Button` and `buttonVariants` for actions and skeleton controls.
- `FadePreview` for fixed-height overflow handling.
- `useLoadingScope` for inherited loading state.

The module is consumed at runtime from the pinned OpenFrame frontend core package documented in the repository ecosystem metadata. The component itself does not communicate with NATS, GraphQL, or an API; those concerns belong to the caller that supplies command data and callbacks.

## Source And Ownership

The implementation belongs to the OpenFrame OSS Library rather than this application repository. Changes to the component contract, visual behavior, or shared layout should therefore be coordinated with the library artifact version consumed by the application. The authoritative source is the versioned [`command-box.tsx` implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/command-box.tsx).
