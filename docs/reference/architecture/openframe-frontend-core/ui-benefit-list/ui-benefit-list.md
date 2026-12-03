# Ui Benefit List

The Ui Benefit List module provides the shared, presentation-focused row used to communicate short benefits beside calls to action. It renders host-supplied benefit items and optional free-trial terms with consistent icons, spacing, typography, ordering, alignment, and loading placeholders.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. It does not fetch data or manage application state. Hosts prepare the benefit content and pass it to `BenefitList`.

## Purpose And Scope

Ui Benefit List solves a narrow consistency problem: sign-up panels, hero sections, and closing call-to-action areas can choose which benefits to show without reimplementing their visual treatment.

Its responsibilities are:

- Convert selected trial terms into display-ready benefit items.
- Combine generated trial terms with host-defined benefit items.
- Preserve the requested item order.
- Render a responsive, wrapping list with shared design tokens.
- Represent not-yet-loaded values with stable-width text holds.
- Return no markup when there are no benefits to display.

Its responsibilities do not include retrieving trial metadata, deciding which terms apply, submitting forms, tracking analytics, or navigating to another route.

## Architectural Position

Ui Benefit List is a leaf-level UI component. A page or feature supplies trial information and custom items; the component derives any requested trial entries and renders them with shared library utilities and icons.

```mermaid
flowchart LR
    Host["Sign-Up Or Marketing Host"] --> Props["BenefitListProps"]
    Props --> List["BenefitList"]
    List --> Trial["trialBenefits"]
    Trial --> Labels["trialLabels"]
    List --> Render["Responsive Benefit Row"]
    List --> Hold["TextHold For Loading"]
    List --> Icons["Trial Term Icons"]
    Styles["Shared Size And Class Utilities"] --> List
```

### Library Ownership

The implementation belongs to `openframe-oss-lib`, specifically the `@flamingo-stack/openframe-frontend-core` package. The source file is verified at [benefit-list.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/benefit-list.tsx).

The frontend application uses the library component rather than maintaining a local duplicate. The dependency is pinned through the package reference recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Component Inventory

| Component Or Export | Kind | Responsibility |
| --- | --- | --- |
| `BenefitItem` | Type | Describes one rendered benefit, including optional icon and loading state. |
| `BenefitListProps` | Type | Defines trial-term selection, custom items, ordering, alignment, and class-name extension. |
| `BenefitList` | Component | Merges generated and custom items, then renders the shared list layout. |
| `TRIAL_TERM_ICONS` | Constant | Maps each supported trial term to its icon. |
| `DEFAULT_TRIAL_TERMS` | Constant | Selects cancellation, trial length, and no-contract terms when a caller provides a trial-term list without its own entries. |
| `trialBenefits` | Function | Converts selected trial terms and trial duration into `BenefitItem` values. |
| `LoadingLabel` | Internal component | Replaces `{slot}` markers with `TextHold` placeholders while preserving surrounding copy. |
| `BENEFIT_ITEM_CLASS` | Internal constant | Defines the icon-and-label alignment for one item. |
| `BENEFIT_ICON_CLASS` | Internal constant | Defines icon sizing, shrink behavior, and secondary color. |
| `BENEFIT_LABEL_CLASS` | Internal constant | Defines label wrapping behavior, primary color, and heading-sized text. |

## Data Model

### Benefit Item

A `BenefitItem` is the smallest unit accepted by `BenefitList`:

- `label` is required and supplies the visible copy.
- `icon` is optional and accepts any React node. The component renders it in a decorative container and marks that container as hidden from assistive technology.
- `loading` switches the label to placeholder mode.
- `typical` supplies the representative text used to size each loading placeholder. It defaults to `000` when omitted.

Loading placeholders are driven by markers in the label. For example, a label containing `{count}` keeps its surrounding words and replaces the marker with a `TextHold` containing the typical value. The marker name is not displayed as user-facing text.

### Trial Terms

The supported term keys are inferred from `TRIAL_TERM_ICONS`:

| Term | Icon | Label Source | Conditional Behavior |
| --- | --- | --- | --- |
| `noCard` | `CreditCardXmarkIcon` | `trialLabels` | Included when selected and a label is available. |
| `cancel` | `XmarkAltIcon` | `trialLabels` | Included when selected and a label is available. |
| `length` | `FlaskVialIcon` | `trialLabels` | Omitted when `trialDays` does not produce a label. |
| `noContract` | `FileOffIcon` | `trialLabels` | Included when selected and a label is available. |

