# Features Changelog Sections Manager

The Features Changelog Sections Manager is a client-side React component from the `@flamingo-stack/openframe-frontend-core` library. It groups four product-release changelog categories into one bordered editor: Features Added, Bugs Fixed, Improvements, and Breaking Changes. The component owns no persisted data; instead, it receives each category as an array and reports edits through the corresponding callback.

The implementation is supplied by the [OpenFrame OSS Library changelog sections manager source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/changelog-sections-manager.tsx). In this repository, the application consumes the library package through the frontend core dependency.

## Purpose and Scope

The Features Changelog Sections Manager provides the composition layer for editing a release's categorized changelog. Its responsibilities are to:

- Present a consistent Changelog container and four fixed sections.
- Pass each section's entries to a reusable `ChangelogManager`.
- Route changes from each section to the matching parent callback.
- Forward the `expandAll` behavior to every section.
- Allow an optional CSS class to extend the outer container styling.

Entry creation, editing, deletion, expansion, and optional field handling are delegated to `ChangelogManager`. Persistence, validation, API requests, and release submission are outside this component's responsibility.

## Architecture Overview

The component is a thin composition boundary. The parent owns the four arrays, the section manager maps those arrays to labeled editors, and each nested manager emits an updated array when a user changes a section.

```mermaid
flowchart TD
    Parent["Release editor parent"] --> Sections["ChangelogSectionsManager"]
    Sections --> Features["ChangelogManager: Features Added"]
    Sections --> Bugs["ChangelogManager: Bugs Fixed"]
    Sections --> Improvements["ChangelogManager: Improvements"]
    Sections --> Breaking["ChangelogManager: Breaking Changes"]
    Features --> FeatureEntries["ChangelogEntry[]"]
    Bugs --> BugEntries["ChangelogEntry[]"]
    Improvements --> ImprovementEntries["ChangelogEntry[]"]
    Breaking --> BreakingEntries["ChangelogEntry[]"]
    FeatureEntries --> Parent
    BugEntries --> Parent
    ImprovementEntries --> Parent
    BreakingEntries --> Parent
```

### Component Relationships

| Component or type | Role | Ownership |
| --- | --- | --- |
| `ChangelogSectionsManager` | Groups and labels the four changelog editors | OpenFrame OSS Library, consumed by this application |
| `ChangelogManager` | Provides add, edit, expand, and remove interactions for one category | OpenFrame OSS Library |
| `ChangelogEntry` | Describes one changelog item | OpenFrame OSS Library product-release types |
| Parent release form | Stores arrays and decides how changes are persisted or submitted | Application integration |

## Public Contract

The component accepts the following props through its internal `ChangelogSectionsManagerProps` interface.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `featuresAdded` | `ChangelogEntry[]` | Required | Entries displayed under Features Added |
| `bugsFixed` | `ChangelogEntry[]` | Required | Entries displayed under Bugs Fixed |
| `improvements` | `ChangelogEntry[]` | Required | Entries displayed under Improvements |
| `breakingChanges` | `ChangelogEntry[]` | Required | Entries displayed under Breaking Changes |
| `onFeaturesAddedChange` | `(entries: ChangelogEntry[]) => void` | Required | Receives the next Features Added array |
| `onBugsFixedChange` | `(entries: ChangelogEntry[]) => void` | Required | Receives the next Bugs Fixed array |
| `onImprovementsChange` | `(entries: ChangelogEntry[]) => void` | Required | Receives the next Improvements array |
| `onBreakingChangesChange` | `(entries: ChangelogEntry[]) => void` | Required | Receives the next Breaking Changes array |
| `className` | `string` | `''` | Additional classes appended to the outer container |
| `expandAll` | `boolean` | `false` | Requests all entries in all sections to be expanded |

The component is exported as a named export:

```typescript
import { ChangelogSectionsManager } from '@flamingo-stack/openframe-frontend-core';
```

The exact package export surface may vary by consuming build configuration; the source component itself is named `ChangelogSectionsManager`.

### Changelog Entry Shape

Each item follows the library's `ChangelogEntry` interface:

```typescript
interface ChangelogEntry {
  title: string;
  description?: string;
  visibility?: 'public' | 'internal';
  tag?: string;
}
```

