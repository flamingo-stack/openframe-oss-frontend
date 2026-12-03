# Ui Feature List

The Ui Feature List module provides a reusable presentation component for short feature descriptions and process steps. It supports two visual modes: a bordered, icon-led list for feature summaries and an open, numbered list for guided flows or timed demonstrations.

The module is implemented by the `FeatureList` component in the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend consumes that artifact and renders the component in application surfaces that need consistent loading, spacing, typography, selection, and active-step behavior.

## Module Scope

Ui Feature List contains three public TypeScript definitions and one internal skeleton implementation:

| Definition | Role |
| --- | --- |
| `FeatureListItemData` | Describes one title and description, with an optional icon for boxed lists. |
| `FeatureListProps` | Defines list content, visual variant, sizing, active-state, selection, and loading options. |
| `FeatureList` | Renders either the boxed or numbered list and switches to a loading representation when its loading scope is active. |
| `FeatureListSkeleton` | Internal loading-only renderer that preserves the selected list geometry. |

The source implementation is available in the [OpenFrame OSS Library feature-list source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/feature-list.tsx).

## Architectural Position

Ui Feature List is a leaf-level UI composition. It does not fetch data, own application state, or define a route. Callers provide immutable item data and optionally provide the current step, accent color, and selection callback.

```mermaid
flowchart LR
    Caller["Application Surface"] --> FeatureList["FeatureList"]
    FeatureList --> LoadingScope["Loading Scope"]
    FeatureList --> NumberedStep["NumberedStep"]
    FeatureList --> Button["Button"]
    FeatureList --> Skeleton["Unified Skeleton"]
    FeatureList --> TextSkeleton["Text Line Skeleton"]
    Caller --> ItemData["Feature List Item Data"]
    ItemData --> FeatureList
```

The component belongs to the `ui` component family of `openframe-frontend-core`. Its direct implementation dependencies are:

- `cn`, used to combine boxed-row classes in the skeleton path.
- `TextLineSkeleton` and `UnifiedSkeleton`, used to represent loading content.
- `Button`, used to add keyboard and focus semantics when numbered rows are selectable.
- `useLoadingScope`, used to determine whether an empty item collection means loading.
- `NumberedStep`, used for numbered rows and numbered skeleton rows.

## Public Data Model

### Feature List Item Data

Each item has required display content and an optional icon:

```typescript
export interface FeatureListItemData {
  icon?: React.ReactNode;
  title: string;
  description: string;
}
```

The `icon` field is rendered only by the `boxed` variant. Numbered rows use their ordinal marker instead of an icon slot. The component treats the item array as read-only, and item position supplies both the React key and the step number.

### Feature List Properties

```typescript
export interface FeatureListProps {
  items: readonly FeatureListItemData[];
  className?: string;
  iconBoxSize?: number;
  variant?: 'boxed' | 'numbered';
  activeIndex?: number;
  accent?: string;
  onSelect?: (index: number) => void;
  skeletonCount?: number;
}
```

| Property | Default | Applies to | Behavior |
| --- | --- | --- | --- |
| `items` | Required | Both variants | Supplies the rows to render. |
| `className` | Empty string | Both variants | Appends caller-provided classes to the list container. |
| `iconBoxSize` | `72` | Boxed and boxed skeleton | Sets the icon frame width and height in pixels. |
| `variant` | `boxed` | Both variants | Selects the bordered feature layout or the numbered process layout. |
| `activeIndex` | Omitted | Numbered | Marks the matching zero-based item as current. |
| `accent` | Platform accent | Numbered | Supplies the CSS color for the active numbered step. |
| `onSelect` | Omitted | Numbered | Makes each row a button and reports its zero-based index when selected. |
| `skeletonCount` | `3` | Loading state | Controls the number of placeholder rows. |

`activeIndex` and `onSelect` use zero-based indexes even though numbered markers display one-based numbers. For example, `activeIndex={0}` highlights marker `1`, and selecting marker `1` calls `onSelect(0)`.

## Rendering Variants

### Boxed Variant

The boxed variant is the default and is intended for independent feature summaries. It renders:

- One outer bordered, rounded container.
- One row per item with a card background and padding.
- A fixed-size icon box on the left.
- A primary title and secondary description on the right.
- A bottom divider on every row except the final row.

