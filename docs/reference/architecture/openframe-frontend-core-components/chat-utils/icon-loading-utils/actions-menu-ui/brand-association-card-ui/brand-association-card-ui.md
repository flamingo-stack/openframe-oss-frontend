# Brand Association Card Ui

The Brand Association Card Ui module provides a reusable React card for presenting a related platform, product, or service. Each card combines an icon, a bounded title, a bounded description, and an outline browse action. The component supports two navigation modes: shared runtime navigation for named host platforms and a conventional external link for destinations that are not registered with the host runtime.

The implementation is supplied by the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [brand-association-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/brand-association-card.tsx)

## Purpose And Scope

Brand Association Card Ui is a presentation component rather than a data-fetching or state-management module. It accepts one already-prepared `BrandAssociationItem` and renders a card that can be placed in a grid of association cards.

Its responsibilities are to:

- Render either a React icon element or an icon component type.
- Present the association title and description with fixed content limits.
- Keep the icon, title, description, and action aligned to the grid's shared rows.
- Construct the visible action label as `Browse` followed by the supplied button text.
- Open named host-platform destinations through the shared navigation runtime.
- Open other destinations as external links in a new browser tab.
- Apply the default visual classes and merge caller-provided classes.

It does not fetch association data, resolve URLs, decide which associations to display, or mount the chat navigation runtime.

## Architecture Overview

Brand Association Card Ui is a small leaf component in the shared UI layer. Its only runtime decision is made from `item.targetPlatform`: a truthy value selects the runtime-aware action, while an omitted, null, or otherwise falsy value selects the plain external-link action.

```mermaid
flowchart TD
    Consumer["Application Or Feature"] -->|"BrandAssociationItem"| Card["BrandAssociationCard"]
    Card -->|"icon, title, description"| Surface["Card Surface"]
    Card -->|"targetPlatform is present"| Platform["PlatformBrowseButton"]
    Card -->|"targetPlatform is absent"| External["External Button"]
    Platform -->|"href and targetPlatform"| Runtime["useNavLinkViaRuntime"]
    Platform -->|"outline link action"| Button["Shared Button"]
    External -->|"href and new-tab behavior"| Button
```

## Component Model

### Brand Association Item

`BrandAssociationItem` is the data contract for one card:

| Property | Type | Purpose |
|---|---|---|
| `icon` | React component type or React element | Visual brand or platform mark. Component types receive size, color, and class-name props. Existing elements are rendered unchanged. |
| `title` | `string` | Card heading. The rendered heading is limited to two lines. |
| `description` | `string` | Supporting copy. The rendered paragraph is limited to five lines. |
| `buttonText` | `string` | Destination-specific suffix used in the action label. |
| `link` | `string` | Destination URL or route passed to the selected navigation mechanism. |
| `targetPlatform` | `string \| null \| undefined` | Optional host-platform name. When truthy, it is passed to the shared navigation runtime. |

The item contract deliberately separates `link` from `targetPlatform`. The URL identifies where to go, while `targetPlatform` tells the host how to interpret and open that destination when it belongs to another platform in the same product family.

### Brand Association Card Props

`BrandAssociationCardProps` contains:

- `item`: the required `BrandAssociationItem` to render.
- `className`: an optional class string appended through the shared `cn` utility. It defaults to an empty string.

### Brand Association Card

`BrandAssociationCard` renders the card container and its four visual parts:

1. **Icon** — a fixed `h-20 w-20` flex area centered within the card.
2. **Title** — an `h3` using the primary text color and `text-h2` typography, clamped to two lines.
3. **Description** — a secondary-text paragraph using `text-h6`, fixed to five line-heights, and clamped to five lines.
4. **Browse action** — an outline button whose destination behavior depends on `targetPlatform`.

The outer container uses a relative, four-row subgrid with `gap-6`, `bg-ods-bg`, and `p-10`. The `row-span-4` and `grid-rows-subgrid` classes allow sibling cards in a parent grid to align their corresponding parts even when one title occupies fewer lines than another.

### Platform Browse Button

`PlatformBrowseButton` is an internal helper and is not part of the public module API. It calls `useNavLinkViaRuntime` with the item's `href` and `targetPlatform`, then passes the resulting link properties to the shared `Button` component.

