# Core Components

## Purpose

The Core Components module is the application-level composition layer for OpenFrame's web shell. It combines shared visual primitives from `@flamingo-stack/openframe-frontend-core` with OpenFrame-specific state, routing, authentication, onboarding, subscription, notification, device, table, and Mingo chat behavior.

The module is not a single widget. It is the boundary where reusable library controls become product behavior. Its components are used by pages and shell providers to:

- keep authentication and biometric recovery safe and accessible;
- arrange the responsive Mingo and page work areas;
- keep a single chat composer mounted while its DOM host moves;
- coordinate chat sheets, chat pages, mobile drawers, and navigation;
- expose approval and notification counts in navigation;
- provide consistent dialogs, loading states, table cells, filters, and row actions;
- enforce subscription locking without remounting the application shell; and
- provide shared domain presentation for devices, customers, CVEs, tags, notes, and operating systems.

The module runs in the Next.js web application and relies on Zustand for local cross-component state, Relay and React Query for data access, and the published OpenFrame frontend core package for base UI, navigation, chat, feature, hook, and utility primitives.

## Architecture Overview

The module has four cooperating layers:

1. **Shell orchestration** — Manhattan work-area layout, Mingo routing, composer placement, sidebar controls, and mobile navigation.
2. **Session and access control** — biometric unlock, subscription resolution, lock-screen actions, super-user context, onboarding reset flows, and analytics loading.
3. **Shared data presentation** — loading-aware cells, tables, filters, device pickers, tags, notes, severity labels, and responsive actions.
4. **Streaming and asynchronous coordination** — Mingo compaction watchers, approval counts, unread notification hydration, Relay query islands, coordinated reveal, and stale-cursor recovery.

```mermaid
flowchart TD
    AppShell["Application Shell"] --> Access["Session And Access Control"]
    AppShell --> Manhattan["Manhattan Work Area"]
    AppShell --> Navigation["Navigation And Mingo Shell"]
    AppShell --> Shared["Shared Presentation"]
    AppShell --> Async["Async Coordination"]
    Access --> Relay["Relay And API Clients"]
    Manhattan --> Chat["Mingo Chat Runtime"]
    Navigation --> Chat
    Shared --> CoreLib["OpenFrame Frontend Core"]
    Async --> Relay
    Async --> Nats["NATS Live Tail"]
```

## Runtime Data Flow

A typical authenticated page is rendered inside the subscription guard and shell. The shell remains mounted while status and count hydrators resolve. The active route is classified for the dock, and the Manhattan centre chooses whether the page, chat, or both are visible. Shared panels then read data through Relay or API clients while preserving their loading geometry.

```mermaid
sequenceDiagram
    participant Browser
    participant Shell as "Application Shell"
    participant Guard as "Subscription Guard"
    participant Centre as "Manhattan Centre"
    participant Chat as "Mingo Runtime"
    participant Page as "Feature Page"
    participant Data as "Relay Or API"

    Browser->>Shell: Start application
    Shell->>Guard: Mount fixed shell tree
    Guard->>Data: Resolve subscription status
    Guard-->>Shell: Publish access state and network gate
    Shell->>Centre: Classify route and viewport
    Centre->>Chat: Select chat column or page column
    Centre->>Page: Render page slots
    Page->>Data: Read feature data
    Data-->>Page: Resolve data or loading state
    Chat-->>Centre: Publish active conversation and thread state
    Centre-->>Browser: Show page, chat, or split work area
```

## Shell Orchestration

### Manhattan Work Area

The Manhattan components implement the responsive two-column shell described by the `ManhattanCentreStore`, `ManhattanCentreSlots`, `ComposerHostStore`, and `ManhattanSqueeze` contracts.

