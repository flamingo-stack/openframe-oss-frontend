# Chat Input Length Note

The Chat Input Length Note module provides the near-limit and over-limit feedback displayed beneath a chat composer. It is implemented in the OpenFrame frontend core library and is consumed at runtime by the web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module has two responsibilities:

- `showsLengthNote` decides whether a draft is close enough to its configured maximum that a length indicator should be shown.
- `ChatInputLengthNote` renders the current trimmed character count, the configured maximum, and an accessible over-limit warning when sending is no longer allowed.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in the OpenFrame OSS Frontend application.

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`chat-input-length-note.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-input-length-note.tsx)
- **Consumed by:** OpenFrame OSS Frontend web application
- **Client boundary:** The file is marked with `'use client'`, so the component is intended for client-side rendering and interactive composer updates.

## Architecture Overview

The module is deliberately small: a composer or parent component supplies the already-trimmed draft length and maximum, the visibility helper determines whether the note is relevant, and the React component renders presentation feedback.

```mermaid
flowchart LR
    Composer["Chat composer"] --> Draft["Trimmed draft length"]
    Draft --> Visibility["showsLengthNote"]
    Draft --> Note["ChatInputLengthNote"]
    Limit["Configured maximum"] --> Visibility
    Limit --> Note
    Visibility --> Decision["Near-limit visibility decision"]
    Decision --> Composer["Composer layout"]
    Note --> Feedback["Count and over-limit feedback"]
```

The source file also imports `cn` from the library's utility layer. That helper combines the component's fixed layout classes with an optional caller-provided `className`; styling and class-merging behavior therefore remain outside the module's length policy.

## Public Components And Functions

### `LENGTH_NOTE_FROM`

`LENGTH_NOTE_FROM` is the visibility threshold and is set to `0.9`. A draft is considered near its limit when its length is strictly greater than 90 percent of the maximum.

This means the helper uses the following rule:

```text
show the note when maxLength is defined and length > maxLength * 0.9
```

The strict comparison is significant. A draft exactly at 90 percent does not satisfy the helper, while a draft one character beyond that point does.

### `showsLengthNote`

```typescript
showsLengthNote(length: number, maxLength: number | undefined): maxLength is number
```

The function returns `true` only when both conditions hold:

1. `maxLength` is defined.
2. `length` is greater than `maxLength * 0.9`.

Its TypeScript return type is a type predicate. When the result is `true`, TypeScript can treat `maxLength` as a number in the guarded branch. The helper does not clamp, trim, or otherwise transform the supplied length.

Although the rendered component requires a numeric `maxLength`, the helper accepts `undefined` so a composer can determine visibility before a limit has been loaded or configured.

### `ChatInputLengthNote`

```typescript
ChatInputLengthNote(props: ChatInputLengthNoteProps): JSX.Element
```

The component accepts these props:

| Prop | Type | Purpose |
| --- | --- | --- |
| `length` | `number` | The draft length as it will be sent after trimming. |
| `maxLength` | `number` | The maximum permitted character count. |
| `className` | `string`, optional | Additional classes merged onto the outer note container. |

The component renders a root `div` with the stable test hook `data-testid="chat-input-length-note"`. Its layout aligns the note to the end of the composer, permits the warning to wrap, and keeps the numeric count from shrinking.

## Rendering Behavior

The component derives an `over` state using a strict comparison:

```typescript
const over = length > maxLength;
```

It always renders the formatted count in the form `length / maxLength`. The count uses `toLocaleString('en-US')`, so large values include US-style thousands separators.

| Draft state | Warning sentence | Count color | Accessibility behavior |
| --- | --- | --- | --- |
| Below the near-limit threshold | Not rendered | Secondary text | Count is visible but not a live region. |
| Near the limit, but not over | Not rendered | Secondary text | Count is visible but not a live region. |
| Exactly at the limit | Not rendered | Secondary text | The limit has not been exceeded. |
| Over the limit | `Messages can be up to N characters` | Error text | Warning uses `role="status"`; the count remains outside a live region. |

The component documentation states that sending is refused after the limit is exceeded. The component itself communicates that state; it does not implement send blocking, draft mutation, truncation, or validation side effects.

## Data Flow

The expected input contract is that the parent computes the length of the trimmed draft before passing it to the component. This keeps the displayed value aligned with the text that would actually be submitted.

```mermaid
flowchart TD
    Input["User edits draft"] --> Trim["Trim draft for submission"]
    Trim --> Measure["Measure character length"]
    Measure --> Near["Compare with 90 percent threshold"]
    Measure --> Over["Compare with maximum"]
    Limit["Maximum character count"] --> Near
    Limit --> Over
    Near --> Visibility["Parent decides whether to mount note"]
    Over --> Warning["Component renders status warning"]
    Measure --> Count["Component renders formatted count"]
    Visibility --> Count
    Warning --> User["User understands send constraint"]
    Count --> User
