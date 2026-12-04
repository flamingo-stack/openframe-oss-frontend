# Ui Brand Association Card

The Ui Brand Association Card module provides a reusable presentation component for showing a relationship between the host product and another brand or platform. It renders an icon, title, description, and an outlined browse action. The component is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application.

The module is intentionally presentational. It does not fetch data, manage card state, or decide where a platform URL should open. Instead, it receives one normalized `BrandAssociationItem` and delegates navigation to either the shared runtime navigation mechanism or the standard external-link behavior.

## Module Position

The Ui Brand Association Card module belongs to the shared UI component layer of the OpenFrame frontend core library. Its implementation is supplied by the OpenFrame OSS Library rather than by this repository directly.

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/ui/brand-association-card.tsx`
- **Pinned artifact:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Verified source:** [brand-association-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/brand-association-card.tsx)

## Responsibilities

The module has four primary responsibilities:

1. Accept a brand association record through the `item` prop.
2. Normalize icon rendering so callers may provide either a React element or a component type.
3. Present the association using the shared visual language: OpenFrame Design System background, spacing, typography, and button styles.
4. Select navigation behavior based on whether `item.targetPlatform` identifies another platform owned by the host.

It does not own association discovery, platform validation, URL construction, analytics, or remote image loading.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Web Application Consumer"] --> Item["BrandAssociationItem"]
    Item --> Card["BrandAssociationCard"]
    Card --> Icon["Icon Element Or Component"]
    Card --> Text["Title And Description"]
    Card --> Decision{{"Target Platform Present?"}}
    Decision -->|"yes"| RuntimeButton["PlatformBrowseButton"]
    Decision -->|"no"| ExternalButton["External Button"]
    RuntimeButton --> RuntimeNav["useNavLinkViaRuntime"]
    RuntimeNav --> SharedRule["Shared Runtime Navigation Rule"]
    ExternalButton --> NewTab["New Tab Link"]
```

`BrandAssociationCard` is the public component. `PlatformBrowseButton` is an internal adapter used only when the item names a target platform. The adapter converts the item into the navigation properties expected by the shared `Button` component.

## Public Components And Types

### Brand Association Item

`BrandAssociationItem` is the data contract for one card.

| Property | Type | Required | Purpose |
|---|---|---:|---|
| `icon` | `React.ComponentType<{ size?: number; color?: string; className?: string }> \| React.ReactElement` | Yes | Visual mark for the associated brand or platform. |
| `title` | `string` | Yes | Main heading displayed in the card. |
| `description` | `string` | Yes | Supporting explanation displayed below the title. |
| `buttonText` | `string` | Yes | Text appended to the `Browse` action label. |
| `link` | `string` | Yes | Destination URL or route. |
| `targetPlatform` | `string \| null` | No | Named host platform used to activate shared runtime navigation. |

The `targetPlatform` field is not merely descriptive. When it contains a truthy value, the card assumes the destination is another platform belonging to the host and routes the action through `useNavLinkViaRuntime`. When it is omitted or null, the card treats the destination as an outside link.

### Brand Association Card Props

`BrandAssociationCardProps` contains the component inputs:

| Property | Type | Default | Purpose |
|---|---|---|---|
| `item` | `BrandAssociationItem` | None | Association content and navigation metadata. |
| `className` | `string` | `''` | Additional classes appended to the card's root element. |

The component requires a complete `item`. There is no loading, empty, or error state in this module.

### Brand Association Card

`BrandAssociationCard` renders the complete card surface. Its structure is:

1. A root surface with relative positioning, the `bg-ods-bg` background, and padding.
2. A vertically spaced content group.
3. A fixed icon slot sized to 5rem by 5rem.
4. A level-three heading for `item.title`.
5. A secondary paragraph for `item.description`.
6. An outlined browse button with an external-link glyph.

The `className` prop is concatenated after the module's default root classes, allowing consumers to add layout or contextual styling without replacing the base presentation.

## Icon Rendering

The `icon` field supports two input forms:

- A ready-to-render React element, returned unchanged.
- A React component type, instantiated with `size={120}`, `color="currentColor"`, and `className="h-20 w-20"`.

The implementation checks the value with `React.isValidElement`. This lets callers preserve custom element configuration while giving component-type inputs a consistent default size and color.

```typescript
const item = {
  icon: BrandIcon,
  title: 'Associated Platform',
  description: 'Open the associated platform from this workspace.',
  buttonText: 'Platform',
  link: '/platform',
  targetPlatform: 'platform',
};

<BrandAssociationCard item={item} />;
```

The example uses the public prop shape. The actual icon component is supplied by the consuming application or shared library.

## Navigation Behavior

The browse action has two distinct paths.

### Host Platform Navigation

If `item.targetPlatform` is truthy, the card renders the internal `PlatformBrowseButton`. That helper calls `useNavLinkViaRuntime` with:

- `href: item.link`
- `targetPlatform: item.targetPlatform`

The returned `linkProps` are passed to the shared `Button` component. This preserves the same navigation policy used by chat cards and allows the mounted chat runtime to decide how the destination should open.

This path is appropriate when the link points to another named platform owned by the host. The card itself does not implement the routing policy; it only supplies the destination and platform identity.

### Outside Link Navigation

If `item.targetPlatform` is omitted or null, the card renders the shared `Button` with:

- `variant="outline"`
- `href={item.link}`
- `openInNewTab`
- An external-link icon

This path intentionally treats the destination as an external association and opens it in a new tab according to the shared button implementation.

