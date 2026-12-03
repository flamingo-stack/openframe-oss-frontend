# Product Demo Screens

## Purpose

The Product Demo Screens module provides static, presentation-ready views of important OpenFrame workflows. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application.

Rather than loading live records or exposing navigation-heavy application chrome, each screen combines a deterministic fixture with production UI components. The result is a self-contained product picture that can be rendered in a wide frame or a compact carousel, phone, or tablet-sized frame.

The module contains screens for:

- Cloud tenant management
- Device search and fleet status
- Knowledge Base content
- Log investigation
- Policy compliance
- Remote desktop support
- Script execution history
- Software deployment
- Ticket triage

All screen implementations are client components because they use React hooks, fixture-derived state, or interactive UI primitives. The screen components themselves generally make callbacks inert: a static product picture has no destination, mutation, or live network operation to perform.

## Module Location and Ownership

The module's implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned source package: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Published source directory: [`product-demo/screens`](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens)

The screens rely on adjacent library modules for demo identity, fixtures, product-screen types, feature views, and shared UI primitives. Those dependencies are described below at the level needed to understand this module's runtime behavior.

## Architecture Overview

The module follows a consistent composition pattern:

1. A screen obtains the current demo cast when fixture content should reflect a named organization, person, or technician.
2. A fixture builder produces stable rows, timestamps, selected records, or scenario data.
3. The screen adapts production feature components for a non-interactive picture by hiding headers, replacing callbacks with no-ops, and using inert `#` destinations where a link is required.
4. The screen chooses a wide grid or compact card presentation according to `compact`.
5. A host product-screen container can render the selected screen through the library's product-demo registry and loading components.

```mermaid
flowchart TD
    Host["Product Demo Host"] --> Registry["Product Screen Registry"]
    Registry --> Screen["Product Demo Screens"]
    Screen --> Cast["Demo Cast"]
    Screen --> Fixtures["Deterministic Fixtures"]
    Screen --> Features["Production Feature Views"]
    Features --> UI["Shared UI Primitives"]
    Screen --> Wide["Wide Product Picture"]
    Screen --> Compact["Compact Product Picture"]
```

## Screen Rendering Contract

Every screen accepts `ProductScreenViewProps`, whose relevant behavior is the optional `compact` flag. The flag does not mean that a screen is a reduced-feature application mode. It describes the available picture width and causes the screen to select a composition that remains legible without requiring scrolling.

Wide rendering generally uses the product's grid layout and may show a second region, such as a drawer, summary cards, code pane, or chat panel. Compact rendering generally uses cards, hides secondary columns, removes auxiliary panels, or presents only the primary workflow.

```mermaid
flowchart LR
    Props["ProductScreenViewProps"] --> Decision{"Compact frame?"}
    Decision -->|"No"| WideLayout["Grid, detail panel, or split view"]
    Decision -->|"Yes"| CompactLayout["Cards, fewer columns, or primary view"]
    WideLayout --> Picture["Static product picture"]
    CompactLayout --> Picture
```

The module intentionally avoids pretending that a picture is a live page:

- Navigation callbacks usually resolve to no-ops.
- Link destinations use `#` when the production component requires an href.
- Search and filter callbacks preserve visible state but do not mutate it.
- Submission, fullscreen, drawer-close, and chat-send actions are inert.
- Fixture values are supplied directly so the visual state is stable and repeatable.

## Screen Inventory

| Screen | Primary composition | Wide behavior | Compact behavior |
| --- | --- | --- | --- |
| `CloudTenantsScreen` | Cloud tenant table | Four-column tenant grid | Tenant cards |
| `DevicesScreen` | Device search result | Windows device grid | Hides organization column |
| `KnowledgeScreen` | Open Knowledge Base article | Article view with compact markdown | Uses the same article view |
| `LogsScreen` | Logs table and details drawer | Grid beside a docked Log Details drawer | Log cards without the drawer |
| `PoliciesScreen` | Policy summary and table | Summary cards plus policy grid | Policy cards only |
| `RemoteSessionScreen` | Remote desktop and support chat | Desktop picture beside chat | Desktop picture without chat |
| `ScriptsScreen` | Script editor picture and execution history | Code pane beside execution grid | Execution cards with device and status |
| `SoftwareUpdateScreen` | Software action and selected devices | Inline update form and selected-device grid | Same flow with organization hidden |
| `TicketsBoardScreen` | Ticket board | All lanes, with selected lanes folded | Primary lanes with `ON_HOLD` removed |

