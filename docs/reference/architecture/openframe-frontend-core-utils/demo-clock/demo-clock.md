# Demo Clock

The Demo Clock module provides deterministic, human-readable timestamps for scripted conversations and product-demo cards. It generates a plausible starting time from a string seed, adds short gaps between consecutive turns, and formats each result as a 12-hour clock value such as `2:47 PM`.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend applications. Its source is available in the [Demo Clock implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/demo-clock.ts).

## Purpose and Scope

Demo Clock is a presentation utility, not a real-time clock and not a scheduling service. It is designed for static or scripted UI content where timestamps should:

- Look believable without depending on the viewer's current time.
- Remain stable across visits, renders, and hydration.
- Be consistent for every turn in the same scripted conversation.
- Avoid storing timestamp data alongside the conversation script.
- Produce a small, reusable API with no network, browser, or application-state dependency.

The module does not identify a timezone, read the system clock, persist generated values, or validate conversation content.

## Position in the System

The module belongs to the shared frontend utility layer supplied by the OpenFrame OSS Library. Applications in OpenFrame OSS Frontend can use it from demo and scripted-conversation presentation code, including UI flows that display example chat turns.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend application"] --> Core["@flamingo-stack/openframe-frontend-core"]
    Core --> Clock["Demo Clock utility"]
    Clock --> Script["Scripted conversation presentation"]
    Clock --> Display["Formatted turn timestamps"]
    Seed["Stable conversation seed"] --> Clock
```

The library artifact is consumed from the pinned package reference recorded for this repository: `@flamingo-stack/openframe-frontend-core@0.0.1124`. Demo Clock itself has no imports from the frontend application, NATS, or other utility modules.

## Public API

### DemoClockOptions

`DemoClockOptions` controls how a generated sequence is constructed.

| Option | Type | Default | Meaning |
| --- | --- | ---: | --- |
| `count` | `number` | `2` | Number of timestamps to return. Values below zero produce an empty array. |
| `fromHour` | `number` | `8` | Inclusive starting hour for the first timestamp, using a 24-hour clock. |
| `toHour` | `number` | `18` | Exclusive upper hour used to calculate the starting-time range. |
| `maxGapMinutes` | `number` | `3` | Maximum intended gap between successive turns. The generated integer is selected from zero through this maximum when the value is non-negative. |

The options interface is intentionally small. A caller supplies a seed and optionally adjusts the number of turns, daytime range, and inter-turn gap.

### `formatDemoClock(minutesOfDay)`

Formats a numeric minute value as a 12-hour clock string.

```typescript
formatDemoClock(minutesOfDay: number): string
```

Behavior:

1. The value is floored to whole minutes.
2. It is normalized into the range `0` through `1439` using modulo arithmetic.
3. The hour is converted from 24-hour notation to 12-hour notation.
4. Minutes are padded to two digits.
5. The result receives an `AM` or `PM` suffix.

Examples:

```typescript
formatDemoClock(0)       // "12:00 AM"
formatDemoClock(727)     // "12:07 PM"
formatDemoClock(1439)    // "11:59 PM"
formatDemoClock(1440)    // "12:00 AM"
formatDemoClock(-1)      // "11:59 PM"
```

The normalization means the formatter is safe for values that cross midnight or are negative. It does not attach a date, timezone, or locale-specific formatting.

### `demoClockTimes(seed, options)`

Generates the ordered display time for each turn in a scripted conversation.

```typescript
demoClockTimes(seed: string, options?: DemoClockOptions): string[]
```

The same seed and options always produce the same output. Changing any option that affects the generation range or sequence length can change the result.

A typical call is:

```typescript
const times = demoClockTimes("customer-onboarding-demo", {
  count: 4,
  fromHour: 9,
  toHour: 17,
  maxGapMinutes: 2,
});
```

The returned array contains display strings rather than numeric minute values, so callers can render the values directly.

## Generation Algorithm

Demo Clock uses two deterministic stages:

1. `hashSeed` converts the seed into a 32-bit starting state with FNV-1a.
2. `seededRandom` uses that state in a Mulberry32-style generator to produce values in the half-open interval `[0, 1)`.

`hashSeed` and `seededRandom` are internal implementation details. They are not exported and should not be treated as a public random-number contract.

```mermaid
flowchart TD
    Seed["Seed string"] --> Hash["FNV-1a 32-bit hash"]
    Hash --> Random["Mulberry32-style seeded generator"]
    Random --> Start["Select first minute"]
    Start --> Next["Add gap for each later turn"]
    Next --> Format["Format each minute value"]
    Format --> Result["Ordered string array"]
```

### Starting Time

The first time is selected from the configured daytime span:

```text
span = max(1, (toHour - fromHour) * 60)
firstMinute = fromHour * 60 + floor(random() * span)
```

The lower bound is inclusive. With the default range, the first turn falls between 8:00 AM and just before 6:00 PM. If the configured range is empty or reversed, `span` is clamped to one minute; the starting position still uses `fromHour` as its base.

### Successive Turns

For each turn after the first, the generator adds a deterministic gap:

```text
gap = floor(random() * (maxGapMinutes + 1))
currentMinute = currentMinute + gap
```

With the default `maxGapMinutes` of `3`, each gap is normally an integer from zero through three minutes. A zero gap represents an immediate response within the same displayed minute. The sequence is monotonically non-decreasing when the maximum gap is configured as a non-negative value.

### Output Formatting

Formatting happens only after all minute values have been generated. This keeps the sequence calculation independent of AM/PM conversion and allows times to roll across midnight naturally. For example, a late-evening start followed by additional turns can wrap to `12:00 AM` after normalization.

## End-to-End Data Flow

```mermaid
sequenceDiagram
    participant View as Demo view
    participant Clock as Demo Clock
    participant Hash as Seeded generator
    View->>Clock: demoClockTimes(seed, options)
    Clock->>Hash: Initialize generator from seed
    Hash-->>Clock: Deterministic random values
    Clock->>Clock: Select first minute in configured range
    loop Each remaining turn
        Clock->>Hash: Request next value
        Hash-->>Clock: Gap selector value
        Clock->>Clock: Add integer gap in minutes
    end
    Clock->>Clock: Format every minute value
    Clock-->>View: Ordered timestamp strings
