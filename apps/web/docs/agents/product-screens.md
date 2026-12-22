# Product screens are core-lib views

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Product Screens Are Core-Lib Views".

### Product Screens Are Core-Lib Views

Five screens render their markup from props-only views in the core library, so the OpenFrame
product page on the hub shows the same components on fixture data (the lib's
`components/product-demo`): the devices list/panel and `DeviceSelector`, logs (`LogsPageView`,
`LogDrawer`), policies (`PoliciesTable`, `PolicySummaryCards`), software actions
(`SoftwareActionForm`) and cloud tenants (`TenantsTableView`). The lib owns the markup; this app owns
the containers around it: the Relay fragments, the mapping to view props, and what the views cannot
know themselves (`DevicesViewConfig` in the root layout: device URLs, image URLs, the mobile shell).

- **A UI change to one of these screens goes lib-first.** Change the view in the lib (and its fixture
  in `product-demo` when the props change), pin that lib PR's pkg.pr.new build here, then adapt the
  container. Markup written here instead forks the screen from the product page.
- **Fragments stay in the containers, and the views never see them.** The lib has no schema, so
  `relay/unused-fields` cannot tell that a view stopped reading a field: drop it from the fragment in
  the same change. Where a lib union restates a schema enum, keep a compile-time check that the two
  match (`ListTablesCoverSchema` in `cloud-tenant-management/utils/tenant-presentation.ts`).
- **Remote desktop and the knowledge base still render the app's own markup** (the live session chat is the lib's
  `RemoteDesktopChatPanel`). The
  lib's `RemoteDesktopView` predates #578's header and #581's recording banner, and its knowledge-base
  views predate #547. Bring the lib view up to date before switching one of these screens to it.
