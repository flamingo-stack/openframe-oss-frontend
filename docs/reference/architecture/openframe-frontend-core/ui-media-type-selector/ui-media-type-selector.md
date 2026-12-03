# Ui Media Type Selector

The Ui Media Type Selector module provides a reusable dropdown for choosing the media type of a resource. It is implemented by the `MediaTypeSelector` component in the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web applications through that package.

The selector presents a fixed set of resource types, pairs each option with a Lucide icon, forwards valid changes to an optional callback, and supports placeholder, styling, and disabled-state customization.

## Module Scope

The Ui Media Type Selector module contains one documented component:

| Component | Responsibility | Package |
| --- | --- | --- |
| `MediaTypeSelector` | Render and manage a media-type dropdown | `@flamingo-stack/openframe-frontend-core` |

The implementation is maintained in the OpenFrame OSS Library rather than in this application repository. The source file is [media-type-selector.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/media-type-selector.tsx).

## Architecture Overview

The application supplies an optional current value and change handler. `MediaTypeSelector` maps the value to a predefined option list, renders the shared `Select` primitives, and emits only values that exist in that list.

```mermaid
flowchart TD
    App["Application Form"] --> Selector["MediaTypeSelector"]
    Selector --> Options["Static Media Type Options"]
    Selector --> SelectPrimitive["Select Primitives"]
    Options --> Icons["Lucide Icons"]
    SelectPrimitive --> User["User Selection"]
    User --> Guard["Find Matching Option"]
    Guard --> Callback["onValueChange Callback"]
```

### Dependency Boundaries

`MediaTypeSelector` has three important dependency boundaries:

1. **UI primitive boundary**: The component composes `Select`, `SelectContent`, `SelectItem`, `SelectTrigger`, and `SelectValue` from the adjacent `select` module in the library.
2. **Icon boundary**: Lucide React supplies the visual icon for each option. Image formats share the `ImageIcon`; videos, documents, archives, guides, and checklists use specialized icons.
3. **Application boundary**: The consuming application owns the selected value and decides what to do after a valid selection is emitted.

```mermaid
flowchart LR
    Consumer["Consumer"] -->|"value and props"| MediaSelector["MediaTypeSelector"]
    MediaSelector -->|"renders"| SelectUI["Select UI Primitive"]
    MediaSelector -->|"renders"| IconSet["Lucide Icon Set"]
    SelectUI -->|"next string"| MediaSelector
    MediaSelector -->|"typed resource value"| Consumer
```

## Component API

### `MediaTypeSelector`

`MediaTypeSelector` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `ResourceMediaType` or `undefined` | `undefined` | Current or externally supplied resource type. |
| `onValueChange` | `(value: ResourceMediaType) => void` or `undefined` | `undefined` | Callback invoked after a matching option is found. |
| `placeholder` | `string` or `undefined` | `Select media type` | Text shown when no value is selected. |
| `className` | `string` or `undefined` | `undefined` | CSS classes passed to the select trigger. |
| `disabled` | `boolean` or `undefined` | `undefined` | Disables interaction when truthy. |

The component is marked as a client component because it renders an interactive select and accepts an event callback.

### `ResourceMediaType`

The source defines the accepted resource values as the following string union:

```typescript
type ResourceMediaType =
  | 'video'
  | 'png'
  | 'jpg'
  | 'svg'
  | 'document'
  | 'pdf'
  | 'zip'
  | 'guide'
  | 'checklist';
```

The union is the public type contract for values supplied to `value` and received by `onValueChange`.

## Media Type Options

The option list is module-local and static. Each entry contains a machine-readable value, a display label, and a React icon node.

| Value | Display label | Icon category |
| --- | --- | --- |
| `video` | Video | Video |
| `png` | PNG Image | Image |
| `jpg` | JPG Image | Image |
| `svg` | SVG Image | Image |
| `pdf` | PDF | File type |
| `document` | Document | File |
| `zip` | ZIP Archive | Archive |
| `guide` | Guide | Book |
| `checklist` | Checklist | Check square |

The order in the array is also the display order in the dropdown. The component does not fetch, sort, or filter options at runtime.

## Rendering Flow

The render path is deliberately small: the wrapper configures the select, then maps the static options into selectable rows.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Selector as MediaTypeSelector
    participant Select as Select Primitive
    participant User as User
    Consumer->>Selector: Provide props
    Selector->>Select: Set value and defaultValue
    Selector->>Select: Render trigger and option rows
    Select-->>User: Display placeholder or selected label
    User->>Select: Choose an option
    Select->>Selector: Send next string
    Selector->>Selector: Find matching media option
    Selector-->>Consumer: Invoke onValueChange with typed value
