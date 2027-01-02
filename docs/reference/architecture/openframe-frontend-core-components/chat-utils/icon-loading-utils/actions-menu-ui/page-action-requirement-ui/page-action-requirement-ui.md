# Page Action Requirement Ui

The Page Action Requirement Ui module provides the accessibility and interaction glue for page actions whose availability depends on a permission, capability, or other runtime requirement. It is implemented in the `@flamingo-stack/openframe-frontend-core` package and consumed by applications in this repository through the frontend core artifact.

The module has two complementary responsibilities:

- `applyActionRequirement` converts an unmet requirement into a disabled action with an actionable explanation.
- `pageActionTooltipTrigger` ensures that the explanation can still be opened when the underlying button is disabled, while exposing the action name to assistive technology.

The source implementation is in [page-action-requirement.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-action-requirement.tsx).

## Module Scope

Page Action Requirement Ui is a small adapter layer rather than a permission provider. It does not calculate permissions, fetch identity data, or render a complete button. Callers provide an action-like object and an already-rendered button. The module applies the requirement result to the action model and, when necessary, supplies a focusable wrapper for tooltip behavior.

The module is designed for action objects that may contain:

- A visible `label`.
- An accessible `ariaLabel`.
- A `disabled` state.
- Existing tooltip content.
- An optional `requires` value of type `ActionRequirement`.

## Architecture Overview

The module sits between requirement evaluation and page-action presentation. The requirement primitive supplies a met or unmet result, while the page action UI can use the transformed action and tooltip trigger without duplicating accessibility logic.

```mermaid
flowchart LR
    RequirementSource["Permission or capability state"] --> ActionRequirement["ActionRequirement"]
    ActionRequirement --> ApplyAction["applyActionRequirement"]
    ActionModel["Requirable action"] --> ApplyAction
    ApplyAction --> ActionProps["Disabled action properties"]
    ActionProps --> PageAction["Page action button"]
    ActionModel --> TooltipTrigger["pageActionTooltipTrigger"]
    PageAction --> TooltipTrigger
    TooltipTrigger --> InteractiveTarget["Button or focusable wrapper"]
```

The implementation belongs to the OpenFrame OSS Library package rather than the frontend application repository. The repository ecosystem identifies the consumed package as `@flamingo-stack/openframe-frontend-core`, pinned through the package preview artifact used by the application.

## Core Concepts

### Action Requirements

An `ActionRequirement` contains two fields:

- `met`: A boolean indicating whether the person may run the action.
- `reason`: A short, actionable explanation shown when the requirement is unmet, such as `Needs Manage on Devices`.

The shared `unmetRequirement` helper accepts one or more optional requirements and returns the first non-null requirement whose `met` value is false. When no requirement is unmet, it returns `undefined`.

```typescript
interface ActionRequirement {
  met: boolean;
  reason: string;
}
```

Although Page Action Requirement Ui currently supplies one `requires` value to `unmetRequirement`, using the shared helper keeps the requirement decision consistent with other action-requirement consumers and leaves room for composed requirement checks.

### Requirable Actions

The local `RequirableAction` shape describes the minimum action properties that this module reads or changes:

```typescript
interface RequirableAction {
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  tooltip?: React.ReactNode;
  requires?: ActionRequirement;
}
```

This interface is structural and is used as a generic constraint. As a result, `applyActionRequirement` preserves additional fields on an action object instead of reducing it to only the fields listed above.

## Component Responsibilities

### Apply Action Requirement

`applyActionRequirement<T extends RequirableAction>(action: T): T` evaluates `action.requires` and returns an action with the requirement applied.

Its behavior is:

1. Evaluate the optional requirement with `unmetRequirement`.
2. If the requirement is met, absent, or otherwise produces no unmet result, return the original action.
3. If the requirement is unmet, return a shallow copy with `disabled: true`.
4. Replace `tooltip` with the unmet requirement's `reason`.
5. Preserve the action's generic type and any additional action properties.

The function intentionally does not mutate its input. It also does not enable an action that was already disabled: when the requirement is met, the original action is returned unchanged.

```typescript
const actionWithRequirement = applyActionRequirement({
  label: 'Edit device',
  requires: {
    met: canManageDevices,
    reason: 'Needs Manage on Devices',
  },
  onClick: handleEdit,
});
```

