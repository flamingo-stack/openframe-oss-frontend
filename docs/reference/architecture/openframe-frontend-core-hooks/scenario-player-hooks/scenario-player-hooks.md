# Scenario Player Hooks

The Scenario Player Hooks module provides the state machine for a looping, scripted demonstration with multiple scenarios and timed steps. It is implemented by the `useScenarioPlayer` React hook in the OpenFrame Frontend Core library and is consumed by applications in `openframe-oss-frontend`.

The hook intentionally owns timing and interaction state, but not presentation content. A caller derives the visible stage, tab selection, progress indicator, and step controls from the returned `scenario` and `step` values. This keeps every part of a scenario player synchronized by construction.

**Source:** [use-scenario-player.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-scenario-player.ts)

## Purpose And Scope

Scenario Player Hooks solves the coordination problems of an autoplaying product demonstration:

- Cycles through a configurable number of scenarios or tabs.
- Advances through numbered steps within the active scenario.
- Pauses while the stage is off screen, the document is hidden, or the visitor holds the player.
- Resumes an interrupted step with the remaining time instead of restarting the step.
- Gives the first empty step a short initial delay so a newly activated stage responds quickly.
- Supports scenarios with different numbers of steps.
- Allows visitors to select a step or scenario directly.
- Presents a completed scenario when the visitor prefers reduced motion.
- Exposes interaction props for the outer stage so hold behavior is consistent with the autoplay policy.

The module does not render tabs, stage content, buttons, progress lines, or scenario-specific data. Those belong to the consuming component.

## Module Architecture

The hook composes two lower-level timing and interaction facilities from the same frontend core library:

- `useAutoplay` determines whether motion is allowed and supplies reduced-motion state, hold state, hold props, and release behavior.
- `useResumableTimeout` owns the single resumable clock used to advance steps and rotate scenarios.
- `useScenarioPlayer` combines those facilities with scenario and step state and exposes a presentation-neutral result.

```mermaid
flowchart TD
    Caller["Scenario Player Consumer"] --> Hook["useScenarioPlayer"]
    Hook --> Autoplay["useAutoplay"]
    Hook --> Timeout["useResumableTimeout"]
    Hook --> State["Scenario And Step State"]
    Hook --> Result["Scenario Player Result"]
    Result --> Stage["Stage Content"]
    Result --> Tabs["Scenario Tabs"]
    Result --> Progress["Progress Indicator"]
    Result --> Controls["Step Controls"]
```

### Responsibilities By Layer

| Layer | Responsibility |
| --- | --- |
| Consumer | Supplies options, maps `(scenario, step)` to content, renders controls, and spreads `holdProps` onto the stage container. |
| `useScenarioPlayer` | Coordinates scenario selection, step selection, timing, reduced motion, and visitor commands. |
| `useAutoplay` | Decides whether the clock may run and provides hold and release behavior. |
| `useResumableTimeout` | Tracks elapsed playing time and invokes the transition callback when the current duration completes. |
| Returned result | Gives the consumer all state and callbacks needed to keep the UI synchronized. |

## Public API

### `UseScenarioPlayerOptions`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `scenarioCount` | `number` | Required | Number of scenarios in the rotation. |
| `lastStep` | `number \| (scenario: number) => number` | Required | Inclusive final step. Steps are numbered from `0` through this value. A function supports scenarios of different lengths. |
| `stepMs` | `number` | Required | Playing time for each ordinary step. |
| `holdMs` | `number` | Required | Playing time for the final step before the next scenario begins. |
| `enabled` | `boolean` | `true` | Enables autoplay while the caller considers the player eligible, commonly while it is on screen. |
| `initialScenario` | `number` | `0` | Scenario selected on initial render. |
| `startAtEnd` | `boolean` | `false` | Starts the first scenario at its final step until the player becomes playable. Useful for content that should look complete before it is viewed. |
| `emptyFirstStep` | `boolean` | `true` | Makes step `0` advance after a short `300 ms` start delay, capped by `stepMs`. Set to `false` when step `0` already contains readable content. |
| `holdOnHover` | `boolean` | `false` | Also holds autoplay while the pointer rests on the stage. |

`START_MS` is an internal constant set to `300`. It is not part of the public options API.

### `UseScenarioPlayerResult`

| Property | Type | Description |
| --- | --- | --- |
| `scenario` | `number` | Index of the active scenario. |
| `step` | `number` | Display step, clamped to the active scenario's final step. Under reduced motion, this is always the final step. |
| `started` | `boolean` | Becomes true after the player has been playable once. It is also true under reduced motion so progress indicators do not remain in an unstarted state. |
| `held` | `boolean` | Indicates that the visitor is currently holding the stage. |
| `playing` | `boolean` | True when autoplay is allowed and `scenarioCount` is greater than zero. |
| `holdProps` | `AutoplayHoldProps` | Props for the outer stage element that enable the hold interaction. |
| `setStep` | `(step: number) => void` | Clamps and selects a step in the current scenario, then releases any active hold. |
| `go` | `(scenario: number) => void` | Selects a scenario, resets it to step `0`, and releases any active hold. |
| `reducedMotion` | `boolean` | Indicates that the system preference for reduced motion is known to be enabled. |

