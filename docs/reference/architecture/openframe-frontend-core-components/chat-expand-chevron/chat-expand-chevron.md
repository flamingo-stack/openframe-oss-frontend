# Chat Expand Chevron

The Chat Expand Chevron module provides a small, reusable visual indicator for expandable chat content. Its `ExpandChevron` component renders a downward chevron that rotates when the associated content is expanded. The component is supplied by the OpenFrame OSS Library frontend core package and is run by this repository's `apps/web` application.

## Purpose

The Chat Expand Chevron module communicates disclosure state without owning the disclosure state itself. A parent component supplies the current `expanded` value, and the component maps that value to a rotation class on the icon.

The component is intentionally narrow:

- It renders the generated `Chevron02DownIcon` icon.
- It applies the shared `cn` class-name utility.
- It provides a consistent size, color, and transition.
- It rotates the icon 180 degrees when `expanded` is `true`.
- It accepts an optional `className` for caller-specific styling.
- It does not manage state, handle events, render content, or perform network work.

## Module Location and Ownership

The implementation is defined in the OpenFrame OSS Library frontend core package:

- **Source file:** `openframe-frontend-core/src/components/chat/expand-chevron.tsx`
- **Exported component:** `ExpandChevron`
- **Consuming application:** this repository's `apps/web`
- **Library source:** [OpenFrame OSS Library expand-chevron.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/expand-chevron.tsx)

The frontend consumes `@flamingo-stack/openframe-frontend-core` at the pinned package reference recorded for this repository. The component therefore belongs to the shared frontend library rather than to application-specific chat state management.

## Architecture Overview

`ExpandChevron` is a presentational leaf component. Its only runtime inputs are the disclosure state and an optional class-name extension. It delegates icon rendering to the generated icon library and class-name composition to the shared utility.

```mermaid
flowchart TD
    Parent["Chat Disclosure Parent"] -->|"expanded and className"| Chevron["ExpandChevron"]
    Chevron -->|"compose classes"| ClassUtil["cn Utility"]
    Chevron -->|"render icon"| Icon["Chevron02DownIcon"]
    ClassUtil --> Styled["Resolved Icon Classes"]
    Icon --> Styled
```

The component has no child modules in the supplied module tree. Its dependencies are implementation-level imports from the shared frontend library:

- `cn` from the shared utilities area combines the base classes, the conditional rotation class, and caller-provided classes.
- `Chevron02DownIcon` from the generated icon exports supplies the visual glyph.

## Component API

### `ExpandChevron`

`ExpandChevron` accepts a small props object. The props interface is local to the implementation and is used to type the function argument.

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `expanded` | `boolean` | Yes | Adds `rotate-180` when `true`; leaves the icon in its default downward orientation when `false`. |
| `className` | `string` | No | Adds caller-provided classes through `cn`. |

The component returns the generated chevron icon element. It does not expose an event callback, ref, state setter, or content slot.

## Rendering and Styling

The base class list establishes the component's visual contract:

- `h-4` and `w-4` set the icon to a compact 16-by-16 utility size.
- `shrink-0` prevents flex layouts from compressing the icon.
- `text-ods-text-secondary` applies the OpenFrame secondary text color.
- `transition-transform` animates changes to the transform property.
- `duration-200` sets the transform transition duration to 200 milliseconds.
- `rotate-180` is conditionally added for the expanded state.
- `className`, when supplied, is merged with the other classes by `cn`.

The rotation is a visual state projection, not a state transition. The component does not decide when expansion occurs and does not change `expanded`; it simply re-renders when the parent supplies a different value.

## State Mapping

The state mapping is deterministic:

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: "expanded becomes true"
    Expanded --> Collapsed: "expanded becomes false"
    Collapsed: "downward chevron"
    Expanded: "180 degree rotation"
