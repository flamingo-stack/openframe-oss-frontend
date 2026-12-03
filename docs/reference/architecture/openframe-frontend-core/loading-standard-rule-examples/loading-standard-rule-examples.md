# Loading Standard Rule Examples

The Loading Standard Rule Examples module is a fixture catalog for the loading-standard static-analysis engine. It pairs intentionally non-compliant source trees with compliant source trees so the library and host applications can verify that loading rules detect the unwanted pattern without rejecting the recommended pattern.

The module is not a runtime loading component. It does not render a loading state, fetch data, or register a route. Instead, it supplies small in-memory file trees to the loading-standard analyzer and its gate tests.

## Module Scope

The module is published by the OpenFrame Frontend Core library and consumed by applications that run the loading-standard checks. Its source is maintained in the library repository:

[Loading Standard Rule Examples source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/loading-standard/rule-examples.mjs)

The module exports one public value:

| Export | Shape | Purpose |
| --- | --- | --- |
| `RULE_EXAMPLES` | Array of example objects | Defines failing and passing source trees for each loading-standard rule. |

Each example has this conceptual shape:

```typescript
type RuleExample = {
  rule: string;
  name?: string;
  fail: Record<string, string>;
  pass: Record<string, string>;
};
```

The `fail` and `pass` records map paths relative to a synthetic `src/` directory to source text. The analyzer evaluates those records as project files rather than reading files from the host application.

## Architectural Role

The module sits between the loading-standard test harness and the analyzer. The test harness creates a project from each source tree, invokes the analyzer with the example's rule, and checks the result in both directions:

- The failing tree must report the named rule.
- The passing tree must not report the named rule.
- The optional `name` identifies a second form of an existing rule without changing its rule ID.

```mermaid
flowchart LR
    Harness["Library and host gate tests"] --> Fixtures["RULE_EXAMPLES"]
    Fixtures --> FailTree["Failing source tree"]
    Fixtures --> PassTree["Passing source tree"]
    FailTree --> Analyzer["Loading-standard analyzer"]
    PassTree --> Analyzer
    Analyzer --> Findings["Rule findings"]
    Findings --> Assertions["Expected fail and pass assertions"]
```

This arrangement makes the examples executable specifications. A rule implementation can change internally, but it must continue to distinguish the pinned anti-pattern from the approved form.

## Data Model

### Example Records

Each record contains:

- `rule`: The analyzer rule ID, such as `ONE_SWITCH` or `ITEM_MARK`.
- `name`: An optional description for a supplementary case that exercises another form of the same rule.
- `fail`: A source tree that is expected to produce a finding.
- `pass`: A source tree that is expected to produce no finding.

The source trees are deliberately minimal. They use representative imports, JSX, comments, props, and expressions rather than complete application modules. This keeps the fixtures focused on syntax and relationships that the analyzer must understand.

### Shared Fixture Builders

Three local builders reduce repeated fixture boilerplate:

| Builder | Role |
| --- | --- |
| `CHILD` | Provides a child component that combines `useLoadingScope()` with a loading prop and renders a child skeleton while loading. |
| `component(body)` | Wraps a body in a generic `Thing` component with loading-related props. |
| `switching(body)` | Wraps a body in a component that defines `isLoading` as `useLoadingScope() || loading`. |

These builders are test data helpers, not public library APIs. They make examples consistent while keeping each rule case readable.

## Rule Coverage

The catalog covers 25 rule IDs and 30 total example records. Several rule IDs have named supplementary cases because a single anti-pattern can appear in more than one syntactic form.

