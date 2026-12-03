# Ui Super User Banner View

The Ui Super User Banner View module provides the cross-tenant context banner shown to a super user when the current screen displays another tenant's data. It is a presentation-only React component supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through that library's pinned preview package.

The component identifies the tenant currently being viewed, optionally names the environment, and presents a loading skeleton while the tenant name is being resolved. The host application remains responsible for deciding whether the banner should be rendered and for supplying the tenant and environment labels.

## Module Scope

The module contains one documented public component contract:

- `SuperUserBannerViewProps`, defined in `super-user-banner-view.tsx`.

The implementation is also the `SuperUserBannerView` React function component. It is marked as a client component and renders a themed `AnnouncementBarView` rather than implementing a separate banner layout.

The source is maintained in the OpenFrame OSS Library:

- [Super User Banner View source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/super-user-banner-view.tsx)

## Architectural Position

This module sits at the presentation layer. It does not retrieve tenant data, inspect the current route, determine the current user, or decide whether a session is a super-user session. Those responsibilities belong to the host application. The component receives already-resolved display values and converts them into a consistent announcement-bar surface.

```mermaid
flowchart LR
    Host["Host application"] -->|"tenantName and optional environmentLabel"| Banner["SuperUserBannerView"]
    Host -->|"super-user visibility decision"| Banner
    Banner -->|"shared bar layout"| Announcement["AnnouncementBarView"]
    Banner -->|"loading state"| Skeleton["TextLineSkeleton"]
    Banner -->|"environment presentation"| Tag["Tag"]
    Banner -->|"warning affordance"| Icon["AlertTriangleIcon"]
    Announcement --> Surface["Tenant context banner"]
    Skeleton --> Surface
    Tag --> Surface
    Icon --> Surface
```

## Component Responsibilities

### Host Application Responsibilities

The host application must:

- Render the component only for a super-user session viewing a tenant other than the super user's own tenant.
- Pass the tenant whose data is currently on screen, not the tenant associated with the super-user session or a `/me` response.
- Supply an environment label when the host has a meaningful environment to name.
- Set `loading` while the tenant name is still being read, if the loading scope alone does not represent the complete loading state.
- Decide how the banner participates in the surrounding page layout.

### Ui Super User Banner View Responsibilities

The component:

- Establishes the warning-oriented visual treatment.
- Shows an alert-triangle icon at the beginning of the strip.
- Renders the fixed role text `Super user access:` in the error color.
- Shows the tenant name in primary text when loading is complete.
- Replaces the tenant name with an inline text skeleton while loading.
- Optionally appends an uppercase critical `Tag` for the environment.
- Delegates layout, truncation, and touch-width behavior to `AnnouncementBarView`.
- Merges caller-provided classes with the component's base classes through `cn`.

## Public Contract

The public contract is intentionally small and props-only:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `tenantName` | `string` | Yes | Name of the tenant whose data is currently visible. It must not be the super tenant that owns the session. |
| `environmentLabel` | `string` | No | Label for the current environment, such as `Production environment`. If omitted, no trailing environment chip is rendered. |
| `loading` | `boolean` | No | Indicates that the tenant name is still being read. The banner remains visible, but the tenant name is represented by a skeleton. |
| `className` | `string` | No | Additional classes merged with the banner's base styling. |

The source-level declaration is the `SuperUserBannerViewProps` interface. No callback, navigation target, data-fetching function, or state setter is part of the contract.

## Rendering Structure

The rendered structure is organized around the shared announcement-bar slots:

```mermaid
flowchart TD
    Root["AnnouncementBarView"] --> Start["Start adornment"]
    Root --> Title["Title slot"]
    Root --> End["End adornment"]
    Start --> Warning["AlertTriangleIcon"]
    Title --> Role["Super user access:"]
    Title --> Tenant["Tenant name or loading skeleton"]
    End --> Chip["Critical environment Tag"]
```

### Start Adornment

The start slot contains `AlertTriangleIcon` with a size of `size-6`, no shrinking, the error text color, and `aria-hidden="true"`. The icon is decorative because the adjacent text communicates the warning context.

### Title Slot

The title is a paragraph with:

- No bottom margin.
- Minimum width zero so it can shrink within the bar.
- A maximum width of the available space.
- Truncation for long tenant names.
- The `text-h4` typography style.

