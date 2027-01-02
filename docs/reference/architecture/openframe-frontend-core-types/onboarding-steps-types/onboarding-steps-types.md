# Onboarding Steps Types

The Onboarding Steps Types module is the canonical contract for onboarding progress, step ordering, deep links, completion counts, and accordion-row wiring in the web application. It is implemented in `apps/web/src/app/(app)/onboarding/onboarding-steps.ts` and is published as part of the frontend's shared type and utility surface.

The module has two responsibilities:

- Define the exact steps rendered by tenant and user onboarding surfaces.
- Provide small, consistent helpers for mapping completion data to progress text and interactive step rows.

The implementation deliberately keeps step order in arrays rather than duplicating counts throughout the UI. This makes the arrays the source of truth for both rendering and progress calculations.

## Module Position

The module belongs to the application-specific portion of the frontend type surface. It consumes the generated `TenantOnboardingStep` and `UserOnboardingStep` schema enums and React's `ReactNode` and `Ref` types. It does not perform network requests, persist state, or mutate onboarding records.

```mermaid
flowchart LR
    SchemaEnums["Generated Schema Enums"] --> StepCatalog["Step Catalogs"]
    StepCatalog --> Progress["Progress Helpers"]
    StepCatalog --> Anchors["Anchor Helpers"]
    Progress --> Surface["Onboarding Surface"]
    Anchors --> Surface
    ReactTypes["React Types"] --> Wiring["Step Row Wiring"]
    Wiring --> Surface
```

The implementation source is available at [Onboarding Steps source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/onboarding/onboarding-steps.ts).

## Canonical Step Catalogs

### Tenant Onboarding Steps

`TENANT_ONBOARDING_STEPS` is a readonly array of `TenantOnboardingStep` values in display order:

1. `MSP_SETUP`
2. `CUSTOMERS_SETUP`
3. `DEVICE_MANAGEMENT`
4. `MEET_MINGO`

The array is typed as `readonly TenantOnboardingStep[]`. Its length is the tenant surface's total step count, and its order controls which incomplete step is identified as the next step.

### User Onboarding Steps

`USER_ONBOARDING_STEPS` is the deliberately rendered subset of `UserOnboardingStep` values:

1. `MEET_MINGO`
2. `TICKETS`
3. `SCRIPTING`
4. `MONITORING`
5. `LOGGING`
6. `KNOWLEDGE_MANAGEMENT`

The declaration uses `as const satisfies readonly UserOnboardingStep[]`. This preserves the literal union of the six rendered values while still checking that every entry belongs to the generated enum type.

That distinction is important: a completion payload can contain user onboarding steps that this surface does not render. Progress functions count only values in the supplied `steps` array, so the rendered catalog defines the universe being measured.

```mermaid
flowchart TD
    TenantCatalog["Tenant Step Catalog"] --> TenantOrder["Display Order"]
    UserCatalog["User Step Catalog"] --> UserOrder["Rendered Subset"]
    CompletedPayload["Completed Step Membership"] --> ProgressCalculation["Progress Calculation"]
    TenantOrder --> ProgressCalculation
    UserOrder --> ProgressCalculation
    ProgressCalculation --> ProgressResult["Total, Done, Next, All Done"]
```

## Public API

### `UserOnboardingStepId`

```typescript
type UserOnboardingStepId = (typeof USER_ONBOARDING_STEPS)[number];
```

This type is the union of the exact user steps rendered by the Get Started tour. It is narrower than the complete `UserOnboardingStep` enum and is useful when a consumer needs exhaustive handling of only the steps represented by that tour.

### `onboardingStepAnchorId`

```typescript
function onboardingStepAnchorId(step: string): string;
```

Converts a step identifier into a namespaced DOM id and URL fragment. The transformation is:

1. Convert the input to lowercase.
2. Replace underscores with hyphens.
3. Prefix the result with `step-`.

For example, `TICKETS` becomes `step-tickets`, which can be used as an onboarding page fragment such as `/onboarding#step-tickets`.

The helper accepts a string rather than a generated enum so it can be reused with any step-like identifier while retaining a stable naming convention.

### `onboardingStepFromAnchorId`

