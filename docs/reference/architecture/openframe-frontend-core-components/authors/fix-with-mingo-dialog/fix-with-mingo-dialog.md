# Fix With Mingo Dialog

The Fix With Mingo Dialog is the security-story remediation dialog supplied by the OpenFrame Frontend Core library. It explains what the Mingo assistant will do for a security story, identifies any disruption before execution, and offers two ways to continue: install OpenFrame or open an existing OpenFrame installation with the story's AI playbook.

The dialog is intentionally a presentation and handoff layer. It does not execute a remediation itself. On desktop, its application link places the story command in OpenFrame's assistant message box. The reader still sends the message, so opening the application does not silently start a fix.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`fix-with-mingo-dialog.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/fix-with-mingo-dialog.tsx)
- **Primary export:** `FixWithMingoDialog`
- **Public contract:** `FixWithMingoDialogProps`
- **Runtime context:** Consumed by this repository's web application through the OpenFrame Frontend Core artifact

## Purpose and Responsibilities

The Fix With Mingo Dialog coordinates the reader-facing part of a security-story fix flow:

1. It presents the assistant-specific title, introduction, pricing information, and trial information.
2. It renders the story's script, including steps that require the reader's approval.
3. It summarizes operational disruption when the story supplies disruption metadata.
4. It offers a download path for readers who are new to OpenFrame.
5. It offers an application-deep-link path for readers who already use OpenFrame.
6. It adapts the handoff for phones, where the OpenFrame application is expected to run on a work computer.
7. It provides provider and email paths for readers who cannot or should not run the check themselves.
8. It communicates application-launch state to assistive technology and gives the reader a fallback after a short wait.

The component deliberately keeps the long script in the scrollable modal content while keeping the action choices outside that scrolling region. This keeps both continuation paths available even when a playbook contains many steps.

## Architecture Overview

The dialog sits between a security-story surface and either OpenFrame or an alternate human-assisted workflow. The component receives story data and host-owned commercial metadata, then delegates rendering and URL construction to shared library components and utilities.

```mermaid
flowchart TD
    StorySurface["Security Story Surface"] --> FixButton["Fix With Mingo Button"]
    FixButton --> Dialog["Fix With Mingo Dialog"]
    Dialog --> Script["Security Story Script Steps"]
    Dialog --> Copy["Security Story Copy"]
    Dialog --> Disruption["Fix Disruption Summary"]
    Dialog --> AppLink["OpenFrame AI Playbook Link"]
    Dialog --> Download["Campaign Tagged Download Link"]
    Dialog --> Email["Provider And Email Links"]
    AppLink --> OpenFrame["OpenFrame Application"]
    Download --> Install["OpenFrame Download And Setup"]
```

### Component Boundary

`FixWithMingoDialog` owns dialog-specific state and orchestration:

- Whether the modal is open is controlled by the host through `open`.
- The component owns the temporary `opening` and `askFallback` states.
- The host owns closing through `onClose`.
- Story content comes from the `story` prop.
- Pricing and download attribution come from host props rather than the shared story type.

The related `FixWithMingoButton` normally opens this dialog when the host does not provide an immediate `runInMingo` handler. If the host does provide that handler, the button can bypass the dialog and hand the story command directly to the host instead. The dialog itself remains usable as a standalone controlled component.

## Public API

### `FixWithMingoDialogProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Yes | Controls whether the modal is visible. |
| `onClose` | `() => void` | Yes | Called when the modal closes, including a close action from the modal shell. |
| `story` | `Pick<SecurityStory, 'slug' \| 'title' \| 'url' \| 'script' \| 'steps' \| 'providerMessage'> & Partial<Pick<SecurityStory, 'fixDisruption'>>` | Yes | Security-story data used for the playbook, email content, provider handoff, attribution, and optional disruption summary. |
| `priceLine` | `string \| null` | No | Host-authored pricing text, such as a free-trial and subsequent-price statement. Falsy values are omitted from the introduction. |
| `trialDays` | `number \| null` | No | Number of free days shown below the download action. Falsy values produce no trial suffix. |
| `downloadUrl` | `string` | Yes | Base download URL. The component adds source, medium, and campaign tags. |
| `sourceTag` | `string` | Yes | Host attribution value carried by the OpenFrame app link and download link. |

### Story Data Requirements

The story is intentionally a narrow projection of `SecurityStory`. The dialog needs:

- `slug` for download campaign attribution.
- `title` and `url` for email subjects and message bodies.
- `script` for the assistant request, ordered steps, and command.
- `steps` for provider and email fallback text.
- `providerMessage` for the provider-specific handoff when available.
- `fixDisruption`, when available, for the pre-run warning.

