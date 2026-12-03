# Layout Page Container

The Layout Page Container module provides reusable page-level layout primitives for the OpenFrame frontend. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by the web application through the `PageContainer` component family.

The module supports two APIs:

- A legacy wrapper API for full-width backgrounds, centered content, custom element types, and existing layout callers.
- An advanced page API for list, detail, form, and content pages with structured headers, responsive actions, loading-state skeletons, and mobile action-bar spacing.

The implementation is available in the [shared page-container source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-container.tsx).

## Module Responsibilities

The Layout Page Container module is responsible for:

1. Selecting legacy or advanced rendering from the supplied props.
2. Providing consistent page-level spacing, backgrounds, and responsive layout behavior.
3. Rendering optional titles, subtitles, back navigation, header content, and page actions.
4. Preserving header geometry during loading by rendering title and subtitle skeletons.
5. Selecting an action presentation that matches the page variant, unless explicitly overridden.
6. Adding mobile content space when primary actions are fixed at the bottom of the viewport.

It does not fetch data, perform navigation itself, or own page-specific business state. Callers provide content and event handlers, while the container composes shared layout and UI primitives.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Page caller"] --> PageContainer["PageContainer"]
    PageContainer --> ModeGuard["isAdvancedProps type guard"]
    ModeGuard --> Legacy["Legacy renderer"]
    ModeGuard --> Advanced["Advanced renderer"]
    Legacy --> LegacySurface["Centered content and background surface"]
    Advanced --> Header["Variant-aware header"]
    Advanced --> Content["Variant-aware content area"]
    Header --> PageTitle["PageTitle"]
    Header --> BackButton["BackButton"]
    Header --> PageActions["PageActions"]
    Advanced --> LoadingScope["useLoadingScope"]
    LoadingScope --> Skeletons["TextLineSkeleton instances"]
```

The module is a composition layer. `PageContainer` chooses a rendering contract, then the selected renderer assembles the visual structure from shared title, navigation, action, loading, and class-name utilities.

## Exported Components

| Component | Role | Default mode |
| --- | --- | --- |
| `PageContainer` | Unified entry point supporting both contracts | Legacy unless advanced markers are present |
| `ListPageContainer` | Convenience wrapper for list pages | `variant="list"` |
| `DetailPageContainer` | Convenience wrapper for detail pages | `variant="detail"` |
| `FormPageContainer` | Convenience wrapper for form pages | `variant="form"` |
| `ContentPageContainer` | Convenience wrapper for general content pages | `variant="content"` |

All named convenience wrappers and the default export are marked deprecated in favor of `PageLayout` from the shared layout package. They remain available to support existing callers.

## Rendering Modes

### Legacy Rendering

Legacy rendering is selected when the supplied object does not contain any of the advanced-mode discriminator properties. It preserves the original wrapper behavior:

- The outer element defaults to a `section`.
- The outer surface is full width by default.
- The content is centered and defaults to `max-w-[1920px]`.
- The default background is `bg-ods-bg`.
- The caller can choose whether the background belongs to the full-width wrapper or only the centered content surface.
- The caller can supply an element `id`, an inline background style, and custom class names.

With `fullWidthBackground` enabled, the structure is conceptually:

```text
section surface
└── centered content container
    └── children
```

With `fullWidthBackground` disabled, the background and `className` move to the centered inner container:

```text
section full-width wrapper
└── centered content surface
    └── children
```

### Advanced Rendering

Advanced rendering is selected when one or more advanced discriminator properties are present, including `variant`, `title`, `subtitle`, `backButton`, `headerActions`, `headerContent`, `showHeader`, `contentClassName`, `actions`, or `actionsVariant`.

The advanced renderer always produces a full-width flex column. It optionally adds a header followed by a variant-specific content area:

```mermaid
flowchart TD
    Container["Advanced page container"] --> HeaderCheck{{"Show header?"}}
    HeaderCheck -->|"No"| ContentArea["Content area"]
    HeaderCheck -->|"Yes"| CustomHeader{{"Custom header content?"}}
    CustomHeader -->|"Yes"| HeaderContent["Caller-supplied header content"]
    CustomHeader -->|"No"| VariantHeader["List, detail, form, or content header"]
    HeaderContent --> ContentArea
    VariantHeader --> ContentArea
    ContentArea --> Children["Page children"]
