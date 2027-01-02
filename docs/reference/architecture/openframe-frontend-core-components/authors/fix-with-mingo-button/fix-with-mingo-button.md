# Fix With Mingo Button

The Fix With Mingo Button is the security-story action that lets a reader start the story's remediation playbook with Mingo. It is implemented in the OpenFrame frontend core library and consumed by applications in this repository through the published frontend-core artifact.

The component deliberately keeps host integration small: a host supplies a security story and either an application callback or the information needed to offer the OpenFrame download and launch dialog. The button owns its open state, loading placeholder, assistant label, and dialog lifecycle.

Source implementation: [Fix With Mingo Button in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/fix-with-mingo-button.tsx)

## Module Position

The Fix With Mingo Button is a child of the frontend-core components security-story area. Its closest runtime collaborator is Fix With Mingo Dialog, which is rendered by the button when the host does not provide an in-app Mingo handler. The component also relies on shared identity, loading, UI, and security-story utilities from the same frontend-core library.

```mermaid
flowchart TD
    Host["Security-story host"] --> Button["Fix With Mingo Button"]
    Button --> Identity["Agent identity"]
    Button --> StoryCopy["Security-story reader copy"]
    Button --> Loading["Loading scope"]
    Button --> UiButton["Shared Button"]
    Button --> Dialog["Fix With Mingo Dialog"]
    Dialog --> ScriptSteps["Security-story script steps"]
    Dialog --> AppLinks["OpenFrame and email links"]
```

## Responsibilities

The component has five primary responsibilities:

- Present the story's remediation action using Mingo's identity mark and the resolved assistant name.
- Render an interactive skeleton while the surrounding loading scope is active.
- Suppress the action entirely when the story has no remediation script.
- Dispatch the story command directly to an existing Mingo instance when the host exposes `runInMingo`.
- Otherwise, open and control the Fix With Mingo Dialog with the host's pricing, trial, download, and attribution facts.

It does not execute the remediation script itself, fetch story data, construct the command, or manage the dialog's internal launch and fallback states.

## Public API

### `FixWithMingoButtonProps`

`FixWithMingoButtonProps` combines `SecurityStoryFixHost` with a deliberately narrow story projection and presentation options.

| Property | Type | Required | Description |
| --- | --- | ---: | --- |
| `story` | `Pick<SecurityStory, 'slug' \| 'title' \| 'url' \| 'script' \| 'steps' \| 'providerMessage'> & Partial<Pick<SecurityStory, 'fixDisruption'>>` | Yes | Story data needed for eligibility, command dispatch, dialog content, and disruption messaging. |
| `size` | `'default' \| 'small'` | No | Button size. Defaults to `default`. |
| `fullWidth` | `boolean` | No | Makes the button span its container, useful in an action rail. |
| `className` | `string` | No | Additional button or loading-skeleton classes. |
| `variant` | `'accent' \| 'outline'` | No | Visual treatment. Defaults to `accent`. |
| `label` | `(agentName: string) => string` | No | Custom label based on the resolved assistant name. |

### Host Modes

`SecurityStoryFixHost` is a discriminated union with two modes.

| Mode | Required host data | Behavior |
| --- | --- | --- |
| Site or download mode | `downloadUrl`, `sourceTag`; optional `priceLine` and `trialDays` | The button opens Fix With Mingo Dialog. The dialog offers an OpenFrame download path and an app-launch path. |
| Existing Mingo mode | `runInMingo(command: string)` | The button sends the story command to the host's Mingo and does not render the dialog. |

The union ensures that pricing and attribution fields belong to the dialog mode, while `runInMingo` is available only to a host that owns Mingo.

## Rendering States

The render decision is ordered so that loading has priority over story eligibility:

1. **Loading scope active:** render `InteractiveSkeleton.Button` with the requested size, width behavior, and class name.
2. **No story script:** return `null`; no action is offered because there is no command to execute or explain.
3. **Ready:** render the Mingo-marked button and, when needed, the dialog.

The assistant name is read through `useAgentIdentityName(SECURITY_STORY_AGENT)`. Until it is available, the button keeps its layout with a `TextLineSkeleton` rather than showing an incomplete label.

