# Tag Search Input Ui

The Tag Search Input Ui module is a controlled React input for searching while displaying a selectable set of active tags. It keeps selected tags inline when space permits, collapses excess tags into a `+N` badge, and exposes the hidden tags in a removable popup.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tag-search-input.tsx). OpenFrame OSS Frontend consumes that artifact at version `0.0.1124`.

## Purpose and Scope

Tag Search Input Ui combines four interaction concerns in one field:

- A controlled text input for search terms.
- Inline rendering and individual removal of active tags.
- Responsive tag overflow handling based on the available field width.
- A popup for inspecting and removing tags that do not fit inline.

It does not fetch search results, own selected-tag state, or define the meaning of a tag value. The parent supplies the tags and search value and responds to the callbacks.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Parent component"] -->|"props and callbacks"| TagSearch["Tag Search Input Ui"]
    TagSearch -->|"measure available width"| AutoLimit["useAutoLimitTags"]
    TagSearch -->|"manage popup state and Escape"| HiddenList["useHiddenTagsList"]
    TagSearch -->|"render visible tags"| TagChip["Tag chips"]
    TagSearch -->|"render overflow list"| Popup["HiddenTagsPopup"]
    TagSearch -->|"focus and clear interactions"| SearchField["Controlled search input"]
    Popup -->|"remove hidden tag"| Parent
    SearchField -->|"search text and Enter"| Parent
```

The implementation lives in the OpenFrame OSS Library rather than in the application repository. The application integrates it as a reusable UI boundary and supplies domain-specific tag data and handlers.

## Component Responsibilities

### Tag Search Input Ui

The exported `TagSearchInput` component owns presentation and interaction wiring. Its `TagSearchInputProps<T>` interface is generic over the tag value type, while each option has this shape:

```typescript
interface TagSearchOption<T = string> {
  label: string;
  value: T;
}
```

The component derives these values on every render:

- `currentPlaceholder`: `placeholder` when there are no tags, otherwise `addMorePlaceholder`.
- `visibleCount`: the number returned by `useAutoLimitTags`.
- `hiddenCount`: total tags minus visible tags.
- `visibleTags`: the leading tags rendered in the field.
- `hiddenTags`: the remaining tags rendered in the popup.
- `hasValue`: true when either tags or search text are present, controlling the clear button.

### Automatic Tag Limiting

`useAutoLimitTags` measures the middle field region with `ResizeObserver`. It also measures every tag in an off-screen layer and reserves enough width for the input and the overflow badge. This allows the field to keep the search input usable rather than filling the complete row with chips.

When `limitTags` is a number, the visible count is calculated directly and clamped to the number of supplied tags. When it is `auto`, the hook shows all tags if they fit and otherwise reserves space for `+N` before selecting the leading tags that fit.

### Hidden Tags Popup

`HiddenTagsPopup` is rendered outside the field's `overflow-hidden` middle region. It lists hidden tags, truncates long labels, and provides a remove action for each item unless the field is disabled. The popup can be dismissed through the Escape layer supplied by `useHiddenTagsList`.

The `leftUnderBadge` utility aligns the popup beneath the overflow badge. A layout effect recalculates its horizontal position after every commit so that removing a hidden tag cannot leave the popup behind the badge's previous location.

### Tags and Buttons

Visible tags use the shared `Tag` component with the outline variant. The overflow control and clear-all control use the shared `Button` component. These shared primitives provide the established OpenFrame visual styles, focus behavior, and icon-button conventions.

## Data Flow

```mermaid
flowchart TD
    InputProps["tags, searchValue, and options"] --> Derive["derive visible and hidden tags"]
    Derive --> Measure["measure tag widths and field width"]
    Measure --> Inline["render visible tag chips"]
    Measure --> Overflow["render +N overflow badge"]
    InputEvent["user types"] --> SearchChange["onSearchChange(value)"]
    SearchChange --> ParentState["parent updates searchValue"]
    ParentState --> InputProps
    RemoveInline["user removes inline tag"] --> TagRemove["onTagRemove(value)"]
    RemoveHidden["user removes popup tag"] --> TagRemove
    TagRemove --> ParentTags["parent updates tags"]
    ParentTags --> InputProps
    Enter["Enter key"] --> Submit["onSubmit(searchValue)"]
    Clear["clear-all button"] --> ClearCallback["onClearAll() and refocus input"]