```

## Advanced Page Variants

| Variant | Header behavior | Content behavior | Default vertical gap |
| --- | --- | --- | --- |
| `list` | Title and subtitle on the leading side, actions on the trailing side; stacks at the medium content breakpoint | Column layout with responsive gaps | `gap-4`, then `content-md:gap-6` |
| `detail` | Supports a back button, title, subtitle, and header actions | Flexible, scrollable content area | `gap-4`, then `content-md:gap-6` |
| `form` | Supports a back button, title, and header actions; omits the subtitle in its standard header | Form-oriented column layout | `gap-6`, then `content-md:gap-10` |
| `content` | General title and subtitle header, when supplied | Flexible content area | `gap-4`, then `content-md:gap-6` |

The `content` variant is the default. Unknown values are not expected through the TypeScript API, but the renderer also falls back to content behavior in its switch statements.

### Header Precedence

Header rendering follows this order:

1. If `showHeader` is false, no standard header is rendered.
2. If `headerContent` is supplied, it replaces the standard variant-specific header.
3. Otherwise, the renderer selects a header structure based on `variant`.
4. The standard header may include the title, subtitle, back button, header actions, and configured page actions.

Back buttons use `hidden content-md:inline-flex`, so the standard back control is hidden below the medium content breakpoint. The caller can provide an alternative mobile navigation affordance outside this container when needed.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as Page caller
    participant Container as PageContainer
    participant Scope as Loading scope
    participant Header as Header renderer
    participant Actions as PageActions
    participant Content as Content area

    Caller->>Container: Render with props and children
    Container->>Container: Detect legacy or advanced contract
    Container->>Scope: Read useLoadingScope()
    Container->>Header: Build title, subtitle, and header controls
    Header->>Actions: Render configured actions when present
    Container->>Content: Apply variant classes and mobile spacing
    Content-->>Caller: Render children inside page structure
```

## Public API

### Legacy Properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Content rendered inside the container. |
| `className` | `string` | `''` | Additional class name applied to the content container, or to the background content surface when the background is not full width. |
| `fullWidthBackground` | `boolean` | `true` | Controls whether the background covers the outer section or only the centered content surface. |
| `backgroundClassName` | `string` | `bg-ods-bg` | Background class for the selected surface. |
| `backgroundStyle` | `React.CSSProperties` | Undefined | Inline style applied to the selected background surface. |
| `contentPadding` | `string` | Undefined | Custom content padding that replaces the caller's default responsive padding. |
| `maxWidth` | `string` | `max-w-[1920px]` | Maximum-width class for the centered content container. |
| `as` | `section \| div \| main \| article` | `section` | HTML element used for the outer wrapper. |
| `id` | `string` | Undefined | HTML id applied to the outer wrapper. |

### Advanced Properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Page body content. |
| `variant` | `list \| detail \| form \| content` | `content` | Selects the page structure and spacing rules. |
| `title` | `string` | Undefined | Page title rendered through `PageTitle`. An empty string can request a title skeleton during loading. |
| `subtitle` | `string \| React.ReactNode` | Undefined | Page description. An empty string can request a subtitle skeleton during loading. |
| `backButton` | `{ label?: string; onClick: () => void }` | Undefined | Configuration for the standard back button. |
| `headerActions` | `React.ReactNode` | Undefined | Arbitrary controls rendered beside the standard header content. |
| `actions` | `PageActionButton[]` | Undefined | Structured actions passed to `PageActions`. |
| `actionsVariant` | `icon-buttons \| primary-buttons \| menu-primary` | Automatic | Explicit override for the `PageActions` presentation. |
| `menuActions` | `ActionsMenuGroup[]` | Undefined | Menu groups used by action presentations that expose a menu. |
| `headerContent` | `React.ReactNode` | Undefined | Replaces the automatically generated standard header. |
| `padding` | `none \| sm \| md \| lg` | `none` | Applies no padding, `p-4`, `p-6`, or `p-8`. |
| `background` | `default \| card \| transparent` | `transparent` | Applies `bg-ods-bg`, `bg-ods-card`, or no background class. |
| `className` | `string` | Undefined | Additional class names for the outer advanced container. |
| `contentClassName` | `string` | Undefined | Additional class names for the content area. |
| `showHeader` | `boolean` | `true` | Controls whether the standard or custom header is rendered. |

