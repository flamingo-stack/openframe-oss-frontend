# Breadcrumbs

> Not loaded automatically. Short paths as the `apps/web/CLAUDE.md` table writes them: `lib/` is `src/lib/`, every
> other one is under `src/app/`. Read it before you add, move or rename a page, change a page's levels, or touch
> `components/manhattan-shell/page-crumbs.ts` or `components/shared/customer-origin.ts`.
>
> Sections: "How a trail is built", "A page is its path and `?id=`", "A crumb's click", "Leaving a page from its own content", "The lists",
> "Adding, moving or renaming a page", "What guards each list".

A page has breadcrumbs and no back button (CU-17tkuw6hyv9): `breadcrumbs` on its `PageLayout` or `TitleBlock`, never a
`backButton`, a hand-made Back or `StepBackButton` (that one is for a step inside a window, such as a booking's form;
the lint rule `flamingo/no-page-back` says so).

Breadcrumbs are built from the URL and the browser's history, and from five lists kept by hand outside
`routes.ts`. Most of the lists are built from `routes.*`, so a renamed path follows by itself. A new or moved page is
different: it is in a list only if someone puts it there. Type-check and most tests stay green when a page is
missing from one, and the page silently loses a crumb.

## How a trail is built

A page's header reads `<first crumb> / <levels> / <title>`.