## State Model

The hook maintains three distinct concepts of step state:

1. **Raw step** is the internal clock position. It begins at `0`, unless `startAtEnd` initializes it to `Number.MAX_SAFE_INTEGER`.
2. **Last step** is resolved from the `lastStep` option for the current scenario.
3. **Display step** is the value returned to the consumer. It is the raw step clamped to the last step, or the last step immediately when reduced motion is enabled.

The raw value can temporarily exceed the last step when `startAtEnd` is used. This lets the initial display be complete without treating the first scenario as a normal timed step. The first elapsed transition normalizes the state by moving into the ordinary scenario flow.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Ready: enabled and autoplay allowed
    Initial --> CompleteView: reduced motion
    Ready --> Step: current step is not final
    Step --> Step: step duration elapses
    Step --> Final: final step reached
    Final --> NextScenario: hold duration elapses
    NextScenario --> Step: next scenario starts at step zero
    Ready --> Held: visitor holds stage
    Step --> Held: visitor holds stage
    Held --> Step: visitor releases stage
    Step --> Paused: player leaves view or document is hidden
    Paused --> Step: player becomes playable
    Step --> SelectedStep: setStep
    Step --> SelectedScenario: go
    SelectedStep --> Step
    SelectedScenario --> Step
    CompleteView --> CompleteView: reduced motion remains enabled
```

## Timing And Transition Rules

### Ordinary Step Timing

When the player is `playing` and the raw step is below the active scenario's last step, the resumable clock runs for `stepMs`. When it elapses, the raw step increments by one, never exceeding the resolved last step.

### Final-Step Hold

When the raw step is at or beyond the last step, the clock runs for `holdMs`. After the hold completes, the hook advances to the next scenario using modulo arithmetic and resets the raw step to `0`.

For a positive scenario count, the rotation is therefore:

```text
scenario 0 -> scenario 1 -> ... -> scenario N - 1 -> scenario 0
```

### Empty First Step

With `emptyFirstStep` enabled, raw step `0` uses `min(START_MS, stepMs)` rather than the full `stepMs`. This prevents an empty stage from appearing unresponsive after a scenario is selected or a rotation begins.

If `emptyFirstStep` is disabled, step `0` receives the same full duration as every other non-final step.

### Resuming After Interruption

The `running` input to `useResumableTimeout` is `playing`. When `playing` becomes false because the player is off screen, held, hidden, or otherwise not allowed to animate, the current step's remaining time is preserved. Returning to a playable state continues the same step instead of restarting its entire duration.

This gives the player one timing policy for every wait in the flow. It avoids skipped steps and prevents a long off-screen period from causing an unexpected rapid rotation when the player becomes visible again.

## Autoplay And Visitor Control

`useAutoplay` determines whether the clock is allowed to move. The hook passes the caller's `enabled` and `holdOnHover` options to it. The resulting `playing` value also requires `scenarioCount > 0`, so an empty scenario collection cannot start a rotation.

The consumer should spread `holdProps` on the stage's outer interactive element. This allows the autoplay facility to pause for the supported visitor interactions, such as pressing on the stage or focusing within it. The returned `held` value can be used to update visual affordances, such as a pause indicator or a changed progress treatment.

Visitor commands have priority over a hold:

- `setStep(next)` clamps `next` to the current scenario's valid range, updates the raw step, and calls `release()`.
- `go(next)` changes the scenario, resets the raw step to `0`, and calls `release()`.

Neither command validates a scenario index against `scenarioCount`; callers should pass a valid index. The hook's normal rotation path uses modulo arithmetic, but direct scenario selection is intentionally a caller-level responsibility.

## Reduced Motion Behavior

When the system preference indicates reduced motion, the returned `step` is always the current scenario's final step. The hook does not advance through intermediate steps for animated playback. Each scenario can still be selected with `go`, allowing the visitor to read the completed state of every scenario without forced motion.

`started` is reported as true under reduced motion. This is important for progress or status UI: a reduced-motion visitor should see a meaningful completed state rather than an apparently uninitialized player.

The hook still returns `held`, `holdProps`, and visitor controls, so the consumer can keep its interaction model consistent even when animation is parked.

## Process Flows

### Automatic Rotation

```mermaid
flowchart TD
    Enter["Player Becomes Eligible"] --> CanPlay{{"Playing?"}}
    CanPlay -->|"No"| Wait["Preserve Remaining Time"]
    Wait --> Enter
    CanPlay -->|"Yes"| Resolve["Resolve Current Last Step"]
    Resolve --> Final{{"At Final Step?"}}
    Final -->|"No"| Normal["Run For stepMs"]
    Final -->|"Yes"| Hold["Run For holdMs"]
    Normal --> Advance["Increment Step"]
    Advance --> Enter
    Hold --> Rotate["Select Next Scenario"]
    Rotate --> Reset["Reset Step To Zero"]
    Reset --> Enter