- `ManhattanCentreStore` stores the chat view (`split`, `full`, or `hidden`), the chat thread portal node, compact-mode state, restored conversation state, the effective work-area mode, and page-link requests.
- `workAreaModeOf` translates the route, conversation presence, viewport, subscription availability, and chat-page readiness into the requested `AppLayoutWorkAreaMode`.
- `effectiveModeOf` accounts for a work area that cannot satisfy a requested split and reports the page-only mode.
- `ManhattanCentreSlots` is the adapter passed to the application layout. It supplies the chat column, page header, composer wrapper, visibility state, and shown-mode callback.
- `ManhattanCentre` owns route transitions, chat restoration, page headers, compact behavior, linked-page navigation, Start Work mounting, and the transition between page and chat columns.
- `ComposerHostStore` owns one physical composer host. `ManhattanComposerPortal` renders the composer once, while `ManhattanComposerSlot` moves the host DOM node between the page dock and chat column without remounting the React tree.
- `ManhattanSqueeze` and `squeezeOf` classify the viewport. At the tablet breakpoint the sidebars become drawers and the centre becomes one column; wider windows preserve the two-column shell.

This separation prevents a draft, staged context, or upload from being lost when the composer changes location. It also keeps server markup and first paint aligned with the eventual responsive layout.

Source: [Manhattan centre store](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/manhattan-shell/manhattan-centre-store.ts), [Manhattan centre](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/manhattan-shell/manhattan-centre.tsx), [composer host](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/manhattan-shell/manhattan-composer-host.tsx), and [Manhattan squeeze](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/manhattan-shell/use-manhattan-squeeze.ts).

### Mingo Route And Composer Coordination

`DockView` and the route helpers in `mingo-dock-route.ts` classify routes as `home`, `chat`, `full-width`, or `page`. The classification controls composer copy, context-memory visibility, width, quick actions, and whether the composer floats above page content.

`ComposerTarget` defines the session's chat-selection rules:

- Mingo home represents a new conversation.
- Other pages continue the selected conversation.
- A send from a page opens a conversation sheet, or navigates to the chat page on a phone.
- A chat created asynchronously is followed only after its committed identifier is observed.
- Sends from the chat page stay on that page.

`ComposerLauncherDrainOptions` and `useComposerLauncherDrain` consume requests from incident, help-center, onboarding, and other launchers. They support drafts, prompts, intent conversations, existing-chat opens, and the “What to ask Mingo?” route without sending duplicate requests during navigation.

`MingoSheetStore` coordinates the conversation sheet and mobile chat list. It persists sheet height in local storage and per-tab navigation targets in session storage. `isSheetUp` and `isListUp` make navigation transitions visually continuous by raising the overlay before the destination page has fully settled.

Sources: [dock route](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mingo-dock-route.ts), [composer target](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/use-composer-target.ts), [launcher drain](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/use-composer-launcher-drain.ts), and [Mingo sheet store](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mingo-sheet-store.ts).

### Sidebar And Mobile State

The Mingo shell uses small stores and focused view components rather than putting all navigation behavior into the layout:

- `HistorySearchStore` opens and closes the chat-history search field for keyboard shortcuts, Escape, and blur behavior.
- `MobileMenuStore` controls the phone burger drawer and exposes `closeMobileMenu` for actions that do not necessarily change the URL.
- `MingoSidebarRowsProps` supplies Dashboard and Needs Approval rows, including active state and the pending-approval badge.
- `MingoSidebarControlsProps` places the time tracker and notification bell in the desktop sidebar only, avoiding duplicate popovers on phones.
- `MingoAccountPopoverProps` defines account identity, support-reply counts, settings, help-center navigation, lock behavior, and logout actions.
- `MingoDockQuickActionsProps` keeps quick-action chips aligned with the composer and preserves the dock height while chips load.
- `SidebarUpdateButtonProps` exposes a desktop-shell update that can reopen its update modal after dismissal.

Sources: [sidebar controls](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mingo-sidebar-controls.tsx), [sidebar rows](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mingo-sidebar-rows.tsx), [mobile menu store](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mobile-menu-store.ts), [account popover](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/mingo-account-popover.tsx), and [sidebar update button](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/sidebar-update-button.tsx).

