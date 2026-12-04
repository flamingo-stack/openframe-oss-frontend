# Features Section Selector

The Features Section Selector is a reusable client-side navigation component from the `@flamingo-stack/openframe-frontend-core` artifact. It presents a set of named sections with exactly one active section, emits section changes to its parent, and adapts its presentation for desktop and compact layouts.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application. The source file is [section-selector.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/section-selector.tsx).

## Purpose and Responsibilities

Features Section Selector is responsible for the presentation and interaction model of section navigation. It does not load section data, render the selected section's content, persist selection state, or update the URL. The consuming page owns the `activeSection` value and implements `onSectionChange`.

Its responsibilities are to:

- Render each supplied section as an accessible tab-like button.
- Identify the active section through `activeSection`.
- Notify the parent when a section is selected.
- Exclude disabled sections from keyboard navigation and tab-stop selection.
- Support pointer, keyboard, and touch-oriented interaction.
- Keep the active tab visible when the vertical layout becomes a horizontal strip below the large-content breakpoint.
- Apply shared button, badge, spacing, and color styles while allowing controlled customization.

## Architecture Overview

The module is a small composition layer around the shared `Button`, `StatusBadge`, and `cn` utilities from the OpenFrame frontend core library. `SectionSelector` owns the list-level behavior. Its private `SectionButton` child owns the rendering of one `SectionItem`.

```mermaid
flowchart TD
    Consumer["Consuming page"] -->|"sections and activeSection"| Selector["SectionSelector"]
    Selector -->|"one item per section"| Button["SectionButton"]
    Button --> SharedButton["Shared Button"]
    Button --> Badge["StatusBadge when configured"]
    Selector -->|"onSectionChange(sectionId)"| Consumer
    Selector -->|"active tab focus and strip scrolling"| Browser["Browser interaction APIs"]
```

### Component Boundaries

| Component | Visibility | Responsibility |
| --- | --- | --- |
| `SectionItem` | Public interface | Describes one selectable section and its optional presentation metadata. |
| `SectionSelectorProps` | Public interface | Defines controlled selection, layout, sizing, disabled state, and styling options. |
| `SectionSelector` | Public component and default export | Renders the tab list, manages keyboard navigation, and keeps the active strip item visible. |
| `SectionButton` | Internal component | Renders one section as a shared outline button with tab semantics. |

## Data Model

### `SectionItem`

Each entry is identified by a required `id` and displayed with a required `title`.

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier returned to `onSectionChange`. It should be unique within the list. |
| `title` | `string` | Primary visible label. |
| `subtitle` | `string` | Optional secondary line used by the `wrap` layout. |
| `description` | `string` | Optional supporting copy used by the `vertical` layout when descriptions are enabled. |
| `number` | `string` | Optional prefix displayed only by the `vertical` layout. |
| `disabled` | `boolean` | Disables the individual section and removes it from keyboard navigation. |
| `leftIcon` | `React.ReactNode` | Optional leading visual element. |
| `badge` | object | Optional badge configuration containing `text`, `variant`, and `colorScheme`. |
| `screenshots` | array | Optional screenshot metadata. The selector's current renderer does not display this field; consumers may use it when building adjacent content. |

The badge supports `card` or `button` presentation and the color schemes `cyan`, `pink`, `yellow`, `green`, `purple`, and `default`.

### `SectionSelectorProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `sections` | `SectionItem[]` | Required | Ordered set of sections to render. |
| `activeSection` | `string` | Required | Controlled identifier of the selected section. |
| `onSectionChange` | `(sectionId: string) => void` | Required | Callback invoked after a pointer or keyboard selection. |
| `disabled` | `boolean` | `false` | Disables every section and prevents enabled keyboard navigation. |
| `className` | `string` | — | Additional class names for the list container. |
| `buttonClassName` | `string` | — | Additional class names applied to every section button. |
| `activeButtonClassName` | `string` | — | Additional class names applied to the active section button. |
| `layout` | `'vertical' \| 'wrap'` | `'vertical'` | Chooses the responsive side-list or wrapping button presentation. |
| `buttonWidth` | `'auto' \| 'full' \| 'responsive'` | `'auto'` | Controls button width at the component's content breakpoints. |
| `minHeight` | `string` | Layout-dependent | Minimum card height. The vertical layout defaults to `96px`; the wrap layout defaults to `76px`. |
| `showDescription` | `boolean` | `true` | Controls vertical-layout descriptions. |

## Rendering and Layouts

### Vertical Layout

The default `vertical` layout is a row-oriented strip below the large-content breakpoint and a column-oriented side list at or above that breakpoint. On compact screens, buttons do not shrink and the list scrolls horizontally. On larger screens, the same sections become full-width cards in a vertical column.

Vertical items can show, in order:

1. A leading icon.
2. A number prefix.
3. The title and optional badge.
4. A description on the large-content layout.