## Action Behavior

When `actions` is absent or empty, the container renders no `PageActions` instance. When actions are present, the renderer determines the action variant as follows:

```mermaid
flowchart TD
    ActionsInput["actions supplied"] --> Explicit{{"actionsVariant supplied?"}}
    Explicit -->|"Yes"| ExplicitVariant["Use explicit variant"]
    Explicit -->|"No"| PageType{{"Page variant is list?"}}
    PageType -->|"Yes"| IconActions["Use icon-buttons"]
    PageType -->|"No"| PrimaryActions["Use primary-buttons"]
```

The defaults are:

- List pages use `icon-buttons`, which can collapse to a menu on mobile.
- Detail and form pages use `primary-buttons`, which are fixed at the bottom on mobile.
- Content pages also use `primary-buttons` unless overridden, because the implementation treats every non-list variant as primary-action oriented.
- An explicit `menu-primary` or other supported action variant takes precedence over the page variant.

When the resolved action variant is `primary-buttons`, the content area receives `pb-28 content-md:pb-0`. This prevents a mobile fixed action bar from obscuring the final page content and removes the extra space at the medium breakpoint and above.

## Loading-State Layout Stability

The advanced renderer reads `useLoadingScope()` and distinguishes between an absent value and an intentionally loading value:

- `undefined` means the title or subtitle is not part of the page header.
- A non-empty title or subtitle is rendered as caller content.
- An empty string means the row is expected but its content is still loading.

For loading rows, the module renders `TextLineSkeleton` with matching type steps:

| Header row | Skeleton type | Width class |
| --- | --- | --- |
| Title | `h2` | `w-64 max-w-full` |
| Subtitle | `h6` | `w-80 max-w-full` |

This preserves the expected header height while page data is settling. It also allows callers to express a loading header without adding a second page-specific layout branch.

## Layout And Responsive Behavior

The advanced layout uses content breakpoints rather than viewport breakpoint names. The main responsive behaviors are:

- Headers stack vertically at `content-md` and return to a horizontal arrangement at `content-lg`.
- Detail and form headers align their controls to the bottom on large content widths.
- List and content headers align their controls to the center on large content widths.
- Header columns use `min-w-0` and `flex-1` so long titles can shrink without forcing actions out of the layout.
- Action groups use `shrink-0` so controls retain their intrinsic width.
- Detail content uses `overflow-auto` and `flex-1`, allowing it to occupy the available page space.
- List and form content use explicit column gaps that increase at the medium content breakpoint.

The legacy renderer uses a separate centered-width model. Its `maxWidth`, `contentPadding`, and `className` values are passed directly to the centered content container, while the outer wrapper remains full width.

## Data And Control Flow

```mermaid
flowchart LR
    Props["Container props"] --> Contract["Contract detection"]
    Contract --> LegacyProps["Legacy layout props"]
    Contract --> AdvancedProps["Advanced layout props"]
    LegacyProps --> Surface["Wrapper surface"]
    AdvancedProps --> Variant["Variant selection"]
    Variant --> HeaderModel["Header model"]
    Variant --> ContentModel["Content model"]
    AdvancedProps --> Loading["Loading scope state"]
    Loading --> HeaderModel
    HeaderModel --> HeaderView["Header view"]
    ContentModel --> ContentView["Content view"]
    HeaderView --> Page["Rendered page"]
    ContentView --> Page
    Surface --> Page
```

The container does not transform or persist the child data. Its data flow is limited to interpreting layout props and forwarding configuration to shared UI primitives.

## Usage Patterns

### Advanced Detail Page

