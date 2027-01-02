# Button Styles Ui

Button Styles Ui is the shared styling foundation for buttons and button-like controls in OpenFrame. It is implemented by the `button-styles.ts` module in the OpenFrame OSS Library and consumed at runtime through the `@flamingo-stack/openframe-frontend-core` artifact.

The module centralizes surface variants, semantic control kinds, size tokens, focus treatments, icon sizing, outline borders, and split-button divider colors. It does not render a component or manage interaction state. Instead, it returns and exports Tailwind-compatible class strings that button components apply to elements whose state is represented by native attributes or `data-*` attributes.

## Module Location and Ownership

- **Owning library:** OpenFrame OSS Library
- **Source file:** `openframe-frontend-core/src/components/ui/button/button-styles.ts`
- **Consuming artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Verified source:** [Button Styles Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/button/button-styles.ts)

## Purpose and Design Principles

Button Styles Ui keeps visual behavior in one place so that `Button`, `SplitButton`, skeleton buttons, tabs, rows, fields, and other interactive controls do not independently reimplement the design system.

Its design has several important properties:

1. **Styles are semantic.** Consumers select a surface, size, or kind rather than assembling colors at each call site.
2. **State comes from attributes.** Selected, open, invalid, pressed, expanded, and busy states are expressed through attributes such as `data-state`, `aria-expanded`, `aria-pressed`, and `data-invalid`.
3. **Layout remains local.** A consumer may add layout classes such as width, margin, flex positioning, or placement, but a button kind owns its color and interaction treatment.
4. **Native and link-disabled states are both supported.** Real buttons use `disabled:` variants, while links use `aria-disabled:` variants.
5. **Responsive and accessibility constraints are encoded once.** Size variants include hit-target dimensions, icon scales, focus rings, and disabled behavior.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Button or Button-Like Consumer"] --> Surface["buttonSurfaceClasses"]
    Consumer --> Kind["BUTTON_KIND_CLASS"]
    Consumer --> Size["BUTTON_SIZE_CLASS"]
    Consumer --> Focus["TAB_FOCUS_CLASS"]
    Consumer --> Split["Split Layout Helpers"]
    Split --> Glyph["splitGlyphSizeBySize"]
    Split --> Divider["splitDividerColorClasses"]
    Consumer --> Icon["buttonIconSlotClass"]
    Kind --> Input["Input Height and Radius Tokens"]
    Surface --> Tokens["ODS Color Tokens"]
    Kind --> Tokens
    Size --> Tokens
