# Utils Hubspot Meetings Convention

The Utils Hubspot Meetings Convention module is the executable naming-policy boundary for HubSpot scheduling links. It parses editable link names, validates opaque scheduling slugs for safe path lookup, determines whether a link is listed in the booking directory, and derives the normalized audience key used for grouping.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is executed by this repository's `apps/web` application. Its implementation is server-safe, React-free, and independent of HubSpot API details.

## Purpose and Scope

The Utils Hubspot Meetings Convention module deliberately separates URL identity from business meaning:

- Scheduling slugs are treated as opaque URL identifiers. They are validated for path safety but never interpreted as audience or product semantics.
- Editable HubSpot link names carry the human-readable title, optional description, and optional audience declaration.
- The third pipe-delimited segment is the opt-in marker for directory listing.
- The same audience-key function determines both whether a link is listed and how listed links are grouped.
- Links without an audience segment remain directly bookable through a path deep-link, but do not appear in the booking directory.

This design avoids placing mutable business meaning in an immutable slug.

## Architecture Overview

```mermaid
flowchart LR
    App["Web Application"] --> Convention["Utils Hubspot Meetings Convention"]
    Convention --> NameParser["Link Name Parser"]
    Convention --> SlugRules["Slug Normalization and Validation"]
    Convention --> AudienceRules["Audience Listing and Grouping"]
    NameParser --> Directory["Booking Directory"]
    AudienceRules --> Directory
    SlugRules --> DeepLink["Path Deep-Link Lookup"]
    Directory --> Scheduler["Meeting Scheduler"]
```

The module is a pure utility layer. Consumers provide strings and receive parsed values, booleans, or a normalized grouping key. It does not fetch links, call HubSpot, render UI, or mutate application state.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ParsedSchedulingLinkName` | TypeScript interface | Describes the parsed title, optional description, and optional audience label. |
| `normalizeSchedulingSlug` | Function | Trims a slug and converts it to lowercase for consistent keys and lookups. |
| `isValidSchedulingSlug` | Function | Validates the normalized slug against the safe kebab-segment shape. |
| `parseSchedulingLinkName` | Function | Parses a link name using the `Title \| Description \| Audience` convention. |
| `schedulingAudienceKey` | Function | Converts an audience label into a lowercase kebab-case grouping key or `null`. |
| `isListedSchedulingName` | Function | Determines whether a link name has a non-empty audience grouping key. |
| `SCHEDULING_SLUG_SHAPE` | Constant | Regular expression used by slug validation. |
| `MAX_MONTH_OFFSET` | Constant | Sets the maximum availability-month paging offset to `11`. |

## Naming Convention

A scheduling link name follows this logical form:

```text
Title | Short description | Audience Label
```

The parser uses the first two pipe delimiters as the title and description boundaries. Any additional pipe characters belong to the audience segment after the first two segments.

Examples:

| Link name | Title | Description | Audience label | Listed |
| --- | --- | --- | --- | --- |
| `Intro Call` | `Intro Call` | `null` | `null` | No |
| `Intro Call \| Learn about the platform` | `Intro Call` | `Learn about the platform` | `null` | No |
| `Intro Call \| Learn about the platform \| Prospect Investors` | `Intro Call` | `Learn about the platform` | `Prospect Investors` | Yes |
| `Technical Review \| Architecture discussion \| OpenFrame Users \| Enterprise` | `Technical Review` | `Architecture discussion` | `OpenFrame Users \| Enterprise` | Yes |

An audience label is both the displayed intended-audience text and the source for the directory grouping key.

## Slug Handling

### Normalization

`normalizeSchedulingSlug` applies two operations:

1. Remove leading and trailing whitespace.
2. Convert the complete slug to lowercase.

This is the one normalization path that should be used before storing or looking up scheduling-link map keys. It does not rewrite separators, collapse segments, or infer meaning.

### Validation

`isValidSchedulingSlug` validates the normalized value against this shape:

```text
[a-z0-9-]+(/[a-z0-9-]+)*
```

The accepted value contains one or more kebab-compatible segments separated by single `/` characters. Each segment may contain lowercase ASCII letters, digits, and hyphens.

Examples of valid shapes:

```text
intro-call
sales/intro-call
openframe-users/technical-review-2
```

Examples of invalid shapes:

```text
Intro-Call
intro call
/intro-call
intro-call/
intro//call
```

Validation is a path-resolution safety check only. A valid slug does not identify an audience, determine listing status, or replace the link name.

### Availability Paging Limit

`MAX_MONTH_OFFSET` is `11`. The value provides a shared upper bound for availability-month navigation, route validation, and data-access-layer clamping. It is a policy constant rather than part of slug parsing.

## Link Name Parsing

`parseSchedulingLinkName` returns a `ParsedSchedulingLinkName` object with three fields:

- `title`: the first segment, trimmed. If the first segment is empty, the trimmed original name is used as a fallback.
- `description`: the second segment, trimmed, or `null` when absent or empty.
- `audienceLabel`: the remainder after the second pipe, trimmed, or `null` when absent or empty.

The parser behavior can be represented as follows:

```mermaid
flowchart TD
    Start["Scheduling Link Name"] --> Split["Split on Pipe Characters"]
    Split --> One["One Segment"]
    Split --> Multiple["Two or More Segments"]
    One --> TitleOnly["Title = Trimmed Name"]
    TitleOnly --> NoOptional["Description = null, Audience = null"]
    Multiple --> FirstTwo["Read First Two Segments"]
    FirstTwo --> Rest["Join Remaining Segments as Audience"]
    Rest --> Normalize["Trim Empty Segments to null"]
    Normalize --> Parsed["Parsed Scheduling Link Name"]