Descriptions are intentionally hidden in the compact strip so that the navigation remains a single-line, horizontally scrollable control. The active item is centered within the strip when it must be brought into view.

```mermaid
flowchart LR
    Compact["Below large-content breakpoint"] --> Strip["Horizontal scrollable tab strip"]
    Wide["At large-content breakpoint"] --> Side["Vertical side list"]
    Strip --> CompactContent["Compact section navigation"]
    Side --> WideContent["Full section cards with descriptions"]
```

### Wrap Layout

The `wrap` layout renders a flexible row that wraps across lines. It uses a compact minimum height, displays the title and optional badge, and places `subtitle` below the title. Unlike the vertical layout, it does not render `number` or `description`.

`buttonWidth` modifies the layout as follows:

- `auto` leaves the intrinsic width unconstrained.
- `full` makes every button full width.
- `responsive` uses full width initially, approximately half width at the medium content breakpoint, and automatic width at the large-content breakpoint.

## Interaction and State Flow

Selection is controlled rather than stored internally. The parent supplies the current identifier, and the selector reports the user's next choice. This makes the component suitable for pages that render section content, synchronize state with another store, or apply their own navigation policy.

```mermaid
sequenceDiagram
    participant User
    participant Selector as SectionSelector
    participant Parent as Consuming page
    participant Content as Section content
    User->>Selector: Click active candidate or use a navigation key
    Selector->>Parent: onSectionChange(sectionId)
    Parent->>Selector: Re-render with new activeSection
    Selector->>Content: Parent renders the selected content
    Selector->>Selector: Focus selected tab and adjust strip scroll when needed
```

### Pointer and Touch Selection

Each section button calls `onSectionChange` with its own `id`. A section is disabled when either the list-level `disabled` prop or the item's `disabled` property is true. The button also sets `touchAction: manipulation` and removes the mobile tap highlight to reduce interaction latency and visual flash on touch devices.

### Keyboard Navigation

The list container handles the following keys:

| Key | Result |
| --- | --- |
| `ArrowRight` or `ArrowDown` | Selects the next enabled section. |
| `ArrowLeft` or `ArrowUp` | Selects the previous enabled section. |
| `Home` | Selects the first enabled section. |
| `End` | Selects the last enabled section. |

Arrow navigation wraps around the enabled section list. The selector calls `preventDefault()` for recognized navigation keys, invokes the parent callback, and schedules focus on the newly selected tab with `requestAnimationFrame`.

## Accessibility Model

The selector exposes a WAI-ARIA tab-list shape:

- The container has `role="tablist"`.
- Each section button has `role="tab"`.
- The active section has `aria-selected="true"`.
- The inactive sections have `aria-selected="false"`.
- Roving `tabIndex` gives keyboard entry to the active section when it is enabled.
- When the active section is disabled or absent, the first enabled section becomes the tab stop.
- Disabled sections use the native shared button disabled behavior and are excluded from keyboard movement.

The component does not render a `tabpanel`, nor does it connect tabs to content with `aria-controls` or `aria-labelledby`. Consumers that render the associated content should add those relationships at the page level if their accessibility model requires them.

The list-level keyboard behavior is orientation-agnostic: both horizontal and vertical arrow keys are accepted in either layout. This keeps keyboard behavior consistent when the vertical layout changes from a side list to a compact strip.

## Active-Tab Visibility

In the vertical layout, the selector uses a ref on the list container and an effect keyed by `activeSection`. When the list overflows horizontally, the effect locates the selected element using its tab role and `aria-selected` state. It then adjusts only the list's `scrollLeft`, positioning the active tab near the horizontal center of the visible strip.

The implementation deliberately avoids `scrollIntoView()`. That method can scroll every scrollable ancestor, including the page or an embedded preview. Directly changing the list's horizontal scroll position keeps the navigation movement local to the selector.

The adjustment is instantaneous rather than smooth. This avoids relying on animation frames that may not run reliably when a browser tab is backgrounded or a component is embedded in a preview surface.

```mermaid
flowchart TD
    Change["activeSection changes"] --> Find["Find selected role=tab"]
    Find --> Overflow{"List overflows horizontally?"}
    Overflow -->|"No"| Stable["Keep current scroll position"]
    Overflow -->|"Yes"| Offset["Calculate selected tab offset"]
    Offset --> Scroll["Update list scrollLeft only"]
    Scroll --> Visible["Keep active tab visible"]
```

## Empty and Invalid Selection Behavior

The selector tolerates an empty or fully disabled list without throwing during keyboard navigation. When there are no enabled sections, no section receives the keyboard tab stop and recognized keyboard commands return without invoking the callback.

If `activeSection` does not match an enabled section but enabled sections exist, the first enabled section receives `tabIndex={0}`. The component still marks a button active only when its `id` exactly equals `activeSection`; it does not silently rewrite the controlled value. The parent remains responsible for correcting an invalid selection if needed.