| Rule | What the failing example pins | What the passing example demonstrates |
| --- | --- | --- |
| `ONE_SWITCH` | A parent selects a child skeleton even though the child switches itself. | The parent renders the child and places loading ownership in a loading wrapper. |
| `NO_SCOPE_SWITCH` | A parent renders a skeleton for a component that does not own a loading switch. | The parent renders the component itself. |
| `PROP_ONLY_SWITCH` | A component switches only on its loading prop. | Loading combines `useLoadingScope()` with the prop, or uses a loading context. |
| `NOTHING_WHILE_LOADING` | Loading produces `null` or an empty branch. | Loading renders a skeleton, or explicitly marks an optional region. |
| `SPINNER` | A standalone spinner or spinning element represents loading. | A submit action may retain a localized progress mark inside a button. |
| `LOADER_COMPONENT` | A loader component is selected as a page or component state. | Content is rendered through a loading wrapper. |
| `LOADING_TEXT` | Literal `Loading` text is used as the visible loading state. | A structured loading component and accessible status label are used. |
| `OWN_PULSE` | A component creates its own pulse animation or skeleton color. | Shared library skeleton primitives provide the loading appearance. |
| `SUSPENSE_FALLBACK` | Suspense is used without the standard loading fallback contract. | The standard loading wrapper replaces raw Suspense usage. |
| `RAW_SUSPENSE` | Raw Suspense uses an arbitrary fallback. | `LoadingSuspense` owns the fallback and loading scope. |
| `PAGE_BOUNDARY` | A loading boundary wraps a whole page, layout, or page-level slot. | The page renders its static frame and delegates loading ownership. |
| `BOUNDARY_OWNER` | A parent places the boundary around a child component. | The component that owns the read returns its own boundary and reader. |
| `HAND_PAIR` | A manually paired Suspense or loading region is assembled. | Standard loading wrappers express the pair. |
| `WHOLE_VIEW_SKELETON` | A whole-view skeleton is exported. | Small skeletons remain valid, while a complete view renders in a loading scope. |
| `FOLD_PROP` | A `fold` prop controls skeleton rendering. | A named `skeletonCount` or page-size value describes the full count. |
| `DEPRECATED_SKELETON` | A deprecated skeleton is imported and rendered. | The owning component is rendered instead. |
| `RETIRED_API` | A retired loading API or hold component is used. | The current placeholder or hold API is used. |
| `TYPED_COUNT` | A literal or indirectly typed count controls loading rows. | A named page-size or skeleton-count constant supplies the count. |
| `COUNT_SOURCE` | A count comes from an arbitrary module value or runtime computation. | A named page-size constant or explicitly supplied count is used. |
| `COUNT_CAP` | A loading list caps a page size or uses a different visible count. | The skeleton draws the complete page size. |
| `HIDDEN_ITEMS` | Loading items are hidden at a breakpoint. | All loading items remain represented at every width. |
| `ITEM_MARK` | Loading list items lack `data-loading-item` or `loadingItemProps`. | Each loading item is marked for analysis and presentation. |
| `OPTIONAL_MARK` | Content omitted during loading lacks `data-loading-optional`. | Optional content is marked, while required content has an explicit loading state. |
| `PAGE_CODE` | Route page code directly draws skeletons. | Route code renders components that own their loading behavior. |
| `OPT_OUT` | An opt-out comment is malformed or does not suppress a real finding. | A rule-specific comment includes a reason and suppresses the intended case. |

## Supplementary Example Forms

The catalog adds named cases where one rule has important variants:

- `RETIRED_API` includes a legacy `Hold*` stand-in and its replacement.
- `TYPED_COUNT` covers a literal default prop, a local object field, and a module constant list mapped during loading.
- `COUNT_SOURCE` covers a call result, a value derived from the read, and typed rows added to a named constant.

These cases prevent a future analyzer change from fixing only the first syntax pattern while allowing equivalent forms through.

## Processing Flow

The analyzer's project API accepts a project, optional rule selection, optional trees, page-code detection, boundary metadata, exemptions, and an optional file list. The fixtures are designed to work with that API by representing every file as text at a relative path.

```mermaid
flowchart TD
    Start["Select one rule example"] --> Build["Build synthetic project from fail or pass map"]
    Build --> Scope["Resolve relative file paths and reportable trees"]
    Scope --> Rules["Enable the example rule"]
    Rules --> Analyze["Analyze each selected source file"]
    Analyze --> Match["Match syntax and component relationships"]
    Match --> Result["Return findings"]
    Result --> Expect["Compare result with expected fail or pass outcome"]
```

For a failing tree, a finding is expected for the example's `rule`. For a passing tree, the absence of that rule is the expected result. This validates both detection and non-detection, which is important for rules that distinguish a prohibited loading pattern from a visually similar approved pattern.

## Component Interactions

`RULE_EXAMPLES` is data-only, but its meaning depends on nearby loading-standard components in OpenFrame Frontend Core:

- The loading-standard engine supplies rule IDs, descriptions, project analysis, and finding formatting.
- Loading-scope primitives represent the standard ownership model that many passing fixtures expect.
- Loading wrappers replace hand-built Suspense, loader, and skeleton combinations.
- Shared skeleton primitives replace locally authored pulse and whole-view loading implementations.
- The host application's gate test supplies the entry point and confirms that the same standard applies outside the library repository.

