# Searched For

The Searched For module provides the standardized trailing message used by list-search interfaces when a submitted search term does not match any records. It separates the value the interface ultimately searched for from the original text entered by the user, allowing a caller to explain corrections such as misspelled names or normalized search values consistently.

The module is implemented in the OpenFrame Frontend Core library and is consumed at runtime by applications such as `apps/web` in OpenFrame OSS Frontend.

## Purpose And Scope

Searched For is a small presentational React component with one responsibility: render the sentence fragment that follows a list's result count or a “Showing …” label when no records match the original query.

It renders the following structure:

- The literal connector `for`.
- The interpreted search value in a `span` with the `text-ods-text-primary` class.
- The sentence `Nothing matches` followed by the original search text in typographic quotation marks.

The component does not perform searching, correction, normalization, filtering, loading, or empty-state decisions. The parent list-search flow is responsible for calculating both displayed values and deciding when Searched For should be rendered.

## Library And Source

| Item | Value |
| --- | --- |
| Library | OpenFrame Frontend Core |
| Artifact | `@flamingo-stack/openframe-frontend-core` |
| Source component | `SearchedFor` |
| Source file | `openframe-frontend-core/src/components/shared/list-search/searched-for.tsx` |
| Repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source link | [searched-for.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/list-search/searched-for.tsx) |

## Architecture Overview

Searched For is a leaf-level view component. Search orchestration remains outside the component, while the component supplies the shared wording and minimal visual emphasis needed by list interfaces.

```mermaid
flowchart LR
    SearchController["List Search Controller"] -->|"supplies search state"| SearchedFor["Searched For"]
    SearchedFor -->|"renders message fragment"| ListStatus["List Status or Empty State"]
    SearchedFor -->|"uses class"| DesignTokens["ODS Text Styling"]
```

The component is intentionally not coupled to a data source. A parent can obtain search state from a local list, an API-backed query, or another search adapter, provided it supplies the two required strings.

## Component Contract

### Function Signature

```typescript
function SearchedFor({ searchedFor, search }: { searchedFor: string; search: string }): JSX.Element
```

### Props

| Prop | Type | Meaning | Rendering role |
| --- | --- | --- | --- |
| `searchedFor` | `string` | The interpreted, corrected, or normalized value used by the list search | Rendered after `for` and emphasized with `text-ods-text-primary` |
| `search` | `string` | The original text submitted or typed by the user | Rendered after `Nothing matches` inside typographic quotation marks |

Both props are required strings. The component does not define fallback values for an empty string, whitespace-only input, or missing correction. Those cases must be resolved by the caller before rendering.

## Rendering Behavior

The output is a React fragment rather than a standalone container. This allows the caller to place the message directly inside an existing status sentence or list header without introducing an additional block-level element.

Conceptually, the rendered text is:

```text
for <searchedFor>. Nothing matches “<search>”.
```

The `searchedFor` value is wrapped in a `span` whose class is `text-ods-text-primary`. The original `search` value is plain text in the returned fragment. React renders interpolated strings as text content, so the values are not treated as markup by this component.

### Example Interpretation

If the caller supplies `searchedFor` as `Alice Smith` and `search` as `Alic Smth`, the component produces the sentence fragment:

```text
for Alice Smith. Nothing matches “Alic Smth”.
```

The caller can prepend a result-count or status phrase, for example, a surrounding list status may read naturally as “Showing 0 results for Alice Smith. Nothing matches “Alic Smth”.” The count and surrounding punctuation are outside this component's responsibility.

## Data Flow

The component receives already-prepared display data and returns static presentation. No asynchronous operation or state transition occurs inside Searched For.

```mermaid
flowchart TD
    UserQuery["User enters search text"] --> SearchLogic["Search and correction logic"]
    SearchLogic --> InterpretedValue["Calculate searchedFor"]
    SearchLogic --> OriginalValue["Preserve search"]
    InterpretedValue --> ComponentProps["Pass both string props"]
    OriginalValue --> ComponentProps
    ComponentProps --> SearchedForView["Render Searched For"]
    SearchedForView --> ListMessage["Display no-match message"]
```