A section whose `id` is disabled can still visually compare equal to `activeSection`, because active styling is based on the identifier while disabled behavior is based on the effective disabled state. Callers should avoid supplying a disabled active section and should choose an enabled fallback in parent state.

## Integration Example

The parent owns both the active identifier and the content associated with that identifier.

```tsx
import { useState } from 'react';
import { SectionSelector, type SectionItem } from '@flamingo-stack/openframe-frontend-core';

const sections: SectionItem[] = [
  {
    id: 'overview',
    title: 'Overview',
    description: 'Review the main capabilities.',
    number: '01',
  },
  {
    id: 'automation',
    title: 'Automation',
    subtitle: 'Reduce repetitive work',
    badge: { text: 'New', colorScheme: 'cyan' },
  },
];

export function FeatureSections() {
  const [activeSection, setActiveSection] = useState(sections[0].id);

  return (
    <>
      <SectionSelector
        sections={sections}
        activeSection={activeSection}
        onSectionChange={setActiveSection}
        layout="vertical"
        buttonWidth="responsive"
      />
      <section aria-label="Selected feature">
        {activeSection === 'overview' && <p>Overview content</p>}
        {activeSection === 'automation' && <p>Automation content</p>}
      </section>
    </>
  );
}
```

When using `wrap`, provide `subtitle` for the secondary line and choose a width policy appropriate to the surrounding grid.

```tsx
<SectionSelector
  sections={sections}
  activeSection={activeSection}
  onSectionChange={setActiveSection}
  layout="wrap"
  buttonWidth="responsive"
  showDescription={false}
/>
```

## Styling and Theming

The component uses OpenFrame design tokens and shared UI primitives rather than hard-coded button markup. The primary visual behaviors include:

- Card surfaces and hover surfaces from `ods-card` tokens.
- Accent border treatment for the active section.
- Primary and secondary text tokens for titles and supporting copy.
- Accent text for number prefixes.
- Shared button focus, disabled, and outline behavior through `Button`.
- Shared badge variants and color schemes through `StatusBadge`.

Consumers can extend the result with `className`, `buttonClassName`, and `activeButtonClassName`. These are appended through `cn`, so callers should verify class ordering when overriding token-based styles. `minHeight` is applied as a CSS custom property for vertical items and as an inline minimum height for wrap items. In the vertical layout this allows compact strip tabs to remain short while large-screen side cards use the configured height.

## Dependency and Runtime Context

Features Section Selector is not an application-owned data service. It is a UI feature exported by the `openframe-frontend-core` library and executed in the browser because the source begins with the client-component directive. Its direct implementation dependencies are:

- React types plus `useEffect` and `useRef`.
- The library's `cn` class-name composition utility.
- The library's shared `Button` component.
- The library's shared `StatusBadge` component.

The frontend application supplies section data and content. No GraphQL, REST, NATS, storage, analytics, or routing integration is performed by this module itself.

```mermaid
flowchart TD
    App["OpenFrame frontend application"] --> Data["SectionItem data"]
    App --> State["Controlled activeSection state"]
    Data --> Selector["Features Section Selector"]
    State --> Selector
    Selector --> Callback["onSectionChange callback"]
    Callback --> State
    Selector --> UI["Shared Button and StatusBadge UI"]
```

## Operational Considerations

### Selection Invariants

- Keep every section `id` unique and stable across renders.
- Keep `activeSection` synchronized with the rendered content.
- Prefer an enabled active section. If the current section becomes disabled, update parent state to an enabled fallback.
- Preserve section order when order has user-facing meaning, because keyboard movement follows the array order.

### Disabled State

Use an item-level `disabled` value when only one section is unavailable. Use the selector-level `disabled` value when the entire navigation must be inert, such as while a parent workflow is unavailable. The component does not announce why a section is disabled; add surrounding explanatory text when the reason is important to users.

### Responsive Behavior

The `vertical` layout changes orientation at the library's `content-lg` breakpoint, not at a browser-specific device classification. Test both states at the actual content width used by the consuming layout. For narrow layouts, ensure the selector has enough horizontal space to expose its overflow behavior rather than being clipped by an ancestor.

### Testing Focus

Tests or manual verification should cover:

- Initial active styling and the controlled callback contract.
- Pointer selection of enabled sections.
- Disabled list and disabled individual sections.
- Arrow-key wrapping, `Home`, and `End` behavior.
- Roving tab stop when the active section is missing or disabled.
- Horizontal active-tab visibility when the vertical layout overflows.
- Both `vertical` and `wrap` rendering, including badges, icons, numbers, subtitles, and descriptions.
- Width modes and custom class-name overrides.
- Empty and all-disabled section arrays.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library:

- [Features Section Selector source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/section-selector.tsx)

The source artifact is consumed by the OpenFrame OSS Frontend application through `@flamingo-stack/openframe-frontend-core`.
