# Chip Styles And Action Class

## Overview

The Chip Styles And Action Class module provides the shared visual contract for compact chat-adjacent controls in `@flamingo-stack/openframe-frontend-core`. It centralizes two related concerns:

- `chatChipClass`, a class-name generator for citation chips, inline entity-card pills, search-result rows, and card tracking strips.
- `CHIP_ACTION_BUTTON_CLASS`, a reusable CSS class string for compact action buttons such as Recent, Search, Find, and Display controls.

The module is implemented in the upstream OpenFrame OSS Library and is consumed at runtime by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package. The module contains two source files and has no child sub-modules in the supplied module tree.

## Architecture Overview

The module separates configurable chip styling from a fixed action-button style. Both outputs use OpenFrame Design System tokens and Tailwind utility classes, allowing related chat surfaces to remain visually consistent without duplicating long class lists.

```mermaid
flowchart LR
    Consumer["Chat UI Consumers"] --> ChipAPI["chatChipClass"]
    Consumer --> ActionAPI["CHIP_ACTION_BUTTON_CLASS"]
    ChipAPI --> Options["ChipClassOptions"]
    Options --> Tone["Tone Selection"]
    Options --> Density["Density Selection"]
    Options --> Extra["Optional Extra Classes"]
    Tone --> ChipOutput["Shared Chip Class String"]
    Density --> ChipOutput
    Extra --> ChipOutput
    ActionAPI --> ActionOutput["Shared Action Button Class String"]
    ChipOutput --> Tokens["ODS Color And Focus Tokens"]
    ActionOutput --> Tokens
```

## Responsibilities

### Shared Chip Styling

`chatChipClass` produces a class string with common layout, typography, border, hover, transition, and alignment behavior. Its options vary the resting text tone, visual density, and optional caller-supplied classes.

The function intentionally keeps the three densities in one family:

- `chip` is the compact inline-pill form and is the default.
- `list-row` increases padding and typography for search dropdown rows and their larger touch target.
- `card-row` keeps compact sizing but removes the frame so content can sit beneath a card without adding another visual container.

### Compact Action Button Styling

`CHIP_ACTION_BUTTON_CLASS` is a fixed class string for tertiary action buttons inside chip interfaces. It is shared by the empty-state chip action row and the inline Display popover's submit and cancel buttons, ensuring those controls remain byte-equivalent rather than accumulating independent Tailwind chains.

## Component Reference

### `ChipClassOptions`

Source: [`chip-styles.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chip-styles.ts)

`ChipClassOptions` defines the input contract for `chatChipClass`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `tone` | `'primary' \| 'secondary'` | Required | Selects the resting text color. `primary` treats the chip as sentence content; `secondary` treats it as muted metadata or a citation. |
| `density` | `'chip' \| 'list-row' \| 'card-row'` | `'chip'` | Selects padding, typography, and framing behavior. |
| `extra` | `string` | None | Appends caller-provided classes verbatim, such as `cursor-pointer`. |

The interface is intentionally small: callers choose semantic tone and density instead of rebuilding the styling policy themselves.

### `chatChipClass`

Source: [`chip-styles.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chip-styles.ts)

Signature:

```typescript
function chatChipClass(options: ChipClassOptions): string
```

The generated result always includes:

- `inline-flex items-center` for compact horizontal content alignment.
- A density-specific size, padding, and gap selection.
- A tone-specific resting text token.
- Accent-colored hover text and borders.
- `transition-colors` for interaction feedback.
- `align-baseline` for inline placement alongside prose.

For `chip` and `list-row`, the result also includes the framed treatment `bg-ods-card border border-ods-border rounded`. For `card-row`, the frame is omitted while the shared hover and transition semantics remain active.

#### Density Behavior

| Density | Size Classes | Frame | Intended Surface |
| --- | --- | --- | --- |
| `chip` | `px-2 py-0.5 text-h6 gap-1.5` | Card background, border, and rounded corners | Citation chips and inline record links |
| `list-row` | `px-3 py-2 text-sm gap-2` | Card background, border, and rounded corners | Search-bar dropdown rows |
| `card-row` | `px-2 py-1 text-h6 gap-1.5` | No background, border, or card frame | Tracking strips beneath a card frame |

