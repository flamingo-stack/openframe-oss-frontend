# Ui Markdown Text Size

The Ui Markdown Text Size module centralizes typography choices for rendered Markdown content. It defines reusable text-size presets for headings, prose, lists, quotations, code, and table cells, then resolves a caller's configuration into a complete class map.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application through the shared Markdown rendering stack. Its source is [text-size.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/text-size.ts).

## Purpose and Scope

Ui Markdown Text Size provides one typography contract for Markdown renderers that need different visual densities without duplicating class maps. It supports four named modes:

- `default` provides the standard Markdown presentation.
- `compact` reduces heading and body scale for space-constrained surfaces.
- `large` increases the reading scale for prominent content.
- `article` preserves the typography used by the former rich article renderer.

The module is deliberately limited to typography class selection. It does not parse Markdown, render elements, sanitize HTML, generate heading identifiers, or manage responsive layout. Those responsibilities belong to adjacent Markdown modules in the shared frontend library.

## Position in the Markdown Rendering Stack

The module is a leaf-level configuration utility. A renderer selects a preset or supplies overrides, calls `resolveTextSizeConfig`, and applies the resulting class map while rendering Markdown elements.

```mermaid
flowchart TD
    Input["Renderer text-size configuration"] --> Resolver["resolveTextSizeConfig"]
    Resolver --> Presets["TEXT_SIZE_PRESETS"]
    Presets --> ClassMap["Complete element class map"]
    ClassMap --> Renderer["Markdown renderer element classes"]
    Renderer --> Surface["Rendered content surface"]
```

The broader Markdown stack can combine this class map with base element renderers, Markdown engines, rich embeds, sanitization, streaming behavior, and heading identifier utilities. Ui Markdown Text Size only supplies the size-related portion of that composition.

## Public Components

### `TextSizeElement`

`TextSizeElement` is the supported element-key union. The keys are:

- `h1` through `h6` for headings.
- `p` for paragraphs.
- `li` for list items.
- `blockquote` for quotations.
- `code` for code content.
- `th` and `td` for table headers and cells.

The union ensures that preset maps and caller overrides use known Markdown element categories rather than arbitrary strings.

### `TextSizeClassMap`

`TextSizeClassMap` is a partial mapping from `TextSizeElement` to a CSS class string. It is used for overrides, so callers can change only selected elements while inheriting the remaining values from a preset or from `default`.

### `TextSizePreset`

`TextSizePreset` is the named preset union: `default`, `compact`, `large`, or `article`.

### `TextSizeConfig`

`TextSizeConfig` accepts one of three forms:

1. A preset name such as `default` or `article`.
2. A partial class map such as `{ p: 'text-base' }`.
3. An object containing a `preset` and an `overrides` map.

This shape supports both simple renderer configuration and precise per-element customization.

### `TEXT_SIZE_PRESETS`

`TEXT_SIZE_PRESETS` is the complete registry of typography classes. Every named preset contains an entry for every supported `TextSizeElement`, so selecting a named preset always produces a complete map.

### `resolveTextSizeConfig`

`resolveTextSizeConfig(config?)` normalizes an optional configuration into a complete `Record<TextSizeElement, string>`.

Its resolution rules are:

1. With no configuration, return the `default` preset.
2. With a string, return the corresponding named preset.
3. With `{ preset, overrides }`, shallow-merge the overrides over that preset.
4. With a partial class map, shallow-merge it over the `default` preset.

The merge is shallow and keyed by Markdown element. Supplying an override replaces the complete class string for that element; it does not append individual utility classes.

```mermaid
flowchart TD
    Start["Optional TextSizeConfig"] --> Missing{{"Configuration provided?"}}
    Missing -->|"No"| Default["Return default preset"]
    Missing -->|"Yes"| Kind{{"Configuration kind"}}
    Kind -->|"Preset string"| Named["Return named preset"]
    Kind -->|"Preset and overrides"| MergePreset["Merge overrides over named preset"]
    Kind -->|"Partial class map"| MergeDefault["Merge map over default preset"]
    Default --> Complete["Complete element class map"]
    Named --> Complete
    MergePreset --> Complete
    MergeDefault --> Complete
```

## Preset Behavior

### Default Preset

The `default` preset is the baseline typography map:

| Element | Classes |
| --- | --- |
| `h1` | `text-heading-1` |
| `h2` | `text-heading-2` |
| `h3` | `text-2xl md:text-3xl` |
| `h4` | `text-xl` |
| `h5` | `text-lg md:text-xl` |
| `h6` | `text-base md:text-lg` |
| `p` | `md:text-h4 lg:text-h4` |
| `li` | `text-base md:text-lg` |
| `blockquote` | `text-lg` |
| `code` | `text-[14px]` |
| `th` and `td` | `text-xs md:text-sm` |

This preset is also the fallback base for partial class-map configurations.

### Compact Preset

The `compact` preset lowers the heading hierarchy and uses smaller body and quotation sizes. It is suitable when Markdown appears inside a constrained panel or dense application surface. Code uses `text-[13px]`, while table cells retain the default small table scale.

