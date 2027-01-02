# Security Story Fix Example Head

The Security Story Fix Example Head module renders the compact heading area for an open security-story fix example. It presents the example company summary, a metadata sentence describing duration and participants, and a desktop-only result control. The component also reserves stable vertical space while example data is loading so adjacent examples do not shift during rendering.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application at runtime.

## Purpose

Security Story Fix Example Head is the presentation boundary between a `SecurityStoryFixExample` record and the top portion of a fix-example card or list item. It is responsible for:

- Showing the company-oriented summary produced by `fixExampleCompanyLine`.
- Formatting elapsed time with singular and plural minute labels.
- Identifying the person who asked for the fix.
- Optionally identifying the person who approved the fix.
- Rendering the `SecurityStoryFixResult` control on content-medium and larger layouts.
- Showing typography loading states when no example is available.
- Maintaining a predictable mobile layout while data is unavailable or loaded.

It does not fetch data, mutate the example, perform authorization, or decide the result state. Those concerns belong to the caller and the composed result component.

## Module Location

The source file is part of the OpenFrame OSS Library:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source path: `openframe-frontend-core/src/components/shared/security-story/security-story-fix-example-head.tsx`
- Export: `SecurityStoryFixExampleHead`

See the verified [Security Story Fix Example Head source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-example-head.tsx) for the implementation used by the library.

## Architecture Overview

The module is a small, stateless React component. It receives an optional example, delegates company-copy generation to a security-story utility, delegates person-name presentation to the demo-person utility, and delegates the result display to `SecurityStoryFixResult`.

```mermaid
flowchart TD
    Caller["Security Story Fix Examples Caller"] --> Head["Security Story Fix Example Head"]
    Head --> Company["fixExampleCompanyLine"]
    Head --> People["demoPersonInSentence"]
    Head --> Typography["P Typography"]
    Head --> Result["Security Story Fix Result"]
    Example["Security Story Fix Example"] --> Head
    Head --> Output["Responsive Example Header"]
```

The component belongs to the security-story presentation family. The surrounding fix-example feature supplies the example collection and the broader interaction flow, while this module concentrates on the header content and its responsive arrangement.

## Public API

### `SecurityStoryFixExampleHead`

```typescript
function SecurityStoryFixExampleHead(props: {
  example?: SecurityStoryFixExample;
}): JSX.Element
```

The `example` prop is optional so the component can render a loading state before the fix-example record is available.

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `example` | `SecurityStoryFixExample \| undefined` | No | The fix example used to populate the company line, metadata line, and result control. |

The component has no callback props. User interaction, if any, is encapsulated by `SecurityStoryFixResult` or controlled by a higher-level component.

## Data and Text Transformation

The component derives its visible content from three values on `SecurityStoryFixExample`:

- `minutes`: an optional duration.
- `askedBy`: the person who requested the fix.
- `approvedBy`: an optional approving person.

The company line is produced by `fixExampleCompanyLine(example)`. The secondary line is produced by the private `headLine` helper. The helper uses `demoPersonInSentence` for both people, which keeps person-name formatting consistent with the rest of the demo content.

```mermaid
flowchart LR
    Input["Security Story Fix Example"] --> CompanyLine["Company Line"]
    Input --> Duration["Duration"]
    Input --> Asked["Asked By"]
    Input --> Approved["Approved By"]
    CompanyLine --> CompanyCopy["fixExampleCompanyLine"]
    Asked --> PersonCopy["demoPersonInSentence"]
    Approved --> PersonCopy
    Duration --> Headline["headLine"]
    PersonCopy --> Headline
    CompanyCopy --> Header["Rendered Header"]
    Headline --> Header
```

### Metadata Formatting

The `headLine` helper follows these rules:

1. It always starts with `Asked by` and the formatted requester.
2. If `approvedBy` exists, it appends `Approved by` and the formatted approver.
3. If `minutes` is `1`, it uses `1 minute.`
4. If `minutes` is any other truthy duration, it uses `N minutes.`
5. If `minutes` is absent or falsy, it omits the duration prefix.
6. The requester sentence remains present even when no duration or approver is available.

Representative output shapes are:

```text
6 minutes. Asked by Nora Quill. Approved by Theo Marsh.
1 minute. Asked by Nora Quill.
Asked by Nora Quill. Approved by Theo Marsh.
```

The names in these examples illustrate the output shape described by the source comment. Actual names come from the supplied `SecurityStoryFixExample` values.

## Rendered Structure

The root layout uses a flex row with aligned items, a gap based on the system spacing token, and a justification rule that separates the text block from the result control.

The left side is a flexible column with a minimum width of zero. This allows long company text to participate correctly in flexbox shrinking rather than forcing the result control beyond the available width. The left column contains:

- An `h3`-sized primary `P` component for the company line.
- A secondary-tone `P` component for the metadata line.

The right side contains `SecurityStoryFixResult`. It is hidden by default and becomes visible at the `content-md` breakpoint. This keeps the mobile header focused on the company and metadata lines while allowing the result affordance to appear alongside them on larger screens.