The icon frame uses the `iconBoxSize` value for both dimensions. Because the text region has `min-w-0` and `flex-1`, long content can contract within the row rather than forcing the icon frame to grow.

### Numbered Variant

The numbered variant is intended for process steps, onboarding sequences, and timed demonstrations. It renders an ordered list with vertically spaced `NumberedStep` rows.

When `activeIndex` is supplied, the matching row receives `current={true}` and `aria-current="step"`. The active step's marker and title use the configured accent, while its description receives the stronger active presentation from `NumberedStep`.

When `onSelect` is supplied, each step is wrapped in a transparent, full-width `Button`. The wrapper provides keyboard interaction and focus handling while the row retains the visual appearance of a numbered step. Click handlers report the row's zero-based index.

```mermaid
flowchart TD
    Variant["Select Variant"] --> Boxed["Boxed"]
    Variant --> Numbered["Numbered"]
    Boxed --> BoxFrame["Bordered List Frame"]
    BoxFrame --> BoxRow["Icon, Title, Description"]
    BoxRow --> BoxDivider["Divider Between Rows"]
    Numbered --> Step["Numbered Step"]
    Step --> Active["Optional Active State"]
    Step --> Selectable["Optional Selectable Button"]
```

## Loading Behavior

Ui Feature List does not treat an empty `items` array as loading by itself. It checks `useLoadingScope()` first. Skeleton output is produced only when both conditions are true:

1. The component is rendered inside an active loading scope.
2. `items.length` is zero.

This distinction allows a caller to render a genuinely empty list outside a loading scope without receiving placeholder rows.

The exported `FEATURE_LIST_SKELETON_COUNT` constant is `3`. Callers can override that count through `skeletonCount` when the expected content has a different shape.

The skeleton mirrors the selected variant:

- Boxed skeletons preserve the outer frame, row spacing, divider placement, icon-box dimensions, and text-column proportions. Titles occupy half the text width and descriptions occupy three quarters.
- Numbered skeletons preserve the ordered-list spacing and render loading `NumberedStep` rows with sequential marker numbers.
- Both skeleton variants set `aria-hidden`, so placeholder content is not exposed as meaningful application content to assistive technology.

```mermaid
flowchart TD
    Render["Render FeatureList"] --> Scope["Loading Scope Active?"]
    Scope -->|"No"| Content["Render Provided Items"]
    Scope -->|"Yes"| Empty["Items Empty?"]
    Empty -->|"No"| Content
    Empty -->|"Yes"| SkeletonChoice["Use Selected Variant"]
    SkeletonChoice --> BoxedSkeleton["Boxed Skeleton Rows"]
    SkeletonChoice --> NumberedSkeleton["Numbered Skeleton Rows"]
```

## Data And Interaction Flow

The component is deliberately controlled. It derives visual state from props and sends user intent back through the callback rather than maintaining a selected-step store.

```mermaid
sequenceDiagram
    participant Surface as Application Surface
    participant List as FeatureList
    participant Step as NumberedStep
    participant Button as Selectable Button
    Surface->>List: Provide items and optional activeIndex
    List->>Step: Render one step per item
    List->>Button: Wrap each step when onSelect exists
    Surface->>List: Update activeIndex after selection
    Button-->>Surface: Report zero-based selected index
    Surface->>List: Re-render with the selected step active
```

The normal numbered interaction sequence is:

1. The caller supplies an ordered item array.
2. `FeatureList` maps each item to a `NumberedStep` with `number={index + 1}`.
3. If the index equals `activeIndex`, the step is current.
4. If `onSelect` exists, the row is exposed as a full-width transparent button.
5. A user activates a row, and the callback receives its zero-based index.
6. The caller updates `activeIndex` and re-renders the list.

## Styling And Layout Contracts

The implementation centralizes layout primitives in module-local class constants:

| Layout constant | Purpose |
| --- | --- |
| `NUMBERED_LIST_CLASS` | Vertical spacing for process steps. |
| `BOXED_LIST_CLASS` | Outer boxed-list frame, border, rounding, and overflow clipping. |
| `BOXED_ROW_CLASS` | Horizontal row alignment, gap, background, and padding. |
| `BOXED_ROW_DIVIDER_CLASS` | Bottom border used between boxed rows. |
| `ICON_BOX_CLASS` | Icon frame alignment, border, background, and rounding. |
| `BOXED_TEXT_CLASS` | Flexible title and description column. |

