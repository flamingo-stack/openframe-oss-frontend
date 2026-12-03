# Faq Accordion

The Faq Accordion module provides a reusable, client-side question-and-answer list for OpenFrame help and FAQ surfaces. It renders FAQ records as expandable rows, supports multiple rows open at the same time, preserves deep-linkable row anchors, and shows a layout-matched loading skeleton while questions are being read.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its source is [faq-accordion.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq-accordion.tsx).

## Purpose and Scope

Faq Accordion is a presentation component rather than a data-fetching component. The host supplies the FAQ records and may indicate that those records are still loading. The component owns only the open and closed state of rows and the visual transition between those states.

The module is responsible for:

- Rendering each question and its plain-text answer.
- Allowing several questions to remain open simultaneously.
- Applying stable row identifiers through the shared FAQ anchor utility.
- Supporting pointer and keyboard activation.
- Providing a loading skeleton with a configurable number of rows.
- Respecting a surrounding loading scope in addition to its explicit `loading` prop.

The module does not fetch FAQ data, create FAQ records, interpret Markdown answers, or synchronize expanded state to the URL.

## Module Architecture

```mermaid
flowchart TD
    Host["FAQ host component"] --> Accordion["FaqAccordion"]
    Host --> Records["FaqItem records"]
    Accordion --> LoadingScope["useLoadingScope"]
    Accordion --> State["Open row Set"]
    Accordion --> Anchor["faqItemAnchor"]
    Accordion --> Chevron["Chevron02DownIcon"]
    Accordion --> Skeleton["FaqAccordionSkeleton"]
    Skeleton --> LoadingItems["LoadingItems"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
```

The component is built from two exported concepts:

- `FaqItem`: the input record shape for one question and answer.
- `FaqAccordion`: the public React component that renders the collection.

`FaqAccordionSkeleton` and its row-shaping helper are implementation details. They are not exported as public module APIs.

## Component Relationships

```mermaid
classDiagram
    class FaqItem {
        +number|string id
        +string question
        +string answer
    }
    class FaqAccordion {
        +FaqItem[] items
        +number|string[] defaultOpenIds
        +boolean loading
        +number skeletonCount
        -Set openSet
        -toggle(id)
    }
    class FaqAccordionSkeleton {
        -number count
        -string className
    }
    FaqAccordion --> FaqItem : renders
    FaqAccordion --> FaqAccordionSkeleton : displays while loading
```

The component uses the following supporting library pieces:

| Dependency | Role in Faq Accordion |
| --- | --- |
| `cn` | Combines the fixed layout classes with conditional hover, focus, and rotation classes. |
| `faqItemAnchor` | Converts an item identifier into the row anchor used for FAQ deep links. |
| `Chevron02DownIcon` | Indicates the row state and rotates when the answer is open. |
| `TextLineSkeleton` | Draws question-shaped placeholder lines. |
| `LoadingItems` | Produces the requested number of loading rows. |
| `useLoadingScope` | Allows a parent loading scope to put the accordion into skeleton mode. |

These dependencies are imported from the same `@flamingo-stack/openframe-frontend-core` artifact as the component.

## Public Data Model

`FaqItem` is intentionally small and accepts either numeric or string identifiers:

```typescript
export interface FaqItem {
  id: number | string;
  question: string;
  answer: string;
}
```

The identifier has three jobs:

1. It is used as React's row key.
2. It is stored in the local open-row set.
3. It is passed to `faqItemAnchor` to produce the row's DOM identifier.

Identifiers should therefore be stable and unique within one accordion. Changing an item's identifier can change both its React identity and its deep-link target.

## Component API

The component accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `FaqItem[]` | Required | The questions and answers to render. |
| `defaultOpenIds` | `(number \| string)[]` | `[]` | Row identifiers initially opened on the first render. |
| `loading` | `boolean` | `false` | Explicitly displays the accordion skeleton. |
| `skeletonCount` | `number` | `items.length`, or `12` when there are no items | Number of rows shown by the skeleton. |

