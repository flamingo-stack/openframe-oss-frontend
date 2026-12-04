# Hooks Use Scenario Player

The Hooks Use Scenario Player module provides the timing and interaction state for an automatically advancing, multi-scenario demonstration. It is implemented by `useScenarioPlayer` in the OpenFrame frontend core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` package.

The hook owns the clock, scenario and step selection, autoplay eligibility, pause and resume behavior, reduced-motion behavior, and visitor controls. It deliberately owns no presentation content: callers derive the visible stage, tabs, stepper, and progress UI from the returned `scenario` and `step` values.

> **Implementation source:** [use-scenario-player.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-scenario-player.ts)

## Purpose And Scope

The Hooks Use Scenario Player module solves a coordination problem common to scripted product demonstrations:

- A stage must rotate through multiple scenarios.
- Each scenario must progress through numbered steps.
- Off-screen content and visitor interactions must pause the same clock rather than restart it.
- A visitor must be able to select a scenario or jump to a step.
- Reduced-motion preferences must disable automatic movement while leaving every scenario readable.
- All controls must remain synchronized because they use the same `(scenario, step)` state.

The module is a state-and-timing hook, not a renderer. It does not define scenario content, tab markup, progress visuals, animations, or a network protocol.

## Module Architecture

`useScenarioPlayer` composes two lower-level hooks from the OpenFrame frontend core library:

- `useAutoplay` determines whether the clock is allowed to run and supplies pointer and keyboard hold behavior.
- `useResumableTimeout` measures elapsed playing time and preserves the unfinished portion of a step across interruptions.

```mermaid
flowchart TD
    Caller["Application Component"] --> Player["useScenarioPlayer"]
    Player --> Autoplay["useAutoplay"]
    Player --> Timeout["useResumableTimeout"]
    Autoplay --> Motion["Reduced Motion Preference"]
    Autoplay --> Visibility["Screen And Tab Visibility"]
    Autoplay --> Hold["Pointer Or Keyboard Hold"]
    Timeout --> Clock["Resumable Step Clock"]
    Player --> State["Scenario, Step, And Controls"]
    State --> Caller
```

### Package And Repository Context

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, the frontend application consumes that package at the pinned package preview version recorded by the repository ecosystem metadata.

The module is therefore maintained in the library repository, while the consuming application derives its UI and scenario content locally. Changes to the hook should be evaluated as library behavior changes rather than as changes to a single page component.

## Core Components

### `UseScenarioPlayerOptions`

`UseScenarioPlayerOptions` configures the scenario clock.

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scenarioCount` | `number` | Required | Number of scenarios or tabs in the rotation. A value of zero prevents the clock from advancing. |
| `lastStep` | `number \| ((scenario: number) => number)` | Required | Inclusive final step. A function supports scenarios with different lengths. |
| `stepMs` | `number` | Required | Playing time assigned to an ordinary step. |
| `holdMs` | `number` | Required | Playing time assigned to the final step before rotation. |
| `enabled` | `boolean` | `true` | Whether the caller considers the stage playable, normally based on screen visibility. |
| `initialScenario` | `number` | `0` | Scenario shown when the hook initializes. |
| `startAtEnd` | `boolean` | `false` | Starts the first scenario at its final step until normal playback begins. |
| `emptyFirstStep` | `boolean` | `true` | Gives an empty step zero a short initial duration instead of a full `stepMs`. |

`lastStep` is inclusive. For example, a scenario whose `lastStep` is `3` has steps `0`, `1`, `2`, and `3`.

### `UseScenarioPlayerResult`

| Result | Type | Meaning |
| --- | --- | --- |
| `scenario` | `number` | Index of the scenario currently selected. |
| `step` | `number` | Effective step, clamped to the current scenario's final step. |
| `started` | `boolean` | Whether the player has become playable at least once, or reduced motion has made the scenario immediately readable. |
| `held` | `boolean` | Whether visitor input is currently holding the stage still. |
| `holdProps` | `AutoplayHoldProps` | Pointer and focus handlers to spread onto the stage's outer element. |
| `setStep` | `(step: number) => void` | Clamped jump to a step in the current scenario. |
| `go` | `(scenario: number) => void` | Selects a scenario and restarts it from step zero. |
| `reducedMotion` | `boolean` | Whether the reduced-motion preference is known to be enabled. |

## State Model

The hook maintains two kinds of step state:

1. `rawStep` is the internal requested step. It can temporarily be `Number.MAX_SAFE_INTEGER` when `startAtEnd` is enabled.
2. `step` is the public, effective step. It is clamped to the current scenario's `lastStep`, and reduced motion always exposes the final step.

The effective step can be described as follows:

```text
normal motion:  step = min(rawStep, lastStep(scenario))
reduced motion: step = lastStep(scenario)
```

The current scenario determines `lastStep` when the option is a function. This allows a single player to support scenarios with unequal numbers of steps.

```mermaid
flowchart LR
    Raw["Internal Raw Step"] --> Clamp["Clamp To Scenario Last Step"]
    Last["lastStep(scenario)"] --> Clamp
    Reduced["Reduced Motion"] --> Finished["Expose Final Step"]
    Clamp --> Normal["Public step"]
    Finished --> Public["Public step"]
```

