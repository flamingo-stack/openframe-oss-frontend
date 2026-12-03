# Compact Card Classes And Skeleton

## Purpose

The Compact Card Classes And Skeleton module provides the shared visual contract for small entity cards rendered in the chat shell. It lives in the OpenFrame Frontend Core artifact and is consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The module has two complementary responsibilities:

- **Compact card classes:** centralize the Tailwind class strings that define the loaded card frame, image and icon slots, text metrics, metadata rows, previews, and interactive states.
- **Compact card skeletons:** reproduce those same dimensions while data is loading, with configurable title widths, badges, metadata rows, preview lines, leading slots, and trailing external-link icons.

The implementation is intentionally presentation-oriented. Card-specific content and decorations remain in the individual entity-card components, while this module keeps the shared frame stable across card types.

## Source And Ownership

The module is implemented in the OpenFrame OSS Library rather than directly in this application:

- [Compact Card Classes source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/compact-card-classes.ts)
- [Compact Card Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/compact-card-skeleton.tsx)

The application consumes the library package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The source files import shared library utilities for component sizing, URL safety, class-name composition, loading primitives, and status badges.

## Architecture Overview

The module separates static layout policy from loading-state composition. Loaded cards import class constants and choose whether to render an interactive anchor or a static wrapper. Loading cards use the same spacing and dimensions through `CompactCardSkeleton`; activity-list loading states use `ActivityRowSkeleton`.

```mermaid
flowchart LR
    CardType["Entity Card Type"] --> Classes["Compact Card Classes"]
    CardType --> Loaded["Loaded Card Markup"]
    Classes --> Loaded
    CardType --> Skeleton["Compact Card Skeleton"]
    Classes --> Skeleton
    Skeleton --> Unified["Unified Skeleton Primitives"]
    Skeleton --> Badge["Loading Status Badge"]
    Classes --> Safety["safeHref URL Validation"]
    Safety --> Interactive["Interactive Anchor"]
    Safety --> Static["Static Card Wrapper"]
    Sizes["Component Size Tokens"] --> Classes
```

## Layout Contract

Every standard compact card is built around a 56-by-56 leading slot and a 56-pixel text column. The fixed row heights prevent loaded and loading states from shifting the surrounding chat transcript.

| Area | Shared contract | Purpose |
| --- | --- | --- |
| Outer frame | Full-width card with padding, rounded corners, border, and card background | Establishes the visual container and consistent spacing |
| Leading slot | 56-by-56 square image or icon region | Holds a cover image, logo, or fallback icon |
| Text column | Flexible, minimum-width-zero column with a 56-pixel minimum height | Allows text to truncate without expanding the card unexpectedly |
| Title row | 20-pixel row using semibold 14-pixel typography | Aligns titles and optional status badges |
| Metadata row | 16-pixel row using the `text-h6` metrics | Aligns subtitles, summaries, and metadata fragments |
| Trailing icon slot | 20-pixel, top-aligned slot | Reserves space for an external-link affordance |

The skeleton preserves these measurements rather than approximating them with a generic loading panel. This makes the transition from loading to loaded content visually stable.

## Class Constants

The `compact-card-classes.ts` source is the single source of truth for the shared classes. Its exported constants cover the following groups.

### Outer Frames

- `COMPACT_CARD_OUTER` is the interactive frame. It includes hover and transition styling and is intended for a card with a validated destination.
- `COMPACT_CARD_OUTER_STATIC` is the non-interactive frame. It removes the interactive affordance and uses a default cursor.
- `COMPACT_CARD_SKELETON_OUTER` is the static loading frame. It matches the loaded card's dimensions and border treatment.

The distinction between interactive and static frames is deliberate: a card must not look clickable when its destination is unsafe or unavailable.

### Leading Slots

- `COMPACT_CARD_IMAGE_SLOT` defines the loaded 56-by-56 image container, including overflow clipping, rounded corners, and the card background.
- `COMPACT_CARD_SKELETON_IMAGE_SLOT` defines the corresponding loading slot using the shared thumbnail size and square aspect-ratio tokens.
- `COMPACT_CARD_ICON_SLOT` defines the 56-by-56 fallback region for cards without a cover image.

The skeleton component also accepts `slotClassName` for card types that need a non-standard leading box while retaining the outer card geometry.

### Text And Metadata