```

### Initial and External Values

The component passes the incoming `value` to both `value` and `defaultValue` on the underlying select. It also uses the value as the React `key`:

- A defined value produces a key based on that value.
- An absent value uses the `__unset__` key.
- When the external value changes, the select is remounted with the new initial state.

This remount behavior is intentional. It ensures that an externally supplied value is reflected by the underlying select implementation when that implementation reads its default at mount time. It also avoids the former counter-based effect approach, which caused an unnecessary additional remount after mounting and after value changes.

## Selection and Type Safety

The underlying select reports a plain string. `MediaTypeSelector` does not cast that string directly to `ResourceMediaType`. Instead, it searches `mediaTypeOptions` for an exact value match:

```typescript
const option = mediaTypeOptions.find(candidate => candidate.value === next);

if (option) {
  onValueChange?.(option.value);
}
```

This provides a narrow runtime guard at the component boundary:

- Matching values are forwarded using the union member stored in the option list.
- Unexpected strings are ignored.
- The callback is optional, so selecting an option does not throw when no handler is supplied.

```mermaid
flowchart TD
    Start["Select emits string"] --> Match{"Matches configured option?"}
    Match -->|"Yes"| Emit["Call onValueChange with ResourceMediaType"]
    Match -->|"No"| Ignore["Ignore unexpected value"]
```

## UI Composition

The component renders the following hierarchy:

1. `Select` is the state and interaction container.
2. `SelectTrigger` receives the caller's `className`.
3. `SelectValue` displays either the selected label or the configured placeholder.
4. `SelectContent` contains one `SelectItem` per supported media type.
5. Each item contains a flex row with the option icon and label.

The selector owns option presentation but delegates focus management, menu behavior, keyboard interaction, and disabled behavior to the shared select primitives.

## Usage Pattern

A consumer can use the component as a typed field in a form:

```tsx
import { MediaTypeSelector } from '@flamingo-stack/openframe-frontend-core';

export function ResourceForm() {
  const [mediaType, setMediaType] = useState<ResourceMediaType>();

  return (
    <MediaTypeSelector
      value={mediaType}
      onValueChange={setMediaType}
      placeholder="Choose a resource type"
      className="w-full"
    />
  );
}
```

The example illustrates the intended data flow, but the exact export path and application state arrangement should follow the consuming application's package configuration and form conventions.

## State and Lifecycle Considerations

### Controlled Synchronization

The selector accepts an external `value`, so callers should treat that prop as the source of truth when the selected type is stored in form or page state. When that state changes from outside the select, the key-based remount causes the visible selection to be recreated from the new value.

### Unset State

An omitted value is normalized for the underlying select as `undefined`. The placeholder is then shown through `SelectValue`. The special unset key prevents an undefined value from being used directly as a React key.

### Disabled State

When `disabled` is truthy, the prop is passed to `Select`. The shared primitive is responsible for preventing interaction and presenting the disabled state. The wrapper does not alter the option list or callback behavior separately.

## Extension and Maintenance Guidance

When adding a resource type:

1. Add the new string literal to `ResourceMediaType`.
2. Add a corresponding `MediaTypeOption` entry.
3. Select an icon that communicates the type clearly.
4. Place the entry in the desired display order.
5. Verify that externally supplied values remount and display correctly.
6. Verify that the callback receives the new literal and that unsupported strings remain ignored.

The union and option array should be updated together. If only the union changes, callers may be able to provide a value that the UI cannot display. If only the option array changes, the callback can still produce a value that is not represented by the declared type.

## Testing Considerations

Tests for this module should focus on observable behavior rather than the internal option-array implementation:

- The default placeholder is visible when `value` is absent.
- A supplied value displays its corresponding label.
- All nine supported values appear with the expected labels.
- Selecting an option invokes `onValueChange` with the matching union value.
- A missing callback does not cause an exception.
- An unexpected select value does not invoke the callback.
- Changing `value` externally updates the displayed selection.
- `className` reaches the trigger.
- `disabled` prevents selection through the underlying primitive.

The source currently exposes no network calls, persistence, side effects, or asynchronous behavior. Consequently, integration coverage should concentrate on select interaction, remount synchronization, and accessibility behavior inherited from the shared select implementation.

## Operational Summary

The Ui Media Type Selector module is a presentation and input-boundary component. Its business-facing responsibility is limited to offering the supported resource media types and returning a validated union member. It does not create resources, upload files, infer types from file extensions, or persist selections. Those responsibilities remain with the consuming application and the broader media-management features that integrate this shared component.