## Session, Access, And Platform Behavior

### Biometric Unlock

`BiometricUnlockGateProps` describes the native-shell cold-start lock screen. `BiometricUnlockGate` moves focus to its heading, discovers the platform's biometric label, retries token hydration through `retryTokenHydration`, and provides a controlled escape to another login method. It deliberately does not clear tokens during retry and disables both actions while hand-off is in progress.

Source: [biometric unlock gate](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/biometric-unlock-gate.tsx).

### Subscription Guard And Lock Screens

`SubscriptionLockState` is the access contract shared by the shell and lock-screen surfaces. `SubscriptionGuard` resolves billing status in a hydrator instead of suspending the shell. This avoids mounting the navigation and chrome twice during a cold start. It also publishes the result to the subscription network gate:

- unresolved status parks automatic query traffic;
- locking statuses keep automatic queries parked;
- mutations remain available for deliberate recovery actions; and
- the guard does not redirect, allowing the shell to synchronously swap its content branch.

The lock-screen components provide role-safe recovery:

- `PaywallCopy` and `PaywallHeaderProps` describe plan-picker copy and loading-aware fleet messaging.
- `BillingDeadlineNoticeProps` presents payment-overdue and account-suspended deadlines without making the notice mandatory to render.
- `LockScreenActionsProps` centralizes logout, account deletion, support, and re-check actions.
- `WorkspaceInactiveScreenProps` provides the purchase-free inactive-workspace surface used by native builds and users without billing access.

The separation between `subscription-status.ts` consumers and `subscription-lock-copy.ts` keeps payment-specific copy out of native bundles.

Sources: [subscription guard](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/subscription-lock/subscription-guard.tsx), [lock-screen actions](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/subscription-lock/lock-screen-actions.ts), [paywall header](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/subscription-lock/paywall-header.tsx), [billing deadline notice](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/subscription-lock/billing-deadline-notice.tsx), and [inactive workspace screen](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/subscription-lock/workspace-inactive-screen.tsx).

### Onboarding, Analytics, And Tenant Context

`ResetOnboardingDialogProps` and `ResetInitialSetupDialogProps` expose controlled confirmation flows. The former resets the user's Get Started tour; the latter resets tenant Initial Setup and optionally returns the user to the wizard. `useCanResetOnboarding` determines whether a reset is meaningful from loaded onboarding progress.

`GoogleTagManagerProps` loads the configured tag container only in the web application. It initializes `dataLayer`, uses `afterInteractive`, avoids desktop-shell injection, and optionally renders the no-script fallback without causing static-export hydration mismatches.

`SuperUserBannerBoundary` and its related banner components resolve the tenant bound to the current request, derive its environment label, and preserve the banner's geometry if the lookup fails. The banner is mounted only after the authenticated user is known to be a super user.

Sources: [onboarding shortcuts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/dev-onboarding-shortcuts.tsx), [reset onboarding](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/reset-onboarding-dialog.tsx), [Google Tag Manager](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/google-tag-manager.tsx), and [super-user banner](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/super-user-banner.tsx).

## Mingo Streaming And Navigation State

### Chat Page And History Stores

`ChatPageNodeStore` is the bridge between the chat page and the dock. It publishes the thread portal node, whether the lazy chat module has mounted, and whether the selected conversation is ready. The page remains on its skeleton until `threadReady`, preventing multiple competing chat placeholders.

`HistorySearchStore` is intentionally minimal: the shell owns the keyboard shortcut and the history section owns the field rendering. Keeping the state outside the history component lets the desktop shell and phone drawer share the same behavior.

### Compaction Watchers

`CompactDialogPayload` models the GraphQL mutation response used by `MingoCompactionWatchers`. The watcher:

1. reads the latest persisted or in-memory stream sequence;
2. starts a live NATS tail after that sequence;
3. sends the compaction mutation only once the consumer is subscribed;
4. waits for `CONTEXT_COMPACTION_START`, then accepts `CONTEXT_COMPACTION_END`, `ERROR`, and `MESSAGE_END` as the terminal protocol;
5. shows progress and result toasts; and
6. settles on bounded start and completion timeouts.

This ordering prevents both replaying an earlier compaction and missing the current compaction when the mutation races consumer creation.

Source: [Mingo compaction watchers](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-compaction-watchers.tsx).

### Approval And Notification Hydration

`PendingApprovalCountState` combines server counts for Mingo approval dialogs and Tech Required tickets. The count is gated by subscription access, chat availability, and SaaS mode. Query keys match the full approval lists, so decisions and live refresh signals invalidate the badge without maintaining a second local count.

`UnreadCountsHydratorProps` loads category counts into Relay and lifts only known, positive schema-enum categories to the application shell. Future enum values are ignored safely rather than being treated as counters the current build cannot render.

Sources: [pending approval count](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/mingo-shell/use-pending-approval-count.ts) and [unread counts hydrator](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/notifications/unread-counts-hydrator.tsx).

## Shared Interaction Primitives

### Confirmation, Loading, And Reveal

`ConfirmDialogProps` is the shared controlled confirmation contract. It maps destructive, warning, and default intents to core button variants, keeps the dialog open while a mutation is pending, and supports an optional content slot.

`LoadingParagraphProps`, `InfoCellProps`, and `TitleLinesProps` make loading geometry part of the component contract. They render the same semantic box in loading and loaded states, preserve labels, and avoid replacing a page's layout with unrelated generic skeletons.

`RevealContextValue` coordinates multiple independently suspending page sections. `RevealTogether` holds sections in their loading forms until all registered parts answer or the four-second cap expires. `useRevealPart`, `useRevealWait`, and `useRevealHeld` let sections participate without turning the whole page into a loading scope.

`QueryIslandProps` is a Relay adapter for separately suspending parts that share one page query. Each island receives the same query and variables, allowing Relay to deduplicate the request while each section paints independently.

Sources: [confirm dialog](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/confirm-dialog.tsx), [loading paragraph](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/loading-paragraph.tsx), [info cell](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/info-cell.tsx), [title lines](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/title-lines.tsx), [reveal together](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/reveal-together.tsx), and [query island](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/query-island.tsx).

### Domain Cells And Small Controls

The shared presentation components normalize recurring records into accessible, loading-aware controls:

- `CustomerInfoCellProps` combines a customer logo, empty state, and customer route link.
- `DeviceGridCellProps` renders a device icon, stable name, and truncatable detail in a grid cell.
- `CveSeverityTagProps` and `CveSeverityPresentation` resolve a stated severity or CVSS-derived band into a consistent label and color.
- `DateColumnHeaderProps` and `TableDateFilter` provide a full-cell date sort and range trigger with accessible action text.
- `GridRowActionButtonProps` provides inert loading actions and prevents row navigation from firing underneath a button.
- `OrgAvatarProps` renders authenticated organization imagery with initials fallback.
- `OsPlatformSelectorProps` and `PlatformSelectorOption` map platform identifiers to icons, labels, disabled states, and badges.
- `PolicyValueCardProps` displays inherited or explicit policy values with stable loading geometry.
- `ResponsiveActionButtonProps` renders a labeled desktop action and an icon-only mobile action without an SSR breakpoint flash.
- `SearchToolbarProps` supplies a sticky search row with optional mobile actions.
- `OnboardingGuide` maps supported empty states to verified in-app guide slugs.

Sources: [customer info cell](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/customer-info-cell.tsx), [device grid cell](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/device-grid-cell.tsx), [CVE severity](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/cve/cve-severity.ts), [CVE severity tag](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/cve/cve-severity-tag.tsx), [date column header](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/date-column-header.tsx), [OS selector](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/os-platform-selector.tsx), and [search toolbar](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/search-toolbar.tsx).

