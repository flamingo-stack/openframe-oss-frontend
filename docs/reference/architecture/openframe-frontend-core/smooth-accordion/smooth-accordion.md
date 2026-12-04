# Smooth Accordion

The Smooth Accordion module provides a reusable React accordion surface for progressively revealing content. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by applications in the OpenFrame frontend ecosystem.

The module combines Radix UI's accordion state and accessibility behavior with OpenFrame presentation defaults and a measured-height animation. Its public building blocks are `SmoothAccordionItem`, `SmoothAccordionTrigger`, and `SmoothAccordionContent`; the source file also exposes `SmoothAccordion`, a convenience alias for the Radix accordion root.

## Purpose and Scope

Smooth Accordion is a presentation-layer module for collapsible sections such as frequently asked questions, settings groups, explanatory content, and other vertically stacked panels. It is responsible for:

- Providing accordion root, item, trigger, and content primitives.
- Applying consistent spacing, typography, borders, overflow, and transition defaults.
- Measuring content with `scrollHeight` so panels animate to their actual rendered size.
- Tracking content changes with `ResizeObserver`.
- Preserving Radix UI's accordion state model and DOM integration.
- Forwarding refs so parent components can integrate with the underlying elements.

It does not own application data, routing, persistence, API calls, or business rules. Consumers decide which items exist, which item is open, and what each panel renders.

## Module Architecture

The module is a thin composition layer around `@radix-ui/react-accordion`. Radix supplies the accordion behavior and state attributes, while Smooth Accordion supplies OpenFrame-specific rendering and animation.

```mermaid
flowchart TD
    Consumer["OpenFrame Consumer"] --> Root["SmoothAccordion Root"]
    Root --> Item["SmoothAccordionItem"]
    Item --> Trigger["SmoothAccordionTrigger"]
    Item --> Content["SmoothAccordionContent"]
    Trigger --> Chevron["ChevronButton"]
    Root --> Radix["Radix Accordion Primitive"]
    Content --> Observer["ResizeObserver"]
    Content --> Height["Measured scrollHeight"]
    Height --> Animation["max-height and opacity transition"]
```

### Component Responsibilities

| Component | Underlying primitive | Responsibility |
| --- | --- | --- |
| `SmoothAccordion` | `AccordionPrimitive.Root` | Root context and accordion state. It is exported as a direct convenience alias. |
| `SmoothAccordionItem` | `AccordionPrimitive.Item` | Item boundary with a default `border-0` class and forwarded ref. |
| `SmoothAccordionTrigger` | `AccordionPrimitive.Header` and `AccordionPrimitive.Trigger` | Full-width interactive heading row with label, spacing, focus behavior, hover behavior, and a rotating chevron. |
| `SmoothAccordionContent` | `AccordionPrimitive.Content` | Measured, animated panel that responds to Radix's `data-state` attribute. |

The component file is maintained in the upstream library repository: [smooth-accordion.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/smooth-accordion.tsx).

## Component Interaction

A typical item pairs one trigger with one content panel. Radix controls the state transition and adds `data-state="open"` or `data-state="closed"`; the trigger and content use that state to synchronize visual behavior.

```mermaid
sequenceDiagram
    participant User
    participant Trigger as SmoothAccordionTrigger
    participant Radix as Radix Accordion
    participant Content as SmoothAccordionContent
    participant Observer as ResizeObserver

    User->>Trigger: Activates trigger
    Trigger->>Radix: Requests item state change
    Radix->>Trigger: Updates data-state
    Radix->>Content: Updates data-state
    Content->>Content: Selects measured height or zero height
    Content->>Content: Transitions max-height and opacity
    Observer-->>Content: Reports content-size change
    Content->>Content: Recomputes scrollHeight
```

## State and Rendering Flow

`SmoothAccordionContent` stores the latest measured content height in local state. The measurement target is the content element referenced by `contentInnerRef`; despite the name, the ref is attached to the Radix content element, while a nested `div` provides the panel's inner wrapper and bottom padding.