The example illustrates the structural typing contract. `onClick` is not read by this module, but it remains present on the returned object because the generic type is preserved.

### Page Action Tooltip Trigger

`pageActionTooltipTrigger(action, button, fullWidth?)` chooses the element from which the action tooltip should open.

- If the requirement is not unmet, it returns `button` unchanged.
- If the requirement is unmet, it returns a `span` wrapper around `button`.
- The wrapper has `role="group"`, an accessible name from `action.ariaLabel` or `action.label`, and `tabIndex={0}`.
- The wrapper always receives the `inline-flex` class.
- When `fullWidth` is truthy, it also receives the `flex-1` class.

A disabled native button does not receive pointer input or keyboard focus. Wrapping it in a focusable group gives the tooltip a usable trigger without making the action itself executable. The accessible name identifies which action the unmet-requirement explanation describes.

```typescript
const button = renderPageActionButton(actionWithRequirement);

return pageActionTooltipTrigger(
  actionWithRequirement,
  button,
  true,
);
```

The function returns `React.ReactNode`, so the module does not prescribe a particular button implementation or tooltip library. The caller remains responsible for placing the returned node inside the tooltip behavior used by its page-action implementation.

## Requirement Application Flow

```mermaid
flowchart TD
    Start["Receive action"] --> ReadRequirement["Read action.requires"]
    ReadRequirement --> Evaluate["Call unmetRequirement"]
    Evaluate --> RequirementMet{{"Requirement unmet?"}}
    RequirementMet -->|"No"| KeepAction["Return original action"]
    RequirementMet -->|"Yes"| DisableAction["Set disabled to true"]
    DisableAction --> SetReason["Set tooltip to requirement reason"]
    SetReason --> ReturnCopy["Return shallow action copy"]
```

The decision applies only to the presentation model. It does not replace server-side authorization or prevent a caller from invoking an unrelated action callback directly. Applications should continue to enforce authorization at the operation boundary.

## Tooltip And Accessibility Flow

```mermaid
sequenceDiagram
    participant Page as Page action renderer
    participant Apply as applyActionRequirement
    participant Trigger as pageActionTooltipTrigger
    participant User as Keyboard or pointer user
    Page->>Apply: Provide action with optional requirement
    Apply-->>Page: Return action props
    Page->>Trigger: Provide action and rendered button
    alt requirement is met or absent
        Trigger-->>Page: Return button unchanged
        User->>Page: Interact with enabled action
    else requirement is unmet
        Trigger-->>Page: Return focusable group containing disabled button
        User->>Page: Focus the group
        Page-->>User: Expose action name and requirement reason
    end
```

The wrapper solves a specific browser interaction constraint: the disabled control remains visibly and semantically disabled, while the surrounding focus target remains available for explanatory UI.

## Component Interaction

The two exported functions are normally used as a pair, but they have independent contracts.

```mermaid
flowchart TD
    RawAction["Raw page action"] --> Apply["applyActionRequirement"]
    Apply --> PreparedAction["Prepared action"]
    PreparedAction --> RenderButton["Render button from action"]
    PreparedAction --> Trigger["pageActionTooltipTrigger"]
    RenderButton --> Trigger
    Trigger --> MetOutput["Button when requirement is met"]
    Trigger --> UnmetOutput["Focusable group around disabled button"]
```

A page-action renderer can therefore follow this order:

1. Build the action model from page state.
2. Apply the requirement to produce disabled state and tooltip content.
3. Render the button from the prepared action.
4. Pass the prepared action and button to `pageActionTooltipTrigger`.
5. Attach the application tooltip behavior to the returned node according to the surrounding UI framework conventions.

## Behavioral Matrix

| Requirement state | `applyActionRequirement` result | `pageActionTooltipTrigger` result | Expected interaction |
| --- | --- | --- | --- |
| `requires` is absent | Original action | Original button | The action follows its existing state. |
| `requires.met` is `true` | Original action | Original button | The action can use its normal interaction and tooltip path. |
| `requires.met` is `false` | Shallow copy with `disabled: true` and `tooltip` set to `reason` | Focusable group around the button | The action cannot be activated, but its reason can be discovered. |
| Requirement is unmet and action was already disabled | Shallow copy remains disabled and uses the requirement reason as tooltip | Focusable group around the button | Both the existing disabled state and requirement explanation are preserved through the transformed result. |

