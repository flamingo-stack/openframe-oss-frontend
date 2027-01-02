# Security Story It Details

The Security Story It Details module renders the technical portion of a security story for an IT audience. It combines a story's structured technical facts with its associated CVE identifiers, optionally turning each identifier into a link to a host-provided CVE page.

The module is implemented by `StoryItDetails` in the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. The implementation source is available in the [security-story-it-details source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-it-details.tsx).

## Purpose And Scope

Security stories contain both reader-oriented content and technical metadata. Security Story It Details is the presentation boundary for the latter:

- It accepts only the `itDetails` and `cveIds` portions of a `SecurityStory`.
- It presents CVE identifiers before the story's other technical facts.
- It labels the CVE row `Official names` and renders that row as code-oriented content.
- It supports hosts that expose CVE detail pages and hosts that do not.
- It delegates visual layout and fact rendering to `SecurityStoryFacts`.

The component does not fetch CVE data, validate CVE identifiers, resolve routes globally, or mutate the story. URL construction and the visual treatment of individual links are delegated to existing utilities and sibling components.

## Position In The Frontend

The component belongs to the shared security-story component family in `openframe-frontend-core`. It is therefore reusable by application surfaces that render a security-story detail page, rather than being tied to a specific route or page shell.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Details["StoryItDetails"]
    Details --> Facts["SecurityStoryFacts"]
    Details --> NamedLink["StoryNamedLink"]
    Details --> UrlUtil["securityStoryCvePath"]
    Details --> Types["SecurityStory type"]
```

The application consumes the frontend-core package from the OpenFrame OSS Library. The component itself is a library implementation, while the host application supplies the CVE-page convention through its props.

## Component Contract

`StoryItDetails` accepts a narrow, read-only projection of the story model:

| Input | Type | Meaning |
| --- | --- | --- |
| `story` | `Pick<SecurityStory, 'itDetails' \| 'cveIds'>` | Technical facts and CVE identifiers to display. |
| `cveBasePath` | `string` or omitted | Base path used by the library's standard CVE URL builder. |
| `cveHref` | `(cveId: string) => string` or omitted | Host-supplied function for constructing a CVE page URL. |

`itDetails` is treated as a list of records with `label` and `value` fields. The component preserves that list's order. `cveIds` is treated as an ordered list of strings and is rendered in the same order.

### CVE URL Resolution

The `cveHref` prop has the following precedence:

1. If a caller supplies `cveHref`, the component uses that function for every CVE identifier.
2. If `cveHref` is not supplied but `cveBasePath` is present, the default function calls `securityStoryCvePath(id, cveBasePath)`.
3. If neither is available, CVE identifiers are rendered as plain text.

This design lets a host use the package's standard URL convention or provide a route formatter for a host with a different URL shape.

## Rendering Structure

The component builds the facts passed to `SecurityStoryFacts` in two stages:

1. It conditionally creates an `Official names` fact when at least one CVE identifier exists.
2. It appends every entry from `story.itDetails`.

The CVE fact is marked with `code: true`. Each identifier is separated by a comma and a space. When linking is enabled, each identifier is wrapped in `StoryNamedLink`, using the identifier as both the visible name and the link target's logical name. When linking is disabled, the identifier remains plain text.

```mermaid
flowchart TD
    Input["Story projection"] --> Read["Read cveIds and itDetails"]
    Read --> HasCve{{"Any CVE identifiers?"}}
    HasCve -->|"Yes"| BuildCve["Build Official names fact"]
    HasCve -->|"No"| BuildDetails["Map IT detail facts"]
    BuildCve --> LinkMode{{"CVE URL function available?"}}
    LinkMode -->|"Yes"| LinkedIds["Render named CVE links"]
    LinkMode -->|"No"| PlainIds["Render plain CVE text"]
    LinkedIds --> BuildDetails
    PlainIds --> BuildDetails
    BuildDetails --> Facts["Render SecurityStoryFacts"]