A missing `script` is supported. In that case, the dialog still renders its explanatory and download content, but it does not render the playbook, application-launch action, or step-email action.

## Rendering Structure

The modal is composed of four functional areas:

1. **Header:** Uses the resolved security-story assistant identity to create the dialog title and provides the phone-compatible close control.
2. **Introduction:** Combines assistant-specific introduction copy, an action description, and the optional host price line.
3. **Playbook content:** Shows what the assistant will do, the ordered script steps, approval boundaries, and optional disruption summary.
4. **Continuation actions:** Shows download, application launch, fallback messaging, and human-assisted links.

The script section delegates step rendering to `SecurityStoryScriptSteps`. Each step displays its number and text. A step with `waitsForOk` also displays a lock indicator and the text “Waits for your OK,” making the approval boundary visible before the reader continues.

## Interaction and State Model

The dialog uses two local state flags and one timeout reference:

| State | Initial value | Meaning |
| --- | --- | --- |
| `opening` | `false` | The reader selected the desktop OpenFrame launch action and the component is waiting briefly for the application to open. |
| `askFallback` | `false` | The application did not appear within the wait window, or the reader is on a phone and needs an alternate route. |
| `timer` | `null` | Holds the pending fallback timer so it can be cancelled on close or replaced by a later launch attempt. |

The displayed launch message is derived from those flags:

- **Offer:** “Already use OpenFrame?” copy explains that the assistant will open with the playbook steps.
- **Opening:** A short “Opening OpenFrame” status is shown while the timer is pending.
- **Fallback:** Desktop readers are told to try OpenFrame free or email the steps. Phone readers are told to send the check to their work computer or email the steps.

The action link is an offer rather than an automatic execution mechanism. On desktop, clicking it calls `aiPlaybookLink(script.command, sourceTag)` and starts the wait state. On mobile, no application URL is assigned; clicking the action immediately exposes fallback options instead.

```mermaid
stateDiagram-v2
    [*] --> Offer
    Offer --> Opening: Desktop launch selected
    Opening --> Fallback: 2500 milliseconds elapsed
    Offer --> Fallback: Phone launch selected
    Opening --> Offer: Dialog closed and reopened
    Fallback --> Offer: Dialog closed and reopened
    Offer --> [*]: Close dialog
    Opening --> [*]: Close dialog
    Fallback --> [*]: Close dialog
```

## Application Launch Flow

The application handoff uses the story's script command as the assistant playbook name and carries the host's source tag. The component waits `FIX_APP_OPEN_WAIT_MS`, which is exported as `2500` milliseconds, before presenting fallback choices.

```mermaid
sequenceDiagram
    participant Reader
    participant Dialog as Fix With Mingo Dialog
    participant Browser
    participant App as OpenFrame Application
    Reader->>Dialog: Select launch action
    Dialog->>Dialog: Set opening state
    Dialog->>Browser: Navigate to app deep link with command and source
    Browser->>App: Attempt to open OpenFrame
    alt OpenFrame opens
        App-->>Reader: Show the assistant playbook in the message box
        Note over Reader,App: The reader must send the message before anything starts
    else OpenFrame does not open in time
        Dialog->>Dialog: Set fallback state after 2500 milliseconds
        Dialog-->>Reader: Offer download or email alternatives
    end
```

The timeout is cleared in both relevant lifecycle paths:

- Closing the dialog clears a pending timer and resets both local state flags before calling `onClose`.
- The component cleanup effect clears the timer when the component unmounts.

This prevents a stale timeout from changing state after the dialog is gone.

## Responsive Behavior

The component uses `useMdUp` to distinguish desktop-sized layouts from smaller screens.

### Desktop

- The application launch link receives the OpenFrame deep link.
- Selecting it starts the opening state and the 2.5-second fallback timer.
- The fallback message suggests trying OpenFrame free or emailing the steps to an IT person.
- The download and existing-installation choices are displayed side by side when the layout permits.

### Phone

- The application link is not generated because the target application runs on a work computer.
- Selecting the launch action immediately exposes fallback messaging.
- “Send this check to my computer” becomes available through `selfCheckMailto`.
- The reader can also email the steps or contact their IT provider.

The fixed-height launch-link wrapper aligns the quiet application link with the neighboring primary button. `CrossfadePanels` reserves space for alternate messages so changing from the offer to opening or fallback state does not move the surrounding controls.

## Link and Handoff Construction

The dialog creates four categories of destinations.

### Download Destination

`storyTryFreeUrl(downloadUrl, story.slug, sourceTag)` adds campaign parameters to the host-provided download URL:

- `source`: the supplied `sourceTag`
- `medium`: `story`
- `campaign`: the story slug

The download action opens in a new tab and is labelled as the free OpenFrame route. The adjacent copy explains that new users should download and set up OpenFrame first, with the optional free-trial duration appended when `trialDays` is truthy.

### Existing OpenFrame Destination

When a desktop reader selects the existing-installation route, `aiPlaybookLink` creates the OpenFrame application link using the story script's `command` and the supplied `sourceTag`. The component does not send the assistant message or execute the playbook.

### Self-Check On A Computer

On phones, `selfCheckMailto` creates an email with a subject containing the story title and a body that includes the story URL and the assistant-specific “Fix With Mingo” instruction. This is the route for transferring the check to a work computer.

### Provider And Step Email

- `providerMailto` uses `providerMessage` when supplied, fills the story URL into that message, and appends the story's steps. Without a provider message, it uses a generic request asking the provider to check the issue and report what was done.
- `stepsMailto` creates a direct request containing the story title, URL, and ordered steps.

The provider route is always available. The step-email route is available only when the story has a script, matching the condition used for the application-launch action.

## Disruption Disclosure

When `story.fixDisruption` is present, the dialog calls `beforeYouRunSummary` and displays the result beneath the playbook. The summary communicates three operational dimensions:

1. The disruption level.
2. Whether a restart is involved.
3. Whether the fix can be undone.

The dialog does not calculate or reinterpret these values. It delegates the wording and label normalization to the shared disruption-copy utility, keeping the warning consistent with other security-story surfaces.

## Accessibility and Feedback

The implementation includes several accessibility-oriented behaviors:

- The modal shell supplies a semantic dialog structure and a phone-compatible close control.
- The launch-state text is rendered in a `role="status"` region so assistive technology can announce changes after a launch click.
- The status region stays present even when the visible message is crossfaded, preventing state changes from being purely visual.
- Decorative step icons are marked as hidden from assistive technology by the script-step renderer.
- The playbook remains readable within the modal's scrollable content while actions stay reachable outside it.
- The launch action is phrased as an offered route, not an implicit command execution.

## Failure and Edge Cases

| Condition | Result |
| --- | --- |
| `script` is absent | No playbook, OpenFrame launch action, or step-email action is rendered. Download and provider paths remain available. |
| `fixDisruption` is absent | No disruption summary is shown. |
| `priceLine` is absent or empty | The introduction omits pricing text without leaving extra spacing in the assembled sentence. |
| `trialDays` is absent, zero, or otherwise falsy | No free-trial sentence is appended to the download explanation. |
| Assistant identity is not yet resolved | The title and copy receive an empty assistant name rather than blocking the dialog. The normal entry button can show its own loading treatment before opening the dialog. |
| OpenFrame does not open | After 2.5 seconds, fallback text and the step-email route become available. |
| Reader closes during the wait | The timeout is cancelled, local launch state is reset, and the host close callback is invoked. |
| Reader is on a phone | The application URL is omitted and the computer-transfer route is offered instead. |

## Integration Guidance

A host integrating the component should:

1. Pass the complete story projection required by the dialog, including `script` when a remediation playbook exists.
2. Provide a stable `downloadUrl` and a meaningful `sourceTag` so download and application attribution are consistent.
3. Treat `priceLine` as host-owned copy. The component does not derive pricing.
4. Pass `trialDays` only when the host can accurately state the trial duration.
5. Keep `onClose` idempotent because it may be reached through the modal shell or a reader action.
6. Avoid assuming that the application deep link executes a fix. The reader must send the prepared assistant message.
7. Test both desktop and phone layouts, including the delayed fallback and email alternatives.
8. Test stories with and without scripts and disruption metadata.

## Related Security-Story Responsibilities

The dialog is one part of the security-story fix experience. The surrounding security-story components are responsible for presenting the story, its evidence, and its primary action. The dialog focuses specifically on the pre-execution explanation and handoff. The shared library's `FixWithMingoButton` decides whether to invoke a host-provided direct runner or open this dialog.

For implementation details beyond this component, consult the verified source file linked in [Module Location](#module-location) and the OpenFrame Frontend Core package documentation maintained with the library artifact.

## Summary

Fix With Mingo Dialog is a controlled, responsive handoff dialog for security-story remediation. It makes the proposed assistant work visible, discloses operational impact, preserves reader approval, and offers resilient paths across desktop, phone, OpenFrame installation, IT-provider assistance, and email. Its only asynchronous behavior is the bounded application-open wait, which is cleaned up whenever the dialog closes or unmounts.