```mermaid
flowchart TD
    Render["Render content"] --> Measure["Read scrollHeight"]
    Measure --> Store["Store maxHeight"]
    State["Read data-state"] --> Decision{{"Is panel open?"}}
    Store --> Decision
    Decision -->|"open"| Expanded["max-height: measured pixels, opacity: 1"]
    Decision -->|"closed"| Collapsed["max-height: 0, opacity: 0"]
    Expanded --> Transition["Animate for 0.35 seconds"]
    Collapsed --> Transition
    Transition --> EndState["Visible or collapsed panel"]
    Observer["ResizeObserver notification"] --> Measure
```

### Opening

When the Radix content state is open, the component applies the current measured height as a pixel `max-height` and sets opacity to `1`. The explicit pixel value allows the browser to animate between the collapsed and expanded states.

### Closing

When the state is closed, the component sets `max-height` to `0px` and opacity to `0`. The content remains overflow-hidden during the transition, preventing collapsed content from occupying visible space.

After the closing transition completes, `onTransitionEnd` resets the stored height to zero. This prevents a closed panel from retaining a stale height after the animation.

### Dynamic Content

The component measures content in three situations:

1. After the component mounts or its children change, through an effect that calls `updateHeight`.
2. When the observed content element changes size, through `ResizeObserver`.
3. When the panel is rendered with a new state or content measurement is otherwise recalculated by React.

This supports content whose height changes after initial render, including asynchronous text, responsive wrapping, and conditionally rendered child elements.

## Trigger Presentation

`SmoothAccordionTrigger` accepts a required `label` of type `ReactNode`, plus the props supported by the Radix trigger. Its default presentation includes:

- A flex layout with the trigger spanning the available width.
- Horizontal and vertical padding of `px-6 py-6`, changing to `md:px-8` on medium and larger screens.
- Left-aligned text with a text transition.
- OpenFrame primary text styling and `text-h3` typography.
- A `ChevronButton` positioned at the opposite side of the label.
- A 180-degree chevron rotation while the trigger's group has `data-state="open"`.
- Focus outline suppression through the default class, with consumers responsible for ensuring an appropriate surrounding focus treatment if required by their design system.

The `label` is rendered inside a `span`, so labels may be plain text or composed React content. Additional trigger props are spread onto the Radix trigger after the module's default props, allowing consumers to extend or override supported behavior and attributes.

## Content Presentation

`SmoothAccordionContent` accepts Radix content props and explicitly types the optional `data-state` attribute that it reads. Its default behavior includes:

- `overflow-hidden` to clip content during the height transition.
- An inline transition on `max-height` and `opacity` using `0.35s ease-in-out`.
- A nested wrapper with `paddingBottom: 0.75rem`.
- Open-state opacity of `1` and closed-state opacity of `0`.
- A measured maximum height in the open state and `0px` in the closed state.

The component also accepts a forwarded `HTMLDivElement` ref. Its composed ref assigns the node to the caller's function or object ref and to the internal measurement ref.

## Data Flow and Lifecycle

```mermaid
flowchart LR
    Props["Children and Radix props"] --> Content["SmoothAccordionContent"]
    Content --> Ref["Composed DOM ref"]
    Ref --> Scroll["scrollHeight"]
    Scroll --> Local["maxHeight state"]
    Local --> Style["Inline transition style"]
    State["Radix data-state"] --> Style
    Ref --> Resize["ResizeObserver subscription"]
    Resize --> Local
    Style --> Browser["Browser layout and animation"]
    Browser --> Complete["Transition end"]
    Complete --> Reset["Reset closed height"]
```

The observer is disconnected during effect cleanup. This is important for avoiding retained observers when an accordion item is unmounted or when the observed node changes.

## Integration Model

The module is consumed as a composition of primitives rather than as a data-driven list. A consumer generally supplies the root configuration, creates one item per section, and places a trigger and content panel inside each item.

```tsx
<SmoothAccordion type="single" collapsible>
  <SmoothAccordionItem value="section-one">
    <SmoothAccordionTrigger label="Section one" />
    <SmoothAccordionContent>
      Content for section one.
    </SmoothAccordionContent>
  </SmoothAccordionItem>
</SmoothAccordion>
```

The example demonstrates the composition shape only. Application-specific data, item values, controlled state, and content should be supplied by the consuming feature.

### Root Configuration

Because `SmoothAccordion` is an alias for the Radix root, root behavior follows Radix UI's accordion API. Depending on the desired interaction model, consumers can configure single-item or multiple-item expansion and controlled or uncontrolled state through the root props exposed by that primitive.

