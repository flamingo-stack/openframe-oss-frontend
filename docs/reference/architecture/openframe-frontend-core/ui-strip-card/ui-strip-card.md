# Ui Strip Card

The Ui Strip Card module provides a reusable card surface with a distinct head strip and body region. It is implemented by the `StripCard` component in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this application through the shared frontend component library.

The component standardizes card framing, spacing, typography, optional leading content, captions, density variants, and loading-state behavior. Its loading representation preserves the same outer geometry while replacing the heading with text skeletons.

Source implementation: [Strip Card in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/strip-card.tsx).

## Module Role

Ui Strip Card is a presentation-layer primitive rather than a data-fetching or state-management module. Callers provide the heading content and body content; the component supplies the visual frame and coordinates with the loading-scope context when the heading is not yet available.

Its design reflects an information-card pattern:

- The head uses the card surface and contains an optional mark, a title, and an optional caption.
- A border separates the head from the body.
- The body uses the page background surface and grows to fill the available card height.
- A shared frame ensures that adjacent cards have consistent borders, radius, overflow, and insets.
- A `roomy` density increases both head and body padding for cards whose heading area carries more supporting content.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Feature or Page Caller"] --> StripCard["StripCard"]
    StripCard --> LoadingScope["Loading Scope Context"]
    StripCard --> ClassMerge["cn Class Merge Utility"]
    StripCard --> LoadedCard["Loaded Card Frame"]
    LoadingScope --> LoadingDecision{"Loading Scope and Empty Title?"}
    LoadingDecision -->|"No"| LoadedCard
    LoadingDecision -->|"Yes"| SkeletonCard["Strip Card Skeleton"]
    SkeletonCard --> TextSkeleton["Text Line Skeleton"]
    Caller --> Body["Caller-Owned Body Content"]
    LoadedCard --> Body
    SkeletonCard --> InertBody["Inert Caller-Owned Body"]
```

The component has two render paths:

1. **Loaded path**: renders the normal frame, head, title, optional caption, and body.
2. **Skeleton path**: renders the same frame and spacing, replaces the title and caption with skeleton bars, and marks the body inert while its child components provide their own loading visuals.

## Core Components

### Strip Card

`StripCard` is the public React component. It is a client component and accepts structured head content plus arbitrary React body content.

### Strip Card Props

The public props are:

```typescript
export interface StripCardProps {
  lead?: ReactNode;
  title: ReactNode;
  caption?: ReactNode;
  titleAs?: 'h3' | 'h4' | 'p';
  density?: 'default' | 'roomy';
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
}
```

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `lead` | `ReactNode` | — | Content before the title, intended for a 24px icon, step number, or similar mark. |
| `title` | `ReactNode` | required | Main heading content. It also controls whether the loading-scope skeleton path is selected when empty. |
| `caption` | `ReactNode` | — | Quieter supporting line below the title. |
| `titleAs` | `'h3' \| 'h4' \| 'p'` | `'h3'` | Element used for the title while retaining the component's title typography class. |
| `density` | `'default' \| 'roomy'` | `'default'` | Selects standard or larger head and body insets. |
| `children` | `ReactNode` | — | Content rendered in the body. |
| `className` | `string` | — | Additional classes applied to the outer frame. |
| `bodyClassName` | `string` | — | Additional classes applied to the body region. |

`title` is typed as required even though an empty title is meaningful during loading. This allows a caller to pass a value that becomes available later while the loading scope supplies the visual placeholder.

## Component Structure

The loaded card is composed of one outer frame and two regions:

```mermaid
flowchart LR
    Frame["Outer Frame"] --> Head["Head Strip"]
    Head --> Lead["Optional Lead"]
    Head --> HeadText["Title and Caption Stack"]
    HeadText --> Title["Configured Title Element"]
    HeadText --> Caption["Optional Caption"]
    Frame --> Body["Body Region"]
    Body --> Children["Caller Children"]
