# Navigation Sticky Section Nav

The Navigation Sticky Section Nav module provides reusable in-page navigation for long, sectioned views. It combines a presentational navigation component with a scroll-spy hook: `StickySectionNav` renders a vertical table of contents or a horizontal sticky bar, while `useSectionNavigation` keeps the selected section synchronized with user clicks and window scrolling.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, the artifact is consumed at version `0.0.977` through the package preview registry. The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/sticky-section-nav.tsx).

## Module Scope

The module has three core exports:

| Export | Kind | Responsibility |
| --- | --- | --- |
| `StickyNavSection` | TypeScript interface | Describes a navigable section with an `id` and display `label`. |
| `StickySectionNav` | React component | Renders the navigation, active-state treatment, loading skeleton, and responsive orientation. |
| `useSectionNavigation` | React hook | Adds section IDs, performs offset-aware scrolling, and derives the active section from the page scroll position. |

The module does not fetch section data or define page-specific routes. A consuming page supplies section metadata and element references, then decides where the navigation is placed in its layout.

## Architecture Overview

The module separates page integration from navigation presentation. Pages own section elements and their references. The hook translates those references into active state and click behavior. The component consumes that state and renders the appropriate navigation surface.

```mermaid
flowchart TD
    Page["Sectioned Page"] --> Refs["Section IDs and Element Refs"]
    Refs --> Hook["useSectionNavigation"]
    Hook --> State["Active Section and Click Handler"]
    State --> Nav["StickySectionNav"]
    Nav --> Vertical["Vertical Table of Contents"]
    Nav --> Horizontal["Horizontal Sticky Bar"]
    Nav --> Loading["Loading Skeleton"]
    Hook --> Scroll["scrollElementIntoView"]
```

### Runtime Ownership

- **The consuming page** owns the section order, labels, DOM placement, and navigation container positioning.
- **`useSectionNavigation`** owns active-section state, ID assignment, click scrolling, and scroll-spy updates.
- **`StickySectionNav`** owns visual layout, active indicators, responsive horizontal scrolling, accessibility state, and loading presentation.
- **Shared library primitives** provide scrolling, buttons, links, loading scope, skeleton text, class composition, and scroll-edge shadows.

## Data Model

`StickyNavSection` is intentionally small:

```typescript
interface StickyNavSection {
  id: string;
  label: string;
}
```

The `id` is used in three places:

1. It identifies the section in the navigation data.
2. It resolves the target element through `document.getElementById`.
3. It becomes the fragment in horizontal links, such as `#overview`.

The label is rendered as the visible text for the vertical button or horizontal link. Section IDs should therefore be unique within the page and stable for the lifetime of the navigation.

The hook accepts a related structure that adds a reference to each section:

```typescript
type SectionTarget = {
  id: string;
  ref: React.RefObject<HTMLElement>;
};
```

The component and hook are commonly used together, but they remain independently usable. A page may provide its own active-section logic and call `StickySectionNav` directly, or use the hook's returned values with another navigation surface.

## Component API

### `StickySectionNav`

`StickySectionNav` accepts the following behavior and presentation inputs:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `sections` | `StickyNavSection[]` | Required | Sections to render. An empty array inside a loading scope displays the skeleton. |
| `activeSection` | `string` | Required | ID of the section currently being read. |
| `onSectionClick` | `(sectionId: string) => void` | Required | Callback invoked when a user selects a section. |
| `className` | `string` | None | Additional classes for the navigation surface. |
| `ribbonPosition` | `'left' \| 'right'` | `'left'` | Places the vertical rail and active ribbon on either side. |
| `ribbonColor` | `string` | `var(--color-accent-primary)` | Inline background color for the active vertical ribbon. |
| `orientation` | `'vertical' \| 'horizontal'` | `'vertical'` | Selects the table-of-contents layout or the page-wide bar layout. |
| `brand` | `React.ReactNode` | None | Horizontal-only content shown at the start of the bar on wide content areas. |
| `action` | `React.ReactNode` | None | Horizontal-only link or button shown at the end of the bar on wide content areas. |
| `label` | `string` | None | Accessible name applied to the navigation element. |