### Item Values

Each item should receive a stable `value` through the Radix item props. Values identify panels to the root and should remain stable across renders, especially when the root is controlled or when the application derives state from URLs or other external state.

### Styling Overrides

`SmoothAccordionItem`, `SmoothAccordionTrigger`, and `SmoothAccordionContent` accept `className`. The module combines consumer classes with defaults through the shared `cn` utility. Consumers should prefer targeted overrides over replacing the complete structure, because the animation relies on the content element's overflow and inline sizing styles.

## Accessibility Considerations

Radix UI supplies the behavioral foundation for keyboard interaction, item state, and trigger/content relationships. Consumers should still follow these practices:

- Use a meaningful, concise `label` for every trigger.
- Keep the trigger's interactive area intact when customizing its contents.
- Use stable item values and avoid duplicate values within a root.
- Keep panel content semantically structured and readable when expanded.
- Test keyboard navigation and focus visibility after applying custom styles.
- Verify that any custom label or icon content does not obscure the trigger's accessible name.

The trigger renders through Radix's trigger primitive inside a Radix header, preserving the primitive's expected accordion structure.

## Performance and Resource Management

The module performs a small layout read, `scrollHeight`, to determine the animation target. This is intentional: a measured height avoids hard-coded panel limits and supports variable content. The `ResizeObserver` keeps the target current but introduces an observer per mounted content panel, so consumers should avoid mounting very large numbers of simultaneously active accordions without considering the resulting observation overhead.

The observer lifecycle is bounded by React effects:

- It is created only when the content node exists.
- It observes the content node using the memoized `updateHeight` callback.
- It is disconnected when the effect is cleaned up.

## Edge Cases and Maintenance Notes

- If content changes while a panel is open, `ResizeObserver` updates `maxHeight` so the panel can accommodate the new size.
- If content changes while closed, the stored measurement can be refreshed before the next opening.
- If the content element cannot be resolved, measurement is skipped safely.
- If the caller passes a callback ref, the component invokes it with the content node. If the caller passes an object ref, the component assigns its `current` value.
- The closing transition resets height only after the transition-end handler runs. Custom transition styles should preserve compatible transition-end behavior or be tested carefully.
- The default chevron receives `isExpanded={false}`; its visual open-state rotation is applied by the trigger group selector. Consumers should preserve the group state class relationship when customizing the trigger.
- The inline `style` object is applied after the content class and before the remaining spread props. Consumers should verify the resulting DOM behavior when overriding `style` or `onTransitionEnd`.

## Testing Guidance

Tests for consumers or future changes should cover:

1. A closed item renders with zero maximum height and zero opacity.
2. An open item renders with a measured maximum height and full opacity.
3. Activating a trigger changes the Radix state and rotates the chevron.
4. Content growth causes the observer callback to refresh the measured height.
5. Closing completion resets the stored height.
6. Callback and object refs receive the content element.
7. Observer cleanup occurs when the content component unmounts.
8. Custom classes and supported Radix props remain available.
9. Keyboard interaction and accessible trigger/content relationships continue to work.
10. Reduced-motion and responsive styling expectations are satisfied by the consuming application.

## Dependencies and Ownership

Smooth Accordion is implemented in the `@flamingo-stack/openframe-frontend-core` artifact, which this frontend consumes from the OpenFrame OSS Library. The implementation directly depends on:

- `@radix-ui/react-accordion` for accordion primitives and state behavior.
- React for refs, state, effects, callbacks, and rendering.
- The library's `cn` utility for class-name composition.
- The library's `ChevronButton` for the trigger affordance.
- The browser `ResizeObserver` API for dynamic size tracking.

The frontend repository does not define the implementation locally; it runs the library component through its application integration. Changes to the component should therefore be reviewed in the upstream library source and validated in each consuming surface.

## Summary

Smooth Accordion is a focused adapter around Radix Accordion. `SmoothAccordionItem` standardizes the item shell, `SmoothAccordionTrigger` provides a consistent accessible heading control with a rotating chevron, and `SmoothAccordionContent` supplies measured-height and opacity animation that remains responsive to dynamic content. Together they provide a reusable, application-agnostic foundation for smooth collapsible sections across OpenFrame interfaces.