The role prefix is always shown as `Super user access: ` and uses the error color. The tenant name follows in primary text. Because the title is truncated as one unit, long names do not force the environment chip outside the intended bar layout.

### End Adornment

When `environmentLabel` is truthy, the component renders a `Tag` with:

- `critical` variant.
- The supplied label.
- Uppercase styling.
- `max-md:hidden`, keeping the chip hidden below the medium breakpoint.

If the label is absent, `endAdornment` is `undefined` and the strip ends after the title content.

## Loading Behavior

The effective loading state is calculated as follows:

```text
loading = useLoadingScope() || Boolean(loadingProp)
```

This produces one loading switch for the tenant-name display:

1. The banner frame is rendered immediately.
2. The warning icon and static role text remain visible.
3. The tenant name is replaced by `TextLineSkeleton` when the effective state is loading.
4. The skeleton is rendered as an inline element with inherited typography, an inline-flex display, a width of `w-32`, and bottom alignment.
5. The tenant name is rendered after both the loading scope and the explicit `loading` prop indicate that loading has ended.

The loading state does not remove the banner or replace the entire announcement bar. This preserves the user's awareness that they are viewing another tenant while the tenant identity is being resolved.

```mermaid
flowchart TD
    Input["Render component"] --> Scope["Read useLoadingScope()"]
    Input --> Prop["Read loading prop"]
    Scope --> Combine["Combine with Boolean loading prop"]
    Prop --> Combine
    Combine --> Decision{"Effective loading?"}
    Decision -->|"Yes"| BarSkeleton["Render banner with tenant skeleton"]
    Decision -->|"No"| BarName["Render banner with tenantName"]
    BarSkeleton --> Stable["Keep warning role and layout visible"]
    BarName --> Stable
```

## Visual Treatment

The base banner classes establish the component's semantic surface:

- `shrink-0` prevents the strip from collapsing in a flex layout.
- `border-b border-ods-error` adds an error-colored lower rule.
- `bg-ods-error-secondary` supplies the secondary error background.
- `text-ods-text-primary` establishes primary text color for the tenant name.

The content classes apply spacing and alignment:

- `gap-[var(--spacing-system-s)]` separates the icon, title, and optional chip.
- `py-[var(--spacing-system-m)]` provides vertical rhythm.
- `pl-[var(--spacing-system-m)]` offsets content from the leading edge.

The `className` prop is merged with these classes. Consumers can extend or override styling according to the host layout, but should preserve sufficient contrast and the warning semantics of the base surface.

## Responsive Behavior

The environment chip is intentionally hidden below the medium breakpoint. The implementation comment explains the design rationale: on narrower screens, the chip could consume the width needed by the tenant name. The tenant identity is the primary purpose of the strip, so the chip yields first on small screens.

The tenant title remains subject to the shared announcement bar's one-line truncation and touch-width behavior. These behaviors are inherited from `AnnouncementBarView`, rather than duplicated in `SuperUserBannerView`.

```mermaid
flowchart LR
    Viewport["Viewport width"] --> Breakpoint{"At least md?"}
    Breakpoint -->|"Yes"| Full["Show tenant name and environment chip when supplied"]
    Breakpoint -->|"No"| Compact["Prioritize tenant name and hide environment chip"]
    Full --> Shared["AnnouncementBarView layout rules"]
    Compact --> Shared
```

## Dependency Relationships

The component imports the following implementation dependencies from the OpenFrame OSS Library:

| Dependency | Role in this module |
| --- | --- |
| `cn` | Merges the component's fixed classes with `className`. |
| `AlertTriangleIcon` | Provides the decorative warning icon. |
| `TextLineSkeleton` | Represents the unresolved tenant name without removing the banner. |
| `AnnouncementBarView` | Supplies the shared announcement-bar shell, slots, truncation, and responsive behavior. |
| `useLoadingScope` | Contributes ambient loading state to the effective loading switch. |
| `Tag` | Presents the optional environment label as a critical chip. |

The dependency graph is presentation-only: no API client, GraphQL query, NATS subscription, router, authentication provider, or tenant store is imported by this module.

```mermaid
flowchart TD
    Banner["SuperUserBannerView"] --> Utility["cn"]
    Banner --> WarningIcon["AlertTriangleIcon"]
    Banner --> LoadingBar["TextLineSkeleton"]
    Banner --> BarShell["AnnouncementBarView"]
    Banner --> LoadingScope["useLoadingScope"]
    Banner --> EnvironmentChip["Tag"]
```