`DEFAULT_TRIAL_TERMS` contains `cancel`, `length`, and `noContract`. It intentionally excludes `noCard`; callers must explicitly include `noCard` in `terms` when that benefit should be shown.

## Rendering Flow

The component performs a deterministic transformation from props to a list:

1. If `terms` is present, call `trialBenefits(trialDays, terms)`.
2. Keep only selected terms whose `trialLabels` result is truthy.
3. Place custom `items` before generated terms when `itemsFirst` is true; otherwise place generated terms first.
4. Return `null` if the merged list is empty.
5. Render the remaining entries as list items in their resulting order.
6. Render either the normal label or the loading-aware label.

```mermaid
flowchart TD
    Start["Receive BenefitListProps"] --> Terms{"Terms Provided?"}
    Terms -->|"Yes"| Build["Call trialBenefits"]
    Terms -->|"No"| EmptyTerms["Use Empty Trial Item List"]
    Build --> Filter["Drop Terms Without Labels"]
    EmptyTerms --> Order
    Filter --> Order{"Items First?"}
    Order -->|"Yes"| CustomFirst["Custom Items Then Trial Items"]
    Order -->|"No"| TrialFirst["Trial Items Then Custom Items"]
    CustomFirst --> HasItems{"Merged List Empty?"}
    TrialFirst --> HasItems
    HasItems -->|"Yes"| Null["Return Null"]
    HasItems -->|"No"| Render["Render Wrapped Benefit List"]
```

## Public API

### `BenefitListProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `terms` | `readonly TrialTerm[]` | `undefined` | Trial terms to list, in the requested order. When omitted, only `items` are rendered. |
| `trialDays` | `number \| string \| null` | `undefined` | Trial duration passed to the `length` label resolver. |
| `items` | `BenefitItem[]` | `[]` | Host-defined benefits. |
| `itemsFirst` | `boolean` | `false` | Places custom items before generated trial terms when enabled. |
| `align` | `'start' \| 'center'` | `'start'` | Aligns the list at the start or centers it as a row. |
| `className` | `string` | `undefined` | Adds host-supplied classes to the list container. |

### `trialBenefits`

`trialBenefits(trialDays, terms)` returns a new `BenefitItem[]`. It resolves all labels once through `trialLabels`, iterates in the exact order supplied by `terms`, and uses `flatMap` to omit terms without a usable label. It does not mutate the terms array or perform asynchronous work.

The `terms` argument defaults to `DEFAULT_TRIAL_TERMS`. Passing an explicit empty array is therefore a supported way to request no generated trial terms while still rendering custom `items`.

### `BenefitList`

`BenefitList` merges generated and custom items and renders them as an unordered list. The list uses flex layout with wrapping, a larger horizontal gap between benefits, and a smaller vertical gap when rows wrap. The `center` alignment option adds centered justification; `start` leaves the default alignment in place.

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant List as BenefitList
    participant Terms as trialBenefits
    participant Labels as trialLabels
    participant View as Rendered List
    Host->>List: Pass props
    List->>Terms: Resolve selected terms
    Terms->>Labels: Resolve labels for trial duration
    Labels-->>Terms: Return term labels
    Terms-->>List: Return BenefitItem values
    List->>List: Merge items according to itemsFirst
    List->>View: Render icons, labels, and optional holds
    View-->>Host: Display wrapped benefit row
