# Layout Title Block

The Layout Title Block module defines the finalized page-title chrome used by `PageLayout` in the OpenFrame frontend. It combines a page title with an optional subtitle, entity image, back navigation, action controls, selectors, loading placeholders, and responsive layout behavior.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package. This repository consumes that package at the pinned preview version recorded in the repository ecosystem metadata. The source implementation is available in [title-block.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/title-block.tsx).

## Purpose and Scope

`TitleBlock` is a presentation component for the top-of-page identity and controls area. It is intentionally narrower than a general page-header abstraction:

- It establishes the title and subtitle typography used by `PageLayout`.
- It places an optional entity image beside the title content.
- It renders desktop back navigation and delegates column-level back navigation when a column back slot is active.
- It delegates action rendering to `PageActions`.
- It provides responsive action wrapping, card and plain visual variants, and optional desktop selectors.
- It preserves header geometry during loading through text and action skeletons.
- It exposes `TitleBlockProps` as its public API; the component itself is exported from the library implementation.

The source file marks this component as frozen. Existing callers should treat its markup, default values, typography, and layout contract as compatibility-sensitive. New page chrome requirements should use a separate component rather than changing the baseline behavior.

## Module Architecture

The module is a thin composition layer. It does not retrieve page data or perform navigation by itself. Callers supply display values and callbacks, while specialized shared components handle images, actions, back navigation, tooltips, loading scopes, and responsive skeletons.

```mermaid
flowchart LR
    Caller["Page Layout Caller"] --> TitleBlock["Title Block"]
    TitleBlock --> PageTitle["Page Title"]
    TitleBlock --> EntityImage["Entity Image"]
    TitleBlock --> BackButton["Back Button"]
    TitleBlock --> PageActions["Page Actions"]
    TitleBlock --> Tooltip["Floating Tooltip"]
    TitleBlock --> Skeletons["Loading Skeletons"]
    TitleBlock --> LoadingScope["Loading Scope"]
    TitleBlock --> ColumnBack["Column Back Slot"]
```

### Runtime Ownership

The Layout Title Block module belongs to the shared frontend component library rather than to a page-specific feature. OpenFrame application pages assemble it through higher-level layouts. The library owns the visual contract; application callers own the title data, record state, actions, and callbacks.

The module is consumed alongside related layout components such as `PageLayout`, `PageTitle`, `PageActions`, `BackButton`, and `ColumnBackSlot`. Those relationships are implementation dependencies, not additional public configuration required by a caller.

## Public API

The only core component identified for this module is `TitleBlockProps`.

```typescript
interface TitleBlockProps {
  title?: string;
  subtitle?: string;
  image?: { src: string; alt?: string };
  backButton?: { label?: string; onClick: () => void };
  actions?: PageActionButton[];
  actionsVariant?: 'icon-buttons' | 'primary-buttons' | 'menu-primary';
  menuActions?: ActionsMenuGroup[];
  selector?: React.ReactNode;
  variant?: 'plain' | 'card';
  className?: string;
  titleSize?: 'h1' | 'h2';
  titleAdornment?: React.ReactNode;
  loading?: boolean;
  loadingActions?: boolean;
  subtitleRow?: 'when-set' | 'while-loading' | 'always';
  titleWrap?: boolean;
  titleSkeletonLines?: TextLinesByBreakpoint;
}
```

### Content Props

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `title` | `string` | unset | Main page title. In the normal title path it uses the `h2` scale by default and is ellipsis-clamped when the baseline single-line layout applies. |
| `subtitle` | `string` | unset | Secondary text rendered below the title when the selected subtitle-row policy permits it. |
| `image` | `{ src: string; alt?: string }` | unset | Entity image rendered before the title content. Its fallback text uses `alt` or the title. |
| `titleAdornment` | `React.ReactNode` | unset | Inline content placed immediately after the title, such as a status tag. It is kept from shrinking. |
| `titleSize` | `'h1' \| 'h2'` | `'h2'` | Selects title typography. The subtitle remains `text-h6` for both sizes. |
| `titleWrap` | `boolean` | `false` | Allows detail-page titles to wrap instead of using the single-line `truncate` behavior. It also adds `break-words` protection for long unbroken tokens. |