- `COMPACT_CARD_TEXT_COL` creates the flexible text column.
- `COMPACT_CARD_TITLE_ROW` fixes the normal title row to 20 pixels.
- `COMPACT_CARD_TITLE_WRAP_ROW` allows titles and badges to wrap when a card has title-adjacent status stamps.
- `COMPACT_CARD_META_ROW_BOX` fixes a single metadata row to 16 pixels.
- `COMPACT_CARD_TITLE_TYPE` supplies the title's typography metrics.
- `COMPACT_CARD_TITLE` adds truncation and primary text color.
- `COMPACT_CARD_PREVIEW` supports a two-line, whitespace-preserving preview.
- `COMPACT_CARD_SUBTITLE`, `COMPACT_CARD_SUMMARY`, and `COMPACT_CARD_META_ROW` provide the standard secondary-text variants.
- `COMPACT_CARD_ROW_FILLER` supplies a non-breaking fallback child when an otherwise empty row still needs to retain its height.
- `COMPACT_CARD_TRAILING_ICON` reserves and aligns an external-link icon.

These constants allow entity-card implementations to vary their content without redefining typography or spacing locally.

## URL Safety And Interaction State

`safeHref` is the boundary between card data and an anchor destination. It returns the original trimmed URL only when it is safe to place in an `href`; otherwise it returns `null`.

Validation proceeds in this order:

1. Reject missing, empty, or whitespace-only values.
2. Reject control, zero-width, and line-separator characters through `UNSAFE_URL_CHARS`.
3. Resolve same-origin paths beginning with `/` through `isSameOriginPath`, rather than accepting them by prefix alone.
4. Accept fragment-only destinations beginning with `#`.
5. Reject scheme-only inputs such as `javascript:` before URL parsing.
6. Resolve other values against a non-network placeholder base URL.
7. Allow only `http:`, `https:`, and `mailto:` schemes.
8. Require a hostname for HTTP and HTTPS URLs.

```mermaid
flowchart TD
    Start["Candidate Card URL"] --> Present{{"Value present?"}}
    Present -->|"No"| Reject["Return null"]
    Present -->|"Yes"| Unsafe{{"Unsafe characters?"}}
    Unsafe -->|"Yes"| Reject
    Unsafe -->|"No"| Path{{"Same-origin path?"}}
    Path -->|"Yes"| ResolvePath["Resolve with isSameOriginPath"]
    ResolvePath --> PathSafe{{"Path safe?"}}
    PathSafe -->|"No"| Reject
    PathSafe -->|"Yes"| Accept["Return trimmed URL"]
    Path -->|"No"| Fragment{{"Fragment-only URL?"}}
    Fragment -->|"Yes"| Accept
    Fragment -->|"No"| Scheme{{"Allowed scheme and valid host?"}}
    Scheme -->|"No"| Reject
    Scheme -->|"Yes"| Accept
```

A caller can use the result to select the corresponding frame:

- A non-null result supports an anchor using `COMPACT_CARD_OUTER`.
- A `null` result requires a non-interactive wrapper using `COMPACT_CARD_OUTER_STATIC`.

This design provides defense in depth for chat-derived references. It does not attempt to normalize or rewrite accepted URLs; it either returns the trimmed input or rejects it.

## Loading Components

### Compact Card Skeleton

`CompactCardSkeleton` renders the loading version of a compact entity card as an aria-hidden `span`. Its configurable inputs are:

| Input | Default | Behavior |
| --- | --- | --- |
| `slot` | `true` | Shows the standard 56-by-56 loading slot when enabled |
| `slotClassName` | Standard skeleton image slot | Replaces the leading slot classes for specialized card layouts |
| `titleWidth` | `w-3/5` | Controls the title bar width |
| `titleBadges` | Empty array | Adds loading status-badge stamps and switches the title row to the wrapping layout |
| `rows` | Two rows, `w-2/5` and `w-11/12` | Controls metadata and summary loading bars |
| `trailingIcon` | `false` | Adds the standard external-link icon slot |
| `className` | Unset | Adds consumer-specific classes to the outer frame |

Each `rows` entry is a `CompactCardSkeletonRow`:

- `width` controls the width class of its text bar.
- `lines` selects a multi-line preview when greater than one; otherwise the row uses the fixed 16-pixel metadata box.
- `after` appends a React node after the bar, such as an avatar or count placeholder, with a small gap when present.

