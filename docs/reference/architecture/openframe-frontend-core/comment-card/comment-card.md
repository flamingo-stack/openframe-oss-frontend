# Comment Card

The Comment Card module provides a reusable, client-side presentation component for individual comments across vendor reviews, design-document threads, prompt threads, and profile-oriented comment surfaces. It renders a responsive card, comment metadata, optional titles, truncated or full comment content, surface-specific footer content, nested children, loading placeholders, and conditional deletion controls.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend applications. The source file is [comment-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/comment-card.tsx).

## Purpose and Scope

Comment Card standardizes the visual and behavioral contract for a single comment while leaving data retrieval, authorization policy, mutation handling, replies, and surface-specific actions to its caller. This keeps the component useful in several contexts without adding surface-specific branches for every host.

The module is responsible for:

- Rendering a comment header led by either the commenter or the related vendor.
- Formatting the creation timestamp with the shared relative-time utility.
- Rendering optional titles and comment content with responsive overflow handling.
- Supporting compact list tiles and full-body thread reading.
- Showing a delete action only when the caller and comment authorization state permit it.
- Rendering loading states that preserve the loaded card's principal geometry.
- Passing footer content and nested children through to the host surface.
- Preserving list or virtualization markers whose names begin with `data-`.

The module is not responsible for fetching comments, submitting comments, deciding whether a user is a design-document owner or DRI, rendering replies, or implementing a reply composer.

## Architecture Overview

Comment Card is a presentation boundary in the shared frontend library. The consuming application supplies the comment data and callbacks, while the component coordinates shared identity, date, loading, user, vendor, button, icon, and skeleton primitives.

```mermaid
flowchart LR
    Host["Comment Surface"] --> Card["CommentCard"]
    Host --> Footer["Footer and Nested Children"]
    Card --> Auth["useAuth"]
    Card --> Date["formatRelativeTime"]
    Card --> User["UserSummary"]
    Card --> Vendor["VendorDisplayButton"]
    Card --> Loading["Loading Scope and Skeletons"]
    Card --> Button["Button and Trash Icon"]
    Card --> Output["Rendered Comment Tile"]
```

### Library Boundary

The Comment Card implementation is not defined in the OpenFrame OSS Frontend application itself. It is assembled at runtime from the upstream `openframe-frontend-core` package. This distinction matters when debugging behavior or changing the component: visual and interaction changes belong in the upstream library source, while application-specific policy belongs in the consuming surface.

## Component Inventory

### `CommentCardComment`

`CommentCardComment` is the canonical input shape for the card. It contains the required identity, body, and creation timestamp fields, plus optional metadata:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable comment identifier used by delete callbacks and list rendering. |
| `content` | `string` | Comment body. |
| `title` | `string` | Optional one-line title, commonly used by review-style comments. |
| `type` | `pro` or `con` | Optional semantic classification for the host surface. |
| `importance` | `Critical`, `Important`, or `Nice-to-have` | Optional priority metadata for caller-provided footer content. |
| `createdAt` | `string` | Timestamp formatted for display by the shared date utility. |
| `vendor` | object | Optional vendor identity, logo, slug, title, and category. |
| `user` | object | Optional commenter identity, avatar, and MSP preview data. |
| `canDelete` | `boolean` | Optional explicit deletion decision supplied by the caller. |

The card itself does not render `type` or `importance` directly. These fields remain available to footer or surrounding components.

### `CommentCard`