## Cloud Tenant Management

`CloudTenantsScreen` renders `TenantsTableView` with rows from `buildCloudTenantsFixture`. The fixture is rebuilt when the `ProductDemoCast` changes, allowing tenant names and related people to match the active demo narrative.

The screen removes the production title and empty search field because the surrounding product picture names the task. It passes the fixture timestamp as `now`, uses inert row links, and selects `grid` for wide output or `cards` for compact output. The outer surface applies the OpenFrame background and standard system padding.

Source: [`cloud-tenants.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/cloud-tenants.tsx)

## Device Search

`DevicesScreen` is the fixture-backed entry point for the device picture. It calls `buildWindowsDevicesFixture` and forwards the resulting devices, filters, and total count to `DevicesScreenView`.

`DevicesScreenView` owns the production `DevicesPanelView` configuration:

- The visible query is `Windows`.
- The panel is always in table mode.
- Wide and compact output both use the product grid rather than a card layout.
- Compact output hides the organization column.
- The page size is set to the fixture's demo search-row count.
- Loading remains supported so the same layout can represent the panel's loading state.
- The title row and row menu are omitted because they add no value to the picture.

This split keeps fixture selection in `DevicesScreen` and visual layout policy in `DevicesScreenView`.

Sources: [`devices.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/devices.tsx), [`devices-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/devices-view.tsx)

## Knowledge Base Article

`KnowledgeScreen` opens one fixture-backed article through `KnowledgeBaseArticleView`. It renders the article body with `SimpleMarkdownRenderer` using compact text sizing.

The screen shows an article in context rather than a list of filenames. The fixture supplies the article metadata and content, while the production Knowledge Base view supplies the article presentation. The screen ignores the product-screen props because its article composition does not vary by compact mode.

Source: [`knowledge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/knowledge.tsx)

## Logs and Log Details

`LogsScreen` demonstrates investigation of a selected log entry. It combines `LogsPageView`, `LogsTableView`, and `LogDrawer` with fixture data for entries, facets, search text, selected details, and a device.

The wide composition has two regions:

- A clipped, flexible table region showing the search result.
- A fixed-width dock region containing the open Log Details drawer.

The drawer is mounted through `AppLayoutDrawerContainerContext`, which keeps the portal inside the product picture instead of attaching it to the outer document. The drawer includes status, timestamp, log ID, source tool, device name, and a device card. Wide rendering hides table columns that are duplicated in the drawer or do not fit beside it. Compact rendering uses log cards and hides the drawer entirely.

Copy, quick-view, filtering, search, and close actions are deliberately inert. The visible selected state comes from the fixture rather than from user interaction.

Source: [`logs.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/logs.tsx)

## Policy Compliance

`PoliciesScreen` presents fleet-wide policy status using `PolicySummaryCards` and `PoliciesTable`. The fixture supplies both policy rows and the summary timestamp and counts.

Wide output shows the compliance counters above the policy grid and includes the data-table row count. Compact output removes the summary cards and row count, then switches the table to cards. Both versions use row links, but those links remain part of the visual production component rather than providing a real destination in the picture.

Source: [`policies.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/policies.tsx)

## Remote Desktop Support

`RemoteSessionScreen` shows a remote support session using `RemoteDesktopView`, `RemoteDesktopChatPanel`, and the local `RemoteDesktopPicture`.

The fixture supplies both the view model and a desktop scenario. `RemoteDesktopPicture` draws a Windows-like desktop surface with:

- Desktop shortcuts for Recycle Bin, Scans, and Chrome.
- A Printers & scanners window.
- Printer readiness and print-service status rows.
- A taskbar with Windows, search, application icons, network, volume, and clock information.

The picture is a deterministic stand-in for a live remote canvas. Wide output places the support chat beside it. Compact output hides chat and keeps the remote desktop as the primary subject. Fullscreen, settings, chat-toggle, and draft-preservation callbacks do not perform actions.

Sources: [`remote-session.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/remote-session.tsx), [`remote-desktop-picture.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/remote-desktop-picture.tsx)

## Script Execution History

`ScriptsScreen` combines a fixture-backed script picture with execution history. The wide view places a read-only code pane beside the execution table. The compact view removes the code pane and shows a short list of execution cards.

