# Features Start With Openframe Button

The Features Start With Openframe Button module provides the reusable “Start with OpenFrame” call-to-action used in Flamingo experiences. It is implemented by the `StartWithOpenFrameButton` React component in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications such as `apps/web`.

The component combines the shared Button primitive, the OpenFrame logo, and a Beta status badge. It standardizes the button’s visual modes, loading behavior, sizing, icon contrast, and optional color overrides while preserving the underlying button’s normal interaction props.

Implementation source: [start-with-openframe-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/start-with-openframe-button.tsx).

## Module Scope

The module contains two public TypeScript identities:

| Identity | Role |
| --- | --- |
| `StartWithOpenFrameButton` | Forward-ref React button component that renders the OpenFrame call-to-action. |
| `StartWithOpenFrameButtonProps` | Props contract extending shared Button props while replacing the shared variant, size, and left-icon controls with module-specific options. |

The module does not own navigation, trial creation, analytics, or network requests. It renders a button and delegates click handling and other interaction behavior to the props inherited from the shared Button component.

## Architecture Overview

The component is a thin presentation layer. Its caller supplies ordinary button behavior and optional appearance settings. The module translates those settings into the shared Button API and composes the logo and Beta badge around the button content.

```mermaid
flowchart LR
    Caller["Feature or Header Caller"] --> Props["StartWithOpenFrameButtonProps"]
    Props --> Component["StartWithOpenFrameButton"]
    Component --> Mode["Mode and Size Mapping"]
    Component --> Logo["OpenframeLogoIcon"]
    Component --> Button["Shared Button"]
    Component --> Badge["StatusBadge: Beta"]
    Mode --> Button
    Logo --> Button
    Badge --> Button
    Button --> User["Rendered Call To Action"]
```

### Runtime Dependency Boundary

The component is supplied by the shared OpenFrame frontend library rather than being implemented locally in this repository. The repository consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview version recorded in the ecosystem metadata.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Library["OpenFrame Frontend Core"]
    Library --> Feature["Features Start With Openframe Button"]
    Feature --> Primitive["Shared Button Primitive"]
    Feature --> Brand["OpenFrame Logo Icon"]
    Feature --> Status["Status Badge"]
```

## Component Contract

### Start With Openframe Button

`StartWithOpenFrameButton` is a client-side React component created with `forwardRef`. The forwarded ref targets the underlying HTML button element. It accepts all shared Button props except the props that this feature controls directly: `variant`, `size`, and `leftIcon`.

The component always supplies the following presentation elements:

- An OpenFrame logo in the left icon slot when it is not loading.
- A `Beta` status badge in the right icon slot.
- A mode-derived button variant and class list.
- A size derived from `buttonSize`, when a size was provided.

Because the caller’s remaining props are spread onto the shared Button, event handlers, accessibility attributes, disabled state, and other supported button behavior remain controlled by the caller.

### Start With Openframe Button Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `children` | `ReactNode` | `Start Free Trial` | Button label or custom content. |
| `mode` | `outline \| yellow \| pink \| purple \| cyan` | `outline` | Selects the color treatment, icon colors, and shared Button variant. |
| `buttonSize` | `sm \| md \| lg` | Not set | Maps the feature-specific size names to shared Button size values. |
| `loading` | `boolean` | `false` | Passes loading state to the shared Button and hides the left logo while loading. |
| `buttonBackgroundColor` | `string` | Not set | Optional inline background color override, applied in cyan mode when either custom color prop is supplied. |
| `buttonTextColor` | `string` | Not set | Optional inline text color override, applied in cyan mode when either custom color prop is supplied. |
| Inherited Button props | Shared Button prop set | Varies | Supplies interaction, accessibility, and other button behavior. `variant`, `size`, and `leftIcon` are intentionally omitted from the public contract. |

## Mode Resolution

The implementation first derives three internal flags:

- `yellow` is true only for `mode="yellow"`.
- `pink` is true for both `mode="pink"` and `mode="purple"`.
- `cyan` is true only for `mode="cyan"`.

This means `pink` and `purple` currently render the same visual treatment. The distinction is preserved in the public mode type, so a future implementation can give purple its own styling without changing callers.

| Mode | Shared variant | Visual treatment | Logo lower path | Logo upper path |
| --- | --- | --- | --- | --- |
| `outline` | `outline` | No additional mode class | `var(--ods-open-yellow-base)` | `var(--ods-system-greys-white)` |
| `yellow` | `accent` | ODS accent background, hover, text, and border classes | `var(--ods-system-greys-white)` | `var(--ods-system-greys-black)` |
| `pink` | `accent` | Flamingo pink background, hover, text, and border classes | `var(--ods-system-greys-white)` | `var(--ods-system-greys-black)` |
| `purple` | `accent` | Same class treatment as `pink` | `var(--ods-system-greys-white)` | `var(--ods-system-greys-black)` |
| `cyan` | `accent` | Flamingo cyan background, hover, text, and border classes | `#ffffff` | `#1A1A1A` |

The mode classes are combined with the caller’s `className` using the shared `cn` utility. Therefore, caller-provided classes are appended through the component’s normal class composition path.

## Size Mapping

`buttonSize` is deliberately distinct from the shared Button `size` prop:

| Feature size | Shared Button size |
| --- | --- |
| `sm` | `small-legacy` |
| `md` | `default` |
| `lg` | `default` |
| Unset | `undefined` |

The current implementation maps both `md` and `lg` to `default`. The feature-specific names remain useful at the call site, but they do not currently produce different shared Button sizes.

## Rendering And Interaction Flow

