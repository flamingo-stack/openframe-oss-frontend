# Compact Card Classes Utils

## Overview

The Compact Card Classes Utils module is a presentation and safety utility set from the OpenFrame Frontend Core artifact. It standardizes the compact card treatment used by chat-inline cards while keeping card-specific content independent from the shared chat shell.

The module has three responsibilities:

- Define the shared Tailwind class vocabulary for loaded cards, static cards, skeletons, image and icon slots, text rows, metadata, previews, and trailing actions.
- Validate URLs before a compact card places them in an anchor `href` through `safeHref`.
- Provide the surrounding filter and interactive-card primitives used by the same compact-card presentation area: option searching, filter-pill rows, and configurable hover behavior.

The implementation is supplied by `@flamingo-stack/openframe-frontend-core` version `0.0.1124` through the package preview registry. The source is maintained in the [OpenFrame OSS Library compact-card classes source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/compact-card-classes.ts).

## Scope and Composition

The module tree identifies five source areas that participate in this documentation scope:

| Area | Primary role | Source |
| --- | --- | --- |
| Compact card classes | Shared card geometry, typography, slots, and URL validation | [compact-card-classes.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/compact-card-classes.ts) |
| Filter option search | Prefix-based, word-aware option matching while preserving selected options | [filter-option-search.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-option-search.ts) |
| Filter pill row frame | Layout shell for a filter label, horizontally scrollable options, and count | [filter-pill-row-frame.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-pill-row-frame.tsx) |
| Filter pill row | State-aware filter options and loading skeleton behavior | [filter-pill-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-pill-row.tsx) |
| Interactive card | Reusable clickable card behavior with default or custom hover accents | [interactive-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/interactive-card.tsx) |

The compact-card class constants are the core of this module. The filter and interactive-card components are complementary UI primitives exposed alongside that presentation vocabulary; they do not alter URL validation or compact-card sizing.

## Architecture Overview

```mermaid
flowchart LR
    ChatCard["Chat inline card"] --> CardFrame["Compact card class constants"]
    CardFrame --> Loaded["Loaded or static frame"]
    CardFrame --> Slots["Image and icon slots"]
    CardFrame --> Text["Title, metadata, and preview rows"]
    CardFrame --> Safe["safeHref URL validation"]
    Safe --> Anchor["Safe anchor href"]
    Safe --> Static["Non interactive card"]
    FilterSearch["Filter option search"] --> FilterRow["Filter pill row"]
    FilterFrame["Filter pill row frame"] --> FilterRow
    FilterRow --> FilterOptions["Scrollable filter options"]
    Interactive["Interactive card"] --> Hover["Clickable hover behavior"]
```

## Compact Card Layout Contract

A compact card is designed around a fixed 56 by 56 pixel visual slot and a text column of matching minimum height. Keeping these dimensions constant prevents cards from shifting as images, icons, labels, or asynchronous data arrive.

### Outer Frames

- `COMPACT_CARD_OUTER` is the interactive loaded frame. It uses an anchor-oriented visual treatment, border transition, and hover affordance.
- `COMPACT_CARD_OUTER_STATIC` is the non-interactive loaded frame. It removes the hover affordance and uses a default cursor.
- `COMPACT_CARD_SKELETON_OUTER` preserves the loaded card dimensions while content is unavailable.

The caller should select the interactive frame only after `safeHref` returns a usable URL. A rejected URL should result in the static frame rather than a clickable element with an unsafe destination.

### Media and Icon Slots

- `COMPACT_CARD_IMAGE_SLOT` is the loaded 56 by 56 image container. It is positioned, clipped, rounded, and given the standard background surface.
- `COMPACT_CARD_ICON_SLOT` is the equivalent 56 by 56 container for cards without cover art. It centers an icon and applies the accent color.
- The source file also defines a skeleton image slot using shared `TILE_SIZE` and `MEDIA_ASPECT` tokens. This keeps placeholder geometry tied to the design-system sizing primitives instead of duplicating dimensions.

### Text and Metadata Rows

The text column uses `COMPACT_CARD_TEXT_COL` and has a minimum height matching the media slot. Its child constants establish a stable vertical rhythm:

