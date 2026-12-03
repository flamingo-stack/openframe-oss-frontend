# Ui Tag Search Input

The Ui Tag Search Input module provides a controlled, tag-aware search field for OpenFrame interfaces. It combines an inline search input with removable tag chips, responsive overflow handling, an overflow popup, and optional clear-all and submit actions.

The module is implemented by `TagSearchInput` in the OpenFrame Frontend Core library. This repository consumes that library as `@flamingo-stack/openframe-frontend-core`.

## Module Role

Ui Tag Search Input is a presentation and interaction component. The consuming screen owns the search text and selected tags, while the component coordinates keyboard behavior, focus, tag visibility, overflow presentation, and event forwarding.

It is appropriate for interfaces that need to combine free-text search with one or more selected tag filters. It does not fetch data, modify URL state, or manage the selected-tag collection itself.

## Source And Ownership

- **Library:** OpenFrame Frontend Core
- **Source file:** [`tag-search-input.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tag-search-input.tsx)
- **Primary exported contract:** `TagSearchInputProps<T>`
- **Runtime boundary:** The component is a client-side React component.

## Architecture Overview

The component is a thin orchestration layer around several reusable UI primitives. The parent supplies state and callbacks. The input component renders the search field and selected tags, while `useAutoLimitTags` calculates how many tags fit and `HiddenTagsPopup` exposes tags that do not fit inline.

```mermaid
flowchart LR
    Parent["Consuming Screen"] -->|"tags, searchValue, callbacks"| Input["TagSearchInput"]
    Input --> Limit["useAutoLimitTags"]
    Limit -->|"visibleCount and element refs"| Input
    Input --> Tag["Tag chips"]
    Input --> Popup["HiddenTagsPopup"]
    Input --> Button["Button primitives"]
    Input --> Icon["Search and clear icons"]
    Input -->|"onSearchChange, onTagRemove, onSubmit"| Parent
```

### Component Responsibilities

| Area | Responsibility |
| --- | --- |
| State ownership | Receives `tags` and `searchValue` as controlled values. |
| Text editing | Emits each input change through `onSearchChange`. |
| Tag management | Emits one removed tag through `onTagRemove`; optionally emits clear-all through `onClearAll`. |
| Layout | Displays tags inline and limits them by a fixed count or available width. |
| Overflow | Displays hidden tags in a popup anchored to the `+N` badge. |
| Keyboard behavior | Submits the current search value when Enter is pressed and forwards the key event. |
| Presentation | Applies OpenFrame design tokens, responsive sizing, disabled styling, and optional custom renderers. |

## Public Contract

The component is generic over the tag value type. The default value type is `string`, but callers can provide identifiers such as numbers or domain-specific types.

### Tag Option

Each selected tag has a display label and a value used by callbacks:

```typescript
interface TagSearchOption<T = string> {
  label: string;
  value: T;
}
```

### Required Props

| Prop | Type | Description |
| --- | --- | --- |
| `tags` | `TagSearchOption<T>[]` | Active tags displayed in the control. |
| `searchValue` | `string` | Controlled search input value. |
| `onSearchChange` | `(value: string) => void` | Called whenever the input text changes. |
| `onTagRemove` | `(value: T) => void` | Called when a selected tag is removed. |

### Optional Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `onClearAll` | `() => void` | Not set | Clears tags and input when implemented by the parent. |
| `placeholder` | `string` | `Search...` | Placeholder shown when no tags are selected. |
| `addMorePlaceholder` | `string` | `Add More...` | Placeholder shown when at least one tag exists. |
| `disabled` | `boolean` | `false` | Disables editing and tag removal. |
| `className` | `string` | Not set | Additional classes for the visible outer control. |
| `showClearAll` | `boolean` | `true` | Controls whether the clear-all button can appear. |
| `onSubmit` | `(value: string) => void` | Not set | Called when Enter is pressed. |
| `onKeyDown` | `(event: KeyboardEvent<HTMLInputElement>) => void` | Not set | Receives the input key event after built-in Enter handling. |
| `renderTag` | `(option: TagSearchOption<T>) => ReactNode` | Label text | Custom tag label renderer. |
| `getLimitTagsText` | `(more: number) => ReactNode` | `+N` | Custom renderer for the overflow badge text. |
| `limitTags` | `number \| 'auto'` | `auto` | Maximum visible tags, or automatic width-based calculation. |

## Rendering Structure

The rendered hierarchy has four functional regions:

1. **Visible control:** A bordered, clickable wrapper that focuses the input when clicked.
2. **Leading search icon:** A fixed-size search icon at the left edge.
3. **Middle zone:** An overflow-hidden row containing visible tags, the overflow badge, and the text input.
4. **Trailing clear action:** An optional clear-all button pinned to the right edge.
5. **Overflow popup:** A separate popup rendered outside the clipped middle zone.
6. **Measurement layer:** An off-screen layer used to measure the placeholder and every tag.

```mermaid
flowchart TD
    Wrapper["Relative wrapper"] --> Control["Visible control"]
    Control --> SearchIcon["Search icon"]
    Control --> Middle["Overflow-hidden middle zone"]
    Middle --> VisibleTags["Visible Tag chips"]
    Middle --> OverflowBadge["+N overflow badge"]
    Middle --> SearchField["Controlled search input"]
    Control --> ClearAction["Optional clear-all action"]
    Wrapper --> HiddenPopup["HiddenTagsPopup"]
    Wrapper --> Measurement["Off-screen measurement layer"]
```

## Controlled Data Flow

The parent remains the source of truth. A user action produces a callback; the parent updates its state; and the updated props determine the next render.

```mermaid
sequenceDiagram
    participant User as User
    participant Input as TagSearchInput
    participant Parent as Consuming Screen
    participant Results as Search Results
    User->>Input: Types a character
    Input->>Parent: onSearchChange(nextValue)
    Parent->>Input: Re-renders with searchValue
    Parent->>Results: Applies search and tag state
    User->>Input: Removes a tag
    Input->>Parent: onTagRemove(tagValue)
    Parent->>Input: Re-renders with updated tags
    User->>Input: Presses Enter
    Input->>Parent: onSubmit(searchValue)
```

## Tag Visibility And Automatic Measurement

When `limitTags` is a number, the component uses that number as the visible-tag limit and clamps it to the number of supplied tags.

When `limitTags` is `auto`, `useAutoLimitTags` measures the actual middle zone and the rendered tag widths. It also reserves room for the input, the gap before the input, and the overflow badge when not all tags fit.

The hook uses a `ResizeObserver` on the middle zone. This allows the visible tag count to be recalculated when the control changes width. Its return value supplies refs used by the input component:

- `middleRef` identifies the available row.
- `measureRef` identifies the off-screen rendered tag copies.
- `textMeasureRef` measures the current placeholder.
- `badgeRef` measures the overflow badge.
- `inputRef` controls focus and contributes the minimum input width.
- `visibleCount` determines which tags remain inline.

```mermaid
flowchart TD
    Start["Tags or container change"] --> Mode{"Automatic limit?"}
    Mode -->|"No"| Fixed["Use fixed limit and clamp to tag count"]
    Mode -->|"Yes"| Observe["ResizeObserver invokes measurement"]
    Observe --> Read["Read middle-zone CSS metrics"]
    Read --> Widths["Measure tag and placeholder widths"]
    Widths --> Fit{"Do all tags fit?"}
    Fit -->|"Yes"| All["Show all tags"]
    Fit -->|"No"| Reserve["Reserve overflow badge space"]
    Reserve --> Count["Compute visible tag count"]
    Fixed --> Render["Render visible tags and hidden count"]
    All --> Render
    Count --> Render
```

### Initial Measurement Behavior

Before an automatic measurement is available, the hook treats the supplied tag count as visible. This avoids hiding tags before layout information exists. Once measurement completes, the component derives:

- `hiddenCount = tags.length - visibleCount`
- `visibleTags = tags.slice(0, visibleCount)`
- `hiddenTags = tags.slice(visibleCount)`

The visible count is clamped to the current tag count so a shrinking tag list cannot briefly produce a negative hidden count while the observer catches up.

## Overflow Popup Behavior

When at least one tag is hidden, the component renders an overflow button using `getLimitTagsText`. The default text is `+N`, where `N` is the hidden-tag count.

Clicking the overflow button toggles the popup and stops propagation so the click does not merely refocus the input. The popup receives the hidden tag options and supports removal through `onTagRemove` unless the component is disabled.

The popup is rendered outside the `overflow-hidden` middle zone. After each layout commit, the component measures the badge and sets the popup's horizontal position relative to the outer wrapper. This keeps the popup aligned when tags are removed from the popup and the badge moves.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Click overflow badge
    Open --> Closed: Click overflow badge
    Open --> Closed: Click outside popup
    Open --> Open: Remove hidden tag while more remain
    Open --> Closed: Remove final hidden tag
```

## Input And Keyboard Interaction

### Text Changes

The input is controlled by `searchValue`. Every native input change is passed to `onSearchChange`. The component does not debounce, normalize, or submit text automatically.

### Enter Submission

If `onSubmit` is provided and the user presses Enter, the component prevents the browser's default action and calls `onSubmit(searchValue)`. The optional `onKeyDown` callback is then invoked as well, allowing the parent to observe or extend keyboard behavior.

If `onSubmit` is not provided, Enter is not intercepted by this component; the event can still be observed through `onKeyDown`.

### Focus Behavior

- Clicking the visible control focuses the input when the component is enabled.
- Clearing all values refocuses the input after invoking `onClearAll`.
- Clicking the overflow badge toggles the popup without triggering the wrapper's focus handler.

## Clear-All Behavior

The clear-all button is shown only when all of the following conditions are true:

1. `showClearAll` is true.
2. The component is not disabled.
3. At least one tag exists or the search input contains text.

The button prevents its own default action, stops propagation, calls `onClearAll` when supplied, and focuses the input. Clearing is therefore delegated to the parent; without `onClearAll`, the control displays the action but no parent state is changed.

## Disabled State

When `disabled` is true:

- The input cannot be edited.
- The wrapper uses a not-allowed cursor and disabled background styling.
- Tag close actions are omitted.
- The clear-all button is not rendered.
- The hidden-tags popup remains readable but does not expose remove actions.
- Input value, placeholder, and relevant icon colors use disabled design tokens.

The component does not apply a blanket opacity to the entire control, preserving border contrast while dimming the interactive text and icons.

## Customization And Design System Integration

The component uses OpenFrame UI primitives and design tokens rather than requiring consumers to recreate its styling:

- `Tag` renders selected values as outline chips.
- `Button` renders the overflow and clear actions.
- `HiddenTagsPopup` renders the clipped tag list.
- `SearchIcon` and `XmarkCircleIcon` provide the leading and trailing iconography.
- `cn` combines the base classes with the caller's `className`.

`renderTag` is useful when the tag label needs richer presentation. `getLimitTagsText` is useful when a product surface needs wording other than the default `+N`. Both custom renderers should remain compact because the automatic layout calculation depends on rendered dimensions.

## Integration Guidance

A typical integration keeps both pieces of state in the consuming screen:

```tsx
const [searchValue, setSearchValue] = useState('');
const [tags, setTags] = useState<TagSearchOption<string>[]>([]);

<TagSearchInput
  tags={tags}
  searchValue={searchValue}
  onSearchChange={setSearchValue}
  onTagRemove={value => setTags(current => current.filter(tag => tag.value !== value))}
  onClearAll={() => {
    setTags([]);
    setSearchValue('');
  }}
  onSubmit={value => runSearch(value, tags)}
/>
```

The example demonstrates the state contract only. Search execution, tag creation, persistence, URL synchronization, and result rendering remain responsibilities of the consuming module.

## Accessibility And Interaction Notes

- The search field is a native text input and receives the browser's normal text-input semantics.
- The clear-all action has the accessible name `Clear all`.
- Each removable hidden tag has an accessible name based on its label, such as `Remove Example`.
- The overflow button exposes `aria-expanded` so its open state is available to assistive technology.
- Disabled state is applied to the native input and removes actions that cannot be performed.
- Tag labels are truncated inline to prevent a single long label from displacing the input and clear action.

Consumers should provide surrounding form labels or accessible context when the placeholder alone does not sufficiently describe the search purpose.

## Performance And Layout Considerations

- Automatic limits rely on DOM measurements and a `ResizeObserver`; use a fixed numeric `limitTags` when a stable maximum is preferable.
- The measurement layer renders copies of all tags off-screen. Custom tag renderers should avoid expensive side effects because they are rendered both visibly and for measurement.
- The component remeasures the popup position in a layout effect to avoid a visible alignment jump.
- The popup's outside-click listener is attached only while the popup is open and is removed when it closes.
- The component does not own asynchronous work, search requests, or result caching.

## Edge Cases

| Situation | Behavior |
| --- | --- |
| No tags and empty input | Shows `placeholder`; no clear action. |
| Tags selected and empty input | Shows `addMorePlaceholder`; clear action is available by default. |
| Input text without tags | Shows the normal placeholder while typing; clear action is available. |
| More tags than available width | Shows the fitting tags and an overflow badge. |
| All tags fit | Omits the overflow badge and popup. |
| Fixed limit larger than tag count | Shows all supplied tags. |
| Hidden tag removed from popup | Calls `onTagRemove`; closes the popup when the final hidden tag is removed. |
| Disabled with hidden tags | Keeps the popup displayable but omits removal buttons. |
| Clear action without `onClearAll` | Invokes no state mutation; parent state remains unchanged. |

## Maintenance Checklist

When changing this module, verify the following behaviors:

1. Controlled input updates still flow through `onSearchChange`.
2. Enter submission still prevents the default action only when `onSubmit` exists.
3. Fixed and automatic tag limits both clamp to the current tag count.
4. The overflow badge and popup remain aligned after removing a hidden tag.
5. Outside clicks close the popup without interfering with tag removal.
6. Disabled controls do not expose actions that mutate tags or input.
7. Custom tag renderers work in both the visible and measurement layers.
8. The input retains focus after clear-all.

## Related Library Components

The implementation directly composes these verified OpenFrame Frontend Core components and hooks:

- `useAutoLimitTags` for width-aware tag calculation.
- `HiddenTagsPopup` for the overflow list.
- `Tag` for selected-tag chips.
- `Button` for overflow and clear actions.
- `SearchIcon` and `XmarkCircleIcon` for control affordances.
