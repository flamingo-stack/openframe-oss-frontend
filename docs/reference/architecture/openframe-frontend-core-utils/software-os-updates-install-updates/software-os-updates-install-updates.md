# Software Os Updates Install Updates

The Software Os Updates Install Updates module defines the user-facing copy and restart timing explanation for bulk operating-system update actions. It supports two install-modal modes: updating all eligible updates and retrying installs that previously failed. The module is intentionally presentation-focused: it does not schedule work, select devices, execute updates, or persist results.

## Purpose And Scope

The Software Os Updates Install Updates module provides a stable vocabulary for the bulk-install experience and converts a device-count preview into a concise explanation of when installations begin and how devices restart.

Its responsibilities are:

- Defining titles, explanatory text, button labels, completion messages, and empty-state messages for each install mode.
- Distinguishing devices that can start immediately from devices that must wait until they are online.
- Applying singular and plural grammar to device counts.
- Explaining restart behavior according to the selected mode.

Its non-responsibilities are:

- Determining which updates are eligible.
- Determining which devices are online.
- Calling an API or messaging service.
- Enforcing install windows, release delays, or device policies.
- Reporting whether an installation eventually succeeds.

## Module Architecture

The module contains one exported copy object and one exported sentence formatter. Both are implemented in `apps/web/src/app/(app)/software/components/os-updates/shared/install-updates/install-updates-copy.ts`.

```mermaid
flowchart TD
    InstallMode["Install mode"] --> InstallCopy["INSTALL_COPY"]
    DevicePreview["Device count preview"] --> StartSentence["installStartSentence"]
    InstallMode --> StartSentence
    Pluralize["pluralize utility"] --> StartSentence
    InstallCopy --> InstallModal["Install modal copy"]
    StartSentence --> InstallModal
```

### Exported Components

| Component | Kind | Role |
| --- | --- | --- |
| `INSTALL_COPY` | Constant | Supplies mode-specific modal copy for `install` and `retry`. |
| `DeviceSplit` | Interface | Describes online and offline device counts used by the formatter. |
| `installStartSentence` | Function | Builds the timing and restart sentence shown beneath the device list. |

`DeviceSplit` is an internal type contract rather than a runtime value. It requires non-negative-count semantics from its callers, although the function itself does not validate counts.

## Install Modes And Copy Contract

`INSTALL_COPY` is constrained with `satisfies Record<InstallMode, Record<string, string>>`. This ensures that every supported `InstallMode` has a string-valued copy record while preserving the specific object shape for consumers.

### Install Mode

The `install` record describes an immediate bulk update request:

- **Title:** `Update All Now`
- **Introduction:** Explains that updates are installed immediately rather than waiting for an install window or post-release delay.
- **Device heading:** `Devices`
- **Confirmation action:** `Update All`
- **Sent message:** `Updates sent`
- **Empty state:** Explains that every device already has the required updates.

The introduction also clarifies that skipped updates and drivers are excluded. This is important product behavior communicated at the confirmation point, but the module does not calculate the exclusion itself.

### Retry Mode

The `retry` record describes a second attempt for failed installations:

- **Title:** `Retry All Failed Installs`
- **Introduction:** Explains that failed updates are attempted again immediately instead of waiting for an install window.
- **Device heading:** `Failed on`
- **Confirmation action:** `Retry All`
- **Sent message:** `Retry sent`
- **Empty state:** Explains that there are no failed installs to retry.

The two records intentionally use parallel fields so the modal can render mode-specific copy through the same access pattern.

## Device Start Sentence

`installStartSentence(preview, mode)` accepts a `DeviceSplit` and an `InstallMode`, then returns a sentence describing start timing and restart behavior.

```mermaid
flowchart TD
    Preview["DeviceSplit"] --> OnlineCheck{{"Online count greater than zero?"}}
    OnlineCheck -->|"Yes"| OnlineClause["Add online-device clause"]
    OnlineCheck -->|"No"| OfflineCheck{{"Offline count greater than zero?"}}
    OnlineClause --> OfflineCheck
    OfflineCheck -->|"Yes"| OfflineClause["Add offline-device clause"]
    OfflineCheck -->|"No"| RestartClause["Choose restart clause"]
    OfflineClause --> RestartClause
    Mode["InstallMode"] --> RestartClause
    RestartClause --> Result["Return formatted sentence"]
```

### Online Devices

When `onlineDeviceCount` is greater than zero, the formatter adds a clause stating that the online devices start now. It selects the verb based on the count:

- One online device: `1 online device starts now`
- Multiple online devices: `<count> online devices start now`

The device noun is produced through the shared `pluralize` utility, while the verb is selected locally because the phrase requires agreement with the subject.

### Offline Devices

When `offlineDeviceCount` is greater than zero, the formatter adds a clause stating that offline devices start when they return online. It adjusts both the verb and pronoun:

- One offline device: `1 offline device starts when it's back online`
- Multiple offline devices: `<count> offline devices start when they're back online`

If both online and offline counts are present, the clauses are joined with `, and ` and followed by the restart explanation.

### No Devices In The Preview

If both counts are zero, no start-timing clause is emitted. The result consists only of the mode-specific restart explanation. This makes the formatter resilient to an empty preview without producing awkward punctuation.

## Restart Semantics

The formatter always appends a restart statement, but the statement differs by mode.

### Update Mode Restart Behavior

For `install`, the returned statement is:

> Each device restarts as its policy says; a device without a policy restarts when its user restarts it.

This copy communicates two paths: policy-controlled restart behavior and the fallback behavior for devices without a policy.

### Retry Mode Restart Behavior

For `retry`, the returned statement is:

> Each device restarts as its policy says.

Retry copy is intentionally shorter and does not add the no-policy fallback sentence.

## Interaction Flow

The module sits between preview data and the install modal. A parent component selects the mode and obtains device counts from elsewhere. The module then supplies the text needed to explain the operation before confirmation.

```mermaid
sequenceDiagram
    participant Modal as Install modal
    participant Copy as INSTALL_COPY
    participant Formatter as installStartSentence
    participant Utility as pluralize utility

    Modal->>Copy: Read copy for selected mode
    Modal->>Formatter: Pass DeviceSplit and mode
    Formatter->>Utility: Format device nouns
    Utility-->>Formatter: Singular or plural noun
    Formatter-->>Modal: Return timing and restart sentence
    Modal-->>Modal: Render confirmation view
```

The module does not send the confirmation request. After the user confirms, another part of the application is responsible for dispatching the update or retry operation and displaying the corresponding sent message.

## Data And State Boundaries

The module consumes only two categories of input:

1. **Mode input:** An `InstallMode` value, currently represented by the `install` and `retry` branches in the copy contract.
2. **Preview input:** Online and offline device counts represented by `DeviceSplit`.

The formatter is deterministic for a given input. It has no local state, does not read browser state, and does not perform asynchronous work.

```mermaid
flowchart LR
    ModeState["Selected install mode"] --> CopyLookup["Mode copy lookup"]
    PreviewState["Online and offline counts"] --> SentenceFormat["Sentence formatting"]
    ModeState --> SentenceFormat
    CopyLookup --> ModalView["Modal view model"]
    SentenceFormat --> ModalView
    ModalView --> User["User confirmation"]
```

## Behavior Matrix

| Mode | Online Devices | Offline Devices | Timing Text | Restart Text |
| --- | ---: | ---: | --- | --- |
| `install` | 0 | 0 | None | Policy restart plus no-policy fallback |
| `install` | 1 | 0 | One device starts now | Policy restart plus no-policy fallback |
| `install` | 0 | 1 | One device starts when it is back online | Policy restart plus no-policy fallback |
| `install` | Many | Many | Both clauses, joined with `, and ` | Policy restart plus no-policy fallback |
| `retry` | 0 | 0 | None | Policy restart only |
| `retry` | 1 | 0 | One device starts now | Policy restart only |
| `retry` | 0 | 1 | One device starts when it is back online | Policy restart only |
| `retry` | Many | Many | Both clauses, joined with `, and ` | Policy restart only |

## Edge Cases And Invariants

- A zero online count suppresses the online clause.
- A zero offline count suppresses the offline clause.
- Both zero counts return a grammatical restart-only sentence.
- A count of one uses singular nouns, verbs, and pronouns.
- Counts greater than one use plural nouns, verbs, and pronouns.
- The ordering is always online devices first, offline devices second, and restart behavior last.
- The restart text is selected from `mode`, independently of the device counts.
- The function does not clamp, coerce, or validate negative, fractional, or non-finite values. Callers should provide valid device counts.
- The `INSTALL_COPY` object is compile-time checked against `InstallMode`; adding a mode requires adding its copy record.

## Testing Considerations

Tests for this module should focus on observable strings and mode coverage rather than implementation details. At minimum, cover:

- Both install modes and every copy field.
- Zero, one, and multiple online devices.
- Zero, one, and multiple offline devices.
- Both online and offline devices together.
- Zero devices in both categories.
- The different restart sentence for `install` and `retry`.
- Correct singular and plural grammar.
- Stable clause ordering and punctuation.

A useful table-driven test shape is to provide a `DeviceSplit`, a mode, and the expected complete sentence. The tests should also verify that a mode change affects only the restart sentence in `installStartSentence`, while the modal copy changes through the corresponding `INSTALL_COPY` branch.

## Source Reference

The implementation is in [`install-updates-copy.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/shared/install-updates/install-updates-copy.ts) in the OpenFrame OSS Frontend repository.