## Timing And Playback Rules

### Ordinary Steps

An ordinary step runs for `stepMs` of actual playing time. Playing time is counted only when all autoplay conditions are satisfied. If the stage is interrupted, the elapsed portion is banked and the remaining time resumes later.

### Empty First Step

When `emptyFirstStep` is true, step zero is treated as an empty stage and uses the shorter of `START_MS` and `stepMs`. `START_MS` is `300` milliseconds. This prevents a newly selected or newly started stage from appearing unresponsive while preserving a valid minimum duration when `stepMs` is shorter.

If `emptyFirstStep` is false, step zero receives the same full `stepMs` duration as every other ordinary step.

### Final-Step Hold

When `rawStep` is at or beyond the scenario's final step, the player uses `holdMs`. Once that hold elapses, it advances to the next scenario modulo `scenarioCount` and resets the raw step to zero.

```mermaid
stateDiagram-v2
    [*] --> StepZero
    StepZero --> PlayingStep: empty first step elapsed
    PlayingStep --> PlayingStep: ordinary step elapsed
    PlayingStep --> FinalStep: final step reached
    FinalStep --> StepZero: hold elapsed, next scenario
    StepZero --> Held: autoplay interrupted
    PlayingStep --> Held: autoplay interrupted
    FinalStep --> Held: autoplay interrupted
    Held --> StepZero: resumed with remaining time
    Held --> PlayingStep: resumed with remaining time
    Held --> FinalStep: resumed with remaining time
```

The state diagram describes the timing states conceptually. The hook represents them through `scenario`, `rawStep`, `step`, and the resumable timeout rather than through an explicit state-machine object.

## When The Clock Moves

`useAutoplay(enabled)` returns `playing: true` only when all of the following are true:

- The caller has enabled playback.
- The visitor is not holding the stage with a pointer.
- The stage is not held by keyboard focus.
- The browser tab is visible.
- The reduced-motion preference is not enabled.

The player additionally requires `scenarioCount > 0` before it starts its clock. Consequently, `enabled` alone does not cause an empty scenario collection to rotate.

```mermaid
flowchart TD
    Enabled["enabled"] --> Eligible{{"All autoplay conditions satisfied?"}}
    Held["Pointer Or Keyboard Held"] --> Eligible
    Tab["Tab Hidden"] --> Eligible
    Motion["Reduced Motion Enabled"] --> Eligible
    Count["scenarioCount > 0"] --> Eligible
    Eligible -->|"yes"| Playing["Clock Runs"]
    Eligible -->|"no"| Paused["Clock Pauses"]
```

## Resumable Clock Behavior

`useResumableTimeout` is the only timer used by the player. Its `resetKey` is based on the scenario and clamped raw step:

```text
${scenario}:${min(rawStep, lastStep)}
```

When the key changes, the timeout starts with no banked elapsed time. When playback stops because the stage is disabled, held, or otherwise not playable, the timeout records the elapsed portion for the current key. On the next playable stretch, it schedules only the remaining duration.

This gives the player the following guarantees:

- Leaving the viewport does not restart the current step.
- Holding the stage does not skip a step.
- Returning to a tab resumes the unfinished wait.
- Changing scenario or step deliberately resets the clock for the new position.
- Progress consumers can use the timeout's returned elapsed milliseconds if they need a synchronized progress indicator.

```mermaid
sequenceDiagram
    participant Stage as Stage
    participant Player as useScenarioPlayer
    participant Timer as useResumableTimeout
    Stage->>Player: enabled becomes true
    Player->>Timer: Start current reset key
    Timer-->>Player: Bank elapsed playing time
    Stage->>Player: Visitor holds or leaves screen
    Player->>Timer: running becomes false
    Timer-->>Player: Preserve elapsed time
    Stage->>Player: Playback becomes eligible again
    Player->>Timer: Resume same reset key
    Timer-->>Player: Advance when remaining time elapses
```

## Visitor Controls

### Holding The Stage

Spread `holdProps` onto the stage's outer interactive element. The handlers support two hold sources:

- Pointer interaction sets a pressed state and listens for release events globally.
- Keyboard focus holds playback only when focus entered through a focus-visible keyboard interaction.

The returned `held` value combines those states. The hook does not require a ref from the caller because `useAutoplay` learns the host element from the first pointer or focus event.

### Selecting A Step

`setStep(next)` clamps the requested value between zero and the current scenario's final step. It also calls `release()`, so a visitor's explicit step selection cancels an active hold and lets the rotation continue from the selected step.

### Selecting A Scenario

`go(next)` selects the requested scenario, resets the raw step to zero, and releases any active hold. The function does not clamp the scenario index itself, so callers should pass a valid scenario index between zero and `scenarioCount - 1`.

