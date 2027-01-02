# Chat Quick Action Chip

The Chat Quick Action Chip module provides the shared presentation and data-mapping layer for quick actions in chat interfaces. It turns a declarative action record into an accessible, consistently themed chip with optional icons, classification lozenges, selection state, hover behavior, and loading placeholders.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. The source file is [`quick-action-chip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/quick-action-chip.tsx).

## Purpose and Scope

The module standardizes the visual and behavioral contract for quick actions across:

- Chat empty states and assistant entry points.
- Quick-action rows, walls, and marquee surfaces.
- Marketing strips and ROI task cells that need the same compact action vocabulary.
- Mixed action collections where different agents, categories, or configured icons require different accents.

It intentionally does not own a global theme registry or decide which actions exist. Consumers supply action data and, when needed, a `QuickActionThemeSpec`. This keeps product-specific category colors and agent identity configuration outside the reusable chip component.

## Module Architecture

The module has four principal layers:

1. **Data contract** — `QuickActionChip` describes one action, including its stable identifier, label, icon, theme, selection state, and callbacks.
2. **Mapping layer** — `QuickActionChipFromData` applies chip data, wall defaults, layout options, and loading markers to the button component.
3. **Presentation layer** — `QuickActionChipButton` resolves effective theme and lozenge values, chooses the interactive or decorative form, and renders a `Tag`.
4. **Icon and loading utilities** — icon-spec guards and resolvers select the correct `EntityIcon` path, while the skeleton preserves the loaded chip's geometry.

```mermaid
flowchart TD
    ActionSource["Chat or marketing action source"] --> ChipData["QuickActionChip data"]
    ChipData --> Mapper["QuickActionChipFromData"]
    WallDefaults["Wall-level theme and lozenge defaults"] --> Mapper
    Mapper --> ChipButton["QuickActionChipButton"]
    ChipButton --> ThemeResolution["Theme and lozenge resolution"]
    ChipButton --> IconResolution["Icon resolution"]
    ChipButton --> LoadingDecision["Loading-scope decision"]
    ThemeResolution --> Tag["Tag presentation"]
    IconResolution --> EntityIcon["EntityIcon"]
    LoadingDecision --> Skeleton["Geometry-matched skeleton"]
    Tag --> Interactive["Button wrapper when interactive"]
    Tag --> Decorative["Plain Tag when non-interactive"]
```

## Core Components and Types

### `QuickActionChip`

`QuickActionChip` is the declarative action shape shared by quick-action surfaces. Its `id` is intended to be a stable React key and menu-item identifier. `label` is the visible action name, while `description` is available to parent surfaces that render a secondary explanation outside the chip itself.

The data shape supports:

- A pre-rendered React node or a declarative `QuickActionIconSpec`.
- Per-chip `QuickActionThemeSpec` values.
- An explicit lozenge or a boolean request to use the theme's lozenge.
- Outline or primary presentation.
- Selected state and a selected accent.
- Selection and pointer or keyboard hover callbacks.

The data type does not include layout properties such as chip size or wrapping. Those belong to the consuming surface and are supplied by `QuickActionChipFromData`.

### `QuickActionChipButtonProps`

`QuickActionChipButtonProps` is the lower-level rendering contract. It adds presentation and interaction controls to the action data:

| Property | Role |
| --- | --- |
| `label` | Visible label content. |
| `icon` | React content or a declarative icon specification. |
| `theme` | Fills missing icon accent information and can provide a lozenge. |
| `lozenge` | Explicit lozenge, `true` for the theme lozenge, or no lozenge. |
| `variant` | `primary`, `outline`, or `question`. |
| `selected` | Enables the selected skin and overrides the ordinary variant. |
| `selectedAccent` | Selects the pink default or cyan selected skin. |
| `size` | `default`, `large`, or `compact`. |
| `wrap` | Allows multiline labels instead of truncating them. |
| `interactive` | Chooses a focusable button or a decorative `Tag`. |
| `loading` | Forces the geometry-matched skeleton. |
| `onSelect` | Handles selection or activation. |
| `onHoverStart`, `onHoverEnd` | Support prompt preview and restoration behavior. |
| `data-*` markers | Preserve list-loading or instrumentation markers. |

The component is exported as `QuickActionChipButton`; the module's action-oriented name describes its role rather than the exact component identifier.

### `QuickActionChipFromData`

`QuickActionChipFromData` is the canonical adapter from `QuickActionChip` to `QuickActionChipButton`. It applies the following precedence rules:

- `chip.theme` overrides `defaultTheme`.
- `chip.lozenge` overrides `defaultLozenge`.
- `chip.variant` defaults to `outline`.
- The `interactive` and layout settings come from the surface using the adapter.
- Loading markers are forwarded without allowing unrelated fields to leak into the rendered component.

This keeps field plumbing in one place. Adding a new action-data field should normally involve updating the data shape and this adapter together.

### `QuickActionThemeSpec` and `QuickActionChipLozenge`

`QuickActionThemeSpec` supplies an icon accent and an optional classification affix. The accent can be a named token (`pink`, `cyan`, or `grey`) or an arbitrary CSS color supplied by configuration.

`QuickActionChipLozenge` contains a label and optional class name. The lozenge is rendered inside the chip before the main label, using the current text color to derive a lightly tinted background. This makes classification visible as text rather than relying on color alone.

### `QuickActionIconSpec`

`QuickActionIconSpec` is the serializable, declarative icon form. It extends the shared entity-icon value with:

- `accent` for a named or configured tint.
- `size`, defaulting to 16 pixels for configured icons.
- `themeUrls`, allowing a separate image URL for each document theme.
- Entity icon fields such as `name`, `url`, and `props`.

The icon resolution path is delegated to `EntityIcon`. Agent names such as `fae` and `mingo` can resolve to packaged agent marks, while configured names and URLs use the normal registry or file fallback behavior.

## Rendering and Interaction Flow

The rendering path first determines whether the chip is loading, then resolves the effective icon and label before selecting its visual form.

```mermaid
sequenceDiagram
    participant Surface as "Quick-action surface"
    participant Mapper as "QuickActionChipFromData"
    participant Chip as "QuickActionChipButton"
    participant Scope as "Loading scope"
    participant Icon as "EntityIcon"
    participant Tag as "Tag"
    participant User as "User"
    Surface->>Mapper: Provide chip data and layout defaults
    Mapper->>Chip: Map label, icon, theme, callbacks, and markers
    Chip->>Scope: Read page loading state
    alt Loading is active
        Scope-->>Chip: Loading true
        Chip->>Tag: Render geometry-matched skeleton
    else Loading is inactive
        Scope-->>Chip: Loading false
        Chip->>Chip: Resolve theme, lozenge, icon, and variant
        Chip->>Icon: Resolve declarative icon when supplied
        Icon-->>Chip: Renderable icon node
        Chip->>Tag: Render label, lozenge, icon, and skin
        alt Interactive chip
            Chip-->>User: Expose button focus and pointer events
            User->>Chip: Click or keyboard activation
            Chip->>Surface: Invoke onSelect
        else Decorative chip
            Chip-->>User: Expose non-focusable Tag content
        end
    end
```

### Theme and Accent Precedence

Accent resolution is deliberately layered:

1. An explicit `icon.accent` wins.
2. Otherwise, `theme.accent` is copied onto a declarative icon spec.
3. If the icon spec has no accent, the icon keeps its normal tag text color.
4. A configured `icon.props.color` wins over an accent tint because it is an explicit glyph color.

`quickActionAccentTint` maps named accents to ODS text classes. Any other accent string is treated as an administrator-provided CSS color and passed as the glyph's `color` value.

```mermaid
flowchart TD
    Start["Icon and theme supplied"] --> SpecCheck{"Declarative icon spec?"}
    SpecCheck -->|"No"| PassThrough["Keep React node unchanged"]
    SpecCheck -->|"Yes"| OwnAccent{"Icon has explicit accent?"}
    OwnAccent -->|"Yes"| UseOwn["Use icon accent"]
    OwnAccent -->|"No"| ThemeAccent{"Theme supplies accent?"}
    ThemeAccent -->|"Yes"| UseTheme["Copy theme accent"]
    ThemeAccent -->|"No"| NoAccent["Use default glyph color"]
    UseOwn --> Tint["Resolve named class or CSS color"]
    UseTheme --> Tint
    Tint --> ExplicitColor{"Icon props include color?"}
    ExplicitColor -->|"Yes"| Explicit["Explicit icon color wins"]
    ExplicitColor -->|"No"| Accent["Apply accent tint"]
    NoAccent --> Render["Render through EntityIcon"]
    Explicit --> Render
    Accent --> Render
    PassThrough --> Render
```

### Interactive and Decorative Forms

Interactive chips are wrapped in a `Button` with `type="button"` and a card button variant. The inner `Tag` provides the chip skin. Click, mouse-enter, mouse-leave, focus, and blur are connected to the corresponding callbacks. Selected state is also exposed through `aria-pressed`.

When `interactive` is `false`, the component renders only the `Tag`. This is intended for marquee clones, table cells, and other decorative contexts where a chip should not create a second focus target or an actionable control.

### Variants, Selection, and Sizing

- `outline` is the default bordered chip.
- `primary` uses the accent presentation supplied by `Tag`.
- `question` uses the sentence-sized tag treatment and preserves sentence casing rather than applying task-label styling.
- `selected` overrides the ordinary variant with the pink selected skin.
- `selectedAccent="cyan"` selects the cyan twin for agent-specific chip groups.
- `large` is the feature-item scale, with a larger icon box and label.
- `compact` is intended for the chat quick-actions row.
- `wrap` allows stacked action layouts to show complete labels.

## Loading Behavior

Loading is controlled by either the local `loading` prop or the surrounding `useLoadingScope()` value. When either is active, the loaded chip is replaced by `QuickActionChipSkeleton`.

The skeleton uses the real `Tag` component rather than an unrelated placeholder. It reserves the same icon, lozenge, label, size, variant, border, radius, and padding slots. This prevents layout shifts when streamed or asynchronously loaded actions become available.

The `labelCh` property controls the placeholder width in character units. Surfaces can vary it per item to avoid a visually uniform loading wall. The skeleton also forwards `data-*` loading markers through `loadingItemProps`.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: "loading prop or scope becomes active"
    Loading --> Skeleton: "render QuickActionChipSkeleton"
    Skeleton --> Ready: "label and action data available"
    Ready --> Skeleton: "host starts reading label"
```

## Theme-Aware Icons

When `themeUrls` is present, the icon is rendered through a theme-aware path. `ThemedQuickActionIcon` reads the document theme with `useDocumentTheme`, chooses the URL associated with that theme, and falls back to the ordinary `url` when no theme-specific URL exists.

A document theme change causes the icon to be resolved again, so light and dark host themes can display different configured images without changing the action record.

## Utility Functions

### `getAgentAccent`

`getAgentAccent` provides the fallback mapping for built-in agent slugs: `fae` maps to `pink` and `mingo` maps to `cyan`. It returns `undefined` for other slugs. Consumers should resolve an entity's configured color first and use this function only as a fallback.

### `accentFromIdentityIcon`

`accentFromIdentityIcon` extracts a non-empty string from an identity icon's `props.color`. It returns `undefined` when the icon, props, or color is absent or invalid. This lets server- or administrator-configured identity colors flow into chip themes without duplicating property inspection.

### `isQuickActionIconSpec`

`isQuickActionIconSpec` distinguishes a plain icon-spec object from a React node. Arrays, valid React elements, strings, fragments, and other React nodes pass through as React content. A non-null, non-array, non-element object is treated as a declarative icon spec.

### `renderQuickActionIcon`

`renderQuickActionIcon` passes React nodes through unchanged. For a valid icon spec, it selects the theme-aware or ordinary `EntityIcon` path. Specs without both `name` and `url` render no icon.

### `quickActionAccentTint`

`quickActionAccentTint` converts a named accent into an ODS class or returns an inline CSS color for custom values. With no accent, it returns an empty tint object so the surrounding tag controls the icon color.

## Dependency Relationships

The module is a presentation component from `@flamingo-stack/openframe-frontend-core`. Its direct implementation dependencies are:

- `useDocumentTheme` for theme-specific icon URLs.
- `cn` for conditional class composition.
- `NamedIconTheme` and `EntityIconValue` for icon typing.
- `EntityIcon` for unified icon resolution.
- `UnifiedSkeleton` for loading bars.
- `Button` for interactive semantics.
- `loadingItemProps` and `useLoadingScope` for loading-state integration.
- `Tag` for chip anatomy, variants, sizing, and label presentation.

At the product level, the module is used alongside the chat quick-action row, wall, marquee, suggestions, and empty-state surfaces. Those consumers determine action ordering, grouping, defaults, and callbacks; this module remains responsible for rendering one consistent action item.

```mermaid
flowchart LR
    Core["Chat Quick Action Chip"] --> Entity["EntityIcon"]
    Core --> TagNode["Tag"]
    Core --> ButtonNode["Button"]
    Core --> LoadingNode["Loading scope and skeleton"]
    Core --> ThemeNode["Document theme"]
    Row["Quick-action row"] --> Core
    Wall["Quick-action wall"] --> Core
    Marquee["Quick-action marquee"] --> Core
    Empty["Chat empty states"] --> Core
    Core --> Frontend["OpenFrame Frontend web app"]
```

## Extension Guidance

When adding a new quick-action capability:

1. Add stable data to `QuickActionChip` if the value belongs to the action itself.
2. Add the corresponding prop plumbing in `QuickActionChipFromData`.
3. Keep layout-only concerns in the consuming row, wall, or marquee.
4. Prefer `QuickActionIconSpec` over bespoke icon JSX when the icon can be represented declaratively.
5. Preserve explicit icon accents and configured icon colors; do not silently override administrator configuration.
6. Use a lozenge for classifications that must remain understandable without color perception.
7. Keep loading output geometry-compatible with the loaded chip.
8. Use `interactive={false}` for clones and decorative contexts rather than disabling interaction through CSS.

## Accessibility and Behavior Considerations

- Interactive chips use a native button interaction model and `type="button"`.
- Selected chips expose `aria-pressed` only when selected.
- Hover preview behavior is mirrored for keyboard focus through `onFocus` and `onBlur`.
- Classification lozenges carry text, avoiding color-only communication.
- Decorative chips are not made focusable accidentally.
- Loading icon and lozenge bars are marked `aria-hidden` because they are visual placeholders.
- Labels may wrap when a surface needs complete task names rather than truncation.

## Source and Ownership

The implementation documented here is maintained in the OpenFrame OSS Library rather than this repository. This repository consumes the published `@flamingo-stack/openframe-frontend-core` artifact. Changes to chip anatomy, icon resolution, or the shared data contract should therefore be coordinated with the library source and with every quick-action surface that consumes the component.