A multi-line row uses `TextLineSkeleton` as a free block, which is appropriate for previews. A one-line row uses `COMPACT_CARD_META_ROW_BOX`, preserving the fixed metadata height.

### Activity Row Skeleton

`ActivityRowSkeleton` covers the separate one-line activity-row shape used by activity cards such as GitHub or Slack rows. It accepts:

- `lead`, which contains the row's leading cells, such as an icon, identifier, or author.
- `trailingWidths`, an array of width classes for fixed cells after the flexible text, such as repository, channel, or date values.
- `className`, for consumer-specific additions to the row wrapper.

The implementation renders the lead, a flexible two-thirds text bar, and one fixed-height loading bar for each trailing cell. This keeps the loading row aligned with the loaded activity-row columns.

```mermaid
flowchart TD
    SkeletonProps["Skeleton Props"] --> CardFrame["Compact Card Skeleton Frame"]
    CardFrame --> Slot["Optional 56px Slot"]
    CardFrame --> Title["Title Bar"]
    Title --> Badges["Optional Loading Badges"]
    CardFrame --> Rows["Configured Rows"]
    Rows --> Fixed["Fixed Metadata Row"]
    Rows --> Preview["Multi-line Preview"]
    CardFrame --> Icon["Optional Trailing Icon"]
```

## Component Interaction

The skeleton module composes existing primitives instead of implementing shimmer or accessibility behavior itself:

- `UnifiedSkeleton` draws the leading slot and activity-row bars.
- `TextLineSkeleton` draws title, metadata, and preview bars.
- `StatusBadge` supplies loading variants for title-adjacent status stamps.
- `ExternalLink` supplies the optional trailing affordance icon.
- `cn` merges base classes with consumer overrides.
- The class module supplies the dimensions and typography that bind these primitives to the loaded card layout.

The loading wrapper is marked `aria-hidden`, because it is decorative state rather than readable content. Loaded cards should provide the meaningful accessible name and destination through their own card markup.

## Usage Guidance

When adding or updating a compact entity card:

1. Use the shared outer, slot, text, row, and typography constants instead of duplicating Tailwind strings.
2. Keep card-specific badges, overlays, and status content inside the card-specific JSX.
3. Call `safeHref` before choosing an anchor wrapper.
4. Use `CompactCardSkeleton` for standard compact cards and configure only the differences from the default shape.
5. Use `lines` greater than one only for content that becomes a real preview block; use one-line rows for fixed metadata.
6. Use `ActivityRowSkeleton` for the separate activity-row layout rather than forcing that layout into the compact-card skeleton.
7. Preserve the 56-by-56 leading slot and fixed row metrics unless the loaded card intentionally uses a documented variant.

## Dependency Boundaries

The module depends on shared library concerns but owns the compact-card composition rules:

| Dependency | Role in this module |
| --- | --- |
| Component-size tokens | Provide the thumbnail size and square media aspect ratio for skeleton slots |
| URL-safety utilities | Validate same-origin paths and reject unsafe URL characters |
| Class-name utility | Merge optional consumer classes without replacing the base contract |
| Unified loading primitives | Render slot, text-line, and activity-row placeholders |
| Status badge component | Render loading title badges |
| Lucide external-link icon | Render the optional trailing navigation affordance |

The module does not own entity data fetching, card-specific routing, chat state, or the visual content of individual entity types. Those concerns remain with their respective consumers.

## Invariants And Maintenance Notes

- Loaded and skeleton outer frames must remain dimensionally compatible.
- The standard leading slot is 56 by 56 pixels in both loaded and loading states.
- Title and metadata row heights are part of the layout contract, not merely cosmetic values.
- Interactive styling must not be applied to a card whose destination failed `safeHref`.
- URL validation must continue to reject unsafe characters before URL parsing.
- New allowed URL schemes require an explicit security review; they should not be added as a convenience.
- Changes to shared class constants affect every compact card in the chat shell and should be reviewed as cross-card visual changes.

## Summary

Compact Card Classes And Skeleton is the shared presentation layer for small chat entity cards. Its class constants establish one stable geometry, `safeHref` determines whether a card can safely behave as a link, and the skeleton components reproduce the same geometry while content is loading. Together they keep card variants visually consistent, prevent unsafe destinations from becoming anchors, and make loading transitions predictable across the chat experience.
