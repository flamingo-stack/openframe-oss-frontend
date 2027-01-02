# Security Story Digest Lines

The Security Story Digest Lines module is a small client-side presentation component from the OpenFrame frontend core library. It renders the compact two-line recap used by security story summaries: a statement of what the story means and, when available as a separate line, the recommended fix.

The component also provides a layout-stable loading state. It uses the same number of visual rows while content is loading, with responsive skeleton widths that match the final digest layout.

Source implementation: [Security Story Digest Lines](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-digest-lines.tsx)

## Purpose and Scope

Security Story Digest Lines is intentionally focused on presentation rather than data retrieval, navigation, or security-story business logic. Its responsibilities are to:

- Accept the summary fields needed for a digest: `subtitle` and `fixLine`.
- Select the most useful recap line when a story does not provide a subtitle.
- Render a consistently sized two-line digest area.
- Add the configured fix label to a distinct fix line.
- Render loading placeholders when the component, its story, or its loading scope is not ready.
- Preserve responsive behavior between phone-sized and content-medium layouts.

The component does not fetch data, mutate story state, decide whether a fix is safe to apply, or invoke an action. Those concerns belong to the surrounding security story experience and its data layer.

## Module Context

The module lives in the `shared/security-story` component family of the `@flamingo-stack/openframe-frontend-core` artifact. It is consumed at runtime by applications built on the OpenFrame frontend core library, including this repository's web application.

The component is a leaf-level display primitive. A parent security story card, list, or detail surface supplies a summary object and controls the broader interaction model. This separation keeps digest formatting reusable across compact security story surfaces without coupling it to a particular card or page.

```mermaid
flowchart TD
    StoryData["Security Story Summary"] --> Digest["Security Story Digest Lines"]
    LoadingScope["Loading Scope or Loading Prop"] --> Digest
    Digest --> Recap["Recap Line"]
    Digest --> Fix["Labeled Fix Line"]
    Digest --> Skeleton["Responsive Loading Skeleton"]
```

## Public API

### Component

`SecurityStoryDigestLines` accepts one object with the following properties:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `story` | `Pick<SecurityStorySummary, 'subtitle' \| 'fixLine'>` | No | The summary fields used to build the digest. Omitting the story is treated as loading. |
| `loading` | `boolean` | No | An explicit loading signal. Defaults to `false` when omitted. |

The component also reads the ambient loading state from `useLoadingScope`. The effective loading state is true when any of the following is true:

- The ambient loading scope is active.
- The `loading` prop is true.
- `story` is not supplied.

### Input Data

Only two fields from `SecurityStorySummary` are required:

- `subtitle`: the story's own explanation or meaning line.
- `fixLine`: the remediation line associated with the story.

The component deliberately narrows the accepted story shape with `Pick`. Callers do not need to provide the complete security story summary when they only need to render the digest.

## Rendering Behavior

### Loaded Stories With a Subtitle

When `subtitle` is present, the component renders two paragraph rows:

1. The subtitle as the primary recap.
2. The fix line, prefixed with the shared `SECURITY_STORY_FIX_LABEL` value when a fix line exists.

The fix row remains present even if `fixLine` is empty. This preserves a uniform row height across a list of stories.

### Loaded Stories Without a Subtitle

When `subtitle` is absent, `fixLine` becomes the primary recap line. The second row is intentionally empty because the fix has already been used as the fallback recap. In this case, the fix is not prefixed a second time with the fix label.

This fallback avoids leaving the first digest row blank while preventing the same fix text from being displayed twice.

### Loading State

The loading state renders `DIGEST_SKELETON_LINES`, which is set to two. Each skeleton group represents one eventual digest row:

- On phone-sized layouts, the group renders a two-line `TextLineSkeleton`.
- At the content-medium breakpoint, the group renders a single-line `TextLineSkeleton`.

The loading structure therefore follows the component's responsive text treatment rather than showing a generic block unrelated to the final layout.

```mermaid
flowchart TD
    Start["Render Component"] --> ScopeCheck{{"Loading Scope Active?"}}
    ScopeCheck -->|"Yes"| Loading["Render Two Skeleton Groups"]
    ScopeCheck -->|"No"| PropCheck{{"Loading Prop or Missing Story?"}}
    PropCheck -->|"Yes"| Loading
    PropCheck -->|"No"| SubtitleCheck{{"Subtitle Present?"}}
    SubtitleCheck -->|"Yes"| SubtitlePath["Render Subtitle, Then Labeled Fix"]
    SubtitleCheck -->|"No"| FallbackPath["Render Fix as Recap, Then Empty Fix Row"]
```

## Data Flow

The component's data flow is synchronous and one-directional. It receives a small view model, derives the two display lines, and emits markup. There is no request lifecycle inside the module.

