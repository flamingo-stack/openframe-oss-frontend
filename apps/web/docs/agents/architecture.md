# Architecture: stack, modules, structure, providers, backend

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Technology Stack", "Application Modules", "Project Structure", "Root Layout & Provider Stack", "Key Integration Points", "Backend Services (all via the gateway)", "API Client Architecture", "External Dependencies".

### Technology Stack
| Category | Technology | Version |
|----------|-----------|---------|
| Framework | Next.js | 16 (16.4.5) |
| UI Library | React | 19 (19.2.4) |
| Auto-memoization | React Compiler (`reactCompiler: true` + babel-plugin-react-compiler) | 1.0 |
| Type System | TypeScript | 5.9 (5.9.3) |
| Component Library | @flamingo-stack/openframe-frontend-core | pkg.pr.new build pinned in `package.json` |
| GraphQL Data Fetching | react-relay + relay-runtime + relay-compiler | 20.1 |
| REST / Legacy Data Fetching | @tanstack/react-query | 5.90 |
| Forms | react-hook-form + @hookform/resolvers | 7.71 + 5.2 |
| Validation | zod | 4.6 |
| State Management | Zustand + immer | 5.0 + 10.2 |
| Styling | Tailwind CSS (theme and plugins from the core library preset) | 3.4 |
| Terminal | @xterm/xterm + @xterm/addon-fit | 6.0 + 0.11 |
| Code Editor | CodeMirror (`@codemirror/*`) | 6 |
| GraphQL | graphql | 16.12 |
| Date Utils | date-fns | 4.1 |
| Icons | `@flamingo-stack/openframe-frontend-core/components/icons-v2` (no `lucide-react` — not a dependency; `import/no-extraneous-dependencies` rejects it) | — |
| Runtime Env | next-runtime-env | 3.3 |
| Linting | ESLint + `@flamingo-stack/openframe-frontend-core/eslint-config` | 9.39 |
| Formatting | Prettier + the shared preset (Tailwind class sorting) | 3.9 |
| Git Hooks | Husky | 9.1 |

### Application Modules

Routes live under the `(app)` / `(auth)` route groups. **Detail pages use query params** (`/x/details?id=`), not dynamic segments (static-export constraint; read via `useRequiredIdParam`). URL strings themselves come from the route registry (`src/lib/ROUTES.md`).