The source declares `FaqAccordionProps` as an internal interface. Consumers use the component's inferred prop contract rather than importing that interface.

## Rendering and State Flow

```mermaid
sequenceDiagram
    participant Host as Host component
    participant Accordion as FaqAccordion
    participant Scope as Loading scope
    participant User as User
    Host->>Accordion: Provide items and optional defaults
    Accordion->>Scope: Read loading state
    alt Loading is active
        Scope-->>Accordion: true, or loading prop is true
        Accordion-->>Host: Render bordered skeleton rows
    else Data is ready
        Scope-->>Accordion: false
        Accordion-->>Host: Render FAQ rows
        User->>Accordion: Click or press Enter or Space
        Accordion->>Accordion: Clone open Set and toggle row id
        Accordion-->>Host: Re-render row and answer state
    end
```

### Initial State

On mount, the component initializes a `Set` from `defaultOpenIds`. This means multiple rows can be open immediately. The prop is used for initialization; subsequent changes to `defaultOpenIds` do not reset the local state.

### Toggling

Each row toggles independently:

- If the identifier is in the set, it is removed and the answer closes.
- If the identifier is absent, it is added and the answer opens.
- The previous set is cloned before modification, preserving React state update semantics.

There is no single-open-row restriction and no callback for reporting state changes to the host.

### Answer Transition

The answer wrapper uses a CSS grid row transition:

- Closed state: `grid-template-rows: 0fr` and opacity `0`.
- Open state: `grid-template-rows: 1fr` and opacity `1`.
- The inner wrapper uses `overflow-hidden` so collapsed content does not occupy visible space.
- Reduced-motion users receive no transition through `motion-reduce:transition-none`.

This approach avoids measuring `scrollHeight` for every row and continues to work if answer height changes after the row mounts.

## User Interaction and Accessibility

Each question header is a focusable `div` with `role="button"`, `tabIndex={0}`, and an `aria-expanded` value that reflects the row state.

Activation is supported through:

- Pointer clicks.
- `Enter` key presses.
- Space key presses, with the default page scrolling behavior prevented.

The chevron is decorative and marked with `aria-hidden="true"`. The question itself is rendered as an `h3`, which provides a heading structure for each FAQ row.

The component does not assign an explicit `aria-controls` relationship or a separate region role to the answer. If a consuming surface needs a stricter disclosure pattern, that behavior must be added by a higher-level component or by extending the shared component.

## Deep Linking and Scroll Position

Each rendered row receives an identifier from `faqItemAnchor(item.id)`. The source comments document the expected FAQ hash shape as `/faqs#faq-item-<id>`.

The row also uses `scroll-mt-24`. This reserves space for the sticky navigation offset when a browser performs native hash scrolling. The anchor utility and any higher-level FAQ section navigation remain separate concerns: Faq Accordion creates the row target, while the surrounding FAQ surface can decide how to navigate to it.

```mermaid
flowchart LR
    Hash["FAQ hash"] --> AnchorUtility["faqItemAnchor(id)"]
    AnchorUtility --> RowId["Row id"]
    RowId --> Browser["Native hash scroll"]
    RowId --> Section["Higher-level FAQ navigation"]
    RowId --> Offset["scroll-mt-24 offset"]
```

## Loading Behavior

Loading is active when either condition is true:

- The explicit `loading` prop is truthy.
- `useLoadingScope()` reports that the component is inside an active loading scope.

When loading is active, the component returns the skeleton instead of rendering `items`. The skeleton preserves the accordion frame and row geometry so the transition from placeholders to content does not require a different outer layout.

The row count is selected in this order:

1. `skeletonCount`, when supplied.
2. `items.length`, when that length is nonzero.
3. `FAQ_ACCORDION_SKELETON_ROWS`, whose value is `12`.

A host that knows the number of questions should pass that count explicitly. This keeps the skeleton stable even when the records have not arrived yet.