The component's props interface is internal to the source module, but the runtime API above is observable from the component signature and implementation.

### Vertical Orientation

Vertical orientation is the default and is intended for a table of contents beside a document or detail view.

- Each section occupies a 40-pixel row.
- A one-pixel border-colored rail spans the complete list.
- The active section receives a four-pixel, 24-pixel-high ribbon.
- The ribbon can be placed on the left or right with `ribbonPosition`.
- Each item is rendered as a tab-style button.
- The active item exposes `aria-current="location"` and `data-state="active"`.
- The navigation height is calculated as `sections.length * 40` pixels so the rail covers every row.

The active ribbon is visual decoration; the matching `aria-current` value communicates the same reading position to assistive technology.

### Horizontal Orientation

Horizontal orientation is intended for a bar across a page, commonly positioned below a page header by the consuming layout.

- The bar has a fixed 56-pixel height.
- Optional `brand` content appears at the start on wide content areas.
- Sections are rendered as pills on narrow areas and as full-height tabs at the content `lg` breakpoint.
- The section row is horizontally scrollable when the items do not fit.
- `ScrollShadow` supplies the scrolling surface and edge fades.
- Optional `action` content appears at the end on wide content areas.
- When the active section changes, the active pill is automatically scrolled into view if necessary.
- Horizontal items use fragment links but prevent the browser's default navigation so the supplied callback controls scrolling.

The exported source constants define the shared dimensions used by the bar and its skeleton:

| Constant | Value | Meaning |
| --- | --- | --- |
| `STICKY_SECTION_NAV_HEIGHT_CLASS` | `h-14` | Utility class for the 56-pixel bar height. |
| `STICKY_SECTION_NAV_HEIGHT_PX` | `56` | Pixel equivalent of the bar height. |
| `STICKY_SECTION_NAV_SKELETON_COUNT` | `5` | Default number of placeholder sections. |

## Navigation State Flow

The hook uses a deliberately simple scroll-spy algorithm. It treats the first section as the fallback active section, then searches from the last section toward the first section for the last target whose `offsetTop` is at or above the adjusted scroll position.

```mermaid
flowchart LR
    ScrollEvent["Window Scroll"] --> Throttle["100 ms Timer"]
    Throttle --> Position["scrollY + offset + 50"]
    Position --> Scan["Scan Sections in Reverse"]
    Scan --> Active["Set Active Section"]
    Active --> Render["Update Navigation State"]
    Click["Section Click"] --> Target["Find Element by ID"]
    Target --> SetClick["Set Active Section Immediately"]
    Target --> Smooth["Offset-Aware Smooth Scroll"]
    SetClick --> Render
    Smooth --> Pause["Pause Scroll Spy for 500 ms"]
```

### Initial State

The hook initializes `activeSection` from the first section's ID. If no sections are supplied, the initial value is an empty string. A scroll check also runs immediately after the scroll listener is installed, allowing the active state to reflect the initial viewport position.

### Click Handling

`handleSectionClick` performs these steps:

1. Resolve the target with `document.getElementById(sectionId)`.
2. Return without changing state if the target does not exist.
3. Temporarily mark scrolling as click-originated.
4. Set the requested section active immediately for responsive feedback.
5. Call `scrollElementIntoView` with `headerOffset: offset`.
6. Re-enable scroll-spy updates after 500 milliseconds.

The offset represents sticky chrome above the section target, such as a header or section navigation bar. The canonical scrolling helper keeps this behavior consistent with other anchor surfaces in the library.

### Scroll Spy

The scroll listener is throttled with a trailing 100-millisecond timeout. During the click-originated pause, scroll events are ignored so the intermediate positions of a smooth scroll do not overwrite the selected item. Once active, the algorithm computes:

```text
scroll position = window.scrollY + offset + 50
```

It then checks section elements in reverse order and selects the last section whose `offsetTop` is no greater than that position. This makes the active state advance as the reader crosses section boundaries.

