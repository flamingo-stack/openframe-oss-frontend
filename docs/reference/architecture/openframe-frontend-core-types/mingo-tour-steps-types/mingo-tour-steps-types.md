# Mingo Tour Steps Types

The Mingo Tour Steps Types module defines the content and runtime contracts for the OpenFrame Getting Started tour. It combines strongly typed tour metadata, contextual action prompts, product routes, icons, onboarding step values, and device-aware prompt generation in one module.

Although the module is named for its types, it also owns the canonical tour-step factory and the small helpers that determine whether an action needs a device and how an action is converted into text for Mingo.

Source: [`apps/web/src/app/(app)/mingo/tour/tour-steps.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/tour/tour-steps.ts)

## Purpose and Scope

The module provides:

- A stable conversation title and greeting for the tour.
- The seven tour sections: Devices, Tickets, Scripting, Monitoring, Logs, Incidents, and Knowledge Management.
- Type-safe definitions for tour steps, action chips, device context, and feature options.
- Prompt templates that either use a known device or remain workspace-wide.
- Route destinations for opening the relevant product section beside the chat.
- Conditional Devices content for workspaces with or without Software Management.
- A safe boundary that prevents device-specific actions from being sent before a device is available.

The module does not execute commands, load devices, persist tour state, or call a backend API. It describes what the tour offers and produces prompt strings for the surrounding Mingo chat and tour orchestration code.

## Architectural Position

Mingo Tour Steps Types sits at the boundary between presentation configuration and chat execution. The tour UI consumes `TourStep` and `TourAction` values, while the chat composer consumes the string returned by `tourPrompt`. Product navigation is represented by route values, and onboarding analytics or progress tracking can use the corresponding `UserOnboardingStep` value.

```mermaid
flowchart LR
    Options["Workspace feature options"] --> Factory["tourSteps factory"]
    Factory --> Steps["Typed tour steps"]
    Steps --> TourUI["Mingo tour UI"]
    Steps --> Navigation["Product route navigation"]
    Steps --> PromptHelper["needsDevice and tourPrompt"]
    Device["First device context"] --> PromptHelper
    PromptHelper --> Chat["Mingo tour conversation"]
    Steps --> Onboarding["Onboarding step records"]
    Icons["Icon components"] --> Steps
    Routes["Application routes"] --> Steps
```

## Public Contracts

### `TourStepId`

`TourStepId` is the finite identifier set for the tour sections:

- `devices`
- `tickets`
- `scripting`
- `monitoring`
- `logs`
- `incidents`
- `knowledge`

The identifiers are used as stable keys by the tour UI and should be treated as part of the module's public contract.

### `TourAction`

A `TourAction` describes one clickable prompt chip inside a tour step.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable action identifier. |
| `label` | `string` | Text displayed on the chip. |
| `prompt` | `string \| ((device: string) => string)` | A workspace-wide prompt or a device-aware prompt builder. |
| `href` | `string` | Product route opened alongside the chat. |
| `Icon` | `IconComponent` | Icon rendered for the action. |

The `prompt` union is intentional. A string represents an action that can run without device context. A function represents an action that must name a specific device before it is sent to Mingo.

### `TourStep`

A `TourStep` describes one product area and its actions.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `TourStepId` | Tour section identifier. |
| `title` | `string` | Main section title. |
| `subtitle` | `string` | Short explanatory label. |
| `description` | `string` | Product-oriented explanation shown in the tour. |
| `Icon` | `IconComponent` | Section icon. |
| `userStep` | `UserOnboardingStep` | Generated onboarding enum value used by the backend-facing application layer. |
| `actions` | `TourAction[]` | Prompt chips for the section. |
| `opensFae` | `boolean`, optional | Indicates that the Tickets step also offers the client assistant, Fae. |

`opensFae` is currently enabled only for the Tickets step. Its optional form keeps the default representation compact while allowing the UI to check for the special client-assistant affordance.

### `TourStepOptions`

`TourStepOptions` currently contains one feature flag:

```typescript
interface TourStepOptions {
  softwareManagement: boolean;
}
```

When `softwareManagement` is enabled, the second Devices action asks Mingo to list installed software and identify known vulnerabilities. When it is disabled, the same position becomes a disk-space query. This keeps the tour useful in both feature configurations without duplicating the entire tour definition.

### `TourDevice`

`TourDevice` is the minimum device context needed to safely target a prompt:

```typescript
interface TourDevice {
  mentionId: string;
  name: string;
}
```

`mentionId` is the record-link identifier, while `name` is the human-readable device name. The two values are combined into a record link so Mingo receives an explicit target rather than an ambiguous phrase such as “my device.”

### `IconComponent`

The internal `IconComponent` contract accepts optional sizing and CSS class properties:

```typescript
type IconComponent = ComponentType<{
  size?: number;
  className?: string;
}>;
```

This allows the same icon reference to be rendered by the tour layout and action-chip presentation without coupling the data model to a particular icon implementation.

## Canonical Tour Content

The `tourSteps` factory returns seven steps in the order below.

| Step | Product area | Actions | Device context |
| --- | --- | --- | --- |
| Devices | Agent-managed machines, hardware, software, and health | Check a device; installed software or low disk space | First action and the conditional second action use a device when applicable; low-disk mode is workspace-wide |
| Tickets | Client requests, ticket status, and time logs | Create a ticket; explain ticket flow | Create-ticket action uses a device; ticket-flow action is workspace-wide |
| Scripting | Bash, PowerShell, Python, and schedules | Flush DNS cache; schedule weekly cleanup | Both actions use a device |
| Monitoring | Checks, policies, alerts, and scheduled queries | Check disk encryption; watch free disk space | Both actions use a device |
| Logs | Device and platform activity | Show errors since install; search logs | Both actions use a device |
| Incidents | IT and security findings | Show incidents on a device; show critical incidents first | Device-specific action uses a device; critical-first action is workspace-wide |
| Knowledge Management | Articles used by Fae, Mingo, and the team | Write an article; create knowledge-base folders | Both actions are workspace-wide |

The factory also associates each step with a generated onboarding enum value. The Logs step uses the `LOGGING` value, and the Knowledge Management step uses `KNOWLEDGE_MANAGEMENT`; these values need not match the display titles exactly.

## Tour Construction Flow

The factory creates immutable-at-use configuration through `tourSteps`, and the exported `TOUR_STEPS` constant provides the standard Software Management-enabled configuration used by tests and enabled workspaces.

```mermaid
flowchart TD
    Input["TourStepOptions"] --> Flag{"Software Management enabled?"}
    Flag -->|"Yes"| Software["Devices action asks about installed software and vulnerabilities"]
    Flag -->|"No"| Disk["Devices action asks about low disk space"]
    Software --> Assemble["Assemble seven TourStep values"]
    Disk --> Assemble
    Assemble --> Result["Return readonly tour-step list"]
    Result --> Default["TOUR_STEPS uses softwareManagement true"]
```

The returned array is declared as `readonly TourStep[]`, which communicates that consumers should treat the step list as configuration rather than mutable application state. The individual `actions` properties remain typed as `TourAction[]` because the factory constructs them as ordinary arrays.

## Prompt Generation

### Workspace-Wide Actions

When an action's `prompt` is already a string, `tourPrompt` returns it unchanged. These actions can be sent without selecting a device. Examples include:

- Asking how ticket statuses flow through the workspace.
- Showing critical and high-severity incidents first.
- Writing a knowledge-base article.
- Creating knowledge-base folders.

### Device-Specific Actions

When `prompt` is a function, `needsDevice` returns `true`. The function is not called until a `TourDevice` is available. `tourPrompt` then creates a record link using the device's `mentionId` and `name`, and passes that link to the action's prompt builder.

Conceptually, the transformation is:

```text
TourDevice { mentionId, name }
        -> device record link
        -> device-aware prompt builder
        -> prompt sent to Mingo
```

The record link is generated through the shared chat-protocol helper with the OpenFrame device record type. This makes the target explicit and aligns the tour prompt with the mention format used by the chat composer.

```mermaid
sequenceDiagram
    participant User as User
    participant Tour as Tour UI
    participant Helper as Prompt helper
    participant Chat as Mingo conversation
    User->>Tour: Select action chip
    Tour->>Helper: needsDevice(action)
    alt Action is workspace-wide
        Helper-->>Tour: false
        Tour->>Helper: tourPrompt(action, null)
        Helper-->>Tour: String prompt
    else Action targets a device
        Helper-->>Tour: true
        Tour->>Helper: tourPrompt(action, device)
        alt Device is unavailable
            Helper-->>Tour: null
        else Device is available
            Helper->>Helper: Build device record link
            Helper->>Helper: Invoke prompt builder
            Helper-->>Tour: Device-targeted prompt
        end
    end
    Tour->>Chat: Send non-null prompt
```

### Missing Device Safety Rule

For a device-specific action, `tourPrompt(action, null)` returns `null`. It does not emit a generic prompt and does not call the prompt builder. This is a safety boundary: Mingo should not receive a device operation unless the target device is explicitly known.

## Component Interaction Details

### Greeting and Conversation Identity

`TOUR_DIALOG_TITLE` identifies the conversation as `Welcome to OpenFrame`. `tourGreeting` creates the first local message and optionally includes the user's first name. The greeting explains Mingo's approval model and invites the user to select a tour step.

The greeting is local to the tour conversation; the module comment specifies that the server does not receive it as a persisted server-generated message.

### Routes

Every action carries an application route from `routes`:

- Devices actions open the device list.
- Ticket actions open the ticket list.
- Scripting actions open the script list.
- Monitoring actions open either the policies or queries tab.
- Logs actions open the logs page.
- Incident actions open the incidents list.
- Knowledge actions open the knowledge-base list.

The route is navigation metadata only. Prompt execution remains the responsibility of the Mingo chat flow.

### Icons

Section and action icons are imported from the shared `components/icons-v2` package. Reusing the same icon for a section and its primary action is deliberate in several steps, while secondary actions use icons that communicate their narrower operation, such as `CalendarIcon` for scheduling and `SearchIcon` for log search.

### Onboarding Enum Mapping

The module imports `UserOnboardingStep` from generated schema enums and assigns one enum value to every step. The mapping is:

| Tour step ID | Enum value |
| --- | --- |
| `devices` | `DEVICES` |
| `tickets` | `TICKETS` |
| `scripting` | `SCRIPTING` |
| `monitoring` | `MONITORING` |
| `logs` | `LOGGING` |
| `incidents` | `INCIDENTS` |
| `knowledge` | `KNOWLEDGE_MANAGEMENT` |

This mapping lets the visual tour use concise IDs while the application layer uses the generated schema vocabulary.

## API Reference

### `tourGreeting(firstName)`

Returns the opening message for the tour conversation.

- Input: `string | undefined`
- Output: `string`
- Behavior: Uses a named greeting when a first name exists and a generic greeting otherwise.

### `tourSteps(options)`

Builds the complete tour definition.

- Input: `TourStepOptions`
- Output: `readonly TourStep[]`
- Behavior: Selects the Software Management-specific Devices action and returns all seven steps.

### `needsDevice(action)`

Determines whether an action requires the first device context.

- Input: `TourAction`
- Output: `boolean`
- Behavior: Returns `true` when `action.prompt` is a function and `false` when it is a string.

### `tourPrompt(action, device)`

Converts an action and optional device into a sendable prompt.

- Input: `TourAction`, `TourDevice | null`
- Output: `string | null`
- Behavior: Returns static prompts directly, returns `null` for device-specific actions without a device, and otherwise embeds the device record link before invoking the prompt builder.

### `TOUR_STEPS`

Exports `tourSteps({ softwareManagement: true })` as the default complete tour configuration for Software Management-enabled workspaces and tests.

## Data and Control Invariants

The following invariants are important when changing this module:

1. Every `TourStep.id` must remain unique.
2. Every step should retain a corresponding `UserOnboardingStep` value.
3. Device-specific prompts must remain function-valued so `needsDevice` can enforce the device requirement.
4. `tourPrompt` must continue returning `null` when a required device is absent.
5. Device-specific prompts must include the record link generated from `mentionId`, not only the display name.
6. Routes should come from the central `routes` object rather than hard-coded paths.
7. Action and step icons must satisfy the `IconComponent` contract.
8. The Software Management branch should change only the intended Devices action.
9. The exported `TOUR_STEPS` configuration must continue to represent the feature-enabled tour.
10. The greeting should preserve the approval and device-targeting expectations communicated to users.

## Typical Consumer Flow

A tour consumer can use the module in the following order:

```typescript
const steps = tourSteps({ softwareManagement });
const action = steps[0].actions[0];

if (needsDevice(action)) {
  const prompt = tourPrompt(action, firstDevice);
  if (prompt) {
    sendToMingo(prompt);
  }
} else {
  sendToMingo(tourPrompt(action, null));
}
```

The example illustrates the intended separation of responsibilities: this module decides what the action means and whether it is safe to construct, while the caller decides how to obtain the device and how to send the resulting prompt.

## Change Guidance

When adding a new tour step, update the step identifier union, add the step to `tourSteps`, assign the appropriate generated onboarding enum value, provide routes and icons, and decide whether each action is workspace-wide or device-specific. If the step needs a special client-assistant affordance, use `opensFae` only when the UI behavior is intentionally shared with the Tickets pattern.

When adding a feature-dependent action, prefer a localized conditional branch like the Devices Software Management branch. Avoid making the prompt helper aware of feature flags; feature selection belongs in `tourSteps`, while prompt safety belongs in `needsDevice` and `tourPrompt`.

When changing a device-specific prompt, preserve the explicit record-link target. A natural-language device name alone is not an equivalent replacement because it can be ambiguous in a multi-device workspace.

## Related Runtime Boundaries

The module's imports identify the runtime boundaries it relies on:

- The shared chat protocol supplies record-link formatting and the OpenFrame device record type.
- The shared icon package supplies React icon components.
- Generated schema enums supply onboarding values.
- The central route configuration supplies navigation destinations.
- The surrounding Mingo tour and chat UI is responsible for rendering steps, resolving the first device, opening routes, and sending prompts.

These dependencies are intentionally consumed as inputs to tour configuration rather than reimplemented in this module.