## Runtime Flow

The normal runtime flow is:

1. The host determines that the current authenticated user is a super user.
2. The host determines that the current screen is scoped to another tenant.
3. The host passes the current tenant name and, when applicable, the environment label.
4. `SuperUserBannerView` combines ambient loading state with the explicit `loading` prop.
5. `AnnouncementBarView` receives the slots and visual classes.
6. The title displays either the tenant name or the inline skeleton.
7. The environment chip is rendered only when a label exists and the viewport is at least medium width.
8. The host updates `tenantName` or loading state as tenant context changes.

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Banner as SuperUserBannerView
    participant Scope as Loading scope
    participant Bar as AnnouncementBarView
    participant User as Operator
    Host->>Banner: Render tenant context props
    Banner->>Scope: Read ambient loading state
    Scope-->>Banner: Loading state
    Banner->>Bar: Render warning strip and slots
    Bar-->>User: Show tenant skeleton or tenant name
    Host->>Banner: Update tenantName or loading
    Banner->>Bar: Re-render tenant context
    Bar-->>User: Show current tenant context
```

## Usage Guidance

A host should treat the component as a context indicator, not as a tenant switcher or authorization control. A representative integration shape is:

```tsx
<SuperUserBannerView
  tenantName={currentTenant.name}
  environmentLabel={currentEnvironmentLabel}
  loading={isTenantLoading}
/>
```

The example assumes that `currentTenant`, `currentEnvironmentLabel`, and `isTenantLoading` are host-owned values. The component itself does not define or fetch them.

### Tenant Identity Rules

Use the tenant currently represented by the page data. Do not pass the super tenant associated with the session merely because it is available from authentication state. The banner's safety value depends on making the viewed tenant explicit.

### Environment Label Rules

Provide an environment label only when the host can name the environment accurately. Omitting the label is supported and results in a banner without a trailing chip.

### Loading Rules

Keep `loading` true while the tenant identity is unresolved. Do not hide the entire banner during this interval; the persistent warning context is intentional.

### Styling Rules

Use `className` for layout integration, such as positioning within a page shell. Avoid removing the error-colored rule, warning icon, or sufficient text contrast unless the host has an equivalent accessible treatment.

## Accessibility Considerations

- The warning icon is marked `aria-hidden="true"` so it does not create redundant assistive-technology output.
- The role text is rendered as visible text rather than relying on color or the icon alone.
- The tenant name remains text content and is truncated visually when necessary.
- The loading skeleton occupies the tenant-name position while static context remains available.
- The environment chip is supplementary and is hidden on smaller screens to preserve the primary tenant context.

The component does not add interactive controls, focus management, announcements, or keyboard handlers. Any accessible tenant switching or navigation behavior must be implemented by the host application separately.

## Testing Considerations

Tests for an integration using this module should cover:

- Rendering the supplied tenant name after loading completes.
- Rendering the skeleton while `loading` is true.
- Rendering the skeleton when the ambient loading scope is active.
- Rendering the environment chip when `environmentLabel` is supplied.
- Omitting the chip when `environmentLabel` is absent or empty.
- Applying the caller's `className`.
- Preserving the warning role text and decorative icon.
- Verifying that the host passes the viewed tenant rather than the session's super tenant.
- Verifying responsive behavior at the medium breakpoint if visual regression testing is available.

Because the component is props-only and has no data-fetching side effects, most tests can remain focused on rendered output and host-provided state transitions.

## Package And Ownership

The module is implemented in the OpenFrame OSS Library and is consumed by this repository through `@flamingo-stack/openframe-frontend-core`. The repository ecosystem records the dependency at preview version `0.0.977`.

This frontend repository does not own the component source. Changes to the banner's shared implementation, props contract, or library-level styling should be coordinated in the library source linked above, followed by updating the consuming package version when appropriate.

## Summary

Ui Super User Banner View is a small, reusable presentation boundary for cross-tenant super-user context. It makes the viewed tenant prominent, preserves that context during tenant-name loading, optionally identifies the environment, and reuses the shared announcement-bar primitives for consistent layout and responsive behavior. The host application owns visibility and data selection; the component owns rendering and visual semantics.