### Navigation and Action Props

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `backButton` | `{ label?: string; onClick: () => void }` | unset | Supplies the back callback and optional label. On desktop it is rendered above the title unless an enabled column back slot owns it. |
| `actions` | `PageActionButton[]` | unset | Button actions passed to `PageActions`. An empty array is meaningful when `loadingActions` is true. |
| `actionsVariant` | `'icon-buttons' \| 'primary-buttons' \| 'menu-primary'` | `'icon-buttons'` | Chooses the action presentation variant. |
| `menuActions` | `ActionsMenuGroup[]` | unset | Supplies grouped menu actions. Groups with no items do not cause the action region to render. |
| `selector` | `React.ReactNode` | unset | Desktop-only control rendered with the actions, such as a tab selector. |

### Layout and Loading Props

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `variant` | `'plain' \| 'card'` | `'plain'` | `plain` uses a transparent surface; `card` adds a mobile card surface, border, and padding, then collapses to plain styling from the medium breakpoint upward. |
| `className` | `string` | unset | Adds caller-supplied classes to the root container. |
| `loading` | `boolean` | unset | Replaces title and subtitle text with geometry-preserving skeleton content. |
| `loadingActions` | `boolean` | unset | Requests action placeholders independently from title loading. The action region can remain visible even when `actions` is empty. |
| `subtitleRow` | `'when-set' \| 'while-loading' \| 'always'` | `'when-set'` | Controls whether the subtitle row appears only with text, during loading, or permanently. |
| `titleSkeletonLines` | `TextLinesByBreakpoint` | unset | Describes expected title line counts for responsive multi-line loading skeletons. Without it, a single title bar is rendered. |

## Rendering Model

The component computes a small set of layout decisions before rendering:

1. `titleLoading` is true when `loading` is set or when a loading scope supplies a read title as an empty string.
2. `subtitleLoading` follows the same rule for the subtitle.
3. `hasSubtitleRow` is derived from actual subtitle text, `subtitleRow`, and loading-scope state.
4. The action region is shown when there are button actions, non-empty menu groups, a selector, or `loadingActions`.
5. The title typography is selected from `titleSize`.
6. The title overflow mode is either the frozen single-line `truncate` mode or the opt-in wrapping mode.
7. `useIsTruncated` arms tooltips only when visible text is genuinely clipped.

```mermaid
flowchart TD
    Start["Receive Title Block Props"] --> Scope["Read Loading Scope"]
    Scope --> ResolveTitle["Resolve Title Loading"]
    Scope --> ResolveSubtitle["Resolve Subtitle Loading"]
    ResolveTitle --> TitleMode["Choose Title Text or Skeleton"]
    ResolveSubtitle --> SubtitleMode["Choose Subtitle Row"]
    TitleMode --> Overflow["Choose Truncate or Wrap"]
    SubtitleMode --> ActionsGate["Evaluate Action Region"]
    Overflow --> ActionsGate
    ActionsGate --> Render["Render Header Chrome"]
    Render --> TooltipGate["Enable Tooltip Only When Clipped"]
```

## Responsive Layout

The root is a flex container with a title column and an action column. From the medium breakpoint upward, the root uses a wrapping row rather than a breakpoint-specific stacked layout:

- Short titles keep actions on the same row.
- Long titles allow actions to wrap to a second row.
- The title column is sized to its content on medium and larger layouts and capped by the available width.
- On mobile, the title column remains flexible and the back button is hidden from the title block's desktop position.
- A selector is intended for desktop use and is hidden by the action system on mobile.
- The `card` variant applies border, card background, and padding on mobile, then becomes visually plain on medium and larger layouts.