```typescript
function onboardingStepFromAnchorId<T extends string>(
  steps: readonly T[],
  anchorId: string,
): T | null;
```

Resolves an anchor id back to a step by comparing it with the canonical transformation from `onboardingStepAnchorId`. The supplied `steps` array is the validation boundary:

- A matching step returns its original typed value.
- An unknown or malformed fragment returns `null`.
- Only steps present in the supplied array are accepted.

This prevents an arbitrary URL hash from selecting a step that a particular onboarding surface does not render.

### `countCompleted`

```typescript
function countCompleted(
  steps: readonly string[],
  completedSteps: readonly string[],
): number;
```

Counts the intersection between the rendered `steps` array and the `completedSteps` membership list. The function creates a `Set` from `completedSteps`, then walks the rendered steps in order.

The operation is intentionally order-independent with respect to `completedSteps`. It also ignores completion entries outside the current surface's catalog. Consequently, the result is always between zero and `steps.length`, subject to the normal assumptions of the input arrays.

### `isStepDone`

```typescript
function isStepDone(
  step: string,
  completedSteps: readonly string[],
): boolean;
```

Checks whether one step identifier is present in the completion list. This is the membership predicate used by `onboardingProgress` when selecting the next incomplete step.

Unlike `countCompleted`, this helper uses `Array.prototype.includes`, so it is intended for a single membership check rather than bulk counting.

### `OnboardingProgress<T>`

```typescript
interface OnboardingProgress<T extends string> {
  total: number;
  done: number;
  nextStep: T | null;
  allDone: boolean;
}
```

The interface represents the normalized progress state for one onboarding surface:

| Field | Meaning |
| --- | --- |
| `total` | Number of steps in the supplied catalog. |
| `done` | Number of catalog steps found in the completion list. |
| `nextStep` | First incomplete catalog step in display order, or `null` when none remains. |
| `allDone` | Whether the surface is complete and progress loading has finished. |

`nextStep` preserves the type of the input catalog. For example, passing `TenantOnboardingStep[]` produces a progress object whose `nextStep` is a `TenantOnboardingStep` or `null`.

### `onboardingProgress`

```typescript
function onboardingProgress<T extends string>(
  steps: readonly T[],
  completedSteps: readonly string[],
  loading = false,
): OnboardingProgress<T>;
```

Builds a complete progress object using one consistent rule for every onboarding surface:

1. `total` is `steps.length`.
2. `done` is the count of catalog members present in `completedSteps`.
3. `nextStep` is the first catalog member not present in `completedSteps`.
4. `allDone` is true only when loading is false and `done >= total`.

The loading guard prevents a temporarily empty or unavailable completion response from being presented as a completed onboarding flow. The guard is applied only to `allDone`; the count and next-step calculations still reflect the values supplied by the caller.

```mermaid
flowchart TD
    Input["Step Catalog and Completion List"] --> Total["Read Catalog Length"]
    Input --> Done["Count Catalog Membership"]
    Input --> Next["Find First Incomplete Step"]
    Loading["Loading Flag"] --> CompleteGate{"Loading Finished?"}
    Done --> CompleteGate
    Total --> CompleteGate
    CompleteGate -->|"Yes and done reaches total"| Complete["allDone: true"]
    CompleteGate -->|"No"| Incomplete["allDone: false"]
    Total --> Result["Onboarding Progress"]
    Done --> Result
    Next --> Result
    Complete --> Result
    Incomplete --> Result
```

### `OnboardingStepWiring`

```typescript
interface OnboardingStepWiring {
  ref: Ref<HTMLDivElement>;
  id?: string;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  body: ReactNode;
}
```

This interface describes the data needed to render a loaded onboarding row:

| Field | Purpose |
| --- | --- |
| `ref` | React ref attached to the row's `HTMLDivElement`, typically for focus, scrolling, or measurement. |
| `id` | Optional URL-hash anchor. Surfaces without deep linking can omit it. |
| `expanded` | Current accordion expansion state. |
| `onExpandedChange` | Callback used by the row to request a new expansion state. |
| `body` | Renderable React content for the step. |

The interface is explicitly described as absent while progress is being read. Consumers should therefore provide wiring only once the relevant onboarding data and content are available.