```mermaid
flowchart TD
    Start["Render component"] --> LoadingCheck{"Loading scope active?"}
    LoadingCheck -->|"Yes"| LoadingSkeleton["Render interactive button skeleton"]
    LoadingCheck -->|"No"| ScriptCheck{"Story has script?"}
    ScriptCheck -->|"No"| Hidden["Render nothing"]
    ScriptCheck -->|"Yes"| NameCheck{"Assistant name resolved?"}
    NameCheck -->|"No"| LabelSkeleton["Render text-line skeleton"]
    NameCheck -->|"Yes"| Ready["Render labeled Fix button"]
```

## Interaction Flow

The button owns one local state value, `open`, initialized to `false`. A click selects one of two paths based on the host shape:

- With `runInMingo`, call `host.runInMingo(script.command)` immediately.
- Without `runInMingo`, set `open` to `true`, causing Fix With Mingo Dialog to open.

The dialog receives only the story and the host fields relevant to the download and attribution experience. The button closes it by passing an `onClose` callback that resets `open` to `false`.

```mermaid
sequenceDiagram
    participant Reader
    participant Button as Fix With Mingo Button
    participant Host as Host Mingo
    participant Dialog as Fix With Mingo Dialog

    Reader->>Button: Click Fix action
    alt Host provides runInMingo
        Button->>Host: runInMingo(script.command)
        Host-->>Reader: Existing Mingo handles command
    else Host does not provide runInMingo
        Button->>Button: Set open to true
        Button->>Dialog: Render open dialog with story and host facts
        Dialog-->>Reader: Show steps, pricing, and launch choices
        Reader->>Dialog: Close dialog
        Dialog->>Button: onClose()
        Button->>Button: Set open to false
    end
```

## Component Interaction Details

### Story Eligibility

`story.script` is the gate for the entire feature. The script is destructured before the loading and eligibility checks, then used to:

- Decide whether the action exists.
- Supply `script.command` to an in-app Mingo host.
- Supply the script to the dialog for its remediation-step presentation.

A story may include `fixDisruption`, but that field is optional. When present, the dialog can explain the disruption that may occur before the user runs the fix.

### Assistant Identity and Copy

The button uses `SECURITY_STORY_AGENT` as the stable identity key for both `useAgentIdentityName` and `AgentMark`. The visible label is selected as follows:

- If the caller supplies `label`, use it with the resolved assistant name.
- Otherwise, call `securityStoryReaderCopy(host).fixWith`.
- The host's `runInMingo` capability selects the reader-copy family, allowing an existing in-app host to use its own wording.
- While the name is unresolved, show the label skeleton.

The icon uses the assistant identity mark with `color="currentColor"`, so it remains visible in both accent and outline button variants.

### Loading Scope Isolation

When `useLoadingScope()` is true, the component returns before evaluating script availability for the ready state. This makes the action occupy its expected space while its parent surface loads. The skeleton preserves `size`, `fullWidth`, and `className` so the loading layout matches the eventual action.

### Dialog Handoff

The button passes these values to Fix With Mingo Dialog in download mode:

- `story`
- `priceLine`
- `trialDays`
- `downloadUrl`
- `sourceTag`

The dialog then presents the script steps, an OpenFrame trial/download link, an application launch link where supported, and fallback or email paths. The button remains responsible only for whether the dialog is mounted and whether it is open.

## Data and Dependency Flow

```mermaid
flowchart LR
    Story["Security story"] --> Eligibility["script availability"]
    Story --> Command["script.command"]
    HostFacts["Host facts"] --> Mode["Host mode"]
    IdentityState["Agent identity state"] --> Label["Button label"]
    Eligibility --> ButtonView["Button view"]
    Mode --> Dispatch["Click dispatch"]
    Command --> Dispatch
    Dispatch -->|"runInMingo"| ExistingMingo["Host-owned Mingo"]
    Dispatch -->|"open dialog"| DialogView["Fix With Mingo Dialog"]
    HostFacts --> DialogView
    Story --> DialogView
```

### Direct Dependencies

