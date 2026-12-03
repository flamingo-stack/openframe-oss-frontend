# Join Waitlist Button Stub

The Join Waitlist Button Stub module provides a small, reusable React button component for waitlist entry points. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application. The component preserves normal HTML button behavior, forwards a DOM ref, supports limited color customization, and supplies a default `Join Waitlist` label when no children are provided.

The implementation is intentionally a presentation stub: it renders the shared `Button` primitive but does not submit a waitlist form, call an API, manage loading state, or perform navigation itself.

## Module Scope

| Item | Value |
| --- | --- |
| Display name | Join Waitlist Button Stub |
| Source module | `src/components/join-waitlist-button-stub.tsx` |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consumed by | OpenFrame OSS Frontend web application |
| Component | `JoinWaitlistButton` |
| Props contract | `JoinWaitlistButtonProps` |
| Source | [Join Waitlist Button Stub source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/join-waitlist-button-stub.tsx) |

## Responsibilities

The Join Waitlist Button Stub has four primary responsibilities:

1. Render the shared `Button` component from the OpenFrame frontend core library.
2. Forward a caller-provided `HTMLButtonElement` ref to the underlying button.
3. Apply optional background and text colors through inline styles.
4. Provide `Join Waitlist` as the fallback content when `children` is absent.

It deliberately leaves interaction policy to its caller. Consumers decide whether the button submits a form, opens a dialog, navigates to another page, or invokes a waitlist integration.

## Architecture Overview

The module is a thin adapter between application code and the shared button primitive. Its public component owns the waitlist-oriented API and delegates actual button rendering to the library's `Button` implementation.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Join["JoinWaitlistButton"]
    Join --> Button["Shared Button Primitive"]
    Button --> Dom["HTML Button Element"]
    App -->|"children, event handlers, native props"| Join
    Join -->|"color styles and forwarded ref"| Button
```

The shared `Button` implementation is imported from a sibling module, `./ui/button`, in the external OpenFrame frontend core artifact. That implementation is outside the supplied component set, so this document describes it only as the rendering primitive selected by `JoinWaitlistButton`.

## Component API

### JoinWaitlistButton

`JoinWaitlistButton` is declared with `React.forwardRef<HTMLButtonElement, JoinWaitlistButtonProps>`. It accepts the standard React button attributes plus the module-specific properties below.

| Property | Type | Optional | Runtime behavior |
| --- | --- | --- | --- |
| `lowerPathColor` | `string` | Yes | Accepted for compatibility, then removed during destructuring. It does not affect the rendered button in the supplied implementation. |
| `upperPathColor` | `string` | Yes | Accepted for compatibility, then removed during destructuring. It does not affect the rendered button in the supplied implementation. |
| `buttonBackgroundColor` | `string` | Yes | Assigned to the rendered button's inline `backgroundColor` style. |
| `buttonTextColor` | `string` | Yes | Assigned to the rendered button's inline `color` style. |
| `loading` | `boolean` | Yes | Not interpreted by `JoinWaitlistButton`; because it is not explicitly destructured, it is included in the remaining props passed to `Button`. |
| `children` | `React.ReactNode` | Yes | Rendered as the button content. If omitted or otherwise falsy, the component uses `Join Waitlist`. |
| `className` | `string` | Yes | Passed directly to the shared `Button`. |
| Native button attributes | React button attribute types | Yes | Passed through, including event handlers, `type`, `disabled`, accessibility attributes, and form attributes. |

The complete public props contract is represented by the following source shape:

```typescript
interface JoinWaitlistButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  lowerPathColor?: string;
  upperPathColor?: string;
  buttonBackgroundColor?: string;
  buttonTextColor?: string;
  loading?: boolean;
}
```

### Ref Forwarding

A ref supplied to `JoinWaitlistButton` is passed to the shared `Button` through `React.forwardRef`. When the shared primitive forwards that ref to its native control, callers can use it for focus management, measurement, or integration with form and accessibility workflows.

The component does not create or transform the ref. Its type is `HTMLButtonElement`.

## Rendering And Data Flow

The component receives props, separates component-specific presentation values from the remaining button props, builds an inline style object, and renders the shared primitive.

```mermaid
flowchart TD
    Input["Caller props"] --> Split["Destructure waitlist props"]
    Split --> Style["Build background and text styles"]
    Split --> Rest["Collect native button props"]
    Style --> Render["Render shared Button"]
    Rest --> Render
    Children["Children or fallback label"] --> Render
    Ref["Forwarded HTML button ref"] --> Render
    Render --> Output["Interactive button"]
```

The effective rendering behavior is equivalent to the following simplified example. This is explanatory pseudocode, not a new implementation:

```tsx
<Button
  ref={ref}
  className={className}
  style={{
    backgroundColor: buttonBackgroundColor,
    color: buttonTextColor,
  }}
  {...props}
>
  {children || 'Join Waitlist'}
</Button>
```

## Interaction Flow

The module does not own a waitlist operation. The caller supplies the behavior through ordinary button props, most commonly an `onClick` handler or a form configuration.

```mermaid
sequenceDiagram
    participant User
    participant Join as JoinWaitlistButton
    participant Primitive as Shared Button
    participant Caller as Consumer Handler
    User->>Join: Activate button
    Join->>Primitive: Rendered control receives activation
    Primitive->>Caller: Invoke supplied event or form behavior
    Caller-->>User: Perform application-defined waitlist action
