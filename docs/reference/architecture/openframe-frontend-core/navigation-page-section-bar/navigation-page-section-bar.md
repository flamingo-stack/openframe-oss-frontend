# Navigation Page Section Bar

The Navigation Page Section Bar is a reusable page-navigation component from the `@flamingo-stack/openframe-frontend-core` artifact. It places a horizontal section navigation bar directly beneath the site header, tracks the section currently being read, and synchronizes that section with the URL hash.

The OpenFrame OSS Frontend consumes this component from the OpenFrame OSS Library. The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/page-section-bar.tsx).

## Purpose And Responsibilities

The Navigation Page Section Bar coordinates four concerns:

- Presents page sections as horizontal tabs.
- Keeps the bar sticky beneath the site header while the reader scrolls.
- Uses scroll-spy state to identify the section currently in view.
- Makes section navigation addressable through hash URLs and same-page links.

It also removes tabs for sections whose anchor elements render no content. This supports pages where a section is conditionally empty, such as a list with no rows.

## Module Boundary

The module exports the following public symbols from the library implementation:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `PageSectionBar` | React component | Renders the sticky section bar and coordinates navigation state. |
| `PageSectionBarProps` | TypeScript interface | Describes the section list, accessible label, optional brand, and optional action link. |
| `SECTION_BAR_HEIGHT_PX` | Constant | Exposes the bar height used when calculating scroll offsets. |
| `PAGE_ANCHOR_SCROLL_MARGIN_CLASS` | Constant | Provides the scroll-margin utility for individual anchored elements. |
| `PAGE_ANCHOR_SCOPE_CLASS` | Constant | Provides the scoped scroll-margin utility for anchored descendants of a page main region. |
| `PAGE_ANCHOR_GAP_PX` | Constant | Represents the gap between the sticky bar and the target heading. |

The component itself does not define page content, fetch section data, or choose application routes. A page supplies ordered section descriptors and renders the corresponding anchor elements elsewhere in the page.

## Architecture Overview

The component is implemented in the shared OpenFrame frontend library and assembled by consuming application pages.

```mermaid
flowchart TD
    AppPage["Consuming application page"] --> PageBar["PageSectionBar"]
    PageBar --> Rendered["useRenderedSections"]
    PageBar --> Header["useHeaderHeight"]
    PageBar --> Spy["useScrollSpy"]
    PageBar --> Container["PageContainer"]
    PageBar --> Nav["StickySectionNav"]
    PageBar --> RuntimeLink["NavLinkAnchorViaRuntime"]
    Rendered --> Anchors["Rendered section anchors"]
    Spy --> Hash["URL hash and active tab"]
    Header --> Offset["Live sticky top and scroll offset"]
    Container --> Nav
```

### Component Relationships

- `PageSectionBar` is the orchestration layer.
- `useRenderedSections` filters the supplied descriptors after mount by inspecting anchor elements in the document.
- `useHeaderHeight` supplies the live height of the site header when it is sticky. The announcement bar is intentionally excluded through the `stuckOnly` option.
- `useScrollSpy` determines the active section, synchronizes the hash, and handles section clicks.
- `PageContainer` supplies the page-width and gutter alignment used by the bar background and its contents.
- `StickySectionNav` owns the visual tab presentation and its loading skeleton.
- `NavLinkAnchorViaRuntime` renders the optional action through the application's runtime-aware navigation behavior.

## Runtime Flow

The component preserves server and first-render consistency by initially treating all supplied sections as rendered. After mounting, it measures the matching anchor elements and observes their child-list mutations.

```mermaid
sequenceDiagram
    participant Page as "Page"
    participant Bar as "PageSectionBar"
    participant Render as "useRenderedSections"
    participant Spy as "useScrollSpy"
    participant Nav as "StickySectionNav"
    participant Browser as "Browser"
    Page->>Bar: Provide ordered section descriptors
    Bar->>Render: Measure section anchor content after mount
    Render-->>Bar: Return rendered descriptors
    Bar->>Spy: Bind active-section tracking and hash sync
    Spy-->>Nav: Supply active section and click handler
    Browser->>Spy: Scroll or select a section tab
    Spy-->>Browser: Update active section and URL hash
    Render-->>Bar: Recalculate after anchor content changes
    Bar-->>Nav: Add or remove tabs
```

