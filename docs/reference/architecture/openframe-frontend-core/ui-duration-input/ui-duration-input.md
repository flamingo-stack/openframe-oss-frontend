# Ui Duration Input

The Ui Duration Input module provides a reusable segmented control for entering durations in `HH:MM:SS` format. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame frontend application as a client-side React component.

The component keeps the public value simple: callers provide one duration string and receive one duration string through `onChange`. Internally, the control manages three editable segments for hours, minutes, and seconds.

## Module Scope

The Ui Duration Input module contains two public components:

| Component | Role |
| --- | --- |
| `DurationInput` | Renders and manages the segmented duration editor. |
| `DurationInputProps` | Defines the controlled value, change callback, validation state, and styling inputs. |

The implementation is located in the OpenFrame frontend core library:

- [duration-input.tsx source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/duration-input.tsx)

## Architecture Overview

`DurationInput` is a presentation and interaction component. It does not fetch data, persist state, perform navigation, or call an API. The host form owns the canonical duration value, while the component maintains segment-level editing state and emits normalized values.

```mermaid
flowchart LR
    Host["Host form"] -->|"value: HH:MM:SS"| Duration["DurationInput"]
    Duration -->|"onChange(HH:MM:SS)"| Host
    Duration --> Segments["Hours, minutes, seconds"]
    Segments --> Validation["Segment limits"]
    Validation --> Duration
    Duration --> Styling["Shared cn utility and ODS classes"]
```

### Ownership Boundaries

- **Host form:** Stores the submitted or persisted duration and decides when to reset or pre-fill it.
- **DurationInput:** Translates the external string into editable segments, handles keyboard and pointer interactions, clamps values, and formats emitted values.
- **Browser inputs:** Provide focus, selection, numeric input, and keyboard event behavior for each segment.
- **OpenFrame frontend core:** Publishes the component and its props type for use by application modules.

## Public API

### DurationInputProps

`DurationInputProps` has the following contract:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `value` | `string` | Yes | Duration represented as `HH:MM:SS`. |
| `onChange` | `(value: string) => void` | Yes | Receives the composed duration whenever an edit is committed. |
| `invalid` | `boolean` | No | Applies error-border styling when true. |
| `className` | `string` | No | Adds host-provided classes to the outer control. |

The component does not expose separate hour, minute, and second callbacks. Consumers should treat `value` as the single source of truth and use `onChange` to update it.

### Value Contract

The component expects a colon-separated duration and normalizes missing segments to zero during initialization or external synchronization:

| Segment | Display placeholder | Maximum |
| --- | --- | ---: |
| Hours | `HH` | 99 |
| Minutes | `MM` | 59 |
| Seconds | `SS` | 59 |

Values are composed with two-character padding. For example, a segment state equivalent to `1`, `5`, and `9` is emitted as `01:05:09`.

The component is designed for whole seconds. It does not represent fractional seconds, negative durations, or durations longer than `99:59:59`.

## Internal Data Model

The implementation represents the editor state as a fixed three-item tuple:

```typescript
type Segments = [string, string, string]
```

The conversion helpers have focused responsibilities:

- `split(value)` divides the external string at colons and fills absent parts with `00`.
- `pad2(segment)` left-pads a segment to two characters and keeps its final two characters.
- `compose(segments)` pads all three segments and joins them with colons.

The component also keeps `syncedValue`, which records the last external value seen. This lets it recognize a genuine prop change, such as form pre-fill or reset, without repeatedly overwriting active typing.

```mermaid
flowchart TD
    External["External duration string"] --> Split["split into three segments"]
    Split --> State["Local segment state"]
    State --> Edit["User edits one segment"]
    Edit --> Clamp["Apply segment maximum"]
    Clamp --> Compose["compose padded duration"]
    Compose --> Callback["Invoke onChange"]
    Callback --> External
```

## Rendering Structure

The rendered control consists of:

1. An outer `div` that supplies the border, background, spacing, focus-within state, and optional invalid state.
2. Three numeric-mode inputs, one for each duration segment.
3. Two visible colon separators between the inputs.
4. A ref for each input so the component can move focus programmatically.

Each input uses the segment metadata to provide its placeholder and accessible label. The labels are `Hours`, `Minutes`, and `Seconds`, while the placeholders are `HH`, `MM`, and `SS`.

The inputs are visually aligned with centered monospaced text and tabular numerals. When focused, the active segment receives the hover background class, and the outer control receives an accent border through `focus-within`.

## Input and Formatting Flow

```mermaid
sequenceDiagram
    participant User
    participant Segment as DurationInput segment
    participant Component as DurationInput
    participant Form as Host form
    User->>Segment: Type digits
    Segment->>Component: onChange event
    Component->>Component: Keep numeric digits and last two characters
    Component->>Component: Clamp to segment maximum
    Component->>Component: Compose HH:MM:SS
    Component->>Form: Call onChange with normalized value
    Form->>Component: Render updated value
```

### Typing Behavior

When a segment changes, the component:

1. Removes all non-digit characters.
2. Keeps at most the final two digits.
3. Applies the segment-specific maximum when two digits are present.
4. Commits the new tuple and emits the composed value.
5. Advances to the next segment when a complete two-digit value is entered.

Minutes and seconds have an additional early-advance rule. If the first entered digit is between `6` and `9`, that value cannot begin a valid two-digit minute or second, so the component commits it and advances immediately. This prevents the user from waiting for an impossible second digit.

Hours allow values through `99`. Minutes and seconds are limited to `59`, so the control cannot create values such as `00:75:00` through normal editing.