```tsx
import { DetailPageContainer } from '@flamingo-stack/openframe-frontend-core';

export function DeviceDetailPage() {
  return (
    <DetailPageContainer
      title="Device details"
      subtitle="Review device status and available actions."
      backButton={{
        label: 'Back to devices',
        onClick: () => window.history.back(),
      }}
      actions={[
        {
          label: 'Save changes',
          onClick: () => undefined,
        },
      ]}
    >
      <div>Detail content</div>
    </DetailPageContainer>
  );
}
```

### Loading Header

```tsx
import { PageContainer } from '@flamingo-stack/openframe-frontend-core';

export function LoadingPage() {
  return (
    <PageContainer variant="detail" title="" subtitle="">
      <div>Loading content</div>
    </PageContainer>
  );
}
```

The empty strings are meaningful in a loading scope. Outside a loading scope, they do not produce skeletons because the renderer only substitutes skeletons when `inScope` is true.

### Legacy Full-Width Surface

```tsx
import { PageContainer } from '@flamingo-stack/openframe-frontend-core';

export function LegacyPage() {
  return (
    <PageContainer backgroundClassName="bg-ods-bg-subtle" maxWidth="max-w-7xl">
      <div>Existing page content</div>
    </PageContainer>
  );
}
```

## Compatibility And Migration

`PageContainer` intentionally supports both legacy and advanced interfaces through a union type. This allows older pages to retain their wrapper semantics while newer pages adopt structured headers and actions.

For new work, prefer the shared `PageLayout` API referenced by the source annotations. When maintaining an existing page:

1. Preserve legacy props if the page depends on custom wrapper elements, full-width background behavior, or centered max-width behavior.
2. Use an explicit advanced discriminator such as `variant` when adopting the advanced layout contract.
3. Prefer `headerContent` when a page needs a header arrangement that does not match the standard variant layouts.
4. Use `actionsVariant` when the default action presentation does not fit the page's interaction model.
5. Account for the mobile bottom action spacing when supplying primary actions.

## Important Implementation Details

### Contract Detection

The `isAdvancedProps` guard checks for the presence of advanced property keys using the `in` operator. This means the presence of a key is significant even when its value is `undefined`. Callers should use an intentional advanced marker, such as `variant`, when they need predictable advanced rendering.

Legacy-only properties such as `backgroundClassName`, `backgroundStyle`, `contentPadding`, `maxWidth`, `as`, and `id` are not advanced markers. Supplying only those properties therefore selects legacy rendering.

### Class Name Composition

The module uses the shared `cn` utility to combine base classes and caller overrides. In the legacy path, `className` belongs to the centered content container. In the advanced path, `className` belongs to the outer container and `contentClassName` belongs to the child content area.

### Accessibility And Semantics

The legacy API allows callers to select a semantic outer element from `section`, `div`, `main`, or `article`. The advanced API always renders a `div` as its outer element. Titles are delegated to `PageTitle`, while navigation and action semantics are delegated to `BackButton` and `PageActions`.

Because the container does not validate page-specific content, callers remain responsible for supplying appropriate heading hierarchy, labels, keyboard behavior, and accessible names for custom header controls.

## Testing And Maintenance Considerations

When changing this module, verify at least the following scenarios:

- Legacy rendering with default props.
- Legacy rendering with `fullWidthBackground` disabled.
- Legacy rendering with a custom element, id, style, max width, and class names.
- Advanced list, detail, form, and content variants.
- Standard header suppression with `showHeader={false}`.
- Custom header replacement with `headerContent`.
- Title and subtitle rendering for both populated and loading values.
- Default action variants and explicit `actionsVariant` overrides.
- Mobile bottom padding for `primary-buttons` actions.
- Responsive stacking and restoration of header/action alignment.
- Empty and absent action arrays.

The most sensitive compatibility boundary is the union between legacy and advanced props. Changes to `isAdvancedProps` can alter which renderer existing pages use, even if the visual implementation of either renderer remains unchanged.

## Summary

The Layout Page Container module standardizes page scaffolding without owning page business logic. Its legacy path provides a compatible centered surface wrapper, while its advanced path provides a variant-aware page shell with responsive headers, action composition, loading skeletons, and mobile-safe spacing. The deprecated convenience exports make migration incremental, while the explicit layout rules keep list, detail, form, and content pages visually consistent across the application.
