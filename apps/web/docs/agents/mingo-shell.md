# Mingo-first shell (SaaS tenants)

> Not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Mingo-first Shell (SaaS tenants)".

### Mingo-first Shell (SaaS tenants)

A SaaS tenant's shell is Manhattan v2 (`components/manhattan-shell/`), with no flag: the chats on the left, the chat
column and the page in the middle, the sectioned navigation on the right (`SECTIONED_LAYOUT` in
`lib/navigation-config.tsx`; no Dashboard entry). An OSS tenant has no Mingo and keeps the dashboard shell (flat
sidebar, desktop header, onboarding). `AppShell` picks by `isSaasTenantMode()`, known before the first paint, so
nothing waits for a flag and no page shows a loader on the way.

A session lands on Mingo's home, Start Work (`/mingo`, `ManhattanStartWork`; `getLandingPath()` in `lib/app-mode.ts`: `/`, a
login, an authenticated `/auth`): the greeting, the hub's pinned commands ("What can you do?") and "Needs you", over the composer and its quick
actions. `/dashboard` redirects there.

Code left from the shell before it is still in the tree and not reached on a SaaS tenant: `MingoNewChat`, `MingoDashboard`,
the `manhattan ? … : …` branches' second halves, and the chat in `MingoComposerSheet` (mounted, never opened). Do not
build on it. A comment that says a chat opens "over the page" or "in the sheet" means the chat column.

- **Columns** (`workAreaModeOf`, `manhattan-centre-store.ts`): Mingo's home is the page alone; a chat's page is the chat
  column alone; any other page has the chat column beside it (the open chat, or Start Work when none is open), unless
  the user closed the chat or put one side full screen. From 800 to 911px (`compact`) it is one column and the sidebars
  are drawers; on a phone (below md) the page alone. The choice holds across pages, and a closed column survives a reload.
- **Drawers in `compact`** (`use-compact-drawers.ts`, CU-17tkuw6jczw): each top bar button opens its sidebar and closes it on
  the second click; the two replace each other, and opening either closes the notifications (the bell is in the chats' footer,
  so those open over the chats); ⌘K opens the chat search over the page with no drawer behind it. The sidebars own their open
  state and report it (`onOverlayOpenChange`): never set it from a click.
- **Routes**: `/mingo`, `/mingo/chat?id=`, `/mingo/archive`, `/mingo/memory` (flag
  `ai-mingo-conversation-memory-management`; off = not found), `/mingo/customization`, `/mingo/settings`, `/approvals`; on an OSS tenant each
  redirects (`useAppModeRedirect`, ROUTES.md "App-mode routes"). Open a chat only through
  `openMingoDialog(id)` (`components/notifications/open-mingo-dialog.ts`): in the chat column
  beside the page while the dock is mounted (no URL changes; the caller marks the notification read); from a chat's
  page, on a phone or with no dock, on its own page; a link to one is `mingoDialogLink(id)`. "Start
  a new chat", a prompt, a draft or an open goes through the launcher store
  (`mingo-launcher-store.ts`), which the dock drains; a draft fills the composer of the page it
  was raised on. With a chat open, the drain starts the new chat first and writes the draft once
  the dock shows no chat: the chat state runs in `MingoChatRunner` and reaches the dock a render
  late, and a draft written into the open chat's composer is dropped when the new chat replaces
  it (CU-17tkuw6ebka). A new chat goes home, except on a page with two columns: there it starts in the chat column
  (Start Work), the page kept and the chat about it (`showColumnForNewChat`, CU-17tkuw6dvzc). The commands beside the chats ("What can you do?":
  the new chat, Start Work, the history's ⋯) are the ones the hub marks `pinned` in its command catalog (the runtime's
  `commandsUrl`), under the label it gives them: the app knows none of them. `useMingoPinnedCommands` reads them and
  `startChip` starts one as a tap on any chip does, in a new chat. The server answers it as a turn, stored in the chat's
  history like any other. The quick actions it offers are edited in Product Hub, unless the organization wrote its own
  (`useOwnMingoQuickActions`).
  A screen laid out around the entry holds its place while the catalog is read.
- **Playbooks** (the hub's one format for a clickable prompt and a `/command`) are never listed here: the chips come from
  the hub's answer for the page's path and its open record (`OpenPageRecord`, the open view as a record link). A command
  that works on an OpenFrame record (`recordSource`) finds it here, through the `@` picker's own queries (the lib's
  `RecordPickerHostContext`): the record's name is never sent to the hub, and the one picked is attached to the message. Only a button that
  calls the app stays in code (`profile-quick-actions.ts`).
