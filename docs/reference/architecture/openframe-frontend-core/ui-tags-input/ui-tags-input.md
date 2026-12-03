# Ui Tags Input

The Ui Tags Input module provides a controlled React field for entering, displaying, and removing string tags. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by the web application in OpenFrame OSS Frontend.

The component combines a text input, an explicit **Add** action, Enter-key submission, removable badges, an optional maximum tag count, and loading-state placeholders. It does not own the persisted tag list. The parent owns the `value` array and applies updates received through `onChange`.

## Module Scope

The module contains one core component:

- `TagsInput` — the public field component that selects either the loaded editor or its loading representation.

The implementation is defined in [OpenFrame Frontend Core `tags-input.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tags-input.tsx).

## Role in the Frontend

Ui Tags Input is a presentation and interaction primitive rather than a data-fetching component. A feature supplies the current tags, receives the next tag list, and decides how to persist or validate it. The component itself only manages the transient text currently being typed.

```mermaid
flowchart LR
    Parent["Parent Feature"] -->|"value and onChange"| TagsInput["TagsInput"]
    TagsInput -->|"onChange next tag list"| Parent
    TagsInput --> Input["Text Input"]
    TagsInput --> Add["Add Button"]
    TagsInput --> Badges["Tag Badges"]
    TagsInput --> Loading["Loading Skeleton"]
```

## Architecture Overview

`TagsInput` is a small state boundary with two rendering paths:

1. It reads the shared loading scope and the component-level `loading` prop.
2. If either indicates loading, it renders `TagsInputSkeleton`.
3. Otherwise, it renders `LoadedTagsInput`.
4. `LoadedTagsInput` keeps the draft input in local state and emits complete tag arrays through `onChange`.

The component uses shared library primitives for styling and UI consistency:

- `Input` for text entry.
- `Button` for adding and removing tags.
- `Badge` for displaying each committed tag.
- `Label` for the optional field label.
- `InteractiveSkeleton` and `TextLineSkeleton` for loading presentation.
- `useLoadingScope` for inherited loading state.
- `cn` for composing optional CSS class names.

```mermaid
flowchart TD
    Scope["Loading Scope"] --> Decision{{"Loading active?"}}
    Prop["loading prop"] --> Decision
    Decision -->|"yes"| Skeleton["TagsInputSkeleton"]
    Decision -->|"no"| Loaded["LoadedTagsInput"]
    Skeleton --> SkeletonInput["Input skeleton"]
    Skeleton --> SkeletonButton["Disabled Add button"]
    Skeleton --> SkeletonCount["Optional count skeleton"]
    Loaded --> Draft["Local inputValue state"]
    Loaded --> Controlled["Controlled value array"]
    Controlled --> Render["Badges and count"]
    Draft --> AddFlow["Add interaction"]
    AddFlow --> Controlled
```

## Public Component Contract

The component accepts the following inputs:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `value` | `string[]` | `[]` in the loaded implementation | Current committed tags supplied by the parent. |
| `onChange` | `(tags: string[]) => void` | Required | Receives the complete updated tag array after an add or removal. |
| `placeholder` | `string` | `Add a tag...` | Text shown in the input while it is empty. |
| `className` | `string` | — | Additional class names for the outer field container. |
| `disabled` | `boolean` | `false` | Disables editing and hides remove controls. |
| `maxTags` | `number` | — | Positive maximum number of tags and, when present, a count display. |
| `inputClassName` | `string` | — | Additional class names for the input. |
| `badgeClassName` | `string` | — | Additional class names for each tag badge. |
| `label` | `string` | — | Optional visible field label. |
| `loading` | `boolean` | `false` | Selects the component's loading form when true. |

The source declares `TagsInputProps` locally and exports `TagsInput`. Consumers should treat the table above as the component's supported contract and preserve the controlled `value` and `onChange` relationship.

## Interaction Model

### Adding a Tag

A tag is added when the user clicks **Add** or presses Enter while the input is focused. The draft value is trimmed before processing.

The add operation follows this order:

1. Read and trim the draft input.
2. Ignore the operation when the trimmed value is empty.
3. Ignore the operation when the exact string already exists in `value`, then clear the draft.
4. Stop when `maxTags` is reached.
5. Emit a new array containing the existing tags followed by the trimmed value.
6. Clear the draft input after a successful add.

Duplicate detection is exact and case-sensitive. For example, `"Network"` and `"network"` are treated as different tags.

```mermaid
flowchart TD
    Start["User enters text"] --> Submit["Click Add or press Enter"]
    Submit --> Trim["Trim draft value"]
    Trim --> Empty{{"Value empty?"}}
    Empty -->|"yes"| Stop["No change"]
    Empty -->|"no"| Duplicate{{"Exact tag exists?"}}
    Duplicate -->|"yes"| Clear["Clear draft"]
    Duplicate -->|"no"| Limit{{"Maximum reached?"}}
    Limit -->|"yes"| Stop
    Limit -->|"no"| Emit["Emit existing tags plus new tag"]
    Emit --> ClearSuccess["Clear draft"]
```

### Removing a Tag

Each badge includes a transparent inline button unless the field is disabled. Activating the button filters the matching string from `value` and emits the resulting array.

The filter removes every occurrence of the matching string. Normal interaction prevents duplicate additions, but this behavior also makes removal deterministic if a parent supplies duplicate values.

### Keyboard Behavior

Pressing Enter prevents the browser's default input behavior and invokes the same add path as the Add button. Other keys only update the local draft state.

### Disabled Behavior

When `disabled` is true:

- The input is disabled.
- The Add button is disabled.
- Remove buttons are not rendered inside badges.
- Existing tags remain visible.

A maximum-tag limit can also disable the input and Add button after the configured number of tags has been reached.

## Loading Behavior

Loading is controlled by two sources:

- The explicit `loading` prop.
- The inherited value returned by `useLoadingScope()`.

Either source is sufficient to render the loading form. The skeleton preserves the field's basic layout, including the optional label and Add button, while replacing the input with `InteractiveSkeleton.Input`. When `maxTags` is supplied, the count is represented by a short `TextLineSkeleton`. Existing tags are intentionally not rendered because they depend on the record currently being read.

```mermaid
sequenceDiagram
    participant Feature as Parent Feature
    participant Field as TagsInput
    participant Scope as Loading Scope
    participant Skeleton as Loading Form
    Feature->>Field: Render with value or loading
    Field->>Scope: Read inherited loading state
    Scope-->>Field: Loading active or inactive
    alt Loading active
        Field->>Skeleton: Render label, input skeleton, disabled Add button
        Skeleton-->>Feature: Loading layout
    else Loaded
        Field-->>Feature: Editable tag field
    end
```

## Layout and Styling

The module exposes two layout constants for consistent composition:

- `TAGS_INPUT_CLASS` — `space-y-2`, used by the outer field container.
- `TAGS_INPUT_ROW_CLASS` — `flex items-center gap-2`, used by the input and Add button row.

The input receives a flexible width through `TAGS_INPUT_FIELD_CLASS`, then combines the default OpenFrame surface classes with `inputClassName`. Each badge uses a flex layout with a small gap and adjusted horizontal padding, then combines its defaults with `badgeClassName`.

The component does not hard-code a tag color or tag-specific semantic variant. It uses the shared `Badge` primitive, allowing the consuming design system to provide the visual treatment.

## Data Flow

The committed tag list is controlled by the parent. `LoadedTagsInput` reads `value`, derives a next array, and calls `onChange`; it does not mutate the incoming array.

```mermaid
flowchart LR
    State["Parent tag state"] -->|"value"| Field["LoadedTagsInput"]
    Draft["inputValue"] -->|"trim and validate"| Field
    Field -->|"append or filter"| Next["Next tag array"]
    Next -->|"onChange"| State
    State -->|"rerender"| Badges["Rendered badges"]
```

This makes the component suitable for form libraries, local state, or server-backed records. Persistence, server validation, error display, and optimistic update policy remain outside this module.

## Typical Usage

A parent can keep the tags in React state and pass the state setter directly as `onChange`:

```tsx
import { useState } from 'react';
import { TagsInput } from '@flamingo-stack/openframe-frontend-core';

export function TagEditor() {
  const [tags, setTags] = useState<string[]>(['network']);

  return (
    <TagsInput
      label="Tags"
      value={tags}
      onChange={setTags}
      maxTags={5}
      placeholder="Add an operational tag..."
    />
  );
}
```

For asynchronous record loading, pass `loading` until the parent has a tag array to display:

```tsx
<TagsInput
  label="Tags"
  value={record?.tags ?? []}
  onChange={saveTags}
  loading={record === undefined}
  maxTags={10}
/>
```

The package import shown above is the upstream artifact consumed by this repository. The exact application-level import path may be wrapped or aliased by the consuming app configuration.

## Limits and Edge Cases

- Empty or whitespace-only drafts are ignored.
- Added values are trimmed, so surrounding whitespace is not retained.
- Duplicate checks use exact string equality and are case-sensitive.
- A positive `maxTags` value prevents additions once the count reaches the limit.
- The count is rendered as `current/max tags` when `maxTags` is truthy.
- A `maxTags` value of `0` is treated as absent by the implementation because the checks use truthiness. Use a positive value when a limit is required.
- The component does not expose an error, validation message, or asynchronous save state.
- The parent should provide a stable `value` array and update it in response to `onChange`.
- The component uses the tag string as the React badge key. Distinct committed tags should therefore have distinct string values.

## Maintenance Guidance

When changing this module:

1. Preserve the controlled-component contract unless a new API is intentionally introduced.
2. Keep add and remove operations immutable so parent state updates remain predictable.
3. Update both the loaded and skeleton layouts when changing field structure.
4. Keep the loading-scope behavior aligned with other fields that participate in shared loading states.
5. Verify keyboard behavior, disabled behavior, duplicate handling, and maximum-tag handling after changes.
6. Keep source-level documentation and exported layout constants synchronized with the rendered structure.

## Summary

Ui Tags Input is a focused, reusable tag editor supplied by OpenFrame Frontend Core. Its design separates transient draft text from parent-owned committed tags, supports mouse and keyboard addition, prevents duplicate additions, allows removal through badges, and provides a layout-preserving loading state. Consumers are responsible for persistence and validation while the component handles the interaction and presentation mechanics.
