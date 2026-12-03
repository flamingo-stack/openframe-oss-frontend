# Chat Quick Action Chip

The Chat Quick Action Chip module provides the shared, declarative chip primitive used to present suggested actions across chat empty states, quick-action walls, marquee strips, and task-oriented surfaces. It combines a consistent `Tag` visual treatment with optional interaction, icon resolution, configurable accents, classification lozenges, selected states, and layout-stable loading placeholders.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the OpenFrame OSS Library:

[View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/quick-action-chip.tsx)

## Purpose And Scope

Chat Quick Action Chip centralizes the presentation and prop plumbing for a single quick action. It is deliberately presentation-focused:

- It does not own a theme registry or decide agent and category colors.
- It accepts either a declarative icon specification or an already-rendered React node.
- It can render as an interactive button or a decorative, non-focusable tag.
- It maps stable chip data into the component props expected by the rendering primitive.
- It renders a skeleton using the same `Tag` geometry as the loaded chip.

The consuming surface owns the action's meaning and behavior, including the `onSelect`, hover, focus, and theme callbacks.

## Module Architecture

```mermaid
flowchart TD
    Data["Quick Action Chip Data"] --> Mapper["QuickActionChipFromData"]
    Mapper --> Chip["QuickActionChipButton"]
    Chip --> Loading["Loading Scope"]
    Loading --> Skeleton["QuickActionChipSkeleton"]
    Chip --> Icon["renderQuickActionIcon"]
    Icon --> Entity["EntityIcon"]
    Chip --> Tag["Tag"]
    Chip --> Button["Button"]
    Theme["Theme And Lozenge Specs"] --> Mapper
    Theme --> Chip
    Wall["Quick Action Wall, Row, Or Marquee"] --> Data
```

The primary runtime path is:

1. A consuming surface creates a `QuickActionChip` data object or directly supplies button props.
2. `QuickActionChipFromData` applies per-chip values and optional wall defaults.
3. `QuickActionChipButton` resolves loading, icon, lozenge, variant, size, and interaction behavior.
4. `EntityIcon` renders declarative icon specifications; pre-rendered nodes pass through unchanged.
5. `Tag` renders the visual chip anatomy, optionally inside a `Button`.

## Core Components And Utilities

### QuickActionChipButton

`QuickActionChipButton` is the main rendering component. It supports three visual variants:

- `primary`: an accent-colored action chip.
- `outline`: a bordered chip and the default.
- `question`: a sentence-style bordered chip that preserves the label's written casing.

It also supports `selected`, which replaces the regular variant with a selected skin. `selectedAccent="cyan"` chooses the cyan selected treatment; other values use the default pink selected treatment.

When `interactive` is true, the component renders a `Button` containing a `Tag`. When `interactive` is false, it renders the `Tag` directly, which is appropriate for decorative copies such as marquee clones or table cells.

Interaction callbacks are intentionally thin adapters:

- `onSelect` is passed to the button's click handler.
- `onHoverStart` is invoked on mouse enter and keyboard focus.
- `onHoverEnd` is invoked on mouse leave and keyboard blur.
- `aria-pressed` is present when the chip is selected.

### QuickActionChipFromData

`QuickActionChipFromData` is the standard data-to-view adapter. It maps a `QuickActionChip` object to `QuickActionChipButton` without duplicating prop plumbing across chat surfaces.

It supports wall-level defaults:

- `defaultTheme` supplies a theme when the chip does not define one.
- `defaultLozenge` supplies a lozenge request when the chip does not define one.
- `interactive={false}` selects the decorative tag form.
- `size`, `wrap`, `className`, and `data-*` markers are forwarded for layout and loading behavior.

A chip's explicit theme takes precedence over `defaultTheme`. Similarly, an explicit `lozenge` value takes precedence over the wall default.

### QuickActionChip

`QuickActionChip` is the declarative data shape shared by quick-action surfaces. Its `id` provides a stable React key and menu-item identity, while `label`, `icon`, theme, state, and callbacks describe the chip's content and behavior.

The data shape intentionally omits layout-only properties such as `size` and `wrap`; those are controlled by the containing row, wall, or marquee.

### QuickActionIconSpec

`QuickActionIconSpec` extends the entity icon data shape with an optional `accent` and `size`.

Two icon forms are supported:

1. **Agent format**: `{ name: 'fae' }` or `{ name: 'mingo' }`. `EntityIcon` resolves the packaged agent mark, whose own colors are retained.
2. **Configuration format**: an object containing fields such as `name`, `url`, `props`, and `accent`. This form supports admin-configured glyphs and images.

`isQuickActionIconSpec` distinguishes a plain icon specification from a React node. Plain objects that are not arrays or valid React elements are treated as specifications. Strings, elements, fragments, and arrays remain React nodes and are returned unchanged.

### QuickActionThemeSpec

`QuickActionThemeSpec` supplies caller-owned presentation policy:

