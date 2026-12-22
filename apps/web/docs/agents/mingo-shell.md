# Mingo-first shell (SaaS tenants)

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Mingo-first Shell (SaaS tenants)".

### Mingo-first Shell (SaaS tenants)

A SaaS tenant lands on Mingo's home, a new chat (`getLandingPath()` in `lib/app-mode.ts`: `/`, a login, an
authenticated `/auth`; the dashboard is the sidebar's), which "New chat" (at the head of the sidebar's chat history) also
opens (`/mingo`: the greeting and a "What to ask Mingo?" button over the composer and its quick
actions; the history's ⋯ has it too), chats are pages, and the composer is docked under every page (not on a phone, below).
An OSS tenant has no Mingo and keeps the dashboard shell (flat sidebar, desktop header, onboarding).
There is no switch between the two: `AppShell` picks by `isSaasTenantMode()`, known before the first
paint, so nothing waits for a flag and no page shows a loader on the way.

- **Routes**: `/mingo`, `/mingo/chat?id=`, `/mingo/archive`, `/approvals`; on an OSS tenant each
  redirects (`useAppModeRedirect`, ROUTES.md "App-mode routes"). Open a chat only through
  `openMingoDialog(id)` (`components/notifications/open-mingo-dialog.ts`): over the page in the
  sheet while the dock is mounted (as the classic drawer did; the caller marks the notification
  read, no URL changes), else on its chat page; a link to one is `mingoDialogLink(id)`. "Start
  a new chat", a prompt, a draft or an open goes through the launcher store
  (`mingo-launcher-store.ts`), which the dock drains; a draft fills the composer of the page it
  was raised on. With a chat open, the drain starts the new chat first and writes the draft once
  the dock shows no chat: the chat state runs in `MingoChatRunner` and reaches the dock a render
  late, and a draft written into the open chat's composer is dropped when the new chat replaces
  it (CU-17tkuw6ebka). A new chat goes home, except on a page beside the Manhattan v2 chat column with
  two columns: there it starts in the column (Start Work), the page kept and the chat about it
  (`showColumnForNewChat`, CU-17tkuw6dvzc). "What to ask Mingo?" is the full chat at once (`routes.mingo.whatToAsk`,
  `/mingo/chat?view=what-to-ask`): a new chat on the chat page that sends the `/what-can-you-do`
  command, on every arrival (a reload included). The server answers it as a turn (a line of text and
  the chat's quick actions by group), stored in the chat's history like any other. The command is the
  hub's, never this app's: every entry (the new chat, Start Work, the history's ⋯) is shown only while
  the hub's command catalog lists it (the runtime's `commandsUrl`, read by `useWhatToAsk`) and under
  the label the hub gives it; the quick actions are edited in Product Hub (Chat config, Mingo, Groups).
  A screen laid out around the entry holds its place while the catalog is read.
- **Playbooks** (the hub's one format for a clickable prompt and a `/command`) are never listed here: the chips come from
  the hub's answer for the page's path and its open record (`OpenPageRecord`, the open view as a record link). A command
  that works on an OpenFrame record (`recordSource`) finds it here (`openFrameRecordSearch`, the `@` pickers' own
  queries): the record's name is never sent to the hub, and the one picked is attached to the message. Only a button that
  calls the app stays in code (`profile-quick-actions.ts`).
- **`openframe-console://ai/playbook?name=/command …`** (the desktop shell, `playbook_link.rs`) writes the command in a new
  chat's composer and sends nothing (`useAiPlaybookLink`). The shell refuses anything that is not one command, since
  any website can launch the link.
- **One chat state per session: `MingoChatProvider`** (`(app)/mingo/providers/`, mounted by
  `AppShell`) runs the dialog list, the open dialog, its live tail and the compaction
  watchers. A component that shows the chat calls `useMingoChatSurface()` (the state runs while one is
  mounted); a reader beside it calls `useMingoChat()`. Nothing else calls `useMingoUnifiedChatState()`:
  a second call is a second poll and a second live tail applying every chunk twice.
- **One `EmbeddableChat`: `MingoComposerDock`**, under `<main>` for the whole session, so the draft,
  context and uploads survive navigation. The chat page publishes a node (`useChatPageNodeStore`) and
  the dock portals the header and thread into it: `threadContainer` is that node or `null`, **never
  `undefined`** — that switches the chat back to its in-place layout and remounts the composer, draft
  and all. A new container is a new portal: the whole thread remounts and opens on its latest message.
  So the Manhattan v2 shell on a desktop keeps the thread in its chat column on the chat page too (the
  column takes the centre there once the page sets `threadReady`), and only a phone's chat page holds
  it. Nothing above the dock may clip or transform it (its menus open upwards). A chat capability
  goes into `useOpenframeChatProps()` (`mingo-shell/use-openframe-chat-props.ts`). On a plain page the
  dock lies over the page's end (`dockViewOf(route).floats`): the page scrolls on under it and fades out to
  transparent over its height (the lib's shared preview fade, `previewFadeMask`, `FadePreview`'s mask), seen
  beside the composer. A page that fills `<main>`'s height runs on under it by `--composer-dock-inset` and
  keeps its own scroll ends clear of it (the tickets board: `laneEndInset`).
- **Every message says which page it was sent from**: `currentPage` (kind, name, section) and, on a
  list, `currentList` (module, the filters and search in its URL), resolved from the URL at send time
  by `mingo/context/page-context.ts` (the page under the sheet; the page a chat page was opened from).
  A new page goes into its table, or it reaches Mingo as `OTHER` under its sidebar module's name.
  `PageKind` and `ListModule` are the ai-agent's closed enums and its input limits reject the whole
  message, so the resolver clips to `PAGE_CONTEXT_LIMITS`. The page is also the first chip of the
  composer's context strip (`mingo-shell/use-page-chip.tsx`), named as Mingo is told it (the entity on
  its page) and drawn as the "Continue …" chip is, in one row that scrolls sideways: a click asks for an
  overview of it in the sheet. A chat page's chip is the page it was opened from; a desktop's new chat has none.
  An entity page is ENTITY only with its record (the open view; the agent's ENTITY guidance promises a
  `<current_view>`), else OTHER under its module's name. The chat page sends the record of the page it was opened
  from: the open view carries the page it was set on (`ViewPage`, path + `?id=`), and `messagePageContext` finds it
  in the open or recent views, for the chat the tab came to the chat page with (`openerDialogId`) only; the chip
  names it and its × takes it out, as the send and the chip share that one helper.
- **A chat over the page: the sheet** (`MingoComposerSheet`, `AppLayout`'s `composerSheet`). Every
  chat opens there first: on every page but the chat page, home included, a send, a history row
  or a notification opens the chat over the page instead of leaving it (`useComposerTarget` /
  `useComposerLauncherDrain` → `useMingoSheetStore.show`); only the Getting Started tour's chat
  goes to its page. The dock portals the thread into the sheet's node. Closing it on home
  makes home a new chat again. It closes on its ×, the scrim, Esc and any navigation, leaving a "Continue …"
  chip at the start of the composer's context strip; the chip's × lets the chat go
  (`startNewChat`), so the next send from the page starts a new one. "Open as full chat" goes to the chat page,
  and every chat page's header offers "Back to page": the chat in the sheet over the last other page this
  tab was on (`lastPage`, `sessionStorage`), or over home when there is none, where its sends continue it
  until the sheet closes; its × ("Close chat") goes to that page without the sheet, the chat left behind it. The chat behind the pages survives a
  reload of the tab (`useChatBehindPage`, `sessionStorage`); the sheet's height is a per-viewer
  `localStorage` convenience.
- **A phone (below md) has no composer under its pages**: the dock hides there in CSS (`max-md:hidden`),
  still mounted, except on Mingo's home and the chat page, which are the chat already. A chat there is always
  its page (`/mingo/chat?id=`), never the sheet: a history row, a notification, a send from home and a launcher
  all go there (`useComposerTarget` / `useComposerLauncherDrain` with `phone`), and a draft goes home (where it
  waits for the new chat the same way). The top
  bar's Mingo button is on every page: with Mingo closed it opens the chat list over the page in the sheet
  (`MingoPhoneChatList`, the lib's `MingoHistoryRail`: Start New Chat, My / All Chats, the chats, as the classic
  drawer opened; `listOpen`), and with Mingo open (the list, home, a chat page) it is the ×, back to the last page
  outside Mingo (`outsidePage`) or the dashboard. So a chat's own header draws no actions there. A new chat
  opened from the list (Mingo's home) and a chat started there are about that page (`pageContextHref` with
  `newChatPage`: its chip, what is sent), and the home offers "Back" to it, with the list open over it again
  (`showListAfterNavigation`). The sheet hides
  the page's `PageActions` bar (the lib's `ComposerSheet` covers it), and `AppLayout` pads `<main>` by its height.
- **Onboarding is v2's (flag `onboarding-v2`)**: no Initial Setup card, no `/onboarding`
  entry. A session that owes its setup lands on the bare `/setup` wizard instead of
  `/mingo` (`OnboardingV2Redirect`, `holdsDashboard` keeps the home and the dock from showing until the answer: their
  skeleton for a user this device knows is past the setup, an empty screen for anyone else). `/` waits for the answer itself for a user this device does not know, and goes
  straight to `/setup` or `/mingo` (`useRootTarget`). "Start with Mingo" goes home, where the dock creates the
  tour's conversation and follows it. The dock runs `useMingoTour` UNDER
  `useComposerTarget`: its Getting Started block stays above the composer on every page
  while the tour's chat is open, except on home with the sheet down (`followsToChatPage`: home
  hands the chat to its page, and drawing the tall block there flashed it over Start Work for
  the moment the chat page takes to load), and a step chip opens its section with Mingo's answer in the
  sheet over it (`onStepOpened`). "Reset Onboarding" is in the chat's ⋯; the dashboard shows the intro
  banner above its sections.
- **New shell UI lives in `src/app/components/mingo-shell/`** (chrome, dock, sidebar rows and
  history, account popover); Mingo's home and the dashboard in `(app)/mingo/home/`, Needs approval in `(app)/approvals/`
  and `components/approvals/`.
