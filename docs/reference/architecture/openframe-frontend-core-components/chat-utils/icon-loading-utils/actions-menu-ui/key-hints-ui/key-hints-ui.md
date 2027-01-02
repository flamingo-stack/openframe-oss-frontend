# Key Hints Ui

The Key Hints Ui module provides a compact, reusable footer for keyboard guidance in list-oriented interfaces such as command menus. It renders a sequence of key-to-action descriptions, applies the OpenFrame design-token classes, and hides the explanatory text from assistive technology because the interactive list is expected to expose its own keyboard semantics.

The module is implemented in the `openframe-oss-lib` repository and consumed through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [key-hints.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/key-hints.tsx).

## Module Scope

Key Hints Ui contains two exported TypeScript symbols:

- `KeyHint`, a data contract describing one keyboard hint.
- `KeyHints`, a client-side React component that displays a read-only collection of hints.

It does not manage focus, keyboard events, selection, list state, screen-reader announcements, or command execution. Those responsibilities remain with the surrounding interactive component.

## Architecture Overview

The module has a deliberately small presentation boundary. Callers provide immutable hint data and may add an optional class name. The component converts that data into styled text and keyboard labels.

```mermaid
flowchart LR
    Caller["Command Menu or List Caller"] -->|"hints and className"| KeyHints["KeyHints Component"]
    KeyHints -->|"maps each hint"| KeyHint["KeyHint Data Contract"]
    KeyHints -->|"merges classes"| Cn["cn Utility"]
    KeyHints -->|"renders"| Footer["Keyboard Hint Footer"]
    Footer -->|"aria-hidden"| SightedUser["Sighted Keyboard User"]
```

The component is part of the shared frontend component library rather than application-specific feature code. Applications can therefore reuse the same visual treatment wherever a list needs a concise keyboard legend.

## Exported Components

### KeyHint

`KeyHint` is an interface with two required string properties:

| Property | Type | Meaning |
| --- | --- | --- |
| `keys` | `string` | The key or key combination shown to the user, such as `↑↓`, `↵`, or `esc`. |
| `does` | `string` | The action associated with the displayed key, such as `move`, `choose`, or `close`. |

The interface does not constrain the key notation or action vocabulary. This keeps the component suitable for platform-specific labels and product-specific commands while leaving copy decisions to the caller.

### KeyHints

`KeyHints` accepts the following props:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `hints` | `readonly KeyHint[]` | Yes | Ordered hints to render. Each hint becomes one inline group. |
| `className` | `string` | No | Additional classes merged with the component's default classes. |

The component returns a `div` containing one `span` per hint. The `keys` value is rendered in a `kbd` element, followed by a space and the corresponding `does` text.

## Rendering Behavior

The render path is a pure transformation from props to markup:

```mermaid
flowchart TD
    Start["Receive KeyHints Props"] --> ReadHints["Read Ordered Hints"]
    ReadHints --> MergeClasses["Merge Default and Caller Classes"]
    MergeClasses --> RenderContainer["Render Hidden Hint Container"]
    RenderContainer --> RenderItems["Render One Span per Hint"]
    RenderItems --> RenderKey["Render keys in kbd"]
    RenderKey --> RenderAction["Render does Text"]
    RenderAction --> Complete["Display Keyboard Legend"]
```

For each item, the component uses `hint.keys` as the React key. This means the hint list should contain unique key labels. If two entries use the same `keys` value, React receives duplicate keys and list reconciliation may become ambiguous.

An empty `hints` array produces an empty styled container. The component does not provide an explicit empty-state branch, so callers that do not want an empty footer should conditionally omit `KeyHints` themselves.

## Visual Structure

The default container uses utility classes that establish the component's layout and design-token styling:

- `flex`, `items-center`, and `gap-[var(--spacing-system-m)]` place hints in a horizontal row with consistent spacing.
- `shrink-0` prevents the footer from collapsing when it is placed beside flexible content.
- `border-t` and `border-ods-border` separate the legend from the list above it.
- `px-[var(--spacing-system-m)]` and `py-[var(--spacing-system-xs)]` provide horizontal and vertical padding.
- `text-ods-text-tertiary` and `text-h6` style the explanatory text.
- The nested `kbd` uses `text-ods-text-secondary` and `text-code` to distinguish the keyboard label from its action.

The caller-supplied `className` is merged with these defaults through the shared `cn` utility imported from `../../utils/cn`. The component does not define inline styles or a separate CSS module.

```mermaid
flowchart TD
    Container["Hint Footer Container"] --> Layout["Horizontal Flex Layout"]
    Container --> Separation["Top Border"]
    Container --> Spacing["Design Token Padding and Gap"]
    Container --> Text["Tertiary H6 Text"]
    Item["Hint Item"] --> KeyLabel["Secondary Code-Styled kbd"]
    Item --> ActionLabel["Action Description"]
```