- `accent` determines the chip icon tint when the icon does not already specify one.
- `lozenge` optionally defines the classification affix rendered before the label.

The library does not provide a global theme registry. Consumers define themes for their product context, which permits mixed action sets such as interleaved IT and security actions.

### QuickActionChipLozenge

A `QuickActionChipLozenge` is a compact leading label rendered inside the chip. It contains a `label` and optional `className`. The class controls the lozenge's text color, while the component derives a translucent background from `currentColor`.

Passing `lozenge={true}` selects `theme.lozenge`. Passing a lozenge object uses that object directly. Passing `false` suppresses the lozenge.

### Accent Utilities

`accentFromIdentityIcon` reads an admin-configured `color` from an identity icon's `props` object. It returns the configured CSS color only when it is a non-empty string.

`quickActionAccentTint` converts an accent into rendering instructions:

| Accent form | Rendering behavior |
| --- | --- |
| `pink` | Applies `text-ods-flamingo-pink`. |
| `cyan` | Applies `text-ods-flamingo-cyan`. |
| `grey` | Applies `text-ods-text-panel-secondary`. |
| Any other string | Passes the value as a CSS `color`. |
| Missing accent | Leaves the glyph's inherited text color unchanged. |

An explicit `icon.props.color` wins over the accent because icon properties are applied after the computed color. This makes per-action configuration more specific than a theme or named token.

## Icon Resolution Flow

```mermaid
flowchart LR
    Input["Icon Prop"] --> SpecCheck{"Quick Action Icon Spec?"}
    SpecCheck -->|"No"| Node["Use React Node As Is"]
    SpecCheck -->|"Yes"| EmptyCheck{"Name Or URL Present?"}
    EmptyCheck -->|"No"| None["Render No Icon"]
    EmptyCheck -->|"Yes"| Tint["Resolve Accent Tint"]
    Tint --> Props["Merge Tint And Explicit Icon Props"]
    Props --> Entity["Render Through EntityIcon"]
```

`renderQuickActionIcon` is the boundary between declarative data and React content. It returns `undefined` for an empty specification, preserves React nodes exactly, and sends valid specifications through `EntityIcon` with a default size of 16 pixels unless the specification provides another size.

The `accent` behavior differs by icon type. Agent marks use their packaged colors and ignore the chip accent. Registry glyphs use a named text class or a CSS color so that glyphs drawing with `currentColor` receive the requested tint.

## Loading And Skeleton Behavior

The chip has two loading inputs:

- `loading={true}` explicitly marks the chip as loading.
- An active `useLoadingScope` also marks it as loading.

Either condition switches the loaded component to `QuickActionChipSkeleton`. The skeleton uses the real `Tag` component rather than a separate approximation, preserving the loaded chip's height, padding, border, radius, and icon slot.

Skeleton slots include:

- An optional icon placeholder.
- An optional lozenge placeholder.
- A label bar whose width is controlled by `labelCh`, measured in `ch` units.
- The loaded chip's `size` and question-style geometry.
- `data-*` loading markers through `loadingItemProps`.

This design prevents layout jumps when quick actions stream into chat surfaces. Consumers should use the same `size`, `variant`, icon presence, and lozenge presence for the loading and loaded forms.

```mermaid
sequenceDiagram
    participant Surface as Quick Action Surface
    participant Chip as QuickActionChipButton
    participant Scope as Loading Scope
    participant Skeleton as Chip Skeleton
    participant Tag as Tag
    Surface->>Chip: Render props and data markers
    Chip->>Scope: Read loading state
    alt Loading is active
        Scope-->>Chip: Loading
        Chip->>Skeleton: Render matching placeholder
        Skeleton->>Tag: Render real Tag geometry
    else Loading is inactive
        Scope-->>Chip: Ready
        Chip->>Tag: Render label, icon, and state
    end
```

## Label And Layout Behavior

`composeChipLabel` combines the optional lozenge and the main label into one label node. The lozenge is placed at the leading edge and receives a small optical vertical offset so it aligns with the chip's uppercase text.

The `wrap` property is intended for stacked chips whose task names should occupy multiple lines. Without wrapping, ordinary row chips remain single-line and shrink-to-content. Question chips and wrapped chips are constrained by `max-w-full` so long text can shrink within a narrow layout.

The `compact` size receives an additional flex treatment when interactive, keeping the button's line box aligned with the compact tag height.

## Process Flow For A Selection

```mermaid
flowchart TD
    Start["User Focuses Or Clicks Chip"] --> Preview["Optional Hover Or Focus Callback"]
    Preview --> Click{"Clicked?"}
    Click -->|"No"| End["Restore Or Keep Surface State"]
    Click -->|"Yes"| Select["Invoke onSelect"]
    Select --> Consumer["Consumer Updates Chat Or Selection State"]
    Consumer --> End
```