```

The helper and component intentionally have different responsibilities. `showsLengthNote` answers whether a note is worth displaying, while `ChatInputLengthNote` assumes it has been selected for rendering and displays the count even when the draft is not over the limit.

## Interaction And Accessibility

The module's accessibility behavior is focused on the transition into the invalid state:

1. The count is updated as the draft changes, but it is not marked as a live region. This avoids announcing every keystroke.
2. Once `length > maxLength`, the warning paragraph is rendered with `role="status"`.
3. The warning explains the maximum in words rather than relying only on the numeric count.
4. The warning is omitted when the draft is at or below the limit.

```mermaid
flowchart TD
    Draft["Draft length changes"] --> Compare["length > maxLength?"]
    Compare -->|"No"| CountOnly["Render count in secondary text"]
    Compare -->|"Yes"| Status["Render role=status warning"]
    Status --> ErrorCount["Render count in error text"]
    CountOnly --> Quiet["No live announcement for each keystroke"]
    ErrorCount --> Announce["Announce over-limit state"]
```

The implementation does not itself manage focus, keyboard events, submission, or screen-reader announcements beyond the status role on the over-limit sentence. Those concerns remain with the surrounding composer.

## Process Rules And Boundary Conditions

### Visibility Boundary

For a maximum of 10,000 characters, the threshold calculation is `10,000 * 0.9 = 9,000`. Because the comparison is strict, a length of 9,000 does not satisfy `showsLengthNote`; 9,001 does.

### Limit Boundary

The warning uses `length > maxLength`, not `length >= maxLength`. A message exactly equal to the maximum is therefore displayed as valid by this component. A message one character beyond the maximum receives the warning and error styling.

### Undefined Maximum

`showsLengthNote` returns `false` when `maxLength` is `undefined`. `ChatInputLengthNote` cannot render that state because its `maxLength` prop is required and numeric.

### Formatting

Both values are formatted through the same local `formatCount` helper with the `en-US` locale. Formatting is presentation-only; comparisons use the original numeric values.

### Length Semantics

The `length` prop represents the draft length after trimming. The module does not perform trimming itself, so callers must preserve this contract to prevent discrepancies between the displayed count and the submitted message.

## Styling And Extension Points

The root element uses a flex layout with end alignment, a small gap, and the library's `text-h6` typography class. The warning uses error coloring and can grow to fill available space; the count uses tabular numerals and remains fixed-size within the row.

Callers can provide `className` to extend or override the outer container's styling. The component does not expose separate class-name props for the warning or count, and it does not expose a custom formatter or custom warning copy.

## Testing And Maintenance Notes

The stable DOM test hook is `chat-input-length-note`, attached to the root container. Tests and maintenance changes should cover at least these cases:

- `showsLengthNote` with an undefined maximum.
- A length exactly at 90 percent of the maximum.
- A length just above the 90 percent threshold.
- A length exactly equal to the maximum.
- A length above the maximum.
- US locale formatting for values of 1,000 or more.
- Presence of `role="status"` only for the over-limit warning.
- Preservation of a caller-provided `className` on the root container.

When changing the threshold or wording, review both the visual boundary and the accessibility announcement behavior. When changing length computation, update the parent composer contract as well, because this module assumes that the incoming value is already trimmed.

## Runtime Dependencies

The module has a narrow dependency surface:

- React client-component execution, implied by the `'use client'` directive.
- `cn` from the OpenFrame frontend core utility layer for class-name composition.
- No network request, state store, browser API, NATS operation, or persistence mechanism.

```mermaid
flowchart LR
    App["OpenFrame web application"] --> Core["OpenFrame frontend core artifact"]
    Core --> Note["Chat Input Length Note"]
    Note --> Cn["cn class-name utility"]
    Note --> Browser["Client-rendered composer feedback"]
```

The module is consequently presentation-focused and deterministic: for a given `length`, `maxLength`, and optional `className`, it produces the same feedback without external I/O.