- **Links that open OpenFrame** (`https://hub.openframe.ai/open/ai/playbook?name=/command`, and the same action on the
  desktop app's scheme) are followed by ONE component, `AppLinks` (`app/components/app-links`, mounted by `AppShell`), in
  every shell: a playbook's command is written in a new chat's composer and never sent, a ticket or a device opens its
  page. `…/open/page/view?path=<the page's own address>` opens any page that shows something: `lib/app-links/linked-pages.ts`
  lists them, and its test fails for a page nobody sorted. One that starts something as it opens (Remote Shell), or is a
  form, stays out of it. The link waits (`lib/app-links/waiting-app-link.ts`: the `of_open` cookie in a browser, this app's storage in the
  shells) through sign-in, sign-up and the setup, for a day, and is cleared only once it was followed. A shell reads
  nothing in it: the shared parser (`app-links` in the core library) refuses anything that is not one command, since any
  website can launch one. One clicked inside the app is followed in place (`followInPlace`, in the chat runtime's
  `navigate` / `openExternal`). A new action is one entry in the library's registry and one handler in `AppLinks`.
- **One chat state per session: `MingoChatProvider`** (`(app)/mingo/providers/`, mounted by
  `AppShell`) runs the dialog list, the open dialog, its live tail and the compaction
  watchers. A component that shows the chat calls `useMingoChatSurface()` (the state runs while one is
  mounted); a reader beside it calls `useMingoChat()`. Nothing else calls `useMingoUnifiedChatState()`:
  a second call is a second poll and a second live tail applying every chunk twice.
- **One `EmbeddableChat`: `MingoComposerDock`**, for the whole session, so the draft, context and uploads survive
  navigation. The composer sits at the foot of the chat column, or under the page while the page is alone. The dock
  portals the header and thread into the chat column's node, on the chat's own page too (the column takes the centre
  there once the page sets `threadReady`), and on a phone into the chat page's node (`useChatPageNodeStore`).
  `threadContainer` is a node or `null`, **never `undefined`**: that switches the chat back to its in-place layout
  and remounts the composer, draft and all. A new container is a new portal: the whole thread remounts and opens on
  its latest message. Nothing above the dock may clip or transform it (its menus open upwards). A chat capability
  goes into `useOpenframeChatProps()` (`mingo-shell/use-openframe-chat-props.ts`). While the
  page is alone the dock lies over its end (`dockFloats`, `manhattan-centre.tsx`): the page scrolls on under it and fades out
  over its height (the lib's `edgeFadeMask`, set by `AppLayout`), behind the dock's own ground (`DOCK_GROUND_CLASS`). A page that fills `<main>`'s height runs on under it by `--composer-dock-inset` and
  keeps its own scroll ends clear of it (the tickets board: `laneEndInset`).
- **Every message says which page it was sent from**: `currentPage` (kind, name, section) and, on a
  list, `currentList` (module, the filters and search in its URL), resolved from the URL at send time
  by `mingo/context/page-context.ts` (the page beside the chat; the page a chat page was opened from).
  A new page goes into its table, or it reaches Mingo as `OTHER` under its sidebar module's name.
  `PageKind` and `ListModule` are the ai-agent's closed enums and its input limits reject the whole
  message, so the resolver clips to `PAGE_CONTEXT_LIMITS`. The page is also the first chip of the
  composer's context strip (`mingo-shell/use-page-chip.tsx`), named as Mingo is told it (the entity on
  its page) and drawn as the "Continue …" chip is, in one row that scrolls sideways: a click asks for an
  overview of it in a new chat. A chat page's chip is the page it was opened from; a new chat on `/mingo` has none on a
  desktop.
  An entity page is ENTITY only with its record (the open view; the agent's ENTITY guidance promises a
  `<current_view>`), else OTHER under its module's name. The chat page sends the record of the page it was opened
  from: the open view carries the page it was set on (`ViewPage`, path + `?id=`), and `messagePageContext` finds it
  in the open or recent views, for the chat the tab came to the chat page with (`openerDialogId`) only; the chip
  names it and its × takes it out, as the send and the chip share that one helper.
- **A chat beside the page: the chat column.** A send, a history row or a notification on a page opens the chat in the
  column (`useComposerTarget` / `useComposerLauncherDrain` → `setChatView('split')`), and it stays there across navigation.
  A send from Mingo's home goes to the chat's page. The chat's header (`manhattanHeaderActions`) has "Full screen" or
  "Show side by side", and "Close chat": beside a page the page stays alone and the next send starts a new chat, on the chat's
  page it leads to Start Work. The page's header (`ManhattanPageHeader`) has "Full screen page" or "Show the chat beside
  the page", and "Close page". While the page is alone with a chat behind it, the composer's context strip starts
  with a "Continue …" chip; its × lets the chat go (`startNewChat`). The chat behind the pages survives a reload of the
  tab (`useChatBehindPage`, `sessionStorage`). `useMingoSheetStore` still keeps `lastPage`, `outsidePage`,
  `newChatPage` and the phone's `listOpen`.
- **A phone (below md) has no composer under its pages**: the dock hides there in CSS (`max-md:hidden`),
  still mounted, except on Mingo's home and the chat page, which are the chat already. A chat there is always
  its page (`/mingo/chat?id=`): a history row, a notification, a send from home and a launcher
  all go there (`useComposerTarget` / `useComposerLauncherDrain` with `phone`), and a draft goes home (where it
  waits for the new chat the same way). The top
  bar's Mingo button is on every page and toggles the chat list, a panel from the left (`useMingoPhoneChatsPanel`,
  `MingoPhoneChatList`; `listOpen`); the burger opens the navigation from the right, and one panel is out at a time. A
  new chat opened from the list (Mingo's home) and a chat started there are about the page it was opened over
  (`pageContextHref` with `newChatPage`: its chip, what is sent).
- **Onboarding is v2's (flag `onboarding-v2`)**: no Initial Setup card, no `/onboarding`
  entry. A session that owes its setup lands on the bare `/setup` wizard instead of
  `/mingo` (`OnboardingV2Redirect`, `holdsDashboard` keeps the home and the dock from showing until the answer: their
  skeleton for a user this device knows is past the setup, an empty screen for anyone else). `/` waits for the answer itself for a user this device does not know, and goes
  straight to `/setup` or `/mingo` (`useRootTarget`). "Start with Mingo" goes home, where the dock creates the
  tour's conversation and follows it. The dock runs `useMingoTour` UNDER
  `useComposerTarget`: its Getting Started block stays above the composer on every page
  while the tour's chat is open, except on home (`followsToChatPage`: home
  hands the chat to its page, and drawing the tall block there flashed it over Start Work for
  the moment the chat page takes to load), and a step chip opens its section with Mingo's answer in the
  chat column beside it (`onStepOpened`). "Reset Onboarding" is in the chat's ⋯ and on the profile card in
  Settings.
