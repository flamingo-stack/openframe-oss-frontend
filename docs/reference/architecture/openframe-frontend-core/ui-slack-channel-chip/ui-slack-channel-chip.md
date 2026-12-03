# Ui Slack Channel Chip

The Ui Slack Channel Chip module provides a small, reusable inline reference to a Slack channel. It combines the Slack brand mark with a channel name, optionally exposes the reference as an external link, and renders a lightweight skeleton while the surrounding page is in a loading scope.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by applications built on the OpenFrame frontend core library. Its implementation is intentionally presentation-focused: it does not fetch Slack data, validate channel URLs, or manage navigation state.

## Purpose And Responsibilities

The Ui Slack Channel Chip module is responsible for:

- Presenting a Slack icon and a channel label in one inline chip.
- Adding the `#` prefix when a channel name is available.
- Falling back to the plain label `Slack` when the channel name is missing or null.
- Rendering an optional external link to a Slack channel deep link.
- Preserving an unlinked presentation when no destination is available.
- Replacing the channel text with a skeleton during the active loading scope.
- Keeping the chip visually aligned with shared OpenFrame sizing and text styles.

It is not responsible for loading channel metadata, deciding whether a user may access Slack, or handling errors from Slack.

## Module Position In The Frontend

The frontend application consumes this module from the OpenFrame frontend core artifact. The chip itself is a leaf-level UI component: callers provide the already-resolved display name and destination, while shared library primitives provide linking, iconography, loading behavior, sizing, and class-name composition.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Chip["Ui Slack Channel Chip"]
    Chip --> Link["Link Shim"]
    Chip --> Icon["Slack Icon"]
    Chip --> Loading["Loading Scope"]
    Chip --> Skeleton["Text Line Skeleton"]
    Chip --> Sizes["Shared Icon Sizes"]
    Chip --> Classes["Class Name Utility"]
```

The artifact is pinned by this repository through the package snapshot recorded in the repository ecosystem metadata. The implementation source is maintained in the separate OpenFrame frontend library repository: [Slack channel chip source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/slack-channel-chip.tsx).

## Component API

### SlackChannelChipProps

`SlackChannelChipProps` defines the complete input contract for `SlackChannelChip`.

| Property | Type | Behavior |
| --- | --- | --- |
| `name` | `string \| null` | Channel display name without a `#` prefix. A falsy or null value produces `Slack`. |
| `href` | `string \| null` | Slack web deep link. When present, the chip is wrapped in an external link. When absent, the chip remains plain inline content. |
| `className` | `string` | Additional classes merged onto the chip's inner span. |

The component accepts an omitted property wherever the type is optional. Callers should pass a channel name without the leading hash because the component adds that presentation detail itself.

### Exported Component

```typescript
function SlackChannelChip(props: SlackChannelChipProps): JSX.Element
```

The component is a client component because it reads loading state through `useLoadingScope()`.

## Rendering States

The component has two high-level rendering modes.

### Loaded State

In the normal state, the component renders an inline span containing:

1. The generated Slack brand icon.
2. The channel label, formatted as `#` followed by `name`, or the fallback `Slack`.
3. The caller's additional classes, merged with the module's base chip classes.

When `href` is present, the span is placed inside the shared `Link` shim with:

- A new browser tab through `target="_blank"`.
- `rel="noopener noreferrer"` to prevent the new page from accessing the opener and to avoid sending the referrer.
- A hover underline class applied to the link wrapper.

When `href` is absent, the span is returned directly and is not interactive.

### Loading State

When `useLoadingScope()` returns true, the component returns `SlackChannelChipSkeleton` before evaluating the normal content path. The skeleton keeps the Slack mark visible and replaces the channel text with `TextLineSkeleton` configured to inherit the surrounding text treatment.

The skeleton is marked `aria-hidden`, so it does not expose incomplete placeholder content to assistive technology while the channel is being read.