```

The module has three cooperating layers:

- **Surface layer:** broad visual treatments such as accent, outline, transparent, destructive, warning, inverted, glyph, link, bare, and overlay.
- **Kind layer:** complete interaction patterns for fields, rows, rails, tabs, chips, cards, cells, steppers, and segmented controls.
- **Geometry layer:** sizes, icon scales, focus behavior, borders, and split-button seams.

## Exported API

### Surface Constants and Helpers

#### `buttonIconSlotClass`

`buttonIconSlotClass(variant, disabled?)` returns the classes for a leading or trailing icon slot in a labelled button.

- Non-outline variants receive layout classes only: inline flex alignment is preserved and the icon inherits the button label color.
- Outline icons use the secondary text tone when enabled.
- Disabled outline icons use the disabled text tone.
- Icon-only buttons do not use this slot treatment, so their glyph retains the button text color.

#### `buttonSurfaceClasses`

`buttonSurfaceClasses` is a readonly map of surface variants to class strings. Its variants are:

| Variant | Intended use | Main behavior |
| --- | --- | --- |
| `accent` | Primary call to action | Accent fill, on-accent text, accent hover and active states |
| `outline` | Bordered card-surface action | Card fill, primary text, border supplied separately, disabled card treatment |
| `transparent` | Ghost action with a hover surface | Transparent idle state and background hover or active states |
| `destructive` | Irreversible or dangerous action | Error fill and on-accent text |
| `warning` | Warning action | Warning fill and on-accent text |
| `inverted` | Strong action on an already accented surface | Primary-text fill with background-colored text |
| `glyph` | Self-contained glyph with its own visual scrim | No painted button rectangle in any state |
| `link` | Quiet inline text action | Secondary text that becomes accent-colored on hover, with tone overrides |
| `bare` | Bare glyph control | Secondary glyph that brightens or changes tone from semantic attributes |
| `overlay` | Glyph control over media | Circular overlay scrim with blur and accent hover treatment |

The `link` and `bare` variants are attribute-aware. For example, `link` recognizes `data-tone` values such as `neutral`, `primary`, and `accent`, and `data-state="active"`. `bare` recognizes open, active, danger, error, success, and field tones through attributes such as `aria-expanded`, `data-state`, and `data-tone`.

#### `outlineBorderClasses`

`outlineBorderClasses` supplies the shared outline border and its hover, active, disabled, and `aria-disabled` states. It is intentionally separate from `buttonSurfaceClasses` so an outline surface can be paired with the same border behavior across button layouts.

#### `splitDividerColorClasses`

`splitDividerColorClasses` maps split-button surface variants to the vertical seam color between the main action and its icon half. The supported mappings are:

- `accent` to the active accent border
- `outline` and `transparent` to the standard border
- `destructive` to the active error border
- `warning` to the active warning border

### Size Constants

#### `BUTTON_SIZE_CLASS`

`BUTTON_SIZE_CLASS` defines the complete button box for each supported size. It controls height, padding, label typography, and where appropriate, glyph dimensions.

| Size | Intended use | Key geometry |
| --- | --- | --- |
| `default` | Standard button | 44px base height, 48px from the medium breakpoint, medium horizontal padding |
| `medium` | Quieter equal-choice buttons | 44px base height, 40px from the medium breakpoint, smaller label at the larger breakpoint |
| `small` | Compact control | 24px base height and 32px from the medium breakpoint |
| `wrap` | Child-sized affordance | Automatic height and no padding; the child supplies the visual box |
| `small-legacy` | Temporary compatibility alias | Legacy 40px treatment; deprecated and intended for migration |
| `compact` | Slim banners and announcement strips | Fixed 24px height, normal-weight label, 14px glyph |
| `icon` | Standard icon-only action | Square 44px base and 48px medium-breakpoint target with responsive glyph sizing |
| `icon-sm` | Quiet metadata icon action | Fixed 32px square with a 16px glyph |
| `icon-md` | Larger bordered icon action | Fixed 40px square |
| `icon-inline` | Inline informational glyph | 20px square and 14px glyph; intentionally below the general target floor because information is available elsewhere |
| `icon-glyph` | Large media glyph | 56px square with a 56px glyph |

`BUTTON_SIZE_CLASS` is also used by `InteractiveSkeleton.Button` so loading placeholders preserve the same button box as the eventual control.

#### `splitGlyphSizeClasses` and `splitGlyphSizeBySize`

`splitGlyphSizeClasses` establishes a responsive split-layout glyph scale of 16px below the medium breakpoint and 24px from that breakpoint onward. `splitGlyphSizeBySize` provides the `default` scale and a smaller fixed 16px scale for `small` buttons.

The split glyph map is separate from ordinary button glyph sizing because a loading overlay can sit outside the split slots and therefore cannot inherit their sizing rules. `SplitButton` retains its own `small` ramp, while the default split behavior is shared.

### Focus Constants

#### `TAB_FOCUS_CLASS`

`TAB_FOCUS_CLASS` gives tabs a gradient-based keyboard focus treatment rather than a ring. It removes the standard focus ring and uses primary text plus a subtle accent gradient. This prevents focus decoration from being clipped in horizontally scrolling tab strips and avoids a ring appearing after ordinary tab activation.

#### Focus behavior in button kinds

Other kinds use either `KIND_FOCUS` or `KIND_FOCUS_INSET` internally:

- `KIND_FOCUS` applies a visible two-pixel focus ring.
- `KIND_FOCUS_INSET` applies the same ring inside the control's boundary.
- `TAB_FOCUS_CLASS` is specialized for tab controls.

These helpers are implementation details rather than public exports, but they explain why focus behavior is consistent across the exported kinds.

### Kind Constants

#### `BUTTON_KIND_CLASS`

`BUTTON_KIND_CLASS` describes controls whose entire box and state behavior are owned by a semantic kind. Its keys are:

| Kind | Control pattern | Primary state attributes |
| --- | --- | --- |
| `field` | Date picker, searchable select, or popup trigger drawn as a field | `data-state="open"`, `aria-expanded`, `aria-selected`, `data-invalid` |
| `row` | Full-width list, menu, or navigation row | `data-state="active"`, `data-tone` |
| `rail` | Navigation rail entry | `data-state="active"`, `aria-busy` |
| `tab` | Horizontal tab-strip trigger | `data-state="active"`, `data-emphasis="fade"` |
| `tabRow` | Full-width vertical tab-list row | `data-state="active"` |
| `segment` | Segmented-control option | `data-state="active"`, `data-tone="accent"` |
| `chip` | Pill-shaped filter, quick question, or answer option | `aria-pressed`, `data-state="active"`, `data-tone="accent"` |
| `card` | Whole-card or tile click target | Native focus state |
| `cell` | Header or card-row cell | `data-state="active"`, `aria-expanded` |
| `stepper` | Circular previous or next control | Native disabled and focus state |

#### Field

The `field` kind builds a full-width input-like control using shared input height and radius tokens. It supports open, selected, invalid, disabled, hover, active, and focus states. Invalid styling takes precedence over open styling, so an invalid field remains error-colored even when its popup is open.

#### Row

The `row` kind is the general-purpose full-width interactive row. Its default active state uses the hover surface. `data-tone` supplies specialized row presentations:

- `accent` for an accent-secondary selected row
- `link` for an accent-text navigation row with no selected surface
- `surface` for a raised selected option
- `muted` for a border-gray selected row
- `card` for a bordered card-like row
- `inline` for a compact text-only thread or command row
- `framed` for card rows with an accent selected border

#### Rail

The `rail` kind uses pseudo-elements for a hover wash and the active leading accent bar. Active entries use the light accent surface, accent text, accent glyphs, and an accent bar. `aria-busy="true"` preserves the hover wash while a route is committing without making the entry appear selected.

#### Tabs and Segments

`tab` and `tabRow` provide secondary text until hover or activation. The optional `data-emphasis="fade"` attribute adds an accent gradient to the active or hovered horizontal tab. `segment` uses a raised surface for the selected segment, with an accent-filled alternative when `data-tone="accent"` is present.

Disabled selected segments intentionally retain the raised surface but use secondary text, including when the accent tone was requested.

#### Chip

The `chip` kind is a compact bordered pill. Hover changes both border and background, while `aria-pressed="true"` or `data-state="active"` changes the border to the accent color. Its icon is constrained to a 16px square.

#### Card, Cell, and Stepper

- `card` makes an entire tile a focusable, full-width click target without imposing the tile's content styling.
- `cell` stretches to the height of its parent bar and uses active and expanded states for pressed navigation behavior.
- `stepper` creates a 36px circular control with a 1.5px border and accent hover treatment. Disabled controls are faded without changing their border or text to an active state.

## State Model

Button Styles Ui separates state sources according to the semantics of the host element.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Hovered: pointer enters
    Hovered --> Active: pointer presses
    Active --> Hovered: pointer released
    Idle --> Focused: keyboard focus
    Focused --> Idle: focus leaves
    Idle --> Disabled: disabled or aria-disabled
    Idle --> Selected: data-state active or aria-pressed
    Idle --> Open: aria-expanded true or data-state open
    Idle --> Invalid: data-invalid
    Selected --> Focused: keyboard focus
    Open --> Invalid: validation fails
    Invalid --> Open: field remains open
```