```

The component is controlled in both dimensions. A callback does not mutate the displayed value by itself; the parent must update `searchValue` or `tags` and pass the new values back to the component.

## Interaction Flows

### Typing and Submitting

```mermaid
sequenceDiagram
    participant User
    participant Field as Tag Search Input Ui
    participant Parent
    User->>Field: Types search text
    Field->>Parent: onSearchChange(value)
    Parent-->>Field: New searchValue prop
    User->>Field: Presses Enter
    Field->>Field: Prevents default when onSubmit exists
    Field->>Parent: onSubmit(searchValue)
    Field->>Parent: Calls onKeyDown when supplied
```

The Enter handler invokes `onSubmit` before forwarding the event to `onKeyDown`. When no `onSubmit` callback is supplied, the component does not prevent the browser's default Enter behavior.

### Overflow and Hidden-Tag Removal

```mermaid
flowchart TD
    Resize["Field resizes or tags change"] --> Observer["ResizeObserver recalculates"]
    Observer --> FitCheck{{"All tags fit?"}}
    FitCheck -->|"Yes"| AllVisible["visibleCount equals tag count"]
    FitCheck -->|"No"| Reserve["Reserve space for +N badge and input"]
    Reserve --> Count["Select leading tags that fit"]
    Count --> Badge["Show +N badge"]
    Badge --> Open["Open popup under badge"]
    Open --> Remove["Remove hidden tag"]
    Remove --> ParentUpdate["Parent updates tags"]
    ParentUpdate --> Resize
```

The popup closes automatically after removing its final hidden tag. Removing an item while other hidden tags remain keeps the popup open and recalculates its position.

## Props Reference

The public component is generic: `TagSearchInput<T = string>`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `tags` | `TagSearchOption<T>[]` | required | Active tags displayed inline or in the overflow popup. |
| `searchValue` | `string` | required | Controlled search input value. |
| `onSearchChange` | `(value: string) => void` | required | Receives each new input value. |
| `onTagRemove` | `(value: T) => void` | required | Removes one tag by its value. |
| `onClearAll` | `() => void` | not set | Clears tags and input when the clear button is used. |
| `placeholder` | `string` | `Search...` | Placeholder shown when no tags exist. |
| `addMorePlaceholder` | `string` | `Add More...` | Placeholder shown after at least one tag exists. |
| `disabled` | `boolean` | `false` | Disables text entry and tag removal and changes the visual state. |
| `className` | `string` | not set | Additional classes for the visible outer field. |
| `showClearAll` | `boolean` | `true` | Enables the clear-all control when the field has a value. |
| `onSubmit` | `(value: string) => void` | not set | Called when Enter is pressed. |
| `onKeyDown` | `(event: KeyboardEvent<HTMLInputElement>) => void` | not set | Receives forwarded keyboard events. |
| `renderTag` | `(option: TagSearchOption<T>) => ReactNode` | not set | Customizes the content rendered as a tag label. |
| `getLimitTagsText` | `(more: number) => ReactNode` | `+N` | Customizes the overflow badge content. |
| `limitTags` | `number \| 'auto'` | `auto` | Fixed maximum visible tag count or responsive automatic calculation. |
| `aria-label` | `string` | placeholder-derived | Accessible name for the input. |
| `aria-describedby` | `string` | not set | Id of descriptive or error text associated with the field. |
| `aria-invalid` | `boolean` | not set | Indicates that the entered value is invalid. |

## Usage Pattern

The following pattern shows the required controlled-state contract. The tag value can be a string or another application-specific type.

```tsx
import { useState } from 'react';
import { TagSearchInput } from '@flamingo-stack/openframe-frontend-core';