### Notes And Ticket Customer Selection

`NoteItem` is the normalized notes model used by `NotesSection`. The section owns add and edit drafts, keyboard cancellation, loading behavior, and delete confirmation, while the host owns persistence callbacks.

`TicketCustomerSeed` and `useTicketCustomerSelection` coordinate two dependent autocomplete fields. Selecting a customer narrows tickets and clears a mismatched ticket; selecting a ticket derives and locks its organization; clearing a derived ticket releases the customer unless the customer was explicitly fixed.

Sources: [notes section](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/notes-section.tsx) and [ticket customer selection](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/use-ticket-customer-selection.ts).

## Tables, Pagination, And Device Assignment

### Table Layout Contracts

`SharedColumnMeta` and `TableSkeletonColumn` centralize layout-affecting metadata. The same column declaration drives loaded and loading forms, including widths, breakpoints, alignment, sorting, and date-filter header persistence. `liveColumnMeta` merges shared metadata with column-specific behavior.

`TableLayoutScopeValue`, `TableLayoutScopeProps`, and `TableGridProps` let a page choose cards or grid once. Descendant tables inherit the decision and, for a page-level list, can use a fill-height grid viewport. `table-grid-flag.fixtures.ts` supplies stable browser API stubs and selectors for tests.

`InfiniteScroll`, `NO_NEXT_PAGE`, and `NO_ITEMS` are inert loading contracts. They ensure loading tables do not attempt pagination before data exists.

`StaleCursorBoundaryProps` and `StaleCursorBoundaryState` distinguish a refused cursor from transport or authorization failures. A stale cursor is dropped and the first page is read; unrelated errors continue to the content error boundary with retry behavior.

Sources: [table column layout](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/table-column-layout.ts), [table layout scope](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/table-layout-scope.tsx), [stale cursor boundary](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/stale-cursor-boundary.tsx), and [table fixtures](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/table-grid-flag.fixtures.ts).

### Device Panels And Assignment Pickers

`DevicesPanelProps` is the main reusable device-list contract. It supports standalone and embedded contexts, locked filters, trash views, V1 and V2 tenant-management paths, table or card layouts, URL-backed search and pagination, directory facets, empty states, and post-action refresh. The panel keeps the current rows visible and dimmed during deferred variable changes rather than replacing them with a page skeleton.

`DevicesPanelPropsV1` is the compatibility contract for the legacy tenant-management path. The public panel chooses V2 or V1 from the feature gate while preserving the same host-facing behavior.

The server assignment picker is split into data and mutation contracts:

- `PickerEdge`, `PickerConnection`, and `PickerHalf` describe the available and selected Relay connections.
- `AssignmentOwner` identifies the owner record and its connection keys.
- `ConnectionNarrowing` ensures Relay updates the exact filter and search variant displayed on screen.
- `ServerDevicePickerLists` converts both connections into picker rows and keeps them mounted together, so switching tabs does not lose search state.
- `assignmentUpdaters` applies the same idempotent delta to the optimistic and committed Relay layers, updating available flags, selected membership, filtered counts, and owner device counts.

Sources: [devices panel](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/devices-panel/devices-panel.tsx), [legacy devices panel](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/devices-panel/v1/devices-panel-v1.tsx), [assignment updaters](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/device-selector/assignment-updaters.ts), and [server device picker](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/device-selector/server-device-picker-lists.tsx).

### Row Navigation And Dialog State

`OpenRowTarget` and `openRowColumn` add a consistent open-in-new-tab action to both card and grid layouts. `QueryTableRow` normalizes query records for shared query tables. `RowDialog` keeps the selected row in the table owner so a row can be removed after a mutation without destroying the dialog before its close animation completes.

Source: [open row column](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/open-row-column.tsx), [query table row](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/queries-table/query-table-row.ts), and [row dialog](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/use-row-dialog.ts).