The module does not submit prompts, mutate chat state, or navigate on its own. The consuming surface decides what `onSelect` means. This keeps the same chip primitive usable for prompt insertion, assistant previews, category tabs, and decorative action displays.

## Integration Patterns

### Direct Button Usage

Use `QuickActionChipButton` when the caller already has presentation props and does not need a shared data object.

```tsx
<QuickActionChipButton
  label="Inspect device"
  icon={{ name: 'mingo', size: 16 }}
  theme={{ accent: 'cyan' }}
  variant="outline"
  onSelect={handleInspect}
/>
```

### Data-Driven Usage

Use `QuickActionChipFromData` when actions are built as a list and rendered by more than one surface.

```tsx
const chip = {
  id: 'inspect-device',
  label: 'Inspect device',
  icon: { name: 'mingo' },
  theme: { accent: 'cyan' },
  onSelect: handleInspect,
};

<QuickActionChipFromData chip={chip} />
```

### Decorative Usage

For non-action copies, disable interaction so the result is a plain `Tag` without button focus or click behavior.

```tsx
<QuickActionChipFromData
  chip={chip}
  interactive={false}
  size="compact"
/>
```

### Theme And Classification Usage

A theme can provide both the icon accent and a classification affix. The chip can opt into that affix with `lozenge={true}`.

```tsx
<QuickActionChipButton
  label="Review access policy"
  icon={{ name: 'shield' }}
  theme={{
    accent: 'orange',
    lozenge: { label: 'SEC', className: 'text-ods-warning' },
  }}
  lozenge
  onSelect={handleReview}
/>
```

## API Reference

### `QuickActionChipButtonProps`

| Property | Description |
| --- | --- |
| `label` | Chip label content. |
| `icon` | A `QuickActionIconSpec` or pre-rendered React node. |
| `theme` | Caller-supplied accent and optional lozenge defaults. |
| `lozenge` | A lozenge object, `true` to use the theme lozenge, or `false` to suppress it. |
| `variant` | `primary`, `outline`, or `question`. |
| `selected` | Enables the selected single-choice skin. |
| `selectedAccent` | Uses the cyan selected skin when set to `cyan`. |
| `size` | `default`, `large`, or `compact`. |
| `wrap` | Allows the label to occupy multiple lines. |
| `onSelect` | Selection callback for interactive chips. |
| `onHoverStart` / `onHoverEnd` | Pointer and keyboard focus lifecycle callbacks. |
| `interactive` | Chooses the button form; `false` chooses a plain tag. |
| `loading` | Explicitly renders the matching skeleton. |
| `labelCh` | Skeleton label width in `ch` units. |
| `className` | Additional classes for the button or tag surface. |
| `data-*` | Loading/list markers forwarded to the rendered form. |

### `QuickActionChip`

| Property | Description |
| --- | --- |
| `id` | Stable key and menu-item identifier. |
| `label` | Text label for the action. |
| `icon` | Declarative icon specification or React node. |
| `theme` | Per-chip accent and optional classification lozenge. |
| `lozenge` | Explicit classification behavior. |
| `variant` | `primary` or `outline` for data-driven chips. |
| `selected` / `selectedAccent` | Selected state and selected-skin accent. |
| `onSelect` | Action callback. |
| `onHoverStart` / `onHoverEnd` | Preview and restore callbacks. |

## Dependency Relationships

The module assembles existing primitives rather than duplicating them:

- `EntityIcon` resolves declarative icons and identity marks.
- `Tag` owns chip sizing, variants, label treatment, and icon placement.
- `Button` supplies the interactive card-style button surface.
- `UnifiedSkeleton` supplies icon, lozenge, and label placeholders.
- `useLoadingScope` and `loadingItemProps` coordinate page or list loading state.
- `cn` combines conditional and caller-provided class names.

The module is part of the shared chat component library. Related quick-action surfaces such as rows, walls, and marquees consume the chip data shape and mapper from the same artifact, while the chat engine and transport layers remain outside this presentation module.

## Design And Maintenance Guidance

- Keep theme decisions in consumers. Do not add a global theme registry to the chip module.
- Prefer `QuickActionIconSpec` for new integrations so all icons use the unified `EntityIcon` path.
- Preserve explicit icon colors and accents when adding new icon fields; per-action configuration must remain more specific than defaults.
- Keep skeleton geometry synchronized with loaded chip geometry when changing `Tag` size, icon slots, or lozenge spacing.
- Treat `wrap` and `size` as layout decisions made by the containing surface.
- Use stable `id` values for data-driven chips so list reconciliation and menu identity remain predictable.
- Keep selection and action state in the consumer; the chip only reports interaction through callbacks.

## Source And Ownership

The implementation belongs to the OpenFrame OSS Library and is consumed here through the pinned `@flamingo-stack/openframe-frontend-core` package version `0.0.977` from the package preview registry. Changes to the component should therefore be coordinated with the library artifact and its consuming chat surfaces.