```

### Direct Visitor Selection

```mermaid
sequenceDiagram
    participant Visitor
    participant Controls
    participant Player as Scenario Player
    participant Stage
    Visitor->>Controls: Choose step or scenario
    Controls->>Player: setStep or go
    Player->>Player: Clamp or reset state
    Player->>Player: Release active hold
    Player-->>Stage: Return updated scenario and step
    Stage-->>Visitor: Render selected content
```

## Integration Pattern

A consuming component typically follows this sequence:

1. Determine whether the stage is eligible to play, often from an in-view signal.
2. Call `useScenarioPlayer` with the number of scenarios, timing values, and step bounds.
3. Derive the visible content from `scenario` and `step`.
4. Spread `holdProps` onto the stage's outer element.
5. Use `go` for scenario tabs and `setStep` for step buttons or a progress line.
6. Use `playing`, `held`, `started`, and `reducedMotion` to render status and accessibility affordances.

```typescript
const player = useScenarioPlayer({
  scenarioCount: scenarios.length,
  lastStep: scenario => scenarios[scenario].steps.length - 1,
  stepMs: 2400,
  holdMs: 4200,
  enabled: isInView,
  holdOnHover: true,
});

const visibleStep = scenarios[player.scenario].steps[player.step];

return {
  visibleStep,
  selectedScenario: player.scenario,
  selectedStep: player.step,
  isPlaying: player.playing,
  isHeld: player.held,
  holdProps: player.holdProps,
  selectScenario: player.go,
  selectStep: player.setStep,
};
```

The example illustrates the data flow; the hook does not prescribe a component framework beyond React or a particular rendering structure.

## Invariants And Edge Cases

- Step numbering is inclusive: a scenario with `lastStep: 3` has steps `0`, `1`, `2`, and `3`.
- The returned step never exceeds the resolved last step, except that a scenario with an invalid negative last step is not a supported configuration.
- `scenarioCount` should be greater than zero for a meaningful player. `playing` is false when it is zero, although direct transitions should still be supplied valid inputs.
- A functional `lastStep` is evaluated for the active scenario, so different scenarios can have different lengths.
- The final step uses `holdMs`, not `stepMs`, which gives visitors time to read completed content.
- `setStep` clamps values below zero to zero and values above the active last step to the last step.
- `go` always starts the selected scenario at step zero, even if the previous scenario was at its final step.
- A direct visitor command releases a hold, allowing the rotation to continue from the selected position.
- Reduced motion changes the displayed step to the final step but does not remove scenario selection controls.
- `started` latches after the player is playable and does not reset when the player is hidden or when the visitor changes scenarios.
- `initialScenario` is used only for initial state. Later changes to the option do not automatically replace the active scenario.
- Timing values are expected to be non-negative durations. The hook does not normalize invalid timing configuration.

## Accessibility And User Experience Considerations

The hook supports an accessible and predictable demonstration when the consumer uses the returned state appropriately:

- Respect `reducedMotion` by presenting completed scenario states without animated progression.
- Use `held` to communicate that autoplay is paused when a visitor is interacting with the stage.
- Keep scenario and step controls operable independently of autoplay by wiring them to `go` and `setStep`.
- Make the active scenario and step perceivable in the surrounding UI using `scenario`, `step`, and `started`.
- Apply `holdProps` to the complete stage region rather than only to a decorative child, so the visitor's interaction pauses the content they are reading.
- Use `enabled` to prevent off-screen demonstrations from consuming time or surprising the visitor when they return.

## Dependency And Ownership Notes

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its implementation source belongs to the OpenFrame OSS Library, while its runtime behavior is assembled into applications in OpenFrame OSS Frontend.

The module's direct dependencies are local frontend-core hooks:

- `useAutoplay` supplies play eligibility, reduced-motion handling, hold interaction, and release behavior.
- `useResumableTimeout` supplies resumable elapsed-time transitions.
- React `useCallback` and `useState` provide stable commands and local state.

No network request, persistence layer, NATS message, or server-side state is involved in this hook. The module is a client-side coordination primitive for scripted UI content.

## Maintenance Guidance

When changing this module, preserve the following behavioral contract:

1. Keep a single resumable clock for step and scenario waits.
2. Do not let interruptions restart a step or skip a step.
3. Keep the returned display step clamped to the active scenario's bounds.
4. Preserve reduced-motion behavior as a readable, non-animated completed state.
5. Release visitor holds when an explicit `go` or `setStep` command is received.
6. Keep content ownership in the consumer so the hook remains reusable for tabs, carousels, demos, and scripted stages.

Changes to timing semantics can affect perceived responsiveness and progress indicators even when the public TypeScript types remain unchanged. Tests and consuming components should therefore verify both state transitions and the visual timing contract, especially around empty first steps, tab changes, hidden-stage pauses, reduced motion, and scenarios with unequal lengths.
