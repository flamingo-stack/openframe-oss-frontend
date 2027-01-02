# Billing Cancel Offer Modal Types

The Billing Cancel Offer Modal Types module defines the TypeScript contracts used by the subscription-cancellation retention modal. It describes the modal's inputs and the shape of each reason-specific offer preset, including presentation text, the call-to-action icon, and optional navigation behavior.

The types are declared alongside the modal implementation in `apps/web/src/app/(app)/settings/billing-usage/components/cancel/cancel-offer-modal.tsx`. They are primarily local implementation contracts rather than a standalone runtime API.

## Purpose and Scope

The Billing Cancel Offer Modal Types module supports a cancellation flow with two related concerns:

- `CancelOfferModalProps` describes the state and callbacks supplied to the modal.
- `OfferPreset` describes the content and action metadata selected for a cancellation reason.

The implementation uses a `CancelReason` union from the cancellation modal module to select one preset. The selected preset then supplies the modal title, explanatory copy, call-to-action card, icon, and optional destination.

This module does not perform subscription cancellation, calculate billing changes, or call a backend service. Those responsibilities remain with the parent cancellation flow and its action handlers.

## Architecture Overview

```mermaid
flowchart TD
    ParentFlow["Cancellation Flow"] -->|"props"| Modal["Cancel Offer Modal"]
    Reason["Cancel Reason"] -->|"selects"| PresetMap["Offer Preset Map"]
    PresetMap -->|"provides content"| Modal
    Modal -->|"onConfirm"| CancelAction["Subscription Cancellation"]
    Modal -->|"onClose"| KeepAction["Keep Subscription"]
    Modal -->|"CTA click"| RetentionAction["In-Place Retention Action"]
    Modal -->|"optional href"| HelpCenter["Tenant Help Center"]
```

`CancelOfferModalProps` is the boundary between the parent flow and the modal. `OfferPreset` is the boundary between the reason-to-offer configuration and the rendered modal content.

## Type Relationships

```mermaid
classDiagram
    class CancelOfferModalProps {
        +boolean isOpen
        +CancelReason reason
        +boolean isPending
        +function onClose
        +function onConfirm
        +function onCtaClick
    }
    class OfferPreset {
        +string title
        +string description
        +string ctaTitle
        +string ctaDescription
        +ComponentType ctaIcon
        +string ctaHref
    }
    class CancelReason {
        <<union>>
        TOO_EXPENSIVE
        NOT_USING_ENOUGH
        MISSING_FEATURE
        TECHNICAL_ISSUES
        OTHER
    }
    CancelOfferModalProps --> CancelReason : reason
    CancelReason --> OfferPreset : selects
```

The `reason` property is nullable because the modal can be mounted while no cancellation reason has been selected. The implementation returns no UI when the value is `null`.

## `CancelOfferModalProps`

`CancelOfferModalProps` defines the input contract for the modal component.

| Property | Type | Optional | Description |
| --- | --- | --- | --- |
| `isOpen` | `boolean` | No | Controls whether the shared modal is visible. |
| `reason` | `CancelReason \| null` | No | Identifies the cancellation reason and corresponding retention offer. A `null` value produces no rendered modal content. |
| `isPending` | `boolean` | Yes | Disables both terminal actions and enables loading presentation on the cancellation button. Defaults to `false`. |
| `onClose` | `() => void` | No | Called when the user keeps the subscription or closes the modal. |
| `onConfirm` | `() => void` | No | Called when the user confirms subscription cancellation. |
| `onCtaClick` | `() => void` | Yes | Handles a CTA that has no URL, such as opening the plan picker in the current page context. |

### State and Action Semantics

The contract deliberately separates the three user outcomes:

1. **Keep the subscription**: `onClose` is invoked by the outline button.
2. **Cancel the subscription**: `onConfirm` is invoked by the destructive button.
3. **Explore an alternative**: the CTA either opens an `OfferPreset.ctaHref` in a new tab or invokes `onCtaClick` for an in-place action.

When `isPending` is true, the modal still renders its content, but both footer buttons are disabled. This prevents duplicate keep or cancellation actions while the parent flow is processing.

## `OfferPreset`

`OfferPreset` is the configuration shape for one reason-specific retention offer.

| Property | Type | Optional | Description |
| --- | --- | --- | --- |
| `title` | `string` | No | Modal heading displayed above the offer. |
| `description` | `string` | No | Primary explanation for the selected offer. |
| `ctaTitle` | `string` | No | Main label shown in the CTA card. |
| `ctaDescription` | `string` | No | Supporting text shown below the CTA label. |
| `ctaIcon` | `ComponentType<{ className?: string }>` | No | React component rendered in the CTA icon container. It accepts an optional `className`. |
| `ctaHref` | `string` | Yes | Optional destination for the CTA. If present, it takes precedence over `onCtaClick`. |

The icon type is intentionally narrow: any compatible React component can be used as long as it accepts an optional CSS class name. This allows the preset map to use the shared icon components without coupling the type to one concrete icon implementation.

## Reason-to-Preset Mapping

The implementation maintains an `OFFER_PRESETS` record keyed by `CancelReason`. Every member of the reason union has a corresponding preset, giving the mapping compile-time exhaustiveness.

