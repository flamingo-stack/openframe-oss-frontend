# Features Warning Block

The Features Warning Block module provides a reusable React warning card for presenting attention-required information in OpenFrame interfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's `apps/web` application.

The module combines a highlighted warning header with an optional, fully composable body. Callers can provide plain text, descriptive content, path lists, command rows, or other React content without the component needing to understand the body's structure.

## Module Role

Features Warning Block is a presentation component rather than a data-fetching or state-management module. It does not call an API, read application state, persist data, or perform navigation. Its responsibilities are limited to:

- Rendering a consistent warning-card shell.
- Displaying a required title in the warning banner.
- Providing a default alert icon while allowing the icon to be replaced or removed.
- Rendering arbitrary child content below the banner.
- Merging caller-provided outer-container classes with the component's base classes.

The implementation is defined in the OpenFrame OSS Library rather than in this repository. The source file is [warning-block.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/warning-block.tsx).

## Architecture Overview

The frontend application imports the component from the shared OpenFrame frontend-core library. The library owns the component contract and visual implementation; the application owns the content and placement supplied through props.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] -->|"imports"| Package["@flamingo-stack/openframe-frontend-core"]
    Package -->|"exports"| Warning["WarningBlock"]
    Warning -->|"renders"| Header["Warning Header"]
    Warning -->|"renders"| Body["Composable Body"]
    Warning -->|"uses"| ClassMerge["cn Class Merger"]
    Header -->|"uses by default"| Icon["AlertTriangle Icon"]
```

The application consumes the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`. The component therefore follows the shared library's release and compatibility boundary rather than defining a separate local package API.

## Public Component Contract

The module exposes one documented public type: `WarningBlockProps`. The `WarningBlock` component consumes this type and returns a warning card.

| Prop | Type | Required | Default | Purpose |
|---|---|---:|---|---|
| `title` | `React.ReactNode` | Yes | None | Content rendered in the highlighted warning header. |
| `icon` | `React.ReactNode` | No | `AlertTriangle` with `h-6 w-6` classes | Content shown before the title. Pass `null` to hide the icon. |
| `children` | `React.ReactNode` | No | None | Arbitrary content rendered below the header. |
| `className` | `string` | No | None | Additional classes merged onto the outer card. |

Because `title` and `children` use `React.ReactNode`, callers can supply text, inline elements, fragments, or composed React components. The component does not impose a domain-specific warning model or require a fixed body schema.

### WarningBlockProps

`WarningBlockProps` is the public component contract identified in the module tree as:

`openframe-oss-lib.openframe-frontend-core.src.components.features.warning-block::WarningBlockProps`

The type expresses four concerns:

1. **Header content** through `title`.
2. **Header affordance** through the optional `icon`.
3. **Body composition** through optional `children`.
4. **Outer layout customization** through optional `className`.

## Rendered Structure

The component renders a two-level layout:

1. An outer card container with border, card background, rounded corners, padding, and a vertical gap.
2. A warning banner containing the optional icon and title, followed by the caller-provided body content.

```mermaid
flowchart TD
    Start["WarningBlock Props"] --> Card["Outer Card Container"]
    Card --> Banner["Warning Banner Header"]
    Banner --> IconCheck{{"Icon Provided?"}}
    IconCheck -->|"yes"| CustomIcon["Provided Icon"]
    IconCheck -->|"no, omitted"| DefaultIcon["Default AlertTriangle"]
    IconCheck -->|"null"| NoIcon["No Icon"]
    CustomIcon --> Title["Title"]
    DefaultIcon --> Title
    NoIcon --> Title
    Title --> Body["Optional Children"]
```

The header uses a flex row with a non-shrinking icon slot and a flexible title slot. The title is placed in a paragraph element with `min-w-0` and `flex-1`, allowing the text area to consume the remaining width while preserving the icon's size.

## Layout And Styling

The component applies the following design-token-oriented utility classes:

- **Outer container:** `flex flex-col gap-3 rounded-[6px] border border-ods-border bg-ods-card p-4`.
- **Warning header:** `flex items-start gap-4 overflow-hidden rounded-[6px] bg-ods-warning-secondary p-3 text-ods-warning`.
- **Icon slot:** `shrink-0`, so the icon does not collapse when the title is long.
- **Title:** `min-w-0 flex-1 text-h3`, using the shared responsive heading style.

The source documentation describes the spacing as follows:

- Card padding: 16 pixels.
- Card-to-content gap: 12 pixels.
- Banner padding: 12 pixels.
- Banner icon-to-title gap: 16 pixels.

The `text-h3` style is responsive according to the shared design system, with 14-pixel typography on mobile and 18-pixel typography from the medium breakpoint upward. The component itself does not define those typography tokens.

## Data Flow

Features Warning Block has a one-way, prop-driven data flow. There is no internal state or asynchronous operation.

```mermaid
sequenceDiagram
    participant Caller as "Calling Component"
    participant Block as "WarningBlock"
    participant Merge as "cn Class Merger"
    participant UI as "Rendered Warning Card"
    Caller->>Block: "Pass title, icon, children, className"
    Block->>Merge: "Merge base card classes and className"
    Merge-->>Block: "Resolved outer class list"
    Block->>Block: "Resolve omitted icon to AlertTriangle"
    Block->>UI: "Render card, banner, title, and children"
    UI-->>Caller: "Display warning block"
```

