# Platform Tool Badge

The Platform Tool Badge module provides a reusable React component for displaying the source or type of an integrated tool. It supports registry-backed tools, custom connector or package-manager labels, loading placeholders, two visual variants, and optional navigation to a tool directory.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this application through the shared frontend-core package.

## Purpose

`ToolBadge` gives tables, cards, and other surfaces a consistent way to identify tools such as Fleet MDM or MeshCentral. It combines a mark and a human-readable label while preserving the host application's navigation conventions and loading behavior.

The module is intentionally presentation-focused. It does not fetch tool data, perform validation, or manage tool state. Callers provide either a built-in `toolType` or the `label` and optional `icon` for a tool that is not part of the built-in registry.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Application Surface"] --> Badge["ToolBadge"]
    Badge --> Loading["Loading Scope"]
    Badge --> Registry["Tool Label Registry"]
    Badge --> Icon["ToolIcon"]
    Badge --> Navigation["Navigation Wrapper"]
    Loading --> Skeleton["ToolBadgeSkeleton"]
    Navigation --> External["External Link"]
    Navigation --> Runtime["Runtime Platform Navigation"]
```

The component sits at the intersection of four shared services:

- **Tool metadata:** `getToolLabel` supplies the registry label when the caller provides `toolType` without an overriding `label`.
- **Tool marking:** `ToolIcon` supplies the default mark for a built-in tool when the caller does not provide `icon`.
- **Loading presentation:** `useLoadingScope`, `UnifiedSkeleton`, and `TextLineSkeleton` provide a size-matched placeholder.
- **Navigation:** the component chooses either the shared runtime navigation wrapper or an external link based on `href` and `targetPlatform`.

## Core API

### `ToolBadgeProps`

`ToolBadgeProps` is the module's only exported type. Its fields are summarized below.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `toolType` | `ToolType` | — | Identifies a built-in tool whose label and mark can be resolved from the shared registry. |
| `label` | `string` | — | Display text. It is required when no `toolType` is supplied and overrides the registry label when both are supplied. |
| `icon` | `React.ReactNode` | — | Custom mark. It is required for an unregistered tool and overrides the default `ToolIcon` for a registered tool. |
| `variant` | `'inline' \| 'chip'` | `'inline'` | Selects the surrounding-text layout or the compact card chip layout. |
| `href` | `string \| null` | — | Makes the badge interactive when non-empty and provides the destination. |
| `targetPlatform` | `string \| null` | — | Selects shared runtime navigation when used together with `href`. |
| `className` | `string` | — | Adds classes to the rendered badge surface. |
| `iconClassName` | `string` | — | Adds classes to the default `ToolIcon`. |

### Input Combinations

The component supports these intended input patterns:

1. **Built-in tool:** provide `toolType`. The component derives both text and mark.
2. **Built-in tool with presentation overrides:** provide `toolType`, and optionally provide `label` or `icon` to replace the registry value.
3. **Unregistered tool:** provide `label` and `icon`. This is suitable for a connector or package manager that is content rather than a built-in tool.
4. **Text-only custom badge:** provide `label` without an icon when a mark is not available. The loading skeleton also omits its mark in this case.

When neither `label` nor `toolType` is supplied, the component renders an empty text span or chip content. Callers should avoid that combination unless an intentionally empty visual placeholder is required.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive ToolBadgeProps"] --> Resolve["Resolve Text and Mark"]
    Resolve --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Skeleton["Render Variant Skeleton"]
    Scope -->|"No"| Variant{{"Chip Variant?"}}
    Variant -->|"Yes"| Chip["Render Fixed Height Chip"]
    Variant -->|"No"| Inline["Render Inline Row"]
    Chip --> Link{{"Href Provided?"}}
    Inline --> Link
    Link -->|"Href and Target Platform"| Runtime["Use Runtime Navigation"]
    Link -->|"Href Only"| NewTab["Use New Tab Link"]
    Link -->|"No Href"| Plain["Render Non-Interactive Badge"]
```

The render sequence is deterministic:

1. `useLoadingScope` determines whether the loading state is active.
2. The component resolves `text` from `label` first, then `getToolLabel(toolType)`.
3. It resolves `mark` from `icon` first, then a `ToolIcon` for `toolType`.
4. Loading returns a skeleton before any link or variant content is rendered.
5. The non-loading path selects the `chip` or `inline` layout.
6. A small internal `linked` function wraps either layout with the appropriate navigation element.

## Visual Variants

### Inline Variant

The default inline variant is intended for table cells and surrounding text. It uses a flex row with a small gap and secondary text treatment for the row. The label itself uses the primary text color and the `text-h4` typography token.

The linked inline variant adds an underline on hover and a visible focus ring. Without an `href`, it remains a non-interactive `div`-based row.

### Chip Variant

The chip variant is intended for a card's row of “built on” badges. It uses:

- A card-surface background and border.
- A rounded shape.
- A fixed height of `2rem`, exported as `TOOL_CHIP_HEIGHT`.
- A compact mark area governed by `TOOL_MARK_CLASS`.
- A non-wrapping label.

The same `2rem` height is applied to the loading skeleton so layout space remains stable while tool data is loading. Linked chips receive a hover border transition and a focus ring.

