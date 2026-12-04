# Roadmap Voting

The Roadmap Voting module is a client-side React hook from the OpenFrame Frontend Core library. It manages one locally persisted vote per roadmap task and user-facing vote interactions for roadmap cards. The hook provides an optimistic interface: the selected vote is updated immediately, sent to a configured API endpoint, and restored if the server request fails.

The implementation is defined in [`use-roadmap-voting.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts) in the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application.

## Purpose And Scope

Roadmap Voting coordinates four concerns:

- **Per-task vote state:** Stores `up`, `down`, or no vote for each task identifier.
- **Persistence:** Reads and writes the vote map through browser `localStorage`.
- **Server synchronization:** Sends vote changes as JSON `POST` requests to one configurable endpoint.
- **Responsive interaction:** Applies optimistic state changes and reverts them when the API rejects a request or the request fails.

The module does not render a roadmap, define a card layout, or own roadmap task data. A consuming roadmap view is responsible for presenting the returned state and invoking `toggleVote` in response to user interaction.

## Module Location And Ownership

| Item | Value |
| --- | --- |
| Library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts` |
| Main export | `useRoadmapVoting` |
| Supporting exports | `UseRoadmapVotingOptions`, `VoteState` |
| Default API endpoint | `/api/roadmap/vote` |
| Default storage key | `roadmap_votes_v1` |
| Runtime | Client-side React component or hook consumer |

## Architecture Overview

The hook sits between a roadmap UI and two browser or application boundaries: local persistence and the vote API. Hydration prevents browser storage from being accessed during server rendering, while the content-fetch adapter performs the configured request.

```mermaid
flowchart LR
    RoadmapView["Roadmap View"] --> VotingHook["useRoadmapVoting"]
    VotingHook --> VoteState["In-Memory Vote State"]
    VotingHook --> LocalStorage["Browser localStorage"]
    VotingHook --> HumanitySignals["Humanity Signals"]
    VotingHook --> ContentFetch["contentFetch"]
    ContentFetch --> VoteEndpoint["Configured Vote Endpoint"]
    Hydration["useIsHydrated"] --> VotingHook
```

### Component Responsibilities

#### `useRoadmapVoting`

The main hook owns the state map, loading status, persistence effects, vote lookup, vote transitions, and error rollback.

#### `VoteState`

`VoteState` is an indexable map whose keys are task identifiers and whose values are `up`, `down`, or `null`. The map is intentionally task-oriented so a single hook instance can manage all visible roadmap cards.

#### `UseRoadmapVotingOptions`

The options object allows an embedder or host application to change the vote endpoint and storage namespace without changing the hook implementation.

#### `useIsHydrated`

The hydration hook gates local storage access. The voting hook starts with an empty stable map and only reads browser storage after hydration is available.

#### `useHumanitySignals`

The hook obtains signals for every vote request. These signals are sent in the JSON body and are intended to help the server assess interaction timing. They are not used by this hook to block a vote locally.

#### `contentFetch`

The content-fetch utility sends the configured `POST` requests. Because the endpoint is an option, the same voting behavior can be used by a direct application route or by an embedder using a reverse-proxied path.

## State Model

The hook exposes five values and operations:

| Member | Shape | Behavior |
| --- | --- | --- |
| `votes` | `VoteState` | Current task-to-vote map. |
| `isLoading` | `boolean` | `true` until the configured storage key has been read after hydration. |
| `getVote` | `(taskId: string) => VoteType` | Returns the task vote or `null`. |
| `toggleVote` | `(taskId, voteType) => Promise<...>` | Toggles, changes, and synchronizes a task vote. |
| `clearVotes` | `() => void` | Clears the in-memory map and removes the configured storage entry. |

The initial empty map is held in the shared `NO_VOTES` constant. This gives the no-vote state a stable object identity across initial renders and reset operations.

```mermaid
stateDiagram-v2
    [*] --> NoVote
    NoVote --> UpVote: toggle up
    NoVote --> DownVote: toggle down
    UpVote --> NoVote: toggle up
    DownVote --> NoVote: toggle down
    UpVote --> DownVote: toggle down
    DownVote --> UpVote: toggle up
    UpVote --> UpVote: API success
    DownVote --> DownVote: API success
    UpVote --> UpVote: API failure then rollback
    DownVote --> DownVote: API failure then rollback
```

The diagram describes the user-visible state. When switching from `up` to `down`, or from `down` to `up`, the server receives an opposite-vote removal before the new vote is posted; the local state is then set to the new direction optimistically.

## Hydration And Persistence

### Loading Votes

The hook uses `loadedKey` as both the storage-read marker and the basis for `isLoading`:

1. The hook starts with `loadedKey` set to `null` and `votes` set to `NO_VOTES`.
2. Before hydration, no `localStorage` read occurs.
3. After hydration, if `loadedKey` differs from `storageKey`, the hook reads and parses that key.
4. The read result becomes the current vote map and `loadedKey` becomes the active key.
5. `isLoading` is `false` only when `loadedKey` equals `storageKey`.

Changing `storageKey` starts a new loading phase. The old map is replaced by the newly selected namespace's contents before the persistence effect is allowed to save under the new key. This prevents votes from one roadmap surface from being written into another surface's namespace.

Malformed or inaccessible stored data is handled by logging an error and returning the shared empty map. The read path does not throw the storage or JSON parsing error to the component.

### Saving Votes

An effect serializes `votes` to the active storage key whenever the vote map, loading state, or key changes. The effect does nothing while `isLoading` is true, which prevents the initial empty map from overwriting stored votes before the read completes.

Storage write failures are logged with the `[Voting]` prefix. They do not prevent the in-memory voting flow from continuing.

### Clearing Votes

`clearVotes` sets the in-memory map to `NO_VOTES` and removes the active storage key. It is intended for reset or sign-out flows where locally retained roadmap preferences should no longer be available.

## Vote Interaction Flow

A vote request accepts a task identifier and a direction. The direction must be `up` or `down`.

```mermaid
flowchart TD
    Start["User selects a vote"] --> ReadCurrent["Read current task vote"]
    ReadCurrent --> SameVote{"Same direction?"}
    SameVote -->|"Yes"| RemoveAction["Set new vote to null and action to remove"]
    SameVote -->|"No"| OppositeVote{"Existing opposite vote?"}
    OppositeVote -->|"Yes"| RemoveOpposite["POST removal for existing direction"]
    OppositeVote -->|"No"| AddAction["Set new vote to selected direction"]
    RemoveOpposite --> AddAction
    RemoveAction --> OptimisticUpdate["Update local state optimistically"]
    AddAction --> OptimisticUpdate
    OptimisticUpdate --> PostVote["POST selected vote and action"]
    PostVote --> ResponseOK{"Response OK?"}
    ResponseOK -->|"Yes"| Success["Return success"]
    ResponseOK -->|"No"| Rollback["Restore previous task vote"]
    Rollback --> Failure["Return failure"]
```

### Repeating The Same Vote

If the current vote matches the requested direction, the hook treats the interaction as a removal:

- The local task value becomes `null`.
- The request body uses the requested direction and `action: "remove"`.
- A successful request returns `success: true`, `newVote: null`, and `action: "remove"`.

### Switching Vote Direction

If the current vote is the opposite direction, the hook first posts a removal for the current direction. It then updates local state to the requested direction and posts the new direction with `action: "add"`. This two-step server behavior keeps running vote totals consistent.

If the opposite-vote removal fails, the error is logged, but the hook continues with the new vote request. The removal call's failure is not itself used to abort the interaction.

### Adding A New Vote

When no vote exists for the task, the hook immediately sets the requested direction locally and sends one `add` request.

## Request Contract

Both removal and addition requests use the configured `voteApiEndpoint` and the following request settings:

- HTTP method: `POST`
- Content type: `application/json`
- Body: JSON object containing the task and vote fields
- Additional body fields: values returned by `getSignals()`

A typical add request has this logical shape:

```json
{
  "taskId": "task-123",
  "voteType": "up",
  "action": "add"
}
```

The actual request also includes the current humanity-signal fields. An opposite-vote removal has the same structure with the previous direction and `action` set to `remove`.

The hook considers the final request successful only when the response's `ok` property is true. Any other response, network failure, or thrown request error causes the optimistic task update to be reverted to its value before the interaction.

```mermaid
sequenceDiagram
    participant User as Roadmap User
    participant View as Roadmap View
    participant Hook as useRoadmapVoting
    participant Store as localStorage
    participant API as Vote Endpoint

    User->>View: Select vote direction
    View->>Hook: toggleVote(taskId, voteType)
    Hook->>Hook: Determine current vote
    alt Switching from the opposite direction
        Hook->>API: POST remove previous vote
    end
    Hook->>Hook: Apply optimistic state
    Hook->>API: POST selected vote and signals
    API-->>Hook: Response
    alt Response is OK
        Hook-->>View: Return success
        Hook->>Store: Persist updated vote map
    else Request fails or response is not OK
        Hook->>Hook: Restore previous task vote
        Hook-->>View: Return failure
    end
```

## Configuration

### `voteApiEndpoint`

The default endpoint is `/api/roadmap/vote`. Set this option when the roadmap is served through a reverse proxy, an embed host, or an application whose API route differs from the default.

The same endpoint is used for both the opposite-vote removal and the final selected-vote request.

### `storageKey`

The default storage key is `roadmap_votes_v1`. Set a different key when multiple roadmap surfaces share an origin but must not share votes. For example, separate namespaces can keep a main roadmap and an administrative roadmap isolated.

The key is a client-storage namespace, not a server identity mechanism. The hook's one-vote-per-task behavior is based on the data held under the configured browser key.

## Error Handling And Consistency

The module uses different recovery policies for local persistence and API synchronization:

- **Storage read error:** Log and use an empty map.
- **Storage write error:** Log and retain the in-memory state.
- **Opposite-vote removal error:** Log and continue to the new vote request.
- **Final vote request error:** Log and restore the task's previous local value.
- **Non-OK final response:** Treat as an error and restore the previous local value.

The API is therefore authoritative for whether the final interaction succeeded, while the UI remains responsive through optimistic state updates.

## Integration Guidance

A roadmap card consumer should:

1. Call `useRoadmapVoting` from a client-side React component.
2. Render a loading or neutral state while `isLoading` is true.
3. Use `getVote(taskId)` to determine the selected direction for each card.
4. Call `toggleVote(taskId, "up")` or `toggleVote(taskId, "down")` from the corresponding controls.
5. Use the returned `success` value for optional notifications or retry affordances.
6. Use `clearVotes` only when the product intentionally wants to remove the active namespace's local selections.

The consumer should not read `localStorage` directly for this feature. Keeping reads, writes, hydration checks, and rollback inside the hook avoids an initial-render overwrite and keeps endpoint behavior consistent.

## Operational Considerations

- The hook is marked `'use client'` because it depends on React client state, effects, browser storage, and client-side request behavior.
- `localStorage` stores a JSON object keyed by task identifier. The server should not rely on the storage contents as proof of identity or authorization.
- Humanity signals are attached to vote requests, but the hook does not render a decoy field and does not locally reject a vote based on those signals.
- Embedders should use distinct storage keys when independent roadmap instances are mounted on the same origin.
- Endpoint configuration should match the route exposed by the host application or reverse proxy.

## Source Reference

The implementation and inline behavior notes are maintained in the OpenFrame Frontend Core source file:

- [`use-roadmap-voting.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts)

This module documentation describes the `@flamingo-stack/openframe-frontend-core` library code as consumed by OpenFrame OSS Frontend; the hook itself is not implemented in this repository.