```mermaid
flowchart LR
    Mobile["Mobile Layout"] --> Flexible["Flexible Title Column"]
    Mobile --> MobileActions["Compact Action Controls"]
    Desktop["Medium and Larger Layout"] --> Natural["Natural Title Width"]
    Desktop --> Wrapping["Actions Wrap When Needed"]
    Desktop --> Selector["Desktop Selector Slot"]
    Natural --> Wrapping
```

The content column has the exported minimum-height class `min-h-11 content-md:min-h-12`. This matches the expected mobile and desktop action-button heights so pages retain a consistent content baseline whether or not actions are present.

## Title and Subtitle Behavior

### Title Typography

The default title is rendered at the `text-h2` scale. `titleSize="h1"` opts into `text-h1`, which is intended for approved surfaces such as unified Help Center pages. The default remains `h2` so existing callers retain the frozen baseline.

The subtitle always uses the `text-h6` scale. It is styled as secondary text and is normally single-line and truncated.

### Title Overflow

By default, the title uses a single-line clamp. If the text is clipped, `useIsTruncated` enables `FloatingTooltip` with the full title. The tooltip is disabled when the title is fully visible, loading, or explicitly wrapped.

When `titleWrap` is true, the title uses wrapping with `break-words`. This is intended for content detail pages where titles come from CMS data and may be arbitrarily long. The component does not use the tooltip as a substitute for wrapping in this mode.

### Subtitle Row Policies

`subtitleRow` controls vertical stability versus removal of unused space:

- `when-set` renders the row only when the subtitle has text. This is the default and preserves the existing layout contract.
- `while-loading` renders a subtitle skeleton during `loading`, then removes the row if the loaded record has no subtitle.
- `always` reserves the row permanently. When no subtitle exists, an invisible non-breaking space keeps the line height stable.

A subtitle tooltip is enabled only when the subtitle is genuinely clipped. The empty spacer used by `always` is hidden from assistive technology.

## Loading and Skeleton Geometry

Loading is deliberately split into content loading and action loading:

- `loading` affects title and subtitle text.
- `loadingActions` affects the action controls.

This lets a page keep route-known actions visible while record-dependent title data is loading. Conversely, a page can show action placeholders when the eventual action set is not known yet.

The title skeleton uses the selected title size's bar geometry. When `titleSkeletonLines` is supplied, the component uses breakpoint-aware line skeletons. Without that prop, it renders one inline skeleton bar.

The skeleton is placed inside the real title or subtitle element. This preserves the surrounding line-box strut and keeps the loading header at the same height as the loaded header. The implementation uses phrasing-valid span content rather than inserting block elements into heading or paragraph elements.

In a loading scope, an empty string has a specific meaning: it indicates that a title or subtitle was read but is not available yet, so the component draws its loading representation. An absent value remains absent. This allows page-owned text and scope-managed text to coexist without changing behavior outside the scope.

```mermaid
sequenceDiagram
    participant Page as "Page"
    participant Block as "Title Block"
    participant Scope as "Loading Scope"
    participant Actions as "Page Actions"
    Page->>Block: "Pass title and loading flags"
    Block->>Scope: "Read scoped loading state"
    Scope-->>Block: "Resolve empty read values"
    Block->>Block: "Render text or line-box skeleton"
    Block->>Actions: "Render real actions or placeholders"
    Actions-->>Page: "Keep header geometry stable"
```

## Actions and Navigation

The component does not implement action behavior. It passes button actions, menu groups, selector content, variant, and loading state to `PageActions`.

The action region is rendered when at least one of the following is true:

- `actions` contains one or more buttons.
- `menuActions` contains at least one item in any group.
- `selector` is present.
- `loadingActions` is true.

The final condition is important because it allows a page to render action placeholders while passing `actions={[]}`. Waiting for `hasActions` alone would cause the controls to appear late and visibly shift the header.

For `backButton`, the component normally renders a desktop back control above the title. When `useHandColumnBack` reports that an enabled column back slot owns the header, the local control is omitted. This prevents both duplicate controls in wide columns and missing controls in narrow columns.