The visual priority is encoded directly in the class order and attribute selectors. Examples include:

- An invalid field overrides its open border.
- An active link remains accent-colored.
- A selected row may use a `data-tone` override instead of the default active surface.
- An expanded bare glyph remains visually lit.
- Disabled and `aria-disabled` controls are dimmed without relying on a browser-only `:disabled` selector.

## Button and Split-Button Composition

The intended composition is to choose one surface and, when applicable, one size and one kind. Split-button layouts additionally consume the seam and glyph helpers.

```mermaid
flowchart LR
    Surface["Surface Variant"] --> MainHalf["Main Action Half"]
    Surface --> Divider["Divider Color"]
    Size["Button Size"] --> MainHalf
    Size --> GlyphScale["Split Glyph Scale"]
    GlyphScale --> IconHalf["Icon Half"]
    Loading["Loading Overlay"] --> GlyphScale
    MainHalf --> ButtonBox["Composed Split Button"]
    IconHalf --> ButtonBox
    Divider --> ButtonBox
```

A normal button reads its surface, size, and optional icon-slot classes. A split button additionally reads the divider color and the size-specific split glyph scale. Keeping these values centralized prevents a split action rendered through `Button` from drifting away from the equivalent action rendered through `SplitButton`.

## Usage Guidance

When integrating Button Styles Ui into a new control:

1. Choose the semantic `BUTTON_KIND_CLASS` entry that matches the interaction pattern.
2. Choose a `buttonSurfaceClasses` variant for a plain button surface, or use a kind when the control owns a complete box.
3. Apply a `BUTTON_SIZE_CLASS` entry only when the control should own its dimensions.
4. Set semantic state attributes on the interactive element instead of adding ad hoc color classes.
5. Use `outlineBorderClasses` for outline borders and the split helpers for split layouts.
6. Add only layout-specific classes at the call site.
7. Preserve both native `disabled` and link-compatible `aria-disabled` behavior where the host can be either a button or a link.

A conceptual composition looks like this:

```typescript
const classes = [
  buttonSurfaceClasses.outline,
  outlineBorderClasses,
  BUTTON_SIZE_CLASS.default,
  buttonIconSlotClass('outline', false),
].join(' ')
```

The exact import path should follow the public exports of the installed `@flamingo-stack/openframe-frontend-core` version. The source module is maintained in the OpenFrame OSS Library rather than in this frontend repository.

## Dependency Relationship

Button Styles Ui imports `INPUT_HEIGHT_CLASS` and `INPUT_RADIUS_CLASS` from the sibling input-style implementation in the OpenFrame OSS Library. This dependency is used only by the `field` kind, allowing field-like buttons to share dimensions and corner treatment with input controls.

The rest of the module depends on ODS utility and color tokens through Tailwind class names. It does not fetch data, subscribe to NATS, access browser storage, or perform asynchronous work.

```mermaid
flowchart TD
    ButtonStyles["Button Styles Ui"] --> InputStyles["Input Style Tokens"]
    ButtonStyles --> Tailwind["Tailwind Utility Classes"]
    Tailwind --> OdsTokens["ODS Color and Spacing Tokens"]
    ButtonStyles --> Button["Button Component"]
    ButtonStyles --> SplitButton["SplitButton Component"]
    ButtonStyles --> Skeleton["Interactive Button Skeleton"]
    ButtonStyles --> Tabs["Tabs and Segmented Controls"]
    ButtonStyles --> Rows["Rows, Rails, Fields, and Chips"]
```

## Accessibility and Interaction Considerations

- Use native buttons for actions whenever possible so keyboard, disabled, and form behavior remain available.
- Use `aria-disabled` when a link must look disabled, because anchors do not support the native `disabled` state.
- Use `aria-pressed` for toggle-like chips and glyph controls when the control represents a pressed state.
- Use `aria-expanded` for popup triggers and open bare glyph controls.
- Keep `data-invalid` on the field control or its documented host so error styling can override open styling.
- Do not use `icon-inline` for an action whose only discoverability or information is the glyph. That size is intentionally reserved for inline affordances with an alternate accessible description or mirrored information.
- Preserve the focus treatment selected by the semantic kind. The tab focus treatment is intentionally different from a standard ring because tab strips may scroll or clip their edges.

## Maintenance Notes

- `small-legacy` is a compatibility alias and should be migrated before removal.
- Do not add a new call-site color override when a new semantic `data-tone` or state rule belongs in the shared map.
- Keep split-button glyph sizing synchronized between the button slots and loading overlay.
- Treat `glyph` and `transparent` as distinct variants: `glyph` avoids all painted hover and active surfaces, while `transparent` intentionally supplies a hover surface.
- Keep the `field` kind aligned with the shared input height and radius tokens rather than duplicating those values.
- When changing a state selector, verify both native button and link-compatible disabled behavior.

## Summary

Button Styles Ui is a declarative styling layer for the OpenFrame interaction system. Its exports give button consumers a stable vocabulary for surfaces, sizes, semantic kinds, focus behavior, icon treatment, and split-button geometry. By deriving visual states from accessibility and data attributes, the module keeps controls consistent while allowing consumers to vary layout without duplicating design-system rules.
