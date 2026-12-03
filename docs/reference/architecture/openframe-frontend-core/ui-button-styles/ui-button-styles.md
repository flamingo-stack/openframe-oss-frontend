# Ui Button Styles

The Ui Button Styles module is the shared styling foundation for buttons and split buttons in OpenFrame. It lives in the `@flamingo-stack/openframe-frontend-core` artifact and centralizes surface colors, interaction states, focus behavior, sizing, icon treatment, split-button dividers, and semantic control kinds.

The module does not render a component and does not manage interaction state. Instead, it exports class strings, lookup tables, and small resolver functions consumed by higher-level button primitives and related controls. Keeping these decisions in one place prevents visually similar controls from drifting apart across the application.

Source: [`button-styles.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/button/button-styles.ts) in `openframe-oss-lib`.

## Purpose and Scope

Ui Button Styles provides four related layers of styling:

- **Surface variants** define the color and state treatment of ordinary buttons, including accent, outline, transparent, destructive, warning, inverted, glyph, link, bare, and overlay surfaces.
- **Size variants** define the button box, padding, typography, and glyph dimensions for regular, compact, icon, inline, wrapped, and media controls.
- **Kinds** define complete interaction patterns for controls that are not ordinary push buttons, such as fields, rows, rails, tabs, segments, chips, cards, cells, and steppers.
- **Shared atoms** provide icon slots, outline borders, split-button divider colors, split glyph sizing, and keyboard focus styling.

A call site should generally select a variant, size, or kind and reserve its local `className` for layout concerns such as width, position, or margins. Color and interaction semantics belong in this module.

## Architectural Position

The module is part of the shared frontend component library rather than the application-specific layer. The consuming application receives the compiled library artifact through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Library["openframe-frontend-core library"]
    Library --> Styles["Ui Button Styles"]
    Styles --> Button["Button primitive"]
    Styles --> SplitButton["SplitButton primitive"]
    Styles --> Controls["Field, row, tab, chip, card, and stepper controls"]
    Styles --> Skeleton["Button skeleton sizing"]
    Styles --> Theme["ODS color and spacing tokens"]
```

The source file imports `INPUT_HEIGHT_CLASS` and `INPUT_RADIUS_CLASS` from the sibling input-style implementation. Those values are used only by the `field` kind so controls drawn as fields share the same height and radius as actual inputs.

## Exported API

### Surface Constants and Functions

| Export | Type | Responsibility |
| --- | --- | --- |
| `buttonSurfaceClasses` | `const` object | Maps a surface variant to Tailwind utility classes for base, hover, active, disabled, and `aria-disabled` states. |
| `ButtonSurfaceVariant` | Type | Union of the keys in `buttonSurfaceClasses`. |
| `buttonIconSlotClass` | Function | Returns icon-slot classes, with special secondary or disabled tones for outline buttons. |
| `outlineBorderClasses` | String | Shared border treatment for outline-like controls. |

`buttonSurfaceClasses` distinguishes native button state selectors from anchor semantics. Native buttons use `disabled:`, while link-like controls use `aria-disabled:` because anchors do not support the native disabled state.

### Size Constants and Types

| Export | Type | Responsibility |
| --- | --- | --- |
| `BUTTON_SIZE_CLASS` | `const` object | Maps a size key to the button box, padding, typography, and glyph utilities. |
| `ButtonSizeKey` | Type | Union of the keys in `BUTTON_SIZE_CLASS`. |
| `splitGlyphSizeClasses` | String | Responsive 16px-to-24px glyph scale for the default split layout. |
| `splitGlyphSizeBySize` | `const` object | Provides split-slot and loading-overlay glyph sizing for `default` and `small` buttons. |
| `splitDividerColorClasses` | `const` object | Maps supported surfaces to the vertical seam color between split-button halves. |

The size map is also intended to be used by button skeletons. This keeps a loading placeholder aligned with the eventual button box instead of duplicating height and padding rules elsewhere.

### Focus and Kind Constants

| Export | Type | Responsibility |
| --- | --- | --- |
| `TAB_FOCUS_CLASS` | String | Gives tabs a focused text and accent-fade treatment without a visible focus ring. |
| `BUTTON_KIND_CLASS` | `const` object | Maps semantic control kinds to complete class strings. |
| `ButtonKind` | Type | Union of the keys in `BUTTON_KIND_CLASS`. |

The kind map contains `field`, `row`, `rail`, `tab`, `segment`, `chip`, `card`, `cell`, and `stepper`.

## Surface Variants

Surface variants are intended for push-button-like controls. They combine ODS colors with native and ARIA-disabled states.

| Variant | Intended use | Distinguishing behavior |
| --- | --- | --- |
| `accent` | Primary action | Accent fill, on-accent text, and accent hover and active colors. |
| `outline` | Secondary bordered action | Card background, primary text, shared outline border, and an optional accent hover fill through `data-tone="accent"`. |
| `transparent` | Quiet surface action | Transparent base with a hover and active background wash. |
| `destructive` | Delete or irreversible action | Error fill with on-accent text and error interaction colors. |
| `warning` | Cautionary action | Warning fill with on-accent text and warning interaction colors. |
| `inverted` | Strong non-accent action on a contrasting surface | Primary text color as the background and page background color as the text. |
| `glyph` | Self-contained glyph over its own visual treatment | No painted surface; useful when the glyph already owns a scrim or badge. |
| `link` | Inline text action or disclosure | Secondary text that becomes accent-colored on hover, with `data-tone` and `data-state` refinements. |
| `bare` | Glyph-only action | No surface, secondary text by default, primary text on hover or focus, and optional danger, error, success, field, expanded, or active tones. |
| `overlay` | Glyph control placed over media | Rounded overlay disc with backdrop blur and accent glyph interaction states. |

### Surface State Attributes

Several variants intentionally read state from attributes rather than requiring call-site color classes:

- `data-state="active"` marks active link or bare-glyph states.
- `data-tone="neutral"` and `data-tone="primary"` refine link hover and text behavior.
- `data-tone="accent"`, `data-tone="danger"`, `data-tone="error"`, `data-tone="success"`, and `data-tone="field"` refine bare-glyph behavior.
- `aria-expanded="true"` keeps an open bare glyph visibly active.
- `group-data-[invalid]` and `group-has-[textarea:focus]` let field adornments reflect their enclosing field state.

This attribute-driven design lets the same style map work with buttons, links, menu triggers, disclosure controls, and field adornments.

## Size System

`BUTTON_SIZE_CLASS` defines the physical footprint of the control. The main keys are:

| Size | Behavior | Typical role |
| --- | --- | --- |
| `default` | Responsive 44px-to-48px height with standard horizontal padding and heading typography. | Primary and secondary actions. |
| `small` | Responsive 24px-to-32px height with compact padding and small control typography. | Dense controls and utility actions. |
| `wrap` | Auto height with no padding. | A hit target around a badge, chip, or thumbnail child. |
| `small-legacy` | Deprecated 40px legacy sizing. | Compatibility while remaining consumers migrate to `small`. |
| `compact` | Fixed 24px pill with normal-weight text and 14px glyphs. | Announcement bars, promo strips, and inline banner actions. |
| `icon` | Responsive 44px-to-48px square with responsive glyph sizing. | Standalone icon actions with a full target. |
| `icon-sm` | Fixed 32px square with a 16px glyph. | Quiet metadata actions such as share or social controls. |
| `icon-inline` | Fixed 20px inline glyph target. | Inline affordances where equivalent information is available elsewhere, such as a tooltip. |
| `icon-glyph` | Fixed 56px glyph and target. | Media play or unmute controls. |

The distinction between `icon-sm` and `icon-inline` is intentional. `icon-sm` is a usable standalone action target, while `icon-inline` is reserved for supplementary affordances and is below the normal target-size floor.

## Semantic Button Kinds

Kinds are complete visual and interaction patterns for controls that have more specialized semantics than a plain push button.

### Field

The `field` kind renders a button as an input-like control. It imports the input height and radius atoms, applies a card background and border, and handles open, selected, invalid, disabled, hover, active, and focus-visible states.

State precedence is explicit:

1. An invalid state uses the error border.
2. The invalid border wins even when the field is open.
3. An open field uses the accent border.
4. A selected field uses an accent border and open-yellow light fill.

### Row

The `row` kind is a full-width list, menu, or navigation row. It defaults to a transparent surface with hover and active fills. `data-tone` supports accent, link, surface, muted, card, and framed selected-row treatments without requiring each consumer to provide color classes.

### Rail

The `rail` kind is for navigation-sidebar entries. It uses pseudo-elements for two separate layers:

- `::after` provides a fading hover wash and an `aria-busy` route-commit wash.
- `::before` provides the active accent bar along the leading edge.

The active state also changes the background, text, and descendant SVG fill to accent colors.

### Tab

The `tab` kind supports horizontally scrollable tab strips. Tabs are secondary by default, become primary on hover or when active, and can opt into the accent fade through `data-emphasis="fade"`. `TAB_FOCUS_CLASS` replaces the usual focus ring with the same readable active-looking treatment used by the tab itself.

### Segment

The `segment` kind is used by segmented controls such as `TabSelector`. An active segment uses a raised surface by default or an accent surface when `data-tone="accent"` is present. Disabled active segments intentionally fall back to a raised surface with secondary text.

### Chip

The `chip` kind represents a pill-shaped choice, filter, quick question, or answer option. It uses a card surface and border, changes the border on hover, and uses an accent border when `aria-pressed="true"` or `data-state="active"` is present.

### Card

The `card` kind makes an entire card or tile one keyboard-accessible click target. It provides the relative positioning, full width, text alignment, rounded shape, and focus ring while leaving the card content responsible for the visual design.

### Cell

The `cell` kind fills the height of a header, chat bar, or card row. It uses `self-stretch` and `min-h-full` rather than `h-full` so the control remains aligned in rows whose height is determined by content. Active and expanded states promote the cell to primary text and an active surface.

### Stepper

The `stepper` kind is a 36px round control for previous, next, pause, or fullscreen actions. It uses a card surface and border, promotes the border and glyph to accent on hover, and fades at disabled carousel boundaries.

## Component Relationships and Rendering Flow

The style module is consumed by rendering primitives. The primitives supply semantic attributes and layout classes; Ui Button Styles supplies the visual contract.

```mermaid
sequenceDiagram
    participant Consumer as "Control consumer"
    participant Primitive as "Button or control primitive"
    participant Styles as "Ui Button Styles"
    participant DOM as "Rendered control"
    Consumer->>Primitive: Select variant, size, or kind
    Primitive->>Styles: Read class map or call resolver
    Styles-->>Primitive: Return ODS utility classes
    Primitive->>DOM: Combine style classes with layout classes
    Consumer->>DOM: Update state attributes
    DOM-->>DOM: CSS variants resolve hover, focus, active, disabled, and ARIA states
```

The module is therefore declarative: changing an attribute such as `data-state="active"`, `aria-expanded="true"`, or `data-invalid` changes the rendered appearance without a second imperative styling path.

## Split-Button Coordination

Split controls have two related layouts:

- A `SplitButton` has two independently clickable targets.
- A `Button` can expose a decorative or secondary `splitIcon` slot while retaining one click target.

The shared split exports keep the two layouts aligned:

```mermaid
flowchart TD
    Surface["Button surface variant"] --> Divider["splitDividerColorClasses"]
    Size["Button size"] --> Glyph["splitGlyphSizeBySize"]
    Glyph --> Main["Main split-button content"]
    Glyph --> Trailing["Trailing split icon slot"]
    Glyph --> Loading["Loading overlay"]
    Divider --> Seam["Vertical split seam"]
    Main --> Aligned["Consistent split layout"]
    Trailing --> Aligned
    Loading --> Aligned
    Seam --> Aligned
```

The default split glyph ramp is 16px below the medium breakpoint and 24px from that breakpoint onward. The `small` split size remains 16px at all breakpoints so adopting the shared default behavior does not silently change the small control design.

Supported split divider mappings are:

| Surface | Divider color |
| --- | --- |
| `accent` | Accent active border |
| `outline` | Standard border |
| `transparent` | Standard border |
| `destructive` | Error active border |
| `warning` | Warning active border |

## Accessibility and Interaction Semantics

Ui Button Styles supports accessible state communication but does not create ARIA attributes itself. Consumers must provide the correct semantic element and state attributes.

- Use a native disabled button when possible so `disabled:` selectors and browser semantics apply.
- Use `aria-disabled` for link-like controls that cannot use the native disabled attribute.
- Use `focus-visible` behavior rather than suppressing keyboard focus globally.
- Use `data-state`, `aria-pressed`, `aria-selected`, `aria-expanded`, `aria-busy`, and `data-invalid` consistently with the control's interaction model.
- Preserve visible focus. Tabs intentionally use a focused text and gradient treatment instead of a ring because rings can be clipped by horizontally scrolling tab strips.
- Treat `icon-inline` as supplementary only. Do not use it as the sole way to perform an action when a larger target is required.
- Keep icon glyphs inheriting `currentColor` unless a glyph intentionally owns its own color. `buttonIconSlotClass` changes only the slot tone for outline buttons and does not override explicitly colored icons.

## Theme and Token Usage

The class maps use ODS semantic tokens rather than hard-coded color values. Common token families include:

- `ods-accent`, `ods-accent-hover`, and `ods-accent-active` for primary actions.
- `ods-text-primary`, `ods-text-secondary`, `ods-text-disabled`, and `ods-text-on-accent` for readable text states.
- `ods-bg-hover`, `ods-bg-active`, `ods-bg-surface`, and `ods-card` for surfaces.
- `ods-border`, `ods-border-hover`, and `ods-border-active` for outlines and seams.
- `ods-error`, `ods-warning`, and their interaction variants for destructive and cautionary actions.
- `ods-focus` for keyboard focus indication.
- System spacing variables for padding and gaps.

Because these are semantic tokens, a theme can change the visual palette without changing the consumers of the module.

## Maintenance Guidance

When extending this module:

1. Prefer a new semantic variant or `data-tone` state over a repeated color string at a call site.
2. Add both `disabled:` and `aria-disabled:` behavior when a surface can be used by buttons and links.
3. Keep state selectors attribute-driven so skeletons and related primitives can reproduce the same state.
4. Reuse size and split maps in loading overlays and skeletons rather than restating dimensions.
5. Preserve the distinction between `transparent`, `glyph`, `bare`, and `overlay`; each intentionally communicates a different visual contract.
6. Use ODS tokens and spacing variables instead of literal palette values.
7. Treat `small-legacy` as a migration alias, not as a new design target.
8. Update the source library and its consumers together when changing a public export or a shared class contract.

## Summary

Ui Button Styles is the single source of truth for button and button-like control styling in OpenFrame's shared frontend library. Its surface maps handle visual emphasis, its size maps keep boxes and glyphs consistent, its kind maps encode specialized interaction patterns, and its split-button helpers prevent responsive and state styling from diverging. The result is a declarative styling system in which semantic attributes select predictable, theme-aware, and accessible visual states.