- **First crumb**: `sectionOf(pathname, search, navigation)` in `page-crumbs.ts`. It is the page's module in the
  navigation, by the module's longest matching `prefixes` (`lib/navigation-config.tsx`). Manhattan v2's sectioned
  navigation also reads `?tab=` (`navModuleAt`: a `?tab=` view is its tab's module). The OSS shell's flat sidebar
  (`navModuleOf`) reads the path alone. A page no module covers takes its title from `PAGES_OUTSIDE_NAV`. A page can
  name another section instead with `useColumnParents(levels, { section })` (a customer's Trash names Customers,
  `(app)/devices/trash/customer-trash-crumbs.tsx`).
- **Levels**: the page's own `breadcrumbs={[...]}`, each `{ label, href, loading?, onClick? }`. An empty list is a page
  right under its section ("Settings / Webhooks"); no `breadcrumbs` at all is a section's main page. Levels read deeper
  in the page come from the lib's `useColumnParents([...])`, with `breadcrumbs={[]}` on the title: name them in one of
  the two, never in both (the lib logs an error). A device or ticket gets its customer as a level only when it
  was opened over that customer's page (`customerColumnParents` + `useCustomerOrigin`, `components/shared/`).
  Every Help Center page takes its levels from one table, `HELP_CENTER_LEVELS` (`(app)/help-center/levels.ts`): a page
  added to `routes.helpCenter` does not compile until it is there.
- **Title**: the page's own `PageLayout` title, read by the centre (`PageTrailSlot`).
- **Where it is drawn**: Manhattan v2's page header (`ManhattanPageHeader`, `pageCrumbsOf`). A section's main page
  shows its section's name alone, except Mingo's Customization and Settings, which start at Mingo
  ("Mingo / Settings", `PAGES_IN_A_GROUP`). A chat's page draws no header. Start Work shows its title alone. The OSS shell
  shows a crumb row above the page's title (`OssPageCrumbs`, `pageTrailOf`, flat navigation).

## A page is its path and `?id=`

`pageOf` (the lib's `utils`) names a history entry's page by its path and its `?id=`, and nothing else. Two
entries with the same path and `id` are one page, whatever their search, filters, paging or `?tab=`. Back, a crumb's
click and the customer walk all compare pages this way, so:

- A record's page takes its record in `?id=` (`useRequiredIdParam`). A record named by another param reads as one
  page for every record: Back skips from one to the next.
- A record's sub-page (a device's Remote Shell, `/devices/details/remote-shell?id=`) counts as the record's own in the
  customer walk (`customerBehind`): its path starts with the record's, and its `id` is the same.

## A crumb's click

`crumbClick` (the lib's `components/navigation`, the one rule of every site), for every crumb without its own `onClick`:

1. The page's `onLeave` runs first (`useColumnParents([], { onLeave })`): a remote session to end, or unsaved changes to
   ask about. Answering `false`, or a promise of it, keeps the user on the page (Settings / Roles).
2. If this page was opened over the crumb's page (`stepsBackToCrumb`: the nearest entry that shows another page, with
   the crumb's path and every param of the crumb's link), the click opens that entry's URL. The list comes back with
   its search, filters and page. Pages under the same crumb in between are passed: an event opened from another event.
3. Otherwise the link opens.

Either way it is a new history entry, so the browser's Back returns to the page the user left (CU-17tkuw6gtya). The
one exception is a page that connects to a device as it opens (`SESSION_PATHS`): its crumb goes back in history
(`history.go(-n)`), so Back does not open the session again.

A level that is also shown on other pages names them with `shownAt`: the audit event's "Audit log"
(`AUDIT_EVENT_LEVELS`) is on Logs, a device's Activity, a recording and an incident's Timeline (`isAuditListPage`), and
the crumb opens whichever the event was opened from. Never write a click of its own for that.

## Leaving a page from its own content

Cancel, a save, a page whose record was just deleted, a session that ended: all leave by the lib's one rule,
`leavePage(router, to)` (`useLeavePage(to)` as a handler; `components/navigation`). It goes back to the nearest entry
that shows another page, past the entries this page added for itself (a paged table's pages), so the browser's Back does
not open this page again. With nothing behind, or no Navigation API, `to` takes the page's place. A control that names
its page ("Back to Device Details") passes `{ exactly: true }`: any other page behind is not it.

A browser without the Navigation API (Safari and iOS before 26.2, Firefox before 147) gets the plain behaviour: a
crumb opens its link, Cancel opens the page's fallback, and a record keeps its customer level.

## The lists

| List | File | What it controls | Update it when |
|---|---|---|---|
| Module `prefixes` (and `match`) | `lib/navigation-config.tsx` | The first crumb (the module), and the sidebar's active entry | A page is added under a path no module covers, or a module's pages move |
| `PAGES_OUTSIDE_NAV` | `components/manhattan-shell/page-crumbs.ts` | The first crumb of a page the navigation has no entry for (Memory, Customization, Settings, Chat Archive, Needs approval, Notifications) | Such a page is added or moved |
| `CUSTOMER_PAGES` | `components/shared/customer-origin.ts` | Which pages are one customer's, and the param that names it: a device or ticket opened over one shows the customer as a level | A page of one customer's is added (not a tab: a tab is a param of the customer's page), or its customer param changes |
| `SESSION_PATHS` | `components/manhattan-shell/page-crumbs.ts` | The pages whose crumb goes back in history instead of opening a new entry | A page that opens a remote session as it opens is added or moved |
| `AUDIT_LIST_PAGES` | `(app)/logs-page/audit/lib/audit-event-fields.ts` | Where an audit event's "Audit log" crumb returns to (path and the `?tab=` it needs) | A page that renders an audit list is added or moved |

The page test's exceptions, `PAGES_WITHOUT_SECTION` (`components/manhattan-shell/page-sections.test.ts`), list the
pages that draw no trail on purpose, each with its reason.

`PAGES_OUTSIDE_NAV`, `CUSTOMER_PAGES`, `SESSION_PATHS` and `AUDIT_LIST_PAGES` are built from `routes.*`, so a renamed
path follows by itself. The module prefixes are literal strings. `CUSTOMER_PAGES` names its params through
`TRASH_CUSTOMER_PARAM` and `GROUP_CUSTOMER_PARAM` (`lib/routes.ts`). The builders write them and the pages read them,
so a rename changes them all or fails type-check. The customer's own page names it by `?id=`.

## Adding, moving or renaming a page

**A new page:**

1. Add its `routes.ts` entry first (`src/lib/ROUTES.md`, item 1).
2. Give it a first crumb. A path under a module's prefix has one. Otherwise add a prefix in `navigation-config.tsx`,
   or an entry in `PAGES_OUTSIDE_NAV`. A page that draws no trail goes on `PAGES_WITHOUT_SECTION` with its reason.
   `page-sections.test.ts` fails, naming the page, until one of these is done.
3. Give its title `breadcrumbs`: `[]` right under its section, else its levels. A record under a customer uses `customerColumnParents` with
   `useCustomerOrigin`.
4. A record's page takes `?id=`.
5. If it is one customer's page and names the customer by a param, add it to `CUSTOMER_PAGES`, with the param as a
   constant in `routes.ts` that the builder writes and the page reads.
6. If it connects to a device as it opens, add it to `SESSION_PATHS`.
7. If it renders an audit list, add it to `AUDIT_LIST_PAGES`, and its `*AuditPlace` builder's page to `PLACE_PAGES`
   in `audit-event-fields.test.ts`.

**A page moved or its path renamed:** change the path in `routes.ts`. Then check what does not follow by itself:

- the module prefixes, when the page leaves its module's path;
- whether the page still belongs in the lists it was in;
- outside breadcrumbs, the keys of `(app)/mingo/context/page-context.ts` and a redirect from the old path
  (`ROUTES.md`, item 4).

**A param renamed:** a customer param changes through its constant in `routes.ts`. `?id=` never changes (above).
A `?tab=` that `AUDIT_LIST_PAGES` or a navigation `match` rule reads changes with its tab id in `TAB_IDS`.

## What guards each list

- **Module prefixes, `PAGES_OUTSIDE_NAV`, `PAGES_WITHOUT_SECTION`**: `page-sections.test.ts` walks every
  `(app)/**/page.tsx` and fails for a page with no first crumb in either navigation that is not an exception. It also
  fails for an exception that is no longer a page, or that now has a first crumb.
- **`CUSTOMER_PAGES`**: type-check (the param constants) and `customer-origin.test.tsx`, whose cases include the
  links `routes.ts` writes.
- **`AUDIT_LIST_PAGES`**: `audit-event-fields.test.ts` ("knows the page of every place an audit list is shown on")
  maps each `*AuditPlace` builder of `(app)/logs-page/audit/lib/audit-place.ts` to its page. It fails for a new
  builder until its page is there and in `AUDIT_LIST_PAGES`. An audit list shown without a `*AuditPlace` builder is
  not covered.
- **`SESSION_PATHS`**: nothing. It is kept by hand.

The page test checks the first crumb only. It does not check the levels, the customer walk, or a crumb's
click: none of the three bugs that led to it (CU-17tkuw6gty9, CU-17tkuw6gtya, CU-17tkuw6h6db) would have
failed it. A green run means every page has a first crumb, not that the lists are right.

`PAGES_OUTSIDE_NAV` matches by a plain `startsWith`, not by path segments. A new page whose path only begins with one
of its prefixes (`/approvals-history`) takes that entry's title, and the test passes.
