# Roadmap Voting

Roadmap Voting is the client-side `useRoadmapVoting` hook from `@flamingo-stack/openframe-frontend-core`. It manages one local vote per task, persists the map in browser storage, sends JSON mutations, and rolls back an optimistic change when the final request fails.

## State Model

`VoteState` maps task IDs to `up`, `down`, or `null`. The hook returns `votes`, `isLoading`, `getVote`, `toggleVote`, and `clearVotes`. `isLoading` remains true until the configured storage key has been read after hydration.

```mermaid
stateDiagram-v2
    [*] --> NoVote
    NoVote --> UpVote: select up
    NoVote --> DownVote: select down
    UpVote --> NoVote: select up
    DownVote --> NoVote: select down
    UpVote --> DownVote: select down
    DownVote --> UpVote: select up
```

## Hydration And Persistence

The hook uses `useIsHydrated` before touching `localStorage`, preventing browser-only access during server rendering. It reads `storageKey` after hydration, stores the resulting map in state, and saves changes through an effect. Writes are skipped until the read completes so an initial empty map cannot overwrite saved votes.

Changing `storageKey` starts a new read and isolates surfaces that use different namespaces. Parse and storage errors are logged and fall back to an empty map. `clearVotes` resets memory and removes the active key.

## Vote Protocol

The default endpoint is `/api/roadmap/vote`. A new vote sends `taskId`, `voteType`, and `action: "add"`. Selecting the same direction sends `action: "remove"` and sets the local value to null. Switching direction first attempts to remove the old direction, then posts the new direction. Humanity-signal fields from `useHumanitySignals` are included in both requests.

```mermaid
flowchart TD
    Select["Select vote"] --> Current["Read current vote"]
    Current --> Same{"Same direction?"}
    Same -->|"Yes"| Remove["Optimistically remove"]
    Same -->|"No"| Opposite{"Opposite vote exists?"}
    Opposite -->|"Yes"| RemoveOld["POST removal"]
    Opposite -->|"No"| Add["Optimistically add"]
    RemoveOld --> Add
    Remove --> Submit["POST final action"]
    Add --> Submit
    Submit --> Result{"Response OK?"}
    Result -->|"Yes"| Done["Keep new state"]
    Result -->|"No"| Rollback["Restore previous state"]
```

The final request is successful only when `response.ok` is true. Network failures and non-OK responses restore the task's previous local value. Failure of the intermediate opposite-vote removal is logged, but does not prevent the new vote request from being attempted.

## Configuration

| Option | Default | Purpose |
| --- | --- | --- |
| `voteApiEndpoint` | `/api/roadmap/vote` | Endpoint for add and remove requests. |
| `storageKey` | `roadmap_votes_v1` | Browser namespace for this roadmap surface. |

Use distinct storage keys when independent roadmap surfaces share an origin. The key is a browser namespace, not an authorization or identity mechanism.

## Integration Guidance

A client component should wait for `isLoading`, use `getVote(taskId)` to render selection, call `toggleVote` from card controls, and use the returned `success` value for optional feedback. The surrounding `RoadmapGrid` owns one hook instance for all quarters, preventing separate vote maps from racing.

The host must expose the configured vote endpoint and determine server-side authorization and persistence. The hook does not render a card, define routes, or locally reject a vote based on humanity signals.

## Source

[Roadmap Voting source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts)