```

## Loading Behavior

Loading mode is item-level rather than list-level. A host can display known copy while one or more values remain unavailable:

- The label remains visible around each placeholder.
- Each marker matching `/{\{\w+\}}/` becomes a `TextHold`.
- `typical` controls the placeholder's representative width.
- The default typical value is `000`.
- The stable placeholder helps preserve the row's geometry while data arrives.

Loading behavior is applied only to custom `BenefitItem` values. `trialBenefits` returns ordinary items, so trial terms are rendered as complete labels once `trialLabels` resolves them.

## Layout And Accessibility

Each item is rendered as an `li` within a semantic `ul`. Icons are optional and are placed in a non-shrinking container. The icon wrapper is marked `aria-hidden` because the adjacent label carries the benefit's meaning.

The implementation uses the shared `ICON_SIZE.sm` token for the icon container and constrains nested SVGs to the small icon size. Labels use a no-wrap style, so a long benefit remains a single visual item while the parent list wraps items across rows.

The component does not add an accessible name to the list itself. Hosts should provide surrounding context when the row would otherwise be ambiguous, such as a nearby heading or call-to-action description.

## Integration Patterns

### Custom Benefits Only

Use `items` when the host owns all benefit copy and does not want generated trial terms.

```tsx
<BenefitList
  items={[
    { label: 'Priority support' },
    { label: 'Guided onboarding' },
  ]}
/>
```

### Trial Terms

`BenefitList` generates trial terms only when the `terms` prop is present. An omitted `terms` prop means that only custom `items` are rendered; it does not implicitly apply `DEFAULT_TRIAL_TERMS`. The trial-length item is omitted if no usable duration is available.

Use an explicit empty array when the host wants no generated trial terms:

```tsx
<BenefitList terms={[]} trialDays={14} />
```

Use the default selection by passing the default keys explicitly, or by importing `DEFAULT_TRIAL_TERMS` from the library entry point when that export is available to the consuming application:

```tsx
<BenefitList terms={['cancel', 'length', 'noContract']} trialDays={14} />
```

### Custom Items Before Trial Terms

Set `itemsFirst` when product-specific benefits should lead the row.

```tsx
<BenefitList
  itemsFirst
  terms={['cancel', 'length']}
  trialDays={14}
  items={[{ label: 'No setup fee' }]}
/>
```

### Loading Copy

Use marker-based copy when a value is not ready but the surrounding message is known.

```tsx
<BenefitList
  items={[
    {
      label: 'Trusted by {count} MSPs',
      loading: true,
      typical: '000',
    },
  ]}
/>
```

## Dependency Map

```mermaid
flowchart TD
    BenefitList["BenefitList"] --> TrialBenefits["trialBenefits"]
    TrialBenefits --> TrialLabels["trialLabels"]
    BenefitList --> TextHold["TextHold"]
    BenefitList --> ClassNames["cn"]
    BenefitList --> IconSize["ICON_SIZE"]
    BenefitList --> CreditCard["CreditCardXmarkIcon"]
    BenefitList --> CancelIcon["XmarkAltIcon"]
    BenefitList --> LengthIcon["FlaskVialIcon"]
    BenefitList --> ContractIcon["FileOffIcon"]
```

These dependencies are local library building blocks. The module has no direct API client, GraphQL query, NATS subscription, browser storage dependency, or route dependency.

## Edge Cases And Invariants

- An omitted `terms` prop produces no generated trial terms; it does not implicitly apply the default term list.
- An empty `terms` array produces no generated trial terms.
- A missing or unusable trial duration causes the `length` term to be omitted when its label is absent.
- An empty `items` array is valid.
- When both sources are empty, `BenefitList` returns `null` rather than an empty list container.
- Duplicate labels are not removed. Each supplied item is rendered, although identical labels produce identical React keys and should be avoided by callers when distinct entries are required.
- `itemsFirst` changes ordering only; it does not change the contents of either source list.
- `align` changes the list justification only; it does not change item spacing or label styling.
- The component does not sanitize or transform custom label text. Hosts should provide safe React content and user-facing copy.

## Maintenance Guidance

When changing this module:

1. Keep trial-term keys synchronized across `TRIAL_TERM_ICONS`, `trialLabels`, and the `TrialTerm` type.
2. Preserve the distinction between omitted `terms` and an explicitly empty `terms` array.
3. Keep loading markers compatible with the `LoadingLabel` regular expression.
4. Preserve semantic list structure and decorative icon behavior.
5. Prefer shared size and class utilities over one-off visual values.
6. Update the source library implementation and its published dependency together; this repository consumes the library artifact rather than owning the source file.

## Summary

Ui Benefit List is a small but widely reusable display boundary. It turns declarative benefit data into a consistent, responsive row, optionally derives standard trial terms, and supports layout-stable loading labels. Its deliberately limited scope keeps business decisions in the host while centralizing presentation behavior in OpenFrame Frontend Core.
