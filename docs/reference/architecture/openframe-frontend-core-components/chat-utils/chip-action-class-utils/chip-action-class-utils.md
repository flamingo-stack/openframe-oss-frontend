# Chip Action Class Utils

## Overview

The Chip Action Class Utils module centralizes the shared Tailwind CSS class string used by compact action buttons in the chat interface. Its single exported constant, `CHIP_ACTION_BUTTON_CLASS`, keeps the Recent, Search, Find, and Display actions visually consistent with the submit and cancel controls in the inline Display popover.

The module is intentionally small and presentational. It does not render a component, manage state, handle events, or perform data access. Instead, it provides one reusable styling contract for chip-density buttons.

## Source and Ownership

The implementation is supplied by the OpenFrame OSS Library package, `@flamingo-stack/openframe-frontend-core`, rather than being defined locally in this repository.

Source file: [`chip-action-class.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chip-action-class.ts)

The frontend consumes the library through the pinned package reference documented in the repository ecosystem metadata.

## Architecture Overview

Chip Action Class Utils sits at the boundary between chat action presentation and the shared design-token utility classes. Consumers import the constant and attach it to compact action controls. The constant then combines typography, color tokens, borders, spacing, transitions, and focus-visible treatment into one stable class list.

```mermaid
flowchart LR
    Consumer["Chat chip action controls"] --> Import["Import CHIP_ACTION_BUTTON_CLASS"]
    Import --> Classes["Shared Tailwind class string"]
    Classes --> Appearance["Consistent compact button appearance"]
    Tokens["ODS design tokens"] --> Classes
    Focus["Keyboard focus state"] --> Classes
```

## Core Component

### CHIP_ACTION_BUTTON_CLASS

`CHIP_ACTION_BUTTON_CLASS` is the module's only exported component-level utility. It is a single CSS class string intended for action buttons that live inside an empty-state chip card's tertiary action row.

The styling contract includes:

- `text-h6`: uses the compact typography scale intended for chip-density controls.
- `text-ods-text-secondary`: establishes the default secondary text color.
- `hover:text-ods-text-primary`: increases text contrast on hover.
- `bg-transparent`: keeps the default background visually lightweight.
- `hover:bg-ods-card-hover`: applies the card hover token during pointer interaction.
- `border border-ods-border rounded-md`: gives the control a bordered, moderately rounded shape.
- `px-2 py-1`: uses tight horizontal and vertical padding so the control remains smaller than a standard small button.
- `transition-colors`: smooths color changes between interaction states.
- `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-focus`: replaces the browser outline with a visible keyboard-focus ring using the ODS focus token.

The source comment identifies the sizing intent as an approximately 11px label with compact padding. This distinguishes the utility from the UI-Kit `Button` component's small size, whose minimum height is larger than the chip-density controls require.

## Styling Behavior

The class string defines a small interaction state model:

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Hovered: pointer enters
    Hovered --> Idle: pointer leaves
    Idle --> Focused: keyboard focus
    Hovered --> Focused: keyboard focus
    Focused --> Idle: focus leaves
```

| State | Visual behavior |
| --- | --- |
| Default | Secondary text, transparent background, border, compact spacing, and rounded corners. |
| Hovered | Primary text color and card-hover background are applied. |
| Keyboard focused | The default outline is removed and a two-pixel ODS focus ring is shown. |
| Pressed or activated | No separate pressed style is defined by this module; interaction behavior remains the responsibility of the consuming control. |
| Disabled | No disabled styles are defined; consumers must add disabled behavior when required. |

## Usage Pattern

A consumer imports the shared constant and combines it with the control's own behavior. The module does not prescribe a particular button component or event handler.

```typescript
import { CHIP_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core';

const className = CHIP_ACTION_BUTTON_CLASS;
```

The same value should be used for visually equivalent chip actions rather than duplicating the Tailwind chain at each call site. This prevents small differences in spacing, colors, borders, or focus treatment from accumulating between the empty-state action row and the Display popover.

## Component Relationships

The module is closely associated with two presentation surfaces described by the source documentation:

1. The empty-state chip's tertiary action row, which contains Recent, Search, Find, and Display actions.
2. The inline Display chip-action popover, whose submit and cancel buttons reuse the same styling.

```mermaid
flowchart TD
    Utility["CHIP_ACTION_BUTTON_CLASS"] --> EmptyState["Empty-state chip action row"]
    Utility --> DisplayPopover["Inline Display popover"]
    EmptyState --> Recent["Recent action"]
    EmptyState --> Search["Search action"]
    EmptyState --> Find["Find action"]
    EmptyState --> Display["Display action"]
    DisplayPopover --> Submit["Submit action"]
    DisplayPopover --> Cancel["Cancel action"]
```

The supplied component inventory also places file-manager prop types in the same broader utility grouping. Those types describe file-manager component contracts and are not part of the exported implementation of Chip Action Class Utils. No direct dependency from `CHIP_ACTION_BUTTON_CLASS` to those prop types is shown in the provided source.

## Design Constraints

### Shared Styling Must Remain Byte-Equivalent

The source explicitly uses one constant so equivalent controls do not drift into separate Tailwind class chains. Changes to this constant affect every consumer and should therefore be reviewed as a shared visual API change.

### Chip Density Is Intentional

The compact typography and padding are not an accidental reduction of a standard button. They are designed for tertiary actions inside a chip card, where the controls must occupy less space than regular UI-Kit buttons.

### Focus Visibility Is Required

The focus-visible ring preserves a clear keyboard indication while avoiding a persistent outline for pointer interactions. Any replacement styling should retain an equivalent accessible focus treatment.

### Interaction Semantics Are External

The utility supplies styling only. Consumers remain responsible for:

- Button semantics and element choice.
- Click, submit, or cancel behavior.
- Disabled and loading states.
- Accessible labels and names.
- Any pressed, selected, or expanded state.

## Change Guidance

When modifying `CHIP_ACTION_BUTTON_CLASS`:

1. Confirm that the change works for both the empty-state action row and the Display popover.
2. Preserve readable contrast for default and hover states.
3. Preserve a visible `:focus-visible` treatment for keyboard users.
4. Re-check the compact height and spacing so the control remains smaller than a standard small button.
5. Avoid introducing per-consumer overrides that recreate the styling drift this module is intended to prevent.

## Summary

Chip Action Class Utils provides one shared presentation primitive: `CHIP_ACTION_BUTTON_CLASS`. By concentrating the compact button styling in the OpenFrame OSS Library, it gives related chat actions a consistent visual language, predictable interaction states, and a single maintenance point for future design-token changes.
