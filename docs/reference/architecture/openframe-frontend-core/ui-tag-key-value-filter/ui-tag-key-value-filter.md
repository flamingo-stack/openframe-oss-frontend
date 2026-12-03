# Ui Tag Key Value Filter

The Ui Tag Key Value Filter module provides a controlled React filter for hierarchical tags. It presents a list of tag keys first, then renders a value list for every active key. Selections are exchanged with the parent as strings in `key:value` format, allowing the filter state to be stored, queried, or translated by the surrounding application.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. Its source is [`tag-key-value-filter.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tag-key-value-filter.tsx).

## Purpose and Scope

Ui Tag Key Value Filter is responsible for the presentation and interaction model of a two-level tag filter:

- It displays configured tag keys as checkboxes.
- It derives active keys from the controlled `selectedTags` collection.
- It reveals value checkboxes only for active keys.
- It preserves an empty `key:` marker when a key is active but has no selected values.
- It reports every change through `onTagsChange` rather than owning persistent state.
- It delegates individual row rendering, counts, loading presentation, and checkbox interaction to `FilterCheckboxItem`.

It does not fetch keys or values, apply filtering to a data set, synchronize state with a URL, or interpret tag values beyond splitting each selected tag at its first colon.

## Architecture Overview

The module is a small controlled view layer. Configuration enters through `keys`, selection enters through `selectedTags`, and interaction leaves through `onTagsChange`.

```mermaid
flowchart TD
    Parent["Parent Filter State"] -->|"keys, selectedTags"| Filter["TagKeyValueFilter"]
    Filter --> Parse["Parse key:value tags"]
    Parse --> Active["Active key set"]
    Active --> KeyList["Tag key checkbox list"]
    Active --> ValueLists["Active key value sections"]
    KeyList --> Row["FilterCheckboxItem"]
    ValueLists --> Row
    Row -->|"checked change"| Toggle["Key or value toggle handler"]
    Toggle -->|"onTagsChange(tags)"| Parent
```

### Runtime Dependency

The module renders each key and value option with `FilterCheckboxItem`, also supplied by `@flamingo-stack/openframe-frontend-core`. That component provides the shared checkbox row behavior:

- A row click toggles the item unless it is disabled.
- The checkbox itself stops event propagation and reports its checked state.
- An optional numeric count is formatted for display.
- The shared loading scope can replace the row with a skeleton presentation.
- Focus styling and design-system classes are applied consistently with other filter controls.

The Ui Tag Key Value Filter does not pass `disabled`, `ariaLabel`, or per-row `className`; those capabilities remain available at the dependency level but are not exposed by this module's public props.

## Public API

### `TagValueOption`

Describes one selectable value within a tag key.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Value identifier used after the colon in a selected tag. |
| `label` | `string` | Yes | Human-readable value label. |
| `count` | `number` | No | Optional result count rendered at the end of the checkbox row. |

### `TagKeyConfig`

Describes one tag namespace and its available values.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `key` | `string` | Yes | Unique namespace identifier, such as `site` or `environment`. |
| `label` | `string` | Yes | Display name shown in the key list and the active value section heading. |
| `values` | `TagValueOption[]` | Yes | Values rendered when this key is active. |

### `TagKeyValueFilterProps`

| Property | Type | Required | Default | Description |
| --- | --- | --- | --- |
| `keys` | `TagKeyConfig[]` | Yes | — | Available tag keys and their values. |
| `selectedTags` | `string[]` | Yes | — | Controlled selection in `key:value` format. |
| `onTagsChange` | `(tags: string[]) => void` | Yes | — | Callback invoked after a key or value changes. |
| `keysTitle` | `string` | No | `Tag Keys` | Heading for the top-level key list. |
| `className` | `string` | No | — | Additional class name for the outer container. |

## Selection Data Model

Selections are represented as flat strings, while the component derives a nested lookup for rendering.

```text
selectedTags = ["site:chicago", "site:austin", "environment:production"]

selectedMap = {
  site: { "chicago", "austin" },
  environment: { "production" }
}
```

The parser uses the first colon as the separator:

- A tag without a colon is ignored for rendering and active-key detection.
- The substring before the first colon is the key.
- The remainder after the first colon is the value, so values may themselves contain colons.
- An empty value is valid and acts as an active-key marker.

For example, `service:region:west` is interpreted as key `service` and value `region:west`.

## State Derivation

The component uses memoized derivations so rendering depends only on the current controlled inputs.

1. `selectedMap` is built from `selectedTags` as `Map<string, Set<string>>`.
2. `activeKeys` is derived from the map's keys.
3. `activeKeyConfigs` filters `keys` to configurations whose `key` is active.
4. Each active key reads its selected values from `selectedMap`.
5. The key list is always visible; value sections are conditional on active keys.

```mermaid
flowchart LR
    Tags["selectedTags"] --> Map["selectedMap"]
    Map --> Keys["activeKeys"]
    Keys --> Configs["activeKeyConfigs"]
    Configs --> Sections["Rendered value sections"]
    Map --> Checks["Selected value sets"]
    Checks --> Sections
```

The `Set` representation gives constant-time membership checks for value rows and prevents duplicate values within the derived map. The original array is still used as the source for callback updates.

## Interaction Flows

### Activating a Key

When a key is checked, the component appends an empty marker, such as `site:`. The marker makes the key active immediately even though no concrete value is selected. The corresponding value section then appears.

When a key is unchecked, every selected tag beginning with that key's exact prefix, `${key}:`, is removed. This removes both concrete values and the empty marker.

```mermaid
sequenceDiagram
    participant User
    participant Filter as TagKeyValueFilter
    participant Parent
    User->>Filter: Check a tag key
    Filter->>Parent: onTagsChange([...selectedTags, "key:"])
    Parent-->>Filter: Render updated selectedTags
    Filter->>Filter: Derive active key and show values
```

### Selecting a Value

When a value is checked, the component removes the empty marker for that key and appends the concrete tag. For example, `site:` becomes `site:chicago`.

When a value is unchecked, the concrete tag is removed. If it was the last concrete value for that key, the component appends the empty marker so the key remains active and its section stays visible.

```mermaid
sequenceDiagram
    participant User
    participant Filter as TagKeyValueFilter
    participant Parent
    User->>Filter: Check or uncheck a value
    Filter->>Filter: Remove marker or concrete tag as needed
    Filter->>Parent: onTagsChange(updated tags)
    Parent-->>Filter: Render controlled selection
```

## Rendering Structure

The rendered tree has two conceptual regions:

1. **Tag Keys**: a bordered list containing one checkbox row per `TagKeyConfig`.
2. **Value Sections**: one bordered list per active key, headed by that key's label and containing one row per configured value.

The outer container uses a vertical flex layout with a gap. Each list is clipped, rounded, and bordered using the shared design-system classes. The key title is customizable through `keysTitle`; value section titles always use the configured key label.

Counts are passed to `FilterCheckboxItem` unchanged. A count of `0` is still rendered because the component checks whether the property is defined rather than whether it is truthy.

## Behavioral Invariants

The following invariants describe the intended controlled-state contract:

- A key is active whenever at least one selected tag has the exact prefix `key:`.
- Selecting a value for a key removes that key's empty marker.
- Removing the last concrete value restores the empty marker.
- Removing a key removes all values in that key namespace.
- A configured key with no matching selected tag has no value section.
- A selected tag for a key absent from `keys` still contributes to `activeKeys`, but it has no visible value section.
- A malformed selected tag without a colon has no visible effect and is retained only if the parent keeps it in `selectedTags`.

The component assumes key identifiers do not contain the delimiter semantics in a way that would create ambiguous prefixes. Because key removal uses `startsWith(`${key}:`)`, the delimiter prevents a key such as `site` from removing a tag belonging to `site-map`.

## Example Configuration

The following example shows the data shape expected by the component. The callback remains in the parent so the filter stays controlled.

```typescript
const keys = [
  {
    key: 'site',
    label: 'Site',
    values: [
      { id: 'chicago', label: 'Chicago', count: 12 },
      { id: 'austin', label: 'Austin', count: 8 },
    ],
  },
  {
    key: 'environment',
    label: 'Environment',
    values: [
      { id: 'production', label: 'Production', count: 19 },
      { id: 'staging', label: 'Staging', count: 3 },
    ],
  },
];

const selectedTags = ['site:chicago'];
```

With this state, the key list checks `Site`, the `Site` value section is visible with `Chicago` checked, and the `Environment` section is hidden.

## Integration Guidance

### Keep State Controlled

The parent should treat `selectedTags` as the source of truth and update it from `onTagsChange`. Do not expect the component to retain a selection after a callback unless the parent supplies the updated array on the next render.

### Keep Keys and Values Stable

Use stable, unique `key` identifiers and value `id` identifiers. The component uses those identifiers for React keys, serialized tag values, lookup, and removal. Changing an identifier changes the meaning of existing entries in `selectedTags`.

### Normalize External State at the Boundary

If selections come from a URL, API, or persisted store, normalize them before passing them to the component. In particular, decide whether malformed entries, duplicate strings, unknown keys, or empty markers are permitted by the application. The component ignores malformed entries for display but does not sanitize the array before callback updates.

### Treat Empty Markers as an Implementation Detail

The `key:` form is a visible-state marker, not a concrete value. Consumers that send selected tags to an API should determine whether empty markers should be removed before submission or interpreted as “any value under this key.”

## Edge Cases and Maintenance Notes

- **Unknown active keys**: A selected tag can activate a key that is not present in `keys`; the key is considered active internally, but no section is rendered for it.
- **Unknown values**: A selected value that is not present in a key's configured `values` remains selected in the derived set but has no checkbox row.
- **Values containing colons**: Values after the first colon are preserved, which supports identifiers such as `region:west`.
- **Duplicate callback entries**: Checking an already-active key appends another empty marker because key activation is implemented as an append operation. Parents that require canonical arrays should deduplicate their controlled state.
- **Duplicate selected strings**: The derived `Set` collapses duplicates for display, but array filtering and appending operate on the original list.
- **Changing configuration**: If a key or value is removed from `keys`, an existing selected tag is not automatically deleted; it simply becomes invisible until the parent cleans it up.
- **Loading behavior**: Loading skeleton behavior is supplied by `FilterCheckboxItem` and its surrounding loading scope, not by Ui Tag Key Value Filter itself.

## Accessibility and Interaction

Accessibility behavior is inherited from `FilterCheckboxItem` and the underlying checkbox primitive. Each plain-text label is used as the checkbox accessible name. Users can activate a row through the checkbox control, while pointer interaction on the row toggles the same state. Focus-visible styling is provided by the shared row component.

Because the public props do not expose disabled state or custom accessible labels for individual options, callers needing those controls must use or extend the lower-level shared component rather than configure them through Ui Tag Key Value Filter.

## Testing Considerations

Tests for consumers or future changes should cover:

- Initial rendering with no selected tags.
- Rendering of one active key and multiple active keys.
- Activation and deactivation of a key.
- Conversion from an empty marker to a concrete value.
- Restoration of an empty marker after the last value is removed.
- Removal of all values when a key is unchecked.
- Ignoring malformed tags without a colon.
- Preservation of text after the first colon.
- Counts, including a count of `0`.
- Unknown keys and unknown values.
- Controlled re-rendering after `onTagsChange`.
- Duplicate and stale selections if the parent does not normalize state.

## Summary

Ui Tag Key Value Filter is a reusable, controlled presentation component for hierarchical tag selection. Its central design choice is to represent key activation with an empty `key:` marker while representing concrete selections as `key:value`. The component derives efficient lookup structures for rendering, delegates row behavior to `FilterCheckboxItem`, and leaves persistence, filtering, normalization, and backend interpretation to its parent application.
