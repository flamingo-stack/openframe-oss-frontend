# Ui Textarea

The Ui Textarea module provides the shared multiline text-entry control used by OpenFrame frontend applications. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by this repository's web application.

The module combines a native textarea with the OpenFrame design system's field wrapper, labels, loading state, validation styling, and optional start or end adornments. It supports both a plain field layout and a composer-style layout that keeps controls inside the same visual surface.

## Module Location

The implementation is maintained in the upstream OpenFrame OSS Library:

- [Textarea source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/textarea.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Responsibilities

The Ui Textarea module is responsible for:

- Exposing a textarea API compatible with native `TextareaHTMLAttributes<HTMLTextAreaElement>`.
- Rendering an optional label and validation message through `FieldWrapper`.
- Applying design-system control, border, typography, hover, focus, disabled, and error styles.
- Supporting start and end adornments without changing the caller's interactive nodes.
- Optionally wrapping the end adornment in a design-system `Button`.
- Keeping the textarea mounted while displaying a correctly sized skeleton during a loading scope.
- Providing a deterministic CSS height calculation for a plain textarea with a requested number of rows.

It does not submit data, perform validation, persist drafts, or communicate with an API. Those behaviors remain with the parent form or feature component.

## Architecture Overview

The module is a presentation-layer component assembled from shared primitives in the OpenFrame OSS Library.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Textarea["Textarea"]
    Textarea --> FieldWrapper["FieldWrapper"]
    Textarea --> Label["Label"]
    Textarea --> Button["Button, optional"]
    Textarea --> Skeleton["UnifiedSkeleton, loading only"]
    Textarea --> Native["Native textarea"]
    Textarea --> Sizing["textareaBoxHeight"]
    Textarea --> Styles["CONTROL_SIZE and cn"]
```

The component is intentionally thin: it owns composition and styling while the browser continues to own text editing, selection, keyboard behavior, and native textarea attributes.

## Exported Components

### Textarea

`Textarea` is a client-side React component created with `forwardRef`. Its ref targets the underlying `HTMLTextAreaElement`, allowing parent components to focus or inspect the control directly.

The component chooses one of two layouts:

1. **Plain layout**: used when neither `startIcon` nor `endIcon` is present. The native textarea owns its border, background, padding, resizing, and focus styles.
2. **Adorned layout**: used when either adornment is present. A surface `Label` owns the border and background, while the textarea becomes a transparent flexible child beside the adornment nodes.

### TextareaProps

`TextareaProps` extends `TextareaHTMLAttributes<HTMLTextAreaElement>`. Therefore, standard attributes such as `id`, `name`, `value`, `defaultValue`, `placeholder`, `rows`, `disabled`, `required`, `onChange`, `onBlur`, and `aria-*` attributes can be passed through to the native textarea.

| Prop | Type | Behavior |
|---|---|---|
| `invalid` | `boolean` | Adds error styling to the field. |
| `label` | `string` | Displays field text above the textarea through `FieldWrapper`. |
| `labelVariant` | `'default' \| 'large'` | Selects the label scale used by `FieldWrapper`. |
| `error` | `string` | Displays an error message below the field and also makes the field invalid. |
| `endIcon` | `ReactNode` | Renders an element at the right edge of an adorned field. |
| `endIconAsButton` | `boolean` | Wraps `endIcon` in the shared `Button` component when true. |
| `endIconButtonProps` | `Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>` | Supplies button attributes such as `onClick`, `disabled`, and `aria-label`. |
| `startIcon` | `ReactNode` | Renders an element at the left edge of an adorned field. The node is rendered as supplied. |
| `hideBorder` | `boolean` | Removes the adorned wrapper's border and card background so an outer container can provide the chrome. |
| `className` | `string` | Extends or overrides classes on the native textarea or its loading skeleton. |
| `ref` | `Ref<HTMLTextAreaElement>` | Targets the native textarea. |

The `error` prop has two related effects. Its text is rendered by `FieldWrapper`, and its presence sets the effective invalid state even if `invalid` is not explicitly supplied. The component also tracks whether the `error` key was supplied at all so that `FieldWrapper` can reserve an error slot while an error message is temporarily undefined.

### textareaBoxHeight

`textareaBoxHeight(rows?: number): string` returns a CSS `calc()` expression for the height of a plain textarea.

The calculation uses:

- The requested number of line-height units, or two rows when `rows` is omitted.
- Twenty-six pixels of box chrome: 24 pixels for vertical padding and 2 pixels for the top and bottom borders.

For example, the default result is equivalent to `calc(2lh + 26px)`. The function returns a CSS string rather than a pixel number so the browser can resolve the actual line height from the active typography styles.

```typescript
textareaBoxHeight();
// "calc(2lh + 26px)"

textareaBoxHeight(4);
// "calc(4lh + 26px)"
```

The helper is used by the loading skeleton to keep the placeholder aligned with the textarea's content box.

## Layout Modes

### Plain Layout

The plain layout is selected when no adornment is supplied. The native textarea receives the shared textarea box class and owns the complete field surface.

Key characteristics include:

- Full-width layout with a minimum control height from `CONTROL_SIZE.textarea`.
- `rows` remains controlled by the caller and defaults to the browser's two-row behavior when omitted.
- Vertical resizing is enabled with `resize-y`.
- Focus changes the border to the design-system accent color.
- Disabled fields use a not-allowed cursor, muted background, and muted placeholder.
- Invalid fields use the design-system error border, including hover and focus states.
- The textarea is hidden while its loading skeleton is displayed.

### Adorned Layout

The adorned layout is selected when `startIcon` or `endIcon` is present. The component moves the surface chrome to a `Label` wrapper and makes the textarea a flexible, borderless child.

This structure allows the field to grow with content while keeping controls aligned to the first text line. The textarea starts with one row and uses native CSS content sizing where supported. Growth is capped at 160 pixels; content beyond that limit scrolls inside the textarea.

The wrapper uses bottom alignment so an end icon remains near the lower edge of a multiline field. The textarea uses a 24-pixel line height to keep its first line and the 24-pixel adornment box visually centered.

```mermaid
flowchart TD
    Mode{"Adornment present?"}
    Mode -->|"No"| Plain["Native textarea owns field chrome"]
    Mode -->|"Yes"| Surface["Surface label owns field chrome"]
    Plain --> Rows["Caller rows and resize-y"]
    Surface --> Start["Optional start adornment"]
    Surface --> Grow["Flexible auto-growing textarea"]
    Surface --> End["Optional end adornment or button"]
```

### Border Ownership

`hideBorder` affects only the adorned layout. When it is true, the wrapper omits its border, radius, and card background and adds a transparent background. This is intended for a parent composer or card that already supplies the outer surface.

In the plain layout, `hideBorder` has no effect because the plain textarea owns its own surface styles.

## Adornment Behavior

### Start Adornment

`startIcon` is rendered verbatim inside a fixed-height span. The caller is responsible for making the node interactive when appropriate, such as passing a menu trigger or add button.

The wrapper always binds its `htmlFor` to the textarea's ID in adorned mode. This is important when the start adornment is itself labelable: without an explicit association, clicking the surface could target the first labelable descendant instead of the textarea.

When a start adornment exists, focus styling responds specifically to `textarea:focus`. This prevents an input nested inside a context-picker start control from incorrectly lighting the textarea's outer chrome.

### End Adornment

`endIcon` is rendered at the right edge of an adorned field. By default it is placed in a non-interactive span and changes to the accent color while the relevant field focus state is active. Invalid fields use the error color.

When `endIconAsButton` is true, the icon is wrapped in the shared `Button` component with:

- `variant="bare"`
- `data-tone="field"`
- `size="icon-sm"`
- `type="button"`
- A default accessible name of `Submit` unless `endIconButtonProps` supplies `aria-label`

The wrapper does not assume that the button submits a form. Callers should provide the desired `onClick`, `disabled`, and accessibility attributes through `endIconButtonProps`.

## Validation And Accessibility

The component delegates field labeling and error presentation to `FieldWrapper`. For adorned fields, it additionally generates an ID with `useId` when the caller does not provide one, then assigns that ID to both the wrapper's `htmlFor` and the textarea.

Recommended usage patterns are:

- Provide a meaningful `label` for fields that need a visible name.
- Provide an explicit `id` when integrating with external labels, tests, or form libraries.
- Provide `aria-label` or `aria-labelledby` when the visual label is omitted.
- Use `aria-describedby` when additional help text is rendered outside the component.
- Supply an explicit `aria-label` through `endIconButtonProps` when the button's action is not naturally described by `Submit`.
- Use `invalid` and `error` consistently so visual state and assistive-technology messaging agree.

The component does not impose a validation schema. A parent form should determine when a value is invalid and pass the resulting state to the component.

## Loading Behavior

`Textarea` reads the nearest loading scope through `useLoadingScope`. When the scope is active:

1. The field label remains rendered normally.
2. `TextareaSkeleton` renders a `UnifiedSkeleton` using the same box class as a plain textarea.
3. The native textarea remains mounted but is hidden.
4. The native control becomes visible again when the loading scope ends.

Keeping the textarea mounted avoids ref and registration churn in form libraries. It also prevents the loading transition from replacing the underlying control instance.

The skeleton height is determined as follows:

- If `rows` is supplied, `textareaBoxHeight(rows)` determines the height unless caller classes provide a direct sizing strategy.
- If `rows` is omitted and `className` is present, the caller's classes are treated as the sizing source.
- Otherwise, the skeleton uses the default two-row height.

```mermaid
sequenceDiagram
    participant Parent as Parent Form
    participant Field as Textarea
    participant Scope as Loading Scope
    participant Skeleton as Unified Skeleton

    Parent->>Scope: Enter loading state
    Scope-->>Field: Loading scope is active
    Field->>Skeleton: Render sized placeholder
    Field-->>Parent: Keep native textarea mounted but hidden
    Parent->>Scope: Exit loading state
    Scope-->>Field: Loading scope is inactive
    Field->>Skeleton: Remove placeholder
    Field-->>Parent: Reveal native textarea
```

## Data And Event Flow

Ui Textarea does not transform the value. Native textarea attributes and events are forwarded to the browser control, so controlled and uncontrolled patterns are both supported.

```mermaid
flowchart LR
    User["User input"] --> Browser["Native textarea"]
    Browser --> Change["onChange / onInput"]
    Change --> Parent["Parent state or form library"]
    Parent --> Value["value or defaultValue"]
    Value --> Browser
    Parent --> Status["invalid and error props"]
    Status --> Surface["Field styling and message"]
```

For an adorned field, an end-icon button event is independent of textarea value events. The button receives the attributes supplied in `endIconButtonProps`; the component does not call the textarea's change handler or submit the surrounding form automatically.

## Styling And Design-System Integration

The implementation uses shared library primitives and tokens rather than application-specific styles:

- `CONTROL_SIZE.textarea` supplies the base textarea control sizing.
- `cn` merges conditional class names.
- `FieldWrapper` renders labels and error regions.
- `Label` provides the surface wrapper for adorned fields.
- `Button` provides consistent interactive styling for button-style end adornments.
- `UnifiedSkeleton` provides loading visuals.
- `useLoadingScope` coordinates field loading with the surrounding loading boundary.

The plain layout uses a reusable textarea box class with full width, rounded corners, padding, border, and typography. The adorned layout deliberately uses a transparent textarea because the wrapper owns the surface and focus styling.

## Browser Behavior And Compatibility

The adorned layout uses the CSS `field-sizing: content` feature for JavaScript-free growth. The implementation documents support for modern Chrome, Firefox, and Safari versions; older browsers fall back to the natural one-row textarea height. The 160-pixel maximum remains the safety boundary for supported browsers, after which the control scrolls internally.

Because the component uses native textarea behavior, browser handling of selection, IME composition, undo history, keyboard shortcuts, and form participation is preserved.

## Usage Example

The following example shows a controlled plain field and an adorned composer-style field. The example uses the exported component API without assuming any application-specific form or submission service.

```tsx
import { useState } from 'react';
import { Textarea } from '@flamingo-stack/openframe-frontend-core';

export function ExampleForm() {
  const [note, setNote] = useState('');

  return (
    <form>
      <Textarea
        id="internal-note"
        label="Internal note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Add context for the technician"
        rows={4}
        required
      />

      <Textarea
        id="message"
        aria-label="Message"
        startIcon={<button type="button" aria-label="Add context">+</button>}
        endIcon={<span aria-hidden="true">→</span>}
        endIconAsButton
        endIconButtonProps={{
          'aria-label': 'Send message',
          onClick: () => undefined,
        }}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
    </form>
  );
}
```

The example's start button is intentionally supplied by the caller because the module renders start adornments verbatim. In production, use the application's established button or menu-trigger primitive rather than a raw button when one is available.

## Maintenance Guidance

When changing Ui Textarea, preserve these invariants:

- Keep the forwarded ref attached to the native textarea.
- Preserve native textarea attributes and event handlers through the spread props.
- Keep explicit label-to-textarea association in adorned mode.
- Do not make `endIconAsButton` submit the form implicitly; it is explicitly rendered as `type="button"`.
- Keep skeleton and field geometry aligned when changing padding, borders, typography, or row calculations.
- Update both plain and adorned states when changing focus, disabled, invalid, or hover styling.
- Treat caller-supplied adornments as opaque interactive nodes and avoid descendant selectors that override their internal styling.
- Verify loading transitions with both explicit `rows` and caller-provided sizing classes.

## Scope Boundaries

The Ui Textarea module does not own:

- Form submission or server mutations.
- Validation rules, debouncing, or character-count policies.
- Attachment handling, markdown editing, mentions, or slash commands.
- Draft persistence or recovery.
- Application-specific routing or analytics.

Those capabilities should be composed around `Textarea` by the feature module that owns the workflow.