## Visual Variants

### Plain Variant

The default `plain` variant uses a transparent background, spacing above the content, and a bottom margin. It is the standard page layout treatment.

### Card Variant

The `card` variant adds a card background, bottom border, horizontal padding, and bottom padding on mobile. At the medium breakpoint and above, the background, border, and mobile padding are removed so the component collapses into the plain page chrome while retaining desktop spacing.

## Accessibility and Interaction Details

The implementation includes several accessibility-oriented decisions:

- The full title and subtitle remain in semantic heading and paragraph elements.
- Tooltips are supplemental and are armed only for genuine visual clipping.
- Loading bars are marked `aria-hidden` because they communicate visual progress rather than content.
- The empty subtitle spacer in `always` mode is hidden from assistive technology.
- Back navigation uses the shared `BackButton`, preserving the library's standard interaction semantics.
- Image alternative text is passed through to `EntityImage`; when no alternative text is supplied, the image fallback can use the title.
- The tooltip wrapper is kept outside the heading and paragraph elements. This avoids invalid block content inside a paragraph and prevents browser parser or hydration inconsistencies.

## Data and Control Flow

`TitleBlock` is stateless with respect to application data. Its inputs are ordinary render props and callbacks. The only internal state-like decisions concern loading scope resolution and truncation measurement.

```mermaid
flowchart TD
    Data["Page Record Data"] --> Props["Title Block Props"]
    Props --> Content["Title, Subtitle, Image"]
    Props --> Controls["Back, Actions, Selector"]
    Scope["Loading Scope Context"] --> LoadingDecision["Loading Decisions"]
    Content --> LoadingDecision
    Controls --> LayoutDecision["Layout Decisions"]
    LoadingDecision --> LayoutDecision
    LayoutDecision --> Output["Responsive Header Output"]
    Output --> Measurement["Truncation Measurement"]
    Measurement --> Tooltip["Conditional Overflow Tooltip"]
```

## Usage Pattern

A typical caller supplies page identity and actions while leaving the compatibility-preserving defaults in place:

```tsx
<TitleBlock
  title={customer.name}
  subtitle={customer.email}
  image={{ src: customer.avatarUrl, alt: customer.name }}
  backButton={{ label: 'Back to customers', onClick: goBack }}
  actions={actions}
/>
```

A record detail page with a title that may wrap can opt in explicitly:

```tsx
<TitleBlock
  title={documentTitle}
  subtitle={documentType}
  titleWrap
  titleSkeletonLines={{ phone: 2, md: 2, lg: 1 }}
  loading={isLoading}
  loadingActions={isActionsLoading}
  actions={actions}
/>
```

A page whose subtitle is guaranteed and whose loading height must never settle can reserve the row:

```tsx
<TitleBlock
  title={title}
  subtitle={subtitle}
  subtitleRow="always"
  loading={isLoading}
/>
```

## Maintenance Constraints

The source file explicitly defines this component as a finalized baseline. Maintainers should preserve the following constraints:

1. Do not replace the component with a general `PageHeader` or equivalent abstraction.
2. Do not change the default title scale from `h2`.
3. Do not change the default subtitle-row policy from `when-set`.
4. Do not change the default overflow behavior from single-line truncation.
5. Do not alter the image-and-title two-column arrangement or the responsive action-wrap behavior without explicit design approval.
6. Do not remove loading-scope handling, column back-slot handling, or conditional truncation tooltips.
7. Treat additive props as opt-in extensions and preserve their current defaults.
8. If a new design requires different title chrome, create a separate component rather than mutating this one.

## Operational Summary

The Layout Title Block module is the shared, compatibility-sensitive boundary between page-level data and page-level chrome. It delegates domain behavior to callers and shared primitives while enforcing consistent typography, spacing, responsive action placement, loading geometry, and overflow behavior. Its small public surface hides a detailed layout contract, so changes should be evaluated as cross-page UI changes rather than as isolated component refactors.