```mermaid
flowchart TD
    Start["Render Slack Channel Chip"] --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Skeleton["Render Slack Channel Chip Skeleton"]
    Scope -->|"No"| Name{{"Channel Name Present?"}}
    Name -->|"Yes"| Label["Render Slack Icon And #name"]
    Name -->|"No"| Fallback["Render Slack Icon And Slack"]
    Label --> Destination{{"Href Present?"}}
    Fallback --> Destination
    Destination -->|"Yes"| Linked["Wrap Chip In External Link"]
    Destination -->|"No"| Plain["Return Unlinked Chip"]
```

## Architecture And Component Relationships

The component is deliberately thin. Its local constants define only the shared visual structure:

- `CHIP_CLASS` establishes inline layout, alignment, spacing, and primary text color.
- `MARK_CLASS` applies the shared small icon size and prevents the Slack mark from shrinking.

The component delegates platform and infrastructure concerns to library primitives rather than duplicating them.

| Dependency | Role In This Module |
| --- | --- |
| `Link` from the Next link shim | Provides the application-compatible link abstraction and external-link attributes. |
| `ICON_SIZE` | Supplies the shared small icon size used by the Slack mark. |
| `cn` | Merges base classes with caller-provided classes. |
| `SlackIcon` | Renders the Slack brand mark. |
| `TextLineSkeleton` | Represents the channel text during loading. |
| `useLoadingScope` | Determines whether the component should use its skeleton state. |

```mermaid
classDiagram
    class SlackChannelChip {
        +render(props: SlackChannelChipProps)
        -CHIP_CLASS
        -MARK_CLASS
    }
    class SlackChannelChipProps {
        +string name
        +string href
        +string className
    }
    class LoadingScope {
        +useLoadingScope() boolean
    }
    class SlackIcon {
        +render(className)
    }
    class TextLineSkeleton {
        +render(type, as, className)
    }
    class LinkShim {
        +render(href, target, rel, className)
    }
    SlackChannelChip --> SlackChannelChipProps
    SlackChannelChip --> LoadingScope
    SlackChannelChip --> SlackIcon
    SlackChannelChip --> TextLineSkeleton
    SlackChannelChip --> LinkShim
```

## Data And Interaction Flow

The module receives presentation data from its caller. No network request occurs within the component. The data flow is therefore synchronous after the loading-scope lookup.

```mermaid
sequenceDiagram
    participant Caller as "Calling View"
    participant Chip as "Slack Channel Chip"
    participant Scope as "Loading Scope"
    participant LinkShim as "Link Shim"
    participant Browser as "Browser"
    Caller->>Chip: "Pass name, href, and className"
    Chip->>Scope: "Read loading state"
    alt loading scope is active
        Scope-->>Chip: "true"
        Chip-->>Caller: "Return icon plus text skeleton"
    else loading scope is inactive
        Scope-->>Chip: "false"
        Chip-->>Caller: "Build icon plus channel label"
        alt href is present
            Chip->>LinkShim: "Wrap chip with external destination"
            LinkShim-->>Browser: "Open destination in a new tab on activation"
        else href is absent
            Chip-->>Caller: "Return unlinked chip"
        end
    end
```

## Labeling Rules

The label behavior is intentionally predictable:

| Input | Visible label |
| --- | --- |
| `name: "support"` | `#support` |
| `name: "customer-success"` | `#customer-success` |
| `name: null` | `Slack` |
| Omitted `name` | `Slack` |

The component does not trim, normalize, escape, or otherwise transform the supplied name beyond adding the `#` prefix when the value is truthy. Callers that receive names from an external API should normalize them before passing them to the chip if that is required by the product's data contract.

## Link Behavior And Safety

The `href` property is treated as a destination supplied by the caller. A non-empty value produces a link with a new-tab target and `noopener noreferrer` relationship. A missing value produces no link at all, which allows the same component to represent channels for which a web deep link is unavailable.

The component does not implement URL allowlisting or Slack workspace validation. Those decisions belong to the caller or to the application navigation and security layer that supplies `href`. The component's responsibility is limited to rendering the supplied destination through the shared link abstraction.

## Loading Behavior

The loading state is controlled by the nearest loading-scope context rather than by a prop. This allows a page or region to switch multiple components into a consistent loading presentation without requiring each caller to manage a separate boolean.

The skeleton intentionally mirrors the loaded layout:

- The Slack icon remains static and preserves the leading visual anchor.
- The text is represented by a fixed-width `TextLineSkeleton`.
- The text skeleton uses `type="inherit"` and renders as a span, matching inline usage.
- `align-bottom` keeps the placeholder aligned with the icon and neighboring text.
- `aria-hidden` prevents placeholder text from being announced as real channel content.

```mermaid
flowchart LR
    Region["Loading Region"] --> Context["Loading Scope Context"]
    Context --> Chip["Slack Channel Chip"]
    Chip --> Mark["Static Slack Mark"]
    Chip --> Placeholder["Inherited Text Skeleton"]
    Region -->|"Loading ends"| Loaded["Normal Channel Label"]
```

## Styling And Layout Contract

The base chip uses `inline-flex`, so it can appear inside sentences, metadata rows, cards, or other inline-oriented layouts. Its internal gap separates the Slack mark from the text, while `align-baseline` keeps the chip aligned with adjacent text. The icon is non-shrinking to avoid distortion in constrained layouts.

The `className` prop is applied to the inner span after the base classes are composed. This lets callers add contextual styling while retaining the module's layout and color defaults. When the chip is linked, the custom classes remain on the inner chip rather than on the link wrapper.

The module does not define a separate size, color, or variant API. Visual consistency is achieved through shared OpenFrame tokens and the generated Slack icon component.

## Accessibility Considerations

The component supports accessible behavior through its structural choices:

- Unlinked chips remain non-interactive content rather than receiving an unnecessary link role.
- Linked chips use a standard link element through the shared link shim.
- External links include `noopener noreferrer`.
- Loading placeholders are hidden from assistive technology with `aria-hidden`.
- The Slack icon is expected to follow the accessibility behavior implemented by the generated icon component.

The component does not provide a separate accessible label prop. If a surrounding context requires additional explanation, the caller should provide that context in the surrounding accessible content rather than relying on the visual `#name` string alone.

## Usage Pattern

A caller should pass the channel name without a hash and pass a verified Slack deep link only when one is available.

```tsx
<SlackChannelChip
  name="support"
  href="https://app.slack.com/client/T00000000/C00000000"
/>
```

For a channel reference without navigation, omit `href`:

```tsx
<SlackChannelChip name="internal" />
```

For an unavailable channel name, the fallback label is automatic:

```tsx
<SlackChannelChip name={null} />
```

The URLs in these examples illustrate the shape expected by the component. Applications should provide their actual, verified Slack destination rather than copying placeholder identifiers.

## Operational Boundaries

The Ui Slack Channel Chip module has no local state, side effects, data fetching, mutation, or persistence. Its runtime behavior is limited to:

1. Reading the current loading scope.
2. Selecting loaded or skeleton markup.
3. Formatting the label.
4. Conditionally wrapping the chip in a link.

Consequently, changes to Slack API models, channel discovery, authentication, or navigation policy should be implemented outside this module. Changes to icon sizing, skeleton conventions, or shared loading semantics may affect this module indirectly through its library dependencies.

## Testing Guidance

Tests for this module should focus on observable rendering behavior:

- A named channel displays the Slack mark and a `#`-prefixed name.
- A missing or null name displays `Slack`.
- A non-empty `href` creates a new-tab link with `noopener noreferrer`.
- A missing `href` leaves the chip unlinked.
- Additional classes appear on the chip span.
- An active loading scope renders the icon and skeleton rather than the channel name.
- The loading skeleton is hidden from assistive technology.

Because the component does not fetch data or own asynchronous work, network mocking and mutation tests are unnecessary at this layer. Integration tests should cover the caller's channel resolution and URL policy separately.

## Maintenance Notes

When modifying the module, preserve the following invariants unless the public contract is intentionally changed:

- Keep `name` free of an implicit required constraint; the `Slack` fallback is part of the graceful-degradation behavior.
- Keep the link optional so channel references remain useful without a destination.
- Keep loading behavior derived from `useLoadingScope()` so it remains compatible with page-level loading orchestration.
- Keep the skeleton's inline structure aligned with the loaded chip.
- Preserve safe external-link attributes when changing link presentation.
- Prefer shared size, icon, skeleton, and class-composition primitives over local replacements.
