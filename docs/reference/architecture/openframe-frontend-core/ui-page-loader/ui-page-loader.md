# Ui Page Loader

The Ui Page Loader module provides two reusable React loading-state components for the OpenFrame frontend: `PageLoader` for full-viewport transitions and `CompactPageLoader` for loading content inside a smaller container. Both variants share the same animated OpenFrame mark and configurable loading copy.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is run by this repository's `apps/web` application. The source file is [`page-loader.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/page-loader.tsx).

## Purpose and Scope

Ui Page Loader standardizes the visual treatment shown while a page or page section is waiting for data. It is deliberately presentation-focused:

- It does not fetch data.
- It does not own asynchronous state.
- It does not decide when loading begins or ends.
- It renders optional title and description text.
- It provides a consistent animated OpenFrame mark when `showIcon` is enabled.

The parent route, page, or data hook is responsible for selecting the loader and conditionally rendering it during a loading state.

## Module Architecture

The module has a small composition tree. `PageLoader` and `CompactPageLoader` are public components. Both delegate the repeated icon treatment to the private `LoaderMark` helper.

```mermaid
flowchart TD
    Consumer["Page or Route Consumer"] --> PageLoader["PageLoader"]
    Consumer --> CompactPageLoader["CompactPageLoader"]
    PageLoader --> LoaderMark["LoaderMark"]
    CompactPageLoader --> LoaderMark
    LoaderMark --> Logo["OpenframeLogoIcon"]
    LoaderMark --> Pulse["LIVE_PULSE_CLASS"]
    PageLoader --> ClassMerge["cn class merge utility"]
    CompactPageLoader --> ClassMerge
```

### Component Responsibilities

| Component | Visibility | Responsibility |
| --- | --- | --- |
| `PageLoader` | Public | Renders a centered loading state that occupies at least the viewport height. |
| `CompactPageLoader` | Public | Renders a centered loading state for a bounded or smaller content region. |
| `PageLoaderProps` | Public | Defines the shared customization contract for both components. |
| `LoaderMark` | Private | Composes the OpenFrame logo, theme-aware colors, and pulse animation. |

## Public API

### `PageLoaderProps`

Both loader components accept the same props:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `title` | `string` | `Loading` | Main loading message. |
| `description` | `string` | `Getting your data ready` for `PageLoader`; omitted for `CompactPageLoader` | Secondary loading message. |
| `className` | `string` | Not set | Additional CSS classes merged into the outer container. |
| `showIcon` | `boolean` | `true` | Controls whether the pulsing OpenFrame mark is rendered. |

The differing description defaults are intentional. The full-page variant supplies a complete default message, while the compact variant only renders a description when one is explicitly provided.

### `PageLoader`

`PageLoader` is intended for a loading state that replaces or precedes the main page content. Its outer container uses:

- `min-h-screen` to occupy at least the viewport height.
- `w-full` to span the available width.
- A column flex layout with centered horizontal and vertical alignment.
- The `bg-ods-bg` background token.

The inner content uses larger spacing and padding than the compact variant. The title uses the `text-h4` style, while the description uses `text-h6` with reduced opacity.

### `CompactPageLoader`

`CompactPageLoader` is intended for smaller regions such as a panel, card, drawer, or content slot. It does not impose a minimum viewport height. Its outer container uses centered flex alignment and `p-12` spacing.

The compact variant uses a smaller title style, `text-h6`, and a tighter inner gap. Its description is conditional: an empty or absent description produces no secondary paragraph.

## Rendering Flow

The loading components are synchronous presentational functions. The consumer supplies props, the selected component applies defaults, and the component renders a static layout with the optional mark and text.

```mermaid
sequenceDiagram
    participant Consumer as "Page Consumer"
    participant Loader as "Selected Loader"
    participant Mark as "LoaderMark"
    participant Logo as "OpenframeLogoIcon"

    Consumer->>Loader: Pass loading copy and display options
    Loader->>Loader: Apply component-specific defaults
    alt showIcon is true
        Loader->>Mark: Render shared loading mark
        Mark->>Logo: Render logo with pulse class and theme colors
        Logo-->>Mark: Return animated mark
        Mark-->>Loader: Return mark container
    else showIcon is false
        Loader->>Loader: Omit loading mark
    end
    Loader-->>Consumer: Return centered loading layout
```

## Layout and Visual Composition

Both components follow the same conceptual structure:

1. An outer flex container establishes the loading region.
2. An inner stack centers the content and controls spacing.
3. The optional `LoaderMark` renders the animated identity mark.
4. A text stack renders the title and, when applicable, the description.

```mermaid
flowchart LR
    Outer["Outer Loading Container"] --> Inner["Centered Content Stack"]
    Inner --> OptionalMark["Optional Loader Mark"]
    Inner --> TextStack["Centered Text Stack"]
    TextStack --> Title["Title Paragraph"]
    TextStack --> Description["Optional Description Paragraph"]
```

### Shared Mark

`LoaderMark` renders a six-by-six relative container containing `OpenframeLogoIcon`. The icon receives:

- `color="currentColor"`, allowing the primary color to come from the assigned text token.
- `text-ods-accent`, providing the accent color for the main mark.
- `secondaryColor="var(--color-text-tertiary)"`, providing a theme-aware tertiary color for the secondary mark detail.
- `LIVE_PULSE_CLASS`, applying the shared live or pulse animation.