```mermaid
flowchart LR
    Examples["RULE_EXAMPLES"] --> Engine["Loading-standard engine"]
    Engine --> RuleIds["Rule IDs and descriptions"]
    Engine --> Project["Synthetic project analysis"]
    Scope["Loading-scope primitives"] -.-> Examples
    Wrappers["Loading wrappers"] -.-> Examples
    Skeletons["Shared skeleton primitives"] -.-> Examples
    Engine --> HostGate["Host application gate"]
```

The dashed relationships represent conventions encoded by the passing source, not runtime imports made by `rule-examples.mjs`.

## Loading Ownership Model

The passing examples consistently express one architectural principle: the component that performs or owns a data read should own the loading boundary, while static page structure should render immediately. A reader inside that boundary can use the loading scope to draw its own loading form.

```mermaid
sequenceDiagram
    participant Page as Page frame
    participant Owner as Boundary owner
    participant Scope as Loading scope
    participant Reader as Data reader
    Page->>Owner: Render component
    Owner->>Scope: Establish loading context
    Scope->>Reader: Render reader
    Reader-->>Scope: Draw skeleton while loading
    Reader-->>Scope: Draw data when ready
    Scope-->>Owner: Return loading-aware content
    Owner-->>Page: Preserve static frame
```

This model explains several rules together: `PAGE_BOUNDARY`, `BOUNDARY_OWNER`, `ONE_SWITCH`, `NO_SCOPE_SWITCH`, `PROP_ONLY_SWITCH`, and `PAGE_CODE` all protect boundary ownership and prevent duplicated loading decisions.

## Count and Item Conventions

The list-oriented examples encode a second group of conventions:

1. Name a page size, limit, or skeleton count with a descriptive constant.
2. Render the complete skeleton count rather than a breakpoint-specific subset.
3. Mark loading items with `data-loading-item` or the shared `loadingItemProps` helper.
4. Mark content that is intentionally absent during loading with `data-loading-optional`.
5. Avoid deriving the skeleton shape from opaque calls, arbitrary module arrays, or ad hoc caps.

These conventions let the analyzer recognize the intended loading structure and let the UI preserve stable layout across loading and loaded states.

```mermaid
flowchart TD
    Count["Named page size or skeleton count"] --> Items["Complete loading item set"]
    Items --> Mark["data-loading-item or loadingItemProps"]
    Optional["Intentionally absent content"] --> OptionalMark["data-loading-optional"]
    Items --> Stable["Stable layout at every breakpoint"]
    OptionalMark --> Stable
```

## Maintenance Guidance

When adding or changing a loading-standard rule:

1. Add at least one minimal failing tree that isolates the prohibited form.
2. Add a passing tree that uses the preferred standard form rather than merely changing an identifier.
3. Reuse `CHILD`, `component`, or `switching` when the case needs the common loading setup.
4. Add a `name` when the case is a supplementary form of an existing rule.
5. Keep paths relative to `src/` and keep source trees small enough to explain in a test failure.
6. Verify that the failing tree reports the intended rule and that the passing tree reports no instance of it.
7. If a rule's accepted syntax changes, update both the fixture and the rule's implementation contract together.

Avoid using these fixtures as application examples without context. They intentionally contain invalid code patterns, simplified imports, and synthetic components so that the analyzer can test one rule at a time.

## Testing Invariants

The module's central invariants are:

- Every `fail` tree must trigger its declared rule.
- Every `pass` tree must avoid its declared rule.
- Supplementary cases must remain associated with the same rule ID.
- Fixture paths must resolve consistently from the synthetic `src/` root.
- A rule-specific opt-out must include a reason and must suppress only the intended rule.
- Changes to shared loading primitives should be checked against both library tests and host application gate tests.

Together, these invariants turn `RULE_EXAMPLES` into a compatibility boundary between the loading-standard engine and the applications that enforce it.

## Limitations

The module does not define the analyzer's parsing algorithm, rule severity, configuration defaults, or finding presentation. Those behaviors belong to the loading-standard engine and its callers. The examples document expected classifications only; they do not prove that every possible source form is covered.

The examples also do not execute React components. JSX, imports, and hooks appear as source text so static analysis can inspect them. Runtime behavior, accessibility behavior, and visual fidelity must be verified by the components and tests that implement the loading standard.
