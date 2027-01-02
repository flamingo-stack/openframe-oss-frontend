# Security Story Fix Example Row

The Security Story Fix Example Row module renders one example request in a security-story fix list. It combines the requester identity, company context, quoted request, fix outcome, and elapsed time into a compact responsive row. While example data is unavailable, it renders a breakpoint-aware loading placeholder with the same general layout.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications built on the OpenFrame frontend component library.

## Purpose And Scope

`SecurityStoryFixExampleRow` is a presentational client component for an individual item in a security-story fix-examples list. Its responsibilities are deliberately narrow:

- Render the requester face with the security-story agent identity.
- Format the company-context line through the shared security-story copy utility.
- Display the request as a quoted conversation request.
- Delegate outcome presentation to `SecurityStoryFixResult`.
- Display the duration when the example has a non-null duration.
- Preserve the row shape during loading by rendering skeleton primitives.

The component does not fetch data, manage local state, navigate, or perform the fix itself. Those concerns belong to the surrounding security-story page and data flow.

## Module Location

The implementation is in the OpenFrame OSS Library at [`security-story-fix-example-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-example-row.tsx).

The frontend application consumes this implementation through the `@flamingo-stack/openframe-frontend-core` package. The repository ecosystem records the package as an upstream npm dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

The row is an orchestration component rather than a data-processing component. It receives one optional `SecurityStoryFixExample`, selects either the loaded or skeleton branch, and composes shared identity, typography, loading, copy, and result components.

```mermaid
flowchart TD
    ParentList["Security Story Fix Examples List"] --> Row["Security Story Fix Example Row"]
    Row --> ExampleType["Security Story Fix Example"]
    Row --> Copy["fixExampleCompanyLine"]
    Row --> Face["Demo Person Face"]
    Row --> Typography["Span Typography"]
    Row --> Result["Security Story Fix Result"]
    Row --> Skeleton["Unified Skeleton Components"]
    Row --> Agent["Security Story Agent Identity"]
```

### Component Responsibilities

| Element | Responsibility | Loaded state | Loading state |
| --- | --- | --- | --- |
| `SecurityStoryFixExampleRow` | Establishes row layout and selects the render branch | Renders example content | Renders placeholders |
| `DemoPersonFace` | Shows the person associated with the request | Receives `example.askedBy` | Receives no requester |
| `fixExampleCompanyLine` | Produces the company-context copy | Receives the complete example | Not called |
| `Span` | Applies shared typography and tone | Renders company, request, and duration text | Not used for skeleton lines |
| `SecurityStoryFixResult` | Shows the outcome of the fix example | Receives `example` | Receives no argument |
| `TextLineSkeleton` | Reserves the company-line space | Not rendered | Renders a three-quarter-width heading line |
| `TextLinesByBreakpointSkeleton` | Reserves request text space responsively | Not rendered | Uses `REQUEST_LINES` |

## Input Contract

The component accepts one object prop:

```typescript
type SecurityStoryFixExampleRowProps = {
  example?: SecurityStoryFixExample;
};
```

The source declares the parameter inline rather than exporting a separate props interface. The optional value has two meanings:

- A defined `example` means the row is ready to render content.
- An omitted `example` means the row is loading and should render a structural skeleton.

The loaded branch reads these fields from the example:

| Field | Use in the row |
| --- | --- |
| `askedBy` | Passed to `DemoPersonFace` as the requester identity |
| Company-related fields | Consumed by `fixExampleCompanyLine` |
| `conversation.request` | Displayed as a quoted request |
| Fix-result fields | Consumed by `SecurityStoryFixResult` |
| `minutes` | Displayed as a duration when it is not `null` |

The component intentionally checks `example.minutes !== null`, so a zero-minute result remains displayable while a null duration is omitted. Because the prop is optional, the component also safely passes an undefined requester to the face component in the loading branch.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive Optional Example"] --> HasExample{{"Example Available?"}}
    HasExample -->|"Yes"| LoadedFace["Render Requester Face"]
    HasExample -->|"Yes"| Company["Format Company Context"]
    Company --> Request["Render Quoted Request"]
    Request --> Outcome["Render Fix Result"]
    Outcome --> HasMinutes{{"Minutes Are Not Null?"}}
    HasMinutes -->|"Yes"| Duration["Render Duration"]
    HasMinutes -->|"No"| LoadedEnd["Finish Loaded Row"]
    Duration --> LoadedEnd
    HasExample -->|"No"| SkeletonFace["Render Agent Face Placeholder"]
    SkeletonFace --> CompanySkeleton["Render Company-Line Skeleton"]
    CompanySkeleton --> RequestSkeleton["Render Breakpoint-Aware Request Skeleton"]
    RequestSkeleton --> ResultSkeleton["Render Result Skeleton"]
    ResultSkeleton --> LoadingEnd["Finish Loading Row"]
```

## Loaded-State Layout

The loaded branch uses a horizontal outer row with a fixed-size face and a flexible content column:

1. The outer element is a `span` with flex layout, `min-w-0`, top alignment, and a spacing token.
2. `DemoPersonFace` renders at `32` pixels and receives the security-story agent identity.
3. The content column expands with `flex-1`, remains shrinkable with `min-w-0`, and stacks its children vertically.
4. The company-context line is rendered with inherited tone.
5. The request is wrapped in typographic quotation marks and rendered using the `h4` size preset.
6. The result and duration share a horizontal metadata line.
7. The duration is rendered in secondary tone only when `minutes` is not `null`.

```mermaid
flowchart LR
    Row["Row Container"] --> Face["32px Requester Face"]
    Row --> Content["Flexible Content Column"]
    Content --> CompanyLine["Company Context Line"]
    Content --> RequestLine["Quoted Conversation Request"]
    Content --> Metadata["Result And Duration"]
    Metadata --> FixResult["Security Story Fix Result"]
    Metadata --> Minutes["Optional Minutes"]
```

The layout uses shared spacing variables rather than hard-coded vertical rhythm for the row and content gaps. This keeps the component aligned with the frontend design system and allows the surrounding application to preserve consistent spacing.

## Loading-State Layout

When `example` is absent, the row keeps the same outer composition and substitutes content placeholders:

- `DemoPersonFace` still renders with the security-story agent identity, but without a requester.
- `TextLineSkeleton` represents the company-context line and is constrained to three-quarters of the available width.
- `TextLinesByBreakpointSkeleton` represents the request and uses the `REQUEST_LINES` configuration.
- `SecurityStoryFixResult` is rendered without an example so its own loading representation can be shown.

The breakpoint configuration is:

```typescript
const REQUEST_LINES = { phone: 2, md: 1, lg: 2 } as const;
```

This models the expected wrapping of the request in a narrow column beside the conversation: two lines on phone-sized layouts, one line at medium width, and two lines at large width. The row therefore reserves an approximation of its final height instead of showing a generic single-line loader.

## Data And Formatting Boundaries

The component keeps formatting and domain interpretation outside the row where practical:

- Company copy is produced by `fixExampleCompanyLine`, which prevents the row from duplicating security-story copy rules.
- Agent identity is supplied through the shared `SECURITY_STORY_AGENT` constant.
- Outcome rendering is delegated to `SecurityStoryFixResult`, allowing result-specific states to remain centralized.
- Request text is read directly from the example's conversation object because it is a simple display value.
- Duration visibility is decided locally because it is a small presentation rule tied directly to the metadata line.

This division makes the row responsible for composition and layout while shared utilities and child components own reusable domain presentation.

## Interaction And Lifecycle

The component contains no event handlers or effects. Its lifecycle is driven by changes to the optional `example` prop:

```mermaid
sequenceDiagram
    participant List as Security Story Fix Examples List
    participant Row as Security Story Fix Example Row
    participant Children as Shared Child Components
    List->>Row: Pass undefined while data loads
    Row->>Children: Render face and skeleton placeholders
    List->>Row: Pass SecurityStoryFixExample
    Row->>Children: Pass identity, copy, request, and result data
    Children-->>Row: Render composed row
    Row-->>List: Display loaded example
```

When the parent replaces an undefined value with an example, React renders the loaded branch. When the parent removes the example, the component returns to the skeleton branch. No internal cache, subscription, or retry behavior is implemented here.

## Accessibility And Semantics

The implementation uses inline `span` elements for the row and its content, allowing the component to be embedded in the surrounding list markup without introducing an additional block-level section. Shared child components remain responsible for the semantics of the face, result indicator, and loading states.

The request is visually quoted with typographic quotation marks, making the boundary of the user's request clear in the rendered text. Duration text is omitted when no duration is available rather than displaying a misleading placeholder value.

Consumers should provide the row within an appropriately labeled list or section and should ensure that the loading state is announced or managed according to the parent page's loading strategy.

## Responsive Behavior

The row is designed for a flexible, potentially narrow column:

- `min-w-0` on the row and content column permits long text to shrink within flex layout.
- The requester face keeps a compact 32-pixel visual anchor.
- The request skeleton changes line count by breakpoint through `REQUEST_LINES`.
- The loaded request relies on the typography and wrapping behavior of the shared `Span` component.
- The result and duration remain grouped in a compact metadata line.

The component does not set explicit breakpoints for loaded text. Responsive typography, wrapping, and skeleton sizing are provided by the shared design-system components and CSS classes.

## Error And Edge-Case Behavior

The implementation has a small, explicit edge-case surface:

- Missing `example`: renders the loading branch.
- Missing requester data: passes the available requester value to `DemoPersonFace`; no fallback transformation is performed here.
- Null `minutes`: omits the duration text.
- Zero `minutes`: renders `0 min`, because the check is against `null` rather than truthiness.
- Long requests: depend on the flexible, shrinkable content column and shared typography wrapping.
- Result-specific empty or loading states: delegated to `SecurityStoryFixResult`.

No validation or normalization is performed in this component. Data-shape guarantees are supplied by the `SecurityStoryFixExample` type and the upstream security-story data provider.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between an absent example and a loaded example; it controls the skeleton contract.
2. Keep duration checks null-aware so valid zero-minute results are not hidden.
3. Update `REQUEST_LINES` if the loaded row's expected wrapping changes at a breakpoint.
4. Prefer shared security-story copy and result components over duplicating their rules here.
5. Preserve `min-w-0` on flexible containers when changing layout classes, otherwise long requests may overflow or distort the row.
6. Keep the requester face size and spacing tokens aligned with adjacent security-story rows.
7. Validate both loaded and loading branches at phone, medium, and large widths.

## Related Implementation Components

The row directly composes or imports these implementation components and utilities:

- `SecurityStoryFixResult` for outcome presentation.
- `DemoPersonFace` for requester and agent imagery.
- `fixExampleCompanyLine` for company-context copy.
- `SECURITY_STORY_AGENT` for the security-story agent identity.
- `TextLineSkeleton` and `TextLinesByBreakpointSkeleton` for loading layout.
- `Span` for shared typography.
- `SecurityStoryFixExample` for the input data contract.

These names identify code-level dependencies without assuming separate documentation files exist in the generated documentation set.

## Source Reference

- [OpenFrame OSS Library implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-example-row.tsx)