## Rendering Behavior

### Sticky Positioning

The bar is rendered as a `PageContainer` with a sticky background region. Its `top` style is set to the current sticky header height, so it follows the header rather than assuming a fixed offset. The bar uses a high stacking order, a bottom border, and the OpenFrame background and border tokens.

The navigation content uses the same page gutter model as the surrounding page:

- Base inset: `px-[var(--spacing-system-lf)]`
- Medium breakpoint inset: `md:px-20`

The bar's orientation is always horizontal.

### Active Section Tracking

`useScrollSpy` receives the filtered section list with these options:

- `syncHash: true` keeps the URL hash aligned with the section being read.
- `aboveFirst: 'none'` leaves all tabs inactive while the reader is above the first section, such as in a hero region.
- `headerOffset` is calculated as the sticky header height plus the bar height plus the anchor gap.

This offset ensures that a section is considered active relative to the content visible below both sticky surfaces.

### Rendered-Section Filtering

A section remains in the bar only when its anchor element has child nodes. The matching element is found by its section `id`.

The filtering lifecycle is:

1. The initial state contains every supplied section. This keeps server output and the first client render aligned.
2. After mount, the hook checks each anchor with `document.getElementById`.
3. Sections with missing or empty anchors are excluded.
4. A `MutationObserver` watches existing anchors for child-list changes.
5. If an anchor later becomes empty, its tab is removed. If content is added again, the section can return to the list.
6. The observer is disconnected when the section list changes or the component unmounts.

Only child-list mutations are observed. Attribute changes and text-only updates that do not alter the anchor's child-node structure do not independently trigger a remeasurement.

### Loading Scope

When the page is inside a loading scope and no sections are available, the component remains mounted so `StickySectionNav` can display its skeleton. When no sections are available outside a loading scope, `PageSectionBar` returns `null` and contributes no layout space.

## Navigation And Hash Behavior

The bar supports two navigation paths:

1. Selecting a section tab delegates to `handleSectionClick` from `useScrollSpy`.
2. Selecting the optional action normally follows its supplied `href`, but a hash-only action is intercepted and routed through the same section-click handler as a tab.

Using the shared handler gives hash-only actions the same header-aware scrolling behavior as tabs. The action is not intercepted when its `href` does not begin with `#`.

The page containing the bar should apply `PAGE_ANCHOR_SCOPE_CLASS` to its main content region. This gives anchored descendants the `scroll-mt-36` margin needed to clear the header, the section bar, and the intended gap. Individual anchors can use `PAGE_ANCHOR_SCROLL_MARGIN_CLASS` when scoped styling is not appropriate.

The implementation documents the offset relationship as:

- Site header: 72 pixels in the documented design assumption.
- Section bar: `SECTION_BAR_HEIGHT_PX`, sourced from `STICKY_SECTION_NAV_HEIGHT_PX`.
- Anchor gap: `PAGE_ANCHOR_GAP_PX`, which is 16 pixels.
- Combined CSS margin: `scroll-mt-36`, representing 144 pixels.

The header height is still read at runtime, so the live scroll behavior can follow the current sticky header state.

## Public API

### `PageSectionBarProps`

```typescript
interface PageSectionBarProps {
  sections: StickyNavSection[];
  label?: string;
  brand?: ReactNode;
  action?: {
    label: ReactNode;
    href: string;
    className?: string;
  };
}
```

#### `sections`

An ordered array of `StickyNavSection` descriptors. The order supplied by the page is the order presented by the bar. Each descriptor must identify the corresponding page anchor through its `id`, because rendered-section detection and scroll-spy behavior use that identity.

The array should remain stable while the section set is unchanged. The component's scroll-spy binding responds when a new array is supplied.

#### `label`

An optional accessible name passed to `StickySectionNav`. Supply a meaningful label when the page has more than one navigation landmark or when the visual context does not sufficiently identify the navigation.

#### `brand`

Optional content rendered before the tabs. This is intended for a product mark and name or similar page-level identity content.

#### `action`

An optional link rendered after the tabs. Its `label` may be any React node, `href` may be an application or external destination, and `className` adds styling classes to the runtime-aware anchor.

