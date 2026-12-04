# Utils Demo Clock

The Utils Demo Clock module provides deterministic, human-readable timestamps for scripted conversations and product-demo cards. It belongs to the `openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Given the same seed and options, it produces the same sequence of clock labels on every render, which keeps server-rendered and browser-rendered content consistent.

The implementation is defined in [`demo-clock.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/demo-clock.ts) in the OpenFrame OSS Library.

## Purpose and Scope

Utils Demo Clock is a presentation utility rather than a real-time clock. It is intended for synthetic content where timestamps should look plausible without depending on the current date, the user's locale, or mutable global state.

Its responsibilities are:

- Derive a repeatable pseudo-random starting time from a string seed.
- Generate timestamps in chronological conversation order.
- Add a small, configurable gap between consecutive turns.
- Format minutes since midnight as 12-hour clock text with an `AM` or `PM` suffix.
- Produce stable output suitable for server-side rendering, hydration, screenshots, and repeatable demos.

It does not read the system clock, perform timezone conversion, or model calendar dates.

## Architecture Overview

The module is a small functional pipeline. The public functions consume plain values and return either a formatted string or an array of formatted strings. The internal seeded generator isolates pseudo-random state within one invocation.

```mermaid
flowchart TD
    Seed["Conversation seed"] --> Hash["FNV-1a seed hash"]
    Hash --> Random["Mulberry32 seeded generator"]
    Options["Demo clock options"] --> Start["Starting-minute selection"]
    Random --> Start
    Start --> Gap["Per-turn gap selection"]
    Random --> Gap
    Gap --> Format["Minutes-of-day formatter"]
    Format --> Output["Timestamp string array"]
```

## Component Relationships

The module contains one public options interface and two public functions, supported by two private deterministic helpers.

| Component | Role | Visibility |
| --- | --- | --- |
| `DemoClockOptions` | Describes the count, starting-hour range, and maximum inter-turn gap. | Public type |
| `formatDemoClock` | Converts a numeric minutes-of-day value into a 12-hour clock label. | Public function |
| `demoClockTimes` | Generates ordered timestamp labels for a seeded conversation. | Public function |
| `hashSeed` | Converts the seed into a 32-bit FNV-1a state. | Internal helper |
| `seededRandom` | Returns a Mulberry32-style generator producing values in the range `[0, 1)`. | Internal helper |

```mermaid
classDiagram
    class DemoClockOptions {
        +number count
        +number fromHour
        +number toHour
        +number maxGapMinutes
    }
    class DemoClock {
        +formatDemoClock(minutesOfDay) string
        +demoClockTimes(seed, options) string[]
    }
    class SeededGenerator {
        -hashSeed(seed) number
        +next() number
    }
    DemoClock ..> DemoClockOptions : accepts
    DemoClock --> SeededGenerator : creates per call
    DemoClock --> DemoClock : formats each turn
```

## Public API

### `DemoClockOptions`

`DemoClockOptions` configures how a sequence is generated.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `count` | `number` | `2` | Number of turns to generate. Values below zero produce no turns because the loop uses `Math.max(0, count)`. |
| `fromHour` | `number` | `8` | Lower bound for the first turn's hour, expressed in 24-hour time. |
| `toHour` | `number` | `18` | Upper boundary for the first turn's hour range. The range is end-exclusive in the normal case. |
| `maxGapMinutes` | `number` | `3` | Maximum gap added between turns. The generated gap is an integer from zero through this value when the value is a non-negative integer. |

The interface is optional at the call site because `demoClockTimes` supplies defaults when the options object is omitted.

### `formatDemoClock`

```typescript
formatDemoClock(minutesOfDay: number): string
```

`formatDemoClock` formats a numeric minute offset as a 12-hour clock value:

- The input is floored to whole minutes.
- Values are normalized modulo `1440`, so a full day wraps back to midnight.
- Hours are displayed from `1` through `12`.
- Minutes always use two digits.
- Noon is `12:00 PM`; midnight is `12:00 AM`.

Examples of the formatting rules:

| Input | Output |
| ---: | --- |
| `0` | `12:00 AM` |
| `60` | `1:00 AM` |
| `720` | `12:00 PM` |
| `867` | `2:27 PM` |
| `1440` | `12:00 AM` |

Because normalization is applied before formatting, negative minute values also wrap within the day rather than producing a negative clock label.

### `demoClockTimes`

```typescript
demoClockTimes(seed: string, options?: DemoClockOptions): string[]
```

`demoClockTimes` returns one formatted timestamp per scripted turn. It uses the seed to initialize a local pseudo-random generator, so it does not mutate shared state and does not depend on `Math.random()`.

The default behavior is equivalent to:

```typescript
demoClockTimes(seed, {
  count: 2,
  fromHour: 8,
  toHour: 18,
  maxGapMinutes: 3,
})
```

## Generation Algorithm

The sequence is generated in two stages: choose the first time, then advance it for each later turn.

### Seed Initialization

1. `hashSeed` starts with the FNV-1a 32-bit offset basis.
2. Each UTF-16 code unit in the seed is mixed into the hash.
3. `Math.imul` keeps multiplication in 32-bit integer arithmetic.
4. The unsigned hash becomes the initial state for the Mulberry32-style generator.
5. Each generator call returns a deterministic floating-point value in `[0, 1)`.