The component performs no asynchronous work itself. Loading is a rendering concern passed through to the shared Button. User actions are handled by the inherited Button props supplied by the caller.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Feature as "StartWithOpenFrameButton"
    participant Button as "Shared Button"
    participant User as "User"
    Caller->>Feature: Render with props
    Feature->>Feature: Resolve mode, size, colors, and loading state
    Feature->>Button: Pass variant, size, className, style, icons, and children
    Button-->>User: Render CTA with OpenFrame branding and Beta badge
    User->>Button: Activate button
    Button-->>Caller: Invoke inherited event handler
```

### Loading Behavior

When `loading` is false, the left icon is an `OpenframeLogoIcon`. When `loading` is true, the component passes no left icon and passes `loading={true}` to the shared Button. The shared Button therefore owns the loading indicator and any interaction changes associated with loading.

The right icon remains a `StatusBadge` with:

- Text: `Beta`
- Variant: `button`
- Color scheme: `yellow`

## Custom Cyan Colors

Cyan mode has an additional customization path. If either `buttonBackgroundColor` or `buttonTextColor` is truthy, the component creates an inline style object containing both values and passes it to the shared Button.

This has two important consequences:

1. Supplying only one custom color still creates a style object containing the other property as `undefined`.
2. The custom-color behavior is implemented only for cyan mode. The yellow, pink, purple, and outline modes retain their predefined class-based colors.

The cyan logo uses fixed white and dark-gray path colors rather than the ODS CSS variables used by the other modes. This keeps the logo legible against cyan mode’s default and custom backgrounds.

## Composition Details

### OpenFrame Logo

The logo is rendered through `OpenframeLogoIcon` and placed in the shared Button’s left icon slot. The component passes separate colors for the logo’s lower and upper paths, allowing the mark to contrast with each mode’s surface.

The logo is intentionally omitted while loading. This prevents the normal branded icon from competing with the shared Button’s loading presentation.

### Beta Badge

Every render supplies `StatusBadge` as the shared Button’s right icon. The badge is not conditional on mode, loading state, or custom colors. As a result, the Beta marker is part of the module’s stable visual contract.

### Ref Forwarding

The `forwardRef<HTMLButtonElement, StartWithOpenFrameButtonProps>` declaration exposes a button-element ref to callers. This supports integrations that need to focus, measure, or otherwise address the rendered button without requiring the caller to reach through the component tree.

## Data And State Flow

There is no module-owned persistent state, server state, or context. All rendering inputs come from props, and all interaction state that matters to the button is delegated to the shared Button.

```mermaid
flowchart TD
    Input["Caller Props"] --> Defaults["Apply Defaults"]
    Defaults --> ModeState["Resolve Mode Flags"]
    Defaults --> SizeState["Map Button Size"]
    Defaults --> LoadingState["Resolve Loading Presentation"]
    ModeState --> Classes["Variant and Mode Classes"]
    ModeState --> IconColors["Logo Path Colors"]
    Defaults --> CustomColors["Optional Cyan Inline Style"]
    SizeState --> Render["Compose Shared Button"]
    LoadingState --> Render
    Classes --> Render
    IconColors --> Render
    CustomColors --> Render
    Render --> Output["Button with Logo, Label, and Beta Badge"]
```

## Integration Guidance

Use this module when a product surface needs the established OpenFrame trial or entry-point call to action. Callers should:

1. Provide an `onClick` or another inherited interaction handler when the button must perform an action.
2. Use `children` when the default `Start Free Trial` label is not appropriate.
3. Select `mode` based on the surrounding design surface.
4. Use `buttonSize` rather than attempting to override the omitted shared `size` prop.
5. Set `loading` while the caller’s action is in progress, and decide whether the caller should also disable the button through inherited Button props.
6. Use the cyan color overrides only when a surface requires custom branding colors.

Example usage:

```tsx
<StartWithOpenFrameButton
  mode="cyan"
  buttonSize="md"
  loading={isStartingTrial}
  onClick={startTrial}
>
  Start Free Trial
</StartWithOpenFrameButton>
```

The example illustrates the component contract; the implementation does not define `isStartingTrial` or `startTrial`. Those values belong to the consuming feature.

## Accessibility And Styling Considerations

The module relies on the shared Button for the underlying interactive element and inherited accessibility attributes. Callers should provide an accessible label through visible `children` or the inherited button labeling props when custom content does not communicate the action.

Mode styling is primarily class-based and uses ODS design tokens for the standard outline, yellow, and pink-family treatments. Cyan customizations use inline CSS values supplied by the caller, so callers should verify sufficient foreground/background contrast for any custom pair.

The logo’s contrast is selected by the component for each built-in mode. Custom cyan colors can change the surface contrast, but the cyan logo colors remain fixed; custom themes should therefore be checked visually and against the product’s contrast requirements.

## Maintenance Notes

- Preserve the omission of `variant`, `size`, and `leftIcon` from `StartWithOpenFrameButtonProps` unless the component’s responsibility is intentionally changed. These omissions prevent callers from bypassing the feature’s branding rules.
- Treat the `pink` and `purple` equivalence as current behavior, not as evidence that the public `purple` option is unused.
- Keep the Beta badge and OpenFrame logo composition synchronized with any changes to the shared Button icon slots.
- If `lg` should become visually distinct, update the size mapping and document the resulting shared Button size explicitly.
- If custom color overrides are expanded to other modes, define their precedence against mode classes and document whether inline styles or utility classes win.

## Related Artifact

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact published by the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). This repository consumes that library at the pinned package-preview version recorded in the repository ecosystem metadata.