### Blur Behavior

When a segment loses focus, its local value is padded to two characters. This ensures partially entered values become visually consistent without requiring a separate change callback at blur time.

### External Synchronization

The component supports controlled-form workflows such as edit pre-fill and reset:

```mermaid
stateDiagram-v2
    [*] --> Rendered
    Rendered --> Editing: User focuses a segment
    Editing --> Editing: User types or uses arrows
    Rendered --> Resyncing: Parent supplies a different value
    Editing --> Resyncing: Parent supplies a different value
    Resyncing --> Rendered: Split external value into segments
    Editing --> Rendered: Commit local edit and re-render
```

Synchronization is edge-triggered by a changed `value` prop. If the current composed local state already equals the incoming value, the existing segment state is retained. This avoids clobbering in-progress edits and avoids a render-time reset loop when a caller does not immediately adopt `onChange`.

## Keyboard Interaction

The component implements keyboard behavior at the segment level:

| Key | Behavior |
| --- | --- |
| `ArrowUp` | Increments the focused segment and wraps at its maximum. |
| `ArrowDown` | Decrements the focused segment and wraps below zero. |
| `ArrowLeft` | Moves to the previous segment when the caret is at the beginning. |
| `ArrowRight` | Moves to the next segment when the caret is at the end. |
| `Backspace` | From an empty segment, moves to the previous segment. |
| `:` | Moves to the next segment instead of inserting a colon. |

Arrow changes are committed immediately and the updated segment is selected on the next animation frame. Focusing any segment selects its current text, which makes replacement typing predictable.

Clicking the empty space of the outer control focuses the hours segment. This makes the full control behave like one discoverable input while preserving independent segment editing.

## Validation and Limits

There are two layers of validity:

1. **Input normalization:** Non-digits are removed and minute or second values are clamped to `59`.
2. **Visual validation:** The optional `invalid` prop adds the ODS error border classes.

The `invalid` prop does not alter the value or block editing. It is intended for validation owned by the surrounding form, such as a required-field rule or a domain-specific duration constraint.

Because the component limits hours to `99`, minutes to `59`, and seconds to `59`, its representable range is:

```text
00:00:00 through 99:59:59
```

The component does not itself determine whether zero is acceptable, whether a duration is required, or whether a maximum below `99:59:59` applies. Those rules belong to the consuming form.

## Integration Example

A host form can keep the component controlled by storing the emitted value and passing it back as `value`:

```tsx
import { useState } from 'react';
import { DurationInput } from '@flamingo-stack/openframe-frontend-core';

export function DurationField() {
  const [duration, setDuration] = useState('00:05:00');
  const [invalid, setInvalid] = useState(false);

  const handleChange = (nextDuration: string) => {
    setDuration(nextDuration);
    setInvalid(nextDuration === '00:00:00');
  };

  return (
    <DurationInput
      value={duration}
      onChange={handleChange}
      invalid={invalid}
      className="max-w-xs"
    />
  );
}
```

The example demonstrates the intended data flow:

- The parent owns `duration`.
- `DurationInput` emits normalized values.
- The parent applies business validation and passes `invalid` back.
- `className` customizes layout without replacing the component's base styles.

## Styling and Accessibility

The component uses the shared `cn` class-composition utility and ODS design-token classes. Its default presentation includes a full-width, rounded, bordered control with responsive height, card background, and accent focus styling.

Accessibility-relevant behavior includes:

- Each editable segment has an `aria-label` describing its unit.
- Numeric input mode provides an appropriate keypad on supported mobile browsers.
- Focus moves predictably between related segments.
- Focused segment text is selected for quick replacement.
- Invalid styling is applied to the complete control rather than relying on color inside an individual segment.

The component does not add a visible field label, description, or error message. A host form should provide those surrounding semantics when needed, and should associate any external label or error content with the field according to the form's accessibility conventions.

## Dependency and Runtime Placement

The Ui Duration Input module is not implemented in the frontend application repository itself. It is exported by the consumed `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The application renders it as part of its React client bundle because the implementation uses client-side state, refs, event handlers, and browser focus APIs.

```mermaid
flowchart LR
    App["OpenFrame frontend app"] --> Package["openframe-frontend-core package"]
    Package --> Component["DurationInput"]
    Component --> Browser["React client runtime"]
```

The component has no network or persistence dependency. Its only runtime collaboration shown in the implementation is the shared class utility used to combine base, invalid, and caller-provided classes.

## Testing Considerations

Tests or manual verification for this module should cover:

- Initial rendering from a complete `HH:MM:SS` value.
- Missing or partial colon-separated values being represented as zero-filled segments.
- Two-digit entry advancing to the next segment.
- Early advancement for minute and second first digits from `6` through `9`.
- Clamping hours to `99` and minutes or seconds to `59`.
- Arrow increment and decrement, including wraparound.
- Left, right, backspace, and colon navigation.
- Blur padding of one-digit segments.
- Parent-driven pre-fill and reset while editing.
- Preservation of local state when the parent has not yet adopted an emitted value.
- Invalid styling and caller-provided class composition.
- Accessible labels for all three segments.

## Maintenance Notes

When changing this module, preserve the distinction between the local segment state and the external controlled value. The local state exists to support natural segmented editing; the external value is the integration boundary.

Changes to the duration format should be treated as an API change. Consumers currently depend on `HH:MM:SS`, and the component's keyboard navigation, padding, and validation rules all assume exactly three segments. Any new unit or alternate format should be introduced deliberately with corresponding prop, accessibility, and test updates.