```

No network request, mutation, success state, error state, or redirect is created by this module. Any such behavior belongs to the consuming feature and its associated service or hook.

## Styling Behavior

The component maps two semantic props to CSS properties:

- `buttonBackgroundColor` maps to `backgroundColor`.
- `buttonTextColor` maps to `color`.

Both values are passed unchanged as strings. The component does not validate color syntax, normalize values, select theme tokens, or calculate contrast. If a value is absent, its corresponding property is `undefined` in the inline style object and the shared button's normal styling determines the result.

The `className` prop remains available for class-based styling. Because the component supplies an explicit `style` object, consumers should treat the two color props as the intended source for these color properties. The supplied implementation spreads remaining props after the explicit `style` value; callers that pass a native `style` prop through the inherited button attributes may therefore replace the component-created style object according to normal JSX property precedence.

## Loading And Compatibility Props

`loading`, `lowerPathColor`, and `upperPathColor` are part of the public interface but have different implementation status:

- `lowerPathColor` and `upperPathColor` are destructured and ignored. They currently have no visual or behavioral effect.
- `loading` is not destructured. It remains in the rest object and is forwarded to `Button`, but `JoinWaitlistButton` does not use it to disable the control, show progress, or change its label.

Consumers should not infer asynchronous state management from the presence of `loading`. A feature that needs loading behavior must implement that behavior explicitly, for example by controlling `disabled`, children, and any supported loading API of the underlying button primitive.

## Accessibility And Native Behavior

Because the component extends `React.ButtonHTMLAttributes<HTMLButtonElement>` and delegates to a button primitive, consumers can provide standard accessibility and interaction properties, including:

- An explicit `type`, especially when the control is rendered inside a form.
- `disabled` when the action is unavailable.
- An accessible name through visible children or an appropriate ARIA attribute.
- Keyboard and pointer event handlers through the normal React event props.
- Form attributes such as `form`, `name`, and `value` where appropriate.

The fallback label is useful for a basic accessible name, but custom children should remain descriptive when the button's action needs more context.

## Integration Guidance

Use the component when a feature needs a consistent waitlist call to action without coupling the shared library component to a specific backend flow.

```tsx
<JoinWaitlistButton
  type="button"
  buttonBackgroundColor="var(--brand-accent)"
  buttonTextColor="white"
  onClick={openWaitlistDialog}
>
  Join the OpenFrame Waitlist
</JoinWaitlistButton>
```

For a form submission, set the native button type explicitly and attach the form behavior at the consuming boundary:

```tsx
<JoinWaitlistButton type="submit" disabled={isSubmitting}>
  {isSubmitting ? 'Submitting' : 'Join Waitlist'}
</JoinWaitlistButton>
```

These examples show caller-owned behavior. The component itself does not define `openWaitlistDialog`, `isSubmitting`, a request endpoint, or a waitlist persistence mechanism.

## Dependency Relationships

The module has a deliberately small dependency surface:

| Dependency | Role |
| --- | --- |
| React | Provides `forwardRef`, button attribute typing, and component rendering. |
| `./ui/button` from `@flamingo-stack/openframe-frontend-core` | Supplies the shared button primitive that receives the ref, class name, styles, native props, and children. |
| Consuming application | Supplies content, event handling, form behavior, styling values, and asynchronous state. |

At the repository level, OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded by the repository ecosystem metadata. The Join Waitlist Button Stub is therefore runtime library code assembled into the frontend application rather than a component implemented locally in this repository.

## Process Invariants

The following invariants describe the supplied implementation:

1. The rendered element is always the shared `Button` component.
2. A caller-provided ref is forwarded without transformation.
3. `children` takes precedence over the fallback only when it is truthy; otherwise the visible label is `Join Waitlist`.
4. Native button props are forwarded through the rest object.
5. The two path color props do not participate in rendering.
6. The `loading` prop is not interpreted by this wrapper.
7. No data fetch or mutation is initiated by rendering or activation inside this module.

## Testing Considerations

Tests for consumers of the Join Waitlist Button Stub should verify the contract at the integration boundary rather than assume behavior that the stub does not implement:

- The default label appears when no children are supplied.
- Custom children replace the default label.
- `onClick`, `type`, `disabled`, and accessibility attributes reach the rendered control.
- The forwarded ref resolves to the underlying button when supported by the shared primitive.
- `buttonBackgroundColor` and `buttonTextColor` produce the expected inline styles.
- `lowerPathColor` and `upperPathColor` do not unexpectedly alter output.
- Loading behavior is controlled by the consuming feature, such as an explicit `disabled` value or custom label.

## Maintenance Notes

The component is a compatibility-oriented stub. If it evolves into a stateful waitlist action, document and test the new responsibilities explicitly: request initiation, validation, pending state, retry behavior, error presentation, success confirmation, and analytics. Until then, keep those concerns in the consuming feature so this shared component remains a predictable button wrapper.