```

### Outer Frame

The frame uses a full-height flex column with a minimum width of zero, hidden overflow, a medium radius, a border, and the ODS card surface. The `h-full` and `min-w-0` choices allow the card to participate safely in equal-height rows and constrained layouts.

### Head Strip

The head is a horizontally aligned flex row with a standard system gap and a bottom border. The head padding is selected by `density`:

- `default`: medium system padding.
- `roomy`: large system padding.

The lead is shrink-resistant, so an icon or numeric marker does not collapse when the title is long. The text stack is allowed to shrink and uses `min-w-0`, which is important when the card is placed in a narrow grid or horizontal row.

### Title And Caption

The title element is selected from `titleAs`, but receives the shared `text-h3` typography class and a zero-margin class. The caption is rendered only when it is truthy and uses secondary text color with `text-h6` typography.

Because the implementation checks `caption` by truthiness, an empty string does not produce a caption line. A non-empty React node does.

### Body Region

The body is a growing flex column with a page-background surface. Its spacing changes with density:

- `default`: medium horizontal, top, and internal gap spacing, with a larger bottom inset.
- `roomy`: large padding on all sides and a large internal gap.

`bodyClassName` is merged after the base body classes, allowing a caller to add or override utility classes through the shared class-merging helper.

## Loading Behavior

Ui Strip Card integrates with `useLoadingScope`. When the component is inside an active loading scope and `title` is empty, it renders the private `StripCardSkeleton` implementation instead of the normal head.

```mermaid
flowchart TD
    Render["Render StripCard"] --> ReadScope["Read Loading Scope"]
    ReadScope --> CheckTitle{"Loading Scope Active and Title Empty?"}
    CheckTitle -->|"No"| Normal["Render Title and Caption"]
    CheckTitle -->|"Yes"| Skeleton["Render Skeleton Head"]
    Skeleton --> PreserveLead["Keep Lead Content"]
    Skeleton --> TitleBar["Render h3 Skeleton Bar"]
    Skeleton --> CaptionCheck{"Caption Prop Was Provided?"}
    CaptionCheck -->|"Yes"| CaptionBar["Render h6 Skeleton Bar"]
    CaptionCheck -->|"No"| BodyInert["Render Body as Inert"]
    CaptionBar --> BodyInert
    Normal --> BodyLive["Render Body Normally"]
```

The skeleton path deliberately preserves the card frame, density, lead, and body content. This prevents layout shifts while allowing the body components to draw their own skeletons. The head is marked `aria-hidden` because its bars are visual placeholders rather than meaningful content. The body is marked `inert`, preventing interaction with incomplete content while it is being read.

The skeleton receives a boolean caption flag rather than the caption node itself. This keeps the placeholder representation independent of the caption's eventual content while preserving whether the loaded card reserves a second text line.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Page as "Page or Feature"
    participant Card as "StripCard"
    participant Scope as "Loading Scope"
    participant Skeleton as "TextLineSkeleton"

    Page->>Card: Provide title, optional lead, caption, and children
    Card->>Scope: Read loading state
    alt Loading scope active and title empty
        Card->>Skeleton: Request h3 title bar
        Card->>Skeleton: Request h6 caption bar when applicable
        Card-->>Page: Return preserved frame with inert body
    else Content available
        Card-->>Page: Return live head and body
    end
```

There is no network request, mutation, or internal data cache in this module. All content and loading timing originate from the caller and its surrounding application state.

## Styling And Layout Contracts

The implementation centralizes the layout contract in constants and helper functions:

| Contract | Effect |
| --- | --- |
| `FRAME_CLASS` | Establishes the card's height, flex direction, clipping, radius, border, and card surface. |
| `HEAD_CLASS` | Aligns lead and text, applies the standard gap, and draws the head separator. |
| `HEAD_TEXT_CLASS` | Lets the title stack fill available width while permitting truncation or wrapping behavior from its children. |
| `LEAD_CLASS` | Keeps leading content aligned and prevents it from shrinking. |
| `headPadding(roomy)` | Selects medium or large head inset. |
| `bodyClass(roomy)` | Selects body surface, growth behavior, gap, and density-specific padding. |