`ScriptCodePicture` reproduces the geometry of the production script editor without depending on CodeMirror. It displays:

- The script name.
- Schedule recurrence, time, and device count.
- Author, approver, and shell badge.
- A numbered code gutter.
- PowerShell token coloring for comments, keywords, strings, variables, commands, parameters, and numbers.

The wide execution table hides result, open, and initiator columns. The open execution renders its result as a sub-row beneath the relevant run. Compact output limits the rows and keeps device and status as the key facts. Fixture-derived script and execution data are rebuilt when the demo cast changes.

Source: [`scripts.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/scripts.tsx)

## Software Deployment

`SoftwareUpdateScreen` depicts a Chrome update delivered through WinGet to selected devices. It obtains a fixture from `buildSoftwareUpdateFixture`, derives the selected device rows, and supplies them to `SoftwareActionForm`.

The screen removes the title row, catalog search, extra form rows, and device heading so the frame starts at the package and reaches the selected devices. It uses an inline run-mode layout and a static package autocomplete that exposes the fixture's chosen package without performing a catalog query.

The device picker is configured in its `selected` tab with inert server callbacks. Compact output hides the organization column, while the selected count and total count remain consistent with the fixture.

Source: [`software-update.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/software-update.tsx)

## Ticket Board

`TicketsBoardScreen` renders the fixture-backed `Board` component. Wide output keeps all board columns available and initially folds `ON_HOLD` and `RESOLVED` so the open lanes carry the story without being cut by the frame.

Compact output removes the `ON_HOLD` column and leaves the remaining lanes available to the narrower picture. Board changes are connected to a no-op callback, so drag-and-drop behavior cannot mutate the demo state.

Source: [`tickets-board.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screens/tickets-board.tsx)

## Data and Dependency Flow

The screens are presentation adapters, not data-access services. Fixture builders create the data needed by production feature views, and the shared library supplies the rendering behavior.

```mermaid
sequenceDiagram
    participant Host as "Demo Host"
    participant Screen as "Screen Component"
    participant Cast as "Product Demo Cast"
    participant Fixture as "Fixture Builder"
    participant View as "Feature View"

    Host->>Screen: Render with compact preference
    Screen->>Cast: Read demo identity when required
    Screen->>Fixture: Build deterministic scenario
    Fixture-->>Screen: Return rows, details, and timestamps
    Screen->>View: Pass fixture data and inert callbacks
    View-->>Host: Render wide or compact product picture
```

## Responsiveness and Layout Principles

The module treats each rendered screen as a bounded picture, not as a scrollable application page. Layout decisions therefore prioritize the information that explains the workflow:

- Keep the primary entity visible, such as a device, ticket, log, policy, or script execution.
- Remove title rows when the surrounding product-demo composition already names the task.
- Hide columns that duplicate an adjacent detail panel or do not fit the frame.
- Prefer cards when a grid would place important columns beyond the visible edge.
- Hide secondary regions, such as remote chat, when the primary subject needs the available width.
- Preserve production feature components so typography, spacing, status treatments, and interaction affordances remain representative.

## Maintenance Guidance

When changing a screen, preserve the separation between scenario data and presentation policy:

1. Update or extend the relevant fixture builder for names, rows, timestamps, and relationships.
2. Keep production feature components responsible for domain presentation.
3. Keep screen-level callbacks inert unless the host explicitly requires an interactive demo.
4. Recheck both wide and compact layouts because each may use different columns, panels, or row layouts.
5. Keep source references pointed at the exact OpenFrame OSS Library revision used by the artifact.
6. Avoid adding navigation links to routes that are not part of the verified product-demo composition.

## Related Product-Demo Infrastructure

The surrounding product-demo infrastructure supplies the registry, screen keys, loading presentation, cast context, fixtures, and shared product-screen type. Those modules are outside the current module's core component set, so this document describes their role without creating unverified local documentation links.

- The product-demo registry maps screen keys to lazy screen loaders.
- Screen keys provide labels and validation for selectable demo screens.
- Loading definitions provide the visual loading state for each screen.
- The cast context supplies the organization and people used by fixture builders.
- Product-screen types define the shared view-props contract.

## Artifact and Delivery Context

This repository consumes `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded in the repository ecosystem facts. The Product Demo Screens module is therefore delivered as library code assembled by the frontend application rather than as a separately published artifact from this repository.