`CommentCard` is the exported rendering component. Its principal props are:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `comment` | `CommentCardComment` | None in loading mode | Data for the loaded card. |
| `loading` | `true` in loading mode | Loaded mode | Requests the skeleton form when no comment is available. |
| `leadWith` | `vendor` or `commenter` | `commenter` | Selects the header identity that leads the tile. |
| `compact` | `boolean` | `false` | Reduces title and body row heights. |
| `fullBody` | `boolean` | `false` | Displays the entire body instead of a fixed three-line tile. |
| `onViewProduct` | `(vendorSlug: string) => void` | None | Receives vendor navigation requests. |
| `onDeleteComment` | `(commentId: string) => void` | None | Receives deletion requests. |
| `footer` | `React.ReactNode` | None | Renders badges, reply counts, or surface actions below the body. |
| `children` | `React.ReactNode` | None | Renders nested replies or a reply composer after the card. |
| `titleRow` | `boolean` | `true` | Controls whether a loading card reserves a title row when no comment exists. |
| `showVendorInfo` | `boolean` | Deprecated | Accepted for compatibility but ignored. `leadWith` replaces it. |
| `data-*` markers | `unknown` | None | Preserves list, loading, and virtualization markers on the card frame. |

The prop union enforces an important invariant: a loaded card has a comment, while a loading card may omit one. This makes the component's loading and loaded paths explicit to TypeScript callers.

### Internal Supporting Components

`CommentDeleteButton` encapsulates the accessible outline icon button used in both loaded and skeleton forms. In the loaded form it invokes the supplied callback. In the skeleton form it is rendered inert and wrapped with hidden semantics so the loading placeholder does not become interactive.

`CommentCardSkeleton` mirrors the card's layout constants and supports the same leading identity, title, body, footer, compact, full-body, and marker behavior. Keeping the skeleton geometry in the same module prevents loading transitions from changing the card's principal dimensions.

## Comment Presentation Modes

The card has two independent presentation decisions: which identity leads the header and whether the body is a list preview or a full thread read.

```mermaid
flowchart TD
    Start["CommentCard receives props"] --> Lead{"Which identity leads?"}
    Lead -->|"vendor"| VendorHeader["Vendor button and timestamp"]
    Lead -->|"commenter"| UserHeader["User summary with avatar and timestamp"]
    VendorHeader --> Body{"Read body in full?"}
    UserHeader --> Body
    Body -->|"no"| Preview["Fixed-height, three-line preview"]
    Body -->|"yes"| Full["Unclamped, whitespace-preserving body"]
    Preview --> Footer["Optional footer and children"]
    Full --> Footer
```

### Vendor-Led Header

When `leadWith` is `vendor` and a vendor is present, the card renders `VendorDisplayButton` followed by the relative creation time. The optional `onViewProduct` callback is passed to the vendor control. If the callback is absent, the card supplies a no-op callback so the vendor control remains renderable.

### Commenter-Led Header

When `leadWith` is `commenter` and a user is present, the card renders `UserSummary` with:

- A compact presentation.
- A 48-pixel avatar size.
- The relative creation time as the subtitle.
- The user's profile picture when available.
- An optional MSP preview containing the MSP name and icon.
- Editing disabled and no authentication providers.

If the selected lead has no corresponding object, the header does not invent fallback identity data.

### Preview Body

The default body is a fixed-height row with a three-line clamp. Long words and long URLs are allowed to break so the card remains within its container. The optional title receives a one-line clamp and ellipsis treatment.

### Full Body

When `fullBody` is enabled, the card removes the fixed body height and line clamp. The content is rendered with preserved whitespace, allowing thread readers to see the complete comment. The loading form uses a typical two-line skeleton as an approximation rather than imposing a fixed loaded height.

## Authorization and Delete Behavior

Deletion is deliberately policy-light. The component evaluates only the rules it can know locally and accepts explicit caller decisions when a surface has richer authorization requirements.