```

This is a synchronous, in-memory flow. There are no asynchronous boundaries, retries, side effects, or failure responses in the API.

## Process and Invariants

```mermaid
flowchart TD
    Begin["Receive seed and options"] --> Defaults["Apply default options"]
    Defaults --> Generator["Create deterministic generator"]
    Generator --> First["Choose first minute"]
    First --> HasTurns{{"More turns requested?"}}
    HasTurns -->|"No"| EmptyOrDone["Return formatted results"]
    HasTurns -->|"Yes"| Gap["Choose and add a gap"]
    Gap --> Append["Append formatted time"]
    Append --> HasTurns
    EmptyOrDone --> EndState["Return string array"]
```

Important invariants for normal, non-negative gap configuration are:

- A given seed and option set produces the same array on every invocation.
- The output length is `max(0, count)` after the loop condition is applied.
- The first generated value is based on `fromHour` and the configured span.
- Each later raw minute value is equal to or later than the previous value.
- Every returned value is formatted by `formatDemoClock`.
- The displayed clock value is always a valid 12-hour time with a two-digit minute field.

The implementation does not cap the number of turns, so callers should choose a reasonable `count` for UI rendering.

## Rendering and Hydration Considerations

Demo Clock is particularly useful in server-rendered or statically generated UI because it does not call `Date`, `Math.random()`, or browser APIs. A stable seed gives the server and browser the same result, preventing timestamp changes during hydration.

Choose a seed that represents the identity of the scripted conversation or card rather than a transient render value. For example, a stable demo identifier is preferable to a random value generated during component initialization.

```typescript
const conversationSeed = "remote-support-example";
const turnTimes = demoClockTimes(conversationSeed, { count: 3 });
```

If the seed is changed between server and client renders, the output is expected to change and the caller may observe a hydration mismatch. The utility cannot detect or correct inconsistent seed selection.

## Boundary Behavior

### Count

- Omitting `count` returns two timestamps.
- `count: 0` returns an empty array.
- A negative count also returns an empty array because the generation loop uses `Math.max(0, count)`.
- Fractional counts effectively generate through integer loop indices until the index reaches the fractional bound; callers should provide whole numbers.

### Hour Range

- `fromHour` is used as the starting base in minutes.
- `toHour` is used only to calculate the span and is exclusive in the normal case.
- A range with `toHour <= fromHour` is reduced to a one-minute span rather than throwing an error.
- Values outside the usual `0` through `23` hour range are not rejected; the formatter later normalizes the resulting minute value across day boundaries.

### Gap Range

- A zero maximum gap keeps all turns in the same displayed minute.
- Non-negative maximum gaps produce non-negative integer increments.
- The interface does not enforce that `maxGapMinutes` is an integer or non-negative. Callers should use a finite, non-negative value to preserve the documented sequence behavior.

### Formatting Inputs

`formatDemoClock` floors fractional minutes and wraps values outside one day. It is a presentation formatter, so it does not report invalid numeric input. Applications should avoid passing `NaN` or non-finite values.

## Dependency and Ownership Boundaries

| Concern | Owner | Role in Demo Clock |
| --- | --- | --- |
| Seed hashing and pseudo-random sequence | Demo Clock implementation | Produces repeatable values without global randomness. |
| Conversation or card identity | Calling application | Supplies a stable seed. |
| Turn count and presentation range | Calling application | Supplies optional generation policy. |
| Clock-string formatting | Demo Clock implementation | Converts minute values into display strings. |
| Rendering and accessibility | Calling component | Places timestamp strings in the UI and supplies any labels. |
| Artifact delivery | OpenFrame OSS Library | Publishes the shared utility consumed by OpenFrame OSS Frontend. |

The module has no runtime dependency on NATS, chat transport, persistence, API services, or user locale. Those systems may provide the surrounding demo content, but they do not participate in timestamp generation.

## Testing Guidance

Tests for consumers or the library should focus on observable behavior rather than internal hash constants:

1. Verify default output has two entries.
2. Verify the same seed and options produce identical arrays.
3. Verify different stable seeds can produce different sequences without asserting a particular distribution.
4. Verify `count: 0` and negative counts return no entries.
5. Verify known formatter boundaries such as midnight, noon, `11:59 PM`, values over one day, and negative values.
6. Verify a zero gap keeps all generated values at the same displayed minute when the sequence does not cross a formatting boundary.
7. Verify a configured daytime range places the first raw value within the expected range.
8. Verify a sequence remains ordered for a non-negative maximum gap.
9. Verify server and browser paths use the same seed and options when rendering the same scripted content.

Avoid tests that depend on the exact output of the private FNV-1a or Mulberry32 implementation unless the project explicitly intends to make those algorithms compatibility contracts.

## Usage Summary

Use Demo Clock when a scripted conversation needs stable, plausible timestamps:

```typescript
const turnTimes = demoClockTimes("security-story-demo", {
  count: 5,
  fromHour: 10,
  toHour: 16,
  maxGapMinutes: 3,
});

turnTimes.forEach((time, index) => {
  console.log(`Turn ${index + 1}: ${time}`);
});
```

Keep the seed stable for the lifetime of the displayed conversation, pass sensible finite option values, and treat the result as presentation data rather than an authoritative time record.