The generator is recreated for each call to `demoClockTimes`, which means two calls with the same seed and options begin from the same state.

### Starting Time

The first turn is selected with this calculation:

```text
span = max(1, (toHour - fromHour) * 60)
minutes = fromHour * 60 + floor(random() * span)
```

For the default range, the first timestamp falls somewhere from `8:00 AM` through `5:59 PM`. The `toHour` boundary is not included when the supplied range describes a conventional positive interval.

### Subsequent Turns

For every turn after the first, the implementation adds:

```text
gap = floor(random() * (maxGapMinutes + 1))
minutes = minutes + gap
```

With the default maximum gap, each later turn is between zero and three minutes after the preceding turn. A zero-minute gap is intentional and represents an immediate response within the same minute.

```mermaid
flowchart TD
    Begin["Begin with seed and options"] --> Defaults["Apply option defaults"]
    Defaults --> Init["Hash seed and initialize generator"]
    Init --> First["Select first minute in hour range"]
    First --> HasTurn{{"More turns needed?"}}
    HasTurn -->|"No"| Done["Return formatted labels"]
    HasTurn -->|"Yes"| Gap["Draw and add an integer gap"]
    Gap --> Format["Format current minute"]
    Format --> HasTurn
```

## Data Flow

The data flow is intentionally one-way and in-memory. No network, storage, date library, or browser API is involved.

```mermaid
sequenceDiagram
    participant Caller
    participant Clock as UtilsDemoClock
    participant Generator as SeededGenerator
    Caller->>Clock: demoClockTimes(seed, options)
    Clock->>Clock: Apply defaults and calculate range
    Clock->>Generator: Request deterministic random value
    Generator-->>Clock: Starting-position value
    loop For each requested turn
        Clock->>Clock: Select or advance minutes
        Clock->>Clock: formatDemoClock(minutes)
    end
    Clock-->>Caller: Ordered timestamp labels
```

## Determinism and Rendering Behavior

Determinism is the central design property:

- Same seed plus same options produces the same strings in the same order.
- Different seeds normally produce different starting positions or gaps.
- The result does not change as time passes.
- Server rendering and browser hydration can independently calculate matching labels.
- Reusing a stable seed keeps a demo card visually consistent across visits.

A caller should derive the seed from stable content identity, such as a conversation identifier or a fixed demo scenario key. Avoid using a timestamp, random value, or request-specific identifier when the rendered output must remain stable.

## Boundary Conditions

The implementation has several useful defensive behaviors:

- `count < 0` yields an empty array.
- `count = 0` yields an empty array.
- A reversed or zero-width hour range still produces a starting minute because the computed span is clamped to at least one minute. Callers should nevertheless provide a conventional range where `toHour` is greater than `fromHour`.
- Fractional minute results are floored before display.
- Clock values wrap across midnight during formatting. This means a sequence can move from a late-night time to an early-morning label if custom options or gaps carry the minute total beyond the day boundary.
- `maxGapMinutes = 0` makes every subsequent turn use the same minute as its predecessor.

The options interface does not perform explicit validation. Applications should pass finite, semantically appropriate hour and gap values.

## Usage Pattern

A product-demo surface can generate labels once from a stable scenario key and pair each label with the corresponding scripted turn:

```typescript
const times = demoClockTimes('device-onboarding-demo', {
  count: 3,
  fromHour: 9,
  toHour: 17,
  maxGapMinutes: 2,
});

const turns = messages.map((message, index) => ({
  ...message,
  timeLabel: times[index],
}));
```

The caller remains responsible for ensuring that the number of messages and the requested `count` agree. If fewer times are generated than messages, later messages will not have a corresponding label.

## Dependency and Runtime Context

Utils Demo Clock is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes that package through the pinned preview package version recorded for the application.

At runtime, the module is self-contained:

- It uses TypeScript and standard JavaScript arithmetic and string operations.
- It has no imports from other modules.
- It has no external service or persistence dependency.
- It can run in server and browser contexts because it does not require DOM or platform APIs.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Clock["Utils Demo Clock"]
    Clock --> Runtime["Server or browser runtime"]
```

## Testing and Maintenance Considerations

Tests for this module should focus on observable, deterministic behavior:

- Assert that repeated calls with the same seed and options return identical arrays.
- Assert that changing `count` changes only the number of generated entries.
- Verify 12-hour formatting at midnight, noon, hour transitions, and day wrapping.
- Verify that default options produce two labels.
- Verify that generated turns do not move backward when using normal non-negative gap settings.
- Verify zero and negative counts.
- Verify that a zero maximum gap produces repeated minute labels.

When changing the hash or seeded-generator algorithm, treat the generated sequence as potentially changing for every existing seed. That may affect screenshot tests, product-demo fixtures, and visual regression baselines even if the public function signatures remain unchanged.

## Summary

Utils Demo Clock turns a stable seed into believable timestamps for synthetic conversation content. `demoClockTimes` controls deterministic sequence generation, `formatDemoClock` owns the display format, and `DemoClockOptions` provides a small configuration surface for count, start range, and response gaps. Its stateless design makes it appropriate for repeatable demos and consistent server-rendered UI.
