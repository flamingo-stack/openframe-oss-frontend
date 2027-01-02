# Slack Channel Chip Ui

The Slack Channel Chip Ui module provides a compact, inline reference to a Slack channel. It combines the Slack brand mark with a channel name, optionally turns the reference into a secure external link, and presents a loading-state skeleton while the surrounding page is reading channel data.

The implementation is supplied by the OpenFrame frontend core library and is consumed by applications in this repository through that library. The component is defined in [`slack-channel-chip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/slack-channel-chip.tsx).

## Module Placement

Slack Channel Chip Ui is a child module of the frontend core components collection. It is a focused presentation component rather than a data-fetching or Slack-integration module.

```mermaid
flowchart TD
    FrontendCore["OpenFrame Frontend Core Components"] --> SlackChip["Slack Channel Chip Ui"]
    SlackChip --> SlackChipComponent["SlackChannelChip"]
    SlackChip --> SlackChipProps["SlackChannelChipProps"]
    SlackChip --> LoadingScope["Loading Scope"]
    SlackChip --> LinkAdapter["Next Link Adapter"]
    SlackChip --> BrandIcon["Slack Brand Icon"]
    SlackChip --> Skeleton["Text Line Skeleton"]
```

## Purpose and Responsibilities

The module has four responsibilities:

- Render a consistent inline Slack visual treatment: the Slack icon followed by either `#channel-name` or the fallback text `Slack`.
- Preserve the caller's channel destination when an `href` is provided.
- Open channel links in a new browser tab with `noopener noreferrer` protection.
- Replace the channel text with a line skeleton while the current loading scope is active.

The component deliberately does not fetch channel metadata, validate Slack URLs, manage Slack authentication, or infer a channel name. Callers provide the display name and optional destination.

## Architecture Overview

`SlackChannelChip` is a small, stateless rendering boundary around three presentation decisions: loading versus ready state, linked versus unlinked output, and named versus unnamed channel output.

```mermaid
flowchart LR
    Caller["Parent Component"] --> Props["SlackChannelChipProps"]
    Props --> LoadingDecision{{"Loading Scope Active?"}}
    LoadingDecision -->|"Yes"| LoadingChip["SlackChannelChipSkeleton"]
    LoadingDecision -->|"No"| NameDecision{{"Name Provided?"}}
    NameDecision -->|"Yes"| NamedText["Slack Icon + #name"]
    NameDecision -->|"No"| FallbackText["Slack Icon + Slack"]
    NamedText --> LinkDecision{{"href Provided?"}}
    FallbackText --> LinkDecision
    LinkDecision -->|"Yes"| LinkedChip["External Channel Link"]
    LinkDecision -->|"No"| PlainChip["Unlinked Chip"]
    LoadingChip --> StaticMark["Static Slack Icon + Skeleton Bar"]
```

## Public API

### SlackChannelChipProps

`SlackChannelChipProps` defines the complete input surface for the component.

| Property | Type | Default behavior | Description |
| --- | --- | --- | --- |
| `name` | `string \| null` | Renders `Slack` | Channel display name without a leading `#`. |
| `href` | `string \| null` | Renders without a link | Web deep link for the Slack channel. |
| `className` | `string` | No additional classes | Classes merged onto the chip's inner span. |

All properties are optional. The optional and nullable design allows the component to render useful output while channel metadata is incomplete.

## Rendering Behavior

### Ready State

When the loading scope is inactive, the component creates an inline-flex span containing:

1. The generated Slack brand icon.
2. The channel label, formatted as `#` followed by `name` when `name` is truthy.
3. The plain fallback `Slack` when `name` is absent or empty.

The shared chip classes establish inline alignment, a small gap between the icon and text, and the primary OpenFrame text color. The icon uses the small icon size and does not shrink when the label is constrained.

### Linked State

When `href` is truthy, the chip span is wrapped in the repository's link adapter with these attributes:

- `target="_blank"`, so the Slack channel opens in a separate tab.
- `rel="noopener noreferrer"`, which prevents the new page from retaining an opener reference and limits referrer information.
- `hover:underline`, which gives users a visual indication that the chip is interactive.

The `className` value remains on the chip span, not on the outer link element. This keeps styling responsibility for the chip surface separate from link behavior.

### Unlinked State

When `href` is absent or null, the component returns the chip span directly. This supports references where a channel name is known but no navigable Slack destination is available.

### Loading State

The component calls `useLoadingScope()` before constructing ready-state content. When that hook reports loading, the component returns `SlackChannelChipSkeleton` immediately.

The skeleton preserves the Slack icon and overall chip layout while replacing the channel text with an inherited-size text-line skeleton. It uses a fixed width of `w-24` and is marked `aria-hidden`, so the placeholder is not announced as meaningful content to assistive technology.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Chip as SlackChannelChip
    participant Scope as Loading Scope
    participant Adapter as Link Adapter
    participant View as Browser View
    Parent->>Chip: Provide name, href, and className
    Chip->>Scope: Read loading state
    alt Loading is active
        Scope-->>Chip: true
        Chip->>View: Render Slack icon and skeleton bar
    else Loading is inactive
        Scope-->>Chip: false
        Chip->>Chip: Format channel label or fallback
        alt href is provided
            Chip->>Adapter: Wrap chip with target and rel attributes
            Adapter->>View: Render linked chip
        else href is absent
            Chip->>View: Render unlinked chip
        end
    end
```

## Data and Control Flow

The component receives only presentation inputs. No state is created and no side effect is performed by `SlackChannelChip` itself. Loading state comes from the shared loading-scope hook, while the link destination and label come from the caller.

```mermaid
flowchart TD
    Input["Caller Inputs"] --> NameInput["name"]
    Input --> HrefInput["href"]
    Input --> ClassInput["className"]
    LoadingScopeState["useLoadingScope()"] --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| SkeletonOutput["Skeleton Output"]
    LoadingCheck -->|"No"| LabelCheck{{"name is truthy?"}}
    LabelCheck -->|"Yes"| ChannelLabel["#name"]
    LabelCheck -->|"No"| SlackLabel["Slack"]
    ChannelLabel --> HrefCheck{{"href is truthy?"}}
    SlackLabel --> HrefCheck
    HrefCheck -->|"Yes"| LinkOutput["Link-wrapped Chip"]
    HrefCheck -->|"No"| PlainOutput["Plain Chip"]
    ClassInput --> SkeletonOutput
    ClassInput --> LinkOutput
    ClassInput --> PlainOutput
```

## Styling and Layout

The implementation centralizes the base layout in two constants:

- `CHIP_CLASS` sets `inline-flex`, vertical alignment, the icon-to-label gap, baseline alignment, and the primary text color.
- `MARK_CLASS` applies the small icon size and `flex-shrink-0` behavior to the Slack mark.

The same base chip classes are used by both ready and loading output. This prevents layout shifts in the surrounding content when the channel transitions from a skeleton to its final label.

The component accepts `className` and merges it with the base classes through the shared `cn` utility. Consumers can therefore add contextual styling without replacing the component's required layout classes.

## Accessibility and Interaction

The component's accessibility behavior follows the rendered state:

- A linked chip uses a real link through the link adapter, allowing normal browser navigation and keyboard interaction.
- An unlinked chip remains non-interactive rather than presenting a misleading empty destination.
- The loading skeleton is `aria-hidden`, keeping decorative placeholder content out of the accessibility tree.
- The Slack icon is rendered as part of the visual chip. The component does not add a separate accessible name or channel-specific ARIA label, so any more descriptive announcement must be supplied by the surrounding context if required.

## Usage Patterns

### Named Channel With a Destination

Use this form when both channel metadata and a Slack web deep link are available.

```tsx
<SlackChannelChip
  name="support"
  href="https://app.slack.com/client/T00000000/C00000000"
/>
```

The visible result is a Slack mark followed by `#support`, and activation opens the destination in a new tab.

### Named Channel Without a Destination

Use this form when the channel can be identified but cannot be navigated to directly.

```tsx
<SlackChannelChip name="support" />
```

The result is an unlinked inline reference.

### Incomplete Channel Metadata

The component remains renderable when the name is not available.

```tsx
<SlackChannelChip name={null} href={null} />
```

The result is the Slack mark followed by the fallback text `Slack`.

### Contextual Styling

Additional classes apply to the chip span.

```tsx
<SlackChannelChip name="alerts" className="text-sm" />
```

## State Matrix

| Loading scope | `name` | `href` | Result |
| --- | --- | --- | --- |
| Active | Any value | Any value | Slack icon plus a hidden loading skeleton, without a channel link. |
| Inactive | Non-empty string | Non-empty string | Linked Slack icon plus `#name`. |
| Inactive | Non-empty string | Null or absent | Unlinked Slack icon plus `#name`. |
| Inactive | Null, absent, or empty | Non-empty string | Linked Slack icon plus `Slack`. |
| Inactive | Null, absent, or empty | Null or absent | Unlinked Slack icon plus `Slack`. |

## Integration Boundaries

Slack Channel Chip Ui sits at the presentation edge of the frontend component library:

- **Callers** own channel discovery, permissions, URL construction, and data freshness.
- **Loading Scope** supplies the page-level reading state that determines whether the chip is skeletonized.
- **Next Link Adapter** supplies link rendering compatible with the host application.
- **Slack Brand Icon** supplies the visual Slack mark.
- **Text Line Skeleton** supplies the loading placeholder.
- **Shared styling utilities** provide icon sizing, class merging, and design-system text classes.

Because the component has no data access or mutation path, changing Slack API behavior does not require changes here unless the caller's input contract changes.

## Failure and Degradation Behavior

The component degrades intentionally instead of throwing for incomplete optional input:

- Missing `name` produces the generic `Slack` label.
- Missing `href` produces a useful non-clickable reference.
- Active loading scope produces a stable skeleton layout regardless of whether the caller has supplied partial metadata.
- The component does not attempt to repair, normalize, or reject an invalid URL. URL validation and policy remain caller responsibilities.

## Maintenance Guidance

When modifying this module, preserve the following invariants:

1. Keep the loading branch before ready-state rendering so loading pages do not expose stale or partial channel labels.
2. Keep the Slack icon in both ready and skeleton output to avoid visual layout changes.
3. Keep the `#` prefix in the component rather than requiring callers to format it, preventing duplicate prefixes.
4. Preserve `noopener noreferrer` when changing link behavior for external destinations.
5. Keep `className` merged with the base layout classes so consumers cannot accidentally remove required alignment.
6. Treat `href` as optional and continue to support an unlinked rendering path.

## Summary

Slack Channel Chip Ui is a deliberately small, reusable visual primitive. `SlackChannelChip` accepts a channel name, an optional Slack web destination, and optional styling, then renders a consistent Slack reference with graceful fallback and loading behavior. It delegates data ownership and URL policy to callers while centralizing visual structure, external-link safety, and skeleton continuity in one component.
