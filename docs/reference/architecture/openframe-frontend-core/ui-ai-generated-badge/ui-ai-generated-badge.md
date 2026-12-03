# Ui Ai Generated Badge

The Ui Ai Generated Badge module provides the canonical visual indicator for content produced by artificial intelligence. It is a small, reusable presentation component from the OpenFrame Frontend Core library. The component combines a secondary badge treatment, a sparkles icon, and the fixed label `AI Generated` so that AI-originated content is presented consistently across the application.

The implementation is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and consumed by this repository through the pinned package preview version recorded in the repository ecosystem metadata.

## Purpose and Scope

The Ui Ai Generated Badge module centralizes the presentation of an AI-generation marker. Its responsibilities are intentionally limited to:

- Rendering the shared badge surface.
- Rendering the `Sparkles` icon at the module's standard compact size.
- Displaying the canonical `AI Generated` label.
- Accepting an optional CSS class name for layout or contextual styling.
- Preserving the badge's existing visual variant and spacing conventions.

The module does not generate content, determine whether content was produced by AI, make network requests, manage state, or expose interaction handlers.

## Architecture Overview

The module is a thin composition layer. `AIGeneratedBadge` owns the indicator's semantic content and delegates the base visual treatment to the shared `Badge` component. The icon comes from the external `lucide-react` icon library.

```mermaid
flowchart TD
    Consumer["Feature Consumer"] --> BadgeComponent["AIGeneratedBadge"]
    BadgeComponent --> BaseBadge["Shared Badge"]
    BadgeComponent --> SparklesIcon["lucide-react Sparkles"]
    BaseBadge --> RenderedChip["AI Generated Badge"]
    SparklesIcon --> RenderedChip
```

### Component Responsibilities

| Component | Responsibility | Ownership |
| --- | --- | --- |
| `AIGeneratedBadge` | Composes the icon, label, variant, spacing, and optional class name. | OpenFrame Frontend Core |
| `Badge` | Supplies the shared badge primitive and base visual behavior. | OpenFrame Frontend Core, sibling UI component |
| `Sparkles` | Supplies the decorative AI-related icon. | `lucide-react` |
| `className` input | Adds caller-provided CSS classes after the component's default classes. | Calling feature |

## Core Component: AIGeneratedBadge

`AIGeneratedBadge` is the only core component in this module. It is a presentational function component with one optional property.

### Signature

```typescript
function AIGeneratedBadge({ className }: { className?: string }): JSX.Element
```

### Input Contract

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `className` | `string` | No | Additional CSS classes appended to the component's default class list. Omit it when no contextual styling is required. |

The component does not accept a custom label, icon, variant, or event callback. Keeping these values fixed makes the component a canonical indicator rather than a generic badge wrapper.

### Rendered Structure

The rendered composition has three meaningful parts:

1. A `Badge` with the `secondary` variant.
2. A `Sparkles` icon with `h-3 w-3` sizing classes.
3. The literal text `AI Generated`.

The outer badge receives the classes `flex items-center gap-1`. If `className` is supplied, it is appended with one separating space. This preserves the component's built-in alignment and spacing while allowing a consumer to add contextual classes.

```mermaid
flowchart LR
    Input["Optional className"] --> ClassAssembly["Assemble default and contextual classes"]
    ClassAssembly --> BadgeSurface["Badge variant secondary"]
    Sparkles["Sparkles h-3 w-3"] --> BadgeSurface
    Label["AI Generated"] --> BadgeSurface
    BadgeSurface --> Output["Rendered AI indicator"]
```

## Rendering and Data Flow

The component has a one-way, synchronous rendering flow. It receives an optional styling value, assembles the class list, and returns static visual content. There is no asynchronous work or external data flow.

```mermaid
sequenceDiagram
    participant Consumer as Feature Consumer
    participant Indicator as AIGeneratedBadge
    participant Badge as Shared Badge
    participant Icon as Sparkles Icon
    Consumer->>Indicator: Render with optional className
    Indicator->>Indicator: Assemble flex, alignment, gap, and custom classes
    Indicator->>Badge: Render secondary badge
    Indicator->>Icon: Render compact sparkles icon
    Badge-->>Consumer: Return composed AI Generated chip
    Icon-->>Consumer: Contribute icon content
```

### Rendering Invariants

The following values are fixed by the component and should remain stable unless the product-wide AI indicator design changes:

- Badge variant: `secondary`.
- Layout: flex alignment with centered items.
- Internal spacing: one-unit gap between the icon and label.
- Icon size: `h-3 w-3`.
- Visible label: `AI Generated`.
- Interaction: none.

## Styling Model

The module uses utility classes directly on the composed elements:

- `flex` establishes horizontal composition.
- `items-center` vertically aligns the icon and label.
- `gap-1` creates consistent separation between the icon and label.
- `h-3 w-3` keeps the icon visually subordinate to the text.
- A caller-provided `className` extends the outer badge classes without replacing the defaults.