- **Authentication** (`/auth`) — Multi-provider SSO, signup, login, password reset, invite
- **Dashboard** (`/dashboard`) — Overview stats + the tenant Initial Setup card; standalone `/onboarding` (user Get Started tour). Where an OSS login lands. On a SaaS tenant `/dashboard` redirects to `/mingo` (Start Work, with its Needs you), and `/onboarding` forwards to `/mingo` (client-side, query and fragment carried; the saas-gateway lands a login whose user has not finished the tour there, so the shell draws it as Mingo's home and a landing route, `isSaasOnboardingRoute`: Start Work and its skeleton, never an "Onboarding" page column)
- **Devices** (`/devices`) — Fleet MDM, detail pages, MeshCentral remote shell/desktop/file manager, Trash (`/devices/trash`), remote sessions and recordings (`/devices/remote-sessions`, flag `session-recordings`)
- **Logs** (`/logs-page`, `/log-details`) — Streaming, search, filtering; tabs Audit log (saas-tenant, flag `audit-log`) and Access changes (flag `client-identity`)
- **Scripts** (`/scripts`) — fully Relay; thin route wrappers over the implementation in `src/app/(app)/scripts/{script,schedule,shared}/`, Schedules under `/scripts/schedules/*` (not feature-flagged)
- **Customers** (`/customers`) — Customer/organization CRM (route renamed from `/organizations`; sidebar item id is still `organizations`)
- **Monitoring** (`/monitoring`) — Fleet osquery queries + policies (not feature-flagged); Configuration Profiles (`?tab=profiles`, saas-tenant, flag `windows-mdm-profiles`); Checks (`/monitoring/checks`, flag `insight-check-settings`)
- **Incidents** (`/incidents`) — Incident list, groups, details and settings (saas-tenant, flag `insights`)
- **Software** (`/software`) — Inventory, vulnerabilities, install/update actions, auto-update (flag `software-management`); adopt (flag `software-adopt`); OS updates (`/software/os`, flag `os-patching`)
- **Users** (`/users`) — Directory users of the connected tenants (flags `tenant-management` + `tenant-management-v2`)
- **Tickets** (`/tickets`) — Ticket board + AI chat dialogs (saas-tenant only; talks to `/chat/graphql`)
- **Mingo** (`/mingo` home, `/mingo/chat?id=`, `/mingo/archive`, `/mingo/memory`, `/mingo/customization`, `/mingo/settings`) — Admin AI assistant chat (saas-tenant only) — see `docs/agents/mingo-shell.md`
- **Needs approval** (`/approvals`) — saas-tenant only: pending Mingo and ticket approval requests
- **Knowledge Base** (`/knowledge-base`) — Articles/folders (fully Relay)
- **Help Center** (`/help-center/*`) — Content pages via core-lib `help-center-pages`
- **Worktime** (`/worktime`) — Time entries
- **Cloud Tenant Management** (`/cloud-tenant-management/*`) — Microsoft 365 / Google Workspace directory connections (sidebar item "Integrations" on OSS, "Cloud Tenants" on SaaS; flag `tenant-management`)
- **Notifications** (`/notifications`) — Relay reference implementation
- **Settings** (`/settings/*`) — ai-settings, api-keys, architecture (OSS-only), billing-usage (flag `billings`), download-apps, email-to-ticket (flag `email-to-ticket`), employees, sso, troubleshooting
- **Checkout** (`/checkout/success|cancel`) — Stripe checkout result pages
- **Setup** (`/setup`) — Full-screen setup wizard (flag `onboarding-v2`)
- **Public pages outside `(app)`** — `/install`, `/account-deletion`, `/account-deleted`

### Project Structure
```
src/
├── proxy.ts               # Next 16 middleware — server-side app-mode route blocking; SaaS /dashboard → /mingo, /settings/ai-settings → its tab's new place
├── app/                   # Next.js App Router (route groups)
│   ├── (auth)/auth/       # Authentication (login, signup, invite, password-reset, stores/auth-store.ts)
│   ├── (app)/             # All app pages, wrapped by AppLayout in (app)/layout.tsx
│   │   ├── dashboard/  onboarding/  devices/  logs-page/  log-details/
│   │   ├── scripts/       # route wrappers + {script,schedule,shared}/{components,hooks,types,utils}
│   │   ├── customers/  monitoring/  tickets/  knowledge-base/
│   │   ├── incidents/  software/  users/  cloud-tenant-management/  setup/
│   │   ├── mingo/         # chat state (providers/, hooks/, stores/), context/, tour/ + pages home/, chat/, archive/, memory/, …
│   │   ├── approvals/     # Needs approval page (SaaS)
│   │   ├── help-center/  worktime/  notifications/  settings/  checkout/
│   ├── install/  account-deletion/  account-deleted/   # public pages
│   ├── hooks/             # Shared hooks (use-feature-flags-query, use-required-id-param, use-app-mode-redirect, …)
│   └── components/        # Shared components (notifications provider, subscription-lock, shared tables,
│                          #   app-layout.tsx = AppShell, manhattan-shell/ + mingo-shell/ = SaaS shell UI)
├── components/            # Root-level shared (route-guard, feature-flags-loader, assignments/)
├── stores/                # Zustand stores (feature-flags-store, onboarding-store, desktop-update-store, devices-store [unused])
├── graphql/               # LEGACY, frozen: Relay operations parked by domain; never extend, move them to their readers
├── __generated__/         # Relay artifacts (owned by relay-compiler — never import enums from here)
├── generated/             # schema-enums.ts (from npm run generate-enums)
├── lib/                   # Utilities & config
│   ├── api-client.ts          # Centralized REST API client (singleton, 401 → shared refresh)
│   ├── auth-api-client.ts     # Auth endpoints against NEXT_PUBLIC_SHARED_HOST_URL
│   ├── fleet-api-client.ts    # Fleet MDM via /tools/fleetmdm-server
│   ├── relay/                 # Relay environment + provider (singleton, 401 refresh)
│   ├── relay-id.ts            # toGlobalId / global-id normalization
│   ├── token-store.ts  token-refresh-manager.ts  force-logout.ts  # auth token plumbing
│   ├── app-mode.ts  runtime-config.ts  feature-flags.ts
│   ├── nats/                  # NatsAppProvider + WS URL config
│   ├── platform.ts            # web | mobile | desktop shell detection (SSOT)
│   ├── native-shell.ts  native-login.ts  native-sso-signup.ts  # Capacitor/Tauri shell bridge, login, in-app signup
│   ├── register-embed-shims.ts  navigation-config.tsx  navigation-sidebar-state.ts
│   ├── subscription-lock-signal.ts  analytics.ts  openframe-core-ui.tsx
│   ├── query-client.ts  query-client-provider.tsx  handle-api-error.ts
│   ├── routes.ts  graphql-router.ts  graphql-scalars.ts
│   ├── client-identity.ts  version-check.ts  session-health.ts  native-update.ts
│   ├── meshcentral/           # MeshCentral control/tunnel/desktop/file-manager protocol
│   └── platform-configs/      # Platform-specific config
```

## Root Layout & Provider Stack

The root layout (`src/app/layout.tsx`) establishes the global provider hierarchy:

```
<html> (dark mode)
  <head>
    <PublicEnvScript />              <!-- next-runtime-env (skipped in export builds) -->
    (pre-paint seed script: sidebar and chat column widths, announcement, super user, sign-up)
  </head>
  <body>
    <RouteStyles complete />         <!-- the whole stylesheet, inline -->
    <GoogleTagManager />             <!-- Analytics (if GTM ID set) -->
    <RegistrationAttributionCapture />
    <EmbedShimRegistration />        <!-- registers Next router/Link/Image into core-lib embed-shims, and the embed auth adapter -->
    <DeploymentInitializer />        <!-- Runtime detection -->
    <NativeShellInitializer />       <!-- Capacitor/Tauri shell bridge -->
    <TokenFreshnessWatcher />
    <PostHogAnalyticsBridge />  <DesktopAnalytics />
    <RelayProvider>                  <!-- react-relay environment (singleton) -->
      <QueryClientProvider>          <!-- TanStack React Query -->
        <DevTicketObserver />        <!-- Dev auth (auth pages on, or NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER) -->
        <AppUpdateGate>              <!-- "Update required"; wraps NatsAppProvider and all below it -->
        <NatsAppProvider>            <!-- NATS live updates -->
          <BiometricLockBoundary>    <!-- Native-shell biometric cold-start lock -->
            <FeatureFlagsLoader>     <!-- Runs the flags query; does NOT gate render -->
              <AppAgentIdentityProvider>  <!-- AI agents' marks (Mingo, Fae), above the popups that draw them -->
                <NotificationsDataProvider>  <!-- Notifications drawer/popups (Relay) -->
                  <RouteGuard>         <!-- App mode route filtering -->
                    <DevicesViewConfig>  <!-- device href / image URL / mobile shell for the core lib's device views -->
                      {children}       <!-- Page content -->
                    </DevicesViewConfig>
                  </RouteGuard>
                </NotificationsDataProvider>
              </AppAgentIdentityProvider>
            </FeatureFlagsLoader>
          </BiometricLockBoundary>
        </NatsAppProvider>
        </AppUpdateGate>
      </QueryClientProvider>
    </RelayProvider>
    <HiddenWhileUpdateRequired>      <!-- OfflineBanner and Toaster (toast notifications) -->
  </body>
</html>
```

**Fonts:** Red Hat Display (headings), DM Sans (body) and Azeret Mono (code), from the core lib's styles (`fonts.css`)

**Rendering:** dual output — `standalone` (default) or full static `export` (`OPENFRAME_BUILD_TARGET=export`); `trailingSlash: true` everywhere, `skipTrailingSlashRedirect` only in standalone (export builds break without trailing slashes). This is why detail pages use `?id=` query params instead of dynamic segments.

## Key Integration Points

### Backend Services (all via the gateway)
- **REST** — `/api/*` — openframe-api
- **GraphQL** — `/api/graphql` — openframe-api (Relay + legacy); `/chat/graphql` — saas-ai-agent (tickets/mingo, raw-POST, SaaS only); `/sas/graphql` — auth server (the `/auth/error` page's `authErrorMessage` lookup, raw-POST, public). With the `graphql-router` flag on, `/api/graphql` and `/chat/graphql` both go to `/api/router/graphql` (`src/lib/graphql-router.ts`)
- **Live updates** — NATS over WebSocket at `/ws/nats-api` (notifications, chat chunks); tool WS at `/ws/tools/{toolId}`
- **Authentication** — `/oauth/*` (gateway BFF: login/callback/refresh/logout/dev-exchange); registration via `/sas/oauth/*`
- **Tool proxies** — `/tools/{toolId}/*` (Fleet, MeshCentral device status; API keys injected by the gateway)

### API Client Architecture

The `ApiClient` singleton (`src/lib/api-client.ts`) handles:
- Cookie-based auth (production) + header-based auth (dev ticket mode)
- Automatic 401 detection: a 401 joins the one in-flight refresh (`token-refresh-manager.ts`), then retries
- Force logout on auth failure

```typescript
import { apiClient } from '@/lib/api-client';

const response = await apiClient.get<Device[]>('/api/devices');
if (response.ok) {
  console.log(response.data);
} else {
  console.error(response.error);
}
```

### External Dependencies
- **Core Library** — `@flamingo-stack/openframe-frontend-core` (a pkg.pr.new build; yalc for local lib dev)
- **Terminal** — @xterm/xterm 6.0 integration
- **Code Editor** — CodeMirror 6 for script editing
- **Fleet MDM** — Device monitoring integration
- **MeshCentral** — Remote desktop/shell/file management (via `src/lib/meshcentral/`)
