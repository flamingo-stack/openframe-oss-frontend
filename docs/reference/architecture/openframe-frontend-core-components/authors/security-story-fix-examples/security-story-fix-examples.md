# Security Story Fix Examples

The Security Story Fix Examples module presents interactive demonstrations of how Mingo responds to a security story. It combines a selectable list of example outcomes with a live demo conversation. The selected example is summarized in the list and header, while its conversation is played in a fixed-height chat window.

The module is implemented by the `SecurityStoryFixExamples` component in the OpenFrame Frontend Core library and is consumed by this repository's web application.

Source: [`security-story-fix-examples.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-examples.tsx)

## Purpose And Responsibilities

Security Story Fix Examples is responsible for:

- Rendering the available fix examples as vertically oriented tabs.
- Showing company context, the original request, result status, and elapsed minutes in each row.
- Opening the first example by default.
- Allowing a visitor to choose a specific example.
- Automatically advancing through examples until the visitor makes a selection.
- Playing the active example as a demo conversation in a Mingo chat window.
- Preserving a stable chat panel height while different conversations play.
- Providing loading skeletons for both the example list and the chat content.
- Returning no content when loading has completed but no example is available.

It does not fetch examples or construct their conversation data. Those values arrive through the `examples` prop. The component coordinates presentation state and delegates the detailed rendering of rows, headers, people, tabs, and conversation playback to shared components.

## Component Contract

### Input

`SecurityStoryFixExamples` accepts one property:

| Property | Type | Description |
|---|---|---|
| `examples` | `readonly SecurityStoryFixExample[]` | The examples available for the current security story. |

Each `SecurityStoryFixExample` contains:

- `id`: Stable identifier used for tab selection.
- `company`: Optional company type or description.
- `size`: Optional company size description.
- `askedBy`: Person associated with the request and chat presentation.
- `approvedBy`: Optional person who approved the action.
- `minutes`: Optional duration displayed in the example row.
- `result`: The outcome of the example.
- `conversation`: Demo conversation data, including the request shown in the row.

The company and size fields are formatted together by `fixExampleCompanyLine`. Empty values are omitted before joining the remaining values with a comma and space.

### Result Categories

The shared result configuration maps conversation outcomes to user-facing labels and visual schemes:

| Result | Label | Visual Scheme |
|---|---|---|
| `fixed` | Fixed | Success |
| `not_affected` | Not affected | Default |
| `scheduled` | Scheduled | Warning |

The module passes the example to `SecurityStoryFixResult` through its row and header components, so result-label and color decisions remain centralized outside the main coordinator.

## Architecture Overview

```mermaid
flowchart LR
    InputData["Security Story Fix Examples"] --> Coordinator["SecurityStoryFixExamples"]
    Coordinator --> Tabs["VerticalTabList"]
    Coordinator --> Row["SecurityStoryFixExampleRow"]
    Coordinator --> Head["SecurityStoryFixExampleHead"]
    Coordinator --> Window["DemoChatWindow"]
    Window --> Person["DemoPerson"]
    Window --> Conversation["DemoConversation"]
    Coordinator --> Copy["Security Story Copy Utilities"]
    Coordinator --> Loading["Loading Scope"]
```

The coordinator owns the active-example and visitor-selection state. Presentational children receive the currently active example and render the relevant portion of the experience. Shared copy utilities provide the agent identity, result metadata, disclaimer, and company-line formatting.

## Layout And Rendering

The component uses a responsive two-column layout:

- The left column contains the example count, vertical tab list, and disclaimer.
- The right column contains the active example heading and demo chat window.
- At narrower widths, the columns stack vertically.
- The example list has a fixed width at the larger content breakpoint, while the chat area remains flexible.
- The chat window uses a fixed height of `520px`, increasing to `600px` at the larger content breakpoint. Conversation content scrolls inside the window rather than moving the content below it.

The active example is derived from `openIndex`. If the index does not resolve to an item, the component falls back to the first example. Once loading has completed, an empty list causes an early return and renders nothing.

## Example Selection And Playback

The selection model has two pieces of local state:

- `openIndex` identifies the example currently shown in the header and chat.
- `picked` records whether the visitor explicitly selected an example.

The initial active example is the first item. Selecting a tab sets `picked` to `true` and updates `openIndex` by locating the selected example ID.

Before a visitor selects an example, multiple examples cycle automatically. The `playNext` callback advances to the next index and wraps around to the first item. A single example does not receive an auto-advance callback because it can simply play by itself.

Once the visitor selects an example, the current conversation receives `onFinished={null}`. This prevents the selected example from advancing after its playback completes and leaves that example available for reading.

```mermaid
stateDiagram-v2
    [*] --> FirstExample
    FirstExample --> AutoPlaying: Multiple examples and no selection
    AutoPlaying --> AutoPlaying: Conversation finishes
    AutoPlaying --> Selected: Visitor selects a tab
    FirstExample --> Selected: Visitor selects a tab
    Selected --> Selected: Conversation finishes
    FirstExample --> SingleExample: One example only
    SingleExample --> SingleExample: Conversation finishes
```

## Interaction Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Examples as Security Story Fix Examples
    participant Tabs as Vertical Tab List
    participant Chat as Demo Conversation

    Examples->>Tabs: Render examples with first tab active
    Examples->>Chat: Start the active conversation
    Chat-->>Examples: Conversation finishes
    Examples->>Examples: Advance when no tab was picked
    Visitor->>Tabs: Select an example
    Tabs-->>Examples: Return selected example ID
    Examples->>Examples: Mark the selection as picked
    Examples->>Chat: Render selected conversation without auto-advance
```

## Loading Behavior

The component participates in the shared loading scope through `useLoadingScope`.

While loading:

- The displayed count is based on `FIX_EXAMPLES_SKELETON_COUNT`, which equals the number of configured result categories.
- `VerticalTabList` receives `loading` and renders its row skeletons instead of interactive tabs.
- The header and supporting child components can receive an undefined example and render their own loading state.
- `DemoConversation` can render its conversation skeleton through the shared loading behavior.

After loading:

- The count reflects `examples.length`.
- The list becomes interactive.
- The first example becomes active when available.
- An empty result set renders no module output.

The skeleton count is deliberately independent of the number of loaded examples. It provides a stable placeholder size while the actual examples are being read.

## Accessibility And Keyboard Interaction

The module connects the vertical tab list to the chat panel with a generated `panelId`:

- Each tab receives an ID derived from the panel ID and example ID.
- The active tab exposes `aria-selected`.
- The tab controls the shared panel through `aria-controls`.
- The panel exposes `role="tabpanel"` and references the active tab with `aria-labelledby`.
- The tab list is vertically oriented and supports keyboard movement through the shared `VerticalTabList` implementation.

The active example's heading and conversation remain in the associated panel, so changing tabs updates the content controlled by the selected tab rather than replacing the entire module.

## Data And Presentation Flow

```mermaid
flowchart TD
    ExamplesProp["examples prop"] --> ExampleType["SecurityStoryFixExample records"]
    ExampleType --> CompanyLine["Company and size formatting"]
    ExampleType --> RowView["Example row"]
    ExampleType --> HeadView["Example header"]
    ExampleType --> ChatData["Conversation data"]
    ChatData --> ConversationPlayer["Demo conversation player"]
    ResultValue["Conversation result"] --> ResultView["Result badge"]
    CompanyLine --> RowView
    CompanyLine --> HeadView
    ResultView --> RowView
    ResultView --> HeadView
```

The same example record drives the list row, active header, and conversation. This keeps the selected label, status, duration, requester, and conversation synchronized.

## Child Component Responsibilities

### Security Story Fix Example Row

`SecurityStoryFixExampleRow` renders the selectable list content. For a loaded example it shows:

- The requester's face.
- The company and size line.
- The conversation request in quotation marks.
- The result status.
- The optional duration in minutes.

When no example is supplied during loading, it renders text and result skeletons while still reserving the row layout.

### Security Story Fix Example Head

`SecurityStoryFixExampleHead` renders the active example's company line and descriptive headline. It reserves two lines for the secondary headline on smaller screens to avoid layout movement when the active example changes. The result badge is hidden on smaller screens because the list row already communicates the result there, and is shown at the larger content breakpoint.

### Demo Chat Window

`DemoChatWindow` supplies the app-window frame, Mingo agent identity, header, and optional requester information. The active example's requester is rendered as an aside in the window header.

### Demo Conversation

`DemoConversation` receives the active conversation, requester, agent, and completion callback. It waits until the conversation is near the viewport before playing it, shows a skeleton while loading or waiting, and keeps a played demo in place when it scrolls away. The `key` used internally by the player ensures that changing conversations starts the new demo from its first word.

### Vertical Tab List

`VerticalTabList` supplies the tab semantics, active state, keyboard behavior, focus movement, and loading skeleton. The module uses its custom row renderer to map a tab back to the corresponding `SecurityStoryFixExample` record.

## Process Invariants

The following behaviors are important when modifying the module:

1. The active example is selected by index internally but identified by stable ID at the tab boundary.
2. An explicit visitor selection stops automatic advancement.
3. Automatic advancement is only configured when there is more than one example.
4. A missing example during loading is valid and must be handled by child skeleton states.
5. A completed load with no examples must remain visually empty.
6. The chat panel height must remain stable across examples.
7. The active tab and panel IDs must remain connected for accessibility.
8. The result taxonomy is shared with the rest of the security-story copy utilities and should not be duplicated in this component.

## Integration Notes

The module belongs to the shared security-story component family in the `@flamingo-stack/openframe-frontend-core` artifact. The frontend application supplies the example records and places the module within a broader security-story page. This component does not define navigation, persistence, network requests, or fix execution. It is a demonstration and presentation layer for already prepared example conversations.

The surrounding security-story feature also includes components for fix links, fix pages, result presentation, story details, and chat demonstrations. Those responsibilities should remain in their respective modules rather than being folded into Security Story Fix Examples.

## Extension Guidance

When adding a new example outcome or changing the presentation:

- Extend the shared result configuration before adding result-specific rendering.
- Keep `SecurityStoryFixExample` as the source of truth for row, header, and conversation data.
- Preserve the explicit-selection rule so visitors can finish reading a chosen example.
- Update loading placeholders if the number or shape of rows changes.
- Verify tab-to-panel ARIA relationships after changing IDs or layout structure.
- Keep the fixed chat height unless the conversation player contract changes.
- Prefer changes in `SecurityStoryFixExampleRow` or `SecurityStoryFixExampleHead` for localized presentation updates.

## Summary

Security Story Fix Examples is a stateful presentation coordinator for Mingo security-fix demonstrations. It combines responsive layout, accessible vertical tabs, loading placeholders, automatic example playback, and a stable live-chat presentation. The component stays intentionally focused on orchestration: example data, copy, result metadata, row rendering, header rendering, and conversation playback are supplied by shared types, utilities, and child components.
