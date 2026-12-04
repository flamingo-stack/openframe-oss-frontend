# Msp Display

The Msp Display module provides a compact, reusable presentation row for a managed service provider (MSP). It renders an MSP logo or generated fallback avatar alongside the MSP name, supports configurable square sizing and custom styling, and exposes a loading state that preserves the final row geometry.

The module is implemented by `MSPDisplay` in the shared OpenFrame frontend core library. The consuming frontend receives the component from the `@flamingo-stack/openframe-frontend-core` dependency.

## Purpose and Scope

Msp Display is a presentation component rather than a data-fetching or business-logic module. Its responsibilities are to:

- Accept an MSP name and optional logo URL.
- Convert the logo URL into a proxied image source through `useProxiedImageUrl`.
- Render a square avatar with the MSP name as its fallback and accessible alternative text.
- Render the name as a truncated heading next to the avatar.
- Replace the display with a matching skeleton while the surrounding loading scope is active.
- Preserve the row layout and requested avatar size during loading.

The component does not load MSP records, validate names, persist state, navigate, or perform mutations.

## Component Location

- **Library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`msp-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/msp-display.tsx)
- **Exported component:** `MSPDisplay`
- **Client boundary:** The source file is marked with `'use client'`, so the component is intended for client-side rendering.

## Architecture Overview

Msp Display is a thin composition layer. It coordinates image URL preparation, loading-scope detection, avatar rendering, text presentation, and class-name composition without owning any remote data or application state.

```mermaid
flowchart TD
    Parent["Parent View"] --> Display["MSPDisplay"]
    Display --> Loading["useLoadingScope"]
    Display --> Proxy["useProxiedImageUrl"]
    Display --> Avatar["SquareAvatar"]
    Display --> Classes["cn"]
    Display --> Name["MSP Name Heading"]
    Loading --> Skeleton["MSPDisplaySkeleton"]
    Skeleton --> AvatarSkeleton["SquareAvatar Loading State"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
```

### Responsibilities by Layer

| Layer | Responsibility | Msp Display Usage |
| --- | --- | --- |
| Consumer | Supplies display data and optional presentation values | Provides `name`, `logoUrl`, `size`, and `className` |
| Msp Display | Chooses the loaded or loading representation | Branches on `useLoadingScope()` |
| Image handling | Produces a usable image source | `useProxiedImageUrl(logoUrl)` |
| Avatar presentation | Displays the logo or fallback | `SquareAvatar` receives the proxied source, fallback, alt text, and size |
| Loading presentation | Mirrors the final row geometry | `MSPDisplaySkeleton` uses a loading avatar and text-line skeleton |
| Styling | Combines stable layout classes with consumer classes | `cn` combines module and caller-provided classes |

## Public API

`MSPDisplay` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | Required | MSP name used for the visible heading, avatar fallback, and avatar alternative text. |
| `logoUrl` | `string \| null` | `undefined` | Optional logo URL. A missing or unusable resolved source causes the avatar fallback to be used. |
| `size` | `number` | `40` | Avatar size in pixels. The same value is used by the loaded avatar and loading avatar. |
| `className` | `string` | `undefined` | Additional classes applied to the outer row in both loaded and loading states. |

The props interface is local to the source file and is not exported separately.

### Example Usage

```tsx
<MSPDisplay
  name="Acme Managed Services"
  logoUrl={organization.logoUrl}
  size={48}
  className="max-w-sm"
/>
```

The example assumes the consumer already has an organization or MSP record. Msp Display itself does not retrieve that record.

## Render States

Msp Display has two primary render states selected by the surrounding loading scope.

### Loaded State

When `useLoadingScope()` is false, the component renders:

1. An outer `div` with the shared row layout and optional consumer classes.
2. A `SquareAvatar` with the proxied logo source when available.
3. The `name` as the avatar fallback and `alt` value.
4. An `h2` containing the name.

The name uses truncation styling so long MSP names do not expand the row indefinitely.

### Loading State

When `useLoadingScope()` is true, the component returns `MSPDisplaySkeleton` instead of the loaded row. The skeleton renders:

- A loading `SquareAvatar` using the requested size.
- A `TextLineSkeleton` in the name position.
- The same row and name-position classes used by the loaded state.
- `aria-hidden` on the skeleton container, keeping placeholder content out of the accessibility tree.

The loading branch returns early, so the loaded avatar and heading are not rendered at the same time as the skeleton.

```mermaid
flowchart TD
    Start["Render MSPDisplay"] --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| LoadingRow["Render MSPDisplaySkeleton"]
    Scope -->|"No"| Resolve["Resolve Proxied Logo URL"]
    Resolve --> LoadedRow["Render MSP Row"]
    LoadingRow --> AvatarPlaceholder["Loading Square Avatar"]
    LoadingRow --> NamePlaceholder["Text Line Skeleton"]
    LoadedRow --> LogoCheck{{"Resolved Logo Source?"}}
    LogoCheck -->|"Yes"| LogoAvatar["Show Logo Avatar"]
    LogoCheck -->|"No"| FallbackAvatar["Show Name Fallback"]
    LogoAvatar --> Heading["Show Truncated MSP Name"]
    FallbackAvatar --> Heading
```

## Layout and Styling

The module defines two shared class constants:

- `MSP_ROW_CLASS`: `flex min-w-0 items-center gap-2`
- `MSP_NAME_CLASS`: `truncate pl-2`

Using the same constants for the loaded row and skeleton ensures that loading content occupies the same horizontal structure as the eventual content. `min-w-0` allows the name to shrink within a flex row, while `truncate` prevents overflow and `gap-2` provides consistent spacing between avatar and name.

The caller's `className` is merged with the row classes through `cn`. Because the same `className` is passed to the loaded and skeleton containers, consumer-level sizing or positioning remains stable during loading.

## Data and Image Flow

The only transformed input is `logoUrl`. The component passes it to `useProxiedImageUrl`, then uses the returned value as the avatar source. If the hook returns a falsy value, the component passes `undefined` to `SquareAvatar` and relies on the `name` fallback.

```mermaid
sequenceDiagram
    participant Parent as Parent View
    participant Display as MSPDisplay
    participant Proxy as Image URL Hook
    participant Avatar as Square Avatar

    Parent->>Display: Provide name and optional logoUrl
    Display->>Proxy: Resolve logoUrl through proxy
    Proxy-->>Display: Return proxied source or empty result
    Display->>Avatar: Pass source, fallback name, alt name, and size
    Avatar-->>Parent: Render logo or fallback avatar
```

## Component Interaction Details

### `useProxiedImageUrl`

`MSPDisplay` calls `useProxiedImageUrl(logoUrl)` on every render. This keeps image URL policy outside the display component and allows the shared image-handling implementation to decide how a source should be represented.

Msp Display only consumes the resulting source. It does not construct proxy URLs, inspect URL origins, or manage image-loading events.

### `useLoadingScope`

`useLoadingScope()` determines whether the component should show its placeholder. The hook supplies the loading decision; Msp Display does not receive a separate `loading` prop.

This means callers control loading through the applicable loading-scope provider or context rather than by changing the component's own API.

### `SquareAvatar`

The loaded state passes the following values to `SquareAvatar`:

- `src={logoSrc || undefined}` to avoid passing an empty source.
- `fallback={name}` to provide a name-based avatar fallback.
- `alt={name}` for accessible image text.
- `sizePx={size}` for the requested square dimension.

The skeleton uses the same avatar component with `loading` and `sizePx={size}`.

### `TextLineSkeleton`

The skeleton uses `TextLineSkeleton` with `type="inherit"`, `as="span"`, and a fixed width class of `w-32`. The skeleton is placed inside the same padded name container used by the loaded heading.

## Process Flow

The runtime behavior can be summarized as follows:

```mermaid
flowchart LR
    Input["MSPDisplay Props"] --> Scope["Read Loading Scope"]
    Scope --> Branch{{"Loading?"}}
    Branch -->|"Yes"| Placeholder["Render Geometry-Matched Skeleton"]
    Branch -->|"No"| Image["Resolve Proxied Image"]
    Image --> Avatar["Render Square Avatar"]
    Avatar --> Fallback["Use Name Fallback When Needed"]
    Fallback --> Title["Render Truncated Name"]
```

## Accessibility and Responsive Behavior

- The avatar receives `alt={name}`, giving the image a meaningful accessible label when a logo is available.
- The name is also rendered as visible text in an `h2` element.
- The loading placeholder is marked `aria-hidden`, preventing skeleton text from being announced as actual MSP content.
- `min-w-0` and `truncate` support constrained layouts by allowing the row to shrink and shortening overflow visually.
- The component does not define breakpoint-specific behavior; responsive sizing and placement can be supplied through `size` and `className`.

## Integration Guidance

Use Msp Display when a view needs a consistent, compact MSP identity row. Supply a stable `name`, pass a logo URL only when one is available, and choose `size` based on the surrounding layout.

For loading behavior, place the component within the loading-scope mechanism used by the consuming view. Do not add a separate loading prop unless the component API is intentionally changed, because the current implementation derives loading from `useLoadingScope()`.

When styling the component from a parent, prefer classes that affect the outer row, width, or placement. The component already owns the avatar-to-name spacing and truncation behavior.

## Operational Characteristics

- **State ownership:** None. Loading is read from shared context; no local state is created.
- **Network behavior:** No network request is issued directly by `MSPDisplay`. Image-source processing is delegated to `useProxiedImageUrl`.
- **Mutation behavior:** None.
- **Navigation behavior:** None.
- **Persistence:** None.
- **Primary dependency:** Shared OpenFrame frontend core UI and image utilities.

## Maintenance Considerations

Changes to the row layout should be applied consistently to both `MSPDisplay` and `MSPDisplaySkeleton`; the shared class constants are intentionally used to keep their geometry aligned. Changes to avatar sizing should preserve the same `size` value in both states. If image proxy behavior changes, update the shared hook rather than duplicating URL logic in this component.

The source component and its supporting primitives are maintained in the OpenFrame OSS Library. Refer to the verified source file for implementation-level changes and the consuming application's dependency configuration for the version used at runtime.