The section manager does not interpret these fields. It passes entries to `ChangelogManager`, which edits `title`, `description`, and any fields enabled by its own configuration. In the default configuration used here, no tag options or visibility toggle are supplied, so the section wrapper exposes the standard title and description editor.

## Rendered Structure

The outer element is a `div` with these base classes:

- `space-y-6` separates the heading and sections vertically.
- `rounded-lg` and `border border-ods-border` create the grouped panel.
- `bg-ods-card` applies the card surface.
- `p-6` provides the panel padding.
- `className` is appended after the base classes for consumer customization.

The panel heading is an `h3` with the visible text `Changelog`. The four nested managers are rendered in this fixed order:

1. Features Added
2. Bugs Fixed
3. Improvements
4. Breaking Changes

The component does not conditionally hide empty sections. Each nested manager remains visible and presents its own empty state when its array has no entries.

## Data Flow

The arrays move downward as props, while updated arrays move upward through callbacks. The section manager does not clone, merge, filter, or normalize the arrays itself.

```mermaid
sequenceDiagram
    participant Form as Release form
    participant Sections as Sections manager
    participant Editor as Section editor
    Form->>Sections: Provide entries and change callbacks
    Sections->>Editor: Provide one array, label, callback, expandAll
    Editor->>Editor: User adds, edits, expands, or removes an entry
    Editor-->>Sections: Invoke section-specific callback
    Sections-->>Form: Forward updated ChangelogEntry[]
    Form->>Sections: Re-render with updated state
```

### Change Routing

| Rendered section | Input prop | Nested `ChangelogManager` callback |
| --- | --- | --- |
| Features Added | `featuresAdded` | `onFeaturesAddedChange` |
| Bugs Fixed | `bugsFixed` | `onBugsFixedChange` |
| Improvements | `improvements` | `onImprovementsChange` |
| Breaking Changes | `breakingChanges` | `onBreakingChangesChange` |

This one-to-one mapping prevents entries from one category from being sent to another category's state handler.

## Interaction and State Boundaries

`ChangelogSectionsManager` is declared with `'use client'`, so it is intended for a client-rendered React boundary. The wrapper itself is stateless. Interactive state lives in each nested `ChangelogManager` instance.

```mermaid
flowchart LR
    Input["Parent state"] --> Props["Section props"]
    Props --> Render["Four section editors"]
    Render --> Action["User action"]
    Action --> Local["Nested expansion state"]
    Action --> Callback["Section change callback"]
    Callback --> Input
```

The nested manager's behavior includes:

- Adding a blank entry and expanding it immediately.
- Editing the title and description fields.
- Expanding or collapsing individual entries.
- Removing an entry and reindexing expanded entries after removal.
- Expanding all existing entries when `expandAll` is enabled.
- Expanding entries appended while `expandAll` remains enabled.
- Showing an empty-state message when a section has no entries.

Because expansion state is local to each nested manager, expanding an entry in one category does not affect the other categories except when the shared `expandAll` prop requests expansion across all four managers.

## Expand-All Behavior

The `expandAll` prop is forwarded unchanged to each nested manager. Its intended use is to reveal entries after an automated enrichment step has populated or appended content.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: expandAll is true
    Expanded --> Expanded: new entries arrive while enabled
    Expanded --> Collapsed: expandAll becomes false and user collapses items
    Collapsed --> Expanded: user expands an item
    Expanded --> Collapsed: user collapses an item
```

The section wrapper does not track whether all entries are expanded. That synchronization is handled independently by each `ChangelogManager`, including initial expansion and entry-count changes.

## Typical Integration Pattern

A parent release form generally keeps each category in its own state slot and passes a setter-like callback to the component.

```tsx
const [featuresAdded, setFeaturesAdded] = useState<ChangelogEntry[]>([]);
const [bugsFixed, setBugsFixed] = useState<ChangelogEntry[]>([]);
const [improvements, setImprovements] = useState<ChangelogEntry[]>([]);
const [breakingChanges, setBreakingChanges] = useState<ChangelogEntry[]>([]);

<ChangelogSectionsManager
  featuresAdded={featuresAdded}
  bugsFixed={bugsFixed}
  improvements={improvements}
  breakingChanges={breakingChanges}
  onFeaturesAddedChange={setFeaturesAdded}
  onBugsFixedChange={setBugsFixed}
  onImprovementsChange={setImprovements}
  onBreakingChangesChange={setBreakingChanges}
  expandAll={isEnrichmentComplete}
