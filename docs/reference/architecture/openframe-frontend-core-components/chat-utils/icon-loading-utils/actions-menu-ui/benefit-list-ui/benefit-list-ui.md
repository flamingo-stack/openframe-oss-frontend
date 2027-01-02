# Benefit List Ui

The Benefit List Ui module provides the shared presentation component for short benefit statements displayed near calls to action. It combines host-provided benefit items with optional free-trial terms, applies a consistent icon-and-label layout, supports loading placeholders for unresolved values, and returns no markup when there is nothing to display.

The implementation is provided by the OpenFrame Frontend Core library in [`benefit-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/benefit-list.tsx).

## Purpose and Scope

Benefit List Ui standardizes the compact row of supporting claims that can accompany a sign-up panel, hero section, or closing call to action. A host supplies the content selection and ordering intent, while the module owns the visual treatment:

- Trial terms are converted into labeled items with stable semantic icons.
- Custom host benefits can be rendered before or after trial terms.
- Items wrap across lines while preserving consistent horizontal and vertical spacing.
- Loading items retain their final text shape by replacing `{slot}` placeholders with text-width holds.
- Empty input produces no output rather than an empty list container.
- Alignment is configurable for left-aligned or centered compositions.

This module is presentational. It does not fetch trial data, manage subscription state, or perform navigation. The caller supplies `trialDays` and any custom `items`.

## Architecture Overview

Benefit List Ui has a small composition boundary. `BenefitList` prepares the final ordered collection, `trialBenefits` translates selected trial terms into `BenefitItem` objects, and the render path chooses between a normal label and a loading label.

```mermaid
flowchart TD
    Host["Host call to action"] --> Props["BenefitListProps"]
    Props --> BenefitList["BenefitList"]
    BenefitList --> TrialBenefits["trialBenefits"]
    TrialBenefits --> TrialLabels["trialLabels utility"]
    TrialBenefits --> TermIcons["TRIAL_TERM_ICONS"]
    BenefitList --> OrderedItems["Ordered benefit items"]
    OrderedItems --> LoadingDecision{"Item loading?"}
    LoadingDecision -->|"Yes"| LoadingLabel["LoadingLabel"]
    LoadingDecision -->|"No"| PlainLabel["Plain label"]
    LoadingLabel --> ListItem["List item"]
    PlainLabel --> ListItem
    ListItem --> BenefitRow["Wrapped benefit row"]
```

## Component Responsibilities

### `BenefitItem`

`BenefitItem` is the data contract for one displayed benefit.

| Property | Type | Description |
| --- | --- | --- |
| `icon` | `ReactNode` or optional | Optional visual mark. The component renders it in a fixed-size, non-shrinking icon slot and marks that slot as decorative. |
| `label` | `string` | The visible benefit copy. It is rendered as a non-wrapping label within the item. |
| `loading` | `boolean` or optional | Enables placeholder rendering for value slots in the label. |
| `typical` | `string` or optional | Width model used for loading placeholders. Defaults to `000` when omitted. |

A loading label uses `{word}`-shaped tokens as placeholders. Text outside those tokens remains visible, so the page can show final copy while data-backed portions reserve approximate space.

### `BenefitListProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `terms` | `readonly TrialTerm[]` or optional | Not supplied | Trial terms to include, in the given order. When omitted, no trial terms are generated. |
| `trialDays` | `number`, `string`, `null`, or `undefined` | Not supplied | Trial duration passed to the trial-label utility. The duration term is omitted when no usable duration is available. |
| `items` | `BenefitItem[]` or optional | `[]` | Host-provided benefits. |
| `itemsFirst` | `boolean` or optional | `false` | Places custom items before generated trial terms when true. |
| `align` | `'start'` or `'center'` | `'start'` | Controls whether the wrapped list is left-aligned or centered. |
| `className` | `string` or optional | Not supplied | Additional classes merged onto the list container. |

## Trial Term Model

The supported trial terms are the keys of `TRIAL_TERM_ICONS`:

| Term | Icon | Meaning |
| --- | --- | --- |
| `noCard` | Credit-card-with-dismiss mark | No payment card is required. |
| `cancel` | Dismiss mark | The trial can be canceled. |
| `length` | Flask mark | The trial duration. |
| `noContract` | File-with-dismiss mark | No contract is required. |

`DEFAULT_TRIAL_TERMS` contains `cancel`, `length`, and `noContract`. This default is used by `trialBenefits` only when that function is called without an explicit term list. `BenefitList` itself does not enable the defaults implicitly: its `terms` prop must be supplied before trial terms are included.

The trial-term conversion follows the caller's order and filters out terms whose generated label is empty. This allows the duration term to disappear cleanly when `trialDays` is unavailable.

```mermaid
flowchart LR
    TrialInput["trialDays and terms"] --> Labels["trialLabels"]
    Labels --> TermLookup["Label by term"]
    TermLookup --> HasLabel{"Label exists?"}
    HasLabel -->|"Yes"| AddItem["Add icon and label"]
    HasLabel -->|"No"| SkipTerm["Skip term"]
    AddItem --> TrialItems["Trial BenefitItem array"]
    SkipTerm --> TrialItems
```

## Rendering and Layout

`BenefitList` builds the final array in two steps:

1. It generates `termItems` only when `terms` is truthy.
2. It concatenates custom `items` and `termItems` according to `itemsFirst`.

If the resulting array is empty, the function returns `null`. Otherwise, it renders an unordered list with:

- Flex layout and wrapping for responsive rows.
- A large horizontal gap between benefits.
- A medium vertical gap between wrapped rows.
- Centered content when `align` is `center`.
- A fixed icon slot that cannot shrink.
- Secondary text color for icons and primary text color for labels.
- Non-wrapping labels so each benefit remains a visually distinct point.

The list uses semantic list markup. Each benefit is a list item keyed by its label, so labels should be unique within one rendered list to avoid duplicate keys and ambiguous content.

```mermaid
flowchart TD
    Start["Render BenefitList"] --> BuildTerms["Build trial term items"]
    BuildTerms --> Merge["Merge custom items and terms"]
    Merge --> EmptyCheck{"Any items?"}
    EmptyCheck -->|"No"| NullOutput["Return null"]
    EmptyCheck -->|"Yes"| List["Render unordered list"]
    List --> MapItems["Map each BenefitItem"]
    MapItems --> IconCheck{"Icon supplied?"}
    IconCheck -->|"Yes"| IconSlot["Render decorative icon slot"]
    IconCheck -->|"No"| NoIcon["Render label without icon"]
    IconSlot --> LoadingCheck{"Loading enabled?"}
    NoIcon --> LoadingCheck
    LoadingCheck -->|"Yes"| Placeholder["Render LoadingLabel"]
    LoadingCheck -->|"No"| Label["Render normal label"]
```

## Loading Placeholder Behavior

`LoadingLabel` splits a label using the pattern `/{(\w+)}/` and renders each matching token as a `TextHold`. For example, a label such as `Trusted by {count} MSPs` is rendered as:

- Real text: `Trusted by `
- Placeholder: a hold containing the configured typical value
- Real text: ` MSPs`

The placeholder width is based on `typical`, which defaults to `000`. This preserves the approximate geometry of the finished label while the underlying value is not yet available. The implementation uses the array index only as a key for these fixed, non-reordering string fragments.

```typescript
const items = [
  {
    label: 'Trusted by {count} MSPs',
    loading: true,
    typical: '000',
  },
];

<BenefitList items={items} />;
```

## Ordering Rules

The ordering behavior is deterministic:

| `itemsFirst` | Render order |
| --- | --- |
| `false` or omitted | Trial terms, then custom items |
| `true` | Custom items, then trial terms |

Within each group, the existing array order is preserved. `terms` therefore controls the order of generated trial benefits, while `items` controls the order of host benefits.

```typescript
<BenefitList
  terms={['cancel', 'length', 'noContract']}
  trialDays={14}
  items={[
    { label: 'Trusted by thousands of MSPs' },
    { label: 'Setup takes minutes' },
  ]}
  itemsFirst
  align="center"
/>
```

## Interaction and Data Flow

The module has no internal state and no event handlers. Its data flow is one-way: the host selects terms and supplies values, the component derives display items, and React renders the resulting list.

```mermaid
sequenceDiagram
    participant Host as Host view
    participant List as BenefitList
    participant Trial as trialBenefits
    participant Labels as trialLabels
    participant React as React renderer
    Host->>List: Pass terms, trialDays, items, and layout props
    List->>Trial: Convert selected terms
    Trial->>Labels: Resolve labels for trialDays
    Labels-->>Trial: Return term labels
    Trial-->>List: Return labeled trial items
    List->>List: Merge items according to itemsFirst
    List->>React: Render list or null
    React-->>Host: Display wrapped benefit row
```

## Usage Patterns

### Trial Terms Only

Provide `terms` to render generated trial benefits. The term order is explicit at the call site.

```typescript
<BenefitList terms={['cancel', 'length', 'noContract']} trialDays={14} />
```

### Custom Benefits Only

Omit `terms` and provide `items` when the host owns all benefit copy.

```typescript
<BenefitList
  items={[
    { label: 'No setup fee' },
    { label: 'Support included' },
  ]}
/>
```

### Custom Benefits Before Trial Terms

Set `itemsFirst` when the host's claims should lead the row.

```typescript
<BenefitList
  terms={['cancel', 'length']}
  trialDays={30}
  items={[{ label: 'No implementation project' }]}
  itemsFirst
/>
```

### Centered Loading Content

Use `loading` and placeholder tokens for data that will arrive later, and use `align="center"` under a centered hero.

```typescript
<BenefitList
  align="center"
  items={[
    {
      label: 'Trusted by {count} MSPs',
      loading: true,
      typical: '000',
    },
  ]}
/>
```

## Dependency Boundaries

The implementation depends on the following OpenFrame Frontend Core primitives:

- `trialLabels` supplies the human-readable trial-term labels.
- `TextHold` reserves space for unresolved loading values.
- `cn` merges the base list classes with the optional `className`.
- `ICON_SIZE` supplies the shared small icon sizing token.
- Four generated icon components provide the standard trial-term marks.

These dependencies are implementation details of the OpenFrame Frontend Core artifact. Benefit List Ui does not communicate directly with a backend, NATS, browser storage, or routing layer.

## Accessibility and Semantics

- The collection is represented as an unordered list, preserving list semantics for assistive technology.
- Icons are placed inside an `aria-hidden` wrapper because the adjacent label carries the meaning.
- Labels are rendered as text rather than icon-only content.
- Empty content returns `null`, avoiding an empty landmark-like container in the page structure.
- The component does not add interactive controls, so keyboard behavior is inherited entirely from the host composition.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between host-provided items and generated trial terms.
2. Keep term ordering caller-controlled; do not sort the supplied arrays inside the component.
3. Ensure a missing trial duration removes only the duration term and does not remove other valid terms.
4. Keep loading copy stable outside `{slot}` placeholders to avoid layout shifts and preserve readable text.
5. Treat icon wrappers as decorative unless the component gains a meaningful icon-only mode.
6. Retain the empty-array `null` behavior so callers can safely render the component without conditional wrappers.
7. Keep the source component and its exported types aligned with the OpenFrame Frontend Core artifact consumed by this application.

## Summary

Benefit List Ui is a reusable, stateless benefit-row component. It turns explicit trial-term selections and host-defined benefit items into a consistently styled, accessible list, supports predictable ordering and centered layouts, and provides geometry-preserving loading placeholders for unresolved values. Its runtime responsibility ends at presentation; callers remain responsible for supplying trial data and choosing which benefits to show.
