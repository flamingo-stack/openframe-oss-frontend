# Dev Card Row

## Overview

The Dev Card Row module provides shared, presentation-only row content for development-section lists in OpenFrame. It standardizes the layout used by delivery, ticket, and future development-section cards while allowing each caller to control the row container and the badges shown on the right.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. The source implementation is [`dev-card-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-card-row.tsx).

## Purpose And Scope

`DevCardRowContent` is the shared row chrome for development-section records. It owns:

- A responsive two-column layout.
- A title, subtitle, and description hierarchy.
- Consistent text sizing, truncation, line clamping, and minimum heights.
- A caller-provided badge column.
- Loading behavior that preserves the loaded row's dimensions.
- Forwarding of list-level `data-*` markers to the rendered row.

The component deliberately does not own navigation, click handling, record fetching, or badge selection. A caller can place it inside a static container or an interactive container and can render any suitable badge set through `rightBadges`.

## Architecture Overview

The module is a small rendering boundary inside the shared development-section component family. Parent list or card components provide record data and interaction semantics; the row component provides consistent visual structure; shared loading and status primitives provide the loading representation.

```mermaid
flowchart LR
    Caller["Development-section caller"] --> Row["DevCardRowContent"]
    Row --> Text["Title, subtitle, description"]
    Row --> Badges["Caller-supplied right badges"]
    Row --> Scope["Loading scope"]
    Scope --> Skeleton["DevCardRowContentSkeleton"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    Skeleton --> Status["StatusBadge loading state"]
    Row --> Markers["Forwarded data-* markers"]
```

The component belongs to the shared development-section area of the upstream frontend-core library. Its two exported core identities are:

- `DevCardRowContent`, the row renderer.
- `DevCardRowContentProps`, the public props contract.

The skeleton helper is intentionally private to the module and is selected internally when loading is active.

## Component Contract

### Dev Card Row Content

`DevCardRowContent` accepts a record's display fields and a React node for the badge column.

```typescript
interface DevCardRowContentProps {
  title: string;
  subtitle: string;
  description: string;
  emptyDescription?: string;
  rightBadges: ReactNode;
  loading?: boolean;
  [marker: `data-${string}`]: unknown;
}
```

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Renders as the primary heading with two-line clamping. |
| `subtitle` | `string` | Yes | Renders as uppercase secondary metadata on one line. |
| `description` | `string` | Yes | Renders as a three-line-clamped description. |
| `emptyDescription` | `string` | No | Replaces the description when `description` is empty. Defaults to `No description provided`. |
| `rightBadges` | `ReactNode` | Yes | Supplies the complete badge content for the right column. |
| `loading` | `boolean` | No | Forces the row to render its loading skeleton. |
| `data-*` markers | `unknown` | No | Allows list markers to be forwarded to the row root, including `data-loading-item`. |

The component also checks `useLoadingScope()`. Consequently, either an active loading scope or the explicit `loading` prop causes the skeleton path to render.

## Layout And Visual Structure

The loaded row has two logical regions:

1. **Text column** — title, subtitle, and description blocks.
2. **Badge column** — vertically stacked caller-provided badges.

On narrow layouts the regions stack vertically. At the `content-md` breakpoint, the row switches to a horizontal arrangement. The text blocks use fixed minimum-height tokens so rows align when displayed in a grid even when individual values have different lengths.

```mermaid
flowchart TD
    Root["Row inner container"] --> TextColumn["Text column"]
    Root --> BadgeColumn["Badge column"]
    TextColumn --> TitleBlock["Title block, h3, two-line clamp"]
    TextColumn --> SubtitleBlock["Subtitle block, h5, uppercase"]
    TextColumn --> DescriptionBlock["Description block, h4, three-line clamp"]
    BadgeColumn --> BadgeStack["Caller-provided vertical badge stack"]
```

### Text Blocks

- The title is rendered as an `h3`, supports word breaking, and is clamped to two lines. On larger content layouts it also uses truncation behavior.
- The subtitle is rendered as a `p` element with uppercase styling and single-line truncation. The documented use case is compact metadata such as an update marker, issue number, or review label.
- The description is rendered as a `p` element and clamped to three lines. Empty descriptions use the configurable fallback copy.

The component keeps the structural wrappers separate from the semantic heading and paragraphs. This allows the fixed-height layout classes to remain stable while the text itself changes.

## Badge Ownership

The row owns the badge column's placement and vertical spacing, but it does not decide which badges appear. The caller supplies `rightBadges` as a `ReactNode`.

This design supports different surfaces without adding surface-specific conditionals to the shared row:

- Delivery rows can render two badges.
- Ticket rows can render one or two badges.
- Future development sections can render another badge combination.

The caller remains responsible for the badge components, their order, and any badge-specific behavior. The row only places them in a non-shrinking, start-aligned vertical column.

## Loading Behavior

Loading is resolved before any record fields are rendered. The component enters the loading path when either condition is true:

1. `useLoadingScope()` reports an active loading scope.
2. The `loading` prop is explicitly true.

The private skeleton mirrors the loaded row's structural layout:

- A full-width `h3` text skeleton occupies the title block.
- A half-width `h5` text skeleton occupies the subtitle block.
- A full-width three-line `h4` text skeleton occupies the description block.
- A loading `StatusBadge` represents the fixed status-badge footprint.

The skeleton root is marked `aria-hidden`, preventing placeholder content from being announced as record content. Loading markers are forwarded through the same `loadingItemProps` path used by the loaded row.

```mermaid
flowchart TD
    Start["Row render"] --> ScopeCheck{"Loading scope active?"}
    ScopeCheck -->|"Yes"| Skeleton["Render row skeleton"]
    ScopeCheck -->|"No"| PropCheck{"loading prop true?"}
    PropCheck -->|"Yes"| Skeleton
    PropCheck -->|"No"| Loaded["Render record content"]
    Skeleton --> SkeletonText["Render title, subtitle, description skeletons"]
    Skeleton --> SkeletonBadge["Render loading status badge"]
    Loaded --> Fallback{"Description empty?"}
    Fallback -->|"Yes"| EmptyCopy["Render emptyDescription fallback"]
    Fallback -->|"No"| Description["Render supplied description"]
```

The fixed block heights are important: the in-flight row does not change the grid geometry when the record arrives. Lists should render loading rows through their own row component rather than replacing the entire list with a parent-level skeleton, so each row keeps the same markers and structure.

## Data And Interaction Flow

`DevCardRowContent` is intentionally behavior-free. It receives already-prepared display strings and a badge node, then returns the corresponding row content. Navigation and click behavior belong to the wrapper supplied by the caller.

```mermaid
sequenceDiagram
    participant List as Development-section list
    participant Wrapper as Row wrapper
    participant Content as DevCardRowContent
    participant Scope as Loading scope
    participant UI as Rendered row
    List->>Wrapper: Provide record and interaction container
    Wrapper->>Content: Pass title, subtitle, description, badges
    Content->>Scope: Read loading state
    alt Loading is active
        Scope-->>Content: Loading signal
        Content-->>UI: Render dimension-matched skeleton
    else Record is available
        Scope-->>Content: Loaded signal
        Content-->>UI: Render text blocks and caller badges
    end
    UI-->>Wrapper: Preserve caller-owned click or navigation behavior
```

The row does not fetch data, mutate state, subscribe to records, or perform navigation. This separation lets the same visual contract work in static delivery cards and interactive ticket cards.

## Dependencies

The implementation imports the following shared primitives from the upstream frontend-core library:

| Dependency | Role |
| --- | --- |
| `TEXT_LINES_MIN` from `styles/component-sizes` | Supplies minimum-height classes for the one-line and three-line text regions. |
| `TextLineSkeleton` from `loading/unified-skeleton` | Renders title, subtitle, and description placeholders. |
| `loadingItemProps` from `ui/loading-scope` | Forwards loading/list marker attributes to the row root. |
| `useLoadingScope` from `ui/loading-scope` | Reports whether the surrounding loading scope is active. |
| `StatusBadge` from `ui/status-badge` | Represents the fixed status-badge footprint during loading. |
| `ReactNode` | Types caller-supplied badge content. |

The consuming OpenFrame OSS Frontend application obtains this module through the pinned upstream npm artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Row["DevCardRowContent"]
    Row --> Sizes["Component size tokens"]
    Row --> Loading["Loading scope and skeleton primitives"]
    Row --> Badge["Status badge primitive"]
```

## Accessibility And Semantics

- The loaded title uses an `h3`, establishing a heading-level entry for the row content.
- Subtitle and description content use paragraph semantics.
- The loading skeleton root uses `aria-hidden` so placeholder bars are not treated as meaningful content by assistive technology.
- The component does not impose a button or link role. If the row is interactive, the caller must provide the appropriate semantic wrapper and interaction behavior.

## Extension Guidelines

When adding a new development-section surface:

1. Prepare the title, subtitle, and description strings in the parent feature.
2. Choose a surface-specific `emptyDescription` where generic fallback copy is not appropriate.
3. Provide the complete badge content through `rightBadges`.
4. Wrap the row in the correct caller-owned container, such as a static element or an interactive button.
5. Forward any list markers as `data-*` props.
6. Reuse the component's loading behavior rather than creating a separate parent-level row skeleton.

Avoid adding navigation, API calls, record-specific branching, or badge-specific rules to `DevCardRowContent`. Those responsibilities belong to the surrounding feature components.

## Source Reference

The authoritative implementation and inline design notes are maintained in the upstream OpenFrame OSS Library:

- [`dev-card-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-card-row.tsx)

This module documentation describes the version identified by the source link above.