### Large Preset

The `large` preset increases the reading scale. It promotes `h2` to the `h1` scale, uses `text-h3` for paragraphs, enlarges list and quotation text, and uses `text-[16px]` for code. Table cells increase to `text-sm md:text-base`.

### Article Preset

The `article` preset reproduces the former rich Markdown renderer's typography. It is intended for long-form content surfaces such as articles, releases, legal content, documentation, and other prose-heavy views.

Its distinguishing characteristics are:

- Responsive pixel-based heading sizes from `h1` through `h6`.
- A `leading-[1.25]` rule on `h1`.
- Paragraph classes that include the font family, responsive size, line height, and vertical rhythm: `font-sans`, responsive `16px` through `20px`, `leading-[1.6]`, and `my-4`.
- List sizing at responsive `16px` through `18px`.
- Blockquotes sized relative to the surrounding text with `text-[1.125em]`.
- Small table typography matching the compact table treatment.

The article classes intentionally preserve the previous renderer's output so that unifying renderers does not change the visual rhythm of existing content.

## Typography Token Exception

The source records a review-gated exception for raw pixel classes. The article heading and paragraph scales use raw pixel values because the current ODS token set does not provide composite tokens for long-form prose. The code entry in every preset also uses raw pixels because there is no equivalent ODS code or mono type scale.

These raw pixel classes are intentionally localized to this module and should not be copied into unrelated components. The source notes that the missing prose and code typography tokens are candidates for future ODS additions. Until those tokens exist, changing these values can cause regressions in article fidelity or code readability.

## Configuration Patterns

### Selecting a Named Preset

```typescript
const sizes = resolveTextSizeConfig('compact')
const paragraphClass = sizes.p
```

A named preset is appropriate when the entire Markdown surface should use a known typography profile.

### Applying Targeted Overrides

```typescript
const sizes = resolveTextSizeConfig({
  preset: 'article',
  overrides: {
    code: 'text-[15px]',
    blockquote: 'text-lg',
  },
})
```

The override form preserves the article map for all unspecified elements and replaces only the selected entries.

### Starting from the Default Map

```typescript
const sizes = resolveTextSizeConfig({
  h2: 'text-xl md:text-2xl',
})
```

A partial map always starts from `default`. This is useful when a renderer needs one local adjustment but should retain the shared baseline elsewhere.

## Resolution and Runtime Characteristics

The resolver is synchronous and deterministic. It performs no I/O, reads no browser state, and has no side effects. Named preset selection returns the stored preset map, while override-based configurations create a new shallow-merged object.

Because class strings are replaced at the element-key level, callers should provide the full desired class string for an overridden element. For example, replacing `p` with `text-base` removes the responsive classes previously associated with `p`; the resolver does not merge Tailwind utilities within that string.

```mermaid
sequenceDiagram
    participant Renderer
    participant Resolver
    participant Presets
    Renderer->>Resolver: Provide optional TextSizeConfig
    Resolver->>Presets: Read default or named preset
    Presets-->>Resolver: Element class map
    Resolver->>Resolver: Apply shallow element overrides
    Resolver-->>Renderer: Complete resolved map
    Renderer->>Renderer: Apply classes while rendering Markdown
```

## Integration Boundaries

Ui Markdown Text Size is designed to be composed with the shared Markdown modules supplied by OpenFrame OSS Library:

- Markdown base components use element renderers and can consume the resolved size classes.
- The Markdown engine coordinates parsing and rendering but does not change the meaning of the size presets.
- Rich and simple Markdown renderers can select different presets for their content surfaces.
- Sanitization, external-media notices, Mermaid rendering, shortcodes, and streaming address content handling rather than typography selection.

The frontend repository consumes the shared artifact at the pinned package reference recorded for `@flamingo-stack/openframe-frontend-core`. The module itself publishes no independent package or runtime endpoint.

## Testing and Maintenance Guidance

When changing this module, verify the following behavior:

- Every named preset still contains all `TextSizeElement` keys.
- An omitted configuration resolves to `default`.
- A preset string selects the expected complete map.
- Preset overrides replace only the specified element entries.
- A partial class map inherits every unspecified entry from `default`.
- Responsive utility classes remain intact for the intended breakpoint behavior.
- Article typography remains compatible with existing long-form content surfaces.
- Raw pixel classes remain limited to the documented prose and code exception unless the ODS token strategy changes.

The most important compatibility risk is visual rather than data-related: changing a class string can affect line wrapping, article rhythm, table density, and code readability across every renderer that selects the affected preset.

## Summary

Ui Markdown Text Size is the shared typography policy for Markdown rendering. Its typed element keys define the supported surface area, `TEXT_SIZE_PRESETS` supplies four complete presentation profiles, and `resolveTextSizeConfig` gives renderers a predictable way to select and customize those profiles. The module keeps typography decisions centralized while allowing simple preset selection and controlled per-element overrides.