## Tags And Filter Presentation

`SelectableTag`, `TagFilterBarProps`, and `SelectableTagsRow` implement a one-line tag filter with measured chip widths, an overflow actions menu, loading placeholders, and selected-chip removal. `EntityTag`, `EntityTagPickerProps`, and `PickerFieldProps` extend this behavior to a tenant-wide, searchable, creatable vocabulary. New tags receive optimistic identifiers and are reconciled against the latest selection when the mutation completes.

`TagValueAutocompleteProps` provides a creatable multi-select for values belonging to one tag key. `Tag`, `TagEntry`, and `TagEntryWithId` define the shared tag data shapes used by filter and editor surfaces.

Sources: [tag filter bar](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/tag-filter-bar.tsx), [entity tag picker](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/tags/entity-tag-picker.tsx), [tag value autocomplete](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/tags/tag-value-autocomplete.tsx), and [tag types](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/tags/types.ts).

## Operational Invariants

When modifying this module, preserve these invariants:

- **Do not remount the composer** when changing between page, split, compact, and chat modes. Move its host node instead.
- **Do not suspend the application shell** for subscription status or shell counts. Keep the shell tree fixed and hydrate status beside it.
- **Do not bypass subscription gating for background queries.** Use the guard context and explicit skip metadata only for the guard's own query or lock-safe tenant context.
- **Keep loading and loaded geometry identical.** Prefer one component with a loading scope over separate loading markup.
- **Keep URL and query state aligned.** Defer query variables during transitions, preserve current rows, and reset stale cursors only when the server has rejected them.
- **Update the exact Relay connection narrowing.** Filter and search arguments form part of the connection identity.
- **Treat optimistic assignment updates as idempotent deltas.** Apply the same updater to optimistic and committed layers.
- **Keep mobile and desktop controls single-instanced where popovers are shared.** The sidebar ownership flags exist to prevent duplicate panels.
- **Use product route helpers rather than inventing paths.** Mingo and help-center destinations are built through the existing `routes` module.
- **Keep native lock surfaces purchase-free.** Payment-specific copy belongs only to the web paywall path.

## Testing Guidance

The module's fixture components provide a testable surface without requiring a browser implementation of every layout API:

- `LoadedLiveTable`, `LoadingLiveTable`, `FIXTURE_COLUMNS`, and `SentinelObserver` exercise loaded, loading, and infinite-scroll table states.
- `mount` and `unmountAll` provide a small React DOM harness for tests that do not use a testing library.
- `setTableGridFlag`, `gridColumns`, `loadingHeaderCells`, `gridColumnLines`, and `handBuiltStacks` verify the table-grid contract.
- ResizeObserver, IntersectionObserver, and matchMedia are stubbed for jsdom.
- The most important behavioral tests should cover composer identity across portal moves, mobile versus desktop route classification, subscription lock transitions, stale-cursor recovery, assignment updater idempotency, optimistic tag reconciliation, and loading geometry.

Source: [live table fixtures](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/components/shared/live-table.fixtures.tsx).

## Dependencies And Ownership

Core Components is an application module rather than a published package. It consumes the published `@flamingo-stack/openframe-frontend-core` package at the pinned preview version recorded by the repository ecosystem metadata, and it also uses the NATS Rust client indirectly through the application's live-tail integration. The application publishes `openframe_console` as its native-console artifact.

The OpenFrame frontend core package supplies base UI and feature primitives such as buttons, modals, navigation, chat, data tables, loading scopes, icons, platform types, and utility functions. This module supplies the product-specific wiring: route semantics, stores, domain contracts, GraphQL/API integration, lock behavior, and shell composition.

For changes that cross the package boundary, keep the library responsibilities generic and keep tenant, route, subscription, and OpenFrame-specific policy in this module. This preserves reuse while ensuring that product behavior remains discoverable in the application source.