/>
```

The parent remains responsible for deciding whether blank titles are acceptable, how entries are serialized, and when the release is saved or published. The nested editor marks title as required in its UI, but the section wrapper performs no validation itself.

## Process Flow

```mermaid
flowchart TD
    Start["Parent renders release form"] --> Receive["Receive four entry arrays"]
    Receive --> Build["Build Changelog panel"]
    Build --> Sections["Render four labeled editors"]
    Sections --> Empty{"Section has entries?"}
    Empty -->|"No"| EmptyState["Show section empty state"]
    Empty -->|"Yes"| Items["Show entry headers"]
    EmptyState --> User["User chooses an action"]
    Items --> User
    User --> Add["Add or edit entry"]
    User --> Remove["Remove entry"]
    User --> Expand["Expand or collapse entry"]
    Add --> Notify["Invoke matching callback"]
    Remove --> Notify
    Expand --> Local["Update nested local expansion state"]
    Notify --> Parent["Parent updates its category state"]
    Parent --> Start
    Local --> Render["Nested editor re-renders"]
```

## Dependency and Runtime Context

The Features Changelog Sections Manager is not an API client and does not communicate directly with a backend. At runtime, it is assembled from the frontend core library consumed by OpenFrame OSS Frontend.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core package"]
    Package --> Sections["ChangelogSectionsManager"]
    Sections --> Manager["ChangelogManager"]
    Sections --> ReleaseType["ChangelogEntry type"]
    Manager --> Ui["Library form controls"]
    App --> Persistence["Application save or publish flow"]
    Persistence -.-> Sections
```

The package version consumed by this repository is `@flamingo-stack/openframe-frontend-core@0.0.977` from the package preview URL recorded in the repository ecosystem metadata. The component source is maintained in the separate OpenFrame OSS Library repository, while application state and persistence remain in the consuming frontend.

## Accessibility and UX Considerations

The section manager delegates controls and labels to `ChangelogManager`. The resulting interaction model includes:

- Clearly labeled category headings.
- A visible Add Entry action for each category.
- Expand and collapse controls for individual entries.
- A destructive remove action for each entry.
- Inline title and description fields when an entry is expanded.
- An empty-state explanation for categories without entries.

The wrapper should be placed in a form layout where the surrounding page supplies the release context and any save or cancel actions. Since the component only forwards callbacks, keyboard handling, validation messaging, and submission feedback are determined by the nested controls and the parent form.

## Failure Modes and Edge Cases

- **Empty arrays:** A section renders normally and shows its empty state; no fallback data is generated.
- **Missing optional descriptions:** The nested editor uses an empty string for the description field while editing.
- **Blank titles:** The nested editor displays a placeholder-style `New entry` label until a title is entered. The wrapper does not reject the item.
- **Removing entries:** The nested manager removes only the selected index and updates its local expanded-index set.
- **Enrichment appends entries:** With `expandAll` enabled, the nested manager expands the newly available entries.
- **Custom classes:** `className` is appended to the outer class list. Consumers should avoid overriding layout or contrast classes unintentionally.
- **Unexpected callback behavior:** The wrapper assumes each callback accepts a complete replacement array. It does not retry, debounce, or reconcile callback failures.

## Testing Guidance

Tests for an integration using this component should verify the composition contract rather than re-test every nested editor detail:

1. Render all four category labels in the expected order.
2. Provide distinct arrays and verify that an edit in one category invokes only its matching callback.
3. Verify that `className` appears on the outer panel.
4. Verify that `expandAll` is passed through so populated sections open when requested.
5. Verify empty arrays remain represented by visible section empty states.
6. Verify the parent receives complete replacement arrays after add, edit, and remove actions.

The nested `ChangelogManager` owns the detailed interaction tests for entry expansion, index adjustment, and field editing.

## Maintenance Notes

When extending this module:

- Add a new category by introducing both an entry prop and a matching change callback, then render a new `ChangelogManager` in the intended order.
- Keep category-to-callback mapping explicit to avoid cross-category state updates.
- Preserve the shared `expandAll` behavior unless a category-specific expansion policy is intentionally required.
- Keep persistence and validation in the consuming form or data layer.
- Update the library source and its package contract together when changing `ChangelogEntry` semantics.

The component's current implementation is intentionally small: it provides layout and wiring, while the reusable section editor provides behavior.
