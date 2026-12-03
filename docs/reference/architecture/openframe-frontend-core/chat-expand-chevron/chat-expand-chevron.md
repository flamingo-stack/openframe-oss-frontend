# Chat Expand Chevron

The Chat Expand Chevron module provides a small, reusable visual indicator for expandable chat content. It renders the OpenFrame Design System down-chevron icon and rotates it when the associated content is expanded. The component is implemented in the upstream [OpenFrame Frontend Core source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/expand-chevron.tsx) and is consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose

Chat Expand Chevron separates expansion-state presentation from the control or disclosure component that owns that state. It does not open, close, or measure content. Instead, its caller supplies the current state through the `expanded` property, and the component communicates that state through a 180-degree rotation of the down-chevron icon.

This design keeps the component:

- Stateless and deterministic.
- Suitable for chat accordions, disclosure rows, and expandable message details.
- Compatible with parent components that manage state, keyboard behavior, and accessibility semantics.
- Easy to style at the call site through an optional class-name override.

## Module Position

The module is a child of the chat component collection in OpenFrame Frontend Core. It belongs to the presentation layer rather than the chat transport, message-processing, or conversation-state layers.

```mermaid
flowchart LR
    Caller["Chat disclosure caller"] --> State["Expanded state"]
    State --> Chevron["ExpandChevron"]
    Chevron --> Icon["Chevron02DownIcon"]
    Chevron --> Classes["cn class composition"]
    Icon --> Surface["Rendered chat surface"]
    Classes --> Surface
```

The module has no direct dependency on chat data, network requests, message types, or persistence. Its runtime dependencies are the shared class-name composition utility and the generated chevron icon from the same upstream library.

## Component API

### ExpandChevron

`ExpandChevron` is the module's only core component.

```typescript
interface ExpandChevronProps {
  expanded: boolean;
  className?: string;
}

function ExpandChevron(props: ExpandChevronProps): JSX.Element;
```

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `expanded` | `boolean` | Yes | Adds a 180-degree rotation class when `true`; leaves the icon in its down-facing orientation when `false`. |
| `className` | `string` | No | Adds caller-provided classes after the component's base and state classes. |

The properties interface is declared next to the component and is not exported by the source file. Consumers use the component's inferred call signature through the library's public component export.

## Rendering Behavior

The component always renders `Chevron02DownIcon`. The icon receives these classes:

- `h-4 w-4`: fixes the icon to a compact 16-by-16 size.
- `shrink-0`: prevents flex layouts from shrinking the icon.
- `text-ods-text-secondary`: applies the secondary text color token.
- `transition-transform duration-200`: animates transform changes over 200 milliseconds.
- `rotate-180`: is added only while `expanded` is `true`.
- The caller's `className`: permits local layout or visual customization.

The `cn` utility combines the base classes, conditional rotation class, and optional caller class name. No inline style object, local state, effect, event handler, or conditional element mounting is used.

```mermaid
flowchart TD
    Input["Receive expanded and className"] --> Base["Apply base icon classes"]
    Base --> Decision{{"expanded is true?"}}
    Decision -->|"Yes"| Rotate["Add rotate-180"]
    Decision -->|"No"| Static["Keep down orientation"]
    Rotate --> Merge["Merge classes with cn"]
    Static --> Merge
    Merge --> Render["Render Chevron02DownIcon"]
```

## State and Interaction Model

Chat Expand Chevron is a controlled visual component. The parent owns the expansion state and passes a new `expanded` value whenever the disclosure changes.

```mermaid
sequenceDiagram
    participant User as User
    participant Caller as Chat disclosure caller
    participant Chevron as ExpandChevron
    participant Icon as Chevron icon
    User->>Caller: Activate disclosure control
    Caller->>Caller: Update expansion state
    Caller->>Chevron: Render with expanded value
    Chevron->>Icon: Apply orientation and transition classes
    Icon-->>User: Show down or rotated chevron
```

The component does not define the interaction contract. A parent control must provide the appropriate button, disclosure semantics, keyboard support, and accessible name. The chevron itself is an indicator and should not be treated as the sole accessible description of the expanded state.