### `stepsToCompleteLabel`

```typescript
function stepsToCompleteLabel(total: number): string;
```

Formats the static portion of a progress line as `N steps to complete`, where `N` is the supplied total. The helper does not inspect completion state.

### `progressLine`

```typescript
function progressLine(
  progress: OnboardingProgress<string>,
): string;
```

Formats the user-facing progress line:

- When `allDone` is true: `All steps complete`.
- Otherwise: `N steps to complete · D/N done`.

The function accepts `OnboardingProgress<string>` because it uses only the numeric fields and the completion flag, not the identity of `nextStep`.

## End-To-End Data Flow

The module is a pure transformation layer between onboarding state and UI-ready values. It does not fetch completion state; an onboarding surface supplies the current completion list and loading flag.

```mermaid
sequenceDiagram
    participant Surface as Onboarding Surface
    participant Catalog as Step Catalog
    participant Helpers as Onboarding Helpers
    participant Row as Step Row UI
    Surface->>Catalog: Select ordered steps
    Surface->>Helpers: Pass completed steps and loading state
    Helpers->>Helpers: Count catalog membership
    Helpers->>Helpers: Find first incomplete step
    Helpers-->>Surface: Return normalized progress
    Surface->>Helpers: Format progress line
    Helpers-->>Surface: Return display text
    Surface->>Helpers: Build row anchor and wiring
    Helpers-->>Row: Provide id, expansion, ref, and body
    Row-->>Surface: Report expansion changes
```

## Behavioral Rules And Edge Cases

### Completion Entries Outside The Catalog

Extra entries in `completedSteps` do not increase `done`. This allows one shared completion payload to be safely evaluated against different surfaces.

### Duplicate Completion Entries

`countCompleted` uses a `Set`, so duplicate completion entries do not inflate the count. `isStepDone` remains a boolean membership check.

### Empty Catalogs

For an empty `steps` array:

- `total` is `0`.
- `done` is `0`.
- `nextStep` is `null`.
- `allDone` is true when `loading` is false, because `done >= total` is satisfied.
- `allDone` is false while `loading` is true.

### Partial Completion

The next step is the first incomplete value in display order, not the first value missing from the completion list's order. Completion payload order therefore has no effect on navigation or progress.

### Unknown Anchor Fragments

`onboardingStepFromAnchorId` returns `null` for an anchor that does not correspond to one of the caller's supplied steps. Callers can use this result to leave the accordion unchanged or fall back to the default view.

### Loading State

Loading affects only `allDone`. This prevents a loading surface from showing the terminal completion message while retaining deterministic `total`, `done`, and `nextStep` values for the current input.

## Design Rationale

The module centralizes rules that are easy to drift when implemented independently in multiple surfaces:

- Ordered arrays prevent hardcoded step totals and preserve display order.
- The user catalog's literal union supports exhaustive content mapping for exactly the rendered tour.
- Set-based counting treats completion data as membership rather than an ordered workflow log.
- Anchor helpers provide a reversible, namespaced URL convention.
- Progress formatting is shared, so tenant and user surfaces use the same completion language.
- `OnboardingStepWiring` separates loaded row behavior from progress calculation and makes optional deep linking explicit.

## Maintenance Guidance

When changing onboarding behavior:

1. Update the relevant canonical step array first.
2. Check whether the change should affect the generated enum or only the rendered subset.
3. Keep content maps and row rendering exhaustive against `UserOnboardingStepId` where the user tour uses the narrowed type.
4. Use `onboardingProgress` instead of calculating totals or next steps locally.
5. Use `onboardingStepAnchorId` and `onboardingStepFromAnchorId` together for deep-link support.
6. Preserve the loading guard when deciding whether to display the all-complete state.
7. Keep completion payloads as membership inputs; do not rely on their order.

## Summary

Onboarding Steps Types is a small, pure, strongly typed foundation for onboarding UI behavior. Its ordered catalogs define what each surface renders, its progress helpers normalize completion state, its anchor helpers make accordion rows addressable, and its wiring interface describes the loaded row contract. Together, these APIs ensure that onboarding counts, next-step selection, completion messaging, and deep links follow the same rules across the application.
