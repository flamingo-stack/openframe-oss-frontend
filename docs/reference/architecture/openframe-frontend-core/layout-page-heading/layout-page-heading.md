# Layout Page Heading

The Layout Page Heading module provides the shared heading primitives used to introduce pages, heroes, and sections in the OpenFrame frontend. It centralizes heading typography, semantic heading levels, sentence-mark accents, eyebrow labels, supporting copy, optional actions, multi-line titles, and loading placeholders.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [`page-heading.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-heading.tsx).

## Module Scope

Layout Page Heading owns the visual and semantic heading block only. The caller remains responsible for page containers, outer margins, surrounding sections, routing, data fetching, loading-state selection, and page-level actions.

The module exposes two complementary APIs:

- `PageHeading` is a compact page-title primitive with an optional description.
- `SectionHeading` is a structured heading block for page heroes and content sections, with an eyebrow, title, punctuation, introduction, action slot, platform-aware accents, and loading support.

Supporting utilities and types cover multi-line titles, accent-color resolution, and consistent loading forms.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Application Page or Section"] --> PageHeading["PageHeading"]
    Consumer --> SectionHeading["SectionHeading"]
    Consumer --> HeadingLines["HeadingLines"]
    PageHeading --> PageTitle["PageTitle from Page Picture"]
    SectionHeading --> PageTitle
    SectionHeading --> Skeleton["SectionHeadingSkeleton"]
    Skeleton --> UnifiedSkeleton["Unified Skeleton Primitives"]
    PageHeading --> AccentMarks["accentSentenceMarks"]
    SectionHeading --> AccentMarks
    AccentMarks --> AccentClass["headingAccentClass"]
    AccentClass --> PlatformIdentity["Platform Identity Utilities"]
```

The module is a presentation layer. It does not fetch heading data or infer loading state from a global scope. A host passes the `loading` prop after combining its own loading-scope state with any local loading condition.

## Component Inventory

| Component or symbol | Role |
| --- | --- |
| `PageHeading` | Renders a canonical page title as `h1` by default, or `h2`, with optional description text. |
| `PageHeadingProps` | Defines title content, heading level, description, and class overrides for `PageHeading`. |
| `SectionHeading` | Renders an eyebrow, heading, introduction, and optional action for a page hero or section. |
| `SectionHeadingProps` | Defines the structured heading API, including semantic level, accent brand, tone, and loading shape. |
| `SectionEyebrow` | Renders the shared small uppercase label above a heading. |
| `HeadingLines` | Renders each title line separately while preserving a whitespace character before every line break. |
| `HeadingLinesProps` | Defines the children used as the ordered lines of a multi-line title. |
| `headingAccentClass` | Resolves the ODS text class for the default or secondary accent of a platform. |
| `accentSentenceMarks` | Recursively accents sentence-ending punctuation in strings, arrays, and React elements. |
| `HeadingAccentTone` | Restricts accent selection to `accent` or `secondary`. |
| `PAGE_HEADING_CLASS` | Canonical page-title class: `text-h1 text-ods-text-primary`. |
| `SECTION_HEADING_CLASS` | Canonical section-title class: `text-h2 text-ods-text-primary`. |

## `PageHeading`

`PageHeading` is the simplest entry point when a page needs one canonical title and optional supporting copy. It renders `h1` by default, which supports the rule that a page should have one primary page title. Passing `as="h2"` supports a page that already owns an `h1`, such as a featured item or hero above a secondary title.

### Rendering Model

```mermaid
flowchart LR
    Props["PageHeading Props"] --> Level{"as is h1?"}
    Level -->|"yes"| PageTitle["PageTitle wrapper"]
    Level -->|"no"| HeadingTag["h2"]
    PageTitle --> Heading["Canonical heading classes"]
    HeadingTag --> Heading
    Heading --> Marking["Accent sentence marks"]
    Props --> Description{"Description is non-empty?"}
    Description -->|"yes"| Paragraph["Description paragraph"]
    Description -->|"no"| NoParagraph["No paragraph"]
```

### Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | Heading content. Plain text and nodes such as highlighted spans are supported. |
| `as` | `h1 \| h2` | `h1` | Selects the semantic heading level. The `h1` path uses `PageTitle`; the `h2` path renders an `h2`. |
| `description` | `ReactNode` | None | Supporting copy rendered below the heading when it is not `null`, `undefined`, an empty string, or a boolean. |
| `className` | `string` | None | Additional classes merged onto the canonical heading classes. |
| `descriptionClassName` | `string` | None | Additional classes merged onto the default description classes. |

The default description uses a responsive body size, secondary text color, a maximum width of 640 pixels, and spacing below the title. An empty or boolean description is intentionally omitted so conditional expressions do not create an empty paragraph or an unintended vertical gap.

### Example Usage

```tsx
<PageHeading
  description="Review device health, ownership, and recent activity from one place."
>
  Devices.
</PageHeading>
```

For a secondary title on a page that already has its primary title:

```tsx
<PageHeading as="h2" description="Choose the customer workspace to open.">
  Customer workspaces.
</PageHeading>
```

## `SectionHeading`

`SectionHeading` composes the heading patterns used by page heroes and content sections. Its layout changes with `level`:

- `level="page"` uses the page-title token and renders the semantic page title through `PageTitle`.
- `level="section"` uses the section-title token and renders an `h2`.

The default level is `section`.

### Section Structure

```mermaid
flowchart TD
    Section["SectionHeading"] --> Eyebrow["Optional SectionEyebrow"]
    Section --> Title["Page title or section title"]
    Title --> Marks["Accent sentence marks"]
    Title --> Punctuation["Optional closing punctuation"]
    Section --> Intro["Optional introduction"]
    Section --> Action["Optional trailing action"]
    Eyebrow -->|"page level"| SameHeading["Part of the page heading name"]
    Eyebrow -->|"section level"| SeparateLabel["Separate label beside h2"]
```

For a page-level heading, the eyebrow and title are placed inside the same semantic heading element. The eyebrow uses a `contents` class so it contributes to the accessible heading name without introducing an extra layout box. A whitespace character is inserted between the eyebrow and title so assistive technologies and text consumers read two words rather than one concatenated word.

For a section-level heading, the eyebrow is a separate visual label and the `h2` accessible name is the title alone.

### Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `eyebrow` | `ReactNode` | None | Small label above the title. It uses the selected platform accent and shared eyebrow typography. |
| `title` | `ReactNode` | Required | Main heading content. Nodes may contain highlighted portions. |
| `punctuation` | `string \| null` | `.` | Accent-colored closing punctuation. Use `null` to render none. |
| `intro` | `ReactNode` | None | Supporting content beneath the title. |
| `action` | `ReactNode` | None | Content aligned to the far end of the heading row, such as a “See all” link. |
| `level` | `page \| section` | `section` | Selects page-hero or section semantics and typography. |
| `presentational` | `boolean` | `false` | Replaces the heading element with a `div`, useful when the real heading is rendered elsewhere during loading. |
| `platform` | `string \| null` | Current platform accent | Names another product whose brand color should be used for the eyebrow and punctuation. |
| `tone` | `accent \| secondary` | `accent` | Selects the platform's primary or secondary brand color. |
| `className` | `string` | None | Additional classes on the outer wrapper. |
| `loading` | `boolean \| LoadingShape` | None | Renders the heading skeleton instead of loaded heading content. |

### Example Usage

```tsx
<SectionHeading
  level="page"
  eyebrow="Endpoint management software"
  title="Manage every device"
  intro="Monitor, secure, and support customer endpoints from one workspace."
  action={<a href="/devices">See all devices</a>}
/>
```

A section heading can use a different product brand and its secondary color:

```tsx
<SectionHeading
  eyebrow="OpenFrame automation"
  title="Work smarter"
  punctuation="!"
  platform="openframe"
  tone="secondary"
  intro="Bring repeatable technician workflows into the same operating surface."
/>
```

The exact platform identifier must be one recognized by the platform identity utility. Unknown identifiers should not be introduced without updating that shared brand configuration.

## Accent Processing

`accentSentenceMarks` applies the selected accent color to sentence-ending punctuation. It recognizes one or more consecutive periods, colons, question marks, or exclamation marks when followed by whitespace or the end of a string. This makes punctuation consistent across page headings, section headings, and hand-composed heading nodes.

The traversal is recursive:

1. Strings are split into ordinary text and sentence marks.
2. Sentence-mark fragments are wrapped in an accent-colored span.
3. Arrays are mapped child by child.
4. Valid React elements are cloned while their children are processed recursively.
5. Other React node types are returned unchanged.

The implementation intentionally avoids treating punctuation inside values such as `$6.7M` or `v1.5.0` as sentence-ending punctuation. A string containing only punctuation is preserved as-is because it may already be wrapped in a caller-selected color.

```mermaid
flowchart TD
    Input["Heading ReactNode"] --> Kind{"Node kind"}
    Kind -->|"string"| Split["Split sentence marks"]
    Kind -->|"array"| Map["Process each child"]
    Kind -->|"React element"| Clone["Clone and process children"]
    Kind -->|"other"| Keep["Return unchanged"]
    Split --> Mark["Wrap qualifying marks in accent span"]
    Map --> Output["Processed heading node"]
    Clone --> Output
    Mark --> Output
    Keep --> Output
```

`headingAccentClass` chooses `text-ods-accent` when no platform is supplied. When a platform is supplied, it delegates to the shared platform identity mapping and returns either its accent or secondary text class. This keeps brand-color selection in one place rather than duplicating color rules in heading components.

## Multi-Line Titles With `HeadingLines`

`HeadingLines` is the required pattern for titles that must appear on multiple lines. Each child represents one line. Between lines, the component emits a whitespace character followed by a line break. The whitespace is visually insignificant at the end of a line but preserves word separation in extracted text, search-engine text, screen-reader output, and link previews.

```tsx
<SectionHeading
  level="page"
  title={
    <HeadingLines>
      <span>Support customers</span>
      <span>from anywhere</span>
    </HeadingLines>
  }
/>
```

Do not replace this pattern with a bare line break or a single block containing all lines. Keeping one child per line also allows `accentSentenceMarks` to reach punctuation and highlighted nodes inside every line.

## Loading Behavior

`SectionHeading` supports server-rendered loading forms through the `loading` prop. Because the component cannot read a loading scope itself, the host decides whether loading is active and passes the result explicitly.

A loading heading renders:

- The eyebrow as real content, when supplied.
- The action as real content, when supplied.
- A title bar at the heading's typography step.
- Intro bars matching the requested number of lines or responsive line counts.
- No heading element, preventing a loading copy and the loaded copy from creating duplicate page headings.

### Loading Shape

`loading={true}` draws the title skeleton with default dimensions. An object can refine the shape:

| Loading field | Type | Purpose |
| --- | --- | --- |
| `titleWidth` | `string` | Width class for a single title bar. Defaults to `w-2/3`. |
| `titleLines` | `TextLinesByBreakpoint` | Responsive title-line configuration for wrapped titles. |
| `intro` | `boolean \| 1 \| 2 \| 3 \| TextLinesByBreakpoint` | Number or responsive shape of introduction lines. `true` means two lines. |

```tsx
<SectionHeading
  level="section"
  eyebrow="Customer health"
  title="A responsive section title"
  intro="A description that may wrap differently at content breakpoints."
  loading={{
    titleWidth: "w-3/4",
    intro: 2,
  }}
/>
```

The skeleton uses the shared unified-skeleton primitives, so heading placeholders follow the same loading standards as other text content. For section-level layouts, the stack is made full width during loading so its action wraps at the same point as the loaded heading.

```mermaid
sequenceDiagram
    participant Host as Page Host
    participant Heading as SectionHeading
    participant Skeleton as Unified Skeleton
    participant Loaded as Loaded Heading
    Host->>Heading: Pass loading state and shape
    alt Loading
        Heading->>Skeleton: Render eyebrow, title bars, intro bars, and action
        Skeleton-->>Host: Presentational loading surface without heading element
    else Loaded
        Heading->>Loaded: Render semantic heading and intro
        Loaded-->>Host: Accessible page or section heading
    end
```

## Layout and Typography

The module uses shared ODS classes rather than hardcoded typography ramps:

- Page titles use `text-h1 text-ods-text-primary`.
- Section titles use `text-h2 text-ods-text-primary`.
- Eyebrows use `text-h5` plus the resolved accent class.
- Page-level stacks use the page spacing token and cap supporting text at 600 pixels.
- Section-level stacks use the section spacing token and cap the stack at 640 pixels.
- `PageHeading` descriptions use secondary text, body typography, responsive font sizing, and a 640-pixel maximum width.

Consumers should add layout-specific classes through the provided class props instead of re-declaring the canonical ODS type classes or hardcoding pixel font sizes.

## Accessibility And Semantic Rules

Use the module according to these rules:

1. Render exactly one page-level `h1` for the page. Use `PageHeading` or `SectionHeading level="page"` for that title.
2. Use `level="section"` for subordinate content groups so they render as `h2` elements.
3. Use `presentational` only when another component owns the real semantic heading, commonly during a loading transition.
4. Keep page-level eyebrows inside the heading so the accessible name includes the context label and title.
5. Keep section-level eyebrows separate when the title alone should be the `h2` accessible name.
6. Use `HeadingLines` for visual line breaks so text extraction retains spaces.
7. Treat `description` and `intro` as supporting content, not as replacements for a semantic title.
8. Supply an action that has its own accessible name and keyboard behavior; `SectionHeading` only positions it.

## Integration Boundaries

The module depends on shared library concerns but does not own them:

- `PageTitle` supplies the page-title element behavior used by page-level headings.
- Unified skeleton primitives supply responsive text placeholders.
- Platform identity utilities map a named platform and tone to ODS color classes.
- The application host supplies the loading decision, data, actions, and surrounding page layout.

The frontend consumes these capabilities from `@flamingo-stack/openframe-frontend-core`, pinned in this repository through the package preview reference recorded for the OpenFrame OSS Library dependency.

## Maintenance Guidance

When changing this module:

- Preserve the ODS class constants as the single source of truth for heading typography.
- Keep semantic level selection separate from visual layout selection.
- Test punctuation traversal with plain strings, nested elements, arrays, versions, currency values, and punctuation-only nodes.
- Test page-level and section-level eyebrow accessibility separately.
- Test that loading output contains no duplicate semantic heading.
- Test responsive title and intro skeleton shapes, including action wrapping.
- Update shared platform identity configuration rather than adding one-off color classes here.
- Keep the source implementation and this documentation aligned with the library artifact consumed by the frontend.

## Source And Ownership

The implementation belongs to the OpenFrame frontend core library and is assembled into this application through the `@flamingo-stack/openframe-frontend-core` package. Refer to the verified source file for the authoritative implementation details and prop signatures:

- [`page-heading.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-heading.tsx)