- **Mingo Memory** (`(app)/mingo/memory/`, the flag above): the page, a customer's Memory tab and Manage Memory in the
  chat's ⋯; off = none of them.
- **A person whose role has no Mingo** (RBAC, no `MINGO_VIEW`; the chat backend refuses every chat, approval and model
  request of theirs) gets the shell without the chat: no dock, no chat column, the left sidebar as its 56px rail with
  "Start Work" (in the navigation on a phone), page headers with breadcrumbs only, `/mingo` as the landing page.
  `/mingo/chat`, `/mingo/archive` and `/approvals` show "No access" (`AreaGate`). Two hooks in
  `app/hooks/use-mingo-access.ts` say which, and a new Mingo part uses one of them:
  - **a request to `/chat/graphql` that is Mingo's waits for `useMingoAccess() === 'shown'`**, never for "not hidden":
    a request sent while `/me` is read is refused;
  - **an entry into the chat (a button, a column, a hint in a text) is left out while `useMingoHidden()`**, not disabled:
    it is also true while `/me` is read again on a device whose last answer had no Mingo, so nothing flashes.

  The server's HTML has the chat for everyone, so a `<head>` script marks `<html data-no-mingo>` from that kept answer
  (`lib/no-mingo-seed.ts`) and `globals.css` keeps the chat's parts off the first paint: a new part drawn by the shell or
  by Start Work takes `MINGO_PART_CLASS`. The kept answer is never a permission. `locked` (the paywall) is another state:
  there the chat is drawn, disabled.
- **Where the UI lives**: the columns, sidebars, headers and breadcrumbs in `components/manhattan-shell/`; the dock, chat
  history, account popover, phone list and page chip in `components/mingo-shell/`; Start Work in `(app)/mingo/home/`; Needs
  approval in `(app)/approvals/` and `components/approvals/`.