The `icon` resolution has three distinct outcomes:

- When omitted, parameter destructuring supplies the module's `DEFAULT_ICON`.
- When a React node is supplied, that node is rendered.
- When `null` is supplied, the icon wrapper is not rendered.

## Component Interaction

The component's interaction surface is intentionally small. It composes with its caller and with shared presentation primitives, but it does not require a provider or context.

```mermaid
flowchart TD
    Caller["Feature Or Page"] -->|"title"| WarningBlock["WarningBlock"]
    Caller -->|"children"| WarningBlock
    Caller -->|"icon or null"| WarningBlock
    Caller -->|"className"| WarningBlock
    WarningBlock -->|"uses"| ReactNode["React Node Rendering"]
    WarningBlock -->|"uses"| OdsTokens["ODS Color And Typography Tokens"]
    WarningBlock -->|"uses"| AlertIcon["lucide-react AlertTriangle"]
```

Typical body content may include one or more path groups, command rows, or explanatory paragraphs. Those body components remain owned by their respective callers; Features Warning Block only provides the containing layout.

## Process Flow

The render process is deterministic and synchronous:

```mermaid
flowchart TD
    Receive["Receive Props"] --> Resolve["Resolve Default Values"]
    Resolve --> MergeClasses["Merge Outer Classes"]
    MergeClasses --> RenderCard["Render Card Container"]
    RenderCard --> RenderBanner["Render Warning Banner"]
    RenderBanner --> RenderIcon["Render Icon When Not Null"]
    RenderBanner --> RenderTitle["Render Title"]
    RenderTitle --> RenderChildren["Render Children When Present"]
    RenderChildren --> Complete["Complete Render"]
```

There are no loading, error, retry, or empty states inside this module. If the body content depends on asynchronous data, the parent component must decide what to pass while that data is loading or unavailable.

## Usage Pattern

A caller can provide a simple textual warning body:

```tsx
<WarningBlock title="Device setup requires attention">
  <p>Verify the required configuration before continuing.</p>
</WarningBlock>
```

A caller can replace the default icon with another node:

```tsx
<WarningBlock title="Custom warning" icon={<span aria-hidden="true">!</span>}>
  <p>Additional context appears below the highlighted header.</p>
</WarningBlock>
```

To intentionally omit the icon, pass `null` rather than leaving the prop undefined:

```tsx
<WarningBlock title="Warning without an icon" icon={null}>
  <p>The banner title remains visible without an icon slot.</p>
</WarningBlock>
```

The examples show the component's composition model only. The module does not prescribe the wording, accessibility labeling strategy for custom icons, or the structure of body content.

## Accessibility And Responsive Behavior

The implementation supports several accessibility and layout behaviors through its markup and classes:

- The title is rendered as text inside a paragraph, keeping the header content in the document flow.
- The icon is decorative by default because the built-in icon is rendered without a separate accessible label. Callers supplying meaningful custom icons should provide the appropriate accessibility treatment.
- `shrink-0` preserves the icon's visual affordance at narrow widths.
- `min-w-0 flex-1` allows long titles to fit within the available row width rather than forcing the icon or container to expand.
- `overflow-hidden` keeps banner content within the rounded warning surface.
- The shared `text-h3` token provides responsive typography across viewport sizes.

The component does not add a semantic alert role, live-region behavior, focus management, or dismissal control. If a consuming flow needs those behaviors, they must be supplied by the surrounding feature or by a higher-level component.

## Extension And Maintenance Guidance

When changing this module, preserve the separation between presentation and content:

- Add new body behavior to the caller or to a dedicated body component instead of adding domain-specific branches to `WarningBlock`.
- Keep `title` and `children` composable so existing callers can continue to provide arbitrary React nodes.
- Preserve the `null` icon behavior; it is the explicit opt-out from the default icon.
- Use the shared ODS tokens and utility conventions rather than introducing feature-local warning colors or typography.
- Treat `className` as an extension point for the outer card only. Do not rely on it to target internal banner elements.
- If a custom icon conveys meaning beyond decoration, document and implement its accessible name at the call site.

## Dependency Boundary

The module is assembled from the following direct implementation dependencies visible in the source file:

| Dependency | Role |
|---|---|
| `lucide-react` `AlertTriangle` | Default warning icon. |
| `react` type namespace | Defines the `React.ReactNode` prop types. |
| Shared `cn` utility from the frontend-core library | Merges the base outer-container classes with `className`. |
| ODS utility classes | Provide card, border, warning, spacing, and typography styling. |

The shared library is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The application does not need to duplicate the component or its styling contract locally.

## Testing Considerations

The component has no dedicated state machine or side effects, so tests should focus on observable rendering behavior:

- The required title is rendered.
- The default alert icon appears when `icon` is omitted.
- A supplied custom icon replaces the default icon.
- Passing `icon={null}` removes the icon slot.
- Children render below the banner and can contain multiple composable elements.
- `className` is present on the outer card without replacing the base classes.
- Long titles remain constrained by the title layout classes.

Because the source component is supplied by the shared library, changes to its public contract should be validated both in the library and in representative consuming surfaces in `apps/web`.