## Data and Dependency Flow

There is no remote data flow. The only input is the caller-provided expansion state and optional styling override.

```mermaid
flowchart LR
    Props["ExpandChevron props"] --> Compose["cn class composition"]
    Compose --> IconProps["Icon className"]
    IconModule["Generated Chevron02DownIcon"] --> IconProps
    IconProps --> DOM["Client-rendered SVG icon"]
```

### Upstream Dependencies

| Dependency | Role | Origin |
| --- | --- | --- |
| `cn` | Combines static, conditional, and caller-supplied class names. | OpenFrame Frontend Core shared utility. |
| `Chevron02DownIcon` | Supplies the down-chevron visual. | OpenFrame Frontend Core generated icon module. |

The module is delivered as part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The dependency is pinned in the repository ecosystem metadata to the preview package URL ending in `@0.0.977`.

## Rendering Lifecycle

Because the file is marked with `'use client'`, the component is intended for client-side rendering in the applications that consume OpenFrame Frontend Core. The component itself remains pure across renders:

1. The caller renders `ExpandChevron` with the current `expanded` value.
2. `cn` builds the final class list.
3. The generated icon receives that class list.
4. A change from `false` to `true`, or from `true` to `false`, changes the transform class.
5. CSS performs the 200-millisecond rotation transition.

No request, subscription, timer, browser storage access, or side effect is performed by the module.

## Integration Guidance

Use the component alongside the control that owns expansion state. The parent should update the boolean and place the chevron in the control's visual layout.

```typescript
function ChatDisclosure({ expanded }: { expanded: boolean }) {
  return (
    <button type="button" aria-expanded={expanded}>
      <span>Details</span>
      <ExpandChevron expanded={expanded} />
    </button>
  );
}
```

This example demonstrates the state relationship; the actual import path should follow the consuming application's configured public exports for OpenFrame Frontend Core.

### Styling Overrides

Pass `className` when the surrounding layout needs a different size, color, or spacing treatment. The component's base classes remain present, so overrides should be chosen with the consuming application's class precedence conventions in mind.

### Accessibility Considerations

The component only communicates orientation visually. For an expandable chat control:

- Put the interactive behavior on a semantic button or equivalent disclosure control.
- Expose the current state with `aria-expanded` on that control.
- Associate the control with the expandable region when required by the surrounding pattern.
- Provide an accessible label that describes the content being expanded.
- Do not rely on the chevron direction alone to communicate state.

## Process Flow

The following flow summarizes the component's complete behavior for one render.

```mermaid
flowchart TD
    Start["Parent renders component"] --> Read["Read expanded boolean"]
    Read --> Compose["Compose base and custom classes"]
    Compose --> Check{{"Expanded?"}}
    Check -->|"True"| Turn["Apply 180-degree rotation"]
    Check -->|"False"| Down["Use default down orientation"]
    Turn --> Icon["Render generated chevron icon"]
    Down --> Icon
    Icon --> Finish["Display indicator"]
```

## Testing and Maintenance Notes

The module's focused behavior can be verified without network or chat fixtures:

- Render with `expanded={false}` and verify that the base classes are present without `rotate-180`.
- Render with `expanded={true}` and verify that `rotate-180` is present.
- Pass a custom class name and verify that it is merged into the icon's class list.
- Verify that changing `expanded` preserves the icon and changes only its orientation state.
- Verify that the parent disclosure control, rather than the icon, owns accessible interaction semantics.

When modifying the component, preserve the separation between state ownership and visual indication. Changes to icon size, color, or transition timing can affect every chat disclosure that consumes the shared component, so validate both collapsed and expanded states in each supported chat surface.

## Summary

Chat Expand Chevron is a single-component presentation module from OpenFrame Frontend Core. `ExpandChevron` accepts a required `expanded` boolean and an optional `className`, composes the resulting classes with `cn`, and renders `Chevron02DownIcon`. The expanded state is represented by a 180-degree CSS rotation with a 200-millisecond transform transition. All interaction, accessibility, and expansion-state ownership remain with the parent chat disclosure component.