type FilterTag = {
  label: string;
  value: string;
};

export function DeviceTagFilter() {
  const [tags, setTags] = useState<FilterTag[]>([]);
  const [searchValue, setSearchValue] = useState('');

  const removeTag = (value: string) => {
    setTags(current => current.filter(tag => tag.value !== value));
  };

  return (
    <TagSearchInput
      tags={tags}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      onTagRemove={removeTag}
      onClearAll={() => {
        setTags([]);
        setSearchValue('');
      }}
      onSubmit={value => {
        // Use value to search or create a new filter selection.
        console.log(value);
      }}
      aria-label="Search devices by tag"
    />
  );
}
```

## Accessibility and Keyboard Behavior

- The text input accepts `aria-label`, `aria-describedby`, and `aria-invalid` directly.
- The default accessible name is based on the current placeholder, so applications should provide `aria-label` when the placeholder changes between empty and populated states.
- Enter submits through `onSubmit` when provided and prevents the default action in that case.
- Escape closes the hidden-tag popup through the popup escape layer.
- The clear-all button has the accessible name `Clear all` and restores focus to the text input after activation.
- Hidden-tag remove buttons expose an accessible name containing the tag label.
- Disabled fields do not focus the input from an outer-field click and do not expose tag removal actions.

## Layout and Rendering Details

The visible field has three horizontal regions:

1. A fixed search icon region on the left.
2. A flexible middle region containing visible tags, the overflow badge, and the input.
3. A fixed clear-all region on the right when clearing is enabled and there is a value.

The middle region is overflow-hidden so tags cannot displace the clear button. Measurement nodes are visually off-screen and marked `aria-hidden` so they can participate in width calculation without adding duplicate accessible content. The popup is outside that region to avoid clipping.

The component uses an isomorphic layout effect to position the popup before paint. Its horizontal position is bounded between the field's left edge and the field's right edge, preventing an overly wide popup from extending beyond the field.

## State and Event Contracts

| Interaction | Component action | Parent responsibility |
| --- | --- | --- |
| Text changes | Calls `onSearchChange` with the input value. | Store and pass the new `searchValue`. |
| Inline tag close | Calls `onTagRemove` with the tag value. | Remove the matching option from `tags`. |
| Hidden tag close | Calls `onTagRemove` with the hidden tag value. | Update `tags`; the popup closes only when no hidden items remain. |
| Clear all | Calls `onClearAll` and focuses the input. | Clear both tags and search text. |
| Enter | Calls `onSubmit` with the current search value when supplied. | Perform the search or selection action. |
| Keyboard forwarding | Calls `onKeyDown` after the component's Enter handling. | Add application-specific keyboard behavior. |

## Operational Considerations

- Keep `tags` stable and provide unique values because tag keys and popup row keys use `String(tag.value)`.
- Use `limitTags` when a deterministic chip count is preferable to responsive fitting.
- Keep `onClearAll` aligned with the documented contract by clearing both tags and input.
- Supply an explicit `aria-label` when the two placeholders would otherwise produce an ambiguous accessible name.
- Treat the component as client-side UI. Its implementation uses refs, browser layout metrics, `ResizeObserver`, and event handlers.

## Testing and Source Traceability

The OpenFrame OSS Library contains a dedicated test file at `openframe-frontend-core/src/components/ui/__tests__/tag-search-input.test.tsx`, which is associated with the public `TagSearchInputProps` definition. The implementation source is available at the [Tag Search Input Ui source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tag-search-input.tsx).

## Summary

Tag Search Input Ui is a reusable, controlled tag-search field. Its primary design characteristic is the separation of the clipped inline tag row from the overflow popup: responsive measurement preserves input space, while the popup keeps every selected tag discoverable and removable. Applications remain responsible for search, selection, and state management through the component's callbacks.