```mermaid
sequenceDiagram
    participant Parent as Parent Security Story Surface
    participant Digest as Security Story Digest Lines
    participant Scope as Loading Scope
    participant UI as Digest UI
    Parent->>Digest: Provide story and optional loading flag
    Digest->>Scope: Read ambient loading state
    Scope-->>Digest: Return loading status
    alt loading is active
        Digest->>UI: Render two responsive skeleton groups
    else story is ready
        Digest->>Digest: Select subtitle or fixLine as recap
        Digest->>Digest: Select separate fix only when subtitle exists
        Digest->>UI: Render recap and fix rows
    end
```

## Layout and Typography

The shared `DIGEST_LINE_CLASS` controls the final rows. Its behavior is designed around a compact, stable digest:

- Text is clamped to two lines by default.
- The minimum height is two line-heights by default.
- At the content-medium breakpoint, text is clamped to one line.
- At the same breakpoint, the minimum height becomes one line-height.
- The text uses the secondary OpenFrame text color and the H4 text style.

Each rendered line receives a `title` value containing its full text when text exists. This lets users inspect content that is visually clamped. The empty fix row receives no meaningful title because its value is undefined.

The loading variant mirrors these responsive dimensions. Phone layouts show two skeleton lines per row, while content-medium layouts show one line per row. This reduces layout shift when the real story text replaces the placeholders.

## Component Interaction

Security Story Digest Lines composes three shared primitives and one shared copy constant:

| Dependency | Role in this module |
| --- | --- |
| `SecurityStorySummary` | Supplies the type contract for `subtitle` and `fixLine`. |
| `SECURITY_STORY_FIX_LABEL` | Provides the standard label shown before a separate fix line. |
| `TextLineSkeleton` | Draws responsive loading placeholders. |
| `useLoadingScope` | Contributes ambient loading state from the surrounding UI tree. |
| `Span` | Preserves inherited typography for the fix label. |

The dependency relationship is presentation-oriented:

```mermaid
flowchart LR
    SummaryType["SecurityStorySummary Type"] --> Digest["Security Story Digest Lines"]
    FixCopy["Security Story Fix Copy"] --> Digest
    LoadingPrimitive["Text Line Skeleton"] --> Digest
    LoadingContext["Loading Scope Hook"] --> Digest
    Typography["Span Typography Primitive"] --> Digest
    Digest --> StorySurface["Security Story Card or Detail Surface"]
```

## State and Invariants

The module has no local React state. Its output is determined by the incoming story, the explicit loading prop, and the ambient loading scope.

Important invariants are:

1. A loading render always contains two skeleton groups.
2. A loaded render always contains two digest rows.
3. A subtitle takes precedence over `fixLine` as the primary recap.
4. A missing subtitle causes `fixLine` to become the primary recap.
5. The separate labeled fix row is populated only when a subtitle exists.
6. The fix label is applied only to the separate fix row, never to the fallback recap.
7. Responsive skeleton and text counts match the intended phone and content-medium layouts.

These invariants make a collection of security story cards visually aligned even when stories have different combinations of summary content.

## Process Examples

### Complete Summary

Given a story with both fields:

- `subtitle`: `The endpoint exposed a risky configuration.`
- `fixLine`: `Enable the recommended hardening policy.`

The output is conceptually:

1. The endpoint exposed a risky configuration.
2. The configured fix label followed by Enable the recommended hardening policy.

### Fix-Only Summary

Given a story with no subtitle and a fix line:

- `subtitle`: absent
- `fixLine`: `Enable the recommended hardening policy.`

The output is conceptually:

1. Enable the recommended hardening policy.
2. An empty reserved row.

The fix is not duplicated and is not given a second fix label.

### Missing Story or Active Loading

When the story is absent, the explicit loading prop is true, or the loading scope is active, the component does not render partial story content. It renders two skeleton groups instead, allowing the parent surface to retain its expected geometry.

## Accessibility and User Experience

The full text of each non-empty digest line is exposed through its `title` value, which helps users inspect text that has been clamped by the responsive layout. The component also retains the semantic distinction between the recap and fix rows through separate paragraph elements.

The component does not add an interactive control, link, or action handler. Keyboard behavior, navigation, and remediation actions remain the responsibility of the containing security story surface.

## Error Handling and Edge Cases

The component does not throw for an omitted story. Instead, the omission is interpreted as a loading condition. Nullish subtitle handling is also deliberate:

- A nullish subtitle falls back to `fixLine`.
- A nullish fix line produces an empty second row when a subtitle exists.
- The empty row remains in the DOM structure so adjacent stories retain consistent height behavior.

Because the component accepts only summary fields and performs no I/O, network failures and malformed full story records are outside its scope. Upstream data preparation should provide strings that are suitable for display.

## Maintenance Guidance

When changing this module, preserve the following contracts:

- Keep the two-row loaded structure and two-group loading structure synchronized.
- Update the loading skeleton behavior if the responsive text layout changes.
- Reuse `SECURITY_STORY_FIX_LABEL` rather than introducing a local label.
- Keep the `Pick` type narrow unless the component genuinely needs additional story fields.
- Preserve the fallback behavior that prevents duplicate fix text.
- Verify the content-medium breakpoint behavior whenever typography or line-clamp classes change.

For implementation details and the authoritative source, consult the [Security Story Digest Lines source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-digest-lines.tsx).