## Data And State Boundaries

Page Action Requirement Ui has no internal state, effects, subscriptions, network requests, or persistence. Its inputs and outputs are synchronous values.

```mermaid
flowchart LR
    PageState["Page state"] --> Requirement["ActionRequirement"]
    Requirement --> PureTransform["Pure action transformation"]
    ActionInput["Action object"] --> PureTransform
    PureTransform --> PreparedOutput["Prepared action"]
    PreparedOutput --> RenderOutput["Rendered action and tooltip trigger"]
```

This boundary makes the module suitable for actions derived from any permission or capability source. The source of `met` is outside the module and may be supplied by a page hook, authenticated-user state, feature configuration, or another application-level policy decision.

## Integration Guidance

### Prepare Actions Before Rendering

Apply the requirement before rendering the button so that the same prepared object supplies both the disabled state and tooltip content.

```typescript
const preparedAction = applyActionRequirement({
  label: 'Delete record',
  ariaLabel: 'Delete record',
  requires: {
    met: canDeleteRecord,
    reason: 'Needs permission to delete records',
  },
  onClick: deleteRecord,
});

const renderedButton = renderButton(preparedAction);
const tooltipTarget = pageActionTooltipTrigger(
  preparedAction,
  renderedButton,
);
```

### Keep Reasons Actionable

The `reason` string is the user-facing explanation for an unavailable action. Prefer concise guidance that identifies the missing capability or next step. Avoid exposing internal policy identifiers, implementation details, or ambiguous messages.

### Preserve Accessible Names

Provide `ariaLabel` when the visible `label` does not fully identify the action. The unmet path uses `ariaLabel` first and falls back to `label`. If both are absent, the wrapper has no explicit accessible name, so callers should provide at least one for actions that can be requirement-gated.

### Keep Authorization Outside the UI Layer

Disabling a button is a user-interface affordance, not an authorization boundary. The API, command handler, or service that performs the operation must independently validate authorization.

## Edge Cases And Invariants

- An absent requirement is treated as no unmet requirement.
- A met requirement does not overwrite an existing `disabled` value or tooltip because the original action is returned.
- An unmet requirement overwrites the action tooltip with the requirement reason so the user sees why the action is unavailable.
- `applyActionRequirement` creates a new object only for an unmet requirement and leaves the input object unchanged.
- `pageActionTooltipTrigger` does not inspect `action.disabled`; it wraps based on the requirement result. Callers should pass the same requirement-bearing action used during preparation.
- `fullWidth` changes only the wrapper classes on the unmet path. It has no effect when the requirement is met.
- The wrapper contains the supplied `button` node without reconstructing or modifying it.

## Testing Considerations

Tests for this module should focus on observable contracts rather than implementation details:

- A missing requirement returns the same action from `applyActionRequirement`.
- A met requirement returns the original action without changing `disabled` or `tooltip`.
- An unmet requirement returns a distinct action object with `disabled: true` and the requirement reason as `tooltip`.
- Additional generic action properties are preserved.
- The met or absent path returns the button node unchanged.
- The unmet path creates a focusable group with the expected accessible-name fallback.
- The unmet path includes `inline-flex`, and includes `flex-1` only when `fullWidth` is enabled.
- The disabled button remains inside the wrapper rather than being replaced.

## Dependency And Ownership Summary

Page Action Requirement Ui is part of the `openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its direct code-level dependency is the shared `action-requirement` module in that library, specifically `ActionRequirement` and `unmetRequirement`. Its React dependency is used for node typing and JSX output, while `cn` combines the wrapper's utility classes.

```mermaid
flowchart TD
    FrontendApp["OpenFrame OSS Frontend"] --> FrontendCore["openframe-frontend-core"]
    FrontendCore --> PageRequirement["Page Action Requirement Ui"]
    PageRequirement --> ActionRequirement["Action requirement helper"]
    PageRequirement --> ReactRuntime["React node and JSX runtime"]
    PageRequirement --> ClassNames["cn class-name utility"]
```

The module publishes no service endpoint and owns no persistent data. Its runtime effect is limited to transforming action presentation properties and preserving an accessible tooltip trigger for unmet requirements.

## Source Reference

- [Page Action Requirement Ui implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-action-requirement.tsx)