```mermaid
flowchart TD
    DeleteStart["Evaluate deletion"] --> Current{"Authenticated user exists?"}
    Current -->|"no"| Hide["Hide delete action"]
    Current -->|"yes"| Explicit{"comment.canDelete is boolean?"}
    Explicit -->|"yes"| ExplicitResult{"Explicit value is true?"}
    Explicit -->|"no"| Owner{"Current user id matches comment user id?"}
    ExplicitResult -->|"yes"| Show["Render delete action"]
    ExplicitResult -->|"no"| Hide
    Owner -->|"yes"| Show
    Owner -->|"no"| Hide
    Show --> Callback{"onDeleteComment supplied?"}
    Callback -->|"yes"| Invoke["Invoke with comment id"]
    Callback -->|"no"| NoAction["No visible delete control"]
```

The decision order is:

1. No authenticated user means deletion is not available.
2. A boolean `comment.canDelete` always wins, including `false`.
3. Without an explicit decision, the card allows deletion only when the displayed comment user matches the authenticated user's identifier.
4. The button is rendered only when `onDeleteComment` is also supplied.

This allows design-document or other specialized surfaces to calculate ownership, DRI status, permissions, or feature gates outside the card and pass the result through `canDelete`.

## Loading and State Flow

Loading can come from the explicit `loading` prop or from an enclosing loading scope. Both paths render `CommentCardSkeleton` and preserve any nested children. When a real comment is available during a loading-scope transition, the skeleton can use its title to match the loaded card; when no comment exists, `titleRow` controls whether a title placeholder is reserved.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> ExplicitLoading: loading is true
    Loaded --> ScopedLoading: loading scope is active
    ExplicitLoading --> Skeleton: render CommentCardSkeleton
    ScopedLoading --> Skeleton: render CommentCardSkeleton
    Skeleton --> Loaded: loading ends
    Skeleton --> Skeleton: loading remains active
```

The skeleton reproduces these loaded elements:

- The shared card frame, borders, spacing, and overflow behavior.
- Either the vendor-led or commenter-led header.
- The delete button shape when the host can potentially delete.
- The optional title row.
- Either a three-line preview body or a typical full-body line run.
- The static footer supplied by the host during explicit loading.
- `data-*` loading markers generated by the loading-scope helper.

The footer is intentionally passed to the skeleton only for explicit `loading`. In a scope-driven transition, the loaded card's footer is not automatically treated as static loading content.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Surface as Comment Surface
    participant Card as CommentCard
    participant Auth as Auth Context
    participant Utility as Date Utility
    participant Primitive as Shared UI Primitives
    participant User as Viewer

    Surface->>Card: Supply comment, mode, footer, and callbacks
    Card->>Auth: Read current authenticated user
    Card->>Utility: Format createdAt as relative time
    Card->>Primitive: Render vendor or commenter header
    Card->>Primitive: Render body, footer, and optional actions
    User->>Primitive: Select vendor or delete action
    Primitive-->>Card: Emit callback event
    Card-->>Surface: Invoke navigation or deletion callback
```

The component remains synchronous from the host's perspective. It does not perform a network mutation itself. The host receives the event and owns optimistic updates, error handling, refetching, notifications, and reconciliation.

## Layout and Responsive Behavior

The card uses shared utility-class constants for its frame and rows. The header is stacked on narrow widths and becomes a two-sided row at a minimum width of 420 pixels. Header actions align to the start on narrow widths and to the end on wider widths.

Important layout characteristics include:

- Full available width with a maximum width of 100 percent.
- Rounded border and card background styling.
- Hover border transition using the shared accent token.
- Word breaking on both the frame and content region.
- Flexible leading content that may shrink without forcing horizontal overflow.
- A non-wrapping timestamp.
- Footer items that wrap onto multiple lines.
- Compact title and body row heights for dense list surfaces.

```mermaid
flowchart TD
    Frame["Card frame"] --> Header["Responsive header"]
    Header --> Lead["Flexible leading identity"]
    Header --> Actions["Delete actions"]
    Frame --> Content["Content region"]
    Content --> Title["Optional one-line title"]
    Content --> Body["Preview or full body"]
    Content --> Footer["Optional wrapping footer"]
    Frame --> Children["Replies or composer after card"]
```

## Integration Contract