```mermaid
flowchart TD
    Visitor["Visitor Action"] --> Choice{{"Scenario Or Step?"}}
    Choice -->|"step"| SetStep["Clamp Requested Step"]
    Choice -->|"scenario"| Go["Select Scenario And Reset To Step 0"]
    SetStep --> Release["Release Any Hold"]
    Go --> Release
    Release --> Restart["Continue Rotation From Chosen Position"]
```

## Reduced-Motion Behavior

When the system preference is reduced motion, `useAutoplay` prevents the clock from playing. The player exposes the final step of the current scenario regardless of the internal raw step:

- Automatic rotation stops.
- The current scenario remains readable in its finished state.
- `started` is true because the content is immediately presented as complete.
- A caller can still use `go` to choose another scenario.
- A caller can still use `setStep`, although the public `step` remains the final step while reduced motion is active.

This design preserves access to every scenario without requiring automatic animation.

## Process Flow

The complete normal-motion lifecycle is:

```mermaid
flowchart TD
    Init["Initialize Hook"] --> Select["Choose initialScenario"]
    Select --> InitialStep["Set Step 0 Or Start At End"]
    InitialStep --> Check["Evaluate Autoplay Eligibility"]
    Check -->|"not playable"| Wait["Wait Without Losing Elapsed Time"]
    Wait --> Check
    Check -->|"playable"| Mark["Latch started"]
    Mark --> Duration{{"Which duration applies?"}}
    Duration -->|"empty step 0"| Short["min(300ms, stepMs)"]
    Duration -->|"ordinary step"| Step["stepMs"]
    Duration -->|"final step"| Hold["holdMs"]
    Short --> Advance["Advance Step"]
    Step --> Advance
    Advance --> Final{{"At final step?"}}
    Final -->|"no"| Check
    Final -->|"yes"| Hold
    Hold --> Next["Advance Scenario Modulo scenarioCount"]
    Next --> InitialStep
```

## Integration Pattern

A consumer should derive all presentation from the hook result rather than maintaining a second timer or duplicate selection state. A typical integration has these responsibilities:

1. Compute or receive the number of scenarios and each scenario's final step.
2. Pass viewport visibility into `enabled`.
3. Spread `holdProps` onto the stage container.
4. Render content from `scenario` and `step`.
5. Bind tabs to `go`.
6. Bind step controls to `setStep`.
7. Use `started`, `held`, and `reducedMotion` to adjust progress, affordances, and accessible status messaging.

```typescript
const player = useScenarioPlayer({
  scenarioCount: scenarios.length,
  lastStep: scenario => scenarios[scenario].steps.length - 1,
  stepMs: 1800,
  holdMs: 3200,
  enabled: isInView,
});

const currentScenario = scenarios[player.scenario];
const currentStep = currentScenario.steps[player.step];
```

The snippet shows the data relationship only. The values are illustrative integration parameters and are not defaults supplied by the module.

## Invariants And Edge Cases

- `step` is always bounded by the current scenario's final step during normal motion.
- A dynamic `lastStep` is re-evaluated whenever `scenario` changes.
- `scenarioCount === 0` prevents automatic advancement, although callers should still avoid invalid scenario selection.
- `startAtEnd` affects the initial raw step only. Once the final-step hold elapses, normal rotation resets the next scenario to step zero.
- `emptyFirstStep` shortens only non-final step zero. A scenario with only step zero still receives the final-step `holdMs` behavior because it is already at its end.
- A scenario change resets to step zero even if its previous scenario had a different length.
- A visitor action releases a hold before the next timing decision.
- Reduced motion affects the public step and autoplay eligibility; it does not remove scenario selection controls.
- `started` is latched after the player becomes playable and remains true. It is also true under reduced motion.

## Testing Considerations

Tests for consumers and future changes should cover behavior rather than implementation details:

- The initial scenario and initial step are correct.
- `startAtEnd` exposes the final step before playback.
- A dynamic `lastStep` is applied per scenario.
- Ordinary steps advance after `stepMs` of playing time.
- Empty step zero uses the short start duration when enabled.
- The final step holds for `holdMs` before the scenario rotates.
- Off-screen, hidden-tab, and held states pause and resume with remaining time.
- `setStep` clamps values and releases holds.
- `go` resets the selected scenario to step zero and releases holds.
- Reduced motion stops automatic movement and exposes the final step.
- Zero scenarios do not cause modulo-based advancement.

When testing elapsed time, use a controlled clock and verify remaining-time behavior after an interruption. A test that only checks eventual step changes can miss the central resumability guarantee.

## Maintenance Notes

The Hooks Use Scenario Player module has a narrow public surface but depends on timing semantics from two shared hooks. Changes to `useAutoplay` can affect pointer, keyboard, tab visibility, and reduced-motion behavior. Changes to `useResumableTimeout` can affect every step transition and progress display.

Keep the following design constraints intact when modifying the module:

- Keep one authoritative timer for movement.
- Preserve elapsed playing time across interruptions.
- Keep public step values clamped to the scenario currently being shown.
- Treat explicit visitor choices as commands that release holds.
- Preserve a readable completed state for reduced-motion users.
- Keep content outside the hook so tabs, progress, and stage rendering remain projections of the same state.
