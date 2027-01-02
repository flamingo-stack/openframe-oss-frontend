# Media Type Selector Ui

The Media Type Selector Ui module provides a reusable client-side selector for choosing the media format or resource category associated with a resource. It presents a fixed set of typed options, pairs each option with an icon, supports controlled and initially seeded values, and forwards only recognized selections to the owning form or workflow.

The implementation is published by the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend. The source component is [`MediaTypeSelector`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/media-type-selector.tsx).

## Purpose and Scope

Media Type Selector Ui standardizes selection of resource media types across the frontend. Its responsibilities are deliberately narrow:

- Define the supported `ResourceMediaType` values.
- Associate each value with a user-facing label and an icon.
- Render the options through the shared `Select` primitives.
- Accept an optional selected value and placeholder.
- Notify a parent through `onValueChange` when a valid option is selected.
- Support CSS class customization and disabled state.

The module does not fetch data, persist selections, validate remote resources, or transform files. A parent component owns those concerns.

## Module Boundary

The module is a single exported React component with one local option catalog. The catalog is not supplied through props, which means every instance exposes the same nine choices.

```mermaid
flowchart LR
    Consumer["Form or Resource Workflow"] --> Selector["MediaTypeSelector"]
    Selector --> Catalog["mediaTypeOptions"]
    Selector --> SelectPrimitive["Shared Select Primitives"]
    SelectPrimitive --> User["User Selection"]
    Selector --> Callback["onValueChange Callback"]
```

The component is located in the OpenFrame Frontend Core library under the UI components package. In this repository, it is an upstream npm dependency rather than a component implemented locally.

## Supported Media Types

The `ResourceMediaType` union is the component's type-level contract:

| Value | Label | Icon family | Intended meaning |
| --- | --- | --- | --- |
| `video` | Video | Video | Video resource |
| `png` | PNG Image | Image | PNG image resource |
| `jpg` | JPG Image | Image | JPG image resource |
| `svg` | SVG Image | Image | SVG image resource |
| `pdf` | PDF | File type | PDF resource |
| `document` | Document | File text | General document |
| `zip` | ZIP Archive | Archive | Compressed archive |
| `guide` | Guide | Book | Instructional guide |
| `checklist` | Checklist | Check square | Checklist resource |

The order in the catalog is also the display order in the menu. PNG, JPG, and SVG share the same image icon while retaining distinct values and labels.

## Public API

### `MediaTypeSelectorProps`

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `value` | `ResourceMediaType` or `undefined` | `undefined` | Current or initially selected media type. |
| `onValueChange` | `(value: ResourceMediaType) => void` or `undefined` | `undefined` | Receives a recognized option after user selection. |
| `placeholder` | `string` or `undefined` | `Select media type` | Text shown when no value is selected. |
| `className` | `string` or `undefined` | `undefined` | Class names passed to `SelectTrigger`. |
| `disabled` | `boolean` or `undefined` | `undefined` | Disables the underlying select when true. |

The callback is optional, so the selector can be rendered for display or managed by a parent without requiring an event handler. Since the callback accepts `ResourceMediaType`, consumers receive a narrow union rather than an arbitrary string.

## Component Architecture

The component composes three layers:

1. **Selector shell** — `MediaTypeSelector` maps props to the shared select component.
2. **Option catalog** — `mediaTypeOptions` supplies values, labels, and icon nodes.
3. **Select primitives** — `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, and `SelectItem` provide the interaction and presentation structure.

```mermaid
classDiagram
    class MediaTypeSelector {
        +value: ResourceMediaType?
        +onValueChange(value: ResourceMediaType)?
        +placeholder: string?
        +className: string?
        +disabled: boolean?
        +render(): ReactNode
    }
    class MediaTypeOption {
        +value: ResourceMediaType
        +label: string
        +icon: ReactNode
    }
    class SelectPrimitive {
        +value: string?
        +defaultValue: ResourceMediaType?
        +disabled: boolean?
        +onValueChange(next: string)
    }
    MediaTypeSelector --> MediaTypeOption : reads catalog
    MediaTypeSelector --> SelectPrimitive : composes
```

The `MediaTypeOption` interface is internal to the module. It ensures that each catalog entry contains the value needed for selection, the label shown to users, and a renderable icon.

## Rendering Structure

At render time, the component creates a select with a trigger and dropdown content:

```mermaid
flowchart TD
    Render["Render MediaTypeSelector"] --> Select["Create Select"]
    Select --> Trigger["SelectTrigger"]
    Trigger --> Value["SelectValue with Placeholder"]
    Select --> Content["SelectContent"]
    Content --> Map["Map mediaTypeOptions"]
    Map --> Item["SelectItem per Option"]
    Item --> Icon["Option Icon"]
    Item --> Label["Option Label"]
```

Each `SelectItem` uses the option's stable media type value as its React key and selection value. The visible item content combines the icon and label in a horizontal flex layout with a two-unit gap.

## Value Synchronization

The selector passes `value` and `defaultValue` to the underlying select and derives a stable remount key from the value. The key is `value` when present and `__unset__` otherwise.

This remount behavior addresses the select primitive's initialization semantics: an externally changed value must be reflected in a fresh select instance so that the visible selection does not remain stale. The implementation avoids an effect-driven counter and instead remounts only when the value-derived key changes.

```mermaid
stateDiagram-v2
    [*] --> Unset
    Unset --> Selected: value becomes a supported type
    Selected --> Selected: value changes to another supported type
    Selected --> Unset: value becomes undefined
    Unset --> Unset: value remains undefined