The component uses OpenFrame design tokens such as `ods-border`, `ods-bg`, `ods-card`, `ods-text-primary`, and `ods-text-secondary`. This keeps the component compatible with the consuming application's theme rather than hard-coding a palette.

The caller's `className` is appended to the top-level list element. In the numbered variant it is appended to the ordered list; in the boxed variant it is appended to the outer `div`. The `className` does not replace the component's required layout classes.

## Accessibility Characteristics

Ui Feature List includes several accessibility-oriented behaviors:

- Numbered content uses a semantic ordered list.
- The currently displayed numbered step is marked with `aria-current="step"`.
- Selectable numbered rows use the shared `Button` component instead of a non-semantic clickable container.
- The selectable button uses left-aligned, wrapping text so the interactive target remains usable for long descriptions.
- Loading placeholders are marked `aria-hidden` and are not presented as real feature content.
- Boxed rows remain informational and are not made interactive unless a consuming surface supplies a separate interaction pattern.

The component does not generate labels or descriptions for icons. Callers should ensure that meaningful icon content is either self-describing or appropriately hidden when the adjacent title already conveys the same information.

## Integration Guidance

### Static Feature Summary

Use the default boxed variant when every item is informational and does not represent a current process position:

```tsx
<FeatureList
  items={[
    {
      icon: <SecurityIcon aria-hidden="true" />,
      title: 'Secure by default',
      description: 'Protect technician and customer workflows with consistent controls.',
    },
  ]}
/>
```

### Guided Process

Use the numbered variant when item order communicates a process:

```tsx
<FeatureList
  variant="numbered"
  items={steps}
  activeIndex={currentStep}
  onSelect={setCurrentStep}
  accent="#7C3AED"
/>
```

Keep the controlling state in the parent. The list intentionally does not change its own active state after a click.

### Loading Surface

Render the list inside the application's loading scope with an empty item array when data is not yet available:

```tsx
<LoadingScope>
  <FeatureList variant="boxed" items={[]} skeletonCount={4} />
</LoadingScope>
```

The exact loading-scope provider and usage pattern are owned by the shared loading system. Ui Feature List only consumes the scope signal through `useLoadingScope`.

## Behavioral Edge Cases

- An empty list outside an active loading scope renders an empty container or ordered list, not a skeleton.
- A negative or out-of-range `activeIndex` does not activate any row because no item index matches it.
- `activeIndex` has no visual effect on the boxed variant.
- `accent` and `onSelect` have no effect on the boxed variant.
- `onSelect` receives the array index, not the displayed marker number.
- Duplicate items are allowed; the component uses array indexes as keys and identifiers.
- A zero `skeletonCount` produces an empty skeleton frame for the selected variant.
- `iconBoxSize` affects the boxed icon frame and its skeleton counterpart, but not numbered markers.

## Testing And Maintenance Notes

Changes to Ui Feature List should preserve the following contracts:

1. Both variants render the same item order supplied by the caller.
2. Number markers remain one-based while callback and active indexes remain zero-based.
3. `aria-current` appears only on the active numbered row.
4. Selection is available only through the numbered variant and is keyboard-operable through the shared button.
5. Loading requires both an active loading scope and an empty item array.
6. Skeleton rows preserve the geometry of their corresponding content variant.
7. The final boxed row has no divider.
8. The default icon frame remains `72` by `72` pixels unless explicitly overridden.

Because the implementation is published by `openframe-frontend-core`, changes should be validated both at the library boundary and in the consuming OpenFrame OSS Frontend surfaces. In particular, verify theme tokens, button focus behavior, loading-scope context, and the `NumberedStep` active-state contract together rather than testing the list in isolation only.

## Dependency Summary

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> FeatureList["Ui Feature List"]
    FeatureList --> Data["Feature List Item Data"]
    FeatureList --> Loading["Loading Scope"]
    FeatureList --> Steps["Numbered Step"]
    FeatureList --> Controls["Button"]
    FeatureList --> Skeletons["Unified Skeletons"]
```

Ui Feature List is therefore a reusable rendering boundary: application code owns data and state, the shared library owns visual and interaction consistency, and the loading system supplies the contextual signal for placeholder rendering.
