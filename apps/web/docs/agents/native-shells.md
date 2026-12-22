# Native shells and billing visibility

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Payment UI Visibility (native app builds)", "Which shell am I in? (`src/lib/platform.ts`)".

### Payment UI Visibility (native app builds)

`src/lib/billing-visibility.ts` is the single switch for every payment surface, in three tiers keyed
on the shell: **web** shows and changes everything; **desktop** (`isBillingReadOnly()` =
`isDesktopShell()`) shows everything and changes nothing; **mobile** (`isBillingHidden()` =
`isMobileShell()`) shows none of it. Billing runs through Stripe on the web; App Store Guideline 3.1.1
forbids showing plans, prices, invoices, or any CTA leading to a non-IAP purchase, and Google Play
treats an in-app Stripe Checkout for a digital subscription as bypassing Play Billing. Desktop ships
outside any store, so neither rule reaches it — but payment still belongs in the browser (bank
verification steps, autofill, saved cards), hence read-only plus one exit.

No env var backs this: the shell injects `window.Capacitor` / the Tauri globals itself, so a native
build can't forget to declare what it is, and the web bundle can't be misconfigured into hiding its
billing.

### Which shell am I in? (`src/lib/platform.ts`)

The same export runs in three places, so ask the axis that owns the feature — never "is this native?":

- `isAppShell()` — either shell. Shell-custodied tokens, no Next server behind the origin (so
  `/content` goes absolute), in-app auth pages, no external navigation, and the `authMobile=true`
  login completing on a custom scheme (`APP_SCHEME` on mobile; on desktop `DESKTOP_APP_SCHEME`, through the browser
  hand-off page, `lib/desktop-auth-return.ts`).
- `isMobileShell()` — the phone. FCM push, biometrics, status bar/splash/safe-area insets, Android
  back, and the billing ban above.
- `isDesktopShell()` — Tauri. Shell-side token rotation + OS-notification click event transports,
  read-only billing.

`platform.ts` is the only module that identifies the shell from the injected globals, and it probes **Tauri
first**: the desktop shell once injected a Capacitor-shaped bridge, and one like it coming back must not make
every desktop install read as mobile. `native-shell.ts` owns typed bridge access and gates each plugin on its own axis.
CSS scopes on `html[data-shell="mobile"|"desktop"]`.

A component that draws by shell reads the hook (`useIsMobileShell()`, `useIsDesktopShell()`), not the bare
predicate: prerendered markup is made with no shell, so on a phone text that differs makes React throw the markup
away, and a style or an attribute that differs stays wrong. The hooks answer "web" in that one render; a page that
must not (billing) reads `useShellKind()`, `null` there, and draws what no shell has to choose. A phone has that render
for the root document only: Capacitor answers every address without an extension with the root `index.html`
(`apps/mobile/CLAUDE.md`), so every other page is mounted on the client there and knows the shell from its first render;
markup that names billing never reaches a phone. Loading a page's own address with a fake `window.Capacitor` in a
browser shows frames no phone draws. The bare predicates stay for effects, events, a request's gate and a page's `notFound()`.

- `isBillingHidden()` — mobile: no payment surface at all
- `isBillingReadOnly()` — desktop: billing is displayed, never changed
- `isPaymentUiEnabled()` — `billings` server flag **and** a build that may change billing (web only)
- `openBillingInBrowser()` — the read-only build's one exit: the web app's `/settings/billing-usage`
  in the system browser. The web page, not the Stripe portal — the portal exposes neither plan
  changes nor cancellation. Never `openDeferredTab()` on desktop: the shell denies its blank
  placeholder tab and the fallback navigates the app window itself.

When read-only: `billing-usage-content.tsx` renders every figure (plan, rates, next payment, usage,
invoices) with a single **Manage Billing** header action in place of the plan/AI-balance/cancel/pay
actions; `/checkout/*` 404s; the app-wide billing bars stay off (`showBillingBars` in `app-layout.tsx`: each exists for
an action), while the page's own auto top-up figures stay; and
the lock screen is `read-only-lock-content.tsx` — `WorkspaceInactiveScreen` with Manage Billing for
owners/admins, its default "your workspace administrator can restore access" copy for everyone else.

When hidden: Settings shows a **Usage** card (`billing-usage/components/usage/usage-view.tsx` — device/AI
counters and workspace limits over its own price-free query), `/checkout/*` 404s, and the subscription lock screen renders `WorkspaceInactiveScreen`
instead of the plan picker. The Help Center has no Payment Terms card or page
(`help-center/legal-documents.ts`): the document sets out plans, the trial and prices. `isRouteAllowedInCurrentMode()` deliberately does NOT gate these: it
answers from app mode alone, and consulting a server-loaded flag there once threw "Access restricted"
over billing routes for as long as the flags query was in flight.

There is no `/settings/billing-usage/subscription` route. The plan is changed in the **Upgrade Plan
modal** on the billing page (`billing-usage/components/plan/upgrade-plan-modal.tsx`), and the same picker
(`billing-usage/components/plan/device-plan-picker.tsx`) is what the subscription lock screen shows.
A trial becomes a subscription in the Activate Subscription modal (`plan/activate-subscription-modal.tsx`).

**Any new payment-adjacent UI must pick its tier: figures (price, plan, invoice) are gated on
`isBillingHidden()`; anything that changes billing (upgrade/pay/cancel CTA, limit control) also on
`isBillingReadOnly()`.**
