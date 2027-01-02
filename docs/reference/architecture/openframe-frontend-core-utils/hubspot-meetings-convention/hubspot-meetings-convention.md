# Hubspot Meetings Convention

The Hubspot Meetings Convention module is the executable, server-safe rule set for deciding which HubSpot scheduling links appear in a host booking directory. It parses editable HubSpot link names, validates opaque scheduling slugs for safe path resolution, derives audience grouping keys, and exposes the month-offset limit used by availability navigation.

The implementation is supplied by the OpenFrame Frontend Core library and is used by this repository's web application. It contains no React code and has no HubSpot API knowledge. Its behavior is based entirely on strings and therefore can be reused by server, route, data-access, and browser-facing code.

## Source And Ownership

- **Library:** OpenFrame Frontend Core
- **Source file:** [`hubspot-meetings-convention.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/hubspot-meetings-convention.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Runtime role:** Shared convention parser for booking-page listing and scheduling-link lookup

The source file is the single executable home of the convention. Team-process documentation may describe how names should be authored, but consumers should use these functions rather than reimplementing the parsing or slugification rules.

## Purpose And Design Constraints

The module solves four related problems:

1. **Name parsing:** Converts a HubSpot link name into a title, optional description, and optional audience label.
2. **Directory opt-in:** Determines whether the name declares an audience segment and should therefore be listed.
3. **Audience grouping:** Converts an audience label into a stable, normalized grouping key.
4. **Path safety:** Checks that an incoming scheduling slug has the permitted shape before a caller performs a lookup.

The convention deliberately separates human meaning from URL identity. A scheduling slug is treated as an opaque identifier and carries no audience or listing semantics. The editable link name carries those semantics instead.

```mermaid
flowchart LR
    HubspotName["HubSpot Link Name"] --> Parser["parseSchedulingLinkName"]
    Parser --> Title["Title"]
    Parser --> Description["Description"]
    Parser --> Audience["Audience Label"]
    Audience --> Key["schedulingAudienceKey"]
    Key --> Listing["Directory Listing And Grouping"]
    SchedulingPath["Scheduling Path Slug"] --> Normalize["normalizeSchedulingSlug"]
    Normalize --> SlugGuard["isValidSchedulingSlug"]
    SlugGuard --> Lookup["Safe Path Lookup"]
```

## Naming Convention

The supported name format is:

```text
Title | Short description | Audience Label
```

Each segment has a distinct role:

| Segment | Required | Meaning | Result |
| --- | --- | --- | --- |
| Title | No | Human-readable meeting title | `title` |
| Short description | No | Supporting copy for the meeting | `description`, or `null` when empty |
| Audience Label | No syntactically, required for listing | Intended audience and directory grouping source | `audienceLabel`, plus a slugified grouping key |

A name with no pipe is interpreted as a title-only name. A name with one pipe has a title and description but no audience declaration. Additional pipe characters belong to the audience portion after the first two segments; they are joined back together before trimming.

The audience segment is an opt-in marker. A non-empty audience grouping key means the link is listed. If the audience segment is absent or becomes empty after normalization, the link remains unlisted but can still be natively bookable through a valid deep link.

## Architecture Overview

The module has two independent paths:

- **Semantic path:** Parse a link name, derive its audience key, and use the key for listing and grouping.
- **Identity path:** Normalize and validate a scheduling slug before a caller uses it for path resolution.

Keeping these paths separate prevents an opaque URL slug from accidentally becoming a source of product semantics.

```mermaid
flowchart TD
    Input["Meeting Link Record"] --> NamePath["Name Semantics"]
    Input --> SlugPath["Slug Identity"]
    NamePath --> Parse["parseSchedulingLinkName"]
    Parse --> Listed["isListedSchedulingName"]
    Listed --> Group["schedulingAudienceKey"]
    Group --> Directory["Booking Directory Groups"]
    SlugPath --> Normalize["normalizeSchedulingSlug"]
    Normalize --> Validate["isValidSchedulingSlug"]
    Validate --> Resolution["Caller Performs Lookup"]
```

## Core Components

### `ParsedSchedulingLinkName`

`ParsedSchedulingLinkName` is the result contract for name parsing:

```typescript
interface ParsedSchedulingLinkName {
  title: string;
  description: string | null;
  audienceLabel: string | null;
}
```

The `audienceLabel` is intentionally both display-oriented and semantic. When it is non-null and produces a non-empty grouping key, the meeting is eligible for directory listing.

### `normalizeSchedulingSlug`

`normalizeSchedulingSlug(slug: string): string` is the one canonical slug normalization function. It trims leading and trailing whitespace and lowercases the value.

All map keys and lookup inputs should pass through this function so that equivalent inputs do not produce different lookup behavior. It does not validate the slug and it does not assign meaning to any segment.

Examples:

| Input | Normalized value |
| --- | --- |
| `"  Intro-Call  "` | `intro-call` |
| `"Prospects/Initial-Call"` | `prospects/initial-call` |
| `""` | `""` |

### `isValidSchedulingSlug`

`isValidSchedulingSlug(slug: string): boolean` validates the normalized value against the module's slug-shape guard:

```text
^[a-z0-9-]+(\/[a-z0-9-]+)*$
```

The accepted shape consists of one or more lowercase alphanumeric or kebab-case segments separated by `/`. It rejects empty values, whitespace within segments, uppercase characters after normalization concerns are accounted for by the normalization step, query-string syntax, fragments, and other punctuation.

This is a path-resolution safety check only. It does not determine whether a meeting is listed, which audience it belongs to, or whether a slug exists in HubSpot.

### `parseSchedulingLinkName`

`parseSchedulingLinkName(name: string): ParsedSchedulingLinkName` parses the first two pipe separators and assigns the remaining text to the audience portion.

Behavior:

- With no pipe, the whole trimmed name becomes `title`; `description` and `audienceLabel` are `null`.
- With one pipe, the first segment becomes `title`, the second becomes `description`, and `audienceLabel` is `null`.
- With two or more pipes, the first segment is the title, the second is the description, and all remaining segments are joined with `|` as the audience label.
- Every parsed segment is trimmed.
- An empty description becomes `null`.
- An empty audience becomes `null`.
- An empty title falls back to the trimmed original name.

Examples:

| Name | Parsed result |
| --- | --- |
| `Intro Call` | Title `Intro Call`; description `null`; audience `null` |
| `Intro Call | Discuss your needs` | Title `Intro Call`; description `Discuss your needs`; audience `null` |
| `Intro Call | Discuss your needs | Prospect Investors` | Title `Intro Call`; description `Discuss your needs`; audience `Prospect Investors` |
| `Intro Call |  | OpenFrame Users` | Title `Intro Call`; description `null`; audience `OpenFrame Users` |
| `Intro Call | Details | Prospect | Investors` | Title `Intro Call`; description `Details`; audience `Prospect | Investors` |

### `schedulingAudienceKey`

`schedulingAudienceKey(label: string): string | null` converts an audience label into a grouping key:

1. Lowercase the label.
2. Replace every run of non-ASCII-alphanumeric characters with `-`.
3. Remove leading and trailing hyphens.
4. Return `null` when no characters remain.

For example, `Prospect Investors` becomes `prospect-investors`. Two links with different opaque slugs but the same normalized audience label share a directory group.

This function is also the authority for deciding whether an audience segment is meaningful. The listing predicate calls this same function, preventing a mismatch where a link is considered listed but cannot be assigned to a group.

### `isListedSchedulingName`

`isListedSchedulingName(name: string): boolean` parses the name, reads its audience label, and returns whether `schedulingAudienceKey` produces a non-null value.

Consequently:

- `Title` is unlisted.
- `Title | Description` is unlisted.
- `Title | Description | Audience` is listed when `Audience` slugifies to a non-empty key.
- A segment containing only punctuation is unlisted because its grouping key becomes empty.

The function does not inspect or validate a scheduling slug.

### `SCHEDULING_SLUG_SHAPE`

`SCHEDULING_SLUG_SHAPE` is the exported regular expression used by `isValidSchedulingSlug`. Consumers should use `isValidSchedulingSlug` rather than duplicating direct regular-expression checks, because the function applies canonical normalization first.

### `MAX_MONTH_OFFSET`

`MAX_MONTH_OFFSET` is `11`. It defines the upper bound for availability-month paging and is intended to be shared by widget navigation, route validation, and data-access-layer clamping. The value is unrelated to name parsing and slug semantics.

## End-To-End Processing

A typical booking-page flow uses the module as follows:

```mermaid
sequenceDiagram
    participant Hubspot as HubSpot Link Record
    participant Directory as Booking Directory
    participant Convention as Convention Module
    participant Lookup as Scheduling Lookup
    Hubspot->>Directory: Provide link name and opaque slug
    Directory->>Convention: parseSchedulingLinkName(name)
    Convention-->>Directory: title, description, audienceLabel
    Directory->>Convention: isListedSchedulingName(name)
    Convention->>Convention: schedulingAudienceKey(audienceLabel)
    Convention-->>Directory: Listed flag and grouping key
    Directory->>Convention: isValidSchedulingSlug(slug)
    Convention->>Convention: normalizeSchedulingSlug(slug)
    Convention-->>Directory: Valid or invalid slug shape
    Directory->>Lookup: Resolve only a valid normalized slug
```

The exact lookup and rendering layers are outside this utility. The utility establishes the stable inputs those layers can trust: parsed display fields, a listing decision, a grouping key, and a safe slug shape.

## Listing And Grouping Rules

The listing decision is intentionally equivalent to the grouping decision:

```mermaid
flowchart TD
    Name["HubSpot Link Name"] --> ParseName["Parse First Two Pipe Segments"]
    ParseName --> AudienceSegment["Read Audience Segment"]
    AudienceSegment --> MakeKey["Slugify Audience Label"]
    MakeKey --> HasKey{{"Non-empty Key?"}}
    HasKey -->|"Yes"| Listed["List Meeting And Group By Key"]
    HasKey -->|"No"| Hidden["Keep Unlisted But Deep-linkable"]
```

This design has useful operational consequences:

- Editing a link name can change its title, description, audience label, and directory visibility without changing the URL identity.
- A meeting can remain directly bookable even when it is intentionally omitted from the directory.
- Audience grouping is stable across opaque scheduling slugs.
- The same slugification rule is used for both listing and grouping, so the two states cannot disagree.

## Validation And Error Boundaries

The module performs normalization and shape checks, but it does not perform external existence checks. Callers remain responsible for:

- Looking up the normalized slug in the appropriate data source.
- Handling a valid-shaped slug that does not exist.
- Enforcing authorization or tenant ownership.
- Fetching availability and applying `MAX_MONTH_OFFSET` to month navigation.
- Rendering or overriding title and description according to the booking-page product rules.

A recommended boundary is to validate route input before lookup and to parse names before constructing directory rows. Invalid slug shape should be rejected or treated as an invalid path input; an unlisted name should not be treated as an invalid meeting.

## Compatibility And Maintenance Guidance

The following invariants should be preserved when changing this module:

1. **Keep semantics in names, not slugs.** Existing slugs are treated as immutable opaque identities.
2. **Use the shared normalization function.** Do not create alternate casing or trimming rules for map keys.
3. **Use the shared audience-key function.** Listing and grouping must remain coupled.
4. **Preserve nullability.** Missing or empty descriptions and audiences are represented as `null`, not arbitrary empty strings.
5. **Keep parsing deterministic.** The first two pipes delimit title and description; later pipes remain part of the audience text.
6. **Keep slug validation narrow.** Shape validation must not become an existence or authorization check.
7. **Treat the month limit independently.** `MAX_MONTH_OFFSET` constrains paging, not link-name semantics.

## Worked Example

Given these link names:

```text
Intro Call | Learn about OpenFrame | Prospect Investors
Technical Walkthrough | Explore the platform | OpenFrame Users
Private Follow-up | Existing customer discussion
```

The first two links are listed because their audience labels produce `prospect-investors` and `openframe-users`. They are grouped independently of their scheduling slugs. The third link has a title and description but no audience segment, so it remains unlisted while still being eligible for direct booking through its valid scheduling path.

## Testing Considerations

Tests for this module should cover the contract boundaries rather than implementation details:

- Whitespace and case normalization for slugs.
- Valid single-segment and multi-segment slugs.
- Empty, punctuated, malformed, and whitespace-containing slugs.
- Title-only, title-and-description, and full three-segment names.
- Empty title, description, and audience segments.
- Audience labels with punctuation, repeated separators, and leading or trailing punctuation.
- Additional pipe characters in the audience portion.
- Agreement between `isListedSchedulingName` and `schedulingAudienceKey`.
- The `MAX_MONTH_OFFSET` boundary, including zero, eleven, and values above eleven in consumers that clamp or reject paging.

## Summary

Hubspot Meetings Convention provides a small but important policy boundary for meeting discovery. It distinguishes editable human-facing name semantics from immutable URL identity, uses audience labels as explicit directory opt-in markers, derives deterministic audience groups, and validates scheduling paths without claiming that a resource exists. The OpenFrame web application should consume these shared functions wherever it parses meeting names, builds booking-directory groups, validates scheduling paths, or bounds availability navigation.
