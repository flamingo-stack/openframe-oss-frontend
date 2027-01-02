# Onboarding Accordion Types

The Onboarding Accordion Types module defines the options contract used by the onboarding accordion state hook. Its core type, `AccordionOptions<T>`, describes how a single-open accordion can synchronize its expanded step with a URL and report state changes to the surrounding page.

Although the module is categorized as a types module, its defining interface belongs to the `useOnboardingAccordion` hook. The contract therefore documents both the inputs to the hook and the state-management behavior implemented around those inputs.

## Module Scope

The module covers the following concerns:

- Representing an onboarding step identifier with a generic string type.
- Accepting an optionally URL-synchronized open step.
- Notifying the page when the open step changes.
- Supporting controlled expansion accessors returned by the hook.
- Providing the state required for deep links, browser navigation, and same-page scrolling.

The module does not define visual accordion markup, step content, progress calculation, or persistence. Those responsibilities remain with the onboarding surface and its surrounding components.

## Architecture Overview

`AccordionOptions<T>` is consumed by `useOnboardingAccordion`. The hook owns the currently open step, creates per-step DOM references, and returns accessors for accordion items. The core scrolling helper performs the actual scroll-container discovery and motion behavior.

```mermaid
flowchart TD
    Page["Onboarding Page"] -->|"urlStep and callback"| Hook["useOnboardingAccordion"]
    Hook -->|"expandedOf, onExpandedChangeOf, refOf"| Item["Accordion Item"]
    Item -->|"toggle event"| Hook
    Hook -->|"onOpenStepChange"| Page
    Hook -->|"scroll request"| Scroll["scrollElementIntoView"]
    Scroll -->|"anchored row"| Container["Application Scroll Container"]
```

## Type Definition

The defining contract is located in `apps/web/src/app/(app)/onboarding/hooks/use-onboarding-accordion.ts`.

```typescript
interface AccordionOptions<T extends string> {
  urlStep?: T | null;
  onOpenStepChange?: (step: T | null) => void;
}
```

The generic parameter `T` is constrained to `string`, allowing each onboarding surface to use its own literal step identifiers while keeping the hook independent of a particular onboarding flow.

## API Reference

### `AccordionOptions<T>`

Options passed to `useOnboardingAccordion`.

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `urlStep` | `T \| null` | Yes | Identifies the step that should be open because of external URL state. `null` represents an externally requested fully collapsed accordion. |
| `onOpenStepChange` | `(step: T \| null) => void` | Yes | Receives every internal open or close transition. The callback receives the new step identifier or `null` when all steps are collapsed. |

The hook defaults `urlStep` to `null`, so an accordion with no options starts with every step collapsed. Both options are optional for surfaces that do not use URL state, such as a dashboard card described by the implementation comments.

## State Model

The accordion is single-open. At any point, `openStep` is either one step identifier or `null`.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Open: "open step"
    Open --> Collapsed: "close current step"
    Open --> Open: "switch to another step"
    Open --> Open: "external URL selects another step"
```

The state transitions have the following meaning:

- **Collapsed to open:** A user expands a row or a deep link supplies a step.
- **Open to collapsed:** A user closes the currently open row.
- **Open to open:** A user selects a different row, or external URL state selects another row. The old row is collapsed before the new row becomes the active row.
- **Progress independence:** Progress changes do not automatically advance or open another row. This prevents the page from scrolling away from the user's current location.

## URL Synchronization

The URL is treated as an external source of open-step state when `urlStep` is supplied. The surrounding page is responsible for parsing and validating its hash or other URL parameter before passing the value to the hook.

The synchronization flow is:

```mermaid
sequenceDiagram
    participant Page as "Onboarding Page"
    participant Hook as "Accordion Hook"
    participant Row as "Accordion Row"
    participant Scroll as "Scroll Helper"

    Page->>Hook: "Pass urlStep"
    Hook->>Hook: "Initialize openStep"
    Hook->>Scroll: "Anchor initial step"
    Row->>Hook: "Request expansion change"
    Hook->>Hook: "Set openStep"
    Hook-->>Page: "Call onOpenStepChange"
    Hook->>Scroll: "Anchor toggled row"
    Page->>Hook: "Receive later URL change"
    Hook->>Hook: "Adopt external step"
    Hook->>Scroll: "Anchor newly opened row"
```

### Internal Changes

Every internal transition goes through the hook's state setter and invokes `onOpenStepChange` when the callback is present. This keeps the page's URL representation aligned with the open block:

- Opening a step reports that step.
- Closing a step reports `null`.
- Switching rows reports the newly opened step.

The hook stores the latest callback in a ref so the transition callback can remain stable without capturing an outdated callback.

### External Changes

When `urlStep` changes independently of the hook, the hook compares it with the previous URL value and the current internal step. If it represents a new external state, the hook adopts the value and anchors the selected row. This supports browser back and forward navigation and edited URL state.

An echoed URL value that already matches the current internal step is ignored, preventing a page-originated URL update from causing a duplicate transition or scroll.

## Returned Accordion Accessors

`useOnboardingAccordion` returns three per-step accessors. They are designed to be passed to the corresponding onboarding accordion item.

| Accessor | Shape | Role |
| --- | --- | --- |
| `expandedOf` | `(step: T) => boolean` | Reports whether a particular step is the single open step. |
| `onExpandedChangeOf` | `(step: T) => (value: boolean) => void` | Produces a controlled expansion handler for a step. Opening, closing, and switching all trigger anchoring. |
| `refOf` | `(step: T) => (node: HTMLDivElement \| null) => void` | Produces a stable ref callback that registers or removes the step's anchor node. |

A typical integration follows this shape:

```typescript
const { expandedOf, onExpandedChangeOf, refOf } = useOnboardingAccordion<OnboardingStep>({
  urlStep,
  onOpenStepChange: updateUrlStep,
});