Classes are combined through `cn`, which composes `clsx` values and applies Tailwind merge semantics. This allows caller-supplied classes to participate without leaving duplicate conflicting utility classes in the final class list.

The component also relies on ODS design tokens, including card and page surfaces, border color, text colors, typography sizes, and system spacing variables. Consumers should prefer the existing density and class hooks rather than duplicating the frame in feature code.

## Usage Pattern

A typical loaded card supplies a lead, title, caption, and body content:

```tsx
<StripCard
  lead={<StatusIcon />}
  title="Device health"
  caption="Current status across the selected fleet"
>
  <DeviceHealthSummary />
</StripCard>
```

A card with a more spacious information treatment uses `roomy` density:

```tsx
<StripCard
  density="roomy"
  title="Getting started"
  caption="Complete these steps to prepare your workspace"
>
  <OnboardingSteps />
</StripCard>
```

When a parent loading scope is active, the caller can leave the title empty while retaining the intended lead, caption presence, and body structure:

```tsx
<LoadingScope>
  <StripCard lead={<SetupIcon />} title="" caption="Preparing setup details">
    <SetupDetailsSkeleton />
  </StripCard>
</LoadingScope>
```

The exact loading-scope provider setup belongs to the surrounding feature. Ui Strip Card only reads the boolean context and does not own that provider.

## Accessibility Considerations

- Use `titleAs` to preserve the correct heading hierarchy for the containing page. The default is `h3`, but `h4` or `p` can be selected when the surrounding document structure requires it.
- Provide a meaningful `title` when the card is loaded. The title is the primary semantic identifier of the card.
- Treat `lead` as supporting content. If it conveys information not present in the title, the supplied element should provide an appropriate accessible label.
- Skeleton bars are hidden from assistive technology with `aria-hidden` because they do not convey content.
- The loading body is inert so users cannot operate controls that are still being populated.
- Keep body controls accessible through their own labels and semantics; the card does not add a role or label to the body automatically.

## Integration Boundaries

Ui Strip Card is supplied by the `@flamingo-stack/openframe-frontend-core` package at the pinned preview version recorded for this application: `0.0.977`. The module's runtime responsibilities are assembled from shared library primitives:

- `useLoadingScope` reads the nearest loading-scope state.
- `TextLineSkeleton` renders the title and optional caption placeholders.
- `cn` merges base and caller-provided classes.

The card itself does not depend on application routes, GraphQL operations, NATS subjects, device APIs, or persistent state. Those concerns remain in the body content and the feature that supplies it.

## Testing And Maintenance Guidance

When changing Ui Strip Card, verify the following scenarios:

1. A default-density card renders a lead, title, caption, and body with the expected head separator.
2. A roomy card increases both head and body insets.
3. `titleAs` selects `h3`, `h4`, or `p` without changing the shared title typography.
4. A missing or empty caption does not reserve an unnecessary caption line.
5. `className` applies to the frame and `bodyClassName` applies only to the body.
6. A long title remains compatible with constrained widths because the head text stack can shrink.
7. An active loading scope with an empty title renders skeleton bars rather than an empty heading.
8. The skeleton preserves the lead and body geometry, marks the head as hidden from assistive technology, and makes the body inert.
9. A loading scope with a non-empty title still renders the live card.
10. Body children remain caller-owned and are not replaced by the card's title skeleton logic.

The source file and its shared primitives are maintained in the OpenFrame Frontend Core library: [strip-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/strip-card.tsx).

## Summary

Ui Strip Card is a small but foundational layout primitive for consistent information-card presentation. It combines a token-based frame, configurable semantic title element, optional lead and caption, two spacing densities, caller-controlled body content, and geometry-preserving loading behavior. Its deliberately narrow responsibility makes it suitable for reuse across pages while leaving data, business logic, and body-specific loading states to feature modules.