## Loading Behavior

When `useLoadingScope()` reports a loading state and `sections` is empty, `StickySectionNav` renders an internal skeleton instead of an empty navigation.

The skeleton mirrors the selected orientation:

- Vertical mode renders the rail, rows, and tab-shaped text placeholders.
- Horizontal mode renders the 56-pixel bar, optional brand and action slots, and pill-shaped placeholders.
- Placeholder widths cycle through five fixed widths, preventing layout movement caused by random placeholder sizing.
- The skeleton is marked `aria-hidden`; the horizontal skeleton is also inert so it cannot receive interaction while content is loading.

If a page supplies sections while the loading scope is active, the component renders the supplied section labels rather than replacing them with a skeleton. This allows page-owned loading copy to remain visible.

## Accessibility And Interaction

The module includes several accessibility-oriented behaviors:

- Both orientations render a semantic `nav` element.
- The optional `label` prop supplies an accessible navigation name.
- The currently read section uses `aria-current="location"`.
- Horizontal links retain fragment destinations while routing the interaction through `onSectionClick`.
- The loading skeleton is hidden from assistive technology.
- Vertical controls use the shared `Button` component's tab variant, preserving the library's focus and interaction conventions.
- Horizontal controls include a visible focus ring and use the shared link primitive.

Consumers should provide meaningful labels and unique IDs. The component does not sanitize, normalize, or deduplicate section IDs.

## Layout And Styling Contract

The implementation relies on OpenFrame Design System utility classes and shared primitives rather than page-specific CSS. Important layout assumptions are:

- A vertical row is `h-10`, so changing the row height requires updating the rail height calculation and skeleton.
- A horizontal bar is `h-14`, corresponding to `STICKY_SECTION_NAV_HEIGHT_PX`.
- The horizontal row owns overflow through `ScrollShadow`; consumers should not introduce a second competing scrolling element around the section pills.
- The horizontal bar hides brand and action slots below the content `lg` breakpoint.
- The consuming page is responsible for applying sticky positioning through `className` or its surrounding layout.
- The `offset` supplied to the hook must account for the sticky elements that would otherwise cover a target after scrolling.

## Component Interaction Details

```mermaid
sequenceDiagram
    participant Page as Sectioned Page
    participant Hook as useSectionNavigation
    participant Nav as StickySectionNav
    participant DOM as Document
    participant Scroll as Scroll Helper

    Page->>Hook: Provide IDs and element refs
    Hook-->>Page: activeSection and handleSectionClick
    Page->>Nav: Provide sections, activeSection, callback
    Nav-->>Page: Render vertical or horizontal navigation
    Page->>Nav: User selects a section
    Nav->>Page: Invoke onSectionClick(sectionId)
    Page->>Hook: Call handleSectionClick(sectionId)
    Hook->>DOM: Find target by ID
    Hook->>Scroll: Scroll target with header offset
    Scroll-->>DOM: Move target into view
    Hook-->>Nav: Active section changes immediately
    DOM-->>Hook: Scroll events
    Hook-->>Nav: Scroll spy updates active section
```

## Integration Pattern

A typical consumer creates section metadata and refs, passes them to the hook, and binds the returned values to the component:

```tsx
'use client';

import { useRef } from 'react';
import {
  StickySectionNav,
  useSectionNavigation,
} from '@flamingo-stack/openframe-frontend-core';

export function DetailPage() {
  const overviewRef = useRef<HTMLElement>(null);
  const activityRef = useRef<HTMLElement>(null);

  const sectionTargets = [
    { id: 'overview', ref: overviewRef },
    { id: 'activity', ref: activityRef },
  ];
  const sections = sectionTargets.map(({ id }) => ({
    id,
    label: id === 'overview' ? 'Overview' : 'Activity',
  }));

  const { activeSection, handleSectionClick } = useSectionNavigation(sectionTargets, {
    offset: 100,
  });

  return (
    <>
      <StickySectionNav
        sections={sections}
        activeSection={activeSection}
        onSectionClick={handleSectionClick}
        label="Page sections"
      />
      <main>
        <section ref={overviewRef}>Overview content</section>
        <section ref={activityRef}>Activity content</section>
      </main>
    </>
  );
}
```