The `secondary` variant is delegated to `Badge`, which keeps palette, border, typography, and state behavior aligned with the rest of the shared UI system. Consumers should prefer `className` for placement and local layout adjustments rather than recreating the badge structure.

## Usage Pattern

Import the component from the OpenFrame Frontend Core package entry point used by the consuming application, then render it wherever an AI-generated result needs a consistent marker.

```tsx
import { AIGeneratedBadge } from '@flamingo-stack/openframe-frontend-core';

export function GeneratedSummaryHeader() {
  return (
    <div className="flex items-center gap-2">
      <h2>Summary</h2>
      <AIGeneratedBadge />
    </div>
  );
}
```

A contextual class can be supplied when the surrounding layout needs additional styling.

```tsx
<AIGeneratedBadge className="shrink-0" />
```

The component should be used instead of duplicating the underlying `Badge` and `Sparkles` composition. This keeps the label, icon size, variant, and spacing synchronized across summary, video, SEO, and other editors.

## Integration Boundaries

The Ui Ai Generated Badge module sits at the presentation boundary of AI-enabled features. Feature code determines when the marker is appropriate; the module determines how that marker appears.

```mermaid
flowchart TD
    AIFeature["AI-enabled Feature"] --> Decision["Feature decides content is AI generated"]
    Decision --> Indicator["AIGeneratedBadge"]
    Indicator --> SharedUI["Shared Badge primitive"]
    Indicator --> IconLibrary["lucide-react"]
    SharedUI --> UserInterface["User interface"]
    IconLibrary --> UserInterface
```

This separation means that:

- AI processing and provenance logic remain outside the component.
- The component can be reused by unrelated feature areas.
- Visual changes can be made in one implementation.
- Consumers do not need to know the exact icon or badge configuration.

## Dependency Analysis

### Direct Dependencies

| Dependency | Kind | Use |
| --- | --- | --- |
| `lucide-react` | External package | Provides the `Sparkles` icon. |
| `./badge` | Local OpenFrame Frontend Core module | Provides the shared `Badge` primitive. |

### Package and Source Ownership

The component source is maintained in the OpenFrame OSS Library rather than directly in this application repository. The verified source file is available at [ai-generated-badge.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ai-generated-badge.tsx).

This repository consumes the component through the `@flamingo-stack/openframe-frontend-core` package. Changes to the component's implementation should therefore be made in the library and then consumed through an updated package version or preview reference.

## Process Flow

The normal lifecycle is entirely local to the render tree:

```mermaid
flowchart TD
    Start["Feature renders AI-generated content"] --> Invoke["Invoke AIGeneratedBadge"]
    Invoke --> ReadProps["Read optional className"]
    ReadProps --> BuildClasses["Build outer badge classes"]
    BuildClasses --> CreateBadge["Create secondary Badge"]
    CreateBadge --> AddIcon["Add Sparkles icon"]
    AddIcon --> AddLabel["Add AI Generated label"]
    AddLabel --> Display["Display indicator"]
```

There are no loading, error, retry, persistence, or cleanup stages for this module.

## Accessibility and Semantics

The component visibly communicates its meaning through both an icon and text. The text label is the authoritative meaning; the sparkles icon is a visual reinforcement. Because the module does not define interactive behavior, it should not be treated as a button, link, or status control unless a containing component adds an appropriate semantic context.

When the badge is placed beside a heading or generated field, the surrounding content should provide the context that explains what was generated. The component itself does not accept an accessible-label override or additional metadata.

## Testing and Verification Guidance

Tests for consumers or the shared library should verify the observable contract rather than implementation details:

- The `AI Generated` label is rendered.
- The `Sparkles` icon is present.
- The badge uses the `secondary` visual variant.
- The default layout classes are retained.
- A supplied `className` is appended without removing the defaults.
- The component renders consistently without network or state dependencies.

Visual regression coverage is useful when the shared `Badge` primitive or the design tokens behind its `secondary` variant change. Since the module is deliberately small and deterministic, no integration fixture or service mock should be necessary.

## Maintenance Considerations

When modifying the Ui Ai Generated Badge module:

1. Preserve the canonical label unless product terminology changes globally.
2. Keep the icon and spacing compact enough for use beside headings and field values.
3. Avoid adding feature-specific conditions to this shared presentation component.
4. Keep contextual styling extensible through `className`.
5. Update all consumers through the shared component rather than restoring inline badge markup.
6. Verify the published package reference before expecting application consumers to receive a library change.

## Summary

The Ui Ai Generated Badge module is a deterministic, reusable UI primitive for identifying AI-produced content. `AIGeneratedBadge` composes the shared secondary `Badge`, the `lucide-react` `Sparkles` icon, and the fixed `AI Generated` label, while allowing optional contextual classes. Its intentionally narrow scope provides a single source of truth for a visual convention used throughout the OpenFrame frontend.
