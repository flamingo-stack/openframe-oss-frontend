# Chat Msp Organization Card

The Chat Msp Organization Card module provides a reusable identity and navigation surface for showing which managed service provider or organization manages a user's IT environment. It is implemented by the `MspOrganizationCard` component in the OpenFrame Frontend Core library and is consumed at runtime by the OpenFrame frontend application.

The component supports two presentation modes, optional organization branding, an optional website action, and a unified loading state that works both from an explicit prop and from a surrounding loading scope.

## Module Responsibilities

The Chat Msp Organization Card module is responsible for:

- Displaying the organization name and optional website.
- Rendering a square organization logo or initials fallback.
- Providing a website action as either a new-tab link or a callback-driven button.
- Supporting the welcome-screen `card` presentation and compact chat `footer` presentation.
- Preserving the final layout while organization data is loading.
- Making the website action inert during loading without removing it from the layout.
- Applying OpenFrame Design System classes and spacing tokens to the rendered surface.

The component does not fetch organization data, resolve website URLs, or own navigation state. Callers provide the organization data and, when needed, the navigation callback or URL.

## Source And Ownership

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The authoritative implementation is [`msp-organization-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/msp-organization-card.tsx) in the OpenFrame OSS Library.

## Architecture Overview

The module is a presentational component with a small set of UI primitives. Organization data flows in through props, while loading context can augment the explicit loading prop. The component assembles an avatar, text stack, and optional external-link action into one of two layout frames.

```mermaid
flowchart LR
    Consumer["Chat Orchestration or Welcome Surface"] --> Props["MspOrganizationCardProps"]
    Props --> Card["MspOrganizationCard"]
    LoadingScope["Loading Scope Context"] --> Card
    Card --> Avatar["SquareAvatar"]
    Card --> Text["Organization Text Stack"]
    Card --> Action["Website Action"]
    Action --> Link["Next Link Shim or Callback"]
    Card --> Design["OpenFrame Design System Classes"]
```

## Public API

### MspOrganizationCardProps

`MspOrganizationCardProps` defines the component's complete input contract:

```typescript
export interface MspOrganizationCardProps {
  name: string;
  website?: string;
  logoUrl?: string;
  title?: ReactNode;
  href?: string;
  onOpenWebsite?: () => void;
  variant?: 'card' | 'footer';
  loading?: boolean;
  className?: string;
}
```

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `name` | `string` | Required | Organization name and avatar fallback source. The default card title uses this value. |
| `website` | `string` | `undefined` | Website text shown in the card variant and used to build the action's accessible label. |
| `logoUrl` | `string` | `undefined` | Organization logo URL. If absent, `SquareAvatar` derives a fallback from `name`. |
| `title` | `ReactNode` | `undefined` | Replaces the generated title. In the footer variant, it replaces the displayed organization name. |
| `href` | `string` | `undefined` | Website destination. Takes precedence over `onOpenWebsite` and renders an external link opened in a new tab. |
| `onOpenWebsite` | `() => void` | `undefined` | Click handler used when `href` is absent. |
| `variant` | `'card' \| 'footer'` | `'card'` | Selects the full welcome card or compact footer layout. |
| `loading` | `boolean` | `false` | Explicitly enables loading presentation. Loading scope context also enables it. |
| `className` | `string` | `undefined` | Additional classes appended to the root element. |

## Rendered Variants

### Card Variant

The default `card` variant is intended for an AI assistant welcome surface. It renders:

1. A large square avatar.
2. A generated title in the form `Your IT is managed by {name}`, unless `title` is supplied.
3. The optional website on a secondary text line.
4. An optional external-link action at the trailing edge.
5. A rounded, background-filled frame with an inset border ring.

The card frame uses inset styling so the one-pixel visual stroke does not increase the component's measured height. This preserves the intended compact frame dimensions.

### Footer Variant

The `footer` variant is intended for the compact sidebar footer of the Fae chat layout. It renders:

1. A small square avatar.
2. The static caption `Your IT is managed by`.
3. The supplied `title`, or `name` when no title override is present.
4. An optional smaller external-link action.
5. A text-only footer frame without card background or border chrome.

The footer intentionally omits the `website` text line. The website may still be used in the action's accessible label.

```mermaid
flowchart TD
    Input["Organization Props"] --> Variant{"Variant Selected?"}
    Variant -->|"card"| CardLayout["Large Avatar, Title, Website, Action"]
    Variant -->|"footer"| FooterLayout["Small Avatar, Caption, Name, Action"]
    CardLayout --> CardFrame["Card Frame"]
    FooterLayout --> FooterFrame["Footer Frame"]
```

## Website Action Behavior

The trailing action is rendered only when a navigation mechanism is provided.

### URL-Based Navigation

When `href` is truthy, the component renders an outline `Button` using its child-link mode. The link:

- Uses the repository's Next link shim.
- Opens in a new browser tab with `target="_blank"`.
- Uses `rel="noreferrer noopener"`.
- Receives an accessible label of `Open {website}` when `website` is available.
- Otherwise receives `Open organization website`.

### Callback-Based Navigation

When `href` is absent and `onOpenWebsite` is provided, the component renders an outline button whose click handler calls `onOpenWebsite`.

### Precedence And Absence

`href` takes precedence over `onOpenWebsite`. If both are provided, only the link behavior is used. If neither is provided, no trailing action is rendered and the layout contains no empty action placeholder.

```mermaid
flowchart TD
    ActionInput["href and onOpenWebsite"] --> HasHref{"href Provided?"}
    HasHref -->|"yes"| AnchorAction["Outline Button with New-Tab Link"]
    HasHref -->|"no"| HasHandler{"onOpenWebsite Provided?"}
    HasHandler -->|"yes"| CallbackAction["Outline Button with Click Handler"]
    HasHandler -->|"no"| NoAction["No Trailing Action"]
```

## Loading Model

The component calculates one effective loading state:

```text
loading = useLoadingScope() || loadingProp
```

This means a surrounding loading scope always forces the loading presentation, while the explicit `loading` prop can independently enable it. A caller does not need to coordinate separate loading values for the avatar, text, and action.

### Loaded State

In the loaded state:

- `SquareAvatar` receives the organization logo, name, and selected avatar size.
- The card title is generated from `name` unless `title` is supplied.
- The card variant displays `website` when present.
- The footer displays the static caption and the selected title or name.
- The website action is active when configured.

### Loading State

Loading preserves the same overall composition:

- `SquareAvatar` receives `loading={true}` and draws its loading form.
- The card variant displays an `h3` skeleton for the title and an `h4` skeleton for the website line.
- The footer keeps `Your IT is managed by` as real text and displays an `h4` skeleton for the organization value.
- The website action remains visually present when configured.
- `InertWhileLoading` wraps the action so it cannot be activated while data is being resolved.

Keeping the action in the tree during loading prevents layout shifts and communicates the eventual affordance without allowing premature navigation.

```mermaid
sequenceDiagram
    participant Parent as "Parent Surface"
    participant Scope as "Loading Scope"
    participant Card as "Msp Organization Card"
    participant UI as "Avatar, Skeletons, and Action"
    Parent->>Card: "Pass organization props"
    Scope-->>Card: "Provide loading context"
    Card->>Card: "Combine context and loading prop"
    Card->>UI: "Render loaded or loading content"
    Card->>UI: "Keep configured action present"
    UI-->>Card: "Action is inert while loading"
```

## Layout And Styling

The component defines shared layout classes for each presentation mode:

- The card frame uses flex alignment, medium spacing, rounded corners, an ODS background, padding, and an inset ODS border ring.
- The footer frame uses centered flex alignment, smaller spacing, horizontal and vertical padding, and no card chrome.
- The text stack is flexible and minimum-width constrained so long organization names and websites truncate rather than force the action out of the frame.
- Card text uses primary and secondary ODS text colors with `h3` and `h4` typography tokens.
- Footer text uses a secondary `h6` caption and primary `h4` organization text.
- `cn` combines the component's structural classes with the optional caller-provided `className`.

The component does not define bespoke CSS or manage responsive breakpoints. Its layout relies on the shared utility-class system and the behavior of the imported primitives.

## Component Dependencies

| Dependency | Role in the module |
| --- | --- |
| `next-link` embed shim | Provides the link implementation used when `href` is supplied. |
| `cn` utility | Merges structural classes with `className`. |
| `ExternalLinkIcon` | Communicates that the trailing action opens an external destination. |
| `TextLineSkeleton` | Draws title and website placeholders during loading. |
| `Button` | Supplies the outline action surface and supports child-link rendering. |
| `InertWhileLoading` | Keeps the action visible while preventing interaction during loading. |
| `useLoadingScope` | Reads loading state from the nearest loading scope. |
| `SquareAvatar` | Renders the organization logo, loading state, and initials fallback. |

These dependencies are imported from the OpenFrame Frontend Core library and are composed by `MspOrganizationCard`; the module does not duplicate their behavior.

## Data And Interaction Flow

```mermaid
flowchart LR
    Organization["Organization Data"] --> Name["name"]
    Organization --> Website["website"]
    Organization --> Logo["logoUrl"]
    Organization --> Destination["href or onOpenWebsite"]
    Name --> Avatar["Square Avatar or Initials"]
    Name --> Title["Generated or Overridden Title"]
    Website --> WebsiteLine["Card Website Line"]
    Website --> Label["Accessible Action Label"]
    Destination --> Action["External Link or Callback Button"]
    Loading["Explicit or Scoped Loading"] --> Skeletons["Avatar and Text Skeletons"]
    Loading --> Inert["Inert Action"]
```

## Usage Guidance

### Recommended Integration

Use the card variant when the organization identity is part of a welcome or onboarding surface. Use the footer variant when the same identity must fit into a compact chat navigation area.

Provide `href` when the destination is a stable website URL. Use `onOpenWebsite` when navigation must be resolved by the host application, router, or runtime integration.

Provide `website` independently of `href` when the visible or accessible organization website should be known even if navigation is handled by a callback.

### Loading Integration

Use the explicit `loading` prop when the parent owns a narrow asynchronous request. Use a surrounding loading scope when several related components should enter loading state together. The effective state is additive: a true loading scope cannot be overridden by `loading={false}`.

### Accessibility Considerations

The organization name is passed as the avatar alternative text. The action has an explicit accessible label derived from the website when possible. Callers should provide a meaningful `website` value or rely on the generic organization-website label when the destination is not suitable for display.

The action is keyboard and pointer accessible through the shared `Button` primitive when loaded. During loading, `InertWhileLoading` prevents interaction while retaining the visual affordance.

## Edge Cases And Invariants

- `name` is required because it supplies the default title, avatar alternative text, and avatar fallback content.
- An absent `logoUrl` does not remove the avatar; `SquareAvatar` falls back to initials derived from `name`.
- An absent `website` removes the card's secondary website line and changes the action label to `Open organization website`.
- A supplied `title` may be any `ReactNode`, allowing host surfaces to provide richer title content than a string.
- `href` wins over `onOpenWebsite` when both are supplied.
- No action is rendered when neither navigation prop is supplied.
- Loading skeletons replace organization-specific text, but the footer's static explanatory caption remains visible.
- Long text is truncated through the text stack and typography classes rather than wrapping the action onto a new line.

## Testing And Verification Focus

Tests or visual verification for this module should cover:

1. Default card rendering with a generated title.
2. Card rendering with `website`, `logoUrl`, and a custom `title`.
3. Footer rendering with and without a custom `title`.
4. Initials fallback when `logoUrl` is absent.
5. `href` rendering as a new-tab link.
6. Callback rendering when only `onOpenWebsite` is supplied.
7. `href` precedence when both action props are supplied.
8. Absence of the trailing action when no navigation prop is supplied.
9. Explicit loading in both variants.
10. Loading inherited from `useLoadingScope`.
11. Inert behavior of the trailing action while loading.
12. Truncation and layout stability for long organization names and websites.

## Summary

The Chat Msp Organization Card module is a focused presentation component for organization identity within chat experiences. It combines branded identity, explanatory copy, optional website navigation, and layout-stable loading behavior while leaving data retrieval and navigation ownership to the embedding application. Its two variants allow the same organization context to appear consistently in both expansive welcome surfaces and compact chat footers.