## Accessibility Model

The root container has the boolean `aria-hidden` attribute. Consequently, the hint legend is intentionally excluded from the accessibility tree. The source comment explains the design: the visual legend is for sighted keyboard users, while the interactive list's own roles are expected to communicate navigation behavior to screen readers.

This creates an integration requirement for callers:

1. The surrounding list or command menu must expose correct interactive roles.
2. The list must provide accessible names and state for its options.
3. Keyboard behavior described by the hints must actually be implemented by the surrounding component.
4. The legend must not be the only source of keyboard instructions for users who rely on assistive technology.

`KeyHints` itself does not add keyboard handlers, focus management, `role` attributes, or live-region behavior.

## Component Interaction

The following sequence describes a typical command-menu integration without assuming a specific menu implementation:

```mermaid
sequenceDiagram
    participant Caller as Menu Caller
    participant Hints as KeyHints
    participant User as Keyboard User
    Caller->>Hints: Provide ordered KeyHint values
    Hints->>Hints: Merge classes and map hints
    Hints-->>Caller: Render visual footer
    User->>Caller: Use the menu's keyboard controls
    Caller-->>User: Move, choose, or close according to menu behavior
```

The component is therefore a display companion to the menu, not a controller for the menu. Its text should remain synchronized with the behavior implemented by the caller.

## Usage Pattern

A caller can construct the hint list as ordinary TypeScript data and pass it to the component:

```tsx
import { KeyHints, type KeyHint } from '@flamingo-stack/openframe-frontend-core/components/ui/key-hints';

const menuHints: readonly KeyHint[] = [
  { keys: '↑↓', does: 'move' },
  { keys: '↵', does: 'choose' },
  { keys: 'esc', does: 'close' },
];

export function CommandMenuFooter() {
  return <KeyHints hints={menuHints} />;
}
```

The import path shown above expresses the component's library location. Applications should use the package's supported export surface when one is configured by their build; the source implementation itself is located in the linked library file.

## Data And State Flow

Key Hints Ui has no internal state or side effects. Every render is driven by the current `hints` and `className` props.

```mermaid
flowchart LR
    HintData["Readonly Hint Data"] --> Props["KeyHints Props"]
    StyleOverride["Optional Class Override"] --> Props
    Props --> Render["Deterministic Render"]
    Render --> Markup["div, span, and kbd Markup"]
    Markup --> Browser["Browser Layout and Styling"]
```

There is no network request, persistence, timer, context lookup, or event subscription. Updating the hint array causes the displayed groups to be recalculated during the next React render.

## Integration Considerations

### Keep Hints In Behavioral Order

The component preserves array order. Put the most useful or most frequently used command first, and keep the order consistent with the surrounding menu's interaction model.

### Use Stable, Unique Key Labels

Because `hint.keys` is used as the React key for each item, provide unique values. If the same physical key needs multiple meanings, combine the meaning into one hint or use a distinct display label.

### Match Text To Actual Behavior

The component does not validate the descriptions. A hint such as `esc close` is only accurate if the host interface supports that action in the same context.

### Treat The Class Override As Additive

The default layout and token classes are always supplied. Use `className` for placement or narrowly scoped presentation adjustments rather than relying on it to replace the component's accessibility or behavior.

### Account For Narrow Layouts

The default container is a single horizontal flex row. Callers embedding it in narrow or responsive surfaces should verify that the chosen hint copy fits the available width and should adapt the surrounding layout if necessary.

## Dependencies And Boundaries

| Dependency or Boundary | Role |
| --- | --- |
| React client component runtime | Enables rendering in a client-side React tree through the `'use client'` directive. |
| `cn` utility | Merges the default utility classes with an optional caller class. |
| OpenFrame design tokens | Supplies spacing, border, text, and typography classes used by the component. |
| Host list or command menu | Owns roles, focus, keyboard handling, selection, and accessible behavior. |

The module does not depend on NATS, network APIs, application stores, or feature-specific types. Its runtime contribution is limited to rendering the keyboard legend.

## Testing And Review Guidance

When testing a consumer or changing the component, verify the following observable behavior:

- Every input hint produces one rendered item.
- The key label is rendered in a `kbd` element.
- The action text follows the key label.
- Input order is preserved.
- A supplied `className` is present alongside the default classes.
- The container is excluded from the accessibility tree through `aria-hidden`.
- Duplicate `keys` values are avoided in caller data.
- The component remains display-only and does not become responsible for menu keyboard behavior.

## Source And Ownership

The implementation documented here comes from `openframe-oss-lib`, not from application-local code in OpenFrame OSS Frontend. The frontend consumes the shared component library at the pinned package version recorded for this application. Consult the [verified source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/key-hints.tsx) for implementation-level changes.