Hash-only action links receive special handling. For example, an action with `href: '#pricing'` scrolls through the same section-navigation path as selecting the `pricing` tab.

## Exported Layout Constants

| Constant | Value or source | Usage |
| --- | --- | --- |
| `SECTION_BAR_HEIGHT_PX` | `STICKY_SECTION_NAV_HEIGHT_PX` | Add the bar height to scroll-spy and anchor calculations. |
| `PAGE_ANCHOR_SCROLL_MARGIN_CLASS` | `scroll-mt-36` | Apply to an individual anchored element. |
| `PAGE_ANCHOR_SCOPE_CLASS` | `[&_[id]]:scroll-mt-36` | Apply to a page region so all descendant anchors receive the margin. |
| `PAGE_ANCHOR_GAP_PX` | `16` | Add breathing room between the sticky surfaces and the target content. |

The CSS margin utility is intentionally a literal exported string. Runtime-generated class names would not be emitted by the CSS build process, so the component keeps the utility available as a static class.

## Integration Guidance

A page integrating the Navigation Page Section Bar should:

1. Build a stable, page-order `StickyNavSection[]` list.
2. Give each rendered section an anchor element whose `id` matches the descriptor.
3. Place `PAGE_ANCHOR_SCOPE_CLASS` on the page's main content region.
4. Keep an empty section anchor empty when there is no meaningful content, allowing the bar to hide that tab.
5. Render the bar near the top-level page layout so its sticky background can sit directly below the site header.
6. Provide a loading scope while section data is being discovered if the page needs the navigation skeleton to remain visible.
7. Use a hash-only action only when the destination corresponds to one of the supplied section identifiers.

A minimal usage shape is:

```tsx
<PageSectionBar
  label="Page sections"
  sections={sections}
  brand={brand}
  action={{ label: 'Pricing', href: '#pricing' }}
/>
```

The page must render the corresponding anchors independently. The bar does not create section content or anchor elements for the caller.

## Edge Cases And Failure Modes

### Missing Anchor Element

If an anchor is missing after mount, its section is filtered out on measurement. It may still appear during the initial render because the initial list is preserved for server and hydration consistency.

### Empty Anchor Element

An anchor with no child nodes is treated as not rendered. Its tab is omitted until the anchor receives child content.

### No Sections During Loading

With an active loading scope, an empty section list still renders the navigation shell and its skeleton. Without a loading scope, the component returns `null`.

### Section List Changes

Changing the `sections` array causes the rendered-section measurement effect to rebind and causes scroll-spy state to use the new list. Callers should avoid recreating the array unnecessarily when its contents have not changed.

### Reduced Motion

The sticky background transition disables itself through the `motion-reduce:transition-none` utility. The component does not add a separate motion preference API; visual navigation behavior is delegated to the underlying navigation component and CSS utilities.

### External Action Links

Non-hash action links are not intercepted by `PageSectionBar`. Their navigation behavior remains under `NavLinkAnchorViaRuntime` and the supplied runtime configuration.

## Dependency And Delivery Context

The OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned preview artifact URL recorded for this application: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The Navigation Page Section Bar therefore executes as library code inside the consuming application's page runtime. Its visible behavior depends on the library's `StickySectionNav`, `PageContainer`, header-height hook, scroll-spy hook, loading-scope context, and runtime-aware link implementation rather than on an application-specific route or data service.

## Testing Considerations

Tests for a consuming page should cover:

- All supplied sections appear in the declared order.
- A missing or empty anchor is removed after the post-mount measurement.
- A mutation that adds or removes anchor children updates the tab list.
- The bar remains visible with an empty list inside a loading scope.
- The bar is absent with an empty list outside a loading scope.
- A section click delegates to scroll-spy handling.
- A hash-only action delegates to section handling and prevents default navigation.
- A non-hash action is not intercepted.
- The active section and URL hash change as the reader crosses section boundaries.
- The above-first state has no active tab and no section hash.
- The sticky top style follows the sticky header height.
- Anchor margins clear the header, section bar, and gap.

## Source Of Truth

The implementation and its inline behavioral contract are maintained in the [Page Section Bar source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/page-section-bar.tsx). Changes to the `PageSectionBar` contract, exported constants, or its supporting library components should be reflected here when the consuming artifact is updated.