The action has these characteristics:

- Uses the `outline` button variant.
- Displays `Browse {buttonText}`.
- Displays a trailing `ExternalLink` icon sized with `h-4 w-4`.
- Delegates opening behavior to the shared runtime navigation rule.

## Icon Rendering

The `icon` property accepts either an already-created React element or a component type. The component distinguishes the forms with `React.isValidElement`:

```mermaid
flowchart TD
    Start["Receive item.icon"] --> Check{{"Is an existing React element?"}}
    Check -->|"Yes"| Element["Return the element unchanged"]
    Check -->|"No"| Component["Treat value as an icon component"]
    Component --> Props["Render with size 120, currentColor, h-20 w-20"]
    Element --> Done["Place icon in centered 20 by 20 area"]
    Props --> Done
```

When the value is a component type, the card supplies `size={120}`, `color="currentColor"`, and `className="h-20 w-20"`. When the value is already a React element, no additional props are injected. This means callers that need custom element-level properties can provide the element form directly.

## Navigation Modes

### Named Host Platform

If `item.targetPlatform` is truthy, the card renders `PlatformBrowseButton`. The helper calls `useNavLinkViaRuntime` with:

- `href`: `item.link`
- `targetPlatform`: `item.targetPlatform`

The returned navigation properties are passed to `Button` through `linkProps`. The shared runtime therefore remains responsible for applying the host's platform-opening rule. The source component's contract notes that the host must mount the chat runtime for this mode to work as intended.

```mermaid
sequenceDiagram
    participant User as User
    participant Card as BrandAssociationCard
    participant Helper as PlatformBrowseButton
    participant Runtime as Navigation Runtime
    participant Button as Shared Button
    User->>Button: Select Browse action
    Card->>Helper: Render with item
    Helper->>Runtime: Resolve href and targetPlatform
    Runtime-->>Helper: Return navigation link properties
    Helper->>Button: Render outline action with linkProps
    Button-->>User: Open through shared platform rule
```

### External Destination

If `item.targetPlatform` is absent or falsy, the card renders `Button` directly with `href={item.link}` and `openInNewTab`. This path does not call the runtime-aware navigation helper.

```mermaid
flowchart TD
    Input["Card receives item"] --> PlatformCheck{{"targetPlatform is truthy?"}}
    PlatformCheck -->|"Yes"| RuntimeAction["Resolve runtime-aware link properties"]
    RuntimeAction --> NamedButton["Outline button with linkProps"]
    PlatformCheck -->|"No"| DirectAction["Use item.link directly"]
    DirectAction --> ExternalButton["Outline button with openInNewTab"]
```

## Layout And Content Behavior

### Grid Alignment

The card is designed to be a child of a grid that supports subgrid rows. Its four content sections occupy the four shared rows created by `row-span-4 grid-rows-subgrid`. As a result, cards in the same row can align their icons, titles, descriptions, and actions rather than sizing each section independently from its own content.

The component itself does not create the parent grid. The consuming layout is responsible for providing a compatible grid context.

### Text Clamping

The title uses `line-clamp-2`, so a title longer than two lines is visually truncated. The description uses both `line-clamp-5` and `h-[5lh]`, establishing a five-line visual block and truncating longer copy. These limits prevent a long association description from changing the card height or pushing actions out of alignment.

The component does not expose title-line or description-line limits as props. Changing those limits requires a component or style change in the library.

### Action Label

The visible action label is assembled from a constant prefix and the supplied item value:

```text
Browse {item.buttonText}
```

The component does not sanitize, translate, or otherwise transform `buttonText`; callers should provide the intended display text.

## Dependency Relationships

The implementation imports the following dependencies:

| Dependency | Role in Brand Association Card Ui |
|---|---|
| `react` | Element validation, component typing, and JSX rendering. |
| `lucide-react` | Supplies the `ExternalLink` action icon. |
| Shared `cn` utility | Merges the default card classes with `className`. |
| `useNavLinkViaRuntime` | Resolves navigation properties for named host platforms. |
| Shared `Button` | Provides the outline action and link behavior for both navigation modes. |