```

In both states, the same icon and base styling are used. Only the conditional rotation changes. This keeps the component lightweight and makes it suitable for disclosure rows, activity sections, source lists, and other expandable chat surfaces.

## Render Flow

The render path consists of prop evaluation, class composition, and icon rendering. There is no asynchronous work or external data dependency.

```mermaid
sequenceDiagram
    participant Parent as "Chat Disclosure Parent"
    participant Chevron as "ExpandChevron"
    participant Utility as "cn Utility"
    participant Icon as "Chevron02DownIcon"
    Parent->>Chevron: "Pass expanded and optional className"
    Chevron->>Utility: "Combine base, rotation, and custom classes"
    Utility-->>Chevron: "Return resolved className"
    Chevron->>Icon: "Render icon with resolved className"
    Icon-->>Parent: "Display disclosure indicator"
```

## Integration Pattern

A parent disclosure control should own the boolean state and the interaction handler. `ExpandChevron` should be rendered inside that control or beside its label, while the parent controls the content that opens or closes.

```tsx
import { ExpandChevron } from '@flamingo-stack/openframe-frontend-core';

function DisclosureRow({ expanded }: { expanded: boolean }) {
  return (
    <button type="button" aria-expanded={expanded}>
      <span>Activity</span>
      <ExpandChevron expanded={expanded} />
    </button>
  );
}
```

The example illustrates the data relationship only: the parent owns `expanded`, and the chevron reflects it. The component itself does not provide the click behavior or the disclosure content.

## Accessibility Considerations

`ExpandChevron` is a decorative state indicator rather than an interactive control. Accessibility semantics should be supplied by the parent control:

- Put the interaction on a semantic button or an equivalent accessible control.
- Expose the disclosure state with `aria-expanded` on the interactive control.
- Associate the control with the expandable content when required by the surrounding disclosure pattern.
- Provide an accessible name through visible text or an appropriate accessible label.
- Do not rely on the chevron's direction alone to communicate the state.

Because the component accepts no accessibility props directly, parent components remain responsible for the complete interaction contract.

## Data Flow and Side Effects

The module has a one-way, synchronous data flow:

```mermaid
flowchart LR
    Input["expanded boolean"] --> Decision{{"Expanded?"}}
    Decision -->|"Yes"| Rotate["Add rotate-180"]
    Decision -->|"No"| Default["Keep default orientation"]
    Rotate --> Classes["Compose className"]
    Default --> Classes
    Custom["Optional className"] --> Classes
    Classes --> Render["Render Chevron02DownIcon"]
```

There are no network requests, subscriptions, timers, browser storage operations, mutations, or side effects in the component implementation. Re-rendering is driven entirely by React props.

## Design Characteristics

### Presentation Only

The component separates visual feedback from disclosure behavior. This allows chat features to choose their own state-management strategy while sharing the same visual affordance.

### Stable Layout

The fixed dimensions and `shrink-0` class make the icon predictable in compact rows and flex-based headers. The icon does not consume layout space based on its rotation.

### Animated State Changes

The transform transition gives users immediate visual feedback when the parent changes the disclosure state. The implementation does not include an explicit reduced-motion branch, so motion preferences should be handled by the application's broader styling system if required.

### Customizable Without Reimplementation

The optional `className` enables callers to extend or override styling while preserving the standard state mapping and icon choice.

## Testing and Review Guidance

Tests or visual checks for consumers of this module should verify:

1. A collapsed render receives the base classes without `rotate-180`.
2. An expanded render receives `rotate-180`.
3. The supplied `className` is preserved in the resolved class list.
4. The icon remains compact and non-shrinking in a flex layout.
5. The parent, rather than the chevron, exposes the disclosure semantics and handles interaction.
6. The transform transition remains present when the state changes.

The component contains no branches beyond the conditional rotation class, so behavior-focused tests can remain small. Most integration coverage belongs with the parent disclosure component that owns state and accessibility semantics.

## Summary

Chat Expand Chevron is a focused shared UI primitive for chat disclosure states. `ExpandChevron` accepts a required `expanded` boolean and an optional `className`, composes consistent OpenFrame styling, and renders a generated down-chevron that rotates 180 degrees for expanded content. It owns no state or behavior, making it safe to reuse anywhere a chat interface needs a consistent expand or collapse indicator.