| Dependency | Role in the module |
| --- | --- |
| React `useState` | Stores whether the owned dialog is open. |
| `SecurityStory` type | Defines the story fields required by the button and dialog. |
| `cn` | Combines the full-width loading class with caller classes. |
| `SECURITY_STORY_AGENT` | Identifies Mingo consistently across identity and copy helpers. |
| `useAgentIdentityName` | Resolves the assistant's display name. |
| `AgentMark` | Displays the assistant's identity icon. |
| `InteractiveSkeleton` and `TextLineSkeleton` | Preserve layout during loading and identity resolution. |
| `Button` | Supplies shared button behavior, sizing, variants, and icon placement. |
| `useLoadingScope` | Reports whether the surrounding surface is in a loading state. |
| `FixWithMingoDialog` | Owns the non-embedded remediation and launch experience. |
| `securityStoryReaderCopy` and `SecurityStoryFixHost` | Select host-specific wording and enforce host-mode data contracts. |

## Accessibility and Responsive Behavior

The button delegates keyboard, focus, sizing, and semantic button behavior to the shared `Button` component. Its loading state uses interactive skeleton primitives rather than leaving an empty action region.

The assistant name is included in the visible action wording once identity data is available. The dialog owns additional responsive behavior, including its desktop and mobile launch alternatives, while the button remains the same across host surfaces.

## Integration Guidance

A host integrating the component should:

1. Pass a story containing `script` when a remediation action is available.
2. Choose exactly one host mode:
   - Pass `runInMingo` when the host already owns an active Mingo experience.
   - Otherwise pass `downloadUrl` and `sourceTag`, plus pricing or trial facts when known.
3. Use `fullWidth` when placing the action in a rail or constrained action container.
4. Use `variant="outline"` only when the surrounding surface already supplies the primary visual emphasis.
5. Provide `label` only when host-specific wording is required; otherwise rely on the shared security-story copy.

A minimal embedded-host usage shape is:

```tsx
<FixWithMingoButton
  story={story}
  runInMingo={(command) => openMingo(command)}
  size="small"
/>
```

A download-mode usage shape is:

```tsx
<FixWithMingoButton
  story={story}
  downloadUrl={downloadUrl}
  sourceTag="security-story"
  priceLine={priceLine}
  trialDays={trialDays}
  fullWidth
/>
```

These examples show the public contract; the host must provide values from its own runtime data rather than hard-coding story or campaign information.

## Failure and Edge Cases

- **No script:** The component returns `null`, so callers should not expect a disabled button.
- **Identity still loading:** The action remains available, but its text is temporarily represented by a skeleton.
- **Loading scope active:** The component renders a skeleton even if the story projection does not yet contain a script.
- **Missing optional commercial facts:** `priceLine` and `trialDays` may be absent. The dialog can omit those pieces of copy.
- **Embedded host with missing command:** The button relies on the story script contract. A host should not provide an embedded mode for a story without a script because the action will already be suppressed.
- **Download mode attribution:** `sourceTag` and `downloadUrl` are host responsibilities and are passed through to the dialog without being interpreted by the button.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- Loading scope renders the interactive skeleton with the requested size and width.
- A story without `script` renders no button or dialog.
- An unresolved assistant name renders the label skeleton.
- A resolved assistant name renders the default host-specific copy and Mingo mark.
- A custom `label` receives the resolved assistant name.
- Embedded mode calls `runInMingo` with `story.script.command` and does not open the dialog.
- Download mode opens the dialog and forwards story, pricing, trial, download, and source values.
- Closing the dialog invokes the callback that clears the button's open state.
- Both accent and outline variants, and both default and small sizes, reach the shared button correctly.

## Architectural Summary

Fix With Mingo Button is a thin orchestration component at the boundary between security-story content and Mingo execution. Its design keeps three concerns separate:

- **Eligibility and presentation:** the button determines whether a story can offer a fix and presents the action consistently.
- **Execution ownership:** an embedded host receives the command, while a non-embedded host delegates to the owned dialog.
- **Remediation experience:** Fix With Mingo Dialog explains and launches the fix without requiring the button to know about responsive launch behavior, trial links, or fallback communication paths.

This separation lets the same action appear in a story rail, a lead story, or another security-story surface while preserving host-specific execution and attribution behavior.