| Cancellation reason | Offer | CTA behavior |
| --- | --- | --- |
| `TOO_EXPENSIVE` | Compare Plans | Invokes `onCtaClick` when provided. The plan picker is expected to be opened by the caller. |
| `NOT_USING_ENOUGH` | Compare Plans | Invokes `onCtaClick` when provided. |
| `MISSING_FEATURE` | Check the Roadmap | Opens the tenant help-center roadmap route in a new tab. |
| `TECHNICAL_ISSUES` | Contact Support | Opens the tenant help-center tickets route in a new tab. |
| `OTHER` | Contact Support | Opens the tenant help-center tickets route in a new tab. |

The two plan-related presets intentionally omit `ctaHref`. Their CTA is an in-place action, so navigation would be inappropriate: the caller can open a plan-selection modal without abandoning the current cancellation decision.

## CTA Resolution Flow

```mermaid
flowchart TD
    Start["User selects offer CTA"] --> HasHref{{"Preset has destination?"}}
    HasHref -->|"Yes"| OpenTab["Open destination in new tab"]
    HasHref -->|"No"| HasHandler{{"Caller supplied handler?"}}
    HasHandler -->|"Yes"| InvokeHandler["Invoke onCtaClick"]
    HasHandler -->|"No"| NoOp["No additional action"]
    OpenTab --> Preserve["Preserve cancellation modal"]
    InvokeHandler --> Preserve
    NoOp --> Preserve
```

The implementation uses the optional URL as the first decision point. A URL always wins over the callback, which prevents an accidental caller callback from overriding a configured help-center destination. URL destinations are opened with a new-tab target and `noopener,noreferrer`, preserving the unfinished cancellation flow in the original tab.

## Rendering and Lifecycle Behavior

The modal implementation applies the type contracts as follows:

1. If `reason` is `null`, rendering stops immediately.
2. Otherwise, the matching `OfferPreset` is read from `OFFER_PRESETS`.
3. The preset title and description populate the modal content.
4. The CTA card renders the preset icon, title, and description.
5. The footer renders keep and cancel actions using `onClose` and `onConfirm`.
6. `isPending` disables the footer actions and supplies loading state to cancellation.

```mermaid
sequenceDiagram
    participant Parent as Cancellation Flow
    participant Modal as Cancel Offer Modal
    participant User as User
    participant Target as Help Center or Plan Picker
    Parent->>Modal: Pass isOpen, reason, callbacks
    Modal->>Modal: Select OfferPreset by reason
    Modal-->>User: Render offer and terminal actions
    User->>Modal: Select CTA
    alt Preset has ctaHref
        Modal->>Target: Open destination in new tab
    else Preset uses in-place action
        Modal->>Parent: Invoke onCtaClick
        Parent->>Target: Open plan picker or equivalent
    end
    User->>Modal: Confirm cancellation
    Modal->>Parent: Invoke onConfirm
```

## Integration Guidance

### Supplying Props

The parent cancellation flow should provide a non-null reason only after the user has selected a cancellation reason. It should also retain ownership of asynchronous cancellation state and pass that state through `isPending`.

```typescript
<CancelOfferModal
  isOpen={isOfferOpen}
  reason={selectedReason}
  isPending={isCancelling}
  onClose={closeOffer}
  onConfirm={confirmCancellation}
  onCtaClick={openPlanPicker}
/>
```

The example assumes that `selectedReason`, `isOfferOpen`, `isCancelling`, and the handlers are owned by the parent flow. It does not imply that the modal owns subscription state.

### Adding a New Cancellation Reason

When adding a reason, update the `CancelReason` union and add a corresponding `OfferPreset` entry. Because the preset map is typed as `Record<CancelReason, OfferPreset>`, TypeScript can identify a missing entry during compilation.

For each new preset, decide explicitly whether the CTA is:

- a navigation destination, represented by `ctaHref`; or
- an in-place parent action, represented by the optional `onCtaClick` callback.

Avoid using a destination for an action that should preserve the current cancellation context, and avoid relying on `onCtaClick` when the preset has a fixed help-center destination.

## Invariants and Edge Cases

- `reason` may be `null`; consumers must not assume a preset exists until it is non-null.
- Every non-null `CancelReason` must have an `OfferPreset` entry.
- `ctaIcon` must accept an optional `className` because the renderer supplies sizing and color classes.
- `ctaHref` is optional, but when present it takes precedence over `onCtaClick`.
- `onCtaClick` itself is optional, so a URL-less preset without a handler produces no additional action.
- `isPending` affects the footer controls but does not hide the offer CTA.
- The modal does not own cancellation side effects. `onConfirm` remains responsible for the actual operation and its error handling.

## Testing Considerations

Tests around this module should focus on the observable contract:

- A `null` reason renders no offer modal content.
- Each `CancelReason` selects the expected title, description, CTA text, and icon.
- A URL-backed preset opens its destination in a new tab and does not invoke `onCtaClick`.
- A URL-less preset invokes `onCtaClick` when the callback is supplied.
- The keep action calls `onClose`.
- The cancel action calls `onConfirm`.
- Pending state disables both footer actions and exposes loading state on cancellation.
- Missing `onCtaClick` does not throw for a URL-less preset.

These checks validate the type-driven configuration and the modal's action-routing behavior without coupling tests to implementation details of the shared modal or button primitives.

## Related Billing Responsibilities

The Billing Cancel Offer Modal Types module is a narrow contract within the broader billing cancellation experience. Subscription cancellation, cancellation-impact analysis, pending-downgrade handling, and plan selection are separate concerns. Refer to the corresponding billing implementation modules in the repository when tracing those workflows; no additional documentation links are included here because their generated documentation paths were not verified in this run.