A consuming surface should follow this pattern conceptually:

1. Map its domain comment into `CommentCardComment`.
2. Choose `leadWith` according to the page's information hierarchy.
3. Set `fullBody` for thread reading and leave it disabled for list tiles.
4. Provide `footer` for badges, reply counts, or actions that are not universal to every comment surface.
5. Provide `children` for replies and composer content rather than embedding thread logic in the card.
6. Compute specialized deletion policy outside the component and pass `canDelete` when the default own-comment rule is insufficient.
7. Handle callback effects in the host, including API calls and error states.

The component can therefore be used by a vendor review list, a profile activity surface, or a design-document thread without changing its core API.

## Dependency Relationships

```mermaid
flowchart LR
    Data["CommentCardComment"] --> Card["CommentCard"]
    Card --> Identity["useAuth"]
    Card --> Time["formatRelativeTime"]
    Card --> VendorView["VendorDisplayButton"]
    Card --> UserView["UserSummary"]
    Card --> LoadingView["useLoadingScope and Skeletons"]
    Card --> ActionView["Button and TrashIcon"]
    Surface["Host Surface"] --> Data
    Surface --> Card
    Surface --> Footer["Footer content"]
    Surface --> Replies["Nested replies or composer"]
    Footer --> Card
    Replies --> Card
```

The dependencies are visual and interaction primitives rather than domain services. In particular, `useAuth` supplies only the current user needed for the local ownership fallback; it does not establish the full authorization policy for every surface.

## Accessibility and Interaction Notes

- The delete control has the accessible name `Delete comment`.
- The skeleton card is marked as hidden from assistive technology and its delete control is inert.
- Vendor navigation is delegated to the supplied callback rather than hard-coded to a route.
- Comment body text preserves meaningful whitespace in full-body mode.
- The absence of a user or vendor does not cause fabricated labels or identities to appear.
- The host remains responsible for announcing mutation success or failure and for managing focus after deletion.

## Testing Considerations

Tests for consumers or the upstream component should cover the following behavior matrix:

| Scenario | Expected result |
| --- | --- |
| Loaded commenter-led comment | User summary, avatar data, and relative time are shown. |
| Loaded vendor-led comment | Vendor control and relative time are shown. |
| Missing selected lead data | No fabricated fallback identity is rendered. |
| Default body mode | Body is constrained to a three-line preview. |
| Full-body mode | Body is unclamped and whitespace is preserved. |
| Compact mode | Title and body rows use compact heights. |
| Unauthenticated viewer | Delete control is hidden. |
| Own comment without explicit permission | Delete control is shown when a callback exists. |
| Explicit `canDelete: false` | Delete control is hidden even for the comment owner. |
| Explicit `canDelete: true` | Delete control is available when a callback exists. |
| Loading without comment | Skeleton respects `titleRow`, lead mode, and loading markers. |
| Loading with comment | Skeleton can derive title presence from the comment. |
| Footer and children | Footer remains inside the card and children render after it. |

## Maintenance Guidance

Keep domain policy and server behavior outside Comment Card. Changes to the card should preserve the following boundaries:

- Add universal visual behavior as a prop only when it applies across comment surfaces.
- Prefer `footer` and `children` for surface-specific content instead of adding domain branches.
- Preserve the loaded and skeleton geometry together when changing spacing or typography.
- Keep `canDelete` caller-controlled when authorization requires more than ownership.
- Treat `showVendorInfo` as compatibility-only; use `leadWith` for new integrations.
- Keep source and package changes in `openframe-oss-lib` when modifying the shared implementation.

## Summary

Comment Card is a reusable shared-library view for comment tiles and thread entries. Its small, explicit API separates universal rendering from surface-specific policy: the card owns presentation, loading geometry, identity choice, content layout, and local ownership fallback, while host surfaces own data fetching, authorization decisions, mutations, footers, replies, and navigation effects.