#### Tone Behavior

- `primary` adds `text-ods-text-primary`, making the chip read as part of the main sentence or subject matter.
- `secondary` adds `text-ods-text-secondary`, making the chip read as supporting metadata or a citation.
- Both tones share `hover:text-ods-accent`, so interaction provides the same emphasis regardless of resting tone.

#### Usage Example

```typescript
import { chatChipClass } from '@flamingo-stack/openframe-frontend-core'

const citationClass = chatChipClass({
  tone: 'secondary',
})

const searchRowClass = chatChipClass({
  tone: 'primary',
  density: 'list-row',
  extra: 'cursor-pointer',
})

const trackingStripClass = chatChipClass({
  tone: 'secondary',
  density: 'card-row',
})
```

`extra` is appended after the generated classes. Consumers should use it for behavior-specific additions, not to replace the shared visual contract.

### `CHIP_ACTION_BUTTON_CLASS`

Source: [`chip-action-class.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chip-action-class.ts)

`CHIP_ACTION_BUTTON_CLASS` is a string constant rather than a function because all supported chip-density action buttons share the same visual treatment.

The class string provides:

- `text-h6` typography for an intentionally compact control.
- Secondary resting text with primary hover text.
- A transparent resting background and card-hover background on hover.
- A standard ODS border and rounded medium shape.
- Tight `px-2 py-1` padding.
- Color transition animation.
- A visible two-pixel focus ring using the ODS focus token.
- No default outline, while preserving keyboard-visible focus feedback.

The sizing is deliberately below the UI-Kit small-button range. These controls belong to a tertiary action row inside an empty-state chip card, not to a standard button toolbar.

#### Usage Example

```typescript
import { CHIP_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core'

const recentButtonProps = {
  className: CHIP_ACTION_BUTTON_CLASS,
}
```

The same constant should be used for equivalent chip action controls, including the Display popover's submit and cancel actions, so visual changes are made in one place.

## Styling And Interaction Flow

```mermaid
flowchart TD
    Start["Caller Chooses Surface"] --> Kind{"Chip Or Action Button?"}
    Kind -->|"Chip"| ChipInputs["Provide Tone And Optional Density"]
    ChipInputs --> Build["chatChipClass Builds Shared Classes"]
    Build --> DensityCheck{"Card Row Density?"}
    DensityCheck -->|"Yes"| NoFrame["Use No-Frame Card Row"]
    DensityCheck -->|"No"| Framed["Use Card Background And Border"]
    NoFrame --> Hover["Apply Shared Hover And Transition"]
    Framed --> Hover
    Kind -->|"Action Button"| Fixed["Use CHIP_ACTION_BUTTON_CLASS"]
    Fixed --> Focus["Apply Hover And Keyboard Focus Ring"]
    Hover --> Render["Render Compact Chat Control"]
    Focus --> Render
```

## Design Invariants

1. **One visual family:** Chips, search rows, and card rows share accent hover behavior and transition semantics.
2. **Semantic resting tone:** The caller identifies whether content is primary or supporting metadata through `tone` rather than hand-selecting color utilities.
3. **Density is explicit:** Size and framing are selected through `density`, keeping touch-target changes discoverable and consistent.
4. **Card rows remain unframed:** `card-row` is the only density that removes the card background and border.
5. **Action buttons are centrally defined:** Consumers should reuse `CHIP_ACTION_BUTTON_CLASS` instead of creating per-call equivalents.
6. **Focus remains visible:** Action buttons remove the browser default outline but add an ODS focus ring for keyboard accessibility.
7. **ODS tokens are preserved:** The module references semantic ODS classes such as `text-ods-text-primary`, `border-ods-border`, and `ring-ods-focus` rather than hard-coded colors.

## Integration Notes

The module belongs to the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, which this repository consumes at the pinned package URL recorded by the repository ecosystem metadata. The source implementation and its owning repository are therefore external to the local frontend repository.

When changing this module, maintain compatibility with all three chip surfaces and the empty-state and Display action-button surfaces described above. A change to shared classes can affect citations, inline entity links, search result rows, card tracking strips, and chip action controls simultaneously.

## Source Files

- [`chip-styles.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chip-styles.ts)
- [`chip-action-class.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chip-action-class.ts)
