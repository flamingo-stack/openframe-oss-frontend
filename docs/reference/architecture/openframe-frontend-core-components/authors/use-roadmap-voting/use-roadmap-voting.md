# Use Roadmap Voting

The Use Roadmap Voting module is a client-side React hook for recording one directional vote per roadmap task and user-facing browser surface. It combines local persistence, optimistic UI updates, server synchronization, humanity signals, and rollback behavior into a single interface for roadmap cards and views.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository. The canonical source is [`use-roadmap-voting.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts).

## Purpose And Scope

Use Roadmap Voting manages the client-side portion of roadmap voting. It does not calculate aggregate counts, authenticate a user, or define the server route. Instead, it:

- Stores the current browser surface's vote for each task.
- Supports `up`, `down`, and no vote states.
- Sends vote changes to one configurable HTTP endpoint.
- Removes an existing opposite vote before adding the new direction.
- Updates the local UI optimistically and restores the previous state when the final API request fails.
- Includes humanity signals with every vote request.
- Prevents server-rendered output from reading or writing browser storage before hydration.

The hook is deliberately presentation-agnostic. A roadmap card, grid, or detail view can call `getVote` to render state and `toggleVote` to handle interaction without duplicating persistence or request logic.

## Architecture Overview

The module sits between roadmap presentation components and the browser and HTTP services they need. Its direct dependencies are the hydration hook, humanity-signal hook, and content-fetch utility.

```mermaid
flowchart TD
    RoadmapUI["Roadmap Card Or View"] --> VotingHook["useRoadmapVoting"]
    VotingHook --> Hydration["useIsHydrated"]
    VotingHook --> Humanity["useHumanitySignals"]
    VotingHook --> Fetcher["contentFetch"]
    VotingHook --> BrowserStorage["Browser localStorage"]
    Fetcher --> VoteEndpoint["Configured Vote Endpoint"]
    VoteEndpoint --> VoteTotals["Server Vote Totals"]
```

The hook is part of the shared roadmap area of the OpenFrame Frontend Core package. The module tree also contains roadmap presentation modules such as the roadmap grid and roadmap view, but this hook owns interaction state rather than layout or card rendering.

## Core Components

### Use Roadmap Voting Options

`UseRoadmapVotingOptions` configures the two boundaries that commonly vary between deployments:

| Option | Type | Default | Purpose |
|---|---|---|---|
| `voteApiEndpoint` | `string` | `/api/roadmap/vote` | Endpoint used for both adding and removing votes. |
| `storageKey` | `string` | `roadmap_votes_v1` | Browser storage namespace for the vote map. |

An embedder can provide a proxied endpoint without changing the hook. It can also provide a surface-specific storage key when multiple roadmap instances share one origin. For example, separate keys prevent a main roadmap and an administrative roadmap from sharing task selections accidentally.

### Vote State

`VoteState` is an object indexed by task identifier. Each entry is one of the following values:

- `up`: the current surface has an up vote for the task.
- `down`: the current surface has a down vote for the task.
- `null`: the task has no active vote.

The hook stores a `null` entry when a vote is removed through `toggleVote`. An empty vote map is represented by a shared `NO_VOTES` object, which gives the no-votes state a stable identity across renders.

### Use Roadmap Voting

`useRoadmapVoting` returns the state and operations needed by a roadmap UI:

| Return value | Description |
|---|---|
| `votes` | The complete task-to-vote map. |
| `isLoading` | `true` until the selected storage key has been read after hydration. It also becomes `true` while a newly selected storage key is being loaded. |
| `getVote(taskId)` | Returns `up`, `down`, or `null` for a task. |
| `toggleVote(taskId, voteType)` | Asynchronously toggles or changes a task vote and reports whether the final request succeeded. |
| `clearVotes()` | Clears the in-memory map and removes the selected storage entry. |

The hook exposes `isLoading` so consumers can avoid showing an uninitialized state as if it were a deliberate no-vote state.

## State And Persistence

### Hydration-Safe Loading

The initial state is the shared empty map and `loadedKey` is `null`. The hook calls `useIsHydrated` before accessing `localStorage`. Once hydration is complete, it reads the configured storage key and records that key in `loadedKey`.

The read occurs during the first render that is allowed to access browser APIs. This makes persisted votes available in that render rather than requiring a later effect-driven publication. Before that point, browser storage is not touched, which keeps server rendering and hydration safe.

`isLoading` is derived rather than stored separately:

```typescript
const isLoading = loadedKey !== storageKey;
```

When `storageKey` changes, the old map is not reused as the new surface's state. The key mismatch re-enters the loading state, and the new key is read before the save effect is allowed to persist the map.

### Saving Changes

A React effect serializes `votes` to the selected storage key whenever the map, key, or loading state changes. The effect does nothing while `isLoading` is true. This guard prevents votes from the previous key, or the initial empty map, from being written into a newly selected namespace before that namespace has been read.

Both reads and writes catch storage and JSON errors. Failures are logged and treated as an empty or otherwise unchanged local state rather than being thrown through the roadmap UI.

```mermaid
stateDiagram-v2
    [*] --> Unhydrated
    Unhydrated --> LoadingStorage: hydration completes
    LoadingStorage --> Ready: storage key is read
    Ready --> Saving: votes change
    Saving --> Ready: storage write completes
    Ready --> LoadingStorage: storage key changes
    LoadingStorage --> Ready: replacement key is read
```

## Voting Behavior

### Same-Direction Toggle

When the selected vote matches the requested direction, the hook treats the interaction as a removal:

1. Set the new local value to `null`.
2. Set the request action to `remove`.
3. Update the local map.
4. POST the removal request.
5. Restore the previous vote if the final request is not successful.

### Direction Switch

When a task has the opposite direction selected, the hook performs a remove-and-add sequence:

1. POST a `remove` request for the current direction.
2. Log an error if that removal request rejects, but continue the transition.
3. Set the local value to the newly requested direction.
4. POST an `add` request for the new direction.
5. Restore the original direction if the final add request fails.

The remove-and-add pair keeps server totals correct when the user changes direction. The final request determines the returned `success` value. An unsuccessful opposite-vote removal is logged but does not prevent the new vote from being attempted.

### Optimistic Update And Rollback

For a single-direction add, removal, or completed direction switch, the local map is changed before the final request is awaited. This lets the UI respond immediately. If the final response is not `ok`, the hook writes `currentVote` back into the map and returns a failed result.

The returned result has this shape:

```typescript
{
  success: boolean;
  newVote: 'up' | 'down' | null;
  action: 'add' | 'remove';
}
```

On success, `newVote` is the requested resulting state. On failure, `newVote` is the previous state that was restored. The `action` describes the final request, not the intermediate opposite-vote removal in a direction switch.

## Request Contract

All vote operations use `POST` with a JSON content type. The hook sends both add and remove operations to the same configured endpoint. The request body contains:

| Field | Value |
|---|---|
| `taskId` | The roadmap task identifier passed to `toggleVote`. |
| `voteType` | The direction associated with this request. |
| `action` | Either `add` or `remove`. |
| Humanity signal fields | The object returned by `getSignals()`. |

For a direction switch, the first request carries the old direction with `action: remove`; the second carries the new direction with `action: add`.

```json
{
  "taskId": "roadmap-task-123",
  "voteType": "up",
  "action": "add"
}
```

The actual request also includes the humanity-signal fields returned at click time. Consumers should treat those fields as implementation details of the humanity-signal integration and should not construct or render them independently.

The hook considers a request successful only when the response has `ok === true`. A rejected fetch or a non-OK response follows the rollback path.

## Humanity Signals

Every vote POST calls `getSignals()` from `useHumanitySignals`. The hook does not render a form or a decoy field. Instead, the signal payload provides timing and related evidence that the server can use to affirm human interaction or downgrade a false positive.

The module's design explicitly avoids blocking a vote solely because these signals are unavailable. This is important for users whose browser or ad blocker prevents a BotID-style script from loading. The endpoint remains responsible for interpreting the signal fields and applying any server-side policy.

## End-To-End Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant UI as Roadmap UI
    participant Hook as Voting Hook
    participant Store as localStorage
    participant API as Vote Endpoint

    User->>UI: Select vote direction
    UI->>Hook: toggleVote(taskId, voteType)
    alt Existing vote is opposite
        Hook->>API: POST remove old direction with signals
        API-->>Hook: Removal response
    end
    Hook->>Hook: Update local vote map
    Hook->>Store: Persist updated map
    Hook->>API: POST requested direction and action
    alt Response is OK
        API-->>Hook: Success response
        Hook-->>UI: success true and new vote
    else Request fails or response is not OK
        API-->>Hook: Failure
        Hook->>Hook: Restore previous vote
        Hook->>Store: Persist restored map
        Hook-->>UI: success false and previous vote
    end
```

## Lifecycle And Error Handling

### Initial Mount

- Before hydration, the hook exposes an empty map and does not access `localStorage`.
- After hydration, it reads the configured key.
- `isLoading` stays true until the key is marked as loaded.
- The persistence effect is disabled during loading.

### Storage Errors

Malformed JSON, unavailable storage, quota errors, and other storage exceptions are caught and logged with a `[Voting]` prefix. A read failure returns the shared empty map. A write failure does not interrupt the component render or vote promise.

### API Errors

An exception from `contentFetch`, or a response whose `ok` property is false, causes the final operation to fail. The hook logs the error, restores the vote that existed when `toggleVote` started, and returns `success: false`.

The opposite-vote removal in a direction switch has separate handling: its rejection is logged and the new-direction request still proceeds. This allows a transient failure in the cleanup request to be surfaced without silently discarding the user's new choice.

### Storage-Key Changes

Changing `storageKey` is treated as a namespace change, not as a rename of the current map. The old map is discarded from active state while the new key is loaded. This prevents a save effect from contaminating the new namespace with votes from the previous surface.

## Integration Guidance

A roadmap presentation component should generally:

1. Call `useRoadmapVoting` once for the roadmap surface.
2. Use `isLoading` to defer vote-dependent rendering until persisted state is available.
3. Use `getVote(taskId)` to choose selected, unselected, or disabled visual states.
4. Call `toggleVote(taskId, 'up')` or `toggleVote(taskId, 'down')` from the corresponding controls.
5. Use the returned `success` value for an error message or retry affordance when appropriate.
6. Supply `voteApiEndpoint` when the application or embed is behind a reverse proxy.
7. Supply a unique `storageKey` when multiple independent roadmap surfaces share the same browser origin.
8. Call `clearVotes()` only when the UI intentionally wants to remove the entire local vote map.

The hook should not be recreated separately for each card. A per-card instance would create independent state maps and could produce inconsistent behavior across a single roadmap view.

## Configuration Examples

### Default Configuration

```typescript
const voting = useRoadmapVoting();
```

This uses `/api/roadmap/vote` and `roadmap_votes_v1`.

### Proxied Embed Configuration

```typescript
const voting = useRoadmapVoting({
  voteApiEndpoint: '/embedded-api/roadmap/vote',
  storageKey: 'roadmap_votes_v1_public_embed',
});
```

The endpoint and storage namespace are independent. An embedder can change one without changing the other.

## Design Considerations

- **One vote per task per surface:** The map has one value per task identifier, so a task cannot have simultaneous up and down values locally.
- **Server totals remain directional:** Direction changes are represented as a remove followed by an add rather than an add-only overwrite.
- **Client persistence is advisory:** `localStorage` remembers the browser's last known choice; the server endpoint remains the source of aggregate totals and server-side validation.
- **Hydration is explicit:** Consumers can distinguish an unloaded browser state from a loaded task with no vote.
- **Failure is recoverable:** A failed final request does not leave the UI permanently displaying the optimistic state.
- **Surface isolation is configurable:** Storage namespaces avoid cross-contamination between independently embedded roadmap experiences.

## Module Boundaries

Use Roadmap Voting intentionally leaves several responsibilities outside the hook:

- Roadmap cards and grids decide how a vote is displayed.
- The configured server endpoint validates and records requests and calculates aggregate totals.
- `contentFetch` supplies the application's content-fetch transport behavior.
- `useIsHydrated` defines when browser-only work is safe.
- `useHumanitySignals` supplies the interaction-signal payload.

Keeping these concerns separate allows the same voting behavior to work with different roadmap layouts, reverse-proxy paths, and embedding contexts without coupling the hook to a particular page or server implementation.