The distinction between the two values is the key behavior: `searchedFor` describes what the list understood or searched for, while `search` preserves what the user entered. Keeping both values visible helps users recognize why the result set is empty.

## Interaction With List Search

Searched For belongs to the shared list-search presentation area next to related concepts such as search bars and list toolbars. Those surrounding controls are responsible for collecting input, applying filters, and selecting the appropriate empty or status state. Searched For only supplies the reusable wording for the corrected-query case.

A typical parent flow is:

1. Read the user's search input.
2. Apply the list's matching, correction, or normalization rules.
3. Determine that the resulting list contains no matching records.
4. Decide whether the corrected-query message is appropriate.
5. Render Searched For with the interpreted value and original input.
6. Place the returned fragment within the list's status or empty-state layout.

```mermaid
sequenceDiagram
    participant User
    participant List as List Search UI
    participant Logic as Search Logic
    participant View as Searched For
    User->>List: Enter search text
    List->>Logic: Submit or update query
    Logic-->>List: Return interpreted value and original query
    List->>Logic: Check matching records
    Logic-->>List: No records found
    List->>View: Pass searchedFor and search
    View-->>List: Return message fragment
    List-->>User: Show corrected-query explanation
```

## Usage Pattern

A parent should render Searched For only when it has meaningful values for both props and when the surrounding list state represents a no-match condition. The component does not enforce that condition itself.

```tsx
import { SearchedFor } from '@flamingo-stack/openframe-frontend-core';

function EmptySearchMessage() {
  return (
    <p>
      Showing 0 results <SearchedFor searchedFor="Alice Smith" search="Alic Smth" />
    </p>
  );
}
```

The import path shown above represents the library artifact that provides the component. The exact export surface used by an application should follow the package's configured public exports.

## Styling And Layout

Searched For contributes one styling hook: `text-ods-text-primary` on the interpreted search value. This gives the corrected or normalized value visual emphasis while leaving the original query in the surrounding text style.

The component does not define:

- Margins, padding, display mode, or responsive behavior.
- Typography for the surrounding sentence.
- Empty-state icons, actions, or illustrations.
- A wrapper element or layout container.
- A separate style for the original query.

The parent controls the placement and semantic container. Because the return value is a fragment, the parent should provide any paragraph, status region, or other suitable text container required by the surrounding interface.

## Text And Localization Considerations

The sentence is hard-coded in the component and uses English wording and typographic quotation marks. There are no localization props or translation hooks in the implementation. Applications that require localized copy would need a localized component or a change to the shared library rather than passing translated sentence fragments through the existing props.

The component also does not escape, truncate, or transform either string before rendering. Search correction and display formatting therefore belong upstream. Long queries, unusual whitespace, and casing are rendered according to the values supplied by the parent.

## State And Error Handling

Searched For is stateless and deterministic:

- It does not read browser state.
- It does not issue network requests.
- It does not subscribe to search events.
- It does not throw application-specific errors for no results.
- It does not decide whether a query is misspelled or corrected.

For a given pair of strings, it always returns the same message fragment. Empty-result detection, query correction failures, and loading transitions must be handled by the consuming list-search flow.

## Testing Guidance

Tests for consumers or the shared component should verify the observable contract rather than implementation details:

- The interpreted `searchedFor` value appears after `for`.
- The original `search` value appears after `Nothing matches`.
- The message includes the expected punctuation and typographic quotation marks.
- The interpreted value receives the `text-ods-text-primary` class.
- The component can be embedded inside a parent text container without adding an unexpected wrapper.
- Values containing characters such as apostrophes or angle brackets remain text content rather than becoming markup.

Parent-level tests should additionally verify that Searched For is shown only for the intended no-match and corrected-query state, and that the two props are mapped to the correct source values.

## Maintenance Notes

Changes to this component affect the wording and presentation of no-match messages across consumers of OpenFrame Frontend Core. Before changing the sentence, punctuation, quotation style, prop names, or CSS class, review all consumers of the shared library and the list-search empty-state conventions that depend on this standardized copy.

The safest extension pattern is to preserve the component's narrow responsibility: keep search decisions and data preparation in the parent, and keep Searched For focused on rendering the shared message fragment.