## Navigation Behavior

The badge is plain content unless `href` is provided. When a destination exists, the component applies one of two navigation strategies:

| Inputs | Wrapper | Behavior |
| --- | --- | --- |
| `href` and `targetPlatform` | `NavLinkAnchorViaRuntime` | Routes through the shared runtime navigation rule. The host must mount the chat runtime. |
| `href` without `targetPlatform` | Shared `Link` shim | Opens the destination in a new tab with `noopener noreferrer`. |
| No `href` | None | Renders the selected badge layout as non-interactive content. |

Both link forms receive the resolved text as their `title` when text is non-empty. This provides a useful hover label without requiring a separate tooltip.

```mermaid
sequenceDiagram
    participant Surface as Application Surface
    participant Badge as ToolBadge
    participant Runtime as Runtime Navigation
    participant Browser as Browser
    Surface->>Badge: Provide href and optional targetPlatform
    Badge->>Badge: Resolve label and mark
    alt targetPlatform is present
        Badge->>Runtime: Render runtime-aware navigation
        Runtime->>Browser: Navigate using shared platform rule
    else targetPlatform is absent
        Badge->>Browser: Open href in a new tab
    else href is absent
        Badge-->>Surface: Render plain badge
    end
```

## Loading And Layout Stability

`ToolBadge` uses `useLoadingScope` rather than an explicit loading prop. The surrounding loading provider controls whether the badge is replaced by `ToolBadgeSkeleton`.

The skeleton mirrors the selected visual variant:

- **Chip:** renders the chip frame, an optional mark skeleton, and an `h5` text skeleton sized to `11ch`.
- **Inline:** renders the inline row, an optional mark skeleton, and an `h4` text skeleton with a fixed width class.

The skeleton is marked `aria-hidden` because it is decorative while the real tool content is unavailable. The chip skeleton also receives the exported `TOOL_CHIP_HEIGHT` through the same inline style used by the loaded chip.

## Component Dependencies

The source implementation is part of the OpenFrame frontend core library. Its direct dependencies have these responsibilities:

| Dependency | Responsibility |
| --- | --- |
| `ToolType` | Type-level representation of supported built-in tool types. |
| `getToolLabel` | Converts a built-in tool type into its registry label. |
| `ToolIcon` | Renders the default mark for a built-in tool. |
| `NavLinkAnchorViaRuntime` | Applies the shared platform-aware navigation behavior. |
| `Link` shim | Provides the host-compatible link implementation for external navigation. |
| `useLoadingScope` | Exposes the active loading scope. |
| `UnifiedSkeleton` | Renders the mark placeholder. |
| `TextLineSkeleton` | Renders the label placeholder. |
| `TOOL_MARK_CLASS` | Provides the shared sizing contract for tool marks and skeleton marks. |
| `cn` | Combines conditional and caller-provided CSS classes. |

The component does not call an API, subscribe to events, access browser storage, or mutate application state.

## Accessibility And Interaction

The component provides several accessibility-oriented behaviors:

- Linked badges are keyboard-focusable through their anchor wrappers.
- Both linked variants expose a visible focus ring using the shared focus color token.
- The resolved label is passed as a `title` to links when available.
- Loading placeholders are hidden from assistive technology with `aria-hidden`.
- A custom icon can be any React node, allowing callers to supply an appropriately labeled or decorative mark according to the icon's own implementation.

The component does not add an explicit accessible name to a non-linked badge. Callers should provide visible text through `label` or `toolType`; if a custom icon conveys meaning independently, its accessibility should be handled by the icon implementation or surrounding context.

## Usage Patterns

### Registry-Backed Tool

```tsx
<ToolBadge toolType={toolType} />
```

Use this form when the tool is represented by the shared `ToolType` registry. The label and icon are resolved automatically.

### Custom Tool

```tsx
<ToolBadge label="Custom Connector" icon={<ConnectorMark />} variant="chip" />
```

Use this form for a tool that is not part of the built-in registry. The caller owns both the visible label and mark.

### Linked Tool Directory Entry

```tsx
<ToolBadge
  toolType={toolType}
  href={toolHref}
  targetPlatform={targetPlatform}
  variant="inline"
/>
```

Use `targetPlatform` when the destination belongs to one of the host's own platforms and the host has mounted the required chat runtime. Omit it for a regular external destination that should open in a new tab.

## Integration Guidance

When integrating the module:

1. Prefer `toolType` for tools already represented by the shared registry.
2. Use `label` to override wording only when the surrounding surface needs different copy.
3. Provide `icon` for unregistered tools rather than leaving the badge without a mark.
4. Choose `inline` for tables and text-adjacent metadata.
5. Choose `chip` for compact card metadata and “built on” rows.
6. Supply `targetPlatform` only for destinations that should use shared runtime navigation.
7. Keep tool labels short enough for the target surface, especially in chip rows.
8. Preserve the component's loading scope so the skeleton can maintain layout stability.

## Source And Ownership

The implementation is maintained in the OpenFrame frontend core library:

- [ToolBadge.tsx source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ToolBadge.tsx)

This application consumes the component from the pinned `@flamingo-stack/openframe-frontend-core` package rather than defining a local implementation.