```

The component is therefore suitable for parent-controlled updates, such as loading an existing resource or resetting a form. The parent remains responsible for changing the `value` prop after receiving the callback.

## Selection and Validation Flow

The underlying select reports a plain string. The component does not cast that string directly to `ResourceMediaType`. Instead, it searches the option catalog and forwards the value only when a matching option exists.

```mermaid
flowchart TD
    UserSelects["User selects menu item"] --> RawValue["Select reports string"]
    RawValue --> FindOption["Find matching catalog option"]
    FindOption --> Valid{{"Matching option?"}}
    Valid -->|"Yes"| Notify["Call onValueChange with option.value"]
    Valid -->|"No"| Ignore["Do not notify parent"]
    Notify --> Parent["Parent updates state or form"]
```

This lookup provides a runtime boundary around the compile-time union. It protects the parent callback from values that are not present in the component's catalog, even though normal `SelectItem` rendering only creates supported values.

## Interaction Sequence

```mermaid
sequenceDiagram
    participant Parent as Parent Workflow
    participant Selector as MediaTypeSelector
    participant Select as Select Primitive
    participant User as User
    Parent->>Selector: Render with value and props
    Selector->>Select: Provide value, defaultValue, disabled, and items
    Select-->>User: Display trigger and available options
    User->>Select: Choose an option
    Select->>Selector: Send selected string
    Selector->>Selector: Match string against mediaTypeOptions
    Selector->>Parent: Invoke onValueChange with ResourceMediaType
    Parent->>Selector: Re-render with updated value
```

## Disabled and Placeholder Behavior

When `disabled` is true, the flag is passed directly to the underlying `Select`, preventing normal selection interaction. The component does not provide a separate disabled visual state; that behavior belongs to the shared select primitives.

When `value` is absent, `SelectValue` receives the configured `placeholder`, defaulting to `Select media type`. When a value is present, the select primitive resolves the corresponding item label for the trigger.

## Integration Guidance

A typical consumer should treat the selector as a controlled input:

```tsx
<MediaTypeSelector
  value={mediaType}
  onValueChange={setMediaType}
  placeholder="Choose a resource type"
/>
```

Recommended integration practices:

- Store the selected value using the `ResourceMediaType` union where possible.
- Pass the existing resource type through `value` when editing a resource.
- Update parent state in `onValueChange` so the visible selection stays synchronized.
- Use `disabled` while the surrounding workflow cannot accept changes.
- Use `className` to size or position the trigger within the consuming layout.
- Keep persistence and server-side validation outside this component.

## Dependency Relationships

The module has a small direct dependency surface:

| Dependency | Role |
| --- | --- |
| `lucide-react` | Supplies the video, image, file, archive, book, and checklist icons. |
| React `ReactNode` type | Types the icon field in each option. |
| Local `Select` primitives | Render the trigger, value, menu content, and menu items. |

```mermaid
flowchart LR
    MediaSelector["MediaTypeSelector"] --> Lucide["lucide-react icons"]
    MediaSelector --> React["ReactNode type"]
    MediaSelector --> LocalSelect["Local Select primitives"]
    LocalSelect --> Trigger["SelectTrigger"]
    LocalSelect --> Content["SelectContent"]
    LocalSelect --> Item["SelectItem"]
```

The source file imports the select primitives from a sibling local module using `./select`. The exact implementation of those primitives is outside the provided component boundary, so this document describes their role only as the rendering and interaction layer used by the selector.

## Runtime and Ownership

- **Implementation owner:** OpenFrame Frontend Core library.
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Consumer context:** OpenFrame OSS Frontend applications.
- **Execution model:** Client-side React component, indicated by the `use client` directive.
- **State ownership:** Parent component owns durable selection state; the selector translates UI interaction into a typed callback.

The selector has no network or NATS interaction, no storage behavior, and no asynchronous lifecycle. Its runtime work is limited to rendering the option list, coordinating with the select primitives, and validating the selected string against the local catalog.

## Accessibility and User Experience Considerations

The component delegates keyboard navigation, focus management, menu behavior, and disabled-state semantics to the shared select primitives. The option text remains visible alongside the icon, so the icon is supplementary rather than the sole representation of a media type. Consumers should preserve the visible labels and provide an appropriate placeholder when the surrounding form needs additional context.

## Maintenance Notes

When adding or removing a media type, update the following together:

1. The `ResourceMediaType` union.
2. The corresponding `mediaTypeOptions` entry.
3. The icon and user-facing label.
4. Any consuming persistence or API mapping outside this module.

The catalog is the runtime source used by both rendering and selection validation. Updating only the union or only the catalog would create an inconsistent public contract.

When changing value synchronization, preserve the value-derived remount behavior unless the select primitive's controlled-value semantics are verified. The current implementation intentionally avoids an effect-based remount counter to prevent an unnecessary extra render on mount and on value changes.

## Summary

Media Type Selector Ui is a focused, typed selection control for resource media categories. It centralizes the supported values and presentation metadata, composes the shared select primitives, handles externally supplied values through value-derived remounting, and validates user selections before notifying parent workflows. Its small boundary makes it reusable across resource forms while leaving persistence, business rules, and server integration to consumers.