```

The implementation preserves meaningful additional pipes in the audience label by joining all segments after the first two. Empty descriptions and audiences become `null`, making absence explicit to consumers.

## Directory Listing and Grouping

`isListedSchedulingName` parses the name, takes the audience label, and passes it to `schedulingAudienceKey`. A link is listed only when that function returns a non-null key.

`schedulingAudienceKey` applies the following transformation:

1. Convert the label to lowercase.
2. Replace every run of non-alphanumeric characters with `-`.
3. Remove leading and trailing hyphens.
4. Return the resulting key, or `null` if nothing remains.

For example:

```text
Prospect Investors   -> prospect-investors
OpenFrame Users      -> openframe-users
  Internal / Beta    -> internal-beta
!!!                  -> null
```

The listing and grouping flow is intentionally coupled:

```mermaid
flowchart TD
    Name["Scheduling Link Name"] --> Parse["parseSchedulingLinkName"]
    Parse --> Audience["Audience Label"]
    Audience --> Key["schedulingAudienceKey"]
    Key --> Decision{{"Non-Null Key?"}}
    Decision -->|"Yes"| Listed["List Link and Group by Key"]
    Decision -->|"No"| Unlisted["Keep Unlisted, Allow Deep-Link Booking"]
```

Because both decisions use the same key function, a link cannot be considered listed while lacking a usable group key.

## Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Web Consumer
    participant Rules as Convention Utilities
    participant Directory as Booking Directory
    participant DeepLink as Deep-Link Resolver
    Consumer->>Rules: Provide link name and optional slug
    Rules->>Rules: Normalize and validate slug for path lookup
    Rules->>Rules: Parse title, description, and audience
    Rules->>Rules: Derive audience key
    Rules-->>Directory: Parsed display data and listing decision
    Rules-->>DeepLink: Safe normalized slug decision
    Directory-->>Consumer: Grouped booking choices
    DeepLink-->>Consumer: Native booking path for direct access
```

The module does not establish the network boundary. It only supplies deterministic decisions to the components that perform directory presentation, route resolution, and booking.

## Consumer Responsibilities

Consumers integrating this module should:

1. Normalize a slug before using it as a map key or lookup input.
2. Validate deep-link slugs before path resolution.
3. Parse the link name once and reuse the resulting title, description, and audience label.
4. Use `isListedSchedulingName` for directory eligibility instead of duplicating audience checks.
5. Use `schedulingAudienceKey` for grouping instead of deriving a second slugification rule.
6. Treat `null` descriptions and audience labels as absent values.
7. Preserve the original audience label for display while using the normalized key for grouping.
8. Avoid assigning semantic meaning to a scheduling slug.

## Behavioral Guarantees

The implementation provides these invariants:

- Slug normalization is deterministic and case-insensitive.
- Slug validation never changes the slug or extracts semantics from it.
- A missing audience segment makes a link unlisted.
- An audience label that slugifies to an empty value is treated as absent for listing purposes.
- Every listed name has a non-null audience grouping key.
- Additional pipe characters after the first two remain part of the audience label.
- An empty title segment falls back to the full trimmed name.
- The module has no React or browser-runtime requirement and is safe to use in server-side code.

## Edge Cases

| Input | Result | Reason |
| --- | --- | --- |
| ` ` | Title is an empty string; optional fields are `null` | The name is trimmed and no segments contain content. |
| ` \| Details` | Title falls back to the trimmed original name; description is `Details` | An empty first segment cannot provide a title. |
| `Title \| ` | Description is `null`; audience is `null` | Empty optional segments normalize to `null`. |
| `Title \| Details \| !!!` | Audience label is `!!!`; listing is false | The audience label produces no grouping key. |
| `Title \| Details \| A \| B` | Audience label is `A \| B` | Segments after the second pipe are joined. |
| ` Sales/Intro ` | Normalized slug is `sales/intro` | Whitespace is trimmed and case is lowered before validation. |

## Maintenance Guidance

The module is the executable source of truth for the naming convention. Changes to listing, parsing, slug normalization, or grouping behavior should be made here and covered by the module's tests. Documentation describing the business process should remain consistent with these pure string rules.

When extending the convention, preserve the separation between:

- mutable name metadata, which may carry display and audience information; and
- immutable slug identity, which should remain opaque and only receive shape validation.

Avoid introducing HubSpot API calls, UI state, or framework-specific behavior into this utility. Those concerns belong to the consuming application or scheduler components.

## Upstream Artifact

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The source file is available at [hubspot-meetings-convention.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/hubspot-meetings-convention.ts).