```mermaid
flowchart TD
    Start["User Selects Browse Action"] --> Check{{"item.targetPlatform Is Truthy?"}}
    Check -->|"yes"| BuildProps["Call useNavLinkViaRuntime"]
    BuildProps --> Runtime["Mounted Chat Runtime Applies Navigation Rule"]
    Runtime --> HostDestination["Open Named Host Platform"]
    Check -->|"no"| PlainLink["Build href Link With openInNewTab"]
    PlainLink --> ExternalDestination["Open Outside Destination In New Tab"]
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Web Consumer
    participant Card as BrandAssociationCard
    participant RuntimeHook as useNavLinkViaRuntime
    participant Button as Shared Button
    participant Runtime as Mounted Runtime
    Consumer->>Card: Provide item and optional className
    Card->>Card: Resolve icon element or component type
    Card->>Card: Inspect targetPlatform
    alt Named host platform
        Card->>RuntimeHook: Pass link and targetPlatform
        RuntimeHook-->>Card: Return linkProps
        Card->>Button: Render outline button with linkProps
        Consumer->>Button: Activate browse action
        Button->>Runtime: Apply shared navigation rule
    else Outside destination
        Card->>Button: Render href with openInNewTab
        Consumer->>Button: Activate browse action
        Button-->>Consumer: Open destination in a new tab
    end
```

## Rendering Process

The render process is synchronous and has no data-loading phase:

1. React receives a `BrandAssociationCardProps` value.
2. The component defines `renderIcon` for the union-shaped `icon` field.
3. The root card applies the default surface classes and caller-provided `className`.
4. The icon, title, and description are rendered from the item without transformation.
5. The navigation branch is selected from `targetPlatform`.
6. The appropriate shared button configuration is rendered.

Because the card does not maintain local state, a changed item causes the displayed content and navigation metadata to update through normal React rendering.

## Styling And Layout

The component establishes presentation classes directly in its markup:

- Root: `relative bg-ods-bg p-10`
- Content group: `space-y-6`
- Icon container: `flex h-20 w-20 items-center justify-center`
- Title: `text-ods-text-primary text-h2`
- Description: `text-ods-text-secondary text-h6`
- Action: shared `Button` with `variant="outline"`

The icon component path receives `h-20 w-20` in addition to its numeric size. A caller-provided React element is not modified, so its own dimensions and styling remain authoritative.

## Accessibility And Interaction Notes

The module delegates interactive semantics to the shared `Button` component rather than creating a custom clickable container. This keeps keyboard behavior, focus treatment, link handling, and new-tab behavior centralized.

Consumers should provide:

- Meaningful `title` and `description` text.
- An icon that remains understandable at the rendered size.
- A valid `link` appropriate for the selected navigation path.
- A `targetPlatform` value only when the destination is a named host platform and the required runtime is mounted.

The module does not add an explicit accessible label to the icon slot. The visible title and browse action therefore remain the primary user-facing identification of the association.

## Integration Guidance

Use the card when one association should be shown as an independent visual unit. Supply a stable item object and decide navigation ownership before rendering:

```typescript
<BrandAssociationCard
  className="w-full"
  item={{
    icon: <BrandIcon className="h-20 w-20" aria-hidden="true" />,
    title: 'Service Platform',
    description: 'Continue to the related service platform.',
    buttonText: 'Service Platform',
    link: 'https://service.example.test',
  }}
/>
```

For a host-owned platform, add `targetPlatform` and ensure the application mounts the runtime required by `useNavLinkViaRuntime`:

```typescript
<BrandAssociationCard
  item={{
    icon: BrandIcon,
    title: 'OpenFrame Workspace',
    description: 'Open the related OpenFrame workspace.',
    buttonText: 'Workspace',
    link: '/workspace',
    targetPlatform: 'workspace',
  }}
/>
```

The examples illustrate the component contract only. The destination values, platform names, and visual content must come from the consuming application's verified configuration.

## Error And Edge-Case Behavior

The implementation has deliberately small edge-case behavior:

- **React element icon:** Returned as supplied.
- **Component-type icon:** Instantiated with the module's default icon props.
- **Falsy `targetPlatform`:** Uses a plain new-tab link.
- **Truthy `targetPlatform`:** Uses shared runtime navigation.
- **Empty strings:** Not rejected by the component. Validation of titles, descriptions, button text, links, and platform names belongs to the caller or upstream data layer.
- **Missing runtime for a named platform:** The card does not provide a fallback. The host must mount the runtime expected by `useNavLinkViaRuntime`.

## Testing Considerations

Tests for consumers of this module should verify both navigation branches and the supported icon forms:

1. A component-type icon receives the expected rendering props.
2. A React element icon is rendered without replacement.
3. The title and description are displayed from the item.
4. The default browse action uses an outline button and external-link indicator.
5. A truthy `targetPlatform` invokes the shared runtime-link path.
6. An omitted or null `targetPlatform` configures a new-tab link.
7. `className` is preserved alongside the default root classes.

The library component itself does not expose a separate state machine or asynchronous behavior that requires integration-test timing controls.

## Dependencies And Ownership

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend Web App"] --> Artifact["openframe-frontend-core Artifact"]
    Artifact --> Card["BrandAssociationCard"]
    Card --> Nav["useNavLinkViaRuntime"]
    Card --> Button["Shared Button"]
    Card --> Icon["lucide-react ExternalLink"]
    Nav --> Runtime["Host Chat Runtime"]
```

The direct implementation dependencies are:

- React for element detection, component rendering, and JSX.
- `lucide-react` for the `ExternalLink` action icon.
- The shared chat navigation hook for named host-platform destinations.
- The shared `Button` component for visual styling and link behavior.

The source component is owned by the OpenFrame OSS Library. Changes to its public contract or navigation semantics should therefore be made and reviewed in that library, then consumed here through the pinned artifact version.

## Source Reference

For implementation details and the authoritative source code, see [brand-association-card.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/brand-association-card.tsx).
