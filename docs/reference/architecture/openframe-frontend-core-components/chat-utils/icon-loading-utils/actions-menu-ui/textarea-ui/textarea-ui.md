# Textarea Ui

The Textarea Ui module provides the shared multiline text input used by OpenFrame frontend applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact rather than implemented in this repository directly.

The module combines a native textarea with field labels, validation messaging, loading skeletons, optional start and end adornments, and design-system styling. Its main component is `Textarea`; the `textareaBoxHeight` helper calculates the rendered height of a plain textarea skeleton.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library:

- [Textarea source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/textarea.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned frontend dependency: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Purpose And Responsibilities

Textarea Ui standardizes multiline text entry across forms and composer-like interfaces. It is responsible for:

- Rendering a native textarea with the standard OpenFrame control surface.
- Adding an optional label and error message through `FieldWrapper`.
- Deriving invalid styling from either `invalid` or a non-empty `error` value.
- Supporting start and end adornments without placing them outside the field surface.
- Supporting an optional interactive end-icon button with caller-provided button attributes.
- Preserving the input in the DOM while displaying a loading skeleton.
- Providing predictable height calculations for plain textarea loading states.
- Applying responsive sizing, disabled states, focus states, hover states, and resize behavior from the design system.

The component does not own form submission, persistence, validation rules, or the meaning of the entered text. Those concerns remain with the consuming form or composer.

## Architecture Overview

Textarea Ui is a presentation component assembled from browser primitives and shared frontend-core UI utilities. The plain and adorned layouts share the same public component and field wrapper, but place the visual field chrome in different elements.

```mermaid
flowchart TD
    Consumer["OpenFrame Consumer"] --> Textarea["Textarea"]
    Textarea --> FieldWrapper["FieldWrapper"]
    Textarea --> NativeTextarea["Native Textarea"]
    Textarea --> LoadingScope["Loading Scope"]
    Textarea --> Adornments["Optional Adornments"]
    LoadingScope --> Skeleton["Unified Skeleton"]
    Adornments --> Button["Optional End Button"]
    Textarea --> DesignTokens["Component Sizes and Design Tokens"]
```

### Runtime Dependencies

The source imports the following frontend-core building blocks:

| Dependency | Role in Textarea Ui |
| --- | --- |
| React `forwardRef` | Exposes the underlying textarea reference to callers. |
| React `useId` | Supplies a stable fallback ID for an adorned field. |
| `TextareaHTMLAttributes` | Provides native textarea attributes and event handlers. |
| `ButtonHTMLAttributes` | Types extra attributes for an interactive end adornment. |
| `CONTROL_SIZE` | Supplies the base textarea control sizing class. |
| `cn` | Combines conditional class names. |
| `UnifiedSkeleton` | Renders the loading representation. |
| `Button` | Provides the design-system end-icon button variant. |
| `FieldWrapper` | Renders the label and error region around the field. |
| `Label` | Hosts the visual surface for adorned fields and associates it with the textarea. |
| `useLoadingScope` | Indicates that the containing loading scope is active. |

## Public API

### `Textarea`

`Textarea` is a ref-forwarding React component with this public prop model:

```typescript
interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  label?: string;
  labelVariant?: 'default' | 'large';
  error?: string;
  endIcon?: ReactNode;
  endIconAsButton?: boolean;
  endIconButtonProps?: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;
  startIcon?: ReactNode;
  hideBorder?: boolean;
}
```

Because `TextareaProps` extends native textarea attributes, callers can also provide values such as `id`, `name`, `value`, `defaultValue`, `placeholder`, `rows`, `disabled`, `hidden`, `onChange`, `onBlur`, and `aria-*` attributes. The component forwards the remaining native attributes to its textarea element.

#### Prop Behavior

| Prop | Behavior |
| --- | --- |
| `invalid` | Forces error styling even when `error` is absent. |
| `label` | Passes label text to `FieldWrapper`. |
| `labelVariant` | Selects the field label scale; supported values are `default` and `large`. |
| `error` | Passes an error message to `FieldWrapper` and makes the field invalid when the value is truthy. |
| `endIcon` | Adds a right-side adornment and switches the field to the adorned layout. |
| `endIconAsButton` | Wraps `endIcon` in the shared `Button` component. It has an effect only when `endIcon` is present. |
| `endIconButtonProps` | Supplies attributes such as `onClick`, `disabled`, and `aria-label` to the generated end button. Caller class names are merged with the component's alignment classes. |
| `startIcon` | Adds a left-side adornment and switches the field to the adorned layout. The node is rendered as supplied. |
| `hideBorder` | Removes the adorned field's own border, background, and radius so an outer surface can provide the chrome. It is intended for adorned fields. |

### `textareaBoxHeight`

`textareaBoxHeight(rows?: number): string` returns a CSS `calc` expression for the height of a plain textarea box. It models the row line height plus the box chrome:

- Default rows: `2`, matching the browser default when `rows` is not specified.
- Box chrome: `26px`, composed of `12px` top padding, `12px` bottom padding, and two `1px` borders.
- Result shape: `calc(<rows>lh + 26px)`.

For example:

```typescript
textareaBoxHeight();
// "calc(2lh + 26px)"

textareaBoxHeight(5);
// "calc(5lh + 26px)"
```

The helper is used by the loading skeleton for the plain layout. It is not a general-purpose measurement of the adorned layout.

## Layout Modes

Textarea Ui has two rendering modes selected by the presence of `startIcon` or `endIcon`.

```mermaid
flowchart TD
    Start["Textarea Props"] --> Adornment{{"Has Start Or End Icon?"}}
    Adornment -->|"No"| Plain["Plain Layout"]
    Adornment -->|"Yes"| Adorned["Adorned Layout"]
    Plain --> PlainChrome["Textarea Owns Border and Background"]
    Plain --> PlainRows["Caller Rows Control Natural Height"]
    Adorned --> Surface["Label Surface Owns Field Chrome"]
    Adorned --> Inner["Transparent Textarea With Rows One"]
    Adorned --> Grow["Content Sizing With 160px Maximum"]
```

### Plain Layout

When neither adornment is present:

- The native textarea owns the border, background, radius, hover state, focus state, and invalid border.
- `rows` is preserved and determines the textarea's natural number of rows.
- The textarea uses `resize-y`, allowing vertical resizing.
- The `FieldWrapper` surrounds the control and renders the label and error region.
- The base box uses `TEXTAREA_BOX_CLASS`, which includes full width, padding, border radius, border, and the standard textarea control size.

This mode is appropriate for ordinary multiline form fields where the text box is the primary visible surface.

### Adorned Layout

When `startIcon` or `endIcon` is present:

- A `Label` with the `surface` variant becomes the field surface.
- Border, background, radius, focus, hover, and active styles are placed on the wrapper.
- The textarea becomes a transparent, non-resizing flex child.
- The textarea is rendered with `rows={1}` and uses native CSS content sizing where supported.
- The field can grow with content up to `160px`; after that, the textarea scrolls internally.
- The start and end adornments are aligned to the first text line at the bottom of the field.
- `hideBorder` removes the wrapper's card chrome and leaves a transparent inner layout for use inside a separately styled container.

The adorned layout is suitable for message composers, reply fields, and other controls that combine text input with an action or context trigger.

## Adornment Interaction

### Start Adornment

`startIcon` is wrapped in a fixed-height span and rendered verbatim. This lets the caller provide an interactive menu trigger, add button, or other control while retaining ownership of its behavior and styling.

The adorned wrapper receives an explicit `htmlFor` value. This is important because a wrapper label containing a start button could otherwise associate clicks with the first labelable descendant rather than the textarea. The component instead binds the wrapper to the textarea ID.

### End Adornment

A non-button `endIcon` is rendered in a fixed-height span. Its color changes with the field's focus and invalid states.

With `endIconAsButton`, the icon is rendered inside the shared `Button` component with:

- `variant="bare"`
- `data-tone="field"`
- `size="icon-sm"`
- `type="button"`
- A default accessible label of `Submit` when the caller does not provide `aria-label`

The caller can override or extend the generated button attributes with `endIconButtonProps`. The component intentionally omits `children` from that type because the icon remains the button's child.

## Focus And Validation Behavior

Textarea Ui derives its invalid state as follows:

```typescript
const errorSlot = 'error' in allProps;
const isInvalid = invalid || !!error;
```

This produces two related behaviors:

1. A truthy `invalid` or `error` value applies error styling.
2. Passing an `error` property, even when its value is `undefined`, informs `FieldWrapper` that the error slot is part of the field contract.

In the plain layout, focus styling is applied directly to the textarea. In the adorned layout, focus styling is applied to the surface using relational selectors:

- End-only adornments react to focus on any focusable descendant.
- Start adornments narrow the accent condition to `textarea:focus`, preventing a nested context-picker search input from changing the outer field chrome.
- Invalid fields retain the error border while focused.

The component uses `Label` association and the caller's native accessibility attributes, but callers remain responsible for supplying an appropriate label, description, and accessible name when visible text alone is insufficient.

## Loading Behavior

Textarea Ui integrates with `useLoadingScope` to preserve layout during a loading state.

```mermaid
sequenceDiagram
    participant Host as Host Field
    participant Textarea as Textarea Ui
    participant Scope as Loading Scope
    participant Skeleton as Unified Skeleton

    Host->>Textarea: Render with field props
    Textarea->>Scope: Read loading state
    alt Loading scope is active
        Textarea->>Skeleton: Render matching plain box
        Textarea-->>Host: Keep textarea mounted but hidden
    else Loading scope is inactive
        Textarea-->>Host: Show interactive textarea
    end
```

For a plain field, the loading behavior is:

- The label remains rendered through `FieldWrapper`.
- `TextareaSkeleton` is inserted while the scope is active.
- The textarea remains mounted but is hidden, avoiding re-registration when loading ends.
- The skeleton uses the caller's `className` for a caller-sized field when `rows` is undefined and a class is present.
- Otherwise, its inline height is calculated with `textareaBoxHeight(rows)`.

The source describes the loading switch specifically for the plain field box. The adorned branch does not render `TextareaSkeleton` in its content path, so consumers should not assume that the same skeleton geometry is produced for adorned fields.

## Data And Event Flow

Textarea Ui is controlled by its consumer through standard React textarea props. It does not maintain the input value internally.

```mermaid
flowchart LR
    State["Consumer State"] -->|"value or defaultValue"| Input["Native Textarea"]
    User["User Input"] --> Input
    Input -->|"onChange and native events"| Consumer["Consumer Handlers"]
    Consumer --> Validation["Consumer Validation"]
    Validation -->|"invalid or error"| Textarea["Textarea Ui"]
    Textarea --> Surface["Updated Field Surface"]
```

The important boundary is the native textarea. Textarea Ui provides presentation and ref forwarding; the consuming feature decides how to interpret, validate, submit, reset, or persist the value.

## Rendering Process

```mermaid
flowchart TD
    Props["Receive Props"] --> Extract["Extract Layout And State Props"]
    Extract --> Scope["Read Loading Scope"]
    Scope --> Mode{{"Adornment Present?"}}
    Mode -->|"No"| WrapperPlain["Render FieldWrapper"]
    WrapperPlain --> SkeletonCheck{{"Loading Scope Active?"}}
    SkeletonCheck -->|"Yes"| RenderSkeleton["Render Textarea Skeleton"]
    SkeletonCheck -->|"No"| RenderPlain["Render Plain Native Textarea"]
    Mode -->|"Yes"| CreateId["Create Or Reuse Field ID"]
    CreateId --> RenderSurface["Render Label Surface"]
    RenderSurface --> RenderStart["Render Optional Start Adornment"]
    RenderStart --> RenderInner["Render Growing Transparent Textarea"]
    RenderInner --> RenderEnd["Render Optional End Icon Or Button"]
    RenderEnd --> WrapperAdorned["Render FieldWrapper"]
```

## Styling And Sizing Details

The source centralizes the plain box geometry in `TEXTAREA_BOX_CLASS` and uses the same geometry for its skeleton. The visible behavior includes:

- Full-width control sizing.
- Rounded `6px` corners.
- `p-3` padding and a one-pixel border in the plain layout.
- Standard text and placeholder design tokens.
- Accent focus border and error border states.
- Disabled cursor, value, background, and placeholder styles.
- Vertical resizing only in the plain layout.
- Responsive minimum heights for adorned fields: `44px` on mobile and `48px` at the desktop breakpoint.
- A `24px` line height in adorned fields so text and icons remain vertically aligned.
- A `160px` maximum content height for adorned fields before internal scrolling begins.

These classes are implementation details of the shared design system. Consumers should generally customize through the public props and `className`, rather than reproducing the internal class composition.

## Usage Patterns

### Plain Labeled Field

```tsx
<Textarea
  id="notes"
  label="Notes"
  name="notes"
  placeholder="Add notes"
  rows={4}
  value={notes}
  onChange={(event) => setNotes(event.target.value)}
/>
```

### Invalid Field With Error Message

```tsx
<Textarea
  id="description"
  label="Description"
  invalid={hasError}
  error={hasError ? 'Description is required' : undefined}
  value={description}
  onChange={(event) => setDescription(event.target.value)}
/>
```

### Composer With Action Button

```tsx
<Textarea
  id="message"
  startIcon={<AddContextButton />}
  endIcon={<SendIcon />}
  endIconAsButton
  endIconButtonProps={{
    'aria-label': 'Send message',
    onClick: sendMessage,
  }}
  placeholder="Write a message"
  value={message}
  onChange={(event) => setMessage(event.target.value)}
/>
```

### Adorned Field Inside an Outer Surface

```tsx
<div className="rounded-[6px] border border-ods-border bg-ods-card">
  <ComposerContextHeader />
  <Textarea
    hideBorder
    startIcon={<AddContextButton />}
    endIcon={<SendIcon />}
    placeholder="Write a message"
  />
</div>
```

## Integration Guidance

- Use `value` and `onChange` for controlled forms where validation or submission state is managed by the feature.
- Use `defaultValue` when the consumer only needs initial content and native uncontrolled behavior.
- Provide a stable `id` when an adorned field must be referenced by external labels, descriptions, or test selectors. If omitted, the component generates an ID for its adorned layout.
- Supply an explicit `aria-label` through `endIconButtonProps` when the action is not clearly described by `Submit`.
- Pass `disabled` to the textarea for a disabled field; pass it through `endIconButtonProps` as well when the end action must also be disabled.
- Use `hideBorder` only when an outer container visibly owns the field chrome.
- Do not depend on `rows` to size an adorned field: that layout intentionally uses one initial row and content-based growth.
- Keep validation and submission logic outside Textarea Ui.

## Behavior Matrix

| Configuration | Visual owner of border | Height strategy | Resize behavior | Loading skeleton |
| --- | --- | --- | --- | --- |
| No adornments | Native textarea | `rows` and native textarea sizing | Vertical resize enabled | Yes, through the plain branch |
| Start or end adornment | `Label` surface | Content-based growth from one row | No manual resize; internal scroll after `160px` | Not emitted by the adorned content branch |
| Adornment with `hideBorder` | Outer consumer surface | Content-based growth from one row | No manual resize; internal scroll after `160px` | Not emitted by the adorned content branch |
| Plain field with active loading scope | Skeleton during loading | `className` sizing or `textareaBoxHeight(rows)` | Not applicable while skeleton is shown | Yes |

## Maintenance Notes

- Keep `TEXTAREA_BOX_CLASS`, `TEXTAREA_BOX_CHROME_PX`, and `textareaBoxHeight` synchronized. The helper exists so the skeleton models the same box chrome as the plain textarea.
- Preserve the explicit `htmlFor` association in the adorned layout when changing adornment structure. It prevents the start control from becoming the implicit label target.
- Be careful when changing focus selectors. Start-adornment fields intentionally treat textarea focus differently from end-only fields.
- Keep the native textarea mounted during loading unless the loading architecture changes; the current behavior avoids lifecycle churn when the scope ends.
- Changes to this module belong in the OpenFrame OSS Library source and should be consumed here through the pinned frontend-core artifact.

## Summary

Textarea Ui is a ref-forwarding, design-system textarea abstraction with two layout modes. Plain fields preserve native row sizing and place chrome on the textarea. Adorned fields use a label surface, content-based growth, optional interactive controls, and a capped internal scroll area. Labels, validation, loading placeholders, and native textarea behavior are integrated without taking ownership of application state or business logic.