return steps.map(step => (
  <OnboardingAccordionItem
    key={step}
    ref={refOf(step)}
    expanded={expandedOf(step)}
    onExpandedChange={onExpandedChangeOf(step)}
  />
));
```

The snippet illustrates the contract only. The visual item implementation is outside this module.

## Anchoring and Layout Behavior

The hook exports `ANCHOR_TOP_OFFSET_PX`, set to `80`. This is the amount of space reserved between the top of the scroll container and the anchored row. The same value is intended for page-level same-page hash navigation so direct navigation and accordion clicks land at the same vertical position.

The hook delegates scrolling to `scrollElementIntoView` from `@flamingo-stack/openframe-frontend-core/utils`. According to the implementation comments, the helper:

- Finds the actual application scroll container rather than assuming the browser window.
- Recomputes the target during the tween while the layout changes.
- Honors the user's reduced-motion preference.
- Accepts an explicit header offset.

### Cross-Row Switching

When a row is opened while another row is expanded, the previous row's body may collapse and reduce the height above the clicked row. The hook locates the previous body through the `[data-onboarding-step-body]` marker and supplies an `adjustTargetY` function to the scroll helper.

The adjustment subtracts the remaining body height only when the collapsing body is above the target row. It is measured on each animation frame, so the target converges as the collapse finishes. A body below the clicked row does not affect the clicked row's resting position and is not subtracted.

```mermaid
flowchart TD
    Toggle["User toggles row"] --> Identify["Identify clicked and current rows"]
    Identify --> Measure["Measure previous step body"]
    Measure --> Decision{{"Body above clicked row?"}}
    Decision -->|"Yes"| Adjust["Subtract remaining body height"]
    Decision -->|"No"| Keep["Keep target unchanged"]
    Adjust --> Animate["Scroll and recompute target"]
    Keep --> Animate
    Animate --> Land["Land row below header offset"]
```

## Lifecycle Behavior

### Initial Render

The hook initializes its internal state from `urlStep`. If an initial step exists, a mount-only effect anchors that step. The scroll callback itself is stored in a ref so the mount effect does not need to rerun when callback identities change.

### User Toggle

A toggle handler captures the currently open step, updates the controlled state, reports the transition, and immediately begins anchoring the clicked row. Scrolling is not delayed until the accordion animation ends; the scroll helper continuously recalculates its target while the layout changes.

### URL Update After Mount

A later change to `urlStep` is interpreted as external navigation. The hook adopts the new value and anchors it, unless it is merely the URL echo of the hook's current state.

### Ref Registration

`refOf` maintains one callback per step in a map. This keeps row ref identities stable across renders and prevents unnecessary detach and reattach cycles. Mounted nodes are stored in a second map and removed when a row unmounts.

## Dependency Relationships

```mermaid
flowchart LR
    Options["AccordionOptions<T>"] --> Hook["useOnboardingAccordion"]
    React["React State and Effects"] --> Hook
    Core["OpenFrame Frontend Core Utils"] --> Scroll["scrollElementIntoView"]
    Scroll --> Hook
    Hook --> Markup["Onboarding Accordion Markup"]
    Hook --> Navigation["Page URL Navigation"]
```

The direct implementation dependencies are:

- React `useState` for the open-step state.
- React `useRef` for current values, DOM nodes, and stable callbacks.
- React `useCallback` for stable transition, scroll, and accessor functions.
- React `useEffect` for callback synchronization, initial anchoring, and external URL adoption.
- `scrollElementIntoView` from the OpenFrame Frontend Core library for container-aware scrolling.
- The `data-onboarding-step-body` DOM marker supplied by the onboarding accordion row implementation.

## Invariants and Edge Cases

- At most one step is open at a time.
- `null` is the canonical representation of an all-collapsed accordion.
- A missing DOM node is safe: scroll requests return without throwing until the row has mounted.
- Closing a row anchors the clicked row, even though no row remains expanded.
- Switching rows accounts for the collapsing body's remaining height only when that body is above the target.
- External URL changes do not depend on the page first firing an internal callback.
- The hook does not automatically open the next step when progress changes.
- The step type must be string-like because it is intended to correspond to URL-safe identifiers.

## Maintenance Guidance

The source file currently carries an explicit component-shape suppression because the hook has more than the preferred number of props or effects. The suppression comment states that the hook should be split by responsibility when it is next changed and should not grow further.

When modifying this module:

1. Preserve the single-open invariant.
2. Keep internal transitions and URL state synchronized through the supplied callback.
3. Test initial deep-link anchoring separately from later browser-navigation changes.
4. Test opening, closing, and cross-row switching while the accordion animation is active.
5. Preserve reduced-motion behavior by continuing to delegate scrolling to the core helper.
6. Keep the body marker and the `80` pixel anchor offset consistent with page-level navigation.
7. Avoid adding unrelated progress or persistence behavior to this contract.

## Summary

Onboarding Accordion Types provides the generic input contract for a URL-aware, single-open onboarding accordion. Its `urlStep` and `onOpenStepChange` options establish the boundary between page navigation and local accordion state, while the associated hook exposes controlled row accessors and container-aware anchoring. The result is an accordion that follows deep links and browser navigation without allowing progress updates or collapsing animations to unexpectedly move the user.