Because the helper is shared, the full-page and compact variants remain visually aligned even though their spacing and typography differ.

## Dependency Relationships

The module depends on three local building blocks from the frontend core library:

```mermaid
flowchart TD
    PageModule["Ui Page Loader"] --> MergeUtility["utils/cn"]
    PageModule --> LogoComponent["icons-v2-generated/logos/OpenframeLogoIcon"]
    PageModule --> SkeletonStyles["skeleton-surface/LIVE_PULSE_CLASS"]
    MergeUtility --> ClassNames["Merged CSS class string"]
    LogoComponent --> BrandMark["OpenFrame logo"]
    SkeletonStyles --> PulseAnimation["Pulsing visual state"]
```

| Dependency | Use in Ui Page Loader |
| --- | --- |
| `cn` from `utils/cn` | Merges the base container classes with an optional caller-provided `className`. |
| `OpenframeLogoIcon` | Supplies the branded loading mark. |
| `LIVE_PULSE_CLASS` from `skeleton-surface` | Supplies the shared pulse animation class used by the mark. |

The module does not directly depend on a network client, router, store, authentication provider, or data-fetching hook. Those concerns remain outside the loader boundary.

## State and Data Flow

Ui Page Loader receives only display data. Loading state is owned by the consumer and is represented by whether the component is mounted. No state is stored or transformed inside the module.

```mermaid
flowchart TD
    LoadingSource["Route or Data Loading Source"] --> Condition["Consumer Loading Condition"]
    Condition -->|"Loading"| Props["title, description, className, showIcon"]
    Props --> LoaderChoice["PageLoader or CompactPageLoader"]
    LoaderChoice --> VisualState["Centered Loading UI"]
    Condition -->|"Ready or Failed"| Content["Consumer Content or Error UI"]
```

This separation makes the components safe to reuse across pages with different loading triggers. A caller can use a loader during initial navigation, a section refresh, or a panel-level request without coupling the component to the request implementation.

## Full-Page and Compact Variants

| Concern | `PageLoader` | `CompactPageLoader` |
| --- | --- | --- |
| Intended region | Full page or viewport transition | Panel, card, drawer, or embedded region |
| Minimum height | `min-h-screen` | None specified |
| Outer padding | No explicit outer padding; inner content uses `p-6` | `p-12` on the outer container |
| Inner gap | `gap-6` | `gap-4` |
| Default title | `Loading` | `Loading` |
| Default description | `Getting your data ready` | No description by default |
| Title style | `text-h4` | `text-h6` |
| Description rendering | Always rendered using its default or supplied value | Rendered only when `description` is truthy |
| Background | `bg-ods-bg` | No background token specified by the component |

## Usage Guidance

### Choose `PageLoader` When

- The loading state replaces the primary page surface.
- The user should see a vertically centered state across the viewport.
- A consistent page background is required.
- The default explanatory description is appropriate.

### Choose `CompactPageLoader` When

- Only a subsection of the page is loading.
- The parent layout controls the available height and background.
- A smaller visual footprint is preferred.
- The loading message should omit the description unless needed.

### Customize Copy and Presentation

Use `title` for the immediate status and `description` for supporting context. Use `showIcon={false}` when the surrounding design already provides a loading indicator or when a text-only state is more suitable. Use `className` for layout adjustments that belong to the consuming surface, while preserving the component's base alignment classes.

## Accessibility Considerations

The source component provides visible status text through paragraph elements and allows callers to supply meaningful loading copy. It does not itself declare an ARIA live region, an explicit loading role, or focus behavior. If an application requires announced loading updates, focus management, or inert content while loading, those behaviors should be implemented by the surrounding page or loading-state boundary.

When customizing the text, keep `title` concise and make `description` useful to someone waiting for a potentially longer operation. Avoid relying on the animated mark alone to communicate status, since the icon is optional.

## Styling and Theming

The implementation uses OpenFrame design tokens and utility classes rather than hard-coded color values for the loader surface and text:

- `bg-ods-bg` controls the full-page surface.
- `text-ods-accent` controls the primary logo color.
- `text-ods-text-tertiary` controls loading copy and is also used as the logo's secondary color through `var(--color-text-tertiary)`.
- `opacity-70` reduces emphasis for descriptions.
- `LIVE_PULSE_CLASS` provides the shared motion treatment.

The `cn` utility ensures caller classes are composed with, rather than requiring callers to recreate, the baseline layout.

## Extension and Maintenance Notes

- Keep `LoaderMark` shared between the two variants so brand and motion behavior do not diverge.
- Preserve the separate default-description behavior unless the product intentionally wants identical copy in both contexts.
- Add new loading behavior at the consumer or state-boundary layer, not inside these stateless components.
- If the logo API changes, update the mark in one place and verify both variants.
- If motion preferences or accessibility requirements change, evaluate the shared `LIVE_PULSE_CLASS` and the surrounding loading boundary together.

## Summary

Ui Page Loader is a focused presentation module with two public entry points. `PageLoader` handles viewport-level loading, while `CompactPageLoader` handles constrained regions. Both share a pulsing `OpenframeLogoIcon`, configurable copy, optional icon display, and caller-extensible classes. The module's intentionally narrow responsibility keeps loading-state visuals consistent without coupling them to navigation, data retrieval, or application state management.