The example illustrates the contract rather than prescribing a page layout. In a real page, the section labels should be explicit data rather than derived from IDs, and the navigation should be placed where the page's sticky layout requires it.

## Responsive Behavior

The component does not switch orientation automatically. The consumer selects `orientation` and may render different configurations at different breakpoints if required. Within horizontal mode, the component itself adapts its presentation:

- Narrow content areas use horizontally scrollable pills.
- Wide content areas show full-height tabs, plus optional brand and action regions.
- The active item is kept visible inside the scroll row after active-state changes.

Vertical mode remains a full-width list of rows and does not add an internal scroll container.

## Failure Modes And Edge Cases

| Situation | Behavior |
| --- | --- |
| `sections` is empty outside a loading scope | The navigation renders with no section rows. The hook's active state is an empty string. |
| A clicked ID has no matching DOM element | The click handler returns without scrolling. |
| A referenced element has no ID | The hook assigns the section's ID to the element during its effect. |
| Section order changes | The hook rebinds the ID-assignment and scroll-spy effects to the new section list. |
| The active horizontal pill is outside the visible row | The row scrolls smoothly so the pill becomes visible, with a small left-side cushion. |
| A smooth click scroll emits intermediate scroll events | Scroll-spy updates are ignored for 500 milliseconds. |
| A target is covered by sticky chrome | Increase `offset` so the shared scroll helper positions the target below that chrome. |
| The active ID is not in `sections` | No item is marked active; the vertical rail and horizontal bar still render. |

## Testing Considerations

Tests for consumers or future changes should cover:

- The first section is active before any scroll occurs.
- Clicking a valid section updates active state and invokes offset-aware scrolling.
- Clicking a missing section ID does not throw or attempt to scroll.
- Missing target IDs are assigned from the section definitions.
- Scroll-spy selection advances at the expected offset boundary.
- Scroll-spy updates are suppressed during click-originated scrolling and resume afterward.
- Vertical mode places the active ribbon on either requested side.
- Horizontal mode preserves the active pill's visibility when the row overflows.
- Loading scope plus empty sections renders the matching skeleton.
- `aria-current`, navigation labels, and skeleton hiding behavior remain intact.

## Dependency Map

```mermaid
flowchart LR
    Module["Navigation Sticky Section Nav"] --> ScrollHelper["scrollElementIntoView"]
    Module --> LoadingScope["useLoadingScope"]
    Module --> ButtonPrimitive["Button"]
    Module --> LinkPrimitive["Next Link Shim"]
    Module --> Skeleton["TextLineSkeleton"]
    Module --> Shadow["ScrollShadow"]
    ScrollHelper --> AnchorBehavior["Offset-Aware Anchor Scrolling"]
    LoadingScope --> LoadingUI["Orientation-Matched Skeleton"]
    Shadow --> HorizontalOverflow["Horizontal Overflow and Edge Fades"]
```

These dependencies are internal primitives of the OpenFrame OSS Library. The current application consumes the assembled library artifact rather than reimplementing these primitives locally.

## Operational Guidance

When adding the module to a page:

1. Define stable, unique section IDs.
2. Keep the section metadata order identical to the visual order in the page.
3. Use refs for the actual section elements when using `useSectionNavigation`.
4. Set `offset` to the height of sticky content above section targets.
5. Pass an accessible `label` when a page has more than one navigation landmark.
6. Use horizontal mode only when the page layout can provide an appropriate sticky placement.
7. Preserve the shared `ScrollShadow` pattern rather than wrapping the horizontal row in another scrolling container.
8. Verify loading behavior inside the same loading scope used by the surrounding page.

## Source Reference

The implementation documented here is defined in the OpenFrame OSS Library, not in this application's source tree. Refer to the [versioned sticky section navigation implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/sticky-section-nav.tsx) for exact source-level changes and exported constants.