- `COMPACT_CARD_TITLE_ROW` reserves a 20 pixel title line.
- `COMPACT_CARD_META_ROW_BOX` reserves a 16 pixel subtitle or summary line.
- `COMPACT_CARD_TITLE_TYPE` supplies the shared bold 14 pixel title metrics.
- `COMPACT_CARD_TITLE` adds truncation and primary text color.
- `COMPACT_CARD_TITLE_WRAP_ROW` supports titles followed by badges when a fixed single-line title row is not appropriate.
- `COMPACT_CARD_PREVIEW` provides a two-line preview with preserved whitespace and word breaking.
- `COMPACT_CARD_SUBTITLE` and `COMPACT_CARD_SUMMARY` provide the standard secondary text styles; summary text is reduced to 80 percent opacity.
- `COMPACT_CARD_META_ROW` supports multiple metadata fragments separated by a consistent gap.
- `COMPACT_CARD_ROW_FILLER` is a non-breaking-space fallback that preserves row height when a metadata value is absent.
- `COMPACT_CARD_TRAILING_ICON` reserves a top-aligned 20 pixel slot for an external-link or similar trailing icon.

Card-specific decorations such as status badges, play overlays, and numbered pills belong inside the card content. They should not change the shared outer frame or slot geometry.

## URL Safety with `safeHref`

`safeHref(url)` returns either the original trimmed URL or `null`. It is intended to be the final gate before a compact card chooses an anchor wrapper.

### Accepted Inputs

- Absolute `http:` and `https:` URLs with a hostname.
- `mailto:` URLs.
- Same-origin paths beginning with `/`, provided `isSameOriginPath` resolves them as valid same-origin paths.
- Hash-only references beginning with `#`.

The function returns the original trimmed string rather than rebuilding it. This preserves the caller's URL representation after validation while still removing surrounding whitespace.

### Rejected Inputs

The function rejects:

- Nullish, empty, or whitespace-only values.
- Control characters, zero-width characters, and line-separator characters matched by `UNSAFE_URL_CHARS`.
- Paths that are not accepted by `isSameOriginPath`.
- Bare scheme-only strings such as `https:`.
- Schemes other than `http:`, `https:`, and `mailto:`.
- HTTP and HTTPS values that do not resolve to a hostname.
- Values that cause URL parsing to throw.

The parser uses `https://_safehref_base.invalid` as a base for relative parsing. This allows the function to inspect protocol and hostname consistently without treating an arbitrary external origin as trusted.

### URL Validation Flow

```mermaid
flowchart TD
    Input["Candidate URL"] --> Present{{"Value present?"}}
    Present -->|"No"| Reject["Return null"]
    Present -->|"Yes"| Unsafe{{"Unsafe characters?"}}
    Unsafe -->|"Yes"| Reject
    Unsafe -->|"No"| Trim["Trim whitespace"]
    Trim --> Empty{{"Empty after trim?"}}
    Empty -->|"Yes"| Reject
    Empty -->|"No"| Path{{"Starts with slash?"}}
    Path -->|"Yes"| SameOrigin["Resolve same-origin path"]
    SameOrigin -->|"Valid"| Accept["Return trimmed URL"]
    SameOrigin -->|"Invalid"| Reject
    Path -->|"No"| Hash{{"Starts with hash?"}}
    Hash -->|"Yes"| Accept
    Hash -->|"No"| Parse["Parse with safe base URL"]
    Parse --> Protocol{{"Allowed protocol and host?"}}
    Protocol -->|"Yes"| Accept
    Protocol -->|"No or parse error"| Reject
```

## Filter Option Search

The `searchFilterOptions` utility implements the shared search behavior for filter option lists. It tokenizes labels and queries into lower-case runs of Unicode letters and digits, then applies prefix matching by word.

For each query word, at least one label word must begin with that query word. Therefore, a partial beginning such as `edi` matches `Ticket edited`, while a substring that starts in the middle of a word does not. A query containing no searchable words matches every option.

Selected options are always retained when a non-empty query is active. This prevents a selected value from disappearing from the list while the person is searching for another option.