```

## Detailed Data Flow

The following sequence describes one render pass. There are no asynchronous operations in `StoryItDetails`; all values are derived synchronously from props.

```mermaid
sequenceDiagram
    participant H as Host page
    participant D as StoryItDetails
    participant U as CVE URL builder
    participant L as StoryNamedLink
    participant F as SecurityStoryFacts
    H->>D: Provide story and optional CVE routing
    D->>D: Read cveIds and itDetails
    alt CVE routing is available
        loop For each CVE identifier
            D->>U: Build or receive identifier URL
            U-->>D: Return CVE URL
            D->>L: Create named link
            L-->>D: Return link element
        end
    else No CVE routing
        D->>D: Keep identifiers as text
    end
    D->>F: Pass official names and IT facts
    F-->>H: Render technical details
```

## Fact Ordering And Empty States

The output has deterministic ordering:

- The `Official names` row is first when `cveIds` is non-empty.
- The `itDetails` rows follow in their original order.
- No CVE row is created when `cveIds` is empty.
- An empty `itDetails` list produces no additional rows.

Consequently, an input with no CVEs and no technical facts produces an empty `SecurityStoryFacts` collection. The component does not create placeholder copy or an empty-state message; any such treatment belongs to the surrounding security-story page or to the facts renderer.

## Integration With Sibling Components

### Security Story Facts

`SecurityStoryFacts` is the rendering destination for the assembled fact list. Security Story It Details supplies the semantic labels, values, and the code presentation hint for the CVE row, while the facts component owns layout and common fact styling.

### Story Named Link

`StoryNamedLink` is used only when a CVE URL is available. This keeps link presentation consistent with other named links in the security-story component family and prevents the details component from duplicating anchor styling or behavior.

### Security Story URL Utility

`securityStoryCvePath` provides the default conversion from a CVE identifier and a base path to a CVE page URL. A custom `cveHref` function is the extension point for hosts whose route structure differs from that convention.

### Security Story Types

The component depends on the `SecurityStory` type only at the type level and intentionally narrows it to the fields it consumes. This reduces coupling to unrelated story fields and makes the component straightforward to embed in different detail-page compositions.

## Host Configuration Patterns

### Standard CVE Pages

Use `cveBasePath` when the host follows the URL convention represented by `securityStoryCvePath`.

```typescript
<StoryItDetails
  story={story}
  cveBasePath="/security/cves"
/>
```

### Custom CVE Pages

Use `cveHref` when the host owns a different route convention, query-string format, or external destination.

```typescript
<StoryItDetails
  story={story}
  cveHref={(cveId) => `/vulnerability/${encodeURIComponent(cveId)}`}
/>
```

### No CVE Pages

Omit both routing props when the host does not publish CVE pages. The component will still show the official identifiers, but they will not be interactive.

```typescript
<StoryItDetails story={story} />
```

## Behavioral Invariants

Maintainers should preserve these properties when changing the component:

- CVE identifiers remain visible even when no CVE route exists.
- CVE identifiers remain in source order.
- The CVE fact precedes `itDetails` facts.
- The CVE fact uses the `Official names` label and code presentation hint.
- A caller-provided `cveHref` takes precedence over `cveBasePath`.
- The component remains presentation-only and does not fetch or alter story data.
- URL formatting stays delegated to `securityStoryCvePath` or the caller-provided function.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation details:

1. A story with multiple CVEs renders the identifiers in order with comma separators.
2. A story with no CVEs omits the `Official names` fact.
3. `cveBasePath` creates links through the standard URL builder.
4. A custom `cveHref` is used for every identifier and overrides the base-path behavior.
5. With no routing configuration, identifiers are plain text.
6. IT facts remain present and ordered after the CVE row.
7. Empty CVE and IT-detail lists do not cause a placeholder row to be invented.

## Summary

Security Story It Details is a small composition component with a focused responsibility: convert the technical fields of a security story into the shared facts presentation while adapting CVE identifiers to the host's routing capabilities. Its narrow input projection, deterministic ordering, and explicit URL extension point make it suitable for reuse across security-story detail surfaces.