The component is part of `@flamingo-stack/openframe-frontend-core`, which this repository consumes through the pinned package reference recorded for the OpenFrame OSS Library. The source file and its transitive UI dependencies are owned by that library rather than defined locally in the application.

## Render And Interaction Flow

```mermaid
flowchart LR
    Data["Prepared Association Data"] --> Props["BrandAssociationCardProps"]
    Props --> Container["Four-Row Card Container"]
    Props --> Icon["Icon Renderer"]
    Props --> Copy["Clamped Title And Description"]
    Props --> Branch{{"Named Platform?"}}
    Branch -->|"Yes"| RuntimeLink["Runtime-Aware Link"]
    Branch -->|"No"| NewTabLink["External New-Tab Link"]
    Icon --> Visual["Rendered Card"]
    Copy --> Visual
    RuntimeLink --> Visual
    NewTabLink --> Visual
```

At render time, there is no asynchronous data flow in the component. Navigation resolution may depend on the mounted host runtime in the named-platform path, but the card itself only renders the returned properties and does not manage navigation state.

## Usage Contract

A consumer should construct a complete item before rendering the card. The following example shows both supported icon forms and the two navigation modes:

```tsx
import { BrandAssociationCard } from '@flamingo-stack/openframe-frontend-core';
import { PartnerMark } from './PartnerMark';

const namedPlatformItem = {
  icon: <PartnerMark className="h-20 w-20" />,
  title: 'Partner Workspace',
  description: 'Open the workspace managed by the host platform.',
  buttonText: 'Partner Workspace',
  link: '/partner-workspace',
  targetPlatform: 'partner-workspace',
};

const externalItem = {
  icon: PartnerMark,
  title: 'Public Resources',
  description: 'Visit resources hosted outside the current platform.',
  buttonText: 'Resources',
  // Supply a destination verified by the consuming application.
  link: verifiedExternalDestination,
};

export function AssociationCards() {
  return (
    <>
      <BrandAssociationCard item={namedPlatformItem} />
      <BrandAssociationCard item={externalItem} />
    </>
  );
}
```

The external URL in this example is illustrative only. Consumers should supply a verified destination appropriate to their application.

## Integration Considerations

- **Mount the runtime for named platforms.** A host that uses `targetPlatform` should mount the chat navigation runtime expected by `useNavLinkViaRuntime`.
- **Use the correct icon form.** Pass a React element when the icon needs fixed custom props. Pass a component type when the card should provide the standard icon props.
- **Provide meaningful text limits upstream.** Although the card clamps overflow, concise titles and descriptions provide better accessibility and avoid losing important information.
- **Provide a compatible parent grid.** The card's `grid-rows-subgrid` behavior is intended to participate in a parent grid whose rows represent the card sections.
- **Treat links as trusted component input.** The card forwards `item.link` to the selected button/navigation path and does not validate or rewrite it.
- **Keep action text explicit.** `buttonText` is appended directly to `Browse`, so it should be a short, user-facing destination name.

## Accessibility And User Experience

The title is rendered as an `h3`, giving the card a semantic heading within its containing section. The action includes readable text in addition to the decorative-looking external-link glyph, so users are not required to interpret the icon alone. The fixed text blocks create predictable card dimensions, while the line clamps may hide overflow; consumers should avoid relying on truncated text to convey essential information.

The source component does not add an `aria-label`, tooltip, loading state, disabled state, or error state. If a consuming feature requires those behaviors, it must provide them through the shared button contract or a surrounding component.

## Operational Boundaries

Brand Association Card Ui has no direct network calls, persistence, timers, subscriptions, or application state. Its operational behavior is determined by its inputs and by the shared navigation runtime used only for named platform destinations. Changes to navigation semantics should be made in the shared navigation helper or button implementation, while changes to card composition and layout belong in the OpenFrame OSS Library source component.

## Summary

Brand Association Card Ui is a deterministic, grid-aligned presentation component for platform associations. Its public API is the `BrandAssociationItem` data shape plus `BrandAssociationCardProps`. The card renders flexible icon input, bounded copy, and a consistent browse action, while preserving an important distinction between runtime-aware named-platform navigation and ordinary external links opened in a new tab.