```mermaid
flowchart TD
    Root["Header Flex Row"] --> Text["Flexible Text Column"]
    Root --> DesktopResult["Desktop Result Slot"]
    Text --> Company["Primary Company Paragraph"]
    Text --> Meta["Secondary Metadata Paragraph"]
    DesktopResult --> Result["Security Story Fix Result"]
    Mobile["Small Viewport"] --> Company
    Mobile --> Meta
    Desktop["Content Medium Viewport"] --> Company
    Desktop --> Meta
    Desktop --> Result
```

## Loading Behavior

When `example` is undefined, the component still renders the structural layout:

- Both `P` components receive `loading={true}`.
- The primary paragraph has no company content.
- The secondary paragraph has no metadata content.
- The secondary paragraph uses `min-h-[2lh]` on smaller layouts to reserve two lines of height.
- At `content-md`, the minimum height is removed with `content-md:min-h-0`.
- The result component still receives the undefined example and controls its own loading or empty presentation.

The mobile height reservation is deliberate. The source comment explains that the metadata line can occupy two lines on a phone, or one line when nobody was asked, and that the component should consistently reserve two lines so another example does not move while content resolves.

## Responsive Behavior

| Layout | Text area | Result control | Metadata height |
| --- | --- | --- | --- |
| Small viewport | Full available width, flexible | Hidden | At least two line-heights |
| `content-md` and larger | Flexible beside result | Visible | No forced minimum height |

The responsive behavior is layout-only. It does not change the data transformation or wording between breakpoints.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as Fix Example Parent
    participant Head as Security Story Fix Example Head
    participant Copy as Security Story Copy Utility
    participant People as Demo Person Utility
    participant Result as Security Story Fix Result
    Parent->>Head: Pass example or undefined
    Head->>Copy: Format company line when example exists
    Head->>People: Format askedBy and optional approvedBy
    Head->>Head: Build duration and participant sentence
    Head->>Result: Pass example to result control
    Head-->>Parent: Return responsive header markup
```

## Dependency Responsibilities

### `SecurityStoryFixExample`

The imported type defines the shape expected by the component. At minimum, the component relies on `minutes`, `askedBy`, and `approvedBy`, while the company-copy utility and result component may use additional fields from the same record.

### `demoPersonInSentence`

This utility formats a person for sentence-level display. The header does not duplicate name formatting logic; it delegates both requester and approver formatting to this shared utility.

### `fixExampleCompanyLine`

This utility converts the example into the primary company-oriented line. Keeping that transformation outside the component makes the header responsible for composition rather than for interpreting all company and story fields.

### `P`

The typography component renders the heading and secondary copy. The module uses its `size`, `tone`, `loading`, and `className` capabilities to express hierarchy, loading state, and responsive spacing.

### `SecurityStoryFixResult`

This child component owns the result presentation. The header places it in the desktop-only right-hand slot and passes through the same optional example value.

## Process Flow

```mermaid
flowchart TD
    Start["Receive Props"] --> HasExample{{"Example Available?"}}
    HasExample -->|"No"| Loading["Render Typography Loading States"]
    HasExample -->|"Yes"| Company["Format Company Line"]
    HasExample -->|"Yes"| Metadata["Format Duration and People"]
    Loading --> Reserve["Reserve Mobile Metadata Space"]
    Company --> Layout["Compose Flexible Header Layout"]
    Metadata --> Layout
    Reserve --> Layout
    Layout --> ResultSlot["Render Desktop Result Slot"]
    ResultSlot --> Finish["Return Header"]
```

## Invariants and Edge Cases

- The requester sentence is always included when an example exists, even if `minutes` and `approvedBy` are absent.
- `1` uses the singular `minute`; other truthy values use `minutes`.
- A missing approver does not leave an extra approval sentence or punctuation.
- An undefined example does not prevent the structural header from rendering.
- The result slot is not visible on small layouts, but the result component remains part of the component tree.
- The text column can shrink because it uses `min-w-0 flex-1`, which helps prevent long content from breaking the row layout.
- The component does not make network requests and has no internal state, so repeated renders are determined solely by the `example` prop and the behavior of its child components and utilities.

## Maintenance Guidance

When changing this module:

1. Preserve the optional `example` contract unless all callers are updated together.
2. Keep participant wording and singularization aligned with the source data and surrounding security-story copy.
3. Retain the mobile minimum-height behavior unless the surrounding list layout is deliberately redesigned.
4. Verify both loading and loaded states at small and `content-md` viewports.
5. Keep result-state behavior in `SecurityStoryFixResult` rather than duplicating it in the header.
6. Update the source-level documentation if the `SecurityStoryFixExample` fields or the shared formatting utilities change.

## Testing Considerations

Tests for this module should cover:

- An example with a duration of one minute.
- An example with a duration greater than one minute.
- An example without a duration.
- An example with and without `approvedBy`.
- An undefined example and its loading flags.
- Visibility of the result slot below and at the `content-md` breakpoint.
- Long company lines and wrapped metadata on narrow viewports.
- Stable vertical spacing while the example is loading.

## Scope Boundaries

Security Story Fix Example Head is intentionally narrow. It does not document or implement:

- Fix-example collection management.
- Fix execution or remediation steps.
- Security-story navigation.
- Result-state calculation.
- Person identity retrieval.
- Company data loading.

Those responsibilities belong to the surrounding security-story feature and its composed modules. This document describes only the header component shown in the verified source file.
