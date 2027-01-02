# Security Story Software

The Security Story Software module renders the software products described by a security story. It presents one product per row and makes a product name an internal directory link when the story supplies a valid directory URL. When no directory URL is available, the product name remains plain text.

The module is implemented in the shared frontend component library and consumed by applications that use the OpenFrame frontend core artifact. Its source is [`security-story-software.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-software.tsx).

## Purpose and Scope

Security Story Software answers the narrow question: which software products are associated with this security story? It deliberately renders only the products in the story's `software` collection. It does not infer additional products, fetch directory data, display vendor metadata, or perform security checks.

The component has two responsibilities:

- Iterate over the software records supplied by the parent security-story view.
- Render each record as either a linked product name or unlinked text, depending on whether its URL can produce a directory slug.

The broader security-story page supplies the surrounding story context, evidence, impact, remediation steps, and other sections. This module should remain focused on the software list itself.

## Position in the Security Story UI

The component belongs to the shared Security Story component family. The parent story composition owns the complete `SecurityStory` object and passes its `software` field to `StorySoftware`. The component then delegates directory navigation to `StoryRecordLink` and row styling to the shared `SECURITY_STORY_ROW_CLASS` constant.

```mermaid
flowchart TD
    StoryData["Security Story Data"] --> StoryPage["Security Story Page"]
    StoryPage --> StorySoftware["StorySoftware"]
    StorySoftware --> SoftwareName["SoftwareName"]
    SoftwareName --> DetailSlug["detailSlugOf"]
    SoftwareName --> RecordLink["StoryRecordLink"]
    StorySoftware --> RowClass["SECURITY_STORY_ROW_CLASS"]
    RecordLink --> Directory["Software Directory Page"]
```

The component source comes from `openframe-oss-lib`, while the application using it belongs to the OpenFrame OSS Frontend application. The source library owns the rendering contract and shared design primitives; the application provides the actual story data and page composition.

## Component Structure

### `StorySoftware`

`StorySoftware` is the exported component. Its prop is the `software` collection from `SecurityStory`:

```typescript
export function StorySoftware({ software }: { software: SecurityStory['software'] })
```

For every software record, it renders:

1. A row container.
2. An `h3` product heading.
3. A `SoftwareName` child that decides whether the name is linked.

The row key is derived from `vendorId` when present and falls back to `name`:

```typescript
key={`${s.vendorId ?? s.name}`}
```

This means the list expects each vendor identifier or product name to be stable and sufficiently unique within the story.

### `SoftwareName`

`SoftwareName` is a local helper that receives one `SecurityStorySoftware` object. It extracts `name` and `url`, then attempts to derive a directory slug from the URL.

```typescript
function SoftwareName({ software: { name, url } }: { software: SecurityStorySoftware })
```

Its behavior is intentionally binary:

- If `url` exists and `detailSlugOf(url)` returns a slug, render `StoryRecordLink` with the product name, vendor record type, slug, and original URL.
- Otherwise, render the product name as plain text.

This preserves product visibility even when a directory record is unavailable or the URL cannot be converted into a detail slug.

## Rendering and Navigation Flow

```mermaid
flowchart TD
    Input["SecurityStory software array"] --> Iterate["Iterate over products"]
    Iterate --> ReadRecord["Read vendorId, name, and url"]
    ReadRecord --> HasUrl{{"URL supplied?"}}
    HasUrl -->|"No"| PlainName["Render name as text"]
    HasUrl -->|"Yes"| MakeSlug["Call detailSlugOf(url)"]
    MakeSlug --> HasSlug{{"Slug returned?"}}
    HasSlug -->|"No"| PlainName
    HasSlug -->|"Yes"| LinkName["Render StoryRecordLink"]
    LinkName --> VendorPage["Navigate to vendor directory record"]
```

`detailSlugOf` is the boundary between story content and navigation. The component does not construct a route itself. Instead, it passes the derived slug and original URL to `StoryRecordLink`, which resolves the application-specific link behavior through the shared content-card link system.

## Data Contract

The component consumes `SecurityStorySoftware` records with this shape:

| Field | Type | Use in this module |
| --- | --- | --- |
| `vendorId` | `number \| null` | Preferred React list key when present |
| `name` | `string` | Visible product name and link text |
| `url` | `string \| null` | Candidate directory URL used to derive a slug |

The enclosing `SecurityStory` type exposes the collection as `software: SecurityStorySoftware[]`. The component does not mutate records and does not add defaults to missing values.

## URL Resolution Rules

A product becomes a directory link only when both of these conditions hold:

1. `url` is truthy.
2. `detailSlugOf(url)` returns a non-null slug.

The slug helper resolves absolute or relative inputs against a dummy base, splits the resulting pathname into non-empty segments, and returns the final segment only when the path contains more than one segment. Invalid URL input results in `null` rather than an exception escaping to the component.

This produces the following outcomes:

| Input URL condition | Result |
| --- | --- |
| `null` URL | Plain product name |
| Empty URL | Plain product name |
| URL that cannot produce a detail slug | Plain product name |
| Directory URL with a usable final path segment | Linked product name |

The fallback is important for content completeness: a story can still identify affected software even when that software is not represented in the directory.

## Visual Structure and Styling

The outer list uses a vertical flex layout. Each product is rendered in a row using `SECURITY_STORY_ROW_CLASS`, a shared class that provides:

- Vertical flex layout.
- A small gap token.
- A bottom border between rows.
- Vertical padding using design-system spacing tokens.
- Removal of the bottom border from the final row.

The product name is rendered as an `h3` with the primary OpenFrame text token and the `text-h3` typography class. Linked names inherit the inline-link presentation supplied by `StoryRecordLink`; unlinked names retain the heading presentation without a navigation affordance.

```mermaid
flowchart LR
    List["Vertical Software List"] --> RowOne["Software Row"]
    List --> RowTwo["Software Row"]
    RowOne --> HeadingOne["h3 Product Name"]
    RowTwo --> HeadingTwo["h3 Product Name"]
    HeadingOne --> LinkState["Linked or Plain"]
    HeadingTwo --> LinkState
```

The module uses design-system classes and shared constants rather than defining local CSS. Changes to spacing, borders, or typography should therefore be evaluated against the other Security Story rows that use the same row class.

## Component Interaction

```mermaid
sequenceDiagram
    participant Page as Security Story Page
    participant List as StorySoftware
    participant Name as SoftwareName
    participant Slug as detailSlugOf
    participant Record as StoryRecordLink

    Page->>List: Pass software array
    loop For each software record
        List->>Name: Pass one software record
        Name->>Slug: Resolve supplied URL
        alt Slug is available
            Name->>Record: Pass name, vendor type, slug, and URL
            Record-->>Name: Render directory link
        else Slug is unavailable
            Name-->>List: Render plain product name
        end
        List-->>Page: Render one styled row
    end
```

## Empty and Degraded States

`StorySoftware` maps the array directly and does not render a custom empty-state message. With an empty `software` array, it produces an empty vertical container. The parent Security Story page is responsible for deciding whether an empty section should be hidden, labeled, or replaced with broader story content.

The component also degrades at the item level. A missing or unusable URL does not remove a product and does not prevent the remaining products from rendering. Only navigation is omitted for that item.

## Accessibility Considerations

The product name is rendered as a level-three heading, which provides a meaningful structural landmark within the surrounding story section. When a directory record is available, `StoryRecordLink` supplies the interactive link semantics. When no record is available, the product remains readable text rather than becoming a non-functional control.

Consumers should place `StorySoftware` under an appropriate section heading and preserve the surrounding document hierarchy. The module itself does not add an accessible label or section heading because those concerns belong to the parent story composition.

## Performance Characteristics

Rendering is linear in the number of software records, with one slug-resolution attempt per item that has a truthy URL. The component has no network requests, timers, subscriptions, local state, or side effects. Directory navigation is delegated to the shared link component and is not performed during list rendering.

For typical security stories, the list is small. If a future consumer supplies a large collection, the main considerations are stable `vendorId` values for React reconciliation and avoiding repeated parent-level transformations before passing the array to `StorySoftware`.

## Testing Guidance

Tests for this module should verify observable behavior rather than implementation details:

- Multiple software records render in their input order.
- A record with a usable directory URL renders its name as a vendor link.
- A record with a `null` URL renders its name without a link.
- A record with an invalid or non-resolvable URL still renders its name.
- A final row does not receive a visible bottom separator through the shared row class.
- The product name is exposed as a heading.
- Duplicate or missing `vendorId` values do not cause the component to crash.

Tests should also cover relative URLs if the content pipeline permits them, because `detailSlugOf` explicitly resolves relative inputs against a dummy base. Route assertions should follow the behavior of `StoryRecordLink` and the application link resolver rather than hard-coding a route construction that this component does not own.

## Maintenance Boundaries

Keep the following responsibilities separate when changing this module:

- Change product-list composition in `StorySoftware`.
- Change link eligibility or slug extraction in `detailSlugOf`.
- Change vendor navigation behavior in `StoryRecordLink`.
- Change row layout in `SECURITY_STORY_ROW_CLASS`.
- Change the software data contract in the shared security-story types.

The component should not become a second source of truth for directory routing, security-story copy, or vendor metadata. Its stable contract is a small, presentation-focused adapter from `SecurityStory['software']` to a list of readable product names with optional directory navigation.

## Summary

Security Story Software is a deliberately small rendering component with a clear fallback model. It lists exactly the software associated with a security story, uses the shared design system for row and heading presentation, and links only products whose supplied URLs can be converted into directory slugs. Missing directory information affects navigation only; it does not hide the affected product from the story.