```mermaid
flowchart LR
    Options["All filter options"] --> Tokenize["Tokenize labels and query"]
    Query["Search query"] --> Tokenize
    Tokenize --> Match["Every query word prefixes a label word"]
    Match --> Preserve["Always preserve selected IDs"]
    Preserve --> Results["Visible filter options"]
```

## Filter Pill Rows

### `FilterPillRowFrame`

`FilterPillRowFrame` is the structural shell. In its normal mode it keeps the label, option line, and optional count aligned in one row. The option region scrolls horizontally and uses an edge fade to signal additional content. The selected option is passed to `useScrollSelectedIntoView` so changes remain visible.

The frame supports three layout modes:

- Default framed mode, with a bordered card surface.
- `custom` mode, where caller-provided content such as a select or date range is laid out directly and is not clipped into the scrolling option line.
- `bare` mode, where the row has no frame of its own because the surrounding page already frames its content.

When the row is inert, the frame exposes both `aria-hidden` and the HTML `inert` state. This is used by loading presentations so a skeleton row is visible without behaving as an interactive filter.

### `FilterPillRow`

`FilterPillRow` adds the option model and state transitions around the frame:

- `FilterPillRowOption` describes a value, label, optional count, and optional icon.
- `FilterPillRowAppearance` controls bare layout, an explanatory label hint, and pill size.
- `FilterPillRowProps` carries the selected value, change callback, options, count presentation, loading flags, and optional custom content.

A loading row maintains layout stability. Static options can remain real, while unread facet options become skeleton pills. Counts render a placeholder bar until available, so the row does not widen when data arrives.

## Interactive Cards

`InteractiveCard` is a client-side base component for cards whose click and hover behavior should be consistent. It derives clickability from `onClick` unless `clickable` is explicitly supplied.

With clickability enabled, it applies a pointer cursor, group behavior, transition styling, and a default accent-border hover state. When `hoverAccentColor` is supplied, mouse-enter and mouse-leave handlers temporarily update the card border, `h3` titles, and primary text elements. Button text is excluded from the primary-text update so actions retain their own visual treatment.

The component forwards a ref to its outer `div` and accepts normal `HTMLAttributes<HTMLDivElement>` in addition to its card-specific props. It is appropriate for independently clickable card surfaces; it is not a replacement for the anchor decision performed by `safeHref` for compact chat cards.

## End-to-End Presentation Flow

```mermaid
sequenceDiagram
    participant Data as "Card data"
    participant Guard as "safeHref"
    participant Frame as "Compact card frame"
    participant Content as "Card-specific content"
    participant User as "User"

    Data->>Guard: Candidate destination
    Guard-->>Frame: Safe URL or null
    Frame->>Content: Render shared slots and rows
    Content-->>Frame: Image, icon, title, metadata, preview
    Frame-->>User: Interactive or static card
    User->>Frame: Click or hover
    Frame-->>User: Navigate or show affordance
```

## Integration Guidance

1. Validate the destination with `safeHref` before selecting an anchor-based compact-card frame.
2. Use the shared outer frame and slot constants together so loaded and skeleton states have identical geometry.
3. Keep card-specific badges and overlays inside the content area rather than changing the shared frame.
4. Use `searchFilterOptions` for filter lists that must behave consistently across dropdown and sheet presentations.
5. Use `FilterPillRow` for standard option pills and `FilterPillRowFrame` when the caller needs custom option content.
6. Prefer `InteractiveCard` for general clickable card surfaces, but preserve semantic anchors for navigational compact cards.
7. Keep loading rows inert and preserve placeholder dimensions until their data is available.

## Dependency Boundaries

The compact-card implementation depends on design-system sizing tokens and URL-safety helpers from the same OpenFrame Frontend Core artifact. The filter row depends on the filter-pill, loading-scope, typography, info-hint, and selected-option scrolling primitives. `InteractiveCard` depends on the shared class-name composition utility.

These dependencies are implementation details of the consumed artifact. This repository consumes the published frontend-core package rather than redefining these utilities locally.

## Source and Version Provenance

- Consumed npm artifact: `@flamingo-stack/openframe-frontend-core`.
- Pinned package preview: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.
- Source repository: [flamingo-stack/openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib).
- Source revision used by the component headers: `cd31c6ba7e8df90494b24b217e489cac942e3e3d`.