Question placeholders alternate their phone-sized shape: even-indexed rows use two lines on narrow screens and one line at the `content-md` breakpoint, while the other rows use one line. Every placeholder retains the real question heading and chevron positions.

## Layout and Visual States

The shared frame applies a bordered, rounded container with divided rows. Each row has:

- A full-width, left-aligned question header.
- Responsive horizontal spacing between the question and chevron.
- Word wrapping for long questions.
- A hover background for ready rows.
- An inset focus ring for keyboard users.
- A 24-pixel chevron that rotates 180 degrees when open.
- A plain-text answer with word wrapping and bottom padding.

Long answer URLs and unbroken tokens are allowed to wrap through `break-words`. This is important on narrow screens because the answer container is overflow-hidden during the collapse animation.

## Data and Process Boundaries

```mermaid
flowchart TD
    Data["FAQ data source"] --> Host["Host maps data to FaqItem[]"]
    Host --> Props["items and loading props"]
    Props --> Render["FaqAccordion render"]
    Render --> Ready["Interactive rows"]
    Render --> Pending["Skeleton rows"]
    Ready --> LocalState["Local open Set"]
    LocalState --> Transition["Grid and opacity transition"]
    Transition --> Answer["Visible plain-text answer"]
```

Faq Accordion is synchronous after receiving props. It has no network request, cache, persistence layer, form submission, or mutation side effect. The only interaction side effect is local React state update for the open-row set.

## Integration Guidance

Use Faq Accordion when the caller already has a list of FAQ records and needs a consistent expandable presentation. A typical integration should:

1. Normalize source records to stable `id`, `question`, and `answer` fields.
2. Pass the normalized records through `items`.
3. Pass `loading` while the source is unresolved.
4. Pass `skeletonCount` when the expected result count is known independently of the records.
5. Ensure identifiers remain unique and stable across refreshes.
6. Place the accordion inside the loading scope when the surrounding page uses scoped loading behavior.

Example usage:

```tsx
<FaqAccordion
  items={faqs}
  defaultOpenIds={[faqs[0]?.id].filter(Boolean)}
  loading={isLoading}
  skeletonCount={expectedFaqCount}
/>
```

When constructing `defaultOpenIds` dynamically, ensure the resulting values are valid identifiers from `items`. Avoid using array indexes as identifiers if rows can be reordered or replaced.

## Testing Considerations

Tests for a host or wrapper around Faq Accordion should cover:

- Questions and answers render when loading is false.
- `defaultOpenIds` opens the expected rows initially.
- Multiple default-open rows remain open together.
- Clicking a closed question opens its answer.
- Clicking an open question closes its answer.
- Enter and Space activate a focused question.
- `aria-expanded` changes with the row state.
- An explicit loading prop renders the requested skeleton count.
- An active loading scope renders the skeleton even without the explicit prop.
- The fallback count is 12 when there are no items and no explicit skeleton count.
- Row identifiers are generated through the FAQ anchor convention.
- Long questions and answers remain wrapped on narrow layouts.
- Reduced-motion styling disables the transition.

## Limitations and Maintenance Notes

- Expansion state is local and is not controlled by the parent after initialization.
- Changes to `defaultOpenIds` after mount do not synchronize into the open set.
- Answers are plain text strings; rich text or Markdown rendering belongs in another layer.
- The component does not expose open-state callbacks.
- The component does not itself parse or react to URL hashes; it only creates row anchors.
- The loading skeleton is decorative and uses `aria-hidden`, so loading announcements must be provided by the surrounding loading experience if needed.
- Stable item identifiers are essential for correct React rendering and deep-link behavior.

## Source and Ownership

Faq Accordion is implemented in the shared OpenFrame frontend library and consumed by OpenFrame OSS Frontend applications. Refer to the [verified source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/faq-accordion.tsx) when changing row semantics, anchor behavior, skeleton geometry, or animation strategy.
